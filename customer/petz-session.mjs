import {loadCatzAssets} from './petz-assets.mjs';
import {createCatzSound} from './petz-audio.mjs';
import {createCatzDialogs} from './petz-dialogs.mjs';
import {mountPetzOverlay} from './petz-overlay.mjs';
import {createCatzPhotos} from './petz-photo.mjs';
import {openCatzProfile} from './petz-profile.mjs';
import {mountPetzShelf} from './petz-shelf.mjs';

export async function startCatz({source, playpenStage, onReady, onScene, onAdoption, onSaveError, onFailure, onStopped, signal}) {
  const audio = typeof AudioContext === 'function' ? new AudioContext() : null;
  const sound = audio ? createCatzSound(audio) : null;
  let profile;
  let engine;
  let overlay;
  let shelf;
  let saveTimer;
  let frames = 0;
  let requested = false;
  let ready = false;
  let canAdopt;
  let lastScene;
  let closed = false;
  const dialogs = createCatzDialogs(() => engine);
  const photos = createCatzPhotos();
  const activation = new AbortController();

  if (audio?.state === 'suspended') {
    const audioActivation = new AbortController();
    const options = {capture: true, signal: audioActivation.signal};
    function resumeAudio(event) {
      if (!event.isTrusted) return;
      void audio.resume().then(() => {
        if (audio.state === 'running') audioActivation.abort();
      }).catch(() => {});
    }
    activation.signal.addEventListener('abort', () => audioActivation.abort(), {once: true});
    document.addEventListener('pointerup', resumeAudio, options);
    document.addEventListener('keydown', resumeAudio, options);
    if (navigator.userActivation?.isActive) {
      void audio.resume().then(() => audioActivation.abort()).catch(() => {});
    }
  }

  function stop() {
    if (closed) return;
    photos.cancel();
    engine._inta_catz_stop_game();
  }

  function syncActivation() {
    if (ready && !closed) engine._inta_catz_post_input(0x001c, Number(!document.hidden), 0);
  }

  async function flush() {
    clearTimeout(saveTimer);
    if (profile && !await profile.save()) onSaveError?.();
  }

  async function dispose() {
    if (closed) return;
    closed = true;
    activation.abort();
    photos.close();
    dialogs.closeAll();
    shelf?.destroy();
    overlay?.destroy();
    sound?.stop();
    await flush();
    profile?.close();
    if (audio && audio.state !== 'closed') await audio.close().catch(() => {});
  }

  try {
    const assets = await loadCatzAssets(source, {signal});
    signal?.throwIfAborted();
    profile = await openCatzProfile();
    const {default: boot} = await import(assets.loaderUrl);
    let rejectInstantiation;
    const instantiationFailure = new Promise((_, reject) => { rejectInstantiation = reject; });
    const log = ['localhost', '127.0.0.1'].includes(location.hostname) ? message => console.debug('[Catz]', message) : () => {};
    const startup = boot({
      print: log,
      printErr: log,
      instantiateWasm(imports, done) {
        void WebAssembly.instantiate(assets.wasmModule, imports).then(done).catch(rejectInstantiation);
      },
      beginModal: dialogs.beginModal,
      addControl: dialogs.addControl,
      updateControl: dialogs.updateControl,
      endModal: dialogs.endModal,
      choosePhotoFile: photos.choose,
      onPhotoSaved: photos.present,
      onShelfRect: (...rectangle) => shelf?.report(...rectangle),
      onShelfPixels: (...pixels) => shelf?.pixels(...pixels),
      onSound: (bytes, flags) => sound?.play(bytes, flags) ?? false,
      onMessageBeep() {
        if (!audio || audio.state !== 'running') return;
        const tone = audio.createOscillator();
        const gain = audio.createGain();
        tone.frequency.value = 750;
        gain.gain.value = 0.06;
        tone.connect(gain).connect(audio.destination);
        tone.start();
        tone.stop(audio.currentTime + 0.06);
      },
      onProfile(name, section, key, value) {
        if (!profile.remember(name, section, key, value)) return;
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => { void flush(); }, 500);
      },
      onFrame(bytes, width, height, desktop) {
        if (closed) return;
        frames++;
        if (!ready && !desktop) {
          if (!requested && frames > 5 && !dialogs.hasOpenDialog()) {
            queueMicrotask(() => {
              if (!closed && !requested && !dialogs.hasOpenDialog()) requested = Boolean(engine._inta_catz_set_scene(1));
            });
          }
          return;
        }
        const available = Boolean(engine._inta_catz_can_adopt());
        if (available !== canAdopt) {
          if (canAdopt && !available && desktop) {
            queueMicrotask(() => {
              if (!closed && !dialogs.hasOpenDialog()) engine._inta_catz_set_scene(1);
            });
          }
          canAdopt = available;
          onAdoption?.(available);
        }
        const end = bytes.length - 1;
        const lastRow = (height - 1) * width * 4 + 3;
        const transparent = bytes[3] === 0 || bytes[width * 4 - 1] === 0 || bytes[lastRow] === 0 || bytes[end] === 0;
        if (desktop && !transparent) {
          overlay.setEnabled(false);
          return;
        }
        if (desktop !== lastScene) {
          lastScene = desktop;
          overlay.setStage(desktop ? undefined : playpenStage);
          shelf?.setEnabled(desktop);
          onScene?.(desktop);
        }
        overlay.setEnabled(true);
        overlay.present(bytes, width, height);
        if (!ready) {
          ready = true;
          queueMicrotask(syncActivation);
          onReady?.();
        }
      },
    });
    engine = await Promise.race([startup, instantiationFailure]);
    for (const [path, bytes] of assets.media) {
      const filename = `/game/${path}`;
      engine.FS.mkdirTree(filename.slice(0, filename.lastIndexOf('/')));
      engine.FS.writeFile(filename, bytes);
    }
    profile.mount(engine.FS);
    signal?.throwIfAborted();
    const scale = Math.min(1024 / innerWidth, 640 / innerHeight);
    const width = Math.max(640, Math.floor(innerWidth * scale / 4) * 4);
    const height = Math.max(480, Math.floor(innerHeight * scale));
    const masthead = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 64;
    const panelTop = Math.floor(masthead * height / innerHeight) + 10;
    engine._inta_catz_configure_display(width, height, panelTop);
    const image = engine._inta_catz_allocate_image();
    if (!image) throw new Error('Catz could not allocate its startup memory.');
    engine.HEAPU8.set(assets.image, image);
    if (engine._inta_catz_load_dll(image, assets.image.length) !== 1) throw new Error('The original Catz engine could not start.');
    overlay = mountPetzOverlay({
      sendInput: engine._inta_catz_post_input,
      shelfPointer: event => shelf?.mapPointer(event),
      onLayout: () => shelf?.refresh(),
    });
    if (engine._inta_catz_set_shelf_position && engine._inta_catz_show_shelf && engine._inta_catz_set_shelf_layer) {
      shelf = mountPetzShelf({
        move: engine._inta_catz_set_shelf_position,
        show: engine._inta_catz_show_shelf,
        setLayer: engine._inta_catz_set_shelf_layer,
        stop,
        getCanvas: () => overlay.canvas,
      });
    }
    document.addEventListener('visibilitychange', syncActivation, {signal: activation.signal});
    const run = Promise.resolve(engine._inta_catz_start_game());
    void run.then(() => dispose().then(() => onStopped?.()), async error => {
      await dispose();
      if (error?.catzExitCode === 0) onStopped?.();
      else onFailure?.(error);
    });
    return {
      setScene(desktop) {
        return !closed && Boolean(engine._inta_catz_set_scene(Number(desktop)));
      },
      adopt() {
        return !closed && Boolean(engine._inta_catz_adopt());
      },
      stop,
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}

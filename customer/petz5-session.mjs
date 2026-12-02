import {openPetz5Release} from './petz5-assets.mjs';
import {mountPetz5DesktopBridge} from './petz5-desktop-bridge.mjs';
import {managePetz5Files, petz5ProfileLock, petz5StorageId} from './petz5-profile.mjs';

const optionalFeatures = ['texture-compression-bc', 'depth32float-stencil8', 'float32-filterable',
  'unorm16-texture-formats', 'rg11b10ufloat-renderable'];
const deviceLimits = ['maxTextureDimension2D', 'maxBufferSize', 'maxStorageBufferBindingSize',
  'maxUniformBufferBindingSize', 'maxBindGroups', 'maxSampledTexturesPerShaderStage',
  'maxSamplersPerShaderStage', 'maxUniformBuffersPerShaderStage', 'maxDynamicUniformBuffersPerPipelineLayout',
  'maxMinUniformBufferOffsetAlignment', 'maxInterStageShaderVariables'];

async function requestGraphics() {
  const adapter = await navigator.gpu?.requestAdapter({powerPreference: 'high-performance'});
  if (!adapter) throw new Error('Petz 5 needs a browser with WebGPU available.');
  const requiredFeatures = optionalFeatures.filter(feature => adapter.features.has(feature));
  const requiredLimits = Object.fromEntries(deviceLimits.filter(name => name in adapter.limits).map(name => [name, adapter.limits[name]]));
  return adapter.requestDevice({requiredFeatures, requiredLimits});
}

async function playPetz5({source, canvas, signal, onProgress, onStatus, onReady, onStopped, onFailure, log}) {
  if (!crossOriginIsolated) throw new Error('The Petz 5 page could not enable the browser isolation it needs.');
  if (!canvas.id || !/^[a-zA-Z][\w-]*$/u.test(canvas.id)) throw new Error('Petz 5 needs a named display canvas.');
  if (globalThis.Module) throw new Error('Petz 5 is already running on this page.');
  const release = await openPetz5Release(source, {signal, progress: onProgress});
  const [wasm, data] = await Promise.all([
    release.readEngine(), release.readData(), release.install(petz5StorageId),
  ]);
  signal?.throwIfAborted();
  const device = await requestGraphics();
  const wasmUrl = URL.createObjectURL(new Blob([wasm], {type: 'application/wasm'}));
  const disposeBridge = mountPetz5DesktopBridge(canvas);
  const script = document.createElement('script');
  let running = true;
  let closed;
  const session = new Promise(resolve => { closed = resolve; });

  function finish() {
    if (!running) return false;
    running = false;
    disposeBridge();
    URL.revokeObjectURL(wasmUrl);
    device.destroy();
    closed();
    return true;
  }

  function failed(error) {
    if (finish()) onFailure?.(error instanceof Error ? error : new Error(error));
  }

  function stopped(code) {
    if (code !== 0) failed(`The original Petz 5 engine closed with code ${code}.`);
    else if (finish()) onStopped?.(code);
  }

  void device.lost.then(info => failed(`Petz 5 lost its graphics device: ${info.message}`));
  device.addEventListener('uncapturederror', event => log?.(event.error.message));
  const module = {
    canvas,
    preinitializedWebGPUDevice: device,
    noInitialRun: true,
    locateFile: name => name.endsWith('.wasm') ? wasmUrl : new URL(name, release.loader).href,
    getPreloadedPackage: (name, size) => name.endsWith('.data') && size === data.byteLength ? data.buffer : undefined,
    print: message => log?.(message),
    printErr: message => log?.(message),
    setStatus: text => onStatus?.(text),
    onAbort: reason => failed(`The original Petz 5 engine stopped: ${reason}`),
    intaPetz5Closed: stopped,
    preRun: [() => {
      module.ENV.RECOMP_PROFILE_DIR = `/opfs/${petz5StorageId}/profile`;
      module.ENV.RECOMP_PETZ5_DESKTOP_ALPHA = '1';
      module.ENV.SDL_EMSCRIPTEN_CANVAS_SELECTOR = `#${canvas.id}`;
      module.ENV.SDL_EMSCRIPTEN_KEYBOARD_ELEMENT = `#${canvas.id}`;
    }],
    onRuntimeInitialized() {
      URL.revokeObjectURL(wasmUrl);
      try {
        // SDL reads the displayed canvas size when its native window opens.
        onReady?.(() => module._inta_petz5_request_quit() !== 0);
        module.callMain([`--exe=/opfs/${petz5StorageId}/game/Petz 5.exe`]);
        canvas.focus({preventScroll: true});
      } catch (error) {
        failed(error);
      }
    },
  };
  globalThis.Module = module;
  script.src = release.loader.href;
  script.integrity = release.loaderIntegrity;
  script.onerror = () => failed('The original Petz 5 loader could not open.');
  signal?.addEventListener('abort', () => {
    script.remove();
    finish();
  }, {once: true});
  document.head.append(script);
  return session;
}

function startPetz5(options) {
  return navigator.locks.request(petz5ProfileLock, {ifAvailable: true, signal: options.signal}, lock => {
    if (!lock) throw new Error('Petz 5 is already open in another tab.');
    return playPetz5(options);
  });
}

export async function openPetz5OnSite({manifest, tell, launch, label, onFailure}) {
  if (globalThis.Module) {
    // Reload the document before retrying an aborted SDL worker.
    location.reload();
    return;
  }
  if (!crossOriginIsolated) {
    const key = 'petz5-isolation-attempt';
    if (!navigator.serviceWorker || sessionStorage.getItem(key)) {
      throw new Error('Petz 5 could not enable browser isolation on this page.');
    }
    await navigator.serviceWorker.register(new URL('./petz5-isolation.js', import.meta.url));
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, {once: true}));
    }
    sessionStorage.setItem(key, '1');
    location.reload();
    return;
  }
  sessionStorage.removeItem('petz5-isolation-attempt');
  const stage = document.createElement('section');
  stage.className = 'petz5-stage';
  stage.setAttribute('aria-label', 'Original Petz 5');
  stage.hidden = true;
  const canvas = document.createElement('canvas');
  canvas.id = 'canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Petz 5 game and supply case');
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  stage.append(canvas);

  const controls = document.createElement('aside');
  controls.className = 'petz-dock petz5-controls';
  controls.setAttribute('aria-label', 'Petz 5 controls');
  controls.hidden = true;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'petz-launch';
  close.textContent = 'Put Petz Away';
  const classic = document.createElement('button');
  classic.type = 'button';
  classic.className = 'petz-launch';
  classic.textContent = 'Catz';
  classic.title = 'Switch to the original 1996 Catz';
  const files = document.createElement('button');
  files.type = 'button';
  files.className = 'petz-launch';
  files.textContent = 'Pet files';
  files.title = 'Save and open Petz 5 import and download';
  const leave = () => {
    const url = new URL(location.href);
    url.searchParams.delete('petz');
    location.replace(url);
  };
  let closeOriginal;
  let afterClose;
  function requestClose() {
    close.disabled = classic.disabled = files.disabled = launch.disabled = true;
    tell('Saving Petz 5…');
    if (closeOriginal?.()) return;
    afterClose = undefined;
    close.disabled = classic.disabled = files.disabled = launch.disabled = false;
    tell('Petz 5 could not close. Use its original Exit control.');
  }
  close.addEventListener('click', requestClose);
  classic.addEventListener('click', () => { afterClose = 'catz'; requestClose(); });
  files.addEventListener('click', () => { afterClose = 'files'; requestClose(); });
  controls.append(classic, files, close);

  const fullscreen = document.createElement('button');
  if (document.fullscreenEnabled && document.documentElement.requestFullscreen) {
    fullscreen.type = 'button';
    fullscreen.className = 'petz-launch';
    fullscreen.textContent = 'Fullscreen';
    fullscreen.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        tell('Fullscreen is unavailable in this browser.');
      }
    });
    controls.insertBefore(fullscreen, close);
  }
  const syncFullscreen = () => { fullscreen.textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen'; };
  document.addEventListener('fullscreenchange', syncFullscreen);
  document.body.append(stage, controls);

  const clean = () => {
    stage.remove();
    controls.remove();
    launch.removeEventListener('click', requestClose);
    document.removeEventListener('fullscreenchange', syncFullscreen);
  };
  try {
    let percentage = -1;
    let saved = false;
    await startPetz5({
      source: manifest,
      canvas,
      onProgress(loaded, total) {
        const next = Math.floor(loaded / total * 100);
        if (next !== percentage) tell(`Preparing original Petz 5 files… ${next}%`);
        percentage = next;
      },
      onStatus: text => { if (text) tell(text); },
      onReady(closeGame) {
        closeOriginal = closeGame;
        stage.hidden = false;
        controls.hidden = false;
        canvas.focus({preventScroll: true});
        launch.disabled = false;
        launch.setAttribute('aria-pressed', 'true');
        label.textContent = 'Put Petz Away';
        launch.addEventListener('click', requestClose);
        tell('');
      },
      onStopped() { saved = true; },
      onFailure(error) { clean(); onFailure(error); },
    });
    if (!saved) return;
    clean();
    if (afterClose === 'files') {
      tell('');
      await managePetz5Files();
    }
    if (afterClose === 'catz') sessionStorage.setItem('petz-edition-launch', '1');
    leave();
  } catch (error) {
    clean();
    throw error;
  }
}

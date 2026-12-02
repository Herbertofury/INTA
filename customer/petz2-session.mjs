import {loadPetz2Release} from './petz2-assets.mjs';
import {nativePopup} from './petz-native-popup.mjs';

async function boot({manifest, canvas, popup, intro, ready, tell}) {
  let engine, engineUrl;
  let closed = false;
  let resolveClosed;
  const completed = new Promise(resolve => { resolveClosed = resolve; });
  async function finish(error) {
    if (closed) return;
    closed = true;
    await engine?.petz2CloseAudio?.().catch(() => {});
    resolveClosed(error);
  }
  const errors = [];
  const printErr = line => {
    if (/^(?:\[fatal\]|\[lift32\]|Aborted)/u.test(line)) errors.push(line);
    if (errors.length > 4) errors.shift();
  };
  try {
    tell('Loading the original Catz II Adoption Kit…');
    const release = await loadPetz2Release(manifest);
    const {default: createPetz2} = await import(release.loader);
    engineUrl = URL.createObjectURL(new Blob([release.wasmBinary], {type: 'application/wasm'}));
    engine = await createPetz2({
      canvas,
      locateFile: filename => filename.endsWith('.wasm') ? engineUrl : new URL(filename, release.loader).href,
      noInitialRun: true,
      petz2AudioWorkletUrl: release.audioWorklet,
      print: () => {},
      printErr,
      petz2PopupPosition: popup.position,
      ra2PopupMenu: popup.show,
      petz2Intro: intro.show,
      petz2Ready() { if (!closed) ready(() => engine._inta_petz2_stop_preview()); },
      petz2Closed(code) { void finish(code === 0 ? undefined : new Error(`Catz II stopped with code ${code}.`)); },
      onAbort(reason) { void finish(new Error(errors.at(-1) || String(reason || 'Catz II stopped unexpectedly.'))); },
      preRun: [module => {
        popup.connect(module);
        intro.connect(module);
        for (const directory of ['/Resource/Catz', '/Resource/Dogz', '/Resource/Toyz', '/Resource/Wallpaper']) {
          module.FS.mkdirTree(directory);
        }
        for (const [name, bytes] of release.files) module.FS.writeFile(name, bytes);
      }],
    });
    if (!closed) {
      engine.FS.mkdir('/Adopted Petz');
      engine.callMain([]);
    }
  } catch (error) {
    await finish(error);
  } finally {
    if (engineUrl) URL.revokeObjectURL(engineUrl);
  }
  const error = await completed;
  if (error) throw error;
}

function introControls(canvas, layer) {
  const ids = [10001, 10000, 10002, 9, 2000, 1];
  const titles = ['Welcome to Catz II – Adoption Kit', 'Add More Breedz & Toyz!', 'Catz II – Toyz'];
  let engine;
  let buttons = [];
  const position = () => {
    const bounds = canvas.getBoundingClientRect();
    const scale = Math.min(bounds.width / 640, bounds.height / 480);
    const left = bounds.left + (bounds.width - 640 * scale) / 2;
    const top = bounds.top + (bounds.height - 480 * scale) / 2;
    for (const {element, x, y, right, bottom} of buttons) {
      Object.assign(element.style, {left: `${left + x * scale}px`, top: `${top + y * scale}px`,
        width: `${(right - x) * scale}px`, height: `${(bottom - y) * scale}px`});
    }
  };
  const observer = new ResizeObserver(position);
  observer.observe(canvas);
  return {
    connect(module) { engine = module; },
    show(resource, geometry, names) {
      buttons = [];
      layer.replaceChildren();
      const title = resource === 2000 ? 'How to Order' : titles[resource - 2004];
      layer.hidden = !title;
      if (!title) return;
      layer.setAttribute('aria-label', title);
      for (const [index, name] of names.entries()) {
        const [x, y, right, bottom, enabled] = geometry.slice(index * 5, index * 5 + 5);
        if (right <= x || bottom <= y) continue;
        const element = document.createElement('button');
        element.type = 'button';
        element.textContent = name.replace(/&(?!&)/gu, '');
        element.disabled = !enabled;
        element.addEventListener('click', () => engine._inta_petz2_intro_button(resource, ids[index]));
        layer.append(element);
        buttons.push({element, x, y, right, bottom});
      }
      position();
    },
    dispose() { observer.disconnect(); },
  };
}

export async function openPetz2OnSite({manifest, tell}) {
  const sheets = ['./petz2.css', './petz-native-popup.css'].map(path => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL(path, import.meta.url);
    document.head.append(link);
    return link;
  });
  const stage = document.createElement('section');
  stage.className = 'petz2-stage';
  stage.setAttribute('aria-label', 'Original Catz II Adoption Kit');
  const windowControls = document.createElement('div');
  windowControls.className = 'petz2-controls';
  const title = document.createElement('strong');
  title.textContent = 'Catz II Adoption Kit';
  const button = text => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'petz-launch';
    element.textContent = text;
    return element;
  };
  const start = button('Start Catz II');
  const close = button('Back to site');
  const fullscreen = button('Fullscreen');
  fullscreen.hidden = true;
  const canvas = document.createElement('canvas');
  canvas.id = 'canvas';
  canvas.tabIndex = 0;
  canvas.hidden = true;
  canvas.width = 640;
  canvas.height = 480;
  canvas.setAttribute('aria-label', 'Original Catz II display');
  const menu = document.createElement('div');
  menu.id = 'popup';
  menu.hidden = true;
  menu.setAttribute('aria-label', 'Original Catz II menu');
  const popup = nativePopup(canvas, menu);
  const introLayer = document.createElement('div');
  introLayer.className = 'petz2-intro';
  introLayer.setAttribute('role', 'group');
  introLayer.hidden = true;
  const intro = introControls(canvas, introLayer);
  const events = new AbortController();
  windowControls.append(title, start, fullscreen, close);
  stage.append(windowControls, canvas, introLayer, menu);
  document.body.append(stage);
  start.focus();

  let resolveStart;
  const selection = new Promise(resolve => { resolveStart = resolve; });
  close.addEventListener('click', () => resolveStart(false), {signal: events.signal});
  start.addEventListener('click', () => resolveStart(true), {once: true, signal: events.signal});
  try {
    if (!await selection) return;
    if (!navigator.locks || !globalThis.crossOriginIsolated) throw new Error('Catz II requires an isolated browser tab.');
    start.hidden = true;
    close.disabled = true;
    canvas.hidden = false;
    await navigator.locks.request('inta-petz2-active-session', {ifAvailable: true}, async lock => {
      if (!lock) throw new Error('Catz II is already open in another tab.');
      await boot({manifest, canvas, popup, intro, tell, ready(requestQuit) {
        canvas.focus({preventScroll: true});
        close.textContent = 'Put Petz Away';
        close.disabled = false;
        close.onclick = () => {
          close.disabled = true;
          tell('Closing Catz II…');
          requestQuit();
        };
        fullscreen.hidden = !document.fullscreenEnabled || !stage.requestFullscreen;
        fullscreen.onclick = () => {
          const action = document.fullscreenElement === stage ? document.exitFullscreen() : stage.requestFullscreen();
          void action.catch(() => tell('Fullscreen is unavailable in this browser.'));
        };
        document.addEventListener('fullscreenchange', () => {
          fullscreen.textContent = document.fullscreenElement === stage ? 'Exit fullscreen' : 'Fullscreen';
        }, {signal: events.signal});
        tell('Five original Catz breeds and three toys. Adoption requires the retail edition.');
      }});
    });
  } finally {
    events.abort();
    popup.cancel();
    intro.dispose();
    stage.remove();
    for (const sheet of sheets) sheet.remove();
  }
}

import { BUILD_CHANGE_EVENT, readActiveBuild } from './build-config.mjs';
import { BUILD_SLOTS, getBuildPart } from './pc-builder-catalog.mjs';

const RUNTIME_REVISION = '70764a94756cc4de564e493c8ba46c4b5fe03ed1';
const RUNTIME_MANIFEST = new URL('./flagship/free-roam/manifest.json', import.meta.url);
const DESTINATIONS = new Set(['home', 'services', 'workstation', 'pc-builder', 'discover', 'technology-museum', 'arcade']);

export function validateFreeRoamManifest(manifest) {
  return manifest?.schema === 1 && manifest.revision === RUNTIME_REVISION && manifest.entry === 'index.html';
}

export function describeFreeRoamBuild(build) {
  if (!build) return null;
  const parts = Object.entries(BUILD_SLOTS).flatMap(([slot, label]) => {
    if (!build.parts?.[slot]) return [];
    const part = getBuildPart(build.parts[slot]);
    return [{ label, name: part ? part.manufacturer + ' ' + part.name : 'Model unavailable' }];
  });
  return { name: build.name, parts };
}

export function mountFreeRoam(container, { getActiveBuild = readActiveBuild, onNavigate } = {}) {
  const doc = container.ownerDocument;
  const win = doc.defaultView;
  const styleUrl = new URL('./free-roam.css', import.meta.url).href;
  if (![...doc.styleSheets].some(sheet => sheet.href === styleUrl) && !doc.querySelector('link[data-free-roam-style]')) {
    const style = doc.createElement('link');
    style.rel = 'stylesheet';
    style.href = styleUrl;
    style.dataset.freeRoamStyle = '';
    doc.head.append(style);
  }
  const controller = new AbortController();
  const eventOptions = { signal: controller.signal };
  const status = doc.createElement('p');
  status.className = 'free-roam-status';
  status.setAttribute('role', 'status');
  status.textContent = 'Loading Free Roam…';
  container.replaceChildren(status);
  container.classList.add('free-roam-stage');
  let frame;
  let loaded = false;
  let active = true;
  const startupTimer = win.setTimeout(() => {
    if (!loaded) status.textContent = 'Free Roam is taking longer to start. You can use the site navigation while it finishes.';
  }, 45000);
  const clearStartupTimer = () => win.clearTimeout(startupTimer);

  function sendState() {
    if (!loaded || controller.signal.aborted) return;
    const visible = active && !doc.hidden;
    frame.contentWindow.postMessage({
      type: 'inta:free-roam-state',
      visible,
      build: visible ? describeFreeRoamBuild(getActiveBuild()) : null,
    }, RUNTIME_MANIFEST.origin);
  }

  win.addEventListener('message', event => {
    if (!frame || event.origin !== RUNTIME_MANIFEST.origin || event.source !== frame.contentWindow) return;
    if (event.data?.type === 'inta:free-roam-ready') {
      loaded = true;
      clearStartupTimer();
      status.hidden = true;
      sendState();
    } else if (!loaded && event.data?.type === 'inta:free-roam-error') {
      clearStartupTimer();
      status.textContent = 'Free Roam could not start on this device. Use the website navigation to visit any INTA service or experience.';
      status.hidden = false;
      frame.hidden = true;
    } else if (loaded && active && event.data?.type === 'inta:free-roam-navigate' && DESTINATIONS.has(event.data.destination)) {
      onNavigate?.(event.data.destination);
    }
  }, eventOptions);
  win.addEventListener(BUILD_CHANGE_EVENT, sendState, eventOptions);
  doc.addEventListener(BUILD_CHANGE_EVENT, sendState, eventOptions);
  doc.addEventListener('visibilitychange', sendState, eventOptions);

  async function load() {
    try {
      const response = await fetch(RUNTIME_MANIFEST, { signal: controller.signal, credentials: 'same-origin' });
      if (!response.ok) throw Error('World unavailable.');
      const manifest = await response.json();
      if (!validateFreeRoamManifest(manifest)) throw Error('Unrecognized world version.');
      if (controller.signal.aborted) return;
      frame = doc.createElement('iframe');
      frame.className = 'free-roam-frame';
      frame.title = 'INTA Free Roam world';
      frame.referrerPolicy = 'no-referrer';
      frame.allow = 'fullscreen; gamepad';
      frame.src = new URL(manifest.entry, RUNTIME_MANIFEST).href;
      container.append(frame);
    } catch {
      if (controller.signal.aborted) return;
      clearStartupTimer();
      status.textContent = 'Free Roam is unavailable on this version of the site.';
    }
  }

  void load();
  return {
    resume() { active = true; sendState(); },
    pause() { active = false; sendState(); },
    destroy() { clearStartupTimer(); controller.abort(); container.replaceChildren(); container.classList.remove('free-roam-stage'); },
  };
}

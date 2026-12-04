import { CONFIG_SLOTS, BUILD_CHANGE_EVENT, readActiveBuild } from './build-config.mjs';
import { getBuildPart } from './pc-builder-catalog.mjs';

const RUNTIME_REVISION = '70764a94756cc4de564e493c8ba46c4b5fe03ed1';
const RUNTIME_MANIFEST = new URL('./flagship/free-roam/manifest.json', import.meta.url);
const DESTINATIONS = new Set(['home', 'services', 'workstation', 'pc-builder', 'technology-museum', 'arcade']);

export function validateFreeRoamManifest(manifest) {
  return manifest?.schema === 1 && manifest.revision === RUNTIME_REVISION && manifest.entry === 'index.html';
}

export function describeFreeRoamBuild(build) {
  if (!build) return null;
  const parts = Object.entries(CONFIG_SLOTS).flatMap(([slot, label]) => {
    if (!build.parts?.[slot]) return [];
    const part = getBuildPart(build.parts[slot]);
    return [{ slot, id: build.parts[slot], label, name: part ? [part.manufacturer, part.name].filter(Boolean).join(' ') : 'Model unavailable' }];
  });
  return { id: build.id, name: build.name, parts };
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
  const inspection = doc.createElement('dialog');
  inspection.className = 'free-roam-inspection';
  inspection.setAttribute('aria-label', 'Workshop build inspection');
  inspection.innerHTML = `
    <form method="dialog"><button type="submit" autofocus>Return to world</button></form>
    <h2>PC workshop</h2>
    <p data-build-title></p><ul data-build-parts></ul>
    <p>The display uses Daniel Cardona’s <a href="https://sketchfab.com/3d-models/dream-computer-setup-82f78bbaf2d34f01af854a52151dbf49">Dream Computer Setup</a> from PC Anatomy under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Individual parts are listed from your saved build.</p>
    <div data-anatomy></div>
    <button type="button" data-examine>Explore hardware</button>
    <button type="button" data-builder>Open PC Builder</button>`;
  const fullscreen = doc.createElement('button');
  fullscreen.type = 'button';
  fullscreen.className = 'button secondary free-roam-fullscreen';
  fullscreen.hidden = true;
  fullscreen.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/></svg><span></span>';
  container.append(fullscreen, inspection);

  const isExpanded = () => doc.fullscreenElement === container || container.classList.contains('is-expanded');
  function syncFullscreen() {
    const expanded = isExpanded();
    fullscreen.setAttribute('aria-pressed', String(expanded));
    fullscreen.querySelector('span').textContent = expanded ? 'Exit fullscreen' : 'Fullscreen';
  }
  function exitFullscreen() {
    container.classList.remove('is-expanded');
    if (doc.fullscreenElement === container) void doc.exitFullscreen().catch(() => {});
    syncFullscreen();
  }
  fullscreen.addEventListener('click', async () => {
    if (isExpanded()) { exitFullscreen(); return; }
    try {
      if (!container.requestFullscreen) throw Error();
      await container.requestFullscreen();
    } catch {
      if (active && !controller.signal.aborted) container.classList.add('is-expanded');
    }
    syncFullscreen();
  }, eventOptions);
  doc.addEventListener('fullscreenchange', syncFullscreen, eventOptions);
  doc.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !inspection.open && isExpanded()) exitFullscreen();
  }, eventOptions);
  syncFullscreen();

  let anatomy;
  let inspectionVersion = 0;
  const hardware = inspection.querySelector('[data-anatomy]');
  const examine = inspection.querySelector('[data-examine]');
  examine.addEventListener('click', async () => {
    examine.disabled = true;
    const version = ++inspectionVersion;
    try {
      const { mountAnatomy } = await import('./pc-anatomy.mjs');
      if (version !== inspectionVersion) return;
      const viewer = await mountAnatomy(hardware, { build: getActiveBuild() });
      if (version === inspectionVersion) anatomy = viewer;
      else viewer?.destroy();
    } catch {
      if (version === inspectionVersion) {
        hardware.textContent = 'The hardware viewer is unavailable on this version of the site.';
        examine.disabled = false;
      }
    }
  }, eventOptions);
  inspection.querySelector('[data-builder]').addEventListener('click', () => {
    inspection.close();
    onNavigate?.('pc-builder');
  }, eventOptions);
  function openInspection() {
    if (!loaded || !active || doc.hidden) return;
    if (!inspection.open) inspection.showModal();
    sendState();
  }

  function releaseInspection() {
    inspectionVersion++;
    anatomy?.destroy();
    anatomy = null;
    hardware.replaceChildren();
    examine.disabled = false;
  }
  inspection.addEventListener('close', () => {
    releaseInspection();
    sendState();
    if (active) frame?.focus();
  }, eventOptions);
  let frame;
  let loaded = false;
  let active = true;
  let coastMapOpen = false;
  let radioOpen = false;
  const startupTimer = win.setTimeout(() => {
    if (!loaded) status.textContent = 'Free Roam is taking longer to start. You can use the site navigation while it finishes.';
  }, 45000);
  const clearStartupTimer = () => win.clearTimeout(startupTimer);

  function sendState() {
    if (!loaded || controller.signal.aborted) return;
    const visible = active && !doc.hidden && !inspection.open;
    container.classList.toggle('is-coast-map-open',visible && coastMapOpen);
    container.classList.toggle('is-radio-open',visible && radioOpen);
    if (inspection.open) {
      const build = getActiveBuild();
      const summary = describeFreeRoamBuild(build);
      inspection.querySelector('[data-build-title]').textContent = summary?.name || 'Choose a build in PC Builder.';
      inspection.querySelector('[data-build-parts]').replaceChildren(...(summary?.parts || []).map(part => {
        const row = doc.createElement('li');
        row.textContent = part.label + ' · ' + part.name;
        return row;
      }));
      anatomy?.update({ build });
    }
    frame.contentWindow.postMessage({
      type: 'inta:free-roam-state',
      visible,
      build: visible ? describeFreeRoamBuild(getActiveBuild()) : null,
    }, RUNTIME_MANIFEST.origin);
  }

  win.addEventListener('message', event => {
    if (!frame || event.origin !== RUNTIME_MANIFEST.origin || event.source !== frame.contentWindow) return;
    if (event.data?.type === 'inta:free-roam-ready') {
      coastMapOpen = false;
      radioOpen = false;
      loaded = true;
      clearStartupTimer();
      status.hidden = true;
      fullscreen.hidden = false;
      sendState();
    } else if (!loaded && event.data?.type === 'inta:free-roam-error') {
      clearStartupTimer();
      status.textContent = 'Free Roam could not start on this device. Use the website navigation to visit any INTA service or experience.';
      status.hidden = false;
      frame.hidden = true;
    } else if (event.data?.type === 'inta:free-roam-escape' && !inspection.open &&
               container.classList.contains('is-expanded')) {
      exitFullscreen();
      fullscreen.focus({preventScroll:true});
    } else if (loaded && event.data?.type === 'inta:free-roam-coast-map') {
      coastMapOpen = event.data.open === true;
      container.classList.toggle('is-coast-map-open',active && !doc.hidden && !inspection.open && coastMapOpen);
    } else if (loaded && event.data?.type === 'inta:free-roam-radio-panel') {
      radioOpen = event.data.open === true;
      container.classList.toggle('is-radio-open',active && !doc.hidden && !inspection.open && radioOpen);
    } else if (loaded && active && !doc.hidden && event.data?.type === 'inta:free-roam-navigate' && event.data.destination === 'inspect-build') {
      openInspection();
    } else if (loaded && active && event.data?.type === 'inta:free-roam-navigate' && DESTINATIONS.has(event.data.destination)) {
      onNavigate?.(event.data.destination);
    }
  }, eventOptions);
  win.addEventListener(BUILD_CHANGE_EVENT, sendState, eventOptions);
  win.addEventListener('storage', sendState, eventOptions);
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
      const entry = new URL(manifest.entry, RUNTIME_MANIFEST);
      if (new URLSearchParams(win.location.search).get('region') === 'juniper-coast') {
        entry.searchParams.set('region','juniper-coast');
      }
      frame.src = entry.href;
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
    pause() { active = false; exitFullscreen(); if (inspection.open) inspection.close(); sendState(); },
    destroy() { exitFullscreen(); releaseInspection(); clearStartupTimer(); controller.abort(); container.replaceChildren(); container.classList.remove('free-roam-stage','is-coast-map-open','is-radio-open'); },
  };
}

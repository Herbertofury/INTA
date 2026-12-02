const baseUrl = new URL('./petz-media/', import.meta.url);
const launch = document.getElementById('petz-launch');
const label = document.getElementById('petz-launch-label');
const status = document.getElementById('petz-status');
const dock = document.getElementById('petz-dock');
const adopt = document.getElementById('petz-adopt');
const openPlaypen = document.getElementById('petz-open-playpen');
const playpen = document.getElementById('petz-playpen');
const playpenStage = document.getElementById('petz-playpen-stage');
const returnToSite = document.getElementById('petz-return-to-site');
const fullscreen = document.getElementById('petz-fullscreen');
const stopFromPlaypen = document.getElementById('petz-stop-from-playpen');
const edition = new URL(location.href).searchParams.get('petz');
const petz5Manifest = new URL('./petz5-media/petz5-release-v2.json', import.meta.url);
const petz2Manifest = new URL('./petz2-media/petz2-kit-release.json', import.meta.url);
let session;
let loading = false;
let scene = true;
let switchTo;

function openEdition(next) {
  const url = new URL(location.href);
  url.searchParams.set('petz', next);
  sessionStorage.setItem('petz-edition-launch', next);
  location.assign(url);
}

async function addEditionSwitch(next, name, manifest) {
  if (dock.querySelector(`[data-petz-edition="${next}"]`)) return;
  const response = await fetch(manifest, {method: 'HEAD'}).catch(() => null);
  if (!session || !response?.ok || !response.headers.get('Content-Type')?.includes('application/json')) return;
  const button = document.createElement('button');
  button.className = 'petz-launch';
  button.type = 'button';
  button.dataset.petzEdition = next;
  button.title = `Save and switch to the original ${name}`;
  button.textContent = name;
  button.addEventListener('click', () => {
    if (!session) return;
    switchTo = next;
    dock.querySelectorAll('[data-petz-edition]').forEach(control => { control.disabled = true; });
    session.stop();
  });
  dock.append(button);
}

function tell(message) {
  status.textContent = message;
  status.hidden = !message;
}

const petz5FileTools = edition === '5' ? document.createElement('aside') : null;
if (petz5FileTools) {
  petz5FileTools.className = 'petz-dock';
  petz5FileTools.setAttribute('aria-label', 'Petz 5 files');
  const files = document.createElement('button');
  files.className = 'petz-launch';
  files.type = 'button';
  files.textContent = 'Pet files';
  files.title = 'Import or download your original Petz 5 saves';
  files.addEventListener('click', async () => {
    files.disabled = launch.disabled = true;
    tell('');
    try {
      const {managePetz5Files} = await import('./petz5-profile.mjs');
      await managePetz5Files();
    } catch (error) {
      tell(error.message);
    } finally {
      files.disabled = launch.disabled = false;
      files.focus({preventScroll: true});
    }
  });
  petz5FileTools.append(files);
  document.body.append(petz5FileTools);
}

function reset(message = '') {
  if (message) switchTo = undefined;
  session = undefined;
  loading = false;
  launch.disabled = false;
  launch.setAttribute('aria-pressed', 'false');
  label.textContent = 'Play with Petz';
  dock.hidden = true;
  adopt.hidden = true;
  playpen.hidden = true;
  if (petz5FileTools) petz5FileTools.hidden = false;
  scene = true;
  dock.querySelectorAll('[data-petz-edition]').forEach(control => { control.disabled = false; });
  if (document.fullscreenElement === playpen) void document.exitFullscreen().catch(() => {});
  tell(message);
}

adopt.addEventListener('click', () => {
  if (!session?.adopt()) adopt.hidden = true;
});
openPlaypen.addEventListener('click', () => session?.setScene(false));
returnToSite.addEventListener('click', () => session?.setScene(true));
stopFromPlaypen.addEventListener('click', () => session?.stop());
fullscreen.hidden = !document.fullscreenEnabled || !playpen.requestFullscreen;
fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement === playpen) await document.exitFullscreen();
    else await playpen.requestFullscreen();
  } catch {
    tell('Fullscreen is unavailable in this browser.');
  }
});
document.addEventListener('fullscreenchange', () => {
  fullscreen.textContent = document.fullscreenElement === playpen ? 'Exit fullscreen' : 'Fullscreen';
});

launch.addEventListener('click', async () => {
  if (loading) return;
  if (session) {
    launch.disabled = true;
    session.stop();
    return;
  }
  loading = true;
  launch.disabled = true;
  if (edition === '2') {
    try {
      const response = await fetch(petz2Manifest, {method: 'HEAD'});
      if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) {
        throw new Error('The Catz II Adoption Kit is unavailable on this site.');
      }
      if (!crossOriginIsolated) {
        const key = 'petz2-isolation-attempt';
        if (!navigator.serviceWorker || sessionStorage.getItem(key)) throw new Error('Catz II could not enable browser isolation.');
        await navigator.serviceWorker.register(new URL('./petz5-isolation.js', import.meta.url));
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) {
          await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, {once: true}));
        }
        sessionStorage.setItem(key, '1');
        location.reload();
        return;
      }
      sessionStorage.removeItem('petz2-isolation-attempt');
      const {openPetz2OnSite} = await import('./petz2-session.mjs');
      await openPetz2OnSite({manifest: petz2Manifest, tell});
      reset();
    } catch (error) {
      reset(error instanceof Error ? error.message : 'Catz II could not open.');
    }
    return;
  }
  if (edition === '5') {
    petz5FileTools.hidden = true;
    tell('Opening original Petz 5…');
    try {
      const {openPetz5OnSite} = await import('./petz5-session.mjs');
      await openPetz5OnSite({manifest: petz5Manifest, tell, launch, label, onFailure: error => reset(error.message)});
    } catch (error) {
      reset(error instanceof Error ? error.message : 'Petz 5 could not open.');
    }
    return;
  }
  tell('Opening original Catz…');
  try {
    const response = await fetch(new URL('./petz-release.json', import.meta.url), {cache: 'no-cache'});
    if (!response.ok) throw new Error('The original Catz download is temporarily unavailable.');
    const [{startCatz}, manifest] = await Promise.all([import('./petz-session.mjs'), response.json()]);
    session = await startCatz({
      source: {manifest, baseUrl},
      playpenStage,
      onReady() {
        loading = false;
        launch.disabled = false;
        launch.setAttribute('aria-pressed', 'true');
        label.textContent = 'Put Petz Away';
        tell('');
        void addEditionSwitch('5', 'Petz 5', petz5Manifest);
        void addEditionSwitch('2', 'Catz II Adoption Kit', petz2Manifest);
      },
      onScene(desktop) {
        const moved = desktop !== scene;
        scene = desktop;
        dock.hidden = !desktop;
        playpen.hidden = desktop;
        if (!moved) return;
        if (desktop) {
          if (document.fullscreenElement === playpen) void document.exitFullscreen().catch(() => {});
          openPlaypen.focus({preventScroll: true});
        } else returnToSite.focus({preventScroll: true});
      },
      onAdoption: available => { adopt.hidden = !available; },
      onSaveError() {
        switchTo = undefined;
        tell('Your browser could not save Catz progress.');
      },
      onFailure: error => reset(error instanceof Error ? error.message : 'Catz closed unexpectedly.'),
      onStopped() {
        const next = switchTo;
        switchTo = undefined;
        reset();
        if (next) openEdition(next);
      },
    });
  } catch (error) {
    reset(error instanceof Error ? error.message : 'Catz could not open.');
  }
});

const switchedToEdition = sessionStorage.getItem('petz-edition-launch') === (edition ?? '1');
const resumedIsolatedLaunch = crossOriginIsolated && ['2', '5'].includes(edition) &&
  sessionStorage.getItem(`petz${edition}-isolation-attempt`);
if (switchedToEdition || resumedIsolatedLaunch) {
  sessionStorage.removeItem('petz-edition-launch');
  queueMicrotask(() => launch.click());
}

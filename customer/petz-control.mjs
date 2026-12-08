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
let session;
let loading = false;
let scene = true;
let switchTo;
let catzAttempt;
const CATZ_DOWNLOAD_TIMEOUT=45000;

function openEdition(next) {
  const url = new URL(location.href);
  url.searchParams.set('petz', next);
  sessionStorage.setItem('petz-edition-launch', next);
  location.assign(url);
}

async function addEditionSwitch() {
  if (dock.querySelector('[data-petz-edition]')) return;
  const response = await fetch(petz5Manifest, {method: 'HEAD'}).catch(() => null);
  if (!session || !response?.ok || !response.headers.get('Content-Type')?.includes('application/json')) return;
  const button = document.createElement('button');
  button.className = 'petz-launch';
  button.type = 'button';
  button.dataset.petzEdition = '5';
  button.title = 'Save and switch to the original Petz 5';
  button.textContent = 'Petz 5';
  button.addEventListener('click', () => {
    if (!session) return;
    switchTo = '5';
    button.disabled = true;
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

function clearCatzDownload(attempt) {
  clearTimeout(attempt?.timeout);
  attempt?.cancel.remove();
}

function cancelCatzDownload(attempt, message) {
  if (catzAttempt !== attempt) return;
  attempt.controller.abort();
  reset(message);
}

function reset(message = '') {
  clearCatzDownload(catzAttempt);
  catzAttempt=undefined;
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
  const editionSwitch = dock.querySelector('[data-petz-edition]');
  if (editionSwitch) editionSwitch.disabled = false;
  if (document.fullscreenElement === playpen) void document.exitFullscreen().catch(() => {});
  tell(message);
  if (message && edition === '5') {
    const fallback = new URL(location.href);
    fallback.searchParams.delete('petz');
    const link = document.createElement('a');
    link.href = fallback.href;
    link.textContent = 'Open original Catz instead';
    status.append(' ', link);
  }
}

document.getElementById('petz-snapshot').addEventListener('click', () => session?.snapshot?.());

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
  const cancel=document.createElement('button');
  cancel.type='button';cancel.textContent='Cancel Catz download';
  const attempt={controller:new AbortController(),cancel};
  catzAttempt=attempt;
  attempt.timeout=setTimeout(()=>cancelCatzDownload(attempt,'The Catz download took too long. You can try again.'),CATZ_DOWNLOAD_TIMEOUT);
  cancel.addEventListener('click',()=>{
    cancelCatzDownload(attempt,'Catz download canceled. You can try again.');
    launch.focus({preventScroll:true});
  });
  status.append(' ',cancel);
  const {signal}=attempt.controller;
  try {
    const response = await fetch(new URL('./petz-release.json', import.meta.url), {cache: 'no-cache',signal});
    if (!response.ok) throw new Error('The original Catz download is temporarily unavailable.');
    const [{startCatz}, manifest] = await Promise.all([import('./petz-session.mjs'), response.json()]);
    signal.throwIfAborted();
    const started = await startCatz({
      source: {manifest, baseUrl},
      playpenStage,signal,
      onAssetsReady() {
        if (catzAttempt!==attempt) return;
        clearCatzDownload(attempt);
        tell('Starting original Catz…');
      },
      onReady() {
        if (catzAttempt!==attempt) return;
        loading = false;
        launch.disabled = false;
        launch.setAttribute('aria-pressed', 'true');
        label.textContent = 'Put Petz Away';
        tell('');
        void addEditionSwitch();
      },
      onScene(desktop) {
        if (catzAttempt!==attempt) return;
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
      onAdoption: available => { if (catzAttempt===attempt) adopt.hidden = !available; },
      onSaveError() {
        if (catzAttempt!==attempt) return;
        switchTo = undefined;
        tell('Your browser could not save Catz progress.');
      },
      onFailure: error => { if (catzAttempt===attempt) reset(error instanceof Error ? error.message : 'Catz closed unexpectedly.'); },
      onStopped({saved}) {
        if (catzAttempt!==attempt) return;
        const next = saved ? switchTo : undefined;
        switchTo = undefined;
        reset(saved ? '' : 'Catz closed without saving the latest progress. Check that local browser storage is available before trying again.');
        if (next) openEdition(next);
      },
    });
    if (catzAttempt===attempt) session = started;
  } catch (error) {
    if (catzAttempt===attempt) reset(error instanceof Error ? error.message : 'Catz could not open.');
  }
});

if (edition === '5' && (sessionStorage.getItem('petz-edition-launch') === edition ||
  (crossOriginIsolated && sessionStorage.getItem('petz5-isolation-attempt')))) {
  sessionStorage.removeItem('petz-edition-launch');
  queueMicrotask(() => launch.click());
}

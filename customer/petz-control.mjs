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
let session;
let loading = false;
let scene = true;

function tell(message) {
  status.textContent = message;
  status.hidden = !message;
}

function reset(message = '') {
  session = undefined;
  loading = false;
  launch.disabled = false;
  launch.setAttribute('aria-pressed', 'false');
  label.textContent = 'Play with Petz';
  dock.hidden = true;
  adopt.hidden = true;
  playpen.hidden = true;
  scene = true;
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
      onSaveError: () => tell('Your browser could not save Catz progress.'),
      onFailure: error => reset(error instanceof Error ? error.message : 'Catz closed unexpectedly.'),
      onStopped: () => reset(),
    });
  } catch (error) {
    reset(error instanceof Error ? error.message : 'Catz could not open.');
  }
});

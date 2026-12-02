const baseUrl = new URL('./petz-media/', import.meta.url);
const launch = document.getElementById('petz-launch');
const label = document.getElementById('petz-launch-label');
const status = document.getElementById('petz-status');
const dock = document.getElementById('petz-dock');
const adopt = document.getElementById('petz-adopt');
let session;
let loading = false;

function tell(message) {
  status.textContent = message;
  status.hidden = !message;
}

function reset(message = '') {
  session = undefined;
  loading = false;
  launch.disabled = false;
  launch.setAttribute('aria-pressed', 'false');
  label.textContent = 'Play with Pet';
  dock.hidden = true;
  tell(message);
}

adopt.addEventListener('click', () => {
  if (!session?.adopt()) dock.hidden = true;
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
      onReady() {
        loading = false;
        launch.disabled = false;
        launch.setAttribute('aria-pressed', 'true');
        label.textContent = 'Put Pet Away';
        tell('');
      },
      onAdoption: available => { dock.hidden = !available; },
      onSaveError: () => tell('Your browser could not save Catz progress.'),
      onFailure: error => reset(error instanceof Error ? error.message : 'Catz closed unexpectedly.'),
      onStopped: () => reset(),
    });
  } catch (error) {
    reset(error instanceof Error ? error.message : 'Catz could not open.');
  }
});

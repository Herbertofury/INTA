// SPDX-License-Identifier: GPL-3.0-or-later
// INTA's on-page Petz preview. No lookups or assets leave this origin.
const base = new URL('./assets/petz/', import.meta.url);
const image = (name) => new URL(name + '.svg', base).href;
const sprites = { idle:[image('cat-idle')], walk:[image('cat-step'), image('cat-idle')], run:[image('cat-step'),image('cat-idle')], play:[image('cat-play')], purr:[image('cat-purr')], sit:[image('cat-purr')] };
const mounted = new WeakMap();
const sessionKey = 'inta.petz.familiarity.v1';
function readFamiliarity() {
  try {
    const value = Number(sessionStorage.getItem(sessionKey));
    return Number.isInteger(value) && value >= 0 && value <= 100 ? value : 0;
  } catch { return 0; }
}
let sequence = 0;

export function mountPetz(container, { onDismiss } = {}) {
  if (!(container instanceof HTMLElement)) throw new TypeError('Choose a visible home for the pet controls.');
  if (mounted.has(container)) return mounted.get(container);
  let familiarity = readFamiliarity();
  const panel = document.createElement('section');
  panel.className = 'inta-petz-controls';
  panel.setAttribute('aria-label', 'GameSync Petz preview');
  panel.innerHTML = '<div class="inta-petz-heading"><strong>GameSync Petz preview</strong><a href="./assets/petz/NOTICE.txt" target="_blank" rel="noopener">About this preview</a></div><div class="inta-petz-actions"><button type="button" data-petz="pet" title="Pet the page companion and see it purr.">Pet</button><button type="button" data-petz="toy" title="Roll a toy across the page for your pet to chase.">Toss toy</button><button type="button" data-petz="close" title="Send the pet home and stop its animations.">Dismiss</button></div><p class="inta-petz-status" role="status">Calling your pet…</p>';
  const style = document.createElement('link');
  style.rel = 'stylesheet'; style.href = new URL('./petz.css', import.meta.url).href;
  const layer = document.createElement('div');
  layer.className = 'inta-petz-layer';
  layer.setAttribute('aria-hidden','true');
  document.head.append(style);
  document.body.append(layer);
  container.append(panel);
  const petBtn = panel.querySelector('[data-petz="pet"]');
  const toyBtn = panel.querySelector('[data-petz="toy"]');
  const closeBtn = panel.querySelector('[data-petz="close"]');
  const status = panel.querySelector('.inta-petz-status');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = new AbortController();
  const opts = { signal: listeners.signal };
  let gone = false, paused = false, pet, toy, toyTimeout, engine;
  petBtn.disabled = toyBtn.disabled = true;
  const noToy = () => {
    clearTimeout(toyTimeout); toyTimeout = undefined;
    pet?.cancelToy();
    toy?.remove(); toy = undefined;
  };
  const floorInset = () => innerHeight < 630 ? 92 : 80;
  const safeY = () => Math.max(0, innerHeight - floorInset() - 56);
  function makeCreature(position) {
    const reduced = motion.matches;
    pet = engine.create({
      layer, specId: 'inta-page-pet-' + (++sequence), floorInset, reducedMotion: reduced,
      x: Math.max(4, Math.min(position ?? innerWidth * .31, innerWidth - 62)), y: safeY(),
      onPetActivity, petzPack: { species:'cat', breed:'INTA garden cat', scale:.54, fps:7, sprites }
    });
    if (familiarity) pet.setMotive('social',Math.max(0,pet.getMotives().social-Math.min(42,6*familiarity)));
    if (!reduced) pet.playAnimation('walk');
    sync();
  }
  function rememberPlay() {
    familiarity = Math.min(100, familiarity+1);
    try { sessionStorage.setItem(sessionKey, String(familiarity)); } catch { /* play works without storage */ }
  }
  function onPetActivity(activity) {
    if (activity === 'stroke') { noToy(); rememberPlay(); status.textContent = 'Your pet is purring.'; }
    if (activity === 'lift') { noToy(); status.textContent = 'You’ve picked up your pet. Let go to set it down.'; }
    if (activity === 'drop') status.textContent = 'Four paws back down.';
  }
  function doPet() {
    if (!pet || paused || document.hidden) return;
    pet.executeNative('pet');
  }
  function tossToy() {
    if (!pet || paused || document.hidden) return;
    noToy();
    const initial = pet.getPosition().x;
    const right = innerWidth * .68, left = innerWidth * .22;
    const next = Math.max(12, Math.min(Math.abs(initial-right) > Math.abs(initial-left) ? right:left, innerWidth - 68));
    toy = document.createElement('span');
    toy.className = 'inta-petz-toy';
    toy.style.left = (next + 32) + 'px';
    toy.style.bottom = (floorInset() + 8) + 'px';
    toy.style.setProperty('--toy-roll-from', (initial-next) + 'px');
    layer.append(toy);
    status.textContent = 'Toy rolled. Your pet is going after it.';
    pet.chaseToy(next, () => {
      if (!toy) return;
      toy.dataset.caught = 'true';
      rememberPlay();
      status.textContent = 'Caught it! Your pet is playing with the toy.';
      toyTimeout = setTimeout(noToy, 2400);
    });
  }
  function sync() {
    const resting = paused || document.hidden;
    layer.hidden = resting;
    petBtn.disabled = toyBtn.disabled = resting || !pet;
    if (resting) { noToy(); pet?.pause(); }
    else pet?.resume();
  }
  function destroy() {
    if (gone) return;
    gone = true; noToy();
    pet?.destroy(); pet = undefined;
    listeners.abort(); panel.remove(); layer.remove(); style.remove(); mounted.delete(container);
  }
  function dismiss() { destroy(); onDismiss?.(); }
  petBtn.addEventListener('click', doPet, opts);
  toyBtn.addEventListener('click', tossToy, opts);
  closeBtn.addEventListener('click', dismiss, opts);
  document.addEventListener('visibilitychange', sync, opts);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && (panel.contains(document.activeElement) || event.target === layer)) {
      event.preventDefault(); dismiss();
    }
  }, opts);
  window.addEventListener('resize', () => { noToy(); pet?.positionOnFloor(); }, opts);
  motion.addEventListener('change', () => {
    if (!pet) return;
    const prior = pet.getPosition().x;
    noToy(); pet.destroy(); makeCreature(prior);
  }, opts);
  const ready = import('./assets/petz/engine.mjs').then((mod) => {
    if (gone) return false;
    engine = mod; makeCreature();
    status.textContent = familiarity ? 'Your pet remembers you in this tab.' : 'Your pet is here.';
    const help = document.createElement('p'); help.className = 'inta-petz-instructions';
    help.textContent = motion.matches ? 'Tap the pet or use Pet. Toy play stays still until you act.' : 'Click or stroke to pet. Hold right-click to carry, or hold your finger on the pet first.';
    status.after(help);
    motion.addEventListener('change', () => {
      help.textContent = motion.matches ? 'Tap the pet or use Pet. Toy play stays still until you act.' : 'Click or stroke to pet. Hold right-click to carry, or hold your finger on the pet first.';
    }, opts);
    return true;
  }).catch(() => { reportError(); return false; });
  const api = {
    spawn: () => ready, ready, dismiss, destroy,
    pause: () => { paused=true; sync(); }, resume: () => { paused=false; sync(); }
  };
  mounted.set(container, api);
  return api;
  function reportError() { if (!gone) status.textContent = 'The pet could not start. Dismiss this preview and open it again to retry.'; }
}

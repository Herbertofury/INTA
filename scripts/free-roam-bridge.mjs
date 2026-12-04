import { Howler } from 'howler';
import { Game } from './Game/Game.js';

import { installCampus } from './inta-campus.js';
import { installGarage } from './inta-garage.js';
import herbieAssets from './inta-herbie-assets.js';
import { installPerspectives } from './inta-perspectives.js';
import { nextRegion, regionId, regionNames, travelTo } from './inta-regions.js';

let campus;
let currentBuild;
let readGarage;
let activeVehicle;
let perspectives;
const parentOrigin = location.origin;
const report = (type, data = {}) => {
  if (parent !== window) parent.postMessage({ type, ...data }, parentOrigin);
};
window.addEventListener('inta-radio-panel', event => report('inta:free-roam-radio-panel', {open:event.detail === true}));
let active = true;

function renderBuild(build) {
  const name = document.querySelector('[data-inta-build]');
  const list = document.querySelector('[data-inta-build-parts]');
  currentBuild = build;
  campus?.updateBuild(build);
  name.textContent = build ? build.name : 'Choose a build in PC Builder.';
  list.replaceChildren(...(build?.parts || []).map(part => {
    const item = document.createElement('li');
    item.textContent = part.label + ' · ' + part.name;
    return item;
  }));
}

function setActive(visible) {
  const game = Game.getInstance();
  if (visible === active || !game?.rendering?.renderer) return;
  active = visible;
  game.rendering.renderer.setAnimationLoop(visible ? time => game.ticker.update(time) : null);
  if (!visible) activeVehicle?.()?.pause();
  const audio = game.audio;
  if (audio) {
    Howler.mute(!visible || audio.mute.active);
    const track = audio.playlist?.current?.sound;
    if (visible && !audio.mute.active && track && !track.playing()) track.play();
    else if (!visible) track?.pause();
  }
}

window.addEventListener('message', event => {
  if (event.source !== parent || event.origin !== parentOrigin || event.data?.type !== 'inta:free-roam-state') return;
  setActive(event.data.visible === true && !document.hidden);
  if (event.data.visible) renderBuild(event.data.build);
});
window.addEventListener('inta-world-ready', () => {
  const game = Game.getInstance();
  const coast = game.intaRegion;
  if (coast) {
    const map = game.modals.items.get('map');
    map.events.on('open', () => report('inta:free-roam-coast-map', {open:true}));
    map.events.on('close', () => report('inta:free-roam-coast-map', {open:false}));
  }
  game.ticker.wait(1, () => {
    if (!coast) {
      campus = installCampus(game, destination => report('inta:free-roam-navigate', { destination }));
      campus.updateBuild(currentBuild);
    }
    readGarage = installGarage(game,coast?.bay,() => activeVehicle?.()?.customization);
    perspectives = installPerspectives(game, () => activeVehicle?.());
    if (Object.keys(herbieAssets.configurations).length) import('./inta-herbie.js').then(({installHerbie}) => {
      activeVehicle = installHerbie(game);
    }).catch(error => console.error('Could not load the Herbie controls', error));
  });
  document.querySelectorAll('[data-inta-region]').forEach(button => {
    button.textContent = nextRegion === 'mainland' ? 'Return to mainland' : `Travel to ${regionNames[nextRegion]}`;
    button.hidden = false;
  });
  document.querySelector('[data-inta-coast-coordinates]').hidden = !coast;
  window.render_game_to_text = () => JSON.stringify({
    region: coast?.describe() ?? {id:regionId,size:game.terrain.size},
    position: game.player.position.toArray(), landmark: document.documentElement.dataset.intaLandmark,
    stations: Number(document.documentElement.dataset.intaStations || 0),
    stationSigns: campus?.describe(),
    landmarkPositions: game.world.areas?.landing?.intaBrandBodies?.map(body => body.translation()),
    landmarkDynamicCount: game.world.areas?.landing?.intaBrandBodies?.filter(body => !body.isFixed()).length,
    landingCrates: game.world.explosiveCrates?.items.filter(({reference}) =>
      Math.hypot(reference.position.x - 47, reference.position.z - 38.5) <= 1.2).length,
    explosiveCrates: game.world.explosiveCrates?.items.length,
    timelineYear: game.world.areas?.career?.year.current,
    dayProgress: game.dayCycles.progress,
    driving: game.player.accelerating,
    garage: readGarage?.(),
    perspective: perspectives?.describe(),
    vehicle: activeVehicle?.()?.describe(),
  });
  report('inta:free-roam-ready');
}, { once: true });
window.addEventListener('inta-world-error', () => {
  if (regionId === 'mainland') { report('inta:free-roam-error'); return; }
  const cover = document.querySelector('[data-inta-crossing]');
  cover.querySelector('p').textContent = 'Juniper Coast could not load.';
  cover.querySelector('button').hidden = false;
  cover.hidden = false;
  cover.querySelector('button').focus();
}, { once: true });
document.addEventListener('click', event => {
  if (event.target.closest('[data-inta-region]')) travelTo();
  if (event.target.closest('[data-inta-story]')) {
    const game = Game.getInstance();
    game.menu.close();
    game.modals.open('inta-story');
  }
  const destination = event.target.closest('[data-inta-destination]')?.dataset.intaDestination;
  if (destination) report('inta:free-roam-navigate', { destination });
});

let radioEscape = false;
let pointerReleasedAt = -Infinity;
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement) pointerReleasedAt = performance.now();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && (document.pointerLockElement || document.querySelector('[data-inta-radio-dialog]:modal'))) radioEscape = true;
}, {capture:true});
document.addEventListener('keyup', event => {
  if (event.key !== 'Escape') return;
  if (!radioEscape && performance.now() - pointerReleasedAt > 275 && !Game.getInstance()?.modals?.current) report('inta:free-roam-escape');
  radioEscape = false;
});

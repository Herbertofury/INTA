import {armaments} from './pinball-siege.mjs';
import {capacity} from './pinball-reactors.mjs';
import {strength} from './pinball-thrust.mjs';
import {readStation} from './pinball-station.mjs';
import {portButton} from './pinball-port.mjs';

// Each emitter is shown by its actual shot pattern. The five buttons stay
// inside the cabinet so fullscreen, gamepad and touch all use one selector.
const patterns={
  pulse:['Pulse','Fast, single shots','M16 3v4m0 4v5m0 4v4M10 12q-4 5 0 10m12-10q4 5 0 10'],
  lance:['Lance','Pierces a second target','M16 3v22M12 8l4-5 4 5M9 13h4m6 0h4M9 20h4m6 0h4'],
  fan:['Arc','Three shots in a fan','M16 4v12M4 9l8 10M28 9l-8 10M3 15l1-6 5 1m14 0 5-1 1 6'],
  bank:['Prism','Two bounces, each stronger','M7 3L25 10 8 17l8 8M6 13v8m20-15v8M7 3l2 5m-2-5h6'],
  chain:['Storm','Links up to three targets','M16 23l-4-6 11-6-6-6M8 4l4 13m4 6 7-2M8 2a2 2 0 1 1 0 4 2 2 0 1 1 0-4m16 7a2 2 0 1 1 0 4 2 2 0 1 1 0-4']
};
const crest={
  rally:['Score run','Three balls','M10 4h12v9a6 6 0 0 1-12 0zM9 7H4v2q0 7 7 7M23 7h5v2q0 7-7 7M16 19v6m-6 3h12m-9-3h6'],
  raid:['Raid a ship','Recruit allies','M12 18Q14 7 28 4q-3 14-14 16l-2-2zM14 12h-4l-6 5 7-1m9 3v4l-5 5 1-7M9 22l-5 5m7-3-1 3M19 12a1 1 0 1 0 2 0 1 1 0 0 0-2 0'],
  walk:['Fuel run','On foot','M9 24H6V9l6-5h8l6 5v15h-3l-3 4H12l-3-4zM9 13l3-3h8l3 3-1 6H10l-1-6zM4 15v6m24-6v6M14 24h4'],
  duel:['Duel Danger','Time attack','M15 14C10 8 8 6 3 5l1 10 6 2-4 2v7l7-4m4-8C22 8 24 6 29 5L28 15l-6 2 4 2v7l-7-4M16 13l-3 5 3 9 3-9-3-5zM12 6l4 4 4-4'],
  'fit-suit':['Flight suit','Iona Vale','M10 9V5l6 3 6-3v4l5 3 1 7-6 2v6H10v-6l-6-2 1-7zM10 9l6 5 6-5m-12 9 6 3 6-3M16 14v7']
};
const glyph=path=>`<svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${path}"/></svg>`;
export function bridge(s,storage,checkpoints,view3d){
  const gear=Object.entries(armaments).map(([id,w])=>`<button type="button" data-weapon="${id}"
    style="--ink:${w.color}" title="${w.description}" aria-label="${w.name}" aria-pressed="false">
    ${glyph(patterns[id][2]+'M12 27a4 4 0 1 0 8 0 4 4 0 0 0-8 0')}<span>${patterns[id][0]}</span></button>`).join('');
  const extra=Object.entries(crest).map(([action,[name,sub,mark]])=>
    `<button type="button" data-${action} ${action==='fit-suit'&&!view3d?'hidden':''}>
      ${glyph(mark)}<span>${name}<small>${sub}</small></span></button>`).join('');
  return `<section class="inta-bridge" aria-label="Packet Pinball launch deck">
    <div class="inta-bridge-main">
      <h4><span>Packet</span> <span>Pinball</span></h4>
      <div class="inta-bridge-hint">Flip to reload. Aim down to kick the ball up.</div>
      <button type="button" class="inta-arcade-primary" data-fleet-deploy="${s.siege.armament}">Launch fleet run
      ${glyph('M7 16h18m-7-7 7 7-7 7')}</button>
      <div data-arsenal role="group" aria-label="Starting weapon">
        <strong data-weapon-name></strong><span data-weapon-description></span>
        <div class="inta-bridge-kit">${gear}</div>
        <div data-weapon-stats aria-live="polite"></div>
      </div>
    </div>
    <div class="inta-bridge-orbit">${portButton(storage,s)}
      ${checkpoints?`<div class="inta-resume-list" role="group" aria-label="Continue a saved run">${checkpoints}</div>`:''}
    </div>
    <div class="inta-bridge-options">${extra}</div>
  </section>`;
}
export function updateKit(overlay,s,storage){
  const bar=overlay.querySelector('[data-arsenal]');
  if(!bar)return;
  const key=s.siege.armament,w=armaments[key],port=readStation(storage);
  const siege={...s.siege,stowage:port.levels.chamber||0};
  const kick=strength({siege,fleet:s.fleet,fit:port.levels});
  const pull=port.levels.drive&&port.pull;
  const hint=overlay.querySelector('.inta-bridge-hint');
  hint.textContent=pull?'Flip to reload. Aim up to pull the ball higher.':'Flip to reload. Aim down to kick the ball up.';
  const name=bar.querySelector('[data-weapon-name]');
  name.textContent=w.name;bar.style.setProperty('--tone',w.color);
  bar.querySelector('[data-weapon-description]').textContent=patterns[key][1];
  const ammo=capacity(siege),rate=(1/w.delay).toFixed(1);
  bar.querySelector('[data-weapon-stats]').innerHTML=`
    <span>${pull?'Pull':'Kick'} <b>${kick}</b></span><span>Ammo <b>${ammo}</b></span><span><b>${rate}</b> shots/s</span>`;
  for(const b of bar.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.weapon===key));
}

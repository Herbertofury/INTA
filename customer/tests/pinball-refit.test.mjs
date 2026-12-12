import test from 'node:test';
import assert from 'node:assert/strict';
import {createPinballState} from '../arcade.js';
import {refitPlans} from '../pinball-refit.mjs';
import {chooseSiegeUpgrade,createSiege,redraft,siegeUpgrades} from '../pinball-siege.mjs';
import {capacity} from '../pinball-reactors.mjs';
import {strength} from '../pinball-thrust.mjs';
import {dismount,stepDeck,tools} from '../pinball-boarding.mjs';
import {roomFor} from '../pinball-rooms.mjs';

function flight(upgrades={},challenge=false){
  const s=createPinballState();
  s.fleet={index:0,captured:[0,0],challenge};
  s.siege=Object.assign(createSiege(113),{armament:'pulse',upgrades});
  return s;
}
function suit(upgrades,challenge=false){
  const s=flight(upgrades,challenge);
  dismount(s);
  s.deck.drones.length=0;
  return s;
}
function tick(s,n=1,keys={}){
  for(let j=0;j<n;j++)stepDeck(s,1/120,keys);
}
function target(d,x,z,hp=8){
  const e={i:d.serial++,x,z,h:1.55,r:.54,stun:40,type:'skate',hp,max:hp};
  d.drones.push(e);return e;
}

test('all eleven craft cards report both uses and the total after refitting',()=>{
  const s=flight({vector:1,shield:2,magazine:1});
  s.siege.maxHull=140;s.siege.stowage=2;
  s.siege.choices=Object.keys(siegeUpgrades).filter(k=>k!=='repair');
  const plans=refitPlans(s);
  assert.equal(plans.length,11);
  assert.equal(new Set(plans.map(p=>p.title)).size,11);
  for(const plan of plans){
    assert.ok(plan.ball&&plan.suit&&plan.title);
    assert.doesNotMatch(JSON.stringify(plan),/undefined|NaN/);
  }
  const item=key=>plans.find(p=>p.key===key);
  assert.ok(item('vector').ball.includes(strength(s)+35));
  assert.ok(item('magazine').ball.includes(capacity(s.siege)+2));
  assert.match(item('shield').ball,/160/);
  assert.match(item('shield').suit,/Block 3/);
});

test('a bounty redraw replaces the complete tray once, respects caps and deploys the chosen chip',()=>{
  for(let j=0;j<99;j++){
    const s=flight({vector:3,split:1}),g=s.siege,first=['escort','shatter','shield'];
    Object.assign(g,{seed:j,stage:'draft',choices:first});
    assert.equal(redraft(s),false);
    g.redraft=true;
    assert.ok(redraft(s));
    const chosen=g.choices.slice();
    assert.equal(new Set(chosen).size,3);
    assert.ok(chosen.every(key=>![...first,'repair','vector','split'].includes(key)));
    assert.equal(redraft(s),false);
    assert.deepEqual(g.choices,chosen);
    assert.equal(chooseSiegeUpgrade(s,'escort'),false);
    assert.ok(chooseSiegeUpgrade(s,chosen[1]));
    assert.equal(s.deck.gear[chosen[1]],1);
    assert.equal(g.wave,2);assert.equal(redraft(s),false);
  }
});

test('feed, magazine and shield recharge Wave, add fuel time and absorb only the promised hits',()=>{
  const s=suit({feed:2,magazine:2,shield:1}),d=s.deck;
  d.charge=d.safe=0;tick(s,120);
  assert.ok(Math.abs(d.charge-6.2)<1e-8);
  const orb=()=>d.orbs.push({x:d.x,z:d.z,h:1,vx:0,vz:0,vy:0,dmg:22,expires:5});
  orb();tick(s);
  assert.equal(d.barrier,0);assert.equal(d.shield,100);
  tick(s,46);orb();tick(s);assert.equal(d.shield,78);
  Object.assign(d.cells[0],{x:d.x,z:d.z,y:0});tick(s);
  assert.equal(d.wave,1);assert.equal(d.overdrive,d.t+4);
});

test('firing on foot applies the equipped capacitor, vents and split, conserving the centre shot',()=>{
  const s=suit({capacitor:2,vent:2,split:1}),d=s.deck;
  const e=target(d,0,1);
  tick(s,1,{tapFire:true,manual:true});
  assert.equal(d.traces.length,2);assert.equal(d.critical,1);
  assert.equal(e.hp,8-(tools.pulse.hit+2+Math.ceil(tools.pulse.hit*.66)));
  assert.ok(Math.abs(d.cool-tools.pulse.period/1.12)<1e-8);
});

test('one Starburst hop cannot recurse and siphon restores exactly three per kill',()=>{
  const s=suit({shatter:1,siphon:1}),d=s.deck;
  d.shield=53;target(d,0,3,1);target(d,.94,3,1);
  const other=target(d,2.1,3,1);
  tick(s,1,{tapFire:true,manual:true});
  assert.equal(d.kills,2);assert.equal(d.shield,59);
  assert.equal(other.hp,1);
  assert.equal(d.traces.filter(t=>t.style==='arc').length,1);
});

test('escort checks the firing line from its own muzzle before contributing',()=>{
  const s=suit({escort:2}),d=s.deck;
  const [x,z]=roomFor(d).towers[0];
  d.x=x-1.21;d.z=z+4;
  const e=target(d,x,z-3);
  tick(s,110);assert.equal(d.pod.shots,0);assert.equal(e.hp,8);
  e.x=d.x;e.z=d.z+2;
  tick(s,20);assert.equal(d.pod.shots,1);assert.equal(e.hp,6);
  tick(s,112);assert.equal(d.pod.shots,2);
});

test('vector increases dash travel, impact raises collision damage, challenges keep stock kit',()=>{
  const gear={impact:2,vector:3,shield:3,escort:3};
  const go=challenge=>{
    const s=suit(gear,challenge),d=s.deck;
    const e=target(d,0,d.z-.98,22);e.stun=0;
    tick(s,14,{charge:true});
    return {hp:e.hp,d};
  };
  const enhanced=go(false),stock=go(true);
  assert.equal(enhanced.hp,9);assert.equal(stock.hp,15);
  assert.ok(enhanced.d.z<stock.d.z-.5);
  assert.equal(stock.d.barrier,0);assert.equal(stock.d.pod,undefined);
});

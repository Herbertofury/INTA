import test from 'node:test';
import assert from 'node:assert/strict';
import {createPinballState} from '../arcade.js';
import {createSiege} from '../pinball-siege.mjs';
import {dismount,stepDeck,frames} from '../pinball-boarding.mjs';
import {roomFor,hatch,blocked} from '../pinball-rooms.mjs';
import {breaks,grabTarget} from '../pinball-salvage.mjs';
function duel(type='skate'){
  const s=createPinballState();s.fleet={index:0};s.siege=createSiege();
  dismount(s);const d=s.deck,e=d.drones[0];
  d.drones=[e];d.shield=43;d.dash=.45;
  const f=frames[type];
  Object.assign(e,{type,x:d.x,z:d.z-2.4,h:1.6,hp:f.hp,max:f.hp,r:f.r});
  return {s,d,e,room:roomFor(d)};
}
test('the suit cannot reach through solid cover, outside the forward cone, or above its reach',()=>{
  const {d,e,room}=duel();
  assert.equal(grabTarget(d,room),e);
  e.z=d.z+1;assert.equal(grabTarget(d,room),null);
  e.z=d.z-1;e.h=d.y+3.61;
  assert.equal(grabTarget(d,room),null);
  e.h=d.y+1.55;
  const [x,z,r]=room.towers[0];
  d.x=e.x=x;d.z=z+r+.4;e.z=z-r-.37;e.r=.8;
  assert.ok(!blocked(room,d.x,d.z));
  assert.equal(grabTarget(d,room),null);
});
for(const type of Object.keys(breaks))test(type+' gives one reward across camera change, held inputs and re-entry',()=>{
  const {s,d,e,room}=duel(type);
  if(type!=='skate'){
    assert.equal(grabTarget(d,room),null);
    e.stun=2;
  }
  assert.equal(grabTarget(d,room),e);
  stepDeck(s,1/120,{tapRip:true});
  assert.ok(d.execution);
  for(let j=0;j<165;j++){
    if(j===33)d.camera='third';
    stepDeck(s,1/120,{rip:true,fire:true});
    assert.ok(!blocked(room,d.x,d.z));
  }
  assert.equal(d.kills,1);assert.equal(d.finishes,1);
  assert.equal(d.wrecks.length,1);
  assert.equal(d.execution,null);
  assert.equal(d.shield,type==='danger'?85:type==='warden'?97:67);assert.equal(d.dash,0);
  assert.equal(s.score,(type==='danger'?3200:type==='warden'?1200:150)+breaks[type].reward);
  const n=type==='danger'?8:type==='warden'?4:2;
  assert.equal(d.reclaimed,n);
  assert.equal(s.events.filter(e=>e.type==='deck-rip').length,1);
  Object.assign(d,{cells:[],x:hatch.x,z:hatch.z});
  stepDeck(s,1/120,{});
  assert.equal(s.deck,null);assert.equal(s.siege.overload,type==='danger'?14:n);
});
test('a failed attempt consumes no charge, a real attack opens a heavy frame',()=>{
  const {s,d,e}=duel('sentinel');
  stepDeck(s,1/120,{tapRip:true});
  assert.equal(d.execution,null);assert.equal(d.charge,100);
  stepDeck(s,1/120,{tapWave:true});
  assert.equal(d.grab,e.i);assert.equal(e.hp,2);
  stepDeck(s,1/120,{tapRip:true});
  assert.ok(d.execution);
  for(let i=0;i<1700;i++)stepDeck(s,1/120,{});
  assert.equal(d.wrecks.length,0);
  assert.ok(d.t>d.safe);
});

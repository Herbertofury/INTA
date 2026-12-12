import test from 'node:test';
import assert from 'node:assert/strict';
import {createPinballState} from '../arcade.js';
import {createSiege} from '../pinball-siege.mjs';
import {dismount,stepDeck} from '../pinball-boarding.mjs';
import {readMedals,awardFoil,readDuels,saveDuel,duelKey,duelMoves,prepareDuel} from '../pinball-duel.mjs';
import {storeFleetCheckpoint} from '../pinball-fleet.mjs';
import {atWing} from '../pinball-danger.mjs';

function duel(index=0){
  const s=createPinballState();
  s.phase='playing';s.siege=createSiege(48);s.fleet={index,challenge:true,captured:[0,0]};
  dismount(s);const d=s.deck;prepareDuel(d);
  return {s,d,e:d.drones[0],q:d.duel};
}
function run(s,n,input={}){for(let i=0;i<n;i++)stepDeck(s,1/120,input);}
test('only the chosen opponent loads, the presentation holds the clock, and the hatch never cancels the duel',()=>{
  for(const index of [0,2]){
    const {s,d,q,e}=duel(index);
    assert.equal(e.hp,index?64:48);assert.equal(d.drones.length,1);assert.equal(e.type,'danger');
    d.z=10;
    run(s,9000,{fire:true});assert.equal(d.t,0);assert.equal(d.shots,0);
    q.preview=false;run(s,260,{fire:true});
    assert.equal(s.deck,d);assert.equal(e.hp,e.max);assert.ok(e.ward);
    assert.ok(d.shots>0);assert.ok(s.events.some(e=>e.type==='deck-guard'));
    assert.equal(s.siege.overload||0,0);
  }
});
test('a timed Wave opens the guard, a knockout ends the duel once and the final record includes the contact time',()=>{
  const {s,d,q,e}=duel();q.preview=false;
  run(s,80,{fire:true});assert.ok(e.ward);
  run(s,1,{nova:true});assert.ok(!e.ward);assert.ok(e.stun>d.t);
  run(s,750,{fire:true});
  assert.equal(q.result.won,true);assert.equal(q.result.finish,'Knockout');
  assert.ok(q.result.ms<d.t*1000-500);
  assert.equal(s.events.filter(e=>e.type==='duel-complete').length,1);
  const time=d.t;
  run(s,500);assert.equal(d.t,time);
});
test('aim at the glowing hinge to shear a wing through the guard and expose the core',()=>{
  const {s,d,e,q}=duel(2);q.preview=false;
  for(let j=0;j<4;j++){
    const p=atWing(e,1);
    d.yaw=Math.atan2(p.x-d.x,d.z-p.z);d.pitch=Math.atan2(p.h-1.55,Math.hypot(p.x-d.x,p.z-d.z));
    run(s,1,{manual:true,fire:true});run(s,14);
  }
  assert.equal(e.lost,2);assert.ok(!e.ward);assert.ok(e.stun>d.t);
});
test('even if the clock expires during the grab the finisher completes and registers the initiating frame',()=>{
  const {s,d,e,q}=duel();q.preview=false;d.t=q.limit-.02;
  e.x=d.x;e.z=d.z-2;e.h=2.16;e.fire=d.t+2;
  run(s,1,{nova:true});
  run(s,1,{rip:true});
  assert.equal(d.execution.type,'danger');
  run(s,38);assert.equal(q.result,undefined);
  run(s,280);assert.equal(q.result.won,true);
  assert.ok(q.result.ms<60000&&q.result.ms>59980);assert.equal(q.result.finish,'Wingbreaker');
});
test('one suit, one clock and no silent respawn',()=>{
  const a=duel(2);a.q.preview=false;a.d.t=a.q.limit-1/240;
  run(a.s,3);assert.equal(a.q.result.finish,'Time up');
  const b=duel();b.q.preview=false;
  run(b.s,120*64);assert.equal(b.q.result.finish,'Suit down');
  assert.equal(b.d.falls,1);assert.equal(b.d.shield,0);assert.equal(b.d.respawn,0);
});
test('finishers are per arena, only faster wins update the time and no duel can replace a fleet checkpoint',()=>{
  let str='[';
  const storage={setItem(k,v){assert.equal(k,duelKey);str=v;},getItem(k){assert.equal(k,duelKey);return str;}};
  assert.deepEqual(readDuels(storage),[{ms:0,mask:0},{ms:0,mask:0}]);
  for(const index of [0,2]){
    const {s,d,q}=duel(index);
    for(const [i,[finish]] of duelMoves.entries()){
      q.result={won:true,ms:1052+index+i,finish};
      assert.equal(saveDuel(storage,d).record,i===0);
    }
    const before=str;
    q.result={won:false,ms:1,finish:'Suit down'};saveDuel(storage,d);
    storeFleetCheckpoint(storage,s);
    assert.equal(str,before);assert.deepEqual(readDuels(storage)[+d.late],{ms:1052+index,mask:15});
  }
  str='[{"ms":-5,"mask":255},{"ms":45100,"mask":-4}]';
  assert.deepEqual(readDuels(storage),[{ms:0,mask:0},{ms:0,mask:0}]);
  const {d,q}=duel();q.result={won:true,ms:2000,finish:'Wingbreaker'};
  assert.ok(saveDuel(null,d).unsaved);
});
test('each technique unlocks one suit inlay, including campaign grabs, with no duplicate rewards',()=>{
  const data=new Map(),store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  assert.equal(awardFoil(store,'Knockout'),0);
  assert.equal(awardFoil(store,'Wingbreaker'),1);
  assert.equal(awardFoil(store,'Wingbreaker'),1);
  assert.equal(awardFoil(store,'Reversal'),9);
  const {d,q}=duel(2);
  q.result={won:true,finish:'Meltdown',ms:1525};saveDuel(store,d);
  assert.equal(readMedals(store),13);
  assert.equal(awardFoil(store,'Last feather'),15);
  assert.equal(awardFoil(null,'Meltdown',1),5);
});

test('the elite shield links to the actual lift plates, holds against gunfire and breaks only once',()=>{
  const {s,d,e,q}=duel(2);
  q.preview=false;run(s,1,{nova:true});run(s,200,{fire:true});
  assert.equal(e.links,2);assert.equal(e.hp,32);
  assert.deepEqual(q.links.map(({x,z})=>[x,z]),[[-8.1,4.3],[8.1,4.3]]);
  run(s,38,{forward:true,fire:true});run(s,112,{right:true,fire:true});
  assert.equal(e.hp,32);assert.equal(e.links,1);assert.ok(d.vy>0);
  run(s,224,{left:true});
  assert.equal(e.links,0);assert.ok(!e.ward&&e.stun>d.t&&e.cracked);
  assert.equal(d.charge,100);
  run(s,330,{fire:true});assert.equal(q.result.won,true);
  for(const type of ['deck-linked','deck-unlink','deck-unlocked'])assert.equal(s.events.filter(e=>e.type===type).length,1);
});
test('a reflected burst cannot break both pylons in a single contact',()=>{
  const {s,d,e,q}=duel(2);q.preview=false;
  run(s,1,{nova:true});run(s,200,{fire:true});
  function reflected(){
    d.orbs.push({type:'danger',friendly:true,source:e.i,x:e.x,z:e.z,h:e.h,vx:0,vz:0,vy:0,expires:d.t+1,dmg:18});
  }
  reflected();reflected();run(s,4);assert.equal(e.links,1);
  run(s,70);reflected();run(s,1);assert.equal(e.links,0);
});

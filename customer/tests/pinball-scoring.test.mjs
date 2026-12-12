import assert from 'node:assert/strict';
import test from 'node:test';
import {createPinballState,launchPinball,stepPinball} from '../arcade.js';
import {createSiege,stepSiege} from '../pinball-siege.mjs';
import {ships,storeFleetCheckpoint,readFleetCheckpoint,restoreFleetCheckpoint} from '../pinball-fleet.mjs';
import {breach,syncCores} from '../pinball-reactors.mjs';
import {createRailPhysics} from '../pinball-physics.mjs';
import {createTour,cards,shotPaid,sendWave,runTour,capsules,capsuleShot} from '../pinball-scoring.mjs';

function play(league=false,ship=0){
  const s=createPinballState();
  s.fleet={index:ship,captured:[0,0]};
  s.tour=createTour(league);
  s.siege=createSiege(365);s.siege.armament='pulse';s.siege.wave=1+ship*2;
  s.balls=league?3:5;
  launchPinball(s);
  return s;
}
test('the quiet phase charges no idle time and starts each invasion exactly once',()=>{
  const s=play(),t=s.tour;
  assert.equal(t.remaining,24);
  for(let i=0;i<600;i++)stepSiege(s,1/24,{});
  assert.equal(t.remaining,24);assert.equal(s.siege.spawned,0);
  s.inShooter=false;
  stepSiege(s,1,{});
  assert.equal(t.remaining,23);
  s.phase='returning';stepSiege(s,2,{});
  assert.equal(t.remaining,23);assert.equal(sendWave(s),false);
  s.phase='playing';
  s.deck={};assert.equal(runTour(s,12),false);assert.equal(sendWave(s),false);
  s.deck=null;s.fleet.flight={};assert.equal(runTour(s,12),false);
  s.fleet.flight=null;s.fleet.visit={};assert.equal(runTour(s,12),false);
  s.fleet.visit=null;
  assert.equal(t.remaining,23);
  for(let i=0;i<23*60+2;i++)stepSiege(s,1/60,{});
  assert.equal(t.scoring,false);
  assert.equal(sendWave(s),false);
  for(let i=0;i<41;i++)stepSiege(s,1/60,{});
  assert.equal(s.siege.spawned,3);
  assert.equal(s.events.filter(e=>e.type==='defend').length,1);
  s.siege.wave=2;s.siege.spawned=0;s.siege.enemies=[];
  assert.ok(runTour(s,1));assert.equal(t.remaining,19);
  assert.ok(sendWave(s));assert.equal(s.siege.nextSpawn,s.siege.elapsed+.61);
  assert.equal(runTour(s,50),false);
});
test('all six contracts have two routes, pay once and rotate in Score Run',()=>{
  for(let i=0;i<cards.length;i++)for(let route=0;route<2;route++){
    const s=play(true),t=s.tour;t.card=i;
    s.inShooter=false;s.t=1;s.multiplier=2;
    const [kind,count]=cards[i].lines[route];
    const hit=y=>shotPaid(s,kind==='coil'?'orbit-exit':kind==='skyway'?'prism-split':kind,0,y);
    for(let j=0;j<count-1;j++)hit(-221);
    if(kind==='spinner')hit(-221);
    assert.equal(t.paid,false);
    hit(-656);hit(-656);
    assert.equal(t.completions,1);
    assert.equal(s.score,cards[i].value*2);
    assert.equal(t.bonus,s.score);assert.ok(t.paid);
    assert.equal(sendWave(s),false);
    s.t+=2.36;runTour(s,.01);
    assert.equal(t.card,(i+1)%6);assert.ok(!t.paid);
    assert.deepEqual(t.counts,[0,0]);assert.equal(t.remaining,null);
  }
});
test('physical wire rides collect both capsule banks and feed the same multiball on both solvers',t=>{
  const world=createRailPhysics();t.after(()=>world.destroy());
  for(const physics of [null,world]){
    const s=play(true),tour=s.tour;s.physics=physics;s.inShooter=false;
    for(const side of [0,1]){
      const x=side?355:91;
      s.ball={x,y:401,vx:0,vy:-570};
      for(let i=0;i<180;i++){
        stepPinball(s,1/120);
        if(!s.orbit&&i>2)break;
      }
      assert.equal(s.orbit,null);
      assert.equal(tour.capsules,(side+1)*5);
    }
    assert.equal(tour.full,2);assert.equal(tour.best,10);
    assert.deepEqual(tour.banks,[0,0]);
    assert.equal(s.events.filter(e=>e.type==='dual-bank').length,1);
    assert.equal(s.echoes.length,2);assert.equal(s.siege.spawned,0);
    assert.equal(s.events.filter(e=>e.type==='multiball').length,1);
    assert.ok(s.score>=15000);
  }
});
test('a capsule cannot be farmed by hovering, tilting, riding the plunger or crossing ships',()=>{
  const s=play(true),p=capsules[0][0];
  Object.assign(s.ball,p);
  const touch=()=>capsuleShot(s,s.ball,()=>{});
  touch();assert.equal(s.tour.capsules,0);
  s.inShooter=false;s.tiltUntil=5;touch();
  s.t=5;s.fleet.departure=true;touch();
  s.fleet.departure=false;s.fleet.visit={};touch();
  assert.equal(s.tour.capsules,0);
  s.fleet.visit=null;touch();s.t+=5;touch();
  assert.equal(s.tour.capsules,1);
});
test('rank bonuses preserve progress on landing, old and malformed optional fields cannot steal a save',()=>{
  const s=play();s.siege.hull=60;s.focus=0;
  s.t=6;s.score=16800;
  shotPaid(s,'gate',s.score,440);
  const t=s.tour;assert.equal(t.rank,3);assert.equal(t.points,450);
  assert.equal(t.goal,8750);assert.equal(s.focus,1);assert.equal(s.siege.hull,67);
  assert.equal(s.siege.overload,2);assert.equal(s.saveUntil,18);assert.equal(s.overdriveUntil,24);
  const storage={setItem(k,v){this[k]=JSON.parse(v);this.data=this[k];},getItem(){return JSON.stringify(this.data);}};
  storeFleetCheckpoint(storage,s);
  const restored=createTour(false,readFleetCheckpoint(storage));
  assert.equal(restored.rank,t.rank);assert.equal(restored.points,t.points);assert.equal(restored.goal,t.goal);
  for(const fields of [{rank:undefined,points:undefined},{rank:10,points:1},{rank:1,points:5450},{rank:-1,points:-1},{rank:2.5,points:12}]){
    Object.assign(storage.data,fields);
    const old=readFleetCheckpoint(storage);
    assert.equal(old.score,16800);assert.equal(old.rank,0);assert.equal(old.points,0);
  }
});
test('in scoring mode Nova saves a live ball and summons echoes without an invasion',()=>{
  const s=play(true,2);s.inShooter=false;s.siege.flux=100;s.saveUntil=0;
  stepSiege(s,.01,{nova:true});
  assert.equal(s.echoes.length,2);assert.equal(s.siege.flux,0);assert.equal(s.saveUntil,6);
  for(let i=0;i<7200;i++)stepSiege(s,1/60,{});
  assert.equal(s.siege.spawned,0);assert.equal(s.siege.stage,'combat');
});

test('shortcut routes maintain independent checkpoints and a private run cannot affect them',()=>{
  const map=new Map();
  const storage={setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k),removeItem:k=>map.delete(k)};
  for(const [i,slot] of ['fleet','raid','fuel'].entries()){
    const s=play(false,i);s.fleet.slot=slot;s.score=16000*(i+1);
    storeFleetCheckpoint(storage,s);
  }
  assert.equal(map.size,3);
  const league=play(true);
  storeFleetCheckpoint(storage,league);
  const duel=play();duel.fleet.challenge=true;storeFleetCheckpoint(storage,duel);
  storeFleetCheckpoint(storage,duel,'invalid');
  assert.equal(map.size,3);
  assert.equal(readFleetCheckpoint(storage).score,16000);
  assert.equal(readFleetCheckpoint(storage,'raid').score,32000);
  assert.equal(readFleetCheckpoint(storage,'fuel').score,48000);
  assert.equal(readFleetCheckpoint(storage,'invalid'),null);
  storeFleetCheckpoint(storage,null,'raid');
  assert.equal(readFleetCheckpoint(storage,'raid'),null);
  assert.equal(readFleetCheckpoint(storage,'fuel').index,2);
  assert.equal(readFleetCheckpoint(storage).index,0);
});

test('returning to a ship restores its second wave, individual cells and every charged volley',()=>{
  const storage={setItem(k,v){this[k]=v;},getItem(k){return this[k];}};
  for(const index of [0,1,2]){
    const s=play(false,index),g=s.siege;
    const cells=syncCores(s,ships[index]);
    breach(s,cells[0],25);breach(s,cells[2],12);
    g.wave++;g.overload=83;g.hull+=5;g.flux=100;g.upgrades.magazine=2;
    s.fleet.fuel=index===2?5:1;s.score=24300;
    const live=structuredClone(g.cores),count=s.events.length;
    storeFleetCheckpoint(storage,s);
    assert.deepEqual(g.cores,live);assert.equal(s.events.length,count);
    const record=readFleetCheckpoint(storage),next=play(false);
    restoreFleetCheckpoint(next,record);
    assert.equal(next.siege.wave,2*index+2);assert.equal(next.score,24300);
    assert.equal(next.siege.overload,83);assert.equal(next.siege.flux,100);
    assert.equal(next.fleet.index,index);assert.equal(next.fleet.fuel,s.fleet.fuel);
    assert.equal(next.siege.coreRoom,ships[index].id);
    assert.deepEqual(syncCores(next,ships[index]).map(c=>c.hp),[0,25,43]);
    assert.deepEqual(syncCores(s,ships[index]),next.siege.cores.map((c,i)=>({...c,at:live[i].at})));
    next.siege.upgrades.magazine++;next.fleet.captured[0]=1;
    assert.equal(record.upgrades.magazine,2);assert.equal(record.captured[0],0);
  }
});

test('old docks and damaged checkpoints cannot skip a mission, revive cores or inject damage',()=>{
  const storage={setItem(k,v){this.record=JSON.parse(v);},getItem(){return JSON.stringify(this.record);}};
  for(const index of [0,2]){
    const s=play(false,index);
    s.siege.hull=80;storeFleetCheckpoint(storage,s);
    const record=storage.record;
    delete record.coreHp;delete record.wave;
    assert.equal(readFleetCheckpoint(storage).wave,index*2+1);
    record.wave=index*2+2;
    assert.equal(readFleetCheckpoint(storage).wave,index*2+1);
    record.wave=9;record.fuel=5;
    for(const invalid of [[0,10,70],[80],[-1,25,56],[25,25,31],[25,'5',50],null]){
      record.coreHp=invalid;
      const restored=readFleetCheckpoint(storage),next=play(false);
      assert.equal(restored.wave,index*2+1);assert.equal(restored.coreHp,null);
      restoreFleetCheckpoint(next,restored);
      assert.deepEqual(next.siege.cores.map(c=>c.hp),[20,20,40]);
    }
  }
});

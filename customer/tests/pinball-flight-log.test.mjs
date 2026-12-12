import test from 'node:test';
import assert from 'node:assert/strict';
import {createPinballState,stepPinball} from '../arcade.js';
import {createSiege} from '../pinball-siege.mjs';
import {createTour} from '../pinball-scoring.mjs';
import {boardFlight,postScore,readStation} from '../pinball-station.mjs';
import {ships,readFleetCheckpoint,storeFleetCheckpoint,restoreFleetCheckpoint} from '../pinball-fleet.mjs';
import {logCounters,dockSortie,logFlight,readFlights} from '../pinball-flight-log.mjs';
import {cabinetStorage} from '../pinball-saves.mjs';
import {createRailPhysics} from '../pinball-physics.mjs';
import {PINBALL} from '../pinball-table.mjs';

function fresh(league=false){
  const s=createPinballState();
  s.tour=createTour(league);s.siege=createSiege(43);s.siege.armament='chain';
  s.fleet={index:0,captured:[0,0]};
  return s;
}
const storage=()=>cabinetStorage(()=>{throw new Error('localStorage unavailable');});

test('a docked voyage carries lifetime tricks, reloads, door actions and the right station tally',()=>{
  const s=fresh(),save=storage();
  boardFlight(save,s);
  s.score=20890;
  Object.assign(s.siege,{shots:38,reloads:5});
  Object.assign(s.tour,{style:9000,link:4,capsules:25,completions:3,tricks:{pop:3,rescue:1},stunt:{name:'Snap shot',t:s.t}});
  const d={kills:10,parries:2,wave:3,critical:6,falls:1,finishes:2,dangerWon:true};
  dockSortie(s,d);
  storeFleetCheckpoint(save,s);
  const saved=readFleetCheckpoint(save),r=fresh();
  restoreFleetCheckpoint(r,saved);boardFlight(save,r,saved);
  assert.equal(r.log.posted,20890);assert.equal(postScore(save,r),0);
  assert.equal(r.tour.stunt,undefined);
  assert.equal(r.tour.tricks.rescue,1);
  assert.equal(r.tour.capsules,25);
  assert.equal(r.tour.completions,3);
  assert.equal(r.siege.shots,38);assert.equal(r.siege.reloads,5);
  dockSortie(r,d);r.score+=1700;postScore(save,r);
  assert.equal(readStation(save).earned,22590);assert.equal(r.log.posted,22590);
  assert.equal(logFlight(save,r,false),undefined);
  r.phase='over';
  const {stats}=logFlight(save,r,true);
  assert.equal(stats.style,9000);assert.equal(stats.link,4);
  assert.equal(stats.boarding.kills,20);assert.equal(stats.boarding.danger,2);
  assert.equal(stats.boarding.finishes,4);assert.equal(stats.boarding.wave,6);
  assert.equal(stats.boarding.sorties,2);assert.equal(stats.tricks.pop,3);
  assert.equal(save.temporary,true);
});

test('old logs and invalid optional counters cannot fabricate or duplicate a fresh station reward',()=>{
  const save=storage(),s=fresh();s.score=400;
  storeFleetCheckpoint(save,s);
  const old=readFleetCheckpoint(save),r=fresh();
  restoreFleetCheckpoint(r,old);boardFlight(save,r,old);
  assert.equal(r.log.posted,0);
  r.score+=900;storeFleetCheckpoint(save,r);
  const saved=readFleetCheckpoint(save),q=fresh();restoreFleetCheckpoint(q,saved);boardFlight(save,q,saved);
  assert.equal(q.log.posted,900);assert.equal(postScore(save,q),0);
  assert.equal(readStation(save).earned,900);
  const counters=logCounters({tricks:{bogus:1,cut:3},link:8,style:301,shots:Infinity,
    boarding:{wave:-100,parries:'2',kills:4}},300);
  assert.equal(counters.tricks.bogus,undefined);
  assert.equal(counters.tricks.cut,3);assert.equal(counters.link,0);
  for(const k of ['style','shots','reloads'])assert.equal(counters[k],0);
  assert.equal(counters.boarding.parries,0);assert.equal(counters.boarding.kills,4);
});

test('only top three completed results persist per route, shortcuts and score ships stay separate',()=>{
  const save=storage();
  for(const slot of ['fleet','raid','fuel','score0','score1','score2']){
    assert.deepEqual(readFlights(save)[slot],[]);
    for(const [score,place] of [[440,1],[6200,1],[510,2],[100,0],[590,2],[3800,2]]){
      const s=fresh(slot.startsWith('score'));
      if(s.tour.league)s.fleet.index=Number(slot.at(-1));else s.fleet.slot=slot;
      boardFlight(save,s);
      s.phase='over';s.score=score;
      const record=logFlight(save,s,false);
      assert.equal(record.place,place);assert.equal(record.slot,slot);
      assert.equal(logFlight(save,s,false),record);
      delete s.result;logFlight(save,s,false);
    }
    assert.deepEqual(readFlights(save)[slot].map(r=>r.score),[6200,3800,590]);
  }
});

test('an invalid row cannot introduce external markup or break the score list',()=>{
  const json={fleet:[{id:'<img>',score:900},{id:'safe1',score:611,weapon:'<img>',wave:18},{id:'safe1',score:333}],raid:[],score0:'oops'};
  const records=readFlights({getItem:()=>JSON.stringify(json)});
  assert.equal(records.fleet.length,1);assert.equal(records.fleet[0].weapon,'pulse');
  assert.equal(records.fleet[0].wave,0);assert.deepEqual(records.score0,[]);
  assert.deepEqual(readFlights({getItem:()=>'{'}).raid,[]);
});

test('a retired tab cannot rewind or delete a later voyage in the same slot',()=>{
  const save=storage(),s=fresh(),next=fresh();
  boardFlight(save,s);s.score=8500;storeFleetCheckpoint(save,s);
  boardFlight(save,next);next.score=2500;storeFleetCheckpoint(save,next);
  s.score=10000;storeFleetCheckpoint(save,s);
  storeFleetCheckpoint(save,null,'fleet',s.log.id);
  const record=readFleetCheckpoint(save);
  assert.equal(record.ticket.id,next.log.id);assert.equal(record.score,2500);
  next.score=145;storeFleetCheckpoint(save,next);
  assert.equal(readFleetCheckpoint(save).score,2500);
  storeFleetCheckpoint(save,null,'fleet',next.log.id);
  assert.equal(readFleetCheckpoint(save),null);
});

test('Meteor is achievable without invaders by manually recoiling into a Score Run bumper',async()=>{
  const rapier=await createRailPhysics();
  try{
    for(const physics of [undefined,rapier])for(const manual of [false,true]){
      const s=fresh(true),b=ships[0].bumpers[0];
      s.phase='playing';s.physics=physics;
      Object.assign(s.ball,{x:b.x,y:b.y-b.r-PINBALL.radius-2,vy:130,vx:0});
      for(let i=0;i<5;i++)stepPinball(s,1/120,{fire:true,aim:manual?{x:b.x,y:b.y-170}:undefined});
      assert.equal(s.siege.enemies.length,0);
      assert.equal(s.tour.tricks?.ram||0,Number(manual));
    }
  }finally{rapier?.destroy?.();}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createPinballState,launchPinball,stepPinball} from '../arcade.js';
import {dismount,stepDeck} from '../pinball-boarding.mjs';
import {createRailPhysics} from '../pinball-physics.mjs';
import {createSiege,stepSiege,supportRank} from '../pinball-siege.mjs';
import {breach,capacity,reload,syncCores} from '../pinball-reactors.mjs';
import {createTour,shotPaid} from '../pinball-scoring.mjs';
import {strength} from '../pinball-thrust.mjs';
import {destination,startRaid,steerLauncher,ships,shipFor,readFleetCheckpoint,storeFleetCheckpoint,restoreFleetCheckpoint} from '../pinball-fleet.mjs';
import {readStation,stationBalance,install,chooseRoute,inspectModule,portKey,modules,boardFlight,postScore,stationMilestone} from '../pinball-station.mjs';

function cabinet(){
  const map=new Map();return {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
}
function fresh(){
  const s=createPinballState();
  s.siege=createSiege(396);s.siege.armament='pulse';
  s.fleet={index:0,captured:[0,0]};
  s.tour=createTour();s.balls=5;
  return s;
}
function all(store){
  const s=fresh();
  boardFlight(store,s);s.score=1e7;
  for(const k of ['kill','fuel','jet','capture','wing','contract','first','second','final'])postScore(store,s,k);
  for(const m of modules){
    for(const price of m.prices){
      const before=stationBalance(readStation(store));
      assert.ok(install(store,m.id),m.id);
      assert.equal(stationBalance(readStation(store)),before-price);
    }
    assert.equal(install(store,m.id),false);
  }
}

test('station journal banks each point once, survives a reload and respects the loadout that departed',()=>{
  const storage=cabinet(),s=fresh();
  boardFlight(storage,s);s.score=6150;
  storeFleetCheckpoint(storage,s);
  assert.equal(s.log.posted,6150);
  assert.equal(postScore(storage,s),0);
  s.score=8300;assert.equal(postScore(storage,s),2150);
  const saved=readFleetCheckpoint(storage);
  assert.ok(install(storage,'drive'));assert.ok(install(storage,'keel'));
  assert.equal(install(storage,'drive'),false);
  assert.equal(stationBalance(readStation(storage)),1900);
  const back=fresh();restoreFleetCheckpoint(back,saved);boardFlight(storage,back,saved);
  assert.equal(postScore(storage,back),0);assert.equal(back.siege.hull,100);assert.equal(strength(back),226);
  back.score=8500;
  assert.equal(postScore(storage,back),200);
  const newRun=fresh();boardFlight(storage,newRun);assert.equal(strength(newRun),247);
  assert.equal(newRun.siege.hull,112);assert.equal(newRun.siege.maxHull,112);
  s.score=50000;
  assert.equal(postScore(storage,s),0,'a retired tab cannot bank over a new flight');
  assert.equal(readStation(storage).earned,8500);
  storeFleetCheckpoint(storage,newRun);
  const dock=readFleetCheckpoint(storage),resumed=fresh();
  restoreFleetCheckpoint(resumed,dock);boardFlight(storage,resumed,dock);
  assert.equal(resumed.siege.hull,112);assert.equal(strength(resumed),247);
});

test('legacy saves only pay forward progress, and station data cannot grant locked or unaffordable modules',()=>{
  const storage=cabinet(),s=fresh();
  s.score=201000;storeFleetCheckpoint(storage,s);
  const legacy=readFleetCheckpoint(storage);
  for(const points of [215000,212500,215000]){
    const load=fresh();restoreFleetCheckpoint(load,legacy);boardFlight(storage,load,legacy);
    load.score=points;postScore(storage,load);
  }
  assert.equal(readStation(storage).earned,14000);
  for(const x of ['bad data','null','{"version":2,"earned":4000}']){
    storage.setItem(portKey,x);assert.equal(stationBalance(readStation(storage)),0);
  }
  storage.setItem(portKey,JSON.stringify({version:1,earned:3900,levels:{keel:3,hot:1,drive:1,guard:-1,nova:1,ram:99},goals:{first:1},routes:[2,3]}));
  assert.deepEqual(readStation(storage).levels,{drive:1});
  assert.equal(stationBalance(readStation(storage)),700);
  assert.equal(install(storage,'__proto__'),false);
  assert.equal(chooseRoute(storage,3),false);
});

test('each research path respects the two flight gates, contracts and boarding milestones',()=>{
  const storage=cabinet(),s=fresh();
  boardFlight(storage,s);s.score=1e7;postScore(storage,s);
  assert.equal(modules.length,24);
  assert.equal(install(storage,'hot'),false);
  for(const m of modules){
    const inspect=()=>inspectModule(readStation(storage),m);
    if(m.goal&&!readStation(storage).goals[m.goal]){
      assert.ok(inspect().lock,m.id);
      assert.equal(install(storage,m.id),false);
      postScore(storage,s,m.goal);
    }
    assert.equal(inspect().ready,true,m.id);
    assert.equal(install(storage,m.id),true);
  }
  for(const [wave,flag] of [[2,'first'],[4,'second'],[6,'final']]){
    s.siege.wave=wave;assert.equal(stationMilestone(s,{type:'command-down'}),flag);
  }
  assert.equal(stationMilestone(s,{type:'homecoming',success:false}),null);
  assert.equal(stationMilestone(s,{type:'homecoming',success:true}),'capture');
  assert.ok(chooseRoute(storage,0));assert.ok(chooseRoute(storage,1));
  assert.deepEqual(readStation(storage).routes,[0,1]);
});

test('a fully outfitted run earns a spare reboot, magazine and reload power while duel and score records stay stock',()=>{
  const storage=cabinet();all(storage);
  for(const mode of ['league','challenge','expedition']){
    const s=fresh();
    if(mode==='league')s.tour.league=true;
    if(mode==='challenge')s.fleet.challenge=true;
    boardFlight(storage,s);
    if(mode!=='expedition'){
      assert.equal(s.fit,undefined);
      assert.equal(s.siege.maxHull,100);
      assert.equal(capacity(s.siege),16);
      s.score=222;assert.equal(postScore(storage,s),222);continue;
    }
    assert.equal(strength(s),289);
    assert.equal(s.siege.hull,136);assert.equal(capacity(s.siege),19);
    launchPinball(s);
    assert.equal(s.tour.remaining,30);
    const core=syncCores(s,ships[0])[0];
    breach(s,core,55);assert.equal(core.hp,34);
    breach(s,core,55);assert.equal(core.hp,0);
    s.siege.rounds=0;reload(s,{x:100,y:550});
    assert.ok(s.siege.deflector);
    assert.equal(s.siege.flashUntil,1.2);
    Object.assign(s,{inShooter:false});Object.assign(s.ball,{x:201,y:416});
    stepSiege(s,1/240,{fire:true,aim:{x:258,y:414}});
    assert.equal(s.siege.bolts[0].damage,3);
    assert.equal(s.siege.bolts[0].pierce,1);
    assert.equal(s.siege.flashUntil,0);
    s.siege.bolts.push({x:201,y:416,vx:0,vy:0,hostile:true,damage:20,life:1});
    stepSiege(s,1/240,{});assert.equal(s.siege.deflector,false);
    assert.equal(s.siege.hull,102);
    for(let i=0;i<2;i++)shotPaid(s,'spinner',100,100);
    s.siege.maxHull=196;storeFleetCheckpoint(storage,s);
    const dock=readFleetCheckpoint(storage);assert.equal(dock.maxHull,196);
    const again=fresh();restoreFleetCheckpoint(again,dock);boardFlight(storage,again,dock);
    assert.equal(again.siege.rebooted,true);assert.equal(again.siege.stowage,3);
  }
});

test('suit keeps the full dash impulse, double jumps exactly once, recharges Wave, and resists impact',()=>{
  const storage=cabinet();all(storage);
  const s=fresh();boardFlight(storage,s);dismount(s);
  const d=s.deck;d.drones=[];d.charge=0;
  const tick=(k={})=>stepDeck(s,1/120,k);
  tick({jump:true,tapDash:true});
  for(let i=0;i<35;i++)tick();
  const height=d.y;
  tick({jump:true});assert.ok(d.vy>8&&d.y>height);
  tick();const up=d.vy;tick({jump:true});assert.ok(d.vy<up);
  for(let i=0;i<52;i++)tick();
  assert.equal(d.dash,0);assert.ok(d.charge>6);
  d.safe=0;d.hurt=-10;
  d.orbs.push({x:d.x,z:d.z,h:d.y+1,vx:0,vz:0,vy:0,expires:d.t+1,dmg:17});
  tick();assert.equal(d.shield,89);
});

for(const id of [2,3])test('flight from Lantern, actual objective and safe return from '+(id===2?'Aster':'Ember'),async()=>{
  const storage=cabinet();all(storage);
  const s=fresh();boardFlight(storage,s);s.physics=await createRailPhysics();
  try{
    startRaid(s);
    const side=id===2?-1:1;
    steerLauncher(s.fleet,{left:side<0,right:side>0});
    const ship=destination(s.fleet,side);
    const step=k=>stepPinball(s,1/120,k);
    function launch(){
      for(let j=0;j<99;j++)step({charge:true});
      for(let j=0;j<435&&s.phase==='flight';j++)step({});
    }
    launch();
    assert.equal(s.fleet.visit.id,id);assert.equal(shipFor(s.fleet),ship);
    assert.ok(Math.abs(s.fleet.visit.seconds-31)<=1/240+1e-9);
    for(let i=0;i<6500&&!s.fleet.flight;i++){
      if(s.phase==='ready')launchPinball(s);
      const {x,y,vx}=s.ball;
      step({fire:true,left:y>510&&x+vx*.15<223,right:y>510&&x+vx*.15>=223});
    }
    assert.ok(s.fleet.flight,ship.name+' could not return '+JSON.stringify([s.phase,s.fleet.visit,s.ball,s.siege.rounds,s.lift]));
    assert.equal(s.fleet.visit.success,true,ship.name+' hits '+s.fleet.visit.hits);
    assert.equal(s.fleet.captured[side<0?0:1],0);
    launch();
    assert.equal(shipFor(s.fleet),ships[0]);
    assert.equal(supportRank(s,id%2),2);
    assert.equal(s.siege.overload,9);assert.equal(s.echoes.length,2);
    s.siege.flux=0;s.siege.nextSpawn=0;s.tour.wave=1;s.tour.scoring=false;
    stepSiege(s,1/120,{});
    if(id===2)assert.equal(s.siege.flux,30);else assert.ok(s.siege.ember&&s.siege.escort);
  }finally{s.physics.destroy();}
});

test('time brake damps a moving ball only with both flippers held and Focus active',async()=>{
  const storage=cabinet();all(storage);
  for(const mode of ['js','rapier']){
    const s=fresh();boardFlight(storage,s);
    if(mode==='rapier')s.physics=await createRailPhysics();
    try{
      launchPinball(s);s.inShooter=false;
      Object.assign(s.ball,{x:222,y:444,vx:140,vy:20});
      for(let i=0;i<100;i++)stepPinball(s,1/120,{left:true,right:true,focus:true});
      assert.ok(Math.hypot(s.ball.vx,s.ball.vy)<22);
      assert.ok(s.focus>.75);
      const y=s.ball.y;
      for(let i=0;i<40;i++)stepPinball(s,1/120,{left:true,focus:true});
      assert.ok(s.ball.y>y+3);
      assert.ok(s.ball.vy>51);
    }finally{s.physics?.destroy();}
  }
});
test('a contract mends damaged cores while Cold spare cannot resuscitate a dead ship',()=>{
  const storage=cabinet();all(storage);
  const s=fresh();boardFlight(storage,s);launchPinball(s);
  const cells=syncCores(s,ships[0]);
  breach(s,cells[0],27);
  assert.equal(s.siege.hull,109);
  shotPaid(s,'spinner',81,215);assert.equal(s.siege.hull,109);
  shotPaid(s,'spinner',81,-875);
  assert.equal(s.siege.hull,127);
  syncCores(s,ships[0]);
  assert.equal(cells.reduce((sum,c)=>sum+c.hp,0),127);
  for(const cell of cells)breach(s,cell,200);
  assert.ok(s.siege.rebooted);
  breach(s,cells[0],200);
  stepSiege(s,1/120,{});
  assert.equal(s.phase,'over');assert.equal(s.siege.failure,'cores');
  const last=fresh();boardFlight(storage,last);launchPinball(last);
  const only=syncCores(last,ships[0]);
  last.siege.hull=last.siege.coreBudget=only[1].hp;
  only[0].hp=only[2].hp=0;
  breach(last,only[1],200);
  assert.equal(last.siege.hull,0);
  assert.ok(!last.siege.rebooted);
});
test('a high-speed ram releases both Binary star echoes and obeys cooldown',()=>{
  const storage=cabinet();all(storage);
  const s=fresh();boardFlight(storage,s);launchPinball(s);s.inShooter=false;
  const g=s.siege;
  g.nextSpawn=0;s.tour.scoring=false;
  stepSiege(s,1/240,{});
  const e=g.enemies[0];e.max=e.hp=20;
  function ram(speed){
    Object.assign(s.ball,{x:e.x-18,y:e.y,vx:speed,vy:0});
    e.ramAt=0;stepSiege(s,1/240,{});
  }
  ram(410);assert.equal(s.echoes.length,0);
  const before=e.hp;ram(501);
  assert.equal(before-e.hp,4);
  assert.equal(s.echoes.length,2);
  assert.ok(s.echoes[0].vx*s.echoes[1].vx<0);
  s.echoes.length=0;ram(519);assert.equal(s.echoes.length,0);
  g.elapsed+=12;ram(519);assert.equal(s.echoes.length,2);
});
test('suit perk turns a parry into a second dash, and a rip into a blast plus banked shots',()=>{
  const storage=cabinet();all(storage);
  const s=fresh();boardFlight(storage,s);dismount(s);
  const d=s.deck;d.safe=0;d.hurt=-10;
  const o={x:d.x,z:d.z-.12,h:d.y+1,vx:0,vz:1,vy:0,expires:1,dmg:17};
  d.orbs.push(o);
  stepDeck(s,1/120,{tapDash:true});
  assert.ok(o.friendly);assert.equal(Math.ceil(o.dmg*.5),18);
  assert.equal(d.dash,0);
  const r=fresh();boardFlight(storage,r);dismount(r);
  const a=r.deck,[first,second]=a.drones;a.drones=[first,second];
  Object.assign(first,{x:a.x,z:a.z-2.4,h:1.6,stun:2,type:'skate'});
  Object.assign(second,{x:a.x+3,z:a.z-2.4,h:1.6,stun:2,hp:15,max:15});
  stepDeck(r,1/120,{tapRip:true});
  assert.ok(a.execution);
  for(let i=0;i<115;i++)stepDeck(r,1/120,{});
  assert.equal(a.finishes,1);assert.equal(a.reclaimed,6);
  assert.equal(second.hp,8);
});

test('Push and Pull stay independent of coil rank and survive each run checkpoint',async()=>{
  const {setPolarity}=await import('../pinball-station.mjs');
  const {traceKick,fireImpulse,exitImpulse}=await import('../pinball-thrust.mjs');
  const storage=cabinet();
  assert.ok(!setPolarity(storage,true),'a fresh pilot has the regular kick');
  all(storage);
  for(const pull of [true,false]){
    assert.ok(setPolarity(storage,pull));
    const s=fresh();boardFlight(storage,s);launchPinball(s);s.inShooter=false;
    s.siege.upgrades.vector=2;
    Object.assign(s.ball,{x:226,y:416,vx:0,vy:0});
    const aim={x:339,y:416},line=[];
    traceKick(s,aim,(x,y)=>line.push(x));
    assert.equal(line.length,7);assert.equal(line[0]>226,pull);
    const delta=359*(pull?1:-1);
    stepSiege(s,1/240,{fire:true,aim});
    assert.equal(s.ball.vx,delta);
    assert.ok(s.siege.bolts.every(b=>b.vx>0));
    assert.equal(s.siege.kick.pull,pull);
    const wire=s.orbit={lift:22};
    fireImpulse(s,0);exitImpulse(s,wire);delete s.orbit;
    assert.equal(s.ball.vx,delta*2);
    storeFleetCheckpoint(storage,s);
    assert.ok(setPolarity(storage,!pull));
    const restart=fresh(),saved=readFleetCheckpoint(storage);
    restoreFleetCheckpoint(restart,saved);boardFlight(storage,restart,saved);
    assert.equal(restart.pull,pull);
    assert.equal(restart.siege.upgrades.vector,2);
    const newer=fresh();boardFlight(storage,newer);
    assert.equal(newer.pull,!pull);
  }
});

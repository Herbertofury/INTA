import {dismount} from '../pinball-boarding.mjs';
import {pilotDeck} from './deck-pilot.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPinballState,launchPinball,stepPinball,nudgePinball} from '../arcade.js';
import {createRailPhysics} from '../pinball-physics.mjs';
import {armaments,createSiege,chooseSiegeUpgrade,supportRank} from '../pinball-siege.mjs';
import {orbitPoint,shooter} from '../pinball-table.mjs';
import {startRaid,steerLauncher,readFleetCheckpoint,storeFleetCheckpoint} from '../pinball-fleet.mjs';

function fleet(seed=18334,armament='pulse'){
  const s=createPinballState();
  s.fleet={index:0,departure:false,flight:null};
  s.siege=createSiege(seed);s.siege.armament=armament;s.balls=5;
  return s;
}
test('a short launcher tap selects a ship between ticks, holding does not repeat and boarding freezes nudge',()=>{
  const s=fleet();
  s.phase='playing';
  dismount(s);
  const ball={...s.ball};
  assert.equal(nudgePinball(s),false);
  assert.deepEqual(s.ball,ball);
  const t=fleet();
  startRaid(t);
  const {fleet:f}=t;
  steerLauncher(f,{left:true});
  steerLauncher(f,{});
  stepPinball(t,1/60,{});
  assert.equal(f.flight.lane,-1);
  f.opening=false;
  steerLauncher(f,{right:true});
  stepPinball(t,1/60,{right:true});
  assert.equal(f.flight.lane,0);
  steerLauncher(f,{});
  steerLauncher(f,{right:true});
  assert.equal(f.flight.lane,1);
});
test('Rapier clears the launch gate from minimum through full compression and returns every lower lane',t=>{
  const physics=createRailPhysics();
  t.after(()=>physics.destroy());
  for(let i=0;i<=24;i++){
    const s=createPinballState();s.physics=physics;s.charge=i/24;
    launchPinball(s);
    for(let f=0;f<240&&s.inShooter;f++)stepPinball(s,1/120);
    assert.equal(s.phase,'playing');
    assert.equal(s.inShooter,false);assert.ok(s.ball.x<shooter.railX);
  }
  for(let x=42;x<=410;x+=2)for(const vx of [-180,-50,0,50,180]){
    const s=createPinballState();s.physics=physics;s.phase='playing';s.ball={x,y:390,vx,vy:85};
    for(let f=0;f<1440&&s.phase==='playing';f++)stepPinball(s,1/120);
    assert.equal(s.phase,'returning',JSON.stringify({x,vx,b:s.ball}));
    for(let f=0;f<90;f++)stepPinball(s,1/120);
    assert.equal(s.phase,'ready');assert.equal(s.ball.x,435);assert.equal(s.ball.y,612);
  }
});

test('both raised lanes follow the drawn curve and a pair starts multiball and repairs the relay',()=>{
  const s=fleet();s.phase='playing';s.siege.hull=67;s.siege.nextSpawn=100;
  for(const side of [0,1]){
    const p=orbitPoint(side,0);
    s.ball={x:p.x,y:p.y+1,vx:0,vy:-590};
    stepPinball(s,1/120);assert.equal(s.orbit.side,side);
    let peak=0;
    while(s.orbit){
      peak=Math.max(peak,s.orbit.lift);stepPinball(s,1/120);
    }
    assert.ok(peak>39);
  }
  assert.equal(s.siege.hull,85);
  assert.equal(s.echoes.length,2);
  assert.equal(s.multiplier,2);
  s.ball.y=655;stepPinball(s,1/120);assert.equal(s.phase,'playing');
  assert.equal(s.echoes.length,1);assert.equal(s.ballNumber,1);
});

test('Focus slows physics, depletes and recharges. Nova consumes charge and clears incoming attacks',()=>{
  const s=fleet();s.phase='playing';s.siege.nextSpawn=100;
  s.ball={x:222,y:392,vx:0,vy:0};
  for(let i=0;i<120;i++)stepPinball(s,1/120,{focus:true});
  assert.ok(Math.abs(s.t-.36)<.001&&s.focus<.51);
  const energy=s.focus;
  s.siege.flux=100;
  s.siege.bolts.push({x:57,y:42,vx:0,vy:240,hostile:true,life:1});
  stepPinball(s,1/120,{nova:true});
  assert.ok(s.focus>energy);assert.equal(s.siege.flux,0);assert.equal(s.siege.bolts.length,0);
  assert.ok(s.events.some(e=>e.type==='nova'));
});

test('checkpoints preserve every loadout, ship systems, lit rail and Nova energy',()=>{
  const storage={getItem(){return this.data;},setItem(k,v){this.data=v;}};
  for(const name of Object.keys(armaments)){
    const s=fleet(719,name);s.orbitMask=2;s.siege.flux=74;s.siege.upgrades={escort:2,siphon:1,shatter:2};
    storeFleetCheckpoint(storage,s);
    const saved=readFleetCheckpoint(storage);
    assert.equal(saved.armament,name);assert.equal(saved.orbitMask,2);
    assert.deepEqual(saved.upgrades,s.siege.upgrades);assert.equal(saved.flux,74);
  }
});

test('all five Rapier weapons can clear the fleet using public input and two live cannon transfers',()=>{
  for(const weapon of Object.keys(armaments)){
    let cleared=false;
    for(let seed=18334;seed<18342&&!cleared;seed++){
      const s=fleet(seed,weapon);s.physics=createRailPhysics();
      let flights=0;
      try{
        for(let i=0;i<34000&&s.phase!=='over';i++){
          if(s.phase==='ready'){s.charge=.76;launchPinball(s);}
          const g=s.siege;
          if(g.stage==='draft')chooseSiegeUpgrade(s,['shield','capacitor','vector'].find(k=>g.choices.includes(k))??g.choices[0]);
          if(s.deck){stepPinball(s,1/120,pilotDeck(s.deck));continue;}
          const {x,y,vx,vy}=s.ball,lead=x+vx*.18;
          if(y>525&&y<640&&vy>0&&Math.abs(lead-223)<36&&i%8===0&&s.nudgeTimes.filter(t=>s.t-t<2).length<2)nudgePinball(s,x<223?1:-1);
          stepPinball(s,1/120,{left:y>495&&x>100&&lead<224,right:y>495&&x<342&&lead>=224,fire:s.fleet.departure||y<500||vy<0,nova:g.flux===100&&g.enemies.length>1});
          if(s.events.some(e=>e.type==='fleet-arrived'))flights++;
          s.events.length=0;
        }
        assert.ok(['victory','lost'].includes(s.siege.stage),weapon+' stuck on '+s.siege.stage+' '+seed);
        cleared=s.siege.stage==='victory';
        if(cleared)assert.equal(flights,2);
      }finally{s.physics.destroy();}
    }
    assert.ok(cleared,weapon+' never reached victory');
  }
});

test('manual launch waits for release, flies both detours and rejoins the correct main deck',()=>{
  for(const side of [-1,1]){
    const s=fleet();s.fleet.departure=true;s.siege.stage='departing';
    s.siege.wave=3;s.siege.hull=40;s.phase='playing';
    function fly(direction){
      Object.assign(s.ball,{x:s.fleet.visit?(side<0?205:266):223,y:s.fleet.visit?(side<0?141:165):164,vx:0,vy:0});
      stepPinball(s,1/120,{fire:true});
      stepPinball(s,1/120,{});
      for(let i=0;i<110;i++)stepPinball(s,1/120,{left:direction===-1,right:direction===1,charge:true});
      assert.equal(s.fleet.flight.aiming,true);
      assert.equal(s.fleet.flight.lane,direction);
      assert.equal(s.fleet.flight.time,0);
      stepPinball(s,1/120,{});
      assert.equal(s.fleet.flight.precise,true);
      assert.equal(s.fleet.flight.aiming,false);
      for(let i=0;i<400&&s.phase==='flight';i++)stepPinball(s,1/120);
      assert.equal(s.phase,'playing');assert.equal(s.inShooter,true);
    }
    fly(side);assert.equal(s.siege.stage,'sortie');assert.equal(s.fleet.index,0);
    s.fleet.visit.hits=4;stepPinball(s,1/120);
    assert.equal(s.fleet.visit.success,true);
    assert.equal(s.siege.hull,40);
    assert.equal(s.siege.upgrades.escort,undefined);
    s.inShooter=false;fly(0);
    assert.equal(s.fleet.index,0);
    assert.equal(s.fleet.captured[side<0?0:1],3);
    if(side===-1)assert.equal(s.siege.hull,90);
    else assert.equal(s.siege.upgrades.escort,1);
    s.inShooter=false;fly(0);
    assert.equal(s.fleet.visit,null);assert.equal(s.fleet.index,1);
    assert.equal(s.siege.stage,'combat');assert.equal(s.siege.wave,3);
  }
});

test('missed tender contracts always arm the return cannon and pay no reward',()=>{
  const s=fleet();s.phase='playing';s.siege.stage='sortie';
  s.fleet.visit={id:1,hits:2,seconds:.008,complete:false};
  stepPinball(s,1/120);
  assert.equal(s.fleet.visit.success,false);
  assert.equal(s.siege.upgrades.escort,undefined);assert.equal(s.fleet.departure,true);
});

test('Forked signal retains a direct shot against distant targets',()=>{
  const s=fleet(18337,'lance');s.siege.upgrades.split=1;s.phase='playing';
  s.ball={x:223,y:544,vx:0,vy:0};
  stepPinball(s,1/120,{aim:{x:223,y:80},fire:true});
  assert.equal(s.siege.bolts.length,2);
  assert.ok(s.siege.bolts.some(b=>Math.abs(b.vx)<1&&b.vy<0));
});

test('the hull rejects weak shots and the same cannon can break through and collect three rings',()=>{
  const s=fleet();startRaid(s);
  const frames=(n,input={})=>{while(n-->0)stepPinball(s,1/120,input);};
  frames(14,{charge:true});frames(450);
  assert.ok(s.fleet.flight.retry);assert.equal(s.fleet.flight.lane,1);
  assert.equal(s.fleet.visit,undefined);assert.equal(s.fleet.captured,undefined);
  frames(110,{charge:true});frames(1);
  while(s.fleet.flight){
    const f=s.fleet.flight;
    assert.ok(!f.aiming&&!f.bounced);
    stepPinball(s,1/120,{left:f.time>.55,right:f.time>.3&&f.time<.54});
  }
  assert.equal(s.events.filter(e=>e.type==='slipstream').length,3);
  assert.equal(s.events.filter(e=>e.type==='breach').length,1);
  assert.equal(s.siege.stage,'sortie');assert.equal(s.siege.enemies.length,4);
  for(let n=0;n<2640&&!s.fleet.visit.complete;n++){
    if(s.phase==='ready'){s.charge=.72;launchPinball(s);}
    stepPinball(s,1/120,{fire:true});
  }
  assert.equal(s.fleet.visit.success,true);assert.equal(s.fleet.captured,undefined);
  frames(1500,{fire:true});
  assert.equal(s.fleet.index,0);assert.equal(s.fleet.captured[1],1);
  assert.equal(s.siege.stage,'combat');
});

test('captured ships scale, attack live targets and survive checkpoint restoration',()=>{
  const s=fleet();s.fleet.captured=[1,1];s.fleet.fuel=1;
  s.siege.wave=5;s.siege.hull=41;s.siege.nextSpawn=0;
  launchPinball(s);stepPinball(s,1/120);
  assert.equal(supportRank(s,1),3);assert.equal(s.siege.hull,53);assert.equal(s.siege.flux,30);
  const shots=s.siege.bolts.filter(b=>b.color==='#ffcd68');
  assert.equal(shots.length,4);assert.ok(shots.every(b=>b.links===2));
  assert.ok(shots.some(b=>b.vx>0)&&shots.some(b=>b.vx<0));
  for(let i=0;i<105;i++)stepPinball(s,1/120);
  assert.ok(s.siege.kills>0);
  let record;
  const storage={setItem(_,value){record=value;},getItem(){return record;}};
  storeFleetCheckpoint(storage,s);
  const saved=readFleetCheckpoint(storage);
  assert.deepEqual(saved.captured,[1,1]);assert.equal(saved.fuel,1);
  s.inShooter=false;s.saveUntil=0;
  Object.assign(s.ball,{x:223,y:655,vy:610,vx:0});stepPinball(s,1/120);
  assert.equal(s.siege.rescueWave,5);assert.equal(s.ballNumber,1);
});

test('upper scoops return 220 descending trajectories to the lower deck without input',()=>{
  const physics=createRailPhysics();
  try{
    for(const p of [null,physics])for(let i=0;i<110;i++){
      const s=fleet(51);s.siege.nextSpawn=100;s.physics=p;s.phase='playing';
      Object.assign(s.ball,{x:89+i*2.52,y:-964,vx:(i*313)%1441-720,vy:i%2?132:-200});
      for(let j=0;j<120*35&&s.ball.y<32;j++)stepPinball(s,1/120);
      assert.ok(s.ball.y>=32&&s.ball.y<62,'no natural return at '+i);
      assert.ok(s.ball.x>=141&&s.ball.x<=303);
    }
  }finally{physics.destroy();}
});

test('a full power launch runs both spinners and enters the crown while Classic keeps its closed top rail',()=>{
  const physics=createRailPhysics();
  try{
    for(const s of [fleet(),createPinballState()]){
      s.physics=physics;s.charge=.96;launchPinball(s);
      let top=612;
      for(let i=0;i<355;i++){
        stepPinball(s,1/120);top=Math.min(top,s.ball.y);
      }
      if(s.fleet){
        assert.ok(top< -870);assert.ok(s.spine.spin.every(t=>t>0));
      }else assert.ok(top>=32);
    }
  }finally{physics.destroy();}
});

test('the tow lifts a ball trapped behind the right inlane while the flipper is raised',()=>{
  const s=fleet();s.physics=createRailPhysics();
  try{
    s.siege.stage='departing';s.fleet.departure=true;s.phase='playing';
    Object.assign(s.ball,{x:337.32,y:560.24,vx:5,vy:-9});
    for(let i=0;i<120*5&&!s.fleet.flight;i++)stepPinball(s,1/120,{right:true,fire:true});
    assert.ok(s.fleet.flight);assert.equal(s.lift,0);
  }finally{s.physics.destroy();}
});

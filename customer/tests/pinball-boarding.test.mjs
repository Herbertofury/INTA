import assert from 'node:assert/strict';
import test from 'node:test';
import {createPinballState,launchPinball,stepPinball} from '../arcade.js';
import {storeFleetCheckpoint,readFleetCheckpoint} from '../pinball-fleet.mjs';
import {createSiege,armaments,stepSiege} from '../pinball-siege.mjs';
import {dismount,stepDeck} from '../pinball-boarding.mjs';
import {eyePose,blocked,groundY,floorAt,hatch,obstacle,roomFor} from '../pinball-rooms.mjs';
import {createRailPhysics} from '../pinball-physics.mjs';
import {pilotDeck} from './deck-pilot.mjs';

function mission(index=0,weapon='pulse'){
  const s=createPinballState();
  s.fleet={index,departure:false,captured:[0,0]};
  s.siege=createSiege(528);s.siege.armament=weapon;s.siege.wave=index?6:2;
  s.siege.hull-=24;
  s.charge=.8;launchPinball(s);
  dismount(s);
  return s;
}
function run(s,n,k){
  for(let i=0;i<n&&s.deck;i++)stepPinball(s,1/120,k);
}

test('both galleries have reachable cells, elevated terrain, cover and separate encounters',()=>{
  for(const index of [0,2]){
    const s=mission(index),d=s.deck,room=roomFor(d);
    assert.ok(room.front<=-28);
    assert.ok(room.width>=17);
    assert.equal(d.cells.length,3);
    for(const c of [...d.cells,hatch,...d.drones]){
      const y=floorAt(room,c.x,c.z);
      assert.ok(!blocked(room,c.x,c.z,.38,y),JSON.stringify(c));
      assert.equal(groundY(room,c.x,c.z),y);
    }
    assert.ok(d.cells[0].y>2);
    const [x,z,r]=room.towers[0];
    assert.ok(blocked(room,x,z,.29));
    const ray=obstacle(room,x-r-2,z,2.2,1,0,0,8);
    assert.ok(Math.abs(ray.t-2)<1e-6);assert.ok(Math.abs(ray.nx+1)<1e-9);
    const [a,b,w,,height]=room.boxes.find(o=>o[5]==='cover');
    const h=floorAt(room,a,b)+height;
    assert.ok(blocked(room,a,b,.1,h-.2));
    assert.ok(!blocked(room,a,b,.1,h+.1));
    assert.ok(obstacle(room,a-w-1,b,h-.2,1,0,0,2).t<2);
    assert.equal(obstacle(room,a-w-1,b,h+.2,1,0,0,2).t,2);
    assert.ok(obstacle(room,0,0,1,0,-1,0,28).t<28);
    assert.equal(obstacle(room,0,0,1,0,-1,.2,27).t,27);
  }
});

test('a tap can vault cover, dashes preserve steering on release and shockwaves consume real charge',()=>{
  const s=mission(),d=s.deck;
  d.drones.length=0;
  run(s,1,{tapJump:true});
  run(s,44,{forward:true});
  assert.ok(d.y>1.55&&!d.grounded);
  assert.ok(d.z<5);
  run(s,100,{});assert.equal(d.grounded,true);
  run(s,1,{tapDash:true,right:true});
  run(s,16,{});assert.ok(d.x>2);
  const cool=d.dash;run(s,1,{charge:true});assert.ok(d.dash<cool);
  d.orbs.push({x:0,z:0,h:1,vx:0,vz:0,vy:0,expires:d.t+2});
  run(s,1,{tapWave:true});assert.equal(d.charge,0);assert.equal(d.orbs.length,0);
  run(s,40,{nova:true});assert.equal(s.events.filter(e=>e.type==='deck-wave').length,1);
});

test('the five coils have distinct traces, falloff, piercing and chaining in free aim',()=>{
  for(const name of Object.keys(armaments)){
    const s=mission(0,name),d=s.deck;
    d.drones=d.drones.slice(0,2);
    d.drones.forEach((e,i)=>Object.assign(e,{x:0,h:1.55,z:2-3*i,hp:17,max:17}));
    run(s,1,{manual:true,fire:true});
    assert.equal(d.shots,1);
    assert.ok(d.drones[0].hp<17);
    const linked=name==='chain'||name==='lance';
    assert.equal(d.drones[1].hp<17,linked);
    if(name==='chain')assert.ok(d.traces.some(t=>t.style==='arc'));
    if(name==='fan')assert.equal(d.traces.length,5);
    d.yaw=Math.PI;d.cool=0;d.traces.length=0;
    run(s,1,{manual:true,fire:true});
    if(name==='bank')assert.ok(d.traces.length>=2);
  }
});

test('bulkheads block auto aim, manual shots and enemy pulses',()=>{
  const s=mission(),d=s.deck;
  d.x=4;d.z=5;
  d.drones=d.drones.slice(0,1);
  const e=d.drones[0];
  Object.assign(e,{x:4,h:1.55,z:-1,stun:3});
  const hp=e.hp;
  d.safe=0;d.orbs.push({x:4,z:-1,h:1.55,vx:0,vz:14,vy:0,expires:2,dmg:80});
  run(s,35,{manual:true,fire:true});run(s,50,{auto:true,fire:true});
  assert.equal(e.hp,hp);assert.equal(d.orbs.length,0);assert.equal(d.shield,100);
});

test('suit loss clears hostile projectiles, retains every recovered cell and cannot drain the table',()=>{
  const s=mission(),d=s.deck;
  const ball={...s.ball},t=s.t;
  d.x=d.cells[2].x;d.z=d.cells[2].z;d.y=d.cells[2].y;
  run(s,1,{});assert.equal(d.cells.length,2);
  d.safe=0;d.shield=1;
  d.orbs.push({x:d.x,z:d.z,h:d.y+1,vx:0,vz:0,vy:0,expires:d.t+8,dmg:12});
  run(s,1,{});assert.ok(d.respawn>0);
  assert.equal(d.cells.length,2);assert.equal(d.orbs.length,0);
  assert.equal(d.x,0);assert.equal(d.z,hatch.z-3);
  run(s,120,{forward:true});assert.equal(d.z,hatch.z-3);
  assert.deepEqual(s.ball,ball);assert.equal(s.t,t);
});

test('every boarding loadout can finish both missions using movement, fire, collection and re-entry',()=>{
  for(const name of Object.keys(armaments))for(const index of [0,2]){
    const s=mission(index,name),d=s.deck;
    const ball={...s.ball};
    for(let i=0;i<4800&&s.deck;i++)stepDeck(s,1/120,pilotDeck(d));
    assert.equal(s.deck,null,name+' in '+roomFor(d).name);
    assert.equal(d.cells.length,0);assert.equal(d.wave,3);
    assert.ok(d.kills>=3);
    assert.equal(s.fleet.fuel,1<<index);assert.equal(s.siege.flux,100);
    assert.deepEqual(s.ball,ball);
    run(s,1,{});
    stepPinball(s,1/120,{});
    assert.notDeepEqual(s.ball,ball);
  }
});

test('Solace rescue coils require real contact and work with all five launch profiles',t=>{
  const physics=createRailPhysics();t.after(()=>physics.destroy());
  for(const name of Object.keys(armaments))for(let i=0;i<6;i++){
    const s=createPinballState();s.siege=createSiege(1520+i);s.siege.stage='sortie';
    s.siege.armament=name;s.siege.upgrades.vector=i%3;s.siege.upgrades.vent=Math.floor(i/3);
    s.fleet={index:0,visit:{id:0,hits:0,seconds:22,complete:false}};
    s.phase='playing';s.physics=physics;s.inShooter=true;s.ball={x:435,y:552,vx:-4,vy:-1165};
    for(let j=0;j<4200&&!s.fleet.visit.complete;j++){
      if(s.phase==='ready'){s.charge=.72;launchPinball(s);}
      const {x,y,vy,vx}=s.ball,p=x+vx*.16;
      stepPinball(s,1/120,{fire:y<490||vy<0,left:y>490&&x>100&&p<224,right:y>490&&x<342&&p>=224});
    }
    assert.equal(s.fleet.visit.success,true,name+' profile '+i);
    assert.equal(s.events.filter(e=>e.type==='bumper').length,4);
    assert.equal(s.fleet.visit.hits,4);
  }
});

test('first person and the shoulder camera can land precision hits with the visible crosshair',()=>{
  for(const view of ['first','third']){
    const s=mission(),d=s.deck;
    d.camera=view;d.drones=d.drones.slice(0,1);
    const e=d.drones[0];
    const cam=eyePose(roomFor(d),d);
    if(view==='third')assert.ok(cam.back>3);
    const distance=cam.back+1.61;
    Object.assign(e,{x:d.x,z:cam.z-distance,h:cam.h+distance*Math.tan(cam.pitch),stun:3});
    run(s,1,{manual:true,fire:true});
    assert.equal(d.critical,1);
    assert.equal(e.hp,e.max-4);
    run(s,40,{sight:true});assert.ok(d.zoom>.98);
    run(s,48,{});assert.ok(d.zoom<.01);
  }
});
test('a dash returns a real pulse to the sender while a late dodge takes damage',()=>{
  for(const parry of [true,false]){
    const s=mission(),d=s.deck;d.safe=0;
    const e=d.drones[0];d.drones.length=1;
    Object.assign(e,{x:0,z:0,h:1.5,stun:10,fire:8});
    d.orbs.push({x:0,z:6,h:1.43,vx:0,vz:13,vy:0,dmg:12,expires:3,source:e.i});
    run(s,1,{tapDash:parry});
    assert.equal(d.parries,parry?1:0);
    if(parry){assert.equal(d.orbs[0].friendly,true);assert.ok(d.orbs[0].vz<0);}
    run(s,48,{});
    assert.equal(d.shield,parry?100:88);
    assert.equal(d.kills,parry?1:0);
  }
});
test('jump springs rearm only after leaving the pad, and queued jumps fire at landing',()=>{
  const s=mission(),d=s.deck;d.drones.length=0;
  [d.x,d.z]=roomFor(d).springs[0];run(s,400,{});
  assert.equal(d.grounded,true);
  assert.equal(s.events.filter(e=>e.type==='deck-hop').length,1);
  run(s,40,{right:true});run(s,35,{left:true});assert.ok(d.vy>0);
  d.z=8;d.x=0;d.y=.22;d.vy=-4;d.stepAt=-5;
  run(s,1,{tapJump:true});run(s,10,{});
  assert.ok(d.vy>7&&!d.grounded);
});

test('spring cores require a real jump, cannot be farmed and power volleys after a checkpoint',()=>{
  for(const ship of [0,2]){
    const s=mission(ship),d=s.deck,room=roomFor(d);
    d.drones.length=0;
    for(const [x,z] of room.springs){
      Object.assign(d,{x,z,y:floorAt(room,x,z),grounded:true});
      const n=d.bonus;
      run(s,5,{});assert.equal(d.bonus,n);
      run(s,72,{});assert.equal(d.bonus,n+1);assert.ok(d.overdrive>d.t);
      run(s,150,{});assert.equal(d.bonus,n+1);
    }
    assert.equal(d.motors.length,0);
    assert.equal(d.bonus,room.springs.length);
    Object.assign(d,hatch,{y:0,cells:[]});
    run(s,1,{});
    assert.equal(s.deck,null);assert.equal(s.siege.overload,24);
    const storage={setItem(_,v){this.value=v;},getItem(){return this.value;}};
    storeFleetCheckpoint(storage,s);
    assert.equal(readFleetCheckpoint(storage).overload,24);
    Object.assign(s,{inShooter:false,t:5});
    Object.assign(s.ball,{x:222,y:280,vx:0,vy:0});
    s.siege.stage='departing';
    if(ship===0)stepSiege(s,1/120,{fire:true});
    assert.equal(s.siege.overload,24);
    s.siege.stage='combat';s.siege.cooldown=0;s.siege.nextSpawn=0;s.siege.bolts.length=0;
    stepSiege(s,1/120,{fire:true});
    assert.equal(s.siege.overload,23);
    assert.ok(s.siege.bolts.some(v=>!v.hostile&&v.damage===3&&v.pierce===1));
    storage.value=JSON.stringify({...JSON.parse(storage.value),overload:450});
    assert.equal(readFleetCheckpoint(storage).overload,0);
  }
});

test('the Warden telegraphs its pulse, a floor hit costs shield and a timed jump or counter survives',()=>{
  for(const action of ['wait','jump','wave','dash']){
    const s=mission(2,'lance'),d=s.deck;
    const w=d.drones.find(e=>e.type==='warden');
    d.drones=[w];
    Object.assign(w,{z:1,x:0,h:d.y+1.55,fire:Infinity});
    Object.assign(d,{safe:0,t:3});
    run(s,1,{tapFire:true});
    assert.ok(w.breakAt>d.t+1);
    assert.equal(d.breakers.length,0);
    run(s,139,{});
    assert.equal(d.breakers.length,1);
    run(s,40,{});
    if(action==='jump')run(s,1,{tapJump:true});
    if(action==='wave')run(s,1,{tapWave:true});
    if(action==='dash')run(s,1,{backward:true,tapDash:true});
    run(s,54,{});
    assert.equal(d.shield,action==='wait'?76:100,action);
    run(s,300,{});assert.equal(d.breakers.length,0);
    assert.equal(s.events.filter(e=>e.type==='deck-wind').length,1);
  }
});

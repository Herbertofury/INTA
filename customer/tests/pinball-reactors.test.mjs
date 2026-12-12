import assert from 'node:assert/strict';
import test from 'node:test';
import {createPinballState,launchPinball,stepPinball} from '../arcade.js';
import {armaments,createSiege,stepSiege} from '../pinball-siege.mjs';
import {ships} from '../pinball-fleet.mjs';
import {createRailPhysics} from '../pinball-physics.mjs';
import {longFlippers} from '../pinball-spine.mjs';
import {capacity,syncCores,breach,targetCore} from '../pinball-reactors.mjs';

function game(armament='pulse',index=0){
  const s=createPinballState();
  s.fleet={index,captured:[0,0]};s.siege=createSiege();
  s.siege.armament=armament;s.siege.nextSpawn=1e3;
  launchPinball(s);s.inShooter=false;s.ball={x:225,y:416,vx:0,vy:0};
  return s;
}
test('a loaded volley costs one charge even with fork and spread, empty cannot shoot or recoil',()=>{
  for(const gun of Object.keys(armaments)){
    const s=game(gun),g=s.siege;
    const input={aim:{x:310,y:84},fire:true};
    g.upgrades.split=1;
    const count=capacity(g);
    for(let i=0;i<count;i++){g.cooldown=0;stepSiege(s,.001,input);}
    assert.equal(g.rounds,0);assert.equal(g.shots,count);
    const b={...s.ball};
    g.cooldown=0;stepSiege(s,.001,input);
    assert.equal(g.shots,count);assert.deepEqual(s.ball,b);
    assert.equal(s.events.filter(e=>e.type==='empty').length,1);
  }
});
test('all rubber faces reload on physical impact with either rail solver, never on a missed swing',t=>{
  const world=createRailPhysics();t.after(()=>world.destroy());
  for(const physics of [null,world])for(const f of longFlippers){
    const s=game('chain'),g=s.siege;s.physics=physics;g.rounds=0;
    for(let j=0;j<28;j++)stepPinball(s,1/120,{[f.side]:j<10});
    assert.equal(g.rounds,0);
    s.ball={x:f.x+f.direction*38,y:f.y-15,vx:0,vy:450};
    for(let j=0;j<6&&!g.rounds;j++)stepPinball(s,1/120,{});
    assert.equal(g.rounds,capacity(g),JSON.stringify({f,b:s.ball}));
    assert.equal(g.reloads,1);assert.ok(g.reloaded.dry);
  }
});
test('trickle feed, deep cells and propulsion retain distinct budgets',()=>{
  const s=game('lance'),g=s.siege;
  g.upgrades.magazine=2;g.upgrades.feed=2;
  assert.equal(capacity(g),12);
  g.rounds=0;
  for(let i=0;i<107;i++)stepSiege(s,1/120,{});
  assert.equal(g.rounds,0);
  stepSiege(s,.01,{});assert.equal(g.rounds,1);
  g.rounds=0;g.stage='departing';s.fleet.departure=true;
  stepSiege(s,1/120,{fire:true});
  assert.equal(g.rounds,0);assert.equal(g.shots,0);
  assert.ok(Math.hypot(s.ball.vx,s.ball.vy)>0);
  assert.ok(s.events.some(e=>e.type==='drive-pulse'));
});
test('boarders attach, drill individual cores, then retarget surviving cells',()=>{
  const s=game(),g=s.siege;
  g.nextSpawn=0;
  stepSiege(s,1/120,{});
  assert.equal(g.enemies.length,3);g.nextSpawn=100;
  const [core]=g.cores,e=g.enemies[0];
  Object.assign(e,{x:core.x,y:core.y,type:'scout',target:0});
  g.enemies=[e];
  stepSiege(s,.01,{});
  assert.ok(e.latched);assert.equal(g.hull,100);
  for(let i=0;i<8*120;i++)stepSiege(s,1/120,{});
  assert.equal(core.hp,0);assert.equal(g.hull,75);
  assert.equal(s.events.filter(e=>e.type==='core-offline').length,1);
  assert.ok(targetCore(g,e).hp>0);
  assert.equal(g.stage,'combat');
});
test('each hull spends its exact shared integrity, repairs damaged cores first and loses at zero',()=>{
  for(let i=0;i<3;i++){
    const s=game('pulse',i),g=s.siege;
    const [port,right,command]=syncCores(s,ships[i]);
    breach(s,port,70);breach(s,right,8);
    assert.equal(g.hull,67);assert.equal(port.hp,0);
    g.hull+=10;syncCores(s,ships[i]);
    assert.equal(port.hp,2);assert.equal(right.hp,25);
    assert.ok(s.events.some(e=>e.type==='core-online'));
    breach(s,port,2);breach(s,right,25);breach(s,command,49);
    stepSiege(s,1/120,{});
    assert.equal(g.stage,'combat');assert.equal(g.hull,1);
    breach(s,command,22);
    stepSiege(s,1/120,{});
    assert.equal(g.hull,0);assert.equal(g.stage,'lost');assert.equal(g.failure,'cores');
    assert.equal(s.phase,'over');
  }
});

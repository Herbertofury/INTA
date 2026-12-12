import {strict as assert} from 'node:assert';
import test from 'node:test';
import {createPinballState,stepPinball} from '../arcade.js';
import {armaments,createSiege} from '../pinball-siege.mjs';
import {createRailPhysics} from '../pinball-physics.mjs';
import {strength,fireImpulse,exitImpulse,keyAim,traceKick} from '../pinball-thrust.mjs';
import {PINBALL} from '../pinball-table.mjs';
import {capacity} from '../pinball-reactors.mjs';

function pilot(id){
  const s=createPinballState();
  s.siege={...createSiege(0xacf),armament:id,nextSpawn:5};
  s.fleet={index:0};s.phase='playing';
  s.ball={x:223,y:415,vx:0,vy:0};
  return s;
}

test('single, forked and spread volleys deliver one opposite impulse on either solver',async()=>{
  for(const rapier of [false,true])for(const id of Object.keys(armaments)){
    const s=pilot(id),g=s.siege;
    if(rapier)s.physics=await createRailPhysics();
    try{
      g.upgrades.split=1;
      const {x,y}=s.ball;
      stepPinball(s,1/240,{fire:true,aim:{x:x+72,y:y+96}});
      const n=strength(s);
      assert.equal(g.shots,1);assert.equal(g.rounds,capacity(g)-1);
      assert.ok(g.bolts.length>1);
      assert.ok(Math.abs(s.ball.vx+n*.6)<.08);
      assert.ok(Math.abs(s.ball.vy+n*.8-PINBALL.gravity/240)<.08);
      assert.ok(n>armaments[id].delay*PINBALL.gravity);
      assert.equal(g.kick.magnitude,n);
      stepPinball(s,1/120,{fire:true,aim:{x:223,y:0}});
      assert.equal(g.shots,1);
      assert.ok(s.ball.vy<0);
    }finally{s.physics?.destroy();}
  }
});
test('braking cancels descent, and a forked shot on a raised wire is released only once',()=>{
  const s=pilot('lance'),b=s.ball;
  b.vy=280;s.siege.upgrades.vector=2;
  fireImpulse(s,Math.PI/2);
  assert.ok(b.vy<0);
  const ride=s.orbit={lift:41},vx=b.vx,vy=b.vy;
  fireImpulse(s,0);fireImpulse(s,Math.PI);
  assert.equal(vx,b.vx);assert.equal(vy,b.vy);
  exitImpulse(s,ride);
  assert.ok(Math.abs(b.vx-vx)<1e-7&&Math.abs(b.vy-vy)<1e-7);
  s.orbit={lift:40};fireImpulse(s,.85);
  exitImpulse(s,s.orbit);
  assert.ok(b.vx<0&&b.vy<vy);
});
test('the gold free-flight lead begins opposite the reticle and accounts for drift and gravity',()=>{
  const s=pilot('pulse'),b=s.ball;
  b.vx=24;
  const aim=keyAim(new Set(['south']),b);
  const track=[];
  traceKick(s,aim,(x,y)=>track.push([x,y]));
  assert.equal(track.length,7);
  stepPinball(s,1/120,{aim,fire:true});
  for(let i=0;i<23;i++)stepPinball(s,1/120,{});
  const [x,y]=track.at(-1);
  assert.ok(Math.abs(x-b.x)<1);assert.ok(Math.abs(y-b.y)<3);assert.ok(y<415);
  s.siege.rounds=0;
  traceKick(s,aim,()=>assert.fail('no prediction on an empty magazine'));
  const vx=b.vx;
  stepPinball(s,1/120,{aim:keyAim(new Set(['east']),b),fire:true});
  assert.ok(Math.abs(vx-b.vx)<1);
  assert.equal(keyAim(new Set(['east','west']),b),null);
});

import {createTour} from '../pinball-scoring.mjs';
import {batContact,checkClimb,clearStreak,recoilRam} from '../pinball-kinetics.mjs';
import {longFlippers} from '../pinball-spine.mjs';

test('recoil rescue requires a live, climbing ball instead of a reset, a tap, or a free transfer shot',async()=>{
  for(const solver of ['Rapier','fixed'])for(const outcome of ['climb','drain','auto','transfer']){
    const s=pilot('lance');
    s.tour=createTour();s.siege.nextSpawn=5;
    if(solver==='Rapier')s.physics=await createRailPhysics();
    try{
      Object.assign(s.ball,{x:223,y:580,vx:0,vy:130});
      if(outcome==='transfer')s.fleet.departure=true;
      stepPinball(s,1/240,{fire:true,aim:outcome==='auto'?null:{x:223,y:640}});
      assert.equal(s.tour.stunt,undefined);
      if(outcome==='drain'){
        assert.ok(s.siege.recovery);s.ball.y+=18;
        checkClimb(s);assert.equal(s.siege.recovery,null);
      }
      for(let i=0;i<42;i++)stepPinball(s,1/240,{});
      if(outcome==='climb'){
        assert.ok(s.ball.y<548);assert.equal(s.tour.stunt.id,'rescue');
        assert.equal(s.tour.style,1550);
      }else assert.ok(!s.tour.stunt);
    }finally{s.physics?.destroy();}
  }
});
test('manual shots chain after a flipper, a reversed drift, a ramming dive and a moving wire',()=>{
  const s=pilot('lance'),g=s.siege;s.tour=createTour();
  const flipper=longFlippers[0];
  batContact(s,flipper,false,true);s.t=.17;
  fireImpulse(s,Math.PI/2,false,true);
  assert.equal(s.tour.stunt.id,'pop');
  assert.equal(s.tour.style,400);
  s.t=.7;
  s.ball.vx=264;s.ball.vy=0;
  fireImpulse(s,0,false,true);
  assert.equal(s.tour.stunt.id,'cut');assert.equal(s.tour.stunt.chain,2);
  s.t=1.2;fireImpulse(s,0,false,true);
  const speed=Math.hypot(s.ball.vx,s.ball.vy);
  recoilRam(s,speed);
  assert.equal(s.tour.stunt.id,'ram');assert.equal(s.tour.stunt.chain,3);
  const score=s.score;s.t=1.24;recoilRam(s,speed);assert.equal(s.score,score);
  const wire=s.orbit={lift:30};s.t=2;
  fireImpulse(s,0,false,true);delete s.orbit;
  exitImpulse(s,wire);
  assert.equal(s.tour.stunt.id,'wire');assert.equal(s.tour.stunt.chain,4);
  g.rounds=0;batContact(s,flipper,true,false);
  assert.equal(s.tour.stunt.id,'return');assert.equal(s.tour.link,5);
  assert.equal(s.tour.style,400+2*650+3*1100+4*950+5*900);
  clearStreak(s);
  assert.equal(s.tour.stunt,null);assert.equal(g.lastAimed,null);
});
test('a partial trigger holds a cradle while a shoulder gives a full stroke',()=>{
  const s=pilot('pulse');
  for(let i=0;i<17;i++)stepPinball(s,1/120,{left:true,leftPower:.35,right:true});
  assert.equal(s.left,.35);assert.equal(s.right,1);
  for(let i=0;i<17;i++)stepPinball(s,1/120,{left:true,leftPower:.15});
  assert.equal(s.left,.15);assert.equal(s.right,0);
});

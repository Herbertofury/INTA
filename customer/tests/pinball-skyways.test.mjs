import test from 'node:test';
import assert from 'node:assert/strict';
import {createPinballState,stepPinball} from '../arcade.js';
import {createRailPhysics} from '../pinball-physics.mjs';
import {createSiege} from '../pinball-siege.mjs';
import {ships} from '../pinball-fleet.mjs';
import {layoutFor} from '../pinball-spine.mjs';
import {skyway} from '../pinball-skyways.mjs';

function play(index,physics){
  const s=createPinballState();
  s.fleet={index,departure:false,flight:null};
  s.phase='playing';s.physics=physics;s.siege=createSiege(187);
  s.siege.nextSpawn=100;s.siege.stage='combat';
  s.focus=.05;
  return s;
}

function scoop(s,side,hz=120){
  const [x,y]=layoutFor(ships[s.fleet.index].id).kickers[side];
  Object.assign(s.ball,{x,y:y+21.1,vx:0,vy:-202});
  const input=side?{right:true}:{left:true};
  s[side?'right':'left']=1;
  let top=0,frames=0;
  for(let i=0;i<hz*2.6;i++){
    stepPinball(s,1/hz,input);
    if(!s.orbit&&frames)break;
    if(!s.orbit)continue;
    frames++;
    assert.equal(s.orbit.side,side);
    assert.equal(s.orbit.ramp,ships[s.fleet.index].id);
    top=Math.max(top,s.orbit.lift);
  }
  const info=' '+[s.fleet.index,side,hz,s.ball.x,s.ball.y];
  assert.ok(frames>hz*.45,'ramp entry'+info);
  assert.ok(top>51,'elevation'+info);
  assert.equal(s.orbit,null,'exit'+info);
  assert.ok(s.ball.y< -820&&s.ball.vy< -100,'exit impulse'+info);
}
test('both scoops feed their physical outboard wires and discharge towards the crown on all ships',()=>{
  const physics=createRailPhysics();
  try{
    for(const engine of [physics,null])for(const hz of [30,60,120])for(const index of [0,1,2]){
      for(const side of [0,1]){
        const s=play(index,engine);
        scoop(s,side,hz);
        if(index===0){assert.ok(s.saveUntil>s.t+13);assert.equal(s.focus,1);}
        if(index===1){assert.ok(s.overdriveUntil>s.t+11);assert.ok(s.spine.heatUntil>s.t+11);}
        if(index===2)assert.equal(s.echoes.length,2);
        assert.ok(s.score>=1200);
        for(let i=0;i<2*hz;i++)stepPinball(s,1/hz);
        scoop(s,1-side,hz);
        assert.equal(s.spine.ramp.combo,true);
        assert.equal(s.siege.flux,100);
      }
    }
  }finally{physics.destroy();}
});
test('the throw switch only takes eligible, upward, in-bounds shots and leaves echoes independent',()=>{
  for(const mode of ['tilt','return','tow','edge','echo']){
    const s=play(0,null);
    if(mode==='tilt')s.tiltUntil=5;
    if(mode==='tow')s.fleet.departure=true;
    const target={x:mode==='edge'?84:63,y:mode==='return'?-321:-318,vx:0,vy:mode==='return'?680:-680};
    if(mode==='echo')s.echoes.push(target);
    else Object.assign(s.ball,target);
    stepPinball(s,1/120);
    assert.equal(s.orbit,null);
  }
});
test('each ship has a continuous, independently shaped, distance-sampled wire',()=>{
  const all=ships.map(s=>skyway(s.id));
  assert.equal(new Set(all.map(r=>r.length)).size,3);
  for(const {path3d} of all){
    assert.equal(path3d[0].lift,0);assert.equal(path3d.at(-1).lift,0);
    for(let n=1;n<path3d.length;n++){
      const a=path3d[n],b=path3d[n-1];
      assert.ok(Math.abs(Math.hypot(a.nx,a.ny)-1)<1e-6);
      assert.ok(Math.hypot(a.x-b.x,a.y-b.y,a.lift-b.lift)<10.01);
    }
  }
});

test('ball, rails and low spans clear every upper bumper and separated heights clear each crossover',()=>{
  for(const ship of ships){
    const {path3d}=skyway(ship.id);
    const {switches,kickers}=layoutFor(ship.id);
    for(const [n,a] of path3d.entries()){
      for(const p of [...switches,...kickers.map(([x,y])=>({x,y,r:20}))]){
        if(a.lift>35)continue;
        for(const x of [a.x,446-a.x]){
          assert.ok(Math.hypot(p.x-x,p.y-a.y)>p.r+14,ship.name+' wire '+n+' vs '+p.x+','+p.y);
        }
      }
      for(let j=n+5;j<path3d.length;j++){
        const b=path3d[j];
        assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=24||Math.abs(a.lift-b.lift)>=24,ship.name+' overpass');
      }
    }
  }
});

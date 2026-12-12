import test from 'node:test';
import assert from 'node:assert/strict';
import {createPinballState,stepPinball,launchPinball} from '../arcade.js';
import {createRailPhysics} from '../pinball-physics.mjs';
import {createSiege} from '../pinball-siege.mjs';
import {ships} from '../pinball-fleet.mjs';
import {longFlippers,laneLogic} from '../pinball-spine.mjs';
import {captureWells,highLogic,machineTargets,machines,stars} from '../pinball-meridian.mjs';

function play(index,physics){
  const s=createPinballState();
  s.fleet={index,departure:false,flight:null};
  s.physics=physics;s.siege=createSiege(187);
  s.siege.nextSpawn=100;s.siege.stage='combat';
  return s;
}
test('90–100% plunger shots reach the machine hall on every hull without a teleport or input assist',()=>{
  const rail=createRailPhysics();
  try{
    assert.equal(longFlippers.length,10);
    for(const engine of [rail,null])for(let i=0;i<3;i++)for(const charge of [.90,.91,.94,.97,1]){
      const s=play(i,engine);s.charge=charge;assert.equal(launchPinball(s),true);
      let lastY=s.ball.y;
      for(let j=0;j<600&&s.ball.y> -1240;j++){
        stepPinball(s,1/120);
        assert.ok(Math.abs(s.ball.y-lastY)<18,'per-tick travel');
        lastY=s.ball.y;
      }
      assert.ok(s.spine?.high?.visits>0&&s.ball.y<=-1240,[i,charge,s.ball.y]);
    }
  }finally{rail.destroy();}
});
test('Copperwake has a full-width escape along the left side of the crown pop',()=>{
  const rail=createRailPhysics();
  try{
    for(const i of [99,150])for(const physics of [rail,null]){
      const s=play(1,physics);s.phase='playing';
      Object.assign(s.ball,{x:89+(i%110)*2.52,y:-1651,vx:(i*313)%1441-720,vy:i%2?132:-200});
      for(let j=0;j<35*120&&s.ball.y<32;j++)stepPinball(s,1/120);
      assert.ok(s.ball.y>=32&&s.ball.y<62&&s.ball.x>=141&&s.ball.x<=303,JSON.stringify(s.ball));
    }
  }finally{rail.destroy();}
});
const reward=(s,n,x,y,type)=>{s.score+=n;s.events.push({type,x,y,n});};
function roll(s,x,y){
  Object.assign(s.ball,{x,y,vx:0,vy:-110});
  laneLogic(s,s.ball,y+.91,reward);
}
test('five separate rollover lanes complete a constellation, restore hull and play two echoes',()=>{
  for(let i=0;i<3;i++){
    const s=play(i);s.siege.hull-=30;
    roll(s,...stars[0]);roll(s,...stars[0]);
    assert.equal(s.score,480);
    for(const star of stars.slice(1))roll(s,...star);
    assert.equal(s.spine.high.slots,1);assert.equal(s.spine.high.stars,0);
    assert.equal(s.siege.hull,s.siege.maxHull-10);assert.equal(s.score,9900);
    assert.equal(s.echoes.length,2);assert.ok(s.echoes[0].vx*s.echoes[1].vx<0);
  }
});
test('each moving set pays for distinct hits, consumes the lights and grants its own effect',()=>{
  for(const [i,{id}] of ships.entries()){
    const s=play(i);s.siege.hull-=24;
    s.focus=0;s.siege.enemies=[{nextFire:.4,stagger:0}];s.spine={};
    for(let j=0;j<machineTargets(id,0).length;j++){
      s.t+=1.42;
      const p=machineTargets(id,s.t)[j];
      Object.assign(s.ball,{x:p.x,y:p.y+p.r+8,vx:0,vy:-520});
      highLogic(s,id,s.ball,s.ball.y+2,reward,1/240);
      assert.ok(s.ball.vy>0,JSON.stringify([id,j,s.ball]));
    }
    const a=s.spine.high;
    assert.equal(a.machines,1);assert.equal(a.targets,0);assert.equal(s.multiplier,2);
    assert.ok(s.events.find(e=>e.type==='machine'&&e.n===machines[id].points));
    if(i===0){assert.equal(s.siege.enemies[0].stagger,2.4);assert.equal(s.focus,1);assert.equal(s.saveUntil,s.t+18);}
    if(i===1){assert.equal(s.siege.overload,6);assert.equal(s.spine.heatUntil,s.t+19);}
    if(i===2){assert.equal(s.siege.hull,s.siege.maxHull-6);assert.equal(s.echoes.length,2);assert.equal(a.phaseUntil,s.t+15);}
  }
});
test('a lock bank is directional, steered and timed, and tilt or departure disables the award',()=>{
  for(const mode of ['pair','expired','tilt','out','echo']){
    const s=play(0);s.left=1;
    roll(s,...captureWells[0]);assert.ok(s.ball.vx>340);
    s.t=mode==='expired'?19:6;
    if(mode==='tilt')s.tiltUntil=10;
    if(mode==='out')s.fleet.departure=true;
    if(mode==='echo')laneLogic(s,{x:407,y:-1368,vx:0,vy:0},-1367,reward);
    else roll(s,...captureWells[1]);
    assert.equal(s.spine.high.chain,mode==='pair'?1:0);
    if(mode==='pair')assert.ok(s.ball.vx<0&&s.ball.vy< -800&&s.echoes.length===2);
  }
});

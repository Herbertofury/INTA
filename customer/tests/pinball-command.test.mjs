import test from 'node:test';
import assert from 'node:assert/strict';
import {createPinballState} from '../arcade.js';
import {createSiege,stepSiege} from '../pinball-siege.mjs';
import {commands,commandContact,flyCommand,crackCommand} from '../pinball-command.mjs';

function duel(index=0){
  const s=createPinballState();
  s.fleet={index,captured:[0,0]};s.siege=createSiege(2246);
  Object.assign(s.siege,{wave:2*index+2,armament:'pulse',nextSpawn:0});
  s.phase='playing';s.ball={x:223,y:370,vx:0,vy:0};
  advance(s,1);
  const g=s.siege,e=g.enemies[0];
  assert.ok(e.parts);g.enemies=[e];g.nextSpawn=100;
  return {s,e,g};
}
function advance(s,ticks,input={}){
  for(let i=0;i<ticks;i++){s.t+=1/120;stepSiege(s,1/120,input);}
}
function bolt(g,part,damage){
  g.bolts.push({x:part.x,y:part.y+39,vx:0,vy:-8000,life:.3,damage,hit:0});
}

test('each carrier announces a unique telegraphed pattern and obeys its own collision data',()=>{
  const sets=new Set();
  for(let n=0;n<3;n++){
    const {s,e,g}=duel(n),c=commands[n];
    assert.equal(e.hp,c.core+2*c.guard);
    assert.equal(e.flag,n);
    advance(s,304);
    assert.equal(g.bolts.length,0);
    assert.ok(g.warnings.length>=2);
    sets.add(g.warnings.length);
    for(const p of e.parts){
      const q=p.outer;
      assert.equal(commandContact(e,q.x,q.y-120,q.x,q.y+120),q);
      const w=g.warnings.find(w=>w.side===p.side);
      assert.ok(w&&w.until>g.elapsed);
      assert.equal(w.x,p.x);assert.equal(w.y,p.y);
    }
    advance(s,162);
    assert.ok(g.bolts.some(b=>b.command&&b.hostile&&b.color));
  }
  assert.equal(sets.size,3);
});

test('direct moving pod hits pay once and cancel only the correct pending salvo',()=>{
  const {s,e,g}=duel(1);
  advance(s,306);
  const [left,right]=e.parts;
  bolt(g,left,5);advance(s,1);
  // Five damage plus the three-point weak-spot bonus leaves one
  // point to travel through the shared shield to the far side.
  assert.equal(left.hp,0);assert.equal(right.hp,6);
  assert.ok(g.warnings.length>0&&g.warnings.every(w=>w.side===1));
  assert.equal(g.kills,0);assert.equal(g.flux,22);
  assert.equal(s.events.filter(q=>q.type==='pod-break').length,1);
  bolt(g,right,5);advance(s,1);
  assert.ok(e.exposed);assert.equal(g.warnings.length,0);
  assert.equal(g.flux,44);assert.equal(g.kills,0);
  assert.equal(s.events.filter(q=>q.type==='command-open').length,1);
  advance(s,111);assert.equal(g.bolts.length,0);
  advance(s,50);assert.ok(g.warnings.length&&g.warnings.every(w=>w.side===0));
  bolt(g,e,41);advance(s,1);
  assert.equal(g.kills,1);assert.equal(g.warnings.length,0);
  assert.ok(g.fall&&g.enemies.length===0);
  assert.equal(s.events.filter(q=>q.type==='pod-break').length,2);
});

test('one large hit carries through both pods without duplicating the parent kill',()=>{
  const {s,g,e}=duel(2);
  advance(s,305);
  bolt(g,e,500);advance(s,2);
  assert.equal(g.kills,1);
  assert.equal(g.enemies.length,0);assert.equal(g.warnings.length,0);
  assert.equal(s.events.filter(q=>q.type==='command-open').length,1);
  assert.equal(s.events.filter(q=>q.type==='command-down').length,1);
  assert.equal(s.events.filter(q=>q.type==='pod-break').length,2);
  assert.equal(s.score,5800);
});
test('ball rams can bank off an outer wing. Losing the wing removes the actual collider',()=>{
  const {s,g,e}=duel();
  advance(s,225);
  const part=e.parts[1].outer;
  const x=part.x+part.radius+6,y=part.y;
  s.ball={x,y,vx:-1290,vy:0};
  advance(s,1);
  assert.equal(e.parts[1].hp,0);assert.ok(s.ball.vx>0);
  assert.equal(e.parts[0].hp,1);
  assert.equal(e.hp,e.maxHp-9);
  assert.equal(commandContact(e,x,y,x-13,y),null);
  assert.equal(g.kills,0);
});
test('leaving the lower deck draws the command ship up the table without teleporting it to the ball',()=>{
  for(let n=0;n<3;n++){
    const {s,e}=duel(n);
    advance(s,232);s.ball.y=-1708;
    let prev=e.y;
    for(let frame=0;frame<1530;frame++){
      e.age+=1/120;flyCommand(s,e,1/120);
      assert.ok(Math.abs(e.y-prev)<=1.8);prev=e.y;
      for(const p of e.parts)assert.ok(p.outer.x>=30&&p.outer.x<=416);
    }
    assert.ok(e.y< -1350);
    const before=e.hp;
    assert.equal(crackCommand(s,e,3,e),3);assert.equal(e.hp,before);
    assert.equal(e.parts[0].hp,commands[n].guard-3);
  }
});

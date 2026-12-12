import test from 'node:test';
import assert from 'node:assert/strict';
import {stepPinball,createPinballState} from '../arcade.js';
import {createSiege} from '../pinball-siege.mjs';
import {createRailPhysics} from '../pinball-physics.mjs';
import {course,lessons,beginLesson,flyLesson} from '../pinball-school.mjs';
import {cabinetStorage} from '../pinball-saves.mjs';
import {stunts} from '../pinball-kinetics.mjs';

const practice=(index,physics)=>{
  const s=createPinballState();
  s.physics=physics;s.siege=createSiege(26);
  s.fleet={index:0,flight:null,captured:[0,0]};
  beginLesson(s,index,'lance',stepPinball);
  return s;
};
const tick=(s,input={})=>flyLesson(s,1/120,input,stepPinball);
for(const engine of ['JS','Rapier'])test(engine+' scores every lesson via a real manual shot',()=>{
  const physics=engine==='Rapier'?createRailPhysics():null;
  try{
    for(const [index,item] of lessons.entries()){
      const s=practice(index,physics);
      if(item.id==='pop'){
        for(let i=0;i<8;i++)tick(s,{left:true});
        assert.ok(s.siege.stroke);assert.ok(s.events.some(e=>e.type==='flip'));
      }
      if(item.id==='wire')assert.ok(s.orbit?.u>0);
      const start=s.t;
      for(let i=0;i<400;i++)tick(s,{fire:true});
      assert.equal(s.t,start);
      assert.equal(s.siege.shots,0);
      assert.equal(s.school.stage,'aim');
      const [dx,dy]=item.vector;
      tick(s,{fire:true,aim:{x:s.ball.x+dx*95,y:s.ball.y+dy*95}});
      for(let i=0;i<360;i++)tick(s);
      assert.equal(s.school.stage,'done',item.id);
      assert.equal(s.siege.shots,1);
      assert.ok(s.siege.kick.aimed);
      assert.equal(s.tour.tricks[item.id],1);
      assert.equal(s.school.cleared.points,stunts[item.id][1]);
      assert.equal(s.siege.enemies.length,0);
      if(item.id==='return')assert.equal(s.siege.reloads,1);
      if(item.id==='wire')assert.equal(s.orbitMask,1);
      assert.equal(s.log,undefined);
    }
  }finally{physics?.destroy();}
});
test('a wrong-way rescue drains without the rescue bonus or free completion',()=>{
  const s=practice(1);
  tick(s,{fire:true,aim:{x:223,y:410}});
  for(let i=0;i<240;i++)tick(s);
  assert.equal(s.school.stage,'retry');
  assert.equal(s.school.cleared,undefined);
  assert.equal(s.tour.tricks,undefined);
});
test('only six completion flags persist, with page storage fallback and replay of a finished course',()=>{
  const damaged=course({getItem:()=>'-1'});
  assert.equal(damaged.count(),0);
  const memory=cabinetStorage(()=>{throw Error('offline');});
  const book=course(memory);
  assert.equal(book.first(),0);
  for(let i=0;i<5;i++)book.mark(i);
  book.mark(0);assert.equal(book.count(),5);
  assert.equal(book.first(2),5);
  assert.equal(book.mark(5),63);
  assert.equal(book.first(),-1);
  assert.equal(book.count(),6);
});

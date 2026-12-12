import test from 'node:test';
import assert from 'node:assert/strict';
import {createPinballState} from '../arcade.js';
import {createSiege} from '../pinball-siege.mjs';
import {dismount,stepDeck} from '../pinball-boarding.mjs';
import {captureFinish} from '../pinball-replay.mjs';

function contact(lost,parried){
  const s=createPinballState();
  s.siege=createSiege(77);s.fleet={index:0};
  dismount(s);
  const d=s.deck,e=d.drones.find(o=>o.type==='danger');
  Object.assign(d,{x:0,z:7,pitch:-.08,camera:'first',charge:12});
  Object.assign(e,{x:0,z:4.5,h:1.82,angle:0,stun:1,lost,parried});
  d.drones=[e,{...e,i:8,x:1.4,z:3.8,stun:0,hp:8,max:8,type:'sentinel',fire:9}];
  assert.equal(captureFinish(s),undefined);
  stepDeck(s,1/120,{tapRip:true});
  assert.equal(d.execution.progress,0);
  return s;
}

for(const [name,lost,parried] of [['Wingbreaker',0,false],['Last feather',1,false],
  ['Last feather',2,false],['Meltdown',3,false],['Reversal',0,true]]){
  test(name+' (lost '+lost+') can be replayed forwards and backwards without changing gameplay',()=>{
    const s=contact(lost,parried);
    const take=captureFinish(s),film=take.review(),other=take.review();
    assert.equal(take.name,name);
    const frames=new Map();
    for(let i=0;i<=take.length;i++){
      if(i>0)stepDeck(s,1/120,{});
      if(i===1)assert.equal(captureFinish(s),undefined);
      if([0,25,59,88,132,take.length].includes(i))frames.set(i,structuredClone(s.deck));
    }
    assert.ok(s.deck.execution);assert.equal(s.deck.finishes,1);
    stepDeck(s,1/120,{});
    assert.equal(s.deck.execution,null);
    const saved=structuredClone(s.deck),balance=s.score,count=s.events.length;
    for(const i of [0,59,88,take.length,132,25,0,88,59,take.length]){
      for(const camera of ['first','third']){
        const copy=film.seek(i,camera);
        assert.deepEqual(copy,{...frames.get(i),camera,review:true});
        assert.notEqual(copy.drones,s.deck.drones);
      }
      assert.deepEqual(other.seek(-10,'first'),{...frames.get(0),review:true});
    }
    assert.deepEqual(film.seek(10000,'first'),{...frames.get(take.length),review:true});
    assert.deepEqual(s.deck,saved);assert.equal(s.score,balance);assert.equal(s.events.length,count);
  });
}

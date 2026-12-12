import test from 'node:test';
import assert from 'node:assert/strict';
import {createPinballState} from '../arcade.js';
import {createSiege} from '../pinball-siege.mjs';
import {dismount,stepDeck} from '../pinball-boarding.mjs';
import {captureFinish} from '../pinball-replay.mjs';
import {lensPose} from '../pinball-director.mjs';
import {blocked,roomFor,floorAt} from '../pinball-rooms.mjs';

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

test('orbit lens stays inside both decks at the doors, under galleries and beside full-height columns',()=>{
  const s=contact(0,false);
  const d=captureFinish(s).review().seek(51,'third');
  for(const late of [true,false]){
    const room=roomFor({late});
    for(const [x,z] of [[0,7],[0,room.back-.46],[room.width-1.1,-9],[0,room.front+2.4],
      [room.towers[0][0]+room.towers[0][2]+.5,room.towers[0][1]]]){
      const h=floorAt(room,x,z);
      Object.assign(d,{x,z,y:h});Object.assign(d.execution,{x,z,dx:0,dz:-1.56,h:h+1.65});
      for(const aspect of [.5,1.6])for(const rise of [-.27,.18,1.02])for(let i=0;i<36;i++){
        d.lens={angle:Math.PI*i/18,rise,span:.88};
        const cam=lensPose(room,d,aspect);
        assert.ok(cam,JSON.stringify({x,z,i,late,aspect,rise}));
        assert.ok(cam.h>floorAt(room,cam.x,cam.z)+.21);
        assert.ok(!blocked(room,cam.x,cam.z,.17,cam.h-.16));
        assert.ok(cam.back>.81&&cam.fov>=21&&cam.fov<=92);
      }
    }
  }
});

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

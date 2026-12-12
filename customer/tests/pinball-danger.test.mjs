import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {createPinballState} from '../arcade.js';
import {createSiege} from '../pinball-siege.mjs';
import {dismount,stepDeck} from '../pinball-boarding.mjs';
import {atWing} from '../pinball-danger.mjs';
import {grabTarget} from '../pinball-salvage.mjs';
import {roomFor,blocked,finishSide,finishPose,eyePose} from '../pinball-rooms.mjs';

function room(index=0){
  const s=createPinballState();
  s.siege=createSiege(77);s.fleet={index};dismount(s);
  const d=s.deck,e=d.drones.find(o=>o.type==='danger');
  d.drones=[e];d.x=e.x=0;d.z=7;e.z=1;e.h=2.35;e.angle=0;
  return {s,d,e,r:roomFor(d)};
}
function play(s,frames,k={}){for(let i=0;i<frames;i++)stepDeck(s,1/120,k);}
function fire(s,e,sign){
  const d=s.deck,p=atWing(e,sign);
  d.yaw=Math.atan2(p.x-d.x,d.z-p.z);
  d.pitch=Math.atan2(p.h-1.55-d.y,Math.hypot(p.x-d.x,p.z-d.z));
  play(s,1,{manual:true,fire:true});play(s,16);
}
test('scoped hits at a wing joint shear it, interrupt the attack and suppress only that side of the volley',()=>{
  const {s,d,e}=room();
  e.fire=0;
  for(let i=0;i<4&&!e.lost;i++)fire(s,e,-1);
  assert.equal(e.lost,1);assert.equal(e.aim,null);assert.ok(e.stun>d.t);
  assert.equal(s.events.filter(v=>v.type==='deck-shear').length,1);
  e.stun=0;e.aim={x:d.x,z:d.z,h:1.2,end:d.t,duration:.9};
  play(s,1);
  assert.equal(d.orbs.length,2);
  assert.ok(d.orbs.every(v=>v.type==='danger'&&v.source===e.i));
});
test('readable winding, physical dive, damage, and emergency pulse interrupt',()=>{
  for(const action of ['hit','pulse','dodge']){
    const {s,d,e}=room();
    d.safe=0;e.fire=0;e.volley=1;
    play(s,37);
    assert.ok(e.aim?.strike);assert.equal(d.shield,100);
    if(action==='pulse'){
      play(s,1,{tapWave:true});assert.equal(e.aim,null);assert.ok(e.stun>d.t);
    }
    if(action==='dodge')play(s,55,{right:true});
    play(s,185);
    assert.equal(!!e.swoop,false);
    if(action==='hit')assert.equal(d.shield,81);
    else assert.equal(d.shield,100);
    if(action==='dodge')assert.ok(s.events.some(v=>v.type==='deck-dodge'));
  }
});
test('the Nightglass guard resists a fresh Wave, but a physically reflected dart can open Wingbreaker',()=>{
  const {s,d,e,r}=room(2);
  e.z=4.2;e.h=1.83;play(s,1,{tapWave:true});
  assert.equal(grabTarget(d,r),null);
  d.orbs.push({x:d.x,z:d.z-.45,h:1.41,vx:0,vz:14,vy:0,dmg:14,source:e.i,expires:d.t+3});
  play(s,1,{tapDash:true});play(s,9);
  assert.equal(d.parries,1);assert.ok(e.parried&&e.stun>d.t);
  assert.equal(grabTarget(d,r),e);
  play(s,1,{tapRip:true});play(s,94);
  assert.ok(d.execution.remnant);
  assert.equal(d.finishes,1);assert.equal(d.guard,1);assert.equal(d.bonus,1);assert.equal(d.reclaimed,8);
  play(s,72);
  assert.equal(d.execution,null);assert.ok(d.dangerWon);assert.equal(d.kills,1);
});
test('cinematic arc clears columns, leaves first person in the helmet, and respects motion reduction',()=>{
  for(const index of [0,2]){
    const {d,r}=room(index);
    for(const yaw of [0,1.5,-2.4]){
      d.yaw=yaw;
      d.execution={type:'danger',x:d.x,z:d.z,dx:Math.sin(yaw)*1.7,dz:-Math.cos(yaw)*1.7,side:finishSide(r,d,yaw)};
      for(const camera of ['first','third']){
        d.camera=camera;
        for(let j=0;j<=24;j++){
          d.execution.progress=j/24;
          const v=eyePose(r,d),p=finishPose(r,d,v,true);
          assert.ok(!blocked(r,p.x,p.z,.24,p.h));
          if(camera==='first')assert.deepEqual(v,p);
          const still=finishPose(r,d,v,false);
          assert.equal(still.yaw??yaw,yaw);
        }
      }
    }
  }
});
test('danger.bin carries a full articulated glTF with the provided body, eyes and wing textures',()=>{
  const packed=readFileSync(new URL('../assets/pinball/danger.bin',import.meta.url));
  const manifest=readFileSync(new URL('../assets/pinball/DANGER.txt',import.meta.url),'utf8');
  assert.equal(createHash('sha256').update(packed).digest('hex'),manifest.match(/Runtime danger\.bin SHA-256\s+([0-9a-f]{64})/)[1]);
  const data=gunzipSync(packed);
  assert.equal(data.toString('ascii',0,4),'glTF');
  assert.equal(data.readUInt32LE(8),data.length);
  const len=data.readUInt32LE(12);
  const glb=JSON.parse(data.toString('utf8',20,20+len));
  assert.deepEqual(glb.meshes.map(m=>m.name),['Hull','Iris','Inlay','Vanes']);
  assert.equal(glb.skins[0].joints.length,102);
  assert.equal(glb.meshes.reduce((n,m)=>n+glb.accessors[m.primitives[0].indices].count/3,0),239200);
  for(const name of ['G_chest','L_Wing_Base','R_Wing_B_03','GD_head','GD_hand_L','G_calf_R',
      'GD_fng_c2_R','GD_fng_b3_L','GD_pupil_L','GD_pupil_R','GD_eyelid_up_R',
      'GS_eyebrow_in_L','G_jaw','G_lip_low_base','GS_lip_side_R']){
    assert.ok(glb.nodes.some(n=>n.name===name),name);
  }
  assert.equal(glb.images.length,3);
  for(const image of glb.images){
    const offset=len+28+glb.bufferViews[image.bufferView].byteOffset;
    assert.equal(data.toString('ascii',offset+8,offset+12),'WEBP');
  }
  for(const m of glb.meshes){
    const acc=glb.accessors[m.primitives[0].attributes.WEIGHTS_0];
    const start=28+len+glb.bufferViews[acc.bufferView].byteOffset;
    const joints=glb.accessors[m.primitives[0].attributes.JOINTS_0];
    const skin=28+len+glb.bufferViews[joints.bufferView].byteOffset;
    assert.equal(joints.count,acc.count);
    assert.ok(data.subarray(skin,skin+joints.count*4).every(i=>i<glb.skins[0].joints.length));
    for(let i=start;i<start+acc.count*4;i+=4){
      assert.equal(data[i]+data[i+1]+data[i+2]+data[i+3],255);
    }
  }
});

test('different openings branch to distinct finishers, reward once and return to the original pitch',()=>{
  for(const [route,lost] of [['',0],['feather',1],['feather',2],['meltdown',3],['reversal',0]]){
    const {s,d,e}=room();
    Object.assign(e,{z:4.5,h:1.82,lost,stun:1,parried:route==='reversal'});
    const second={...e,i:8,x:1.4,z:3.8,stun:0,hp:8,max:8,type:'sentinel',fire:9};
    d.drones.push(second);
    d.pitch=-.192;d.camera='third';d.charge=7;
    play(s,1,{tapRip:true});
    assert.equal(d.execution.route,route);
    if(lost===1||lost===2)assert.equal(d.execution.hand,lost===1?1:-1);
    // A friendly shot fired before the grab must not steal the execution.
    d.orbs.push({friendly:true,x:e.x,z:e.z,h:e.h,vx:0,vz:0,vy:0,dmg:999,expires:d.t+2});
    play(s,94);
    assert.equal(d.finishes,1);assert.equal(d.reclaimed,8);
    if(route==='reversal')assert.equal(d.charge,100);
    if(route==='meltdown'){assert.ok(d.overdrive>8);assert.equal(d.kills,2);}
    if(route==='feather'){assert.ok(second.stun>d.t+2);assert.equal(d.kills,1);}
    play(s,99);
    assert.ok(Math.abs(d.pitch+.192)<1e-8);assert.equal(d.execution,null);
    assert.equal(d.wrecks.length,1);assert.equal(s.events.filter(e=>e.type==='deck-rip').length,1);
    assert.equal(d.lastBreak.route,route);
    if(route)assert.equal(s.events.filter(e=>e.type==='deck-'+route).length,1);
  }
});
test('both eyes and chase camera resolve the same wing joints even at close range',()=>{
  for(const camera of ['first','third'])for(const sign of [-1,1]){
    const {d,e,s}=room();
    e.z=3.3;e.h=2.55;e.stun=3;d.camera=camera;
    const p=atWing(e,sign);
    for(let i=0;i<4;i++){
      d.yaw=Math.atan2(p.x-d.x,d.z-p.z);
      const back=camera==='third'?3.32:0,rise=back*.395;
      const gradient=(p.h-1.55-d.y-rise)/(Math.hypot(p.x-d.x,p.z-d.z)+back);
      d.pitch=Math.atan((gradient*(9+back)+rise)/9);
      play(s,1,{manual:true,fire:true});play(s,15);
    }
    assert.equal(e.lost,sign===-1?1:2);
    assert.equal(e.hp,e.max-8);
  }
});

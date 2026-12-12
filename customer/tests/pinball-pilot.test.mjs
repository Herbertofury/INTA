import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../assets/cyber-survivors/renderer-vendor.mjs';
import {readSurfaces} from '../pinball-iona.mjs';
import {makePilot} from '../pinball-pilot.mjs';

const bytes=readFileSync(new URL('../assets/pinball/iona.bin',import.meta.url));
const binary=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length);
const data=readSurfaces(binary);
test('Iona contains only the intended facial surface, eyes and glove base with valid indices',()=>{
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'c5a79c67f45b81b700554be83afd337c441f0700bcc0d3924fdcf5d9e57d853a');
  assert.deepEqual(data.map(x=>x.points.length/3),[14130,546,546,831]);
  assert.throws(()=>readSurfaces(binary.slice(0,1004)));
  assert.throws(()=>readSurfaces(new ArrayBuffer(4)));
  const broken=binary.slice(0);new DataView(broken).setUint16(12+6*14130,65535,true);
  assert.throws(()=>readSurfaces(broken));
});
test('the pilot occupies human scale and the eye camera never intersects the suit in first person',()=>{
  const scene=new T.Scene();
  for(const [model,scheme,visor] of [[data,0,false],[data,2,true],[null,1,true]]){
    const pilot=makePilot(T,scene,model,scheme,visor);
    const idle={x:0,y:0,z:0,yaw:0,vx:0,vz:0,step:0,zoom:0,dash:0,heat:0,grounded:true,pitch:0,t:0,landAt:-1};
    pilot.pose(idle,0,true);
    const bounds=new T.Box3().setFromObject(pilot.root,true);
    assert.ok(bounds.min.y>=-.035&&bounds.min.y<.05);
    assert.ok(bounds.max.y>1.64&&bounds.max.y<1.83);
    assert.ok(bounds.max.x-bounds.min.x<1.35);
    for(let j=0;j<30;j++){
      pilot.pose({...idle,step:j*.22,vx:2,vz:-6,grounded:j<14,yaw:j*.12,t:j/60},j/60,true,false,j%2===0);
      pilot.root.updateMatrixWorld();
      const visible=new T.Box3();
      pilot.root.traverseVisible(m=>{
        if(!m.isMesh)return;
        m.geometry.boundingBox||m.geometry.computeBoundingBox();
        visible.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld));
        assert.ok(m.matrixWorld.elements.every(Number.isFinite));
      });
      if(j%2===0)assert.ok(visible.max.y<1.23);
      else assert.ok(visible.max.y>1.46);
    }
    pilot.destroy();assert.equal(scene.children.length,0);
  }
});

test('Morpho has four moving vanes, retracts out of the first-person view and releases its mesh buffers',()=>{
  const scene=new T.Scene(),pilot=makePilot(T,scene,data,3,false,15);
  const d={x:0,y:0,z:0,yaw:0,vx:0,vz:0,step:0,zoom:0,dash:0,heat:0,grounded:true,pitch:0,t:0,landAt:-1};
  const parts=[];let disposed=0;
  pilot.root.traverse(m=>{
    if(!m.isMesh||!m.name.endsWith('vane'))return;
    parts.push(m);
    m.geometry.addEventListener('dispose',()=>disposed++);
    for(const a of Object.values(m.geometry.attributes))assert.ok(a.array.every(Number.isFinite));
  });
  assert.equal(parts.length,4);
  const span=()=>{
    const range=new T.Box3();pilot.root.updateMatrixWorld();
    pilot.root.traverseVisible(m=>{if(parts.includes(m))range.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld));});
    return range.isEmpty()?0:range.max.x-range.min.x;
  };
  for(const m of parts)m.geometry.computeBoundingBox();
  pilot.pose(d,1,true);
  const folded=span();
  pilot.pose({...d,grounded:false,dash:.98},1,true);
  assert.ok(span()>folded+.3);
  pilot.pose(d,2,true,false,true);assert.equal(span(),0);
  pilot.destroy();assert.equal(disposed,4);
});

test('tether sockets follow glove deformation and align between forearm and world cameras',async()=>{
  const {grip}=await import('../pinball-grip.mjs');
  const {tailor}=await import('../pinball-tailor.mjs');
  const studio=tailor(T);
  for(const side of [-1,1]){
    const parent=new T.Group();
    parent.scale.setScalar(.001);parent.position.set(.2*side,-.08,-.69);
    const g=grip(T,studio,parent,side,data);
    const mesh=g.hand.children[0],geo=mesh.geometry;
    for(const key of ['position','normal']){
      const target=geo.morphAttributes[key][0];
      assert.equal(target.count,geo.attributes[key].count);
      assert.ok(target.array.every(Number.isFinite));
      assert.notDeepEqual(target.array,geo.attributes[key].array);
    }
    const saved=[];
    for(const progress of [0,.067,.12,.33,.57,.82,1]){
      g.curl({progress,route:'feather',hand:side});
      const weight=mesh.morphTargetInfluences[0];
      assert.ok(weight>=0&&weight<=1);
      saved.push(weight);
    }
    assert.equal(saved[3],1);
    assert.equal(saved.at(-1),saved[0]);
    for(const aspect of [.46,1,1.78,2.16])for(const fov of [63,79,88]){
      const first=new T.PerspectiveCamera(66,aspect,.015,6);
      const room=new T.PerspectiveCamera(fov,aspect,.041,175);
      room.position.set(-3.3,4.1,7.9);
      room.rotation.set(.31,.91,.13);
      first.updateMatrixWorld();room.updateMatrixWorld();
      const [x,z,y]=g.anchor(room,first);
      const p=new T.Vector3(x,y,z).project(room);
      const q=new T.Vector3(-side*23,-113,-7);
      g.hand.localToWorld(q).project(first);
      assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<1e-10);
    }
  }
  studio.dispose();
});

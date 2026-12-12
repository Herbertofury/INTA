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

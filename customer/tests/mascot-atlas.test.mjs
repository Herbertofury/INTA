import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mascotAtlasFrame} from '../mascot-atlas.mjs';

test('every Dot and Saeko source cell fits its original-sized bounded atlas strip',async()=>{
  for(const name of ['dot','saeko']){
    const root=new URL(`../assets/mascots/${name}/`,import.meta.url);
    const data=JSON.parse(await readFile(new URL('agent.json',root)));
    const manifest=JSON.parse(await readFile(new URL('map-strips.json',root)));
    const atlas=await Promise.all(manifest.map(async strip=>{
      const url=new URL(strip.file,root);
      const png=await readFile(url), width=png.readUInt32BE(16),height=png.readUInt32BE(20);
      assert.ok(width<=2048&&height<=2048);assert.equal(height,strip.bottom-strip.top);
      return {...strip,url:url.href,width,height};
    }));
    let count=0;
    for(const animation of Object.values(data.animations))for(const frame of animation.frames){
      for(const [x,y] of frame.images||[]){
        const cell=mascotAtlasFrame(atlas,x,y),strip=atlas.find(a=>a.url===cell?.url);
        assert.ok(strip&&cell.x+data.framesize[0]<=strip.width&&cell.y+data.framesize[1]<=strip.height);
        assert.equal(cell.y+strip.top,y);count++;
      }
    }
    assert.ok(count>300,`${name} should cover hundreds of authored cells`);
  }
});

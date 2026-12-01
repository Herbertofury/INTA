import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {inflateSync} from 'node:zlib';
import {parseAcs} from '../assets/mascots/vendor/vivify/parse.js';
import {convertAcs} from '../assets/mascots/acs-convert.js';

function sourcePixel(model,refs,x,y){
  for(const ref of refs){
    const image=model.images[ref.imageIndex],px=x-ref.x,py=y-ref.y;
    if(px<0||py<0||px>=image.width||py>=image.height)continue;
    const i=(py*image.width+px)*4;
    if(image.rgba[i+3])return [...image.rgba.subarray(i,i+4)];
  }
  return [0,0,0,0];
}
function readGeneratedPng(png){
  const width=png.readUInt32BE(16),height=png.readUInt32BE(20),chunks=[];
  for(let i=8;i<png.length;){const n=png.readUInt32BE(i);if(png.toString('ascii',i+4,i+8)==='IDAT')chunks.push(png.subarray(i+8,i+8+n));i+=12+n;}
  const rows=inflateSync(Buffer.concat(chunks)),stride=width*4+1;
  assert.equal(rows.length,height*stride);
  return (x,y)=>[...rows.subarray(y*stride+1+x*4,y*stride+5+x*4)];
}
for(const name of ['dot','saeko'])test(`${name} original foreground layers survive conversion and are present in the shipped atlas`,async()=>{
  const folder=new URL(`../assets/mascots/${name}/`,import.meta.url);
  const input=await readFile(new URL('source.acs',folder)), model=parseAcs(Uint8Array.from(input)), converted=convertAcs(input);
  const atlas=readGeneratedPng(await readFile(new URL('map.png',folder)));
  let changedPixels=0;
  for(const clip of ['RestPose','Show','Greeting']){
    const frames=model.animations.find(x=>x.name===clip).frames;
    frames.forEach((frame,i)=>{
      if(frame.images.length<2)return;
      const [left,top]=converted.data.animations[clip].frames[i].images[0];
      for(let y=0;y<model.info.height;y++)for(let x=0;x<model.info.width;x++){
        const expected=sourcePixel(model,frame.images,x,y),offset=((top+y)*converted.width+left+x)*4;
        const actual=converted.rgba.subarray(offset,offset+4),prior=sourcePixel(model,[...frame.images].reverse(),x,y);
        for(let channel=0;channel<4;channel++)assert.equal(actual[channel],expected[channel]);
        assert.deepEqual(atlas(left+x,top+y),expected);
        if(expected.some((v,c)=>v!==prior[c]))changedPixels++;
      }
    });
  }
  assert.ok(changedPixels>300,`${name}: test must hit changed overlapping pixels`);
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { CHARACTERS, nextFrameIndex, normalizeCompanionSettings, COMPANION_COMPATIBILITY, createCompanionQueue } from '../../mascot.js';
import { convertAcs } from './acs-convert.js';
import { parseAcs } from './vendor/vivify/parse.js';
import { BinaryReader } from './vendor/vivify/binary-reader.js';

const base = new URL('./', import.meta.url);
const source = JSON.parse(await readFile(new URL('provenance.json', base), 'utf8'));
for(const [filename,hash]of Object.entries(source.acsReader.files))assert.equal(createHash('sha256').update(await readFile(new URL(`vendor/vivify/${filename}`,base))).digest('hex'),hash,`Pinned ACS reader: ${filename}`);
for(const [filename,hash]of Object.entries(source.conversion.files))assert.equal(createHash('sha256').update(await readFile(new URL(filename,base))).digest('hex'),hash,`ACS conversion adapter: ${filename}`);
let frames = 0, animations = 0, totalBytes = 0;
for (const character of CHARACTERS) {
  const data = JSON.parse(await readFile(new URL(`${character.id}/agent.json`, base), 'utf8'));
  const sounds = JSON.parse(await readFile(new URL(`${character.id}/sounds.json`, base), 'utf8'));
  const map = await readFile(new URL(`${character.id}/map.png`, base));
  assert.equal(map.subarray(1, 4).toString(), 'PNG');
  const width = map.readUInt32BE(16), height = map.readUInt32BE(20);
  const digest = createHash('sha256').update(map).digest('hex');
  const provenance=source.characters[character.name];
  assert.equal(digest, provenance['map.png'].sha256, `${character.name} proven sprite hash`);
  if(provenance['source.acs']) {
    for(const filename of ['source.acs','agent.json','sounds.json']) {
      const bytes=await readFile(new URL(`${character.id}/${filename}`,base));
      assert.equal(createHash('sha256').update(bytes).digest('hex'),provenance[filename].sha256,`${character.name}/${filename} provenance`);
    }
    const bytes=await readFile(new URL(`${character.id}/source.acs`,base));
    const converted=convertAcs(bytes);
    assert.deepEqual(JSON.parse(JSON.stringify(converted.data)),data,`${character.name} reproducible ACS animation conversion`);
    const imageChunks=[];for(let offset=8;offset<map.length;){const size=map.readUInt32BE(offset);if(map.toString('ascii',offset+4,offset+8)==='IDAT')imageChunks.push(map.subarray(offset+8,offset+8+size));offset+=size+12;}
    const pixels=inflateSync(Buffer.concat(imageChunks)),stride=width*4;
    for(let row=0;row<height;row++){assert.equal(pixels[row*(stride+1)],0);assert.ok(pixels.subarray(row*(stride+1)+1,(row+1)*(stride+1)).equals(Buffer.from(converted.rgba.buffer,row*stride,stride)),`${character.name} source pixel row ${row}`);}
    for(const [key,audio]of Object.entries(converted.sounds))assert.equal(sounds[key],`data:audio/wav;base64,${Buffer.from(audio).toString('base64')}`,`${character.name} reproducible source sound ${key}`);
  }
  assert.ok(data.animations.RestPose?.frames.length, `${character.name} has a real rest pose`);
  assert.ok(data.framesize.length === 2 && data.framesize.every(v => Number.isInteger(v) && v > 0));
  for (const [name, animation] of Object.entries(data.animations)) {
    assert.ok(animation.frames.length, `${character.name}/${name} non-empty`);
    animations++;
    for (const frame of animation.frames) {
      frames++;
      assert.ok(Number.isFinite(frame.duration) && frame.duration >= 0);
      for (const [x,y] of frame.images || []) {
        assert.ok(x >= 0 && y >= 0 && x + data.framesize[0] <= width && y + data.framesize[1] <= height, `${character.name}/${name} frame within PNG`);
      }
      if (frame.sound) assert.match(sounds[frame.sound] || '', /^data:audio\/(?:mpeg|wav);base64,/, `${character.name}/${name} sound exists`);
    }
  }
  totalBytes += map.byteLength;
}
assert.deepEqual(normalizeCompanionSettings({ character: 'MERLIN', enabled: false, motion: false }), { enabled: false, character: 'merlin', motion: false, voice: false, sounds: true, hints: true, idleReactions:true, roam:true, followStyle:'classic', size:'normal' });
assert.equal(normalizeCompanionSettings({ roam: false }).roam, false);
assert.equal(normalizeCompanionSettings({character:'Mother Nature'}).character,'mother-nature');
assert.equal(normalizeCompanionSettings({size:'huge',idleReactions:false}).size,'normal');
assert.equal(normalizeCompanionSettings({ character: '<script>', voice: 'true', sounds: 'true' }).character, 'clippy');
assert.equal(normalizeCompanionSettings({ voice: 'true' }).voice, false);
const branched = { branching: { branches: [{weight:60,frameIndex:4},{weight:25,frameIndex:8}] }, exitBranch: 12 };
assert.equal(nextFrameIndex(branched,2,.1),4);
assert.equal(nextFrameIndex(branched,2,.7),8);
assert.equal(nextFrameIndex(branched,2,.95),3);
assert.equal(nextFrameIndex(branched,2,.1,true),12);
const queue=createCompanionQueue(), trace=[];
const a=queue.add(async()=>{trace.push('a');await Promise.resolve();trace.push('a-end');return true;});
const b=queue.add(async()=>{trace.push('b');return true;});
assert.deepEqual(await Promise.all([a,b]),[true,true]);assert.deepEqual(trace,['a','a-end','b']);
let release;const blocked=queue.add(()=>new Promise(resolve=>{release=resolve;}));
await Promise.resolve();const cancelled=queue.add(()=>{throw new Error('A cancelled action ran');});queue.cancel();release(true);
assert.deepEqual(await Promise.all([blocked,cancelled]),[false,false]);
assert.equal(await queue.add(()=>true),true,'queue remains reusable after cancellation');
assert.throws(()=>convertAcs(new Uint8Array(40)),/signature/,'malformed ACS is rejected');
const originalAcs=await readFile(new URL('robby/source.acs',base));
const frameBomb=Uint8Array.from(originalAcs),reader=new BinaryReader(frameBomb);
reader.seek(new DataView(frameBomb.buffer).getUint32(12,true));reader.u32();reader.string();const firstAnimation=reader.u32();
reader.seek(firstAnimation);reader.string();reader.u8();reader.string();new DataView(frameBomb.buffer).setUint16(reader.pos,65535,true);
assert.throws(()=>parseAcs(frameBomb),/aggregate frame limit/,'frame expansion bounded before parsing frames');
const aliases=100,soundTable=Buffer.alloc(4+aliases*12);soundTable.writeUInt32LE(aliases);
for(let i=0;i<aliases;i++){soundTable.writeUInt32LE(0,4+i*12);soundTable.writeUInt32LE(originalAcs.length,8+i*12);}
const soundBomb=Buffer.concat([originalAcs,soundTable]);soundBomb.writeUInt32LE(originalAcs.length,28);soundBomb.writeUInt32LE(soundTable.length,32);
assert.throws(()=>parseAcs(Uint8Array.from(soundBomb)),/aggregate sound byte limit/,'aliased audio expansion bounded before copying');
const wasmBytes = await readFile(new URL('companion-core.wasm', base));
const { instance } = await WebAssembly.instantiate(wasmBytes);
const core = instance.exports;
assert.equal(core.inta_companion_abi(), 1);
let parityChecks = 0;
function same(name, ...args) { assert.equal(core[name](...args), COMPANION_COMPATIBILITY[name](...args), `${name}(${args.join(',')})`); parityChecks++; }
for (let flags = 0; flags < 64; flags++) same('inta_companion_should_animate', flags);
for (const duration of [0,1,10,16,17,100,650,2000,2500,2501,65535,0xffffffff]) same('inta_companion_frame_duration', duration);
for (let context = 0; context < 32; context++) same('inta_companion_context_animation', context);
for (let action = 0; action < 16; action++) same('inta_companion_action', action);
for (let state = 0; state < 12; state++) for (let event = 0; event < 12; event++) same('inta_companion_request_transition', state, event);
for (const index of [0,1,9,10,11,65535]) for (const count of [0,1,10]) for (const steps of [0,400,401]) for (const elapsed of [0,12000,12001]) same('inta_companion_continue_frame', index, count, steps, elapsed);
console.log(JSON.stringify({ passed: true, characters: CHARACTERS.length, animations, frames, spriteBytes: totalBytes, source: source.commit, runtime: 'rust-wasm', wasmBytes: wasmBytes.length, parityChecks }));

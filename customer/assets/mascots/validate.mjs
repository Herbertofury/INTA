import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { CHARACTERS, nextFrameIndex, normalizeCompanionSettings, COMPANION_COMPATIBILITY } from '../../mascot.js';

const base = new URL('./', import.meta.url);
const source = JSON.parse(await readFile(new URL('provenance.json', base), 'utf8'));
let frames = 0, animations = 0, totalBytes = 0;
for (const character of CHARACTERS) {
  const data = JSON.parse(await readFile(new URL(`${character.id}/agent.json`, base), 'utf8'));
  const sounds = JSON.parse(await readFile(new URL(`${character.id}/sounds.json`, base), 'utf8'));
  const map = await readFile(new URL(`${character.id}/map.png`, base));
  assert.equal(map.subarray(1, 4).toString(), 'PNG');
  const width = map.readUInt32BE(16), height = map.readUInt32BE(20);
  const digest = createHash('sha256').update(map).digest('hex');
  assert.equal(digest, source.characters[character.name]['map.png'].sha256, `${character.name} original sprite hash`);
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
      if (frame.sound) assert.match(sounds[frame.sound] || '', /^data:audio\/mpeg;base64,/, `${character.name}/${name} sound exists`);
    }
  }
  totalBytes += map.byteLength;
}
assert.deepEqual(normalizeCompanionSettings({ character: 'MERLIN', enabled: false, motion: false }), { enabled: false, character: 'merlin', motion: false, voice: false, sounds: false, hints: true });
assert.equal(normalizeCompanionSettings({ character: '<script>', voice: 'true', sounds: 'true' }).character, 'clippy');
assert.equal(normalizeCompanionSettings({ voice: 'true' }).voice, false);
const branched = { branching: { branches: [{weight:60,frameIndex:4},{weight:25,frameIndex:8}] }, exitBranch: 12 };
assert.equal(nextFrameIndex(branched,2,.1),4);
assert.equal(nextFrameIndex(branched,2,.7),8);
assert.equal(nextFrameIndex(branched,2,.95),3);
assert.equal(nextFrameIndex(branched,2,.1,true),12);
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

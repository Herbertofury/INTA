import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {
  CHECKPOINT_DISK_SLOT, CHECKPOINT_FIRMWARE_FILES, CHECKPOINT_GUEST_CONFIG, CHECKPOINT_PROFILE_FILES,
  CHECKPOINT_PROFILES, MAX_CHECKPOINT_BYTES, readPortableCheckpoint, supportsPortableCheckpoint,
  validateRawV86Checkpoint, writePortableCheckpoint,
} from '../emulator-checkpoint.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const rawFixture = () => {
  const entries={state:[7,{__state_type__:'Uint8Array',buffer_id:0}],buffer_infos:[{offset:0,length:4}]};
  const data=new TextEncoder().encode(JSON.stringify(entries));
  const payloadOffset=Math.ceil((16+data.byteLength)/4)*4;
  const bytes=new ArrayBuffer(payloadOffset+4),view=new DataView(bytes);
  [-2039052682,6,bytes.byteLength,data.byteLength].forEach((value,i)=>view.setInt32(i*4,value,true));
  new Uint8Array(bytes,16,data.byteLength).set(data);
  view.setInt32(payloadOffset,399,true);
  return bytes;
};
test('checkpoints are tied to actual bundled runtime, firmware, starter disk and configuration',()=>{
  const format='v86-uncompressed-6';
  const guestConfig={...CHECKPOINT_GUEST_CONFIG,media:CHECKPOINT_DISK_SLOT};
  const base=new URL('../assets/emulator/',import.meta.url);
  const provenance=JSON.parse(readFileSync(new URL('provenance.json',base)));
  for(const [profile,disk] of Object.entries(CHECKPOINT_PROFILE_FILES)){
    const inputs=[...CHECKPOINT_FIRMWARE_FILES,disk].map(name=>{
      const sha=digest(readFileSync(new URL(name,base)));
      assert.equal(sha,provenance.files.find(entry=>entry.file===name)?.sha256,name);
      return [name,sha];
    });
    assert.equal(digest(JSON.stringify({format,guestConfig,inputs})),CHECKPOINT_PROFILES[profile],
      'Change the profile ID if a pinned guest, bundled runtime or configuration changed.');
  }
});
test('round-trip the bounded opaque v86 state without losing bytes',async()=>{
  const bytes=rawFixture();
  const file=await writePortableCheckpoint(bytes,'freedos');
  assert.deepEqual(new Uint8Array(await readPortableCheckpoint(file,'freedos')),new Uint8Array(bytes));
  assert.equal(supportsPortableCheckpoint('local'),false);
  await assert.rejects(writePortableCheckpoint(bytes,'local'),/built-in guest/u);
});
test('reject an unexpected guest, different build and oversized file before reading guest bytes',async()=>{
  const bytes=rawFixture(),file=await writePortableCheckpoint(bytes,'freedos');
  const readSizes=[];
  const observed={size:file.size,slice(start,end){readSizes.push([start,end]);return file.slice(start,end);}};
  await assert.rejects(readPortableCheckpoint(observed,'kolibri'),/came from \(FreeDOS\)/u);
  assert.equal(readSizes.length,2);
  const incompatible=new Uint8Array(await file.arrayBuffer());
  const text=new TextDecoder().decode(incompatible);
  const index=text.indexOf(CHECKPOINT_PROFILES.freedos);
  incompatible[index] ^= 1;
  await assert.rejects(readPortableCheckpoint(new Blob([incompatible]),'freedos'),/different INTA emulator build/u);
  await assert.rejects(readPortableCheckpoint({size:MAX_CHECKPOINT_BYTES+4096,slice(){assert.fail('Rejected before reading');}},'freedos'),/not a valid/u);
});
test('reject content damage and malformed inner layout',async()=>{
  const raw=rawFixture(),file=await writePortableCheckpoint(raw,'freedos');
  const broken=new Uint8Array(await file.arrayBuffer());broken[broken.length-1]^=64;
  await assert.rejects(readPortableCheckpoint(new Blob([broken]),'freedos'),/incomplete or changed/u);
  new DataView(raw).setInt32(8,raw.byteLength-4,true);
  assert.throws(()=>validateRawV86Checkpoint(raw),/not a valid/u);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAcsFile } from '../acs-file-policy.mjs';

test('accepts a bounded .ACS file and rejects unrelated or oversized files',()=>{
  assert.equal(validateAcsFile({name:'Merlin.ACS',size:4096}),true);
  assert.throws(()=>validateAcsFile({name:'character.png',size:4096}),/\.ACS/);
  assert.throws(()=>validateAcsFile({name:'character.acs',size:35}),/36 bytes/);
  assert.throws(()=>validateAcsFile({name:'character.acs',size:16*1024*1024+1}),/16 MB/);
  assert.throws(()=>validateAcsFile({name:'character.acs',size:NaN}),/16 MB/);
});

test('does not inspect or upload file contents during policy validation',()=>{
  const file={name:'local.acs',size:128,arrayBuffer(){throw new Error('must not read yet');}};
  assert.equal(validateAcsFile(file),true);
});

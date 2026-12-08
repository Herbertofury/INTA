import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {verifyCatzRecovery} from '../../scripts/customer-catz-recovery.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'inta-catz-recovery-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const artifacts={};
  for(const [role,prefix,suffix] of [['loader','loader','.mjs'],['wasm','engine','.wasm.gz'],['image','image','.bin.gz'],['game','game','.pack.gz']]){
    const decoded=Buffer.from('synthetic '+role);
    const encoding=role==='loader'?'identity':'gzip',bytes=encoding==='gzip'?gzipSync(decoded):decoded;
    const file='catz-'+prefix+'-'+sha(bytes)+suffix;
    writeFileSync(join(root,file),bytes);
    artifacts[role]={file,encoding,size:bytes.length,sha256:sha(bytes),decodedSize:decoded.length,decodedSha256:sha(decoded)};
  }
  return {root,manifest:{product:'catz-1996',formatVersion:1,artifacts}};
}

test('Catz recovery checks identical stored bytes and independently checks decoded bytes',async t=>{
  const {root,manifest}=fixture(t);
  assert.equal((await verifyCatzRecovery(manifest,root)).files.length,4);
  manifest.artifacts.wasm.decodedSha256='a'.repeat(64);
  await assert.rejects(verifyCatzRecovery(manifest,root),/wasm/);
});

test('Catz recovery caps decompressed output and refuses wrong filenames before reading',async t=>{
  const {root,manifest}=fixture(t);
  manifest.artifacts.wasm.decodedSize=1;
  await assert.rejects(verifyCatzRecovery(manifest,root),/wasm/);
  manifest.artifacts.game.file='../game.pack.gz';
  await assert.rejects(verifyCatzRecovery(manifest,root),/Invalid Catz release artifact/);
});

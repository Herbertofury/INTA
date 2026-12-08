import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {checkPetz5Catalog} from '../../scripts/customer-petz5-catalog-recovery.mjs';

function fixture(){
  const file=(digit,suffix)=>({file:digit.repeat(64)+'.'+suffix,sha256:digit.repeat(64),size:10});
  const manifest={product:'petz-5',formatVersion:1,loader:file('a','js'),data:file('b','data'),
    engine:[{...file('c','gz'),decodedSize:12}],media:[{...file('d','gz'),decodedSize:3}],
    files:[{path:'Petz 5.exe',sha256:'908052f1321f70533e1369c748c92462da24089af6b1fd97939a2b2caa6872ab',offset:0,size:3}]};
  const raw=Buffer.from(JSON.stringify(manifest));
  const assets=[manifest.loader,manifest.data,...manifest.engine,...manifest.media,
    {file:'petz5-release-v2.json',size:raw.length,sha256:createHash('sha256').update(raw).digest('hex')}]
    .map(row=>({name:row.file,state:'uploaded',digest:'sha256:'+row.sha256,size:row.size}));
  return {raw,release:{tag_name:'petz-5-native-v1',draft:false,assets}};
}

test('Petz 5 recovery confirms the exact manifest and metadata without claiming binary recovery',()=>{
  const {raw,release}=fixture();
  let output=checkPetz5Catalog(raw,release);
  assert.equal(output.releaseFiles,5);
  assert.equal(output.binaryBytesDownloaded,false);
  release.assets[0].digest='sha256:'+'e'.repeat(64); // Same file name and size.
  assert.throws(()=>checkPetz5Catalog(raw,release),/mismatched/);
});
test('Petz 5 recovery rejects missing, duplicated and different manifest entries',()=>{
  const {raw,release}=fixture();
  assert.throws(()=>checkPetz5Catalog(raw,{...release,assets:release.assets.slice(1)}),/Missing/);
  assert.throws(()=>checkPetz5Catalog(Buffer.concat([raw,Buffer.from('\n')]),release),/mismatched/);
  assert.throws(()=>checkPetz5Catalog(raw,{...release,assets:[...release.assets,release.assets[0]]}),/duplicate/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {compareCustomerBuild,inventoryCustomerBuild} from '../../scripts/customer-build-recovery.mjs';

const revision='a'.repeat(40),owner='inta-customer-build-v1';
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'inta-recovery-test-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  function add(path,text){
    const file=join(root,path);
    mkdirSync(dirname(file),{recursive:true});
    writeFileSync(file,text);
  }
  add('client/index.html','site');
  add('client/build-info.json',JSON.stringify({owner,version:'1.5.2',sourceRevision:revision,product:'INTA customer website'}));
  add('server/index.js','worker');
  add('server/api.mjs','api');
  add('.openai/hosting.json','{}');
  add('.openai/inta-build.json',JSON.stringify({owner,version:'1.5.2'}));
  add('.openai/drizzle/0001_schema.sql','CREATE TABLE demo (id INTEGER)');
  add('.openai/drizzle/meta/_journal.json','{}');
  return {root,add};
}

test('recovery confirms exact paths and bytes rather than only the file count',t=>{
  const f=fixture(t);
  f.add('client/remove.css','css');
  const expected=inventoryCustomerBuild(f.root,revision);
  assert.deepEqual(compareCustomerBuild(expected,expected),[]);
  f.add('client/index.html','edit');
  rmSync(join(f.root,'client/remove.css'));
  f.add('client/extra.css','css');
  const rebuilt=inventoryCustomerBuild(f.root,revision);
  assert.deepEqual(compareCustomerBuild(rebuilt,expected),[
    'changed: client/index.html','missing: client/remove.css','unexpected: client/extra.css']);
  assert.throws(()=>compareCustomerBuild(rebuilt,{...expected,files:[...expected.files,expected.files[0]]}),/invalid member/);
});

test('recovery refuses an unexpected revision, live database files and linked paths',t=>{
  const f=fixture(t);
  assert.throws(()=>inventoryCustomerBuild(f.root,'b'.repeat(40)),/source revision does not match/);
  f.add('client/backup.sqlite','fixture; not customer data');
  assert.throws(()=>inventoryCustomerBuild(f.root,revision),/unsafe path/);
  rmSync(join(f.root,'client/backup.sqlite'));
  if (process.platform!=='win32'){
    symlinkSync(join(f.root,'server/api.mjs'),join(f.root,'client/copy.js'));
    assert.throws(()=>inventoryCustomerBuild(f.root,revision),/unsafe path/);
  }
});

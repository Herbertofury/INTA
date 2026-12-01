import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

test('vendored ACS parser loads as browser-safe modules and rejects malformed input safely', async t => {
  const root = mkdtempSync(join(tmpdir(), 'inta-acs-parser-'));
  t.after(() => rmSync(root, {recursive:true,force:true}));
  const sourceRoot = new URL('../acs-src/', import.meta.url);
  for (const name of ['binary-reader','rle','image','parse']) {
    const source = readFileSync(new URL(name+'.ts', sourceRoot), 'utf8');
    writeFileSync(join(root,name+'.js'), stripTypeScriptTypes(source,{mode:'strip'}));
  }
  const {parseAcs} = await import(pathToFileURL(join(root,'parse.js')).href);
  assert.throws(()=>parseAcs(new Uint8Array([0,0,0,0])),/bad signature/);
  assert.throws(()=>parseAcs(new Uint8Array([0xc3,0xab,0xcd,0xab])),/ended unexpectedly/);
  const badLocator = new Uint8Array(36);
  new DataView(badLocator.buffer).setUint32(0,0xabcdabc3,true);
  new DataView(badLocator.buffer).setUint32(4,0xffffffff,true);
  assert.throws(()=>parseAcs(badLocator),/outside the selected file/);
});

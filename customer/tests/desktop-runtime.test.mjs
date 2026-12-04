import assert from 'node:assert/strict';
import test from 'node:test';
import {gzipSync} from 'node:zlib';
import runtime, {CHUNK_SIZE, desktopResponse} from '../../scripts/desktop-runtime-worker.mjs';
import {desktopOrigin} from '../desktop-origin.mjs';

test('desktop selection requires a dedicated secure origin or local preview', () => {
  assert.equal(desktopOrigin('https://pc.example', 'https://site.example/INTA/'), 'https://pc.example');
  assert.equal(desktopOrigin('http://localhost:4198', 'http://127.0.0.1:4199'), 'http://localhost:4198');
  for (const origin of ['https://site.example','http://localhost:4198','https://pc.example/path','javascript:bad']) {
    assert.equal(desktopOrigin(origin, 'https://site.example/INTA/'), null);
  }
});

test('the runtime reads a range from the original bytes of a compressed asset', async () => {
  const payload = Buffer.from('original desktop bytes');
  const manifest = {
    files:{'app.js':{size:payload.length,type:'text/javascript',chunks:['script']}},
    gzip:['script'],
  };
  const env = {ASSETS:{fetch:async url=>new Response(url.pathname==='/desktop-files.json'
    ? JSON.stringify(manifest) : gzipSync(payload))}};
  const response = await runtime.fetch(new Request('https://pc.example/app.js',{
    headers:{Range:'bytes=9-15'},
  }),env);
  assert.equal(response.status,206);
  assert.equal(response.headers.get('Cross-Origin-Embedder-Policy'),'credentialless');
  assert.equal(await response.text(),'desktop');
});

test('large app reads span chunks, support suffixes and HEAD, and reject invalid ranges', async () => {
  const a = new Uint8Array(CHUNK_SIZE);
  a[CHUNK_SIZE-1]=7;
  const files = {'Program Files/App.bin':{size:CHUNK_SIZE+2,type:'application/octet-stream',chunks:['a','b']}};
  let reads = 0;
  const fetch = (range, method='GET') => desktopResponse(new Request('https://pc.example/Program%20Files/App.bin',
    {method, headers:range ? {range} : {}}), files, id=> {reads++; return id==='a'?a:Uint8Array.of(8,9);});
  const head = await fetch(null,'HEAD');
  assert.equal(Number(head.headers.get('Content-Length')), CHUNK_SIZE+2);
  assert.equal(reads,0);
  const partial=await fetch(`bytes=${CHUNK_SIZE-1}-`);
  assert.equal(partial.status,206);
  assert.deepEqual([...new Uint8Array(await partial.arrayBuffer())],[7,8,9]);
  assert.deepEqual([...new Uint8Array(await (await fetch('bytes=-1')).arrayBuffer())],[9]);
  assert.equal((await fetch('bytes=999999999-')).status,416);
});

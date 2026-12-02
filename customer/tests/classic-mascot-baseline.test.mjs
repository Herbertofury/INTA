import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

test('Classic preserves the historical overlay and hint behavior from fb0a969',()=>{
  const source=readFileSync(new URL('../mascot.js',import.meta.url),'utf8');
  for(const [start,end,hash] of [
    ['  function popupControls(){','  function layoutClassicOverlays(){','e08774e43544e62527df509b0f5ce5f2703f073b11d9d225ecc43d9ec4ef4f6b'],
    ['  function layoutClassicOverlays(){','  function layoutOverlays(){','795193afff901ff2600a02c7ccde116e303d729cac53d6ca31128203a3b01d2b'],
    ["  on(document, 'pointerover', event => {","  const relayout=",'cf73d8f9961eb571f4093957af69da0d4b1ed21651be4733164a78b3f0cc754d'],
  ]){
    const from=source.indexOf(start),to=source.indexOf(end,from+1);
    assert.ok(from>=0&&to>from);
    const block=source.slice(from,to).replace('layoutClassicOverlays','layoutOverlays');
    assert.equal(createHash('sha256').update(block).digest('hex'),hash);
  }
});

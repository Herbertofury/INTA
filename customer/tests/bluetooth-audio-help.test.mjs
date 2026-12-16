import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES,buildHelpGuide,inferCategory,createHelpState,recordHelpOutcome,helpDraftRequest} from '../help-data.mjs';

test('Bluetooth audio help verifies the output and compares another app before re-pairing',()=>{
  for(const os of ['Windows 10','Windows 11']){
    const guide=buildHelpGuide(`My Bluetooth headphones are connected but have no sound on ${os}`);
    assert.equal(guide.category,'bluetooth-audio');
    assert.equal(guide.service,'hardware');
    assert.equal(guide.firstActions.length,3);
    assert.deepEqual(guide.steps.map(s=>s.id),['bt-audio-connected','bt-audio-output','bt-audio-compare']);
    assert.match(guide.steps[1].instructions.join(' '),/Settings → System → Sound/);
    assert.match(guide.steps[2].instructions.join(' '),/Do not remove a working pairing/);
    assert.ok(guide.sources.some(s=>s.url===SOURCES.bluetoothAudioWindows.url));
  }
});

test('Bluetooth audio matching does not take over pairing, printers, hardware hazards, or unsupported OS instructions',()=>{
  assert.equal(inferCategory('Bluetooth connected but no sound'),'bluetooth-audio');
  assert.equal(inferCategory('My Bluetooth printer will not print'),'printer');
  assert.equal(inferCategory('My Bluetooth headphones are smoking'),'power');
  assert.notEqual(inferCategory('My Bluetooth mouse is not pairing'),'bluetooth-audio');
  assert.notEqual(inferCategory('My Bluetooth headphones will not pair'),'bluetooth-audio');
  for(const issue of ['My Bluetooth speaker is silent on my MacBook','My Bluetooth headset has no audio']){
    const guide=buildHelpGuide(issue);
    assert.equal(guide.category,'bluetooth-audio');
    assert.doesNotMatch(JSON.stringify(guide),/Settings → System|Windows Update|Device Manager/);
  }
});

test('Bluetooth audio checks stay with the same issue, not a new support draft',()=>{
  const state=recordHelpOutcome(createHelpState('Windows 11 Bluetooth headphones have no sound'),'done');
  assert.equal(helpDraftRequest(state,'Windows 11 Bluetooth headphones are still silent').attemptedSteps.length,1);
  const draft=helpDraftRequest(state,'My printer is offline');
  assert.equal(draft.category,'printer');
  assert.deepEqual(draft.attemptedSteps,[]);
});

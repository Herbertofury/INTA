import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

const local='My iPhone says iPhone Storage Full';
const cloud='My iPad says iCloud storage is full and backups paused';
test('local device capacity and iCloud quota use separate first checks',()=>{
  const device=buildHelpGuide(local),icloud=buildHelpGuide(cloud);
  assert.equal(device.steps[0].id,'apple-storage-device');
  assert.equal(icloud.steps[0].id,'apple-storage-icloud');
  assert.match(device.steps[0].instructions.join(' '),/Settings → General → iPhone Storage/u);
  assert.match(icloud.steps[0].instructions.join(' '),/Settings → your name → iCloud/u);
  assert.equal(device.firstActions.length,3);
  assert.match(icloud.steps[1].instructions.join(' '),/can delete it across your other devices/u);
  assert.equal(device.tools[0].url,'https://support.apple.com/en-us/102670');
  assert.equal(buildHelpGuide('Not enough space on my iPad').steps[0].id,'apple-storage-device');
  assert.equal(buildHelpGuide({os:'ios',issue:'iCloud says the storage is almost full'}).steps[0].id,'apple-storage-icloud');
  assert.equal(buildHelpGuide('My iPhone says iPhone storage and iCloud storage are full').steps[0].id,'apple-storage-compare');
});

test('does not confuse existing loss or other devices with the Apple quota guide',()=>{
  for(const s of ['My Mac says iCloud storage is full','iCloud storage full','Android device storage full',
    'My iPhone says Storage Full and I need to recover missing photos','Photos are missing on my iPad and iCloud storage is full',
    'My iPhone storage is not full','My iPhone says storage full and the battery is swollen']) {
    assert.doesNotMatch(buildHelpGuide(s).steps[0].id,/^apple-storage/u,s);
  }
});

test('correcting the quota resets stale results and unsent handoff across variants',()=>{
  const state=recordHelpOutcome(createHelpState(local),'solved');
  assert.equal(updateHelpState(state,{issue:cloud.replace('iPad','iPhone')}).resolved,false);
  const draft=helpDraftRequest(state,cloud.replace('iPad','iPhone'),'schedule');
  assert.equal(draft.resolved,false);
  assert.deepEqual(draft.attemptedSteps,[]);
  assert.equal(helpDraftRequest(state,local+' when I try to record a video').resolved,true);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('Play Store download and update failures use an Android-scoped route',()=>{
  for(const issue of ['Google Play Store download pending on Android','Play Store won’t install apps on my Android phone','The Play Store won’t update one app on Android','My Android app download is stuck in Google Play']){
    const guide=buildHelpGuide(issue);
    assert.equal(guide.steps[0].id,'play-download-scope',issue);
    assert.equal(guide.firstActions.length,3,issue);
    assert.match(guide.steps[0].instructions.join(' '),/available for your device/i);
    assert.match(guide.steps[1].instructions.join(' '),/available storage/i);
    assert.match(guide.steps[2].instructions.join(' '),/Leave app data.*Play services/i);
    assert.ok(guide.sources.some(({url})=>url==='https://support.google.com/googleplay/answer/14122894'));
  }
});

test('unknown device asks for confirmation and other platforms retain their existing guidance',()=>{
  const pending=createHelpState('Google Play Store download pending');
  assert.equal(pending.guide.steps[0].id,'play-download-device');
  assert.doesNotMatch(JSON.stringify(pending.guide.steps),/Storage & cache|clear cache/i);
  assert.equal(updateHelpState(pending,{os:'android'}).guide.steps[0].id,'play-download-scope');
  for(const issue of ['Google Play Store download pending on my Chromebook','Microsoft Store download pending on Windows 11','My Android phone is slow','My Android browser download is stuck','A fake Google Play Store pop-up says download pending on Android','Play Store has an update available for my Android app','My Android app crashes after a successful Google Play Store update']){
    assert.ok(!buildHelpGuide(issue).steps[0].id.startsWith('play-download'),issue);
  }
});

test('draft edits separate pending Play downloads from generic slowdown without discarding clarifications',()=>{
  const download='Google Play Store download pending on Android',slow='My Android phone is slow';
  const old=recordHelpOutcome(createHelpState(download),'solved');
  assert.equal(helpDraftRequest(old,download+' since yesterday').resolved,true);
  for(const [state,issue] of [[old,slow],[recordHelpOutcome(createHelpState(slow),'solved'),download]]){
    for(const intent of ['message','schedule']){
      const request=helpDraftRequest(state,issue,intent);
      assert.equal(request.resolved,false);
      assert.deepEqual(request.attemptedSteps,[]);
      assert.equal(request.intent,intent);
    }
    const changed=updateHelpState(state,{issue});
    assert.deepEqual(changed.outcomes,{});
    assert.equal(changed.index,0);
  }
});

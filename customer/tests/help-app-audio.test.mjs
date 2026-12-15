import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';
const specific='Windows 11 no sound in Spotify but other apps work';
const generic='Windows 11 computer is slow';

test('Windows 11 checks app volume and output without resetting other apps',()=>{
  const g=buildHelpGuide(specific);
  assert.equal(g.steps[0].id,'app-audio-volume');
  assert.match(g.steps[0].instructions.join(' '),/Volume mixer.*under Apps/);
  assert.match(g.steps[0].instructions.join(' '),/Leave the other sliders alone/);
  assert.match(g.steps[1].instructions.join(' '),/same working speakers or headphones/);
  assert.ok(g.sources.some(x=>x.url.endsWith('/fix-app-audio-not-working-while-system-sounds-work-in-windows')));
});
test('Windows 10 mixer is separate and unidentified devices first confirm OS',()=>{
  const g=buildHelpGuide('Windows 10 one app has no audio but system sounds play');
  assert.match(g.steps[0].instructions.join(' '),/taskbar speaker.*Open Volume Mixer/);
  assert.doesNotMatch(g.steps[1].instructions.join(' '),/Volume mixer/);
  assert.equal(buildHelpGuide('Only one app has no sound').steps[0].id,'app-audio-platform');
});
test('microphones, missing endpoints, non-Windows and no sound anywhere do not use one-app route',()=>{
  for (const issue of ['Windows 11 microphone is muted but other apps work','Windows 11 no audio output device but other apps work','Windows 11 no sound anywhere',"Windows 11 no sound in Spotify and other apps don’t work",'Mac no sound in Spotify but other apps work']){
    assert.ok(!buildHelpGuide(issue).steps[0].id.startsWith('app-audio-'),issue);
  }
});
test('changing scope clears progress and unsent checks without losing rephrased progress',()=>{
  for(const [from,to] of [[specific,generic],[generic,specific]]){
    const previous=recordHelpOutcome(recordHelpOutcome(createHelpState(from),'done'),'solved');
    assert.equal(updateHelpState(previous,{issue:to}).index,0);
    assert.deepEqual(updateHelpState(previous,{issue:to}).outcomes,{});
    assert.deepEqual(helpDraftRequest(previous,to).attemptedSteps,[]);
    assert.equal(helpDraftRequest(previous,to).resolved,false);
    assert.equal(helpDraftRequest(previous,from+' this morning').resolved,true);
  }
});

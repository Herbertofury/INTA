import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('Windows text-only size uses the version-specific accessibility setting',()=>{
  for(const [win,menu] of [['Windows 11','Accessibility → Text size'],['Windows 10','Ease of Access → Display']]){
    const g=buildHelpGuide(`Text is too small everywhere in ${win}`);
    assert.equal(g.steps[0].id,'display-text-size');
    assert.ok(g.steps[0].instructions.join(' ').includes(menu));
    assert.match(g.steps[0].instructions.join(' '),/only text/i);
  }
});
test('whole desktop scaling identifies the right display and keeps resolution separate',()=>{
  const g=buildHelpGuide('Windows 11: everything looks too small on my second monitor');
  assert.equal(g.steps[0].id,'display-scale-monitor');
  assert.match(g.steps[0].instructions.join(' '),/Identify/);
  assert.match(g.steps[1].instructions.join(' '),/without lowering the resolution/i);
});
test('narrow routing does not assume Windows or swallow no-signal, single-app zoom, or HDR',()=>{
  for(const issue of ['Mac screen scaling is too small','Chrome text size is too small on Windows 11','No signal on monitor after changing display scaling in Windows 11','Windows 11 HDR colors washed out']){
    assert.doesNotMatch(buildHelpGuide(issue).steps[0].id,/^display-(?:text-size|scale-monitor)$/);
  }
  assert.equal(buildHelpGuide('Text is too small everywhere').steps[0].id,'display-confirm-windows-size');
});
test('draft checks follow the size diagnosis, not just the display category',()=>{
  const old=recordHelpOutcome(createHelpState('Text is too small everywhere in Windows 11'),'done');
  const next='Windows 11: everything looks too small on my second monitor';
  const draft=helpDraftRequest(old,next,'schedule');
  assert.equal(draft.intent,'schedule');
  assert.deepEqual(draft.attemptedSteps,[]);
  assert.deepEqual(updateHelpState(old,{issue:next}).outcomes,{});
  assert.equal(helpDraftRequest(old,'Text is too small across Windows 11').attemptedSteps.length,1);
});

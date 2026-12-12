import assert from 'node:assert/strict';
import test from 'node:test';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('Windows stop-code screens lead to crash triage, regardless of screen color',()=>{
  for(const issue of [
    'My Windows 11 PC shows a blue screen with a stop code',
    'Windows 10 blue screen at startup',
    'Black screen saying your device ran into a problem and needs to restart',
    'My PC shows a BSOD while opening Outlook',
  ]){
    const g=buildHelpGuide(issue);
    assert.equal(g.service,'windows',issue);
    assert.equal(g.steps[0].id,'stop-code-record',issue);
    assert.equal(g.firstActions.length,3);
    assert.match(g.firstActions[0],/stop code/i);
    assert.equal(g.steps[1].id,'stop-code-startup');
    assert.match(g.steps[1].instructions.join(' '),/backup.*reset/i);
    assert.ok(g.sources.some(s=>s.url==='https://support.microsoft.com/en-us/windows/experience/performance-optimization/troubleshooting-windows-unexpected-restarts-and-stop-code-errors'));
  }
});

test('an ordinary blank display, fake warning, or explicit non-Windows platform keeps existing guidance',()=>{
  assert.equal(buildHelpGuide('My Windows 11 monitor is blank and says No signal').steps[0].id,'display-input');
  assert.equal(buildHelpGuide('I see blue screens in my video editor').steps[0].id,'display-input');
  assert.equal(buildHelpGuide('A fake warning pop-up says my device ran into a problem and needs to restart').category,'popup');
  assert.equal(buildHelpGuide('There is smoke from my laptop after a Windows 11 BSOD').category,'power');
  assert.equal(buildHelpGuide({issue:'My Windows 11 PC shows a blue screen with a stop code',os:'macos'}).steps[0].id,'display-input');
});

test('editing between slowdown and stop-code guidance invalidates mismatched checks, not ordinary refinements',()=>{
  const slow='My Windows 11 computer is slow';
  const crash='My Windows 11 PC shows a blue screen with a stop code';
  for(const [from,to] of [[slow,crash],[crash,slow]]){
    const state=recordHelpOutcome(createHelpState(from),'solved');
    const refined=helpDraftRequest(state,from+'. It happened twice today.');
    assert.equal(refined.resolved,true);
    assert.equal(refined.attemptedSteps.length,1);
    const draft=helpDraftRequest(state,to,'schedule');
    assert.equal(draft.resolved,false);
    assert.deepEqual(draft.attemptedSteps,[]);
    assert.equal(draft.intent,'schedule');
    const updated=updateHelpState(state,{issue:to});
    assert.equal(updated.resolved,false);
    assert.deepEqual(updated.outcomes,{});
    assert.equal(updated.index,0);
    assert.equal(state.resolved,true);
  }
});

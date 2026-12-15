import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';
const cap='Windows 11 battery stops at 80%';
const input='Windows 11 battery is plugged in but not charging';
test('a percentage prompts verification, never a presumed charging limit',()=>{
  const g=buildHelpGuide(cap);
  assert.equal(g.steps[0].title,'Check for an active charge limit');
  assert.match(g.steps[0].instructions.join(' '),/percentage by itself does not prove/);
  assert.match(g.steps[1].instructions.join(' '),/keep that protection on/);
});
test('slow or absent charging compares an approved direct cable, charger and port',()=>{
  const g=buildHelpGuide(input);
  assert.equal(g.steps[0].title,'Read the charging status');
  assert.match(g.steps[1].instructions.join(' '),/not through a dock/);
  assert.match(g.steps[2].instructions.join(' '),/usual light workload/);
  assert.equal(buildHelpGuide('Windows battery is charging slowly').steps[0].id,'win-charge-status');
  assert.equal(buildHelpGuide('My Windows laptop is plugged in, not charging').steps[0].id,'win-charge-status');
});
test('damaged batteries, other operating systems and no-power symptoms stay on their own paths',()=>{
  assert.equal(buildHelpGuide('Windows 11 battery is swollen and not charging').steps[0].id,'power-damage');
  for (const issue of ['My MacBook battery is not charging','My Windows PC will not turn on','My iPad battery is not charging']){
    assert.notEqual(buildHelpGuide(issue).steps[0].id,'win-charge-status');
  }
});
test('switching charge diagnoses clears stale steps in the guide and unsent handoff',()=>{
  for (const [from,to] of [[cap,input],[input,cap]]){
    const prior=recordHelpOutcome(recordHelpOutcome(createHelpState(from),'done'),'solved');
    assert.equal(updateHelpState(prior,{issue:to}).index,0);
    const draft=helpDraftRequest(prior,to);
    assert.equal(draft.resolved,false);
    assert.deepEqual(draft.attemptedSteps,[]);
    assert.doesNotMatch(draft.summary,/Checks:/);
    assert.equal(helpDraftRequest(prior,from+' today').resolved,true);
  }
});

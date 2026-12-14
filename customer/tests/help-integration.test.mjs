import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,updateHelpState,recordHelpOutcome,helpDraftRequest} from '../help-data.mjs';

const pairs=[
  ['USB drive: file is too large for the destination file system','The destination file path is too long on my USB drive'],
  ['Browser error: ERR_CERT_DATE_INVALID','This fake virus popup wants me to call tech support'],
  ['Classic Outlook opens web links in the wrong browser','Microsoft Teams web links open in the wrong browser'],
  ['I cannot find my screenshot after Win + Shift + S',"Snipping Tool won't open on Windows 11"],
  ['Personal Hotspot option is missing on iPhone','My iPhone Personal Hotspot connects but has no internet'],
  ['Windows protected your PC: SmartScreen blocked the installer','Smart App Control blocked the installer on Windows 11'],
];
for(const [left,right] of pairs)test(`a revised diagnosis survives no stale step: ${left} ↔ ${right}`,()=>{
  for(const [from,to] of [[left,right],[right,left]]){
    const prior=recordHelpOutcome(recordHelpOutcome(createHelpState(from),'done'),'solved');
    assert.ok(prior.index>0,from);
    const target=buildHelpGuide(to);
    assert.notEqual(prior.guide.key,target.key,to);
    const next=updateHelpState(prior,{issue:to,category:target.category});
    assert.equal(next.guide.steps[0].id,target.steps[0].id,to);
    assert.equal(next.index,0,to);
    assert.equal(next.resolved,false,to);
    assert.deepEqual(next.outcomes,{},to);
    for(const intent of ['message','schedule']){
      const request=helpDraftRequest(prior,to,intent);
      assert.equal(request.service,target.service,to);
      assert.equal(request.intent,intent);
      assert.equal(request.resolved,false,to);
      assert.deepEqual(request.attemptedSteps,[],to);
      assert.doesNotMatch(request.summary,/Checks:/);
    }
  }
});

test('same guide keeps steps and resolution after rephrasing',()=>{
  for(const issue of [pairs[0][0],pairs[3][0],'My computer is running slow']){
    const prior=recordHelpOutcome(recordHelpOutcome(createHelpState(issue),'done'),'solved');
    const rephrased=issue+' today';
    const next=updateHelpState(prior,{issue:rephrased});
    assert.equal(next.guide.key,prior.guide.key);
    assert.equal(next.index,prior.index);
    assert.equal(next.resolved,true);
    assert.deepEqual(next.outcomes,prior.outcomes);
    const draft=helpDraftRequest(prior,rephrased);
    assert.equal(draft.resolved,true);
    assert.deepEqual(draft.attemptedSteps,Object.values(prior.outcomes));
    assert.ok(draft.summary.startsWith(rephrased));
  }
});

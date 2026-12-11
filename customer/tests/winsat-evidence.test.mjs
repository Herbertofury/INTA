import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('legacy WinSAT output is interpreted before normal performance guidance',()=>{
  for(const issue of ['WinSAT says my Windows 11 PC has a low score','Windows Experience Index is low after my upgrade','WinSAT state 2 after a GPU upgrade on Windows 11','What does WinSAT mean?']){
    const guide=buildHelpGuide(issue);
    assert.equal(guide.steps[0].id,'winsat-saved-assessment',issue);
    assert.equal(guide.firstActions.length,3);
    assert.match(guide.steps[0].instructions.join(' '),/not a date/i);
    const states=guide.steps[1].instructions.join(' ');
    for(const [state,meaning] of [[0,'unknown'],[1,'valid'],[2,'hardware'],[3,'no saved'],[4,'invalid']]){
      assert.match(states,new RegExp(`\\b${state}\\b[^.]{0,100}${meaning}`,'i'));
    }
    assert.match(guide.steps[2].instructions.join(' '),/D3DScore.*placeholder/i);
    assert.ok(guide.sources.some(({url})=>url==='https://learn.microsoft.com/en-us/windows/win32/winsat/win32-winsat'));
  }
});

test('do not hijack unrelated guides, explicit non-Windows or safety cases',()=>{
  for(const issue of ['My Mac is slow','WinSAT score on my Mac','Windows 11 is running slowly','My score is low in a game','My Windows PC smells of burning after WinSAT','I saw a fake WinSAT warning pop-up']){
    assert.ok(!buildHelpGuide(issue).steps[0].id.startsWith('winsat-'),issue);
  }
  assert.equal(buildHelpGuide('My Windows PC smells of burning after WinSAT').steps[0].id,'power-damage');
});

test('keeps a clarification, but drops WinSAT outcomes when the issue is corrected',()=>{
  const issue='My WinSAT score is low on Windows 11', ordinary='My Windows 11 PC is slow';
  const score=recordHelpOutcome(createHelpState(issue),'solved');
  const slow=recordHelpOutcome(createHelpState(ordinary),'solved');
  assert.equal(helpDraftRequest(score,issue+' after yesterday’s upgrade').resolved,true);
  for(const [before,after] of [[score,ordinary],[slow,issue]]){
    for(const intent of ['message','schedule']){
      const request=helpDraftRequest(before,after,intent);
      assert.equal(request.resolved,false);
      assert.deepEqual(request.attemptedSteps,[]);
    }
    const changed=updateHelpState(before,{issue:after});
    assert.notEqual(changed.guide.key,before.guide.key);
    assert.deepEqual(changed.outcomes,{});
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('Apple cellular status uses exact line and carrier checks, not router advice',()=>{
  for(const input of ['My iPhone says SOS only','My iPhone shows Searching in the status bar','My iPhone says No Service but Wi-Fi works','My cellular iPad is Searching for service','My iPhone shows No Signal on the cellular line',{issue:'No Service',os:'ios'}]){
    const guide=buildHelpGuide(input);
    assert.equal(guide.steps[0].id,'cellular-status',JSON.stringify(input));
    assert.equal(guide.firstActions.length,3);
    const copy=JSON.stringify(guide.steps);
    assert.match(copy,/15 seconds/);
    assert.match(copy,/Do not erase an eSIM/);
    assert.match(copy,/missing.*carrier/i);
    assert.doesNotMatch(copy,/restart the router|test call.*911/i);
    assert.ok(guide.sources.some(({url})=>url==='https://support.apple.com/en-us/120000'));
  }
});

test('preserve Wi-Fi, app search, monitor and platform paths',()=>{
  for(const [input,first] of [
    ['My iPhone cannot join Wi-Fi','wifi-scope'],
    ['My iPhone says no internet on Wi-Fi','wifi-scope'],
    ['My iPhone has not said No Service but Wi-Fi drops','wifi-scope'],
    ['My iPad is searching in a software app','resource-observe'],
    ['My monitor says no signal','display-input'],
    [{issue:'No Service but Wi-Fi works',os:'android'},'wifi-scope'],
    [{issue:'My iPhone says No Service but Wi-Fi works',os:'windows11'},'wifi-scope'],
    ['I spilled liquid on my iPhone and now it says No Service','power-damage'],
    [{issue:'My iPhone says No Service',category:'printer'},'printer-ready'],
  ])assert.equal(buildHelpGuide(input).steps[0].id,first,JSON.stringify(input));
});

test('edits to or from cellular status drop stale checks and keep same-case notes',()=>{
  assert.equal(updateHelpState(createHelpState('No Service'),{os:'ios'}).guide.steps[0].id,'cellular-status');
  const cellular=recordHelpOutcome(createHelpState('My iPhone says SOS only'),'solved');
  const wifi=recordHelpOutcome(createHelpState('My iPhone Wi-Fi keeps dropping'),'solved');
  assert.equal(helpDraftRequest(cellular,'My iPhone says SOS only at my desk').resolved,true);
  for(const [state,issue,step] of [[cellular,'My iPhone Wi-Fi keeps dropping','wifi-scope'],[wifi,'My iPhone says No Service but Wi-Fi works','cellular-status'],[wifi,'No Service','cellular-status']]){
    for(const intent of ['message','schedule']){
      const request=helpDraftRequest(state,issue,intent);
      assert.equal(request.resolved,false);
      assert.deepEqual(request.attemptedSteps,[]);
      assert.equal(request.intent,intent);
      assert.equal(request.issue,issue);
    }
    const updated=updateHelpState(state,{issue});
    assert.equal(updated.guide.steps[0].id,step);
    assert.deepEqual(updated.outcomes,{});
    assert.equal(updated.index,0);
  }
});

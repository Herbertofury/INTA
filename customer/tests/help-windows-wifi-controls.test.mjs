import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

const missing='Windows 11 Wi-Fi toggle is missing in Settings';
const stuck='Windows 11 Airplane mode won’t turn off';
const general='Windows 11 Wi-Fi is connected but websites will not load';
const control='wifi-control-missing';

test('missing Wi-Fi starts with device controls and leaves the working connection in place',()=>{
  for (const issue of [missing,missing.replace('11','10'),'My Windows Wi-Fi button disappeared',
    {issue:'There is no Wi-Fi option',os:'windows11'}]) {
    const g=buildHelpGuide(issue);
    assert.equal(g.steps[0].id,control);
    assert.equal(g.firstActions.length,3);
    assert.match(g.steps[0].instructions.join(' '),/Keep working Ethernet connected/u);
    assert.match(g.steps[1].instructions.join(' '),/Device Manager → Network adapters/u);
    assert.match(g.steps[1].instructions.join(' '),/Do not remove drivers/u);
    assert.ok(g.steps.every(s=>s.id!=='wifi-router'));
  }
});

test('stuck Airplane mode is not inferred from intentional mode or different radios',()=>{
  const g=buildHelpGuide(stuck);
  assert.equal(g.steps[0].id,'wifi-control-airplane');
  assert.match(g.steps[0].instructions.join(' '),/Airplane mode/u);
  for(const issue of [general,'Windows 11 Wi-Fi can’t find just one network','Windows 11 Airplane mode is off',
    'Windows 11 how do I turn on Airplane mode','Airplane mode is stuck on my Android',
    'Windows 11 Bluetooth toggle is missing with Airplane mode off','Windows 11 Wi-Fi toggle is missing and laptop is burning',
    'Windows 11 Wi-Fi toggle is not missing but the router is down','Windows 11 Wi-Fi toggle is missing and I allowed unwanted remote access']) {
    assert.doesNotMatch(buildHelpGuide(issue).steps[0].id,/^wifi-control/u,issue);
  }
});

test('changing the failure mode drops stale outcomes in the guide and request',()=>{
  const state=recordHelpOutcome(createHelpState(missing),'solved');
  for(const change of [stuck,general]){
    assert.equal(updateHelpState(state,{issue:change}).resolved,false);
    const draft=helpDraftRequest(state,change,'schedule');
    assert.equal(draft.resolved,false);
    assert.deepEqual(draft.attemptedSteps,[]);
  }
  assert.equal(helpDraftRequest(state,missing+' on my laptop').resolved,true);
});

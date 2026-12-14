import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES,buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('iPhone hotspot discovery, missing plan setting and connected-without-internet start differently',()=>{
  const join=buildHelpGuide('My Windows 11 laptop cannot find my iPhone hotspot');
  assert.equal(join.steps[0].id,'hotspot-join');
  assert.match(join.steps[0].instructions.join(' '),/Allow Others to Join.*Stay on that screen/);
  assert.match(join.steps.at(-1).instructions.join(' '),/checkmark alone does not prove internet/);
  assert.deepEqual(join.sources,[SOURCES.iphoneHotspot]);
  const plan=buildHelpGuide('Personal Hotspot option is missing on my iPhone');
  assert.equal(plan.steps[0].id,'hotspot-plan');
  assert.match(plan.steps[0].instructions.join(' '),/carrier.*Do not reset.*eSIM/);
  assert.equal(buildHelpGuide('My computer joins my iPhone hotspot but has no internet').steps[0].id,'hotspot-data');
});

test('hotspot modes preserve other Wi-Fi and security routes and clear stale success',()=>{
  for(const issue of ['Android mobile hotspot not showing','Hotel Wi-Fi no internet','Scam pop-up says my iPhone hotspot is blocked']){
    assert.doesNotMatch(buildHelpGuide(issue).steps[0].id,/^hotspot-/);
  }
  const old=recordHelpOutcome(createHelpState('My iPhone hotspot will not appear'),'solved');
  const issue='My iPhone hotspot now connects but has no internet';
  assert.equal(helpDraftRequest(old,issue).resolved,false);
  assert.deepEqual(updateHelpState(old,{issue}).outcomes,{});
});

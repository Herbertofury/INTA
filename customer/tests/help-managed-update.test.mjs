import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,safeHelpURL,updateHelpState} from '../help-data.mjs';
const policy='Windows 11 Update says some settings are managed by your organization';
const source='https://learn.microsoft.com/en-us/windows/security/cloud-services/windows-update-client-policies';

test('Windows Update organization notice uses read-only policy triage before update repair',()=>{
  const g=buildHelpGuide(policy);
  assert.equal(g.steps[0].id,'update-policy-read');
  assert.match(g.steps[0].instructions.join(' '),/Configured update policies/);
  assert.match(g.steps[1].instructions.join(' '),/do not disconnect.*work or school/iu);
  assert.match(g.steps[1].instructions.join(' '),/banner alone/iu);
  assert.equal(g.tools[0].url,source);
  assert.equal(safeHelpURL(source),source);
  assert.equal(safeHelpURL('https://learn.microsoft.com/en-us/unrelated'),null);
});
test('Windows 10 path is separate; unrelated app banners and ordinary update errors stay on existing routes',()=>{
  const g=buildHelpGuide('Windows Update on Windows 10: some settings are managed by your organization');
  assert.match(g.steps[0].instructions.join(' '),/Update & Security → Windows Update/iu);
  assert.doesNotMatch(g.steps[0].instructions.join(' '),/Configured update policies/);
  for(const issue of ['Chrome updates are managed by your organization','Windows Update failed with an error 0x800f081f','Windows Update is downloading','Windows privacy settings are managed by your organization']){
    assert.notEqual(buildHelpGuide(issue).steps[0].id,'update-policy-read',issue);
  }
});
test('leaving the organization notice clears old progress while rephrasing it keeps checks',()=>{
  const old=recordHelpOutcome(createHelpState(policy),'done');
  const next='Windows Update failed with error 0x800f081f on Windows 11';
  const editable=updateHelpState(old,{issue:next});
  assert.deepEqual(editable.outcomes,{});
  assert.deepEqual(helpDraftRequest(old,next,'message').attemptedSteps,[]);
  assert.equal(helpDraftRequest(old,'Some settings are managed by your organisation in Windows Update on Windows 11','schedule').attemptedSteps.length,1);
});

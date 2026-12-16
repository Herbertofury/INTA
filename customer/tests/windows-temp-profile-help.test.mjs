import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES,buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('temporary Windows profile preserves work before sign-out or restart',()=>{
  for(const message of ['You’ve been signed in with a temporary profile','Windows 11 says We can’t sign in to your account','Windows signed me into a temporary user profile and my files are missing']){
    const g=buildHelpGuide(message);
    assert.deepEqual(g.steps.map(s=>s.id),['temporary-profile-copy','temporary-profile-retry','temporary-profile-verify'],message);
    assert.match(g.firstActions.join(' '),/separate, approved drive.*before restarting or signing out/);
    assert.match(g.steps[0].instructions.join(' '),/Open the copied files.*keep the session open/);
    assert.match(g.steps[1].instructions.join(' '),/Once the copies open.*Do not edit the registry/);
    assert.deepEqual(g.sources,[SOURCES.temporaryProfile]);
  }
});

test('temporary-profile guidance does not capture browser warnings, physical failures, or generic sign-in',()=>{
  for(const issue of ['Scam pop-up says I signed in with a temporary profile','My hard drive is clicking, Windows temporary profile','Can’t sign in to Outlook','Mac says logged in with a temporary profile']){
    assert.ok(!buildHelpGuide(issue).steps.some(s=>s.id.startsWith('temporary-profile-')),issue);
  }
  const state=recordHelpOutcome(createHelpState('My files are missing on Windows 11'),'solved');
  const issue='Windows 11 signed me in with a temporary profile';
  assert.deepEqual(updateHelpState(state,{issue}).outcomes,{});
  assert.equal(helpDraftRequest(state,issue).resolved,false);
});

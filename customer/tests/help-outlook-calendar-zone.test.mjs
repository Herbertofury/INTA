import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

const issue='Outlook meeting is one hour off in my calendar';
test('Outlook calendar time mismatch separates the event time from calendar display settings',()=>{
  for(const text of [issue,'Outlook calendar shows the wrong time zone','Outlook invite shows the wrong time']){
    const g=buildHelpGuide(text);
    assert.equal(g.steps[0].id,'outlook-event-time');
    assert.match(g.steps[0].instructions.join(' '),/same occurrence/);
    assert.match(g.steps[0].instructions.join(' '),/Do not edit or resend/);
    assert.match(g.steps[1].instructions.join(' '),/Settings → Calendar → View/);
    assert.match(g.steps[1].instructions.join(' '),/File → Options → Calendar/);
    assert.equal(g.tools[0].url,'https://support.microsoft.com/en-us/outlook/getstarted/manage-time-zone-settings-in-outlook');
  }
});
test('calendar display guidance does not take over ordinary delivery, clock or missing-event problems',()=>{
  for(const text of ['Outlook cannot send my meeting invitation','Outlook calendar event missing after sync','My Windows clock is one hour off','Google Calendar meeting shows the wrong time']){
    assert.notEqual(buildHelpGuide(text).steps[0].id,'outlook-event-time',text);
  }
});
test('only the same Outlook diagnosis retains recorded checks',()=>{
  const prior=recordHelpOutcome(createHelpState(issue),'done');
  const next='Outlook cannot send or receive email';
  assert.deepEqual(updateHelpState(prior,{issue:next}).outcomes,{});
  assert.deepEqual(helpDraftRequest(prior,next,'schedule').attemptedSteps,[]);
  assert.equal(helpDraftRequest(prior,'My Outlook calendar shows the wrong time for a meeting').attemptedSteps.length,1);
});

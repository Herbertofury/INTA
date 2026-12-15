import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES,buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('Windows web links compare the shell and original app before changing only browser defaults',()=>{
  const g=buildHelpGuide('Windows 11 links open in the wrong browser');
  assert.deepEqual(g.steps.map(s=>s.id),['web-link-compare','web-link-setting','web-link-proof']);
  assert.deepEqual(g.sources,[SOURCES.windowsDefaults]);
  assert.match(g.steps[0].instructions.join(' '),/trusted public web address.*Do not use a PDF/);
  assert.match(g.steps[1].instructions.join(' '),/HTTP and HTTPS.*Leave unrelated file associations/);
});

test('Outlook editions and Teams get an app-specific path without treating it as a Windows default',()=>{
  const instructions=issue=>buildHelpGuide(issue).steps[1].instructions.join(' ');
  const modern=instructions('New Outlook opens links in Edge instead of Firefox');
  assert.match(modern,/Settings → General → Files and links/);
  assert.doesNotMatch(modern,/File → Options/);
  const classic=instructions('Classic Outlook opens hyperlinks in the wrong browser');
  assert.match(classic,/File → Options → Advanced/);
  assert.doesNotMatch(classic,/Settings → General/);
  assert.match(instructions('Microsoft Teams web links open in the wrong browser'),/Teams for Windows.*can be shared between Outlook and Teams/);
  assert.match(instructions('Outlook opens links in a different browser'),/New Outlook.*Classic Outlook/);
  assert.deepEqual(buildHelpGuide('Microsoft Teams links open in the wrong browser').sources,[SOURCES.outlookTeamsBrowser,SOURCES.windowsDefaults]);
});

test('default-browser help does not displace mail delivery, file associations, security or non-Windows cases',()=>{
  for(const issue of ['Outlook cannot send email','Outlook links will not open','Outlook PDF links open in the wrong browser','Teams SharePoint document links open in the wrong browser','Links open in the wrong browser on macOS','Outlook on the web links open in the wrong browser','Suspicious redirect: links open in wrong browser']){
    assert.notEqual(buildHelpGuide(issue).steps[0].id,'web-link-compare',issue);
  }
  assert.equal(buildHelpGuide('Outlook cannot send email').steps[0].id,'email-web');
});

test('changing Outlook edition or mail symptom clears obsolete Guided Help progress and handoff',()=>{
  const old=recordHelpOutcome(createHelpState('New Outlook links open in the wrong browser'),'solved');
  const classic='Classic Outlook links open in the wrong browser';
  assert.equal(updateHelpState(old,{issue:classic}).resolved,false);
  assert.deepEqual(helpDraftRequest(old,classic).attemptedSteps,[]);
  assert.deepEqual(helpDraftRequest(old,'Outlook cannot send email').attemptedSteps,[]);
});

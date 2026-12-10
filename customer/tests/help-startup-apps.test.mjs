import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide, createHelpState, helpDraftRequest, recordHelpOutcome, updateHelpState} from '../help-data.mjs';

const issue = 'Windows 11 takes forever after sign-in and too many startup apps open';
const first = 'startup-app-check';

test('Windows Startup lists the exact app and protects required software', () => {
  for (const input of [issue, issue.replace('11','10'), 'In Windows, my apps open automatically when I sign in',
    {issue:'My apps launch after login', os:'windows11'}]) {
    const g = buildHelpGuide(input);
    assert.equal(g.steps[0].id, first);
    assert.equal(g.firstActions.length, 3);
    assert.match(g.steps[0].instructions.join(' '), /Settings → Apps → Startup/u);
    assert.match(g.steps[1].instructions.join(' '), /Leave security, backup, work-required and remote-support apps alone/u);
    assert.match(g.steps[1].instructions.join(' '), /Restore the original switch/u);
    assert.equal(g.tools[0].url,'https://support.microsoft.com/en-us/windows/experience/startup-boot/configure-startup-applications-in-windows');
  }
});

test('no Windows startup app advice for boot, update, sign-in, other OS or safety cases', () => {
  for (const s of [
    'Windows 11 takes ten minutes before I can sign in', 'Windows 11 won’t start at all',
    'Windows 11 is stuck on the sign-in screen even after I check startup apps',
    'Windows 11 startup apps show a fake virus warning',
    'Windows 11 startup apps open, but the PC is smoking and I smell burning',
    'A Windows 11 startup app reports a new unknown remote access session',
    'Windows 11 apps fail to open automatically with a failed Windows Update',
    'Startup apps open at sign-in on my Mac',
    'Windows 11 startup apps do not open automatically', 'How to enable startup apps in Windows 11',
    'My apps launch after login'
  ]) assert.notEqual(buildHelpGuide(s).steps[0].id, first, s);
});

test('only route changes invalidate results, including unsent request drafts', () => {
  const solved = recordHelpOutcome(createHelpState(issue),'solved');
  const fallback = 'Windows 11 is slow all day, not only at sign-in';
  for (const state of [updateHelpState(solved, {issue:fallback}), helpDraftRequest(solved, fallback, 'schedule')]) {
    assert.equal(state.resolved, false);
    assert.deepEqual(Object.values(state.outcomes || state.attemptedSteps), []);
  }
  assert.equal(helpDraftRequest(solved, issue+' and the desktop is slow for two minutes','message').resolved, true);
  const generic = recordHelpOutcome(createHelpState(fallback),'solved');
  assert.equal(updateHelpState(generic,{issue}).resolved, false);
});

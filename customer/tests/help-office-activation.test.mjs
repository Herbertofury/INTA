import assert from 'node:assert/strict';
import test from 'node:test';
import {buildHelpGuide, createHelpState, helpDraftRequest, recordHelpOutcome, updateHelpState} from '../help-data.mjs';
const issue = 'Excel says Unlicensed Product on Windows 11';
const official = 'https://support.microsoft.com/en-us/microsoft-365-activation-licensing/office-install/unlicensed-product-and-activation-errors-in-office';

test('Office activation checks the installed app, account and desktop-app entitlement', () => {
  for (const input of [issue, 'Microsoft 365 says Product Activation Failed', 'Word cannot activate Office']) {
    const guide = buildHelpGuide(input);
    assert.equal(guide.steps[0].id, 'office-license-identify');
    assert.equal(guide.firstActions.length, 3);
    assert.match(guide.steps[0].instructions.join(' '), /File → Account/);
    assert.match(guide.steps[1].instructions.join(' '), /one-time purchase/i);
    assert.match(guide.steps[1].instructions.join(' '), /work or school.*desktop apps/i);
    assert.match(guide.steps[2].instructions.join(' '), /new blank document/i);
    assert.ok(guide.sources.some(x => x.url === official));
  }
});

test('A Windows license, Protected View, email trouble and phishing are not Office activation', () => {
  for (const input of ['Windows 11 will not activate', 'Word is in Protected View and I cannot edit',
    'Outlook will not send email', 'A browser pop-up says my Office is unlicensed and wants a phone call',
    'Excel on my iPhone says Unlicensed Product']) {
    assert.notEqual(buildHelpGuide(input).steps[0].id, 'office-license-identify', input);
  }
});

test('Word support drafts retain rephrased activation checks but not generic editing checks', () => {
  const state = recordHelpOutcome(createHelpState('Word says Unlicensed Product on Windows 11'), 'done');
  assert.equal(state.guide.steps[0].id, 'office-license-identify');
  assert.equal(helpDraftRequest(state, 'Word in Windows 11 shows Product Activation Failed').attemptedSteps.length, 1);
  const different = 'Word on Windows 11 freezes when I open the app';
  assert.equal(helpDraftRequest(state, different).attemptedSteps.length, 0);
  assert.equal(updateHelpState(state, {issue:different}).index, 0);
});

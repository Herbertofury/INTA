import assert from 'node:assert/strict';
import test from 'node:test';
import {buildHelpGuide, createHelpState, helpDraftRequest, recordHelpOutcome, updateHelpState} from '../help-data.mjs';

const issue = 'Google Drive for desktop is not syncing my files on Windows 11';

test('Drive for desktop checks the same web account and protects changes before reconnecting', () => {
  for (const input of [issue, 'Google Drive files are stuck syncing on my Mac', 'Drive for desktop moved files to Lost & Found']) {
    const guide = buildHelpGuide(input);
    assert.equal(guide.category, 'storage');
    assert.equal(guide.steps[0].id, 'drive-sync-compare');
    assert.equal(guide.firstActions.length, 3);
    assert.match(guide.steps[0].instructions.join(' '), /same Google account/i);
    assert.match(guide.steps[1].instructions.join(' '), /Lost & Found/);
    assert.match(guide.steps[1].instructions.join(' '), /outside every synced folder/i);
    assert.match(guide.steps[1].instructions.join(' '), /open the copy/i);
    assert.match(guide.steps[2].instructions.join(' '), /do not disconnect/i);
    assert.ok(guide.sources.some(x => x.url === 'https://support.google.com/drive/answer/2565956'));
  }
});

test('Browser-only, mobile, other provider and damaged-disk reports do not get this desktop guide', () => {
  for (const input of ['Google Drive upload stuck in Chrome', 'Google Drive app on my Android is not syncing',
    'Windows 11 OneDrive sync pending', 'External drive clicking and Google Drive is not syncing',
    'Google Drive browser website is not syncing after an upload']) {
    assert.notEqual(buildHelpGuide(input).steps[0].id, 'drive-sync-compare', input);
  }
});

test('Rephrasing keeps checks but switching to a different storage issue clears the unsent draft', () => {
  const state = recordHelpOutcome(createHelpState(issue), 'done');
  assert.equal(state.guide.steps[0].id, 'drive-sync-compare');
  assert.equal(helpDraftRequest(state, 'Google Drive not syncing on this computer').attemptedSteps.length, 1);
  const next = 'Windows 11 lost files on my external disk';
  assert.equal(helpDraftRequest(state, next).attemptedSteps.length, 0);
  assert.equal(updateHelpState(state, {issue:next}).index, 0);
});

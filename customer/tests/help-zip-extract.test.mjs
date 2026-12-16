import assert from 'node:assert/strict';
import test from 'node:test';
import {buildHelpGuide, createHelpState, helpDraftRequest, recordHelpOutcome, updateHelpState} from '../help-data.mjs';

const problem = 'Windows 11 cannot extract my ZIP file';
const source = 'https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/zip-and-unzip-files';

test('Windows ZIP extraction checks the source, copies to an empty folder and keeps the original', () => {
  for (const issue of [problem, 'Can’t unzip my downloaded file', 'Extract All fails on report.zip', 'My compressed folder is invalid']) {
    const guide = buildHelpGuide(issue);
    assert.equal(guide.category, 'storage');
    assert.equal(guide.steps[0].id, 'zip-source');
    assert.equal(guide.firstActions.length, 3);
    assert.match(guide.steps[0].instructions.join(' '), /unfamiliar, stop/i);
    assert.match(guide.steps[1].instructions.join(' '), /Extract All.*empty folder/i);
    assert.match(guide.steps[1].expected, /original ZIP/i);
    assert.match(guide.steps[2].instructions.join(' '), /password.*do not/i);
    assert.ok(guide.sources.some(link => link.url === source));
  }
});

test('ZIP codes, creating archives, other platforms and data loss do not get the ZIP extraction guide', () => {
  for (const issue of ['Website will not accept my ZIP code', 'How do I create a ZIP file?',
    'My Mac cannot extract a ZIP file', 'Windows 11 lost files on a drive and cannot extract a ZIP file',
    'Cannot extract a RAR file', 'Outlook blocks a ZIP attachment before I can download it']) {
    assert.notEqual(buildHelpGuide(issue).steps[0].id, 'zip-source', issue);
  }
  assert.equal(buildHelpGuide('Windows 11 lost files on a drive and cannot extract a ZIP file').steps[0].id, 'storage-preserve');
});

test('Changing to a different storage problem clears the extraction checklist, while rephrasing preserves it', () => {
  const state = recordHelpOutcome(createHelpState(problem), 'done');
  assert.equal(state.guide.steps[0].id, 'zip-source');
  assert.equal(helpDraftRequest(state, 'Windows 11 will not unzip the download').attemptedSteps.length, 1);
  const different = 'Windows 11 lost files from my external drive';
  assert.equal(helpDraftRequest(state, different).attemptedSteps.length, 0);
  assert.equal(updateHelpState(state, {issue:different}).index, 0);
});

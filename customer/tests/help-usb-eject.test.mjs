import assert from 'node:assert/strict';
import test from 'node:test';
import {buildHelpGuide, createHelpState, helpDraftRequest, recordHelpOutcome, updateHelpState} from '../help-data.mjs';

const busy = 'Windows 11 won’t eject my USB drive: This device is currently in use';
const source = 'https://support.microsoft.com/en-us/windows/hardware/safely-remove-hardware-in-windows';

test('USB ejection waits for copies and requires Windows confirmation', () => {
  for (const issue of [busy, 'Safely remove hardware is missing for my flash drive', 'Cannot eject external SSD']) {
    const guide = buildHelpGuide(issue);
    assert.equal(guide.category, 'storage');
    assert.equal(guide.steps[0].id, 'usb-eject-idle');
    assert.equal(guide.firstActions.length, 3);
    assert.match(guide.steps[0].instructions.join(' '), /backup.*finish/i);
    assert.match(guide.steps[1].expected, /Safe To Remove Hardware/);
    assert.ok(guide.sources.some(entry => entry.url === source));
    assert.match(guide.steps[2].instructions.join(' '), /leave.*connected/i);
  }
});

test('A Mac, a printer, drive damage, lost files and format prompts are not Windows ejection help', () => {
  for (const issue of ['Mac cannot eject my USB drive','My USB printer says device is currently in use',
    'USB drive clicks and cannot eject', 'Missing files on a flash drive that will not eject',
    'USB drive asks to format and will not eject', 'Windows asks me to eject a DVD tray',
    'I ejected my USB drive and now it is not recognized']) {
    assert.notEqual(buildHelpGuide(issue).steps[0].id, 'usb-eject-idle', issue);
  }
  assert.equal(buildHelpGuide('USB drive clicks and cannot eject').steps[0].id, 'storage-preserve');
});

test('New storage symptoms clear old ejection steps, but rephrasing retains them', () => {
  const state = recordHelpOutcome(createHelpState(busy), 'done');
  assert.equal(state.guide.steps[0].id, 'usb-eject-idle');
  for (const issue of ['Windows 11 cannot eject my USB flash drive','USB drive is busy and will not safely remove']) {
    assert.equal(helpDraftRequest(state, issue).attemptedSteps.length, 1);
  }
  const changed = 'Windows 11 reports lost files on my USB drive';
  assert.equal(helpDraftRequest(state, changed).attemptedSteps.length, 0);
  assert.equal(updateHelpState(state, {issue: changed}).index, 0);
});

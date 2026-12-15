import test from 'node:test';
import assert from 'node:assert/strict';
import {createHelpState, helpDraftRequest, normalizeHelpContext, recordHelpOutcome, updateHelpState} from '../help-data.mjs';

const transitions=[
  ['The destination file path is too long on my USB drive','USB drive: file is too large for the destination file system',false],
  ['Recipient mailbox full','Outlook.com mailbox full',false],
  ['Outlook.com mailbox full','Outlook cannot send email',false],
  ['OneDrive says Sync pending','My disk storage is full',false],
  ['OneDrive says Sync pending','OneDrive is stuck on Processing changes',true],
  ['Outlook.com mailbox full','My Outlook.com mailbox is full',true],
  ['The recipient mailbox is full','Recipient mailbox full',true],
];

for(const [before,after,keep] of transitions){
  test(`Guided Help evidence follows the diagnosis: ${before} → ${after}`,()=>{
    const state=recordHelpOutcome(createHelpState(before),'solved');
    const [check]=Object.values(state.outcomes);
    assert.ok(check);
    for(const intent of ['message','schedule']){
      const draft=helpDraftRequest(state,after,intent);
      assert.equal(draft.intent,intent);
      assert.equal(draft.resolved,keep);
      assert.deepEqual(draft.attemptedSteps,keep?[check]:[]);
      assert.equal(draft.summary.includes('Checks:'),keep);
      assert.ok(draft.summary.startsWith(after));
    }
    const updated=updateHelpState(state,{issue:after,category:normalizeHelpContext(after).category});
    assert.deepEqual(Object.values(updated.outcomes),keep?[check]:[]);
    assert.equal(updated.resolved,keep);
    assert.equal(updated.guide.key===state.guide.key,keep);
  });
}

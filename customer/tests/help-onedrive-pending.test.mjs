import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';
const pend='Windows 11 OneDrive Sync pending';
const processing='OneDrive is stuck on Processing changes';
const disk='Windows 11 disk storage is full';

test('literal pending and processing messages select a cloud-version check, not disk cleanup',()=>{
  for(const [issue,suffix] of [[pend,'onedrive-is-stuck-on-sync-pending'],[processing,'troubleshoot-onedrive-sync-issues-stuck-on-processing-changes']]){
    const guide=buildHelpGuide(issue);
    assert.equal(guide.category,'storage');
    assert.equal(guide.steps[0].id,'onedrive-pending-status');
    assert.equal(guide.steps[1].id,'onedrive-pending-verify');
    assert.ok(guide.sources.some(s=>s.url.endsWith(suffix)));
    assert.match(guide.steps[0].instructions.join(' '),/still advancing is not stuck/);
    assert.match(guide.steps[0].instructions.join(' '),/Do not mark.*online-only, reset OneDrive, or unlink/);
    assert.match(guide.steps[1].instructions.join(' '),/matching name.*not proof that the latest edit arrived/);
    assert.match(guide.steps[1].instructions.join(' '),/keep the local copy/);
  }
});
test('the selected platform and genuine loss, cloud placeholder or paused sync retain their own paths',()=>{
  assert.match(buildHelpGuide(pend).steps[0].instructions[0],/near the Windows clock/);
  assert.doesNotMatch(buildHelpGuide(processing).steps[0].instructions[0],/Windows clock/);
  assert.equal(buildHelpGuide('Windows 11 OneDrive Sync pending and I deleted a file').steps[0].id,'storage-preserve');
  for(const issue of ['Windows 11 OneDrive file needs to work offline','Windows 11 OneDrive says sync paused','Mac OneDrive Sync pending',disk]){
    assert.notEqual(buildHelpGuide(issue).steps[0].id,'onedrive-pending-status',issue);
  }
});
test('crossing the pending route boundary resets the previous progress and unsent contact checks',()=>{
  for(const [from,to] of [[pend,disk],[disk,pend]]){
    const before=recordHelpOutcome(recordHelpOutcome(createHelpState(from),'done'),'solved');
    assert.equal(updateHelpState(before,{issue:to}).index,0);
    assert.deepEqual(updateHelpState(before,{issue:to}).outcomes,{});
    assert.equal(helpDraftRequest(before,to).resolved,false);
    assert.deepEqual(helpDraftRequest(before,to).attemptedSteps,[]);
    assert.equal(helpDraftRequest(before,from+' this morning').resolved,true);
  }
});

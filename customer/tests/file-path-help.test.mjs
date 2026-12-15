import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES,buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('long path separates local copying and extraction from shared sync',()=>{
  const local=buildHelpGuide('Destination Path Too Long when extracting a ZIP file');
  assert.deepEqual(local.steps.map(s=>s.id),['file-path-identify','file-path-local','file-path-proof']);
  assert.match(local.steps[1].instructions.join(' '),/copying one file, not moving it.*short destination folder/);
  assert.deepEqual(local.sources,[SOURCES.filePathLengths]);
  const cloud=buildHelpGuide('SharePoint says file path is too long while syncing');
  assert.equal(cloud.steps[1].id,'file-path-cloud');
  assert.match(cloud.steps[1].instructions.join(' '),/check whether the copy appears.*opens there.*Do not bulk rename/i);
});
test('long path does not capture a URL, full drive or lost files or keep an earlier result',()=>{
  for(const issue of ['The website URL path is too long','File is too large for the destination file system','My hard drive is completely full','My files are lost and it says Path Too Long']){
    assert.doesNotMatch(buildHelpGuide(issue).steps[0].id,/^file-path-/);
  }
  const state=recordHelpOutcome(createHelpState('File path is too long'), 'solved');
  const issue='OneDrive says file path is too long';
  assert.equal(helpDraftRequest(state,issue).resolved,false);
  assert.deepEqual(updateHelpState(state,{issue}).outcomes,{});
});

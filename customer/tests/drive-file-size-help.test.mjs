import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES,buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,safeHelpURL,updateHelpState} from '../help-data.mjs';

test('drive file-size guide distinguishes the FAT32 limit from free space without reformatting',()=>{
  const g=buildHelpGuide('Windows 11: This file is too large for the destination file system');
  assert.equal(g.service,'data-recovery');
  assert.deepEqual(g.steps.map(x=>x.id),['drive-file-size-check','drive-file-size-destination','drive-file-size-verify']);
  assert.match(g.steps[0].instructions.join(' '),/Properties → Size.*free space.*4,294,967,296 bytes/);
  assert.match(g.steps[1].instructions.join(' '),/already formatted.*if the receiving device also supports it/);
  assert.match(g.steps[2].instructions.join(' '),/Copy rather than move.*open it on the receiving device/);
  assert.match(g.firstActions[2],/Do not format or erase/);
  const mac=buildHelpGuide('My file is too big for my USB drive on Mac');
  assert.match(mac.steps[0].instructions[0],/Finder.*Get Info.*Format and Available/);
  assert.deepEqual(mac.sources,[SOURCES.fileSizeLimits,SOURCES.macDiskFormats]);
  assert.equal(safeHelpURL(SOURCES.fileSizeLimits.url),SOURCES.fileSizeLimits.url);
  assert.equal(safeHelpURL('https://learn.microsoft.com/other'),null);
});

test('unrelated upload, data loss and format warning do not become FAT32 advice',()=>{
  for(const issue of ['Email attachment file is too large to upload','My USB drive is full','USB drive is clicking and file is too big','File is too big for USB drive and it says format the disk']){
    assert.ok(!buildHelpGuide(issue).steps.some(x=>x.id.startsWith('drive-file-size-')),issue);
  }
  const before=recordHelpOutcome(createHelpState('My external hard drive is full'),'solved');
  const issue='File is too large for the destination file system';
  assert.equal(helpDraftRequest(before,issue).resolved,false);
  assert.deepEqual(updateHelpState(before,{issue}).outcomes,{});
});

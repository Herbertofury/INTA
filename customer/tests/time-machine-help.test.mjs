import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES,buildHelpGuide,inferCategory,createHelpState,updateHelpState,recordHelpOutcome,helpDraftRequest} from '../help-data.mjs';

test('Time Machine distinguishes destination trouble from capacity without erasing the existing backup',()=>{
  const missing=buildHelpGuide('My Mac Time Machine can’t find the backup disk on Wi-Fi');
  assert.deepEqual(missing.steps.map(s=>s.id),['time-machine-status','time-machine-destination','time-machine-proof']);
  assert.match(missing.steps[1].instructions.join(' '),/Finder under Locations.*same local network/);
  assert.match(missing.steps[2].instructions.join(' '),/compare the last successful backup date/i);
  assert.ok(missing.tools.some(t=>t.url===SOURCES.timeMachine.url));
  const full=buildHelpGuide('Time Machine says my backup disk is full');
  assert.equal(full.steps[1].id,'time-machine-capacity');
  assert.match(full.steps[1].instructions.join(' '),/Mac’s own disk.*backup destination.*keep the old disk intact/);
  assert.match(full.firstActions[2],/do not erase or reformat/);
});

test('Time Machine does not take over file recovery or retain a previous backup result',()=>{
  assert.equal(buildHelpGuide('Recover deleted files from my Mac Time Machine backup').steps[0].id,'storage-preserve');
  assert.equal(buildHelpGuide('My Time Machine backup disk is clicking').steps[0].id,'storage-preserve');
  assert.equal(inferCategory('Time Machine backup message is a scam pop-up'),'popup');
  const state=recordHelpOutcome(createHelpState('My Mac Time Machine stopped backing up'),'solved');
  assert.equal(helpDraftRequest(state,'My Mac Time Machine backup disk is full').resolved,false);
  assert.deepEqual(updateHelpState(state,{issue:'My Mac Time Machine backup disk is full'}).outcomes,{});
});

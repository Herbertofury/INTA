import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES,buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('Windows USB-C video warning checks the entire link and a direct display',()=>{
  const guide=buildHelpGuide('Windows 11 notification: Display connection might be limited');
  assert.deepEqual(guide.steps.map(s=>s.id),['usbc-video-requirements','usbc-video-direct','usbc-video-proof']);
  assert.match(guide.steps[0].instructions.join(' '),/DisplayPort Alt Mode.*Thunderbolt.*Charging.*does not prove/);
  assert.match(guide.steps[1].instructions.join(' '),/safely eject.*one display directly/);
  assert.match(guide.steps[2].expected,/stable picture/);
  assert.deepEqual(guide.sources,[SOURCES.usbCDisplay]);
});

test('specific USB-C warning does not swallow other routes or reuse previous progress',()=>{
  for(const issue of ['My external monitor has no signal','A scam pop-up says display connection might be limited','Liquid spilled on PC; display connection might be limited','Display connection might be limited on Mac']){
    assert.ok(!buildHelpGuide(issue).steps.some(s=>s.id.startsWith('usbc-video-')),issue);
  }
  const state=recordHelpOutcome(createHelpState('External monitor has no signal on Windows 11'),'solved');
  const issue='Display connection might be limited on Windows 11';
  assert.deepEqual(updateHelpState(state,{issue}).outcomes,{});
  assert.equal(helpDraftRequest(state,issue).resolved,false);
});

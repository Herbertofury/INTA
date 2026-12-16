import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES,buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('Windows app-block help preserves SmartScreen and distinguishes Smart App Control',()=>{
  const g=buildHelpGuide('Windows protected your PC');
  assert.deepEqual(g.steps.map(s=>s.id),['windows-app-block-stop','windows-app-block-publisher','windows-app-block-proof']);
  assert.match(g.intro,/does not prove/);
  assert.match(g.firstActions[0],/without running/);
  assert.match(g.steps[1].instructions.join(' '),/official site or Microsoft Store.*Do not disable protection/);
  assert.deepEqual(g.sources,[SOURCES.windowsAppControl,SOURCES.windowsProtectionHistory]);
  assert.match(buildHelpGuide('Smart App Control blocked this app on Windows 11').intro,/Windows 11 protection/);
});

test('blocked-app guidance does not swallow scams, executed files or an OS mismatch',()=>{
  for(const issue of ['Scam pop-up says Windows protected your PC','SmartScreen blocked it but I ran the installer','Windows protected your PC on Mac','Virus detected in Chrome']){
    assert.notEqual(buildHelpGuide(issue).steps[0].id,'windows-app-block-stop',issue);
  }
  const state=recordHelpOutcome(createHelpState('Windows protected your PC'),'solved');
  const issue='Smart App Control blocked the installer';
  assert.deepEqual(updateHelpState(state,{issue}).outcomes,{});
  assert.equal(helpDraftRequest(state,issue).resolved,false);
});

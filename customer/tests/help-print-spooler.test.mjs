import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

const error='Windows 11: The local Print Spooler service is not running.';
const offline='Windows 11 printer is offline';

test('an explicit Print Spooler error checks Windows service state without a queue reset',()=>{
  for(const issue of [error,'Windows 10 print spooler stopped','Win 11 printer spooler service failed to start','Win 11 spooler keeps crashing']){
    const guide=buildHelpGuide(issue);
    assert.equal(guide.category,'printer');
    assert.equal(guide.steps[0].id,'spooler-status');
    assert.match(guide.steps[0].instructions.join(' '),/Start, search for Services/);
    assert.match(guide.steps[0].instructions.join(' '),/Do not change Startup Type, clear spool files or restart a shared print server/);
    assert.match(guide.steps[1].instructions.join(' '),/one app or printer/);
    assert.ok(guide.sources.some(s=>s.url.endsWith('/fix-print-spooler-service-not-running-errors-in-windows')));
    assert.deepEqual(guide.tools,[]);
  }
});

test('unknown devices, normal offline messages and app-only issues do not get Windows service steps',()=>{
  const unidentified=buildHelpGuide('The print spooler is not running');
  assert.equal(unidentified.steps[0].id,'spooler-device');
  assert.deepEqual(unidentified.sources,[]);
  for(const issue of [offline,'Windows 11 Print Spooler is running but my print job is stuck','macOS says the print spooler is not running','Windows 11 printer works but Word will not print']){
    assert.equal(buildHelpGuide(issue).steps[0].id,'printer-ready');
  }
});

test('changing to or from a spooler error resets progress and the unsent request',()=>{
  for(const [from,to] of [[error,offline],[offline,error]]){
    const prior=recordHelpOutcome(recordHelpOutcome(createHelpState(from),'done'),'solved');
    const guide=updateHelpState(prior,{issue:to});
    assert.equal(guide.index,0);
    assert.equal(guide.resolved,false);
    assert.deepEqual(guide.outcomes,{});
    const draft=helpDraftRequest(prior,to);
    assert.deepEqual(draft.attemptedSteps,[]);
    assert.equal(draft.resolved,false);
    assert.doesNotMatch(draft.summary,/Checks:/);
    assert.equal(helpDraftRequest(prior,from+' It happened this morning.').resolved,true);
  }
});

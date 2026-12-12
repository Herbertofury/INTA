import assert from 'node:assert/strict';
import test from 'node:test';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

const paused='My Windows 11 laptop is plugged in but the battery won’t charge past 80%';
const noPower='My Windows 11 laptop has no power';

test('battery ceiling guidance checks the status rather than treating a percentage as proof',()=>{
  const g=buildHelpGuide(paused);
  assert.equal(g.category,'power');
  assert.equal(g.steps[0].id,'charging-status');
  assert.equal(g.firstActions.length,3);
  assert.match(g.steps[0].instructions.join(' '),/heart.*Smart charging/i);
  assert.match(g.steps[0].expected,/percentage alone/i);
  assert.match(g.steps[1].instructions.join(' '),/loses charge/i);
  assert.ok(g.steps.flatMap(s=>s.sources).includes('chargeWindows'));
});

test('Mac hold wording has its own route and Windows 10 does not inherit the Windows 11 badge',()=>{
  const mac=buildHelpGuide('My MacBook says Charging On Hold');
  assert.equal(mac.steps[0].id,'charging-status');
  assert.match(mac.steps[0].instructions.join(' '),/Charging On Hold/);
  assert.match(mac.steps[0].instructions.join(' '),/Charge to Full Now/);
  assert.doesNotMatch(mac.steps[0].instructions.join(' '),/taskbar/);
  const win10=buildHelpGuide(paused.replace('11','10'));
  assert.equal(win10.steps[0].id,'charging-status');
  assert.doesNotMatch(win10.steps[0].instructions.join(' '),/heart/);
});

test('electrical damage, a no-power PC and a phone retain their existing guidance',()=>{
  assert.equal(buildHelpGuide(paused+' and I smell burning').steps[0].id,'power-damage');
  assert.equal(buildHelpGuide(noPower).steps[0].id,'power-cable');
  assert.equal(buildHelpGuide('My iPhone battery won’t charge past 80%').steps[0].id,'power-cable');
});

test('editing between no power and a charging ceiling drops mismatched results',()=>{
  for(const [before,after] of [[noPower,paused],[paused,noPower]]){
    const s=recordHelpOutcome(createHelpState(before),'solved');
    assert.equal(helpDraftRequest(s,before+' today.').resolved,true);
    const draft=helpDraftRequest(s,after);
    assert.equal(draft.resolved,false);
    assert.deepEqual(draft.attemptedSteps,[]);
    assert.deepEqual(updateHelpState(s,{issue:after}).outcomes,{});
  }
});

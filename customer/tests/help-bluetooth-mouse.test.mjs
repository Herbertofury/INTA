import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

const issue = 'My Bluetooth mouse keeps disconnecting on Windows 11';
const title = 'bt-mouse-power-range';

test('Bluetooth mouse drop first preserves input and distinguishes Windows versions', () => {
  for (const [version,settings] of [['11','Bluetooth & devices'],['10','Bluetooth & other devices']]) {
    const g=buildHelpGuide(issue.replace('11',version));
    assert.equal(g.steps[0].id,title);
    assert.equal(g.firstActions.length,3);
    assert.match(g.steps[0].instructions.join(' '),/working touchpad.*fresh batteries.*close to the PC/u);
    assert.ok(g.steps[1].instructions[0].includes(settings));
    assert.match(g.steps[1].instructions.join(' '),/Do not remove.*another Bluetooth device/u);
    assert.equal(g.tools[0].url,'https://support.microsoft.com/en-us/windows/hardware/bluetooth/bluetooth-keeps-disconnecting-in-windows');
  }
});

test('USB receivers, never paired, safety issues and other platforms stay out', () => {
  for (const s of [
    'My wireless mouse disconnects on Windows 11', 'Windows 11 Bluetooth keyboard keeps disconnecting',
    'My Bluetooth mouse USB receiver cuts out on Windows 11', 'My Bluetooth mouse never pairs in Windows 11',
    'My Bluetooth mouse keeps disconnecting on my Mac', 'My Bluetooth mouse disconnects and there is smoke on Windows 11',
    'My Bluetooth mouse keeps disconnecting and my files are encrypted on Windows 11',
  ]) assert.notEqual(buildHelpGuide(s).steps[0].id,title,s);
});

test('corrected symptom drops the former result but a clarification keeps useful checks', () => {
  const solved=recordHelpOutcome(createHelpState(issue),'solved');
  for (const symptom of ['My Windows 11 PC is slow at startup','My Windows 11 mouse uses a USB receiver and it disconnects']) {
    const edited=helpDraftRequest(solved,symptom,'schedule');
    assert.equal(edited.resolved,false);
    assert.deepEqual(edited.attemptedSteps,[]);
  }
  assert.equal(helpDraftRequest(solved,issue+' after five minutes idle').resolved,true);
  const generic=recordHelpOutcome(createHelpState('My Windows 11 PC is slow'),'solved');
  assert.equal(updateHelpState(generic,{issue}).resolved,false);
});

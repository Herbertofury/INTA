import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES,createHelpState,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('AirPrint uses the stated Apple device and separates app support from discovery',()=>{
  const iphone=createHelpState('No AirPrint Printers Found on my iPhone');
  assert.equal(iphone.context.category,'printer');
  assert.equal(iphone.context.os,'ios');
  assert.deepEqual(iphone.guide.steps.map(x=>x.id),['airprint-network','airprint-menu','airprint-test']);
  assert.ok(iphone.guide.sources.some(x=>x.url===SOURCES.airprintIos.url));
  assert.doesNotMatch(JSON.stringify(iphone.guide.steps),/Print Center|Settings → Bluetooth|cancel only/);
  const mac=createHelpState('AirPrint printer not detected on Mac');
  assert.equal(mac.context.os,'macos');
  assert.match(JSON.stringify(mac.guide.steps),/Printers & Scanners/);
  assert.ok(mac.guide.sources.some(x=>x.url===SOURCES.airprintMac.url));
  assert.doesNotMatch(JSON.stringify(mac.guide.steps),/tap Share/);
  const unknown=createHelpState('AirPrint is not working on Wi-Fi');
  assert.equal(unknown.context.category,'printer');
  assert.equal(unknown.context.os,'unknown');
  assert.equal(unknown.guide.sources.length,2);
  assert.equal(createHelpState('AirPrint scam warning').context.category,'popup');
  assert.ok(!createHelpState('Scanner is missing on iPhone').guide.steps[0].id.startsWith('airprint-'));
  assert.equal(createHelpState('AirPrint printer is offline on Windows 11').guide.steps[0].id,'printer-ready');
  assert.equal(createHelpState('Print queue stuck on my Mac').guide.steps[0].id,'printer-ready');
  assert.equal(createHelpState('Print a copy from my iPhone').guide.steps[0].id,'airprint-network');
  assert.equal(createHelpState('My printer displays a paper jam when I print from my iPhone').guide.steps[0].id,'printer-ready');
});
test('missing Print button starts with the app and changing the issue clears the prior report',()=>{
  let s=createHelpState('Missing Print button on my iPad');
  assert.deepEqual(s.guide.steps.map(x=>x.id),['airprint-menu','airprint-network','airprint-test']);
  assert.equal(s.guide.firstActions.length,3);
  s=recordHelpOutcome(s,'solved');
  s=updateHelpState(s,{issue:'No AirPrint printers found on my iPad'});
  assert.equal(s.guide.steps[0].id,'airprint-network');
  assert.equal(s.resolved,false);
  assert.deepEqual(s.outcomes,{});
});

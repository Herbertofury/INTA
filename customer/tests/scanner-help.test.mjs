import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES,inferCategory,buildHelpGuide,createHelpState,recordHelpOutcome,helpDraftRequest} from '../help-data.mjs';

test('document scanner failures get scanner checks, not printer queue instructions',()=>{
  for(const [version,path] of [['11','Bluetooth & devices'],['10','Devices']]){
    const g=buildHelpGuide(`My HP 9015e prints fine but won't scan on Windows ${version}`);
    assert.equal(g.category,'scanner');
    assert.equal(g.service,'printer');
    assert.equal(g.firstActions.length,3);
    assert.deepEqual(g.steps.map(s=>s.id),['scanner-connection','scanner-detect','scanner-test']);
    assert.match(JSON.stringify(g),new RegExp(`Settings → ${path} → Printers & scanners`));
    assert.match(JSON.stringify(g),/Scanner settings|Manage/);
    assert.match(JSON.stringify(g),/plain test sheet/);
    assert.doesNotMatch(JSON.stringify(g),/Clear a blocked job|cancel only your stuck jobs/);
    assert.ok(g.sources.some(s=>s.url===SOURCES.windowsScan.url));
  }
});

test('scanner routing preserves printing, malware, hazard and non-Windows paths',()=>{
  assert.equal(inferCategory('My HP printer is offline and will not print'),'printer');
  assert.equal(inferCategory('A fake virus warning appeared while using the scanner'),'popup');
  assert.equal(inferCategory('Smoke coming from my scanner'),'power');
  assert.notEqual(inferCategory('Microsoft Safety Scanner will not open'),'scanner');
  assert.equal(inferCategory('Scanner'),'scanner');
  assert.equal(inferCategory("My scanner won't scan"),'scanner');
  for(const issue of ['My document scanner is missing on my Mac','My flatbed scanner is not detected']){
    const g=buildHelpGuide(issue);
    assert.equal(g.category,'scanner');
    assert.doesNotMatch(JSON.stringify(g),/Windows Scan|Printers & scanners/);
  }
});

test('scanner checks stay with the scanner and out of a new printer-queue draft',()=>{
  const state=recordHelpOutcome(createHelpState('Document scanner is not detected on Windows 11'),'done');
  assert.equal(helpDraftRequest(state,'My document scanner is still not detected on Windows 11').attemptedSteps.length,1);
  const draft=helpDraftRequest(state,'My printer queue is stuck');
  assert.equal(draft.category,'printer');
  assert.deepEqual(draft.attemptedSteps,[]);
});

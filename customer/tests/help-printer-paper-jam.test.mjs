import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide, createHelpState, helpDraftRequest, recordHelpOutcome, updateHelpState} from '../help-data.mjs';

const issue='My Brother HL-L2350DW says paper jam and I can see a sheet stuck inside';
const warning='My Brother HL-L2350DW says paper jam but no paper is visible';
const general='My Brother HL-L2350DW is offline on Windows 11';
const exactManual='https://support.brother.com/g/s/id/htmldoc/printer/cv_hll2310d/use/html/GUID-ACEEC26B-103A-45C3-8C5C-24DE95E37B7D_122.html';

test('a printer jam starts at the printer and preserves the exact model manual',()=>{
  const g=buildHelpGuide(issue);
  assert.equal(g.steps[0].id,'paper-jam-check');
  assert.equal(g.printer.match.id,'brother-hll2350dw');
  assert.equal(g.firstActions.length,3);
  assert.equal(g.tools[0].url,exactManual);
  assert.match(g.steps[0].instructions.join(' '),/power and cool-down directions/u);
  assert.match(g.steps[1].instructions.join(' '),/built-in test page/u);
  assert.ok(g.steps.every(s=>!['printer-driver','printer-queue'].includes(s.id)));
});

test('unseen paper, other printer models, general print failures and safety routes are distinct',()=>{
  const g=buildHelpGuide(warning);
  assert.equal(g.steps[0].id,'paper-jam-warning');
  assert.match(g.steps[0].instructions.join(' '),/Do not probe for it/u);
  assert.equal(buildHelpGuide('Paper is stuck inside my printer').steps[0].id,'paper-jam-check');
  assert.equal(buildHelpGuide('Paper jam').category,'printer');
  assert.notEqual(buildHelpGuide('Canon printer says paper jam').tools[0].url,exactManual);
  for (const text of [general,'Print queue jam on my Windows 11 printer',
    'Brother scanner document feeder paper jam','Paper jam in the printer but there is smoke',
    'My Epson printer has no paper jam, just an offline queue']) {
    assert.doesNotMatch(buildHelpGuide(text).steps[0].id,/^paper-jam/u,text);
  }
});

test('same-model edits clear stale jam or queue results, not normal context clarifications',()=>{
  const state=recordHelpOutcome(createHelpState(issue),'solved');
  for (const revised of [warning,general]) {
    assert.equal(updateHelpState(state,{issue:revised}).resolved,false);
    const draft=helpDraftRequest(state,revised,'schedule');
    assert.equal(draft.resolved,false);
    assert.deepEqual(draft.attemptedSteps,[]);
  }
  assert.equal(helpDraftRequest(state,issue+' in the back tray once').resolved,true);
});

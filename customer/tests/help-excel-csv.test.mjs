import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

const issue='Excel CSV import removed leading zeros on Windows 11';
test('CSV conversion guide preserves the source and imports identifier columns as text before loading',()=>{
  for(const text of [issue,'Excel changed long CSV IDs to scientific notation','Excel CSV dropped digits after 15 digits']){
    const g=buildHelpGuide(text);
    assert.equal(g.steps[0].id,'excel-csv-original',text);
    assert.match(g.steps[0].instructions.join(' '),/do not save over the original/i);
    assert.match(g.steps[1].instructions.join(' '),/From Text\/CSV.*Do not detect data types/s);
    assert.match(g.steps[2].instructions.join(' '),/cannot recover digits/i);
    assert.equal(g.tools[0].url,'https://support.microsoft.com/en-us/excel/keeping-leading-zeros-and-large-numbers');
  }
});
test('do not pretend the desktop import command is universal or swallow other document faults',()=>{
  const mac=buildHelpGuide('Excel CSV import removed leading zeros on Mac');
  assert.equal(mac.steps[0].id,'excel-csv-original');
  assert.match(mac.steps[1].instructions.join(' '),/If your Excel version offers/);
  for(const text of ['Excel says the workbook is locked for editing','Excel does not open any CSV files','Google Sheets CSV missing leading zeros','My Excel CSV file is missing']){
    assert.notEqual(buildHelpGuide(text).steps[0].id,'excel-csv-original',text);
  }
});
test('only matching CSV diagnosis keeps draft checks',()=>{
  const prior=recordHelpOutcome(createHelpState(issue),'done');
  const next='Excel crashes on Windows 11 when I open a workbook';
  assert.deepEqual(updateHelpState(prior,{issue:next}).outcomes,{});
  assert.deepEqual(helpDraftRequest(prior,next).attemptedSteps,[]);
  assert.equal(helpDraftRequest(prior,'Excel lost leading zeros from my CSV on Windows 11').attemptedSteps.length,1);
});

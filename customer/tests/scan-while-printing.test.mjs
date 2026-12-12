import assert from 'node:assert/strict';
import test from 'node:test';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

const working='My HP OfficeJet Pro 9015e prints fine but will not scan';
const printing='My HP OfficeJet Pro 9015e cannot print or scan on Windows 11';

test('working print path stays intact while Guided Help checks the scanner',()=>{
  for(const [os,expected] of [['Windows 11','Scanner settings'],['Windows 10','Manage'],['Mac','Open Scanner'],['Android','manufacturer']]){
    const guide=buildHelpGuide(working+' on '+os);
    assert.equal(guide.printer.match.id,'hp-9015e');
    assert.equal(guide.firstActions.length,3);
    assert.equal(guide.steps[0].id,'scan-detection');
    assert.match(guide.steps[0].instructions.join(' '),new RegExp(expected,'i'));
    assert.match(guide.steps[1].instructions.join(' '),/non-private/);
    assert.ok(guide.tools.some(tool=>tool.url.startsWith('https://support.hp.com/')));
    assert.ok(!guide.steps.some(step=>step.id==='printer-queue'));
  }
  assert.equal(buildHelpGuide('Printing works on my HP 9015e but the scanner is not detected').steps[0].id,'scan-detection');
});

test('ordinary print trouble and combined failures keep the original print checks',()=>{
  for(const issue of [printing,'My HP 9015e prints fine and scan works','My HP 9015e will not print on Windows 11','The scanner works but my HP 9015e will not print on my Mac']){
    assert.equal(buildHelpGuide(issue).steps[0].id,'printer-ready');
  }
});

test('print and scan outcomes are not carried across an edited symptom',()=>{
  for(const [from,to] of [[printing,working+' on Windows 11'],[working+' on Windows 11',printing]]){
    const state=recordHelpOutcome(createHelpState(from),'solved');
    const ordinary=helpDraftRequest(state,from+'. It happened today.');
    assert.equal(ordinary.resolved,true);
    const draft=helpDraftRequest(state,to,'schedule');
    assert.equal(draft.resolved,false);
    assert.deepEqual(draft.attemptedSteps,[]);
    assert.equal(draft.model,'HP OfficeJet Pro 9015e');
    assert.deepEqual(updateHelpState(state,{issue:to}).outcomes,{});
  }
});

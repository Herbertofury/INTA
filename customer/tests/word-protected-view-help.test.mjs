import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';
const protectedIssue='My Word attachment is in Protected View on Windows 11';
const accessIssue='Word document says view-only and I cannot edit on Windows 11';
test('real Protected View stays in place while the source is independently confirmed',()=>{
  const guide=buildHelpGuide(protectedIssue);
  assert.deepEqual(guide.steps.map(s=>s.id),['word-edit-identify','word-edit-source','word-edit-proof']);
  assert.equal(guide.steps[0].title,'Leave Protected View on');
  assert.equal(buildHelpGuide('Word Protected View says files from the Internet can contain viruses').steps[0].title,'Leave Protected View on');
  assert.match(guide.steps[0].instructions.join(' '),/Do not enable editing or macros/);
  assert.match(guide.steps[1].instructions.join(' '),/contact details you already trust/);
  assert.match(guide.steps[2].instructions.join(' '),/Leave the original/);
});
test('ordinary read-only checks the owner and a new blank file',()=>{
  const guide=buildHelpGuide(accessIssue);
  assert.equal(guide.steps[0].title,'Read the Word banner');
  assert.match(guide.steps[1].instructions.join(' '),/confirm that your signed-in account has edit access/);
  assert.match(guide.steps[2].instructions.join(' '),/new, non-private Word document/);
});
test('fake warnings, deletion, Excel locks and unrelated Word problems do not take the new route',()=>{
  for(const phrase of ['Fake Word Protected View popup wants me to call','Word Protected View says email attachments can contain viruses, and Defender detected a virus','Word Protected View sent an alert that a trojan was found','I deleted my Word document','Excel workbook is locked for editing','Word crashes on Windows 11','Word file is read-only on my iPad']){
    assert.notEqual(buildHelpGuide(phrase).steps[0].id,'word-edit-identify',phrase);
  }
});
test('same-category diagnosis changes reset the unsent draft and guide, not a rephrase',()=>{
  for(const [from,to] of [[protectedIssue,accessIssue],[accessIssue,protectedIssue]]){
    const state=recordHelpOutcome(recordHelpOutcome(createHelpState(from),'done'),'solved');
    const next=updateHelpState(state,{issue:to});
    assert.equal(next.resolved,false);assert.equal(next.index,0);assert.deepEqual(next.outcomes,{});
    const draft=helpDraftRequest(state,to);
    assert.equal(draft.resolved,false);assert.deepEqual(draft.attemptedSteps,[]);assert.doesNotMatch(draft.summary,/Checks:/);
    assert.equal(helpDraftRequest(state,from+' today').resolved,true);
  }
});

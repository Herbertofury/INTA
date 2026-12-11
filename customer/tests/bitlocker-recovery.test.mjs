import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

const prompt = 'Windows 11 asks for my BitLocker recovery key after startup';
const source = 'https://support.microsoft.com/en-us/windows/security/encryption/find-your-bitlocker-recovery-key';

test('BitLocker recovery shows key ID, approved lookup and data-preserving steps',()=>{
  for(const issue of [prompt,'BitLocker recovery screen at boot','My encrypted USB drive asks for a BitLocker recovery key']){
    const guide=buildHelpGuide(issue);
    assert.equal(guide.steps[0].id,'bitlocker-id',issue);
    assert.match(guide.firstActions[0],/do not share/i);
    assert.deepEqual(guide.sources.map(item=>item.url),[source]);
    const instructions=guide.steps.flatMap(s=>s.instructions).join(' ');
    assert.match(instructions,/first eight/i);
    assert.match(instructions,/work or school/i);
    assert.match(instructions,/do not reset or format/i);
    assert.match(instructions,/never.*support request/i);
  }
});

test('unrelated, unsafe and unsupported prompts keep their original guidance',()=>{
  for(const [input,step] of [
    ['Windows 11 storage is almost full','storage-space'],
    ['The drive is grinding and shows BitLocker recovery','storage-preserve'],
    ['Smoke from my Windows 11 PC at the BitLocker recovery screen','power-stop'],
    ['Chrome pop-up wants my BitLocker recovery key','close-warning'],
    ['A website asks me for a BitLocker recovery key','close-warning'],
    ['How do I back up my BitLocker recovery key in Windows 11?','resource-check'],
    ['BitLocker makes Windows startup slow','resource-check'],
  ]){
    const guide=buildHelpGuide(input);
    if(step==='power-stop')assert.equal(guide.title,'Stop using the damaged equipment.');
    else if(step==='resource-check')assert.equal(guide.category,'performance');
    else assert.equal(guide.steps[0].id,step,input);
  }
  assert.notEqual(buildHelpGuide({issue:prompt,os:'macos'}).steps[0].id,'bitlocker-id');
});

test('an unsent correction clears stale results even in the same category',()=>{
  const ordinary='Windows 11 storage is almost full';
  const before=recordHelpOutcome(createHelpState(ordinary),'solved');
  const request=helpDraftRequest(before,prompt);
  assert.equal(request.category,'storage');
  assert.equal(request.resolved,false);
  assert.deepEqual(request.attemptedSteps,[]);
  const recovery=recordHelpOutcome(createHelpState(prompt),'solved');
  const revised=helpDraftRequest(recovery,ordinary);
  assert.equal(revised.resolved,false);
  assert.deepEqual(revised.attemptedSteps,[]);
  assert.match(helpDraftRequest(recovery,prompt+' today').summary,/reported resolved/);
  assert.deepEqual(updateHelpState(recovery,{issue:ordinary}).outcomes,{});
});

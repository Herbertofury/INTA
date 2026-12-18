import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES,buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('Windows screenshot save help checks the clipboard before another capture and proves a named local copy',()=>{
  const g=buildHelpGuide('I cannot find my screenshot after Win + Shift + S');
  assert.deepEqual(g.steps.map(s=>s.id),['screenshot-check','screenshot-location','screenshot-proof']);
  assert.match(g.steps[0].instructions[0],/Ctrl \+ V now, before copying anything else/);
  const location=g.steps[1].instructions.join(' ');
  assert.match(location,/Print Screen may copy.*Windows \+ Print Screen normally saves/);
  assert.match(location,/check the automatic screenshot save option.*Pictures might be redirected/);
  assert.match(g.steps[2].instructions[0],/Open that exact file/);
  assert.deepEqual(g.sources,[SOURCES.windowsSnipping,SOURCES.windowsScreenshotKeys]);
});

test('the Snipping Tool capture route compares Start and the shortcut without resetting the app',()=>{
  const g=buildHelpGuide('Snipping Tool won’t open on Windows 11'.replace('’',"'"));
  assert.equal(g.steps[0].title,'Test Snipping Tool from Start');
  assert.match(g.steps[0].instructions.join(' '),/Choose New.*Do not reset the app/);
  assert.equal(buildHelpGuide('Print Screen is not working on Windows 11').steps[0].title,'Test Snipping Tool from Start');
  assert.equal(buildHelpGuide({os:'windows10',issue:'I cannot find my screenshot'}).steps[0].id,'screenshot-check');
});

test('confirmed deletion and unrelated screenshots do not route to capture or save advice',()=>{
  for(const issue of ['I deleted my saved screenshots in Windows 11','My screenshots were deleted on Windows 11']){
    assert.equal(buildHelpGuide(issue).steps[0].id,'storage-preserve');
  }
  for(const issue of ['Windows 11 screen recording won’t save','Windows 11 black screen when taking a screenshot','Windows printer not printing a screenshot','Snipping Tool screenshot missing on macOS','iPhone screenshot not saving','A screenshot of my printer error']){
    assert.notEqual(buildHelpGuide(issue).steps[0].id,'screenshot-check',issue);
  }
});

test('changing from captured-but-missing to capture failure resets progress and contact handoff',()=>{
  const old=recordHelpOutcome(createHelpState('Snipping Tool screenshot not saving'),'solved');
  assert.equal(old.resolved,true);
  const issue="Snipping Tool won't open";
  assert.equal(updateHelpState(old,{issue}).resolved,false);
  assert.deepEqual(helpDraftRequest(old,issue).attemptedSteps,[]);
});

test('Print Screen capture failure is not a printer problem, but printing an existing screenshot still is',()=>{
  for(const issue of ['Print Screen does not capture on Windows 11','Print Screen won’t capture on Windows 10']){
    const guide=buildHelpGuide(issue);
    assert.equal(guide.category,'performance',issue);
    assert.equal(guide.steps[0].title,'Test Snipping Tool from Start',issue);
  }
  const paper=buildHelpGuide('I want to print a screenshot on my Brother printer');
  assert.equal(paper.category,'printer');
  assert.equal(paper.steps[0].id,'printer-ready');
});

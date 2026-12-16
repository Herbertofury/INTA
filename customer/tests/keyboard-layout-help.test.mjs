import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,inferCategory} from '../help-data.mjs';

test('wrong characters route to keyboard-layout help without capturing other failures',()=>{
  for(const issue of ['My Windows 11 keyboard types the wrong characters','On my Mac the @ and quote keys are swapped','Outlook: my keyboard types different symbols than the keys'])
    assert.equal(inferCategory(issue),'keyboard-layout',issue);
  for(const issue of ['My keyboard is not responding','My Outlook mailbox is full','The touchpad is not moving','I spilled liquid and now the keyboard types the wrong characters','The printer prints the wrong characters'])
    assert.notEqual(inferCategory(issue),'keyboard-layout',issue);
  assert.equal(buildHelpGuide({category:'keyboard-layout',issue:'There is smoke from the keyboard'}).category,'power');
});

test('Windows layout guidance uses a reversible selection, not a display-language change',()=>{
  const guide=buildHelpGuide({issue:'Windows 11 keyboard types the wrong symbols'});
  const body=JSON.stringify(guide);
  assert.equal(guide.service,'windows');
  assert.equal(guide.steps[0].id,'keyboard-layout-sample');
  assert.match(body,/Windows \+ Space/);
  assert.match(body,/Do not change the display language/);
  assert.match(body,/Never test in a password field/);
  assert.doesNotMatch(body,/Show Keyboard Viewer/);
});

test('Mac has its own controls and unknown platforms do not get guessed instructions',()=>{
  const mac=JSON.stringify(buildHelpGuide({issue:'My Mac keyboard types the wrong characters'}));
  assert.match(mac,/Show Keyboard Viewer/);
  assert.doesNotMatch(mac,/Windows \+ Space/);
  const unknown=JSON.stringify(buildHelpGuide({issue:'The keyboard types wrong letters'}));
  assert.match(unknown,/Choose your device/);
  assert.doesNotMatch(unknown,/Windows \+ Space|Show Keyboard Viewer/);
});

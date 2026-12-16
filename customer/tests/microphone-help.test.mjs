import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,inferCategory} from '../help-data.mjs';

test('microphone input phrases route independently of video and speaker symptoms',()=>{
  for(const issue of ['Windows 11 microphone not working in Teams','My USB headset mic is muted','Nobody can hear me on Zoom','My Mac does not detect the microphone'])
    assert.equal(inferCategory(issue),'microphone',issue);
  for(const issue of ['I cannot hear anyone in Teams','My webcam is blank in Zoom','The microphone stopped after I spilled water'])
    assert.notEqual(inferCategory(issue),'microphone',issue);
});

test('Windows tests the input first and distinguishes broad desktop access from site permission',()=>{
  const guide=buildHelpGuide({issue:'My microphone is not working',os:'windows11'});
  const body=JSON.stringify(guide);
  assert.deepEqual(guide.steps.map(x=>x.id),['microphone-mute','microphone-system','microphone-app']);
  assert.match(body,/System → Sound → Input/);
  assert.match(body,/desktop-app control applies to a group/);
  assert.match(body,/only for the trusted meeting site/);
  assert.doesNotMatch(body,/Privacy & Security → Microphone/);
});

test('macOS and unknown platforms avoid wrong settings and leave recording up to the user',()=>{
  const mac=JSON.stringify(buildHelpGuide({issue:'Nobody can hear me on Zoom',os:'macos'}));
  assert.match(mac,/Sound → Input/);
  assert.match(mac,/Privacy & Security → Microphone/);
  assert.doesNotMatch(mac,/System → Sound/);
  const unknown=JSON.stringify(buildHelpGuide({issue:'Microphone not working'}));
  assert.match(unknown,/Choose your device/);
  assert.doesNotMatch(unknown,/System Settings → Sound|System → Sound/);
  assert.match(unknown,/Do not send a recording/);
});

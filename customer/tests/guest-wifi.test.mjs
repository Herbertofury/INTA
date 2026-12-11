import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,safeHelpURL,updateHelpState} from '../help-data.mjs';

const generic='My Windows 11 laptop keeps dropping home Wi-Fi';
const guest='My Windows 11 laptop joined the hotel Wi-Fi but the sign-in page is missing';
const first=issue=>buildHelpGuide(issue).steps[0].id;

test('route public-network sign-in rather than an ordinary outage, app login, or alert',()=>{
  for(const issue of [guest,'The airport Wi-Fi sign-in notification disappeared','Guest Wi-Fi connected but no internet','Captive portal keeps looping','The café Wi-Fi sign-in page never opened'])
    assert.equal(first(issue),'wifi-guest-name',issue);
  for(const issue of [generic,'My hotel account password no longer works','My HP printer on guest Wi-Fi asks for a login','I have public Wi-Fi but cannot sign in to Gmail','The hotel Wi-Fi shows a fake virus notification'])
    assert.notEqual(first(issue),'wifi-guest-name',issue);
  assert.equal(first('Hotel Wi-Fi has a fake virus notification'),'close-warning');
  assert.equal(first('My laptop smells of burning after joining hotel Wi-Fi with no internet'),'power-damage');
});

test('use matching vendor steps, do not suggest resets or warning bypass',()=>{
  const windows=buildHelpGuide(guest), apple=buildHelpGuide('My iPad joined the airport Wi-Fi but has no internet');
  assert.equal(windows.firstActions.length,3);
  assert.match(windows.steps[1].instructions[0],/Windows opens a browser/);
  assert.match(apple.steps[1].instructions[0],/More Info.*Join Network/);
  assert.deepEqual(apple.steps[1].sources,['guestWifiIos']);
  assert.deepEqual(windows.steps[1].sources,['guestWifiWindows']);
  for(const guide of [windows,apple]){
    assert.match(guide.steps[1].instructions.at(-1),/certificate warning.*stop.*Don’t bypass/);
    assert.match(guide.steps[2].instructions.at(-1),/Don’t reset/);
    assert.equal(guide.sources.length,1);
    for(const source of guide.sources)assert.equal(safeHelpURL(source.url),source.url);
  }
  assert.deepEqual(buildHelpGuide('My Android has guest Wi-Fi but no internet').steps[1].sources,[]);
});

test('when a draft moves between guest and ordinary Wi-Fi, clear only stale results',()=>{
  for(const [from,to] of [[generic,guest],[guest,generic]]){
    const state=recordHelpOutcome(createHelpState(from),'solved');
    assert.equal(helpDraftRequest(state,to).resolved,false);
    assert.deepEqual(helpDraftRequest(state,to).attemptedSteps,[]);
    assert.equal(updateHelpState(state,{issue:to}).resolved,false);
    assert.equal(helpDraftRequest(state,from+' today').resolved,true);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,updateHelpState,recordHelpOutcome,helpDraftRequest} from '../help-data.mjs';

const pairs=[
  ['USB drive: file is too large for the destination file system','The destination file path is too long on my USB drive'],
  ['Browser error: ERR_CERT_DATE_INVALID','This fake virus popup wants me to call tech support'],
  ['Classic Outlook opens web links in the wrong browser','Microsoft Teams web links open in the wrong browser'],
  ['I cannot find my screenshot after Win + Shift + S',"Snipping Tool won't open on Windows 11"],
  ['Personal Hotspot option is missing on iPhone','My iPhone Personal Hotspot connects but has no internet'],
  ['Windows protected your PC: SmartScreen blocked the installer','Smart App Control blocked the installer on Windows 11'],
];
for(const [left,right] of pairs)test(`a revised diagnosis survives no stale step: ${left} ↔ ${right}`,()=>{
  for(const [from,to] of [[left,right],[right,left]]){
    const prior=recordHelpOutcome(recordHelpOutcome(createHelpState(from),'done'),'solved');
    assert.ok(prior.index>0,from);
    const target=buildHelpGuide(to);
    assert.notEqual(prior.guide.key,target.key,to);
    const next=updateHelpState(prior,{issue:to,category:target.category});
    assert.equal(next.guide.steps[0].id,target.steps[0].id,to);
    assert.equal(next.index,0,to);
    assert.equal(next.resolved,false,to);
    assert.deepEqual(next.outcomes,{},to);
    for(const intent of ['message','schedule']){
      const request=helpDraftRequest(prior,to,intent);
      assert.equal(request.service,target.service,to);
      assert.equal(request.intent,intent);
      assert.equal(request.resolved,false,to);
      assert.deepEqual(request.attemptedSteps,[],to);
      assert.doesNotMatch(request.summary,/Checks:/);
    }
  }
});

test('same guide keeps steps and resolution after rephrasing',()=>{
  for(const issue of [pairs[0][0],pairs[3][0],'My computer is running slow']){
    const prior=recordHelpOutcome(recordHelpOutcome(createHelpState(issue),'done'),'solved');
    const rephrased=issue+' today';
    const next=updateHelpState(prior,{issue:rephrased});
    assert.equal(next.guide.key,prior.guide.key);
    assert.equal(next.index,prior.index);
    assert.equal(next.resolved,true);
    assert.deepEqual(next.outcomes,prior.outcomes);
    const draft=helpDraftRequest(prior,rephrased);
    assert.equal(draft.resolved,true);
    assert.deepEqual(draft.attemptedSteps,Object.values(prior.outcomes));
    assert.ok(draft.summary.startsWith(rephrased));
  }
});

const consolidatedPairs=[
  ['Windows 11 file too large for destination file system on a USB drive','drive-file-size-check','Windows 11 will not eject my USB drive','usb-eject-idle'],
  ['Windows 11 cannot extract my ZIP file','zip-source','Windows 11 will not eject my USB drive','usb-eject-idle'],
  ['OneDrive is stuck on Sync pending on Windows 11','onedrive-pending-status','Google Drive for desktop is not syncing my files on Windows 11','drive-sync-compare'],
  ['Excel removed leading zeros from my CSV in Windows 11','excel-csv-original','Excel says Unlicensed Product on Windows 11','office-license-identify'],
  ['I need help','describe','Excel says Unlicensed Product on Windows 11','office-license-identify'],
];
for(const [left,leftStep,right,rightStep] of consolidatedPairs)test(`Consolidated handoff: ${leftStep} ↔ ${rightStep}`,()=>{
  for(const [from,fromStep,to,toStep] of [[left,leftStep,right,rightStep],[right,rightStep,left,leftStep]]){
    const prior=recordHelpOutcome(createHelpState(from),'solved');
    assert.equal(prior.guide.steps[0].id,fromStep);
    const target=buildHelpGuide(to);
    assert.equal(target.steps[0].id,toStep);
    const updated=updateHelpState(prior,{issue:to,category:target.category});
    assert.equal(updated.guide.steps[0].id,target.steps[0].id);
    assert.equal(updated.resolved,false);
    assert.deepEqual(updated.outcomes,{});
    for(const intent of ['message','schedule']){
      const draft=helpDraftRequest(prior,to,intent);
      // A vague edit retains the previously selected category by design.
      if(toStep==='describe')continue;
      assert.equal(draft.service,target.service);
      assert.equal(draft.intent,intent);
      assert.equal(draft.resolved,false);
      assert.deepEqual(draft.attemptedSteps,[]);
      assert.doesNotMatch(draft.summary,/Checks:/);
    }
    const same=helpDraftRequest(prior,from+' today');
    assert.equal(same.resolved,true);
    assert.equal(same.attemptedSteps.length,1);
  }
});

test('Mixed symptoms follow the rendered guide and keep recovery ahead of ejection',()=>{
  for(const [issue,expected] of [
    ['Windows 11 cannot extract a ZIP but my USB drive will not eject','usb-eject-idle'],
    ['Windows 11 USB drive clicks and will not eject','storage-preserve'],
    ['Excel removed leading zeros from a CSV and now says Unlicensed Product on Windows 11','office-license-identify'],
  ]){
    const guide=buildHelpGuide(issue);
    assert.equal(guide.steps[0].id,expected);
    assert.ok(guide.key.includes(expected));
    assert.equal(guide.firstActions.length,3);
  }
});

const downloadCase='Edge SmartScreen blocked an unsafe download';
const signInCase='The website keeps asking me to sign in on Edge';
test('browser protection is selected at download, navigation, or app launch as appropriate',()=>{
  for(const [issue,step] of [
    [downloadCase,'browser-download-warning'],
    ['Edge SmartScreen blocked an unsafe download on a site with a certificate warning','certificate-stop'],
    ['Edge blocked the download after ERR_CERT_AUTHORITY_INVALID','certificate-stop'],
    ['Windows protected your PC after I opened the downloaded installer','windows-app-block-stop'],
    [signInCase,'web-sign-in-address'],
  ]){
    const actual=buildHelpGuide(issue);
    assert.equal(actual.steps[0].id,step,issue);
    assert.ok(actual.key.includes(step),issue);
  }
});

test('sign-in and download corrections reset stale checks, but rewording retains them',()=>{
  for(const [from,to] of [[downloadCase,signInCase],[signInCase,downloadCase]]){
    const prior=recordHelpOutcome(createHelpState(from),'solved');
    for(const intent of ['message','schedule']){
      const draft=helpDraftRequest(prior,to,intent);
      assert.equal(draft.resolved,false,to);
      assert.deepEqual(draft.attemptedSteps,[],to);
      assert.doesNotMatch(draft.summary,/Checks:/);
      assert.equal(draft.service,buildHelpGuide(to).service);
    }
    assert.deepEqual(helpDraftRequest(prior,from+' today').attemptedSteps,Object.values(prior.outcomes));
  }
});

const integratedFollowups=[
  ['Classic Outlook says Working Offline on Windows 11','outlook-offline-queue','Classic Outlook says Disconnected on Windows 11','outlook-offline-queue'],
  ['My Windows 11 monitor says Out of Range','monitor-range-confirm','My Windows 11 monitor says No signal','display-input'],
  ['My HP OfficeJet Pro 9015e shows Paper Size Mismatch on Windows 11','printer-paper-loaded','My HP OfficeJet Pro 9015e is offline on Windows 11','printer-ready'],
];
for(const [from,fromStep,to,toStep] of integratedFollowups)test(`New guide handoff: ${from} → ${to}`,()=>{
  const prior=recordHelpOutcome(createHelpState(from),'solved');
  assert.equal(prior.guide.steps[0].id,fromStep);
  const target=buildHelpGuide(to);
  assert.equal(target.steps[0].id,toStep);
  assert.notEqual(target.key,prior.guide.key);
  for(const intent of ['message','schedule']){
    const draft=helpDraftRequest(prior,to,intent);
    assert.equal(draft.service,target.service);
    assert.equal(draft.resolved,false);
    assert.deepEqual(draft.attemptedSteps,[]);
    assert.doesNotMatch(draft.summary,/Checks:/);
  }
  assert.deepEqual(helpDraftRequest(prior,from+' today').attemptedSteps,Object.values(prior.outcomes));
});

test('explicit queue service, mailbox capacity and electrical hazards outrank new symptom guides',()=>{
  for(const [issue,step] of [
    ['My Windows 11 printer has Paper Size Mismatch but the Print Spooler is stopped','spooler-status'],
    ['Classic Outlook says Working Offline, and my mailbox is full','mail-quota-account'],
    ['My monitor is smoking and says Out of Range','power-damage'],
  ])assert.equal(buildHelpGuide(issue).steps[0].id,step,issue);
});

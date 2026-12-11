import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState,safeHelpURL} from '../help-data.mjs';

const windowsIssue='My Windows 11 laptop says No bootable device found';
const powerIssue='My Windows 11 laptop has no power';

test('startup drive messages open a boot path rather than power, display or slowdown',()=>{
  for(const issue of [windowsIssue,'My screen says Boot Device Not Found','No boot device available']){
    const guide=buildHelpGuide(issue);
    assert.equal(guide.category,'power');
    assert.equal(guide.steps[0].id,'boot-isolate');
    assert.match(guide.firstActions[1],/computer is off.*unplug external storage/);
    assert.match(guide.intro,/does not prove/);
    assert.match(guide.steps[1].instructions.join(' '),/Do not change BIOS or UEFI settings, reset the PC, reinstall, or format/);
    assert.ok(guide.sources.some(s=>safeHelpURL(s.url)?.startsWith('https://www.dell.com/support/')));
  }
  const windows=buildHelpGuide(windowsIssue);
  assert.equal(windows.steps[2].id,'boot-windows-recovery');
  assert.match(windows.steps[2].instructions.join(' '),/verified a separate backup.*BitLocker recovery key, keep it private/);
  for(const issue of ['Linux says No bootable device','No bootable device found']){
    assert.ok(!buildHelpGuide(issue).steps.some(s=>s.id==='boot-windows-recovery'));
  }
});

test('physical hazards, noisy drives, blank screens, low space and virtual machines keep their routes',()=>{
  for(const [issue,expected] of [
    ['My PC is smoking and shows No bootable device','power-damage'],
    ['My hard drive is clicking and says No bootable device','storage-preserve'],
    ['Chrome shows a fake pop-up: No bootable device','close-warning'],
    ['My Windows 11 monitor says No signal','display-input'],
    [powerIssue,'power-cable'],
    ['My Windows drive is running out of storage','storage-space'],
  ])assert.equal(buildHelpGuide(issue).steps[0].id,expected,issue);
  assert.notEqual(buildHelpGuide('My VirtualBox virtual machine says No bootable medium found').steps[0].id,'boot-isolate');
  assert.notEqual(buildHelpGuide({issue:'No bootable device',os:'macos'}).steps[0].id,'boot-isolate');
});

test('changing between two startup symptoms discards stale results in guide and unsent contact requests',()=>{
  for(const [before,after] of [[windowsIssue,powerIssue],[powerIssue,windowsIssue]]){
    const state=recordHelpOutcome(createHelpState(before),'solved');
    const next=updateHelpState(state,{issue:after});
    assert.equal(next.context.category,'power');
    assert.equal(next.resolved,false);
    assert.deepEqual(next.outcomes,{});
    for(const intent of ['message','schedule']){
      const request=helpDraftRequest(state,after,intent);
      assert.equal(request.intent,intent);
      assert.equal(request.resolved,false);
      assert.deepEqual(request.attemptedSteps,[]);
      assert.doesNotMatch(request.summary,/reported resolved/);
    }
  }
  const state=recordHelpOutcome(createHelpState(windowsIssue),'still');
  assert.equal(helpDraftRequest(state,windowsIssue+' after removing a USB stick').attemptedSteps.length,1);
});

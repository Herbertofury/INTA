import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide, safeHelpURL, HELP_CATEGORIES, HELP_OS, HELP_BROWSERS} from '../help-data.mjs';
import {prepareInlineGuidance} from '../dialog-tools.mjs';
import {PICK_MARKS} from '../help-picks.mjs';

const picks=(issue, details={})=>buildHelpGuide({issue,...details}).picks;
test('Web permissions, app scans, and offline printers get distinct first picks',()=>{
  for(const [issue,expected] of [
    ['Chrome notifications on Windows 11',/Chrome notification/],
    ['Fake Chrome pop-up in a tab on Android',/Chrome unwanted pop-ups/],
    ['A suspicious trojan ran on Windows 11',/Windows Security/],
    ['Brother HL-L2350DW printer offline on Windows 11',/Get Help: printer offline/],
    ['Print job stuck in the queue on Windows 11',/stuck print queue/],
    ['Brother HL-L2350DW print driver for Windows 11',/Brother HL-L2350DW/],
    ['Scan multiple pages into a PDF from my scanner on Mac',/NAPS2/],
    ['Wi-Fi drops on Mac',/Wireless Diagnostics/],
    ['Internet lag during uploads on Windows 11',/Waveform/],
    ['Gmail inbox stopped syncing',/Gmail on the web/],
    ['My mouse drops files before I release the button on Windows 11',/mouse and keyboard/],
    ['Keyboard repeats keys on Windows 11',/mouse and keyboard/],
    ['CPU spike is making my Windows 11 computer slow',/Process Explorer/],
  ]){
    const main=picks(issue)[0],hint=prepareInlineGuidance({issue})?.tool;
    assert.match(main?.label??'',expected,issue);
    assert.equal(hint?.url,safeHelpURL(main.url),issue);
    assert.equal(hint?.mark,main.mark,issue);
  }
});
test('Tool ordering keeps discriminating known model and device, with safe fallback',()=>{
  const p=picks('Brother HL-L2350DW printer offline on Windows 11');
  assert.equal(p[1].kind,'Exact model page');
  assert.match(p[1].url,/support\.brother\.com/);
  assert.equal(picks('Printer driver for Brother HL-L2405W',{os:'linux'})[0].kind,'Model lookup');
  assert.deepEqual(picks('I want to check random software'),[]);
  assert.notEqual(picks('Gmail inbox stopped syncing')[0].url,picks('Outlook stopped syncing')[0].url);
  assert.ok(picks('Trojan installed on Android').every(p=>!/Windows|AdwCleaner/.test(p.label)));
  assert.equal(picks('Please help with email',{app:'Gmail'})[0].url,'https://mail.google.com/');
  assert.ok(picks('Trojan and an adware toolbar on Windows 11').some(p=>p.label.includes('AdwCleaner')));
});
test('No tool link is promoted before preserving data, disconnecting, or stopping unsafe hardware',()=>{
  for(const issue of ['Drive grinding and files missing on Windows 11','My SSD is not detected on Windows 11','The printer is smoking and sparking','My battery is swollen','Virus warning after remote access on Windows 11']){
    assert.deepEqual(picks(issue),[],issue);
    assert.equal(prepareInlineGuidance({issue})?.tool,null,issue);
  }
});
test('Every curated tool is labeled, reviewed, HTTPS and safe to hand through the agent event',()=>{
  for(const {id:category} of HELP_CATEGORIES)for(const {id:os} of HELP_OS)for(const {id:browser} of HELP_BROWSERS){
    const list=buildHelpGuide({category,os,browser}).picks;
    for(const p of list){assert.ok(PICK_MARKS[p.mark]);assert.ok(p.label&&p.kind&&p.detail);assert.ok(safeHelpURL(p.url));}
  }
  for(const url of ['javascript:alert(1)','https://support.apple.com.evil.test/','https://support.apple.com:8080/','https://x@www.naps2.com/download'])assert.equal(safeHelpURL(url),null,url);
});

test('The full guide also addresses peripheral symptoms without becoming a storage or generic performance guide',()=>{
  for(const issue of ['My mouse drops files before I release the button on Windows 11','My keyboard repeats letters on Windows 11']){
    const g=buildHelpGuide(issue);
    assert.deepEqual(g.steps.map(s=>s.id),['input-reproduce','input-connection','input-settings']);
    assert.match(g.picks[0].url,/hardware\/input-devices/);
  }
});

test('Mac and Chromebook input symptoms route to the exact publisher guide',()=>{
  const fixtures=[
    ['My keyboard repeats after one tap on MacBook','Mac keyboard repeat settings'],
    ['My keyboard stops responding on my Mac','Mac keyboard not responding'],
    ['My Mac mouse wheel scrolls backward','Mac Mouse settings'],
    ['The trackpad skips across the screen on my Mac','Mac Trackpad settings'],
    ['The touchpad scrolls backward on my Chromebook','Chromebook touchpad help'],
    ['The keyboard misses letters on my Chromebook','Chromebook keyboard help'],
  ];
  for(const [issue,label] of fixtures){
    const g=buildHelpGuide(issue),pick=g.picks[0];
    assert.equal(g.steps[0].id,'input-reproduce',issue);
    assert.equal(pick.label,label,issue);
    assert.equal(prepareInlineGuidance({issue}).tool.url,pick.url,issue);
    assert.ok(g.sources.some(s=>s.url===pick.url),issue);
    assert.doesNotMatch(pick.url,/microsoft/);
  }
  for(const issue of ['My mouse scrolls in the opposite direction','My keyboard and mouse are both unresponsive on Mac','My external mouse stopped working on Chromebook'])
    assert.deepEqual(picks(issue),[],issue);
});

test('Unexpected remote access wins over a stale routine help topic; legitimate use does not',()=>{
  for(const issue of [
    'Someone connected to my Windows 11 computer using AnyDesk',
    'A stranger took control of my Mac using Quick Assist',
    'I let the caller connect to my computer',
    'Somebody is controlling my laptop',
    'A fake support caller connected to my computer using TeamViewer',
  ]){
    const guide=buildHelpGuide({issue,category:'performance'});
    assert.equal(guide.steps[0].id,'disconnect',issue);
    assert.match(guide.firstActions[0],/disconnect Wi-Fi/i,issue);
    assert.ok(guide.steps[0].sources.includes('ftcSupportScam'));
    assert.deepEqual(guide.picks,[],issue);
    const hint=prepareInlineGuidance({issue});
    assert.match(hint.hint,/disconnect/i,issue);
    assert.equal(hint.tool,null,issue);
  }
  for(const issue of ['I use AnyDesk at work on Windows 11', 'When I open TeamViewer my app crashes on Windows 11', 'My usual technician uses remote access for Windows 11', 'A fake support popup told me to install TeamViewer', 'I didn’t let the caller connect with AnyDesk after a warning']){
    const guide=buildHelpGuide(issue);
    assert.notEqual(guide.steps[0].id,'disconnect',issue);
  }
  assert.equal(buildHelpGuide('Someone took control of my computer; the battery is swollen').steps[0].id,'power-damage');
});

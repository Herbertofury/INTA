import test from 'node:test';
import assert from 'node:assert/strict';
import {HELP_CATEGORIES,HELP_OS,HELP_BROWSERS,SOURCES,PRINTERS,PRINTER_MANUFACTURERS,safeHelpURL,identifyPrinter,inferCategory,normalizeHelpContext,resolvePrinter,buildHelpGuide,createHelpState,updateHelpState,recordHelpOutcome,helpRequestContext,helpDraftRequest,notificationSettingAddress} from '../help-data.mjs';
import {escapeHTML} from '../domain.mjs';

test('exact printer model matching preserves suffixes and rejects ambiguous or conflicting brands',()=>{
  for(const printer of PRINTERS)assert.equal(identifyPrinter(printer.model)?.id,printer.id);
  assert.equal(identifyPrinter('My Brother HL L2350DW is offline')?.id,'brother-hll2350dw');
  assert.equal(identifyPrinter('Epson ET2850')?.id,'epson-et2850');
  assert.equal(identifyPrinter('HP 9015e')?.id,'hp-9015e');
  for(const model of ['HP 9015','HP 9015es','Epson ET-2850U','Epson ET-28500','Canon HL-L2350DW','HL-L2350D','Canon TR8620','HP 6055','HL-L2350DW and ET-2850'])assert.equal(identifyPrinter(model),null,model);
});
test('unknown printer routes only to official lookups and never guesses a direct file',()=>{
  const known=resolvePrinter('Brother HL-L2350DW','windows11');assert.equal(known.kind,'verified-model-page');assert.equal(known.os,'windows11');assert.match(known.url,/downloadtop/);assert.match(known.note,/exact operating-system/);
  const unknown=resolvePrinter('Brother HL-L2405W','macos');assert.equal(unknown.match,null);assert.equal(unknown.url,null);assert.equal(unknown.kind,'manufacturer-lookup');assert.deepEqual(unknown.manufacturers.map(m=>m.id),['brother']);
  assert.equal(resolvePrinter('').needsModel,true);assert.equal(resolvePrinter('').needsOS,true);assert.equal(resolvePrinter('Unlisted maker 123').manufacturers.length,4);
});
test('unlisted models in a typed issue retain their full text and use the named official manufacturer lookup',()=>{
  for(const model of ['Epson ET-4850','Epson ET-2850U','Brother HL-L2405W','HP OfficeJet Pro 9125e','Canon PIXMA G7020']){
    const issue=`My ${model} will not print on Windows 11`,s=createHelpState(issue),p=s.guide.printer;
    const manufacturer=PRINTER_MANUFACTURERS.find(m=>model.toLowerCase().startsWith(m.id));
    assert.equal(s.context.issue,issue);assert.equal(s.context.model,model);assert.equal(s.context.os,'windows11');
    assert.equal(p.match,null);assert.equal(p.url,null);assert.equal(p.kind,'manufacturer-lookup');assert.equal(p.needsConfirmation,true);
    assert.deepEqual(s.guide.tools.map(t=>t.url),[manufacturer.url]);assert.match(p.note,/Confirm/);assert.match(p.note,/not verified/);
    assert.ok(helpRequestContext(s).summary.includes(`Model: ${model}`));
  }
  const noModel=createHelpState('My Epson printer is offline');assert.equal(noModel.context.model,'');assert.equal(noModel.guide.printer.needsModel,true);
  assert.deepEqual(noModel.guide.tools.map(t=>t.url),[PRINTER_MANUFACTURERS.find(m=>m.id==='epson').url]);
});
test('manufacturer hints do not choose between ambiguous models or override corrected printer details',()=>{
  for(const issue of ['My Epson ET-4850 and ET-2850 will not print','My Brother HL-L2405W and Epson ET-2850 will not print']){
    const state=createHelpState(issue);assert.equal(state.context.model,'');assert.equal(state.guide.printer.match,null);assert.equal(state.guide.printer.url,null);assert.equal(state.guide.printer.needsConfirmation,true);
  }
  let state=recordHelpOutcome(createHelpState('My Epson ET-4850 will not print'),'still');
  state=updateHelpState(state,{model:'Brother HL-L2405W'});assert.equal(state.context.model,'Brother HL-L2405W');assert.deepEqual(state.guide.printer.manufacturers.map(m=>m.id),['brother']);assert.deepEqual(state.outcomes,{});
  state=recordHelpOutcome(createHelpState('My Epson printer is offline'),'still');
  state=updateHelpState(state,{issue:'My Brother printer is offline'});assert.deepEqual(state.guide.printer.manufacturers.map(m=>m.id),['brother']);assert.deepEqual(state.outcomes,{});
  state=updateHelpState(state,{category:'wifi',issue:'Wi-Fi drops'});assert.equal(state.context.model,'');assert.equal(state.guide.printer,undefined);
});
test('printer steps follow selected OS and never offer Windows paths to a Mac',()=>{
  const win=buildHelpGuide({category:'printer',model:'HP 9015e',os:'windows11'});const mac=buildHelpGuide({category:'printer',model:'HP 9015e',os:'macos'});
  assert.match(win.steps.find(s=>s.id==='printer-queue').instructions.join(' '),/Bluetooth & devices/);
  assert.match(mac.steps.find(s=>s.id==='printer-queue').instructions.join(' '),/Print Center/);
  assert.doesNotMatch(mac.steps.map(s=>s.instructions.join(' ')).join(' '),/Bluetooth & devices|services\.msc/);
  assert.match(mac.steps.find(s=>s.id==='printer-driver').instructions.join(' '),/Mac \/ macOS/);
  assert.equal(buildHelpGuide({category:'printer',os:'linux'}).steps.find(s=>s.id==='printer-queue').instructions.some(s=>s.includes('Bluetooth')),false);
});
test('free text infers model, OS and relevant browser without claiming live detection',()=>{
  const c=normalizeHelpContext('My Brother HL-L2350DW is offline on Windows 11');assert.equal(c.category,'printer');assert.equal(c.model,'Brother HL-L2350DW');assert.equal(c.os,'windows11');
  const p=normalizeHelpContext('Virus notifications in the corner in Firefox on my Mac');assert.equal(p.category,'popup');assert.equal(p.popup,'notification');assert.equal(p.browser,'firefox');assert.equal(p.os,'macos');
  assert.equal(normalizeHelpContext('My printer will not print').os,'unknown');
});
test('notification, installed download and remote-access cases have different actions',()=>{
  const notice=buildHelpGuide({category:'popup',browser:'edge',popup:'notification',os:'windows11'});
  assert.match(notice.steps.find(s=>s.id==='notification').instructions.join(' '),/Privacy, search, and services/);
  const installed=buildHelpGuide({category:'popup',popup:'downloaded',os:'windows11'});assert.ok(installed.steps.some(s=>s.id==='download'));assert.ok(!installed.steps.some(s=>s.id==='notification'));
  const remote=buildHelpGuide({category:'popup',popup:'remote',os:'windows11'});assert.equal(remote.steps[0].id,'disconnect');assert.ok(remote.steps.some(s=>s.id==='accounts'));assert.match(remote.escalation,/proper review/);
  const mac=buildHelpGuide({category:'malware',os:'macos'});assert.equal(mac.tools.length,0);assert.doesNotMatch(mac.steps.find(s=>s.id==='scan').instructions.join(' '),/Windows Security/);
  const mobile=buildHelpGuide({category:'popup',os:'mobile',browser:'chrome',popup:'notification'});const mobileStep=mobile.steps.find(s=>s.id==='notification');assert.ok(mobileStep.sources.includes('chromeAndroid'));assert.doesNotMatch(mobileStep.instructions.join(' '),/Privacy and security|Privacy, search, and services/);assert.equal(mobile.tools.length,0);
});
test('physical hazards and file loss take precedence over generic computer and printer words',()=>{
  assert.equal(inferCategory('My computer drive is clicking and files are missing'),'storage');
  assert.equal(inferCategory('The printer is sparking and smells of burning'),'power');
  assert.equal(normalizeHelpContext({category:'printer',issue:'The printer is sparking and smells of burning'}).category,'power');
  assert.equal(inferCategory('This software app crashes'),'performance');
  assert.equal(normalizeHelpContext({category:'hardware',part:'RAM'}).category,'memory');
  assert.equal(normalizeHelpContext({category:'performance',part:'ram'}).category,'memory');
  assert.equal(normalizeHelpContext({category:'hardware',part:'power'}).category,'power');
  assert.equal(normalizeHelpContext({category:'hardware',part:{label:'Graphics card GPU'}}).category,'display');
  assert.equal(buildHelpGuide('My drive is grinding').steps[0].id,'storage-preserve');
});
test('browser-specific notification guides preserve the named browser and official source',()=>{
  for(const [browser,source] of [['chrome','chromeNotifications'],['edge','edgeNotifications'],['firefox','firefoxNotifications'],['safari','safariNotifications'],['brave','braveNotifications'],['opera','operaNotifications'],['vivaldi','vivaldiNotifications']]){
    const guide=buildHelpGuide({category:'popup',browser,os:browser==='safari'?'macos':'windows11',popup:'notification'});
    const step=guide.steps.find(step=>step.id==='notification');
    assert.ok(step.sources.includes(source),browser);
    assert.ok(step.instructions.some(text=>text.toLowerCase().includes(browser)),browser);
  }
  assert.equal(normalizeHelpContext('Opera GX shows fake notifications on Windows 11').browser,'opera');
  assert.equal(normalizeHelpContext('Vivaldi notifications on Linux').browser,'vivaldi');
  assert.equal(normalizeHelpContext('Brave notification spam on my Mac').browser,'brave');
});
test('mobile help distinguishes Android and iPhone without desktop or other-platform menus',()=>{
  const android=buildHelpGuide('Chrome notifications keep appearing on Android');
  const iphone=buildHelpGuide('Fake Safari pop-ups on my iPhone');
  assert.equal(normalizeHelpContext('My iPad shows fake virus warnings').os,'ios');
  const a=android.steps.find(step=>step.id==='notification'),i=iphone.steps.find(step=>step.id==='notification');
  assert.ok(a.sources.includes('androidNotifications'));assert.ok(a.sources.includes('chromeAndroid'));
  assert.doesNotMatch(a.instructions.join(' '),/iPhone|iPad|Safari|Windows/);
  assert.ok(i.sources.includes('iphoneNotifications'));assert.doesNotMatch(i.instructions.join(' '),/Android|Chrome|Windows/);
  assert.equal(a.settingsAddress,undefined);assert.equal(i.settingsAddress,undefined);
  assert.equal(android.tools.length,0);assert.equal(iphone.tools.length,0);
});
test('copiable notification addresses are fixed browser settings, never arbitrary navigation',()=>{
  assert.equal(notificationSettingAddress('chrome','windows11'),'chrome://settings/content/notifications');
  assert.equal(notificationSettingAddress('edge','windows10'),'edge://settings/content/notifications');
  assert.equal(notificationSettingAddress('brave','macos'),'brave://settings/content/notifications');
  assert.equal(notificationSettingAddress('opera','linux'),'opera://settings/content/notifications');
  for(const os of ['ios','android','mobile','unknown','javascript:alert(1)'])assert.equal(notificationSettingAddress('chrome',os),null);
  for(const browser of ['unknown','https://evil.test','__proto__','constructor','safari'])assert.equal(notificationSettingAddress(browser,'windows11'),null);
});
test('model-only printer requests are recognized without treating blinking and thinking as ink',()=>{
  for(const model of ['Canon TS6420a','Brother DCP-L2620DW','HP LaserJet Pro MFP M428fdw'])assert.equal(normalizeHelpContext(model).category,'printer',model);
  assert.equal(inferCategory('I am thinking of upgrading my RAM'),'memory');
  assert.equal(inferCategory('My monitor is blinking'),'display');
  assert.equal(inferCategory('My router light keeps blinking'),'wifi');
  assert.equal(identifyPrinter('Canon TS6420'),null);
  assert.equal(identifyPrinter('HP M428fdn'),null);
});
test('contacting from an edited draft never attaches the previous printer model or checks',()=>{
  const state=recordHelpOutcome(createHelpState('My HP 9015e printer is offline on Windows 11'),'still');
  const request=helpDraftRequest(state,'My Brother HL-L2460DW is offline on my Mac','schedule');
  assert.equal(request.model,'Brother HL-L2460DW');assert.equal(request.os,'macos');assert.equal(request.intent,'schedule');
  assert.deepEqual(request.attemptedSteps,[]);assert.doesNotMatch(request.summary,/9015e|Windows 11/);
  assert.equal(state.context.model,'HP OfficeJet Pro 9015e');assert.equal(Object.keys(state.outcomes).length,1);
  const revised=helpDraftRequest(state,'My HP 9015e printer is still offline on Windows 11. It has paper.');
  assert.equal(revised.attemptedSteps.length,1);assert.match(revised.issue,/has paper/);
  const changedCategory=helpDraftRequest(state,'My Wi-Fi keeps disconnecting');
  assert.equal(changedCategory.category,'wifi');assert.equal(changedCategory.model,'');assert.deepEqual(changedCategory.attemptedSteps,[]);
});
test('a new printer brand without a model never inherits the prior printer or its checks',()=>{
  const original=recordHelpOutcome(createHelpState({
    issue:'My HP 9015e printer is offline on Windows 11',connection:'usb',app:'HP Smart',
    part:'Old printer',buildSummary:'Old configuration',
  }),'solved');
  for(const issue of ['My Brother printer is offline','My Epson printer won’t print','My Canon or Brother printer is offline']){
    const request=helpDraftRequest(original,issue,'schedule');
    assert.equal(request.intent,'schedule');assert.equal(request.service,'printer');
    assert.equal(request.summary,issue);assert.equal(request.model,'');
    assert.deepEqual(request.attemptedSteps,[]);assert.equal(request.resolved,false);
    const next=updateHelpState(original,{category:'printer',issue});
    assert.equal(next.context.model,'');assert.equal(next.guide.printer.match,null);
    assert.deepEqual(next.outcomes,{});assert.equal(next.resolved,false);
    assert.equal(helpRequestContext(next).summary,issue);
  }
  const same=helpDraftRequest(original,'My HP printer is still offline. The tray is full.');
  assert.equal(same.model,'HP OfficeJet Pro 9015e');assert.equal(same.connection,'usb');
  assert.match(same.summary,/reported resolved/);assert.equal(same.resolved,true);
  assert.equal(original.context.issue,'My HP 9015e printer is offline on Windows 11');
});
test('printer handoff compares manufacturer hints even without a catalog match',()=>{
  for(const input of ['My Epson printer is offline','My Epson ET-4850 will not print',{category:'printer',model:'ET-2850',issue:'My printer is offline'}]){
    const state=recordHelpOutcome(createHelpState(input),'still');
    const changed=helpDraftRequest(state,'My Brother printer is offline on my Mac');
    assert.equal(changed.os,'macos');assert.equal(changed.model,'');
    assert.deepEqual(changed.attemptedSteps,[]);assert.doesNotMatch(changed.summary,/Epson|ET-|Checks:/);
    const same=helpDraftRequest(state,'My Epson printer shows an error.');
    assert.equal(same.model,state.context.model);assert.equal(same.attemptedSteps.length,1);
    const corrected=updateHelpState(state,{issue:'My Brother printer is offline',model:'Brother HL-L2460DW'});
    assert.equal(corrected.guide.printer.match.id,'brother-hll2460dw');
  }
});
test('a different model of the same make starts fresh, but model aliases keep valid checks',()=>{
  const state=recordHelpOutcome(createHelpState({issue:'My HP 9015e printer is offline',connection:'usb'}),'still');
  for(const issue of ['My HP ENVY 6055e printer is offline','My HP OfficeJet Pro 9125e is offline','My 6055e printer is offline']){
    const request=helpDraftRequest(state,issue);
    assert.ok(request.model);assert.doesNotMatch(request.summary,/9015e|Checks:|Connection: usb/);
    assert.deepEqual(request.attemptedSteps,[]);
    assert.equal(updateHelpState(state,{issue}).context.model,request.model);
  }
  const same=helpDraftRequest(state,'My HP OfficeJet Pro 9015e still will not print.');
  assert.equal(same.attemptedSteps.length,1);assert.equal(same.connection,'usb');
  const unknown=recordHelpOutcome(createHelpState('My Epson ET-4850 printer is offline'),'still');
  assert.deepEqual(helpDraftRequest(unknown,'My Epson ET-4850U printer is offline').attemptedSteps,[]);
});
test('all authored external actions stay on exact reviewed HTTPS hosts',()=>{
  const links=[...Object.values(SOURCES),...PRINTERS,...PRINTER_MANUFACTURERS];for(const item of links)assert.equal(safeHelpURL(item.url),new URL(item.url).href,item.url);
  for(const url of ['javascript:alert(1)','data:text/html,x','https://support.hp.com.evil.test/a','https://support.hp.com@evil.test/a','https://x@support.hp.com/a','http://support.hp.com/a','//support.hp.com/a','https://unknown.example/a'])assert.equal(safeHelpURL(url),null,url);
});
test('changing category clears previous model, part, outcomes and position',()=>{
  let state=createHelpState({issue:'My printer is offline',category:'printer',model:'HP 9015e',part:'printer',os:'windows11'});state=recordHelpOutcome(state,'still');
  state=updateHelpState(state,{category:'wifi',issue:'Wi-Fi drops'});assert.equal(state.context.category,'wifi');assert.equal(state.context.model,'');assert.equal(state.context.part,'');assert.equal(state.index,0);assert.deepEqual(state.outcomes,{});assert.equal(state.context.os,'windows11');
});
test('changing platform or model invalidates previous guide progress',()=>{
  let state=recordHelpOutcome(createHelpState({category:'printer',model:'HP 9015e',os:'windows11'}),'done');
  state=updateHelpState(state,{model:'Epson ET-2850'});assert.equal(state.index,0);assert.deepEqual(state.outcomes,{});assert.equal(state.guide.printer.match.id,'epson-et2850');
  state=recordHelpOutcome(state,'done');state=updateHelpState(state,{os:'macos'});assert.deepEqual(state.outcomes,{});assert.equal(state.index,0);
});
test('step outcomes are explicit reports and skipped checks never become completion',()=>{
  let state=createHelpState({category:'wifi'});state=recordHelpOutcome(state,'skip');state=recordHelpOutcome(state,'still');
  const r=helpRequestContext(state,'schedule');assert.equal(r.intent,'schedule');assert.equal(r.service,'wifi');assert.equal(r.resolved,false);assert.equal(r.attemptedSteps[0].outcome,'skip');assert.match(r.summary,/not tried/);assert.match(r.summary,/issue remains/);
  assert.equal(recordHelpOutcome(state,'hacked'),state);
  state=recordHelpOutcome(state,'solved');assert.equal(helpRequestContext(state).resolved,true);assert.match(helpRequestContext(state).summary,/reported resolved/);
});
test('context carries the selected part and build to the request without claiming hardware detection',()=>{
  const s=createHelpState({issue:'Need more room for photos',category:'storage',part:'SSD',build:{preset:'Modern gaming',storage:'2 TB NVMe drive',credential:'must not carry unknown fields'},os:'windows11'});
  const r=helpRequestContext(s);assert.equal(r.part,'SSD');assert.equal(r.service,'data-recovery');assert.match(r.summary,/not detected hardware/);assert.match(r.summary,/2 TB/);
  assert.doesNotMatch(r.summary,/credential|must not carry/);
});
test('maximum allowed case text preserves every attempted check within the 3000-character request',()=>{
  let s=createHelpState({issue:'x'.repeat(1200),category:'performance',part:'p'.repeat(120),model:'m'.repeat(160),os:'windows11',browser:'firefox',app:'a'.repeat(100),connection:'ethernet',buildSummary:'b'.repeat(900)});
  const titles=s.guide.steps.map(step=>step.title);for(let i=0;i<titles.length;i++)s=recordHelpOutcome(s,'still');
  const r=helpRequestContext(s);assert.ok(r.summary.length<=3000);assert.equal(r.attemptedSteps.length,titles.length);
  for(const title of titles)assert.ok(r.summary.includes(`${title}: tried; issue remains`));
  assert.ok(r.summary.includes('x'.repeat(1200)));assert.ok(r.summary.includes('b'.repeat(900)));
});
test('untrusted descriptions are bounded and escaped when rendered, never executable links',()=>{
  const c=normalizeHelpContext({issue:'<img src=x onerror=alert(1)>',model:'" autofocus onfocus="bad',os:'javascript:bad',browser:'<script>',part:{id:'<script>x</script>'},buildSummary:'x'.repeat(2000)});
  assert.equal(c.os,'unknown');assert.equal(c.browser,'unknown');assert.equal(c.buildSummary.length,900);assert.doesNotMatch(escapeHTML(c.issue),/<img/);assert.match(escapeHTML(c.model),/&quot;/);assert.doesNotMatch(escapeHTML(c.part),/<script>/);
  assert.equal(normalizeHelpContext({issue:'x'.repeat(2000)}).issue.length,1200);
});
test('all topics and supported OS/browser combinations produce usable instructions and expected results',()=>{
  for(const category of HELP_CATEGORIES)for(const os of HELP_OS)for(const browser of HELP_BROWSERS){const g=buildHelpGuide({category:category.id,os:os.id,browser:browser.id});assert.equal(g.firstActions.length,3,category.id);assert.ok(g.steps.length>=2);const ids=new Set();for(const s of g.steps){assert.ok(s.title);assert.ok(s.instructions.length>=2);assert.ok(s.expected);assert.ok(!ids.has(s.id));ids.add(s.id);for(const source of s.sources)assert.ok(SOURCES[source],source);}for(const tool of g.tools)assert.ok(safeHelpURL(tool.url));}
});

test('explicit mailbox-full reports open account quota checks, not app repair or disk cleanup',()=>{
  for(const [issue,id,source] of [
    ['Mailbox full','mail-quota-account',null],
    ['My Outlook.com mailbox is full','mail-quota-account','outlookPersonalStorage'],
    ['Work Outlook mailbox full','mail-quota-account','outlookWorkStorage'],
    ['Microsoft Unified Storage is full','mail-quota-cloud','outlookPersonalStorage'],
    ['Gmail mailbox full','mail-quota-account',null],
    ['The recipient’s mailbox is full','mail-quota-recipient',null],
  ]){
    const g=buildHelpGuide(issue);
    assert.equal(g.category,'email',issue);
    assert.equal(g.steps[0].id,id,issue);
    assert.equal(g.tools[0]?.url,source?SOURCES[source].url:undefined,issue);
    assert.ok(g.steps.every(s=>!s.instructions.join(' ').match(/empty (?:your |the )?(?:trash|deleted items)|reset outlook/i)),issue);
  }
});
test('unrelated disk, general Outlook, oversized attachments and suspicious quota alerts stay on their own routes',()=>{
  for(const [issue,id] of [
    ['My disk storage is full','storage-space'],['Outlook keeps going offline','email-web'],
    ['Outlook says attachment is too large','email-web'],['Fake pop-up says Outlook mailbox full','close-warning'],
  ])assert.equal(buildHelpGuide(issue).steps[0].id,id,issue);
});
test('moving between general mail, own mailbox, and a recipient bounce clears only stale quota checks',()=>{
  const generic=recordHelpOutcome(createHelpState('Outlook cannot receive email'),'done');
  const context=helpDraftRequest(generic,'Outlook.com mailbox full');
  assert.deepEqual(context.attemptedSteps,[]);
  const personal=recordHelpOutcome(updateHelpState(generic,{issue:'Outlook.com mailbox full'}),'done');
  assert.equal(helpDraftRequest(personal,'My Outlook.com mailbox is full').attemptedSteps.length,1);
  const work=helpDraftRequest(personal,'Work Outlook mailbox full');
  assert.deepEqual(work.attemptedSteps,[]);
  assert.deepEqual(helpDraftRequest(personal,'Recipient mailbox full').attemptedSteps,[]);
  assert.deepEqual(helpDraftRequest(personal,'Outlook cannot receive email').attemptedSteps,[]);
});

test('website sign-in loops use a scoped comparison before changing browser data',()=>{
  for(const [issue,source] of [
    ['A website keeps asking me to sign in on Chrome','chromeCookies'],
    ['Microsoft Edge sends me back to the login page after logging in','edgeCookies'],
    ['Website login loop after I enter my password','chromeCookies'],
  ]){
    const guide=buildHelpGuide(issue);
    assert.equal(guide.steps[0].id,'web-sign-in-address',issue);
    assert.equal(guide.steps.length,3);
    const copy=JSON.stringify(guide.steps);
    assert.match(copy,/Save any unsent work/);
    assert.match(copy,/same official address in another browser/);
    assert.match(copy,/do not clear all browsing data/i);
    assert.ok(guide.sources.some(s=>s.url===SOURCES[source].url));
  }
});

test('website sign-in routing does not absorb Windows, network, or suspicious login reports',()=>{
  for(const issue of [
    'Windows 11 sends me back to the login screen after logging in',
    'Fake website keeps asking me to sign in on Chrome',
    'Website login loop on Edge with a certificate warning',
    'Website login loop on Chrome because Wi-Fi keeps disconnecting',
    'My password is wrong on a website in Chrome',
  ])assert.notEqual(buildHelpGuide(issue).steps[0].id,'web-sign-in-address',issue);
});

test('changing from a website sign-in loop to generic browser slowness drops stale checks',()=>{
  const prior=recordHelpOutcome(createHelpState('Chrome website login loop'),'done');
  assert.equal(Object.keys(prior.outcomes).length,1);
  assert.deepEqual(updateHelpState(prior,{issue:'Chrome is slow when opening a website'}).outcomes,{});
});

test('browser safety downloads distinguish security warnings from file transfer failures',()=>{
  for(const [issue,source] of [
    ['Chrome says Dangerous download blocked','chromeDownloadSafety'],
    ['Edge blocked an unsafe download','edgeDownloadSafety'],
    ['Microsoft Edge says this download is not commonly downloaded','edgeDownloadSafety'],
    ['Chrome blocked the download','chromeDownloadSafety'],
  ]){
    const guide=buildHelpGuide(issue);
    assert.equal(guide.steps[0].id,'browser-download-warning',issue);
    assert.equal(guide.steps.length,3);
    assert.match(JSON.stringify(guide.steps),/Do not override the warning/);
    assert.match(JSON.stringify(guide.steps),/publisher’s official site/);
    assert.match(JSON.stringify(guide.steps),/already opened or ran/);
    assert.ok(guide.sources.some(s=>s.url===SOURCES[source].url));
  }
});

test('browser safety downloads leave Windows launch blocks, transfer failures and scams separate',()=>{
  for(const issue of [
    'Windows protected your PC after I opened the downloaded installer',
    'Chrome download failed with a network error',
    'Chrome download blocked because the disk is full',
    'Edge blocked the download because the folder says insufficient permissions',
    'A pop-up says download blocked and tells me to call support on Chrome',
    'Chrome blocks the download from a website with a certificate warning',
  ])assert.notEqual(buildHelpGuide(issue).steps[0].id,'browser-download-warning',issue);
});

test('browser safety downloads do not retain checks after switching to generic trouble',()=>{
  const prior=recordHelpOutcome(createHelpState('Chrome dangerous download blocked'),'done');
  assert.equal(Object.keys(prior.outcomes).length,1);
  assert.deepEqual(updateHelpState(prior,{issue:'Chrome takes a long time to open'}).outcomes,{});
});

test('Outlook offline guidance distinguishes a Classic toggle, a server disconnect and New Outlook cache',()=>{
  const cases=[
    ['Classic Outlook says Working Offline on Windows 11','outlook-offline-classic','Send / Receive → Work Offline'],
    ['Classic Outlook says Disconnected on Windows 11','outlook-offline-disconnected','same mailbox in webmail'],
    ['New Outlook is offline and mail is sitting in the Outbox on Windows 11','outlook-offline-new','does not reconnect'],
    ['Outlook keeps saying Working Offline','outlook-offline-identify','Which Outlook are you using'],
  ];
  for(const [issue,id,detail] of cases){
    const guide=buildHelpGuide(issue);
    assert.equal(guide.steps[0].id,'outlook-offline-queue',issue);
    assert.equal(guide.steps[1].id,id,issue);
    assert.ok(JSON.stringify(guide.steps).includes(detail),issue);
    assert.match(JSON.stringify(guide.steps[0]),/may send automatically/i);
    assert.match(JSON.stringify(guide.steps[2]),/Sent Items.*Outbox|Outbox.*Sent Items/i);
    assert.ok(guide.sources.some(s=>s.url===SOURCES.outlookOffline.url));
    if(id!=='outlook-offline-classic')assert.doesNotMatch(JSON.stringify(guide.steps[1]),/Send \/ Receive → Work Offline/);
  }
});

test('Outlook offline guidance does not claim web, Mac, network failures, or quota bounces',()=>{
  for(const issue of [
    'Outlook on the web says it is offline',
    'Outlook for Mac says disconnected',
    'Outlook disconnected because my Wi-Fi stopped working',
    'Outlook says my mailbox is full',
    'A fake Outlook warning says Working Offline',
  ])assert.notEqual(buildHelpGuide(issue).steps[0].id,'outlook-offline-queue',issue);
});

test('correcting Outlook Working Offline to Disconnected clears completed checks',()=>{
  const prior=recordHelpOutcome(createHelpState('Classic Outlook says Working Offline on Windows 11'),'done');
  const next=updateHelpState(prior,{issue:'Classic Outlook says Disconnected on Windows 11'});
  assert.equal(next.guide.steps[1].id,'outlook-offline-disconnected');
  assert.deepEqual(next.outcomes,{});
  const draft=helpDraftRequest(prior,next.context.issue);
  assert.deepEqual(draft.attemptedSteps,[]);
  assert.doesNotMatch(draft.summary,/Checks:/);
});

test('monitor range warnings switch to supported video settings without guessing',()=>{
  for(const issue of [
    'My Windows 11 monitor says Out of Range after I changed the refresh rate',
    'The monitor shows Input Not Supported after I changed resolution',
    'Input signal out of range',
  ]){
    const guide=buildHelpGuide(issue);
    assert.equal(guide.steps[0].id,'monitor-range-confirm',issue);
    assert.equal(guide.steps.length,3);
    assert.match(JSON.stringify(guide.steps),/Advanced display/);
    assert.match(JSON.stringify(guide.steps),/BitLocker recovery key/);
    assert.match(JSON.stringify(guide.steps),/Enable low-resolution video/);
    assert.match(JSON.stringify(guide.steps),/do not navigate blindly/i);
    assert.ok(guide.sources.some(s=>s.url===SOURCES.lowResolutionVideo.url));
  }
});

test('monitor range warnings leave no signal, non-Windows and other range errors alone',()=>{
  for(const issue of [
    'Windows 11 monitor says No signal',
    'On my Mac the external monitor shows Out of Range',
    'Excel says input not supported',
    'My Wi-Fi is out of range',
    'Monitor is smoking and says Out of Range',
  ])assert.notEqual(buildHelpGuide(issue).steps[0].id,'monitor-range-confirm',issue);
});

test('changing a monitor range report into No signal drops the old checks',()=>{
  const prior=recordHelpOutcome(createHelpState('My Windows 11 monitor says Out of Range'),'done');
  assert.equal(Object.keys(prior.outcomes).length,1);
  const draft=helpDraftRequest(prior,'My Windows 11 monitor says No signal');
  assert.deepEqual(draft.attemptedSteps,[]);
  assert.doesNotMatch(draft.summary,/Checks:/);
});

test('paper-size mismatch checks the tray, the job, and one test page without replacing a driver',()=>{
  for(const issue of [
    'My HP OfficeJet Pro 9015e shows Paper Size Mismatch on Windows 11',
    'Paper Mismatch',
    'My Brother printer asks me to load A4 even though I loaded Letter',
  ]){
    const guide=buildHelpGuide(issue);
    assert.deepEqual(guide.steps.map(s=>s.id),['printer-paper-loaded','printer-paper-job','printer-paper-test'],issue);
    const wording=JSON.stringify(guide.steps);
    assert.match(wording,/Letter and A4/);
    assert.match(wording,/Scale|scaling/i);
    assert.match(wording,/shared printer/i);
    assert.match(wording,/one-page/);
    assert.doesNotMatch(wording,/reinstall|clear the queue/i);
  }
  const hp=buildHelpGuide('HP OfficeJet Pro 9015e Paper Mismatch');
  assert.equal(hp.printer.match.id,'hp-9015e');
  assert.ok(hp.sources.some(s=>s.url===SOURCES.hpPaperMismatch.url));
});

test('paper-size mismatch does not absorb jams, offline printers or document layout questions',()=>{
  for(const issue of [
    'My printer says Paper Mismatch but I can see a paper jam',
    'My Brother printer is offline',
    'Printer says out of paper',
    'Word has the wrong paper size in my document',
  ])assert.notEqual(buildHelpGuide(issue).steps[0].id,'printer-paper-loaded',issue);
});

test('changing a paper-size complaint to an offline report drops stale checks',()=>{
  const prior=recordHelpOutcome(createHelpState('My HP 9015e has a Paper Mismatch on Windows 11'),'done');
  assert.equal(Object.keys(prior.outcomes).length,1);
  const next=helpDraftRequest(prior,'My HP 9015e is offline on Windows 11');
  assert.deepEqual(next.attemptedSteps,[]);
  assert.doesNotMatch(next.summary,/Checks:/);
});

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

test('unexpected PC wake is not a generic slowdown or proof of a failing device',()=>{
  for(const version of [10,11]){
    const state=createHelpState(`Windows ${version} wakes itself from sleep`);
    assert.deepEqual(state.guide.steps.map(s=>s.id),['sleep-wake-verify','sleep-wake-evidence','sleep-wake-compare']);
    assert.match(state.guide.steps[0].instructions.join(' '),/Start → Power → Sleep/);
    assert.match(state.guide.steps[1].instructions.join(' '),/powercfg \/lastwake.*no source.*inconclusive/is);
    assert.equal(state.guide.sources[1].url,SOURCES.windowsWakeEvidence.url);
  }
  const unknown=createHelpState('My PC wakes up by itself after sleep');
  assert.equal(unknown.guide.steps[0].id,'sleep-wake-verify');
  assert.doesNotMatch(unknown.guide.steps.flatMap(s=>s.instructions).join(' '),/powercfg|Start → Power/);
  for(const issue of ['Windows 11 will not wake from sleep','Windows 11 wakes from sleep normally','Windows 11 will not go to sleep','Windows 11 turns itself on after shutdown, not sleep','Mac wakes itself from sleep','Windows 11 wakes itself from sleep and smells like burning','Windows 11 screen stays black after sleep','My monitor wakes itself from sleep']){
    assert.notEqual(createHelpState(issue).guide.steps[0].id,'sleep-wake-verify',issue);
  }
});

test('sleep wake evidence cannot follow a different symptom in a request',()=>{
  const wake='Windows 11 wakes up by itself after sleep', slow='Windows 11 runs slowly';
  for(const [from,to] of [[wake,slow],[slow,wake]]){
    const s=recordHelpOutcome(createHelpState(from),'solved');
    assert.equal(updateHelpState(s,{issue:to}).resolved,false);
    assert.deepEqual(helpDraftRequest(s,to).attemptedSteps,[]);
  }
  const s=recordHelpOutcome(createHelpState(wake),'still');
  assert.equal(helpDraftRequest(s,'Windows 11 wakes itself from sleep').attemptedSteps.length,1);
});

test('missing desktop icons get a reversible Windows visibility check, not a file repair',()=>{
  for(const os of [10,11]){
    const state=createHelpState(`My desktop icons disappeared on Windows ${os}`);
    assert.deepEqual(state.guide.steps.map(s=>s.id),['desktop-icon-scope','desktop-icon-view','desktop-icon-verify']);
    assert.match(state.guide.steps[1].instructions.join(' '),/View → Show desktop icons.*if it is unchecked/is);
    assert.match(state.guide.steps[2].instructions.join(' '),/File Explorer.*Desktop.*do not move/is);
    assert.equal(state.guide.sources[0].url,SOURCES.windowsDesktopIcons.url);
  }
  const unknown=createHelpState('My desktop icons are gone');
  assert.equal(unknown.guide.steps[0].id,'desktop-icon-scope');
  assert.doesNotMatch(unknown.guide.steps.flatMap(s=>s.instructions).join(' '),/View → Show desktop icons|File Explorer/);
  for(const issue of ['Windows 11 taskbar and desktop icons disappeared','Windows 11 desktop icons disappeared and the screen is black','Windows 11 desktop icons disappeared after I deleted files','Windows 11 the desktop icons are too big','Mac desktop icons disappeared','My Windows desktop files disappeared']){
    assert.notEqual(createHelpState(issue).guide.steps[0].id,'desktop-icon-scope',issue);
  }
});

test('desktop icon and slow PC evidence do not cross cases',()=>{
  const icons='Windows 11 desktop icons are missing', slow='Windows 11 is slow';
  for(const [from,to] of [[icons,slow],[slow,icons]]){
    const s=recordHelpOutcome(createHelpState(from),'solved');
    assert.equal(updateHelpState(s,{issue:to}).resolved,false);
    assert.deepEqual(helpDraftRequest(s,to).attemptedSteps,[]);
  }
  const s=recordHelpOutcome(createHelpState(icons),'still');
  assert.equal(helpDraftRequest(s,'Windows 11 desktop icons disappeared').attemptedSteps.length,1);
});

test('switching directly between desktop icons and unexpected wake clears only the old case',()=>{
  const wake='Windows 11 wakes itself from sleep',icons='Windows 11 desktop icons disappeared';
  for(const [from,to,step] of [[wake,icons,'desktop-icon-scope'],[icons,wake,'sleep-wake-verify']]){
    const old=recordHelpOutcome(createHelpState(from),'solved');
    const next=updateHelpState(old,{issue:to});
    assert.equal(next.index,0);
    assert.equal(next.resolved,false);
    assert.equal(next.guide.steps[0].id,step);
    assert.deepEqual(next.outcomes,{});
    assert.deepEqual(helpDraftRequest(old,to).attemptedSteps,[]);
  }
  const mixed=createHelpState('Windows 11 wakes itself from sleep; desktop icons are missing');
  assert.equal(mixed.guide.steps[0].id,'resource-observe');
});

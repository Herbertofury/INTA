/** Source-checked, browser-local help. No device probing or generated download URLs. */
export const HELP_REVIEWED = '2026-11-30';
export const HELP_CATEGORIES = Object.freeze([
  {id:'popup', label:'Pop-ups & fake warnings', service:'malware'},
  {id:'printer', label:'Printer & print queue', service:'printer'},
  {id:'scanner', label:'Scan a document', service:'printer'},
  {id:'wifi', label:'Wi-Fi & internet', service:'wifi'},
  {id:'email', label:'Email', service:'email'},
  {id:'performance', label:'Slow PC & software', service:'windows'},
  {id:'touchpad', label:'Laptop touchpad', service:'hardware'},
  {id:'memory', label:'Memory / RAM', service:'hardware'},
  {id:'storage', label:'Files & storage', service:'data-recovery'},
  {id:'display', label:'Monitor & graphics', service:'hardware'},
  {id:'camera', label:'Webcam & video', service:'hardware'},
  {id:'power', label:'Power & startup', service:'hardware'},
  {id:'hardware', label:'Parts & upgrades', service:'hardware'},
  {id:'malware', label:'Suspicious software', service:'malware'},
  {id:'other', label:'Something else', service:'other'},
]);
export const HELP_OS = Object.freeze([
  {id:'unknown',label:'Choose the device you need help with'},
  {id:'windows11',label:'Windows 11'}, {id:'windows10',label:'Windows 10'},
  {id:'macos',label:'Mac / macOS'}, {id:'chromeos',label:'Chromebook'},
  {id:'linux',label:'Linux'}, {id:'android',label:'Android phone / tablet'},
  {id:'ios',label:'iPhone / iPad'}, {id:'mobile',label:'Phone / tablet — not sure which'}, {id:'other',label:'Other / not sure'},
]);
export const HELP_BROWSERS = Object.freeze([
  {id:'unknown',label:'Which browser shows the warning?'},
  {id:'chrome',label:'Google Chrome'}, {id:'edge',label:'Microsoft Edge'},
  {id:'firefox',label:'Mozilla Firefox'}, {id:'safari',label:'Safari'},
  {id:'brave',label:'Brave'}, {id:'opera',label:'Opera / Opera GX'},
  {id:'vivaldi',label:'Vivaldi'}, {id:'other',label:'Another browser / not sure'},
]);
export const POPUP_TYPES = Object.freeze([
  {id:'unknown',label:'Where is the warning appearing?'},
  {id:'notification',label:'A notification in the corner of the screen'},
  {id:'tab',label:'A web page or pop-up window'},
  {id:'downloaded',label:'I downloaded or installed something'},
  {id:'remote',label:'I let someone connect to the computer'},
]);
export const SOURCES = Object.freeze({
  chromeNotifications:{label:'Chrome notification settings',url:'https://support.google.com/chrome/answer/3220216'},
  chromeAndroid:{label:'Chrome for Android notification settings',url:'https://support.google.com/chrome/answer/3220216?co=GENIE.Platform%3DAndroid&hl=en'},
  androidNotifications:{label:'Android app notification controls',url:'https://support.google.com/android/answer/9079661'},
  chromeCleanup:{label:'Chrome unwanted ads and software guide',url:'https://support.google.com/chrome/answer/2765944'},
  edgeNotifications:{label:'Edge website notification settings',url:'https://support.microsoft.com/en-us/edge/manage-website-notifications-in-microsoft-edge'},
  firefoxNotifications:{label:'Firefox notification permissions',url:'https://support.mozilla.org/en-US/kb/push-notifications-firefox'},
  firefoxAndroid:{label:'Firefox for Android notification settings',url:'https://support.mozilla.org/en-US/kb/manage-notifications-firefox-android'},
  braveNotifications:{label:'Brave website permissions',url:'https://support.brave.app/hc/en-us/articles/360018205431-How-do-I-change-site-permissions'},
  operaNotifications:{label:'Opera desktop notification settings',url:'https://help.opera.com/en/latest/web-preferences/'},
  operaAndroid:{label:'Opera for Android website notifications',url:'https://help.opera.com/en/mobile/android/'},
  vivaldiNotifications:{label:'Vivaldi website permissions',url:'https://help.vivaldi.com/desktop/privacy/website-permissions/'},
  iphoneNotifications:{label:'iPhone app notification settings',url:'https://support.apple.com/guide/iphone/change-notification-settings-iph7c3d96bab/ios'},
  safariPopups:{label:'Apple pop-up and unwanted software guide',url:'https://support.apple.com/en-am/102524'},
  safariNotifications:{label:'Safari website notification settings',url:'https://support.apple.com/guide/safari/customize-website-notifications-sfri40734/mac'},
  scam:{label:'Microsoft guidance on fake support warnings',url:'https://support.microsoft.com/en-us/support/protect-yourself-from-online-scams-and-attacks'},
  defender:{label:'Windows Security scan instructions',url:'https://support.microsoft.com/en-us/windows/security/threat-malware-protection/virus-and-threat-protection-in-the-windows-security-app'},
  adwcleaner:{label:'Malwarebytes AdwCleaner official page',url:'https://www.malwarebytes.com/adwcleaner'},
  adwInstall:{label:'AdwCleaner Windows download instructions',url:'https://help.malwarebytes.com/hc/en-us/articles/31589247387163-Download-and-install-AdwCleaner-on-a-Windows-device'},
  malwarebytes:{label:'Malwarebytes official download page',url:'https://www.malwarebytes.com/mwb-download'},
  bitdefender:{label:'Bitdefender Antivirus Free official page',url:'https://www.bitdefender.com/en-us/consumer/free-antivirus'},
  touchpadWindows:{label:'Microsoft touchpad troubleshooting',url:'https://support.microsoft.com/en-us/windows/hardware/input-devices/fix-touchpad-problems-in-windows'},
  printerWindows:{label:'Microsoft printer connection and printing help',url:'https://support.microsoft.com/en-us/windows/hardware/printer/fix-printer-connection-and-printing-problems-in-windows'},
  printerQueue:{label:'Microsoft stuck print queue guide',url:'https://support.microsoft.com/en-us/windows/hardware/printer/fix-print-job-stuck-in-queue-errors-in-windows'},
  windowsScan:{label:'Microsoft scanner setup and Windows Scan',url:'https://support.microsoft.com/en-us/windows/hardware/printer/install-and-use-a-scanner-in-windows'},
  printerMac:{label:'Apple printing troubleshooting',url:'https://support.apple.com/en-euro/guide/mac-help/mh14002/mac'},
  wifi:{label:'Microsoft Wi-Fi troubleshooting',url:'https://support.microsoft.com/en-us/windows/experience/connectivity-networking/fix-wi-fi-connection-issues-in-windows'},
  outlook:{label:'Microsoft Outlook send and receive help',url:'https://support.microsoft.com/en-us/outlook/i-can-t-send-or-receive-messages-in-outlook'},
  outlookWeb:{label:'Outlook.com send and receive help',url:'https://support.microsoft.com/en-gb/outlook/can-t-send-or-receive-email-in-outlook-com'},
  performance:{label:'Microsoft PC performance guide',url:'https://support.microsoft.com/en-us/windows/experience/performance-optimization/tips-to-improve-pc-performance-in-windows'},
  windowsCamera:{label:'Microsoft camera troubleshooting',url:'https://support.microsoft.com/en-us/windows/hardware/camera/camera-doesn-t-work-in-windows'},
  display:{label:'Microsoft blank-screen troubleshooting',url:'https://support.microsoft.com/en-us/windows/hardware/display-graphics/troubleshooting-blank-screens-in-windows'},
  drive:{label:'Seagate drive and unusual-noise guidance',url:'https://www.seagate.com/support/kb/internal-hard-drive-troubleshooter-006183en/'},
  memory:{label:'Intel memory form factor and compatibility guide',url:'https://www.intel.com/content/www/us/en/gaming/resources/how-much-ram-gaming.html'},
  processor:{label:'Intel processor upgrade compatibility',url:'https://www.intel.com/content/www/us/en/support/articles/000005682/processors.html'},
});
export const PRINTER_MANUFACTURERS = Object.freeze([
  {id:'hp',label:'HP',url:'https://support.hp.com/us-en/drivers'},
  {id:'brother',label:'Brother',url:'https://support.brother.com/g/b/productsearch.aspx?c=us&lang=en'},
  {id:'epson',label:'Epson',url:'https://epson.com/Support/Printers/sh/s1'},
  {id:'canon',label:'Canon',url:'https://www.usa.canon.com/support'},
]);
/** Complete model tokens are deliberate: 9015 is not 9015e; ET-2850U is not ET-2850. */
export const PRINTERS = Object.freeze([
  {id:'hp-9015e',manufacturer:'hp',model:'HP OfficeJet Pro 9015e',tokens:['officejetpro9015e','hp9015e','9015e'],url:'https://support.hp.com/us-en/drivers/hp-officejet-pro-9010e-al-in-one-printer-series/model/37934143'},
  {id:'hp-6055e',manufacturer:'hp',model:'HP ENVY 6055e',tokens:['envy6055e','hp6055e','6055e'],url:'https://support.hp.com/us-en/product/drivers/hp-envy-6000e-all-in-one-printer-series/2100187510'},
  {id:'hp-m428fdw',manufacturer:'hp',model:'HP LaserJet Pro MFP M428fdw',tokens:['m428fdw'],url:'https://support.hp.com/us-en/drivers/hp-laserjet-pro-mfp-m428-m429-f-series/model/19204098'},
  {id:'brother-hll2350dw',manufacturer:'brother',model:'Brother HL-L2350DW',tokens:['hll2350dw'],url:'https://support.brother.com/g/b/downloadtop.aspx?c=us&lang=en&prod=hll2350dw_us_eu_as'},
  {id:'brother-mfcl2750dw',manufacturer:'brother',model:'Brother MFC-L2750DW',tokens:['mfcl2750dw','mfcl2750dwxl'],url:'https://support.brother.com/g/b/downloadtop.aspx?c=us&lang=en&prod=mfcl2750dw_us_eu_as'},
  {id:'brother-hll2460dw',manufacturer:'brother',model:'Brother HL-L2460DW',tokens:['hll2460dw','hll2460dwxl'],url:'https://support.brother.com/g/b/downloadtop.aspx?c=us&lang=en&prod=hll2460dw_us_as'},
  {id:'epson-et2850',manufacturer:'epson',model:'Epson EcoTank ET-2850',tokens:['et2850'],url:'https://support.epson.com/Support/Printers/All-In-Ones/ET-Series/Epson-ET-2850/s/SPT_C11CJ63202'},
  {id:'epson-et3850',manufacturer:'epson',model:'Epson EcoTank ET-3850',tokens:['et3850'],url:'https://epson.com/Support/Printers/All-In-Ones/ET-Series/Epson-ET-3850/s/SPT_C11CJ61201'},
  {id:'canon-tr8620a',manufacturer:'canon',model:'Canon PIXMA TR8620a',tokens:['tr8620a'],url:'https://www.usa.canon.com/support/p/pixma-tr8620a'},
  {id:'canon-ts6420a',manufacturer:'canon',model:'Canon PIXMA TS6420a',tokens:['ts6420a'],url:'https://www.usa.canon.com/support/p/pixma-ts6420a'},
]);
const LIMIT=1200, clean=(s,n=LIMIT)=>typeof s==='string'?s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/gu,'').trim().slice(0,n):'';
const enumId=(value,options,fallback='unknown')=>options.some(x=>x.id===value)?value:fallback;
export function safeHelpURL(url){
  try {const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password&&['support.google.com','support.microsoft.com','support.mozilla.org','support.apple.com','support.brave.app','help.opera.com','help.vivaldi.com','www.malwarebytes.com','help.malwarebytes.com','www.bitdefender.com','support.hp.com','support.brother.com','epson.com','support.epson.com','www.usa.canon.com','www.seagate.com','www.intel.com'].includes(u.hostname)?u.href:null;}catch{return null;}
}
const modelWords=value=>clean(value,160).toLowerCase().replace(/[^a-z0-9]+/gu,' ').trim().split(/\s+/u).filter(Boolean);
const printerBrands=value=>PRINTER_MANUFACTURERS.filter(m=>new RegExp(`\\b${m.id}\\b`,'iu').test(clean(value)));
// These patterns copy a visitor's model text, not a verified catalog match or URL.
// Require one named manufacturer and one complete model; keep uncertain input in the issue.
const PRINTER_MENTIONS={
  hp:/\b(?:hp\s+(?:(?:officejet|deskjet|laserjet|envy|smart\s+tank|designjet)(?:\s+(?:pro|plus|inspire|photo|enterprise))?\s+)?|(?:officejet|deskjet|laserjet|envy|smart\s+tank|designjet)(?:\s+(?:pro|plus|inspire|photo|enterprise))?\s+)[a-z]{0,3}[- ]?\d{3,6}[a-z0-9]*(?:-[a-z0-9]+)*\b/giu,
  brother:/\b(?:brother\s+)?(?:hl|mfc|dcp|ads|ds|ql|pt|rj|td|fax)[- ]?[a-z]{0,2}\d{3,6}[a-z0-9]*(?:-[a-z0-9]+)*(?:\s+xl)?\b/giu,
  epson:/\b(?:epson\s+)?(?:(?:ecotank|workforce(?:\s+pro)?|expression(?:\s+(?:home|photo))?|surecolor)\s+)?(?:et|wf|xp|l|sc)[- ]?\d{3,6}[a-z0-9]*(?:-[a-z0-9]+)*\b/giu,
  canon:/\b(?:canon\s+)?(?:(?:pixma|maxify|imageclass|i-sensys|imageprograf)\s+)?(?:tr|ts|mg|mx|mp|mb|mf|lbp|gx|g|ip|ix)[- ]?\d{3,6}[a-z0-9]*(?:-[a-z0-9]+)*\b/giu,
};
function printerMention(value){
  const text=clean(value),brands=printerBrands(text);
  if(brands.length!==1)return {manufacturer:null,model:'',ambiguous:brands.length>1};
  const manufacturer=brands[0],matches=[...text.matchAll(PRINTER_MENTIONS[manufacturer.id])];
  const models=new Map(matches.map(m=>[modelWords(m[0]).join(''),m[0]]));
  return {manufacturer,model:models.size===1?clean([...models.values()][0],160):'',ambiguous:models.size>1};
}
// A correction can name a new manufacturer without giving a new model. Compare
// the effective model first, since a visitor can override the original text.
export function printerDraftConflict({issue,model},draft){
  const next=printerMention(draft);
  const nextMatch=identifyPrinter(next.model||draft);
  if(!next.manufacturer&&!next.ambiguous&&!nextMatch)return false;
  const previous=printerMention(model||issue);
  const previousMatch=identifyPrinter(model||previous.model||issue);
  if(next.ambiguous)return Boolean(model||previous.manufacturer||previousMatch);
  if(nextMatch&&previousMatch)return nextMatch.id!==previousMatch.id;
  const oldBrand=previousMatch?.manufacturer||previous.manufacturer?.id||printerMention(issue).manufacturer?.id;
  const newBrand=nextMatch?.manufacturer||next.manufacturer.id;
  if(!oldBrand||oldBrand!==newBrand)return Boolean(oldBrand||model);
  // For unlisted models, preserve every suffix; only separators are cosmetic.
  const oldModel=model||previous.model;
  return Boolean(oldModel&&next.model&&modelWords(oldModel).join('')!==modelWords(next.model).join(''));
}
export function identifyPrinter(value){
  const words=modelWords(value),compact=words.join('');
  const brands=PRINTER_MANUFACTURERS.filter(m=>words.includes(m.id));
  const hits=PRINTERS.filter(p=>{
    if(brands.length&&brands.some(m=>m.id!==p.manufacturer))return false;
    // Match a contiguous run of complete words; never a substring of a longer model.
    return p.tokens.some(token=>words.some((_,i)=>{let candidate='';for(let j=i;j<Math.min(words.length,i+6);j++){candidate+=words[j];if(candidate===token)return true;if(candidate.length>=token.length)break;}return false;}))||p.tokens.includes(compact);
  });
  return hits.length===1?hits[0]:null;
}
export function inferCategory(text='',part=''){
  const s=`${clean(text)} ${clean(part)}`.toLowerCase();
  if(/smoke|spark|burning|swollen|liquid|spill/u.test(s))return 'power';
  if(/(?:lost|missing|deleted|recover).{0,18}(?:file|photo|document)|(?:drive|disk).{0,18}(?:click|grind)|ransom|encrypted.{0,12}files/u.test(s))return 'storage';
  if(/pop.?up|notif|scam|fake (?:virus|warning)|browser.{0,12}(?:spam|warning)/u.test(s))return 'popup';
  if(/malware|virus|hijack|trojan|spyware/u.test(s))return 'malware';
  if(!/\b(?:safety|security|antivirus|network|ip|virus|barcode) scanner\b/u.test(s)&&(/\b(?:document|flatbed|sheet[ -]fed) scanner\b|\bscan (?:a |my |the )?(?:document|photo|picture)\b|\bscanner\b.{0,30}\b(?:not detected|not found|missing|not working|isn.t working|won.t scan|offline)\b/u.test(s)||/^\s*scanner\s*$/u.test(s)||/\bprint(?:s|ing)? (?:fine|works|working).{0,35}\bscan\w*\b/u.test(s)))return 'scanner';
  if(/\b(?:print\w*|scanner|ink|toner|officejet|envy\s*\d|pixma|ecotank|hl.?l\d|mfc.?l\d|et.?\d{4})/u.test(s)||identifyPrinter(s)||printerMention(s).model)return 'printer';
  if(/wi.?fi|router|internet|network|ethernet/u.test(s))return 'wifi';
  if(/e.?mail|outlook|gmail|inbox|outbox/u.test(s))return 'email';
  if(/\b(?:touch[ -]?pad|track[ -]?pad)\b/u.test(s))return 'touchpad';
  if(/\bram\b|memory|dimm/u.test(s))return 'memory';
  if(/\bweb[ -]?cam\b|\b(?:built[ -]in|usb|laptop|windows|teams|zoom|meet) camera\b|\bcamera\b.{0,34}\b(?:not working|not detected|not found|black|blocked|unavailable|won.t work)\b/u.test(s))return 'camera';
  if(/monitor|display|screen|graphics|\bgpu\b/u.test(s))return 'display';
  if(/\bpsu\b|power supply|won.t (?:turn|power|start)|no power|battery/u.test(s))return 'power';
  if(/\bssd\b|\bhdd\b|storage|hard.?drive|disk|files/u.test(s))return 'storage';
  if(/cpu|processor|motherboard|case|cooling|fan|upgrade|build|hardware/u.test(s))return 'hardware';
  if(/slow|freez|crash|update|windows|laptop|computer|boot|software|\bapp\b/u.test(s))return 'performance';
  return 'other';
}
export function normalizeHelpContext(input={}){
  const x=typeof input==='string'?{issue:input}:input&&typeof input==='object'?input:{};
  const part=clean(typeof x.part==='object'?x.part?.label||x.part?.name||x.part?.id:x.part||x.component,120);
  const issue=clean(x.issue||x.message||x.description||(part?`I need help with ${part}.`:''));
  const raw=issue.toLowerCase();
  const aliases={windows:'performance',software:'performance','data-recovery':'storage',ram:'memory',cpu:'hardware',gpu:'display',psu:'power',monitor:'display',network:'wifi',security:'malware'};
  const explicit=aliases[x.category]||x.category;
  let category=HELP_CATEGORIES.some(c=>c.id===explicit)?explicit:inferCategory(issue,part||clean(x.app));
  if(/smoke|spark|burning|swollen|liquid|spill/u.test(raw))category='power';
  else if(/(?:lost|missing|deleted|recover).{0,18}(?:file|photo|document)|(?:drive|disk).{0,18}(?:click|grind)|ransom|encrypted.{0,12}files/u.test(raw))category='storage';
  if(['hardware','performance'].includes(category)&&part){const partId=part.toLowerCase(),specific={ram:'memory',memory:'memory',storage:'storage',gpu:'display',monitor:'display',power:'power',psu:'power'}[partId]||inferCategory('',part);if(['memory','storage','display','power'].includes(specific))category=specific;}
  const suppliedModel=clean(x.model,160),mention=category==='printer'?printerMention(issue):null;
  const knownPrinter=identifyPrinter(suppliedModel||mention?.model||(mention?.ambiguous?'':issue));
  const os=enumId(x.os,HELP_OS,/windows\s*11|win\s*11/u.test(raw)?'windows11':/windows\s*10|win\s*10/u.test(raw)?'windows10':/iphone|ipad|\bios\b/u.test(raw)?'ios':/android/u.test(raw)?'android':/macbook|macos|\bmac\b/u.test(raw)?'macos':/chromebook|chromeos/u.test(raw)?'chromeos':/linux|ubuntu/u.test(raw)?'linux':'unknown');
  const browser=enumId(x.browser,HELP_BROWSERS,/firefox/u.test(raw)?'firefox':/\bbrave\b/u.test(raw)?'brave':/\bopera\b/u.test(raw)?'opera':/\bvivaldi\b/u.test(raw)?'vivaldi':/\bedge\b/u.test(raw)?'edge':/\bchrome\b/u.test(raw)?'chrome':/safari/u.test(raw)?'safari':'unknown');
  const popup=enumId(x.popup,POPUP_TYPES,/remote access|let.{0,20}(?:connect|control)|anydesk|teamviewer/u.test(raw)?'remote':/installed|downloaded|ran (?:it|the)/u.test(raw)?'downloaded':/notification|corner of/u.test(raw)?'notification':/pop.?up|browser|web ?page|\btab\b/u.test(raw)?'tab':'unknown');
  const buildLabels={preset:'Style',cpu:'Processor',board:'Motherboard',ram:'Memory',gpu:'Graphics',storage:'Storage',power:'Power supply',cooling:'Cooling',monitor:'Monitor',case:'Case'};
  const build=typeof x.build==='string'?x.build:x.build&&typeof x.build==='object'&&!Array.isArray(x.build)?Object.entries(buildLabels).flatMap(([key,label])=>typeof x.build[key]==='string'?[`${label}: ${clean(x.build[key],120)}`]:[]).join('\n'):'';
  return {issue,category,part,model:suppliedModel||knownPrinter?.model||mention?.model||'',os,browser,popup,
    connection:['usb','wifi','ethernet','unknown'].includes(x.connection)?x.connection:'unknown',
    app:clean(x.app,100),buildSummary:clean(x.buildSummary||x.configuration||build,900)};
}
export function resolvePrinter(value,os='unknown',issue=''){
  const model=clean(value,160),match=identifyPrinter(model);
  const modelBrands=printerBrands(model),hint=printerMention(issue);
  const manufacturers=modelBrands.length?modelBrands:hint.manufacturer?[hint.manufacturer]:[];
  const lookup=manufacturers.length===1?`${manufacturers[0].label}’s`:'the manufacturer’s';
  return {match,model,os:enumId(os,HELP_OS),needsModel:!model,needsConfirmation:!match,needsOS:os==='unknown',
    url:match?.url||null,kind:match?'verified-model-page':'manufacturer-lookup',
    manufacturers:match?PRINTER_MANUFACTURERS.filter(m=>m.id===match.manufacturer):manufacturers.length===1?manufacturers:PRINTER_MANUFACTURERS,
    note:match?`This is the official ${match.model} download page. Select your exact operating-system version there; the manufacturer decides which drivers are available.`:`${model?`Confirm “${model}” against the complete model on the printer label.`:'Confirm the complete model on the printer label.'} Its exact download page is not verified in this guide. Use ${lookup} official lookup below; this guide will not substitute a similar model.`};
}
const step=(id,title,instructions,expected,sources=[],extra={})=>({id,title,instructions,expected,sources,...extra});
const sourceLinks=(ids)=>ids.map(id=>SOURCES[id]).filter(Boolean);
const isWindows=c=>c.os==='windows11'||c.os==='windows10';
const isMobile=c=>['mobile','android','ios'].includes(c.os);
const osLabel=c=>HELP_OS.find(o=>o.id===c.os)?.label||'your device';
const NOTIFICATION_SETTINGS=Object.freeze({chrome:'chrome://settings/content/notifications',edge:'edge://settings/content/notifications',brave:'brave://settings/content/notifications',opera:'opera://settings/content/notifications'});
/** Copy-only browser addresses: never navigate or execute them from the website. */
export function notificationSettingAddress(browser,os){
  return ['windows11','windows10','macos','chromeos','linux'].includes(os)&&Object.hasOwn(NOTIFICATION_SETTINGS,browser)?NOTIFICATION_SETTINGS[browser]:null;
}
function notificationStep(c){
  if(c.os==='ios')return step('notification','Use your iPhone or iPad’s controls',[
    'Read the app or website named on the notification without opening its buttons.',
    'Open Settings → Notifications, select that app or website, and turn off Allow Notifications if you do not want its alerts.',
    'For pop-up windows inside Safari, use Settings → Apps → Safari and turn on Block Pop-ups. These are separate from notifications.',
  ],'The unwanted source stops notifying you. You can leave useful app alerts enabled.',['iphoneNotifications','safariPopups']);
  if(c.os==='android'){
    const instructions=['Read which app or website sends the alert without opening its buttons.'];
    if(c.browser==='chrome')instructions.push('In Chrome, open its menu → Settings → Site settings → Notifications. Select the unwanted website and block its notifications.');
    else if(c.browser==='firefox')instructions.push('In Firefox, open its menu → Settings → Site permissions → Notification. Choose Blocked to stop new notification requests.');
    else if(c.browser==='opera')instructions.push('In Opera’s main menu, open Settings → Notifications. Review and clear the unwanted website notifications there.');
    else instructions.push('Open your browser’s settings and find Site permissions or Notifications. If those controls are missing, use the app notification settings on your phone.');
    instructions.push('For alerts from an installed app, press and hold its notification and open its notification settings. Disable only the source you no longer want.');
    return step('notification','Use the Android notification controls',instructions,'The unwanted source stops notifying you; desktop browser settings are not needed.',['androidNotifications',...[c.browser==='chrome'?'chromeAndroid':c.browser==='firefox'?'firefoxAndroid':c.browser==='opera'?'operaAndroid':null].filter(Boolean)]);
  }
  if(c.os==='mobile'){
    const instructions=['Read which app or website sends the alert without opening its buttons.'];
    if(c.browser==='chrome')instructions.push('On Android in Chrome, open its menu → Settings → Site settings → Notifications and review the allowed websites.');
    else if(c.browser==='firefox')instructions.push('On Android in Firefox, open its menu → Settings → Site permissions → Notification. Blocked stops notification requests for that browser.');
    instructions.push('On an iPhone, open the phone’s Settings → Notifications. Select the app named on the alert and review Allow Notifications. This controls that app’s alerts, not just one website.');
    if(c.browser==='safari')instructions.push('For windows opening inside Safari on iPhone or iPad, use Settings → Apps → Safari → Block Pop-ups instead.');
    else instructions.push('If these menus do not match your phone or tablet, tell INTA its model and the alert’s app name. Do not use the desktop browser menu steps.');
    const sources=['iphoneNotifications'];if(c.browser==='chrome')sources.push('chromeAndroid');if(c.browser==='firefox')sources.push('firefoxAndroid');if(c.browser==='safari')sources.push('safariPopups');
    return step('notification','Use the phone or tablet’s controls',instructions,'You can stop unwanted notifications using the correct mobile controls. Keep alerts you still need.',sources);
  }
  const entries={
    chrome:step('notification','Remove the website’s permission',['Open Chrome’s three-dot menu, then Settings.','Choose Privacy and security, then Site settings, then Notifications.','Find the unfamiliar site in the allowed list and change it to Block. Leave sites you trust alone.'],'New alerts from that site stop. Old alerts may still remain in the notification center.',['chromeNotifications']),
    edge:step('notification','Block the site in Edge',['Open Edge’s three-dot menu, then Settings.','Go to Privacy, search, and services, then Site permissions, then All sites.','Find the unfamiliar site, expand its entry and choose See more. Set Notifications to Block.'],'The site can no longer send new notifications, including while Edge is closed.',['edgeNotifications']),
    firefox:step('notification','Block the site in Firefox',['Open Firefox’s menu, then Settings.','Open Permissions and data, then Notifications. Older versions place Notifications under Privacy & Security → Permissions.','Set the unfamiliar site to Block and save the changes.'],'That site’s new notifications stop. Blocking also prevents it from asking again.',['firefoxNotifications']),
    safari:step('notification','Review Safari website permissions',['On a Mac, open Safari’s Settings and the Websites tab.','Select Notifications and deny the unfamiliar website. For windows opening inside Safari, use Pop-up Windows instead.','Leave trusted sites enabled if you still want their alerts.'],'The unwanted website loses its permission; this does not remove installed software.',['safariNotifications','safariPopups']),
    brave:step('notification','Block the site in Brave',['Open Brave’s menu → Settings → Privacy and security.','Choose Site & Shield Settings, then Notifications.','Find the unfamiliar website in the allowed list and set its notification permission to Block.'],'That website cannot send new desktop notifications.',['braveNotifications']),
    opera:step('notification','Review Opera’s notification list',['In Opera or Opera GX, open Settings → Privacy & security.','Choose Site settings → Notifications.','Remove the unwanted website from Allowed to send notifications, or set its permission to Block.'],'The unwanted website no longer has permission to notify you.',['operaNotifications']),
    vivaldi:step('notification','Block the site in Vivaldi',['In Vivaldi, open Settings → Privacy and Security → Website permissions.','Select the unfamiliar website from the domain list.','Set Notifications to Block. Keep trusted websites enabled if you still want their alerts.'],'Vivaldi remembers the website’s blocked notification permission.',['vivaldiNotifications']),
  };
  const matched=entries[c.browser];
  if(matched)return {...matched,settingsAddress:notificationSettingAddress(c.browser,c.os)};
  return step('notification','Choose the browser that sends the alert',['Read the browser name and website address displayed on the notification without clicking its buttons.','Choose that browser in the details above to show its exact permission steps.','If the alert names an installed app instead, choose “Suspicious software” or ask INTA to review it.'],'You can distinguish a website notification from an installed-app warning.',['chromeNotifications','edgeNotifications','firefoxNotifications']);
}
function malwareSteps(c){
  const scan=isWindows(c)?step('scan','Check with your installed security app',['Open Windows Security from Start, then Virus & threat protection.','Check protection updates, then choose Scan options → Full scan. If another security product manages protection, use its own scan instead.','Review the completed result and quarantine recommendations. Record the detection name for INTA.'],'A completed scan gives you an actual security result. A pop-up’s claim is not that result.',['defender']):step('scan','Use the security guidance for your device',[c.os==='macos'?'Update macOS, review unexpected Applications and Safari extensions, and restart after saving your work.':isMobile(c)?'Tell INTA the phone or tablet model and which app was installed. Use its own app store and system update controls; Windows scanners do not run on this device.':'Choose your operating system above so we do not send you Windows-only tools.','If you installed a suspicious app or gave someone access, ask INTA to review the device and keep the exact app name.'],'You have an appropriate next step for the affected device.',['safariPopups','scam']);
  return [scan,step('review','Check whether the original symptom has stopped',['Return to the task that was interrupted without reopening the suspicious link.','Note any new warning, unexpected extension or repeated redirect.','If the problem persists, send INTA the symptoms and completed steps using the buttons below.'],'The unwanted behavior no longer returns during ordinary use, or INTA receives a useful starting point.',['chromeCleanup','scam'])];
}
export function buildHelpGuide(input={}){
  const c=normalizeHelpContext(input),category=HELP_CATEGORIES.find(x=>x.id===c.category);
  const base={category:c.category,service:category.service,title:category.label,intro:'Let’s narrow it down, one useful step at a time.',firstActions:[],steps:[],tools:[],sources:[],questions:[],escalation:'Send INTA what happened and the steps you tried. Your notes will be included in your request.'};
  if(c.category==='popup'||c.category==='malware'){
    base.title=c.popup==='remote'?'Let’s secure the computer first.':c.category==='malware'?'Check suspicious software.':'Let’s stop those unwanted alerts.';
    base.intro='A website notification can look alarming without proving an infection. The kind of alert decides the next step.';
    base.questions=['os','browser','popup'];
    base.firstActions=['Avoid the warning’s phone number and download buttons.','Tell us where it appears and which browser shows it.','Use the steps below, or ask INTA to help now.'];
    if(c.popup==='remote'){
      base.steps=[step('disconnect','End the unwanted remote session',['If an unexpected caller still controls the device, disconnect its Wi-Fi or network cable.','Use another trusted device to contact INTA and the affected account providers.','Tell us the remote app’s name and what access you allowed; do not post passwords here.'],'The unwanted session is disconnected and you have a trusted contact route.',['scam']),step('accounts','Protect any information you shared',['From a trusted device, change any passwords you disclosed and review those accounts’ recovery settings.','If you paid or shared payment information, contact your bank or card provider through its official app or the number on your card.','Have INTA review remote-access apps and the computer before trusting it again.'],'Account and payment exposure can be assessed separately from cleaning the PC.',['scam']),...malwareSteps(c)];
      base.escalation='Remote access needs a proper review even if the warning disappears. Message INTA with the app name and what happened.';
    }else{
      base.steps=[step('close-warning','Close the warning itself',['Use the browser’s real tab or window close control, not a button drawn inside the warning.','On Windows, Alt+F4 can close a stuck browser window. Unsaved browser work may be lost.','Open a fresh browser window without restoring the suspicious page.'],'The threatening page is closed. If notifications continue, their permission can be removed in the next step.',['scam','safariPopups'])];
      if(c.popup!=='downloaded'&&c.category!=='malware')base.steps.push(notificationStep(c));
      if(c.popup==='downloaded')base.steps.push(step('download','Identify what was downloaded',['If you only downloaded a file, leave it unopened.','If you ran an installer, note its name and time; use the security check below and ask INTA to review unexpected apps.','Do not grant extra permissions or turn off protection to make a cleaner run.'],'You have separated an unopened download from software that actually ran.',['chromeCleanup','scam']));
      base.steps.push(...malwareSteps(c));
    }
    if(isWindows(c))base.tools=[
      {...SOURCES.defender,detail:'Built into Windows; instructions for the installed scanner.'},
      {...SOURCES.adwcleaner,detail:'Free Windows adware cleaner; official page with download. Review detections before cleaning.'},
      {...SOURCES.malwarebytes,detail:'Official Windows download page. A trial or paid protection offer may appear; review the edition before accepting.'},
      {...SOURCES.bitdefender,detail:'Optional Windows antivirus. Check its current terms; do not run competing real-time antivirus products together.'},
    ];
  }else if(c.category==='printer'){
    const printer=resolvePrinter(c.model,c.os,c.issue);base.printer=printer;base.questions=['model','os','connection'];
    base.title=printer.match?`Let’s help your ${printer.match.model}.`:'Let’s get that printer working.';
    base.intro='We’ll check the printer, its connection and the print queue before choosing the correct driver.';
    base.firstActions=['Read the full model and any message on the printer.','Check paper, power and the USB or network connection.','Choose the device you print from above.'];
    base.steps=[step('printer-ready','Check the printer itself',['Read its display or flashing-light pattern and write down the exact error.','Check paper and ink or toner. Follow the model’s manual for a jam; do not force the carriage.','If available, print the printer’s own status or test page from its control panel.'],'A successful built-in page means the printer can print without the computer. If it fails, tell INTA the error before reinstalling drivers.',['printerWindows','printerMac']),
      step('printer-connection','Check the connection',c.connection==='usb'?['Connect the USB cable directly to the computer, bypassing an unpowered hub.','Check both ends and try another known-working cable or USB port if available.','Wait for the computer to recognize the printer before trying a small document.']:['For Wi-Fi or Ethernet, confirm the printer and computer are on the same normal network, not separate guest networks.','Check the printer’s connection screen or network report for its network name.','If you recently changed routers or passwords, use the exact model’s setup instructions below.'],'The computer and printer have a working connection to each other.',['printerWindows','printerMac']),
      isWindows(c)?step('printer-queue','Clear a blocked job',[(c.os==='windows11'?'Open Settings → Bluetooth & devices → Printers & scanners.':'Open Settings → Devices → Printers & scanners.')+' Select your exact printer.','Open its queue and cancel only your stuck jobs; they will need to be sent again. On a shared work printer, check with its owner first.','Try printing a small text document and confirm that the selected destination is your printer, not a PDF printer.'],'The new job leaves the queue and a page prints. If not, record the queue’s error.',['printerQueue']):c.os==='macos'?step('printer-queue','Check the Mac print queue',['Open Print Center and select the correct printer.','Resume a paused queue or remove only your failed job. Check with the owner before changing a shared printer.','Try a short document from another app.'],'A new job prints, or you learn that the issue affects only one app.',['printerMac']):step('printer-queue','Check the print destination',['Choose your operating system above for its exact queue steps.','In the app’s print dialog, choose the physical printer rather than Save as PDF or an old duplicate.','Try one small document; note whether it stays queued or shows a connection error.'],'You have identified where the job stops.',['printerWindows','printerMac']),
      step('printer-driver','Use the exact model’s official software',[printer.match?`Open the verified ${printer.match.model} page below.`:'Use the manufacturer lookup below and match every character of the model on the printer label.',c.os==='unknown'?'Select the operating-system version of the computer that will use the printer.':`On that page, select ${osLabel(c)} and its exact version. Do not trust automatic detection if you are browsing on another device.`,'Choose the recommended driver or setup package only when the vendor lists it for that model and OS. Follow its connection timing; a driver cannot fix a paper jam.'],'The matching vendor setup completes and a small test document prints. If the OS is not listed, ask INTA about a supported alternative.',['printerWindows','printerMac'])];
    base.tools=printer.match?[{label:`${printer.match.model} — official drivers & downloads`,url:printer.match.url,detail:printer.note}]:printer.manufacturers.map(m=>({label:`${m.label} — official model lookup`,url:m.url,detail:'Enter your exact model, then choose the operating system. This is a lookup page, not an installer.'}));
    base.escalation='Still offline or no matching driver? Send the full model, device, connection type, exact error and completed checks to INTA.';
  }else if(c.category==='scanner'){
    const windows=isWindows(c),settings=c.os==='windows11'?'Settings → Bluetooth & devices → Printers & scanners':'Settings → Devices → Printers & scanners';
    const sources=windows?['windowsScan']:[];
    base.questions=['os','model','connection'];
    base.title='Check scanning separately from printing.';
    base.intro='An all-in-one may still print even when the computer cannot see its scanner. Leave the working print queue alone.';
    base.firstActions=['Check power and the scanner’s connection.','See whether the computer recognizes the scanner, not just the printer.','Try scanning a plain test sheet and open the saved file.'];
    base.steps=[
      step('scanner-connection','Check the scanner and its connection',[
        'Turn the scanner on and read any display or indicator error. A working copy or print function does not prove the computer can scan.',
        'Connect a USB scanner directly if possible. For a network scanner, confirm both devices are on the intended network, not a guest network.',
      ],'The scanner is ready and uses the intended connection.',sources),
      step('scanner-detect','Confirm the scanner is detected',windows?[
        `Open ${settings} and select the exact device. For an all-in-one, ${c.os==='windows11'?'look for Scanner settings.':'choose Manage and open the device list. Look for an entry that starts with Scanner:.'}`,
        'If the scanner is missing, follow Microsoft’s scanner setup or the exact model’s official scanning support. A print-only driver may not provide scanning. Leave a working print queue and shared settings alone.',
      ]:['Open the device’s scan settings or its manufacturer’s scan app and look for the exact scanner.','If the device is missing, use the model’s official scanning support for this operating system. Leave a working print queue alone.'],'You know whether the computer recognizes the scan function.',sources),
      step('scanner-test','Scan and open a plain test sheet',[
        windows?'Open Windows Scan if installed, or use the scanner maker’s approved scan app. Microsoft’s guide links to the Store if Windows Scan is missing. Ask IT before installing on a managed PC.':'Open the scanner maker’s approved app or your device’s built-in scanner app, if available.',
        'Select the exact scanner and choose flatbed or document feeder to match where you placed a plain test sheet. Do not use a private document for the test.',
        'Save a local test image or document, then open it and check it is readable and complete. If the scanner works in one app only, record both app names.',
      ],'An actual file opens from the expected scanner, or you have the exact failure for support.',sources),
    ];
    base.escalation='Tell INTA the full model, connection, scan app and exact error. Say whether printing works. Do not attach a private scan.';
  }else if(c.category==='wifi'){
    base.questions=['os'];base.title='Find where the connection stops.';base.firstActions=['Check one other device on the same Wi-Fi.','Read the router or modem’s status lights.','Tell us whether one device or every device is affected.'];
    base.steps=[step('wifi-scope','Compare two devices',['On the affected device, try two familiar websites.','Try the same sites on another device using the same Wi-Fi, with mobile data off for the comparison.','If only one website fails, note that name; it may be a site issue.'],'One-device trouble points toward that device; multiple devices suggest the router or service.',['wifi']),step('wifi-radio','Check the affected device',[isWindows(c)?'Open Settings → Network & internet. Make sure Airplane mode is off and Wi-Fi is on.':'Open the device’s network settings. Make sure Wi-Fi is enabled and airplane mode is off.','Choose the network you recognize and check its connection status.','Move closer to the router for a quick signal comparison.'],'The device joins the intended network with a usable signal.',['wifi']),step('wifi-router','Check the shared connection',['Check the cables between modem, router and wall connection.','If all devices are affected, check your provider’s outage page using mobile data.','If the provider reports no outage, follow your router’s normal restart instructions when others are ready. A restart interrupts connected calls; avoid the factory-reset button.'],'Devices reconnect after the router finishes starting, or an outage is confirmed.',['wifi']),step('wifi-next','Run the appropriate guided check',[c.os==='windows11'?'Open the Get Help app and search for the Network and Internet troubleshooter.':c.os==='windows10'?'Open Settings → Network & Internet → Status → Network troubleshooter.':'Use the device or router manufacturer’s connection guide, or ask INTA for the exact next step.','Record the result and whether a wired connection works if you can test one.','Send those details to INTA if the issue continues.'],'You have a specific failed connection stage, not just “the internet is broken.”',['wifi'])];
  }else if(c.category==='email'){
    base.questions=['os','app'];base.title='Separate the account from the app.';base.firstActions=['Keep the exact error message.','Try the provider’s official webmail site.','Do not send INTA your password or recovery codes.'];
    base.steps=[step('email-web','Check webmail first',['Open your email provider’s official website from your own bookmark or typed address.','Check whether you can sign in and see recent mail.','If webmail fails too, record that error; changing the desktop app may not help.'],'You know whether the account works independently of the app.',['outlook']),step('email-quota','Check storage and stuck mail',['Check mailbox and cloud-storage limits in the provider’s account settings.','Look in Outbox for a stuck large attachment. Save its contents before removing or changing it.','Try a small message to an address you own, if you want to test sending.'],'The mailbox has space and a small test can send and arrive.',['outlook','outlookWeb']),step('email-sync','Check the app connection',['In classic Outlook, check whether the status says Working Offline; the Send/Receive tab’s Work Offline control toggles that mode.','In new Outlook, use View → Sync when that option is available for your account. Other providers may use different controls.','If you recently changed the account password, sign in through the app’s official account prompt. Keep the password private.'],'The app reconnects and new messages appear.',['outlook']),step('email-handoff','Keep the account data safe',['If problems remain, record the app name, device and exact error.','Do not remove an account or delete its profile before checking that local mail and drafts are backed up.','Message INTA with the results of the webmail and app checks.'],'INTA can narrow the next step without risking locally stored messages.',['outlook'])];
    base.tools=[{...SOURCES.outlook,detail:'Steps are separated for new and classic Outlook.'}];
  }else if(c.category==='storage'){
    const loss=/missing|lost|delete|recover|click|grind|encrypt|ransom/u.test(c.issue.toLowerCase());
    base.questions=['os'];base.title=loss?'Protect the files before trying repairs.':'Let’s check your storage.';base.firstActions=['Tell us which drive or files are affected.','Check whether you have a separate working backup.','If files are missing or the drive is noisy, stop adding data to that drive.'];
    base.steps=loss?[step('storage-preserve','Preserve the affected drive',['Do not install recovery software or save recovered files onto the affected drive.','If a drive is grinding, stop using it and power it down. Tell INTA about repeated clicking or other new sounds.','Avoid formatting, initializing or running repair commands before a recovery plan is agreed.'],'The drive stays available for an informed recovery attempt.',['drive']),step('storage-backup','Check independent copies',['Look for a separate backup, cloud recycle bin or version history using another device if available.','Record file names and the approximate time they disappeared.','Keep the original drive unchanged while you check the copies.'],'You may locate a safe copy without writing to the affected drive.',['drive']),step('storage-handoff','Ask INTA for a recovery plan',['Describe the drive model if known, the symptom and any damage.','Tell us whether the missing files have another copy.','Use Message INTA below before further repairs when the files are valuable.'],'The next action can prioritize the files’ value and the drive’s condition.',['drive'])]:[step('storage-space','Check available space',[isWindows(c)?'Open Settings → System → Storage to see which drive is nearly full.':'Open the device’s storage settings and check the affected drive.','Record the available space and the categories using it.','Before deleting anything, check your backup and identify what the files are.'],'You can distinguish low free space from a drive that is not detected.',['performance']),step('storage-review','Choose what to keep',['Move unique files only after confirming a separate backup.','Review cleanup choices individually; Downloads and Recycle Bin can contain files you still need.','If a drive vanishes or reports errors, stop cleanup and ask INTA to check its health.'],'Space is available without sacrificing wanted files.',['performance','drive']),step('storage-upgrade','Plan compatible storage',['Tell INTA the computer or motherboard model and your current drive type.','A SATA drive and an NVMe drive require different connections; the virtual PC’s selection does not prove your real computer supports either.','Include the capacity and what you use the computer for in your request.'],'A real compatibility and migration plan can be prepared.',['drive'])];
  }else if(c.category==='camera'){
    const windows=isWindows(c),privacy=c.os==='windows11'?'Settings → Privacy & security → Camera':'Settings → Privacy → Camera';
    const sources=windows?['windowsCamera']:[];
    base.questions=['os','model','app'];
    base.title='Find where the webcam stops working.';
    base.intro='Check the camera outside the meeting before changing permissions or drivers.';
    base.firstActions=['Check the webcam’s privacy shutter or camera switch.','Try a local camera preview, without joining a call.','Compare that preview with the app where video fails.'];
    base.steps=[
      step('camera-physical','Check the shutter and connection',['Open the shutter only when you intend to use the webcam. Check whether your device has a physical camera switch or labeled camera key.','If it is a USB webcam, reconnect it directly to the computer and try another USB port if available.','Close other apps or browser tabs that are already using the webcam.'],'The camera is uncovered and connected, and another app is not holding it open.',sources),
      step('camera-preview','Try a local camera preview',[windows?'Open Start, search for Camera, and open the built-in Camera app. You do not need to take a picture or record.':'Open a built-in or already trusted camera app on this device if available. You do not need to take a picture or record.','If you see video, the camera works in at least one app. Move on to the app where it fails.','If the local preview also fails, note the exact error. On a managed device, ask IT before changing camera access or installing anything.'],'You know whether video fails in one app or in the local preview too.',sources),
      step('camera-app','Check the app that cannot use the webcam',[
        'In the app’s video settings, select the same camera that worked in the local preview. If you use a browser, check the permission for the exact trusted meeting site, not every site.',
        windows?`On Windows, check ${privacy}. If you intend to allow access on a personal device, check Camera access and Let apps access your camera. Desktop browsers and desktop apps also use Let desktop apps access your camera, which is not a per-app switch.`:'Check the affected app’s camera permission using your device’s settings. Give access only where you intend to use video.',
        'If access is greyed out or managed by work or school, contact your administrator. Test the app’s preview again before joining a call.',
      ],'The affected app shows the expected camera preview, or you have the camera and app errors for support.',sources),
    ];
    base.escalation='Tell INTA which camera and app you used, whether the local preview worked, and the exact error. No photos, recordings or meeting links are needed.';
  }else if(c.category==='display'){
    base.questions=['os'];base.title='Follow the picture from PC to monitor.';base.firstActions=['Check the monitor’s power and input selection.','Check both ends of the display cable.','Tell us whether the monitor says No signal or stays completely dark.'];
    base.steps=[step('display-input','Check the screen and input',['Use the monitor’s own menu to select the cable you connected: HDMI, DisplayPort or another labeled input.','Check its power light and plug connections.','If the PC has a separate graphics card, note which display port the cable uses.'],'The monitor shows its own menu and listens to the intended connection.',['display']),step('display-cable','Compare one part at a time',['Try a known-working cable or another monitor if you have one.','If using a laptop, disconnect an external display and check its built-in screen.','Note whether the computer makes normal startup sounds or shows keyboard lights.'],'The comparison narrows the issue to the screen, cable, output or computer.',['display']),step('display-wake','Check the display output',[isWindows(c)?'Press Windows + Ctrl + Shift + B once to restart the graphics driver; a beep or flicker may follow.':'Choose your operating system above for device-specific guidance.','If the screen remains blank, send INTA what you observed and any recent driver or hardware change.','Avoid repeatedly forcing shutdowns when work may still be running.'],'The picture returns or INTA has the results of the cable and output checks.',['display'])];
  }else if(c.category==='power'){
    const damage=/smoke|spark|burning|swollen|liquid|spill/u.test(c.issue.toLowerCase());
    base.questions=['model'];base.title=damage?'Stop using the damaged equipment.':'Check the power path.';base.firstActions=damage?['Stop using the affected equipment.','Disconnect external power only if you can do so safely.','Tell INTA about the smell, spill, swelling or damage.']:['Check the outlet, power strip and cable.','Look for charging or power lights.','Note any beep or flashing-light pattern.'];
    base.steps=damage?[step('power-damage','Leave damaged parts alone',['Do not keep trying to start equipment that is smoking, sparking, swollen or liquid-damaged.','Do not open a power supply or puncture a battery.','Keep clear of an active electrical hazard and seek local emergency assistance if there is fire or immediate danger.'],'The damaged equipment is out of use while the situation is assessed.'),step('power-record','Describe the event',['Tell INTA the device model, what happened and whether it was connected to power.','Keep valuable files in mind; tell us if they have a separate backup.','Use the request controls below to arrange an assessment.'],'INTA can plan an appropriate hardware and data check.')]:[step('power-cable','Check external power',['Check that the cable or correct-rated charger is fully seated and the power strip is switched on.','Try an outlet you know works, if it is safe and accessible.','For a desktop, check the external power-supply switch; do not open the supply.'],'Power reaches the device or a particular outlet, adapter or cable is suspect.'),step('power-signs','Read the startup clues',['Press the normal power button once and observe lights, fans, beeps and the screen.','Record the exact beep or flashing pattern and the computer model.','If it sounds as though it starts but the screen is blank, use the Monitor & graphics guide.'],'You distinguish no power from a computer starting without a picture.',['display']),step('power-request','Match the replacement correctly',['Send INTA the computer model and the label from its charger or power supply, without serial numbers you do not need to share.','Connector shape alone does not establish electrical compatibility.','Ask for a checked replacement or diagnostic visit before purchasing parts.'],'The requested part can be checked against the real computer.')];
  }else if(c.category==='touchpad'){
    const windows=isWindows(c),settings=c.os==='windows11'?'Settings → Bluetooth & devices → Touchpad':'Settings → Devices → Touchpad';
    base.questions=['os','model'];
    base.title='Check the touchpad without relying on it.';
    base.intro='First work out whether the laptop is responding and whether the built-in touchpad is turned off.';
    base.firstActions=['Check whether the keyboard still responds.','Use a spare USB mouse if one is available.','Check the touchpad toggle before changing drivers.'];
    base.steps=[
      step('touchpad-input','Check the keyboard and another pointer',[
        windows?'Press Ctrl + Alt + Delete. If the Windows security screen opens, press Esc to return. If the keyboard and a connected mouse both fail to respond, stop here and report that Windows may be frozen.':'Check whether the laptop responds to a familiar key or a trusted external mouse. If neither responds, tell support the whole laptop may be frozen.',
        'If a spare USB mouse works, use it as an alternative while you check the touchpad. Note whether the touchpad works when the mouse or its USB receiver is unplugged.',
        'If the laptop has a key marked with a touchpad symbol, check the model’s manual for the exact toggle. Do not guess at a function-key combination.',
      ],'You know whether the input problem is limited to the touchpad.'),
      step('touchpad-setting','Check whether the touchpad is enabled',windows?[
        `Open ${settings}. Without a mouse, press the Windows key, type Touchpad settings, and press Enter if that result is shown.`,
        'Press Tab to move to the labeled Touchpad switch and Space to turn it on if it is off. If you want both pointers available, look for Leave touchpad on when a mouse is connected.',
        'If the setting is missing or the touchpad still does not respond, note that before moving on.',
      ]:['Open the device’s built-in pointing-device settings or the manufacturer’s support guide.','Look for a touchpad or trackpad setting and check whether it changes when an external mouse is connected.','Do not install driver software from a third-party download site.'],'The touchpad is enabled and moves the pointer, or you can report a missing setting or persistent failure.',windows?['touchpadWindows']:[]),
      step('touchpad-driver','Use the model’s official support if it still fails',windows?[
        'Keep an alternative pointer or keyboard navigation available. Check Windows Update for an applicable touchpad driver only after checking the toggle. On a managed laptop, ask IT first.',
        'If the touchpad stopped working just after an update or is not listed, give INTA the exact model and recent change before removing a driver.',
      ]:['Give support the exact model and whether an external mouse works.','Use only the laptop manufacturer’s support for that device.'],'The original touchpad moves and clicks again, or support has the evidence needed to investigate.',windows?['touchpadWindows']:[]),
    ];
    base.escalation='Tell INTA the laptop model, whether the keyboard and a USB mouse worked, whether the Touchpad setting was listed, and any recent update.';
  }else if(c.category==='memory'||c.category==='performance'||c.category==='hardware'){
    base.questions=c.category==='performance'?['os','model','app']:['os','model'];base.title=c.category==='memory'?'Find out whether memory is the bottleneck.':c.category==='hardware'?'Choose parts that fit the real computer.':'Let’s find what is slowing things down.';
    base.firstActions=['Save your work and note when the problem happens.','Check which resource is busy during the slowdown.','Tell us the computer model and any recent changes.'];
    base.steps=[step('resource-observe','Observe before changing things',[isWindows(c)?'Press Ctrl + Shift + Esc to open Task Manager, then look at Processes and Performance.':'Open your system’s activity monitor or performance view.','Repeat the task that feels slow and note CPU, memory and storage activity.','A high number by itself is a clue, not proof that a part is faulty.'],'You know which resource stays busy during the actual problem.',['performance']),step('resource-restart','Compare a clean start',['Save open work and restart normally when no update or important task is in progress.','Open just the app you need and compare it with the usual workload.','Check available storage and scheduled updates; avoid disabling security tools or unknown services.'],'You can tell whether the issue persists with a smaller workload.',['performance']),step('resource-fit','Match an upgrade to the device',['Record the exact computer or motherboard model and the installed parts.','For RAM, match memory generation, form factor, supported capacity and slot requirements. A desktop DIMM and laptop SODIMM are not interchangeable.','For CPU or graphics upgrades, have INTA check socket, firmware support, cooling, case clearance and power connections before ordering.'],'The request describes a real compatibility check; the virtual build is a visual planning aid.',['memory','processor']),step('resource-plan','Send the useful details',['Include the task that feels slow, observed resource use and desired upgrade.','Tell INTA if the problem began after a new part, app or update.','Use either contact button below; your completed checks travel with the request.'],'INTA receives a concrete starting point and your preferred outcome.')];
    if(isWindows(c))base.tools=[{...SOURCES.performance,detail:'Microsoft’s built-in checks and performance guidance.'}];
  }else{
    base.questions=['os','model','app'];base.title='Start with what you wanted to do.';base.firstActions=['Tell us what you were trying to do.','Describe what happened instead.','Keep the exact error, without passwords or private codes.'];
    base.steps=[step('describe','Describe one example',['Name the app or device and what you clicked.','Include the error text or behavior and whether it happens every time.','Choose the closest topic above for specific steps, or send this directly to INTA.'],'Your description gives us something concrete to reproduce.'),step('changes','Tell us what changed',['Mention recent updates, new hardware or a changed router or account.','Tell us whether the same task works on another device.','If you are unsure, say so; no technical vocabulary is needed.'],'INTA can focus on the likely starting point.')];
  }
  base.sources=sourceLinks([...new Set(base.steps.flatMap(s=>s.sources))]);
  base.key=[c.category,c.os,c.browser,c.popup,c.model,c.connection,base.printer?.manufacturers.map(m=>m.id).join(',')||''].join('|');
  return base;
}
export function createHelpState(input={}){const context=normalizeHelpContext(input);return {context,guide:buildHelpGuide(context),index:0,outcomes:{},resolved:false};}
export function updateHelpState(state,patch={}){
  if(state.guide.printer&&typeof patch.issue==='string'&&patch.issue!==state.context.issue
    &&(!patch.category||patch.category==='printer')&&!Object.hasOwn(patch,'model')
    &&printerDraftConflict(state.context,patch.issue))return createHelpState({category:'printer',...patch});
  const context=normalizeHelpContext({...state.context,...patch});
  // A category change starts a clean case, retaining only the issue and device context.
  if(context.category!==state.context.category){context.model='';context.part='';context.popup='unknown';context.connection='unknown';context.app='';}
  const guide=buildHelpGuide(context),changed=guide.key!==state.guide.key;
  return {context,guide,index:changed?0:Math.min(state.index,guide.steps.length-1),outcomes:changed?{}:{...state.outcomes},resolved:changed?false:state.resolved};
}
export function recordHelpOutcome(state,outcome){
  if(!['done','still','skip','solved'].includes(outcome))return state;
  const current=state.guide.steps[state.index];if(!current)return state;
  const outcomes={...state.outcomes,[current.id]:{title:current.title,outcome}};
  return {...state,outcomes,resolved:outcome==='solved',index:outcome==='solved'?state.index:Math.min(state.index+1,state.guide.steps.length-1)};
}
export function helpRequestContext(state,intent='message'){
  const attemptedSteps=Object.values(state.outcomes).map(x=>({...x}));
  const status={done:'completed',still:'tried; issue remains',skip:'not tried',solved:'reported resolved'};
  const c=state.context;
  const summary=[c.issue||`Help with ${state.guide.title}`,c.part?`Selected part: ${c.part}`:'',c.model?`Model: ${c.model}`:'',c.os!=='unknown'?`Device: ${osLabel(c)}`:'',c.browser!=='unknown'?`Browser: ${HELP_BROWSERS.find(b=>b.id===c.browser)?.label}`:'',c.connection!=='unknown'?`Connection: ${c.connection}`:'',c.app?`App: ${c.app}`:'',c.buildSummary?`Virtual build notes (not detected hardware): ${c.buildSummary}`:'',attemptedSteps.length?'Checks:\n'+attemptedSteps.map(x=>`• ${x.title}: ${status[x.outcome]}`).join('\n'):''].filter(Boolean).join('\n');
  return {...c,service:state.guide.service,intent:intent==='schedule'?'schedule':'message',attemptedSteps,resolved:state.resolved,summary};
}
/** A visitor can contact INTA before pressing Find my next step again. */
export function helpDraftRequest(state,draft,intent='message'){
  const issue=clean(draft);
  if(issue===state.context.issue)return helpRequestContext(state,intent);
  const inferred=normalizeHelpContext({issue}),prior=state.context;
  const category=inferred.category==='other'?prior.category:inferred.category;
  const changedCategory=category!==prior.category;
  if(!changedCategory&&category==='printer'&&printerDraftConflict(prior,issue)){
    return helpRequestContext(createHelpState({issue,category}),intent);
  }
  const ambiguousPrinter=category==='printer'&&printerMention(issue).ambiguous;
  const model=changedCategory||ambiguousPrinter?inferred.model:inferred.model||prior.model;
  const os=inferred.os==='unknown'?prior.os:inferred.os;
  const browser=inferred.browser==='unknown'?prior.browser:inferred.browser;
  const changed=changedCategory||model!==prior.model||os!==prior.os||browser!==prior.browser;
  const context=normalizeHelpContext({...prior,...(changedCategory?{part:'',connection:'unknown',app:'',buildSummary:'',popup:inferred.popup}:{}),issue,category,model,os,browser});
  return helpRequestContext(changed?createHelpState(context):{...state,context},intent);
}

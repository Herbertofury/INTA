/** Source-checked, browser-local help. No device probing or generated download URLs. */
export const HELP_REVIEWED = '2026-11-30';
export const HELP_CATEGORIES = Object.freeze([
  {id:'popup', label:'Pop-ups & fake warnings', service:'malware'},
  {id:'printer', label:'Printer & scanner', service:'printer'},
  {id:'wifi', label:'Wi-Fi & internet', service:'wifi'},
  {id:'email', label:'Email', service:'email'},
  {id:'performance', label:'Slow PC & software', service:'windows'},
  {id:'memory', label:'Memory / RAM', service:'hardware'},
  {id:'storage', label:'Files & storage', service:'data-recovery'},
  {id:'display', label:'Monitor & graphics', service:'hardware'},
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
const MS_FILESYSTEM_LIMITS='https://learn.microsoft.com/en-us/windows/win32/fileio/filesystem-functionality-comparison/';
export const SOURCES = Object.freeze({
  windowsAppControl:{label:'Microsoft: Windows app and browser protection',url:'https://support.microsoft.com/en-us/windows/security/windows-security/app-browser-control-in-the-windows-security-app'},
  windowsProtectionHistory:{label:'Microsoft: Windows Security Protection History',url:'https://support.microsoft.com/en-us/windows/security/windows-security/protection-history-in-the-windows-security-app'},
  chromeCertificate:{label:'Google: Chrome connection and certificate errors',url:'https://support.google.com/chrome/answer/95669'},
  firefoxCertificate:{label:'Mozilla: time-related errors on secure websites',url:'https://support.mozilla.org/en-US/kb/troubleshoot-time-errors-secure-websites'},
  temporaryProfile:{label:'Microsoft: Windows temporary profile sign-in',url:'https://support.microsoft.com/en-us/windows/security/identity-signin/we-can-t-sign-in-to-your-account-error-message'},
  fileSizeLimits:{label:'Microsoft: file-size limits by drive format',url:MS_FILESYSTEM_LIMITS},
  macDiskFormats:{label:'Apple: disk formats for Mac and Windows',url:'https://support.apple.com/guide/disk-utility/file-system-formats-dsku19ed921c/mac'},
  filePathLengths:{label:'Microsoft: file path limits in Windows, Office and OneDrive',url:'https://support.microsoft.com/en-us/onedrive/what-are-file-path-length-limits'},
  iphoneHotspot:{label:'Apple: Personal Hotspot troubleshooting',url:'https://support.apple.com/en-us/119837'},
  usbCDisplay:{label:'Microsoft: USB-C display connection troubleshooting',url:'https://support.microsoft.com/en-gb/windows/hardware/usb/fix-usb-c-problems-in-windows'},
  chromeNotifications:{label:'Chrome notification settings',url:'https://support.google.com/chrome/answer/3220216'},
  chromeAndroid:{label:'Chrome for Android notification settings',url:'https://support.google.com/chrome/answer/3220216?co=GENIE.Platform%3DAndroid&hl=en'},
  androidNotifications:{label:'Android app notification controls',url:'https://support.google.com/android/answer/9079661'},
  chromeDownloadSafety:{label:'Google Chrome download safety warnings',url:'https://support.google.com/chrome/answer/6261569'},
  edgeDownloadSafety:{label:'Microsoft Edge SmartScreen download warnings',url:'https://support.microsoft.com/en-gb/edge/how-can-smartscreen-help-protect-me-in-microsoft-edge'},
  chromeCookies:{label:'Google Chrome site cookie controls',url:'https://support.google.com/chrome/answer/95647'},
  edgeCookies:{label:'Microsoft Edge site cookie controls',url:'https://support.microsoft.com/en-us/edge/manage-cookies-in-microsoft-edge-view-allow-block-delete-and-use'},
  outlookOffline:{label:'Microsoft Outlook for Windows offline and connection options',url:'https://support.microsoft.com/en-us/outlook/getstarted/how-to-work-offline-in-outlook-for-windows'},
  displayResolution:{label:'Microsoft Windows display resolution settings',url:'https://support.microsoft.com/en-us/windows/hardware/display-graphics/change-your-screen-resolution-and-layout-in-windows'},
  displayRefresh:{label:'Microsoft Windows display refresh rate settings',url:'https://support.microsoft.com/en-gb/windows/hardware/display-graphics/change-the-refresh-rate-on-your-monitor-in-windows'},
  lowResolutionVideo:{label:'Microsoft Windows Startup Settings and low-resolution video',url:'https://support.microsoft.com/en-us/windows/experience/startup-boot/windows-startup-settings'},
  hpPaperMismatch:{label:'HP paper-size and source settings',url:'https://support.hp.com/in-en/document/ish_2041502-1777828-16'},
  brotherPaperMismatch:{label:'Brother paper-size example: MFC-J5855DW',url:'https://support.brother.com/g/b/faqend.aspx?c=us&faqid=faq00002481_035&lang=en&prod=mfcj5855dw_us_as'},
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
  printerWindows:{label:'Microsoft printer connection and printing help',url:'https://support.microsoft.com/en-us/windows/hardware/printer/fix-printer-connection-and-printing-problems-in-windows'},
  printerSpooler:{label:'Microsoft Print Spooler error reference',url:'https://support.microsoft.com/en-us/windows/hardware/printer/fix-print-spooler-service-not-running-errors-in-windows'},
  printerQueue:{label:'Microsoft stuck print queue guide',url:'https://support.microsoft.com/en-us/windows/hardware/printer/fix-print-job-stuck-in-queue-errors-in-windows'},
  printerMac:{label:'Apple printing troubleshooting',url:'https://support.apple.com/en-euro/guide/mac-help/mh14002/mac'},
  appAudio:{label:'Microsoft troubleshooting for sound in one app',url:'https://support.microsoft.com/en-us/windows/hardware/audio/fix-app-audio-not-working-while-system-sounds-work-in-windows'},
  dnsLookup:{label:'Microsoft DNS name lookup reference',url:'https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/nslookup'},
  oneDrivePending:{label:'Microsoft OneDrive Sync pending guidance',url:'https://support.microsoft.com/en-us/onedrive/onedrive-is-stuck-on-sync-pending'},
  oneDriveProcessing:{label:'Microsoft OneDrive Processing changes guidance',url:'https://support.microsoft.com/en-us/onedrive/troubleshoot-onedrive-sync-issues-stuck-on-processing-changes'},
  wifi:{label:'Microsoft Wi-Fi troubleshooting',url:'https://support.microsoft.com/en-us/windows/experience/connectivity-networking/fix-wi-fi-connection-issues-in-windows'},
  windowsDefaults:{label:'Microsoft: Change default apps in Windows',url:'https://support.microsoft.com/en-us/windows/apps/change-default-apps-in-windows'},
  outlookTeamsBrowser:{label:'Microsoft: Change link handling in Outlook and Teams',url:'https://support.microsoft.com/en-us/outlook/web-links-from-outlook-emails-and-teams-chats-open-in-microsoft-edge'},
  windowsSnipping:{label:'Microsoft: Capture and save screenshots with Snipping Tool',url:'https://support.microsoft.com/en-us/windows/apps/use-snipping-tool-to-capture-screenshots'},
  windowsScreenshotKeys:{label:'Microsoft: Windows screenshot keyboard shortcuts',url:'https://support.microsoft.com/en-us/accessibility/windows/keyboard-shortcuts-in-windows'},
  outlook:{label:'Microsoft Outlook send and receive help',url:'https://support.microsoft.com/en-us/outlook/i-can-t-send-or-receive-messages-in-outlook'},
  outlookCalendarZone:{label:'Microsoft: manage time zones in Outlook Calendar',url:'https://support.microsoft.com/en-us/outlook/getstarted/manage-time-zone-settings-in-outlook'},
  windowsSmartCharging:{label:'Microsoft: Use Smart charging in Windows',url:'https://support.microsoft.com/en-us/windows/experience/power-battery/use-smart-charging-in-windows'},
  windowsSlowCharging:{label:'Microsoft: Slow charging while plugged in',url:'https://support.microsoft.com/en-us/windows/experience/power-battery/pc-is-charging-slowly-or-discharging-while-it-s-plugged-in'},
  outlookPersonalStorage:{label:'Outlook.com mailbox and Microsoft cloud limits',url:'https://support.microsoft.com/en-us/outlook/storage-limits-in-outlook-com'},
  outlookWorkStorage:{label:'Microsoft work or school mailbox limits',url:'https://support.microsoft.com/en-us/outlook/mailbox-storage-limits-in-outlook'},
  outlookWeb:{label:'Outlook.com send and receive help',url:'https://support.microsoft.com/en-gb/outlook/can-t-send-or-receive-email-in-outlook-com'},
  excelCsvText:{label:'Microsoft: keep leading zeros and long IDs as text',url:'https://support.microsoft.com/en-us/excel/keeping-leading-zeros-and-large-numbers'},
  windowsUpdatePolicy:{label:'Microsoft: how administrators manage Windows Update',url:'https://learn.microsoft.com/en-us/windows/security/cloud-services/windows-update-client-policies'},
  performance:{label:'Microsoft PC performance guide',url:'https://support.microsoft.com/en-us/windows/experience/performance-optimization/tips-to-improve-pc-performance-in-windows'},
  windowsTextSize:{label:'Microsoft: change text size in Windows',url:'https://support.microsoft.com/en-us/windows/experience/change-the-size-of-text-in-windows'},
  windowsDisplayScale:{label:'Microsoft: change Windows display scale and resolution',url:'https://support.microsoft.com/en-au/windows/hardware/display-graphics/change-your-screen-resolution-and-layout-in-windows'},
  display:{label:'Microsoft blank-screen troubleshooting',url:'https://support.microsoft.com/en-us/windows/hardware/display-graphics/troubleshooting-blank-screens-in-windows'},
  officeActivation:{label:'Microsoft: Unlicensed Product and Office activation errors',url:'https://support.microsoft.com/en-us/microsoft-365-activation-licensing/office-install/unlicensed-product-and-activation-errors-in-office'},
  googleDriveSync:{label:'Google: Fix problems in Drive for desktop',url:'https://support.google.com/drive/answer/2565956'},
  windowsZip:{label:'Microsoft: zip and unzip files in Windows',url:'https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/zip-and-unzip-files'},
  windowsEject:{label:'Microsoft: safely remove hardware in Windows',url:'https://support.microsoft.com/en-us/windows/hardware/safely-remove-hardware-in-windows'},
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
  try {const u=new URL(url);if([MS_FILESYSTEM_LIMITS,SOURCES.dnsLookup.url,SOURCES.windowsUpdatePolicy.url].includes(u.href))return u.href;return u.protocol==='https:'&&!u.username&&!u.password&&['support.google.com','support.microsoft.com','support.mozilla.org','support.apple.com','support.brave.app','help.opera.com','help.vivaldi.com','www.malwarebytes.com','help.malwarebytes.com','www.bitdefender.com','support.hp.com','support.brother.com','epson.com','support.epson.com','www.usa.canon.com','www.seagate.com','www.intel.com'].includes(u.hostname)?u.href:null;}catch{return null;}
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
function officeActivationIssue(value){
  const text=clean(value).toLowerCase();
  return /\b(?:microsoft 365|office|excel|word|powerpoint|outlook|onenote)\b/u.test(text)
    && /\b(?:unlicensed product|product activation failed|activation error|(?:can.t|cannot|won.t) activate|(?:couldn.t|cannot) find any office products)\b/u.test(text)
    && !/\b(?:pop.?up|browser warning|phishing|scam)\b/u.test(text);
}
function googleDriveSyncIssue(value){
  const text=clean(value).toLowerCase();
  if(!/\b(?:google drive|drive for desktop)\b/u.test(text)||/\b(?:onedrive|dropbox|icloud)\b/u.test(text))return false;
  if(/\b(?:drive|disk).{0,18}\b(?:click\w*|grind\w*)\b/u.test(text))return false;
  if(!/\b(?:desktop|computer|local|windows|mac|file explorer|finder)\b/u.test(text)
    && /\b(?:browser|website|chrome|safari|drive\.google\.com)\b/u.test(text))return false;
  return /\b(?:sync\w*|lost (?:&|and) found|can.t upload|cannot upload)\b/u.test(text);
}
function zipExtractIssue(value){
  const text=clean(value).toLowerCase();
  if(/\b(?:zip code|postal code|blocked attachment|blocks? (?:a |the )?zip attachment|can.t download|cannot download|not downloaded|missing files|lost files|deleted files|recover files|drive (?:clicking|clicks|grinding))\b/u.test(text))return false;
  return /\b(?:unzip|extract all)\b/u.test(text)
    || (/\b(?:zip(?:ped)? (?:file|archive|folder)|compressed folder)\b|\.zip\b/u.test(text)
      && /\b(?:extract\w*|unpack\w*|invalid|corrupt\w*|can.t open|cannot open|won.t open|password)\b/u.test(text));
}
function usbEjectIssue(issue){
  const text=clean(issue).toLowerCase();
  if(/\b(?:format\w*|initializ\w*|not recognized|not detected|disappeared|(?:missing|lost|deleted) (?:files?|photos?|documents?|data)|(?:files?|photos?|documents?|data) (?:are |were )?(?:missing|lost|deleted)|printer|dvd|recover\w*|clicking|clicks|grind\w*|ransom\w*)\b/u.test(text))return false;
  return /\bsafely remove hardware\b/u.test(text)
    || (/\b(?:usb (?:flash |hard )?drive|(?:flash|thumb) drive|usb stick|external (?:hard drive|drive|ssd|disk))\b/u.test(text)
      && /\b(?:eject|safely remove|currently in use)\b/u.test(text));
}
function excelConvertedCsv(issue){
  return /\bexcel\b/iu.test(issue)&&/\bcsv\b/iu.test(issue)&&
    /\b(?:leading (?:zeros|zeroes)|scientific notation|15[ -]+digits?|long (?:ids|identifiers)|rounded (?:ids|identifiers))\b/iu.test(issue);
}
function displaySizeMode(issue){
  const s=issue.toLowerCase();
  if(/\b(?:no signal|black screen|blank screen|hdr|washed out|magnifier|zoom|single app|one app|chrome|firefox|safari|browser|website|outlook|excel|word|pdf|usb-c|display connection)\b/u.test(s))return '';
  if(/\b(?:display scal(?:e|ing)|dpi scaling|screen scaling)\b|\b(?:everything|icons and apps|apps and icons|desktop icons) (?:is |are |looks? )?(?:too (?:small|large|big)|tiny|huge)\b/u.test(s))return 'scale';
  if(/\b(?:text|font|letters) (?:size )?(?:is |are |looks? )?(?:too (?:small|large|big)|tiny|huge)\b|\b(?:increase|decrease|change) (?:windows )?text size\b/u.test(s))return 'text';
  return '';
}
function displaySizeRoute(c){
  return c.category==='display'&&(isWindows(c)||c.os==='unknown')?displaySizeMode(c.issue):'';
}
function oneAppAudioIssue(text){
  if(/\b(?:mic|microphone|no output device|no audio output device|no sound anywhere|all apps (?:are )?(?:silent|muted))\b/iu.test(text))return false;
  const silent=/\b(?:no (?:sound|audio)|cannot hear|can[’']?t hear|silent|muted|(?:audio|sound) (?:isn[’']t working|doesn[’']t work|not working|stopped))\b/iu;
  const one=/\b(?:only (?:in )?(?:one|this|that) app|(?:one|this|that) app (?:alone|has no (?:sound|audio)|is (?:silent|muted))|(?:other apps|system sounds|sound elsewhere|audio elsewhere)(?:\s+(?:still|do|can|are|is|all))*\s+(?:works?|working|plays?|playing|fine))\b/iu;
  return silent.test(text)&&one.test(text);
}
function appAudioVariant(c){
  return c.category==='performance'&&(isWindows(c)||c.os==='unknown')&&oneAppAudioIssue(c.issue)?'one-app-audio':'';
}

function hasDnsLookupError(text){
  return /\b(?:dns_probe_finished_nxdomain|err_name_not_resolved|dns lookup failed|dns server\s+(?:(?:is\s+)?not|isn[’']t)\s+responding)\b/iu.test(text);
}
function dnsGuideVariant(c){
  return c.category==='wifi'&&hasDnsLookupError(c.issue)?'dns-name-lookup':'';
}

function appBlockWarning(issue){
  if(/\b(?:scam|fake|remote (?:access|control)|tech support|browser (?:tab|pop.up)|ran (?:it|the installer)|installed (?:it|anyway)|malware|trojan|virus|ransom\w*)\b/iu.test(issue))return '';
  if(/\bsmart app control\b/iu.test(issue)&&/\b(?:block\w*|warn\w*|prevent\w*)\b/iu.test(issue))return 'smart-app-control';
  if(/\bwindows protected your pc\b/iu.test(issue)||/\bsmartscreen\b/iu.test(issue)&&/\b(?:block\w*|unrecognized|prevent\w*)\b/iu.test(issue))return 'smartscreen';
  return '';
}
const appBlockRoute=c=>['malware','popup'].includes(c.category)&&c.popup!=='remote'&&['unknown','windows10','windows11'].includes(c.os)?appBlockWarning(c.issue):'';
function certificateWarning(issue=''){
  if(/\b(?:scam|fake|tech support|remote access|malware|virus|phishing|smok\w*|burning|liquid|spill)\b/iu.test(issue))return '';
  if(/\b(?:err_cert_date_invalid|sec_error_expired_certificate|mozilla_pkix_error_not_yet_valid_certificate|your (?:computer )?clock is (?:ahead|behind|wrong))\b/iu.test(issue))return 'certificate-date';
  return /\b(?:your connection (?:is not|isn['’]t) private|certificate (?:error|warning)|err_cert_authority_invalid|err_cert_common_name_invalid|sec_error_unknown_issuer)\b/iu.test(issue)?'certificate-trust':'';
}
const certificateRoute=c=>c.category==='popup'&&!['remote','downloaded'].includes(c.popup)?certificateWarning(c.issue):'';
function browserLinkRoute(issue){
  if(/\b(?:macos|macbook|mac|ios|iphone|ipad|android|chromebook|chromeos|linux|ubuntu|phishing|scam|suspicious|popup|pop-up|redirects?|pdf|mailto|spreadsheet)\b|\b(?:file|document|sharepoint|onedrive)\s+links?\b|\b(?:won.t|doesn.t|cannot|can.t|not)\s+open\b/iu.test(issue))return '';
  const webLink=/\b(?:hyperlinks?|web links?|website links?|links?)\b/iu.test(issue);
  const mismatch=/\b(?:wrong browser|different browser|default browser|keeps? opening in|always opens? in)\b|\bopens?(?: (?:web )?(?:hyper)?links?)? in .{1,40}?\b(?:instead|not)\b/iu.test(issue);
  if(!webLink||!mismatch)return '';
  if(/\boutlook\b/iu.test(issue)){
    if(/\b(?:outlook\.com|outlook on the web|outlook web|webmail)\b/iu.test(issue))return '';
    if(/\bclassic outlook\b/iu.test(issue))return 'classic-outlook';
    if(/\bnew outlook\b/iu.test(issue))return 'new-outlook';
    return 'outlook';
  }
  if(/\b(?:microsoft )?teams\b/iu.test(issue))return 'teams';
  return 'windows';
}
const defaultLinkRoute=c=>['unknown','windows10','windows11'].includes(c.os)&&['email','performance','other'].includes(c.category)?browserLinkRoute(c.issue):'';
const screenshotSubject=/\b(?:screenshots?|screen shots?|screen snip\w*|snipping tool|print\s?screen|prt\s?sc\w*)\b|\b(?:win(?:dows)?|windows logo key)\s*\+\s*shift\s*\+\s*s\b/iu;
const screenshotWindows=/\b(?:windows|win\s*(?:10|11)|snipping tool|print\s?screen|prt\s?sc\w*)\b|\bwin\s*\+\s*shift\s*\+\s*s\b/iu;
const deletedScreenshot=/\bdeleted\s+(?:(?:my|the|a|some|saved)\s+){0,3}(?:screenshots?|screen shots?)\b|\b(?:screenshots?|screen shots?)\s+(?:(?:was|were|got|are)\s+)?deleted\b/iu;
function screenshotRoute(c){
  const s=c.issue;
  if(!['display','performance','storage','other'].includes(c.category)||!['unknown','windows10','windows11'].includes(c.os))return '';
  if(!screenshotSubject.test(s)||c.os==='unknown'&&!screenshotWindows.test(s))return '';
  if(/\b(?:deleted?|erased?|recycle bin|formatted?|ransom\w*|black screen|screen recording|recording|battery|printing|printer|ios|iphone|ipad|macos|macbook|android|chromeos|chromebook|linux|ubuntu)\b/iu.test(s))return '';
  if(/\b(?:not opening|won.t open|doesn.t open|not launching|shortcut .{0,16}(?:not work\w*|doesn.t work)|nothing happens|not working|doesn.t work|does not work|stopped working|unable to capture|can.t (?:take|capture)|cannot (?:take|capture))\b/iu.test(s))return 'capture';
  if(/\b(?:not sav\w+|aren.t sav\w+|isn.t sav\w+|won.t save|doesn.t save|didn.t save|can.t find|cannot find|where|missing|lost|clipboard|not showing|save location)\b/iu.test(s))return 'save';
  return '';
}
function temporaryWindowsProfile(issue){
  if(/\b(?:clicking|grinding|ransom\w*|malware|scam|phishing|fake|browser|smok\w*|spark\w*|burning|liquid|spill)\b/iu.test(issue))return false;
  return /\b(?:signed|logged) (?:in|on) (?:with|to) (?:a )?temporary profile\b/iu.test(issue)||
    /\bwindows\b/iu.test(issue)&&/\b(?:temporary (?:user )?profile|(?:we|windows) (?:can['’]t|cannot) sign in ?to your account)\b/iu.test(issue);
}
const temporaryProfileRoute=c=>c.category==='storage'&&['windows11','windows10','unknown'].includes(c.os)&&temporaryWindowsProfile(c.issue);
function driveFileSizeIssue(issue){
  if(/\b(?:click\w*|grind\w*|ransom\w*|encrypt\w*|deleted|lost|scam|malware|format the disk|format the drive|write.protected)\b/iu.test(issue))return false;
  return /\btoo large for (?:the )?destination file system\b/iu.test(issue)||
    /\b(?:fat32|usb (?:flash )?(?:drive|stick)|thumb drive|flash drive|external (?:drive|disk))\b/iu.test(issue)&&
    /\b(?:file (?:is )?too (?:large|big)|(?:large|big) file)\b/iu.test(issue);
}
const driveFileSizeRoute=c=>c.category==='storage'&&driveFileSizeIssue(c.issue);
function longFilePath(issue){
  if(/\b(?:lost|deleted|grinding|clicking|ransom\w*|smok\w*|burning|liquid|spill|scam|phishing|malware)\b|\bmissing files\b/iu.test(issue))return '';
  if(!/\b(?:destination path too long|file path (?:is )?too long|file ?name (?:is )?too long|path (?:is )?too long)\b/iu.test(issue))return '';
  if(/\b(?:website|url|browser|link)\b/iu.test(issue)&&!/\b(?:file|folder|onedrive|sharepoint|extract)\b/iu.test(issue))return '';
  return /\b(?:onedrive|sharepoint|sync(?:ing)?)\b/iu.test(issue)?'cloud-file-path':'local-file-path';
}
const filePathRoute=c=>c.category==='storage'?longFilePath(c.issue):'';
function appleHotspotMode(issue=''){
  if(!/\bhot[ -]?spot\b/iu.test(issue)||!/\b(?:iphone|ipad|personal hot[ -]?spot)\b/iu.test(issue)||
    /\b(?:malware|scam|phishing|android|pixel|galaxy|hotel|public|windows mobile hotspot)\b/iu.test(issue))return '';
  if(/\b(?:no internet|without internet|no data|no connection to (?:the )?internet|nothing loads|internet (?:does not|doesn.t|won.t) work)\b/iu.test(issue))return 'apple-hotspot-data';
  if(/\b(?:option|setting|menu)\b/iu.test(issue)&&/\b(?:missing|no|gone|can.t find|not (?:shown|listed|there))\b/iu.test(issue))return 'apple-hotspot-plan';
  return 'apple-hotspot-join';
}
const hotspotRoute=c=>c.category==='wifi'?appleHotspotMode(c.issue):'';
const usbCDisplayWarning=issue=>/\bdisplay connection (?:might|may) be limited\b/iu.test(issue)
  && !/\b(?:smok\w*|sparks?|scam|malware|phishing|burn\w*|liquid|spill)\b/iu.test(issue);
const usbCDisplayRoute=c=>c.category==='display'&&['windows11','windows10','unknown'].includes(c.os)&&usbCDisplayWarning(c.issue);
function hasOneDrivePendingStatus(text){
  return /\bonedrive\b/iu.test(text)&&/\b(?:sync pending|processing changes)\b/iu.test(text);
}
function oneDrivePendingVariant(c){
  const recovery=/\b(?:deleted|lost|missing|ransomware|ransom|grinding|clicking)\b/iu.test(c.issue);
  return c.category==='storage'&&!recovery&&(isWindows(c)||c.os==='unknown')&&hasOneDrivePendingStatus(c.issue)?'onedrive-pending':'';
}

// The Outlook desktop app can open personal, work and third-party mailboxes.
function mailQuota(issue){
  const s=issue.toLowerCase().replaceAll('’',"'");
  const cloud=/\bmicrosoft unified storage (?:is )?full\b/u.test(s);
  const quota=/\bmailbox (?:is )?full\b|\bmailbox(?: storage)? quota (?:is |was )?(?:exceeded|reached)\b|\bmailbox.{0,22}over quota\b/u.test(s);
  if(!cloud&&!quota)return '';
  if(/\brecipient\b|\b(?:their|destination) mailbox\b/u.test(s))return 'recipient';
  if(cloud)return 'cloud';
  if(/\bwork (?:outlook|mailbox|account|email)\b|\bschool (?:outlook|mailbox|account|email)\b|\bexchange online\b/u.test(s))return 'work';
  if(/\boutlook\.com\b|\bhotmail\b/u.test(s))return 'personal';
  return 'provider';
}
function quotaHelp(base,kind){
  const recipient=kind==='recipient', cloud=kind==='cloud';
  const source=kind==='work'?'outlookWorkStorage':cloud||kind==='personal'?'outlookPersonalStorage':null;
  const links=source?[source]:[];
  base.questions=['os','app'];
  base.title=recipient?'Check whose mailbox is full.':cloud?'Check your Microsoft cloud storage.':'Check the affected mailbox’s storage.';
  base.firstActions=[recipient?'Read the delivery error and confirm it names the recipient.':'Open your provider’s official webmail from a trusted bookmark and choose the affected account.','Note the exact warning without including email addresses or private message text.','Keep your messages and account settings unchanged while you verify the limit.'];
  const account=cloud||kind==='personal'
    ?['For personal Outlook.com, open Settings → Account → Storage to check email storage. Check Microsoft cloud usage separately using the official guide below.','Either limit can stop Outlook.com mail. Moving a file to OneDrive is not a fix for a full Microsoft cloud quota.']
    :kind==='work'
      ?['Use the work or school webmail for the affected mailbox or ask your IT admin to check the quota.','For a shared mailbox, give IT its name through your approved support channel; don’t remove messages or change retention yourself.']
      :['Look for storage or quota in the affected provider’s webmail. Do not assume that the app name tells you which provider holds the mail.','A full computer disk and a full mailbox are different. Freeing local disk space does not change a provider quota.'];
  base.steps=recipient?[
    step('mail-quota-recipient','Confirm the delivery error names the recipient',[base.firstActions[0],'If it does, ask the recipient through another known channel to check their mailbox, then resend once they confirm it works. Save your original message.','If it names your account instead, edit the issue above to describe your own mailbox.'],'You know which mailbox needs attention; no local account changes are needed.'),
  ]:[
    step(cloud?'mail-quota-cloud':'mail-quota-account',cloud?'Check the cloud and mailbox limits separately':'Check the affected mailbox limit',[base.firstActions[0],...account],'You can identify which meter is over its limit, or who can check it.',links),
    step('mail-quota-protect','Keep important mail before making changes',['Review what uses the space without deleting anything. If your organization manages the mailbox, ask IT about approved retention and cleanup.','Before any removal, verify a separate readable copy of important mail and attachments. Leave the account profile and local drafts in place.'],'Important mail stays recoverable while you choose the next step.',links),
    step('mail-quota-delivery','Verify delivery after space is available',['Once the affected quota is below the limit, send a short test to an address you control and confirm a reply can arrive.','Ask senders to resend messages that bounced while the mailbox was full; do not assume those messages will arrive automatically.'],'A new message can go out and a reply can arrive.',links),
  ];
  base.tools=source?[SOURCES[source]]:[];
}
function monitorRangeWarning(issue){
  return /\b(?:input signal out of range|display mode not supported)\b/iu.test(issue)
    || /\b(?:monitor|display|screen)\b/iu.test(issue)
      && /\b(?:out of range|input not supported|unsupported signal)\b/iu.test(issue);
}
function printerPaperMismatch(issue){
  return !/\b(?:jam\w*|offline|not connected|won.t connect|out of paper)\b/iu.test(issue)
    && (/\bpaper(?: size)? mismatch\b/iu.test(issue)||/\bwrong paper size\b/iu.test(issue)&&/\b(?:print\w*|tray)\b/iu.test(issue)
      || /\b(?:print\w*|tray)\b/iu.test(issue)&&/\b(?:load|insert|expects?|asks? for|asks? me to load)\s+(?:a4|letter|legal)\b/iu.test(issue)&&/\b(?:loaded|already|even though|instead)\b/iu.test(issue));
}
export function inferCategory(text='',part=''){
  const s=`${clean(text)} ${clean(part)}`.toLowerCase();
  if(/smok(?:e|ing)|spark|burning|swollen|liquid|spill/u.test(s))return 'power';
  if(deletedScreenshot.test(s))return 'storage';
  if(/(?:lost|missing|deleted|recover).{0,18}(?:file|photo|document)|(?:drive|disk).{0,18}(?:click|grind)|ransom|encrypted.{0,12}files/u.test(s))return 'storage';
  if(certificateWarning(s))return 'popup';
  if(appBlockWarning(s)||browserDownloadWarning({issue:s,category:'other',browser:'unknown'}))return 'malware';
  if(temporaryWindowsProfile(s))return 'storage';
  if(usbCDisplayWarning(s))return 'display';
  if(/pop.?up|notif|scam|fake (?:virus|warning)|browser.{0,12}(?:spam|warning)/u.test(s))return 'popup';
  if(/malware|virus|hijack|trojan|spyware/u.test(s))return 'malware';
  if(screenshotRoute({issue:s,category:'other',os:'unknown'}))return 'performance';
  if(driveFileSizeIssue(s))return 'storage';
  if(longFilePath(s))return 'storage';
  if(appleHotspotMode(s))return 'wifi';
  if(printerPaperMismatch(s)||hasPrintSpoolerError(s)||/\b(?:print\w*|scanner|ink|toner|officejet|envy\s*\d|pixma|ecotank|hl.?l\d|mfc.?l\d|et.?\d{4})/u.test(s)||identifyPrinter(s)||printerMention(s).model)return 'printer';
  if(hasOneDrivePendingStatus(s)||usbEjectIssue(s)||googleDriveSyncIssue(s)||zipExtractIssue(s))return 'storage';
  if(officeActivationIssue(s)||excelConvertedCsv(s)||oneAppAudioIssue(s))return 'performance';
  if(hasDnsLookupError(s)||/wi.?fi|router|internet|network|ethernet/u.test(s))return 'wifi';
  const linkRoute=browserLinkRoute(s);
  if(linkRoute)return linkRoute.includes('outlook')?'email':'performance';
  if(websiteSignInLoop({issue:s,category:'other'})&&!mailQuota(s))return 'performance';
  if(mailQuota(s)||/e.?mail|outlook|gmail|inbox|outbox/u.test(s))return 'email';
  if(/\bram\b|memory|dimm/u.test(s))return 'memory';
  if(monitorRangeWarning(s)||displaySizeMode(s)||/monitor|display|screen|graphics|\bgpu\b/u.test(s))return 'display';
  if(windowsChargeRoute({category:'power',os:'unknown',issue:s}))return 'power';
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
  if(/smok(?:e|ing)|spark|burning|swollen|liquid|spill/u.test(raw))category='power';
  else if(deletedScreenshot.test(raw))category='storage';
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
function outlookCalendarZone(c){
  return c.category==='email'&&/\boutlook\b/iu.test(c.issue)&&
    /\b(?:calendar|meeting|invites?|invitation|appointment)\b/iu.test(c.issue)&&
    /\b(?:time[ -]?zone|wrong (?:start )?(?:time|hour)|(?:one|an|two|1|2) hours? (?:off|early|late)|daylight saving)\b/iu.test(c.issue);
}
function managedWindowsUpdate(c){
  return c.category==='performance'&&(c.os==='unknown'||isWindows(c))&&
    /\bwindows(?:\s+(?:10|11))?\s+update\b/iu.test(c.issue)&&
    /\bmanaged by (?:your|the|an) organi[sz]ation\b/iu.test(c.issue);
}
function malwareSteps(c){
  const scan=isWindows(c)?step('scan','Check with your installed security app',['Open Windows Security from Start, then Virus & threat protection.','Check protection updates, then choose Scan options → Full scan. If another security product manages protection, use its own scan instead.','Review the completed result and quarantine recommendations. Record the detection name for INTA.'],'A completed scan gives you an actual security result. A pop-up’s claim is not that result.',['defender']):step('scan','Use the security guidance for your device',[c.os==='macos'?'Update macOS, review unexpected Applications and Safari extensions, and restart after saving your work.':isMobile(c)?'Tell INTA the phone or tablet model and which app was installed. Use its own app store and system update controls; Windows scanners do not run on this device.':'Choose your operating system above so we do not send you Windows-only tools.','If you installed a suspicious app or gave someone access, ask INTA to review the device and keep the exact app name.'],'You have an appropriate next step for the affected device.',['safariPopups','scam']);
  return [scan,step('review','Check whether the original symptom has stopped',['Return to the task that was interrupted without reopening the suspicious link.','Note any new warning, unexpected extension or repeated redirect.','If the problem persists, send INTA the symptoms and completed steps using the buttons below.'],'The unwanted behavior no longer returns during ordinary use, or INTA receives a useful starting point.',['chromeCleanup','scam'])];
}
function hasPrintSpoolerError(issue){
  return /\b(?:print(?:er)?\s+)?spooler(?:\s+service)?\s*(?::\s*)?(?:(?:is|has|keeps)\s+)?(?:not running|stopp(?:ed|ing)|crash(?:ed|ing|es)|fail(?:ed|ing) to start|won[’']t start)\b/iu.test(issue);
}

function printSpoolerVariant(c){
  return c.category==='printer'&&(isWindows(c)||c.os==='unknown')&&hasPrintSpoolerError(c.issue)?'print-spooler-status':'';
}

function windowsChargeRoute(c){
  const s=c.issue;
  if(c.category!=='power'||!['windows10','windows11','unknown'].includes(c.os)||/\b(?:smok\w*|spark\w*|burn\w*|swoll\w*|bulg\w*|liquid|spill|macbook|macos|iphone|ipad|android|chromebook|linux)\b/iu.test(s))return '';
  if(c.os==='unknown'&&!/\b(?:windows|surface|smart charging)\b/iu.test(s))return '';
  if(!/\b(?:battery|plugged in|charg\w*)\b/iu.test(s))return '';
  if(/\b(?:smart charging|charge limit|charging limit|battery limit)\b/iu.test(s)||/\b(?:stops?|holds?|stuck|caps?|limit\w*)\b.{0,16}\b\d{2}\s*%/iu.test(s))return 'limit';
  return /\b(?:not charging|isn.t charging|won.t charge|doesn.t charge|does not charge|slow charg\w*|charging slowly|discharg\w* while plugged in|battery drain\w* while plugged in)\b/iu.test(s)?'input':'';
}
function browserDownloadWarning(c){
  const issue=c.issue.toLowerCase();
  return c.popup!=='remote' && !certificateWarning(issue) && ['other','performance','popup','malware','storage'].includes(c.category)
    && (c.browser!=='unknown'||/\b(?:browser|chrome|edge|firefox|safari|opera|brave|vivaldi|safe browsing|dangerous download blocked)\b/u.test(issue))
    && /\bdownload\w*\b/u.test(issue)
    && /\b(?:block\w*|dangerous|unsafe|suspicious|harmful|unverified|not commonly downloaded)\b/u.test(issue)
    && !/\b(?:certificate|fake|scam|call (?:tech |technical )?support|remote access|windows protected your pc|smart app control|network error|disk (?:is )?full|no space|insufficient (?:permissions|space)|couldn.t save|access denied)\b/u.test(issue);
}
function websiteSignInLoop(c){
  const issue=c.issue.toLowerCase();
  return c.popup!=='remote' && !certificateWarning(issue) && ['other','performance','email'].includes(c.category)
    && /\b(?:website|web ?page|browser|chrome|edge|firefox|safari|opera|brave|vivaldi|my site)\b/u.test(issue)
    && /\b(?:sign[ -]?in|log[ -]?in) loop\b|\b(?:keeps? asking|keeps? redirecting|(?:sends?|takes?|goes?) (?:me )?back|returns? (?:me )?).{0,52}\b(?:sign[ -]?in|log[ -]?in)\b|\b(?:won.t|can.t|doesn.t) stay (?:signed|logged) in\b/u.test(issue)
    && !/\b(?:fake|scam|phishing|suspicious|certificate|not secure|unsafe|compromised|locked|recovery|stolen|windows (?:account|hello)|login screen|sign-in screen)\b/u.test(issue);
}
function outlookOfflineMode(c){
  const issue=c.issue.toLowerCase();
  if(c.category!=='email'||!['windows11','windows10','unknown'].includes(c.os)||!/\boutlook\b/u.test(issue)
    ||(!/\b(?:work(?:ing)? offline|disconnected|trying to connect)\b/u.test(issue)&&!/\bnew outlook\b.{0,32}\boffline\b/u.test(issue))
    ||/\b(?:outlook\.com|outlook (?:for mac|on the web|web)|webmail|browser|macos|iphone|android|fake|scam|phishing|mailbox (?:is )?full|quota|bounce\w*|calendar|time zone)\b/u.test(issue))return '';
  if(/\bnew outlook\b/u.test(issue))return 'new';
  if(/\b(?:disconnected|trying to connect)\b/u.test(issue))return 'disconnected';
  return /\bclassic outlook\b/u.test(issue)&&/\bwork(?:ing)? offline\b/u.test(issue)?'classic':'identify';
}
export function buildHelpGuide(input={}){
  const c=normalizeHelpContext(input),category=HELP_CATEGORIES.find(x=>x.id===c.category);
  const chargeRoute=windowsChargeRoute(c);
  const base={category:c.category,service:category.service,title:category.label,intro:'Let’s narrow it down, one useful step at a time.',firstActions:[],steps:[],tools:[],sources:[],questions:[],escalation:'Send INTA what happened and the steps you tried. Your notes will be included in your request.'};
  const officeLicense=c.category==='performance'&&(isWindows(c)||c.os==='unknown')&&officeActivationIssue(c.issue);
  const usbEject=c.category==='storage'&&(isWindows(c)||c.os==='unknown')&&usbEjectIssue(c.issue);
  const driveSync=c.category==='storage'&&(isWindows(c)||c.os==='macos'||c.os==='unknown')&&googleDriveSyncIssue(c.issue);
  const zipExtract=c.category==='storage'&&(isWindows(c)||c.os==='unknown')&&zipExtractIssue(c.issue);
  const displayRange=c.category==='display'&&['windows10','windows11','unknown'].includes(c.os)&&monitorRangeWarning(c.issue);
  const paperMismatch=c.category==='printer'&&printerPaperMismatch(c.issue);
  let variant='';
  const linkRoute=defaultLinkRoute(c);
  const screenshot=screenshotRoute(c);
  if(browserDownloadWarning(c)){
    variant='browser-download';
    const sources=c.browser==='chrome'?['chromeDownloadSafety']:c.browser==='edge'?['edgeDownloadSafety']:c.browser==='unknown'?['chromeDownloadSafety','edgeDownloadSafety']:[];
    base.service='malware';
    base.title='Check why the browser blocked a download.';
    base.intro='A download warning happens in the browser. It is different from Windows blocking an app when you try to run it, and from a transfer that simply failed.';
    base.questions=['os','browser'];
    base.firstActions=['Keep the file blocked and unopened.','Read the exact message in your browser’s Downloads list.','Check the publisher’s official site independently.'];
    base.steps=[
      step('browser-download-warning','Read the warning in your browser’s Downloads list',[
        'Open Downloads from the browser’s own menu. Do not click a web page’s imitation warning or the blocked file.',
        'Write down the browser name, exact warning and file name. Dangerous, uncommon, and ordinary connection or storage errors are different messages. Uncommon does not prove a file is safe.',
        'Do not override the warning, disable protection, or try another browser to get around the block.',
      ],'You have the actual browser message and the original file remains unopened.',sources),
      step('browser-download-publisher','Check the publisher independently',[
        'If you expected the file, go to the publisher’s official site using an address you already trust. Compare the product, version and platform without opening the blocked file.',
        'For a managed device, ask IT for the approved source. If even the official route is blocked, leave it blocked and ask IT or the publisher to verify it.',
      ],'You have an independently verified, approved route or a reason to stop.',sources),
      step('browser-download-handoff','Report the warning and whether the file ran',[
        'If you already opened or ran the file, stop using it and contact IT or INTA through a trusted route. Tell them when it ran and what changed.',
        'Share the file name, browser, exact warning and publisher domain. Do not attach the executable or forward private download links.',
      ],'Support can distinguish a blocked download from a file that actually ran.'),
    ];
  }else if(appBlockRoute(c)&&!certificateRoute(c)){
    variant=appBlockRoute(c);
    const smart=appBlockRoute(c)==='smart-app-control',sources=['windowsAppControl','windowsProtectionHistory'];
    base.questions=['os'];base.title=smart?'Keep the app blocked and verify the source.':'Check the installer before trying it again.';
    base.intro=smart?'Smart App Control is a Windows 11 protection. A block is a reason to check the app, not evidence that you should turn protection off.':'SmartScreen can warn about an unrecognized download. A reputation warning alone does not prove the file is either safe or malicious.';
    base.firstActions=['Close the warning without running the file.','Record the exact message, app name and any publisher shown.','Check the publisher’s own download page or ask your IT administrator.'];
    base.steps=[
      step('windows-app-block-stop','Leave the file unopened and identify the warning',[
        'Keep the file closed. Do not choose to run it anyway, change protection settings, or download another copy from a link in an unexpected message.',
        'Open Windows Security yourself from Start. Review App & browser control. If there is a related event in Protection History, record the exact wording; not seeing an event does not establish that the file is safe.',
        'If the file already ran or you notice unusual activity afterward, report that separately to INTA or your administrator.',
      ],'You can describe what Windows displayed and whether the app actually ran.',sources),
      step('windows-app-block-publisher','Verify the publisher and installation route',[
        'Find the app independently on the publisher’s official site or Microsoft Store if it is offered there. Compare the app name, publisher and version before considering a replacement.',
        'If you cannot verify the download or the publisher is unexpected, keep the file unopened. If it is a work or school PC, ask your administrator for the approved software source.',
        'If an official copy still shows the warning, ask the publisher or IT to review it. Do not disable protection or allow the original file just to make the warning disappear.',
      ],'You have an approved source to check, or a precise escalation without weakening protection.',sources),
      step('windows-app-block-proof','Proceed only with a verified, approved copy',[
        'If your administrator or the publisher confirms a suitable version, use that approved route. Confirm the normal installer opens without dismissing a security warning.',
        'If the warning remains, keep it blocked and provide the app name, version, publisher and exact message. Do not send the executable or private download links unless IT asks through an approved channel.',
      ],'Only a verified copy runs without an override, or the app stays blocked pending review.',sources),
    ];
    base.tools=sourceLinks(sources).map(source=>({...source,detail:'Official reference. Leave the protection enabled.'}));
    base.escalation='Tell INTA the exact warning, publisher and whether the file ran. For managed Windows devices, use your organization’s approved software process.';
  }else if(certificateRoute(c)){
    variant=certificateRoute(c);
    const date=certificateRoute(c)==='certificate-date',sources=c.browser==='chrome'?['chromeCertificate']:c.browser==='firefox'?['firefoxCertificate']:['chromeCertificate','firefoxCertificate'];
    base.questions=['os','browser'];base.title='Stop at the browser’s certificate warning.';
    base.intro='The browser could not confirm that this connection is secure. That does not prove malware or tell you whether the problem is on your device, the network or the site.';
    base.firstActions=['Do not continue past the warning or enter passwords or payment information.','Write down the exact error code and the site’s domain, not the full private link.','Compare a known safe site from your usual bookmark on a trusted connection.'];
    base.steps=[
      step('certificate-stop','Keep the warning in place',[
        'Close the affected tab if you do not need it. Do not accept a certificate exception or install a certificate offered by the page.',
        'Record just the domain and error code. Always use a saved bookmark or a known official address rather than a link in an unexpected message.',
      ],'No sensitive information has been entered on the blocked connection.',sources),
      step('certificate-scope',date?'Check the date, then compare a trusted site':'Find out whether one site or several are affected',[
        date?'Compare the device’s date, time and time zone with a trusted device. If they are wrong, correct them using the device’s normal automatic settings, or contact IT if they are managed. A correct clock does not prove the site’s certificate is valid.':'On your usual trusted network, open one other familiar HTTPS site using its known address. Do not test by signing in on a page that warns.',
        'If only one site warns and the address is correct, tell that site’s owner through a separate trusted route. If several familiar sites warn, compare on a different trusted device or network and report what changed.',
        'On work or school equipment, or when the problem occurs only on a work network, ask the administrator. Do not disable security software or change certificate trust settings.',
      ],'You know whether the warning follows one site, a device or a network, or have the exact results to report.',sources),
      step('certificate-verify','Only continue after the warning is gone',[
        'Open the intended site again from a trusted bookmark. Confirm the exact domain and that there is no security warning before entering information.',
        'If it still warns, leave the page blocked and share the domain, error code, browser and comparison results with the appropriate support contact.',
      ],'The intended site opens normally without a warning, or you have a safe handoff.',sources),
    ];
    base.tools=sourceLinks(sources).map(source=>({...source,detail:'Official browser reference. Do not bypass the warning.'}));
    base.escalation='Send INTA the public domain, exact error code, browser, device and whether other known sites work. Do not include credentials or a private URL.';
  }else if(linkRoute){
    variant='web-link-'+linkRoute;
    const app=linkRoute!=='windows',teams=linkRoute==='teams';
    const newOutlook='New Outlook: Settings → General → Files and links → Open hyperlinks from Outlook in.';
    const classicOutlook='Classic Outlook: File → Options → Advanced → File and browser preferences → Open hyperlinks from Outlook in.';
    const appPaths=teams?['Teams for Windows: Settings → Files and links → Link open preferences.']:linkRoute==='new-outlook'?[newOutlook]:linkRoute==='classic-outlook'?[classicOutlook]:[newOutlook,classicOutlook];
    const sources=app?['outlookTeamsBrowser','windowsDefaults']:['windowsDefaults'];
    base.title=app?'Find out if the app is choosing the browser.':'Check which browser Windows uses for web links.';
    base.questions=['os'];
    base.firstActions=['Use a known, safe web link for the comparison.','Compare what opens from the original app and from Windows.','Change only the setting that explains the difference.'];
    base.steps=[
      step('web-link-compare','Check whether it happens outside the app',[
        'Use a trusted public web address, not an unexpected message link. Open that address from another trusted desktop app without its own browser preference. If you cannot verify which setting that app uses, check HTTP and HTTPS in Windows Default apps without changing them yet.',
        'Note which browser opens. Compare it with a safe ordinary web link opened from the original app. Do not use a PDF, an Office document, or a mailto link for this comparison.',
      ],'You can tell whether Windows and the original app choose the same browser.',sources),
      step('web-link-setting','Check the setting that controls your link',[
        ...(app?[...appPaths,'If only the app differs, select Default browser if offered. Microsoft notes that the setting can be shared between Outlook and Teams; check both if you use both. If the choice is missing or managed, ask IT.']:[]),
        'If the Windows comparison also opens the wrong browser, go to Settings → Apps → Default apps, select your installed browser, and choose Set default if available. Check the HTTP and HTTPS link types if a web link still opens in a different browser.',
        'Leave unrelated file associations and security settings alone.',
      ],'You changed only the applicable link setting, or identified a managed setting.',sources),
      step('web-link-proof','Repeat the same trusted comparison',[
        'Retest the trusted address from Windows and a safe link from the original app. If either still differs, note which one, the app edition and the browser that opened.',
      ],'The intended browser opens, or you have a reproducible app-by-app comparison for IT.',sources),
    ];
    base.tools=sourceLinks(sources).map(source=>({...source,detail:'Official instructions for web-link settings.'}));
    base.escalation='Send INTA the app edition, which browser opened in each test, and whether the setting was available. Leave out private links.';
  }else if(screenshot){
    variant='screenshot-'+screenshot;
    const missing=screenshot==='save',sources=['windowsSnipping','windowsScreenshotKeys'];
    base.title=missing?'Find where Windows put your screenshot.':'Find out if Windows can still capture an image.';
    base.questions=['os'];
    base.firstActions=missing?[
      'Check the clipboard before taking another screenshot.',
      'Check which capture shortcut you used and its save settings.',
      'Save a copy to a folder you can open and verify it.',
    ]:[
      'Save open work, then open Snipping Tool from Start.',
      'Try New on a blank or non-private part of the screen.',
      'Check whether capture, saving, or only the shortcut is failing.',
    ];
    base.steps=[
      step('screenshot-check',missing?'Try pasting before you capture again':'Test Snipping Tool from Start',missing?[
        'Open Paint and try Ctrl + V now, before copying anything else. If your screenshot appears, save it as a new PNG to a folder you can find. This checks for an image in the clipboard, not for a saved file.',
        'If the paste is empty or shows something else, that does not mean a file was deleted. The clipboard might already have been replaced.',
      ]:[
        'Open Snipping Tool from Start. Choose New and capture a small, non-private area. If the image opens in the editor, save it with Save as. You have isolated the app from its keyboard shortcut.',
        'If the app will not open, or New cannot capture, note the exact behavior. Do not reset the app or change permissions just to test the shortcut.',
      ],missing?'You saved the clipboard image or know to look for a file.':'You know if the app itself captures independently of the keys.',sources),
      step('screenshot-location','Check the shortcut and actual save location',[
        'Print Screen may copy an image or open screen snipping, depending on Windows keyboard settings. Do not assume that it wrote a file. Windows + Print Screen normally saves a full screenshot under Pictures → Screenshots.',
        'For Snipping Tool, open its Settings and check the automatic screenshot save option and destination, if available. Check the Pictures folder shown on this PC rather than assuming its path; Pictures might be redirected, including to OneDrive.',
        'If a screenshot file definitely existed and was deleted, tell Guided Help that it was deleted so you get file recovery steps, not capture troubleshooting.',
      ],'You know whether to look for a saved file or recreate the capture.',sources),
      step('screenshot-proof','Save and reopen one image',[
        'If the app opens, use Save as and give a non-private test snip a new name. Open that exact file from its folder in File Explorer and check that it contains the image.',
        'If only the shortcut fails, note the keys you used and whether saving from the app works. If manual Save as fails too, record the destination and exact error; do not overwrite an existing image.',
      ],'A known file opens from the folder you intended, or the failed step is identified.',sources),
    ];
    base.tools=sourceLinks(sources).map(source=>({...source,detail:'Official Windows screenshot instructions.'}));
    base.escalation='Tell INTA which shortcut you used, where you looked, and whether Paint paste, Snipping Tool New, or Save as worked. Do not send private screenshots.';
  }else if(officeLicense){
    variant='office-activation';
    base.questions=['os','app'];
    base.title='Check the Office license on this PC.';
    base.intro='An activation banner in an installed Office app is different from a read-only document or a Windows activation warning. These steps are for the Windows desktop apps.';
    base.firstActions=['Save any open work and note the exact banner.','Check which Office product and account the app shows.','Verify the license for that account before reinstalling or buying anything.'];
    base.steps=[
      step('office-license-identify','Read the Office product and account',['In Word or Excel, open File → Account and check Product Information. Note the product name and exact activation message.','Check whether the account belongs to you personally or to work or school. If Office asks you to sign in, use the account that owns the product or was assigned the license, inside the official app.','An error on just one protected or shared file doesn’t prove activation failed. Check whether the banner also appears in a new blank file.'],'You know the product, account type, and whether the warning is app-wide.',['officeActivation']),
      step('office-license-entitlement','Verify what the license covers',['For a personal Microsoft 365 subscription or a one-time purchase linked to your account, check Microsoft’s Services & subscriptions page using that same account. A one-time purchase is not a subscription to renew.','For a work or school account, ask your organization’s IT team to confirm that your assigned license includes the installed desktop apps, not just web access.','If the account has the right license but the warning remains, note the app and edition. Do not uninstall older copies or change managed settings until you know which installation is in use.'],'You can distinguish the wrong account or edition from an activation problem with a valid license.',['officeActivation']),
      step('office-license-verify','Confirm editing in the installed app',['After the correct account and license are confirmed, save open work and reopen Word or Excel.','Check File → Account again. In a new blank document or workbook, type a line and verify you can save it in an approved location. Do not overwrite an existing file.','If activation still fails, use the version-specific Microsoft guide below or send INTA the exact message and product name. Do not include passwords, sign-in codes, or product keys.'],'The app no longer reports an activation problem and saves a new file, or you have the error needed for further help.',['officeActivation']),
    ];
    base.escalation='Send INTA the Office product name, exact warning and whether the license is personal or work/school. Do not send your full account details or product key.';
  }else if(websiteSignInLoop(c)){
    variant='web-sign-in';
    const cookieSources=c.browser==='chrome'?['chromeCookies']:c.browser==='edge'?['edgeCookies']:c.browser==='unknown'?['chromeCookies','edgeCookies']:[];
    base.service='windows';
    base.title='Check why a website keeps signing you out.';
    base.intro='A repeated website sign-in can come from the browser or the account. Compare them before clearing anything.';
    base.questions=['os','browser'];
    base.firstActions=['Open the site from its known official address.','Save any unsent work before comparing browsers.','Leave browser-wide cookie and security settings alone.'];
    base.steps=[
      step('web-sign-in-address','Open the website from a trusted address',[
        'Save any unsent work. Use your usual bookmark or type the official address you already know instead of opening an email or pop-up link.',
        'Note where the page sends you after one sign-in attempt. If the address looks wrong or you see a certificate warning, stop and do not enter credentials.',
      ],'You know whether the loop also happens from the official sign-in page.'),
      step('web-sign-in-compare','Compare one other browser without changing settings',[
        'If another browser is already installed and allowed on this device, open the same official address in another browser with its normal settings. Try the same account once, then open one signed-in page.',
        'If the other browser stays signed in, focus on the first browser. If both loop, check the provider’s official service status or contact the account administrator before resetting anything. If you have no second browser, skip this comparison.',
      ],'You can report whether the issue affects one browser or more than one.'),
      step('web-sign-in-site-data','Check site-specific settings or get account help',[
        'If only one browser loops, check whether its settings show a cookie or site-data block for the exact official site. Follow the service’s official guidance or ask your administrator on a managed device.',
        'Do not clear all browsing data or loosen browser-wide protections. Removing one site’s data can sign you out and discard local drafts. Save your work and check that you can sign back in before considering it.',
        'Retest on one signed-in page. If it still loops, share the domain, browser and point where it returns to sign-in. Do not share passwords, security codes or full sign-in links.',
      ],'The account stays signed in on the original browser, or support has the specific failure to investigate.',cookieSources),
    ];
  }else if(c.category==='popup'||c.category==='malware'){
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
  }else if(printSpoolerVariant(c)){
    base.variant=printSpoolerVariant(c);
    base.questions=['os','model'];
    base.title='Check the Windows Print Spooler status.';
    base.intro='The Print Spooler handles print jobs on Windows. A service error is different from one printer showing Offline.';
    base.firstActions=['Keep the exact message and where it appeared.','Check whether printing fails in more than one app or on every printer.','Leave shared queues, drivers and service settings unchanged.'];
    base.escalation='Tell INTA which apps or printers were affected and what Print Spooler showed. If it stops again, report that rather than repeating a reset.';
    base.steps=c.os==='unknown'?[
      step('spooler-device','Confirm which computer shows the error',['Choose the operating system of the computer that shows the error, not the device you are using to read this guide.','If the message came from a shared print server, give its administrator the exact error. Do not change its services.'],'You know where the message originated.'),
    ]:[
      step('spooler-status','Read the status without making changes',['On the affected Windows PC, open Start, search for Services, and find Print Spooler.','Read whether the Status column shows Running. If access is restricted or the PC is managed, stop there and send the exact error to IT.','Do not change Startup Type, clear spool files or restart a shared print server.'],'You have the service status or know that an administrator needs to check it.',['printerSpooler']),
      step('spooler-scope','Separate a service problem from one queue',['If the service is not running or stops again, tell IT or INTA. Note when the error appeared and whether all printers were affected.','If it is Running and only one app or printer is affected, try one small non-sensitive document from another app or an already-configured alternate printer. Skip the test if it would print to a shared location you cannot check.','If the alternate test works, report which app or printer still fails. Do not clear everyone’s jobs to fix one queue.'],'You have a confirmed test print or a clear description of the failing path.',['printerWindows']),
    ];
  }else if(paperMismatch){
    variant='printer-paper-size';
    const printer=resolvePrinter(c.model,c.os,c.issue);
    base.printer=printer;
    const sources=printer.manufacturers.length===1&&printer.manufacturers[0].id==='hp'?['hpPaperMismatch']
      :printer.manufacturers.length===1&&printer.manufacturers[0].id==='brother'?['brotherPaperMismatch']
      :['hpPaperMismatch','brotherPaperMismatch'];
    base.questions=['model','os'];
    base.title='Match the paper in the tray to this print job.';
    base.intro='The printer, document and print dialog can each expect a different paper size. The model guides below are examples; use your own model’s menu labels.';
    base.firstActions=['Read the size and tray the printer is asking for.','Compare the loaded paper and the tray’s settings.','Match the print job before sending one test page.'];
    base.steps=[
      step('printer-paper-loaded','Compare the requested size with the loaded tray',[
        'Read the printer message for the expected paper size, type, and tray. Check the label on the actual paper: Letter and A4 are not the same.',
        'Compare the loaded tray with the size and type shown on the printer’s screen. Seat the paper and guides normally; do not force a tray.',
        'On a shared printer, ask before changing its default tray or paper settings. A one-job change is safer than a shared default change.',
      ],'The paper and the printer’s tray settings agree, or you know what is mismatched.',sources),
      step('printer-paper-job','Match the document and print dialog for this job',[
        'In the original app, check Page Setup or the document’s paper size, then open Print and select the exact physical printer.',
        'In the print dialog or printer preferences, set the paper size, type and source to the tray that actually holds the intended paper. If the document truly needs another size, load the supported paper or adjust the layout deliberately.',
        'Check print preview for cut-off text. Scaling can change how content fits, but it does not make Letter and A4 interchangeable.',
      ],'The page layout, job settings and selected tray match.',sources),
      step('printer-paper-test','Print one page and check the result',[
        'If the original job is still paused, review that job first to avoid printing twice; leave other people’s jobs alone.',
        'Send a one-page test only if needed, then check that it prints from the intended tray with nothing clipped.',
        'If the warning stays, send INTA the exact model, requested size and tray, actual loaded size, and the app you printed from.',
      ],'One page prints from the expected tray with no size warning, or support has the exact mismatch.',sources),
    ];
    base.tools=printer.match?[{label:`${printer.match.model} — official product support`,url:printer.match.url,detail:'Model reference; do the paper and job checks above first.'}]:printer.manufacturers.map(m=>({label:`${m.label} — official model lookup`,url:m.url,detail:'Match the model on the printer label for its tray settings.'}));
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
  }else if(dnsGuideVariant(c)){
    base.variant=dnsGuideVariant(c);
    base.questions=['os','browser'];
    base.title='Check whether one website name or many fail.';
    base.intro='A name lookup error means a site name could not be found. It does not prove the internet is down or that your DNS settings are wrong.';
    base.firstActions=['Check the spelling against a trusted bookmark.','Try two unrelated public sites in your usual browser.','Leave DNS, VPN and security settings unchanged.'];
    base.steps=[
      step('dns-scope','Compare one site with other sites',['Check the failing address against your own bookmark or the service’s official address. Do not follow a warning or an unexpected replacement link.','Try two unrelated, familiar public websites. If they open, note whether just one address fails; do not change the whole network for one site.','When practical, try the same public sites on a second device on the same network. Avoid mistaking cellular data for the same Wi-Fi connection.'],'You know whether the problem affects one name, one device, or multiple devices.'),
      isWindows(c)
        ?step('dns-readonly','Read a Windows name lookup without changing settings',['If you are comfortable with Command Prompt, run nslookup example.com. It checks a known public name with the default DNS server without changing settings.','Look for an answer for example.com; the server name and address at the top are not the answer. Note an answer, a timeout or a name-not-found result.','A successful lookup does not prove the browser or website works. On a managed PC, or for a work-only site, ask IT before changing DNS, secure DNS or VPN settings.'],'You can report the public lookup result separately from the browser symptom.',['dnsLookup'])
        :step('dns-report','Record where the error appears',['If another browser is already installed, compare the same trusted public address without changing its security or privacy settings.','On a managed device, or for a work-only site, ask your IT team. Do not test internal names using an outside DNS service.','Share which devices and browsers were affected and the exact error. Leave out private work addresses and full network details.'],'The next check can focus on the affected browser, device, or network.'),
    ];
    base.escalation='Send INTA the exact error, how many public sites and devices were affected, and whether the optional Windows lookup answered. Do not include private work URLs.';
  }else if(hotspotRoute(c)){
    variant=hotspotRoute(c);
    const mode=hotspotRoute(c),sources=['iphoneHotspot'];
    base.questions=['os'];base.title=mode==='apple-hotspot-data'?'Check the phone’s cellular internet first.':mode==='apple-hotspot-plan'?'Check whether your plan supports Personal Hotspot.':'Find and join your iPhone’s hotspot.';
    base.firstActions=[
      'Check cellular data on the iPhone or cellular iPad that shares the connection.',
      'Open Personal Hotspot on the device sharing the connection.',
      'On the other device, choose the name of that iPhone or iPad in Wi-Fi.',
    ];
    const plan=step('hotspot-plan','Check the hotspot setting and carrier plan',[
      'On the iPhone or cellular iPad, check Settings → Personal Hotspot or Settings → Cellular → Personal Hotspot.',
      'If the setting is missing or will not turn on, ask your carrier whether Personal Hotspot is enabled for this line and included in your plan.',
      'A Wi-Fi-only iPad cannot share a cellular connection. Do not reset the phone or remove its SIM or eSIM for this check.',
    ],'The hotspot setting is available, or you know what to ask the carrier.',sources);
    const data=step('hotspot-data','Test cellular internet on the device sharing it',[
      'With Cellular Data on, briefly turn off Wi-Fi in Settings on the device sharing the connection, and open a familiar lightweight page. Restore Wi-Fi afterward for the hotspot test.',
      'If the page fails on cellular data, check service, data allowance or your carrier before changing the other device. If the phone can browse but the connected device cannot, note that difference.',
    ],'You know whether the phone’s own cellular connection works.',sources);
    const join=step('hotspot-join','Find the hotspot in Wi-Fi',[
      'On the iPhone or cellular iPad, open Settings → Personal Hotspot and turn on Allow Others to Join. Stay on that screen while the other device connects.',
      'On the other device, choose the exact iPhone or iPad name from Wi-Fi and use the hotspot password shown on the sharing device. Do not send the password to INTA.',
      'If the network still does not appear and the phone offers Maximize Compatibility, try it temporarily. It can reduce Wi-Fi performance and security; turn it back off if it does not help.',
    ],'The other device joins the intended hotspot, or you know whether the network or password was the barrier.',sources);
    const proof=step('hotspot-proof','Confirm internet on the connected device',[
      'Confirm the connected device shows the iPhone or cellular iPad as its Wi-Fi network. Open a familiar lightweight page there. A Wi-Fi checkmark alone does not prove internet access.',
      'If the phone can browse on cellular data but the connected device still cannot, report both results and the exact error. Turn off Allow Others to Join when you are done if you do not need it.',
    ],'The connected device loads a page through the intended hotspot, or you have isolated the remaining failure.',sources);
    base.steps=mode==='apple-hotspot-plan'?[plan,data,join,proof]:mode==='apple-hotspot-data'?[data,join,proof]:[join,data,proof];
    base.tools=[{...SOURCES.iphoneHotspot,detail:'Official Apple instructions. Start with the matching check before changing network settings.'}];
    base.escalation='Tell INTA whether the setting is missing, the network does not appear, or it connects without internet. Include which device provides the hotspot and the other device’s OS. Keep the password private.';
  }else if(c.category==='wifi'){
    base.questions=['os'];base.title='Find where the connection stops.';base.firstActions=['Check one other device on the same Wi-Fi.','Read the router or modem’s status lights.','Tell us whether one device or every device is affected.'];
    base.steps=[step('wifi-scope','Compare two devices',['On the affected device, try two familiar websites.','Try the same sites on another device using the same Wi-Fi, with mobile data off for the comparison.','If only one website fails, note that name; it may be a site issue.'],'One-device trouble points toward that device; multiple devices suggest the router or service.',['wifi']),step('wifi-radio','Check the affected device',[isWindows(c)?'Open Settings → Network & internet. Make sure Airplane mode is off and Wi-Fi is on.':'Open the device’s network settings. Make sure Wi-Fi is enabled and airplane mode is off.','Choose the network you recognize and check its connection status.','Move closer to the router for a quick signal comparison.'],'The device joins the intended network with a usable signal.',['wifi']),step('wifi-router','Check the shared connection',['Check the cables between modem, router and wall connection.','If all devices are affected, check your provider’s outage page using mobile data.','If the provider reports no outage, follow your router’s normal restart instructions when others are ready. A restart interrupts connected calls; avoid the factory-reset button.'],'Devices reconnect after the router finishes starting, or an outage is confirmed.',['wifi']),step('wifi-next','Run the appropriate guided check',[c.os==='windows11'?'Open the Get Help app and search for the Network and Internet troubleshooter.':c.os==='windows10'?'Open Settings → Network & Internet → Status → Network troubleshooter.':'Use the device or router manufacturer’s connection guide, or ask INTA for the exact next step.','Record the result and whether a wired connection works if you can test one.','Send those details to INTA if the issue continues.'],'You have a specific failed connection stage, not just “the internet is broken.”',['wifi'])];
  }else if(outlookCalendarZone(c)){
    base.title='Check the meeting time before changing the calendar.';
    base.intro='The same meeting can show different clock times in different time zones. Check whether one event or the whole calendar looks wrong.';
    base.questions=['os','app'];
    base.firstActions=['Compare the same occurrence and date in the original invitation and calendar view.','Note the displayed time zone and whether only one meeting looks wrong.','Do not edit or resend invitations just to fix how your calendar looks.'];
    base.steps=[
      step('outlook-event-time','Compare the same meeting occurrence',[...base.firstActions,'If a recurring meeting moved around a daylight saving change, compare the specific date and the organizer’s named time zone, not just the hour.'],'You know whether the apparent difference is for one date or the whole view.',['outlookCalendarZone']),
      step('outlook-view-zone','Read Outlook’s calendar display time zone',['New Outlook or Outlook on the web: Settings → Calendar → View, then check the time zone used to display your calendar.','Classic Outlook for Windows: File → Options → Calendar, then check Time zones. For mobile or a version with a different menu, compare in your usual Outlook web portal rather than changing the system clock.','Note the current zone before changing anything. If you find a wrong view setting, correct only that setting and compare the same event again.'],'The calendar shows the intended local time, or the issue remains limited to an event.',['outlookCalendarZone']),
      step('outlook-event-followup','Confirm the intended time if it still differs',['If only one meeting is wrong, ask its organizer to confirm the intended date, time and time zone before anyone edits the series. If many meetings differ, compare the same account on the web and check the device clock separately.','If you need help, include the Outlook version and whether one meeting or all meetings are affected. Leave out private meeting details or invite links.'],'You can tell a display setting from an event that needs organizer review.',['outlookCalendarZone']),
    ];
    base.tools=[SOURCES.outlookCalendarZone];
  }else if(c.category==='email'&&mailQuota(c.issue)){
    variant='mail-quota-'+mailQuota(c.issue);
    quotaHelp(base,mailQuota(c.issue));
  }else if(outlookOfflineMode(c)){
    const mode=outlookOfflineMode(c),sources=['outlookOffline','outlook'];
    const classicToggle='In classic Outlook, use Send / Receive → Work Offline only if Work Offline is highlighted or the status explicitly says Working Offline. The control applies to every account in classic Outlook.';
    variant='outlook-offline-'+mode;
    const follow={
      classic:step('outlook-offline-classic','Check the selected Work Offline control',[
        classicToggle,
        'Once you’re ready for pending mail to send and the internet is working, select it once. Wait for Working Offline to disappear; do not keep toggling it.',
      ],'Classic Outlook leaves its intentional offline mode, or you can report the remaining connection status.',sources),
      disconnected:step('outlook-offline-disconnected','Compare the same mailbox in webmail',[
        'If Outlook says Disconnected or Trying to connect, check a familiar website and open the same mailbox in webmail through your provider’s official address.',
        'If webmail also fails, report that instead of changing Outlook settings. If only the Outlook app is disconnected, tell support the exact status; do not remove the account or recreate its profile.',
      ],'You know whether the mailbox itself works outside the disconnected app.',sources),
      new:step('outlook-offline-new','Check the connection, not the offline cache setting',[
        'New Outlook saves local copies so you can work when disconnected. Changing Settings → General → Offline does not reconnect it.',
        'After reviewing pending mail, check the internet and open the same mailbox in webmail from the provider’s official site. New Outlook syncs when the connection returns.',
      ],'The app reconnects, or you can say whether the same mailbox works in the browser.',sources),
      identify:step('outlook-offline-identify','Which Outlook are you using?',[
        'Check whether this is classic Outlook, new Outlook for Windows, or Outlook in your browser. Write down the exact status shown in the app.',
        'If classic Outlook explicitly says Working Offline, review the queued messages before touching its offline control. If it says Disconnected or you are using new Outlook, compare the same mailbox in webmail instead.',
      ],'You have the app edition and exact connection status without changing it by guesswork.',sources),
    };
    base.questions=['os','app'];
    base.title='Check why Outlook is offline.';
    base.intro='Classic Outlook can be deliberately offline. A disconnected session or the new Outlook cache is different.';
    base.firstActions=['Review pending messages before reconnecting.','Note the exact status and which Outlook you use.','Check whether the same mailbox works in webmail.'];
    base.steps=[
      step('outlook-offline-queue','Review the Outbox before reconnecting',[
        'Keep the existing Outbox items and drafts. Messages already queued may send automatically when Outlook reconnects.',
        'If a queued message is not ready or you are not sure it should go out, pause before reconnecting and ask IT for help. Do not press Send again or create another copy to test it.',
      ],'You know what might send once Outlook is back online, without adding a duplicate.',sources),
      follow[mode],
      step('outlook-offline-verify','Verify the original message without sending it again',[
        'After reconnecting, check the same message in Outbox and Sent Items. If it appears in Sent Items, do not send it again; that does not by itself prove the recipient read it.',
        'If it stays in Outbox, report the Outlook edition, status and whether webmail worked. Keep drafts and account settings intact while you get help.',
      ],'You know whether the original message left the Outbox or still needs support.',sources),
    ];
  }else if(c.category==='email'){
    base.questions=['os','app'];base.title='Separate the account from the app.';base.firstActions=['Keep the exact error message.','Try the provider’s official webmail site.','Do not send INTA your password or recovery codes.'];
    base.steps=[step('email-web','Check webmail first',['Open your email provider’s official website from your own bookmark or typed address.','Check whether you can sign in and see recent mail.','If webmail fails too, record that error; changing the desktop app may not help.'],'You know whether the account works independently of the app.',['outlook']),step('email-quota','Check storage and stuck mail',['Check mailbox and cloud-storage limits in the provider’s account settings.','Look in Outbox for a stuck large attachment. Save its contents before removing or changing it.','Try a small message to an address you own, if you want to test sending.'],'The mailbox has space and a small test can send and arrive.',['outlook','outlookWeb']),step('email-sync','Check the app connection',['In classic Outlook, check whether the status says Working Offline; the Send/Receive tab’s Work Offline control toggles that mode.','In new Outlook, use View → Sync when that option is available for your account. Other providers may use different controls.','If you recently changed the account password, sign in through the app’s official account prompt. Keep the password private.'],'The app reconnects and new messages appear.',['outlook']),step('email-handoff','Keep the account data safe',['If problems remain, record the app name, device and exact error.','Do not remove an account or delete its profile before checking that local mail and drafts are backed up.','Message INTA with the results of the webmail and app checks.'],'INTA can narrow the next step without risking locally stored messages.',['outlook'])];
    base.tools=[{...SOURCES.outlook,detail:'Steps are separated for new and classic Outlook.'}];
  }else if(temporaryProfileRoute(c)){
    variant='temporary-windows-profile';
    const sources=['temporaryProfile'];
    base.questions=['os'];base.title='Save your current work before signing out.';
    base.intro='Windows may have opened a temporary profile instead of your normal one. Files made or changed during this session can be lost when you sign out.';
    base.firstActions=['Leave this Windows session open for now.','Save any work from this session to a separate, approved drive.','Open the saved copies from that drive before restarting or signing out.'];
    base.steps=[
      step('temporary-profile-copy','Save and verify work from this session',[
        'Save unsaved work from each app to a separate external drive you are allowed to use. Copy any files you created or changed since the warning, including on the temporary Desktop or in Documents.',
        'Open the copied files from the separate drive and check your latest changes are present. Saving back into the temporary profile does not protect the files.',
        'If you have nowhere approved to save the files, keep the session open and contact your administrator or INTA before signing out.',
      ],'You can open the current work from a separate destination, or know to keep the session open.',sources),
      step('temporary-profile-retry','Return to your usual Windows profile only after the copies work',[
        'Once the copies open, try a normal restart and sign in with your usual Windows account. Stop and check with your administrator first on a managed PC if you are not allowed to restart.',
        'Look for your familiar Desktop and Documents and confirm the temporary-profile warning does not return. An absent file alone is not proof that Windows deleted it.',
        'If the warning returns, keep the old profile and the separate copies. Do not edit the registry, delete a user folder, reset Windows or turn off security tools to try to recover the profile.',
      ],'Your usual profile and files are visible without the warning, or you know that profile recovery is still needed.',sources),
      step('temporary-profile-verify','Check the older files and your saved changes',[
        'Open one familiar file from your normal profile, and separately check the newer copy you saved externally.',
        'Do not overwrite an older original until you know which copy has the changes you want. If your normal profile is still unavailable, share the exact warning and whether the copies opened, not account passwords.',
      ],'Both the normal profile and the copied work are accounted for, or the unresolved item is clear.',sources),
    ];
    base.tools=[{...SOURCES.temporaryProfile,detail:'Microsoft’s sign-in article. Save and verify current work before attempting its restart steps.'}];
    base.escalation='If the warning returns or you cannot copy current work, contact INTA or your administrator with the exact Windows message. Keep passwords and document contents private.';
  }else if(driveFileSizeRoute(c)){
    variant='drive-file-size';
    const sources=c.os==='macos'?['fileSizeLimits','macDiskFormats']:['fileSizeLimits'];
    base.questions=['os'];base.title='Check the file-size limit before clearing space.';
    base.intro='One file can be too large for a USB drive’s format even when the drive has plenty of free space.';
    base.firstActions=['Keep the original file and note the exact copy error.','Check the file’s size and the destination drive’s free space and format.','Do not format or erase the drive to test this.'];
    base.steps=[
      step('drive-file-size-check','Compare file size, free space and drive format',[
        isWindows(c)?'In File Explorer, check the file’s Properties → Size. In This PC, open Properties for the destination drive to see its File system and free space.':c.os==='macos'?'In Finder, select the file and choose File → Get Info to see its Size. Select the destination volume and use Get Info again to check Format and Available.':'Check the size of the original file and the format and free space of the exact destination volume. Choose the computer above for the Windows or Mac steps.',
        'If the file is larger than the available space, the destination is too full for this copy. That is separate from the format’s single-file limit.',
        'A FAT32 volume cannot hold a single file of 4 GiB (4,294,967,296 bytes) or more, regardless of the available space. If the drive is not FAT32, do not assume that limit is the cause.',
      ],'You can tell whether this copy exceeds the free space or an identified FAT32 file-size limit.',sources),
      step('drive-file-size-destination','Use a compatible destination without erasing this drive',[
        'Try a different drive that is already formatted for large files and has enough room. An exFAT drive is one option for Windows and Mac if the receiving device also supports it.',
        'If the drive goes into a TV, console, camera or other device, check that model’s supported formats first. Do not change an existing drive just to try a different format.',
        'If a drive instead asks to be formatted, disappears repeatedly or has unreadable files, stop and keep it unchanged. Treat that as a separate storage problem.',
      ],'You have another compatible destination without changing or erasing the original drive.',sources),
      step('drive-file-size-verify','Copy and check the result before moving anything',[
        'Copy rather than move the file. When the copy finishes, compare its size with the original and open it on the receiving device if possible.',
        'Keep the original until the copied file works where you need it.',
        'If the copy still fails despite enough free space and a compatible format, report the exact error, file size, and destination format to INTA.',
      ],'The full copy opens on the intended device, or you have the details needed to diagnose the failure.',sources),
    ];
    base.tools=sourceLinks(sources).map(source=>({...source,detail:'Reference only. No need to erase the drive for these checks.'}));
    base.escalation='Tell INTA the exact error, file size, drive format, available space and the device that needs to read the file.';
  }else if(filePathRoute(c)){
    variant=filePathRoute(c);
    const cloud=filePathRoute(c)==='cloud-file-path',sources=['filePathLengths'];
    base.questions=['os'];base.title=cloud?'Check the full path in the sync destination.':'Check the folder path, not the file size.';
    base.intro='A path includes the file name and all the folders leading to it. A small file can hit a path length limit, and different apps and destinations can enforce different limits.';
    base.firstActions=['Keep the original and note the exact error.','Check the full destination path, including the file name and every parent folder.','Try one non-sensitive copy or extraction in a short, approved path before changing anything shared.'];
    base.steps=[
      step('file-path-identify','Find where the path gets long',[
        'Note the app that reported the error and whether you were copying, extracting an archive, or syncing. Do not include sensitive filenames or internal folder paths in a support message.',
        'Check the requested destination path. For an archive, include its internal folder names as well as the folder you are extracting into.',
        'If the message says the file itself is too large or the disk is full, record that instead. Those are different problems.',
      ],'You know the operation, destination type and which part adds length.',sources),
      cloud?step('file-path-cloud','Test sync without renaming shared work',[
        'On OneDrive or SharePoint, use one non-sensitive test copy in an approved shallow folder, if your permissions allow. Moving or renaming a live shared folder can affect other people and their links.',
        'Check whether the copy appears in the correct library in the web browser and opens there. A local file does not prove it synced.',
        'If a shorter path works, ask the folder owner about a coordinated change. Do not bulk rename shared folders, change sync settings or remove your account for this test.',
      ],'The short path works, or you can report whether the local copy or sync failed.',sources):
      step('file-path-local','Try a shorter path without moving the original',[
        'Choose a folder you can use that sits a few levels higher, and test by copying one file, not moving it. Keep the original extension.',
        'If you were extracting an archive, retry into an empty, short destination folder you control. Compare the test result without replacing or deleting the original archive.',
        'A short path working in one app does not prove every app or sync service supports the longer path. Do not change system policy or the registry to test this.',
      ],'One test copy or extraction succeeds at a shorter path, or the exact error remains.',sources),
      step('file-path-proof','Open the result before changing the original',[
        'Open the test file from the new location. If the original operation was sync, open the copy from the intended online library as well.',
        'Keep the original until you know the actual app or receiving person can use the new copy. If it still fails, share the exact error and the operation, not private path contents.',
      ],'The intended copy opens from its destination, or you have isolated the failure.',sources),
    ];
    base.tools=[{...SOURCES.filePathLengths,detail:'Official limits vary by platform and app; use the comparison above to isolate the cause.'}];
    base.escalation='Tell INTA which app and operation failed, the exact error, whether the destination was local or synced, and whether a shorter test path worked.';
  }else if(oneDrivePendingVariant(c)){
    variant=oneDrivePendingVariant(c);
    const reference=/\bsync pending\b/iu.test(c.issue)?'oneDrivePending':'oneDriveProcessing';
    base.questions=['os'];
    base.title='Check whether your latest OneDrive file has synced.';
    base.intro='Sync pending or Processing changes does not confirm that your latest edit is in the cloud.';
    base.firstActions=['Save any open work normally. Do not delete or move the local file while sync is pending.','Keep the name of the exact affected file and the status message.','Compare that file in the same OneDrive account online before trying a reset.'];
    base.steps=[
      step('onedrive-pending-status','Read the sync status without changing it',[
        isWindows(c)?'Open the OneDrive cloud icon near the Windows clock. If you have personal and work accounts, check the correct one.':'Confirm the operating system and check the OneDrive app that reports the status. If the status is on someone else’s managed PC, ask their IT team.',
        'Look for the affected file, movement in the progress display, or a specific error such as a full account. A large upload that is still advancing is not stuck.',
        'Do not mark the file online-only, reset OneDrive, or unlink the account to clear the badge.',
      ],'You know whether sync is advancing or has a specific pending item or error.',[reference]),
      step('onedrive-pending-verify','Verify the latest edit in OneDrive online',[
        'Open OneDrive through your usual signed-in browser or organization portal. Confirm the account and open the exact file from the matching folder.',
        'Compare the latest saved change with what opens online. A matching name, a sync icon, or an older online copy is not proof that the latest edit arrived.',
        'If the latest change is missing online, keep the local copy. If it opens locally and a backup is needed, copy it to an approved separate location and verify the copy opens. For work data, ask IT before copying anywhere.',
      ],'The latest edit is visible online, or you have identified a local copy to protect.',[reference]),
    ];
    base.escalation='Tell INTA which status stayed stuck and whether the exact latest version opened online. Do not include account credentials or private file contents.';
  }else if(usbEject){
    variant='usb-eject';
    base.questions=['os'];
    base.title='Safely eject a USB drive in Windows.';
    base.intro='A drive that is still in use is different from a missing drive or missing files. These steps are for Windows 10 and 11.';
    base.firstActions=['Leave the drive connected.','Wait for copies, sync jobs, and backups using it to finish.','Save and close anything open from that drive.'];
    base.steps=[
      step('usb-eject-idle','Finish activity on the USB drive',['Wait for copies, sync jobs, and backups using the drive to finish.','Save and close files and apps using that drive. Close File Explorer windows showing it.','Leave it connected while you retry. Do not force-close an app that is still writing to it.'],'No work you started is still using the USB drive.'),
      step('usb-eject-confirm','Try the Windows eject control',['In the Windows taskbar, open the hidden icons if needed. Right-click Safely Remove Hardware and Eject Media.','Select Eject for the exact drive you intend to unplug. If the icon is missing, use the matching Windows section in Microsoft’s guide below.','Unplug the drive only after Windows confirms it can be removed. If Windows still says it is in use, leave it connected.'],'Windows displays Safe To Remove Hardware and the selected drive disappears from the eject menu.',['windowsEject']),
      step('usb-eject-blocked','If Windows still won’t eject it',['Leave the drive connected. Do not force-eject it or unplug it to clear the message.','If you can stop working for now, save your work and shut down Windows normally. Wait until the computer is fully off, not asleep, before disconnecting the drive.','If you cannot shut down or the warning keeps coming back, note the drive name, exact message, and what was open.'],'You either removed it after Windows shut down or have the details to get help without forcing removal.',['windowsEject']),
    ];
    base.escalation='If Windows still won’t eject the drive, send INTA the exact warning and what was using the drive. Do not format it to clear an eject warning.';
  }else if(driveSync){
    variant='google-drive-sync';
    base.questions=['os'];
    base.title='Protect changes that Google Drive hasn’t synced.';
    base.intro='These steps are for Drive for desktop on Windows or Mac. A file you can see on the computer may not have its latest changes in Drive on the web.';
    base.firstActions=['Keep the Drive account connected.','Check the same file in Drive on the web.','Keep a verified copy of unsynced work outside the synced folder before changing anything.'];
    base.steps=[
      step('drive-sync-compare','Check which copy has the latest changes',['Check the account shown in Drive for desktop. Open Drive on the web using the same Google account.','Compare the exact file and folder, including the shared drive if it applies. Check whether the web copy has the latest change, not just the same name.','Check the Drive for desktop icon for pending activity or an exact sync error. Leave both copies untouched while you compare.'],'You know which copy has your latest edits, or you have a specific sync error to investigate.',['googleDriveSync']),
      step('drive-sync-preserve','Copy unsynced work somewhere safe',['Save your work first. If Drive reports that files went to Lost & Found, use the section for your operating system in Google’s guide below to locate them.','Copy locally readable files with unsynced changes to an approved location outside every synced folder. Do not move the originals. Then open the copy and confirm it has the latest changes.','For a Google Docs, Sheets, or Slides shortcut, copying the shortcut does not back up its contents. Check the document on the web; if you cannot protect the latest version, stop before changing the sync setup.'],'Your latest work is confirmed on the web or in a separate, readable copy.',['googleDriveSync']),
      step('drive-sync-error','Use the sync error to choose the next check',['If Drive says there is not enough space, distinguish free space on the computer from the Google account’s storage. For a permissions error on a shared file, ask the owner to verify access.','Do not disconnect the account, clear Drive data, or reinstall while the latest version is unverified. Disconnecting can remove Drive’s Lost & Found folder.','After addressing the issue, open the same file in Drive on the web and confirm it has the expected latest changes. If it still fails, note the exact error.'],'The latest version is confirmed on the web, or you have the exact error and a protected copy for follow-up.',['googleDriveSync']),
    ];
    base.escalation='If the latest version is still missing on the web, tell INTA whether it opens locally and provide the exact sync error. Leave out passwords and private file contents.';
  }else if(zipExtract){
    variant='zip-extract';
    base.questions=['os'];
    base.title='Open a ZIP safely in Windows.';
    base.intro='Opening a ZIP lets you look inside it. Extracting makes separate files you can open without working inside the archive.';
    base.firstActions=['Keep the original ZIP.','Make sure you expected it and trust the source.','Use Extract All into a new, empty local folder.'];
    base.steps=[
      step('zip-source','Check that the ZIP is safe to open',['Make sure the download has finished and the name ends in .zip.','If it was unexpected or the sender or site is unfamiliar, stop. Verify the source separately; do not run files inside it or turn off protection.','Keep the original ZIP unchanged. If you know the source publishes a file size or checksum, compare it before retrying.'],'You have the intended ZIP from a source you trust.'),
      step('zip-extract','Extract to a new local folder',['In File Explorer, right-click the ZIP, choose Extract All, then select a new, empty folder you can write to.','Make sure the destination has room for the extracted files, which can be larger than the ZIP.','When extraction finishes, open the destination and check that the expected files are there. Open a known document from that folder, not from inside the ZIP.'],'The expected files appear in the new folder, and the original ZIP is unchanged.',['windowsZip']),
      step('zip-error','Use the exact error to choose what to check',['If Windows says the ZIP is invalid or incomplete, keep it and download a separate copy only from the trusted source. Compare the file size or checksum if one is provided.','A request for a password is different from a damaged ZIP. Windows’ built-in tools don’t handle encrypted archives in all cases. Ask the sender what format and approved app to use, and do not share the password in a help request.','If Windows reports a space or access problem, use another local folder with free space and normal write access. Don’t change system permissions or turn off security.'],'You know whether the issue is with the copy, its encryption, or the destination, or you have the exact message to share.',['windowsZip']),
    ];
    base.escalation='Send INTA the exact extraction error, file extension, approximate size, and what you tried. Leave out passwords and private file contents.';
  }else if(c.category==='storage'){
    const loss=/missing|lost|delete|recover|click|grind|encrypt|ransom/u.test(c.issue.toLowerCase());
    base.questions=['os'];base.title=loss?'Protect the files before trying repairs.':'Let’s check your storage.';base.firstActions=['Tell us which drive or files are affected.','Check whether you have a separate working backup.','If files are missing or the drive is noisy, stop adding data to that drive.'];
    base.steps=loss?[step('storage-preserve','Preserve the affected drive',['Do not install recovery software or save recovered files onto the affected drive.','If a drive is grinding, stop using it and power it down. Tell INTA about repeated clicking or other new sounds.','Avoid formatting, initializing or running repair commands before a recovery plan is agreed.'],'The drive stays available for an informed recovery attempt.',['drive']),step('storage-backup','Check independent copies',['Look for a separate backup, cloud recycle bin or version history using another device if available.','Record file names and the approximate time they disappeared.','Keep the original drive unchanged while you check the copies.'],'You may locate a safe copy without writing to the affected drive.',['drive']),step('storage-handoff','Ask INTA for a recovery plan',['Describe the drive model if known, the symptom and any damage.','Tell us whether the missing files have another copy.','Use Message INTA below before further repairs when the files are valuable.'],'The next action can prioritize the files’ value and the drive’s condition.',['drive'])]:[step('storage-space','Check available space',[isWindows(c)?'Open Settings → System → Storage to see which drive is nearly full.':'Open the device’s storage settings and check the affected drive.','Record the available space and the categories using it.','Before deleting anything, check your backup and identify what the files are.'],'You can distinguish low free space from a drive that is not detected.',['performance']),step('storage-review','Choose what to keep',['Move unique files only after confirming a separate backup.','Review cleanup choices individually; Downloads and Recycle Bin can contain files you still need.','If a drive vanishes or reports errors, stop cleanup and ask INTA to check its health.'],'Space is available without sacrificing wanted files.',['performance','drive']),step('storage-upgrade','Plan compatible storage',['Tell INTA the computer or motherboard model and your current drive type.','A SATA drive and an NVMe drive require different connections; the virtual PC’s selection does not prove your real computer supports either.','Include the capacity and what you use the computer for in your request.'],'A real compatibility and migration plan can be prepared.',['drive'])];
  }else if(displaySizeRoute(c)){
    variant='display-size-'+displaySizeRoute(c);
    const mode=displaySizeRoute(c),windows=isWindows(c),textOnly=mode==='text';
    const source=textOnly?'windowsTextSize':'windowsDisplayScale';
    base.questions=['os'];
    base.title=textOnly?'Change the text, not the whole screen.':'Make the affected Windows display easier to read.';
    base.firstActions=['Compare Windows Settings and another app. If only one app looks wrong, use that app’s own display or zoom controls.','Confirm whether it is only the letters or also icons, menus and apps.','Write down the current setting before changing one thing.'];
    const textMenu=c.os==='windows10'?'Settings → Ease of Access → Display → Make text bigger':'Settings → Accessibility → Text size';
    const scaleMenu=c.os==='windows10'?'Scale and layout → Change the size of text, apps, and other items':'Scale & layout → Scale';
    base.steps=!windows?[step('display-confirm-windows-size','Confirm which Windows version you use',['Choose Windows 10 or Windows 11 above if this is a Windows PC.','If only one app or web page looks too small, check its own zoom rather than changing the whole display.'],'The next step names a control on the affected device.',[source])]
      :textOnly?[step('display-text-size','Adjust text without resizing apps',['Open '+textMenu+'.','Note your starting position. Adjust one amount and select Apply; this resizes only text, not the whole interface.'],'Windows text is legible without enlarging every icon and app.',[source])]
      :[step('display-scale-monitor','Identify which display looks too small',['Open Settings → System → Display. If more than one screen is connected, use Identify and select the affected display.','Note its current Scale and Display resolution before changing either. Keep intentional accessibility settings as your baseline.'],'You’re changing the intended display, not the working one.',[source]),step('display-scale-size','Change scale, not resolution',['Under '+scaleMenu+', select a standard size and check how it looks. Use a size that is comfortable for you.','Make items larger without lowering the resolution. If the screen is blurry everywhere, compare the selected resolution with the one marked Recommended before changing it.'],'The right screen is readable without sacrificing sharpness.',[source])];
    if(windows)base.steps.push(step('display-size-recheck','Try the same work again',['Check the same text and a second app. If the change did not help, restore the setting you noted.','If only one app still looks wrong, tell INTA which one. Include the Windows version and whether the issue follows one monitor.'],'You have a readable setting or know what still looks wrong.',[source]));
    base.tools=[SOURCES[source]];
  }else if(usbCDisplayRoute(c)){
    variant='usb-c-display';
    const sources=['usbCDisplay'];
    base.questions=['os'];base.title='Check whether this USB-C connection carries video.';
    base.intro='A USB-C port can charge a laptop without sending video. Check the exact port, cable and adapter before replacing hardware or installing drivers.';
    base.firstActions=['Keep the exact Windows warning.','Identify the laptop port and exact model of the cable, adapter or dock.','Check whether each part of that connection supports video.'];
    base.steps=[
      step('usbc-video-requirements','Check video support on the port, cable and adapter',[
        'Look up your exact computer model and port in its manufacturer’s specifications. USB-C is the shape of the connector; not every USB-C port provides video output.',
        'For a DisplayPort Alt Mode adapter or dock, confirm the port supports DisplayPort Alt Mode and that the cable and adapter are rated for that connection. For a Thunderbolt dock, use the dock maker’s documented host-port and cable requirements.',
        'Charging or a working keyboard does not prove the connection can carry video. If a required feature is unlisted, ask the manufacturer instead of assuming compatibility.',
      ],'You can identify each component and whether it supports the video mode the adapter needs.',sources),
      step('usbc-video-direct','Try a supported direct connection with one display',[
        'If it is safe to disconnect the dock, save work and safely eject any attached storage first.',
        'If you have a known compatible USB-C video cable or adapter, connect one display directly to the confirmed video-capable port, without the dock. Select that input on the monitor.',
        'If the monitor works directly, reconnect the dock and compare one part at a time. If direct connection is not possible with your hardware, do not treat that as a failed test.',
      ],'You know whether the direct display works or why it could not be tested.',sources),
      step('usbc-video-proof','Confirm the picture on the intended monitor',[
        'When the external display lights up, open Windows Settings → System → Display and confirm the intended monitor appears. Try the connection you normally use.',
        'If the warning remains even after the monitor works, record both facts. If the display works directly but not through the dock, report the exact dock and cable before purchasing replacements.',
      ],'The intended external monitor shows a stable picture with the expected connection, or you can identify which connection did not work.',sources),
    ];
    base.tools=[{...SOURCES.usbCDisplay,detail:'Official Windows advice for the “Display connection might be limited” message.'}];
    base.escalation='Tell INTA the PC, port, adapter or dock and monitor models, and whether one direct connection produced a picture.';
  }else if(displayRange){
    variant='monitor-signal-range';
    base.questions=['os','model'];
    base.title='Restore a video mode the monitor supports.';
    base.intro='An on-screen Out of Range warning usually means the monitor received a video mode it cannot use. No signal is a different symptom.';
    base.firstActions=['Read the exact message shown by the monitor.','Use a working screen to check the affected monitor’s settings.','Do not guess at settings if you cannot see Windows.'];
    base.steps=[
      step('monitor-range-confirm','Confirm the monitor’s exact warning',[
        'Use the monitor’s own menu to confirm the selected input. Record the exact warning, monitor model, and whether it appears before the Windows logo or only after Windows or a game opens.',
        'If it says No signal instead, select the correct input and check the video cable rather than changing the refresh rate.',
      ],'You can distinguish an unsupported video mode from a missing signal and tell when the warning starts.',['display']),
      step('monitor-range-supported-mode','Set a supported resolution and refresh rate',[
        'If a usable screen still shows the Windows desktop, open Settings → System → Display. Select the affected monitor, not the working one.',
        'Use a resolution the monitor’s manual supports; the Recommended setting is a useful starting point when it matches the monitor. In Advanced display, choose the same monitor and a refresh rate supported at that resolution. Change one setting at a time.',
        'Keep a change only if the affected monitor shows a stable picture. If it disappears during the confirmation countdown, let Windows revert; do not navigate blindly.',
      ],'The affected monitor shows a stable Windows desktop at a resolution and refresh rate it supports.',['displayResolution','displayRefresh']),
      step('monitor-range-recovery','Use low-resolution startup only if you can see the controls',[
        'If the warning starts when Windows loads and you can read its recovery menus, save open work first. If your device is encrypted, have its BitLocker recovery key available privately before restarting. Ask IT for help if it is a managed device or you do not have the key.',
        'From Windows Recovery, choose Troubleshoot → Advanced options → Startup Settings → Restart, then Enable low-resolution video. Set a supported mode when Windows appears and confirm it again after a normal restart.',
        'If the warning appears before Windows loads or no working display lets you read the menus, stop and contact INTA. Do not navigate blindly or force repeated shutdowns.',
      ],'A normal restart shows a stable picture, or INTA has the exact warning and when it appears.',['lowResolutionVideo','displayResolution','displayRefresh']),
    ];
  }else if(c.category==='display'){
    base.questions=['os'];base.title='Follow the picture from PC to monitor.';base.firstActions=['Check the monitor’s power and input selection.','Check both ends of the display cable.','Tell us whether the monitor says No signal or stays completely dark.'];
    base.steps=[step('display-input','Check the screen and input',['Use the monitor’s own menu to select the cable you connected: HDMI, DisplayPort or another labeled input.','Check its power light and plug connections.','If the PC has a separate graphics card, note which display port the cable uses.'],'The monitor shows its own menu and listens to the intended connection.',['display']),step('display-cable','Compare one part at a time',['Try a known-working cable or another monitor if you have one.','If using a laptop, disconnect an external display and check its built-in screen.','Note whether the computer makes normal startup sounds or shows keyboard lights.'],'The comparison narrows the issue to the screen, cable, output or computer.',['display']),step('display-wake','Check the display output',[isWindows(c)?'Press Windows + Ctrl + Shift + B once to restart the graphics driver; a beep or flicker may follow.':'Choose your operating system above for device-specific guidance.','If the screen remains blank, send INTA what you observed and any recent driver or hardware change.','Avoid repeatedly forcing shutdowns when work may still be running.'],'The picture returns or INTA has the results of the cable and output checks.',['display'])];
  }else if(chargeRoute){
    variant='windows-charge-'+chargeRoute;
    const limit=chargeRoute==='limit',sources=['windowsSmartCharging','windowsSlowCharging'];
    base.questions=['os','model'];
    base.title=limit?'Check whether Windows is holding the battery at a charge limit.':'Check whether the charger is supplying enough power.';
    base.firstActions=limit?['Check the battery status and the maker’s charge-limit setting.','Keep the current protection on while you identify it.','Check whether the laptop stays powered at its limit.']:['Save open work and read the battery status.','Check the approved charger and charging port for this exact model.','Test a direct connection without the dock.'];
    base.steps=[
      step('win-charge-status',limit?'Check for an active charge limit':'Read the charging status',[
        'Read the percent and the exact battery message while plugged in. In supporting Windows setups a heart on the battery icon can indicate Smart charging; other makers may show their limit in their own app.',
        'Compare what you see with the exact model’s official instructions. A percentage by itself does not prove a configured limit.',
        'If the battery is swollen or there is smoke, sparking, a burning smell or liquid damage, stop using the device instead of testing a charger.',
      ],'You recorded the status and know whether a charge limit is actually confirmed.',sources),
      step('win-charge-source','Compare a direct approved charger',[
        'If a documented charge limit is active and the battery holds steady, keep that protection on. There is no need to force a full charge just to test it.',
        'If the battery is dropping or the charger is not recognized, save work. With a local way to reconnect accessories, try the manufacturer-approved charger and cable directly in the model’s supported charging port, not through a dock.',
        'Do not assume any USB-C cable or charger can deliver the PC’s required power. Do not use a damaged cable or force a connector.',
      ],'You distinguished a confirmed limit from a charger, cable, dock, or device fault.',sources),
      step('win-charge-proof','Check that the original work stays powered',[
        'With the approved charger connected, note whether the status changes and whether the battery rises when below an active limit or holds at the verified limit. Compare during your usual light workload.',
        'If status stays unchanged with no confirmed limit, the battery keeps falling, or the laptop shuts down, stop that test and give INTA the charger rating, direct-versus-dock result and exact warning.',
      ],'The original workload stays powered, or the exact failed charging path is recorded.',sources),
    ];
    base.escalation='Tell INTA the model, exact battery message, charger rating and whether the approved charger worked directly. Leave firmware and driver changes until the charging path is identified.';
  }else if(c.category==='power'){
    const damage=/smok(?:e|ing)|spark|burning|swollen|liquid|spill/u.test(c.issue.toLowerCase());
    base.questions=['model'];base.title=damage?'Stop using the damaged equipment.':'Check the power path.';base.firstActions=damage?['Stop using the affected equipment.','Disconnect external power only if you can do so safely.','Tell INTA about the smell, spill, swelling or damage.']:['Check the outlet, power strip and cable.','Look for charging or power lights.','Note any beep or flashing-light pattern.'];
    base.steps=damage?[step('power-damage','Leave damaged parts alone',['Do not keep trying to start equipment that is smoking, sparking, swollen or liquid-damaged.','Do not open a power supply or puncture a battery.','Keep clear of an active electrical hazard and seek local emergency assistance if there is fire or immediate danger.'],'The damaged equipment is out of use while the situation is assessed.'),step('power-record','Describe the event',['Tell INTA the device model, what happened and whether it was connected to power.','Keep valuable files in mind; tell us if they have a separate backup.','Use the request controls below to arrange an assessment.'],'INTA can plan an appropriate hardware and data check.')]:[step('power-cable','Check external power',['Check that the cable or correct-rated charger is fully seated and the power strip is switched on.','Try an outlet you know works, if it is safe and accessible.','For a desktop, check the external power-supply switch; do not open the supply.'],'Power reaches the device or a particular outlet, adapter or cable is suspect.'),step('power-signs','Read the startup clues',['Press the normal power button once and observe lights, fans, beeps and the screen.','Record the exact beep or flashing pattern and the computer model.','If it sounds as though it starts but the screen is blank, use the Monitor & graphics guide.'],'You distinguish no power from a computer starting without a picture.',['display']),step('power-request','Match the replacement correctly',['Send INTA the computer model and the label from its charger or power supply, without serial numbers you do not need to share.','Connector shape alone does not establish electrical compatibility.','Ask for a checked replacement or diagnostic visit before purchasing parts.'],'The requested part can be checked against the real computer.')];
  }else if(c.category==='performance'&&excelConvertedCsv(c.issue)){
    base.title='Keep the original CSV and reimport the IDs as text.';
    base.intro='Excel can interpret identifiers as numbers when opening a CSV. Leading zeros or digits past the first 15 can be lost during that conversion.';
    base.questions=['os','app'];
    base.firstActions=['Do not save over the original CSV.','Check an untouched copy in a plain-text editor to see whether the original characters are still there.','If they are, import the ID column as Text before loading.'];
    const importPath=isWindows(c)?'In a new desktop Excel workbook, use Data → From Text/CSV if available.':'If your Excel version offers Data → From Text/CSV, use it in a new workbook. If it is missing in your version or on the web or mobile, keep the CSV unedited and ask for a desktop import option.';
    base.steps=[
      step('excel-csv-original','Check the original CSV before saving',[base.firstActions[0],'Open a copy in a plain-text editor and compare a known identifier with what Excel displayed. Keep the file private; don’t upload it to a converter.','If the original already contains the shortened value, find an untouched export, prior version or backup before proceeding.'],'You know whether the original still contains the full values.',['excelCsvText']),
      step('excel-csv-import','Import identifiers as Text before loading',[importPath,'Confirm the delimiter and choose Do not detect data types if offered. In Transform Data, verify the identifier columns are Text before loading.','If an automatic Changed Type step already converted the IDs, go back to the unchanged CSV and remove or replace that conversion before applying Text. Do not change a rounded value to Text and assume it is fixed.'],'Identifier columns preserve their original characters instead of being treated as numbers.',['excelCsvText']),
      step('excel-csv-verify','Compare the imported IDs and save a separate workbook',['Compare a leading-zero ID and a long ID with the original CSV, including every digit. Changing formatting now cannot recover digits that were already lost.','Save the verified result under a separate .xlsx filename. Keep the unchanged CSV as the source; if the original digits are missing, get them from the source system or backup, not by guessing.'],'The saved workbook retains exact IDs and the original CSV stays untouched.',['excelCsvText']),
    ];
    base.tools=[SOURCES.excelCsvText];
  }else if(managedWindowsUpdate(c)){
    base.title='Check who manages Windows Update.';
    base.intro='This notice can appear when an update setting is controlled by policy. It is not, by itself, an installation error.';
    base.questions=['os'];
    base.firstActions=['Keep the notice and note exactly which option is unavailable.','If this is a work or school PC, leave those settings in place and contact your IT support.','If an update actually failed, record its code separately from the banner.'];
    const readPolicy=c.os==='windows11'
      ?'Open Settings → Windows Update → Advanced options. If Configured update policies is visible, read it without changing anything.'
      :c.os==='windows10'
      ?'Open Settings → Update & Security → Windows Update. Note the exact label of the option you cannot use.'
      :'Choose your Windows version above to see the right Settings path.';
    base.steps=[
      step('update-policy-read','Read the update notice without changing settings',[readPolicy,'Look for an actual Failed entry in Update history and note its error or KB number separately. A banner may be present even when updates succeed.'],'You know whether this is a restricted setting, an update failure, or both.',['windowsUpdatePolicy']),
      step('update-policy-owner','Check who owns the update settings',['Work or school device: ask your IT team whether the restriction or timing is expected. Do not disconnect a work or school account, edit policy, or use a reset tool to remove the banner.','Personal device: if you recognize an old work enrollment or a past privacy/tuning tool, note it privately without changing it. The banner alone does not identify the source or prove active enrollment.','For help, include the affected option and error code if one exists. Keep organization names, account details and screenshots with private information out of the request.'],'The right person has enough information to review the setting while your device access stays intact.',['windowsUpdatePolicy']),
    ];
    base.tools=[SOURCES.windowsUpdatePolicy];
  }else if(appAudioVariant(c)){
    base.variant=appAudioVariant(c);
    base.questions=['os'];
    base.title='Check the sound in the affected app.';
    base.intro='When other apps still have sound, check the quiet app before changing drivers or restarting Windows audio.';
    base.firstActions=['Play a short sample in the affected app at a comfortable level.','Compare another app using the same speakers or headphones.','If nothing has sound or the device is missing, report that as a wider issue.'];
    base.steps=c.os==='unknown'?[
      step('app-audio-platform','Confirm which device has the sound problem',['Choose the operating system of the affected device above.','Check the app’s own mute button and, in a browser, whether the tab is muted.','Tell INTA whether another app can play through the same speakers or headphones.'],'You know whether the issue affects one app on the same output.'),
    ]:[
      step('app-audio-volume','Check only the affected app’s volume',[c.os==='windows11'?'With the app playing, open Settings → System → Sound → Volume mixer and look under Apps.':'With the app playing, right-click the Windows taskbar speaker and choose Open Volume Mixer. Look for that app’s slider.','Check the app, player or browser tab for its own mute control. If the app is not listed, start a short sample and check again before changing anything.','Unmute just the affected app at a comfortable volume. Leave the other sliders alone.'],'That app plays on the expected device, or its volume is ruled out.',['appAudio']),
      step('app-audio-output','Compare the app’s output with the working one',[c.os==='windows11'?'In Volume mixer, open the affected app’s row and check its Output device if shown. Choose the same working speakers or headphones, or Default if it already uses them.':'Check the app’s own Speaker or Output setting if it offers one. Select the same known-working output as the comparison app, not an unfamiliar device.','Test the same short sample again. If audio is silent in every app or the device is absent, stop treating it as a single-app problem.','If the comparison still works but this app is silent, report just the app name and output label. Do not reset every app, restart audio services during a call, or remove drivers for this check.'],'You have confirmed sound from that app or isolated the problem to it.',['appAudio']),
    ];
    base.escalation='Tell INTA which app is quiet, which one plays on the same output, and what the affected app showed for mute and output.';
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
  base.key=[c.category,c.os,c.browser,c.popup,c.model,c.connection,base.printer?.manufacturers.map(m=>m.id).join(',')||'',variant||base.variant||'',...base.steps.map(step=>step.id)].join('|');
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
  const guide=buildHelpGuide(context);
  const next=changed||guide.key!==state.guide.key?{context,guide,index:0,outcomes:{},resolved:false}:{...state,context,guide};
  return helpRequestContext(next,intent);
}

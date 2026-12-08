// Curated by task fit: reversible/built-in first, exact model or specialist tool
// only where it solves a different problem. No user input becomes a URL.
export const PICK_HOSTS = Object.freeze(['www.naps2.com','www.memtest.org','learn.microsoft.com','mail.google.com','outlook.live.com','www.icloud.com','www.waveform.com','crystalmark.info']);
export const PICK_MARKS = Object.freeze({printer:'▤',scan:'▧',network:'◉',security:'◈',browser:'◉',email:'✉',storage:'▣',diagnostic:'◇',display:'▱',settings:'⚙'});
const H = 'https://support.apple.com/';
const M = 'https://support.microsoft.com/en-us/windows/';
const tool=(label,url,mark,kind,detail)=>({label,url,mark,kind,detail});
const builtin=(label,url,mark,detail)=>tool(label,url,mark,'Built in',detail);
const guide=(label,url,mark,detail)=>tool(label,url,mark,'Official steps',detail);
const download=(label,url,mark,detail)=>tool(label,url,mark,'Official download page',detail);
const web=(label,url,mark,detail)=>tool(label,url,mark,'Online tool',detail);
const chromeDiagnostics=(detail)=>builtin('Chromebook Diagnostics','https://support.google.com/chromebook/answer/10566784','diagnostic',detail);
const appleDiagnostics=(detail)=>builtin('Apple Diagnostics',H+'en-us/102550','diagnostic',detail);
const win=c=>['windows11','windows10'].includes(c.os);
const knownDesktop=c=>win(c)||['macos','chromeos','linux'].includes(c.os);
const inputIssue=/\b(?:keyboard|mouse|touchpad|trackpad)\b/u;
export const isPeripheralIssue=issue=>inputIssue.test(issue.toLowerCase());
export const WINDOWS_INPUT_HELP=M+'hardware/input-devices/mouse-and-keyboard-problems-in-windows';
export function peripheralSource(c) {
  const issue=c.issue.toLowerCase();
  const mouse=/\bmouse\b/u.test(issue), pad=/\b(?:trackpad|touchpad)\b/u.test(issue);
  const keyboard=/\bkeyboard\b/u.test(issue);
  if(win(c))return 'inputWindows';
  // If a visitor names both devices, ask which one is affected before ranking.
  if((mouse||pad)&&keyboard)return null;
  if(c.os==='macos')return pad?'inputMacTrackpad':mouse?'inputMacMouse':
    /repeat|double.typ|repeated|duplicates/u.test(issue)?'inputMacRepeat':'inputMacKeyboard';
  if(c.os==='chromeos')return pad?'inputChromebookTouchpad':keyboard?'inputChromebookKeyboard':null;
  return null;
}
const PERIPHERAL_WHY=Object.freeze({
  inputWindows:'Check the device, connection and Windows settings before downloading drivers.',
  inputMacTrackpad:'Check scrolling direction, gestures or secondary click in Trackpad settings.',
  inputMacMouse:'Compare scrolling direction, tracking and secondary click in Mouse settings.',
  inputMacRepeat:'Compare one quick tap with holding a key. The repeat rate applies to holding a key.',
  inputMacKeyboard:'Check connection, Slow Keys, Mouse Keys and keyboard layout before replacing hardware.',
  inputChromebookTouchpad:'Check pointer movement, clicking and scrolling in the built-in touchpad controls.',
  inputChromebookKeyboard:'Check keyboard settings or try the troubleshooting steps for keys that do not work.',
});
const stop=c=>/smoke|spark|burning|swollen|liquid|spill/u.test(c.issue.toLowerCase());

export function selectHelpPicks(c,g,s) {
  const issue=c.issue.toLowerCase(), app=c.app.toLowerCase(), combined=issue+' '+app;
  const ref=(id,mark,detail)=>guide(s[id].label,s[id].url,mark,detail);
  if(stop(c)||g.steps[0]?.id==='disconnect'||g.steps[0]?.id==='storage-preserve'||/clicking|grinding|not detected|keeps disconnecting|i\/o error/u.test(issue)&&c.category==='storage')return [];
  if(c.category==='printer'){
    const driver=g.tools.map(t=>({...t,mark:'printer',kind:g.printer.match?'Exact model page':'Model lookup'}));
    const printing=win(c)&&/\b(?:queue|stuck|spooler)\b/u.test(issue)?ref('printerQueue','printer','Open the existing queue and clear only your own stuck job before touching the driver.'):c.os==='windows11'?builtin(
      /\boffline\b/u.test(issue)?'Windows Get Help: printer offline':'Windows Get Help: printer troubleshooting',
      /\boffline\b/u.test(issue)?M+'hardware/printer/troubleshooting-offline-printer-problems-in-windows':s.printerWindows.url,
      'printer','Use the built-in checks before reinstalling a driver.'):c.os==='windows10'?
      ref('printerQueue','printer','Check the Windows 10 print queue before reinstalling anything.'):c.os==='macos'?
      builtin('Mac Print Center',s.printerMac.url,'printer','See which job is stuck or paused before replacing the driver.'):null;
    if(/\bscan(?:ner|ning|s)?\b/u.test(issue)&&['windows11','windows10','macos','linux'].includes(c.os)){
      return [download('NAPS2','https://www.naps2.com/download','scan','Free scanning and multi-page searchable PDFs if the operating system already detects your scanner.'),...driver.slice(0,2)];
    }
    if(g.printer.match&&!/offline|queue|stuck/u.test(issue))return [...driver,...(printing?[printing]:[])];
    return [...(printing?[printing]:[]),...driver].slice(0,5);
  }
  if(c.category==='popup'||c.category==='malware'){
    if(c.category==='popup'&&c.popup!=='downloaded'){
      if(c.popup==='tab'){
        if(c.browser==='chrome')return [guide('Chrome unwanted pop-ups',s.chromeCleanup.url+(c.os==='android'?'?co=GENIE.Platform%3DAndroid':''),'browser','Close the fake tab and check pop-up permissions; a web warning does not prove infection.')];
        if(c.browser==='safari'&&['ios','macos'].includes(c.os))return [ref('safariPopups','browser','Use Safari’s built-in pop-up controls rather than installing a cleaner.')];
        return [];
      }
      const notification=g.steps.find(x=>x.id==='notification');
      const ids=notification?.sources??[];
      // Only pair an identified browser/device with the applicable settings guide.
      const id=c.os==='ios'?'iphoneNotifications':c.os==='android'||c.os==='mobile'?
        (ids.find(x=>['chromeAndroid','firefoxAndroid','operaAndroid'].includes(x))||'androidNotifications'):
        knownDesktop(c)&&c.browser!=='unknown'&&c.browser!=='other'?ids[0]:null;
      return id?[ref(id,'browser','Block the unwanted sender, not every notification. No scanner needed for a website permission.')]:[];
    }
    if(win(c)){
      const defender=builtin('Windows Security: Full scan',s.defender.url,'security','Start with the installed antivirus; use its own scan if another product manages protection.');
      return [defender,...(/adware|toolbar|redirect|hijack|unwanted program/u.test(issue)?[
        download('Malwarebytes AdwCleaner',s.adwcleaner.url,'security','Free, Windows-only second check for stubborn toolbars and browser hijackers. Review detections before cleaning.')
      ]:[])];
    }
    if(c.os==='macos')return [ref('safariPopups','security','Apple’s steps address unexpected downloads, extensions and persistent pop-ups without a Windows scanner.')];
    if(c.os==='android')return [guide('Android Play Protect & Safe Mode',s.chromeCleanup.url+'?co=GENIE.Platform%3DAndroid','security','Check Play Protect and use Safe Mode to isolate a recently installed app.')];
    return [];
  }
  if(c.category==='wifi'){
    const local=c.os==='windows11'?builtin('Windows Get Help: network troubleshooter',s.wifi.url,'network','Windows checks where connectivity stops without requiring a third-party download.'):
      c.os==='windows10'?ref('wifi','network','Use the Windows 10 network troubleshooter and compare another device first.'):
      c.os==='macos'?builtin('Mac Wireless Diagnostics',H+'en-us/101588','network','Runs local Wi-Fi checks without changing your network settings.'):
      c.os==='chromeos'?chromeDiagnostics('Check the active connection with the built-in connectivity scan.'):
      c.os==='ios'?guide('iPhone & iPad Wi-Fi checks',H+'en-us/111786','network','Compare the same network on another device before resetting settings.'):null;
    const latency=/bufferbloat|latency|\bping\b|lag.{0,20}(?:upload|download)|(?:upload|download).{0,20}lag/u.test(issue);
    const test=latency?web('Waveform Bufferbloat Test','https://www.waveform.com/tools/bufferbloat','network','Compares idle and loaded latency. Run only if connected; this uses data and briefly loads the connection.'):null;
    return [test,local].filter(Boolean);
  }
  if(c.category==='email'){
    if(/gmail/u.test(combined))return [web('Gmail on the web','https://mail.google.com/','email','Check whether the mailbox works separately from the mail app.')];
    if(/icloud/u.test(combined))return [web('iCloud Mail','https://www.icloud.com/mail/','email','Check the mailbox outside Apple Mail without removing the account from your device.')];
    if(/outlook\.com|hotmail|live\.com/u.test(combined))return [web('Outlook.com webmail','https://outlook.live.com/mail/','email','Check your personal Microsoft mailbox outside the desktop app.'),ref('outlookWeb','email','Check quota and delivery issues specific to Outlook.com.')];
    if(/\boutlook\b/u.test(combined))return [ref('outlook','email','Follow the correct path for new or classic Outlook before removing a profile.')];
    return [];
  }
  if(c.category==='storage'){
    if(win(c)&&/\b(?:smart|ssd|hdd|hard drive)\b/u.test(issue)&&!/full|space/u.test(issue))
      return [download('CrystalDiskInfo','https://crystalmark.info/en/software/crystaldiskinfo/','storage','Read SMART health on a drive that is still working normally. Stop testing a noisy or disappearing drive.')];
    return win(c)?[builtin('Windows Storage settings',s.performance.url,'storage','See what uses space before deleting anything or running a cleaner.')]:[];
  }
  if(c.category==='display')return win(c)?[ref('display','display','Use the section that matches your blank screen or missing display; avoid random driver downloads.')]:[];
  if(c.category==='power')return c.os==='macos'&&/battery|charging/u.test(issue)&&!/won.t (?:turn|power|start)|no power/u.test(issue)?[appleDiagnostics('For a Mac that still starts, check for a hardware fault and save any reference code.')]:[];
  if(c.category==='memory'||c.category==='hardware'){
    if(c.os==='macos')return [appleDiagnostics('Use the built-in hardware test and save any reference code for INTA.')];
    if(c.os==='chromeos')return [chromeDiagnostics('Check memory, CPU and battery before replacing a part.')];
    if(c.category==='memory'&&/crash|error|unstable|freeze|failed|blue screen/u.test(issue)&&(win(c)||c.os==='linux'))
      return [download('Memtest86+','https://www.memtest.org/','diagnostic','Use an empty spare USB to run a standalone memory test. Creating the boot USB can erase it.')];
    if(c.category==='memory')return [ref('memory','diagnostic','Check form factor and generation, then confirm supported capacity with your exact device manual.')];
    return [];
  }
  if(c.category==='performance'){
    if(isPeripheralIssue(issue)){
      const id=peripheralSource(c);
      return id?[ref(id,'settings',PERIPHERAL_WHY[id])]:[];
    }
    if(win(c)&&/which process|background process|high cpu|high memory|high ram|cpu spike/u.test(issue))return [
      download('Microsoft Sysinternals Process Explorer','https://learn.microsoft.com/en-us/sysinternals/downloads/process-explorer','diagnostic','Inspect a busy process and its parent without ending it. Check the publisher’s supported Windows versions first.')];
    if(win(c))return [builtin('Windows Task Manager',s.performance.url,'diagnostic','See which app is using CPU, memory or disk before disabling anything.')];
    if(c.os==='macos')return [builtin('Mac Activity Monitor',H+'guide/activity-monitor/view-cpu-activity-actmntr43452/mac','diagnostic','Check CPU and memory pressure without installing a cleaner.')];
    if(c.os==='chromeos')return [chromeDiagnostics('Check CPU and memory without installing anything.')];
  }
  return [];
}

export function makePickLink(doc,pick,safeURL) {
  const href=pick&&safeURL(pick.url);
  if(!href)return null;
  const link=doc.createElement('a');link.className='inta-pick-link';link.href=href;link.target='_blank';link.rel='noopener noreferrer';
  const mark=doc.createElement('span');mark.className='inta-pick-mark';mark.setAttribute('aria-hidden','true');mark.textContent=PICK_MARKS[pick.mark]||'•';
  const label=doc.createElement('span');label.textContent=pick.label;
  const context=doc.createElement('span');context.className='inta-pick-kind';context.textContent=pick.kind+' · New tab';
  link.append(mark,label,context);
  return link;
}

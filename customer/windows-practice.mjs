/** Windows 11-inspired local practice workspace. Never reads a mailbox or OS settings. */
export const WINDOWS_APPS=Object.freeze({
  browser:{label:'Browser',icon:'globe',tone:'ocean',aliases:'internet edge chrome web'},
  help:{label:'Get Help',icon:'help',tone:'violet',aliases:'support troubleshoot'},
  printer:{label:'Printers & scanners',icon:'print',tone:'steel',aliases:'printer offline scanner settings'},
  email:{label:'Outlook practice',icon:'mail',tone:'blue',aliases:'mail email inbox calendar send sync'},
  notes:{label:'Notepad',icon:'document',tone:'blue',aliases:'notes text'},
  paint:{label:'Paint',icon:'paint',tone:'coral',aliases:'draw picture'},
  calculator:{label:'Calculator',icon:'calculator',tone:'steel',aliases:'calculate maths'},
  environment:{label:'Settings',icon:'settings',tone:'steel',aliases:'personalize computer clock display'},
  display:{label:'Screensavers',icon:'display',tone:'violet',aliases:'screensaver sleep display'},
  'time-capsule':{label:'Time Capsule',icon:'folder',tone:'amber',aliases:'classic screensavers films animation'},
  arcade:{label:'Games',icon:'games',tone:'mint',aliases:'arcade play'},
  emulator:{label:'Vintage computer',icon:'computer',tone:'steel',aliases:'virtual machine emulator'},
  explorer:{label:'File Explorer',icon:'folder',tone:'amber',aliases:'documents folders files downloads storage'},
  network:{label:'Quick Settings',icon:'wifi',tone:'ocean',aliases:'network internet wifi airplane wireless'},
});
export const PINNED_WINDOWS_APPS=Object.freeze(['explorer','email','browser','environment']);
export const isModernWindows=os=>os==='windows'||os==='windows-11';
const esc=value=>String(value??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const terms=value=>String(value??'').toLowerCase().trim().replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(Boolean);
export function matchingWindowsApps(query){
  const words=terms(query);
  return Object.keys(WINDOWS_APPS).filter(id=>words.every(word=>(WINDOWS_APPS[id].label+' '+WINDOWS_APPS[id].aliases).toLowerCase().includes(word)));
}
export function fluent(name,tone='blue'){
  return `<span class="ws-fluent ws-fluent-${tone}" aria-hidden="true"><i style="--fluent:url('./assets/workstation/fluent/${name}.svg')"></i></span>`;
}
export function windowsMark(id){const app=WINDOWS_APPS[id];return app?fluent(app.icon,app.tone):'';}
function shortcut(id,where=''){
  const app=WINDOWS_APPS[id];
  return `<button type="button" data-ws-app="${id}" ${where} aria-label="${esc(app.label)}" title="${esc(app.label)}"><span class="win-shortcut-art">${windowsMark(id)}</span><span>${esc(app.label)}</span></button>`;
}
export function installWindowsShell(root){
  const desktop=root.querySelector('.ws-desktop-icons'),menu=root.querySelector('.ws-start-menu'),taskbar=root.querySelector('.ws-taskbar');
  desktop.insertAdjacentHTML('afterend',`<div class="win-desktop-shortcuts">${['explorer','email','printer','help','time-capsule'].map(id=>shortcut(id)).join('')}</div><div class="win-practice-badge" aria-hidden="true">INTA LAB <span>Windows 11 practice desktop</span></div>`);
  menu.insertAdjacentHTML('afterbegin',`<div class="win-start-content"><label class="win-search">${fluent('search','plain')}<input type="search" aria-label="Search practice apps and settings" placeholder="Search apps and settings" maxlength="80" data-win-query autocomplete="off"></label><div class="win-start-label"><b>Pinned apps</b><span>Practice workspace</span></div><div class="win-start-grid">${Object.keys(WINDOWS_APPS).map(id=>shortcut(id,'data-win-result')).join('')}</div><p data-win-no-results role="status" hidden>No matching practice apps.</p><div class="win-start-footer">${fluent('person','plain')}<span>Local practice session</span><button type="button" data-ws-action="show-desktop">Show desktop</button></div></div>`);
  taskbar.querySelector('.ws-start').insertAdjacentHTML('afterend',`<div class="win-task-pinned"><button type="button" data-ws-action="win-search" aria-label="Taskbar search" title="Search">${fluent('search','plain')}</button>${PINNED_WINDOWS_APPS.map(id=>shortcut(id,'data-win-pin')).join('')}</div>`);
  taskbar.querySelector('.ws-screen-expand').insertAdjacentHTML('beforebegin',`<button class="win-quick" type="button" data-ws-app="network" aria-label="Quick Settings" title="Quick Settings">${fluent('wifi','plain')}</button>`);
  const query=menu.querySelector('[data-win-query]'),results=[...menu.querySelectorAll('[data-win-result]')];
  function update(){
    const visible=new Set(matchingWindowsApps(query.value));
    for(const result of results)result.hidden=!visible.has(result.dataset.wsApp);
    menu.querySelector('[data-win-no-results]').hidden=visible.size!==0;
    menu.querySelector('.win-start-label b').textContent=query.value.trim()?'Search results':'Pinned apps';
  }
  query.addEventListener('input',update);
  query.addEventListener('keydown',event=>{
    if(event.key!=='Enter')return;
    event.preventDefault();
    results.find(result=>!result.hidden)?.click();
  });
  return {focusSearch(){query.value='';update();query.focus({preventScroll:true});}};
}
const MAIL_SUPPORT='https://support.microsoft.com/en-us/outlook/i-can-t-send-or-receive-messages-in-outlook';
const OUTLOOK_GUIDE='https://support.microsoft.com/en-us/outlook/getstarted/getting-started-with-the-new-outlook-for-windows';
const OUTLOOK_VERSIONS='https://support.microsoft.com/en-us/outlook/getstarted/what-version-of-outlook-do-i-have';
const WINDOWS_GUIDE='https://support.microsoft.com/en-us/windows/experience/personalization/customize-the-taskbar-in-windows';
const DOCUMENTS=Object.freeze([
  {id:'first',folder:'inbox',name:'INTA practice desk',subject:'Welcome to your practice inbox',time:'9:41 AM',summary:'This inbox contains examples, not personal mail.',body:'Find Inbox, Drafts and Outbox in the folder list. The same folder names can help you describe where a real Outlook problem is happening.',symptom:''},
  {id:'received',folder:'inbox',name:'Example sender',subject:'A message arrived on another device',time:'Yesterday',summary:'Compare the app and webmail before changing anything.',body:'If webmail has the new message but the desktop app does not, describe what you see in each place. That distinction helps narrow down an app sync problem.',symptom:'Outlook messages appear in webmail but not in the Windows app.'},
  {id:'draft',folder:'drafts',name:'You (practice)',subject:'Example draft',time:'Yesterday',summary:'A draft has not been sent.',body:'Items here are saved drafts. If you clicked Send and expected a message to go out, check whether it appears in Outbox or Sent Items in your real email app.',symptom:''},
  {id:'out',folder:'outbox',name:'Practice recipient',subject:'Message stuck in Outbox',time:'10:02 AM',summary:'A message is waiting to leave the app.',body:'An Outbox item can mean Outlook is offline, syncing, or waiting on a large attachment. Check webmail first, and do not delete your only copy.',symptom:'A message is stuck in the Outlook Outbox. I would like help checking whether Outlook is offline or unable to send.'},
]);
const FOLDERS=Object.freeze({inbox:'Inbox',drafts:'Drafts',outbox:'Outbox'});
const guideLink=(href,label)=>`<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;
export function windowsPracticeContent(app){
  if(app==='email')return `<div class="win-practice-app win-mail"><div class="win-app-banner"><strong>Outlook practice</strong><span>Sample mail only · no account connected</span></div><div class="win-mail-tabs" aria-label="Outlook ribbon"><span>Home</span><b>Mail</b>${guideLink(OUTLOOK_VERSIONS,'Compare real Outlook screens')}</div><div class="win-mail-body"><nav class="win-mail-folders" aria-label="Mail folders">${Object.entries(FOLDERS).map(([id,label])=>`<button type="button" data-win-folder="${id}">${fluent(id==='outbox'?'send':'mail','plain')}${label}</button>`).join('')}</nav><div class="win-mail-items" aria-label="Sample messages"></div><section class="win-mail-reading" aria-label="Reading pane"></section></div><div class="win-mail-status">${guideLink(MAIL_SUPPORT,'Official send/receive help')} ${guideLink(OUTLOOK_GUIDE,'Learn new Outlook')} <button type="button" data-ws-app="email-support">Describe your email problem</button></div></div>`;
  if(app==='explorer')return `<div class="win-practice-app win-explorer"><div class="win-app-banner"><strong>File Explorer</strong><span>Practice files · your device stays untouched</span></div><div class="win-explorer-address">${fluent('folder','amber')} <span>Home <b>›</b> <strong data-win-location>Documents</strong></span></div><nav aria-label="Example locations"><button type="button" data-win-directory="Documents">Documents</button><button type="button" data-win-directory="Downloads">Downloads</button><button type="button" data-win-directory="This PC">This PC</button></nav><div class="win-explorer-files" aria-live="polite"></div><button type="button" data-win-help="data-recovery">Get help finding files</button></div>`;
  if(app==='network')return `<div class="win-practice-app win-network"><div class="win-app-banner"><strong>Quick Settings</strong><span>Practice controls · not your network</span></div><div class="win-network-tile">${fluent('wifi','ocean')} <b>Wi-Fi</b><span>On (example)</span></div><p>On a Windows 11 PC, the network, sound, and battery area opens Quick Settings. This site can’t see or change your Wi-Fi settings.</p><button type="button" data-win-help="wifi">Troubleshoot Wi-Fi</button> ${guideLink(WINDOWS_GUIDE,'See Microsoft’s Quick Settings screenshot')}</div>`;
  return null;
}
export function mountWindowsPractice(app,root,{onHelp=()=>{}}={}){
  if(app==='email'){
    const list=root.querySelector('.win-mail-items'),reading=root.querySelector('.win-mail-reading');
    let folder='inbox',current='first';
    function render(){
      for(const button of root.querySelectorAll('[data-win-folder]'))button.setAttribute('aria-pressed',String(button.dataset.winFolder===folder));
      const items=DOCUMENTS.filter(message=>message.folder===folder);
      list.innerHTML=items.map(m=>`<button type="button" aria-pressed="${m.id===current}" data-win-message="${m.id}"><small>${esc(m.name)}</small><strong>${esc(m.subject)}</strong><span>${esc(m.summary)}</span><time>${esc(m.time)}</time></button>`).join('');
      const selected=items.find(m=>m.id===current);
      reading.innerHTML=selected?`<h3>${esc(selected.subject)}</h3><div class="win-mail-from">${fluent('person','violet')} <span>${esc(selected.name)}<small>Sample message</small></span></div><p>${esc(selected.body)}</p>${selected.symptom?'<button type="button" data-win-help="email">This looks like my problem</button>':''}`:'<p>Select a sample message to read it.</p>';
    }
    root.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(button?.dataset.winFolder&&Object.hasOwn(FOLDERS,button.dataset.winFolder)){
        folder=button.dataset.winFolder;current=DOCUMENTS.find(m=>m.folder===folder)?.id;render();
      }else if(button?.dataset.winMessage&&DOCUMENTS.some(m=>m.id===button.dataset.winMessage&&m.folder===folder)){
        current=button.dataset.winMessage;render();[...list.querySelectorAll('button')].find(b=>b.dataset.winMessage===current)?.focus({preventScroll:true});
      }else if(button?.dataset.winHelp==='email'){
        const record=DOCUMENTS.find(m=>m.id===current);
        if(record?.symptom)onHelp({topic:'email',model:'Microsoft Outlook',message:record.symptom});
      }
    });
    render();
  }
  if(app==='explorer'){
    const samples={'Documents':['Example note.txt','Project checklist.pdf'],'Downloads':['Example installer (not executable)','Example photo.jpg'],'This PC':['Local Disk (C:) · Example','USB Drive (E:) · Example']};
    const files=root.querySelector('.win-explorer-files'),location=root.querySelector('[data-win-location]');
    function render(key){
      location.textContent=key;
      for(const b of root.querySelectorAll('[data-win-directory]'))b.setAttribute('aria-pressed',String(b.dataset.winDirectory===key));
      files.innerHTML=`<ul>${samples[key].map(file=>`<li>${fluent('document','plain')}${esc(file)}</li>`).join('')}</ul>`;
    }
    root.addEventListener('click',event=>{const button=event.target.closest('button');if(button?.dataset.winDirectory&&Object.hasOwn(samples,button.dataset.winDirectory))render(button.dataset.winDirectory);else if(button?.dataset.winHelp)onHelp({topic:'files',message:'I need help finding files on my Windows computer.'});});
    render('Documents');
  }
  if(app==='network')root.addEventListener('click',event=>{if(event.target.closest('[data-win-help=wifi]'))onHelp({topic:'wifi',message:'My Wi-Fi or internet is not working in Windows.'});});
}

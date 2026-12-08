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
  desktop.insertAdjacentHTML('afterend',`<div class="win-desktop-shortcuts">${['explorer','email','printer','help'].map(id=>shortcut(id)).join('')}</div><div class="win-practice-badge" aria-hidden="true">INTA LAB <span>Windows 11 practice desktop</span></div>`);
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
const OUTLOOK_SENT='https://support.microsoft.com/en-us/outlook/view-sent-email';
const OUTLOOK_JUNK='https://support.microsoft.com/en-us/outlook/filter-junk-email-and-spam-in-outlook';
const OUTLOOK_VERSIONS='https://support.microsoft.com/en-us/outlook/getstarted/what-version-of-outlook-do-i-have';
const PRINTER_GUIDE='https://support.microsoft.com/en-us/windows/hardware/printer/troubleshooting-offline-printer-problems-in-windows';
const EXPLORER_GUIDE='https://support.microsoft.com/en-us/windows/experience/fileexplorer/file-explorer-in-windows';
const WIFI_GUIDE='https://support.microsoft.com/en-gb/windows/experience/connectivity-networking/fix-wi-fi-connection-issues-in-windows';
const WINDOWS_GUIDE='https://support.microsoft.com/en-us/windows/experience/personalization/customize-the-taskbar-in-windows';
const DOCUMENTS=Object.freeze([
  {id:'first',folder:'inbox',name:'INTA practice desk',subject:'Welcome to your practice inbox',time:'9:41 AM',summary:'This inbox contains examples, not personal mail.',body:'Use Inbox, Drafts, Outbox, Sent Items and Junk Email to pinpoint where a real Outlook problem is happening.',symptom:''},
  {id:'received',folder:'inbox',name:'Example sender',subject:'A message arrived on another device',time:'Yesterday',summary:'Compare the app and webmail before changing anything.',body:'If webmail has the new message but the desktop app does not, describe what you see in each place. That distinction helps narrow down an app sync problem.',symptom:'Outlook messages appear in webmail but not in the Windows app.'},
  {id:'draft',folder:'drafts',name:'You (practice)',subject:'Example draft',time:'Yesterday',summary:'A draft has not been sent.',body:'Items here are saved drafts. If you clicked Send and expected a message to go out, check whether it appears in Outbox or Sent Items in your real email app.',symptom:''},
  {id:'out',folder:'outbox',name:'Practice recipient',subject:'Message stuck in Outbox',time:'10:02 AM',summary:'A message is waiting to leave the app.',body:'An Outbox item can mean Outlook is offline, syncing, or waiting on a large attachment. Check webmail first, and do not delete your only copy.',symptom:'A message is stuck in the Outlook Outbox. I would like help checking whether Outlook is offline or unable to send.'},
  {id:'sent',folder:'sent',name:'Practice recipient',subject:'Sent, but not received',time:'10:04 AM',summary:'Sent Items is not proof the recipient got it.',body:'A copy in Sent Items means Outlook saved a sent copy. It does not show whether the other person received or read it. Check the address and look for a delivery failure notice before sending another copy.',symptom:'My message appears in Outlook Sent Items, but the recipient says it did not arrive.',guide:[OUTLOOK_SENT,'Find sent messages in Outlook']},
  {id:'junk',folder:'junk',name:'Example sender',subject:'An expected message is in Junk Email',time:'10:09 AM',summary:'Check the sender before marking a message safe.',body:'If you recognize the sender and expected the message, compare the address with a known contact before marking it not junk. For suspicious mail, leave the links and attachments unopened. This practice message has neither.',symptom:'An expected message landed in Outlook Junk Email instead of the Inbox, and I want help checking it safely.',guide:[OUTLOOK_JUNK,'Microsoft’s Junk Email guidance']},
]);
const FOLDERS=Object.freeze({inbox:'Inbox',drafts:'Drafts',outbox:'Outbox',sent:'Sent Items',junk:'Junk Email'});
const guideLink=(href,label)=>`<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;
export function windowsPracticeContent(app){
  if(app==='email')return `<div class="win-practice-app win-mail"><div class="win-app-banner"><strong>Outlook practice</strong><span>Sample mail only · no account connected</span></div><div class="win-mail-tabs" aria-label="Outlook ribbon"><span>Home</span><b>Mail</b>${guideLink(OUTLOOK_VERSIONS,'Compare real Outlook screens')}</div><div class="win-mail-body"><nav class="win-mail-folders" aria-label="Mail folders">${Object.entries(FOLDERS).map(([id,label])=>`<button type="button" data-win-folder="${id}">${fluent(['outbox','sent'].includes(id)?'send':id==='junk'?'folder':'mail','plain')}${label}</button>`).join('')}</nav><div class="win-mail-items" aria-label="Sample messages"></div><section class="win-mail-reading" aria-label="Reading pane"></section></div><div class="win-mail-status">${guideLink(MAIL_SUPPORT,'Official send/receive help')} ${guideLink(OUTLOOK_GUIDE,'Learn new Outlook')} <button type="button" data-ws-app="email-support">Describe your email problem</button></div></div>`;
  if(app==='explorer')return `<div class="win-practice-app win-explorer"><div class="win-app-banner"><strong>File Explorer</strong><span>Practice files · your device stays untouched</span></div><div class="win-explorer-address">${fluent('folder','amber')} <span>Home <b>›</b> <strong data-win-location>Documents</strong></span></div><nav aria-label="Example locations"><button type="button" data-win-directory="Documents">Documents</button><button type="button" data-win-directory="Downloads">Downloads</button><button type="button" data-win-directory="This PC">This PC</button></nav><div class="win-explorer-search"><input type="search" data-win-file-search aria-label="Search practice Documents" maxlength="100" autocomplete="off" placeholder="Search Documents"><button type="button" data-win-clear-search hidden>Clear search</button></div><p class="win-explorer-status" data-win-file-status role="status"></p><div class="win-explorer-files"></div><button type="button" data-win-help="data-recovery">Get help finding files</button> ${guideLink(EXPLORER_GUIDE,'Microsoft File Explorer help')}</div>`;
  if(app==='printer')return `<div class="win-practice-app win-printer"><div class="win-app-banner"><strong>Printers &amp; scanners</strong><span>Practice queue · no real printer connected</span></div><div class="win-printer-device">${windowsMark('printer')}<div><b>INTA Practice Printer</b><span>Offline (example)</span></div></div><button type="button" data-win-print-toggle aria-expanded="false">Open print queue</button><section data-win-print-queue aria-label="Sample print queue" hidden><p data-win-print-status role="status">1 sample job waiting</p><div data-win-print-job><b>Practice document.pdf</b><span>Waiting for printer</span><button type="button" data-win-print-cancel>Cancel sample job</button></div><button type="button" data-win-print-restore hidden>Restore sample job</button></section><div class="win-printer-help"><button type="button" data-win-help="printer">Troubleshoot this example</button> ${guideLink(PRINTER_GUIDE,'Microsoft printer help')}</div></div>`;
  if(app==='network')return `<div class="win-practice-app win-network"><div class="win-app-banner"><strong>Quick Settings</strong><span>Practice controls · not your network</span></div><button type="button" class="win-network-tile" data-win-wifi aria-label="Practice Wi-Fi" aria-pressed="true"><span class="win-network-icon">${fluent('wifi','ocean')}</span><b>Wi-Fi</b><span data-win-wifi-label>On</span></button><div class="win-network-scenes" role="group" aria-label="Practice connection examples"><button type="button" data-win-network="online" aria-pressed="true">Internet available</button><button type="button" data-win-network="limited" aria-pressed="false">No Internet</button></div><div class="win-network-reading" role="status"><b data-win-network-status></b><p data-win-network-detail></p></div><button type="button" data-win-help="wifi">Troubleshoot this example</button> ${guideLink(WIFI_GUIDE,'Microsoft Wi-Fi help')} · ${guideLink(WINDOWS_GUIDE,'Compare real Quick Settings')}</div>`;
  return null;
}
export function mountWindowsPractice(app,root,{onHelp=()=>{}}={}){
  if(app==='email'){
    const list=root.querySelector('.win-mail-items'),reading=root.querySelector('.win-mail-reading');
    let folder='inbox',current=null,items=[],rows=[];
    const selectionByFolder=new Map();
    function renderReading(){
      const selected=items.find(m=>m.id===current);
      reading.innerHTML=selected?`<h3>${esc(selected.subject)}</h3><div class="win-mail-from">${fluent('person','violet')} <span>${esc(selected.name)}<small>Sample message</small></span></div><p>${esc(selected.body)}</p>${selected.guide?guideLink(...selected.guide):''}${selected.symptom?'<button type="button" data-win-help="email">This looks like my problem</button>':''}`:'<p>Select a sample message to read it.</p>';
    }
    function renderFolder(){
      for(const button of root.querySelectorAll('[data-win-folder]'))button.setAttribute('aria-pressed',String(button.dataset.winFolder===folder));
      items=DOCUMENTS.filter(message=>message.folder===folder);
      current=selectionByFolder.get(folder)??items[0]?.id;
      list.innerHTML=items.map(m=>`<button type="button" aria-pressed="${m.id===current}" data-win-message="${m.id}"><small>${esc(m.name)}</small><strong>${esc(m.subject)}</strong><span>${esc(m.summary)}</span><time>${esc(m.time)}</time></button>`).join('');
      rows=[...list.querySelectorAll('[data-win-message]')];
      renderReading();
    }
    function chooseMessage(id){
      if(id===current||!items.some(m=>m.id===id))return;
      current=id;
      selectionByFolder.set(folder,id);
      for(const row of rows)row.setAttribute('aria-pressed',String(row.dataset.winMessage===current));
      renderReading();
    }
    root.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(button?.dataset.winFolder&&Object.hasOwn(FOLDERS,button.dataset.winFolder)){
        if(folder!==button.dataset.winFolder){folder=button.dataset.winFolder;renderFolder();}
      }else if(button?.dataset.winMessage){
        chooseMessage(button.dataset.winMessage);
      }else if(button?.dataset.winHelp==='email'){
        const record=items.find(m=>m.id===current);
        if(record?.symptom)onHelp({topic:'email',model:'Microsoft Outlook',message:record.symptom});
      }
    });
    root.addEventListener('keydown',event=>{
      if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
      const index=rows.indexOf(event.target);
      if(index<0)return;
      const last=rows.length-1;
      const next=event.key==='ArrowDown'?Math.min(last,index+1):event.key==='ArrowUp'?Math.max(0,index-1)
        :event.key==='Home'?0:event.key==='End'?last:null;
      if(next===null)return;
      event.preventDefault();
      const target=rows[next];
      chooseMessage(target.dataset.winMessage);
      target.focus();
    });
    renderFolder();
  }
  if(app==='explorer'){
    const samples={'Documents':['Example note.txt','Project checklist.pdf'],'Downloads':['Example installer (not executable)','Example photo.jpg'],'This PC':['Local Disk (C:) · Example','USB Drive (E:) · Example']};
    const files=root.querySelector('.win-explorer-files'),location=root.querySelector('[data-win-location]');
    const search=root.querySelector('[data-win-file-search]'), status=root.querySelector('[data-win-file-status]');
    const clear=root.querySelector('[data-win-clear-search]');
    let active='Documents';
    function render(){
      const query=search.value.trim().toLocaleLowerCase('en-US');
      const locations=active==='This PC'&&query?Object.keys(samples):[active];
      const matches=locations.flatMap(folder=>samples[folder].filter(name=>name.toLocaleLowerCase('en-US').includes(query)).map(name=>({folder,name})));
      clear.hidden=!search.value;
      status.textContent=query?matches.length?`${matches.length} practice ${matches.length===1?'match':'matches'}`:'No matching practice files.': '';
      files.innerHTML=matches.length?`<ul>${matches.map(file=>`<li>${fluent('document','plain')}<span>${esc(file.name)}</span>${active==='This PC'&&query?`<small>${esc(file.folder)}</small>`:''}</li>`).join('')}</ul>`:'';
    }
    function setLocation(key){
      active=key;
      location.textContent=key;
      search.value='';
      search.placeholder=`Search ${key}`;
      search.setAttribute('aria-label',`Search practice ${key}`);
      for(const button of root.querySelectorAll('[data-win-directory]'))button.setAttribute('aria-pressed',String(button.dataset.winDirectory===key));
      render();
    }
    search.addEventListener('input',render);
    root.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(button?.dataset.winDirectory&&Object.hasOwn(samples,button.dataset.winDirectory)&&active!==button.dataset.winDirectory)setLocation(button.dataset.winDirectory);
      else if(button===clear){search.value='';render();search.focus();}
      else if(button?.dataset.winHelp==='data-recovery')onHelp({topic:'files',message:'I need help finding files on my Windows computer.'});
    });
    setLocation(active);
  }
  if(app==='printer'){
    const toggle=root.querySelector('[data-win-print-toggle]'),queue=root.querySelector('[data-win-print-queue]'),job=root.querySelector('[data-win-print-job]');
    const cancel=root.querySelector('[data-win-print-cancel]'),restore=root.querySelector('[data-win-print-restore]');
    const status=root.querySelector('[data-win-print-status]');
    let queued=true;
    function updateJob(value){
      queued=value;
      job.hidden=!queued;
      restore.hidden=queued;
      status.textContent=queued?'1 sample job waiting':'Sample job canceled. The queue is empty, but the example printer is still offline.';
      (queued?cancel:restore).focus();
    }
    root.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(button===toggle){
        queue.hidden=!queue.hidden;
        toggle.setAttribute('aria-expanded',String(!queue.hidden));
        toggle.textContent=queue.hidden?'Open print queue':'Hide print queue';
      }else if(button===cancel)updateJob(false);
      else if(button===restore)updateJob(true);
      else if(button?.dataset.winHelp==='printer')onHelp({topic:'printer',message:queued?'Windows shows my printer is offline and a document is stuck in the print queue.':'My printer still shows offline in Windows even though the print queue is empty.'});
    });
  }
  if(app==='network'){
    const toggle=root.querySelector('[data-win-wifi]'), options=[...root.querySelectorAll('[data-win-network]')];
    const cases={
      online:['Connected · Internet available','The example PC can reach the internet. If one app fails on your real PC, check another app or site before changing Wi-Fi.','Windows shows Wi-Fi and internet connected, but an app or website still fails.'],
      limited:['Connected · No Internet','The example PC joined Wi-Fi, but Windows cannot reach the internet. Try another device on the same network to see whether it is affected too.','Windows shows Connected, No Internet on my Wi-Fi network.'],
      off:['Wi-Fi off','The practice PC is not using Wi-Fi. On a real PC that should use Wi-Fi, check the Wi-Fi control in Quick Settings first.','Wi-Fi appears off in Windows Quick Settings, and I need help connecting.'],
    };
    let enabled=true, scene='online';
    const activeCase=()=>cases[enabled?scene:'off'];
    function render(){
      const [status,detail]=activeCase();
      toggle.setAttribute('aria-pressed',String(enabled));
      toggle.querySelector('[data-win-wifi-label]').textContent=enabled?'On':'Off';
      for(const button of options){
        button.disabled=!enabled;
        button.setAttribute('aria-pressed',String(button.dataset.winNetwork===scene));
      }
      root.querySelector('[data-win-network-status]').textContent=status;
      root.querySelector('[data-win-network-detail]').textContent=detail;
    }
    root.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(button===toggle){enabled=!enabled;render();}
      else if(enabled&&options.includes(button)){scene=button.dataset.winNetwork;render();}
      else if(button?.dataset.winHelp==='wifi')onHelp({topic:'wifi',message:activeCase()[2]});
    });
    render();
  }
}

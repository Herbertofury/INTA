import {PARTS_SERVICES} from './parts-request.mjs';
import {mountAccountSaves} from './account-saves.mjs';
import {mountDeskLamp} from './interactive-desk-lamp.mjs';
import {createActivityHistory} from './activity-bubbles.mjs';
import {mountSharedActivity} from './shared-activity.mjs';
import {mountMascot,CHARACTERS as COMPANION_CATALOG} from './mascot.js';
import {enhanceChoice, markedOptions, mountInlineGuidance} from './dialog-tools.mjs';
import {printerDraftConflict} from './help-data.mjs';
import {DEFAULT_SETTINGS,SERVICES,CHARACTERS,normalizeSettings,escapeHTML as esc,mountainDate,formatDate,requestText,emailRequestURL,receiptText} from './domain.mjs';
import {localEnvironment,resolveEnvironment} from './environment.mjs';

const $=(s,p=document)=>p.querySelector(s), $$=(s,p=document)=>[...p.querySelectorAll(s)];
const activity=createActivityHistory();
const sharedActivity=mountSharedActivity($('#shared-activity'),{onOpen:openSharedActivity});
function openSharedActivity(model){
  if(model.action==='account'){if(currentView!=='account')location.hash='account';else $('#account-title')?.focus();return;}
  if(model.action==='guide'){openGuide(model.topic==='general'||model.topic==='computer'?undefined:{category:model.topic});return;}
  action(model.action);
}
const settingsKey='inta.customer.preferences.v1';
const previewEdits=new Set();
let requestTip=null;
let modalOrder=[];
let localSettings={};
let settings=readSettings()||{...DEFAULT_SETTINGS}, savedSettings={...settings}, currentView='home',arcade=null,arcadePending=null,companion=null,apiConfig=null,session=null,apiAttempted=false,toastTimer=null,workstation=null,workstationPending=null,helpGuide=null,helpPending=null,homeSaver=null,pendingPart=null,lastGuidedDraft='',earlierRequestDraft='',formStep=0,requestKey=null,submitting=false,lastReceipt=null;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const form=$('#request-form'), requestDialog=$('#request-dialog'), settingsDialog=$('#settings-dialog'), infoDialog=$('#info-dialog'),helpDialog=$('#help-dialog');
const requestFields=['service','mode','message','customerType','name','email','phone','contactMethod','preferredDate','preferredTime'];
const hostedOrigin='https://inta-computer-services.workspace-902914.chatgpt.site';
let pendingComputerApp=null,pendingMacGuest=null,infoGeneration=0;
let pcBuilder=null,pcBuilderPending=null,timeCapsuleSettings=null,timeCapsuleSettingsPending=null;
let freeRoam=null,freeRoamPending=null;
const freeRoamEnabled=!$('[data-free-roam-nav]').hidden;
const navMenu=$('.site-menu-toggle'),mainNav=$('#main-navigation');
const compactNavigation=matchMedia('(max-width: 820px)');
function setNavigationOpen(open){
  navMenu.hidden=!compactNavigation.matches;
  navMenu.setAttribute('aria-expanded',String(open));
  mainNav.hidden=compactNavigation.matches&&!open;
}
setNavigationOpen(false);
compactNavigation.addEventListener('change',()=>setNavigationOpen(false));
navMenu.addEventListener('click',()=>setNavigationOpen(navMenu.getAttribute('aria-expanded')!=='true'));
mainNav.addEventListener('click',event=>{
  if(event.target.closest('a'))setNavigationOpen(false);
});
$('.site-header').addEventListener('keydown',event=>{
  if(event.key!=='Escape'||navMenu.getAttribute('aria-expanded')!=='true')return;
  setNavigationOpen(false);
  navMenu.focus();
});
function updateHomeEnvironment(environment){
  const os=environment.os==='windows'?'Windows':environment.osLabel;
  $('#desk-environment-label').textContent=`${os} · ${environment.browserLabel}`;
  $('.monitor').dataset.environmentOs=environment.os;
  $('.screen-topbar b').textContent=environment.browserLabel;
  $('.monitor').title=`Explore a ${os} appearance with ${environment.browserLabel}. You can change the era and computer in Personalize.`;
}
function readHomeEnvironment(){let preferences={};try{preferences=JSON.parse(localStorage.getItem('inta.customer.environment.v1')||'{}');}catch{}updateHomeEnvironment(resolveEnvironment(preferences,localEnvironment(navigator)));}
readHomeEnvironment();
document.addEventListener('inta:environment-change',event=>updateHomeEnvironment(event.detail.environment));
window.addEventListener('storage',event=>{if(event.key==='inta.customer.environment.v1')readHomeEnvironment();});

function readSettings(){
  try{
    const encoded=localStorage.getItem(settingsKey), raw=JSON.parse(encoded||'{}');
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
    if(Object.hasOwn(raw,'theme')){
      delete raw.theme;
      try{if(localStorage.getItem(settingsKey)===encoded)localStorage.setItem(settingsKey,JSON.stringify(raw));}catch{/* Original does not depend on storage. */}
    }
    return normalizeSettings(raw);
  }
  catch{return null;}
}
function refreshSavedSettings(){
  const latest=readSettings();
  if(latest)savedSettings=normalizeSettings({...latest,...localSettings});
}
function commitSettings(keys){
  const changes={...localSettings};
  for(const key of keys)changes[key]=settings[key];
  const latest=readSettings();
  savedSettings=normalizeSettings({...(latest||savedSettings),...changes});
  settings={...savedSettings};
  if(!Object.keys(changes).length)return true;
  try{
    if(!latest)throw Error('Preferences unreadable');
    localStorage.setItem(settingsKey,JSON.stringify(savedSettings));
    localSettings={};
    return true;
  }catch{
    localSettings=changes;
    toast('Your preferences work for this visit. This browser could not save them.');
    return false;
  }
}
function updatePreferences(change,{forceCharacter=false}={}){
  const edits=settingsDialog.open?Object.fromEntries([...previewEdits].map(key=>[key,settings[key]])):{};
  refreshSavedSettings();
  const next=normalizeSettings({...savedSettings,...change});
  const intended=Object.keys(change).filter(key=>next[key]!==savedSettings[key]);
  settings=next;
  commitSettings(intended);
  settings=normalizeSettings({...savedSettings,...edits});
  applySettings({forceCharacter});syncSettingsForm();
}
function toast(message){clearTimeout(toastTimer);$('#toast').textContent=message;$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,4500);}
function applySettings({forceCharacter=false}={}){
  const motion=reduced.matches?'off':settings.motion;
  sharedActivity.setEnabled(settings.activityBubbles&&motion!=='off');
  syncHintTitles();
  document.documentElement.dataset.background=settings.background;
  document.documentElement.dataset.motion=motion;
  $$('.arcade-nav').forEach(el=>el.hidden=!settings.games);
  $('#companion-return').hidden=settings.companion;
  const companionSettings={enabled:settings.companion,motion:settings.motion!=='off',hints:settings.hints,idleReactions:settings.idleReactions,roam:settings.roam,followStyle:settings.followStyle,size:settings.size,voice:settings.voice,sounds:settings.characterSounds};
  if(forceCharacter||!companion?.getState().imported)companionSettings.character=settings.character;
  companion?.setSettings(companionSettings);
  arcade?.setSettings({sound:settings.sound,motion:motion!=='off',games:settings.games,character:COMPANION_CATALOG.find(c=>c.name===settings.character)?.id||'clippy'});workstation?.setSettings({...settings,motion:motion!=='off'});homeSaver?.setSettings({...settings,motion:motion!=='off'});helpGuide?.setSettings({hints:settings.hints});
  $('#companion-travel-dock').hidden=true;
  const disk=$('.disk');if(disk)disk.hidden=!settings.games;
  syncCompanionLifecycle();
  if(!settingsDialog.open&&!settings.games&&currentView==='arcade')location.hash='home';
}
applySettings();
reduced.addEventListener('change',applySettings);
window.addEventListener('storage',event=>{
  if(event.key!==settingsKey&&event.key!==null)return;
  refreshSavedSettings();
  const edited=settingsDialog.open?Object.fromEntries([...previewEdits].map(key=>[key,settings[key]])):{};
  settings=normalizeSettings({...savedSettings,...edited});applySettings();syncSettingsForm();
});

function showDialog(dialog){if(dialog.open)return;arcade?.pause?.();workstation?.pause?.();homeSaver?.pause?.();companion?.dismiss();dialog.showModal();sharedActivity.pause();modalOrder.push(dialog);syncCompanionLifecycle();}
function syncCompanionLifecycle(){
  modalOrder=modalOrder.filter(dialog=>dialog.open);
  const topDialog=modalOrder.at(-1)||document.querySelector('dialog[open]');
  const blocked=document.hidden||!!topDialog;
  if(topDialog&&!document.hidden)companion?.enterPopup?.(topDialog);else companion?.leavePopup?.();
  if(document.hidden)companion?.pause();else companion?.resume();
  if(blocked){workstation?.pause?.();homeSaver?.pause?.();freeRoam?.pause?.();}
  else{if(currentView==='workstation')workstation?.resume?.();if(currentView==='home')homeSaver?.resume?.();if(currentView==='free-roam')freeRoam?.resume?.();}
  renderRequestTip(topDialog===requestDialog&&formStep===0&&!form.hidden);
  helpGuide?.refreshTip?.(!document.hidden&&topDialog===helpDialog);
}
function hideDialog(dialog){dialog.close();syncCompanionLifecycle();}
$$('[data-close-dialog]').forEach(button=>button.addEventListener('click',()=>hideDialog(button.closest('dialog'))));
$$('dialog').forEach(dialog=>{
  dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)hideDialog(dialog);}});
  dialog.addEventListener('close',()=>{if(dialog===settingsDialog&&!dialog.open){previewEdits.clear();refreshSavedSettings();settings={...savedSettings};applySettings();}syncCompanionLifecycle();});
});

const saverDialog=$('#screensaver-library');
let libraryReady=false,libraryLoad=null;
async function openScreensaverStudio(){
  showDialog(saverDialog);
  if(libraryReady||libraryLoad)return;
  const status=saverDialog.querySelector('.runtime-results');
  status.textContent='Loading screensavers…';
  libraryLoad=import('./runtime-library.js').then(({mountScreensaverLibrary})=>{
    mountScreensaverLibrary(saverDialog);
    libraryReady=true;
  }).catch(()=>{status.textContent='Close the studio and open it again to retry.';})
    .finally(()=>{libraryLoad=null;});
  await libraryLoad;
}
function openComputerLab(){
  for(const dialog of [...modalOrder].reverse())if(dialog.open)dialog.close();
  pendingMacGuest='';
  pendingComputerApp='emulator';
  if(currentView==='workstation')ensureWorkstation();
  else location.hash='workstation';
}
$('#main').addEventListener('click',event=>{
  if(event.target.closest('[data-open-computer-lab]')) openComputerLab();
  if(event.target.closest('#open-screensaver-library')) void openScreensaverStudio();
});
$$('[data-open-mac-guest]').forEach(button=>button.addEventListener('click',()=>{
  pendingMacGuest=button.dataset.openMacGuest;
  if(currentView==='workstation')void ensureWorkstation();
  else location.hash='workstation';
}));

let inputLabPending;
function action(name){
  if(['discover','workstation','build-pc','computer-settings','games'].includes(name)&&(name!=='games'||settings.games)){
    for(const dialog of [...modalOrder].reverse())if(dialog.open)dialog.close();
    syncCompanionLifecycle();
  }
  if(name==='input-lab'){
    if(currentView==='workstation')void openInputLab();
    else {pendingComputerApp='input-lab';location.hash='workstation';}
  }
  else if(name==='schedule')openRequest();
  else if(name==='web-design')location.hash='web-design';
  else if(name==='request-web-design')openRequest('web-design');
  else if(name==='discover'||name==='technology-museum')location.hash='technology-museum';
  else if(name==='workstation'){pendingPart=null;location.hash='workstation';}
  else if(name==='build-pc')location.hash='pc-builder';
  else if(name==='computer-settings'){pendingComputerApp='environment';if(settingsDialog.open)hideDialog(settingsDialog);location.hash='workstation';if(currentView==='workstation')ensureWorkstation();}
  else if(name==='album')openPhotoAlbum();
  else if(name==='games'){if(!settings.games){toast('The arcade is switched off. Turn it on in website settings to play.');return;}location.hash='arcade';}
  else if(name==='tour')openTour();
  else if(name==='guide')openGuide();
  else if(name==='contact')openContact();
  else if(name==='feedback')openRequest('feedback');
  else if(name==='activity')openActivity();
  else if(name==='shared-activity')void openRecentActivity();
  else if(name==='privacy')openPrivacy();
  else if(name==='settings')openSettings();
}
document.addEventListener('click',event=>{
  const control=event.target.closest('[data-action],[data-service]');if(!control)return;
  // The companion owns its own callbacks; do not send its clicks twice.
  if(control.closest('.inta-companion'))return;
  if(control.dataset.service){openGuide({category:control.dataset.service});return;}
  if(control.dataset.action)action(control.dataset.action);
});
document.addEventListener('inta:action',event=>action(event.detail.action));
function syncHintTitles(){
  $$('[data-help]').forEach(el=>{
    const detail=el.dataset.help;
    el.dataset.mascotHint=detail;
    if(!el.hasAttribute('aria-describedby')&&!el.hasAttribute('aria-description'))el.setAttribute('aria-description',detail);
    if(settings.companion&&settings.hints){if(el.title===detail)el.removeAttribute('title');}
    else if(!el.title)el.title=detail;
  });
}

document.body.append($('#mascot-root'));$('#mascot-root').classList.add('page-companion-host');
companion=mountMascot({container:$('#mascot-root'),onAction:action,onQuestion:issue=>openGuide({issue}),roaming:true,settings:{enabled:settings.companion,character:settings.character,motion:settings.motion!=='off',hints:settings.hints,idleReactions:settings.idleReactions,roam:settings.roam,followStyle:settings.followStyle,size:settings.size,voice:settings.voice,sounds:settings.characterSounds}});
document.addEventListener('inta:companion-settings',event=>{
  const next=event.detail;
  const change={companion:next.enabled,voice:next.voice,characterSounds:next.sounds,hints:next.hints,idleReactions:next.idleReactions,roam:next.roam,followStyle:next.followStyle,size:next.size};
  if(!next.imported)change.character=COMPANION_CATALOG.find(c=>c.id===next.character)?.name||settings.character;
  if(!next.motion)change.motion='off';else if(settings.motion==='off')change.motion='calm';
  updatePreferences(change);
});
$('#companion-return').addEventListener('click',()=>{updatePreferences({companion:true});companion.speak('Welcome back. What can I help with?','Wave');});

document.addEventListener('inta:arcade-settings',event=>{
  const change={};
  if(typeof event.detail?.sound==='boolean')change.sound=event.detail.sound;
  const choice=COMPANION_CATALOG.find(c=>c.id===event.detail?.character);
  if(choice)change.character=choice.name;
  updatePreferences(change,{forceCharacter:Boolean(choice)});
});
$('.skip-link').addEventListener('click',event=>{event.preventDefault();$('#main').focus({preventScroll:true});$('#main').scrollIntoView({block:'start',behavior:'instant'});});

let newsReader, newsAssets;
async function ensureNews(){
  if(newsReader){newsReader.resume();return;}
  const root=$('#customer-news');
  if(!newsAssets){
    const stylesheet=document.createElement('link');
    stylesheet.rel='stylesheet';
    stylesheet.href=new URL('./news/reader.css',import.meta.url).href;
    const styles=new Promise((resolve,reject)=>{
      stylesheet.onload=resolve;
      stylesheet.onerror=()=>reject(new Error('News stylesheet unavailable'));
    });
    document.head.append(stylesheet);
    newsAssets=Promise.all([styles,import('./news/reader.js')]).catch(error=>{
      stylesheet.remove();newsAssets=null;throw error;
    });
  }
  try{
    await newsAssets;
    if(currentView==='news'&&!newsReader)newsReader=globalThis.INTANewsReader.mount(root,{
      customer:true,catalogUrl:new URL('./news/sources.json',import.meta.url),
      bundledDigestUrl:new URL('./news/digest.json',import.meta.url),
      digestUrl:'https://herbertofury.github.io/INTA/news-digest.json'
    });
  }catch{
    root.innerHTML='<h1>The Tech Brief</h1><p>News could not load.</p><button type="button" class="button">Try again</button>';
    root.querySelector('button').addEventListener('click',ensureNews,{once:true});
  }
}

async function route(){
  const routeName=location.hash.slice(1).split('?')[0];
  const hash=routeName==='discover'?'technology-museum':routeName;
  const routes=['home','services','web-design','workstation','pc-builder','technology-museum','about','news','arcade','account'];
  if(freeRoamEnabled)routes.push('free-roam');
  const view=routes.includes(hash)?hash:'home';
  if(view==='arcade'&&!settings.games){location.hash='home';return;}
  if(currentView==='arcade'&&view!=='arcade'){arcade?.pause?.();}
  if(currentView==='workstation'&&view!=='workstation')workstation?.pause?.();if(view!=='home')homeSaver?.pause?.();
  if(view!=='free-roam')freeRoam?.pause?.();
  if(view!=='news')newsReader?.pause();
  if(currentView==='account'&&view!=='account'){accountRenderSequence++;requestReadSequence++;$('#account-content').replaceChildren();}
  currentView=view;
  document.documentElement.dataset.view=view;
  $('#companion-travel-dock').hidden=true;
  $$('.view').forEach(el=>el.hidden=el.id!==`view-${view}`);
  $('#quick-help').hidden=['arcade','account','technology-museum','workstation','pc-builder','free-roam','web-design'].includes(view);
  $$('.main-nav a').forEach(link=>{
    const current=link.hash===`#${view}`?'page':null;
    link.classList.toggle('active',Boolean(current));
    current?link.setAttribute('aria-current',current):link.removeAttribute('aria-current');
  });
  const accountLink=$('.account-link');if(view==='account')accountLink.setAttribute('aria-current','page');else accountLink.removeAttribute('aria-current');
  const isWorkbench=view==='workstation'||view==='pc-builder';
  if(view==='news'||view==='arcade')companion?.dismiss();
  companion?.setContext(view==='arcade'?'games':view,settings.hints?(view==='about'?'Familiar faces, good stories and a little INTA history.':undefined):undefined,{greet:!isWorkbench&&view!=='news'&&view!=='arcade'});
  syncCompanionLifecycle();
  if(settings.roam&&settings.followStyle!=='stay'&&view!=='home')companion?.moveTo(innerWidth-155,(isWorkbench||view==='arcade'||view==='news')?innerHeight-170:Math.min(innerHeight-170,150));
  if(view==='arcade'){
    if(!arcade&&!arcadePending){$('#arcade-root').innerHTML='<p role="status" class="eyebrow">Warming up the arcade…</p>';arcadePending=import('./arcade.js').then(({mountArcade})=>{arcade=mountArcade($('#arcade-root'),{onExit:()=>{location.hash='home';},settings:{sound:settings.sound,motion:!reduced.matches&&settings.motion!=='off',games:settings.games,character:COMPANION_CATALOG.find(c=>c.name===settings.character)?.id||'clippy'},onCompanionEvent:event=>{if(event.text&&settings.hints)companion?.speak(event.text,event.animation||'Pleased',{showBubble:false});}});if(currentView!=='arcade')arcade.pause?.();}).catch(()=>{$('#arcade-root').innerHTML='<h1>The arcade needs a moment.</h1><p>Try refreshing, or come back to it after we help with your computer.</p><button class="button primary" data-action="schedule">Get help</button>';}).finally(()=>arcadePending=null);}
  }
  if(view==='workstation')await ensureWorkstation();
  if(view==='pc-builder')void ensurePCBuilder();
  if(view==='free-roam')void ensureFreeRoam();
  if(view==='news')void ensureNews();
  if(currentView!==view)return;
  if(view==='home')ensureHomeSaver();
  if(view==='account')renderAccount();
  if(view==='about')renderTestimonials();
  document.title=`${{home:'A little help. A lot less hassle.',services:'How we help','web-design':'Professional web design',workstation:'Interactive PC','pc-builder':'PC Builder','technology-museum':'Technology Museum',about:'Meet INTA',news:'The Tech Brief',arcade:'The arcade','free-roam':'Free Roam',account:'My space'}[view]} · INTA Computer Services`;
}
window.addEventListener('hashchange',()=>{route();$('#main').focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});});

$('#home-problem').addEventListener('submit',event=>{event.preventDefault();openGuide({issue:$('#home-problem-text').value});});

$('#service-directory').innerHTML=SERVICES.map(service=>`<article class="service-card"><span aria-hidden="true">${service.symbol}</span><div><h2>${service.name}</h2><p>${service.description}</p>${service.id==='web-design'?'<a class="text-button" href="#web-design">See what we build</a>':`<button class="text-button" data-service="${service.id}">Get help with this</button>`}${service.id==='malware'?'<button class="text-button" data-guide-service="malware">Quick pop-up removal guide</button>':''}</div></article>`).join('');
$('#service-directory').querySelector('[data-guide-service="malware"]')?.addEventListener('click',()=>openGuide({category:'popup',issue:'Unwanted pop-ups'}));
$('#request-service').innerHTML=SERVICES.map(s=>`<option value="${s.id}">${s.name}</option>`).join('');
const requestPicker=enhanceChoice($('#request-service'),markedOptions(SERVICES.map(s=>({...s,label:s.name,aliases:s.description}))),{label:'What can we help with?'});
requestTip=mountInlineGuidance($('#request-issue-tip'),{read:()=>({issue:form.elements.message.value}),onOpen:context=>openGuide(context)});
function renderRequestTip(active=requestDialog.open&&formStep===0&&!form.hidden){requestTip?.(active&&!['web-design','feedback'].includes(form.elements.service.value));}
$('#year').textContent=new Date().getFullYear();$('#request-date').min=mountainDate();
let localClockTimer=null;
function updateLocalClock(){clearTimeout(localClockTimer);localClockTimer=null;if(document.hidden)return;const clock=$('#local-clock');if(clock)clock.textContent=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/Denver',timeZoneName:'short'}).format(new Date()).toUpperCase();localClockTimer=setTimeout(updateLocalClock,60000-Date.now()%60000+30);}
updateLocalClock();
document.addEventListener('visibilitychange',updateLocalClock);

let pointerFrame=null,pointerValue=0;
document.addEventListener('pointermove',event=>{if(settings.motion==='off'||reduced.matches||settings.background!=='prism'||document.hidden)return;pointerValue=(event.clientX/innerWidth-.5)*(settings.motion==='full'?2.5:1);if(pointerFrame===null)pointerFrame=requestAnimationFrame(()=>{document.documentElement.style.setProperty('--pointer-x',pointerValue);pointerFrame=null;});},{passive:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(pointerFrame!==null)cancelAnimationFrame(pointerFrame);pointerFrame=null;arcade?.pause?.();workstation?.pause?.();homeSaver?.pause?.();freeRoam?.pause?.();companion?.pause();}else syncCompanionLifecycle();});
mountDeskLamp($('#desk-lamp-rig'),$('#desktop-scene'),$('#scene-hint'));
let plantClicks=0,plantTimer;
$('#scene-plant').addEventListener('click',()=>{plantClicks++;const plant=$('#scene-plant');plant.classList.remove('growing');void plant.offsetWidth;if(settings.motion!=='off'&&!reduced.matches)plant.classList.add('growing');clearTimeout(plantTimer);plantTimer=setTimeout(()=>plant.classList.remove('growing'),1200);const text=['A little attention goes a long way.','Thriving. Unlike that printer, perhaps.','Thanks for making this corner a little greener.'][Math.min(plantClicks-1,2)];$('#scene-hint').textContent=text;companion?.speak(text,'Pleased');});
$('#scene-guide').addEventListener('click',openTour);

function openInfo(title,html,eyebrow='A FRIENDLY WORD'){infoGeneration++;$('#info-eyebrow').textContent=eyebrow;$('#info-content').innerHTML=`<h2 id="info-title">${title}</h2>${html}`;showDialog(infoDialog);}
function openActivity(){
  const entries=activity.list();
  const items=entries.map(row=>`<li><strong>${esc(row.title)}</strong><p>${esc(row.message)}</p>${row.action?`<button type="button" class="text-button" data-activity-go="${row.action}">${row.action==='account'?'Open My space':row.action==='guide'?'Open the help guide':'Open the feedback form'}</button>`:''}</li>`).join('');
  openInfo('Activity this visit',items?`<p>Only you can see these updates. This list clears when you reload.</p><ol class="activity-history">${items}</ol>`:'<p>Nothing to show yet. Activity from this visit will appear here.</p>','YOUR PRIVATE ACTIVITY');
  $$('[data-activity-go]',infoDialog).forEach(button=>button.addEventListener('click',()=>{
    hideDialog(infoDialog);
    if(button.dataset.activityGo==='guide')openGuide();
    else if(button.dataset.activityGo==='email')openRequest('feedback');
    else if(currentView==='account')renderAccount();
    else location.hash='account';
  }));
}
function openContact(){companion?.setContext('contact');openInfo('A real person. Right here.',`<p>Tell us what’s happening, ask a question, or just start with “my computer is being weird.” That works too.</p><div class="contact-options"><div class="contact-option"><span aria-hidden="true">☎</span><a href="tel:+17206219202"><b>720-621-9202</b><small>Call INTA Computer Services</small></a><button class="text-button" data-copy="720-621-9202" aria-label="Copy phone number">Copy</button></div><div class="contact-option"><span aria-hidden="true">✉</span><a href="mailto:herb@intacomputerservices.com"><b>herb@intacomputerservices.com</b><small>Email us in your own words</small></a><button class="text-button" data-copy="herb@intacomputerservices.com" aria-label="Copy email address">Copy</button></div></div><p class="field-note">Request help anytime. Responses and visits are arranged personally; this page does not show a live availability status.</p><button class="button primary" id="contact-request">Start a request</button>`,'LET’S TALK');$('#contact-request').addEventListener('click',()=>{hideDialog(infoDialog);openRequest();});}
async function openRecentActivity(){
  openInfo('Recent site activity.','<p id="shared-activity-reading" role="status">Checking recent anonymous updates…</p>','AROUND INTA');
  const output=$('#shared-activity-reading'),items=await sharedActivity.recent();
  if(!infoDialog.open||!output?.isConnected)return;
  if(!items?.length){output.textContent=items?'No recent updates to show. New events appear after a delay.':'Recent activity is unavailable right now.';return;}
  const list=document.createElement('ul');
  for(const item of items){const line=document.createElement('li');line.textContent=item.title;list.append(line);}
  output.replaceWith(list);
}
function openPrivacy(){openInfo('A little privacy, please.',`<p>Your trust matters. This website does not use advertising trackers or analytics cookies.</p><h3>Activity and My space</h3><p>The public bubbles show delayed, anonymous activity types, such as a new INTA account, a saved request or website feedback. Signed-in visitors can also choose to share a broad troubleshooting outcome. Public bubbles never include names, profiles, descriptions, exact times or contact details. Activity this visit is separate and stays in this tab. My space stores your private account identifier and setup date.</p><h3>Your preferences</h3><p>Appearance, companion choices, game scores, your workstation build and Notepad text are saved in this browser. Use Clear saved computer in the workstation to remove its saved preferences and note. An open Notepad keeps its current text until you close it. Paint and vintage-computer memory last only for the current session. Website settings can restore appearance and companion defaults. Clear this website’s browser data to remove local game scores and previously saved learning progress. Your service form stays in this tab until you submit, leave or clear it.</p><h3>Service requests</h3><p>When you save a request, the details you enter are stored privately with your signed-in account. This private preview does not send a technician notification. Email or call INTA to arrange support. You can view and delete your requests in My space. A receipt means your request was saved; it is not a confirmed appointment.</p><h3>Email and phone</h3><p>Email opens your own mail app. You choose when to send. Phone links open your calling app. Please don’t send passwords, payment details, recovery keys or private files in the form.</p><h3>Optional features</h3><p>Companions, games, guided troubleshooting, the virtual desktop and the optional vintage computer run here in your browser. The guide keeps its checks in this tab and includes them in a request only when you choose Message INTA or Request a time. A local boot disk stays on your device; no disk file is uploaded. Imported ACS characters are read on this device, never uploaded, and disappear when you reload. Spoken hints are off by default and use an available local browser voice. We don’t request microphone access.</p><h3>Your choices</h3><p>For questions or help removing a service record, contact <a href="mailto:herb@intacomputerservices.com">herb@intacomputerservices.com</a>. The simple <a href="lite.html">Lite version</a> works without scripts or animated features.</p>`,'YOUR INFORMATION, RESPECTED');}
let albumIndex=0,albumImages=null,testimonialsLoaded=false;
async function openPhotoAlbum(index=albumIndex,focusId=''){
  let generation=null;
  try{
    if(!albumImages){openInfo('The INTA photo album.','<p role="status">Opening a few familiar memories…</p>','A LITTLE BIT OF HOME');generation=infoGeneration;const response=await fetch('assets/original/manifest.json');if(!response.ok)throw new Error('Album unavailable');albumImages=(await response.json()).images;if(generation!==infoGeneration||!infoDialog.open)return;}
    albumIndex=(index+albumImages.length)%albumImages.length;const photo=albumImages[albumIndex];
    const caption=photo.file==='Apt-Business-fliers-5.jpg'?'An original INTA flyer, kept as a little piece of history. The printed $15 price is historical; see How we help for current starting rates.':photo.file==='DSCN2515.JPG'?'A mountain moment: the person and mountain goat from the original About page.':photo.role+'.';
    openInfo('The INTA photo album.',`<p>Familiar people, places and pictures from our original website.</p><figure class="album-frame"><img id="album-image" src="assets/original/${esc(photo.displayFile)}" alt="${esc(caption)}"><figcaption>${esc(caption)}</figcaption></figure><div class="album-controls"><button class="button secondary" id="album-previous">Previous</button><span aria-live="polite">${albumIndex+1} / ${albumImages.length}</span><button class="button secondary" id="album-next">Next</button></div><p class="field-note"><a href="assets/original/${esc(photo.file)}" target="_blank" rel="noopener">Open the original image</a></p>`,'A LITTLE BIT OF HOME');
    $('#album-previous').addEventListener('click',()=>openPhotoAlbum(albumIndex-1,'album-previous'));$('#album-next').addEventListener('click',()=>openPhotoAlbum(albumIndex+1,'album-next'));if(focusId)$('#'+focusId)?.focus();
  }catch{if(generation!==null&&(generation!==infoGeneration||!infoDialog.open))return;openInfo('A little memory needs a moment.','<p>The photo album couldn’t load. Please try again.</p><button class="button primary" data-action="album">Open the album</button>');}
}
infoDialog.addEventListener('keydown',event=>{if(!$('#album-image'))return;if(event.key==='ArrowLeft'){event.preventDefault();openPhotoAlbum(albumIndex-1,document.activeElement?.id);}else if(event.key==='ArrowRight'){event.preventDefault();openPhotoAlbum(albumIndex+1,document.activeElement?.id);}});
async function renderTestimonials(){
  if(testimonialsLoaded)return;testimonialsLoaded=true;
  try{const response=await fetch('assets/original/testimonials.json');if(!response.ok)throw new Error('Stories unavailable');const {testimonials}=await response.json();
    const stories={
      'kerr-panel':'Mary’s manufacturing business turned to Herb for help connecting its CNC router, recovering files and getting its software working.',
      'daniels':'The Daniels team described dependable support and a computer professional they could count on over the years.',
      'alice-adamek':'Alice valued affordable maintenance, help even during busy periods, and having a computer technician she trusted enough to recommend.',
      'iselin':'The Iselin team appreciated prompt responses and patient answers that made their technology easier to understand.',
      'nelson-family':'For the Nelson family, support ranged from recovering precious files to choosing laptops and setting up Wi-Fi after a move.'
    };
    $('#testimonial-grid').innerHTML=testimonials.map(t=>`<figure class="testimonial-card"><img src="assets/original/${esc(t.displayImage)}" alt="${esc(t.author)}" loading="lazy"><figcaption>${esc(t.author)}${t.organization?`<small>${esc(t.organization)}</small>`:''}</figcaption><p>${esc(stories[t.id]||t.summary)}</p></figure>`).join('');
  }catch{testimonialsLoaded=false;$('#testimonial-grid').innerHTML='<p class="field-note">The original customer stories are taking a moment to load. <a href="https://intacomputerservices.com/" target="_blank" rel="noopener">Visit the original INTA site.</a></p>';}
}

function openTour(){
  $('#desktop-scene').classList.add('show-labels');
  openInfo('There’s a little more to this desk.',`<p>A familiar little corner of the internet. Everything has a purpose.</p><div class="guide-choices"><button id="tour-computer">The computer<br><small>Find the right kind of help</small></button><button id="tour-notebook">The notebook<br><small>Tell us what needs fixing</small></button><button id="tour-disk">The floppy disk<br><small>Take a play break</small></button><button id="tour-discover">The little book<br><small>Visit the Technology Museum</small></button><button id="tour-lamp">The lamp & plant<br><small>Make yourself at home</small></button></div><p>Right-click your companion, or choose <strong>More</strong>, for contact shortcuts, a game or a different familiar face. Website settings let you make every little extra quieter—or turn it off.</p>`,'WELCOME TO YOUR DESKTOP');
  $('#tour-computer').addEventListener('click',openGuide);$('#tour-notebook').addEventListener('click',()=>{hideDialog(infoDialog);openRequest();});$('#tour-disk').addEventListener('click',()=>{hideDialog(infoDialog);action('games');});$('#tour-discover').addEventListener('click',()=>{hideDialog(infoDialog);action('discover');});$('#tour-lamp').addEventListener('click',()=>{hideDialog(infoDialog);if(currentView!=='home')location.hash='home';$('#scene-lamp').focus();});
}
infoDialog.addEventListener('close',()=>{infoGeneration++;$('#desktop-scene').classList.remove('show-labels');});
async function openGuide(context){
  if(context instanceof Event)context=undefined;if(typeof context==='string')context={issue:context};
  if(infoDialog.open)hideDialog(infoDialog);
  if(requestDialog.open)hideDialog(requestDialog);
  showDialog(helpDialog);
  if(!helpGuide&&!helpPending){$('#help-root').innerHTML='<p role="status">Getting your helpful guide ready…</p>';helpPending=import('./help.js').then(({mountHelp})=>{helpGuide=mountHelp($('#help-root'),{onRequest:requestFromContext,onSpeak:text=>companion?.speak(text,'Explain'),onResolved:()=>activity.show('fix-reported'),onShare:shareGuideActivity,onClose:()=>hideDialog(helpDialog),settings:{hints:settings.hints}});}).catch(()=>{$('#help-root').innerHTML='<h2>Let’s get you a hand.</h2><p>The guide couldn’t load. You can still reach INTA.</p><button class="button primary" data-action="schedule">Request help</button><a href="mailto:herb@intacomputerservices.com">Message INTA</a><button data-close-help>Close</button>';$('#help-root [data-close-help]').onclick=()=>hideDialog(helpDialog);}).finally(()=>helpPending=null);}
  if(helpPending)await helpPending;if(!helpDialog.open)return;helpGuide?.setSettings({hints:settings.hints});helpGuide?.open(context);helpGuide?.setCompanion?.({name:settings.character});
}
let pendingPartsRequest = null;

function requestFromContext(context={}){
  if(helpDialog.open)hideDialog(helpDialog);
  const category=context.category||context.topic||'other',service=context.service&&SERVICES.some(s=>s.id===context.service)?context.service:category==='slow'?'windows':category==='data'?'data-recovery':SERVICES.some(s=>s.id===category)?category:'hardware';
  const tried=(context.attempted||context.attemptedSteps||context.steps||[]).map(step=>typeof step==='string'?step:[step.title||step.step||step.label||'',step.result||step.outcome||''].filter(Boolean).join(': '));
  const lines=[context.issue||context.message||'',context.part?`Part: ${context.part}`:'',context.model?`Model: ${context.model}`:'',context.os?`Operating system: ${context.os}`:'',context.browser?`Browser: ${context.browser}`:'',tried.length?`What I tried:\n${tried.join('\n')}`:'',context.build?`Virtual build I am exploring:\n${typeof context.build==='string'?context.build:JSON.stringify(context.build)}`:''].filter(Boolean);
  openRequest(service);
  pendingPartsRequest = context.partsRequest ?? null;
  if(lines.length){
    const old=form.elements.message.value,addition=(context.summary||lines.join('\n\n')).slice(0,3000);
    const userText=lastGuidedDraft&&old.includes(lastGuidedDraft)?old.replace(lastGuidedDraft,'').replace(/^\s*Additional notes:\s*/,'').trim():old;
    const combined=userText&&!addition.includes(userText)?`${addition}\n\nAdditional notes:\n${userText}`:addition;
    // Keep a superseded, hand-typed request available, not in the new printer's message.
    const differentPrinter=context.category==='printer'&&userText&&!addition.includes(userText)&&printerDraftConflict({issue:userText},context.issue);
    if(combined.length>3000||differentPrinter){
      if(old&&!earlierRequestDraft.includes(old))earlierRequestDraft=earlierRequestDraft?`${earlierRequestDraft}\n\nEarlier draft:\n${old}`:old;
      form.elements.message.value=addition;
      let previous=$('#previous-request-draft');
      if(!previous){
        previous=document.createElement('details');previous.id='previous-request-draft';previous.className='previous-request-draft';
        previous.innerHTML='<summary>Your earlier notes are kept here</summary><p>These notes are not in your new request. Copy any details you still want to include before sending.</p><textarea readonly rows="5" aria-label="Earlier unsent request notes"></textarea>';
        form.elements.message.insertAdjacentElement('afterend',previous);
      }
      previous.querySelector('textarea').value=earlierRequestDraft;
    }else form.elements.message.value=combined;
    lastGuidedDraft=addition;requestKey=crypto.randomUUID();
  }
  if(context.intent==='message')form.elements.contactMethod.value='email';
  renderRequestTip();
}
async function ensureWorkstation(){
  if(!workstation&&!workstationPending){$('#workstation-root').innerHTML='<p role="status">Setting up your desk…</p>';workstationPending=import('./workstation.js').then(({mountWorkstation})=>{workstation=mountWorkstation($('#workstation-root'),{onHelp:context=>openGuide({...context,issue:context.issue||context.message}),onRequest:requestFromContext,onAction:action,onSpeak:text=>companion?.speak(text,'Explain'),settings:{...settings,motion:!reduced.matches&&settings.motion!=='off'}});}).catch(error=>{console.error('Interactive PC:',error);$('#workstation-root').innerHTML='<p>The computer needs another moment. Refresh to try again, or ask us for help.</p><button class="button primary" data-action="guide">Get step-by-step help</button>';}).finally(()=>workstationPending=null);}
  if(workstationPending)await workstationPending;
  if(currentView!=='workstation'){workstation?.pause?.();return;}
  syncCompanionLifecycle();
  if(pendingPart){workstation?.selectPart(pendingPart);pendingPart=null;}
  if(pendingMacGuest!==null){
    const guest=pendingMacGuest;
    pendingMacGuest=null;
    if(workstation?.openMacGuest?.(guest)&&guest)$('#workstation-root .ws-screen').scrollIntoView({block:'nearest'});
  }
  if(pendingComputerApp){const app=pendingComputerApp;pendingComputerApp=null;if(app==='input-lab')void openInputLab();else workstation?.openApp(app);}
}
async function ensurePCBuilder(){
  if(pcBuilder){pcBuilder.refresh?.();return;}
  if(pcBuilderPending)return pcBuilderPending;
  const host=$('#pc-builder-content');
  host.innerHTML='<p role="status">Opening PC Builder…</p>';
  pcBuilderPending=import('./pc-builder.mjs').then(({mountPCBuilder})=>{
    pcBuilder=mountPCBuilder(host,{
      onOpenInteractivePC:()=>{location.hash='workstation';},
      onRequestReview:({summary,partsRequest})=>requestFromContext({
        topic:'hardware', message:summary, partsRequest,
      }),
    });
  }).catch(()=>{
    const message=document.createElement('p'),retry=document.createElement('button');
    message.textContent='PC Builder could not load.';
    retry.type='button';
    retry.className='button secondary';
    retry.textContent='Try again';
    retry.addEventListener('click',()=>void ensurePCBuilder());
    host.replaceChildren(message,retry);
  }).finally(()=>{pcBuilderPending=null;});
  return pcBuilderPending;
}
async function ensureFreeRoam(){
  if(freeRoam){syncCompanionLifecycle();return;}
  if(freeRoamPending)return freeRoamPending;
  const host=$('#free-roam-content');
  host.innerHTML='<p role="status">Opening Free Roam…</p>';
  freeRoamPending=Promise.all([import('./free-roam.mjs'),import('./build-config.mjs')]).then(([world,builds])=>{
    freeRoam=world.mountFreeRoam(host,{
      getActiveBuild:builds.readActiveBuild,
      onNavigate:destination=>{
        if(destination==='games'||destination==='arcade')action('games');
        else if(['home','workstation','pc-builder','technology-museum','services'].includes(destination))location.hash=destination;
      },
    });
    if(currentView!=='free-roam')freeRoam.pause?.();
    else syncCompanionLifecycle();
  }).catch(()=>{
    host.innerHTML='<h1>Free Roam</h1><p>The world could not load.</p><a class="button secondary" href="#home">Back to INTA</a>';
  }).finally(()=>{freeRoamPending=null;});
  return freeRoamPending;
}
async function ensureHomeSaver(){
  if(homeSaver){syncCompanionLifecycle();return;}
  try {
    const {mountScreenSaverPreview, mountTimeCapsuleLibrary} = await import('./time-capsule.mjs');
    if (homeSaver) return;
    const host = document.createElement('span');
    host.className = 'home-screen-saver';
    $('.monitor-screen').append(host);
    const controlsHost = document.createElement('div');
    $('.desk-launch').after(controlsHost);
    homeSaver = mountScreenSaverPreview(host, {
      settings: {...settings, motion: !reduced.matches && settings.motion !== 'off'}, controlsHost,
    });
    const picker = document.createElement('span');
    $('.desk-launch button').before(picker);
    mountTimeCapsuleLibrary(picker, (id, playlist) => homeSaver.play(id, playlist));
    if (currentView !== 'home') homeSaver.pause();
    else syncCompanionLifecycle();
  } catch {}
}
async function ensureTimeCapsuleSettings(){
  if(timeCapsuleSettings||timeCapsuleSettingsPending)return;
  timeCapsuleSettingsPending=import('./time-capsule.mjs').then(({mountTimeCapsuleSettings})=>{
    const host=document.createElement('div');
    host.id='time-capsule-settings';
    settingsDialog.querySelector('.settings-information').before(host);
    timeCapsuleSettings=mountTimeCapsuleSettings(host)||true;
  }).catch(()=>{}).finally(()=>{timeCapsuleSettingsPending=null;});
}

async function openInputLab(){
  const lab=$('#workstation-input-lab');
  lab.hidden=false;
  if(!lab.dataset.ready&&!inputLabPending){
    lab.textContent='Setting up the keyboard and mouse…';
    inputLabPending=import('./desk-input-lab.mjs').then(({mountInputLab})=>{
      mountInputLab(lab,{
        openNotepad:()=>workstation?.openPracticeNotepad(),
        findNotepad:()=>workstation?.getPracticeNotepad(),
        onHelp:context=>openGuide({issue:context.message}),
        onRequest:requestFromContext,
      });
      lab.dataset.ready='true';
    }).catch(()=>{lab.textContent='The practice controls could not load. Try opening them again.';}).finally(()=>{inputLabPending=null;});
  }
  if(inputLabPending)await inputLabPending;
  if(currentView!=='workstation')return;
  lab.scrollIntoView({block:'start',behavior:'instant'});
  lab.focus({preventScroll:true});
}

function showGuideResult(id){const s=SERVICES.find(s=>s.id===id);if(!s)return;openInfo(s.name,`<p>Here’s a useful place to start.</p><div class="guide-result"><ol>${s.steps.map(step=>`<li>${esc(step)}</li>`).join('')}</ol></div><div class="account-actions"><button class="button primary" id="guide-request">Get a hand with this</button><button class="button secondary" id="guide-back">Something different</button></div><p class="field-note">Need a person now? <a href="tel:+17206219202">Call 720-621-9202</a>.</p>`,'ONE STEP AT A TIME');$('#guide-request').addEventListener('click',()=>{hideDialog(infoDialog);openRequest(id);});$('#guide-back').addEventListener('click',openGuide);}

function syncSettingsForm(){const f=$('#settings-form');for(const [key,value]of Object.entries(settings)){const control=f.elements.namedItem(key);if(!control)continue;if(control.type==='checkbox')control.checked=value;else control.value=value;}f.elements.followStyle.disabled=!settings.companion;const imported=companion?.getState().imported;$('#imported-character-note').hidden=!imported;if(imported)$('#imported-character-note').textContent=`${companion.getState().importedName} is visiting from your local ACS file. Choose a built-in companion and save to replace it.`;}
function openSettings(){if(settingsDialog.open)return;previewEdits.clear();refreshSavedSettings();settings={...savedSettings};syncSettingsForm();showDialog(settingsDialog);void ensureTimeCapsuleSettings();}
$$('.settings-open').forEach(button=>button.addEventListener('click',openSettings));
$('#settings-form').addEventListener('change',event=>{
  const control=event.target,key=control.name;
  if(!Object.hasOwn(DEFAULT_SETTINGS,key))return;
  previewEdits.add(key);
  settings=normalizeSettings({...settings,[key]:control.type==='checkbox'?control.checked:control.value});
  applySettings();syncSettingsForm();
});
$('#settings-form').addEventListener('submit',event=>{
  event.preventDefault();
  const forceCharacter=previewEdits.has('character');
  const saved=commitSettings(previewEdits);
  hideDialog(settingsDialog);
  applySettings({forceCharacter});
  if(saved)toast('A little more you. Preferences saved.');
});
$('#settings-reset').addEventListener('click',()=>{
  for(const key of Object.keys(DEFAULT_SETTINGS))previewEdits.add(key);
  settings={...DEFAULT_SETTINGS};applySettings();syncSettingsForm();
});
$('#settings-cancel').addEventListener('click',()=>hideDialog(settingsDialog));


let apiRefreshSequence=0, accountRenderSequence=0, requestReadSequence=0;
async function refreshApi(){
  const attempt=++apiRefreshSequence;
  apiAttempted=true;
  try{
    const response=await fetch('./api/config',{credentials:'same-origin',headers:{Accept:'application/json'},signal:AbortSignal.timeout(7000)});
    if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))throw Error('No request service');
    const config=await response.json();
    if(config.apiVersion!==1)throw Error('Unsupported service');
    if(attempt!==apiRefreshSequence)return false;
    const sessionResponse=await fetch('./api/session',{credentials:'same-origin',headers:{Accept:'application/json'},signal:AbortSignal.timeout(7000)});
    if(!sessionResponse.ok)throw Error('Session unavailable');
    const updated=await sessionResponse.json();
    if(attempt!==apiRefreshSequence)return false;
    if(session?.user?.id&&session.user.id!==updated.user?.id)activity.clear();
    apiConfig=config;session=updated;
  }catch{
    if(attempt!==apiRefreshSequence)return false;
    if(session?.authenticated)activity.clear();
    apiConfig=null;session=null;
  }
  return !!apiConfig;
}
async function shareGuideActivity(kind,category){
  if(!session?.authenticated||!session.csrfToken)await refreshApi();
  if(!session?.authenticated||!session.csrfToken)return 'Your result stays here. Sign in to My space to share it anonymously.';
  const topic=['printer','wifi','email'].includes(category)?category:category==='other'?'general':'computer';
  try{
    const response=await fetch('./api/activity',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-INTA-CSRF':session.csrfToken},body:JSON.stringify({kind,topic}),signal:AbortSignal.timeout(7000)});
    if(response.status===429)return 'You already shared a result recently. Your guide is unchanged.';
    if(response.status!==204)throw Error();
    return 'Anonymous result shared. It may appear in the public bubbles later.';
  }catch{return 'Could not share right now. Your guide is unchanged.';}
}
function onlineAvailable(){return !!(apiConfig?.booking?.available&&session?.authenticated);}
async function renderAccount(){
  const attempt=++accountRenderSequence;
  $('#account-content').innerHTML='<div class="account-panel"><p class="eyebrow">YOUR CORNER OF INTA</p><h1 id="account-title">My space</h1><p role="status">Checking your account…</p></div>';
  await refreshApi();if(currentView!=='account'||attempt!==accountRenderSequence)return;
  if(!apiConfig){$('#account-content').innerHTML=`<div class="account-panel"><p class="eyebrow">YOUR CORNER OF INTA</p><h1 id="account-title">A little space for you.</h1><p>Keep your requests together in the private customer preview. You can also contact INTA directly, with no account needed.</p><div class="account-actions"><a class="button primary" href="${hostedOrigin}/#account" target="_top">Open private preview</a><button class="button secondary" data-action="contact">Call or email</button></div><p class="account-disclosure">Open My space directly to sign in. Your browser saves stay on this device until you choose to copy them.</p></div>`;return;}
  const providers=(apiConfig.account?.externalProviders||[]).filter(p=>p.available);
  const loginNote=new URLSearchParams(location.search).get('accountLogin')==='retry'?'Sign-in could not be completed. Try again. Your browser saves are still available.':'';
  if(!session?.authenticated){$('#account-content').innerHTML=`<div class="account-panel"><p class="eyebrow">YOUR CORNER OF INTA</p><h1 id="account-title">Your help, all together.</h1><p>Sign in to save a service request and find it again later. Or call and email without creating an account.</p><div class="account-actions"><a class="button primary" href="${esc(session.signInUrl)}" target="_top">Sign in with ChatGPT</a>${providers.map(p=>`<a class="button secondary" href="${esc(p.startUrl)}" target="_top">Continue with ${esc(p.label)}</a>`).join('')}<a class="button secondary" href="#home">Continue as guest</a><button class="button secondary" data-action="schedule">Get help without signing in</button></div><p class="account-disclosure">${esc(loginNote)} No account is needed to call or email INTA.</p></div>`;return;}
  $('#account-content').innerHTML=`<div class="account-panel"><p class="eyebrow">YOUR CORNER OF INTA</p><h1 id="account-title">Welcome, ${esc(session.user.name.split(' ')[0].split('@')[0])}.</h1><p>Your service requests stay private to your account.</p><div class="account-actions"><button class="button primary" data-action="schedule">Request a little help <span aria-hidden="true">+</span></button><button class="button secondary" id="account-refresh">Refresh requests</button>${session.user.broker?'<button id="broker-logout" class="text-button">Sign out</button>':`<a class="text-button" href="${esc(session.signOutUrl)}" target="_top">Sign out</a>`}</div><div id="profile-control"></div><div id="provider-links"></div><section id="account-saves"></section><div id="request-list" class="request-list" aria-live="polite"><p>Loading your requests…</p></div><p class="account-disclosure">This private release lets you test saving and managing requests. It does not send a technician notification. For service, <button class="inline-link" data-action="contact">call or email INTA</button>. ${esc(loginNote)}</p></div>`;
  mountAccountSaves($('#account-saves'),session);
  if(apiConfig.account.privateFiles){
    const section=document.createElement('section');$('#account-saves').after(section);
    const account=session;void import('./account-files.mjs').then(({mountPrivateFiles})=>{if(section.isConnected)mountPrivateFiles(section,account);}).catch(()=>{section.textContent='Private file controls could not load. Refresh My space to retry.';});
  }
  const authPost=path=>fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-INTA-CSRF':session.csrfToken},body:'{}',signal:AbortSignal.timeout(12000)});
  $('#broker-logout')?.addEventListener('click',async()=>{try{const response=await authPost('./api/auth/logout');if(response.status!==204)throw Error();location.reload();}catch{toast('Sign out could not be confirmed. Try again.');}});
  for(const provider of providers){
    const link=document.createElement('button');link.type='button';link.className='text-button';link.textContent='Connect '+provider.label;
    link.onclick=async()=>{try{const response=await authPost('./api/auth/link/'+provider.id);if(!response.ok)throw Error();const data=await response.json();window.location.assign(data.url);}catch{toast('Could not start account linking. Open My space directly and retry.');}};
    $('#provider-links').append(link);
  }
  void renderProfileSetup(attempt);$('#account-refresh').addEventListener('click',loadRequests);await loadRequests();
}
async function renderProfileSetup(attempt){
  const host=$('#profile-control');
  if(!host||!session?.authenticated)return;
  const stillHere=()=>currentView==='account'&&attempt===accountRenderSequence&&host===$('#profile-control');
  try{
    const response=await fetch('./api/profile',{credentials:'same-origin',signal:AbortSignal.timeout(7000)});
    if(!response.ok||!stillHere())return;
    const profile=await response.json();
    if(!stillHere()||profile.ready)return;
    const setup=document.createElement('button');
    setup.className='button secondary';setup.type='button';setup.textContent='Set up My space';
    host.append(setup);
    const status=document.createElement('p');status.className='field-note';status.setAttribute('role','status');
    host.append(status);
    const note=document.createElement('p');note.className='field-note';note.textContent='The site may show that an account was created, without your name or details.';host.append(note);
    setup.addEventListener('click',async()=>{
      setup.disabled=true;status.textContent='Setting up your profile…';
      try{
        const response=await fetch('./api/profile',{method:'POST',credentials:'same-origin',signal:AbortSignal.timeout(7000),
          headers:{'Content-Type':'application/json','X-INTA-CSRF':session.csrfToken},body:'{}'});
        if(!response.ok)throw Error();
        const result=await response.json();if(!stillHere())return;
        if(!result.ready)throw Error();
        status.textContent='My space is ready.';
        setup.remove();note.remove();status.tabIndex=-1;status.focus({preventScroll:true});
        if(response.status===201&&result.created===true)activity.show('account-created');
      }catch{if(stillHere()){status.textContent='Couldn’t confirm setup. Please try again.';setup.disabled=false;}}
    });
  }catch{/* Requests remain available when profile setup is unavailable. */}
}

function savedPartsMarkup(partsRequest) {
  if (!partsRequest) return '';
  return `<h4>${esc(partsRequest.name)}</h4>
    <p>${esc(PARTS_SERVICES[partsRequest.service])}</p>
    <ul>${partsRequest.items.map(item=>`<li>${esc(item.label)}</li>`).join('')}</ul>`;
}

async function loadRequests(){const list=$('#request-list');if(!list||currentView!=='account')return;const attempt=++requestReadSequence;const current=()=>attempt===requestReadSequence&&currentView==='account'&&list===$('#request-list');list.innerHTML='<p role="status">Checking your requests…</p>';try{const response=await fetch('./api/requests',{credentials:'same-origin',signal:AbortSignal.timeout(7000)});const data=await response.json();if(!current())return;if(!response.ok)throw new Error(data.error?.message||'We couldn’t load your requests.');list.innerHTML=data.requests.length?data.requests.map(r=>`<article class="request-item"><div><small>${esc(r.reference)}</small><h3>${esc(SERVICES.find(s=>s.id===r.service)?.name||'Computer help')}</h3><p>${r.service==='web-design'?'Website project':r.mode==='onsite'?'On-site visit':'Remote help'} · ${esc(formatDate(r.preferredDate))} · ${esc(r.preferredTime)} (MT)</p></div><div><span class="request-status">Saved to My space</span><button class="text-button" data-delete-request="${esc(r.id)}" data-reference="${esc(r.reference)}" title="Delete this request and its personal details">Delete</button></div><div class="request-detail"><p>${esc(r.message)}</p>${savedPartsMarkup(r.partsRequest)}<p>Appointment not yet confirmed.</p></div></article>`).join(''):'<div class="empty-requests"><h3>Nothing to worry about here.</h3><p>Your requests will appear here when you save one.</p></div>';
    $$('[data-delete-request]',list).forEach(button=>button.addEventListener('click',()=>confirmDelete(button.dataset.deleteRequest,button.dataset.reference)));
  }catch(error){if(current())list.innerHTML=`<p role="alert">${esc(error.message)} Your saved requests have not been changed.</p>`;}}
function confirmDelete(id,reference){openInfo('Remove this request?',`<p>Delete <strong>${esc(reference)}</strong> and the personal details you submitted. This cannot be undone. If you already arranged an appointment by phone or email, contact INTA to cancel that appointment.</p><div class="account-actions"><button class="button secondary" id="delete-cancel">Keep it</button><button class="button primary" id="delete-confirm">Delete request</button></div>`,'YOUR INFORMATION');$('#delete-cancel').addEventListener('click',()=>hideDialog(infoDialog));$('#delete-confirm').addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{const response=await fetch(`./api/requests/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin',headers:{'Content-Type':'application/json','X-INTA-CSRF':session.csrfToken},body:'{}',signal:AbortSignal.timeout(10000)});if(!response.ok){const data=await response.json();throw new Error(data.error?.message||'The request could not be deleted.');}hideDialog(infoDialog);toast('Request deleted.');loadRequests();}catch(error){toast(error.message);button.disabled=false;}});}

function formData(){const values=new FormData(form);return {name:String(values.get('name')||'').trim(),email:String(values.get('email')||'').trim(),phone:String(values.get('phone')||'').trim(),
  ...(values.get('service')==='hardware'&&pendingPartsRequest?{partsRequest:pendingPartsRequest}:{}),service:values.get('service'),mode:values.get('service')==='web-design'?'remote':values.get('mode'),customerType:values.get('service')==='web-design'?'business':values.get('customerType'),preferredDate:values.get('preferredDate')||'',preferredTime:values.get('preferredTime'),timezone:'America/Denver',contactMethod:values.get('contactMethod'),message:String(values.get('message')||'').trim(),consent:values.get('consent')==='on'};}
function openRequest(service){
  if(submitting){showDialog(requestDialog);return;}
  if(infoDialog.open)hideDialog(infoDialog);if(helpDialog.open)hideDialog(helpDialog);
  if(lastReceipt){form.reset();pendingPartsRequest=null;lastReceipt=null;requestKey=null;formStep=0;lastGuidedDraft='';earlierRequestDraft='';$('#previous-request-draft')?.remove();}
  if(service){$('#request-service').value=service;formStep=0;requestKey=crypto.randomUUID();}
  form.hidden=false;$('#request-success').hidden=true;$('.form-progress').hidden=false;$('#request-title').textContent='Let’s get it sorted.';
  if(session?.authenticated){if(!form.elements.name.value)form.elements.name.value=session.user.name;if(!form.elements.email.value)form.elements.email.value=session.user.email;}
  if(!requestKey)requestKey=crypto.randomUUID();
  companion?.setContext('schedule');renderFormStep();showDialog(requestDialog);
  requestPicker?.sync();renderRequestTip();
  if(!apiAttempted)refreshApi().then(()=>{if(requestDialog.open){if(session?.authenticated){if(!form.elements.name.value)form.elements.name.value=session.user.name;if(!form.elements.email.value)form.elements.email.value=session.user.email;}renderRouteNote();}});
}
function renderRequestKind(){
  const design=form.elements.service.value==='web-design', feedback=form.elements.service.value==='feedback';
  $('#request-title').textContent=design?'Let’s talk about your website.':feedback?'Tell us what went wrong.':'Let’s get it sorted.';
  $('#request-dialog .dialog-subtitle').textContent=design?'Tell us what you want your website to do. We’ll discuss scope and pricing before work starts.':'Tell us what’s happening. We’ll take it from there.';
  $('#request-message-label').textContent=design?'What would you like to build?':feedback?'What would you like us to know?':'What’s going on?';
  $('#request-message').placeholder=design?'Tell us your goal, existing website (if any), and preferred launch date.':'In your own words is perfect.';
  $('#request-mode-field').hidden=design||feedback;
  $('#request-customer-field').hidden=design||feedback;
  $('.form-progress li').textContent=design?'Your project':'Your issue';
}
function renderPartsAttachment(review, attachment) {
  if (!attachment) return;
  const section = document.createElement('section');
  const title = document.createElement('h3');
  title.textContent = attachment.name;
  const action = document.createElement('label');
  action.textContent = 'Help with this build';
  const select = document.createElement('select');
  for (const [key, label] of Object.entries(PARTS_SERVICES)) select.add(new Option(label, key));
  select.value = attachment.service;
  select.addEventListener('change', () => {
    pendingPartsRequest = {...attachment, service: select.value};
    requestKey = crypto.randomUUID();
  });
  action.append(select);
  const list = document.createElement('ul');
  for (const item of attachment.items) {
    const row = document.createElement('li');
    row.textContent = item.label;
    list.append(row);
  }
  const drop = document.createElement('button');
  drop.className = 'text-button';
  drop.type = 'button';
  drop.textContent = 'Remove parts attachment';
  drop.addEventListener('click', () => {
    pendingPartsRequest = null;
    requestKey = crypto.randomUUID();
    section.remove();
    $('#request-submit').focus();
  });
  section.append(title, list, action, drop);
  review.append(section);
}

function renderFormStep(){
  renderRequestKind();

  $$('.form-step').forEach(el=>el.hidden=Number(el.dataset.step)!==formStep);$$('.form-progress li').forEach((el,index)=>{el.classList.toggle('current',index===formStep);index===formStep?el.setAttribute('aria-current','step'):el.removeAttribute('aria-current');});
  $('#request-back').hidden=formStep===0;$('#request-next').hidden=formStep===2;$('#request-submit').hidden=formStep!==2;$('#request-step-label').textContent=`Step ${formStep+1} of 3`;$('#request-next').innerHTML=formStep===0?'A good time <span aria-hidden="true">+</span>':'Review request <span aria-hidden="true">+</span>';$('#form-error').hidden=true;
  renderRequestTip();
  if(formStep===2){companion?.setRequestState?.('review');const d=formData();$('#request-review').innerHTML=`<dl><dt>${d.service==='web-design'?'Your project':d.service==='feedback'?'Your feedback':'Your issue'}</dt><dd>${esc(SERVICES.find(s=>s.id===d.service)?.name)}</dd>${['web-design','feedback'].includes(d.service)?'':`<dt>Help</dt><dd>${d.mode==='onsite'?'On-site in Colorado':'Remote session'} · ${esc(d.customerType)}</dd>`}<dt>Your name</dt><dd>${esc(d.name)}</dd><dt>Contact</dt><dd>${esc(d.contactMethod==='phone'?d.phone:d.email)}</dd><dt>Best time</dt><dd>${esc(formatDate(d.preferredDate))}, ${esc(d.preferredTime)} (Mountain Time)</dd>${d.service==='feedback'?'':`<dt>${d.service==='web-design'?'Pricing':'Starting rate'}</dt><dd>${d.service==='web-design'||d.mode==='onsite'?'Quoted individually':`From $${d.customerType==='business'?30:20}/hour · agreed before work`}</dd>`}</dl><p>${esc(d.message)}</p>`;renderPartsAttachment($('#request-review'),d.partsRequest);renderRouteNote();}
}
function renderRouteNote(){const live=onlineAvailable();$('#request-submit').textContent=live?'Save request':'Prepare email request';$('#request-route-note').innerHTML=live?'This private preview saves your request to My space. It does not notify a technician. For service, call or email INTA.':`Next, open your email app with this request ready to review. <strong>You choose when to send.</strong> Preparing a draft does not book an appointment.${apiConfig&&!session?.authenticated?` You can also <a href="${esc(session.signInUrl)}" target="_top">sign in</a> to save it to My space.`:''}`;}
function validateStep(step){const visible=$(`.form-step[data-step="${step}"]`);for(const control of $$('input,select,textarea',visible)){if(control.required&&!String(control.value).trim()&&control.type!=='checkbox'){control.focus();return 'Please fill in the highlighted field.';}if(!control.checkValidity()){control.reportValidity();return 'Please check the highlighted field.';}}
  const d=formData();if(step===0&&d.message.length<10){$('#request-message').focus();return 'A little more detail helps—please use at least 10 characters.';}if(step===1&&d.contactMethod==='phone'&&!d.phone){$('#request-phone').focus();return 'Please add a phone number for your callback.';}if(step===1&&d.preferredDate&&d.preferredDate<mountainDate()){return 'Choose today or a future date for your request.';}if(step===1&&d.preferredDate&&new Date(d.preferredDate+'T12:00:00Z')>new Date(Date.now()+366*86400000)){return 'Please choose a date within the next year.';}if(step===1&&d.phone&&(!/^[+()\d\s.\-]+$/.test(d.phone)||d.phone.replace(/\D/g,'').length<7)){return 'Please enter a phone number with at least seven digits, or leave it blank for email.';}return '';}
function formError(message){$('#form-error').textContent=message;$('#form-error').hidden=false;}
$('#request-next').addEventListener('click',()=>{const error=validateStep(formStep);if(error){formError(error);return;}formStep++;renderFormStep();$('.form-step:not([hidden]) input,.form-step:not([hidden]) select,.form-step:not([hidden]) textarea')?.focus({preventScroll:true});});
$('#request-back').addEventListener('click',()=>{if(formStep>0){companion?.setRequestState?.('edit');formStep--;renderFormStep();}});
form.addEventListener('input',event=>{if(!submitting){companion?.setRequestState?.('edit');requestKey=crypto.randomUUID();$('#form-error').hidden=true;if(event.target.name==='service')renderRequestKind();if(['message','service'].includes(event.target.name))renderRequestTip();}});
$('#request-service').addEventListener('change',()=>{
  if(submitting)return;
  companion?.setRequestState?.('edit');
  requestKey=crypto.randomUUID();
  $('#form-error').hidden=true;
  renderRequestKind();
  renderRequestTip();
});
form.addEventListener('submit',async event=>{
  event.preventDefault();if(submitting)return;
  if(formStep!==2){$('#request-next').click();return;}
  const error=validateStep(2);if(error){formError(error);return;}const data=formData();if(!data.consent){formError('Please confirm that INTA may contact you about your request.');return;}
  if(!onlineAvailable()){showEmailHandoff(data);if(data.service==='feedback')activity.show('feedback-draft');return;}
  companion?.setRequestState?.('edit');companion?.setRequestState?.('review');companion?.setRequestState?.('open');submitting=true;form.inert=true;form.setAttribute('aria-busy','true');$('#request-submit').disabled=true;$('#request-submit').textContent='Saving your request…';$('#form-error').hidden=true;
  try{const response=await fetch('./api/requests',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-INTA-CSRF':session.csrfToken,'Idempotency-Key':requestKey},body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});const result=await response.json();if(!response.ok)throw new Error(result.error?.message||'Your request could not be saved. Please try again.');lastReceipt=result.request;showSavedReceipt(result.request);if(response.status===201&&!result.replayed)activity.show(data.service==='feedback'?'feedback-saved':'request-saved');}
  catch(error){companion?.setRequestState?.('fail');formError(error.name==='TimeoutError'?'The connection timed out. Try again to check the same request; it will not be duplicated.':error.message);}
  finally{submitting=false;form.inert=false;form.removeAttribute('aria-busy');$('#request-submit').disabled=false;renderRouteNote();}
});
function focusHandoff(){const title=$('#request-success .success-title');title.tabIndex=-1;title.focus();}
function showEmailHandoff(data){
  form.hidden=true;$('.form-progress').hidden=true;
  const handoff=$('#request-success'), text=requestText(data);
  handoff.hidden=false;
  handoff.innerHTML=`<div class="success-mark" aria-hidden="true">✉</div><h3 class="success-title">Your request is ready to send.</h3><p class="receipt-note">Open your email app and press Send there, or call to arrange help. Nothing has been sent or booked yet.</p><div class="success-actions"><a class="button primary" id="email-open" href="${esc(emailRequestURL(data))}">Open email app</a><a class="button secondary" href="tel:+17206219202">Call INTA</a><button class="button secondary" id="copy-request">Copy request</button><button class="button secondary" id="edit-request">Edit</button></div><div id="request-copy-fallback" hidden><label for="request-copy-text">Select and copy your full request</label><textarea id="request-copy-text" readonly rows="6"></textarea><p class="field-note">Paste it into a message to <a href="mailto:herb@intacomputerservices.com">herb@intacomputerservices.com</a>.</p></div><p id="request-copy-status" class="field-note" role="status"></p>`;
  focusHandoff();
  $('#email-open').addEventListener('click',()=>companion?.setRequestState?.('open'));
  $('#copy-request').addEventListener('click',async()=>{
    const status=$('#request-copy-status'),fallback=$('#request-copy-fallback'),box=$('#request-copy-text');
    try{
      await navigator.clipboard.writeText(text);
      if(status.isConnected&&!handoff.hidden)status.textContent='Copied.';
    }catch{
      if(!status.isConnected||handoff.hidden||!requestDialog.open)return;
      fallback.hidden=false;box.value=text;box.focus();box.select();
      status.textContent='Automatic copying is unavailable. The full request is selected for you to copy.';
    }
  });
  $('#edit-request').addEventListener('click',()=>{
    companion?.setRequestState?.('edit');form.hidden=false;$('.form-progress').hidden=false;
    handoff.hidden=true;handoff.replaceChildren();renderFormStep();
    $('#request-review').tabIndex=-1;$('#request-review').focus();
  });
}
function showSavedReceipt(request){companion?.setRequestState?.('confirm');form.hidden=true;$('.form-progress').hidden=true;$('#request-success').hidden=false;$('#request-title').textContent='One less thing on your mind.';$('#request-success').innerHTML=`<div class="success-mark" aria-hidden="true">✓</div><h3 class="success-title">Your request is saved.</h3><p class="receipt-note">You can find it in My space. This is a request receipt, not a confirmed appointment. This private preview does not send a technician notification; please call or email INTA when you’re ready to arrange service.</p><div class="success-reference"><span>YOUR REFERENCE</span><b>${esc(request.reference)}</b></div><div class="success-actions"><button class="button primary" id="receipt-account">View my requests</button><button class="button secondary" id="receipt-download">Save a copy</button><a class="button secondary" href="${esc(emailRequestURL(request))}">Email INTA</a></div>`;$('#receipt-account').addEventListener('click',()=>{hideDialog(requestDialog);location.hash='account';if(currentView==='account')renderAccount();});$('#receipt-download').addEventListener('click',()=>downloadText(`INTA-${request.reference}.txt`,receiptText(request)));companion?.setContext('success');}
function downloadText(filename,text){const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function copyText(text){try{await navigator.clipboard.writeText(text);toast('Copied.');}catch{openInfo('Copy this when you’re ready.',`<textarea readonly rows="6" aria-label="Text to copy">${esc(text)}</textarea><p class="field-note">Select the text and use your device’s Copy command.</p>`);}}
document.addEventListener('click',event=>{const button=event.target.closest('[data-copy]');if(button)copyText(button.dataset.copy);});
window.addEventListener('pagehide',()=>{arcade?.pause?.();workstation?.pause?.();homeSaver?.pause?.();freeRoam?.pause?.();companion?.pause();});
window.addEventListener('pageshow',event=>{if(event.persisted){syncCompanionLifecycle();if(currentView==='account')renderAccount();}});
route();

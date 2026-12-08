import {mountDaedalosDesktop} from './daedalos-desktop.mjs';
import {SCREEN_SAVERS,createScreensaverRenderer} from './classic-screensavers.mjs';
export {SCREEN_SAVERS,createScreensaverRenderer} from './classic-screensavers.mjs';
import {mountAdaptiveEnvironment} from './environment-workstation.js';
import {WINDOWS_APPS,PINNED_WINDOWS_APPS,isModernWindows,installWindowsShell,mountWindowsPractice,windowsMark,windowsPracticeContent} from './windows-practice.mjs';

/**
 * INTA's little computer. A browser desktop and illustrative PC planner, not an
 * operating-system emulator or a hardware detector. A separate, explicitly
 * started Vintage computer app loads the optional local emulator assets.
 */
export const WORKSTATION_PARTS = Object.freeze([
  {id:'cpu',name:'Processor',short:'CPU',role:'The thinking part',description:'Carries out the instructions that make your apps work. The processor must match the motherboard socket.',symptom:'My computer is slow, freezing, or overheating.',topic:'performance',position:[30,24,32,28]},
  {id:'ram',name:'Memory',short:'RAM',role:'Room for your open apps',description:'Fast, temporary working space. More memory can help when your open apps are running out of room; it does not replace a backup.',symptom:'My computer slows down with several apps open, or I want a memory upgrade.',topic:'performance',position:[68,18,16,38]},
  {id:'storage',name:'Storage',short:'SSD / disk',role:'A home for your files',description:'Keeps your files and apps when power is off. If a drive clicks, disappears, or loses files, stop unnecessary writes and ask for help before replacing it.',symptom:'My storage is full, my drive is failing, or I need help recovering files.',topic:'files',position:[15,70,45,12]},
  {id:'gpu',name:'Graphics',short:'GPU',role:'Brings the screen to life',description:'Creates the pictures on your display. Some processors have built-in graphics; a separate card can help with demanding games and creative work.',symptom:'My screen has glitches, no picture, or poor game performance.',topic:'display',position:[14,55,72,12]},
  {id:'board',name:'Motherboard',short:'Main board',role:'Connects everything',description:'Joins the processor, memory, storage and expansion cards. Socket, memory generation, firmware and physical fit all matter when choosing parts.',symptom:'My computer will not start or I need help checking whether replacement parts fit.',topic:'hardware',position:[12,86,55,10]},
  {id:'power',name:'Power supply',short:'Power',role:'Steady power, safely',description:'Supplies power to the computer. This drawing is for exploration: never open a power supply. Have damaged or unreliable power equipment checked.',symptom:'My PC will not turn on, shuts off unexpectedly, or needs a replacement power supply.',topic:'hardware',position:[66,71,26,25]},
  {id:'cooling',name:'Cooling',short:'Fan',role:'A little breathing room',description:'Moves heat away from components. Keep vents clear. A loud fan or heat problem needs its cause checked before buying parts.',symptom:'My computer is too hot or its fan is unusually loud.',topic:'performance',position:[76,1,22,16]},
  {id:'monitor',name:'Monitor',short:'Display',role:'Your view into the computer',description:'Check the monitor power, selected input and display cable before assuming the computer needs a replacement. Click the desktop to explore its apps.',symptom:'My monitor has no picture, flickers, or needs replacing.',topic:'display',position:null},
]);

export const BUILD_PLATFORMS = Object.freeze({
  classic:{name:'Classic desktop',socket:'Period platform',memory:'DDR',cpus:['Classic everyday processor','Classic performance processor'],boards:['Classic desktop board'],rams:['512 MB DDR','1 GB DDR','2 GB DDR'],gpus:['Integrated classic graphics','Period graphics card'],storage:['80 GB hard drive','160 GB hard drive'],power:['Period desktop supply'],cooling:['Classic air cooler']},
  everyday:{name:'Modern everyday',socket:'AM5',memory:'DDR5',cpus:['6-core AM5 processor','8-core AM5 processor'],boards:['AM5 / DDR5 desktop board','AM5 / DDR5 compact board'],rams:['16 GB DDR5','32 GB DDR5','64 GB DDR5'],gpus:['Processor graphics, if supported','Compact graphics card'],storage:['500 GB NVMe SSD','1 TB NVMe SSD','2 TB NVMe SSD'],power:['550 W quality supply','650 W quality supply','750 W quality supply'],cooling:['Compatible air cooler','Compatible tower air cooler']},
  gaming:{name:'Modern gaming',socket:'AM5',memory:'DDR5',cpus:['8-core AM5 processor','12-core AM5 processor'],boards:['AM5 / DDR5 gaming board','AM5 / DDR5 compact board'],rams:['32 GB DDR5','64 GB DDR5'],gpus:['Mainstream gaming graphics card','High-performance graphics card'],storage:['1 TB NVMe SSD','2 TB NVMe SSD','4 TB NVMe SSD'],power:['750 W quality supply','850 W quality supply','1000 W quality supply'],cooling:['Compatible tower air cooler','Compatible liquid cooler']},
});
const DEFAULT_BUILD=Object.freeze({preset:'everyday',monitor:'wide',case:'glass'});
const BUILD_FIELDS={cpu:'cpus',board:'boards',ram:'rams',gpu:'gpus',storage:'storage',power:'power',cooling:'cooling'};
const APP_LIST=Object.freeze([
  {id:'browser',name:'Internet',icon:'browser'},
  {id:'help',name:'Help & support',icon:'help'},
  {id:'printer',name:'My printer',icon:'printer'},
  {id:'email',name:'My email',icon:'mail'},
  {id:'notes',name:'Notepad',icon:'notes'},
  {id:'paint',name:'Paint',icon:'paint'},
  {id:'calculator',name:'Calculator',icon:'calculator'},
  {id:'environment',name:'Personalize',icon:'display'},
  {id:'display',name:'Screensavers',icon:'display'},
  {id:'arcade',name:'Games',icon:'games'},
  {id:'emulator',name:'Vintage computer',icon:'computer'},
]);
const EXTRA_APPS=Object.freeze([{id:'explorer',name:'File Explorer',icon:'notes'},{id:'network',name:'Quick Settings',icon:'computer'},{id:'email-support',name:'Email troubleshooting',icon:'mail'}]);
const STORE='inta.customer.workstation.v1',NOTES='inta.customer.workstation.notes.v1';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(v,min,max)=>Math.min(Math.max(Number(v)||0,min),Math.max(min,max));
let nextId=0;

export function normalizeBuild(value={}){
  const source=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  const preset=Object.hasOwn(BUILD_PLATFORMS,source.preset)?source.preset:'classic',platform=BUILD_PLATFORMS[preset];
  const result={preset,case:['beige','glass'].includes(source.case)?source.case:(preset==='gaming'?'glass':'beige'),monitor:['crt','wide'].includes(source.monitor)?source.monitor:(preset==='classic'?'crt':'wide')};
  for(const [field,list]of Object.entries(BUILD_FIELDS))result[field]=Number.isInteger(source[field])&&source[field]>=0&&source[field]<platform[list].length?source[field]:(field==='ram'&&preset==='classic'?1:0);
  return result;
}
export function changeBuildPreset(build,preset){
  if(!Object.hasOwn(BUILD_PLATFORMS,preset))return normalizeBuild(build);
  return normalizeBuild({preset,case:preset==='classic'?'beige':'glass',monitor:preset==='classic'?'crt':'wide'});
}
export function describeBuild(build){
  const clean=normalizeBuild(build),platform=BUILD_PLATFORMS[clean.preset];
  return {preset:platform.name,...Object.fromEntries(Object.entries(BUILD_FIELDS).map(([field,list])=>[field,platform[list][clean[field]]])),monitor:clean.monitor==='crt'?'Classic CRT style':'Wide flat-panel style',case:clean.case==='glass'?'Glass gaming tower style':'Classic beige tower style'};
}
export function buildSummary(build){const spec=describeBuild(build);return ['My INTA build sketch',...Object.entries(spec).map(([key,value])=>`${{preset:'Style',cpu:'Processor',board:'Motherboard',ram:'Memory',gpu:'Graphics',storage:'Storage',power:'Power supply',cooling:'Cooling',monitor:'Monitor',case:'Case'}[key]}: ${value}`),'Illustrative component classes. Exact models, compatibility, firmware, power and fit still need review.'].join('\n');}
export function makeWorkstationContext({topic='hardware',part=null,model='',message='',build={}}={}){
  const selected=WORKSTATION_PARTS.find(item=>item.id===part);
  const raw=selected?.topic||topic,categories={performance:'slow',files:'data',display:'hardware',general:'other',printer:'printer',email:'email',wifi:'wifi',malware:'malware',slow:'slow',hardware:'hardware',data:'data',other:'other'},category=Object.hasOwn(categories,raw)?categories[raw]:'other';
  return {topic:category,category,part:selected?.id||null,model:String(model).trim().slice(0,120),message:String(message||selected?.symptom||'I would like help with my computer.').trim().slice(0,3000),build:describeBuild(build)};
}

/** Service-request categories and guide categories are different vocabularies.
 * A general question must reach the guide's symptom classifier without an
 * explicit "other" category overriding the words the visitor actually typed.
 */
export function makeWorkstationHelpContext(value={}){
  const source=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  const context=makeWorkstationContext(source);
  if(!source.part&&(source.topic===undefined||source.topic==='general')){
    delete context.category;delete context.topic;
  }
  // Real browser hints are separate from hardware models and are normalized by
  // the help engine. The selected visual era is never treated as a real device.
  for(const field of ['browser','os'])if(typeof source[field]==='string'&&/^[a-z0-9-]{1,32}$/u.test(source[field]))context[field]=source[field];
  return context;
}

/** Arithmetic only. Never evaluates JS, names, functions or property access. */
export function calculate(expression){
  const source=String(expression).replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-').trim();
  if(!source||source.length>160||/[^\d.()+*/%\s-]/u.test(source))throw new Error('Use numbers and arithmetic symbols.');
  const tokens=source.match(/(?:\d+(?:\.\d*)?|\.\d+)|[()+*/%-]/g)||[];
  let pos=0,depth=0;
  function primary(){
    if(++depth>24)throw new Error('That calculation is too deeply nested.');
    let value;const token=tokens[pos++];
    if(token==='+'||token==='-')value=(token==='-'?-1:1)*primary();
    else if(token==='('){value=sum();if(tokens[pos++]!==')')throw new Error('Close each parenthesis.');}
    else if(token&&/^\d|^\./u.test(token))value=Number(token);
    else throw new Error('Complete the calculation first.');
    while(tokens[pos]==='%'){value/=100;pos++;}
    depth--;return value;
  }
  function product(){let value=primary();while(['*','/'].includes(tokens[pos])){const op=tokens[pos++],right=primary();if(op==='/'&&right===0)throw new Error('Cannot divide by zero.');value=op==='*'?value*right:value/right;}return value;}
  function sum(){let value=product();while(['+','-'].includes(tokens[pos])){const op=tokens[pos++],right=product();value=op==='+'?value+right:value-right;}return value;}
  const value=sum();if(pos!==tokens.length||!Number.isFinite(value))throw new Error('Check the calculation.');return Number(value.toPrecision(12));
}


/** Idle screensaver for the original illustrated home monitor. No emulator. */
export function mountScreenSaverPreview(container,{settings={},delay=45000,saver='pipes'}={}){
  if(!container?.ownerDocument)throw new TypeError('A screen container is required.');
  const doc=container.ownerDocument,win=doc.defaultView,media=win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const existingCanvas=container.tagName?.toLowerCase()==='canvas',canvas=existingCanvas?container:doc.createElement('canvas');
  const priorContainerStyle=container.getAttribute('style');
  if(!existingCanvas){container.style.position='absolute';container.style.inset='0';container.style.display='block';container.style.pointerEvents='none';container.style.zIndex='8';container.append(canvas);}
  canvas.classList.add('ws-home-saver-canvas');canvas.setAttribute('aria-hidden','true');canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:none;pointer-events:none;border-radius:inherit;z-index:8';
  let prefs={...settings},paused=false,visible=true,disposed=false,active=false,timer=null,frame=null,renderer=null,lastFrame=0,lastActivity=0;
  const motion=()=>prefs.motion!==false&&prefs.motion!=='off'&&!media?.matches&&prefs.screensavers!==false;
  const canRun=()=>!paused&&!disposed&&!doc.hidden&&visible&&motion();
  function clear(){if(timer!==null)win.clearTimeout(timer);timer=null;}
  function stop(){if(frame!==null)win.cancelAnimationFrame(frame);frame=null;active=false;canvas.style.display='none';renderer?.destroy();renderer=null;}
  function schedule(){clear();if(canRun())timer=win.setTimeout(()=>{timer=null;start();},Math.max(1000,Number(delay)||45000));}
  function tick(t=0){if(!active||!canRun()){stop();return;}if(t-lastFrame>=33||!t){renderer?.draw(lastFrame?Math.min(100,t-lastFrame):0);lastFrame=t;}frame=win.requestAnimationFrame(tick);}
  function start(){if(!canRun())return;clear();stop();const rect=container.getBoundingClientRect();canvas.width=Math.max(120,Math.round(rect.width));canvas.height=Math.max(80,Math.round(rect.height));try{renderer=createScreensaverRenderer(canvas,saver);}catch{return;}canvas.style.display='block';active=true;lastFrame=0;tick();}
  function activity(){if(disposed)return;const now=Date.now();if(active)stop();if(now-lastActivity>1000){lastActivity=now;schedule();}}
  function pause(){paused=true;clear();stop();}
  function resume(){paused=false;schedule();}
  function setSettings(value={}){prefs={...prefs,...value};if(!motion()){clear();stop();}else schedule();}
  const visibility=()=>{if(doc.hidden){clear();stop();}else schedule();},motionChange=()=>setSettings({});
  doc.addEventListener('pointerdown',activity,{passive:true});doc.addEventListener('pointermove',activity,{passive:true});doc.addEventListener('keydown',activity);doc.addEventListener('visibilitychange',visibility);media?.addEventListener('change',motionChange);
  const observer=typeof win.IntersectionObserver==='function'?new win.IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(!visible){clear();stop();}else schedule();}):null;observer?.observe(container);
  schedule();
  return {pause,resume,setSettings,preview:start,getState:()=>({active,paused,visible,animating:frame!==null}),destroy(){if(disposed)return;pause();disposed=true;observer?.disconnect();media?.removeEventListener('change',motionChange);doc.removeEventListener('pointerdown',activity);doc.removeEventListener('pointermove',activity);doc.removeEventListener('keydown',activity);doc.removeEventListener('visibilitychange',visibility);if(!existingCanvas){canvas.remove();if(priorContainerStyle===null)container.removeAttribute('style');else container.setAttribute('style',priorContainerStyle);}}};
}

function icon(id){
  const paths={browser:'<circle cx="20" cy="20" r="16"/><path d="M4 20h32M20 4c11 9 11 23 0 32-11-9-11-23 0-32zM7 11h26M7 29h26"/>',help:'<circle cx="20" cy="20" r="15"/><path d="M15 15a5 5 0 1 1 8 4c-3 2-3 3-3 5m0 5h.01"/>',printer:'<path d="M10 14V5h20v9M10 29H5V15h30v14h-5M10 23h20v12H10zM28 19h2M14 28h12"/>',mail:'<rect x="4" y="8" width="32" height="24" rx="2"/><path d="m5 10 15 12 15-12"/>',notes:'<path d="M10 4h19l4 5v27H7V4h3m2 8h15m-15 6h15m-15 6h15m-15 6h10M10 4v32"/>',paint:'<path d="M21 4C1 2-4 31 15 35c7 2 2-8 8-8 16 2 20-19-2-23z"/><circle cx="12" cy="15" r="2"/><circle cx="20" cy="11" r="2"/><circle cx="28" cy="16" r="2"/><path d="m22 32 13-17 3 3-13 17-5 2z"/>',calculator:'<rect x="8" y="3" width="24" height="34" rx="3"/><path d="M12 8h16v8H12zM12 22h2m5 0h2m5 0h2M12 28h2m5 0h2m5 0h2M12 33h2m5 0h2m5 0h2"/>',display:'<rect x="3" y="5" width="34" height="24" rx="2"/><path d="M14 35h12m-6-6v6M7 9h26v16H7z"/>',games:'<path d="M10 12h20c9 0 11 21 5 22-3 0-6-7-9-7H14c-3 0-6 7-9 7-6-1-4-22 5-22zM10 17v10m-5-5h10m13-5h.1m4 5h.1"/>',computer:'<rect x="2" y="4" width="25" height="20" rx="2"/><path d="M11 24v6m-7 0h19M30 5h8v30h-8zM33 11h2m-2 6h2M5 8h19v12H5z"/>',folder:'<path d="M3 9h13l4 5h17v20H3zM3 14h34"/>'};
  return `<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">${paths[id]||paths.computer}</svg>`;
}

function towerDrawing(){return `<svg viewBox="0 0 320 430" class="ws-tower-art" aria-hidden="true" focusable="false"><defs><linearGradient id="ws-case-shade" x2="1" y2="1"><stop stop-color="#f5ecd0"/><stop offset="1" stop-color="#b2aa90"/></linearGradient></defs><path class="ws-tower-side" d="M26 35 73 12h224v376l-44 26H26z"/><rect class="ws-tower-shell" x="26" y="35" width="227" height="379" rx="10"/><path d="M46 57h187v331H46z" fill="#6c7e74"/><path d="M49 61h181v324H49z" fill="#7c9a85" stroke="#496959" stroke-width="2"/><g stroke="#c3c6a0" fill="none" opacity=".8"><path d="M62 79h45v53m-45-39h30v50M63 358h58v-66m-45 80v-58h47M125 81h58v73m-49-62h35v50M63 230h33v31h98M134 244h63v44M194 190h24v130"/></g><g class="ws-tower-cpu"><rect x="98" y="126" width="70" height="71" rx="4" fill="#bac5ca" stroke="#4e5e64" stroke-width="6"/><path d="M111 139h44v44h-44z" fill="#d8dedc"/><path d="M103 119h60m-60 86h60" stroke="#c9ba78" stroke-width="5"/><text x="133" y="165" text-anchor="middle" fill="#50625c">CPU</text></g><g fill="#315e42" stroke="#b6bd7d" stroke-width="2"><rect x="183" y="107" width="13" height="112"/><rect x="205" y="107" width="13" height="112"/></g><g fill="#234735"><path d="M185 118h9v18h-9zm0 25h9v18h-9zm0 25h9v18h-9zm0 25h9v18h-9zM207 118h9v18h-9zm0 25h9v18h-9zm0 25h9v18h-9zm0 25h9v18h-9z"/></g><rect x="61" y="238" width="162" height="41" rx="4" fill="#4d6483" stroke="#a6bac4" stroke-width="3"/><circle class="ws-gpu-fan" cx="100" cy="258" r="15" fill="#253d4b" stroke="#bbc8c6"/><path d="M136 249h70m-70 8h70m-70 8h70" stroke="#afbec5"/><rect x="65" y="298" width="92" height="37" rx="4" fill="#c7b690" stroke="#695e4c" stroke-width="3"/><text x="111" y="321" text-anchor="middle" fill="#4d463b">STORAGE</text><rect x="173" y="300" width="58" height="81" rx="4" fill="#4b575d" stroke="#9aa4a2" stroke-width="3"/><path d="M181 312h41m-41 7h41m-41 7h41m-41 7h41m-41 7h41m-41 7h41m-41 7h41" stroke="#8d9d9c"/><circle cx="222" cy="70" r="20" fill="#344d47" stroke="#bbc7bc" stroke-width="4"/><path d="M219 70c-25-18-10-27 3-5 25-18 30 1 4 8 8 26-10 28-10 4-22 1-22-15 3-7" fill="#b8c6b6"/><circle cx="222" cy="70" r="5" fill="#dce0c9"/><path d="M255 35 294 15v371l-39 23" fill="#918e7d" opacity=".7"/><path d="M266 63h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18" stroke="#5c6158"/><circle cx="275" cy="352" r="9" fill="#a5bb78" stroke="#e0e4b7"/><path d="M274 345v8" stroke="#45634e"/></svg>`;}

export function mountWorkstation(container,{onHelp=()=>{},onRequest=()=>{},onAction=()=>{},onSpeak=()=>{},settings={}}={}){
  if(!container||typeof container.querySelector!=='function')throw new TypeError('Workstation needs a container element.');
  const doc=container.ownerDocument,win=doc.defaultView,id=`inta-workstation-${++nextId}`;
  let disposed=false,paused=false,visible=true,prefs={...settings},build=normalizeBuild(DEFAULT_BUILD),selectedPart='cpu',activeWindow=null,z=10,windows=new Map(),drag=null,paintDrag=null,expanded=false,activeSaver=false,saver='pipes',idleDelay=90000,idleTimer=null,saverFrame=null,lastIdleReset=0,saverLast=0,saverRenderer=null,paintHistory=[],emulator=null;
  const media=win.matchMedia?.('(prefers-reduced-motion: reduce)');
  try{const saved=JSON.parse(win.localStorage.getItem(STORE));if(saved?.build)build=normalizeBuild(saved.build);if(SCREEN_SAVERS.some(s=>s.id===saved?.saver))saver=saved.saver;if([0,30000,60000,90000,120000].includes(saved?.idleDelay))idleDelay=saved.idleDelay;}catch{}
  container.innerHTML=`<section class="inta-workstation" id="${id}" aria-label="Interactive computer and PC builder"><header class="ws-header"><div class="ws-toolbar-label"><h2>Computer corner</h2><span>Open an app or explore a part.</span></div><div class="ws-header-actions"><button type="button" data-ws-action="exit-expanded" hidden>Return to the website</button><button type="button" data-ws-action="fullscreen-room" title="Expand the computer and its tower together">Expand workstation</button><button type="button" data-ws-action="help" title="Get step-by-step computer help">Ask for help</button></div></header><div class="ws-layout ws-desk-room"><div class="ws-room-wall" aria-hidden="true"></div><div class="ws-desk-plane" aria-hidden="true"></div><div class="ws-computer"><div class="ws-monitor" data-style="crt"><div class="ws-monitor-bezel"><div class="ws-screen" tabindex="0" aria-label="Interactive virtual desktop"><div class="ws-wallpaper" aria-hidden="true"><span class="ws-cloud one"></span><span class="ws-cloud two"></span><span class="ws-hill back"></span><span class="ws-hill front"></span></div><div class="ws-desktop-icons">${APP_LIST.map(app=>`<button type="button" class="ws-desktop-icon" data-ws-app="${app.id}" title="Open ${esc(app.name)}">${icon(app.icon)}<span>${esc(app.name)}</span></button>`).join('')}</div><div class="ws-welcome" aria-hidden="true"><span>Welcome to</span><strong>your little<br>computer.</strong><small>Curiosity looks good on you.</small></div><div class="ws-windows"></div><div class="ws-start-menu" id="${id}-start-menu" hidden><div class="ws-start-name">${icon('computer')}<span>Welcome, explorer.</span></div>${APP_LIST.map(app=>`<button type="button" data-ws-app="${app.id}">${icon(app.icon)}<span>${esc(app.name)}</span></button>`).join('')}<button type="button" data-ws-action="show-desktop">Show desktop</button></div><div class="ws-taskbar"><button type="button" class="ws-start" data-ws-action="start" aria-controls="${id}-start-menu" aria-expanded="false" title="Open the Start menu">${icon('computer')}<b>start</b></button><div class="ws-tasks" aria-label="Open apps"></div><button type="button" class="ws-screen-expand" data-ws-action="fullscreen-screen" title="Expand the virtual desktop">⛶<span class="ws-sr-only"> Expand desktop</span></button></div><div class="ws-screensaver" hidden role="button" tabindex="0" aria-label="Screensaver. Click or press a key to return to your desktop."><canvas width="800" height="550" aria-hidden="true"></canvas><span class="ws-saver-label">Pipes · click or press a key to return</span></div></div><div class="ws-monitor-chin"><b>INTA<span>computer club</span></b><button type="button" data-ws-action="preview-saver" title="Preview your screensaver"><span aria-hidden="true"></span>Rest the screen</button></div></div><div class="ws-monitor-neck" aria-hidden="true"></div><div class="ws-monitor-foot" aria-hidden="true"></div></div><section class="ws-working-desk" aria-label="Keyboard and mouse beneath the monitor" data-desk-mode="computer"><div class="ws-desk-deck" data-ws-desk-hardware><p class="ws-desk-loading" role="status">Connecting keyboard and mouse…</p></div><p class="ws-desk-connection" data-ws-desk-state>Desk input is connected to the computer. Open an app to type.</p></section><div class="ws-computer-caption"><span>Click once to open an app. Drag its title bar to move it.</span><span>INTA desktop · a playful browser recreation. Vintage computer opens real emulation.</span></div></div><aside class="ws-builder" aria-label="Build your computer"><div class="ws-tower" data-case="glass">${towerDrawing()}<div class="ws-part-hotspots">${WORKSTATION_PARTS.filter(p=>p.position).map(p=>`<button type="button" data-ws-part="${p.id}" style="left:${p.position[0]}%;top:${p.position[1]}%;width:${p.position[2]}%;height:${p.position[3]}%" title="${esc(p.name)}: ${esc(p.role)}" aria-label="Explore ${esc(p.name)}" aria-pressed="${p.id==='cpu'}"><span>${esc(p.short)}</span></button>`).join('')}</div></div><details class="ws-builder-options"><summary>PC build options</summary><div class="ws-builder-heading"><p>Select a part to see what it does.</p></div><div class="ws-preset-control"><label for="${id}-preset">Choose a setup</label><select id="${id}-preset" data-ws-setting="preset">${Object.entries(BUILD_PLATFORMS).map(([key,p])=>`<option value="${key}">${esc(p.name)}</option>`).join('')}</select></div><div class="ws-part-tabs" aria-label="Computer parts">${WORKSTATION_PARTS.map(p=>`<button type="button" data-ws-part="${p.id}" aria-pressed="${p.id==='cpu'}">${esc(p.short)}</button>`).join('')}</div></details></aside></div><div class="ws-detail-layout"><section class="ws-part-details" role="region" aria-label="Selected computer part"></section><section class="ws-build-summary"><div class="ws-summary-heading"><h3>Your build sketch</h3><button type="button" data-ws-action="copy-build">Copy build</button></div><dl></dl><p class="ws-build-note">Explore component classes here. INTA can check exact models, firmware, dimensions and power before you buy.</p><div class="ws-build-actions"><button type="button" data-ws-action="request-build">Ask INTA about this build</button><button type="button" data-ws-action="reset-build">Reset build</button></div></section></div><footer class="ws-footer"><span>Made for a little exploring, learning and play.</span><button type="button" data-ws-action="clear-saved">Clear saved computer</button></footer><div class="ws-announcement ws-feedback" role="status" aria-live="polite"></div></section>`;
  const root=container.querySelector('.inta-workstation'),screen=root.querySelector('.ws-screen'),windowHost=root.querySelector('.ws-windows'),live=root.querySelector('.ws-announcement'),saverElement=root.querySelector('.ws-screensaver'),saverCanvas=saverElement.querySelector('canvas'),downloadReleases=new Map();
  const room=root.querySelector('.ws-desk-room'),deskFoot=root.querySelector('.ws-monitor-foot');
  const stage=root.querySelector('[data-ws-desk-hardware]');
  const placeDeskPlane=()=>{
    const bounds=room.getBoundingClientRect(),foot=deskFoot.getBoundingClientRect(),deck=stage.getBoundingClientRect();
    if(!bounds.width||!deck.height)return;
    // Anchor the table to the real footprint; different monitor/device styles
    // and phone breakpoints can resize without separating the objects.
    const top=Math.max(42,foot.bottom-bounds.top-Math.min(39,foot.height+15));
    const depth=Math.max(120,deck.bottom-bounds.top-top+13);
    room.style.setProperty('--ws-surface-back',Math.round(top)+'px');
    room.style.setProperty('--ws-surface-depth',Math.round(depth)+'px');
  };
  const noMotion=()=>prefs.motion===false||prefs.motion==='off'||media?.matches;
  const canRun=()=>!disposed&&!paused&&visible&&!doc.hidden&&!noMotion()&&prefs.screensavers!==false;
  const announce=(text,speak=false)=>{if(disposed)return;live.textContent=text;if(speak&&prefs.hints!==false)onSpeak(text);};
  const windowsShell=installWindowsShell(root);
  const appDetails=name=>{
    const app=[...APP_LIST,...EXTRA_APPS].find(item=>item.id===name);
    if(!app)return null;
    const winApp=isModernWindows(root.dataset.os)?WINDOWS_APPS[name]:null;
    return {...app,name:winApp?.label||app.name,art:winApp?windowsMark(name):icon(app.icon)};
  };
  let desktop;
  const adaptive=mountAdaptiveEnvironment(root,{openApp,onHelp:context=>handoff('help',context),onRequest:context=>handoff('request',context),onAction:navigate,announce,download,onResize:clampWindows});
  function saveBuild(){try{win.localStorage.setItem(STORE,JSON.stringify({build,saver,idleDelay}));return true;}catch{announce('This computer works for this visit. Your browser could not save its settings.');return false;}}
  function renderBuild(){
    const spec=describeBuild(build),platform=BUILD_PLATFORMS[build.preset];
    root.querySelector('.ws-monitor').dataset.style=build.monitor;
    root.querySelector('.ws-tower').dataset.case=build.case;
    placeDeskPlane();
    root.querySelector('[data-ws-setting=preset]').value=build.preset;
    root.querySelector('.ws-build-summary dl').innerHTML=[['Processor',spec.cpu],['Board',spec.board],['Memory',spec.ram],['Storage',spec.storage],['Graphics',spec.gpu],['Power',spec.power],['Cooling',spec.cooling]].map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('');
    root.querySelector('.ws-build-summary').dataset.platform=platform.socket;
    const copyField=root.querySelector('.ws-build-copy textarea');if(copyField)copyField.value=buildSummary(build);
    renderPart();
  }
  function renderPart(){
    const part=WORKSTATION_PARTS.find(p=>p.id===selectedPart),platform=BUILD_PLATFORMS[build.preset],focusedId=root.querySelector('.ws-part-details').contains(doc.activeElement)?doc.activeElement.id:null;
    for(const button of root.querySelectorAll('[data-ws-part]'))button.setAttribute('aria-pressed',String(button.dataset.wsPart===selectedPart));
    const selection=part.id==='monitor'?`<label for="${id}-monitor">Monitor style</label><select id="${id}-monitor" data-ws-setting="monitor"><option value="crt" ${build.monitor==='crt'?'selected':''}>Classic CRT</option><option value="wide" ${build.monitor==='wide'?'selected':''}>Wide flat panel</option></select>`:`<label for="${id}-component">Try another ${esc(part.name.toLowerCase())}</label><select id="${id}-component" data-ws-component="${part.id}">${platform[BUILD_FIELDS[part.id]].map((name,index)=>`<option value="${index}" ${build[part.id]===index?'selected':''}>${esc(name)}</option>`).join('')}</select>`;
    root.querySelector('.ws-part-details').innerHTML=`<div class="ws-detail-title"><span class="ws-part-badge">${esc(part.short)}</span><div><p class="ws-eyebrow">${esc(part.role)}</p><h3>${esc(part.name)}</h3></div></div><p>${esc(part.description)}</p><div class="ws-part-select">${selection}</div><div class="ws-part-actions"><button type="button" data-ws-action="help-part">Having trouble with this?</button><button type="button" data-ws-action="request-part">Ask about a replacement</button></div><label class="ws-case-choice" for="${id}-case">Tower style <select id="${id}-case" data-ws-setting="case"><option value="beige" ${build.case==='beige'?'selected':''}>Classic beige</option><option value="glass" ${build.case==='glass'?'selected':''}>Gaming glass</option></select></label>`;
    if(focusedId)doc.getElementById(focusedId)?.focus({preventScroll:true});
  }
  function selectPart(part){if(!WORKSTATION_PARTS.some(item=>item.id===part))return;selectedPart=part;renderPart();announce(`${WORKSTATION_PARTS.find(item=>item.id===part).name} selected.`,true);}
  async function handoff(kind,context={}){
    stopSaver();pause();
    if(doc.fullscreenElement&&(root.contains(doc.fullscreenElement)||doc.fullscreenElement===root))try{await doc.exitFullscreen();}catch{}
    if(disposed)return;if(expanded)toggleExpanded(false);
    const detail=(kind==='help'?makeWorkstationHelpContext:makeWorkstationContext)({...context,build});
    (kind==='request'?onRequest:onHelp)(detail);
  }
  async function navigate(name){pause();if(doc.fullscreenElement&&(root.contains(doc.fullscreenElement)||doc.fullscreenElement===root))try{await doc.exitFullscreen();}catch{}if(disposed)return;if(expanded)toggleExpanded(false);onAction(name);}
  function appContent(app){
    const demo=isModernWindows(root.dataset.os)?windowsPracticeContent(app):null;
    if(demo&&app!=='printer')return demo;
    if(app==='browser'||app==='environment')return '<div class="ws-adaptive-app"></div>';
    if(app==='emulator')return '<div class="workstation-emulator-mount"><p class="ws-app-status" role="status">Opening the vintage computer…</p></div>';
    if(app==='notes'){
      let note='';try{note=String(win.localStorage.getItem(NOTES)||'').slice(0,30000);}catch{}
      return `<div class="ws-app-toolbar"><button type="button" data-ws-action="save-note">Save note</button><button type="button" data-ws-action="download-note">Download .txt</button><button type="button" data-ws-action="clear-note" title="Clear this page. Save the empty note to replace its saved copy.">Clear page</button></div><label class="ws-sr-only" for="${id}-note">Your note</label><textarea id="${id}-note" class="ws-notepad" spellcheck="true" maxlength="30000" placeholder="A thought, a to-do, a little doodle in words…">${esc(note)}</textarea><p class="ws-app-status">Only saved in this browser when you choose Save note.</p>`;
    }
    if(app==='calculator')return `<form class="ws-calc" data-ws-form="calculate"><label for="${id}-calc">Calculator</label><input id="${id}-calc" class="ws-calc-display" name="expression" inputmode="decimal" autocomplete="off" placeholder="0" maxlength="160"><output class="ws-calc-result" aria-live="polite">Ready.</output><div class="ws-calc-keys">${['C','(',')','÷','7','8','9','×','4','5','6','−','1','2','3','+','0','.','%','='].map(key=>`<button type="${key==='='?'submit':'button'}" data-ws-calc="${key}">${key}</button>`).join('')}</div></form>`;
    if(app==='paint')return `<div class="ws-app-toolbar"><label>Ink <input type="color" class="ws-paint-color" value="#315c68" aria-label="Paint color"></label><label>Brush <select class="ws-paint-size" aria-label="Brush size"><option value="3">Fine</option><option value="8" selected>Medium</option><option value="18">Broad</option></select></label><button type="button" data-ws-action="undo-paint">Undo</button><button type="button" data-ws-action="clear-paint">Clear</button><button type="button" data-ws-action="download-paint">Save PNG</button></div><canvas class="ws-paint-canvas" width="720" height="460" tabindex="0" aria-label="Drawing canvas. Draw with a mouse or touch. Keyboard: arrow keys move the brush, Space toggles drawing."></canvas><p class="ws-app-status">Draw a little. Arrow keys move the brush; Space turns the ink on or off. Your picture stays here until you close Paint.</p>`;
    if(app==='display')return `<div class="ws-app-copy"><h3>A familiar idle moment.</h3><p>Let your little monitor dream while you explore the website. These are original browser recreations of classic screensaver ideas.</p><label for="${id}-saver">Screensaver</label><select id="${id}-saver" data-ws-setting="saver">${SCREEN_SAVERS.map(item=>`<option value="${item.id}" ${saver===item.id?'selected':''}>${item.name}</option>`).join('')}</select><label for="${id}-idle">Start after no interaction</label><select id="${id}-idle" data-ws-setting="idle"><option value="0" ${idleDelay===0?'selected':''}>Never automatically</option>${[30000,60000,90000,120000].map(ms=>`<option value="${ms}" ${idleDelay===ms?'selected':''}>${ms/1000} seconds</option>`).join('')}</select><div class="ws-inline-actions"><button type="button" data-ws-action="preview-saver">Preview screensaver</button><button type="button" data-ws-action="fullscreen-screen">Expand desktop</button></div><p class="ws-app-status">Movement follows your website settings and device preference. Nothing runs while this computer is hidden.</p></div>`;
    if(app==='arcade')return `<div class="ws-app-copy"><p class="ws-eyebrow">INSERT A LITTLE FUN</p><h3>After work, we play.</h3><p>Visit the arcade for Cyber Survivors, Packet Pinball and Packet Duel. Your companion can come along.</p><button type="button" data-ws-action="games">Open the arcade</button><button type="button" data-ws-action="discover">Explore the Discovery room</button></div>`;
    const printer=app==='printer',email=app==='email'||app==='email-support';
    return (demo||'') + `<form class="ws-support-app" data-ws-form="support" data-topic="${printer?'printer':email?'email':'general'}"><div class="ws-app-copy"><p class="ws-eyebrow">${printer?'LET’S GET IT PRINTING':email?'KEEPING YOU CONNECTED':'A FRIENDLY START'}</p><h3>${printer?'What is your printer doing?':email?'What is happening with email?':'What can we help you with?'}</h3><p>${printer?'Tell us the brand and model on its label. The guide can match known models to their official support pages.':email?'Choose your email app or service, then describe what you see. Please keep passwords and sign-in codes private.':'Tell us what you see. You can get useful first steps or carry your details into a message to INTA.'}</p><label for="${id}-${app}-model">${printer?'Printer brand and exact model':email?'Email app or service':'Device or app (optional)'}</label><input id="${id}-${app}-model" name="model" maxlength="120" ${printer?'required':''} placeholder="${printer?'e.g. Brother HL-L2350DW':email?'e.g. Outlook, Gmail, Apple Mail':'e.g. Windows laptop'}"><label for="${id}-${app}-message">What is going wrong?</label><textarea id="${id}-${app}-message" name="message" required minlength="5" maxlength="3000" rows="3" placeholder="${printer?'It says offline, but it is switched on…':email?'I can receive messages but cannot send…':'Tell us in your own words…'}"></textarea><div class="ws-inline-actions"><button type="submit" name="intent" value="help">Show me what to try</button><button type="submit" name="intent" value="request">Message / schedule with INTA</button></div></div></form>`;
  }
  function focusWindow(name){const item=windows.get(name);if(!item)return;const changed=activeWindow!==name||item.minimized;item.minimized=false;item.element.hidden=false;if(changed)item.element.style.zIndex=String(++z);activeWindow=name;for(const [key,value]of windows)value.element.classList.toggle('ws-active',key===name);if(changed){if(name==='emulator'&&!paused&&!doc.hidden&&visible)emulator?.resume?.();else emulator?.pause?.();}renderTasks();}
  function openApp(name){
    if(disposed)return;const app=appDetails(name);if(!app)return;
    if(name==='arcade'&&prefs.games===false){announce('The arcade is turned off in website settings.');return;}
    desktop?.select(false);stopSaver();root.querySelector('.ws-start-menu').hidden=true;root.querySelectorAll('[data-ws-action=start]').forEach(control=>control.setAttribute('aria-expanded','false'));
    if(windows.has(name)){focusWindow(name);windows.get(name).element.querySelector('.ws-window-title').focus();return;}
    const el=doc.createElement('section'),offset=(windows.size%4)*24;
    el.className='ws-window';el.dataset.app=name;el.setAttribute('aria-label',app.name);el.style.left=`${24+offset}px`;el.style.top=`${20+offset}px`;
    el.innerHTML=`<header class="ws-window-titlebar"><button type="button" class="ws-window-title" data-ws-action="move-window" title="Drag to move. Use arrow keys while this title is focused.">${app.art}<span>${esc(app.name)}</span></button><div class="ws-window-controls"><button type="button" data-ws-action="minimize" title="Minimize ${esc(app.name)}" aria-label="Minimize ${esc(app.name)}">_</button><button type="button" data-ws-action="maximize" title="Maximize ${esc(app.name)}" aria-label="Maximize ${esc(app.name)}">□</button><button type="button" data-ws-action="close-window" title="Close ${esc(app.name)}" aria-label="Close ${esc(app.name)}">×</button></div></header><div class="ws-window-body">${appContent(name)}</div>`;
    const practice=el.querySelector('.win-practice-app');
    const maximized=['emulator','browser','environment'].includes(name)||Boolean(practice&&name==='email');el.classList.toggle('ws-maximized',maximized);if(maximized){const control=el.querySelector('[data-ws-action=maximize]');control.title='Restore '+app.name;control.setAttribute('aria-label','Restore '+app.name);}windowHost.append(el);windows.set(name,{element:el,minimized:false,maximized});focusWindow(name);clampWindows();
    if(practice)mountWindowsPractice(name,practice,{onHelp:context=>handoff('help',context)});
    if(name==='browser'||name==='environment')adaptive.mountApp(name,el.querySelector('.ws-adaptive-app'));
    el.querySelector('input,textarea,select,.ws-window-title')?.focus();
    if(name==='paint'){const ctx=el.querySelector('canvas').getContext('2d');ctx.fillStyle='#fffdf4';ctx.fillRect(0,0,720,460);paintHistory=[];}
    if(name==='emulator'){
      import('./emulator.js').then(({mountEmulator})=>{
        if(disposed||windows.get(name)?.element!==el)return;
        const slot=el.querySelector('.workstation-emulator-mount');slot.replaceChildren();emulator=mountEmulator(slot,{settings:prefs,onPrepareHelp:context=>handoff('help',context)});
        if(paused||doc.hidden||!visible||activeWindow!=='emulator')emulator?.pause?.();
      }).catch(()=>{if(!disposed&&windows.get(name)?.element===el)el.querySelector('.workstation-emulator-mount').innerHTML='<p class="ws-app-status">The vintage computer could not load. Close this window and open it again to retry.</p>';});
    }
    announce(`${app.name} opened.`);scheduleIdle();
  }
  function renderTasks(){
    const tasks=root.querySelector('.ws-tasks');
    for(const button of root.querySelectorAll('[data-win-pin]')){
      const name=button.dataset.wsApp,item=windows.get(name);
      button.toggleAttribute('data-win-running',Boolean(item));
      button.setAttribute('aria-pressed',String(Boolean(item&&name===activeWindow&&!item.minimized)));
    }
    for(const button of tasks.querySelectorAll('[data-ws-task]'))if(!windows.has(button.dataset.wsTask))button.remove();
    for(const [name,item]of windows){const app=appDetails(name);let button=tasks.querySelector(`[data-ws-task="${name}"]`);if(!button){button=doc.createElement('button');button.type='button';button.dataset.wsTask=name;if(PINNED_WINDOWS_APPS.includes(name))button.setAttribute('data-win-duplicated','');button.innerHTML=`${app.art}<span>${esc(app.name)}</span>`;button.setAttribute('aria-label',app.name);tasks.append(button);}button.title=`${item.minimized?'Restore':name===activeWindow?'Minimize':'Switch to'} ${app.name}`;button.setAttribute('aria-pressed',String(name===activeWindow&&!item.minimized));}
  }
  function nextVisibleWindow(){
    return [...windows.entries()].filter(([,item])=>!item.minimized)
      .sort(([,a],[,b])=>Number(b.element.style.zIndex)-Number(a.element.style.zIndex))[0]?.[0]||null;
  }
  function closeWindow(name){
    const item=windows.get(name);if(!item)return;
    const wasActive=name===activeWindow;
    if(name==='emulator'){emulator?.destroy?.();emulator=null;}
    item.element.remove();windows.delete(name);
    if(name==='paint'){paintHistory=[];paintDrag=null;}
    if(!wasActive){renderTasks();return;}
    const next=nextVisibleWindow();
    if(next){focusWindow(next);windows.get(next).element.querySelector('.ws-window-title').focus();}
    else{activeWindow=null;renderTasks();root.querySelector(`[data-ws-app="${name}"]`)?.focus();}
  }
  function minimizeWindow(name){
    const item=windows.get(name);if(!item)return;
    item.minimized=true;item.element.hidden=true;item.element.classList.remove('ws-active');
    if(name===activeWindow){
      if(name==='emulator')emulator?.pause?.();
      const next=nextVisibleWindow();
      if(next)focusWindow(next);else activeWindow=null;
    }
    renderTasks();root.querySelector(`[data-ws-task="${name}"]`)?.focus();
  }
  function clampWindows(){const width=windowHost.clientWidth||screen.clientWidth,height=Math.max(100,windowHost.clientHeight||screen.clientHeight-42);for(const {element,maximized}of windows.values()){if(maximized)continue;const w=Math.min(element.offsetWidth,width-12),h=Math.min(element.offsetHeight,height-12);element.style.left=`${clamp(parseFloat(element.style.left),6,width-w-6)}px`;element.style.top=`${clamp(parseFloat(element.style.top),6,Math.max(6,height-h-6))}px`;}}
  function toggleExpanded(value,target= root){expanded=value;root.classList.toggle('ws-expanded',value&&target===root);screen.classList.toggle('ws-screen-expanded',value&&target===screen);root.querySelector('[data-ws-action=exit-expanded]').hidden=!value;root.querySelector('[data-ws-action=fullscreen-room]').hidden=value;doc.body.classList.toggle('inta-workstation-expanded',value);clampWindows();}
  async function fullscreen(target){
    if(doc.fullscreenElement===target){try{await doc.exitFullscreen();}catch{}return;}
    try{if(typeof target.requestFullscreen!=='function')throw Error('Unavailable');await target.requestFullscreen();}
    catch{if(disposed)return;toggleExpanded(!expanded,target);announce(expanded?'Expanded in this page. Press Escape to return.':'Returned to the website.');}
  }
  function download(text,type,name){if(disposed)return;const url=win.URL.createObjectURL(new Blob([text],{type})),a=doc.createElement('a');a.href=url;a.download=name;root.append(a);a.click();a.remove();const timer=win.setTimeout(()=>{win.URL.revokeObjectURL(url);downloadReleases.delete(url);},1000);downloadReleases.set(url,timer);}
  async function copyBuild(){
    const text=buildSummary(build);try{await win.navigator.clipboard.writeText(text);announce('Your build sketch was copied.');}
    catch{if(disposed)return;let area=root.querySelector('.ws-build-copy');if(!area){area=doc.createElement('div');area.className='ws-build-copy';area.innerHTML='<label>Select and copy your build<textarea readonly rows="6" aria-label="Build sketch to copy"></textarea></label><button type="button" data-ws-action="close-build-copy">Done copying</button>';root.querySelector('.ws-build-summary').append(area);}const textarea=area.querySelector('textarea');textarea.value=text;textarea.focus();textarea.select();announce('Copy is unavailable. Your build is selected below; use your normal Copy command.');}
  }
  function saveNote(){const el=windows.get('notes')?.element;if(!el)return;try{win.localStorage.setItem(NOTES,el.querySelector('textarea').value);el.querySelector('.ws-app-status').textContent='Saved in this browser. No upload.';announce('Note saved.');}catch{el.querySelector('.ws-app-status').textContent='Your browser could not save this note. Download it to keep a copy.';}}
  function paintSnapshot(){const canvas=windows.get('paint')?.element.querySelector('canvas');if(!canvas)return;paintHistory.push(canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height));if(paintHistory.length>12)paintHistory.shift();}
  function paintAt(from,to){const el=windows.get('paint')?.element;if(!el)return;const ctx=el.querySelector('canvas').getContext('2d');ctx.strokeStyle=el.querySelector('.ws-paint-color').value;ctx.lineWidth=Number(el.querySelector('.ws-paint-size').value);ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(from.x,from.y);ctx.lineTo(to.x+.01,to.y+.01);ctx.stroke();}
  function paintPoint(event,canvas){const rect=canvas.getBoundingClientRect();return {x:clamp((event.clientX-rect.left)/rect.width*canvas.width,0,canvas.width),y:clamp((event.clientY-rect.top)/rect.height*canvas.height,0,canvas.height)};}
  function onClick(event){
    if(event.target.closest('.ws-working-desk'))return;
    if(!event.target.closest('.ws-start-menu,.ws-start,.ws-system-menubar [data-ws-action=start],[data-ws-action=win-search]')){root.querySelector('.ws-start-menu').hidden=true;root.querySelectorAll('[data-ws-action=start]').forEach(control=>control.setAttribute('aria-expanded','false'));}
    const b=event.target.closest('button');if(!b||!root.contains(b))return;
    if(b.dataset.wsApp){
      const name=b.dataset.wsApp;
      if(b.hasAttribute('data-win-pin')&&name===activeWindow&&windows.has(name)&&!windows.get(name).minimized)minimizeWindow(name);
      else openApp(name);
      return;
    }
    if(b.dataset.wsPart){selectPart(b.dataset.wsPart);return;}
    if(b.dataset.wsTask){const name=b.dataset.wsTask;if(name===activeWindow&&!windows.get(name)?.minimized)minimizeWindow(name);else focusWindow(name);return;}
    if(b.dataset.wsCalc&&b.dataset.wsCalc!=='='){const input=windows.get('calculator').element.querySelector('input');input.value=b.dataset.wsCalc==='C'?'':(input.value+b.dataset.wsCalc).slice(0,160);input.focus();return;}
    const action=b.dataset.wsAction,windowName=b.closest('.ws-window')?.dataset.app,item=windows.get(windowName);
    if(action==='start'||action==='win-search'){
      const menu=root.querySelector('.ws-start-menu');
      menu.hidden=action==='win-search'?false:!menu.hidden;
      root.querySelectorAll('[data-ws-action=start]').forEach(control=>control.setAttribute('aria-expanded',String(!menu.hidden)));
      if(!menu.hidden){
        if(isModernWindows(root.dataset.os))windowsShell.focusSearch();
        else menu.querySelector(':scope > button')?.focus();
      }
    }
    else if(action==='close-window')closeWindow(windowName);
    else if(action==='minimize')minimizeWindow(windowName);
    else if(action==='maximize'){item.maximized=!item.maximized;item.element.classList.toggle('ws-maximized',item.maximized);b.setAttribute('aria-label',`${item.maximized?'Restore':'Maximize'} ${appDetails(windowName).name}`);focusWindow(windowName);clampWindows();}
    else if(action==='show-desktop'){for(const value of windows.values()){value.minimized=true;value.element.hidden=true;}emulator?.pause?.();root.querySelector('.ws-start-menu').hidden=true;root.querySelectorAll('[data-ws-action=start]').forEach(control=>control.setAttribute('aria-expanded','false'));activeWindow=null;renderTasks();}
    else if(action==='fullscreen-room')fullscreen(root);
    else if(action==='fullscreen-screen')fullscreen(screen);
    else if(action==='exit-expanded'){toggleExpanded(false);if(doc.fullscreenElement)doc.exitFullscreen().catch(()=>{});}
    else if(action==='help')handoff('help',{topic:'general',message:''});
    else if(action==='help-part')handoff('help',{part:selectedPart});
    else if(action==='request-part')handoff('request',{part:selectedPart,message:`I would like help choosing or replacing my ${WORKSTATION_PARTS.find(p=>p.id===selectedPart).name.toLowerCase()}.`});
    else if(action==='request-build')handoff('request',{topic:'hardware',message:`I would like advice about this build.\n\n${buildSummary(build)}`});
    else if(action==='copy-build')copyBuild();
    else if(action==='close-build-copy'){root.querySelector('.ws-build-copy')?.remove();root.querySelector('[data-ws-action=copy-build]').focus();}
    else if(action==='reset-build'){build=normalizeBuild(DEFAULT_BUILD);saveBuild();renderBuild();announce('Default setup restored.');}
    else if(action==='preview-saver')startSaver(true);
    else if(action==='games'||action==='discover')navigate(action);
    else if(action==='save-note')saveNote();
    else if(action==='download-note')download(windows.get('notes').element.querySelector('textarea').value,'text/plain;charset=utf-8','inta-note.txt');
    else if(action==='clear-note'){windows.get('notes').element.querySelector('textarea').value='';windows.get('notes').element.querySelector('.ws-app-status').textContent='Cleared here. Choose Save note to replace the saved copy.';}
    else if(action==='undo-paint'){const canvas=windows.get('paint')?.element.querySelector('canvas'),previous=paintHistory.pop();if(canvas&&previous)canvas.getContext('2d').putImageData(previous,0,0);else announce('No earlier drawing step to undo.');}
    else if(action==='clear-paint'){paintSnapshot();const c=windows.get('paint').element.querySelector('canvas'),ctx=c.getContext('2d');ctx.fillStyle='#fffdf4';ctx.fillRect(0,0,c.width,c.height);}
    else if(action==='download-paint'){const c=windows.get('paint').element.querySelector('canvas');c.toBlob(blob=>{if(blob)download(blob,'image/png','inta-paint.png');});}
    else if(action==='clear-saved'){try{win.localStorage.removeItem(STORE);win.localStorage.removeItem(NOTES);adaptive.clearSaved();const note=windows.get('notes')?.element;if(note)note.querySelector('.ws-app-status').textContent='Saved copy removed. This open text is only in memory until you close Notepad or choose Save note again.';announce('Saved computer, appearance, bookmarks and note cleared. Open work remains for this visit.');}catch{announce('Your browser could not clear saved data. Use its site-data controls.');}}
  }
  function onChange(event){
    const c=event.target;if(c.dataset.wsComponent){const field=c.dataset.wsComponent;build=normalizeBuild({...build,[field]:Number(c.value)});saveBuild();renderBuild();announce(`${WORKSTATION_PARTS.find(p=>p.id===field).name} changed.`,true);return;}
    const setting=c.dataset.wsSetting;
    if(setting==='preset'){build=changeBuildPreset(build,c.value);saveBuild();renderBuild();announce(`${BUILD_PLATFORMS[build.preset].name} selected. Parts were matched to this illustrative platform.`,true);}
    else if(setting==='case'||setting==='monitor'){build=normalizeBuild({...build,[setting]:c.value});saveBuild();renderBuild();}
    else if(setting==='saver'){saver=SCREEN_SAVERS.some(s=>s.id===c.value)?c.value:'pipes';saveBuild();scheduleIdle();}
    else if(setting==='idle'){idleDelay=[0,30000,60000,90000,120000].includes(Number(c.value))?Number(c.value):90000;saveBuild();scheduleIdle();}
  }
  function onSubmit(event){
    const form=event.target.closest('[data-ws-form]');if(!form)return;event.preventDefault();
    if(form.dataset.wsForm==='calculate'){try{const answer=calculate(form.elements.expression.value);form.querySelector('output').textContent=String(answer);form.elements.expression.value=String(answer);}catch(error){form.querySelector('output').textContent=error.message;}return;}
    if(!form.reportValidity())return;
    const intent=event.submitter?.value==='request'?'request':'help';handoff(intent,{topic:form.dataset.topic,model:form.elements.model.value,message:form.elements.message.value});
  }
  function onDoubleClick(event){
    const title=event.target.closest('.ws-window-title');
    title?.closest('.ws-window')?.querySelector('[data-ws-action=maximize]')?.click();
  }
  function onPointerDown(event){
    const el=event.target.closest('.ws-window');if(el&&!event.target.closest('.ws-window-controls'))focusWindow(el.dataset.app);
    if(event.button!==0)return;
    const canvas=event.target.closest('.ws-paint-canvas');
    if(canvas){event.preventDefault();paintSnapshot();paintDrag={canvas,point:paintPoint(event,canvas),pointer:event.pointerId};canvas.setPointerCapture(event.pointerId);paintAt(paintDrag.point,paintDrag.point);return;}
    const title=event.target.closest('.ws-window-title');if(title&&el&&!windows.get(el.dataset.app)?.maximized){event.preventDefault();title.focus();drag={element:el,pointer:event.pointerId,startX:event.clientX,startY:event.clientY,left:parseFloat(el.style.left)||0,top:parseFloat(el.style.top)||0,title};title.setPointerCapture(event.pointerId);}
  }
  function onPointerMove(event){
    if(paintDrag?.pointer===event.pointerId){const p=paintPoint(event,paintDrag.canvas);paintAt(paintDrag.point,p);paintDrag.point=p;}
    if(drag?.pointer===event.pointerId){drag.element.style.left=`${drag.left+event.clientX-drag.startX}px`;drag.element.style.top=`${drag.top+event.clientY-drag.startY}px`;clampWindows();}
  }
  function onPointerEnd(event){if(drag?.pointer===event.pointerId)drag=null;if(paintDrag?.pointer===event.pointerId)paintDrag=null;}
  let paintCursor={x:360,y:230,ink:false};
  function onKey(event){
    const menu=root.querySelector('.ws-start-menu'),start=root.querySelector('.ws-start');
    if(event.key==='Escape'){const menuWasOpen=!menu.hidden;menu.hidden=true;root.querySelectorAll('[data-ws-action=start]').forEach(control=>control.setAttribute('aria-expanded','false'));if(menuWasOpen){start.focus();event.preventDefault();}if(expanded){toggleExpanded(false);event.preventDefault();}}
    if(event.target.closest('.ws-start-menu')&&['ArrowDown','ArrowUp','Home','End'].includes(event.key)&&!(event.target.matches('[data-win-query]')&&['Home','End'].includes(event.key))){event.preventDefault();const items=[...menu.querySelectorAll('button:not([hidden])')].filter(button=>button.getClientRects().length),index=items.indexOf(doc.activeElement);const next=event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowUp'?-1:1)+items.length)%items.length;items[next]?.focus();}
    if(event.target===start&&['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();menu.hidden=false;root.querySelectorAll('[data-ws-action=start]').forEach(control=>control.setAttribute('aria-expanded','true'));if(isModernWindows(root.dataset.os))windowsShell.focusSearch();else menu.querySelector(':scope > button')?.focus();}
    const title=event.target.closest('.ws-window-title');
    if(title&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();const el=title.closest('.ws-window');if(windows.get(el.dataset.app).maximized)return;el.style.left=`${parseFloat(el.style.left)+(event.key==='ArrowLeft'?-15:event.key==='ArrowRight'?15:0)}px`;el.style.top=`${parseFloat(el.style.top)+(event.key==='ArrowUp'?-15:event.key==='ArrowDown'?15:0)}px`;clampWindows();}
    if(event.target.matches('.ws-paint-canvas')){
      if(event.key===' '){event.preventDefault();paintCursor.ink=!paintCursor.ink;if(paintCursor.ink)paintSnapshot();announce(`Brush ink ${paintCursor.ink?'on':'off'}.`);}
      if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();const previous={...paintCursor};paintCursor.x=clamp(paintCursor.x+(event.key==='ArrowLeft'?-12:event.key==='ArrowRight'?12:0),0,720);paintCursor.y=clamp(paintCursor.y+(event.key==='ArrowUp'?-12:event.key==='ArrowDown'?12:0),0,460);if(paintCursor.ink)paintAt(previous,paintCursor);}
    }
  }
  let deskTextField=null;
  function onFocusIn(event){if(event.target.closest('.ws-working-desk'))return;if(screen.contains(event.target)&&isDeskText(event.target))deskTextField=event.target;if(!event.target.closest('.ws-start-menu,.ws-start,.ws-system-menubar [data-ws-action=start],[data-ws-action=win-search]')){root.querySelector('.ws-start-menu').hidden=true;root.querySelectorAll('[data-ws-action=start]').forEach(control=>control.setAttribute('aria-expanded','false'));}}

  function isDeskText(element){
    return element?.matches?.('textarea:not([readonly]):not([disabled]),input:is(:not([type]),[type=text],[type=search]):not([readonly]):not([disabled])');
  }
  const deskPointer=doc.createElement('span');
  deskPointer.className='ws-desk-pointer';
  deskPointer.hidden=true;
  deskPointer.setAttribute('aria-hidden','true');
  screen.append(deskPointer);
  const deskMenu=doc.createElement('div');
  deskMenu.className='ws-desk-menu';
  deskMenu.hidden=true;
  deskMenu.setAttribute('role','group');
  deskMenu.setAttribute('aria-label','Computer desktop menu');
  deskMenu.innerHTML='<button type="button" data-ws-app="notes">Open Notepad</button><button type="button" data-ws-action="show-desktop">Show desktop</button>';
  screen.append(deskMenu);
  const deskState=root.querySelector('[data-ws-desk-state]');
  let deskX=.51,deskY=.58,deskDrag=null,deskAutoScroll=null;
  const setDeskState=text=>{if(deskState.textContent!==text)deskState.textContent=text;};
  function deskAwake(){
    if(disposed||paused||doc.hidden||root.closest('[hidden]')||doc.querySelector('dialog[open]'))return false;
    if(activeSaver){stopSaver();scheduleIdle();return false;}
    activity();return true;
  }
  const deskPoint=()=>{
    const r=screen.getBoundingClientRect();
    const width=screen.clientWidth||1,height=screen.clientHeight||1;
    return {x:r.left+screen.clientLeft+deskX*width,y:r.top+screen.clientTop+deskY*height,width,height};
  };
  function drawDeskPointer(){
    deskPointer.hidden=false;
    deskPointer.style.left=deskX*100+'%';
    deskPointer.style.top=deskY*100+'%';
  }
  const atDeskPoint=(element,{x,y})=>{
    const r=element.getBoundingClientRect();return r.width>0&&r.height>0&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;
  };
  function deskHit(){
    const point=deskPoint(),{x,y}=point;
    if(!atDeskPoint(screen,point))return null;
    if(x>=0&&y>=0&&x<win.innerWidth&&y<win.innerHeight){
      const top=doc.elementFromPoint(x,y);
      return top&&screen.contains(top)?top:null;
    }
    // On a narrow phone the mouse can be below the fold. The virtual screen
    // still has its own coordinates. Limit this path to visible local controls.
    const layers=[deskMenu,screen.querySelector('.ws-start-menu'),
      ...[...windows.values()].filter(item=>!item.minimized).sort((a,b)=>Number(b.element.style.zIndex)-Number(a.element.style.zIndex)).map(item=>item.element),
      screen.querySelector('.ws-taskbar'),screen.querySelector('.ws-desktop-icons')];
    for(const layer of layers){
      if(!layer||layer.hidden||!atDeskPoint(layer,point))continue;
      for(const control of [...layer.querySelectorAll('button,input,textarea,select,canvas')].reverse()){
        if(control.disabled||control.closest('[hidden]')||!atDeskPoint(control,point))continue;
        const clip=control.closest('.ws-window-body');if(!clip||atDeskPoint(clip,point))return control;
      }
      return layer;
    }
    return screen;
  }
  function scrollDesk(target,delta){
    for(let node=target;node&&node!==screen;node=node.parentElement){
      if(/^(auto|scroll)$/.test(win.getComputedStyle(node).overflowY)&&node.scrollHeight>node.clientHeight+1){node.scrollTop+=delta;return true;}
    }
    return false;
  }
  function deskPaintPoint(canvas,point){
    const r=canvas.getBoundingClientRect();
    return {x:clamp((point.x-r.left)/Math.max(r.width,1)*canvas.width,0,canvas.width),y:clamp((point.y-r.top)/Math.max(r.height,1)*canvas.height,0,canvas.height)};
  }
  const activeGuestDesk=()=>desktop?.isActive()?desktop.deskInput():activeWindow==='emulator'&&emulator?.deskInput?.isConnected()?emulator.deskInput:null;
  const deskInput={
    key(event,edit){
      if(!deskAwake())return;
      const guest=activeGuestDesk();
      if(guest){guest.key(event);return;}
      if(event.key==='Escape'){deskMenu.hidden=true;deskAutoScroll=null;return;}
      const active=windows.get(activeWindow);
      const direct=doc.activeElement;
      const desktopSearch=screen.querySelector('.ws-start-menu:not([hidden]) [data-win-query]');
      const field=desktopSearch||[direct,deskTextField,...(active?.element.querySelectorAll('textarea,input')||[])]
        .find(node=>active&&!active.minimized&&active.element.contains(node)&&isDeskText(node)&&node.getClientRects().length);
      if(!field){if(event.key?.length===1)setDeskState('Open Notepad or another app to type with the desk keyboard.');return;}
      if(event.key==='Enter'&&(activeWindow==='calculator'||(activeWindow==='browser'&&field.closest('.ws-browser-toolbar')))){
        field.form?.requestSubmit();return;
      }
      if(edit(field,event))setDeskState('Desk keyboard is typing into '+(desktopSearch?'Start search':appDetails(activeWindow)?.name||'the computer')+'.');
    },
    move({dx,dy}){
      if(!Number.isFinite(dx)||!Number.isFinite(dy)||!deskAwake())return;
      const guest=activeGuestDesk();
      if(guest){deskPointer.hidden=true;guest.move({dx,dy});return;}
      if(deskAutoScroll){scrollDesk(deskAutoScroll,clamp(dy*2,-160,160));return;}
      const old=deskPoint();
      // Acceleration remains bounded; several short strokes can cross the display.
      deskX=clamp(deskX+dx*2.25/old.width,.008,.985);
      deskY=clamp(deskY+dy*2.25/old.height,.008,.975);
      drawDeskPointer();
      const point=deskPoint();
      if(deskDrag?.window){
        const {window:item,start,left,top}=deskDrag;
        item.style.left=(left+point.x-start.x)+'px';
        item.style.top=(top+point.y-start.y)+'px';
        clampWindows();
      }else if(deskDrag?.canvas){
        const next=deskPaintPoint(deskDrag.canvas,point);
        paintAt(deskDrag.point,next);deskDrag.point=next;
      }
    },
    button({button,phase}){
      const guest=activeGuestDesk();
      if(guest){if(phase==='up'||phase==='cancel'||deskAwake())guest.button({button,phase});return;}
      if(phase==='cancel'){deskDrag=null;return;}
      if(phase==='up'){if(button==='left')deskDrag=null;return;}
      if(!deskAwake())return;
      drawDeskPointer();
      const hit=deskHit();
      if(phase==='down'&&button==='left'){
        const window=hit?.closest('.ws-window'), title=hit?.closest('.ws-window-title');
        const canvas=hit?.closest('.ws-paint-canvas');
        if(window&&!hit.closest('.ws-window-controls'))focusWindow(window.dataset.app);
        if(title&&window&&!windows.get(window.dataset.app)?.maximized){
          deskDrag={window,start:deskPoint(),left:parseFloat(window.style.left)||0,top:parseFloat(window.style.top)||0};
        }else if(canvas){const point=deskPaintPoint(canvas,deskPoint());paintSnapshot();paintAt(point,point);deskDrag={canvas,point};}
        return;
      }
      if(phase!=='click')return;
      if(button==='right'){
        const closed=deskMenu.hidden;
        deskMenu.hidden=!closed;
        deskMenu.style.left=Math.min(deskX*100,Math.max(0,100-16000/deskPoint().width))+'%';
        deskMenu.style.top=Math.min(deskY*100,Math.max(0,100-9000/deskPoint().height))+'%';
        return;
      }
      if(button==='middle'){
        if(deskAutoScroll){deskAutoScroll=null;return;}
        for(let node=hit;node&&node!==screen;node=node.parentElement){
          if(/^(auto|scroll)$/.test(win.getComputedStyle(node).overflowY)&&node.scrollHeight>node.clientHeight+1){deskAutoScroll=node;break;}
        }
        return;
      }
      if(!hit?.closest('.ws-desk-menu'))deskMenu.hidden=true;
      const control=hit?.closest('button,input,textarea,select,summary');
      if(!control||!screen.contains(control)||control.disabled)return;
      if(isDeskText(control)){deskTextField=control;control.focus({preventScroll:true});}
      else if(!control.matches('textarea,select'))control.click();
    },
    wheel({dy}){
      if(!Number.isFinite(dy)||!deskAwake())return;
      const guest=activeGuestDesk();
      if(guest){guest.wheel({dy});return;}
      drawDeskPointer();scrollDesk(deskHit(),clamp(dy,-180,180));
    },
    release(){deskPointer.hidden=true;deskMenu.hidden=true;deskDrag=null;deskAutoScroll=null;emulator?.deskInput?.disconnect();}
  };
  function clearIdle(){if(idleTimer!==null){win.clearTimeout(idleTimer);idleTimer=null;}}
  function scheduleIdle(){clearIdle();if(!activeSaver&&idleDelay&&canRun()&&!desktop?.isBusy())idleTimer=win.setTimeout(()=>{idleTimer=null;startSaver(false);},idleDelay);}
  function stopSaver(){if(saverFrame!==null)win.cancelAnimationFrame(saverFrame);saverFrame=null;activeSaver=false;saverElement.hidden=true;saverRenderer?.destroy();saverRenderer=null;desktop?.sync();}
  function sizeSaver(){const rect=screen.getBoundingClientRect();saverCanvas.width=Math.max(320,Math.min(1200,Math.round(rect.width)));saverCanvas.height=Math.max(220,Math.min(900,Math.round(rect.height)));}
  function initSaver(){sizeSaver();saverRenderer?.destroy();saverRenderer=createScreensaverRenderer(saverCanvas,playingSaver);saverLast=0;}
  function drawSaver(time=0){
    if(!activeSaver||disposed)return;
    if(time&&time-saverLast<33){if(canRun())saverFrame=win.requestAnimationFrame(drawSaver);return;}
    saverRenderer?.draw(saverLast?Math.min(100,time-saverLast):0);saverLast=time;
    if(canRun())saverFrame=win.requestAnimationFrame(drawSaver);else saverFrame=null;
  }
  let playingSaver=saver;
  function startSaver(explicit=false, selection=saver){
    if(disposed||paused||!visible||doc.hidden||(!explicit&&(!canRun()||desktop?.isBusy())))return;clearIdle();stopSaver();emulator?.pause?.();activeSaver=true;playingSaver=selection;saverElement.hidden=false;desktop?.sync();
    saverElement.querySelector('.ws-saver-label').textContent=`${SCREEN_SAVERS.find(s=>s.id===playingSaver).name}${noMotion()?' · still preview':''} · click or press a key to return`;
    try{initSaver();}catch{stopSaver();announce('Your browser could not draw the screensaver. The desktop is still ready to use.');return;}
    if(noMotion()){for(let i=0;i<40;i++)drawSaver();}else drawSaver();
    if(explicit)saverElement.focus();
  }
  function wake(event){if(!activeSaver)return;if(event.type==='keydown'&&['Shift','Control','Alt','Meta'].includes(event.key))return;event.preventDefault();event.stopPropagation();stopSaver();if(!paused&&visible&&!doc.hidden&&activeWindow==='emulator')emulator?.resume?.();scheduleIdle();if(desktop?.isActive())desktop.focus();else screen.focus({preventScroll:true});}
  function activity(){if(disposed||activeSaver)return;const now=Date.now();if(now-lastIdleReset>1000){lastIdleReset=now;scheduleIdle();}}
  function pause(){paused=true;desktop?.sync();clearIdle();stopSaver();emulator?.pause?.();adaptive.pause();drag=null;paintDrag=null;deskInput.release();}
  function resume(){if(disposed)return;paused=false;desktop?.sync();if(visible&&!doc.hidden)adaptive.resume();else adaptive.pause();if(visible&&!doc.hidden&&activeWindow==='emulator')emulator?.resume?.();scheduleIdle();}
  function setSettings(value={}){prefs={...prefs,...value};emulator?.setSettings?.(prefs);root.dataset.motion=noMotion()?'off':'on';desktop?.sync();root.querySelectorAll('[data-ws-app=arcade]').forEach(b=>b.hidden=prefs.games===false);if(prefs.games===false&&windows.has('arcade'))closeWindow('arcade');if(noMotion()||prefs.screensavers===false){clearIdle();stopSaver();}else scheduleIdle();}
  const visibility=()=>{desktop?.sync();if(doc.hidden){clearIdle();stopSaver();emulator?.pause?.();adaptive.pause();}else{if(!paused&&visible)adaptive.resume();if(!paused&&visible&&activeWindow==='emulator')emulator?.resume?.();scheduleIdle();}};
  const fullscreenChanged=()=>{const roomFullscreen=doc.fullscreenElement===root;root.classList.toggle('ws-native-fullscreen',roomFullscreen);root.querySelector('[data-ws-action=exit-expanded]').hidden=!(expanded||roomFullscreen);root.querySelector('[data-ws-action=fullscreen-room]').hidden=expanded||roomFullscreen;clampWindows();};
  const motionChanged=()=>setSettings({});
  const resize=()=>{clampWindows();placeDeskPlane();if(activeSaver)initSaver();};
  root.addEventListener('click',onClick);root.addEventListener('dblclick',onDoubleClick);root.addEventListener('change',onChange);root.addEventListener('submit',onSubmit);root.addEventListener('pointerdown',onPointerDown);root.addEventListener('pointermove',onPointerMove);root.addEventListener('pointerup',onPointerEnd);root.addEventListener('pointercancel',onPointerEnd);root.addEventListener('keydown',onKey);root.addEventListener('focusin',onFocusIn);
  saverElement.addEventListener('pointerdown',wake);saverElement.addEventListener('click',wake);saverElement.addEventListener('keydown',wake);
  doc.addEventListener('pointerdown',activity,{passive:true});doc.addEventListener('pointermove',activity,{passive:true});doc.addEventListener('keydown',activity);doc.addEventListener('visibilitychange',visibility);doc.addEventListener('fullscreenchange',fullscreenChanged);win.addEventListener('resize',resize);media?.addEventListener('change',motionChanged);
  const observer=typeof win.IntersectionObserver==='function'?new win.IntersectionObserver(entries=>{visible=entries[0].isIntersecting;desktop?.sync();if(!visible){clearIdle();stopSaver();emulator?.pause?.();adaptive.pause();}else{if(!paused&&!doc.hidden)adaptive.resume();if(!paused&&!doc.hidden&&activeWindow==='emulator')emulator?.resume?.();scheduleIdle();}},{threshold:0}):null;observer?.observe(screen);
  const resizeObserver=typeof win.ResizeObserver==='function'?new win.ResizeObserver(resize):null;resizeObserver?.observe(screen);resizeObserver?.observe(stage);resizeObserver?.observe(deskFoot);
  desktop=mountDaedalosDesktop(screen,{
    isAwake:()=>!disposed&&!paused&&visible&&!doc.hidden&&!activeSaver,
    motion:()=>!noMotion(),onActivity:activity,
    onCapsule:id=>{if(SCREEN_SAVERS.some(item=>item.id===id))startSaver(true,id);},
    onEscape:()=>{if(expanded)toggleExpanded(false);},
    onSelect:active=>{
      const caption=root.querySelector('.ws-computer-caption');
      caption.toggleAttribute('data-native-desktop',active);
      root.toggleAttribute('data-native-desktop',active);
      if(active){deskInput.release();emulator?.pause?.();}
    },
  });
  desktop?.select(true);
  renderBuild();placeDeskPlane();setSettings(prefs);scheduleIdle();
  const getPracticeNotepad=()=>windows.get('notes')?.element.querySelector('.ws-notepad')??null;
  const openPracticeNotepad=()=>{if(disposed)return null;openApp('notes');return getPracticeNotepad();};
  return {deskInput,openDesktop:()=>{stopSaver();desktop?.select(true);desktop?.focus();},getDeskSlot:()=>root.querySelector('[data-ws-desk-hardware]'),openApp,getPracticeNotepad,openPracticeNotepad,selectPart,pause,resume,setSettings,getEnvironment:adaptive.getEnvironment,setEnvironment:adaptive.setEnvironment,previewScreensaver:()=>startSaver(true),getState:()=>({environment:adaptive.getEnvironment(),build:{...build},selectedPart,apps:[...windows.keys()],activeApp:activeWindow,screensaver:{selected:saver,active:activeSaver,idleDelay,animating:saverFrame!==null},paused,visible,expanded}),destroy(){if(disposed)return;pause();disposed=true;desktop?.destroy();adaptive.destroy();emulator?.destroy?.();emulator=null;observer?.disconnect();resizeObserver?.disconnect();doc.removeEventListener('pointerdown',activity);doc.removeEventListener('pointermove',activity);doc.removeEventListener('keydown',activity);doc.removeEventListener('visibilitychange',visibility);doc.removeEventListener('fullscreenchange',fullscreenChanged);win.removeEventListener('resize',resize);media?.removeEventListener('change',motionChanged);if(expanded)toggleExpanded(false);for(const [url,timer]of downloadReleases){win.clearTimeout(timer);win.URL.revokeObjectURL(url);}downloadReleases.clear();root.remove();windows.clear();paintHistory=[];}};
}

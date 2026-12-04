import {readActiveBuild, BUILD_CHANGE_EVENT, CONFIG_SLOTS} from './build-config.mjs';
import {getBuildPart} from './pc-builder-catalog.mjs';
import {mountHardwareInspection} from './hardware-inspection.mjs';
import {SCREEN_SAVERS} from './classic-screensavers.mjs';
import {mountTimeCapsule, mountTimeCapsuleLibrary, mountTimeCapsuleSettings} from './time-capsule.mjs';
export {SCREEN_SAVERS, createScreensaverRenderer} from './classic-screensavers.mjs';
export {mountScreenSaverPreview} from './time-capsule.mjs';
import {mountAdaptiveEnvironment} from './environment-workstation.js';
import {mountPCFaults} from './pc-faults.mjs';
import {mountMacGuests} from './mac-guests.mjs';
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
const DEFAULT_BUILD=Object.freeze({preset:'classic',cpu:0,board:0,ram:1,gpu:0,storage:0,power:0,cooling:0,monitor:'crt',case:'beige'});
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
  {id:'time-capsule',name:'Time Capsule',icon:'folder'},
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
  return normalizeBuild({preset,case:preset==='gaming'?'glass':'beige',monitor:preset==='classic'?'crt':'wide'});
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

function icon(id){
  const paths={browser:'<circle cx="20" cy="20" r="16"/><path d="M4 20h32M20 4c11 9 11 23 0 32-11-9-11-23 0-32zM7 11h26M7 29h26"/>',help:'<circle cx="20" cy="20" r="15"/><path d="M15 15a5 5 0 1 1 8 4c-3 2-3 3-3 5m0 5h.01"/>',printer:'<path d="M10 14V5h20v9M10 29H5V15h30v14h-5M10 23h20v12H10zM28 19h2M14 28h12"/>',mail:'<rect x="4" y="8" width="32" height="24" rx="2"/><path d="m5 10 15 12 15-12"/>',notes:'<path d="M10 4h19l4 5v27H7V4h3m2 8h15m-15 6h15m-15 6h15m-15 6h10M10 4v32"/>',paint:'<path d="M21 4C1 2-4 31 15 35c7 2 2-8 8-8 16 2 20-19-2-23z"/><circle cx="12" cy="15" r="2"/><circle cx="20" cy="11" r="2"/><circle cx="28" cy="16" r="2"/><path d="m22 32 13-17 3 3-13 17-5 2z"/>',calculator:'<rect x="8" y="3" width="24" height="34" rx="3"/><path d="M12 8h16v8H12zM12 22h2m5 0h2m5 0h2M12 28h2m5 0h2m5 0h2M12 33h2m5 0h2m5 0h2"/>',display:'<rect x="3" y="5" width="34" height="24" rx="2"/><path d="M14 35h12m-6-6v6M7 9h26v16H7z"/>',games:'<path d="M10 12h20c9 0 11 21 5 22-3 0-6-7-9-7H14c-3 0-6 7-9 7-6-1-4-22 5-22zM10 17v10m-5-5h10m13-5h.1m4 5h.1"/>',computer:'<rect x="2" y="4" width="25" height="20" rx="2"/><path d="M11 24v6m-7 0h19M30 5h8v30h-8zM33 11h2m-2 6h2M5 8h19v12H5z"/>',folder:'<path d="M3 9h13l4 5h17v20H3zM3 14h34"/>'};
  return `<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">${paths[id]||paths.computer}</svg>`;
}

function towerDrawing(){return `<svg viewBox="0 0 320 430" class="ws-tower-art" aria-hidden="true" focusable="false"><defs><linearGradient id="ws-case-shade" x2="1" y2="1"><stop stop-color="#f5ecd0"/><stop offset="1" stop-color="#b2aa90"/></linearGradient></defs><path class="ws-tower-side" d="M26 35 73 12h224v376l-44 26H26z"/><rect class="ws-tower-shell" x="26" y="35" width="227" height="379" rx="10"/><path d="M46 57h187v331H46z" fill="#6c7e74"/><path d="M49 61h181v324H49z" fill="#7c9a85" stroke="#496959" stroke-width="2"/><g stroke="#c3c6a0" fill="none" opacity=".8"><path d="M62 79h45v53m-45-39h30v50M63 358h58v-66m-45 80v-58h47M125 81h58v73m-49-62h35v50M63 230h33v31h98M134 244h63v44M194 190h24v130"/></g><g class="ws-tower-cpu"><rect x="98" y="126" width="70" height="71" rx="4" fill="#bac5ca" stroke="#4e5e64" stroke-width="6"/><path d="M111 139h44v44h-44z" fill="#d8dedc"/><path d="M103 119h60m-60 86h60" stroke="#c9ba78" stroke-width="5"/><text x="133" y="165" text-anchor="middle" fill="#50625c">CPU</text></g><g fill="#315e42" stroke="#b6bd7d" stroke-width="2"><rect x="183" y="107" width="13" height="112"/><rect x="205" y="107" width="13" height="112"/></g><g fill="#234735"><path d="M185 118h9v18h-9zm0 25h9v18h-9zm0 25h9v18h-9zm0 25h9v18h-9zM207 118h9v18h-9zm0 25h9v18h-9zm0 25h9v18h-9zm0 25h9v18h-9z"/></g><rect x="61" y="238" width="162" height="41" rx="4" fill="#4d6483" stroke="#a6bac4" stroke-width="3"/><circle class="ws-gpu-fan" cx="100" cy="258" r="15" fill="#253d4b" stroke="#bbc8c6"/><path d="M136 249h70m-70 8h70m-70 8h70" stroke="#afbec5"/><rect x="65" y="298" width="92" height="37" rx="4" fill="#c7b690" stroke="#695e4c" stroke-width="3"/><text x="111" y="321" text-anchor="middle" fill="#4d463b">STORAGE</text><rect x="173" y="300" width="58" height="81" rx="4" fill="#4b575d" stroke="#9aa4a2" stroke-width="3"/><path d="M181 312h41m-41 7h41m-41 7h41m-41 7h41m-41 7h41m-41 7h41m-41 7h41" stroke="#8d9d9c"/><circle cx="222" cy="70" r="20" fill="#344d47" stroke="#bbc7bc" stroke-width="4"/><path d="M219 70c-25-18-10-27 3-5 25-18 30 1 4 8 8 26-10 28-10 4-22 1-22-15 3-7" fill="#b8c6b6"/><circle cx="222" cy="70" r="5" fill="#dce0c9"/><path d="M255 35 294 15v371l-39 23" fill="#918e7d" opacity=".7"/><path d="M266 63h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18m-18 14h18" stroke="#5c6158"/><circle cx="275" cy="352" r="9" fill="#a5bb78" stroke="#e0e4b7"/><path d="M274 345v8" stroke="#45634e"/></svg>`;}

export function mountWorkstation(container,{onHelp=()=>{},onRequest=()=>{},onAction=()=>{},onSpeak=()=>{},settings={}}={}){
  if(!container||typeof container.querySelector!=='function')throw new TypeError('Workstation needs a container element.');
  const doc=container.ownerDocument,win=doc.defaultView,id=`inta-workstation-${++nextId}`;
  let disposed=false,paused=false,visible=true,prefs={...settings},build=normalizeBuild(),selectedPart='cpu',activeWindow=null,z=10,windows=new Map(),drag=null,paintDrag=null,expanded=false,saver='pipes',idleDelay=90000,paintHistory=[],emulator=null;
  const media=win.matchMedia?.('(prefers-reduced-motion: reduce)');
  try{const saved=JSON.parse(win.localStorage.getItem(STORE));build=normalizeBuild(saved?.build);if(SCREEN_SAVERS.some(s=>s.id===saved?.saver))saver=saved.saver;if([0,30000,60000,90000,120000].includes(saved?.idleDelay))idleDelay=saved.idleDelay;}catch{}
  const apps = APP_LIST.map(app => `
    <button type="button" data-ws-app="${app.id}" title="Open ${esc(app.name)}">
      ${icon(app.icon)}<span>${esc(app.name)}</span>
    </button>`).join('');
  container.innerHTML = `
  <section class="inta-workstation" id="${id}" aria-label="Interactive computer">
    <div class="ws-layout ws-physical-desk">
      <div class="ws-computer">
        <div class="ws-monitor" data-style="crt">
          <div class="ws-monitor-bezel">
            <div class="ws-screen" tabindex="0" aria-label="Interactive virtual desktop">
              <div class="ws-wallpaper" aria-hidden="true"><span class="ws-cloud one"></span><span class="ws-cloud two"></span><span class="ws-hill back"></span><span class="ws-hill front"></span></div>
              <div class="ws-desktop-icons">${apps.replaceAll('<button ', '<button class="ws-desktop-icon" ')}</div>
              <div class="ws-welcome" aria-hidden="true"><span></span><strong></strong></div>
              <div class="ws-windows"></div>
              <div class="ws-start-menu" id="${id}-start-menu" hidden>
                <div class="ws-start-name">${icon('computer')}<span>INTA repair practice</span></div>
                ${apps}<button type="button" data-ws-action="show-desktop">Show desktop</button>
              </div>
              <div class="ws-taskbar">
                <button type="button" class="ws-start" data-ws-action="start" aria-controls="${id}-start-menu" aria-expanded="false" title="Open the Start menu">${icon('computer')}<b>start</b></button>
                <div class="ws-tasks" aria-label="Open apps"></div>
              </div>
              <div class="ws-screensaver" hidden tabindex="0"><canvas width="800" height="550" aria-hidden="true"></canvas><span class="ws-saver-label"></span></div>
              <div class="ws-power-overlay" hidden aria-label="Monitor is off"></div>
              <button type="button" class="ws-monitor-fullscreen ws-screen-expand" data-ws-action="fullscreen-screen" title="Expand desktop">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/></svg><span class="ws-sr-only">Expand desktop</span>
              </button>
            </div>
            <div class="ws-monitor-chin">
              <b>INTA</b><button type="button" class="ws-power-control" data-ws-action="monitor-power" aria-label="Monitor power" aria-pressed="true" title="Monitor power">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v9m5-6a8 8 0 1 1-10 0"/></svg>
              </button>
            </div>
          </div>
          <div class="ws-monitor-neck" aria-hidden="true"></div><div class="ws-monitor-foot" aria-hidden="true"></div>
        </div>
        <div class="ws-computer-caption ws-sr-only"><span></span><span></span></div>
      </div>
      <div class="ws-physical-tower">
        <div class="ws-tower" data-case="beige">${towerDrawing()}
          <div class="ws-part-hotspots">${WORKSTATION_PARTS.filter(part => part.position).map(part => `
            <button type="button" data-ws-part="${part.id}" style="left:${part.position[0]}%;top:${part.position[1]}%;width:${part.position[2]}%;height:${part.position[3]}%" aria-label="Explore ${esc(part.name)}" aria-pressed="false"><span>${esc(part.short)}</span></button>`).join('')}</div>
        </div>
        <div class="ws-case-switches">
          <button type="button" class="ws-case-open" data-ws-action="case-open" aria-expanded="false" aria-controls="${id}-case-tools" title="Open side panel">Side panel</button>
          <button type="button" class="ws-power-control" data-ws-action="tower-power" aria-label="Tower power" aria-pressed="true" title="Tower power">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v9m5-6a8 8 0 1 1-10 0"/></svg>
          </button>
        </div>
        <section class="ws-case-tools" id="${id}-case-tools" aria-label="Inside the tower" hidden>
          <button type="button" data-ws-action="case-open">Close side panel</button>
          <div class="ws-part-tabs" aria-label="Computer parts">${WORKSTATION_PARTS.filter(part => part.id !== 'monitor').map(part => `
            <button type="button" data-ws-part="${part.id}" aria-pressed="false">${esc(part.short)}</button>`).join('')}</div>
          <p data-ws-case-part></p>
          <button type="button" data-ws-action="toggle-component" hidden></button>
          <div class="ws-shelf-row">
            <button type="button" data-ws-cable="displayCable">Unplug display</button>
            <button type="button" data-ws-cable="powerSupply">Unplug power</button>
          </div>
        </section>
      </div>
      <div class="ws-desk-controls">
        <div class="ws-keyboard-bay" data-ws-keyboard></div>
        <div class="ws-mouse-bay" data-ws-mouse></div>
      </div>
    </div>
    <div class="ws-settings-shelf" aria-label="Workstation settings">
      <details><summary>Desktop &amp; display</summary>
        <div data-ws-systems class="ws-header-actions">
          <button type="button" data-open-computer-lab>Open a real computer</button>
          <button type="button" data-ws-app="environment">Repair desktop settings</button>
          <button type="button" data-ws-app="emulator">Vintage computer</button>
          <button type="button" data-ws-part="monitor">Monitor style</button>
          <button type="button" data-ws-action="fullscreen-room">Expand workstation</button>
          <button type="button" data-ws-action="exit-expanded" hidden>Return to the website</button>
          <button type="button" data-action="settings">Accessibility and site settings</button>
          <a href="#technology-museum">Technology Museum</a>
        </div>
        <details class="runtime-external"><summary>More operating systems</summary>
          <ul><li><a target="_blank" rel="noopener noreferrer" href="https://bellard.org/jslinux/vm.html?graphic=1&amp;mem=256&amp;url=alpine-x86-xwin.cfg">Alpine Linux on JSLinux</a></li><li><a target="_blank" rel="noopener noreferrer" href="https://distrosea.com/">Linux distributions on DistroSea</a></li><li><a target="_blank" rel="noopener noreferrer" href="https://infinitemac.org/">Classic Macintosh on Infinite Mac</a></li></ul>
        </details>
      </details>
      <details><summary>Time Capsule</summary>
        <div class="ws-shelf-row">
          <div data-time-capsule-picker></div>
          <button type="button" data-ws-action="preview-saver">Preview screensaver</button>
          <button type="button" id="open-screensaver-library" aria-haspopup="dialog">Screensaver Studio</button>
        </div>
        <div data-ws-saver-settings></div>
      </details>
      <details data-ws-hardware-settings><summary>Hardware &amp; repairs</summary>
        <div class="ws-shelf-row" data-ws-fault-entry>
          <a href="#pc-builder">PC Builder</a>
          <button type="button" data-ws-action="help">Ask for help</button>
        </div>
        <details class="ws-saved-pc" hidden><summary></summary><dl></dl></details>
        <div data-ws-fault-tools></div>
        <div class="ws-preset-control"><label for="${id}-preset">Practice build</label>
          <select id="${id}-preset" data-ws-setting="preset">${Object.entries(BUILD_PLATFORMS).map(([key,preset]) => `
            <option value="${key}">${esc(preset.name)}</option>`).join('')}</select></div>
        <div class="ws-detail-layout">
          <section class="ws-part-details" role="region" aria-label="Selected computer part"></section>
          <section class="ws-build-summary">
            <div class="ws-summary-heading"><h3>Build sketch</h3><button type="button" data-ws-action="copy-build">Copy build</button></div><dl></dl>
            <div class="ws-build-actions"><button type="button" data-ws-action="request-build">Ask INTA about this build</button><button type="button" data-ws-action="reset-build">Reset build</button></div>
          </section>
        </div>
      </details>
      <details><summary>Keyboard &amp; mouse</summary>
        <div class="ws-shelf-row" data-ws-peripheral-settings></div>
        <div class="ws-shelf-row">
          <button type="button" data-action="input-lab">Peripheral diagnostics</button>
          <button type="button" data-ws-action="clear-saved">Clear saved practice computer</button>
        </div>
      </details>
    </div>
    <div class="ws-announcement ws-feedback ws-sr-only" role="status" aria-live="polite"></div>
  </section>`;
  const root=container.querySelector('.inta-workstation'),screen=root.querySelector('.ws-screen'),windowHost=root.querySelector('.ws-windows'),live=root.querySelector('.ws-announcement'),saverElement=root.querySelector('.ws-screensaver'),saverCanvas=saverElement.querySelector('canvas'),downloadReleases=new Map();
  let faultBlocked=false, monitorPowered=true, desktopBusy=false, caseOpen=false;
  let keyboard, mouse;
  const physicalParts={cpu:'cpu',board:'motherboard',ram:'memory',gpu:'gpu',storage:'bootStorage',power:'powerSupply',cooling:'cooler'};
  const pcFaults=mountPCFaults(root,{
    onOverlayChange(blocked){
      faultBlocked=blocked;
      if(blocked)timeCapsule.stop();
      updateVisibleSession();
      showMousePointer();
    },
    onStateChange: () => renderPhysicalCase(),
  });
  const noMotion=()=>prefs.motion===false||prefs.motion==='off'||media?.matches;
  const announce=(text,speak=false)=>{if(disposed)return;live.textContent=text;if(speak&&prefs.hints!==false)onSpeak(text);};
  const windowsShell=installWindowsShell(root);
  const appDetails=name=>{
    const app=[...APP_LIST,...EXTRA_APPS].find(item=>item.id===name);
    if(!app)return null;
    const winApp=isModernWindows(root.dataset.os)?WINDOWS_APPS[name]:null;
    return {...app,name:winApp?.label||app.name,art:winApp?windowsMark(name):icon(app.icon)};
  };
  const timeCapsule = mountTimeCapsule(screen, {
    overlay: saverElement, canvas: saverCanvas, label: saverElement.querySelector('.ws-saver-label'),
    settings: prefs, legacySaver: saver, legacyDelay: idleDelay,
    shouldSuspendIdle: () => !monitorPowered || faultBlocked || desktopBusy ||
      (macGuests.isActive() && !macGuests.isDesktopActive()) ||
      (!macGuests.isActive() && ['emulator','arcade'].includes(activeWindow)) || Boolean(drag || paintDrag),
    onPlayback(playing) {
      if (playing) { macGuests.pause(); emulator?.pause?.(); }
      else updateVisibleSession();
    },
    onError: message => announce(message),
  });
  const adaptive=mountAdaptiveEnvironment(root,{openApp,onHelp:context=>handoff('help',context),onRequest:context=>handoff('request',context),onAction:navigate,announce,download,onResize:clampWindows});
  const macGuests=mountMacGuests(root,screen,{onChange(active){
    desktopBusy=false;
    if(active){timeCapsule.stop();emulator?.pause?.();adaptive.pause();}
    else if(!paused&&visible&&!doc.hidden&&!faultBlocked){adaptive.resume();if(activeWindow==='emulator')emulator?.resume?.();}
    showMousePointer();
  }, onDesktopMessage(data){
    if(data.type==='inta:desktop:capsule' && typeof data.id==='string')playTimeCapsule(data.id);
    if(data.type==='inta:desktop:activity'){
      desktopBusy=data.busy===true;
      timeCapsule.noteActivity();
    }
    if(data.type==='inta:desktop:key-echo')keyboard?.reflect(data.code,data.down===true);
    if(data.type==='inta:desktop:clear-keys')keyboard?.clearReflections();
    if(data.type==='inta:desktop:escape'&&fallbackFullscreenTarget===screen)toggleExpanded(false);
  }});
  function playTimeCapsule(id,playlist){
    if(!monitorPowered||faultBlocked)return;
    timeCapsule.play(id,playlist);
  }
  mountTimeCapsuleLibrary(root.querySelector('[data-time-capsule-picker]'),playTimeCapsule);
  mountTimeCapsuleSettings(root.querySelector('[data-ws-saver-settings]'));
  function saveBuild(){try{win.localStorage.setItem(STORE,JSON.stringify({build,saver,idleDelay}));return true;}catch{announce('This computer works for this visit. Your browser could not save its settings.');return false;}}
  const savedPC = root.querySelector('.ws-saved-pc');
  function renderSavedPC() {
    const active = readActiveBuild();
    savedPC.hidden = !active;
    if (!active) return;
    savedPC.querySelector('summary').textContent = active.name;
    savedPC.querySelector('dl').replaceChildren(...Object.entries(active.parts).flatMap(([slot,id]) => {
      const name = doc.createElement('dt'), model = doc.createElement('dd');
      name.textContent = CONFIG_SLOTS[slot] || slot;
      const part = getBuildPart(id);
      model.textContent = part ? `${part.manufacturer} ${part.name}` : id;
      return [name,model];
    }));
  }
  win.addEventListener(BUILD_CHANGE_EVENT, renderSavedPC);
  win.addEventListener('storage', renderSavedPC);
  renderSavedPC();
  function renderBuild(){
    const spec=describeBuild(build),platform=BUILD_PLATFORMS[build.preset];
    root.querySelector('.ws-monitor').dataset.style=build.monitor;
    root.querySelector('.ws-tower').dataset.case=build.case;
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
  const inspection = mountHardwareInspection(root.querySelector('.ws-tower'), {
    parts: {cpu:'cpu', board:'motherboard', ram:'ram', gpu:'gpu', storage:'m2-ssd', power:'psu', cooling:'radiator'},
    inWorkstation: true,
    onSelect(part) {caseOpen=true;selectPart(part);},
  });
  function renderPhysicalCase() {
    const state=pcFaults.state();
    const disconnected=state?.disconnected || [];
    const caseTools=root.querySelector('.ws-case-tools');
    caseTools.hidden=!caseOpen;
    root.querySelector('.ws-case-open').setAttribute('aria-expanded',String(caseOpen));
    root.querySelector('[data-ws-action=tower-power]').setAttribute('aria-pressed',String(!state||!['off','no-power'].includes(state.stage)));
    const part=WORKSTATION_PARTS.find(item=>item.id===selectedPart);
    const installed=!disconnected.includes(physicalParts[selectedPart]);
    const control=caseTools.querySelector('[data-ws-action=toggle-component]');
    control.hidden=!physicalParts[selectedPart];
    control.textContent=`${installed?'Disconnect':'Reconnect'} ${part.name.toLowerCase()}`;
    caseTools.querySelector('[data-ws-case-part]').textContent=part.name;
    for(const cable of caseTools.querySelectorAll('[data-ws-cable]')){
      const label=cable.dataset.wsCable==='displayCable'?'display':'power';
      cable.textContent=`${disconnected.includes(cable.dataset.wsCable)?'Reconnect':'Unplug'} ${label}`;
    }
    inspection.configure({sideOpen:caseOpen,disconnected});
  }
  function selectPart(part){if(!WORKSTATION_PARTS.some(item=>item.id===part))return;selectedPart=part;renderPart();if(caseOpen)inspection.select(part);renderPhysicalCase();announce(`${WORKSTATION_PARTS.find(item=>item.id===part).name} selected.`,caseOpen);}
  async function handoff(kind,context={}){
    stopSaver();pause();
    if(doc.fullscreenElement&&(root.contains(doc.fullscreenElement)||doc.fullscreenElement===root))try{await doc.exitFullscreen();}catch{}
    if(disposed)return;if(expanded)toggleExpanded(false);
    const detail=(kind==='help'?makeWorkstationHelpContext:makeWorkstationContext)({...context,build});
    (kind==='request'?onRequest:onHelp)(detail);
  }
  async function navigate(name){pause();if(doc.fullscreenElement&&(root.contains(doc.fullscreenElement)||doc.fullscreenElement===root))try{await doc.exitFullscreen();}catch{}if(disposed)return;if(expanded)toggleExpanded(false);onAction(name);}
  function appContent(app){
    if(isModernWindows(root.dataset.os)){const demo=windowsPracticeContent(app);if(demo)return demo;}
    if(app==='browser'||app==='environment')return '<div class="ws-adaptive-app"></div>';
    if(app==='emulator')return '<div class="workstation-emulator-mount"><p class="ws-app-status" role="status">Opening the vintage computer…</p></div>';
    if(app==='time-capsule')return '<div data-time-capsule-folder></div>';
    if(app==='notes'){
      let note='';try{note=String(win.localStorage.getItem(NOTES)||'').slice(0,30000);}catch{}
      return `<div class="ws-app-toolbar"><button type="button" data-ws-action="save-note">Save note</button><button type="button" data-ws-action="download-note">Download .txt</button><button type="button" data-ws-action="clear-note" title="Clear this page. Save the empty note to replace its saved copy.">Clear page</button></div><label class="ws-sr-only" for="${id}-note">Your note</label><textarea id="${id}-note" class="ws-notepad" spellcheck="true" maxlength="30000" placeholder="A thought, a to-do, a little doodle in words…">${esc(note)}</textarea><p class="ws-app-status">Only saved in this browser when you choose Save note.</p>`;
    }
    if(app==='calculator')return `<form class="ws-calc" data-ws-form="calculate"><label for="${id}-calc">Calculator</label><input id="${id}-calc" class="ws-calc-display" name="expression" inputmode="decimal" autocomplete="off" placeholder="0" maxlength="160"><output class="ws-calc-result" aria-live="polite">Ready.</output><div class="ws-calc-keys">${['C','(',')','÷','7','8','9','×','4','5','6','−','1','2','3','+','0','.','%','='].map(key=>`<button type="${key==='='?'submit':'button'}" data-ws-calc="${key}">${key}</button>`).join('')}</div></form>`;
    if(app==='paint')return `<div class="ws-app-toolbar"><label>Ink <input type="color" class="ws-paint-color" value="#315c68" aria-label="Paint color"></label><label>Brush <select class="ws-paint-size" aria-label="Brush size"><option value="3">Fine</option><option value="8" selected>Medium</option><option value="18">Broad</option></select></label><button type="button" data-ws-action="undo-paint">Undo</button><button type="button" data-ws-action="clear-paint">Clear</button><button type="button" data-ws-action="download-paint">Save PNG</button></div><canvas class="ws-paint-canvas" width="720" height="460" tabindex="0" aria-label="Drawing canvas. Draw with a mouse or touch. Keyboard: arrow keys move the brush, Space toggles drawing."></canvas><p class="ws-app-status">Draw a little. Arrow keys move the brush; Space turns the ink on or off. Your picture stays here until you close Paint.</p>`;
    if(app==='display')return `<div class="ws-app-copy"><h3>A familiar idle moment.</h3><p>Let your little monitor dream while you explore the website. These are original browser recreations of classic screensaver ideas.</p><label for="${id}-saver">Screensaver</label><select id="${id}-saver" data-ws-setting="saver">${SCREEN_SAVERS.map(item=>`<option value="${item.id}" ${saver===item.id?'selected':''}>${item.name}</option>`).join('')}</select><label for="${id}-idle">Start after no interaction</label><select id="${id}-idle" data-ws-setting="idle"><option value="0" ${idleDelay===0?'selected':''}>Never automatically</option>${[30000,60000,90000,120000].map(ms=>`<option value="${ms}" ${idleDelay===ms?'selected':''}>${ms/1000} seconds</option>`).join('')}</select><div class="ws-inline-actions"><button type="button" data-ws-action="preview-saver">Preview screensaver</button><button type="button" data-ws-action="fullscreen-screen">Expand desktop</button></div><p class="ws-app-status">Movement follows your website settings and device preference. Nothing runs while this computer is hidden.</p></div>`;
    if(app==='arcade')return `<div class="ws-app-copy"><p class="ws-eyebrow">INSERT A LITTLE FUN</p><h3>After work, we play.</h3><p>Visit the arcade for Cyber Survivors, Packet Pinball and Packet Duel. Your companion can come along.</p><button type="button" data-ws-action="games">Open the arcade</button><button type="button" data-ws-action="discover">Explore the Discovery room</button></div>`;
    const printer=app==='printer',email=app==='email'||app==='email-support';
    return `<form class="ws-support-app" data-ws-form="support" data-topic="${printer?'printer':email?'email':'general'}"><div class="ws-app-copy"><p class="ws-eyebrow">${printer?'LET’S GET IT PRINTING':email?'KEEPING YOU CONNECTED':'A FRIENDLY START'}</p><h3>${printer?'What is your printer doing?':email?'What is happening with email?':'What can we help you with?'}</h3><p>${printer?'Tell us the brand and model on its label. The guide can match known models to their official support pages.':email?'Choose your email app or service, then describe what you see. Please keep passwords and sign-in codes private.':'Tell us what you see. You can get useful first steps or carry your details into a message to INTA.'}</p><label for="${id}-${app}-model">${printer?'Printer brand and exact model':email?'Email app or service':'Device or app (optional)'}</label><input id="${id}-${app}-model" name="model" maxlength="120" ${printer?'required':''} placeholder="${printer?'e.g. Brother HL-L2350DW':email?'e.g. Outlook, Gmail, Apple Mail':'e.g. Windows laptop'}"><label for="${id}-${app}-message">What is going wrong?</label><textarea id="${id}-${app}-message" name="message" required minlength="5" maxlength="3000" rows="3" placeholder="${printer?'It says offline, but it is switched on…':email?'I can receive messages but cannot send…':'Tell us in your own words…'}"></textarea><div class="ws-inline-actions"><button type="submit" name="intent" value="help">Show me what to try</button><button type="submit" name="intent" value="request">Message / schedule with INTA</button></div></div></form>`;
  }
  function focusWindow(name){const item=windows.get(name);if(!item)return;const changed=activeWindow!==name||item.minimized;item.minimized=false;item.element.hidden=false;if(changed)item.element.style.zIndex=String(++z);activeWindow=name;for(const [key,value]of windows)value.element.classList.toggle('ws-active',key===name);if(changed){if(name==='emulator'&&!paused&&!doc.hidden&&visible)emulator?.resume?.();else emulator?.pause?.();}renderTasks();}
  function openApp(name){
    if(macGuests.isActive())macGuests.selectGuest('');
    if(disposed)return;const app=appDetails(name);if(!app)return;
    if(name==='arcade'&&prefs.games===false){announce('The arcade is turned off in website settings.');return;}
    stopSaver();root.querySelector('.ws-start-menu').hidden=true;root.querySelectorAll('[data-ws-action=start]').forEach(control=>control.setAttribute('aria-expanded','false'));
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
        const slot=el.querySelector('.workstation-emulator-mount');slot.replaceChildren();emulator=mountEmulator(slot,{settings:prefs});
        if(paused||doc.hidden||!visible||activeWindow!=='emulator')emulator?.pause?.();
      }).catch(()=>{if(!disposed&&windows.get(name)?.element===el)el.querySelector('.workstation-emulator-mount').innerHTML='<p class="ws-app-status">The vintage computer could not load. Close this window and open it again to retry.</p>';});
    }
    if(name==='time-capsule') mountTimeCapsuleLibrary(el.querySelector('[data-time-capsule-folder]'), playTimeCapsule, {folder:true});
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
  function clampWindows(){const width=windowHost.clientWidth||screen.clientWidth,height=Math.max(100,windowHost.clientHeight||screen.clientHeight-42);for(const {element,maximized}of windows.values()){if(maximized)continue;const w=Math.min(element.offsetWidth,width-12),h=Math.min(element.offsetHeight,height-12);element.style.left=`${clamp(parseFloat(element.style.left),6,width-w-6)}px`;element.style.top=`${clamp(parseFloat(element.style.top),6,height-Math.min(60,h))}px`;}}
  let fallbackFullscreenTarget=null;
  function toggleExpanded(value,target=root){
    const exitControl=root.querySelector('[data-ws-action=exit-expanded]');
    const restoreRoomFocus=!value&&fallbackFullscreenTarget===root&&doc.activeElement===exitControl;
    expanded=value;
    fallbackFullscreenTarget=value?target:null;
    root.classList.toggle('ws-expanded',fallbackFullscreenTarget===root);
    screen.classList.toggle('ws-screen-expanded',fallbackFullscreenTarget===screen);
    doc.body.classList.toggle('inta-workstation-expanded',value);
    syncFullscreenControls();
    if(restoreRoomFocus)root.querySelector('[data-ws-action=fullscreen-room]').focus({preventScroll:true});
  }
  function syncFullscreenControls(){
    const roomExpanded=doc.fullscreenElement===root||fallbackFullscreenTarget===root;
    const screenExpanded=doc.fullscreenElement===screen||fallbackFullscreenTarget===screen;
    root.classList.toggle('ws-native-fullscreen',doc.fullscreenElement===root);
    root.querySelector('[data-ws-action=exit-expanded]').hidden=!roomExpanded;
    root.querySelector('[data-ws-action=fullscreen-room]').hidden=roomExpanded;
    const control=screen.querySelector('[data-ws-action=fullscreen-screen]');
    const label=screenExpanded?'Return to monitor':'Expand desktop';
    control.setAttribute('aria-pressed',String(screenExpanded));
    control.title=label;
    control.querySelector('.ws-sr-only').textContent=label;
    clampWindows();
  }
  async function fullscreen(target){
    if(doc.fullscreenElement===target){try{await doc.exitFullscreen();}catch{}return;}
    if(fallbackFullscreenTarget===target){toggleExpanded(false);return;}
    try{if(typeof target.requestFullscreen!=='function')throw Error('Unavailable');await target.requestFullscreen();}
    catch{
      if(disposed)return;
      toggleExpanded(true,target);
      if(target===root)root.querySelector('[data-ws-action=exit-expanded]').focus();
      announce('Expanded in this page. Press Escape to return.');
      return;
    }
    if(disposed||paused){if(doc.fullscreenElement===target)await doc.exitFullscreen().catch(()=>{});return;}
    if(expanded)toggleExpanded(false);
    if(target===root)root.querySelector('[data-ws-action=exit-expanded]').focus();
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
    if(!event.target.closest('.ws-start-menu,.ws-start,.ws-system-menubar [data-ws-action=start],[data-ws-action=win-search]')){root.querySelector('.ws-start-menu').hidden=true;root.querySelectorAll('[data-ws-action=start]').forEach(control=>control.setAttribute('aria-expanded','false'));}
    const b=event.target.closest('button');if(!b||!root.contains(b))return;
    if(b.dataset.wsCable){pcFaults.togglePart(b.dataset.wsCable);return;}
    if(b.dataset.wsApp){
      const name=b.dataset.wsApp;
      if(b.hasAttribute('data-win-pin')&&name===activeWindow&&windows.has(name)&&!windows.get(name).minimized)minimizeWindow(name);
      else openApp(name);
      return;
    }
    if(b.dataset.wsPart){
      if(b.dataset.wsPart==='monitor')root.querySelector('[data-ws-hardware-settings]').open=true;
      selectPart(b.dataset.wsPart);return;
    }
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
    else if(action==='monitor-power'){
      monitorPowered=!monitorPowered;
      b.setAttribute('aria-pressed',String(monitorPowered));
      root.querySelector('.ws-power-overlay').hidden=monitorPowered;
      if(!monitorPowered)timeCapsule.stop();
      updateVisibleSession();
      showMousePointer();
    }
    else if(action==='tower-power')pcFaults.togglePower();
    else if(action==='case-open'){
      caseOpen=!caseOpen;
      if(!caseOpen)inspection.select('');
      renderPhysicalCase();
      (caseOpen?root.querySelector('.ws-case-tools button'):root.querySelector('.ws-case-open')).focus({preventScroll:true});
    }
    else if(action==='toggle-component'){
      if(!pcFaults.togglePart(physicalParts[selectedPart]))announce('Choose this component in PC Builder before changing its connection.');
    }
    else if(action==='exit-expanded'){toggleExpanded(false);if(doc.fullscreenElement)doc.exitFullscreen().catch(()=>{});}
    else if(action==='help')handoff('help',{topic:'general',message:''});
    else if(action==='help-part')handoff('help',{part:selectedPart});
    else if(action==='request-part')handoff('request',{part:selectedPart,message:`I would like help choosing or replacing my ${WORKSTATION_PARTS.find(p=>p.id===selectedPart).name.toLowerCase()}.`});
    else if(action==='request-build')handoff('request',{topic:'hardware',message:`I would like advice about this build.\n\n${buildSummary(build)}`});
    else if(action==='copy-build')copyBuild();
    else if(action==='close-build-copy'){root.querySelector('.ws-build-copy')?.remove();root.querySelector('[data-ws-action=copy-build]').focus();}
    else if(action==='reset-build'){build=normalizeBuild(DEFAULT_BUILD);saveBuild();renderBuild();announce('Classic build restored.');}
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
    else if(setting==='saver'){saver=SCREEN_SAVERS.some(s=>s.id===c.value)?c.value:'pipes';saveBuild();timeCapsule.setLegacy(saver,idleDelay);}
    else if(setting==='idle'){idleDelay=[0,30000,60000,90000,120000].includes(Number(c.value))?Number(c.value):90000;saveBuild();timeCapsule.setLegacy(saver,idleDelay);}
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
  function onFocusIn(event){if(!event.target.closest('.ws-start-menu,.ws-start,.ws-system-menubar [data-ws-action=start],[data-ws-action=win-search]')){root.querySelector('.ws-start-menu').hidden=true;root.querySelectorAll('[data-ws-action=start]').forEach(control=>control.setAttribute('aria-expanded','false'));}}

  function scheduleIdle(){timeCapsule.setSettings();}
  function stopSaver(){timeCapsule.stop();}
  function startSaver(){if(monitorPowered&&!faultBlocked)timeCapsule.preview(saver);}
  function pause(){paused=true;timeCapsule.pause();macGuests.pause();emulator?.pause?.();adaptive.pause();drag=null;paintDrag=null;keyboard?.clearReflections();}
  function updateVisibleSession(){
    if(paused||!visible||doc.hidden||faultBlocked||!monitorPowered||timeCapsule.getState().active){macGuests.pause();emulator?.pause?.();adaptive.pause();return;}
    macGuests.resume();
    if(macGuests.isActive())return;
    adaptive.resume();
    if(activeWindow==='emulator'&&!timeCapsule.getState().active)emulator?.resume?.();
  }
  function resume(){if(disposed)return;renderSavedPC();paused=false;timeCapsule.resume();updateVisibleSession();}
  function setSettings(value={}){prefs={...prefs,...value};emulator?.setSettings?.(prefs);root.dataset.motion=noMotion()?'off':'on';root.querySelectorAll('[data-ws-app=arcade]').forEach(b=>b.hidden=prefs.games===false);if(prefs.games===false&&windows.has('arcade'))closeWindow('arcade');timeCapsule.setSettings(value);macGuests.setMotion(!noMotion());}
  const visibility=()=>updateVisibleSession();
  const fullscreenChanged=()=>{
    const restoreRoomFocus=root.querySelector('[data-ws-action=exit-expanded]')===doc.activeElement;
    syncFullscreenControls();
    const roomControl=root.querySelector('[data-ws-action=fullscreen-room]');
    if(restoreRoomFocus&&!roomControl.hidden)roomControl.focus({preventScroll:true});
  };
  const motionChanged=()=>setSettings({});
  const resize=()=>clampWindows();
  root.addEventListener('click',onClick);root.addEventListener('dblclick',onDoubleClick);root.addEventListener('change',onChange);root.addEventListener('submit',onSubmit);root.addEventListener('pointerdown',onPointerDown);root.addEventListener('pointermove',onPointerMove);root.addEventListener('pointerup',onPointerEnd);root.addEventListener('pointercancel',onPointerEnd);root.addEventListener('keydown',onKey);root.addEventListener('focusin',onFocusIn);
  doc.addEventListener('visibilitychange',visibility);doc.addEventListener('fullscreenchange',fullscreenChanged);win.addEventListener('resize',resize);media?.addEventListener('change',motionChanged);
  const observer=typeof win.IntersectionObserver==='function'?new win.IntersectionObserver(entries=>{visible=entries[0].isIntersecting;updateVisibleSession();},{threshold:0}):null;observer?.observe(screen);
  const resizeObserver=typeof win.ResizeObserver==='function'?new win.ResizeObserver(resize):null;resizeObserver?.observe(screen);
  renderBuild();setSettings(prefs);scheduleIdle();
  const hardwareCursor = doc.createElement('span');
  hardwareCursor.className = 'ws-hardware-cursor';
  hardwareCursor.setAttribute('aria-hidden','true');
  hardwareCursor.hidden = true;
  screen.append(hardwareCursor);
  const peripheralSettings = root.querySelector('[data-ws-peripheral-settings]');
  let mouseX = .5, mouseY = .56;
  const pointerTarget = () => {
    const rect = screen.getBoundingClientRect();
    const element = doc.elementFromPoint(rect.x + mouseX * rect.width, rect.y + mouseY * rect.height);
    return element && screen.contains(element) ? element : null;
  };
  function showMousePointer() {
    hardwareCursor.hidden = macGuests.isActive() || faultBlocked || !monitorPowered || paused;
    hardwareCursor.style.left = `${mouseX * 100}%`;
    hardwareCursor.style.top = `${mouseY * 100}%`;
  }
  function peripheralAvailable() {
    if (timeCapsule.getState().mode==='idle') { timeCapsule.stop(); return false; }
    return !faultBlocked && monitorPowered && !paused && !timeCapsule.getState().active;
  }
  function activatePeripherals() {
    const bay = root.querySelector('[data-ws-keyboard]');
    Promise.all([import('./desk-input-keyboard.mjs'),import('./desk-input-lab.mjs')])
      .then(([hardware, practice]) => {
        if (disposed) return;
        keyboard = hardware.mountDeskKeyboard(bay, {onKey(event) {
          if (!peripheralAvailable()) return;
          if (macGuests.sendDesktop('key',event)) return;
          if (macGuests.isActive()) return;
          const previous = doc.activeElement;
          const field = getPracticeNotepad() || openPracticeNotepad();
          if (field) practice.editPracticeField(field,event);
          if (bay.contains(previous)) previous.focus({preventScroll:true});
        }});
        peripheralSettings.append(bay.querySelector('.dk-controls'));
      }).catch(() => { bay.textContent = 'The virtual keyboard could not load.'; });

    const mouseBay=root.querySelector('[data-ws-mouse]');
    import('./desk-input-mouse.mjs').then(({mountDeskMouse}) => {
      if (disposed) return;
      mouse = mountDeskMouse(mouseBay, {
        onMove({dx,dy}) {
          if (!peripheralAvailable()) return;
          mouseX = clamp(mouseX + dx / Math.max(screen.clientWidth, 1) * 2.9, .008, .992);
          mouseY = clamp(mouseY + dy / Math.max(screen.clientHeight, 1) * 2.9, .008, .992);
          macGuests.sendDesktop('move',{x:mouseX,y:mouseY});
          showMousePointer();
        },
        onButton({button,phase}) {
          if (!peripheralAvailable()) return;
          if (macGuests.isDesktopActive()) {
            if (phase==='down')macGuests.sendDesktop('move',{x:mouseX,y:mouseY});
            macGuests.sendDesktop('button',{button,phase});
            return;
          }
          if (hardwareCursor.hidden || phase!=='click') return;
          const target=pointerTarget()?.closest('button,a,textarea,input');
          if (button==='left'&&target) {target.focus({preventScroll:true});target.click();}
          if (button==='right')pointerTarget()?.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));
        },
        onWheel({dy}) {
          if (!peripheralAvailable()) return;
          if (macGuests.sendDesktop('wheel',{dy})) return;
          if (!hardwareCursor.hidden)pointerTarget()?.closest('.ws-window-body')?.scrollBy(0,dy);
        },
      });
      peripheralSettings.append(mouseBay.querySelector('.desk-mouse-toolbar'),mouseBay.querySelector('.desk-mouse-wheel-controls'));
    }).catch(() => { mouseBay.textContent = 'The virtual mouse could not load.'; });
  }
  const mirrorKey=event => {
    if (!paused && monitorPowered && !faultBlocked && (screen.contains(event.target) || event.target===doc.body)) {
      keyboard?.reflect(event.code,event.type==='keydown');
    }
  };
  root.addEventListener('keydown',mirrorKey);
  root.addEventListener('keyup',mirrorKey);
  const getPracticeNotepad=()=>windows.get('notes')?.element.querySelector('.ws-notepad')??null;
  const openPracticeNotepad=()=>{if(disposed)return null;openApp('notes');return getPracticeNotepad();};
  activatePeripherals();
  renderPhysicalCase();
  macGuests.setMotion(!noMotion());
  macGuests.selectDefault();
  return {openApp,getPracticeNotepad,openPracticeNotepad,selectPart,pause,resume,setSettings,openMacGuest:macGuests.selectGuest,getEnvironment:adaptive.getEnvironment,setEnvironment:adaptive.setEnvironment,previewScreensaver:()=>startSaver(true),getState:()=>({environment:adaptive.getEnvironment(),build:{...build},selectedPart,apps:[...windows.keys()],activeApp:activeWindow,screensaver:timeCapsule.getState(),paused,visible,expanded}),destroy(){if(disposed)return;pause();disposed=true;win.removeEventListener(BUILD_CHANGE_EVENT,renderSavedPC);win.removeEventListener('storage',renderSavedPC);keyboard?.destroy();mouse?.destroy();inspection.destroy();pcFaults.destroy();macGuests.destroy();adaptive.destroy();emulator?.destroy?.();emulator=null;observer?.disconnect();resizeObserver?.disconnect();timeCapsule.destroy();doc.removeEventListener('visibilitychange',visibility);doc.removeEventListener('fullscreenchange',fullscreenChanged);win.removeEventListener('resize',resize);media?.removeEventListener('change',motionChanged);if(expanded)toggleExpanded(false);for(const [url,timer]of downloadReleases){win.clearTimeout(timer);win.URL.revokeObjectURL(url);}downloadReleases.clear();root.remove();windows.clear();paintHistory=[];}};
}

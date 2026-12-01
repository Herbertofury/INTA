import { OS,BROWSERS,DEVICES,DEFAULTS,localEnvironment,normalizeEnvironment,resolveEnvironment } from "./environment.mjs";

const KEY="inta.customer.environment.v1";
const detected=localEnvironment();
const make=(tag,attrs={},text="")=>{
  const el=document.createElement(tag);
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));
  if(text)el.textContent=text;
  return el;
};
let saved;
try{saved=normalizeEnvironment(JSON.parse(localStorage.getItem(KEY)||"{}"));}catch{saved=normalizeEnvironment();}
let current={...saved};
let profile=resolveEnvironment(current,detected);
let controls={},summary,preview,desktop,taskbar,brand,clock,pageTitle,tabStrip,address,back,forward,webContent,windowFrame,startMenu,menuButton;
let tabs=[{history:["home"],index:0}],activeTab=0,launcher=null;
const PAGES={
  home:{title:"Welcome to INTA",text:"Your virtual computer is a safe place to explore. Try the browser, discover the services or take a break with the arcade."},
  help:{title:"Help & support",text:"Explore support for computers, networks, printers, software and recovery. The actual troubleshooting guide opens on the real INTA website."},
  about:{title:"About this virtual computer",text:"This is a local, interactive desktop simulation. It does not run your installed operating system or browser, inspect your files, or control your computer."},
  arcade:{title:"INTA Arcade",text:"Play the site's games without losing your virtual desktop profile."}
};
const emit=(name,detail)=>document.dispatchEvent(new CustomEvent(name,{detail}));
function apply(){
  profile=resolveEnvironment(current,detected);
  for(const host of [document.documentElement,desktop]){
    if(!host)continue;
    host.dataset.intaOs=profile.os;host.dataset.intaBrowser=profile.browser;host.dataset.intaDevice=profile.device;
  }
  if(summary)summary.textContent=profile.osLabel+" · "+profile.browserLabel+" · "+profile.deviceLabel+(profile.region?" · "+profile.region:"");
  if(preview)preview.textContent="Reported: "+detected.os.replaceAll("-"," ")+" / "+BROWSERS[detected.browser]+". The appearance can be changed independently of your real device.";
  if(brand)brand.textContent=profile.osLabel;
  if(taskbar)taskbar.textContent=profile.os==="macos"?"Finder":profile.os==="ios"||profile.os==="ipados"||profile.os==="android"?"Home":profile.os==="linux"?"Activities":profile.os==="chromeos"?"Launcher":"Start";
  if(clock){
    clock.textContent="";
    if(profile.timeZone){
      try{clock.textContent=new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit",timeZone:profile.timeZone}).format(new Date())+" · "+profile.timeZone;}catch{}
    }
  }
  renderBrowser();
  emit("inta:environment-change",profile);
}
function persist(){saved=normalizeEnvironment(current);try{localStorage.setItem(KEY,JSON.stringify(saved));}catch{}}
function hydrate(){
  for(const key of Object.keys(controls))controls[key].value=current[key];
  updateRegionFields();
}
function updateRegionFields(){
  if(!controls.regionMode)return;
  const manual=current.regionMode==="manual";
  controls.region.disabled=!manual;controls.timeZone.disabled=!manual;
}
function field(parent,key,label,options){
  const wrapper=make("label",{class:"inta-env-field"});
  wrapper.append(make("span",{},label));
  const input=options?make("select",{"aria-label":label}):make("input",{type:"text",maxlength:"80","aria-label":label});
  if(options)for(const [id,name] of Object.entries(options))input.append(make("option",{value:id},name));
  input.value=current[key];controls[key]=input;wrapper.append(input);parent.append(wrapper);
  input.addEventListener("change",()=>{
    const proposed={...current,[key]:input.value};
    current=normalizeEnvironment(proposed);
    hydrate();apply();
  });
}
function mountSettings(){
  const form=document.getElementById("settings-form");
  if(!form||form.querySelector(".inta-env-settings"))return;
  const box=make("fieldset",{class:"inta-env-settings"});
  box.append(make("legend",{},"Your virtual computer"));
  box.append(make("p",{class:"inta-env-note"},"Match your reported device automatically, or choose any era and browser. These are appearance preferences, not permission to access your computer."));
  const grid=make("div",{class:"inta-env-grid"});
  field(grid,"os","Operating system",{auto:"Automatic",...OS});
  field(grid,"browser","Browser",{auto:"Automatic",...BROWSERS});
  field(grid,"device","Computer style",{auto:"Automatic",...DEVICES});
  field(grid,"regionMode","Regional context",{auto:"System time zone",manual:"Manual region / time zone",off:"Off"});
  field(grid,"region","Region label (optional)");
  field(grid,"timeZone","Time zone (e.g. America/Denver)");
  box.append(grid);
  preview=make("p",{class:"inta-env-note"});summary=make("p",{class:"inta-env-summary","aria-live":"polite"});box.append(preview,summary);
  box.append(make("p",{class:"inta-env-note"},"No GPS, IP-location service or fingerprinting. Time zone is a setting, not proof of physical location. Preferences stay in this browser."));
  const actions=form.querySelector(".settings-actions");form.insertBefore(box,actions||null);
  form.addEventListener("submit",()=>{persist();},{capture:true});
  document.getElementById("settings-reset")?.addEventListener("click",()=>{current={...DEFAULTS};hydrate();apply();});
  form.closest("dialog")?.addEventListener("close",()=>{current={...saved};hydrate();apply();});
  hydrate();
}
function renderBrowser(){
  if(!webContent)return;
  const tab=tabs[activeTab],key=tab.history[tab.index],data=PAGES[key];
  pageTitle.textContent=profile.browserLabel;
  address.value="inta://"+key;
  back.disabled=tab.index===0;forward.disabled=tab.index>=tab.history.length-1;
  tabStrip.replaceChildren();
  tabs.forEach((entry,index)=>{
    const button=make("button",{type:"button","aria-pressed":index===activeTab,"aria-label":"Switch to "+PAGES[entry.history[entry.index]].title},PAGES[entry.history[entry.index]].title);
    button.addEventListener("click",()=>{activeTab=index;renderBrowser();});
    tabStrip.append(button);
  });
  const heading=make("h3",{},data.title),p=make("p",{},data.text);
  const nav=make("div",{class:"inta-web-nav"});
  for(const [id,label] of Object.entries({home:"Home",help:"Support",about:"About this PC",arcade:"Arcade"})){
    const button=make("button",{type:"button"},label);button.addEventListener("click",()=>navigate(id));nav.append(button);
  }
  webContent.replaceChildren(heading,p,nav);
  if(key==="about")webContent.append(make("p",{class:"inta-env-summary"},profile.osLabel+" · "+profile.browserLabel+" · "+profile.deviceLabel+(profile.region?" · "+profile.region:"")));
  if(key==="help"||key==="arcade"||key==="home"){
    const actual=make("button",{type:"button",class:"inta-web-actual"},key==="arcade"?"Open real arcade":"Open real INTA support");
    actual.addEventListener("click",()=>runAction(key==="arcade"?"games":"guide"));webContent.append(actual);
  }
}
function navigate(key){
  if(!Object.hasOwn(PAGES,key))return;
  const tab=tabs[activeTab];if(tab.history[tab.index]===key)return;
  tab.history=tab.history.slice(0,tab.index+1);tab.history.push(key);if(tab.history.length>40)tab.history.shift();tab.index=tab.history.length-1;renderBrowser();
}
function runAction(action){desktop.close();emit("inta:action",{action});}
function openDesktop(){
  if(!desktop)return;
  apply();startMenu.hidden=true;menuButton.setAttribute("aria-expanded","false");
  if(typeof desktop.showModal==="function")desktop.showModal();else desktop.setAttribute("open","");
}
function mountDesktop(){
  // Only add this small workstation on the original desk. Newer deployments
  // that already own a workstation consume the environment-change event instead.
  const monitor=document.querySelector('#desktop-scene > button.monitor[data-action="guide"]');
  if(!monitor||document.querySelector("#workstation, .workstation, [data-workstation], #inta-virtual-desktop"))return;
  const top=document.querySelector(".discovery-top");
  if(!top)return;
  launcher=make("button",{type:"button",class:"text-button inta-computer-launch","aria-haspopup":"dialog"},"Virtual computer");
  launcher.addEventListener("click",openDesktop);top.append(launcher);
  monitor.removeAttribute("data-action");monitor.setAttribute("aria-label","Open your virtual computer");monitor.dataset.help="Explore a virtual computer styled like yours.";monitor.dataset.mascotHint=monitor.dataset.help;monitor.title=monitor.dataset.help;
  monitor.addEventListener("click",openDesktop);
  desktop=make("dialog",{id:"inta-virtual-desktop",class:"inta-virtual-desktop","aria-labelledby":"inta-desktop-title"});
  // All markup here is fixed, not interpolated from the browser or user.
  desktop.innerHTML='<div class="inta-desktop-header"><div><strong id="inta-desktop-title">Your virtual computer</strong><span class="inta-desktop-badge">Simulation · local only</span></div><button type="button" data-desktop="settings">Personalize</button><button type="button" data-desktop="close">Return to website</button></div><div class="inta-os-screen"><div class="inta-os-top"><span class="inta-os-brand"></span><span class="inta-os-clock"></span></div><div class="inta-desktop-icons"><button type="button" data-desktop="browser"><span>◉</span>Browser</button><button type="button" data-desktop="about"><span>▣</span>This PC</button><button type="button" data-desktop="help"><span>✚</span>Support</button><button type="button" data-desktop="arcade"><span>◇</span>Arcade</button></div><section class="inta-browser-window" aria-label="Simulated browser"><header class="inta-window-title"><span class="inta-window-dots" aria-hidden="true">● ● ●</span><strong></strong><button type="button" data-desktop="minimize" aria-label="Minimize browser">−</button><button type="button" data-desktop="minimize" aria-label="Close browser window">×</button></header><div class="inta-browser-tabs"><div class="inta-tab-strip" aria-label="Browser tabs"></div><button type="button" data-desktop="new-tab" aria-label="New tab">+</button><button type="button" data-desktop="close-tab" aria-label="Close active tab">×</button></div><div class="inta-browser-toolbar"><button type="button" data-desktop="back" aria-label="Back">←</button><button type="button" data-desktop="forward" aria-label="Forward">→</button><button type="button" data-desktop="reload" aria-label="Reload">↻</button><input aria-label="Simulated local address" spellcheck="false" value="inta://home"><button type="button" data-desktop="go">Go</button></div><div class="inta-web-content"></div></section><div class="inta-start-menu" hidden><button type="button" data-desktop="browser">Browser</button><button type="button" data-desktop="about">This PC</button><button type="button" data-desktop="settings">Settings</button><button type="button" data-desktop="close">Return to website</button></div><footer class="inta-os-taskbar"><button type="button" data-desktop="start" aria-expanded="false">Start</button><button type="button" data-desktop="browser">◉ Browser</button><button type="button" data-desktop="help">✚ Support</button></footer></div>';
  document.body.append(desktop);
  const find=(s)=>desktop.querySelector(s);
  taskbar=find('[data-desktop="start"]');menuButton=taskbar;brand=find(".inta-os-brand");clock=find(".inta-os-clock");pageTitle=find(".inta-window-title strong");tabStrip=find(".inta-tab-strip");address=find(".inta-browser-toolbar input");back=find('[data-desktop="back"]');forward=find('[data-desktop="forward"]');webContent=find(".inta-web-content");windowFrame=find(".inta-browser-window");startMenu=find(".inta-start-menu");
  const go=()=>{
    const key=address.value.trim().replace(/^inta:\/\//i,"").replace(/\/$/,"").toLowerCase();
    if(Object.hasOwn(PAGES,key))navigate(key);
    else{address.value="inta://"+tabs[activeTab].history[tabs[activeTab].index];address.setCustomValidity("This simulated browser supports inta://home, help, about and arcade.");address.reportValidity();address.setCustomValidity("");}
  };
  address.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();go();}});
  desktop.addEventListener("click",event=>{
    const action=event.target.closest("[data-desktop]")?.dataset.desktop;if(!action)return;
    const tab=tabs[activeTab];
    if(action==="close"){desktop.close();return;}
    if(action==="settings"){desktop.close();document.querySelector(".settings-open")?.click();return;}
    if(action==="start"){startMenu.hidden=!startMenu.hidden;menuButton.setAttribute("aria-expanded",String(!startMenu.hidden));return;}
    startMenu.hidden=true;menuButton.setAttribute("aria-expanded","false");
    if(action==="minimize"){windowFrame.hidden=true;return;}
    if(action==="browser"){windowFrame.hidden=false;return;}
    if(["about","help","arcade"].includes(action)){windowFrame.hidden=false;navigate(action);return;}
    if(action==="new-tab"&&tabs.length<8){tabs.push({history:["home"],index:0});activeTab=tabs.length-1;}
    if(action==="close-tab"){if(tabs.length>1){tabs.splice(activeTab,1);activeTab=Math.min(activeTab,tabs.length-1);}else tabs[0]={history:["home"],index:0};}
    if(action==="back"&&tab.index>0)tab.index--;
    if(action==="forward"&&tab.index<tab.history.length-1)tab.index++;
    if(action==="go"){go();return;}
    renderBrowser();
  });
  desktop.addEventListener("close",()=>{if(!document.querySelector("dialog[open]"))launcher?.focus({preventScroll:true});});
}
mountSettings();mountDesktop();apply();

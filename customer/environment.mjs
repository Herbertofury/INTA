// Presentation hints only. Never use these values for authorization or compatibility gates.
export const OS=Object.freeze({"windows":"Windows (modern, version unknown)","windows-xp":"Windows XP","windows-7":"Windows 7","windows-8":"Windows 8","windows-10":"Windows 10","windows-11":"Windows 11","macos":"macOS","linux":"Linux","chromeos":"ChromeOS","android":"Android","ios":"iOS","ipados":"iPadOS","unknown":"Generic desktop"});
export const BROWSERS=Object.freeze({"chrome":"Google Chrome","edge":"Microsoft Edge","firefox":"Mozilla Firefox","safari":"Safari","opera":"Opera","brave":"Brave","vivaldi":"Vivaldi","chromium":"Chromium","ie":"Internet Explorer","unknown":"Generic browser"});
export const DEVICES=Object.freeze({"desktop":"Desktop computer","laptop":"Laptop","tablet":"Tablet","phone":"Phone","unknown":"Unspecified device"});
export const DEFAULTS=Object.freeze({os:"auto",browser:"auto",device:"auto",regionMode:"auto",region:"",timeZone:""});
export const ENVIRONMENT_STORAGE_KEY='inta.customer.environment.v1';
export function readEnvironmentPreferences(win){
  try{
    const saved=JSON.parse(win.localStorage.getItem(ENVIRONMENT_STORAGE_KEY));
    if(saved&&typeof saved==='object'&&!Array.isArray(saved))return normalizeEnvironment(saved);
  }catch{}
  return {...DEFAULTS,os:'windows-xp'};
}
function cleanLabel(value,max=80){return typeof value==="string"?value.replace(/[\u0000-\u001f\u007f-\u009f]/g,"").trim().slice(0,max):"";}
function validZone(value){const zone=cleanLabel(value);if(!zone)return "";try{return new Intl.DateTimeFormat("en",{timeZone:zone}).resolvedOptions().timeZone;}catch{return "";}}
export function detectEnvironment(nav={},system={}){
  const ua=String(nav.userAgent||""), platform=String(nav.userAgentData?.platform||nav.platform||""), brand=(Array.isArray(nav.userAgentData?.brands)?nav.userAgentData.brands:[]).map(b=>String(b?.brand||"")).join(" ");
  const appleTablet=/iPad/i.test(ua)||(/Mac/i.test(platform)&&Number(nav.maxTouchPoints)>1);
  let os="unknown";
  if(appleTablet)os="ipados";
  else if(/iPhone|iPod/i.test(ua)||/^iOS$/i.test(platform))os="ios";
  else if(/Android/i.test(ua+" "+platform))os="android";
  else if(/CrOS|Chrome OS|ChromeOS/i.test(ua+" "+platform))os="chromeos";
  else if(/Windows|Win32|Win64/i.test(ua+" "+platform))os=/Windows NT 5\.[12]\b/i.test(ua)?"windows-xp":/Windows NT 6\.1\b/i.test(ua)?"windows-7":/Windows NT 6\.[23]\b/i.test(ua)?"windows-8":"windows";
  else if(/Macintosh|Mac OS|MacIntel|macOS/i.test(ua+" "+platform))os="macos";
  else if(/Linux|X11/i.test(ua+" "+platform))os="linux";
  let browser="unknown";
  if(/Edg(?:e|A|iOS)?\//i.test(ua)||/Microsoft Edge/i.test(brand))browser="edge";
  else if(/OPR\/|Opera(?:\/| Mini| Mobi)|OPiOS\//i.test(ua)||/\bOpera\b/i.test(brand))browser="opera";
  else if(/Vivaldi\//i.test(ua)||/\bVivaldi\b/i.test(brand))browser="vivaldi";
  else if(/Brave\//i.test(ua)||/\bBrave\b/i.test(brand))browser="brave";
  else if(/Firefox\/|FxiOS\//i.test(ua)||/\bFirefox\b/i.test(brand))browser="firefox";
  else if(/MSIE |Trident\//i.test(ua))browser="ie";
  else if(/Google Chrome/i.test(brand)||/CriOS\//i.test(ua))browser="chrome";
  else if(/Chromium\//i.test(ua)||(/\bChromium\b/i.test(brand)&&!/Google Chrome/i.test(brand)))browser="chromium";
  else if(/Chrome\//i.test(ua))browser="chrome";
  else if(/Version\/[^ ]+.*Safari\//i.test(ua))browser="safari";
  const device=os==="ipados"?"tablet":os==="ios"?"phone":os==="android"?(nav.userAgentData?.mobile===true||/Mobile/i.test(ua)?"phone":"tablet"):nav.userAgentData?.mobile===true||/Mobile/i.test(ua)?"phone":os==="unknown"?"unknown":"desktop";
  return {os,browser,device,timeZone:validZone(system.timeZone),locale:cleanLabel(system.locale||nav.language,48)};
}
export function normalizeEnvironment(value={}){
  const v=value&&typeof value==="object"&&!Array.isArray(value)?value:{};
  const choice=(x,allowed)=>typeof x==="string"&&Object.hasOwn(allowed,x)?x:"auto";
  return {os:choice(v.os,OS),browser:choice(v.browser,BROWSERS),device:choice(v.device,DEVICES),regionMode:["auto","manual","off"].includes(v.regionMode)?v.regionMode:"auto",region:cleanLabel(v.region),timeZone:validZone(v.timeZone)};
}
export function resolveEnvironment(settings={},detected={}){
  const s=normalizeEnvironment(settings);
  const select=(key,allowed)=>s[key]==="auto"?(Object.hasOwn(allowed,detected[key])?detected[key]:"unknown"):s[key];
  const os=select("os",OS),browser=select("browser",BROWSERS),device=select("device",DEVICES);
  const timeZone=s.regionMode==="off"?"":s.regionMode==="manual"?(s.timeZone||validZone(detected.timeZone)):validZone(detected.timeZone);
  return {os,browser,device,osLabel:OS[os],browserLabel:BROWSERS[browser],deviceLabel:DEVICES[device],timeZone,locale:s.regionMode==="off"?"":cleanLabel(detected.locale,48),region:s.regionMode==="manual"?s.region:s.regionMode==="auto"?timeZone.replaceAll("_"," "):"",regionMode:s.regionMode,automatic:{os:s.os==="auto",browser:s.browser==="auto",device:s.device==="auto"}};
}
export function localEnvironment(nav=globalThis.navigator){let system={};try{system=Intl.DateTimeFormat().resolvedOptions();}catch{}return detectEnvironment(nav||{},system);}

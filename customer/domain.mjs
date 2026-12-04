import {PARTS_SERVICES} from './parts-request.mjs';
export const DEFAULT_FOLLOW_STYLE='classic';
export const FOLLOW_STYLES=Object.freeze(['classic','smart','stay']);
export const DEFAULT_SETTINGS = Object.freeze({background:'original',motion:'calm',character:'Clippy',size:'normal',companion:true,hints:true,idleReactions:true,roam:true,followStyle:DEFAULT_FOLLOW_STYLE,screensavers:true,sound:false,characterSounds:true,activityBubbles:true,voice:false,games:true});
export const SERVICES = Object.freeze([
  {id:'windows',name:'Computers & Windows',short:'A slow computer',symbol:'▤',description:'Slow starts, freezing, update trouble, new computers and everyday Windows help.',steps:['Write down what you were doing when the issue started.','Save your work before restarting.','Tell us any error message you see.']},
  {id:'wifi',name:'Wi-Fi & networks',short:'Wi-Fi woes',symbol:'⌁',description:'Dropped connections, dead spots, routers and small-business networking.',steps:['Check whether another device can get online.','Check the cables and the lights on your router.','Tell us whether the trouble affects one device or every device.']},
  {id:'printer',name:'Printers & scanners',short:'A stubborn printer',symbol:'▧',description:'Setup, connection trouble, stuck print queues and printers that have other ideas.',steps:['Check the printer display for a message.','Make sure it has paper and the right connection.','Note the printer model and the device you print from.']},
  {id:'email',name:'Email & software',short:'Email or software',symbol:'✉',description:'Outlook, email accounts, software setup and patient, practical guidance.',steps:['Copy the exact error message without including your password.','Check whether your email works in its official website.','Tell us the app and device you use.']},
  {id:'data-recovery',name:'Files & recovery',short:'Missing files',symbol:'▱',description:'Missing files, backup planning and recovery options explained clearly.',steps:['If important files are missing, stop writing new data to that drive.','Do not install recovery tools onto the affected drive.','Contact us before trying repairs on a failing or clicking drive.']},
  {id:'malware',name:'Security & cleanup',short:'Pop-ups or scams',symbol:'◇',description:'Suspicious pop-ups, unwanted software, security checks and a clearer next step.',steps:['Do not call a number shown in a threatening pop-up.','Do not grant remote access to someone who contacted you unexpectedly.','Contact INTA through the phone or email shown on this website.']},
  {id:'hardware',name:'Hardware & setup',short:'Hardware help',symbol:'⌘',description:'Computer upgrades, device setup and finding the right hardware for the job.',steps:['Note the device model and what stopped working.','Keep any error message or unexpected sound in mind.','Tell us about any recent changes, spills or damage.']},
  {id:'business',name:'Small-business IT',short:'Business support',symbol:'▦',description:'Workstations, networks, email and the technology your work depends on.',steps:['Tell us which people or tasks are affected.','Describe what is urgent and what can wait.','We’ll agree on a plan that fits your business.']},
  {id:'web-design',name:'Professional web design',short:'Website project',symbol:'◫',description:'Custom business websites, redesigns and interactive experiences.',steps:['Describe your business and what you want visitors to do.','Share the address of your current website, if you have one.','Let us know your priorities or target launch date.']},
  {id:'feedback',name:'Feedback or complaint',short:'Feedback',symbol:'▥',description:'Tell us what could be better or what went wrong.',steps:['Describe what happened.','Tell us what you would like us to do next.','Leave passwords and sensitive information out.']},
  {id:'other',name:'Something else',short:'Something else',symbol:'✳',description:'Not sure what to call it? Start with what you wanted to do. We’ll work from there.',steps:['Tell us what you are trying to do.','Describe what happens instead.','Leave the technical vocabulary to us.']},
]);
export const CHARACTERS = ['Clippy','Merlin','Rover','Links','Peedy','Bonzi','F1','Genie','Genius','Rocky','Robby','Dot','Office Logo','Mother Nature','Earl','Courtney','Einstein','Kairu','Saeko','Monkey King'];
export function normalizeSettings(value={}){
  const out={...DEFAULT_SETTINGS};
  for(const [key,allowed] of Object.entries({background:['original','prism','hills','off'],motion:['off','calm','full'],character:CHARACTERS,size:['small','normal','large'],followStyle:FOLLOW_STYLES}))if(allowed.includes(value[key]))out[key]=value[key];
  for(const key of ['companion','hints','idleReactions','roam','screensavers','sound','characterSounds','activityBubbles','voice','games'])if(typeof value[key]==='boolean')out[key]=value[key];
  return out;
}
export const escapeHTML = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function mountainDate(date=new Date()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Denver',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);const get=k=>parts.find(p=>p.type===k).value;return `${get('year')}-${get('month')}-${get('day')}`;
}
export function formatDate(value){
  if(!value)return 'No preference';
  const date=new Date(`${value}T12:00:00Z`);return Number.isNaN(date.valueOf())?'No preference':new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(date);
}
export function requestText(data){
  const service=SERVICES.find(s=>s.id===data.service)?.name||'General help';
  const design=data.service==='web-design', feedback=data.service==='feedback';
  const snapshot=data.partsRequest;
  const parts=snapshot ? ['', 'Parts list: '+snapshot.name, 'Assistance requested: '+PARTS_SERVICES[snapshot.service],
    ...snapshot.items.map(item => '- '+item.label)] : [];
  return [design?`INTA website project request`:feedback?`INTA feedback or complaint`:`INTA service request`, ``, `Name: ${data.name}`, `Email: ${data.email}`, `Phone: ${data.phone||'Not supplied'}`, `Contact by: ${data.contactMethod}`, `Service: ${service}`, ...(design||feedback?[]:[`Help: ${data.mode==='onsite'?'On-site in Colorado':'Remote'}`, `For: ${data.customerType}`]), `Preferred date: ${data.preferredDate||'Flexible'}`, `Preferred time: ${data.preferredTime} (Mountain Time)`, ``,data.message,...parts,``,`I consent to INTA contacting me about this request.`,`Preferred timing is a request, not a confirmed appointment.`].join('\n');
}
export function emailRequestURL(data){return `mailto:herb@intacomputerservices.com?subject=${encodeURIComponent(data.service==='web-design'?'INTA website project':data.service==='feedback'?'INTA feedback or complaint':'INTA service request — '+(SERVICES.find(s=>s.id===data.service)?.short||'Computer help'))}&body=${encodeURIComponent(requestText(data))}`;}
export function receiptText(request){return `INTA Computer Services\nRequest ${request.reference}\nStatus: Saved to My space — appointment not yet confirmed\nSaved: ${request.createdAt}\n\n${requestText(request)}\n\nContact: 720-621-9202\nherb@intacomputerservices.com\n`;}

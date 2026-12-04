import {mountHardwareInspection} from './hardware-inspection.mjs';
/** INTA Discovery room. Event-driven learning; no device inspection or network probes. */
export const DISCOVERY_SOURCES = Object.freeze({
  hardware: 'https://www.ibm.com/think/topics/hardware',
  memory: 'https://www.intel.com/content/www/us/en/gaming/resources/how-much-ram-gaming.html',
  network: 'https://support.microsoft.com/en-us/windows/experience/connectivity-networking/fix-wi-fi-connection-issues-in-windows',
  messages: 'https://consumer.ftc.gov/articles/how-recognize-avoid-phishing-scams',
});

export const COMPUTER_PARTS = Object.freeze([
  {id:'cpu',label:'CPU',name:'The processor',number:'01',role:'Carries out instructions',description:'The central processing unit carries out the instructions that make your software work, including calculations and decisions.',example:'Opening a photo editor gives the processor instructions to run.',x:34,y:23,w:20,h:24},
  {id:'ram',label:'RAM',name:'Working memory',number:'02',role:'Keeps active work close',description:'RAM holds data that running programs need quickly. It is temporary: its contents do not survive a loss of power.',example:'Think of a worktable for open apps. Saving a document puts a copy on storage.',x:62,y:16,w:14,h:34},
  {id:'ssd',label:'SSD',name:'Your storage',number:'03',role:'Keeps saved files',description:'A solid-state drive stores apps and files after power is turned off. Other computers may use a hard disk drive instead.',example:'A saved photo stays here when you shut down. A backup is another copy elsewhere.',x:20,y:68,w:29,h:13},
  {id:'board',label:'Motherboard',name:'The connecting board',number:'04',role:'Connects the components',description:'The motherboard connects the processor, memory, storage and other components so they can communicate.',example:'The broad circuit board beneath these parts provides their connections.',x:19,y:84,w:40,h:11},
  {id:'gpu',label:'Graphics',name:'The graphics processor',number:'05',role:'Helps create what you see',description:'A GPU handles graphics work. It may be built into a processor or supplied on a separate card, as illustrated here.',example:'Drawing a game scene is graphics work. Not every computer needs a separate graphics card.',x:20,y:52,w:53,h:12},
  {id:'fan',label:'Cooling',name:'A little breathing room',number:'06',role:'Moves heat away',description:'Cooling systems move heat away from components. Fans move air; heat sinks provide surface area for heat to escape.',example:'This drawing shows a case fan. Real desktops also cool their processor; layouts vary.',x:80,y:16,w:17,h:24},
  {id:'power',label:'Power',name:'The power supply',number:'07',role:'Supplies electrical power',description:'A desktop power supply converts incoming electrical power into the forms the computer’s components need.',example:'This is an illustration to explore, not a guide to opening electrical equipment.',x:78,y:67,w:20,h:23},
]);

export const COMPUTER_CHALLENGES = Object.freeze([
  {question:'You saved a family photo, then shut the computer down. Which part keeps that saved file?',answer:'ssd',explanation:'Storage keeps saved files without power. Keeping a separate backup protects against losing that one copy.'},
  {question:'Several apps are open and working with data right now. Which part is their temporary workspace?',answer:'ram',explanation:'RAM is the fast, temporary workspace used by running programs. It is different from long-term storage.'},
  {question:'An app needs to carry out a series of instructions. Which component is its main processor?',answer:'cpu',explanation:'The CPU carries out program instructions. It works with memory, storage and other components.'},
]);

export const NETWORK_CASES = Object.freeze([
  {id:'one-device',title:'One laptop, one mystery',intro:'Your laptop cannot get online. Find out whether the trouble belongs to the laptop or the whole household.',required:['device','router'],clues:{device:'The laptop’s Wi-Fi switch is off. Airplane mode is off.',router:'A phone can open websites on this same home Wi-Fi network.',internet:'Other devices on the home connection can reach the internet.'},choices:[{id:'wifi',label:'Turn on the laptop’s Wi-Fi',correct:true,feedback:'Good diagnosis. In this exercise, turning on Wi-Fi and joining the known home network restores the laptop’s connection.'},{id:'router',label:'Restart the router immediately',feedback:'The phone already works on this router. Check the laptop’s own connection before interrupting everyone else.'},{id:'provider',label:'Assume the provider is down',feedback:'Another device can use this home connection. That points toward the laptop, not a household-wide outage.'}],lesson:'Compare another device on the same network before changing shared equipment.'},
  {id:'loose-cable',title:'Wi-Fi, but no internet',intro:'Every device shows a Wi-Fi connection, but websites will not open. Follow the path beyond the wireless signal.',required:['device','router'],clues:{device:'Both the laptop and phone connect to the home Wi-Fi, but neither loads websites.',router:'In this scenario, the cable between the router’s internet/WAN port and the modem is loose.',internet:'The modem is powered on. Its service indicator is normal for this particular model.'},choices:[{id:'password',label:'Change the Wi-Fi password',feedback:'The devices already join Wi-Fi. Changing that password does not address the loose connection farther along the path.'},{id:'cable',label:'Secure the loose network cable',correct:true,feedback:'Connection restored in this exercise. Wi-Fi connects a device to a router; the router still needs its onward connection.'},{id:'reset',label:'Factory-reset every device',feedback:'A factory reset can erase settings. The visible cable issue gives you a specific, smaller problem to address first.'}],lesson:'A Wi-Fi connection and an internet connection are different things.'},
  {id:'provider-outage',title:'The missing link is outside',intro:'The household is offline again. This time, the local connections look healthy. Gather the remaining clue.',required:['device','router','internet'],clues:{device:'Wi-Fi is on. The laptop and phone both join the same home network, but neither has internet access.',router:'The router and modem are powered on; their connecting cables are seated.',internet:'Using cellular data, you open the provider’s known service page. It reports an outage for this area.'},choices:[{id:'reset',label:'Factory-reset the router',feedback:'The provider reports an outage. Erasing your router’s settings will not repair their service.'},{id:'replace',label:'Buy a new laptop',feedback:'Multiple devices are affected and the provider has reported an outage. This evidence does not point to a broken laptop.'},{id:'status',label:'Follow the provider’s outage updates',correct:true,feedback:'You found the right next step. Follow the provider’s known status or support channel; local settings cannot fix their outage.'}],lesson:'Use evidence to locate the issue. Healthy local Wi-Fi does not guarantee working internet service.'},
]);

export function createNetworkState(caseId=NETWORK_CASES[0].id){
  return {caseId:NETWORK_CASES.some(item=>item.id===caseId)?caseId:NETWORK_CASES[0].id,inspected:[],lastNode:null,status:'exploring',choice:null,feedback:''};
}
export function inspectNetworkNode(state,node){
  const item=NETWORK_CASES.find(item=>item.id===state.caseId);
  if(!item || !Object.hasOwn(item.clues,node))return state;
  return {...state,inspected:[...new Set([...state.inspected,node])],lastNode:node,feedback:item.clues[node]};
}
export function chooseNetworkAction(state,choiceId){
  const item=NETWORK_CASES.find(item=>item.id===state.caseId),choice=item?.choices.find(choice=>choice.id===choiceId);
  if(!choice || state.status==='solved')return state;
  const missing=item.required.filter(node=>!state.inspected.includes(node));
  if(missing.length)return {...state,choice:null,feedback:'Gather the clues first. Select '+missing.map(node=>({device:'Your device',router:'Home router',internet:'Internet service'}[node])).join(' and ')+'.'};
  return {...state,choice:choice.id,status:choice.correct?'solved':'retry',feedback:choice.feedback};
}

export const MESSAGE_CASES = Object.freeze([
  {id:'parcel',sender:'Orbit Parcel · delivery@parcel-notice.example',subject:'Last chance to rescue your package',greeting:'Hello, customer.',segments:[{id:'urgency',text:'Pay a $1.95 redelivery fee within 30 minutes or your package will be destroyed.',note:'A deadline and a threat pressure you to act before checking.'},{id:'link',text:'Update payment at orbit-parcel-pay.example',note:'A familiar name inside a web address is not proof of who controls it.'}],question:'What is the safest next move?',choices:[{id:'pay',label:'Pay because the fee is small',feedback:'A small amount does not make an unexpected payment request trustworthy.'},{id:'verify',label:'Check through the delivery service’s known website',correct:true,feedback:'Open the service yourself using an address or app you already trust. Do not use this message’s payment link.'},{id:'reply',label:'Reply with my card details',feedback:'Do not send payment information in response to an unexpected message.'}],takeaway:'Pressure is a reason to slow down.'},
  {id:'account',sender:'Cloud Album · account-help@cloud-album-help.example',subject:'Keep your photo account open',greeting:'Your memories matter to us.',segments:[{id:'secret',text:'Reply with your password and the sign-in code we just sent you.',note:'Passwords and sign-in codes can unlock an account. Do not hand them to a sender.'},{id:'threat',text:'If you do not reply today, all of your photos will be deleted.',note:'A frightening consequence can be used to rush a decision.'}],question:'How should you protect the account?',choices:[{id:'code',label:'Send only the sign-in code',feedback:'A sign-in code can be enough to help someone enter your account. Keep it private.'},{id:'password',label:'Send the password but not the code',feedback:'A password is also a secret. Neither belongs in a reply to this request.'},{id:'app',label:'Open my known photo app and check there',correct:true,feedback:'Check through the app or website you normally use. Keep the password and verification code private.'}],takeaway:'A caring tone does not prove identity.'},
  {id:'library',sender:'Maple Library · loans@maple-library.example',subject:'A reminder about your borrowed book',greeting:'Hello, reader.',segments:[{id:'routine',text:'The book you borrowed is due this Friday.',note:'A plausible, routine detail still does not authenticate a message.'},{id:'independent',text:'You can check your loans in the library app you already use.',note:'An independently opened, known app gives you another way to verify the claim.'}],question:'Can this example alone prove the sender is genuine?',choices:[{id:'certain',label:'Yes. Polite messages are always genuine',feedback:'Tone and neat presentation do not prove who sent a message.'},{id:'check',label:'No. I can verify in my usual library app',correct:true,feedback:'Exactly. This example has no request for secrets, but appearance alone is not proof. Verify through your known library account.'},{id:'all',label:'No. Every reminder must be a scam',feedback:'Some reminders are legitimate. Independent verification is more useful than assuming every message is false.'}],takeaway:'Verify a claim; do not guess from appearances.'},
]);

export function assessMessage(messageId,choiceId){
  const item=MESSAGE_CASES.find(item=>item.id===messageId),choice=item?.choices.find(choice=>choice.id===choiceId);
  return choice?{correct:choice.correct===true,explanation:choice.feedback}:null;
}
export function normalizeDiscoveryProgress(value){
  const source=value && typeof value==='object' && !Array.isArray(value)?value:{};
  return {computer:source.computer===true,network:source.network===true,messages:source.messages===true};
}

const CHAPTERS=[{id:'computer',number:'01',name:'Inside a computer',short:'Computer explorer',symbol:'▣'},{id:'network',number:'02',name:'Follow the signal',short:'Network navigator',symbol:'⌁'},{id:'messages',number:'03',name:'Message detective',short:'Message detective',symbol:'✉'}];
const STORE_KEY='inta.customer.discovery.v1';
const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
let instanceId=0;
const icon=(name)=>({device:'<rect x="10" y="9" width="44" height="31" rx="3"/><path d="M5 47h54l-5 5H10zM25 46h14"/>',router:'<path d="M12 36V13m40 23V13"/><rect x="7" y="32" width="50" height="20" rx="5"/><path d="M17 42h2m7 0h2m7 0h2M24 20q8-8 16 0m-11 5q3-3 6 0"/>',internet:'<circle cx="32" cy="31" r="23"/><ellipse cx="32" cy="31" rx="10" ry="23"/><path d="M9 31h46M13 18h38M13 44h38"/>'}[name]);
function computerDrawing(){return `<svg viewBox="0 0 640 500" aria-hidden="true" focusable="false"><rect x="12" y="12" width="616" height="475" rx="26" fill="#e6d7b3" stroke="#4e574a" stroke-width="3"/><path d="M34 41h572M34 457h572" stroke="#b7a883" stroke-width="2"/><g fill="#8c7855"><circle cx="36" cy="28" r="4"/><circle cx="605" cy="28" r="4"/><circle cx="36" cy="472" r="4"/><circle cx="605" cy="472" r="4"/></g><rect x="75" y="60" width="416" height="401" rx="15" fill="#acc2a1" stroke="#4f7156" stroke-width="3"/><g fill="none" stroke="#62866a" stroke-width="3" opacity=".7"><path d="M103 93h65v60h48M105 109h42v88h69M290 235v24h131v70h-42M291 248v19h-81v63M110 391h80v-25h70M357 115h29V87h68M311 403h96v-58h45M116 208h45v-40h46M115 221h60v-45h31"/><circle cx="104" cy="93" r="5"/><circle cx="105" cy="109" r="5"/><circle cx="110" cy="391" r="5"/><circle cx="454" cy="87" r="5"/></g><rect x="214" y="110" width="137" height="133" rx="8" fill="#bfbdcc" stroke="#5b5980" stroke-width="3"/><g stroke="#7a7599" stroke-width="4"><path d="M230 102v-9m18 9v-9m18 9v-9m18 9v-9m18 9v-9m18 9v-9M230 253v9m18-9v9m18-9v9m18-9v9m18-9v9m18-9v9"/></g><g fill="#537d61" stroke="#385b45" stroke-width="2"><rect x="397" y="78" width="27" height="170" rx="4"/><rect x="436" y="78" width="27" height="170" rx="4"/></g><g fill="#ced4ac"><path d="M402 95h17v24h-17zm0 35h17v24h-17zm0 35h17v24h-17zm0 35h17v24h-17zM441 95h17v24h-17zm0 35h17v24h-17zm0 35h17v24h-17zm0 35h17v24h-17z"/></g><rect x="124" y="257" width="350" height="69" rx="7" fill="#849ac1" stroke="#3e587d" stroke-width="3"/><path d="M143 324v12h311v-12" fill="#c1a668"/><rect x="126" y="340" width="190" height="64" rx="8" fill="#d5a469" stroke="#8d6339" stroke-width="3"/><path d="M142 355h25M142 364h25M302 351v41" stroke="#906a3c" stroke-width="3"/><g transform="translate(565 141)"><circle r="59" fill="#c8b99a" stroke="#73664d" stroke-width="4"/><circle r="48" fill="#5b665a"/><path d="M0-7C-33-45-41-10-9 2C-24 46 15 42 8 6C54 1 26-36 3-8" fill="#b4c1a3"/><circle r="11" fill="#e3c688"/></g><rect x="496" y="331" width="120" height="123" rx="10" fill="#84958e" stroke="#4c5f56" stroke-width="3"/><g stroke="#4f675b" stroke-width="3"><path d="M508 344h96m-96 9h96m-96 9h96m-96 9h96m-96 9h96M508 434h96m-96 9h96"/></g><path d="M510 333c-35-40-37-46-32-102M514 333c-46-38-52-45-49-91" fill="none" stroke="#b17f53" stroke-width="4"/></svg>`;}

/** Mount into an empty element. No browser globals are accessed until this call. */
export function mountDiscovery(container,{onAction=()=>{},onSpeak=()=>{},settings={}}={}){
  if(!container || typeof container.querySelector!=='function')throw new TypeError('Discovery needs a container element.');
  const doc=container.ownerDocument,id=`inta-discovery-${++instanceId}`;
  let disposed=false,preferences={...settings},active='computer',progress=normalizeDiscoveryProgress(),selectedPart='cpu',quiz=null;
  const networkStates=new Map(NETWORK_CASES.map(item=>[item.id,createNetworkState(item.id)]));
  const messageStates=new Map(MESSAGE_CASES.map(item=>[item.id,{clues:[],choice:null,correct:false,feedback:''}]));
  let networkId=NETWORK_CASES[0].id,messageIndex=0;
  try{progress=normalizeDiscoveryProgress(JSON.parse(doc.defaultView.localStorage.getItem(STORE_KEY)));}catch{}
  container.innerHTML=`<section class="inta-discovery" aria-label="Discovery room"><header class="disc-masthead"><div><p class="disc-kicker">THE INTA FIELD GUIDE <span aria-hidden="true">✦</span> VOLUME 01</p><h2>A little curiosity.<br><em>A world of possibility.</em></h2><p>Lift the lid. Follow a signal. Learn a useful little thing.<br class="disc-desktop-break"> Three small adventures, at your own pace.</p></div><div class="disc-seal" aria-hidden="true"><span>STAY</span><strong>curious</strong><span>THERE’S MORE TO DISCOVER</span></div></header><div class="disc-tabs" role="tablist" aria-label="Discovery activities">${CHAPTERS.map((chapter,index)=>`<button type="button" role="tab" id="${id}-tab-${chapter.id}" aria-controls="${id}-panel" aria-selected="${index===0}" tabindex="${index===0?'0':'-1'}" data-disc-action="tab" data-value="${chapter.id}"><span class="disc-tab-number">${chapter.number}</span><span>${chapter.name}</span><span class="disc-tab-check" aria-hidden="true"></span></button>`).join('')}</div><div class="disc-panel" id="${id}-panel" role="tabpanel" aria-labelledby="${id}-tab-computer" tabindex="-1"></div><div class="disc-live sr-only" role="status" aria-live="polite" aria-atomic="true"></div><footer class="disc-footer"><div class="disc-passport" aria-label="Learning progress"></div><div class="disc-footer-actions"><span>Learning stamps stay in this browser.</span><button type="button" data-disc-action="clear">Clear stamps</button><button type="button" data-disc-action="help">Need a human hand? <span aria-hidden="true">↗</span></button></div></footer></section>`;
  const root=container.querySelector('.inta-discovery'),panel=root.querySelector('.disc-panel'),live=root.querySelector('.disc-live');
  const speak=text=>{if(!disposed && preferences.hints!==false){try{onSpeak(text);}catch{}}};
  const announce=text=>{live.textContent=text;speak(text);};
  function save(){try{doc.defaultView.localStorage.setItem(STORE_KEY,JSON.stringify(progress));}catch{}}
  function stamp(chapter){if(!progress[chapter]){progress[chapter]=true;save();}renderProgress();}
  function renderProgress(){
    root.querySelector('.disc-passport').innerHTML=`<span class="disc-passport-label">Your field notes</span>${CHAPTERS.map(chapter=>`<span class="disc-stamp ${progress[chapter.id]?'is-complete':''}" title="${escapeHTML(chapter.short)}: ${progress[chapter.id]?'completed':'not yet completed'}"><span aria-hidden="true">${progress[chapter.id]?'✓':chapter.symbol}</span><span>${escapeHTML(chapter.short)}<span class="sr-only">: ${progress[chapter.id]?'completed':'not yet completed'}</span></span></span>`).join('')}`;
    for(const tab of root.querySelectorAll('[role="tab"]'))tab.querySelector('.disc-tab-check').textContent=progress[tab.dataset.value]?'✓':'';
  }
  const source=(url,label)=>`<a class="disc-source" href="${url}" target="_blank" rel="noopener noreferrer">${label} <span aria-hidden="true">↗</span><span class="sr-only"> (opens in a new tab)</span></a>`;
  function renderComputer(){
    const part=COMPUTER_PARTS.find(item=>item.id===selectedPart),challenge=quiz&&!quiz.finished?COMPUTER_CHALLENGES[quiz.index]:null;
    return `<div class="disc-chapter-head"><div><p class="disc-kicker">CHAPTER ONE · THE THINGS INSIDE</p><h3>A whole world in a box.</h3></div><p>Select a component to discover its job.<br>Then put your new knowledge to work.</p></div><div class="disc-computer-spread"><figure class="disc-computer-figure"><div class="disc-computer-drawing">${computerDrawing()}<div class="disc-part-picker" aria-label="Components">${COMPUTER_PARTS.map(item=>`<button type="button" class="disc-part disc-part-${item.id} ${selectedPart===item.id?'is-selected':''}" style="--part-x:${item.x}%;--part-y:${item.y}%;--part-w:${item.w}%;--part-h:${item.h}%" data-disc-action="part" data-value="${item.id}" aria-label="Explore ${item.label}: ${item.name}" aria-pressed="${selectedPart===item.id}"><span>${item.label}</span></button>`).join('')}</div></div><figcaption>Illustrated desktop cutaway · layouts vary.<br>CPU cooling is omitted to show the processor.</figcaption></figure><article class="disc-specimen" aria-label="Selected component"><span class="disc-specimen-number">${part.number}<span> / 07</span></span><p class="disc-kicker">${escapeHTML(part.role)}</p><h4>${escapeHTML(part.name)}</h4><p>${escapeHTML(part.description)}</p><div class="disc-margin-note"><span aria-hidden="true">✦</span><p>${escapeHTML(part.example)}</p></div>${source(part.id==='ram'?DISCOVERY_SOURCES.memory:DISCOVERY_SOURCES.hardware,'Read more about the hardware')}</article></div><section class="disc-challenge" aria-label="Computer challenge"><div class="disc-challenge-mark" aria-hidden="true">?</div><div>${!quiz?'<p class="disc-kicker">A TINY CHALLENGE</p><h4>Can you find the right part?</h4><p>Three everyday questions. The answers are in the picture above.</p>':quiz.finished?'<p class="disc-kicker">CHAPTER COMPLETE · 3 OF 3</p><h4>You know your way around.</h4><p>Processor, memory, storage: three different jobs, one useful team.</p>':`<p class="disc-kicker">TRY IT · ${quiz.index+1} OF 3</p><h4>${escapeHTML(challenge.question)}</h4><p class="disc-challenge-feedback ${quiz.correct?'is-correct':''}">${escapeHTML(quiz.feedback||'Choose a labeled component in the illustration.')}</p>`}</div><div class="disc-challenge-actions">${!quiz?'<button class="disc-primary" type="button" data-disc-action="quiz-start">Let’s try it <span aria-hidden="true">↗</span></button>':quiz.finished?'<button class="disc-primary" type="button" data-disc-action="tab" data-value="network">Follow the signal <span aria-hidden="true">→</span></button><button class="disc-text-button" type="button" data-disc-action="quiz-start">Try again</button>':quiz.correct?`<button class="disc-primary" type="button" data-disc-action="quiz-next">${quiz.index===2?'Finish chapter':'Next question'} <span aria-hidden="true">→</span></button>`:'<span class="disc-small-note">Select your answer<br>in the cutaway ↑</span>'}</div></section>`;
  }
  function renderNetwork(){
    const item=NETWORK_CASES.find(item=>item.id===networkId),state=networkStates.get(networkId),solved=[...networkStates.values()].filter(item=>item.status==='solved').length;
    return `<div class="disc-chapter-head"><div><p class="disc-kicker">CHAPTER TWO · EVERY CONNECTION TELLS A STORY</p><h3>Follow the signal home.</h3></div><p>A fictional home network, three little mysteries.<br>These activities do not test your real connection.</p></div><div class="disc-case-tabs" role="group" aria-label="Network cases">${NETWORK_CASES.map((item,index)=>`<button type="button" data-disc-action="network-case" data-value="${item.id}" aria-pressed="${item.id===networkId}"><span>${String(index+1).padStart(2,'0')}</span> ${escapeHTML(item.title)}${networkStates.get(item.id).status==='solved'?' <span aria-label="solved">✓</span>':''}</button>`).join('')}</div><div class="disc-network-sheet"><div class="disc-case-intro"><span class="disc-case-label">CASE ${NETWORK_CASES.indexOf(item)+1} / 3</span><h4>${escapeHTML(item.title)}</h4><p>${escapeHTML(item.intro)}</p></div><div class="disc-network-path ${state.status==='solved'?'is-solved':''}" role="group" aria-label="Inspect each point on the connection path">${[['device','Your device','The starting point'],['router','Home router','Your local network'],['internet','Internet service','Beyond your home']].map(([node,label,detail],index)=>`${index?'<span class="disc-network-line" aria-hidden="true"><i></i><i></i><i></i></span>':''}<button type="button" class="disc-network-node ${state.inspected.includes(node)?'is-inspected':''} ${state.lastNode===node?'is-selected':''}" data-disc-action="network-node" data-value="${node}" aria-pressed="${state.lastNode===node}" aria-label="Inspect ${label}${state.inspected.includes(node)?', clue found':''}"><span class="disc-node-art"><svg viewBox="0 0 64 64" aria-hidden="true">${icon(node)}</svg><span class="disc-node-badge" aria-hidden="true">${state.inspected.includes(node)?'✓':'+'}</span></span><strong>${label}</strong><small>${detail}</small></button>`).join('')}</div><p class="disc-diagram-note">A simplified path: device → router → modem or fiber terminal → provider.<br>Your router and modem may share one box.</p><div class="disc-evidence"><span class="disc-evidence-label">${state.status==='solved'?'CASE RESOLVED':'FIELD NOTE'}</span><p>${escapeHTML(state.feedback||'Select each point on the path to collect its clue. Start with what you can observe.')}</p></div><div class="disc-network-decisions"><div><p class="disc-kicker">${state.status==='solved'?'WHAT YOU DISCOVERED':'YOUR NEXT MOVE'}</p><h4>${state.status==='solved'?escapeHTML(item.lesson):'What does the evidence suggest?'}</h4></div>${state.status==='solved'?`<div class="disc-resolved"><span>${solved} of 3 cases solved</span><button type="button" class="disc-primary" data-disc-action="network-next">${solved===3?'Meet the message detective':'Try another case'} <span aria-hidden="true">→</span></button></div>`:`<div class="disc-choice-list">${item.choices.map(choice=>`<button type="button" data-disc-action="network-choice" data-value="${choice.id}" class="${state.choice===choice.id?'is-retry':''}"><span>${escapeHTML(choice.label)}</span><span aria-hidden="true">→</span></button>`).join('')}</div>`}</div></div><div class="disc-under-note"><p>Real networks vary. Observe first, make one targeted change, then check again. A restart and a factory reset are different actions.</p>${source(DISCOVERY_SOURCES.network,'Microsoft’s Wi-Fi troubleshooting guide')}</div>`;
  }
  function renderMessages(){
    const item=MESSAGE_CASES[messageIndex],state=messageStates.get(item.id),solved=[...messageStates.values()].filter(value=>value.correct).length;
    return `<div class="disc-chapter-head"><div><p class="disc-kicker">CHAPTER THREE · A MOMENT OF HEALTHY CURIOSITY</p><h3>Pause. Look closer.</h3></div><p>A message can tell a convincing story.<br>Learn to check who is telling it.</p></div><div class="disc-message-spread"><section class="disc-message-paper" aria-label="Fictional training message"><div class="disc-training-label"><span aria-hidden="true">✉</span> FICTIONAL MESSAGE · FOR PRACTICE ONLY</div><div class="disc-message-envelope"><p class="disc-message-from"><span>FROM</span>${escapeHTML(item.sender)}</p><h4>${escapeHTML(item.subject)}</h4><p>${escapeHTML(item.greeting)}</p>${item.segments.map(segment=>`<button type="button" class="disc-message-line ${state.clues.includes(segment.id)?'is-marked':''}" data-disc-action="message-clue" data-value="${segment.id}" aria-pressed="${state.clues.includes(segment.id)}"><span>${escapeHTML(segment.text)}</span><span aria-hidden="true">${state.clues.includes(segment.id)?'✓':'+'}</span></button>`).join('')}<p class="disc-message-footnote">The names and addresses here are invented. No message links are active.</p></div><div class="disc-message-pagination"><button type="button" data-disc-action="message-prev" ${messageIndex===0?'disabled':''} aria-label="Previous practice message">←</button><span>MESSAGE ${messageIndex+1} / ${MESSAGE_CASES.length}</span><button type="button" data-disc-action="message-next" ${messageIndex===MESSAGE_CASES.length-1?'disabled':''} aria-label="Next practice message">→</button></div></section><section class="disc-detective-notes" aria-label="Message investigation"><p class="disc-kicker">YOUR MAGNIFYING GLASS</p><h4>${escapeHTML(item.takeaway)}</h4><p class="disc-message-hint">Select a highlighted passage to inspect it. Then choose your response.</p><div class="disc-message-observation">${state.clues.length?`<span class="disc-note-marker" aria-hidden="true">↳</span><p>${escapeHTML(item.segments.find(segment=>segment.id===state.clues.at(-1)).note)}</p>`:'<span class="disc-note-marker" aria-hidden="true">✦</span><p>Look for pressure, requests for private information and ways to verify independently.</p>'}</div><h5>${escapeHTML(item.question)}</h5><div class="disc-choice-list">${item.choices.map(choice=>`<button type="button" data-disc-action="message-choice" data-value="${choice.id}" class="${state.choice===choice.id?(state.correct?'is-correct':'is-retry'):''}" ${state.correct?'disabled':''}><span>${escapeHTML(choice.label)}</span><span aria-hidden="true">${state.correct&&choice.correct?'✓':'→'}</span></button>`).join('')}</div>${state.feedback?`<div class="disc-answer-note ${state.correct?'is-correct':''}"><strong>${state.correct?'A thoughtful choice.':'Look once more.'}</strong><p>${escapeHTML(state.feedback)}</p>${state.correct?`<button type="button" class="disc-text-button" data-disc-action="message-continue">${solved===MESSAGE_CASES.length?'All three explored — revisit the computer':'Explore another message'} <span aria-hidden="true">→</span></button>`:''}</div>`:''}</section></div><div class="disc-under-note"><p>These examples teach safer habits. Appearance alone cannot prove a message’s origin. No inbox or personal information is accessed.</p>${source(DISCOVERY_SOURCES.messages,'The FTC’s guide to phishing')}</div>`;
  }
  let inspection;
  function renderPanel(focus){
    const previousDrawing = panel.querySelector('.disc-computer-drawing');
    panel.innerHTML=active==='computer'?renderComputer():active==='network'?renderNetwork():renderMessages();
    const drawing = panel.querySelector('.disc-computer-drawing');
    if (drawing && previousDrawing) {
      for (const button of previousDrawing.querySelectorAll('.disc-part')) {
        const selected = button.dataset.value === selectedPart;
        button.classList.toggle('is-selected', selected);
        button.setAttribute('aria-pressed', String(selected));
      }
      drawing.replaceWith(previousDrawing);
    } else if (drawing) {
      inspection = mountHardwareInspection(drawing, {
        parts: {cpu:'cpu', ram:'ram', ssd:'m2-ssd', board:'motherboard', gpu:'gpu', fan:'radiator', power:'psu'},
        onSelect: part => {
          root.querySelector(`[data-disc-action="part"][data-value="${part}"]`)?.click();
        },
      });
    } else if (inspection) {
      inspection.destroy();
      inspection = undefined;
    }
    panel.setAttribute('aria-labelledby',`${id}-tab-${active}`);
    for(const tab of root.querySelectorAll('[role="tab"]')){const selected=tab.dataset.value===active;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;}
    renderProgress();
    if(focus){const target=root.querySelector(focus);target?.focus({preventScroll:true});}
  }
  function selectActivity(next,{focus=false}={}){if(disposed || !CHAPTERS.some(chapter=>chapter.id===next))return;active=next;renderPanel(focus?`[role="tab"][data-value="${next}"]`:null);}
  function onClick(event){
    const button=event.target.closest?.('[data-disc-action]');if(disposed||!button||!root.contains(button)||button.disabled)return;
    const action=button.dataset.discAction,value=button.dataset.value;
    let focus=`[data-disc-action="${action}"]${value?`[data-value="${value}"]`:''}`,notice='';
    if(action==='tab'){selectActivity(value,{focus:true});return;}
    if(action==='help'){onAction('schedule');return;}
    if(action==='clear'){
      progress=normalizeDiscoveryProgress();quiz=null;selectedPart='cpu';networkId=NETWORK_CASES[0].id;messageIndex=0;
      for(const item of NETWORK_CASES)networkStates.set(item.id,createNetworkState(item.id));
      for(const item of MESSAGE_CASES)messageStates.set(item.id,{clues:[],choice:null,correct:false,feedback:''});
      save();renderPanel();button.focus({preventScroll:true});announce('Learning stamps cleared and exercises reset. You can explore them again.');return;
    }
    if(action==='part'){
      const part=COMPUTER_PARTS.find(item=>item.id===value);if(!part)return;selectedPart=value;
      notice=`${part.label}. ${part.description}`;
      if(quiz&&!quiz.finished&&!quiz.correct){const challenge=COMPUTER_CHALLENGES[quiz.index];quiz.correct=value===challenge.answer;quiz.feedback=quiz.correct?challenge.explanation:`${part.label} ${part.role.toLowerCase()}. Try another part for this question.`;notice=quiz.feedback;}
    }else if(action==='quiz-start'){quiz={index:0,correct:false,feedback:'',finished:false};focus='[data-disc-action="part"][data-value="cpu"]';notice=COMPUTER_CHALLENGES[0].question;
    }else if(action==='quiz-next'&&quiz?.correct){
      if(quiz.index===COMPUTER_CHALLENGES.length-1){quiz.finished=true;stamp('computer');notice='Computer explorer complete. You earned a learning stamp.';focus='.disc-challenge [data-disc-action="tab"][data-value="network"]';}
      else{quiz={index:quiz.index+1,correct:false,feedback:'',finished:false};notice=COMPUTER_CHALLENGES[quiz.index].question;focus=`[data-disc-action="part"][data-value="${selectedPart}"]`;}
    }else if(action==='network-case'){
      if(!networkStates.has(value))return;networkId=value;notice=NETWORK_CASES.find(item=>item.id===value).intro;
    }else if(action==='network-node'){
      const state=inspectNetworkNode(networkStates.get(networkId),value);networkStates.set(networkId,state);notice=state.feedback;
    }else if(action==='network-choice'){
      const state=chooseNetworkAction(networkStates.get(networkId),value);networkStates.set(networkId,state);notice=state.feedback;
      if(state.status==='solved'){focus='[data-disc-action="network-next"]';if([...networkStates.values()].every(state=>state.status==='solved'))stamp('network');}
    }else if(action==='network-next'){
      const next=NETWORK_CASES.find(item=>networkStates.get(item.id).status!=='solved');
      if(!next){selectActivity('messages',{focus:true});announce('Network navigator complete. Now explore the practice messages.');return;}
      networkId=next.id;focus=`[data-disc-action="network-case"][data-value="${networkId}"]`;notice=next.intro;
    }else if(action==='message-clue'){
      const item=MESSAGE_CASES[messageIndex],state=messageStates.get(item.id),clue=item.segments.find(segment=>segment.id===value);if(!clue)return;
      state.clues=[...state.clues.filter(clue=>clue!==value),value];notice=clue.note;
    }else if(action==='message-choice'){
      const item=MESSAGE_CASES[messageIndex],state=messageStates.get(item.id),result=assessMessage(item.id,value);if(!result||state.correct)return;
      Object.assign(state,{choice:value,correct:result.correct,feedback:result.explanation});notice=result.explanation;
      if(result.correct){focus='[data-disc-action="message-continue"]';if([...messageStates.values()].every(state=>state.correct))stamp('messages');}
    }else if(action==='message-prev'||action==='message-next'){
      messageIndex=Math.max(0,Math.min(MESSAGE_CASES.length-1,messageIndex+(action==='message-next'?1:-1)));focus='.disc-message-paper';notice=`Practice message ${messageIndex+1}. ${MESSAGE_CASES[messageIndex].subject}`;
    }else if(action==='message-continue'){
      const next=MESSAGE_CASES.findIndex(item=>!messageStates.get(item.id).correct);
      if(next===-1){selectActivity('computer',{focus:true});announce('Message detective complete. You earned a learning stamp.');return;}
      messageIndex=next;focus='.disc-message-paper';notice=`Practice message ${messageIndex+1}. ${MESSAGE_CASES[messageIndex].subject}`;
    }else return;
    renderPanel();
    if(action==='part') inspection?.select(value);
    const target=root.querySelector(focus);if(target){if(!target.matches('button,a,input,[tabindex]'))target.tabIndex=-1;target.focus({preventScroll:true});}
    if(notice)announce(notice);
  }
  function onKeydown(event){
    const tab=event.target.closest?.('[role="tab"]');if(!tab||!root.contains(tab))return;
    const index=CHAPTERS.findIndex(item=>item.id===active);let next;
    if(event.key==='ArrowRight')next=(index+1)%CHAPTERS.length;
    else if(event.key==='ArrowLeft')next=(index+CHAPTERS.length-1)%CHAPTERS.length;
    else if(event.key==='Home')next=0;else if(event.key==='End')next=CHAPTERS.length-1;else return;
    event.preventDefault();selectActivity(CHAPTERS[next].id,{focus:true});
  }
  function setSettings(next={}){if(disposed)return;preferences={...preferences,...next};root.dataset.motion=preferences.motion===false||preferences.motion==='off'?'off':'on';}
  root.addEventListener('click',onClick);root.addEventListener('keydown',onKeydown);
  setSettings(settings);renderPanel();
  return {selectActivity,setSettings,pause(){/* Event-driven: there is no background work to suspend. */},destroy(){if(disposed)return;disposed=true;inspection?.destroy();root.removeEventListener('click',onClick);root.removeEventListener('keydown',onKeydown);root.remove();}};
}

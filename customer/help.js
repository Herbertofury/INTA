import {APP_CHOICES,BROWSER_MARKS,DEVICE_MARKS,enhanceChoice,markedOptions,mountInlineGuidance} from './dialog-tools.mjs';
import {escapeHTML as esc} from './domain.mjs';
import {HELP_REVIEWED,HELP_CATEGORIES,HELP_OS,HELP_BROWSERS,POPUP_TYPES,SOURCES,PRINTERS,safeHelpURL,createHelpState,updateHelpState,recordHelpOutcome,helpDraftRequest,normalizeHelpContext} from './help-data.mjs';

const q=(root,selector)=>root.querySelector(selector);
const options=(items,current)=>items.map(item=>`<option value="${esc(item.id)}"${item.id===current?' selected':''}>${esc(item.label)}</option>`).join('');
function link(item,className=''){
  const href=safeHelpURL(item.url);return href?`<a${className?` class="${className}"`:''} href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(item.label)}<span class="help-sr-only"> (opens the official website in a new tab)</span></a>`:`<span>${esc(item.label)}</span>`;
}
function boundedRequest(request){
  if(request.summary.length<=3000)return request;
  const resultLabels={done:'completed',still:'tried; issue remains',skip:'not tried',solved:'reported resolved'};
  const issue=request.issue.length>1000?`${request.issue.slice(0,977)}… [description shortened]`:request.issue;
  const lines=[issue,request.part?`Selected part: ${request.part}`:'',request.model?`Model: ${request.model}`:'',request.os!=='unknown'?`Device: ${HELP_OS.find(o=>o.id===request.os)?.label||request.os}`:'',request.browser!=='unknown'?`Browser: ${HELP_BROWSERS.find(b=>b.id===request.browser)?.label||request.browser}`:'',request.connection!=='unknown'?`Connection: ${request.connection}`:'',request.app?`App: ${request.app}`:'',request.attemptedSteps.length?'Checks:\n'+request.attemptedSteps.map(s=>`• ${s.title}: ${resultLabels[s.outcome]||s.outcome}`).join('\n'):''].filter(Boolean);
  let summary=lines.join('\n');
  if(request.buildSummary){const label='\nVirtual build notes (not detected hardware): ',remaining=3000-summary.length-label.length;summary+=label+(request.buildSummary.length<=remaining?request.buildSummary:`${request.buildSummary.slice(0,Math.max(0,remaining-21))}… [notes shortened]`);}
  return {...request,summary};
}
/** A local, source-backed guide. Host owns the enclosing dialog and contact flow. */
export function mountHelp(container,{onRequest=()=>{},onSpeak=()=>{},onResolved=()=>{},onShare=async()=>'',onClose=()=>{},settings={}}={}){
  if(!container||typeof container.querySelector!=='function')throw new TypeError('A help container is required.');
  let state=createHelpState(),started=false,destroyed=false,preferences={hints:true,...settings},notice='',lastSpoken='',draftIssue='',companionName='',companionSnapshot=null,refreshTip=()=>{};
  const speak=text=>{if(preferences.hints!==false&&text!==lastSpoken){lastSpoken=text;onSpeak(text);}};
  const activeContext=()=>{
    const issue=q(container,'[name=helpIssue]')?.value??draftIssue;
    return normalizeHelpContext({...state.context,issue});
  };
  const currentRequest=intent=>{
    const context=activeContext();
    return boundedRequest(helpDraftRequest(state,context.issue,intent));
  };
  function renderCompanion(){
    const face=q(container,'.help-companion-face'),name=q(container,'.help-companion-name');
    if(!face||!name)return;
    face.hidden=!companionSnapshot;face.replaceChildren();if(companionSnapshot)face.append(companionSnapshot.cloneNode(true));
    name.hidden=!companionName;name.textContent=companionName?`${companionName} is here to help.`:'';
    q(container,'.help-header')?.classList.toggle('has-companion',!!companionSnapshot);
  }
  const contact=()=>`<div class="help-contact" aria-label="Contact INTA about this problem"><div><strong>A person is always within reach.</strong><span>Keep your details and the steps you tried.</span></div><button type="button" class="help-message" data-help-action="message" title="Prepare a message to INTA with this issue and your completed checks">Message INTA</button><button type="button" class="help-schedule" data-help-action="schedule" title="Request a preferred time for INTA to help; the time is not booked until confirmed">Request a time</button></div>`;
  function fields(){
    const c=state.context,questions=state.guide.questions;
    const modelLabel={
      printer:'Exact printer model',
      scanner:'Exact scanner or all-in-one model',
      camera:'Webcam or computer model',
      touchpad:'Laptop model',
    }[c.category]||'Computer / part model';
    const modelTip={
      printer:'Include the letters after the number. A similar model may use a different driver.',
      scanner:'Use the full model from the scanner or all-in-one label.',
      camera:'Use the webcam model for a USB camera or the computer model for a built-in one.',
      touchpad:'Use the full model from the laptop label.',
    }[c.category]||'The virtual PC does not detect your actual hardware.';
    return `<div class="help-details">${questions.includes('model')?`<label class="help-field help-model-field">${modelLabel}<input name="helpModel" data-help-detail="model" maxlength="160" value="${esc(c.model)}" placeholder="${c.category==='printer'?'For example: Brother HL-L2350DW':'From the device label, if known'}"${c.category==='printer'?' list="help-printer-models"':''} autocomplete="off"><small>${modelTip}</small></label>`:''}${questions.includes('os')?`<label class="help-field">Device with the problem<select name="helpOS" data-help-detail="os">${options(HELP_OS,c.os)}</select></label>`:''}${questions.includes('browser')?`<label class="help-field">Browser<select name="helpBrowser" data-help-detail="browser">${options(HELP_BROWSERS,c.browser)}</select></label>`:''}${questions.includes('popup')?`<label class="help-field">What happened?<select name="helpPopup" data-help-detail="popup">${options(POPUP_TYPES,c.popup)}</select></label>`:''}${questions.includes('connection')?`<label class="help-field">${c.category==='scanner'?'Scanner connection':'Printer connection'}<select name="helpConnection" data-help-detail="connection">${options([{id:'unknown',label:'Not sure yet'},{id:'wifi',label:'Wi-Fi'},{id:'usb',label:'USB cable'},{id:'ethernet',label:'Ethernet network cable'}],c.connection)}</select></label>`:''}${questions.includes('app')?`<label class="help-field">${c.category==='camera'?'Video call app or site':'App name'}<input name="helpApp" data-help-detail="app" maxlength="100" value="${esc(c.app)}" placeholder="${c.category==='camera'?'For example: Teams or Zoom':'For example: Outlook, Gmail'}" autocomplete="off"></label>`:''}</div>${c.category==='printer'?`<datalist id="help-printer-models">${PRINTERS.map(p=>`<option value="${esc(p.model)}"></option>`).join('')}</datalist>`:''}`;
  }
  function guideHTML(){
    const g=state.guide,c=state.context,current=g.steps[state.index];
    const complete=Object.values(state.outcomes).filter(o=>o.outcome!=='skip').length;
    const atEnd=state.index===g.steps.length-1&&state.outcomes[current.id]&&state.outcomes[current.id].outcome!=='solved';
    return `<section class="help-guidance" aria-labelledby="help-guide-title">
      <div class="help-guide-heading"><div><p class="help-kicker">ONE STEP AT A TIME</p><h3 id="help-guide-title">${esc(g.title)}</h3></div><button type="button" class="help-text-button" data-help-action="reset" title="Start another issue and clear this guide’s checks">New problem</button></div>
      <p class="help-intro">${esc(g.intro)}</p>
      ${c.part?`<p class="help-context-note">From your virtual workstation: <strong>${esc(c.part)}</strong>. Tell us how the real part is behaving.</p>`:''}
      ${fields()}
      ${g.printer?`<div class="help-printer-match" role="status"><strong>${g.printer.match?'Exact model found':'Find the exact model'}</strong><p>${esc(g.printer.note)}</p>${g.printer.needsOS?'<p>Choose the device you print from to get the right queue instructions.</p>':''}</div>`:''}
      <div class="help-first"><h4>Start here</h4><ol>${g.firstActions.map(item=>`<li>${esc(item)}</li>`).join('')}</ol></div>
      ${g.tools.length?`<div class="help-tools"><h4>${c.category==='printer'?'Your official driver links':'Useful official tools'}</h4>${g.tools.map(tool=>`<div class="help-tool">${link(tool)}<p>${esc(tool.detail)}</p></div>`).join('')}</div>`:''}
      <div class="help-step-layout"><nav class="help-steps" aria-label="Troubleshooting steps"><p>${complete} of ${g.steps.length} checks recorded</p><ol>${g.steps.map((s,i)=>`<li><button type="button" data-help-step="${i}"${i===state.index?' aria-current="step"':''} title="Read ${esc(s.title)}"><span aria-hidden="true">${state.outcomes[s.id]?state.outcomes[s.id].outcome==='skip'?'–':'✓':i+1}</span><span>${esc(s.title)}${state.outcomes[s.id]?`<small>${{done:'Completed',still:'Tried; still a problem',skip:'Not tried',solved:'You reported it resolved'}[state.outcomes[s.id].outcome]}</small>`:''}</span></button></li>`).join('')}</ol></nav>
      <div class="help-current" tabindex="-1" aria-labelledby="help-step-title"><p class="help-kicker">STEP ${state.index+1} OF ${g.steps.length}</p><h4 id="help-step-title">${esc(current.title)}</h4><ol>${current.instructions.map(item=>`<li>${esc(item)}</li>`).join('')}</ol>${current.settingsAddress?`<div class="help-setting-address"><label for="help-settings-address">Go straight to these browser settings</label><div><input id="help-settings-address" type="text" readonly value="${esc(current.settingsAddress)}" spellcheck="false"><button type="button" data-help-action="copy-setting" title="Copy this settings address, then paste it into the address bar of the affected browser">Copy address</button></div><p>Paste this in ${esc(HELP_BROWSERS.find(b=>b.id===c.browser)?.label||'your browser')}’s address bar and press Enter. Copying changes nothing on your device.</p><p class="help-copy-status" role="status" hidden></p></div>`:''}<div class="help-expected"><strong>What you should see</strong><p>${esc(current.expected)}</p></div>${current.sources.length?`<div class="help-step-sources">${current.sources.map(id=>SOURCES[id]?link(SOURCES[id]):'').join('')}</div>`:''}
      ${state.resolved?`<div class="help-success" role="status"><h4>Glad that helped.</h4><p>You reported this issue resolved. You can still send INTA the notes or ask about preventing it next time.</p><button type="button" class="help-text-button" data-help-action="not-resolved">The issue has returned</button></div>`:`<p class="help-result-label">How did that go?</p><div class="help-outcomes"><button type="button" data-help-outcome="done" title="Record this check as completed and go to the next step">Done, next step</button><button type="button" data-help-outcome="still" title="Record that you tried this and the issue remains">Still a problem</button><button type="button" data-help-outcome="solved" title="Record that the issue appears resolved; this is your report, not a device scan">That fixed it</button><button type="button" data-help-outcome="skip" title="Skip this check without marking it completed">I can’t do this</button></div>`}
      ${atEnd?`<div class="help-escalation" role="status"><strong>Let’s bring INTA in.</strong><p>${esc(g.escalation)}</p><button type="button" class="help-message" data-help-action="message">Message with these notes</button></div>`:''}</div></div>
      <div class="help-share-result"><button type="button" class="help-text-button" data-help-action="share-result">${state.resolved?'Share that it was fixed':'Share that this guide helped'}</button><small>Optional. If signed in, only the general topic and result go into the public bubbles.</small><p data-help-share-status role="status"></p></div>
      <p class="help-boundary">This guide uses reviewed steps and the details you provide. It does not inspect or change your device. Sources reviewed ${HELP_REVIEWED}; vendor pages determine current downloads and compatibility.</p>
    </section>`;
  }
  // Blurring a detail can rerender between pointerdown and click. Keep the
  // header and contact buttons mounted so the first press still lands.
  container.innerHTML=`<section class="inta-help" aria-label="INTA guided troubleshooting">
      <header class="help-header"><div class="help-companion-face" aria-hidden="true" hidden></div><div class="help-heading-copy"><p class="help-kicker">YOUR FRIENDLY COMPUTER GUIDE</p><h2>Let’s work it out.</h2><p class="help-companion-name" hidden></p></div><button type="button" class="help-close" data-help-action="close" aria-label="Close guided help" title="Return to the site; this guide stays here until you start another problem">×</button></header>
      ${contact()}
      <div class="help-body"></div><footer class="help-footer"><a href="tel:+17206219202" title="Open your calling app for INTA Computer Services">Call 720-621-9202</a><span>Request a time; INTA confirms it personally.</span></footer></section>`;
  const body=q(container,'.help-body');
  function render({focus=null}={}){
    if(destroyed)return;
    const focused=container.contains(document.activeElement)?document.activeElement:null;
    const savedFocus=focused?.dataset.choiceFor||focused?.getAttribute('name');
    const selection=focused?.selectionStart;
    body.innerHTML=`<form class="help-issue-form"><label for="help-issue">What’s giving you trouble?</label><div class="help-issue-input"><textarea id="help-issue" name="helpIssue" rows="2" maxlength="1200" placeholder="My Brother HL-L2350DW says offline on Windows 11…">${esc(draftIssue)}</textarea><button type="submit" class="help-message" title="Match the details you typed to a reviewed troubleshooting guide">Find my next step</button></div><p>Describe the symptom in your own words. Leave out passwords and recovery codes.</p><aside class="issue-tip help-issue-tip" aria-label="Suggested next step" role="status" hidden></aside></form>
      <div class="help-topics" aria-label="Choose a help topic">${HELP_CATEGORIES.map(category=>`<button type="button" data-help-category="${category.id}"${started&&category.id===state.context.category?' aria-pressed="true"':' aria-pressed="false"'}>${esc(category.label)}</button>`).join('')}</div>
      <p class="help-notice" role="status"${notice?'':' hidden'}>${esc(notice)}</p>
      ${started?guideHTML():`<div class="help-welcome"><div class="help-welcome-glyph" aria-hidden="true">?</div><div><h3>No technical vocabulary needed.</h3><p>Tell me what you see, or choose a topic. I’ll give you a manageable next step, the official links and a way to bring INTA in whenever you need.</p><p class="help-boundary">Your description stays in this tab until you choose to include it in a service request.</p></div></div>`}`;
    enhanceChoice(q(container,'[name=helpOS]'),markedOptions(HELP_OS,DEVICE_MARKS),{label:'Device with the problem'});
    enhanceChoice(q(container,'[name=helpBrowser]'),markedOptions(HELP_BROWSERS,BROWSER_MARKS),{label:'Browser'});
    const videoHelp=state.context.category==='camera';
    enhanceChoice(q(container,'[name=helpApp]'),APP_CHOICES,{
      label:videoHelp?'Video call app or site':'App name',
      placeholder:videoHelp?'For example: Teams or Zoom':'Search apps or enter another name',
      allowCustom:true,
    });
    const showTip=mountInlineGuidance(q(container,'.help-issue-tip'),{read:()=>({
      issue:q(container,'[name=helpIssue]')?.value??draftIssue,os:q(container,'[name=helpOS]')?.value,app:q(container,'[name=helpApp]')?.value,browser:q(container,'[name=helpBrowser]')?.value
    })});
    refreshTip=(active=!!container.closest('dialog')?.open)=>showTip(active);
    refreshTip();
    renderCompanion();
    if(focus==='step')q(container,'.help-current')?.focus({preventScroll:true});
    else if(focus==='issue')q(container,'[name=helpIssue]')?.focus({preventScroll:true});
    else if(savedFocus){const field=[...container.querySelectorAll('[name],[data-choice-for]')].find(el=>!el.hidden&&(el.name===savedFocus||el.dataset.choiceFor===savedFocus));field?.focus({preventScroll:true});if(typeof selection==='number'&&typeof field?.setSelectionRange==='function'){try{field.setSelectionRange(selection,selection);}catch{}}}
  }
  function updateDetails(){
    const patch={};
    for(const el of container.querySelectorAll('[data-help-detail]'))patch[el.dataset.helpDetail]=el.value;
    state=updateHelpState(state,patch);
  }
  function onSubmit(event){
    if(!event.target.matches('.help-issue-form'))return;event.preventDefault();
    const issue=q(container,'[name=helpIssue]').value.trim();
    if(!issue){notice='Tell me a little about the problem, or choose a topic below.';render({focus:'issue'});return;}
    const inferred=normalizeHelpContext({issue});
    // A fresh free-text issue starts a new case; never keep old printer/step details.
    state=createHelpState(inferred);draftIssue=state.context.issue;started=true;notice='';render();speak(state.guide.title);
    q(container,'.help-guidance')?.scrollIntoView({block:'start',behavior:'instant'});
  }
  function onChange(event){if(!event.target.matches('[data-help-detail]'))return;updateDetails();notice='The steps now match your details.';render();}
  async function onClick(event){
    const button=event.target.closest('button');if(!button||!container.contains(button))return;
    if(button.dataset.helpCategory){const issue=q(container,'[name=helpIssue]')?.value??draftIssue;state=updateHelpState(state,{category:button.dataset.helpCategory,issue});draftIssue=state.context.issue;started=true;notice='';render();speak(state.guide.title);return;}
    if(button.dataset.helpStep!==undefined){updateDetails();const index=Number(button.dataset.helpStep);if(Number.isInteger(index)&&index>=0&&index<state.guide.steps.length){state.index=index;notice='';render({focus:'step'});}return;}
    if(button.dataset.helpOutcome){updateDetails();state=recordHelpOutcome(state,button.dataset.helpOutcome);notice=button.dataset.helpOutcome==='skip'?'That check is marked not tried. INTA can help with it.':button.dataset.helpOutcome==='solved'?'You reported that the issue is resolved.':'Your result is recorded for the message to INTA.';render({focus:'step'});if(button.dataset.helpOutcome==='solved'&&state.resolved)onResolved(q(container,'.help-success'));speak(state.resolved?'Glad that helped. I’m here if you need another hand.':state.guide.steps[state.index].title);return;}
    const action=button.dataset.helpAction;
    if(action==='share-result'){
      const status=q(container,'[data-help-share-status]');
      button.disabled=true;status.textContent='Sharing…';
      try{status.textContent=await onShare(state.resolved?'fixed':'helped',state.context.category);}
      catch{status.textContent='Could not share right now. Your guide is unchanged.';}
      finally{button.disabled=false;}
    }else if(action==='copy-setting'){
      const address=state.guide.steps[state.index]?.settingsAddress;
      if(!address)return;
      const field=q(container,'#help-settings-address'),status=q(container,'.help-copy-status');
      button.disabled=true;
      try{await navigator.clipboard.writeText(address);if(status){status.textContent='Copied. Paste it into the affected browser’s address bar.';status.hidden=false;}}
      catch{field?.focus();field?.select();if(status){status.textContent='The address is selected. Use your device’s Copy command, then paste it into the affected browser’s address bar.';status.hidden=false;}}
      finally{button.disabled=false;}
    }
    else if(action==='message'||action==='schedule'){updateDetails();onRequest(currentRequest(action));}
    else if(action==='close'){updateDetails();onClose();}
    else if(action==='reset'){state=createHelpState();draftIssue='';started=false;notice='';lastSpoken='';render({focus:'issue'});}
    else if(action==='not-resolved'){state.resolved=false;for(const outcome of Object.values(state.outcomes))if(outcome.outcome==='solved')outcome.outcome='still';notice='We’ll keep your earlier checks and record that the issue returned.';render({focus:'step'});}
  }
  function onInput(event){if(event.target.name==='helpIssue')draftIssue=event.target.value.slice(0,1200);if(event.target.name==='helpIssue'||event.target.dataset.choiceFor==='helpApp')refreshTip();}
  container.addEventListener('submit',onSubmit);container.addEventListener('click',onClick);container.addEventListener('change',onChange);container.addEventListener('input',onInput);render();
  return {
    open(input){
      if(destroyed)return;
      if(input!==undefined&&input!==null){state=createHelpState(input);draftIssue=state.context.issue;started=!!(state.context.issue||state.context.part||(typeof input==='object'&&input.category));notice='';lastSpoken='';}
      render({focus:started?null:'issue'});if(started)speak(state.guide.title);
    },
    setSettings(next={}){preferences={...preferences,...next};},
    setCompanion({name='',element=null}={}){
      if(destroyed)return;
      companionName=typeof name==='string'?name.trim().slice(0,80):'';companionSnapshot=null;
      const sprite=element?.matches?.('.companion-sprite')?element:element?.querySelector?.('.companion-sprite');
      if(sprite){
        const width=Number.parseFloat(sprite.style.width),height=Number.parseFloat(sprite.style.height);
        if(width>0&&height>0&&width<=2048&&height<=2048){
          const copy=sprite.cloneNode(true),scale=Math.min(64/width,64/height);
          for(const node of [copy,...copy.querySelectorAll('*')]){node.removeAttribute('id');node.removeAttribute('tabindex');for(const attr of [...node.attributes])if(attr.name.toLowerCase().startsWith('on'))node.removeAttribute(attr.name);}
          copy.style.width=`${width}px`;copy.style.height=`${height}px`;copy.style.transform=`scale(${scale})`;copy.style.transformOrigin='top left';copy.style.left=`${(64-width*scale)/2}px`;copy.style.top=`${(64-height*scale)/2}px`;copy.style.translate='none';copy.style.animation='none';copy.style.transition='none';copy.setAttribute('aria-hidden','true');
          companionSnapshot=copy;
        }
      }
      renderCompanion();
    },
    refreshTip(active){refreshTip(active);},
    getContext(){return currentRequest('message');},
    destroy(){destroyed=true;companionSnapshot=null;container.removeEventListener('submit',onSubmit);container.removeEventListener('click',onClick);container.removeEventListener('change',onChange);container.removeEventListener('input',onInput);container.replaceChildren();},
  };
}

import {mountDeskKeyboard} from './desk-input-keyboard.mjs';
import {mountDeskMouse} from './desk-input-mouse.mjs';

const PROBLEMS=Object.freeze({
  normal:['Normal input','I would like help testing my keyboard or mouse.'],
  missing:['The E key does not register','The E key on my keyboard sometimes does not register when I type.'],
  repeat:['A key repeats','A single key press on my keyboard produces repeated characters.'],
  swap:['Left and right buttons swapped','My left mouse button opens the right-click menu, and the right button selects items.'],
  click:['Left click does not register','My pointer moves, but the left mouse button does not select items.'],
  wheel:['Scrolling goes the opposite way','My mouse wheel scrolls in the opposite direction to what I expect.'],
  drag:['Dragging drops items early','My mouse sometimes lets go of an item before I release the button.'],
});
const TIPS=Object.freeze({
  normal:'Try the same action slowly in another app to see whether it is system-wide or isolated.',
  missing:'Try typing the same key in Notepad and another app. Note whether it fails everywhere.',
  repeat:'Tap once rather than holding. If it still repeats, compare another keyboard if you have one.',
  swap:'In your real mouse settings, compare the selected primary button with the one you expect.',
  click:'Compare clicks in two apps. For a wireless mouse, also check power or its receiver.',
  wheel:'Check whether all apps scroll backward, or just one app or browser.',
  drag:'Test holding the button down while moving slowly, then compare with another mouse if handy.',
});
const PROFILE_KEY='inta.customer.input-style.v1';
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
// Chromium may discard a textarea's DOM selection after a click on a virtual
// control, so retain the virtual caret without stealing focus or opening an IME.
const practiceSelections=new WeakMap(), trackedFields=new WeakSet();
const forgetSelection=({currentTarget})=>practiceSelections.delete(currentTarget);
function rememberSelection(field,start,end,direction='none'){
  field.setSelectionRange(start,end,direction);
  practiceSelections.set(field,{value:field.value,start,end,direction});
}

function previous(text,i){return i>1&&/[\uDC00-\uDFFF]/u.test(text[i-1])&&/[\uD800-\uDBFF]/u.test(text[i-2])?i-2:Math.max(0,i-1);}
function next(text,i){return i<text.length?i+(text.codePointAt(i)>0xffff?2:1):i;}

// This edits only the selected practice field, never the focused document or OS.
export function editPracticeField(field,{key,ctrlKey=false,metaKey=false,altKey=false,shiftKey=false,repeat=false},scenario='normal'){
  if(!field||field.readOnly||field.disabled||typeof key!=='string'||altKey)return false;
  if(!trackedFields.has(field)){
    field.addEventListener('focus',forgetSelection);
    trackedFields.add(field);
  }
  const {value}=field;
  const prior=practiceSelections.get(field);
  const usePrior=field.ownerDocument.activeElement!==field&&prior?.value===value;
  let a=usePrior?prior.start:field.selectionStart,b=usePrior?prior.end:field.selectionEnd;
  if(a==null||b==null)return false;
  if(ctrlKey||metaKey){
    if(key.toLowerCase()!=='a')return false;
    rememberSelection(field,0,value.length);
    return true;
  }
  if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(key)){
    const backward=(usePrior?prior.direction:field.selectionDirection)==='backward', anchor=backward?b:a, caret=backward?a:b;
    let p=caret;
    const start=caret===0?0:value.lastIndexOf('\n',caret-1)+1;
    const end=value.indexOf('\n',caret);
    if(key==='Home')p=start;
    else if(key==='End')p=end<0?value.length:end;
    else if(key==='PageUp')p=0;
    else if(key==='PageDown')p=value.length;
    else if(key==='ArrowLeft')p=!shiftKey&&a!==b?a:previous(value,caret);
    else if(key==='ArrowRight')p=!shiftKey&&a!==b?b:next(value,caret);
    else if(key==='ArrowUp'&&start>0){const prev=value.lastIndexOf('\n',start-2)+1;p=Math.min(start-1,prev+caret-start);}
    else if(key==='ArrowDown'&&end>=0){const after=value.indexOf('\n',end+1);p=Math.min(after<0?value.length:after,end+1+caret-start);}
    if(shiftKey)rememberSelection(field,Math.min(anchor,p),Math.max(anchor,p),p<anchor?'backward':'forward');
    else rememberSelection(field,p,p);
    return true;
  }
  let edit;
  if(key==='Backspace'){if(a===b)a=previous(value,a);edit='';}
  else if(key==='Delete'){if(a===b)b=next(value,b);edit='';}
  else if(key==='Enter'&&field.tagName!=='INPUT')edit='\n';
  else if(key==='Tab'&&field.tagName!=='INPUT')edit='\t';
  else if(Array.from(key).length===1&&!/[\x00-\x1f\x7f]/u.test(key))edit=key;
  else return false;
  if(scenario==='missing'&&edit.toLowerCase()==='e')return false;
  if(scenario==='repeat'&&!repeat&&edit&&!/\s/u.test(edit))edit=edit.repeat(3);
  const room=(field.maxLength>0?field.maxLength:2000)-(value.length-(b-a));
  if(edit.length>Math.max(0,room))return false;
  field.setRangeText(edit,a,b,'end');
  rememberSelection(field,a+edit.length,a+edit.length);
  field.dispatchEvent(new field.ownerDocument.defaultView.Event('input',{bubbles:true}));
  return true;
}

export function mountInputLab(root,{hardwareHost=root,screenInput=null,openNotepad=()=>null,findNotepad=()=>null,onHelp=()=>{},onRequest=()=>{},onClose=()=>{}}={}){
  const abort=new AbortController();
  const store=root.ownerDocument.defaultView;
  const readStyle=()=>{try{return JSON.parse(store.localStorage.getItem(PROFILE_KEY))||{};}catch{return {};}};
  function keepStyle(key,value){
    if(!['classic','gaming'].includes(value))return;
    try{store.localStorage.setItem(PROFILE_KEY,JSON.stringify({...readStyle(),[key]:value}));}catch{/* session only */}
  }
  const on=(el,name,fn,options={})=>el.addEventListener(name,fn,{...options,signal:abort.signal});
  root.innerHTML=`<header class="desk-input-head"><div><p class="eyebrow">INPUT PRACTICE · LOCAL ONLY</p><h2>Input practice</h2><p>While practice is open, the desk hardware controls these exercises.</p></div><button type="button" data-input-close>Back to computer</button><label>Show a problem<select data-input-problem>${Object.entries(PROBLEMS).map(([id,[title]])=>`<option value="${id}">${title}</option>`).join('')}</select></label></header><p class="desk-input-tip" data-input-tip></p>
  <div class="desk-input-display"><section class="desk-input-text"><div class="desk-input-label"><strong>Typing practice</strong><button type="button" data-input-target>Type into Notepad instead</button></div><textarea data-input-field rows="4" maxlength="2000" aria-label="Practice typing" spellcheck="false" autocomplete="off" placeholder="Type something harmless here…"></textarea><textarea class="desk-input-note-preview" data-input-note-preview rows="4" readonly aria-label="Virtual Notepad preview" hidden></textarea><small data-input-destination>Keys go to this practice box. Keep passwords and personal details out.</small></section>
  <section class="desk-input-pointer"><div class="desk-input-label"><strong>Pointer practice</strong><span>Slide · click · drag · scroll</span></div><div class="desk-input-pad" data-input-pad aria-label="Mouse practice screen"><button type="button" data-input-card aria-pressed="false"><span aria-hidden="true">▤</span> Sample file</button><button type="button" data-input-open>Open virtual Notepad</button><span class="desk-input-cursor" data-input-cursor aria-hidden="true"></span><div class="desk-input-menu" data-input-menu hidden><button type="button" data-input-context>File properties</button><button type="button" data-input-close-menu>Close menu</button></div></div><div class="desk-input-scroll" data-input-scroll tabindex="0" aria-label="Practice scroll strip"><span>Top of page</span><span>One smooth wheel step</span><span>Another step down</span><span>Bottom of page</span></div></section></div>
  <div class="desk-input-footer"><p role="status" data-input-status>Ready. Try a key or move the mouse.</p><div><button type="button" data-input-reset>Reset practice</button><button type="button" data-input-help>Get input help</button><button type="button" data-input-request>Prepare a help request</button></div></div><p class="desk-input-privacy">Practice text and button presses aren’t included in help or requests. Only the example you choose is included when you ask for help.</p>`;
  const $=selector=>root.querySelector(selector);
  const hardware=root.ownerDocument.createElement('div');
  hardware.className='desk-input-hardware';
  hardware.innerHTML='<div data-input-keyboard></div><div data-input-mouse></div>';
  hardwareHost.append(hardware);
  const practicing=()=>!screenInput||!root.hidden;
  on($('[data-input-close]'),'click',onClose);
  const selector=$('[data-input-problem]'), buffer=$('[data-input-field]'), notePreview=$('[data-input-note-preview]'), target=$('[data-input-target]'), status=$('[data-input-status]');
  const pad=$('[data-input-pad]'),cursor=$('[data-input-cursor]'),card=$('[data-input-card]'),menu=$('[data-input-menu]'),scroll=$('[data-input-scroll]');
  let useNotepad=false, targetField=null, autoScroll=false, x=.48,y=.58, cardX=.09,cardY=.30, dragOrigin=null, dragMoved=false;
  const announce=text=>{if(status.textContent!==text)status.textContent=text;};
  const position=()=>{
    cursor.style.left=`${100*x}%`;cursor.style.top=`${100*y}%`;
    card.style.left=`${100*cardX}%`;card.style.top=`${100*cardY}%`;
  };
  function destination(){
    const field=useNotepad?findNotepad():buffer;
    if(field)return field;
    setDestination(false);
    return buffer;
  }
  const syncNote=()=>{if(targetField&&notePreview.value!==targetField.value)notePreview.value=targetField.value;};
  function setDestination(enabled){
    targetField?.removeEventListener('input',syncNote);
    targetField=enabled?findNotepad():null;
    useNotepad=Boolean(targetField);
    if(targetField){targetField.addEventListener('input',syncNote,{signal:abort.signal});syncNote();}
    else notePreview.value='';
    notePreview.hidden=!useNotepad;
    buffer.hidden=useNotepad;
    target.textContent=useNotepad?'Use the practice typing box':'Type into Notepad instead';
    $('[data-input-destination]').textContent=useNotepad?'This reflects virtual Notepad below. It is not saved unless you choose Save note.':'Keys go to this practice box. Keep passwords and personal details out.';
  }
  on(target,'click',()=>{
    if(useNotepad){setDestination(false);return;}
    if(openNotepad()){setDestination(true);announce('Virtual Notepad is the active typing target.');}
    else announce('The virtual computer is still opening. Try again in a moment.');
  });
  const point=()=>{const r=pad.getBoundingClientRect();return {x:r.left+x*r.width,y:r.top+y*r.height};};
  const hit=()=>{
    const p=point(), controls=menu.hidden?[card,$('[data-input-open]')]:[$('[data-input-context]'),$('[data-input-close-menu]'),card,$('[data-input-open]')];
    for(const el of controls){const r=el.getBoundingClientRect();if(p.x>=r.left&&p.x<=r.right&&p.y>=r.top&&p.y<=r.bottom)return el;}
    return null;
  };
  const showProperties=()=>{menu.hidden=true;announce('Sample file properties: demonstration only.');};
  const setSelected=selected=>card.setAttribute('aria-pressed',String(selected));
  function cancelDrag({notify=true}={}){
    if(!dragOrigin)return;
    ({x:cardX,y:cardY}=dragOrigin);
    setSelected(dragOrigin.selected);
    dragOrigin=null;
    if(dragMoved&&notify)announce('Drag interrupted. The sample file returned to its starting spot.');
    dragMoved=false;
    position();
  }
  function move({dx,dy}){
    if(!Number.isFinite(dx)||!Number.isFinite(dy))return;
    if(!dx&&!dy)return;
    if(autoScroll){scroll.scrollTop+=clamp(dy*2,-120,120);return;}
    x=clamp(x+dx/Math.max(pad.clientWidth,1)*1.4,.015,.98);
    y=clamp(y+dy/Math.max(pad.clientHeight,1)*1.4,.025,.96);
    if(dragOrigin){
      cardX=clamp(x-.09,.015,.66);cardY=clamp(y-.1,.025,.66);dragMoved=true;
      if(selector.value==='drag'){dragOrigin=null;announce('The sample file dropped before the button was released.');}
      else announce('Dragging the sample file.');
    }
    position();
  }
  function button(event){
    const {phase}=event;let {button:name}=event;
    if(phase==='cancel'){
      if(dragOrigin?.button===name)cancelDrag();
      return;
    }
    if(selector.value==='swap')name=name==='left'?'right':name==='right'?'left':name;
    if(selector.value==='click'&&name==='left'){
      if(phase==='click')announce('Left click did not register in this example.');
      return;
    }
    if(phase==='down'&&name==='left'){
      dragMoved=false;
      if(hit()===card){dragOrigin={x:cardX,y:cardY,selected:card.getAttribute('aria-pressed')==='true',button:event.button};setSelected(true);}
    }else if(phase==='up'&&name==='left'){
      if(dragOrigin&&dragMoved)announce('Sample file dropped in the practice screen.');
      dragOrigin=null;
    }else if(phase==='click'){
      if(name==='right'){menu.hidden=!menu.hidden;announce(menu.hidden?'Context menu closed.':'Right-click opened the practice context menu.');}
      else if(name==='middle'){
        autoScroll=!autoScroll;pad.classList.toggle('is-auto-scrolling',autoScroll);
        announce(autoScroll?'Middle click enabled auto-scroll. Move the mouse up or down.':'Middle click turned auto-scroll off.');
      }
      else if(name==='left'&&!dragMoved){
        const item=hit();menu.hidden=true;
        if(item===$('[data-input-context]')){showProperties();return;}
        if(item===$('[data-input-close-menu]')){announce('Context menu closed.');return;}
        setSelected(item===card);
        if(item===$('[data-input-open]')){openNotepad();announce('Virtual Notepad opened.');}
        else announce(item===card?'Sample file selected.':'Left click landed on the practice desktop.');
      }
    }
  }
  function wheel({dy}){
    if(!Number.isFinite(dy)||!dy)return;
    const direction=selector.value==='wheel'?-1:1;
    scroll.scrollTop+=clamp(dy,-160,160)*direction;
    announce(direction<0?'The scroll direction is reversed in this example.':'Wheel scrolled the practice strip.');
  }
  const keyboard=mountDeskKeyboard(hardware.querySelector('[data-input-keyboard]'),{onProfile:value=>keepStyle('keyboard',value),onKey:event=>{
    if(!practicing()){screenInput.key(event,editPracticeField);return;}
    const changed=editPracticeField(destination(),event,selector.value);
    if(changed)announce(useNotepad?'Key applied to virtual Notepad.':'Key applied to the practice box.');
    else if(selector.value==='missing'&&event.key?.toLowerCase()==='e')announce('E did not register in this example.');
    else if(event.ctrlKey||event.altKey||event.metaKey)announce('System shortcuts stay inside your own device.');
  }});
  const mouse=mountDeskMouse(hardware.querySelector('[data-input-mouse]'),{
    onMove:event=>practicing()?move(event):screenInput.move(event),
    onButton:event=>practicing()?button(event):screenInput.button(event),
    onWheel:event=>practicing()?wheel(event):screenInput.wheel(event),
    onProfile:value=>keepStyle('mouse',value)
  });
  const savedStyle=readStyle();
  if(savedStyle.keyboard==='gaming')keyboard.setProfile('gaming',{notify:false});
  if(savedStyle.mouse==='gaming')mouse.setProfile('gaming');
  const updateTip=()=>{$('[data-input-tip]').textContent=TIPS[selector.value]||TIPS.normal;};
  on(card,'click',()=>{setSelected(card.getAttribute('aria-pressed')!=='true');announce('Sample file selection changed.');});
  on($('[data-input-open]'),'click',()=>{openNotepad();announce('Virtual Notepad opened.');});
  on($('[data-input-context]'),'click',showProperties);
  on($('[data-input-close-menu]'),'click',()=>{menu.hidden=true;card.focus();});
  on(pad,'contextmenu',event=>{event.preventDefault();menu.hidden=false;announce('Practice context menu opened.');});
  on(selector,'change',()=>{cancelDrag({notify:false});dragMoved=false;autoScroll=false;pad.classList.remove('is-auto-scrolling');menu.hidden=true;updateTip();announce(PROBLEMS[selector.value][0]+' selected.');});
  const context=()=>({topic:'hardware',message:PROBLEMS[selector.value][1], ...(selector.value!=='normal'?{summary:PROBLEMS[selector.value][1]+' This is the input problem I chose to demonstrate in INTA’s virtual computer.'}:{})});
  on($('[data-input-help]'),'click',()=>onHelp(context()));
  on($('[data-input-request]'),'click',()=>onRequest(context()));
  on($('[data-input-reset]'),'click',()=>{
    x=.48;y=.58;cardX=.09;cardY=.30;buffer.value='';practiceSelections.delete(buffer);selector.value='normal';menu.hidden=true;
    dragOrigin=null;dragMoved=false;autoScroll=false;pad.classList.remove('is-auto-scrolling');scroll.scrollTop=0;keyboard.reset();mouse?.reset?.();setSelected(false);setDestination(false);position();updateTip();announce('Practice reset. Virtual Notepad and real device settings were not changed.');
  });
  position();updateTip();
  return {setPracticeMode(isPracticing){
    keyboard.release();mouse.release();
    hardwareHost.dataset.deskMode=isPracticing?'practice':'computer';
    cancelDrag({notify:false});autoScroll=false;menu.hidden=true;pad.classList.remove('is-auto-scrolling');
    screenInput?.release();
  },destroy(){abort.abort();keyboard?.destroy?.();mouse?.destroy?.();hardware.remove();root.replaceChildren();}};
}

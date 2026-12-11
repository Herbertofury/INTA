import {buildHelpGuide, normalizeHelpContext, safeHelpURL, SOURCES} from './help-data.mjs';

export const DEVICE_MARKS=Object.freeze({
  windows11:['⊞','Windows'],windows10:['⊞','Windows'],macos:['⌘','Mac'],chromeos:['◉','ChromeOS'],
  linux:['🐧','Linux'],android:['♟','Android'],ios:['▯','Apple mobile'],mobile:['▯','Mobile'],other:['…','Other'],unknown:['?','Not selected'],
});
export const BROWSER_MARKS=Object.freeze({
  chrome:['◉','Chrome'],edge:['e','Edge'],firefox:['🦊','Firefox'],safari:['⎈','Safari'],brave:['◆','Brave'],opera:['O','Opera'],vivaldi:['V','Vivaldi'],unknown:['?','Not selected'],other:['…','Other'],
});
export const APP_CHOICES=Object.freeze([
  ['Microsoft Outlook','O','Email','outlook office microsoft mail'],['Gmail','M','Email','google mail'],['Apple Mail','✉','Email','mac mail iphone icloud'],['Mozilla Thunderbird','✉','Email','mozilla thunderbird mail'],
  ['Microsoft Word','W','Documents','office 365 doc docx'],['Microsoft Excel','X','Spreadsheets','office 365 sheet xlsx'],['Microsoft PowerPoint','P','Presentations','office 365 ppt pptx'],['Google Docs','▤','Documents','google drive sheet workspace'],['Adobe Acrobat Reader','A','PDF','adobe pdf reader'],
  ['Microsoft Teams','T','Meetings','office 365 chat video'],['Zoom','Z','Meetings','video calls'],['Discord','D','Chat','voice chat'],['Slack','S','Chat','work chat'],
  ['Google Chrome','◉','Browser','google chromium'],['Microsoft Edge','e','Browser','microsoft chromium'],['Mozilla Firefox','🦊','Browser','mozilla'],['Safari','⎈','Browser','apple'],['Opera GX','O','Browser','opera gaming'],['Brave','◆','Browser','brave chromium'],
  ['OneDrive','☁','Files and backup','microsoft synced files'],['Google Drive','▲','Files and backup','google cloud files'],['Dropbox','◆','Files and backup','dropbox cloud files'],
  ['Windows Security','◈','Security','microsoft defender antivirus'],['Malwarebytes','M','Security','antivirus'],['HP Smart','hp','Printing','hewlett packard hp printer'],['Brother iPrint&Scan','B','Printing','brother scan printer'],['Epson Smart Panel','E','Printing','epson scanner printer'],['Canon PRINT','C','Printing','canon scanner printer'],
  ['Steam','◉','Games','valve steam'],['Xbox app','X','Games','windows game pass xbox'],
  ['QuickBooks','Q','Business','intuit accounting'],['AnyDesk','⬙','Remote support','anydesk remote desktop'],['TeamViewer','↔','Remote support','remote desktop'],
].map(([label,mark,detail,aliases])=>Object.freeze({id:label,label,mark,detail,aliases})));

export function markedOptions(items,marks={}) {
  return items.map(item=>({...item,mark:marks[item.id]?.[0]||item.symbol||'•',detail:marks[item.id]?.[1]||''}));
}
const tidy = value => String(value??'').replace(/[\u0000-\u001f\u007f]/gu,'').trim().slice(0,100);
const wordMatch=(needle,hay)=>needle.toLocaleLowerCase().trim().split(/\s+/u).filter(Boolean).every(part=>hay.toLocaleLowerCase().includes(part));
export function filterChoices(items, query) {
  return items.filter(item=>wordMatch(query,[item.label,item.detail,item.aliases].filter(Boolean).join(' ')));
}
function guideTool(g, category, c) {
  const exact = g.tools[0];
  if (category==='popup' && !['downloaded','remote'].includes(c.popup)) {
    const refs={chrome:c.os==='android'?'chromeAndroid':'chromeNotifications',edge:'edgeNotifications',firefox:c.os==='android'?'firefoxAndroid':'firefoxNotifications',safari:c.os==='ios'?'iphoneNotifications':'safariNotifications',brave:'braveNotifications',opera:c.os==='android'?'operaAndroid':'operaNotifications',vivaldi:'vivaldiNotifications'};
    return refs[c.browser] ? SOURCES[refs[c.browser]] : null;
  }
  if(category==='power'||category==='storage')return null;
  const link=exact || g.sources[0];
  return link?.url ? link : null;
}
export function prepareInlineGuidance({issue='',os,app='',browser}={}) {
  const typed=String(issue).trim();
  if(typed.length<5)return null;
  const c=normalizeHelpContext({issue:typed,os:os==='unknown'?undefined:os,app,browser:browser==='unknown'?undefined:browser}),g=buildHelpGuide(c);
  if (g.category==='other') return {key:'other',title:'Start with one example.',hint:'Tell us what you tried, what happened instead, and which device or app was involved.',service:g.service,tool:null};
  const stopPower=g.steps[0].id==='power-damage';
  const preservation=g.category==='storage';
  const fix=stopPower||preservation||(['popup','malware'].includes(g.category)&&c.popup==='remote') ? g.steps[0].instructions[0] : g.firstActions[0];
  const tool=guideTool(g,g.category,c);
  const verified=tool&&safeHelpURL(tool.url);
  const response={key:[g.category,c.os,c.browser,g.steps[0].id,verified||''].join(':'),title:g.title,hint:fix,service:g.service,tool:verified?{label:tool.label,url:verified}:null};
  return response;
}
export function mountInlineGuidance(node,{read,onOpen,relay=true}={}) {
  let token=null;
  const host=node.ownerDocument;
  function show(active=true) {
    const model=active?prepareInlineGuidance(read()):null;
    const next=model?.key||'';
    if(token===next)return;
    token=next;
    node.hidden=!model;
    node.replaceChildren();
    if(model) {
      const title=host.createElement('strong');title.textContent=model.title;
      const text=host.createElement('p');text.textContent=model.hint;
      node.append(title,text);
      const linkset=host.createElement('div');linkset.className='issue-tip-links';
      if(model.tool){const a=host.createElement('a');a.href=model.tool.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=model.tool.label;linkset.append(a);}
      if(onOpen){const btn=host.createElement('button');btn.type='button';btn.className='inline-link';btn.textContent='See all steps';btn.onclick=()=>onOpen(read());linkset.append(btn);}
      if(linkset.childNodes.length)node.append(linkset);
    }
    if(relay)host.dispatchEvent(new CustomEvent('inta:issue-guidance',{ detail:model?{key:model.key,title:model.title,hint:model.hint,tool:model.tool,active:true,dialog:node.closest('dialog')}:{key:'',title:'',hint:'',active:false,dialog:node.closest('dialog')} }));
  }
  return show;
}

let sequence=0;
export function enhanceChoice(native,items,{label,placeholder='Type to search',allowCustom=false,onCancel=()=>{}}={}) {
  if(!native)return null;
  const doc=native.ownerDocument;
  const group=doc.createElement('div');group.className='inta-picker';
  const field=doc.createElement('input');field.type='text';field.autocomplete='off';field.spellcheck=false;field.maxLength=100;
  field.setAttribute('role','combobox');field.setAttribute('aria-label',label);field.setAttribute('aria-autocomplete','list');field.setAttribute('aria-expanded','false');
  field.placeholder=placeholder;
  const originalId=native.id||`inta-choice-native-${++sequence}`;
  native.id=originalId;
  field.id=originalId+'-search';field.dataset.choiceFor=native.name;
  const body=doc.createElement('div');body.className='inta-picker-body';body.append(field);
  const mark=doc.createElement('span');mark.className='inta-picker-mark';mark.setAttribute('aria-hidden','true');body.prepend(mark);
  const toggle=doc.createElement('button');toggle.type='button';toggle.className='inta-picker-toggle';toggle.setAttribute('aria-label',`Show ${label.toLowerCase()} options`);toggle.tabIndex=-1;toggle.textContent='⌄';body.append(toggle);
  const list=doc.createElement('div');list.id=field.id+'-list';list.className='inta-picker-list';list.setAttribute('role','listbox');list.setAttribute('aria-label',label);list.hidden=true;field.setAttribute('aria-controls',list.id);
  group.append(body,list);native.after(group);
  native.hidden=true;
  Array.from(doc.querySelectorAll('label[for]')).filter(x=>x.htmlFor===originalId).forEach(x=>{x.htmlFor=field.id;});
  let open=false,index=-1,current=[],beforeSearch;
  const selected=()=>items.find(item=>item.id===native.value);
  const icons={
    windows11:'<path d="M3 3h8v8H3zm10 0h8v8h-8zm-10 10h8v8H3zm10 0h8v8h-8z" fill="currentColor" stroke="none"/>',
    macos:'<path d="M16 5c.3-2 1.6-3.2 3-3.7.1 1.9-1.2 3.6-3 3.7zM17 6c-2 0-3.2 1.1-5 1.1-1.9 0-3.1-1.1-5-1.1-4.3 0-5.4 5.6-3 10.2 1 2 2.2 4.7 4.2 4.7 1.6 0 2.3-.8 3.9-.8 1.5 0 2.3.8 3.8.8 2.1 0 3.6-3.2 4.6-5.7-3.8-1.8-3.7-6.3-.5-8.1A5 5 0 0 0 17 6z" fill="currentColor" stroke="none"/>',
    chromeos:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 9h8m-5.4 4.5-4.3 7.4m-.8-7.4-4-7"/>',
    android:'<path d="m8 6-2-3m10 3 2-3M3 15v-2a9 9 0 0 1 18 0v2z" fill="currentColor"/><path d="M8 11h.1m7.9 0h.1" stroke="var(--field)" stroke-width="2"/>',
    ios:'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M10 4h4m-3 15h2"/>',
  };
  function paintIcon(target,item){
    const path=icons[item?.id==='windows10'?'windows11':item?.id==='mobile'?'ios':item?.id];
    if(path)target.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+path+'</svg>';
    else target.textContent=item?.mark||(allowCustom?'▣':'?');
  }
  function paint(){
    const item=selected();
    field.value=item?.label??(allowCustom?native.value:'');
    paintIcon(mark,item);
  }
  function setFocus(n){
    index=n;
    current.forEach((r,i)=>r.el.classList.toggle('is-highlighted',i===index));
    if(current[index]) {field.setAttribute('aria-activedescendant',current[index].el.id);current[index].el.scrollIntoView({block:'nearest'});}
    else field.removeAttribute('aria-activedescendant');
  }
  function choose(value){
    native.value=value;close();paint();
    native.dispatchEvent(new Event('change',{bubbles:true}));
    if(field.isConnected)field.focus({preventScroll:true});
  }
  function render(q){
    list.replaceChildren();
    const searched=tidy(q);
    const matches=filterChoices(items,searched);
    const custom=allowCustom&&searched&&!items.some(x=>x.label.toLocaleLowerCase()===searched.toLocaleLowerCase());
    current=[...matches,...(custom?[{id:searched,label:`Use “${searched}”`,mark:'＋',detail:'Custom app name'}]:[])].map((item,i)=>{
      const el=doc.createElement('div');el.id=list.id+'-'+i;el.className='inta-picker-option';el.setAttribute('role','option');el.setAttribute('aria-selected',String(item.id===native.value));
      const icon=doc.createElement('span');icon.className='inta-picker-option-mark';icon.setAttribute('aria-hidden','true');paintIcon(icon,item);
      const caption=doc.createElement('span');caption.textContent=item.label;
      el.append(icon,caption);
      if(item.detail){const detail=doc.createElement('small');detail.textContent=item.detail;caption.append(detail);}
      el.addEventListener('mousedown',event=>event.preventDefault());
      el.addEventListener('click',()=>choose(item.id));list.append(el);return {value:item.id,el};
    });
    if(!current.length){const empty=doc.createElement('div');empty.className='inta-picker-empty';empty.textContent='No matches. Try another name.';list.append(empty);}
    index=-1;field.removeAttribute('aria-activedescendant');
  }
  function show(q='',previousValue=native.value){if(!open)beforeSearch=previousValue;open=true;list.hidden=false;field.setAttribute('aria-expanded','true');render(q);}
  function close(){open=false;list.hidden=true;field.setAttribute('aria-expanded','false');field.removeAttribute('aria-activedescendant');}
  field.addEventListener('focus',()=>field.select());
  field.addEventListener('click',()=>{if(!open)show();});
  field.addEventListener('input',()=>{const previousValue=native.value;if(allowCustom)native.value=tidy(field.value);show(field.value,previousValue);});
  field.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&open&&!event.isComposing){
      event.preventDefault();event.stopPropagation();
      // Typing previews custom app names; cancel returns to the pre-search value.
      const changed=allowCustom&&native.value!==beforeSearch;
      if(changed)native.value=beforeSearch;
      close();paint();
      if(changed)onCancel();
      return;
    }
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(!open)show();if(current.length)setFocus((index<0&&event.key==='ArrowUp'?current.length-1:(index+(event.key==='ArrowDown'?1:-1)+current.length)%current.length));return;}
    if(event.key==='Enter'&&open){event.preventDefault();event.stopPropagation();if(current[index])choose(current[index].value);else if(allowCustom&&tidy(field.value))choose(tidy(field.value));return;}
    if(event.key==='Tab'&&open){close();paint();}
  });
  field.addEventListener('blur',()=>{if(open){close();paint();}});
  toggle.addEventListener('mousedown',event=>event.preventDefault());
  toggle.addEventListener('click',()=>{field.focus({preventScroll:true});if(open){close();paint();}else show();});
  paint();
  return {field,sync:()=>{close();paint();}};
}

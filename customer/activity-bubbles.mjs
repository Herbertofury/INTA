// Original INTA implementation of the public floating, clickable activity-bubble pattern.
const events=Object.freeze({
  'account-created':{title:'My space is ready',message:'Your private INTA profile was created.',art:'account',tone:'welcome',action:'account'},
  'request-saved':{title:'Request saved',message:'Saved in My space. No appointment has been confirmed.',art:'request',tone:'record',action:'account'},
  'feedback-saved':{title:'Feedback saved',message:'Saved privately. Email INTA if you want the team to receive it.',art:'request',tone:'record',action:'account'},
  'feedback-draft':{title:'Feedback draft ready',message:'Send it from your email app to share it with INTA.',art:'request',tone:'record',action:'email'},
  'fix-reported':{title:'You marked this fixed',message:'Your troubleshooting result was recorded in this guide.',art:'repair',tone:'success',action:'guide'},
});
export function describeActivity(kind){
  return typeof kind==='string'&&Object.hasOwn(events,kind)?{kind,...events[kind]}:null;
}

/** A large dialog may leave a free side lane. Narrow dialogs use an inline launch bay. */
export function activityLane(viewport,panel){
  if(!panel||viewport.width<780)return null;
  const margin=8,gutter=146;
  const left=panel.left-viewport.left,right=viewport.left+viewport.width-panel.right;
  if(Math.max(left,right)<gutter+margin*2)return null;
  const lane=right>=left?panel.right+right/2:viewport.left+left/2;
  return {x:Math.round(lane),y:Math.round(viewport.top+viewport.height*.76)};
}

/** Session-local; no public feed, polling, or customer content. */
export function mountActivityBubbles(host,{onOpen=()=>{}}={}){
  const history=[], active=[],doc=host.ownerDocument;
  let enabled=true,serial=0;
  function remove(item){
    clearTimeout(item.timer);item.row.remove();
    const index=active.indexOf(item);if(index>=0)active.splice(index,1);
  }
  function clearVisual(){for(const item of [...active])remove(item);}
  function relayout(){
    if(!active.length)return;
    const win=doc.defaultView;if(!win)return;
    const visual=win.visualViewport,view={left:visual?.offsetLeft||0,top:visual?.offsetTop||0,width:visual?.width||win.innerWidth,height:visual?.height||win.innerHeight};
    const dialog=host.closest('dialog[open]');
    const lane=dialog?activityLane(view,dialog.getBoundingClientRect()):null;
    host.toggleAttribute('data-lane',Boolean(lane));
    if(lane){host.style.setProperty('--orb-x',lane.x+'px');host.style.setProperty('--orb-y',lane.y+'px');}
  }
  function show(kind){
    const model=describeActivity(kind);
    if(!model)return false;
    history.unshift(model);if(history.length>12)history.pop();
    if(!enabled)return true;
    const duplicate=active.find(orb=>orb.kind===kind);
    if(duplicate){
      if(duplicate.row.contains(doc.activeElement)||duplicate.row.matches(':hover'))return true;
      remove(duplicate);
    }
    const row=doc.createElement('div');row.className='activity-bubble';row.dataset.tone=model.tone;row.dataset.lane=String(serial++%3);
    const button=doc.createElement('button');button.type='button';button.className='activity-orb';button.setAttribute('aria-label',model.title);button.title=model.message;
    const art=doc.createElement('img');art.src='./assets/activity/'+model.art+'.svg';art.alt='';
    const gleam=doc.createElement('span');gleam.className='activity-sheen';gleam.setAttribute('aria-hidden','true');
    button.append(art,gleam);
    const text=doc.createElement('span');text.className='activity-caption';text.textContent=model.title;
    const pop=doc.createElement('span');pop.className='activity-pop';pop.setAttribute('aria-hidden','true');
    row.append(button,text,pop);host.append(row);
    const item={row,kind,timer:null};active.push(item);
    const expire=()=>{clearTimeout(item.timer);item.timer=setTimeout(()=>remove(item),10000);};
    const pause=()=>clearTimeout(item.timer);
    row.addEventListener('pointerenter',pause);
    row.addEventListener('pointerleave',()=>{if(!row.contains(doc.activeElement))expire();});
    row.addEventListener('focusin',pause);
    row.addEventListener('focusout',()=>{if(!row.matches(':hover'))expire();});
    button.addEventListener('click',()=>onOpen(model));
    if(active.length>3){const oldest=active.find(orb=>!orb.row.contains(doc.activeElement)&&!orb.row.matches(':hover'));if(oldest)remove(oldest);}
    expire();relayout();return true;
  }
  doc.defaultView?.addEventListener('resize',relayout,{passive:true});
  doc.defaultView?.visualViewport?.addEventListener('resize',relayout,{passive:true});
  return Object.freeze({show,relayout,clearVisual,list:()=>history.map(entry=>({...entry})),setEnabled(value){enabled=Boolean(value);if(!enabled)clearVisual();},clear(){history.length=0;clearVisual();}});
}

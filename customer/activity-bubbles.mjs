const events=Object.freeze({
  'account-created':{title:'My space is ready',message:'Your private INTA profile was created.',icon:'◉',tone:'welcome',action:'account'},
  'request-saved':{title:'Request saved',message:'Saved in My space. No appointment has been confirmed.',icon:'✓',tone:'record',action:'account'},
  'feedback-saved':{title:'Feedback saved',message:'Saved privately. Email INTA if you want the team to receive it.',icon:'▤',tone:'record',action:'account'},
  'feedback-draft':{title:'Feedback draft ready',message:'Send it from your email app to share it with INTA.',icon:'✉',tone:'record',action:null},
  'fix-reported':{title:'You marked this fixed',message:'Your troubleshooting result was recorded in this guide.',icon:'✓',tone:'success',action:'guide'},
});

export function describeActivity(kind){
  return Object.hasOwn(events,kind)?{kind,...events[kind]}:null;
}

/** Session-local; store only trusted event kinds, never names, notes or references. */
export function mountActivityBubbles(host){
  const history=[], active=[],doc=host.ownerDocument;
  let enabled=true;
  function show(kind){
    const model=describeActivity(kind);
    if(!model)return false;
    history.unshift(model);if(history.length>12)history.pop();
    if(!enabled)return true;
    const row=doc.createElement('div');row.className='activity-bubble';row.dataset.tone=model.tone;
    const orb=doc.createElement('span');orb.className='activity-orb';orb.setAttribute('aria-hidden','true');orb.textContent=model.icon;
    const text=doc.createElement('span');text.className='activity-caption';text.textContent=model.title;
    row.append(orb,text);host.append(row);
    const item={row,timer:setTimeout(()=>remove(item),5400)};
    active.push(item);
    if(active.length>3)remove(active[0]);
    return true;
  }
  function remove(item){
    clearTimeout(item.timer);item.row.remove();
    const index=active.indexOf(item);if(index>=0)active.splice(index,1);
  }
  return Object.freeze({show,list:()=>history.map(entry=>({...entry})),setEnabled(value){enabled=Boolean(value);if(!enabled)for(const item of [...active])remove(item);},clear(){history.length=0;for(const item of [...active])remove(item);}});
}

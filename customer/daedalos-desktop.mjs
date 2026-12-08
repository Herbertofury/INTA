import {desktopOrigin} from './desktop-origin.mjs';

/** Host the genuine desktop without sharing the customer site's origin or replacing its session. */
export function mountDaedalosDesktop(screen, {isAwake, motion, onActivity, onCapsule, onEscape, onSelect}) {
  const doc=screen.ownerDocument, win=doc.defaultView;
  const origin=desktopOrigin(doc.querySelector('meta[name="inta-desktop-origin"]')?.content,win.location.href);
  if(!origin)return null;

  const layer=doc.createElement('section');
  layer.className='ws-daedalos';
  layer.innerHTML='<p class="ws-daedalos-status" role="status">Starting daedalOS…</p><button type="button" data-ws-action="fullscreen-screen" class="ws-daedalos-expand" aria-label="Toggle desktop fullscreen">⛶</button>';
  screen.append(layer);
  const status=layer.querySelector('[role=status]');
  let frame, active=false, ready=false, busy=false, timeout, x=.51, y=.58;
  const send=(type,data={})=>frame?.contentWindow?.postMessage({type:`inta:desk:${type}`,...data},origin);
  const sync=()=>{if(ready)send('state',{active:active&&isAwake(),motion:motion()});};

  function start() {
    frame=doc.createElement('iframe');
    frame.title='daedalOS desktop';
    frame.allow='fullscreen; cross-origin-isolated';
    frame.referrerPolicy='origin';
    frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-pointer-lock allow-downloads allow-modals allow-forms allow-popups');
    frame.src=origin;
    layer.prepend(frame);
    timeout=win.setTimeout(()=>{
      status.textContent='daedalOS did not respond. Use Computer tools to try the practice desktop, or reload this page to retry.';
    },20000);
  }
  function select(value) {
    active=value;
    layer.hidden=!active;
    screen.toggleAttribute('data-ws-daedalos',active);
    for(const child of screen.children)if(child!==layer&&!child.matches('.ws-screensaver'))child.inert=active;
    if(active&&!frame)start();
    if(!active)busy=false;
    sync();onSelect(active);
  }
  function receive(event) {
    if(event.origin!==origin||event.source!==frame?.contentWindow||typeof event.data?.type!=='string')return;
    const {type,id}=event.data;
    if(type==='inta:desktop:ready'){
      win.clearTimeout(timeout);
      ready=true;status.hidden=true;layer.dataset.ready='true';sync();
      return;
    }
    if(!active||!ready||!isAwake())return;
    if(type==='inta:desktop:activity'){busy=event.data.busy===true;onActivity();}
    if(type==='inta:desktop:capsule'&&typeof id==='string')onCapsule(id);
    if(type==='inta:desktop:escape')onEscape();
  }
  win.addEventListener('message',receive);
  const input={
    key:({key,code,location,repeat,ctrlKey,altKey,metaKey,shiftKey})=>send('key',{key,code,location,repeat,ctrlKey,altKey,metaKey,shiftKey}),
    move:({dx,dy})=>{
      const width=frame.clientWidth||1,height=frame.clientHeight||1;
      x=Math.min(.995,Math.max(.005,x+dx*2.25/width));y=Math.min(.995,Math.max(.005,y+dy*2.25/height));
      send('move',{x,y});
    },
    button:({button,phase})=>send('button',{button,phase}),
    wheel:({dy})=>send('wheel',{dy}),
  };
  return {
    select,sync,isActive:()=>active,isBusy:()=>active&&busy,
    deskInput:()=>active&&ready?input:null,
    focus:()=>frame?.focus(),
    destroy(){win.clearTimeout(timeout);win.removeEventListener('message',receive);layer.remove();},
  };
}

/** INTA's own motion and artwork. The event feed supplies enums, never HTML or URLs. */
const topics = Object.freeze({general:'computer',printer:'printer',wifi:'Wi-Fi',email:'email',computer:'computer'});
const models = Object.freeze({
  account: {title:'A new INTA account was set up', tone:'welcome', action:'account'},
  request: {title:'A help request was saved', tone:'record', action:'schedule'},
  feedback: {title:'Website feedback was saved', tone:'feedback', action:'feedback'},
  fixed: {tone:'success', action:'guide'},
  helped: {tone:'helped', action:'guide'},
});
export function sharedActivityModel(item){
  if(!item||!Object.hasOwn(models,item.kind)||!Object.hasOwn(topics,item.topic))return null;
  const {kind,topic}=item, base=models[kind];
  if(base.title)return {...base,kind,topic};
  const label=topics[topic];
  return {...base,kind,topic,title:kind==='fixed'?'A '+label+' issue was reported fixed':'The '+(topic==='general'?'computer help':label)+' guide helped'};
}
export function chooseScatterPath(width,height,slot,random=Math.random){
  const phone=width<=640, diameter=phone?44:68, captions=Math.min(176,width-24);
  const low=captions/2+8,high=Math.max(low,width-low);
  const lane=[0,.6,1,.3][slot%4], jitter=(random()-.5)*.18;
  const center=Math.round(low+(high-low)*Math.max(0,Math.min(1,lane+jitter)));
  return {diameter,center,travel:Math.round(height*(.38+random()*.29)),duration:Math.round(8700+random()*2100),
    drift:(random()-.5)*Math.min(50,width/10),sway:7+random()*13};
}
export function scatterFrames(path,width){
  const inset=Math.min(width/2,Math.max(path.diameter/2,Math.min(176,width-24)/2)+8);
  return Array.from({length:17},(_,i)=>{
    const f=i/16,drift=path.drift*f+path.sway*Math.sin(f*11)*Math.sin(f*Math.PI);
    const x=Math.max(inset-path.center,Math.min(width-inset-path.center,drift));
    return {x,y:12-(path.start||0)-path.travel*(1-(1-f)**2.05),opacity:Math.min(1,f*16)};
  });
}
export function chooseClearScatterPath(width,height,slot,controls,random=Math.random,occupied=[]){
  if(controls.some(box=>box.left<=0&&box.right>=width&&box.top<=0&&box.bottom>=height))return null;
  const preferred=chooseScatterPath(width,height,slot,random);
  const low=Math.round(Math.min(176,width-24)/2+8),high=Math.max(low,width-low);
  const alternatives=Array.from({length:13},(_,i)=>Math.round(low+(high-low)*i/12));
  alternatives.sort((a,b)=>Math.abs(a-preferred.center)-Math.abs(b-preferred.center));
  const centers=new Set([preferred.center,...alternatives]);
  const starts=[0,.10,.22,.34,.46,.58,.70,.77,.84].map(f=>Math.round(height*f));
  const step=Math.max(6,Math.round(height/64));
  // Prefer a long rise, but a dense phone layout may need to start in
  // a clear pocket higher in the viewport rather than cross all the controls.
  const lengths=[preferred.travel,height*.43,height*.33,height*.23,height*.14];
  const candidates=lengths.flatMap(length=>starts.map(start=>[length,start]));
  // Near a full set of controls, drift in a true gap rather than cross text.
  for(const length of [height*.085,height*.059,height*.035])
    for(let start=0;start<height*.80;start+=step)candidates.push([length,start]);
  const captionHalf=Math.ceil(Math.min(176,width-24)/2);
  for(const avoidOccupied of occupied.length?[true,false]:[false])for(const [length,start] of candidates){
    if(start+length>height-55||start+length*.65<preferred.diameter/2+24)continue;
    for(const center of centers){
      if(avoidOccupied&&occupied.some(x=>Math.abs(x-center)<preferred.diameter+22))continue;
      const path={...preferred,center,travel:length,start},frames=scatterFrames(path,width);
      const radius=Math.ceil(path.diameter*.72)+5;
      if(frames.every((point,i)=>{
        const prior=frames[Math.max(0,i-1)];
        const l=center+Math.min(point.x,prior.x)-radius,r=center+Math.max(point.x,prior.x)+radius;
        const t=height+Math.min(point.y,prior.y)-radius,b=height+Math.max(point.y,prior.y)+radius;
        // Captions are directly below the orb and can remain shown on focus.
        const cx=center+Math.min(point.x,prior.x),cr=center+Math.max(point.x,prior.x);
        const ct=height+Math.min(point.y,prior.y)+path.diameter/2+2;
        const cb=height+Math.max(point.y,prior.y)+path.diameter/2+51;
        return !controls.some(box=>(box.left<r&&l<box.right&&box.top<b&&t<box.bottom)
          ||(box.left<cr+captionHalf&&cx-captionHalf<box.right&&box.top<cb&&ct<box.bottom));
      }))return path;
    }
  }
  return null;
}
const controlsSelector='main :is(button,a[href],input,select,textarea,[role="button"],[role="slider"]), .site-header :is(a[href],button), .petz-dock button, footer :is(a[href],button), #companion-return, .skip-link:focus';
function shuffled(items){
  const copy=[...items];
  for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}
  return copy;
}
export function mountSharedActivity(layer,{onOpen=()=>{}}={}){
  const doc=layer.ownerDocument, win=doc.defaultView, reduced=win.matchMedia('(prefers-reduced-motion: reduce)');
  let enabled=false,lastRead=-Infinity,pending=null,timer=null,shown=0,lane=Math.floor(Math.random()*4);
  let recent=[],queue=[],layoutTimer=null,hasRead=false;const active=new Map(),seen=new Set();
  const key=m=>m.kind+':'+m.topic;
  const blocked=()=>doc.hidden||doc.querySelector('dialog[open]')!==null;
  const motion=()=>enabled&&!reduced.matches&&!doc.hidden;
  function remove(row){
    const entry=active.get(row);
    if(!entry)return;
    const heldFocus=row.contains(doc.activeElement);
    active.delete(row);
    for(const animation of entry)animation.cancel();
    row.remove();
    if(heldFocus&&!blocked()&&(!doc.activeElement||doc.activeElement===doc.body)){
      doc.getElementById('main')?.focus({preventScroll:true});
    }
  }
  function clear(){win.clearTimeout(timer);timer=null;for(const row of active.keys())remove(row);}
  function schedule(delay=1000+Math.random()*1400){
    if(timer||!motion()||shown>=12||!queue.length||blocked())return;
    timer=win.setTimeout(()=>{timer=null;if(!motion()||blocked())return;if(active.size<3&&!spawn())return;schedule(4000+Math.random()*1400);},delay);
  }
  function spawn(){
    const item=queue[0];
    if(!item||typeof layer.animate!=='function')return false;
    const width=doc.documentElement.clientWidth,height=win.innerHeight;
    const controls=[...doc.querySelectorAll(controlsSelector)]
      .filter(control=>!control.disabled&&control.getClientRects().length
        &&win.getComputedStyle(control).visibility==='visible')
      .map(control=>control.getBoundingClientRect());
    // Protect the actual lead-text lines, not the whole column of whitespace.
    const range=doc.createRange(),copy=[];
    for(const intro of doc.querySelectorAll('#view-home:not([hidden]) :is(#home-title,.lead)')){
      range.selectNodeContents(intro);
      for(const box of range.getClientRects())if(box.width>0)copy.push(box);
    }
    const visible=controls.filter(box=>box.right>0&&box.left<width&&box.bottom>0&&box.top<height);
    const occupied=[...active.keys()].map(row=>Number.parseFloat(row.style.left));
    const slot=lane++;
    const p=chooseClearScatterPath(width,height,slot,[...visible,...copy],Math.random,occupied)
      || (width<=640&&chooseClearScatterPath(width,height,slot,visible,Math.random,occupied));
    if(!p)return false;
    queue.shift();
    seen.add(key(item));shown++;
    const row=doc.createElement('div');row.className='shared-orb';row.dataset.tone=item.tone;
    row.style.setProperty('--scatter-size',p.diameter+'px');
    row.style.left=p.center+'px';
    const button=doc.createElement('button');button.type='button';button.className='shared-orb-face';button.setAttribute('aria-label',item.title);button.title=item.title;
    const portrait=doc.createElement('span');portrait.className='shared-orb-portrait';
    const img=doc.createElement('img');img.src='./assets/activity/portrait-atlas.webp';img.alt='';img.decoding='async';
    portrait.append(img);button.append(portrait);
    const label=doc.createElement('span');label.className='shared-orb-caption';label.textContent=item.title;
    row.append(button,label);layer.append(row);
    const travel=scatterFrames(p,width).map(({x,y,opacity})=>({transform:'translate3d('+x+'px,'+y+'px,0)',opacity}));
    const rise=row.animate(travel,{duration:p.duration,fill:'both'});
    const breathe=button.animate([{transform:'scale(1.04,.96)'},{transform:'scale(.97,1.03)'},{transform:'scale(1.04,.96)'}],{duration:650+Math.random()*400,iterations:Infinity});
    const caption=label.animate([
      {opacity:0,transform:'translate(-50%,5px)'},
      {opacity:0,transform:'translate(-50%,5px)',offset:.19},
      {opacity:1,transform:'translate(-50%,0)',offset:.31},
      {opacity:1,transform:'translate(-50%,0)',offset:.86},
      {opacity:0,transform:'translate(-50%,-3px)',offset:.97},
      {opacity:0,transform:'translate(-50%,-3px)'},
    ],{duration:p.duration,fill:'both'});
    const animations=[rise,breathe,caption];active.set(row,animations);
    let pointer='';
    function toggle(){if(!active.has(row)||rise.playState==='finished')return;
      const hold=pointer==='mouse'||pointer==='pen'||row.contains(doc.activeElement);
      for(const a of animations)hold?a.pause():a.play();
      row.toggleAttribute('data-hold',hold);
    }
    button.addEventListener('pointerenter',event=>{pointer=event.pointerType;toggle();});
    function endHover(){pointer='';toggle();}
    button.addEventListener('pointerleave',endHover);button.addEventListener('pointercancel',endHover);
    row.addEventListener('focusin',toggle);row.addEventListener('focusout',()=>queueMicrotask(toggle));
    button.addEventListener('click',()=>{onOpen(item);remove(row);});
    rise.onfinish=()=>{
      const burst=doc.createElement('span');burst.className='shared-orb-burst';burst.setAttribute('aria-hidden','true');row.append(burst);
      row.setAttribute('data-pop','');button.disabled=true;
      const ring=burst.animate([{transform:'scale(.5)',opacity:1},{transform:'scale(1.42)',opacity:0}],{duration:480,fill:'both'});animations.push(ring);
      for(let i=0;i<7;i++){const drop=doc.createElement('i'),a=(i/7)*Math.PI*2,d=(p.diameter/2)*(1+Math.random()*.44);burst.append(drop);
        animations.push(drop.animate([{opacity:1,transform:'translate(0,0) scale(.8)'},{opacity:0,transform:'translate('+Math.cos(a)*d+'px,'+Math.sin(a)*d+'px) scale(.4)'}],{duration:430,fill:'both'}));}
      ring.onfinish=()=>remove(row);
    };
    return true;
  }
  function read(fresh=false){
    if(!pending&&(fresh||win.performance.now()-lastRead>=60000)){
      lastRead=win.performance.now();
      pending=win.fetch('./api/activity',{credentials:'omit',cache:fresh?'no-cache':'default',signal:AbortSignal.timeout(6000)}).then(async response=>{
        if(!response.ok)throw Error();
        const data=await response.json();
        if(!Array.isArray(data.items))throw Error();
        recent=data.items.slice(0,12).map(sharedActivityModel).filter(Boolean);
        hasRead=true;
        queue=shuffled(recent.filter(item=>!seen.has(key(item))));
      }).catch(()=>{lastRead=-Infinity;}).finally(()=>{pending=null;schedule();});
    }
    return pending;
  }
  async function refresh(){if(!motion())return;await read();schedule();}
  function apply(){if(!motion()){clear();return;}void refresh();}
  doc.addEventListener('visibilitychange',apply);win.addEventListener('focus',apply);win.addEventListener('pageshow',apply);
  reduced.addEventListener('change',apply);
  function layoutChanged(){
    if(!motion()||(!active.size&&!queue.length))return;
    clear();
    win.clearTimeout(layoutTimer);
    layoutTimer=win.setTimeout(()=>{layoutTimer=null;schedule();},180);
  }
  win.addEventListener('resize',layoutChanged,{passive:true});
  win.addEventListener('scroll',layoutChanged,{passive:true});
  win.addEventListener('hashchange',layoutChanged);
  // Native dialog top layers and form interactions take precedence over decoration.
  doc.addEventListener('close',()=>schedule(),true);
  return {setEnabled(value){enabled=Boolean(value);apply();},pause(){clear();},async recent({fresh=false}={}){await read(fresh);return {items:hasRead?recent.slice():null,current:Number.isFinite(lastRead)};}};
}

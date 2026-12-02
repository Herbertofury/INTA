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
function shuffled(items){
  const copy=[...items];
  for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}
  return copy;
}
export function mountSharedActivity(layer,{onOpen=()=>{}}={}){
  const doc=layer.ownerDocument, win=doc.defaultView, reduced=win.matchMedia('(prefers-reduced-motion: reduce)');
  let enabled=false,lastRead=-Infinity,pending=null,timer=null,shown=0,lane=Math.floor(Math.random()*4);
  let recent=[],queue=[];const active=new Map(),seen=new Set();
  const key=m=>m.kind+':'+m.topic;
  const blocked=()=>doc.hidden||doc.querySelector('dialog[open]')!==null;
  const motion=()=>enabled&&!reduced.matches&&!doc.hidden;
  function remove(row){const entry=active.get(row);if(!entry)return;active.delete(row);for(const animation of entry)animation.cancel();row.remove();}
  function clear(){win.clearTimeout(timer);timer=null;for(const row of active.keys())remove(row);}
  function schedule(delay=1000+Math.random()*1400){
    if(timer||!motion()||shown>=12||!queue.length||blocked())return;
    timer=win.setTimeout(()=>{timer=null;if(!motion()||blocked())return;if(active.size<3)spawn();schedule(4000+Math.random()*1400);},delay);
  }
  function spawn(){
    const item=queue.shift();if(!item)return;
    const width=doc.documentElement.clientWidth,height=win.innerHeight,p=chooseScatterPath(width,height,lane++);
    if(typeof layer.animate!=='function')return;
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
    const travel=Array.from({length:17},(_,i)=>{
      const f=i/16,y=12-p.travel*(1-(1-f)**2.05),x=p.drift*f+p.sway*Math.sin(f*11)*Math.sin(f*Math.PI);
      return {transform:'translate3d('+x+'px,'+y+'px,0)',opacity:Math.min(1,f*16)};
    });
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
    function toggle(){if(!active.has(row)||rise.playState==='finished')return;const hold=row.matches(':hover')||row.contains(doc.activeElement);for(const a of animations)hold?a.pause():a.play();row.toggleAttribute('data-hold',hold);}
    row.addEventListener('pointerenter',toggle);row.addEventListener('pointerleave',toggle);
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
  }
  function read(){
    if(!pending&&win.performance.now()-lastRead>=60000){
      lastRead=win.performance.now();
      pending=win.fetch('./api/activity',{credentials:'omit',signal:AbortSignal.timeout(6000)}).then(async response=>{
        if(!response.ok)throw Error();
        const data=await response.json();
        if(!Array.isArray(data.items))throw Error();
        recent=data.items.slice(0,12).map(sharedActivityModel).filter(Boolean);
        queue=shuffled(recent.filter(item=>!seen.has(key(item))));
      }).catch(()=>{lastRead=-Infinity;}).finally(()=>{pending=null;schedule();});
    }
    return pending;
  }
  async function refresh(){if(!motion())return;await read();schedule();}
  function apply(){if(!motion()){clear();return;}void refresh();}
  doc.addEventListener('visibilitychange',apply);win.addEventListener('focus',apply);win.addEventListener('pageshow',apply);
  reduced.addEventListener('change',apply);win.addEventListener('resize',()=>{clear();schedule();},{passive:true});
  // Native dialog top layers and form interactions take precedence over decoration.
  doc.addEventListener('close',()=>schedule(),true);
  return {setEnabled(value){enabled=Boolean(value);apply();},pause(){clear();},async recent(){await read();return Number.isFinite(lastRead)?recent.slice():null;}};
}

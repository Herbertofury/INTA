import {wings,modules,getModule,readStation,stationBalance,inspectModule,install,chooseRoute,setPolarity} from './pinball-station.mjs';
import {tenders} from './pinball-fleet.mjs';

const orbit='M16 4a12 12 0 1 0 .01 0M4 14C-9 28 19 22 29 13Q34 6 23 9M16 12v8M12 16h8';
const marks={
  drive:'M7 15l9-10 9 10 M7 22l9-10 9 10 M13 26l3-4 3 4',
  ram:'M5 16a11 11 0 1 0 22 0a11 11 0 1 0-22 0M10 17l6-9 6 9-6 6z M16 10v11',
  chamber:'M5 6h6v20H5z M14 6h6v20h-6z M23 9h4v14h-4 M5 20h15',
  brake:'M4 5l12 14L28 5 M4 14l12 13 12-13 M16 4v9',
  hot:'M18 3L5 18h10l-1 11 13-16H17z',
  pair:'M9 10a7 7 0 1 0 .1 0M23 10a7 7 0 1 0 .1 0M16 3v4M16 26v3',
  keel:'M5 10L16 4l11 6-11 5z M5 16l11 6 11-6 M5 22l11 6 11-6',
  chrono:'M7 5h18M7 27h18M9 5q0 7 7 11T23 27M23 5q0 7-7 11T9 27M13 10h6',
  salve:'M5 6h22v20H5z M11 16h10M16 11v10',
  time:'M7 11a11 11 0 1 1-1 10M16 9v8l6 3M3 5v7h7',
  catch:'M26 9L16 4 6 9v7l10 13 8-10M26 26L15 15h10 M15 15v8',
  rebuild:'M20 6a11 11 0 1 0 6 6M23 3v8h6M11 17h10M16 12v10',
  guard:'M3 9l8-4 5 6 5-6 8 4-5 9-1 9H9l-1-9zM10 14l6 4 6-4M16 18v7',
  rush:'M4 8l9 8-9 8M12 8l9 8-9 8M20 8l9 8-9 8',
  charge:'M2 17h5l3-10 5 19 5-20 4 11h6',
  leap:'M4 26h24M16 21V4M8 13l8-9 8 9M5 20l4-4M27 20l-4-4',
  return:'M3 25l13-16 13 16M8 8h9v9M23 25h6v-6',
  harvest:'M22 4l3 8-9 12-9-12 3-8 6 5z M3 18l5 7 8 4 8-4 5-7M16 9v9',
  scope:'M16 5a11 11 0 1 1-11 11 M16 16L5 5 M16 10a6 6 0 1 1-6 6M14 16h4',
  cargo:'M16 4L4 10v12l12 6 12-6V10zM4 10l12 6 12-6M16 16v12 M10 7l12 6',
  rank:'M4 9l12 7 12-7M4 16l12 7 12-7M16 4v5M13 6h6',
  nova:'M16 2l3 10 11 4-11 3-3 11-3-11-11-3 11-4zM5 5l3 3M24 24l3 3',
  forge:'M6 18q-1-4 4-9l3 6 4-12q11 8 9 17c-2 11-17 12-20-2zM12 23l4-6 4 6-4 5z',
  relay:'M10 9H6l-4 7 4 7h7l4-7M22 23h4l4-7-4-7h-7l-4 7 M9 16h14'
};
const icon=(d,cls='')=>`<svg class="${cls}" viewBox="0 0 32 32" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg>`;
const number=n=>n.toLocaleString();
const units=p=>Object.values(p.levels).reduce((n,i)=>n+i,0);
const total=modules.reduce((n,m)=>n+m.prices.length,0);
export function portButton(storage,s){
  if(!s.fleet)return '';
  const p=readStation(storage),balance=stationBalance(p);
  const available=modules.some(m=>inspectModule(p,m).ready);
  return `<button data-station type="button" class="inta-port-invite" data-available="${available}">${icon(orbit)}Space station <span>${number(balance)} pts</span></button>`;
}

function plans(p,wing,selection){
  const branch=modules.slice(wing*6,wing*6+6);
  const paths=branch.map((m,i)=>{
    const {rank,price,lock,ready}=inspectModule(p,m);
    const label=lock?'Locked':!price?'Complete':number(price)+' pts';
    const steps=m.prices.map((_,k)=>`<i class="${k<rank?'lit':''}"></i>`).join('');
    return `<button type="button" data-module="${m.id}" data-branch="${i}" data-light="${rank?'built':lock?'off':ready?'ready':'plain'}"
       aria-pressed="${m.id===selection}" aria-label="${m.name}, rank ${rank} of ${m.prices.length}, ${label}">
       ${icon(marks[m.id])}<span>${m.name}<small>${steps}<em>${label}</em></small></span></button>`;
  });
  return `<svg class="inta-port-wire" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
    ${branch.map((m,i)=>`<path class="${p.levels[m.id]?'on':''}" d="${['M50 4V19','M50 17V25H25V34','M50 17V25H75V34','M25 39V60','M75 39V60','M25 67V75H75V67M50 75V90'][i]}"/>`).join('')}
  </svg>${paths.join('')}`;
}

function interior(p,m){
  const {rank,price,need,lock,ready}=inspectModule(p,m);
  const gate=m.id==='nova'?0:m.id==='forge'?1:-1;
  const docks=gate!==-1&&rank;
  const drive=!!rank&&m.id==='drive';
  const switcher=drive?`<div class="inta-port-polarity" role="group" aria-label="Recoil direction">
    <button type="button" data-polarity="push" aria-pressed="${!p.pull}" title="Push away from your aim">Push</button>
    <button type="button" data-polarity="pull" aria-pressed="${!!p.pull}" title="Pull toward your aim">Pull</button>
    </div>`:'';
  const action=docks?`<div class="inta-port-lanes" role="group" aria-label="${gate?'Right':'Left'} cannon">
    <small>${gate?'Right':'Left'} lane</small>${[gate,gate+2].map(i=>`<button type="button" data-berth="${i}" aria-pressed="${p.routes[gate]===i}">${tenders[i].name}</button>`).join('')}</div>`:
    `<button type="button" data-install="${m.id}" ${ready?'':'disabled'}>
    ${!price?'Fully installed':(rank?'Upgrade':'Install')+' · '+number(price)+' pts'}</button>`;
  return `<div class="inta-port-spec">
    <strong>${m.name} <small>${rank} / ${m.prices.length}</small></strong>
    <p>${drive?'Kick +'+(rank*21)+(rank<3?' → +'+((rank+1)*21):'')+'. Push moves away from your aim. Pull draws you toward it.':m.text}</p></div>
    <div class="inta-port-buy" data-reversible="${drive}">${action}${switcher}<span>${lock||(!price?docks?'Choose the next raid':'Fitted for launch':need?'Earn '+number(need)+' more pts':'Available now')}</span></div>`;
}
const scopeNote='New fleet, raid and fuel runs use upgrades. Saves keep their original kit.';
function dial(){
  return `<svg viewBox="-122 -122 244 244" aria-hidden="true" class="inta-port-dial" fill="none" stroke="currentColor">
   <circle r="81"/><circle r="87" stroke-width="7" stroke-dasharray="1 4"/><circle r="24"/>
   ${wings.map((w,i)=>`<g transform="rotate(${i*90})" stroke="${w.color}"><path d="M5-19H67V19H5"/><circle cx="86" r="28"/>
      ${Array.from({length:6},(_,k)=>`<circle cx="103" r="6" transform="rotate(${k*60} 86 0)" data-dock="${modules[6*i+k].id}"/>`).join('')}</g>`).join('')}
  </svg>`;
}

// Only run animation while the player turns the station or builds a module.
// The previously selected launch or paused ball stays entirely untouched.
export function stationConsole({storage,overlay,motion,render,sound,close,log}){
  let p=readStation(storage),animation=0,drag=null,aligned=true;
  const remembered=['drive','keel','guard','scope'];
  const q=sel=>overlay.querySelector(sel);
  const st={wing:0,id:'drive',angle:.94,pulse:0,levels:p.levels,frame(){
    const dock=bay.getBoundingClientRect(),stage=overlay.getBoundingClientRect();
    return {x:dock.x-stage.x+dock.width/2,y:dock.y-stage.y+dock.height/2,size:Math.min(dock.width*1.05,dock.height*1.31)};
  }};
  overlay.innerHTML=`<section class="inta-port" aria-label="Meridian space station">
    <header>
      <div class="inta-port-title">${icon(orbit)}<div><small>Space station</small><strong>Meridian</strong></div></div>
      <div class="inta-port-credit"><small>${log?.posted?'+'+number(log.posted)+' this run':'Available'}</small><strong data-funds></strong></div>
      <button type="button" data-port-exit>Done</button>
    </header>
    <div class="inta-port-orbit" aria-hidden="true">${dial()}</div>
    <div class="inta-port-log"><div><b data-port-ranks></b><span data-port-storage></span></div>
      <div class="inta-port-meter"></div><span>${scopeNote}</span></div>
    <div class="inta-port-shop">
      <div class="inta-port-select" role="group" aria-label="Station wing">${wings.map((w,i)=>`<button type="button" data-wing="${i}" style="--bay:${w.color}">${icon(w.mark)} ${w.name}<i></i></button>`).join('')}</div>
      <div class="inta-port-modules" role="group" aria-label="Upgrade paths"></div>
      <div class="inta-port-detail" aria-live="polite"></div>
    </div>
    <div class="inta-port-note" role="status"></div>
  </section>`;
  const node=q('.inta-port'),bay=q('.inta-port-orbit');
  function refresh(focus,note=''){
    const current=getModule(st.id);
    const tint=wings[st.wing].color;
    st.levels=p.levels;
    node.style.setProperty('--tint',tint);
    q('[data-funds]').textContent=number(stationBalance(p))+' pts';
    q('[data-port-ranks]').textContent=units(p)+' / '+total+' ranks';
    q('[data-port-storage]').textContent=storage.temporary?'Until page reload':'Saved on this device';
    q('.inta-port-meter').style.setProperty('--progress',units(p)/total*100+'%');
    q('.inta-port-modules').innerHTML=plans(p,st.wing,st.id);
    q('.inta-port-detail').innerHTML=interior(p,current);
    q('.inta-port-note').textContent=note;
    for(const b of node.querySelectorAll('[data-wing]')){
      const i=+b.dataset.wing;
      b.setAttribute('aria-pressed',String(i===st.wing));
      b.dataset.ready=String(modules.some(m=>m.wing===i&&inspectModule(p,m).ready));
    }
    for(const circle of bay.querySelectorAll('[data-dock]')){
      const m=getModule(circle.dataset.dock);
      circle.setAttribute('fill',p.levels[m.id]?wings[m.wing].color:'none');
    }
    if(focus)q(focus)?.focus({preventScroll:true});
  }
  function animate(align=aligned,flash=false){
    aligned=align;
    cancelAnimationFrame(animation);
    const begin=performance.now(),from=st.angle,diff=.94-st.wing*Math.PI/2-from;
    const arc=align?Math.atan2(Math.sin(diff),Math.cos(diff)):0;
    function show(now){
      const t=motion?Math.min(1,Math.max(0,(now-begin)/(flash?560:390))):1;
      st.angle=from+arc*(1-(1-t)**3);
      st.pulse=flash&&t<1?Math.sin(t*Math.PI):0;
      bay.style.setProperty('--bearing',st.angle+'rad');
      render();
      if(t<1&&(flash||Math.abs(arc)>.001))animation=requestAnimationFrame(show);
    }
    show(begin);
  }
  const moduleFocus=()=>`[data-module="${st.id}"]`;
  function selectWing(wing){
    st.wing=(wing+4)%4;st.id=remembered[st.wing];
    refresh(`[data-wing="${st.wing}"]`);animate(true);
  }
  function choose(id){
    st.id=remembered[st.wing]=id;
    refresh(moduleFocus());animate();
  }
  function act(b){
    const d=b.dataset;
    if('portExit' in d){close();return;}
    if('wing' in d)selectWing(+d.wing);
    if(d.module)choose(d.module);
    if(d.install&&d.install===st.id){
      const success=install(storage,st.id);
      p=readStation(storage);
      if(success)sound();
      refresh(inspectModule(p,getModule(st.id)).ready?'[data-install]':moduleFocus(),
        success?getModule(st.id).name+' installed · Rank '+p.levels[st.id]:'Station updated. Check your balance.');
      animate(aligned,success);
    }
    if(d.polarity&&setPolarity(storage,d.polarity==='pull')){
      p=readStation(storage);
      refresh(`[data-polarity="${d.polarity}"]`,p.pull?'Pull · Toward your aim':'Push · Away from your aim');render();
    }
    if('berth' in d&&chooseRoute(storage,+d.berth)){
      p=readStation(storage);
      refresh(`[data-berth="${d.berth}"]`,tenders[d.berth].name+' selected for next launch');render();
    }
  }
  function pointer(e){
    if(e.type==='pointerdown'&&bay.contains(e.target)){
      cancelAnimationFrame(animation);st.pulse=0;aligned=false;
      drag={id:e.pointerId,x:e.clientX,angle:st.angle};bay.setPointerCapture?.(drag.id);
    }else if(drag?.id===e.pointerId){
      if(e.type==='pointermove'){
        st.angle=drag.angle+(e.clientX-drag.x)*.014;
        bay.style.setProperty('--bearing',st.angle+'rad');render();
      }else drag=null;
    }
  }
  function key(e){
    if(e.type!=='keydown'||e.repeat)return;
    if(e.key==='Escape'){e.preventDefault();close();return;}
    if(!['ArrowLeft','ArrowUp','ArrowRight','ArrowDown'].includes(e.key))return;
    e.preventDefault();
    const k=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].indexOf(e.key);
    if(e.target.hasAttribute('data-wing')&&k<2){selectWing(st.wing+(k?1:-1));return;}
    const {i}=getModule(st.id);
    const cursor=[[0,0,0,1],[1,2,0,3],[1,2,0,4],[3,4,1,5],[3,4,2,5],[5,5,3,5]][i][k];
    if(i===0&&k===2)q(`[data-wing="${st.wing}"]`).focus({preventScroll:true});
    else if(i===5&&k===3)q('[data-install]:enabled,[data-berth]')?.focus({preventScroll:true});
    else choose(modules[st.wing*6+cursor].id);
  }
  refresh(moduleFocus());
  return {state:st,act,key,pointer,selectWing,destroy(){cancelAnimationFrame(animation);},
    inspect:()=>({wing:st.wing,id:st.id,levels:st.levels,routes:p.routes,angle:st.angle,points:stationBalance(p),earned:p.earned,pull:!!p.pull})};
}

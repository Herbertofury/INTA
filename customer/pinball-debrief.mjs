import {approachNames,shipFor,routeId,tenders} from './pinball-fleet.mjs';
import {stunts} from './pinball-kinetics.mjs';
import {armaments} from './pinball-siege.mjs';
import {portButton} from './pinball-port.mjs';

const num=value=>value.toLocaleString();
const tips={
  pop:'Aim and fire just after a flip.',
  rescue:'Kick up from a falling drain.',
  wire:'Aim and fire on a rail.',
  ram:'Recoil straight into a drone.',
  cut:'Reverse a fast drift with a shot.',
  return:'Reload a dry clip on a flipper.'
};
const cell=(key,value)=>`<div><dt>${key}</dt><dd>${value}</dd></div>`;

function stats(s){
  const {won,list,stats:t}=s.result;
  const b=t.boarding,g=s.siege,league=s.tour.league;
  const fleet=s.fleet.captured.map((wave,i)=>wave?tenders[routeId(s.fleet,i)].name:null).filter(Boolean);
  const mission=league?'Three balls on '+shipFor(s.fleet).name:
    fleet.length?fleet.join(' + ')+' brought home':
    won?'Relay secured without support':g.failure==='cores'?'A lit orbit can revive a broken core.':'Shoot a side scoop to reach the wires.';
  const kit=armaments[g.armament].name;
  const routes=Object.keys(stunts);
  const count=routes.filter(id=>t.tricks[id]>0).length;
  const summary=[['Flight',
    `<dl>${cell(league?'Pilot rank':'Wave reached',league?s.tour.rank+1:g.wave+' / 6')}
     ${cell('Contracts',num(t.completions))}${cell('Capsules',num(t.capsules))}
     ${cell(league?'Capsule chain':'Drones down',league?t.best+'×':num(g.kills))}
     ${cell('Flipper reloads',num(t.reloads))}${cell('Volleys',num(t.shots))}</dl>`,
    kit+' · '+mission],
    ['Recoil',
      `<dl class="inta-results-tricks">${routes.map(key=>cell(stunts[key][0]+' <i>'+num(t.tricks[key])+'</i>',key==='ram'&&league?'Recoil into a bumper.':tips[key])).join('')}</dl>`,
      num(t.style)+' trick points · '+t.link+'× best link · '+count+' / 6 moves']];
  if(!league)summary.push(['Suit',
    `<dl>${cell('Fuel cells',b.wave)}${cell('Drones down',b.kills)}${cell('Core rips',b.finishes)}
     ${cell('Darts returned',b.parries)}${cell('Direct hits',b.critical)}${cell('Suit resets',b.falls)}</dl>`,
    b.sorties?b.sorties+(b.sorties===1?' sortie':' sorties')+' · Danger down ×'+b.danger+' · '+num(b.reclaimed)+' volleys salvaged':
      'Reach wave 2 for the Sunwell fuel run.']);
  summary.push(['Scores',
    `<ol>${list.map((e,i)=>`<li ${e.id===s.log.id?'aria-current="true"':''}>
        <b>0${i+1}</b><span>${armaments[e.weapon].name}</span>
        <span>${league?e.contracts+(e.contracts===1?' contract':' contracts'):e.won?'Secured':'Wave '+e.wave}</span>
        <strong>${num(e.score)}</strong></li>`).join('')}</ol>`,
    list.length?'Best completed runs here · '+(league?shipFor(s.fleet).name+' score run':approachNames[s.result.slot]):'Finish with points to post a score.']);
  return summary;
}

export function debrief(s,storage,overlay,motion,paint){
  const {place,won}=s.result,league=s.tour.league,ship=shipFor(s.fleet);
  const name=league?ship.name+' score run':approachNames[s.result.slot];
  const title=league?'Run complete':won?'Relay secured':s.siege.failure==='cores'?'All cores offline':'Out of balls';
  const label=['Flight complete','Personal best','Second best','Third best'][place];
  const summary=stats(s);
  overlay.innerHTML=`<section class="inta-results" aria-label="Flight report" data-place="${place}">
    <header><div><small>${name}</small><h4>${title}</h4></div>${portButton(storage,s)}</header>
    <div class="inta-results-grid">
      <div class="inta-results-score">
        <div class="inta-results-medal" aria-hidden="true">
          <img src="${new URL('./assets/pinball/fleet-'+ship.id+'.webp',import.meta.url).href}" alt="">
        </div>
        <div><small>${label}</small><strong>${num(s.score)}</strong>
          <span>${s.log.eligible?'+'+num(s.log.posted)+' station points':'Previously banked'}</span></div>
      </div>
      <div class="inta-results-readout">
        <nav aria-label="Results pages">${summary.map(([name],i)=>`<button type="button" data-page-no="${i}" aria-pressed="${!i}">${name}</button>`).join('')}</nav>
        <div class="inta-results-stack" aria-live="polite"></div>
      </div>
    </div>
    <footer><span>${storage.temporary?'Saved until page reload':'Saved on this device'}</span>
      <button type="button" data-score-back>Fleet menu</button>
      ${league?'<button type="button" data-rally>Change ship</button>':''}
      <button type="button" class="inta-arcade-primary" data-again>Play again</button>
    </footer>
  </section>`;
  const slot=overlay.querySelector('.inta-results-medal');
  const box=overlay.querySelector('.inta-results-stack');
  const control=new AbortController(),options={signal:control.signal};
  const tabs=Array.from(overlay.querySelectorAll('[data-page-no]'));
  const view={sky:ship.id,place,league,progress:league?s.ballNumber:won?6:s.siege.wave-1,
    turn:0,tilt:0,layout(){
      const p=slot.getBoundingClientRect(),bounds=overlay.getBoundingClientRect();
      return {x:p.x-bounds.x+.5*p.width,y:p.y-bounds.y+.5*p.height,size:Math.min(p.width,p.height*1.62)};
    }};
  let frame=0,tilt=0,turn=0,prev=0;
  function animate(now){
    frame=0;
    const dr=turn-view.turn,dt=tilt-view.tilt;
    const step=1-Math.exp(-Math.min(.08,(now-prev)/1000)*15);prev=now;
    view.turn+=dr*step;view.tilt+=dt*step;
    if(Math.abs(dr)+Math.abs(dt)>.002)frame=requestAnimationFrame(animate);
    paint();
  }
  function turnTo(a,b){
    if(!motion)return;
    turn=a;tilt=b;
    if(!frame){prev=performance.now();frame=requestAnimationFrame(animate);}
  }
  function select(i){
    const [,body,note]=summary[i];
    tabs.forEach((tab,n)=>tab.setAttribute('aria-pressed',String(n===i)));
    box.innerHTML=body+'<div class="inta-results-note">'+note+'</div>';
    box.scrollTop=0;
    if(s.debrief)paint();
  }
  select(0);
  if(motion){
    view.turn=-1.15;view.tilt=-.32;turnTo(0,0);
    slot.addEventListener('pointermove',e=>{
      const r=slot.getBoundingClientRect();
      turnTo(((e.clientX-r.left)/r.width-.5)*1.2,((e.clientY-r.top)/r.height-.5)*.82);
    },options);
    for(const event of ['pointerleave','pointercancel','pointerup'])slot.addEventListener(event,()=>turnTo(0,0),options);
  }
  tabs.forEach((tab,i)=>tab.addEventListener('click',()=>select(i),options));
  overlay.addEventListener('scroll',paint,{passive:true,...options});
  const next=delta=>{
    const current=tabs.findIndex(t=>t.getAttribute('aria-pressed')==='true');
    const i=(current+delta+tabs.length)%tabs.length;
    select(i);tabs[i].focus({preventScroll:true});
  };
  return {view,next,stop(){control.abort();cancelAnimationFrame(frame);}};
}

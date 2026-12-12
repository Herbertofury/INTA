import {armaments,siegeUpgrades} from './pinball-siege.mjs';
import {capacity} from './pinball-reactors.mjs';
import {strength} from './pinball-thrust.mjs';

// Describe totals at the new rank, including equipment already on board.
const chips={
  feed:['#6bf5a9','Recovery',(s,r)=>['Restore one round every '+(1.8/r).toFixed(1)+' s.','Recharge Wave '+(1.5*r)+' energy/s faster.']],
  magazine:['#9dbbff','Capacity',s=>['Raise the magazine to '+(capacity(s.siege)+2)+' volleys.','Fuel adds '+(2*((s.siege.upgrades.magazine||0)+1))+' s of overdrive.']],
  shield:['#64eccb','Defence',(s,r)=>['Repair 40. Raise max hull to '+(s.siege.maxHull+20)+'.','Block '+r+(r===1?' hit':' hits')+' on each sortie.']],
  capacitor:['#ffbd67','Power',s=>['Each hit gains 1 damage and 85 speed.','Add 1 damage to every beam.']],
  split:['#ca9cff','Spread',s=>['Add '+(s.siege.armament==='fan'?'two pulses':'a side pulse')+' at no ammo cost.','Carry the same extra spread on foot.']],
  vent:['#ff9470','Tempo',(s,r)=>['Burst delay drops to '+Math.round(1000*(armaments[s.siege.armament]?.delay??.235)/1.25**r)+' ms.','Fire '+6*r+'% faster from the suit.']],
  vector:['#72e3ff','Propulsion',s=>['Increase each kick to '+(strength(s)+35)+' speed.','Add 2.1 m/s to your dash.']],
  impact:['#ffbf78','Impact',(s,r)=>['Ram damage gains '+40*r+'% of base.','Deal '+(7+r*3)+' on a dash hit.']],
  escort:['#87ecda','Formation',(s,r)=>['Deploy a rank '+r+' interceptor at the relay.','A hovering pod covers you on foot.']],
  siphon:['#7af2b1','Recovery',(s,r)=>['Reactor hits add '+4*r+' Nova charge.','Recover '+r*3+' shield for each kill.']],
  shatter:['#ffa783','Chain',(s,r)=>['Send '+(2+2*r)+' shards out of every wreck.','Arc to '+r+' nearby '+(r===1?'drone':'drones')+' on a kill.']]
};

export function refitPlans(s){
  return s.siege.choices.map(key=>{
    const rank=(s.siege.upgrades[key]||0)+1;
    const [color,type,effects]=chips[key];
    const [ball,suit]=effects(s,rank);
    return {key,rank,color,type,ball,suit,title:siegeUpgrades[key].name};
  });
}

export function refitExchange(s,overlay,marks,motion,paint){
  const g=s.siege,next=g.wave===1?'Sunwell boarding':g.wave===5?'Nightglass boarding':
    g.wave===2?'Flight to Copperwake':g.wave===4?'Flight to Nightglass':'Copperwake command';
  const items=refitPlans(s);
  overlay.innerHTML=`<section class="inta-refit" aria-label="Fleet upgrade">
    <header>
      <div><small>Wave ${g.wave} cleared &nbsp; / &nbsp; ${g.hull} hull</small><h4>Choose your upgrade</h4></div>
      <div><small>Next</small><b>${next}</b></div>
    </header>
    <div class="inta-refit-line">${items.map(({key,title,color,type,rank,ball,suit},i)=>
    `<button type="button" data-upgrade="${key}" style="--accent:${color};--order:${i}">
       <span class="inta-refit-grade"><span>${type}</span><span>${key==='split'?'Unique':'Rank 0'+rank}</span></span>
       <span class="inta-refit-visual" aria-hidden="true"><svg viewBox="0 0 32 32" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="${marks[key]}"/></svg></span>
       <strong>${title}</strong>
       <span class="inta-refit-powers"><span><b>Ball</b>${ball}</span><span><b>Suit</b>${suit}</span></span>
     </button>`).join('')}</div>
    <div class="inta-refit-actions"><span>${g.redraft?'Contract cleared · One free redraw':g.reissued===g.wave?'Redraw used':'Clear a scoring contract for a free redraw'}</span>
      ${g.redraft?'<button type="button" data-redraft>Draw three new upgrades</button>':''}</div>
  </section>`;
  const anchors=Array.from(overlay.querySelectorAll('.inta-refit-visual'));
  const controller=new AbortController();
  let frame=0;
  const view={items,turns:[0,0,0],layout(){
    const stage=overlay.getBoundingClientRect();
    return anchors.map(a=>{
      const r=a.getBoundingClientRect();
      return {x:r.x+r.width/2-stage.x,y:r.y+r.height/2-stage.y,size:Math.min(r.height,r.width)};
    });
  }};
  let selected=-1;
  function turn(k){
    if(!motion||k===selected)return;
    selected=k;
    const values=view.turns.slice(),begin=performance.now();
    cancelAnimationFrame(frame);
    function animate(now){
      const time=Math.min(1,(now-begin)/360);
      for(let i=0;i<values.length;i++)view.turns[i]=values[i]+((i===k?1:0)-values[i])*(1-(1-time)**3);
      paint();
      if(time<1)frame=requestAnimationFrame(animate);
    }
    frame=requestAnimationFrame(animate);
  }
  anchors.forEach((slot,i)=>{
    const b=slot.closest('button');
    const options={signal:controller.signal};
    b.addEventListener('pointerenter',()=>turn(i),options);
    b.addEventListener('focus',()=>turn(i),options);
  });
  overlay.addEventListener('scroll',paint,{signal:controller.signal,passive:true});
  return {view,stop(){cancelAnimationFrame(frame);controller.abort();}};
}

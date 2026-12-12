import {stepDeck} from './pinball-boarding.mjs';
import {profileOf} from './pinball-salvage.mjs';

// A take stores one contact pose, never a video or a per-frame array.
// Grabs are deterministic from contact to release. Run only that isolated
// interval, discarding its cues and score so it cannot award anything.
export function captureFinish(s){
  const d=s.deck,f=d?.execution;
  if(!f||f.type!=='danger'||f.progress!==0)return;
  const profile=profileOf(f);
  const seed=structuredClone({
    deck:d,score:s.score,multiplier:s.multiplier,phase:'playing',
    events:[],siege:{upgrades:s.siege.upgrades||{}}
  });
  const length=Math.ceil(profile.time*120)-1;
  return {
    name:profile.name,length,
    review(){
      let clone,frame=-1;
      function seek(tick,camera){
        const goal=Math.max(0,Math.min(length,Math.round(tick)||0));
        if(frame<0||goal<frame){clone=structuredClone(seed);frame=0;}
        while(frame<goal){stepDeck(clone,1/120,{});clone.events.length=0;frame++;}
        clone.deck.camera=camera;clone.deck.review=true;
        return clone.deck;
      }
      return {seek};
    }
  };
}

export function startReview({take,overlay,view,motion,render,wake,canvas}){
  const film=take.review();
  const bar='<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16"><path d="M4 3v18l15-9z" fill="currentColor"/></svg>';
  const pause='<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16"><path d="M5 3h5v18H5zm9 0h5v18h-5z" fill="currentColor"/></svg>';
  overlay.innerHTML=`<section class="inta-finish-film" aria-label="Finisher replay">
    <div class="inta-film-title"><strong data-reel-title></strong><span>Replay</span>
      <small data-reel-pad hidden>← → Frame · LB / RB Skip · Y View · X Speed · B Done</small></div>
    <button type="button" data-reel-close>Done</button>
    <div class="inta-film-deck">
      <div class="inta-film-progress"><input aria-label="Replay position" type="range" min="0" max="${take.length}" step="1" data-reel-time>
        <output data-reel-readout aria-live="off"></output></div>
      <div class="inta-film-bar">
        <button type="button" data-reel-play></button>
        <button type="button" data-reel-speed></button>
        <button type="button" data-reel-view></button>
        <button type="button" data-reel-save>Save still</button>
      </div>
    </div>
    <p role="status" data-reel-note></p>
  </section>`;
  const get=id=>overlay.querySelector('[data-reel-'+id+']');
  const player=get('play'),speed=get('speed'),angle=get('view'),range=get('time'),display=get('readout');
  get('title').textContent=take.name;
  let active=motion,rate=.5,tick=active?0:Math.round(take.length*.38),previous,shown,deck;
  function sync(){
    const label=active?'Pause':tick>=take.length?'Replay':'Play';
    player.innerHTML=(active?pause:bar)+label;
    speed.textContent=rate+'×';speed.setAttribute('aria-label','Replay speed, '+rate+' times');
    angle.textContent=view==='first'?'3rd person':'1st person';
    angle.title='Switch perspective (V)';
    range.value=String(Math.floor(tick));
    display.textContent=(Math.floor(tick)/120).toFixed(2)+' s';
  }
  function sample(){
    const n=Math.floor(tick);
    if(shown===n)return;
    shown=n;deck=film.seek(n,view);
    range.value=String(n);display.textContent=(n/120).toFixed(2)+' s';
    render();
  }
  function halt(){active=false;previous=undefined;sync();wake();}
  function play(){
    if(active){halt();return;}
    if(tick>=take.length){tick=0;sample();}
    active=true;previous=undefined;sync();wake();
  }
  function seek(n){
    tick=Math.max(0,Math.min(take.length,n));
    halt();sample();
  }
  function toggle(){view=view==='first'?'third':'first';shown=undefined;sample();sync();}
  function tickAt(now){
    if(!active)return;
    if(previous!==undefined)tick+=Math.min(.08,Math.max(0,(now-previous)/1000))*120*rate;
    previous=now;
    if(tick>=take.length){tick=take.length;halt();}
    sample();
  }
  function save(){
    halt();render();
    // The normal WebGL framebuffer is transient. Read it in the same
    // turn as the draw. No HUD or overlays are captured.
    const button=get('save'),status=get('note');
    const name='Packet-Pinball-'+take.name.replaceAll(' ','-')+'-'+view+'-'+Math.floor(tick)+'.png';
    button.disabled=true;
    try{
      canvas.toBlob(blob=>{
        if(!button.isConnected)return;
        button.disabled=false;
        if(!blob){status.textContent='The frame could not be saved.';return;}
        const url=URL.createObjectURL(blob);
        const link=document.createElement('a');
        link.href=url;link.download=name;link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
        status.textContent='PNG ready';
      },'image/png');
    }catch{button.disabled=false;status.textContent='The browser blocked this capture.';}
  }
  range.oninput=()=>seek(+range.value);
  player.onclick=play;angle.onclick=toggle;
  const changeRate=()=>{rate=rate===.5?1:rate===1?.25:.5;sync();};
  speed.onclick=changeRate;
  const prompt=device=>{get('pad').hidden=device!=='pad';};
  get('save').onclick=save;
  sync();
  // Render the first frame after the caller has installed this player.
  const init=()=>{sample();player.focus({preventScroll:true});wake();};
  return {init,play,halt,seek,toggle,tickAt,prompt,changeRate,get deck(){return deck;},get active(){return active;},
    status:()=>({frame:shown,length:take.length,rate,view,playing:active})};
}

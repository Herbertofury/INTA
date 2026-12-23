/** The two arms rotate about real pivots. Angles are degrees in SVG units. */
const BASE={x:59,y:124}, ELBOW={x:41,y:79}, NECK={x:94,y:44}, BULB={x:94.5,y:54.5};
const RAD=Math.PI/180;
export const lampStops=Object.freeze({lower:Object.freeze([-20,20]),upper:Object.freeze([-27,24]),shade:Object.freeze([-57,35])});
export function limitLampAngle(part,value){
  const [min,max]=lampStops[part];
  return Math.max(min,Math.min(max,Number.isFinite(value)?value:0));
}
function rotate(point,around,deg){
  const t=deg*RAD, x=point.x-around.x, y=point.y-around.y;
  return {x:around.x+x*Math.cos(t)-y*Math.sin(t),y:around.y+x*Math.sin(t)+y*Math.cos(t)};
}
export function solveDeskLamp(angles={}){
  const lower=limitLampAngle('lower',angles.lower),upper=limitLampAngle('upper',angles.upper),shade=29+limitLampAngle('shade',angles.shade);
  const elbow=rotate(ELBOW,BASE,lower), hand=rotate(NECK,ELBOW,upper);
  const neck={x:hand.x+elbow.x-ELBOW.x,y:hand.y+elbow.y-ELBOW.y};
  const tip=rotate(BULB,NECK,shade),lens={x:neck.x+tip.x-NECK.x,y:neck.y+tip.y-NECK.y};
  const aim={x:-Math.sin(shade*RAD),y:Math.cos(shade*RAD)};
  const floorX=Math.max(-48,Math.min(176,lens.x+(151-lens.y)*aim.x/aim.y));
  const shadeGrip=rotate({x:94,y:24},NECK,shade);
  return {lower,upper,shade,elbow,neck,lens,aim,floorX,shadeGrip:{x:neck.x+shadeGrip.x-NECK.x,y:neck.y+shadeGrip.y-NECK.y}};
}
const tail=(a,b)=>Math.atan2(a.y-b.y,a.x-b.x)/RAD;
const wrap=degrees=>((degrees+540)%360)-180;
const pretty=n=>Number(n.toFixed(2));
const ignoreLampKey=event=>event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.getModifierState('AltGraph');

export function mountDeskLamp(rig,scene,hint){
  if(!rig||!scene||!hint)return;
  const q=s=>rig.querySelector(s),art=q('.desk-lamp-art'),power=q('#scene-lamp');
  const arms={lower:q('#lamp-lower-arm'),upper:q('#lamp-upper-arm'),shade:q('#lamp-adjustable-head')};
  const beam=q('#lamp-directed-beam'),floor=q('#lamp-floor-light'),gradient=q('#desk-lamp-beam');
  const handles=[...rig.querySelectorAll('[data-lamp-joint]')];
  const angles={lower:0,upper:0,shade:0};
  let pose,grab=null;
  function repaint(){
    pose=solveDeskLamp(angles);
    const {lower,upper,shade,elbow,neck,lens,aim,floorX,shadeGrip}=pose;
    arms.lower.setAttribute('transform',`rotate(${lower} 59 124)`);
    arms.upper.setAttribute('transform',`translate(${pretty(elbow.x-41)} ${pretty(elbow.y-79)}) rotate(${upper} 41 79)`);
    arms.shade.setAttribute('transform',`translate(${pretty(neck.x-94)} ${pretty(neck.y-44)}) rotate(${shade} 94 44)`);
    const end={x:floorX,y:151},startLeft={x:lens.x-aim.y*13,y:lens.y+aim.x*13},startRight={x:lens.x+aim.y*13,y:lens.y-aim.x*13};
    beam.setAttribute('d',`M${pretty(startLeft.x)} ${pretty(startLeft.y)} L${pretty(floorX-35)} 151 Q${pretty(floorX)} 163 ${pretty(floorX+36)} 151 L${pretty(startRight.x)} ${pretty(startRight.y)}Z`);
    for(const [k,v] of Object.entries({x1:lens.x,y1:lens.y,x2:end.x,y2:end.y}))gradient.setAttribute(k,pretty(v));
    floor.setAttribute('cx',pretty(floorX));
    // The upper arm and shade remain separate hit targets even on a phone.
    const grip={lower:{x:Math.max(18,elbow.x-13),y:elbow.y+20},upper:{x:(elbow.x+neck.x)/2,y:(elbow.y+neck.y)/2},shade:shadeGrip};
    for(const handle of handles){
      const part=handle.dataset.lampJoint,point=grip[part];
      handle.style.left=(100*point.x/132)+'%';handle.style.top=(100*point.y/170)+'%';
      const value=Math.round(angles[part]),[min,max]=lampStops[part];
      handle.setAttribute('aria-valuemin',min);handle.setAttribute('aria-valuemax',max);
      handle.setAttribute('aria-valuenow',value);
      handle.setAttribute('aria-valuetext',value===0?'Resting angle':Math.abs(value)+' degrees '+(value<0?'counterclockwise':'clockwise'));
    }
  }
  function local(event){
    const r=art.getBoundingClientRect();
    return {x:(event.clientX-r.left)*132/r.width,y:(event.clientY-r.top)*170/r.height};
  }
  function set(part,value){angles[part]=limitLampAngle(part,value);repaint();}
  for(const handle of handles){
    const part=handle.dataset.lampJoint,[min,max]=lampStops[part];
    handle.addEventListener('keydown',event=>{
      if(ignoreLampKey(event))return;
      const v={ArrowLeft:angles[part]-3,ArrowDown:angles[part]-3,ArrowRight:angles[part]+3,ArrowUp:angles[part]+3,Home:min,End:max,r:0,R:0}[event.key];
      if(v===undefined)return;
      event.preventDefault();set(part,v);
    });
    handle.addEventListener('pointerdown',event=>{
      if(grab||baseGrab||event.button!==0)return;
      event.preventDefault();handle.focus({preventScroll:true});
      const pivot=part==='lower'?BASE:part==='upper'?pose.elbow:pose.neck;
      grab={id:event.pointerId,part,pivot,start:tail(local(event),pivot),angle:angles[part]};
      handle.setPointerCapture(event.pointerId);rig.dataset.dragging=part;
    });
    handle.addEventListener('pointermove',event=>{
      if(grab?.id!==event.pointerId||grab.part!==part)return;
      set(part,grab.angle+wrap(tail(local(event),grab.pivot)-grab.start));
    });
    function release(event,reset){
      if(grab?.id!==event.pointerId||grab.part!==part)return;
      if(reset)set(part,grab.angle);
      grab=null;delete rig.dataset.dragging;
    }
    handle.addEventListener('pointerup',event=>release(event,false));
    handle.addEventListener('pointercancel',event=>release(event,true));
    handle.addEventListener('lostpointercapture',event=>release(event,false));
  }
  const base=q('.lamp-base-grip');
  let place={x:0,y:0},baseGrab=null;
  function moveBase(x,y){
    const sceneRect=scene.getBoundingClientRect(),rigRect=rig.getBoundingClientRect();
    if(!rigRect.width||!sceneRect.width)return;
    const atX=rigRect.left-sceneRect.left-place.x,atY=rigRect.top-sceneRect.top-place.y;
    const clamp=(n,min,max)=>Math.min(Math.max(min,n),Math.max(min,max));
    place={x:clamp(x,4-atX,sceneRect.width-rigRect.width-atX-4),y:clamp(y,4-atY,sceneRect.height-rigRect.height-atY-4)};
    rig.style.translate=`${place.x}px ${place.y}px`;
  }
  const fit=()=>{if(place.x||place.y)moveBase(place.x,place.y);};
  rig.ownerDocument.defaultView.addEventListener('resize',fit,{passive:true});
  if(base){
    base.addEventListener('pointerdown',event=>{
      if(grab||baseGrab||event.button!==0)return;
      event.preventDefault();base.focus({preventScroll:true});
      baseGrab={id:event.pointerId,x:event.clientX,y:event.clientY,place:{...place}};
      base.setPointerCapture(event.pointerId);rig.dataset.dragging='base';
    });
    base.addEventListener('pointermove',event=>{
      if(baseGrab?.id!==event.pointerId)return;
      moveBase(baseGrab.place.x+event.clientX-baseGrab.x,baseGrab.place.y+event.clientY-baseGrab.y);
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture'])base.addEventListener(type,event=>{
      if(baseGrab?.id!==event.pointerId)return;
      if(type==='pointercancel')moveBase(baseGrab.place.x,baseGrab.place.y);
      baseGrab=null;delete rig.dataset.dragging;
    });
    base.addEventListener('click',event=>{if(event.detail===0)moveBase(0,0);});
    base.addEventListener('keydown',event=>{
      if(ignoreLampKey(event))return;
      const step=event.shiftKey?24:8;
      const delta={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[event.key];
      if(delta){event.preventDefault();moveBase(place.x+delta[0],place.y+delta[1]);}
      else if(event.key.toLowerCase()==='r'){event.preventDefault();moveBase(0,0);}
    });

  }
  power.addEventListener('click',()=>{
    const on=power.getAttribute('aria-pressed')!=='true';
    power.setAttribute('aria-pressed',String(on));power.setAttribute('aria-label',on?'Turn the desk lamp off':'Turn the desk lamp on');
    scene.classList.toggle('lamp-lit',on);hint.textContent=on?'Drag the joints or shade to aim the light.':'The lamp is off. You can still adjust it.';
  });
  repaint();
}

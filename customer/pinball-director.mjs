// The finish photograph uses an isolated take. Orbit around the grapple,
// with both performers in the composition. Accept only clear sightlines.
import {obstacle,blocked,floorAt,clamp} from './pinball-rooms.mjs';

const turn=Math.PI/12;
export function lensPose(room,d,aspect=1){
  const f=d.execution,lens=d.lens;
  const yaw=f.yaw+f.turn+f.side*1.26+lens.angle;
  const lean=clamp(lens.rise,-.28,1.04);
  const reach=4.23+Math.max(0,1.17-aspect)*2.47;
  const focus=clamp(.53+(1-lens.span)*.34,.44,.84);
  // Keep the subject anchored as the camera swings, including after the
  // target has been removed. Floor and terrace height vary by contact.
  const x=d.x+(f.x+f.dx-d.x)*focus,z=d.z+(f.z+f.dz-d.z)*focus;
  const y=Math.max(d.y+1.36+(Math.min(f.h,d.y+2.2)-d.y-1.45)*.46,floorAt(room,x,z)+.48);
  let best,score=-Infinity;
  // Prefer a modest push in. For steep obstructions slide to the nearest
  // clear shoulder, then try a higher crane angle. No collision meshes move.
  for(let k=0;k<2;k++){
    const tilt=k===0?lean:Math.max(.72,lean),up=Math.tan(tilt),length=reach*Math.cos(tilt);
    for(let i=0;i<24;i++){
      const off=Math.ceil(i/2)*(i%2?-turn:turn);
      const a=yaw+off,dx=-Math.sin(a),dz=Math.cos(a);
      const limit=obstacle(room,x,z,y,dx,dz,up,length+.09,.19).t;
      const r=Math.min(length,limit-.09);
      if(r<.74)continue;
      const u=x+r*dx,v=z+r*dz,h=y+r*up;
      if(h<floorAt(room,u,v)+.23||blocked(room,u,v,.18,h-.18))continue;
      const distance=r/Math.cos(tilt);
      if(distance<1.58||Math.hypot(u-d.x,v-d.z,h-d.y-1.43)<.91||
        Math.hypot(u-f.x-f.dx,v-f.z-f.dz,h-f.h)<1.23)continue;
      const quality=Math.min(1,r/length)-Math.abs(off)*.24-k*.23;
      if(quality>score){
        const fov=clamp(Math.atan(.51*reach*lens.span/distance)*360/Math.PI,21,92);
        best={x:u,z:v,h,yaw:a,pitch:-tilt,back:r,fov};
        score=quality;
      }
      if(!i&&r>=length-.002||score>=1-(Math.abs(off)+turn)*.24-k*.23)break;
    }
    if(score>=.77)break;
  }
  return best;
}

export function createDirector(screen,update){
  const held=new Map();
  let active=false,angle=0,rise=.165,span=1,last;
  const rig=()=>active?{angle,rise,span}:null;
  function move(x=0,y=0,z=0){
    active=true;
    angle=Math.atan2(Math.sin(angle+x),Math.cos(angle+x));
    rise=clamp(rise+y,-.28,1.04);span=clamp(span*Math.exp(z),.37,1.44);
    update();
  }
  function reset(){
    active=true;angle=0;rise=.165;span=1;update();
  }
  function start(e){
    if(e.button!==0||e.target!==screen||held.size===2)return;
    e.preventDefault();
    held.set(e.pointerId,{x:e.clientX,y:e.clientY});
    screen.setPointerCapture(e.pointerId);
  }
  function drag(e){
    const p=held.get(e.pointerId);
    if(!p)return;
    const x=e.clientX,y=e.clientY;
    if(held.size===1){
      const k=4.6/Math.max(330,screen.clientWidth);
      move((p.x-x)*k,(y-p.y)*k*.68);
    }else{
      const q=Array.from(held.values()).find(a=>a!==p);
      const a=Math.hypot(q.x-p.x,q.y-p.y),b=Math.hypot(q.x-x,q.y-y);
      if(a>3&&b>3)move(0,0,Math.log(a/b));
    }
    p.x=x;p.y=y;
  }
  const end=e=>held.delete(e.pointerId);
  screen.onpointerdown=start;screen.onpointermove=drag;
  screen.onpointercancel=screen.onlostpointercapture=screen.onpointerup=end;
  screen.onwheel=e=>{
    if(!active||e.target!==screen||e.ctrlKey||e.metaKey)return;
    e.preventDefault();move(0,0,clamp(e.deltaY*(e.deltaMode?.021:.0014),-.32,.32));
  };
  function key(e){
    if(e.type!=='keydown'||e.metaKey||e.ctrlKey||e.altKey)return false;
    const k=e.key.toLowerCase();
    if(k==='o'){if(!e.repeat)toggle();return true;}
    if(!active)return false;
    const sign=k==='a'||k==='s'?-1:1;
    if(k==='a'||k==='d')move(sign*.095);
    else if(k==='w'||k==='s')move(0,sign*.069);
    else if(k==='-'||k==='='||k==='+')move(0,0,k==='-'?.088:-.088);
    else if(k==='0')reset();
    else return false;
    return true;
  }
  function pad(p,now){
    const axis=v=>Math.abs(v)>.24?(v-Math.sign(v)*.24)/.76:0;
    const x=axis(p.axes[2]),y=axis(p.axes[3]),z=axis(p.axes[1]);
    const dt=clamp((now-(last??now-16))/1000,0,.04);
    last=now;
    if(x||y||z&&active)move(-x*3.1*dt,y*2*dt,z*1.17*dt);
  }
  function toggle(){active=!active;update();}
  function off(){active=false;}
  return {key,pad,rig,toggle,off,reset,get active(){return active;}};
}

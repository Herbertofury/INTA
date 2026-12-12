import {obstacle,blocked,groundY,clamp} from './pinball-rooms.mjs';

// A diving guard with destructible foil. Reading the orange charge is the
// slow way in. A reflected dart or a head-on boot dash opens an earlier grab.
export const dangerFrame={hp:48,r:.86,pace:3.35,h:2.42,gap:2.88,tint:'#6ff3ff'};
export const atWing=(e,sign)=>{
  const w=sign*(1-.59*(e.fold||0));
  return {x:e.x+(1.59*w)*Math.cos(e.angle)-.6*Math.sin(e.angle),
    z:e.z-(1.59*w)*Math.sin(e.angle)-.6*Math.cos(e.angle),h:e.h+.61,sign};
};
export function dangerTargets(e){
  const p=[{x:e.x,z:e.z,h:e.h,r:e.r*.69,core:true},
    {x:e.x,z:e.z,h:e.h+.48,r:.29,core:true},
    {x:e.x,z:e.z,h:e.h-.76,r:.4}];
  for(const sign of [-1,1]){
    if((e.lost||0)&(sign<0?1:2))continue;
    p.push({...atWing(e,sign),r:.79-.28*(e.fold||0)});
  }
  return p;
}
function stun(e,d,duration){
  e.aim=null;e.swoop=null;
  e.stun=d.t+duration;e.fire=d.t+duration+.65;
  e.vx=e.vz=0;
}
export function sever(s,d,e,sign,value){
  const bit=sign<0?1:2;
  if(e.lost&bit)return;
  e.fray??=[0,0];
  const side=sign<0?0:1;
  if((e.fray[side]+=value)<8)return;
  e.lost=(e.lost||0)|bit;
  e.fell??=[-10,-10];e.fell[side]=d.t;
  const wing=atWing(e,sign);
  d.blasts.push({...wing,time:d.t,c:'#abfbff',score:850,r:.63});
  d.rings.push({...wing,time:d.t,r:1.73,c:'#ffb86c'});
  d.charge=Math.min(100,d.charge+32);s.score+=850*s.multiplier;
  stun(e,d,1.35);s.events.push({type:'deck-shear'});
}
export function disrupt(s,d,e,style){
  if(style==='deflect'){
    stun(e,d,2.16);e.parried=true;
    d.rings.push({x:e.x,z:e.z,h:e.h,time:d.t,r:2.21,c:'#ffd870'});
    s.events.push({type:'deck-stagger'});
  }
  if(!e.cracked&&e.hp<=e.max*.45){
    e.cracked=true;
    if(!e.parried)stun(e,d,1.14);
    s.events.push({type:'deck-breach'});
  }
}
function volley(s,d,e,aim){
  const spread=e.cracked?[-.38,-.2,0,.2,.38]:[-.22,0,.22];
  const speed=d.late?17:14;
  // Each wing emits from its own position. Severing one removes the
  // corresponding fan. The damaged chest retains a single counter-shot.
  for(const off of spread){
    if(off<0&&(e.lost&1)||off>0&&(e.lost&2))continue;
    const tip=off?atWing(e,Math.sign(off)):e;
    const heading=Math.atan2(aim.x-tip.x,aim.z-tip.z)+off;
    const len=Math.max(1,Math.hypot(aim.x-tip.x,aim.z-tip.z));
    d.orbs.push({type:'danger',source:e.i,x:tip.x,z:tip.z,h:tip.h,
      vx:Math.sin(heading)*speed,vz:Math.cos(heading)*speed,vy:(aim.h-tip.h)*speed/len,
      expires:d.t+3.4,dmg:d.late?18:14});
  }
  e.lastVolley=d.t;e.fire=d.t+(e.cracked?1.26:1.86);
  s.events.push({type:'deck-fan-shot'});
}
function dive(s,d,e,room,dt,damage){
  const p=e.swoop;
  const q=clamp((d.t-p.start)/p.duration,0,1);
  const travel=q*q*(3-2*q);
  const x=p.x+travel*p.dx,z=p.z+travel*p.dz;
  const h=groundY(room,x,z,.63)+2.12-.68*Math.sin(q*Math.PI);
  const bounds=blocked(room,x,z,.74,h-1.51);
  if(!bounds){
    e.vx=(x-e.x)/dt;e.vz=(z-e.z)/dt;
    e.x=x;e.z=z;e.h=h;
    if(!p.touched&&Math.hypot(d.x-x,d.z-z,d.y+1-h)<1.32){
      p.touched=true;
      damage(s,d,{vx:p.dx,vz:p.dz,dmg:d.late?25:19});
    }
  }
  if(q===1||bounds){
    e.dir=-e.dir;e.swoop=null;e.fire=d.t+1.03;
    if(bounds)stun(e,d,1.07);
    if(!p.touched&&d.respawn<=0){
      s.score+=325*s.multiplier;d.charge=Math.min(100,d.charge+12);
      s.events.push({type:'deck-dodge'});
    }
    d.rings.push({x:e.x,z:e.z,h:e.h-1.27,time:d.t,r:2.3,c:'#aee4ff'});
  }
}
export function dangerStep(s,d,e,room,dt,damage){
  if(e.swoop){dive(s,d,e,room,dt,damage);return;}
  const dx=d.x-e.x,dz=d.z-e.z,l=Math.hypot(dx,dz)||.001;
  const ux=dx/l,uz=dz/l;
  const face=e.aim?Math.atan2(e.aim.x-e.x,e.aim.z-e.z):Math.atan2(dx,dz);
  const delta=face-e.angle;
  e.angle+=clamp(Math.atan2(Math.sin(delta),Math.cos(delta)),-dt*4.1,dt*4.1);
  const opening=clamp((e.arrival-d.t)/1.85,0,1)||0;
  const h=groundY(room,e.x,e.z,.82)+(e.cracked?1.97:dangerFrame.h)+Math.sin(d.t*2.86)*.14+opening**2*.61;
  e.h+=(h-e.h)*(1-Math.exp(-dt*5));
  const clear=obstacle(room,e.x,e.z,e.h,dx,dz,d.y+1.19-e.h,1,.12).t>=.997;
  if(!e.aim){
    const range=e.cracked?3.25:7.55;
    const speed=dt*dangerFrame.pace*(e.cracked?1.2:1)*(opening?.074:1);
    const advance=clamp(.43*(l-range),-.69,1);
    const weave=e.dir*(.69*Math.cos(d.t*.74)+.45);
    const x=e.x+(ux*advance+uz*weave)*speed,z=e.z+(uz*advance-ux*weave)*speed;
    const bx=blocked(room,x,e.z,.85,e.h-1.44);
    if(!bx){e.vx=(x-e.x)/dt;e.x=x;}else e.vx=0;
    const bz=blocked(room,e.x,z,.85,e.h-1.44);
    if(!bz){e.vz=(z-e.z)/dt;e.z=z;}else e.vz=0;
    if((bx||bz)&&!(e.bumpUntil>d.t)){e.bumpUntil=d.t+.55;e.dir*=-1;}
    if(d.t>e.fire&&l<=27&&clear){
      const strike=(e.volley++%2===1||e.lost===3)&&l<14&&l>1.9;
      const duration=(strike?1.04:.81)*(e.cracked?.84:1);
      e.aim={x:d.x,z:d.z,h:d.y+1.18,duration,end:d.t+duration,strike};
      if(strike)s.events.push({type:'deck-diving'});
    }
  }else if(d.t>=e.aim.end){
    const aim=e.aim;e.aim=null;
    if(aim.strike){
      const x=aim.x-e.x,z=aim.z-e.z,dist=Math.hypot(x,z)||.01;
      const cut=Math.min(1+1.7/dist,15/dist);
      e.swoop={x:e.x,z:e.z,dx:x*cut,dz:z*cut,start:d.t,duration:.36+dist*.024};
      s.events.push({type:'deck-swoop'});
    }else volley(s,d,e,aim);
  }
  const tight=blocked(room,e.x+2.97*Math.cos(e.angle),e.z-2.97*Math.sin(e.angle),.7,e.h)
    ||blocked(room,e.x-2.97*Math.cos(e.angle),e.z+2.97*Math.sin(e.angle),.7,e.h);
  e.fold=(e.fold||0)+((tight?.86:0)-(e.fold||0))*(1-Math.exp(-dt*13));
}

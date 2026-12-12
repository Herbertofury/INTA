import {finishSide,blocked,clamp,floorAt,groundY,obstacle} from './pinball-rooms.mjs';

// An intact scout fits in the suit's tractor. Large frames require a
// broken shield, damage or a wave stun. Vertical reach matters on galleries.
export const breaks={
  danger:{name:'Wingbreaker',reward:4800,time:1.34},
  skate:{name:'Rotor wrench',reward:350,time:.67},
  sentinel:{name:'Split casing',reward:600,time:.79},
  lancer:{name:'Wing shear',reward:850,time:.81},
  warden:{name:'Crown crush',reward:1700,time:1.04}
};
export function available(d,e){
  if(e.type==='danger'&&e.elite)return e.hp>0&&(e.cracked||e.parried||e.lost===3||e.lost&&e.stun>d.t);
  return e.hp>0&&(e.type==='skate'||e.hp<=e.max*.5||e.stun>d.t||e.cracked);
}
export function grabTarget(d,room){
  if(d.execution||d.respawn>0)return null;
  let target=null,distance=Infinity;
  const u=Math.sin(d.yaw),v=-Math.cos(d.yaw);
  for(const e of d.drones){
    if(!available(d,e))continue;
    const x=e.x-d.x,z=e.z-d.z,h=e.h-d.y-1.4;
    const len=Math.hypot(x,z)||.01;
    const dot=(x*u+z*v)/len;
    // A short lock tolerates side drift between seeing the prompt and
    // pressing the key. It can never survive a blocked sightline.
    const locked=d.grab===e.i&&d.t<d.gripUntil;
    if(dot<(locked?.18:.67)||len>(locked?3.11:2.6)+e.r||Math.abs(h)>1.18+e.r*.46)continue;
    const cost=len*(1.4-dot)+Math.abs(h)*.48;
    if(cost>=distance)continue;
    if(obstacle(room,d.x,d.z,d.y+1.33,x,z,e.h-d.y-1.33,1,.14).t<.997)continue;
    distance=cost;target=e;
  }
  return target;
}
function smooth(t){const k=clamp(t,0,1);return k*k*(3-2*k);}

function begin(s,d,room,e){
  const x=e.x-d.x,z=e.z-d.z,reach=Math.hypot(x,z);
  const delta=Math.atan2(x,-z)-d.yaw;
  d.execution={time:d.t,progress:0,type:e.type,id:e.i,score:0,spent:false,
    x:d.x,z:d.z,dx:x,dz:z,h:e.h,range:reach,
    side:finishSide(room,d,Math.atan2(x,-z)),ratio:Math.max(0,1-(.64+e.r)/reach),yaw:d.yaw,turn:Math.atan2(Math.sin(delta),Math.cos(delta)),pitch:d.pitch};
  const end=d.t+breaks[e.type].time;
  e.stun=end;e.aim=null;e.breakAt=null;e.swoop=null;
  d.vx=d.vz=d.heat=d.zoom=0;
  d.safe=Math.max(d.safe,end+.25);d.grab=null;
  s.events.push({type:'deck-grab'});
}

// Synchronized, short physical pull. The drone is removed exactly once
// through the normal kill pipeline. No off-screen hits, floor teleports or
// lingering invulnerability on a camera change, pause or interruption.
export function salvage(s,d,room,k,dt,hit){
  const active=k.tapRip||k.rip&&!d.ripHeld;
  d.ripHeld=!!k.rip;
  if(!d.execution&&active){
    const target=grabTarget(d,room);
    if(target)begin(s,d,room,target);
  }
  const f=d.execution;
  if(!f)return false;
  const profile=breaks[f.type];
  f.progress=clamp((d.t-f.time)/profile.time,0,1);
  const t=f.progress,lunge=smooth(t/.32);
  d.yaw=f.yaw+f.turn*lunge;
  d.pitch=f.pitch*(1-lunge)+clamp(Math.atan2(f.h-d.y-1.55,f.range),-.33,.33)*lunge;
  const scale=f.ratio*lunge;
  const x=f.x+f.dx*scale,z=f.z+f.dz*scale;
  if(!blocked(room,x,z,.36,d.y+.08)){
    d.x=x;d.z=z;
    if(d.grounded)d.y=groundY(room,x,z,.3599);
  }
  const e=d.drones.find(e=>e.i===f.id);
  if(!f.spent&&(!e||e.hp<=0)){d.execution=null;return false;}
  if(!f.spent){
    e.angle=Math.atan2(d.x-e.x,d.z-e.z);
    e.h=f.h+(d.y+1.49-f.h)*lunge*.67;
    if(t>=.48){
      if(e.type==='danger')f.remnant={...e};
      hit(s,d,e,e.hp,'#ff9d66','salvage');
      f.spent=true;d.finishes++;
      d.drones.splice(d.drones.indexOf(e),1);
      d.shield=Math.min(100,d.shield+24);d.dash=0;d.cool=0;
      d.overdrive=d.t+4;d.reclaimed+=e.type==='danger'?8:e.type==='warden'?4:2;
      f.score=profile.reward*s.multiplier*d.streak;s.score+=f.score;
      d.lastBreak={x:e.x,y:e.h,z:e.z,r:e.r,time:d.t,yaw:d.yaw,name:profile.name,score:f.score,type:e.type};
      d.wrecks.push({...d.lastBreak,floor:floorAt(room,e.x,e.z),seed:e.i});
      if(d.wrecks.length>6)d.wrecks.shift();
      d.rings.push({x:e.x,z:e.z,h:d.y+.048,time:d.t,r:3.73,c:'#ff7242'});
      s.events.push({type:'deck-rip',style:profile.name,score:f.score});
    }
  }
  d.step+=dt*lunge;
  if(t>=1)d.execution=null;
  return true;
}

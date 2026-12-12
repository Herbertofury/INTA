import {wingman} from './pinball-companion.mjs';
import {dockSortie} from './pinball-flight-log.mjs';
import {settleDuel,wardHit,linkUp,stepLinks} from './pinball-duel.mjs';
import {dangerFrame,dangerStep,dangerTargets,sever,disrupt} from './pinball-danger.mjs';
import {grabTarget,salvage} from './pinball-salvage.mjs';
// The cabinet stays frozen from dismount through re-entry. World coordinates
// are in metres. This solver also drives the top-down accessibility view.
import {blocked,clamp,floorAt,groundY,hatch,obstacle,roomFor,sightPitch} from './pinball-rooms.mjs';

export const tools={
  pulse:{name:'Pulse coil',color:'#63ffeb',period:.107,hit:2},
  lance:{name:'Ion lance',color:'#ffcf56',period:.35,hit:7},
  fan:{name:'Arc spreader',color:'#ff9464',period:.24,hit:2},
  bank:{name:'Prism driver',color:'#ff82d2',period:.146,hit:3},
  chain:{name:'Storm link',color:'#94bcff',period:.18,hit:3}
};
export const frames={
  danger:dangerFrame,
  skate:{hp:5,r:.54,pace:3.7,gap:2.9,h:1.58,tint:'#ff5c45'},
  sentinel:{hp:8,r:.72,pace:2.1,gap:3.4,h:2,tint:'#ff3874'},
  lancer:{hp:6,r:.58,pace:1.87,gap:3.7,h:3.12,tint:'#ffa941'},
  warden:{hp:22,r:1.07,pace:2.3,gap:2.64,h:2.45,tint:'#e96cff'}
};
export function dismount(table){
  if(table.deck||!table.fleet)return;
  const gear=table.fleet.challenge?{}:{...table.siege.upgrades};
  const d=table.deck={gear,barrier:gear.shield||0,
    finishes:0,reclaimed:0,wrecks:[],grab:null,execution:null,fit:table.fit,
    late:table.fleet.index===2,t:0,x:hatch.x,z:hatch.z-3,y:0,yaw:0,pitch:0,vx:0,vz:0,vy:0,
    shield:100,hurt:-5,heat:0,safe:1.2,charge:100,pulse:-5,dash:0,dashHeld:false,
    step:0,camera:table.fleet.camera??'first',cool:0,streak:0,lastKill:-10,
    weapon:table.siege.armament||'pulse',serial:0,shots:0,kills:0,respawn:0,falls:0,
    hitAt:-3,boot:-3,flash:-3,orbs:[],blasts:[],traces:[],drones:[],marks:[],rings:[],
    lastCell:-5,wave:0,guard:0,stun:0,breakers:[],motors:[],bonus:0,overdrive:-10,jumpHeld:false,grounded:true,
    parries:0,critical:0,parryAt:-9,coreAt:-9,zoom:0,stepAt:0,jumpAt:-1,spring:null,landAt:-3
  };
  const room=roomFor(d);
  d.cells=room.cells.map(([x,z],i)=>({x,z,i,y:floorAt(room,x,z)}));
  // A spring can carry the player through its airborne motor core. Each
  // charge is single-use and follows the diver back into table combat.
  d.motors=room.springs.map(([x,z])=>({x,z,h:floorAt(room,x,z)+4.42}));
  spawn(d,room,room.patrols);
  spawn(d,room,[['danger',d.late?-1.17:1.08,d.late?-3.15:-1.32]]);
  const danger=d.drones.at(-1);
  danger.fire=d.late?2.68:3.5;
  danger.h+=.61;danger.arrival=d.t+1.85;danger.elite=d.late;
  if(d.late)danger.hp=danger.max=64;
  table.events.push({type:'dismount'});
}
function spawn(d,room,group){
  for(const [type,x,z] of group){
    const f=frames[type],i=d.serial++;
    const h=f.h+floorAt(room,x,z);
    d.drones.push({i,type,x,z,h,r:f.r,hp:f.hp,max:f.hp,spawn:d.t,dir:i%2?-1:1,
      fire:d.t+1.35+.37*(i%6),hurt:-5,windup:0,aim:null,volley:0,stun:0,angle:Math.atan2(d.x-x,d.z-z)});
  }
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function sight(room,x,z,y,u,v,h,r=0){
  return obstacle(room,x,z,y,u-x,v-z,h-y,1,r).t>=.999;
}
function mark(d,e,n,color,kill){
  d.marks.push({x:e.x,z:e.z,h:e.h,time:d.t,n,color,kill});
  if(d.marks.length>20)d.marks.shift();
}
function hit(s,d,e,amount,color,style){
  if(e.hp<=0)return;
  if(e.ward&&wardHit(s,d,e,style))return;
  e.hp-=amount;e.hurt=d.hitAt=d.t;
  d.lastStyle=style;
  mark(d,e,amount,color,e.hp<=0);
  if(e.hp>0){
    if(e.type==='danger'){
      disrupt(s,d,e,style);
      if(d.duel)linkUp(s,d,e);
    }
    if(e.type==='warden'&&!e.cracked&&e.hp<=Math.ceil(e.max*.65)){
      e.cracked=true;e.breakAt=d.t+1.14;e.aim=null;e.fire=e.breakAt+.52;
      s.events.push({type:'deck-wind'});
    }
    return;
  }
  d.streak=d.t-d.lastKill<2.25?Math.min(8,d.streak+1):1;
  d.lastKill=d.t;d.kills++;
  d.charge=Math.min(100,d.charge+17);
  if(d.gear.siphon)d.shield=Math.min(100,d.shield+3*d.gear.siphon);
  if(d.gear.shatter&&style!=='fragment'){
    // One ricochet target per rank. Only the initial destruction can trigger
    // fragments, so a tightly clustered wave cannot recurse indefinitely.
    const room=roomFor(d),seen=new Set([e.i]);
    for(let j=0;j<d.gear.shatter;j++){
      const next=closest(room,d,e.x,e.z,e.h,8.5,false,seen);
      if(!next)break;
      seen.add(next.i);
      trace(d,e.x,e.z,e.h,next.x,next.z,next.h,'#ffb657','arc');
      hit(s,d,next,3,'#ffb657','fragment');
    }
  }
  if(e.type==='danger'){
    d.guard++;d.dangerWon=true;d.bonus++;d.shield=Math.min(100,d.shield+18);
    s.events.push({type:'deck-flight'});
  }
  if(e.type==='warden'){d.guard++;d.shield=Math.min(100,d.shield+30);}
  const reward=(e.type==='danger'?3200:e.type==='warden'?1200:150)*d.streak*s.multiplier;
  if(style!=='salvage')d.blasts.push({x:e.x,z:e.z,h:e.h,r:e.r,time:d.t,c:frames[e.type].tint,score:reward});
  s.score+=reward;
  s.events.push({type:'deck-kill'});
}
function trace(d,x,z,h,u,v,y,color,style,miss=false){
  d.traces.push({x,z,h,u,v,y,time:d.t,color,style,miss});
}
function closest(room,d,x,z,h,reach,preferFront,except){
  let found,best=Infinity;
  for(const e of d.drones){
    if(e.hp<=0||except?.has(e.i))continue;
    const dx=e.x-x,dz=e.z-z,dy=e.h-h;
    const range=Math.hypot(dx,dy,dz);
    if(range>=reach)continue;
    const dot=preferFront?(dx*Math.sin(d.yaw)-dz*Math.cos(d.yaw))/(range||1):0;
    const cost=range*(1-.5*dot);
    if(cost<best&&sight(room,x,z,h,e.x,e.z,e.h)){found=e;best=cost;}
  }
  return found;
}
const hitVolumes=e=>e.type==='danger'?dangerTargets(e):[e];
function shoot(s,d,k,room){
  const spec=tools[d.weapon],gear=d.gear;
  const color=spec.color;
  const eye=d.y+1.55,auto=!k.tapFire&&(k.auto||!k.manual);
  let yaw=d.yaw,pitch=auto?d.pitch:sightPitch(room,d,hitVolumes);
  const assist=auto&&closest(room,d,d.x,d.z,eye,46,true);
  if(assist){
    yaw=Math.atan2(assist.x-d.x,d.z-assist.z);
    pitch=Math.atan2(assist.h-eye,distance(d,assist));
  }
  d.heat=1;d.cool=spec.period/(1+.06*(gear.vent||0)+(d.t<d.overdrive?.47:0));d.shots++;
  s.events.push({type:'deck-'+d.weapon});
  const focus=d.weapon==='lance',links=d.weapon==='chain';
  const beams=d.weapon==='fan'?(gear.split?[-.28,-.19,-.092,0,.092,.19,.28]:[-.19,-.092,0,.092,.19]):
    gear.split?[0,d.shots%2?-.116:.116]:[0];
  for(const spread of beams){
    const off=spread*(1-.46*d.zoom);
    let dx=Math.sin(yaw+off)*Math.cos(pitch),dz=-Math.cos(yaw+off)*Math.cos(pitch),dy=Math.sin(pitch);
    let x=d.x,z=d.z,h=eye,reach=55;
    const pass=new Set();
    // Ray/sphere intersection sorted against the first piece of cover.
    // Ricochets use the actual surface normal and get one extra point per bank.
    for(let n=0;n<5;n++){
      const wall=obstacle(room,x,z,h,dx,dz,dy,reach);
      let t=wall.t,victim,perfect=false,wing=0;
      for(const e of d.drones){
        if(e.hp<=0||pass.has(e.i))continue;
        const parts=hitVolumes(e);
        for(const part of parts){
          const u=part.x-x,v=part.z-z,w=part.h-h,along=u*dx+v*dz+w*dy;
          if(along<0)continue;
          const radial=(part.r+Math.min(.21,along*.009))**2-(u*u+v*v+w*w-along*along);
          if(radial<0)continue;
          const at=Math.max(.001,along-Math.sqrt(radial));
          if(at<t){
            t=at;victim=e;wing=part.sign||0;
            perfect=!auto&&off===0&&(part===e||part.core)&&(u*u+v*v+w*w-along*along)<(part.r*.41)**2;
          }
        }
      }
      const u=x+t*dx,v=z+t*dz,w=h+t*dy;
      trace(d,x+(n?0:.22*Math.cos(d.yaw)),z+(n?0:.22*Math.sin(d.yaw)),h-(n?0:.21),u,v,w,color,d.weapon,!victim&&t===reach);
      reach-=t;
      if(victim){
        pass.add(victim.i);
        const amount=spec.hit+(d.weapon==='bank'?n:0)+(gear.capacitor||0);
        if(wing&&!victim.links)sever(s,d,victim,wing,amount);
        if(victim.ward&&wardHit(s,d,victim))break;
        if(perfect){
          d.coreAt=d.t;d.critical++;
          d.charge=Math.min(100,d.charge+7);
          s.events.push({type:'deck-core'});
        }
        hit(s,d,victim,amount+(perfect?Math.ceil(spec.hit*.66):0),perfect?'#ffdc7c':color,d.weapon);
        if(links){
          for(let i=0;i<2;i++){
            const e=closest(room,d,victim.x,victim.z,victim.h,8.8,false,pass);
            if(!e)break;
            trace(d,victim.x,victim.z,victim.h,e.x,e.z,e.h,color,'arc');
            pass.add(e.i);hit(s,d,e,2,color,'chain');victim=e;
          }
        }
        if(!focus)break;
      }else if(d.weapon==='bank'&&n<2&&(wall.nx||wall.nz)){
        const reflect=2*(dx*wall.nx+dz*wall.nz);
        dx-=reflect*wall.nx;dz-=reflect*wall.nz;
      }else break;
      if(reach<.1)break;
      x=u+dx*.025;z=v+dz*.025;h=w+dy*.025;
    }
  }
}
function pulse(s,d,room){
  d.pulse=d.t;d.charge=0;d.orbs.length=0;d.breakers.length=0;
  d.rings.push({x:d.x,z:d.z,h:d.y+.25,time:d.t,r:12,c:'#7af8ef'});
  for(const e of d.drones){
    if(distance(d,e)>12||!sight(room,d.x,d.z,d.y+1.35,e.x,e.z,e.h))continue;
    hit(s,d,e,6,'#a1fffa','pulse');
    e.stun=d.t+.85;e.aim=null;e.swoop=null;e.breakAt=null;e.fire=Math.max(e.fire,d.t+1.3);
  }
  s.events.push({type:'deck-wave'});
}
function move(s,d,k,room,dt){
  d.zoom+=((k.sight?1:0)-d.zoom)*(1-Math.exp(-dt*18));
  d.yaw+=(k.turn||0)*dt*2.65*(1-d.zoom*.48);
  d.pitch=clamp(d.pitch+(k.tilt||0)*dt*1.6*(1-d.zoom*.48),-1.22,1.22);
  const f=clamp((k.forward||0)-(k.backward||0)+(k.stickZ||0),-1,1);
  const side=clamp((k.right?1:0)-(k.left?1:0)+(k.stickX||0),-1,1);
  const c=Math.cos(d.yaw),q=Math.sin(d.yaw),scale=Math.max(1,Math.hypot(f,side));
  const dx=(side*c+f*q)/scale,dz=(side*q-f*c)/scale;
  if((k.charge||k.tapDash)&&!d.dashHeld&&d.dash<=0){
    d.dash=.98;d.boostX=(side||f)?dx:q;d.boostZ=(side||f)?dz:-c;
    d.safe=Math.max(d.safe,d.t+.21);
    d.rings.push({x:d.x,z:d.z,h:d.y+.06,time:d.t,r:2.9,c:'#7af8ef'});
    s.events.push({type:'deck-dash'});
  }
  d.dashHeld=k.charge;d.dash=Math.max(0,d.dash-dt*(d.dash>.81?1:1+.25*(d.fit?.rush||0)));
  const boost=d.dash>.81;
  const accel=1-Math.exp(-dt*(boost?46:d.grounded?23:14));
  const thrust=23+2.1*(d.gear.vector||0);
  d.vx+=((boost?d.boostX*thrust:dx*8.7)-d.vx)*accel;
  d.vz+=((boost?d.boostZ*thrust:dz*8.7)-d.vz)*accel;
  if(d.grounded)d.stepAt=d.t;
  if((k.jump||k.tapJump)&&!d.jumpHeld){
    if(d.fit?.leap&&!d.grounded&&d.t-d.stepAt>=.085&&!d.leaped){
      d.leaped=true;d.vy=9;d.jumpAt=-1;
      d.rings.push({x:d.x,z:d.z,h:d.y,time:d.t,r:1.75,c:'#d99aff'});
      s.events.push({type:'deck-hop'});
    }else d.jumpAt=d.t;
  }
  if(d.t-d.jumpAt<.11&&d.t-d.stepAt<.085){
    d.jumpAt=d.stepAt=-1;
    d.vy=9;d.grounded=false;
    s.events.push({type:'deck-hop'});
  }
  d.jumpHeld=k.jump;
  const x=d.x+d.vx*dt,z=d.z+d.vz*dt;
  if(!blocked(room,x,d.z,.36,d.y+.08))d.x=x;else d.vx=0;
  if(!blocked(room,d.x,z,.36,d.y+.08))d.z=z;else d.vz=0;
  const floor=groundY(room,d.x,d.z,.3599);
  if(d.grounded&&d.y-floor>.2)d.grounded=false;
  if(!d.grounded){d.vy-=21*dt;d.y+=d.vy*dt;}
  if(d.y<=floor||d.grounded){
    if(!d.grounded&&d.vy< -4){d.landAt=d.t;s.events.push({type:'deck-land'});}
    d.y=floor;d.vy=0;d.grounded=true;d.leaped=false;
  }
  d.step+=Math.hypot(d.vx,d.vz)*dt;
  // Edge-trigger a jump plate. Resting on a plate must not repeatedly
  // throw someone into the air after the first landing.
  if(d.spring&&(d.x-d.spring[0])**2+(d.z-d.spring[1])**2>1.32)d.spring=null;
  if(d.grounded&&!d.spring)for(const spring of room.springs){
    const [a,b]=spring;
    if((d.x-a)**2+(d.z-b)**2>1)continue;
    d.spring=spring;d.stepAt=-1;d.boot=d.t;d.vy=12.7;d.grounded=false;d.dash=0;
    d.rings.push({x:a,z:b,h:d.y+.03,time:d.t,r:3,c:'#ffc35b'});
    s.events.push({type:'deck-hop'});break;
  }
}
function patrol(s,d,e,room,dt){
  if(e.hp<=0||e.stun>d.t)return;
  const kind=e.type,f=frames[kind],big=kind==='warden',sniper=kind==='lancer',scout=kind==='skate';
  const range=distance(d,e)||.01;
  const ex=(d.x-e.x)/range,ez=(d.z-e.z)/range;
  if(d.dash>.81&&range<e.r+1.13&&Math.abs(e.h-d.y-1)<2){
    hit(s,d,e,7+3*(d.gear.impact||0),'#ffcb4f','dash');e.stun=Math.max(e.stun,d.t+(kind==='danger'?1.02:.45));e.aim=null;e.breakAt=null;e.swoop=null;
    return;
  }
  if(kind==='danger'){dangerStep(s,d,e,room,dt,damage);return;}
  e.angle=Math.atan2(ex,ez);
  if(big&&e.breakAt){
    if(d.t>=e.breakAt){
      d.breakers.push({x:e.x,z:e.z,start:d.t,r:0,passed:false});
      e.breakAt=null;s.events.push({type:'deck-crash'});
    }
    return;
  }
  const advance=clamp((range-(scout?4.1:sniper?15:9))*.38,-.7,1);
  const side=Math.sin(d.t*.94+e.i*1.9)*.81*e.dir;
  const pace=f.pace*dt*(e.aim?.14:1);
  let x=e.x+(ex*advance+ez*side)*pace,z=e.z+(ez*advance-ex*side)*pace;
  for(const other of d.drones){
    if(e===other)continue;
    const l=distance(e,other);
    if(l<e.r+other.r+.38&&l>.001){x+=(e.x-other.x)/l*dt*2;z+=(e.z-other.z)/l*dt*2;}
  }
  e.vx=(x-e.x)/dt;e.vz=(z-e.z)/dt;
  if(!blocked(room,x,e.z,e.r*.92,e.h-.26))e.x=x;
  if(!blocked(room,e.x,z,e.r*.92,e.h-.26))e.z=z;
  const hover=groundY(room,e.x,e.z,e.r*.9)+f.h+Math.sin(d.t*2.3+e.i)*.29;
  e.h+=(hover-e.h)*(1-Math.exp(-dt*6));
  if(!e.aim&&d.t>e.fire&&range<=(sniper?35:26)&&sight(room,e.x,e.z,e.h,d.x,d.z,d.y+1)){
    const time=sniper?.99:big?.8:scout?.46:.65;
    e.aim={x:d.x,z:d.z,h:d.y+1.08,end:d.t+time,duration:time};
  }
  if(!e.aim||d.t<e.aim.end)return;
  const {x:ax,z:az,h:ah}=e.aim;
  const aim=Math.atan2(ax-e.x,az-e.z);
  const speed=(sniper?22:big?13:scout?11:9.7)*(d.late?1.13:1);
  const fan=big?[-.3,-.15,0,.15,.3]:kind==='sentinel'?[-.145,0,.145]:[0];
  for(const off of fan){
    const vy=(ah-e.h)*speed/Math.max(1,Math.hypot(ax-e.x,az-e.z));
    d.orbs.push({x:e.x,z:e.z,h:e.h,vx:Math.sin(aim+off)*speed,vz:Math.cos(aim+off)*speed,vy,
      expires:d.t+4,source:e.i,dmg:sniper?22:big?18:12,type:kind});
  }
  if(big&&e.hp<f.hp*.5&&e.volley++%2===0)e.fire=d.t+.22;
  else e.fire=d.t+f.gap*(d.late?.74:1);
  e.aim=null;s.events.push({type:'deck-enemy'});
}
// A timed dash bats live pulses back into the formation. The returning
// shot remains physical, so cover can still intercept it.
function deflect(s,d,room,o){
  const target=d.drones.find(e=>e.i===o.source&&e.hp>0&&sight(room,o.x,o.z,o.h,e.x,e.z,e.h))
    ||closest(room,d,o.x,o.z,o.h,46,false);
  const speed=Math.max(29,Math.hypot(o.vx,o.vz,o.vy)*1.55);
  const x=target?target.x+.08*(target.vx||0)-o.x:-o.vx;
  const z=target?target.z+.08*(target.vz||0)-o.z:-o.vz;
  const y=target?target.h-o.h:-o.vy;
  const k=speed/(Math.hypot(x,z,y)||1);
  Object.assign(o,{vx:x*k,vz:z*k,vy:y*k,expires:d.t+1.8,friendly:true});
  if(d.fit?.return){o.dmg=2*Math.ceil(o.dmg*.5)*2;d.dash=0;}
  if(d.t-d.parryAt>.12){
    d.rings.push({x:d.x,z:d.z,h:d.y+.42,time:d.t,r:3.1,c:'#fff080'});
    s.events.push({type:'deck-parry'});
  }
  d.parries++;d.parryAt=d.t;d.charge=Math.min(100,d.charge+14);s.score+=150*s.multiplier;
}

function damage(s,d,orb){
  if((d.duel&&d.dangerWon)||d.safe>d.t||d.t-d.hurt<.36)return;
  if(d.barrier>0){
    d.barrier--;d.safe=d.t+.38;
    d.rings.push({x:d.x,z:d.z,h:d.y+.7,time:d.t,r:2.65,c:'#69faff'});
    s.events.push({type:'deck-block'});return;
  }
  d.shield=Math.max(0,d.shield-Math.max(1,orb.dmg-2*(d.fit?.guard||0)));d.hurt=d.t;d.streak=0;
  d.incoming=Math.atan2(-orb.vx,orb.vz);
  s.events.push({type:'deck-hurt'});
  if(d.shield===0){
    if(d.duel){d.falls++;d.safe=Infinity;return;}
    Object.assign(d,{x:0,y:0,z:hatch.z-3,vx:0,vy:0,vz:0,yaw:0,pitch:0,dash:0,charge:100,
      grounded:true,shield:100,respawn:1.35,orbs:[],breakers:[],safe:d.t+3,falls:d.falls+1});
  }
}
function hazards(s,d,room){
  for(let i=d.breakers.length-1;i>=0;i--){
    const shock=d.breakers[i];
    shock.r=(d.t-shock.start)*11.8;
    if(shock.r>25){d.breakers.splice(i,1);continue;}
    const range=distance(d,shock);
    if(shock.passed||shock.r+.32<range)continue;
    // A pulse crosses the player's position only once. A raised deck, cover,
    // a boot jump or a correctly timed dash can all spare the suit.
    shock.passed=true;
    const ground=floorAt(room,d.x,d.z);
    if(d.y-ground>.54||d.dash>.81){
      d.charge=Math.min(100,d.charge+16);
      s.score+=225*s.multiplier;
      s.events.push({type:'deck-dodge'});
    }else if(sight(room,shock.x,shock.z,floorAt(room,shock.x,shock.z)+.38,d.x,d.z,ground+.38)){
      damage(s,d,{dmg:24,vx:d.x-shock.x,vz:d.z-shock.z});
      if(d.respawn>0)return;
    }
  }
  for(let i=d.motors.length-1;i>=0;i--){
    const m=d.motors[i];
    if(d.grounded||Math.abs(d.y+1.18-m.h)>.51||distance(m,d)>1.41)continue;
    d.motors.splice(i,1);d.bonus++;d.cacheAt=d.t;d.overdrive=Math.max(d.overdrive||0,d.t+6);
    d.shield=Math.min(100,d.shield+12);d.charge=Math.min(100,d.charge+25);
    d.rings.push({x:m.x,z:m.z,h:m.h,time:d.t,r:4.22,c:'#ffdb63'});
    s.score+=450*s.multiplier;
    s.events.push({type:'deck-motor'});
  }
}
function takeCell(s,d,room,cell){
  d.lastCell=d.t;d.wave++;d.flash=d.t;
  d.rings.push({x:cell.x,z:cell.z,h:cell.y+.07,time:d.t,r:5.8,c:'#6bffbc'});
  s.score+=500*s.multiplier;d.shield=Math.min(100,d.shield+20);
  d.charge=Math.min(100,d.charge+35);d.dash=0;
  if(d.gear.magazine)d.overdrive=Math.max(d.t,d.overdrive||0)+2*d.gear.magazine;
  s.events.push({type:'deck-cell'});
  spawn(d,room,room.reserve[d.wave-1]);
}
export function stepDeck(s,dt,k){
  const q=s.deck.duel;
  if(q?.preview||q?.result)return;
  stepEncounter(s,dt,q?.hit?{}:k);
  if(q)settleDuel(s);
}
function stepEncounter(s,dt,k){
  const d=s.deck,room=roomFor(d);
  d.t+=dt;
  if(d.respawn>0){d.respawn=Math.max(0,d.respawn-dt);return;}
  while(d.wrecks.length&&d.wrecks[0].time<d.t-13)d.wrecks.shift();
  if(salvage(s,d,room,k,dt,hit)){
    // Keep effects and the rest of the encounter on the same simulation
    // clock while suppressing conflicting aim, fire and exit requests.
    k={};
  }else move(s,d,k,room,dt);
  if(d.duel?.links)stepLinks(s,d);
  d.cool-=dt;d.heat=Math.max(0,d.heat-dt*8);
  d.charge=Math.min(100,d.charge+dt*(3.2+2*(d.fit?.charge||0)+1.5*(d.gear.feed||0)));
  if(d.gear.escort)wingman(d,room,d.gear.escort,closest,(pod,e)=>{
    trace(d,pod.x,pod.z,pod.h,e.x,e.z,e.h,'#70ffca','arc');
    hit(s,d,e,2,'#70ffca','pod');
    s.events.push({type:'deck-pod'});
  });
  if((k.fire||k.tapFire)&&d.cool<=0)shoot(s,d,k,room);
  if((k.nova||k.tapWave)&&!d.pulseHeld&&d.charge>=100)pulse(s,d,room);
  d.pulseHeld=!!k.nova;
  for(let i=d.drones.length-1;i>=0;i--){
    const e=d.drones[i];
    patrol(s,d,e,room,dt);
    if(e.hp<=0)d.drones.splice(i,1);
    if(d.respawn>0)return;
  }
  for(let i=d.orbs.length-1;i>=0;i--){
    const o=d.orbs[i];
    // At 120 Hz a lance can move up to .21 metres in one update. Sweep
    // against the room before stepping to avoid hits through thin cover.
    if(d.t>o.expires||obstacle(room,o.x,o.z,o.h,o.vx,o.vz,o.vy,dt,.07).t<dt){
      d.orbs.splice(i,1);continue;
    }
    o.x+=o.vx*dt;o.z+=o.vz*dt;o.h+=o.vy*dt;
    if(o.friendly){
      // A dart already on the way must not cancel a locked finisher.
      const victim=d.drones.find(e=>e.i!==d.execution?.id&&e.hp>0&&Math.hypot(e.x-o.x,e.z-o.z,e.h-o.h)<e.r+.34);
      if(victim){
        hit(s,d,victim,Math.ceil(o.dmg*.5),'#ffea70','deflect');
        d.orbs.splice(i,1);
      }
      continue;
    }
    if(d.dash>.81&&Math.hypot(o.x-d.x,o.z-d.z,o.h-d.y-1)<1.75){
      deflect(s,d,room,o);continue;
    }
    if(Math.hypot(o.x-d.x,o.z-d.z)<.63&&o.h>d.y-.14&&o.h<d.y+1.94){
      d.orbs.splice(i,1);damage(s,d,o);
      if(d.respawn>0)return;
    }
  }
  hazards(s,d,room);
  if(d.respawn>0)return;
  while(d.traces.length&&d.traces[0].time<=d.t-.146)d.traces.shift();
  while(d.blasts.length&&d.blasts[0].time<d.t-.69)d.blasts.shift();
  while(d.rings.length&&d.rings[0].time<d.t-.52)d.rings.shift();
  while(d.marks.length&&d.marks[0].time<d.t-.56)d.marks.shift();
  const next=grabTarget(d,room)?.i??null;
  if(next!==d.grab||d.t>=d.gripUntil)d.gripUntil=d.t+.45;
  d.grab=next;
  if(d.execution||d.duel)return;
  for(let i=d.cells.length-1;i>=0;i--){
    const cell=d.cells[i];
    if(distance(cell,d)>1.36||d.y>cell.y+2.7)continue;
    d.cells.splice(i,1);takeCell(s,d,room,cell);
  }
  if(!d.cells.length&&distance(d,hatch)<1.55&&d.y<2){
    dockSortie(s,d);
    s.deck=null;s.siege.flux=100;s.saveUntil=s.t+8;
    s.fleet.fuel=(s.fleet.fuel||0)|(1<<s.fleet.index);
    const repair=d.guard*15+(d.falls===0?5:0);
    s.siege.hull=Math.min(s.siege.maxHull,s.siege.hull+repair);
    s.siege.overload=(s.siege.overload||0)+d.bonus*6+d.reclaimed;
    s.events.push({type:'refuelled',repair,kills:d.kills,overload:d.bonus*6+d.reclaimed});
  }
}

// Shared plan view. Preserve the room's aspect on phone displays.
export function plotDeck(ctx,d,u,v,size){
  const room=roomFor(d),scale=size/(Math.max(room.width*2,room.back-room.front)+3);
  ctx.save();ctx.translate(u,v);ctx.scale(scale,scale);ctx.translate(0,-(room.back+room.front)/2);
  const dot=(x,z,r,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,z,r,0,Math.PI*2);ctx.fill();};
  const line=(x,z,u,v,c,w)=>{ctx.beginPath();ctx.moveTo(x,z);ctx.lineTo(u,v);ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke();};
  ctx.fillStyle=room.colors.shadow;ctx.fillRect(-room.width,room.front,room.width*2,room.back-room.front);
  ctx.fillStyle='#8bbced28';ctx.fillRect(-room.width,room.front,room.width*2,room.ramp[0]-room.front);
  ctx.strokeStyle='#7eafbf';ctx.lineWidth=.12;ctx.strokeRect(-room.width,room.front,room.width*2,room.back-room.front);
  for(let x=-room.width;x<room.width;x+=4)line(x,room.front,x,room.back,'#a5d6ff29',.068);
  for(let z=room.front;z<room.back;z+=4)line(-room.width,z,room.width,z,'#a5d6ff29',.068);
  for(const [x,z,r] of room.towers)dot(x,z,r,'#7089a7');
  ctx.fillStyle='#4b6483';
  for(const [x,z,s,h] of room.boxes)ctx.fillRect(x-s,z-h,s*2,h*2);
  for(const [x,z] of room.springs)dot(x,z,.59,'#bf8562');
  for(const m of d.motors){
    ctx.fillStyle='#ffdb63';ctx.save();ctx.translate(m.x,m.z);ctx.rotate(.785);ctx.fillRect(-.63,-.63,1.26,1.26);ctx.restore();
  }
  for(const r of d.breakers){
    ctx.strokeStyle='#ff487d';ctx.lineWidth=.34;ctx.beginPath();ctx.arc(r.x,r.z,r.r,0,Math.PI*2);ctx.stroke();
  }
  const radius=Math.max(.72,2.95/scale);
  if(!d.duel){dot(hatch.x,hatch.z,1.45*radius,'#ffad67');dot(hatch.x,hatch.z,.88*radius,'#101934');}
  for(const link of d.duel?.links??[]){
    if(!link.on)continue;
    dot(link.x,link.z,1.45*radius,'#ffcb5e');
    dot(link.x,link.z,.65*radius,'#111620');
  }
  for(const cell of d.cells)dot(cell.x,cell.z,radius,'#69ffe0');
  for(const e of d.drones){
    if(e.ward)dot(e.x,e.z,Math.max(radius,e.r+1),'#54eee4');
    if(e.aim)line(e.x,e.z,e.aim.x,e.aim.z,'#ff875977',.15);
    if(d.grab===e.i)dot(e.x,e.z,e.r+1.02,'#ffc070');
    dot(e.x,e.z,Math.max(radius*.6,e.r),'#ff476e');
  }
  for(const o of d.orbs)dot(o.x,o.z,.29,o.friendly?'#75fff2':'#ff8967');
  for(const l of d.traces)line(l.x,l.z,l.u,l.v,l.color,.15);
  if(d.pod&&!d.execution)dot(d.pod.x,d.pod.z,.36,'#6dfce4');
  for(const r of d.rings){
    ctx.strokeStyle=r.c;ctx.lineWidth=.145;
    ctx.beginPath();ctx.arc(r.x,r.z,r.r*(d.t-r.time)*1.9,0,Math.PI*2);ctx.stroke();
  }
  ctx.translate(d.x,d.z);ctx.rotate(d.yaw);
  ctx.beginPath();ctx.moveTo(0,-1.56*radius);ctx.lineTo(-radius,radius);ctx.lineTo(0,radius*.46);ctx.lineTo(radius,radius);ctx.closePath();
  ctx.fillStyle='#fff';ctx.fill();ctx.restore();
}
export function mapDeck(ctx,d){
  ctx.save();
  ctx.fillStyle='#051025';ctx.fillRect(0,0,480,680);
  plotDeck(ctx,d,240,332,480);
  ctx.textAlign='center';
  ctx.font='bold 25px system-ui';ctx.fillStyle='#b9eeff';ctx.fillText(roomFor(d).title,240,71);
  ctx.font='bold 16px system-ui';ctx.fillStyle='#f1fcff';
  const rip=d.device==='pad'?'RB · Rip core':d.device==='touch'?'Tap Rip core':'R · Rip core';
  ctx.fillText(d.execution?'Pulling the core':d.grab!=null?rip:d.drones[0]?.links?'Cross gold rings or return darts':d.drones[0]?.ward?'Use Wave or dash into the guard':d.duel?'Defeat Danger   /   '+Math.max(0,Math.ceil(d.duel.limit-d.t))+' s':d.cells.length?'Collect the green fuel cells':'Return to the orange hatch',240,608);
  ctx.fillText('WASD or drag left to move  ·  X to fire',240,638);
  ctx.restore();
}

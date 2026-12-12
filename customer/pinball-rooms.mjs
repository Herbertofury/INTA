// Metres in the ship, +x starboard, -z forward. The room, collision solver,
// overhead display and legibility tests all consume these same plans.
export const hatch={x:0,z:10};
export const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const sunwell={
  name:'Sunwell',title:'SOLAR CONSERVATORY',width:17,back:14,front:-28,
  // The primary corridor slopes up to a sun room. The two lateral terraces
  // remain accessible on foot even with no jump or dash input.
  ramp:[-15,-21,2.4],wing:[9,12,1.05],
  cells:[[0,-24.5],[-13.2,-10],[13.2,-10]],
  towers:[[-4,2,1.18],[4,2,1.18],[-4,-4.6,1.18],[4,-4.6,1.18],
    [-8,-13.9,1.34],[8,-13.9,1.34],[-5.8,-23.6,1.32],[5.8,-23.6,1.32],
    [-14.3,3,1.15],[14.3,3,1.15]],
  // x, z, half width, half length, height, use
  boxes:[[-8.1,-.5,1.6,2.12,1.21,'garden'],[8.2,-2.4,1.72,2.34,1.21,'garden'],
    [6.55,10.4,2.5,.91,1.15,'garden'],[-6.55,10.4,2.5,.91,1.15,'garden'],
    [14.47,-18,1.6,2.6,1.76,'garden'],[-14.47,-18,1.6,2.6,1.76,'garden'],
    [-3.36,-14.2,1.22,.6,.98,'cover'],[5.13,-11.9,.99,.54,.94,'cover'],
    [-15.9,-3.4,.64,2.3,2.4,'power'],[15.9,-3.4,.64,2.3,2.4,'power']],
  patrols:[['skate',.8,-5],['skate',-7.1,-8.1],['sentinel',6.9,-7.6],['lancer',-2.3,-20],
    ['sentinel',12.5,-14.7],['skate',-13,-6.7]],
  reserve:[[['skate',-5,-9],['sentinel',4,-16]], [['lancer',0,-17.6],['skate',5.5,5.4]], [['warden',0,-3]]],
  springs:[[-6.2,5.2],[6.2,5.2],[-11,-20],[11,-20]],
  colors:{sun:'#ffe5b2',steel:'#688784',metal:'#dbc690',trim:'#ffc357',lamp:'#62ffee',shadow:'#092437',floor:'#153a43'}
};
const vault={
  name:'Nightglass',title:'PARALLAX VAULT',width:21,back:14,front:-34,
  ramp:[-18,-26,3.6],wing:[11,15,1.75],
  cells:[[0,-30],[-17,7.6],[17,7.6]],
  towers:[[-6,-1,1.68],[6,-1,1.68],[-10,-14,1.59],[10,-14,1.59],
    [-4.6,-20,1.4],[4.6,-20,1.4],[-9,-30,1.93],[9,-30,1.93],
    [-18.4,-6,1.26],[18.4,-6,1.26]],
  boxes:[[-3.8,-8.6,1.48,1.12,1.12,'cover'],[3.8,-8.6,1.48,1.12,1.12,'cover'],
    [-11.4,1.45,2.37,.75,2.85,'power'],[11.4,1.45,2.37,.75,2.85,'power'],
    [-8.5,-6,1.14,2.4,.97,'cover'],[8.5,-6,1.14,2.4,.97,'cover'],
    [-14.4,-20.9,.98,4.1,2.4,'power'],[14.4,-20.9,.98,4.1,2.4,'power'],
    [-5.9,-26.2,2.37,.72,1.14,'cover'],[5.9,-26.2,2.37,.72,1.14,'cover'],
    [-15.9,-1,.89,1.33,1.22,'cover'],[15.9,-1,.89,1.33,1.22,'cover'],
    [-10,11.63,3,.89,1.51,'cover'],[10,11.63,3,.89,1.51,'cover']],
  patrols:[['skate',.5,-6],['sentinel',-3.4,-2.5],['sentinel',3.4,-2.5],['lancer',0,-18],
    ['skate',-15,3.9],['skate',15,3.9],['warden',0,-27]],
  reserve:[[['skate',-6.4,-10.6],['skate',6.4,-10.6],['lancer',0,-14]],
    [['sentinel',6.1,4],['sentinel',-6.1,4],['skate',0,-17]],
    [['warden',0,1],['skate',7.4,4],['skate',-7.4,4]]],
  springs:[[-8.1,4.3],[8.1,4.3],[-6.4,-13],[6.4,-13]]
};
vault.colors={sun:'#cdceff',steel:'#564e89',metal:'#b8c5ff',trim:'#ff668e',lamp:'#74deff',shadow:'#180f34',floor:'#20254b'};
export const roomFor=d=>d.late?vault:sunwell;
export function floorAt(room,x,z) {
  const [a,b,h]=room.ramp,[u,v,t]=room.wing;
  return h*clamp((a-z)/(a-b),0,1)+t*clamp((Math.abs(x)-u)/(v-u),0,1);
}
export function blocked(room,x,z,r=.36,feet=0){
  if(Math.abs(x)>room.width-r||z<room.front+r||z>room.back-r)return true;
  for(const [a,b,s] of room.towers)if((a-x)**2+(b-z)**2<(r+s)**2)return true;
  for(const [a,b,s,t,h] of room.boxes){
    if(Math.abs(x-a)<s+r&&Math.abs(z-b)<t+r&&feet+.03<floorAt(room,a,b)+h)return true;
  }
  return false;
}
// Sweeps are in world space. Ray tests include the tops of obstacles so a
// player can vault cover or land shots from the high galleries.
export function obstacle(room,x,z,y,dx,dz,dy,max,r=0){
  let t=max,nx=0,nz=0;
  function clip(u,a,b){
    if(u>=0&&u<t){t=u;nx=a;nz=b;}
  }
  if(dx>0)clip((room.width-r-x)/dx,-1,0);
  if(dx<0)clip((-room.width+r-x)/dx,1,0);
  if(dz>0)clip((room.back-r-z)/dz,0,-1);
  if(dz<0)clip((room.front+r-z)/dz,0,1);
  for(const [a,b,s] of room.towers){
    const u=x-a,v=z-b,l=dx*dx+dz*dz,k=u*dx+v*dz;
    const delta=k*k-l*(u*u+v*v-(s+r)**2);
    if(delta<0||l===0)continue;
    const at=(-k-Math.sqrt(delta))/l;
    if(at<0||at>t)continue;
    clip(at,(u+at*dx)/(s+r),(v+at*dz)/(s+r));
  }
  for(const [a,b,s,h,height] of room.boxes){
    const d=dx||1e-10,e=dz||1e-10;
    const left=(a-x-s-r)/d,right=(a-x+s+r)/d,front=(b-z-h-r)/e,back=(b-z+h+r)/e;
    const tx=Math.min(left,right),tz=Math.min(front,back);
    const top=floorAt(room,a,b)+height+r;
    const at=Math.max(tx,tz,dy<0?(top-y)/dy:-Infinity,0);
    if(at>=t||at>Math.min(Math.max(left,right),Math.max(front,back))||y+dy*at>top+.001)continue;
    if(at>Math.max(tx,tz)+.001)clip(at,0,0);
    else clip(at,tx>tz?-Math.sign(d):0,tz>=tx?-Math.sign(e):0);
  }
  // Terrain is affine between the six ramp boundaries. Intersect those
  // spans only, rather than sampling hundreds of points for each pulse.
  const [a,b]=room.ramp,[u,v]=room.wing;
  const cuts=[0,t];
  for(const bound of [a,b]){const cut=(bound-z)/dz;if(cut>0&&cut<t)cuts.push(cut);}
  for(const bound of [u,-u,v,-v]){const cut=(bound-x)/dx;if(cut>0&&cut<t)cuts.push(cut);}
  cuts.sort((f,g)=>f-g);
  let last=y-floorAt(room,x,z)-r;
  for(let i=1;i<cuts.length;i++){
    const ab=cuts[i],next=y+dy*ab-floorAt(room,x+dx*ab,z+dz*ab)-r;
    if(next<0){clip(cuts[i-1]+(ab-cuts[i-1])*Math.max(0,last)/(last-next||1),0,0);break;}
    last=next;
  }
  return {t,nx,nz};
}
export function groundY(room,x,z,r=.35){
  let world=floorAt(room,x,z);
  for(const [a,b,s,h,H] of room.boxes)if(Math.abs(x-a)<s+r&&Math.abs(z-b)<h+r)world=Math.max(world,floorAt(room,a,b)+H);
  return world;
}
export function goal(deck){
  let target=hatch,nearest=Infinity;
  for(const c of deck.cells){
    const d=Math.hypot(c.x-deck.x,c.z-deck.z);
    if(d<nearest){target=c;nearest=d;}
  }
  return target;
}

// Physics and rendering share the camera transform. In chase view aim along
// the reticle first, then verify the separate line from the suit to that point.
// Choose the open side of the encounter at grab time. A close wall can
// shorten a camera sweep but cannot reverse it partway through a pull.
export function finishSide(room,d,angle){
  const s=Math.sin(angle),c=Math.cos(angle);
  const space=side=>obstacle(room,d.x,d.z,d.y+1.38,side*c-.25*s,side*s+.25*c,.24,3.8,.32).t;
  return space(1)>space(-1)?1:-1;
}
export function finishPose(room,d,base,motion){
  if(!base.back||!d.execution)return base;
  const f=d.execution,t=f.progress;
  const s=Math.sin(d.yaw),c=Math.cos(d.yaw);
  const q=clamp(Math.min(t/.29,(1-t)/.29),0,1);
  const w=q*q*(3-2*q),reversal=f.route==='reversal',meltdown=f.route==='meltdown';
  const arc=f.route==='feather'?1.16:reversal?.79:meltdown?.89:.97;
  const side=motion?w*arc*f.side:0;
  const yaw=d.yaw+side;
  const sx=Math.sin(yaw),cz=Math.cos(yaw);
  const up=.395+(motion?(meltdown?.36:reversal?-.45+.31*Math.sin(t*Math.PI):-.25):0)*w;
  const aim=Math.min(1.05,.45*Math.hypot(f.x+f.dx-d.x,f.z+f.dz-d.z))*w;
  const x=d.x+aim*s,z=d.z-aim*c,y=d.y+1.55+(reversal?.36:f.type==='danger'?.11:-.22)*w;
  const length=base.back+((reversal?4.18:f.route==='feather'?3.94:f.type==='danger'?3.58:3.16)-base.back)*w;
  const limit=obstacle(room,x,z,y,-sx,cz,up,length+.11,.273).t;
  const back=Math.min(length,limit-.11);
  if(back<1.31)return base;
  return {x:x-sx*back,z:z+cz*back,h:y+back*up,back,
    pitch:base.pitch*(1-w)-Math.atan(up)*w,yaw};
}
export function eyePose(room,d){
  const sx=Math.sin(d.yaw),cz=Math.cos(d.yaw),eye=d.y+1.55;
  const reach=d.camera==='third'?3.32*(1-.43*(d.zoom||0)):0;
  let back=0;
  if(reach){
    const hit=obstacle(room,d.x,d.z,eye,-sx,cz,.395,reach+.08,.29);
    back=Math.max(0,Math.min(reach,hit.t-.08));
    if(back<.86)back=0;
  }
  const rise=back*.395;
  return {x:d.x-sx*back,z:d.z+cz*back,h:eye+rise,back,
    pitch:back?Math.atan2(Math.tan(d.pitch)*9-rise,9+back):d.pitch};
}

export function sightPitch(room,d,parts){
  if(d.camera!=='third')return d.pitch;
  const cam=eyePose(room,d);
  if(!cam.back)return d.pitch;
  const dx=Math.sin(d.yaw),dz=-Math.cos(d.yaw),dy=Math.tan(cam.pitch);
  let length=obstacle(room,cam.x,cam.z,cam.h,dx,dz,dy,60).t;
  for(const e of d.drones){
    if(e.hp<=0)continue;
    for(const p of parts?parts(e):[e]){
      const u=p.x-cam.x,v=p.z-cam.z;
      const along=u*dx+v*dz;
      if(along<=cam.back||along>=length)continue;
      const dist=(u*dz-v*dx)**2+(cam.h+along*dy-p.h)**2;
      if(dist<=(p.r+Math.min(.21,along*.009))**2)length=along;
    }
  }
  if(length<=cam.back+.05)return d.pitch;
  return Math.atan2(cam.h+length*dy-d.y-1.55,length-cam.back);
}

// The paired outboard ramps are continuous deck geometry. A distance table
// shared by the simulation and both renderers avoids acceleration at the
// joins, including the two different elevations of the forge crossover.
const designs = {
  lantern:{
    title:'Sun sling',award:'Ball save  +  focus',tint:'#6afde6',metal:'#f9c178',
    path:[
      [63,-319,0],
      [51,-424,46,-118,-432,57,-118,-568,56],
      [-118,-657,55,-82,-703,39,-8,-727,34],
      [58,-751,28,104,-746,0,126,-825,0]
    ]
  },
  copperwake:{
    title:'Blast furnace',award:'White heat  +  2x',tint:'#ffc556',metal:'#ff6e43',
    path:[
      [63,-319,0],
      [62,-438,49,-37,-473,83,-99,-540,85],
      [-175,-623,88,-53,-670,73,-47,-585,55],
      [-41,-530,37,-149,-466,19,-155,-573,24],
      [-160,-664,32,-95,-726,48,-11,-735,40],
      [76,-745,32,112,-774,0,136,-829,0]
    ]
  },
  nightglass:{
    title:'Twin prism',award:'Echo multiball',tint:'#9cefff',metal:'#d69cff',
    path:[
      [63,-319,0],
      [43,-395,53,98,-452,64,34,-495,61],
      [-32,-540,58,-127,-472,66,-130,-567,61],
      [-133,-661,56,-53,-625,42,-6,-698,39],
      [33,-759,36,96,-711,4,136,-834,0]
    ]
  }
};

function curve(path){
  let prev={x:path[0][0],y:path[0][1],lift:path[0][2],distance:0};
  const points=[prev];
  for(let n=1;n<path.length;n++){
    const [x0,y0,z0]=path[n-1].slice(-3),[a,b,c,d,e,f,g,h,i]=path[n];
    for(let j=1;j<=48;j++){
      const t=j/48,u=1-t;
      const bez=(p,q,r,s)=>p*u*u*u+3*q*u*u*t+3*r*u*t*t+s*t*t*t;
      const x=bez(x0,a,d,g),y=bez(y0,b,e,h),lift=bez(z0,c,f,i);
      prev={x,y,lift,distance:prev.distance+Math.hypot(x-prev.x,y-prev.y,lift-prev.lift)};
      points.push(prev);
    }
  }
  const length=prev.distance,steps=Math.ceil(length/10);
  let k=1;
  const path3d=Array.from({length:steps+1},(_,j)=>{
    const dist=j*length/steps;
    while(k<points.length-1&&points[k].distance<dist)k++;
    const a=points[k-1],b=points[k],u=(dist-a.distance)/(b.distance-a.distance);
    return {x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,lift:a.lift+(b.lift-a.lift)*u};
  });
  for(const [j,p] of path3d.entries()){
    const a=path3d[Math.max(0,j-1)],b=path3d[Math.min(steps,j+1)];
    const d=Math.hypot(b.x-a.x,b.y-a.y);
    p.nx=(a.y-b.y)/d;p.ny=(b.x-a.x)/d;
  }
  return {length,path3d};
}
export function skyway(id){
  const device=designs[id];
  if(!device)return;
  if(!device.path3d)Object.assign(device,curve(device.path));
  return device;
}

export function rampEnter(s,id,oldY){
  const b=s.ball;
  if(s.fleet.departure||s.orbit||s.t<s.tiltUntil||s.t<s.spine.nextRamp||
    oldY< -319||b.y>=-319||b.vy> -162)return false;
  const side=b.x>223?1:0,x=side?446-b.x:b.x;
  if(Math.abs(x-63)>20)return false;
  const ramp=skyway(id);
  if(!ramp)return false;
  const speed=Math.hypot(b.vx,b.vy);
  s.orbit={ramp:id,side,u:0,lift:0,offset:x-63,duration:ramp.length/(546+Math.min(speed,1270)*.38)};
  s.events.push({type:'orbit-enter',x:b.x,y:b.y});
  return true;
}

export function rampStep(s,dt,score){
  const ride=s.orbit,device=skyway(ride.ramp),points=device.path3d;
  ride.u=Math.min(1,ride.u+dt/ride.duration);
  const span=ride.u*(points.length-1),i=Math.min(points.length-2,Math.floor(span)),u=span-i;
  const start=points[i],end=points[i+1],b=s.ball;
  const local=start.x+(end.x-start.x)*u+ride.offset*Math.max(0,1-ride.u*9);
  const x=ride.side?446-local:local,y=start.y+(end.y-start.y)*u;
  b.vx=(x-b.x)/dt;b.vy=(y-b.y)/dt;b.x=x;b.y=y;
  ride.lift=start.lift+(end.lift-start.lift)*u;
  if(ride.u<1)return;
  const again=s.spine.ramp;
  const combo=again&&again.id===ride.ramp&&again.side!==ride.side&&s.t<again.until+14;
  s.spine.ramp={side:ride.side,id:ride.ramp,until:s.t+1.9,combo};
  s.spine.nextRamp=s.t+1.6;
  s.orbit=null;
  b.vx=(ride.side?-1:1)*(combo?195:126);
  b.vy=-Math.min(842,.8*device.length/ride.duration);
  if(ride.ramp==='lantern'){
    s.saveUntil=Math.max(s.saveUntil,s.t+14);
    s.focus=1;s.focusLock=false;
  }
  if(ride.ramp==='copperwake'){
    s.overdriveUntil=Math.max(s.overdriveUntil,s.t+12);
    s.spine.heatUntil=s.t+12;
  }
  if(combo)s.siege.flux=100;
  score(s,combo?4200:1200,b.x,b.y,ride.ramp==='nightglass'?'prism-split':'skyway');
}

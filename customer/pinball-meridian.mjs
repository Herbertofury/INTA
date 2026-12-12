// The fourth deck is contiguous with the crown. One definition drives
// Rapier's perimeter, the JS solver, the inlay and both presentations.
export const bowEdge=-1774;
const rim=[[115,-1016],[129,-1056],[117,-1105],[22,-1171],[-38,-1252],
  [-52,-1376],[-86,-1472],[-81,-1577],[-48,-1657],[11,-1716],[87,-1756],[149,bowEdge]];
export const highRails=[...rim,...rim.map(([x,y])=>[446-x,y]).reverse()];
export const highPairs=[[132,-1160],[35,-1427]];
export const machines={
  lantern:{name:'Helios',task:'LIGHT THREE MOONS',tint:'#8ffaff',accent:'#ffb237',award:'Solar flare',points:6300,
    sockets:[[61,-1283,26],[385,-1283,26],[223,-1587,31]],goal:7},
  copperwake:{name:'Iron Choir',task:'STRIKE FOUR BELLS',tint:'#ffc053',accent:'#fc6841',award:'Forge frenzy',points:7900,
    sockets:[[20,-1511,23],[426,-1511,23],[223,-1301,32],[181,-1601,24],[288,-1574,24]],goal:15},
  nightglass:{name:'Eclipse',task:'SPLIT FOUR PRISMS',tint:'#a285ff',accent:'#87fbfb',award:'Phase echo',points:8900,
    sockets:[[223,-1520,25],[32,-1240,21],[415,-1240,21],[71,-1616,27],[375,-1616,27]],goal:15}
};
export const stars=[[51,-1670],[135,-1698],[223,-1719],[311,-1698],[395,-1670]];
export const captureWells=[[39,-1368],[407,-1368]];
const tau=2*Math.PI;
const count=mask=>{let n=0;while(mask){mask&=mask-1;n++;}return n;};
export function machineTargets(id,t){
  if(id==='lantern'){
    const targets=[];
    for(let j=0;j<3;j++){
      const q=t*.78+j*tau/3;
      targets.push({x:223+Math.cos(q)*89,y:-1439+Math.sin(q)*89,r:21,q});
    }
    return targets;
  }
  if(id==='copperwake'){
    const targets=[];
    for(const i of [-1,1])for(const j of [-1,1]){
      const q=t*2.48+(j>0?Math.PI:0);
      targets.push({x:223+i*(106+Math.sin(q)*28),y:-1430+j*75,r:23,q,side:i});
    }
    return targets;
  }
  return [[155,-1288],[283,-1288],[117,-1501],[329,-1501]].map(([x,y],i)=>{
    const q=t*1.69+i*Math.PI/2;
    return {x:x+Math.cos(q)*23,y:y+Math.sin(q)*30,r:21,q};
  });
}
export function heights(game){
  return game.high??={stars:0,targets:0,cool:[],slots:0,machines:0,visits:0,well:0,hitTimes:[],
    recent:-12,apex:-12,boost:-12,pulse:-12,gate:-12,chain:0,lockedUntil:-2};
}
export function lampStatus(s,id){
  const a=s.spine?.high,m=machines[id];
  if(!a)return m.task;
  if(s.t-a.recent<2.1)return m.award.toUpperCase();
  if(s.t-a.apex<1.9)return 'FIVE STARS';
  if(a.well&&s.t<a.lockedUntil)return 'HIT '+(a.well===1?'RIGHT':'LEFT')+' LOCK';
  return count(a.targets)+'/'+count(m.goal)+' '+m.task.split(' ').at(-1)+'    '+count(a.stars)+'/5 STARS';
}
function contact(b,x,y,r,k){
  const dx=b.x-x,dy=b.y-y;
  if(dx*dx+dy*dy>=(r+9)**2)return false;
  const length=Math.hypot(dx,dy);
  const nx=length?dx/length:1,ny=length?dy/length:0;
  b.x=x+nx*(r+9.12);b.y=y+ny*(r+9.12);
  const approach=b.vx*nx+b.vy*ny;
  const strength=k-(1.55*Math.min(0,approach));
  b.vx+=strength*nx;b.vy+=strength*ny;
  if(Math.abs(nx)<.065&&ny<0&&Math.abs(b.vx)<32)b.vx=dx<0?-84:84;
  return approach<0;
}
function payMachine(s,a,id,hit){
  const device=machines[id];
  a.targets=0;a.machines++;a.recent=s.t;
  s.multiplier=Math.min(5,s.multiplier+1);
  hit(s,device.points,223,-1441,'machine');
  if(id==='lantern'){
    s.focus=1;s.focusLock=false;s.siege.flux=100;
    s.saveUntil=Math.max(s.saveUntil,s.t+18);
    // The flare interrupts the drills wherever the ball is on this ship.
    for(const e of s.siege.enemies){e.stagger=Math.max(e.stagger,2.4);e.nextFire=Math.max(e.nextFire,s.siege.elapsed+2.4);}
  }else if(id==='copperwake'){
    s.overdriveUntil=Math.max(s.overdriveUntil,s.t+19);
    s.spine.heatUntil=s.t+19;s.siege.overload=(s.siege.overload||0)+6;
  }else{
    s.siege.hull=Math.min(s.siege.maxHull,s.siege.hull+18);
    a.phaseUntil=s.t+15;
    echoHigh(s);
  }
}
function echoHigh(s){
  if(s.echoes.length)return;
  for(const side of [-1,1])s.echoes.push({x:223+side*36,y:-1246,vx:side*341,vy:-912});
  s.events.push({type:'multiball'});
}
export function highLogic(s,id,b,oldY,hit,dt){
  const core=s.spine,a=heights(core),m=machines[id],main=b===s.ball;
  const live=!s.fleet.departure&&s.t>=s.tiltUntil;
  const power=live?Math.min(1,(core.voltage??1)*2):0;
  const spend=n=>{core.voltage=Math.max(0,(core.voltage??1)-n);};
  const enter=(i,t=.47)=>{
    if(s.t<a.cool[i])return false;
    a.cool[i]=s.t+t;
    return true;
  };
  // The rising belt threads either side of the crown bumper. A launch can
  // also arrive here directly from an outer wire or a high flipper shot.
  if(b.vy< -346&&power>.28&&oldY>=-816&&b.y< -816&&b.x>99&&b.x<347&&enter(19,1.9)){
    const side=b.x<223?-1:1;
    b.vy=Math.min(-1010,b.vy);b.vx=(223+side*74-b.x)*6.9;
    a.boost=s.t;spend(.12);
  }
  if(b.y> -945)return;
  if(oldY>=-952&&b.y< -952&&power>.22&&b.vy< -213&&Math.abs(b.x-223)<108){
    b.vx=(223-b.x)*6.4;
  }
  if(oldY>=-1048&&b.y< -1048&&Math.abs(b.x-223)<91&&power>.2&&enter(18,2.6)){
    a.visits++;a.gate=s.t;
    b.vx=(223-b.x)*7+(s.right-s.left)*138;b.vy=Math.min(-1152,b.vy);
    hit(s,850,b.x,b.y,'high-entry');spend(.17);
  }
  if(b.y> -1196)return;
  if(a.well&&s.t>=a.lockedUntil)a.well=0;
  // The diamond field bends paths toward the held flipper, never stopping
  // a descending ball. Echoes obey exactly the same deflection.
  if(id==='nightglass'&&b.y> -1654&&power>0){
    b.vx+=(s.right-s.left)*dt*512*power;
  }
  for(const [i,[x,y,r]] of m.sockets.entries()){
    if(!contact(b,x,y,r,173*power))continue;
    if(live&&enter(i)){spend(.18);hit(s,240,x,y,'bumper');}
  }
  const targets=machineTargets(id,s.t);
  for(let j=0;j<targets.length;j++){
    const {x,y,r}=targets[j],bit=1<<j;
    if(!contact(b,x,y,r,201*power)||!live||!enter(j+6,.54))continue;
    spend(.17);
    const lit=a.targets&bit;
    hit(s,lit?165:840,x,y,lit?'bumper':'machine-hit');
    a.hitTimes[j]=s.t;a.targets|=bit;
    if(a.targets===m.goal)payMachine(s,a,id,hit);
  }
  if(!live)return;
  for(const [j,[x,y]] of stars.entries()){
    const bit=1<<j;
    if((a.stars&bit)||Math.hypot(b.x-x,b.y-y)>32||!enter(10+j))continue;
    a.stars|=bit;hit(s,480,x,y,'star');
    if(a.stars===31){
      a.stars=0;a.apex=s.t;a.slots++;
      hit(s,7500,223,-1682,'constellation');
      s.siege.hull=Math.min(s.siege.maxHull,s.siege.hull+20);
      echoHigh(s);
    }
  }
  if(!main||power<.24)return;
  for(const [j,[x,y]] of captureWells.entries()){
    if(Math.hypot(b.x-x,b.y-y)>21||!enter(15+j,4.5))continue;
    spend(.17);a.pulse=s.t;
    const pair=!!a.well&&a.well!==j+1&&s.t<a.lockedUntil;
    a.well=pair?0:j+1;a.lockedUntil=s.t+18;
    // Catapult into the opposite star run. Confidence in a hold matters:
    // keep the nearer flipper engaged to tighten the crossing.
    const steer=s[j?'right':'left'];
    b.vx=(j?-1:1)*(148+257*steer);b.vy=-897;
    if(pair){
      a.chain++;echoHigh(s);s.siege.flux=100;
      hit(s,4500,b.x,b.y,'lock-pair');
    }else hit(s,720,b.x,b.y,'lock');
  }
}

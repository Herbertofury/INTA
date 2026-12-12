import {wireShot,recoilMove} from './pinball-kinetics.mjs';
import {PINBALL} from './pinball-table.mjs';

// Kick is an impulse, in playfield units per second. A deliberate vertical
// volley can climb against gravity with every stock fleet loadout. A broad
// spread and a forked volley cost one round and deliver one impulse.
export const impulse={pulse:226,fan:323,lance:418,bank:280,chain:401};
export const driveMode=s=>!!(s.fleet?.departure||s.fleet?.visit?.id%2===0);
export function strength(s){
  const g=s.siege;
  const drive=driveMode(s);
  // The cannon and Solace supply free travel shots, with a calibrated
  // towing servo. Manual propulsion disengages that servo.
  const power=s.fleet?impulse[g.armament]??impulse.pulse:105;
  return power+35*(g.upgrades.vector||0)+((!drive&&s.fit?.drive)||0)*21;
}
export function fireImpulse(s,q,assisted=false,manual=false){
  const b=s.ball,g=s.siege,{vx,vy}=b;
  const magnitude=assisted?(g.armament==='lance'?187:105)+35*(g.upgrades.vector||0):strength(s);
  const dx=Math.cos(q),dy=Math.sin(q);
  const pull=!!s.pull&&!assisted,amount=pull?-magnitude:magnitude;
  g.kick={x:b.x,y:b.y,dx,dy,magnitude,pull,time:s.t,lift:s.orbit?.lift||s.lift||0};
  if(s.orbit){
    // A constrained rail takes the load until release. Save the lateral
    // correction and let opposite shots cancel on the same ride.
    const ride=s.orbit;
    ride.kx=(ride.kx||0)-dx*amount;
    ride.ky=(ride.ky||0)-dy*amount;
  }else{
    b.vx-=dx*amount;
    b.vy-=dy*amount;
  }
  if(manual)recoilMove(s,g.kick,manual,vx,vy);
}
export function exitImpulse(s,ride){
  if(!ride.kx&&!ride.ky)return;
  wireShot(s,ride);
  const b=s.ball;
  b.vx+=ride.kx||0;b.vy+=ride.ky||0;
  const v=Math.hypot(b.vx,b.vy);
  if(v>1450){b.vx*=1450/v;b.vy*=1450/v;}
}

export function keyAim(keys,b){
  const u=Number(keys.has('east'))-Number(keys.has('west'));
  const v=Number(keys.has('south'))-Number(keys.has('north'));
  return u||v?{x:b.x+u*107,y:b.y+v*107}:null;
}

// Predict the first 200 ms of free flight only. The purpose of this sight
// is to read momentum and gravity, not to script an automatic bank shot.
export function traceKick(s,aim,mark){
  if(!aim||s.phase!=='playing'||s.inShooter||s.orbit||s.t<s.tiltUntil||s.siege.rounds===0&&!s.fleet?.departure&&s.fleet?.visit?.id%2!==0)return;
  const b=s.ball,dx=aim.x-b.x,dy=aim.y-b.y,range=Math.hypot(dx,dy);
  if(range<1)return;
  const impulse=(s.pull?-1:1)*strength(s)/range;
  const vx=b.vx-dx*impulse,vy=b.vy-dy*impulse;
  const span=Math.min(.2,104/Math.max(1,Math.hypot(vx,vy)));
  for(let j=1;j<=7;j++){
    const t=span*j/7;
    mark(b.x+vx*t,b.y+vy*t+.5*PINBALL.gravity*t*t,j);
  }
}
export function paintKick(ctx,s,aim,motion){
  const g=s.siege,k=g.kick;
  if(k&&motion&&s.t-k.time<.16){
    const t=1-(s.t-k.time)/.16;
    ctx.save();ctx.globalAlpha=t;ctx.lineCap='round';ctx.lineWidth=t*5;
    ctx.strokeStyle='#ffcf72';ctx.beginPath();ctx.moveTo(k.x,k.y);
    ctx.lineTo(k.x+k.dx*26,k.y+k.dy*26);ctx.stroke();ctx.restore();
  }
}

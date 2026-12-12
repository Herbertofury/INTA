import {orbitWires} from './pinball-table.mjs';

// Play the machine, then defend it. Time is simulated time in play, never
// wall time. A paused cabinet, missing ball, transfer or sortie uses none.
export const cards=[
  {name:'Sky pilot',goal:'Both rotors or three pops',lines:[['spinner',2],['bumper',3]],gift:'Ball save',value:3000},
  {name:'First light',goal:'Light a star or a moon',lines:[['star',1],['machine-hit',1]],gift:'Nova',value:4500},
  {name:'Foundry',goal:'Strike six brass targets',lines:[['bumper',6],['machine-hit',1]],gift:'Furnace',value:5000},
  {name:'Run the rails',goal:'Ride a wire or a ramp',lines:[['coil',1],['skyway',1]],gift:'Double score',value:7000},
  {name:'Crown circuit',goal:'Light a prism or two switches',lines:[['machine-hit',1],['target',2]],gift:'Echo balls',value:7600},
  {name:'Afterimage',goal:'Make two locks or three ramp shots',lines:[['lock',2],['skyway',3]],gift:'Ball save + Nova',value:10000}
];
const load=[.145,.308,.474,.64,.809];
export const capsules=orbitWires.map(w=>load.map(u=>w[Math.round(u*(w.length-1))]));
export const recordNames=['scoreLantern','scoreCopperwake','scoreNightglass'];

// Only earned progress crosses a ship checkpoint. A timer, lit rail or
// half-finished contract belongs to the physical table left behind.
const nextRank=rank=>3800+rank*1650;
export function earnedRank(record){
  const {rank,points,score}=record??{};
  // The arithmetic series is the cost of all previous ranks. A malformed
  // optional field should never invalidate an otherwise playable old save.
  if(Number.isSafeInteger(rank)&&rank>=0&&Number.isSafeInteger(points)&&points>=0&&
    points<nextRank(rank)&&rank*(nextRank(0)+nextRank(rank-1))/2+points<=score)return {rank,points};
  return {rank:0,points:0};
}
export function createTour(league=false,saved){
  const {rank,points}=earnedRank(saved);
  const goal=nextRank(rank);
  return {league,wave:0,scoring:false,banks:[0,0],stamp:[],runs:[-5,-5],capsules:0,combo:0,
    full:0,completions:0,points,rank,best:0,goal,last:-12,redeem:-20,lastFull:-20};
}
export function openTour(s){
  const t=s.tour,g=s.siege;
  if(!t||!g||s.fleet.visit||s.fleet.departure||s.fleet.flight||g.stage!=='combat'||g.spawned||t.wave===g.wave)return;
  t.wave=g.wave;t.scoring=true;
  t.remaining=t.league?null:(g.wave===1?24:20)+3*(s.fit?.time||0);
  t.earned=s.score;
  setCard(t,t.league?s.fleet.index*2:g.wave-1);
  s.events.push({type:'survey'});
}
function setCard(t,index){
  t.card=index%cards.length;
  t.rotors=0;t.counts=[0,0];t.paid=false;
}
export function sendWave(s){
  const t=s.tour;
  if(!t?.scoring||t.league||s.deck||s.fleet.flight||s.fleet.visit||s.fleet.departure||s.siege.stage!=='combat'||s.phase!=='playing')return false;
  t.remaining=0;t.scoring=false;
  // Opening an invasion does not reset a shot, lamps or a live echo.
  s.siege.nextSpawn=s.siege.elapsed+.61;
  s.events.push({type:'defend',points:s.score-t.earned});
  return true;
}
export function runTour(s,dt){
  const t=s.tour;
  if(!t)return false;
  openTour(s);
  if(!t.scoring||s.fleet.visit||s.fleet.departure||s.fleet.flight||s.deck||s.siege.stage!=='combat')return false;
  if(t.league&&t.paid&&s.t-t.redeem>2.35)setCard(t,t.card+1);
  if(!t.league&&!s.inShooter&&s.phase==='playing'){
    t.remaining-=dt;
    if(t.remaining<=0)sendWave(s);
  }
  return t.scoring;
}
function overload(s,n){
  s.siege.overload=(s.siege.overload||0)+n;
}
function save(s,seconds){
  s.saveUntil=Math.max(s.t+seconds,s.saveUntil);
}
function doubles(s){
  s.overdriveUntil=Math.max(s.t+18,s.overdriveUntil);
}
function echoes(s){
  if(s.echoes.length){doubles(s);return;}
  for(const v of [-1,1])s.echoes.push({x:223+v*54,y:-618,vx:116*v,vy:-815});
  s.events.push({type:'multiball'});
}
export function launchNova(s){
  if(!s.tour?.scoring)return;
  echoes(s);
  s.ballSaveUsed=false;
  save(s,6);
}
function grant(s,t,index){
  if(s.fit?.salve)s.siege.hull=Math.min(s.siege.maxHull,s.siege.hull+6*s.fit.salve);
  switch(index){
    case 0:save(s,20);break;
    case 1:s.siege.flux=100;break;
    case 2:if(t.league)echoes(s);else overload(s,5);doubles(s);break;
    case 3:doubles(s);break;
    case 4:echoes(s);break;
    case 5:save(s,24);s.siege.flux=100;break;
  }
  t.paid=true;t.redeem=s.t;t.completions++;
  const points=cards[index].value*s.multiplier;
  s.score+=points;t.bonus=points;
  s.events.push({type:'contract',points,card:index});
}
// Card entries are alternatives. This keeps every route playable even
// when a previous ball already owns part of the set.
export function shotPaid(s,type,points,y){
  const t=s.tour;
  if(!t||s.fleet.visit||s.fleet.departure||s.fleet.flight||s.t<s.tiltUntil)return;
  if(t.scoring&&!t.paid){
    const key=type==='orbit-exit'||type==='orbit-pair'?'coil':type==='lock-pair'?'lock':type==='prism-split'?'skyway':type;
    const lines=cards[t.card].lines;
    for(let j=0;j<lines.length;j++){
      if(lines[j][0]!==key)continue;
      // Both rotors, not two quick bounces on one shaft.
      if(key==='spinner'){
        t.rotors=(t.rotors||0)|(y< -420?2:1);t.counts[j]=t.rotors===3?2:1;
      }else t.counts[j]++;
      if(t.counts[j]>=lines[j][1]){grant(s,t,t.card);break;}
    }
  }
  t.points+=points;
  while(t.points>=t.goal){
    t.points-=t.goal;t.rank++;t.goal=nextRank(t.rank);
    s.siege.flux=Math.min(100,s.siege.flux+24);
    const gift=t.rank%3;
    if(gift===1){s.focus=1;s.focusLock=false;}
    if(gift===2){s.siege.hull=Math.min(s.siege.maxHull,s.siege.hull+7);if(t.league)echoes(s);else overload(s,2);}
    if(gift===0){doubles(s);save(s,12);}
    t.last=s.t;
    s.events.push({type:'pilot-rank',rank:t.rank,gift});
  }
}
export function capsuleShot(s,b,hit){
  const t=s.tour;
  if(!t||(s.inShooter&&b===s.ball)||s.t<s.tiltUntil||s.fleet.flight||s.fleet.visit||s.fleet.departure||b.y<108||b.y>410)return;
  const side=b.x<223?0:1;
  if(Math.abs(b.x-223)<69)return;
  const group=capsules[side];
  for(let j=0;j<group.length;j++){
    const p=group[j],bit=1<<j;
    if(t.banks[side]&bit||s.t<t.stamp[side*5+j])continue;
    if(Math.abs(p.x-b.x)>18||Math.abs(p.y-b.y)>18)continue;
    if((p.x-b.x)**2+(p.y-b.y)**2>18*18)continue;
    t.stamp[side*5+j]=s.t+1.22;
    t.combo=s.t-(t.picked??-3)<1.05?Math.min(10,t.combo+1):1;
    t.best=Math.max(t.combo,t.best);t.picked=s.t;t.capsules++;t.banks[side]|=bit;
    hit(s,125*t.combo,b.x,b.y,'capsule');
    if(t.banks[side]===31){
      t.banks[side]=0;t.runs[side]=s.t;t.full++;
      for(let n=0;n<5;n++)t.stamp[side*5+n]=s.t+1.22;
      const pair=s.t-t.runs[1-side]<12&&t.runs[1-side]>0;
      s.siege.flux=Math.min(100,s.siege.flux+38);
      if(pair){
        t.runs=[-5,-5];t.lastFull=s.t;echoes(s);
        hit(s,6200,b.x,b.y,'dual-bank');
      }else hit(s,1900,b.x,b.y,'rail-bank');
    }
  }
}

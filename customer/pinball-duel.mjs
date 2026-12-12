import {roomFor} from './pinball-rooms.mjs';
// Duel mode uses the campaign encounter and its fixed-step clock. Only
// outcomes reach durable storage, never a live deck or a fleet save.
export const duelMoves=[
  ['Wingbreaker',({wave,grab,elite})=>elite?'Drop the guard, clear both links, hit 28 HP and '+grab+'.':
    'Stun with '+wave+', move in close and '+grab+'.'],
  ['Last feather',({aim,grab})=>aim+' to cut one wing. Move close and '+grab+'.'],
  ['Meltdown',({aim,grab})=>aim+' to cut both wings. Move close and '+grab+'.'],
  ['Reversal',({dash,grab})=>dash+' through an incoming dart. Close in and '+grab+'.']
];
export const duelKey='inta.arcade.danger.v1';
export function techniqueHint(i,device,elite=false){
  const [aim,wave,dash,rip]=device==='pad'?['Hold LT + RT','LB','Press A','RB']:
    device==='touch'?['Aim on the right','Wave','Dash','Rip core']:['Hold Z + X','C','Press Space','R'];
  const grab=device==='touch'?'tap '+rip:'press '+rip;
  return duelMoves[i][1]({aim,wave,dash,grab,elite});
}
export function prepareDuel(d){
  const danger=d.drones.find(e=>e.type==='danger');
  d.drones=[danger];d.cells=[];
  danger.ward=true;danger.fire=d.late?1.31:1.73;
  d.duel={preview:true,limit:d.late?45:60,angle:0};
}
// The duel ward only covers the body. Precision fire can cut a joint
// through it. Wave, contact dash and a returned dart break it instantly.
export function wardHit(s,d,e,breaker=false){
  if(!e.ward)return false;
  if(e.links){
    // One reflected volley can take out one relay. Crossing the two
    // lift rings is always available, including with auto-aim on touch.
    if(breaker==='deflect'&&!(d.duel.echoUntil>d.t)){
      d.duel.echoUntil=d.t+.54;
      severLink(s,d,e,nearestLink(d));
    }
    return true;
  }
  if(breaker||e.lost){
    e.ward=false;e.shed=d.t;
    d.rings.push({x:e.x,z:e.z,h:e.h,time:d.t,r:3.42,c:'#66fff0'});
    s.events.push({type:'deck-shatter'});
    return false;
  }
  e.blockedAt=d.t;
  if(!(e.ping>d.t)){
    e.ping=d.t+.3;
    d.marks.push({x:e.x,z:e.z,h:e.h,time:d.t,n:'GUARD'});
    s.events.push({type:'deck-guard'});
  }
  return true;
}
export function linkUp(s,d,e){
  if(!d.duel||!d.late||d.duel.links||e.hp<=0||e.hp>e.max*.5)return;
  // The pylons latch onto the two near jump pads already in the room.
  // They activate once, even if a spread crosses the threshold mid-shot.
  d.duel.links=roomFor(d).springs.slice(0,2).map(([x,z])=>({x,z,on:true}));
  d.duel.began=d.t;
  e.ward=true;e.links=2;e.aim=null;e.swoop=null;e.stun=d.t+.49;e.fire=d.t+.83;
  d.rings.push({x:e.x,z:e.z,h:e.h,time:d.t,r:3.1,c:'#ff67e2'});
  s.events.push({type:'deck-linked'});
}
export function nearestLink(d){
  let nearest,dist=Infinity;
  for(const link of d.duel?.links??[]){
    if(!link.on)continue;
    const r=(d.x-link.x)**2+(d.z-link.z)**2;
    if(r<dist){nearest=link;dist=r;}
  }
  return nearest;
}
function severLink(s,d,e,link){
  if(!link?.on)return;
  link.on=false;link.off=d.t;
  d.rings.push({x:link.x,z:link.z,h:.15,time:d.t,r:4.9,c:'#62ffdd'});
  d.blasts.push({x:link.x,z:link.z,h:1.6,r:.58,time:d.t,c:'#ffe080',score:1200});
  s.score+=1200*s.multiplier;
  d.dash=0;d.shield=Math.min(100,d.shield+10);d.charge=Math.min(100,d.charge+30);
  if(--e.links){
    s.events.push({type:'deck-unlink'});return;
  }
  e.ward=false;e.cracked=true;e.shed=d.t;e.stun=d.t+2.42;
  e.aim=null;e.swoop=null;e.fire=e.stun+.53;
  d.safe=d.t+.74;d.charge=100;
  d.rings.push({x:e.x,z:e.z,h:e.h,time:d.t,r:5.1,c:'#55ffe1'});
  s.events.push({type:'deck-unlocked'});
}
export function stepLinks(s,d){
  const e=d.drones[0];
  if(!e?.links)return;
  const link=nearestLink(d);
  if((d.x-link.x)**2+(d.z-link.z)**2<1.56**2)severLink(s,d,e,link);
}
export function settleDuel(s){
  const d=s.deck,q=d.duel;
  if(q.preview||q.result)return;
  // Freeze the clock at contact. A last-frame grapple plays all the way
  // through before the player sees the scorecard.
  if(d.execution)q.grip??=d.t;
  if(d.dangerWon){
    d.orbs.length=0;d.breakers.length=0;
    q.hit??=d.t;
    if(d.execution||d.t-q.hit<.59)return;
  }else if(!d.falls&&(d.t<q.limit||d.execution))return;
  const won=!!d.dangerWon;
  const result=q.result={
    won,ms:Math.max(1,Math.round(Math.min(q.limit,q.grip??q.hit??d.t)*1000)),
    finish:won?d.lastBreak?.name??'Knockout':d.falls?'Suit down':'Time up'
  };
  s.phase='over';s.events.push({type:'duel-complete',...result});
}
export function readDuels(storage){
  let data;
  try{data=JSON.parse(storage.getItem(duelKey));}catch{}
  return [60,45].map((limit,i)=>{
    const value=data?.[i],ms=value?.ms,mask=value?.mask;
    const best=Number.isInteger(ms)&&ms>0&&ms<=limit*1000?ms:0;
    return {ms:best,mask:best&&Number.isInteger(mask)&&mask>=0&&mask<=15?mask:0};
  });
}
export function saveDuel(storage,d){
  const log=readDuels(storage),entry=log[+d.late],result=d.duel.result;
  if(!result?.won)return {log};
  const record=!entry.ms||result.ms<entry.ms;
  const move=duelMoves.findIndex(([name])=>name===result.finish);
  if(record)entry.ms=result.ms;
  if(move>=0)entry.mask|=1<<move;
  try{storage.setItem(duelKey,JSON.stringify(log));}
  catch{return {log,record,unsaved:true};}
  return {log,record};
}

// A duel and a campaign extraction earn the same physical trophy. A plain
// knockout can set a time but doesn't bring back the intact foil.
const medalKey='inta.arcade.danger-foil.v1';
export function readMedals(storage){
  let saved=0;
  try{saved=Number(storage.getItem(medalKey));}catch{}
  const mask=Number.isInteger(saved)&&saved>0&&saved<16?saved:0;
  return readDuels(storage).reduce((m,item)=>m|item.mask,mask);
}
export function awardFoil(storage,move,prior=0){
  const i=duelMoves.findIndex(([name])=>name===move);
  if(i<0)return prior;
  const mask=readMedals(storage)|prior|(1<<i);
  try{storage.setItem(medalKey,String(mask));}catch{}
  return mask;
}

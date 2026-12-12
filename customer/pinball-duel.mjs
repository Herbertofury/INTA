// Duel mode uses the campaign encounter and its fixed-step clock. Only
// outcomes reach durable storage, never a live deck or a fleet save.
export const duelMoves=[
  ['Wingbreaker','Stun with Wave, then close in and rip the core.'],
  ['Last feather','Shoot through one wing, then grab the exposed core.'],
  ['Meltdown','Break both wings before the final grab.'],
  ['Reversal','Dash through a dart. Rip the core while she’s stunned.']
];
export const duelKey='inta.arcade.danger.v1';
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

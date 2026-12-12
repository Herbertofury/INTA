import {stunts} from './pinball-kinetics.mjs';

// Dock records carry totals only. No live combo, ricochet target, overlay,
// input or timer can be resurrected by loading a previous checkpoint.
const count=(value,max=1e7)=>Number.isSafeInteger(value)&&value>=0&&value<=max?value:0;
const fields=['kills','critical','finishes','parries','falls','wave','reclaimed','shots','sorties','danger'];
export function dockSortie(s,d){
  if(!s.tour||d.duel)return;
  const log=s.tour.boarding??={};
  for(const id of fields){
    const total=id==='sorties'?1:id==='danger'?Number(!!d.dangerWon):count(d[id]);
    log[id]=count(log[id])+total;
  }
}
export function logCounters(raw,score){
  const tricks={},boarding={};
  for(const id of Object.keys(stunts))tricks[id]=count(raw?.tricks?.[id]);
  for(const id of fields)boarding[id]=count(raw?.boarding?.[id]);
  return {tricks,boarding,link:count(raw?.link,5),style:count(raw?.style,score),
    completions:count(raw?.completions),capsules:count(raw?.capsules),best:count(raw?.best),
    shots:count(raw?.shots),reloads:count(raw?.reloads)};
}
export function packCounters(s){
  const t=s.tour;
  return logCounters({tricks:t?.tricks,boarding:t?.boarding,link:t?.link,style:t?.style,
    completions:t?.completions,capsules:t?.capsules,best:t?.best,shots:s.siege.shots,reloads:s.siege.reloads},s.score);
}
export function unpackCounters(s,record){
  const {shots,reloads,...tour}=logCounters(record.counters,s.score);
  Object.assign(s.tour,tour);
  Object.assign(s.siege,{shots,reloads});
}
const key='inta.arcade.flightLog.v1';
const slots=['fleet','raid','fuel','score0','score1','score2'];
const valid=id=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,68}$/.test(id);
function clean(row){
  if(!valid(row?.id)||!count(row.score,Number.MAX_SAFE_INTEGER))return null;
  return {id:row.id,score:row.score,wave:count(row.wave,6),contracts:count(row.contracts),
    weapon:['pulse','fan','chain','lance','bank'].includes(row.weapon)?row.weapon:'pulse',
    link:count(row.link,5),won:row.won===true};
}
export function readFlights(storage){
  const history={};
  let data;
  try{data=JSON.parse(storage.getItem(key));}catch{}
  for(const slot of slots){
    const list=data?.[slot];
    const seen=new Set();
    history[slot]=Array.isArray(list)?list.slice(0,3).map(clean).filter(row=>{
      if(!row||seen.has(row.id))return false;
      seen.add(row.id);return true;
    }).sort((a,b)=>b.score-a.score):[];
  }
  return history;
}
export function logFlight(storage,s,won){
  if(!s.log||!s.tour||!s.fleet||s.fleet.challenge||s.phase!=='over')return;
  if(s.result)return s.result;
  const history=readFlights(storage);
  const slot=s.tour.league?'score'+s.fleet.index:s.fleet.slot||'fleet';
  if(!slots.includes(slot))return;
  const row=clean({id:s.log.id,score:s.score,wave:s.siege.wave,contracts:s.tour.completions,
    link:s.tour.link,weapon:s.siege.armament,won});
  const list=history[slot];
  if(row&&s.log.eligible){
    const n=list.findIndex(item=>item.id===row.id);
    if(n<0)list.push(row);
    else if(list[n].score<row.score)list[n]=row;
    list.sort((a,b)=>b.score-a.score);
    list.length=Math.min(3,list.length);
    try{storage.setItem(key,JSON.stringify(history));}catch{}
  }
  const place=list.findIndex(item=>item.id===row?.id&&item.score===row?.score)+1;
  return s.result={slot,won,place,list,stats:packCounters(s)};
}

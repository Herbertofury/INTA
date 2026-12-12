// Meridian Station. Save only bounded numbers and known identifiers.
// The wallet is derived from career score minus installed ranks. A dock
// stores the exact loadout that departed, independent of later purchases.
export const portKey='inta.arcade.meridian.v1';
export const wings=[
  {name:'Ball lab',color:'#69f8df',mark:'M16 5a11 11 0 1 0 .01 0 M9 17l7-8 7 8 M9 23l7-8 7 8'},
  {name:'Core deck',color:'#ffc16b',mark:'M16 3l12 5v8q-2 9-12 14Q6 25 4 16V8z M16 10l6 6-6 6-6-6z'},
  {name:'Suit bay',color:'#c3a4ff',mark:'M5 16V12a11 11 0 0 1 22 0v4l-4 11H9z M8 11h16v6l-8 3-8-3z M12 27v-4h8v4'},
  {name:'Shipyard',color:'#78caff',mark:'M16 3l6 13 7 5v5l-13-4-13 4v-5l7-5z M13 27h6 M16 12v5'}
];
const goals={
  contract:'Finish a scoring contract',kill:'Stop a boarding drone on foot',fuel:'Return with all three fuel cells',
  jet:'Use a jump plate',capture:'Bring a support ship home',wing:'Defeat Danger',
  first:'Beat the Lantern command ship',second:'Beat the Copperwake command ship',final:'Clear Relay Fleet'
};
// Two parallel paths per wing. Either path starts at its shared workshop.
// Mastery installations need both paths and the indicated flight record.
const plans=[
  [
    ['drive','Vector coils',[3200,18000,62000],'Add 21 units of kick per rank. Fire down to climb, or into your drift to brake.'],
    ['ram','Tungsten shell',[16000,49000,104000],'Each rank adds 25% to the speed factor for ramming damage.'],
    ['chamber','Deep magazine',[14000,45000,99000],'Carry one more volley per rank on every flipper reload.'],
    ['brake','Air brake',[62000],'During Focus, hold both flippers to cut drift and oppose gravity. Release to glide.','contract'],
    ['hot','Flash chamber',[95000],'Fire within 1.2 seconds of a flipper reload for a piercing shot with two extra damage.','first'],
    ['pair','Binary star',[218000],'Ram at 460 speed or faster to split off two scoring balls. Recharges in 12 seconds.','second']
  ],[
    ['keel','Ceramic lattice',[3200,20000,69000],'Start with 12 more integrity per rank, distributed across all three cores.'],
    ['chrono','Time dilation',[14000,50000,98000],'Add half a second of Focus per rank. Hold Space to line up a shot.'],
    ['salve','Service crew',[12500,46000,105000],'A scoring contract repairs six hull per rank as well as its regular reward.'],
    ['time','Long exposure',[67000,127000],'Three extra scoring seconds per rank before each invasion. Fight now stays available.','contract'],
    ['catch','Deflector',[104000],'Every flipper reload charges a screen that absorbs the next hostile bolt.','first'],
    ['rebuild','Cold spare',[237000],'Reboot the first lost side core or relay once per expedition, if another core survives.','second']
  ],[
    ['guard','Impact weave',[2600,16000,59000],'Take two less damage per rank from drone hits, dives and shockwaves.'],
    ['rush','Thruster fins',[12000,44000,94000],'Recover from a dash 25% faster per rank without shortening its burst.'],
    ['charge','Wave dynamo',[12000,44000,94000],'Regenerate two extra Wave energy per second per rank.'],
    ['leap','Air step',[59000],'Press Jump again in flight for a second leap. Landing rearms your jets.','jet'],
    ['return','Pulse mirror',[74000],'Returned darts hit twice as hard. A successful deflection immediately readies Dash.','kill'],
    ['harvest','Foil recycler',[182000],'An execution releases a damaging blast from the wreck and stores four more overload shots for the ball.','wing']
  ],[
    ['scope','Tow beacon',[3500,20500,65500],'Add three seconds per rank to every support mission.'],
    ['cargo','Supply pods',[16500,53000,109000],'Bring three extra charged shots home per rank after any successful support raid.'],
    ['rank','Flight school',[49000],'Recruited ships join your formation one rank higher, up to rank three.','capture'],
    ['nova','Aster dock',[82000],'Unlock Aster. Chart all three beacons and return to power a Nova recharge field.','capture'],
    ['forge','Ember dock',[125000],'Unlock Ember. Overheat four cooling towers and return to add a second combat escort.','first'],
    ['relay','Bridge link',[260000],'Each support success refills Focus, repairs 25 integrity and launches two echo balls on touchdown.','second']
  ]
];
const paths=[[],[0],[0],[1],[2],[3,4]];
export const modules=plans.flatMap((row,wing)=>row.map(([id,name,prices,text,goal],i)=>({
  id,name,prices,text,goal,wing,i,requires:paths[i].map(n=>row[n][0])
})));
const byId=new Map(modules.map(n=>[n.id,n]));
export const getModule=id=>byId.get(id);
const slots=['fleet','fuel','raid','score','duel'];
const safe=n=>Number.isSafeInteger(n)&&n>=0?n:0;
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,68}$/.test(id);
export const priceFor=(m,n)=>m.prices.slice(0,n).reduce((a,b)=>a+b,0);
export function stationBalance(port){
  return modules.reduce((n,m)=>n-priceFor(m,port.levels[m.id]||0),port.earned);
}
export function requires(port,m){
  const other=m.requires.map(id=>byId.get(id)).filter(n=>!port.levels[n.id]);
  if(other.length)return 'Build '+other.map(n=>n.name).join(' + ');
  if(m.goal&&!port.goals[m.goal])return goals[m.goal];
  return '';
}
export function inspectModule(port,m){
  const rank=port.levels[m.id]||0,price=m.prices[rank]??0;
  const lock=requires(port,m);
  const difference=price-stationBalance(port);
  return {rank,price,lock,need:Math.max(0,difference),ready:!!price&&!lock&&difference<=0};
}

export function readStation(storage){
  const port={version:1,earned:0,levels:{},logs:{},goals:{},routes:[0,1]};
  let data;
  try{data=JSON.parse(storage.getItem(portKey));}catch{return port;}
  if(data?.version!==1)return port;
  port.earned=safe(data.earned);
  for(const goal of Object.keys(goals))if(data.goals?.[goal]===true)port.goals[goal]=true;
  let left=port.earned;
  for(const m of modules){
    const level=safe(data.levels?.[m.id]);
    if(!level||level>m.prices.length||requires(port,m))continue;
    const cost=priceFor(m,level);
    if(left<cost)continue;
    left-=cost;port.levels[m.id]=level;
  }
  for(const key of slots){
    const log=data.logs?.[key];
    if(validId(log?.id)){
      const high=safe(log.high);
      port.logs[key]={id:log.id,high,prior:Math.min(high,safe(log.prior))};
    }
  }
  if(port.levels.drive&&data.pull===true)port.pull=true;
  if(port.levels.nova&&data.routes?.[0]===2)port.routes[0]=2;
  if(port.levels.forge&&data.routes?.[1]===3)port.routes[1]=3;
  return port;
}
function store(storage,port){
  try{storage.setItem(portKey,JSON.stringify(port));return true;}catch{return false;}
}
export function install(storage,id){
  const port=readStation(storage),m=getModule(id);
  if(!m)return false;
  const {rank,ready}=inspectModule(port,m);
  if(!ready)return false;
  port.levels[id]=rank+1;
  if(id==='nova')port.routes[0]=2;
  if(id==='forge')port.routes[1]=3;
  return store(storage,port);
}
export function setPolarity(storage,pull){
  const port=readStation(storage);
  if(!port.levels.drive||typeof pull!=='boolean')return false;
  port.pull=pull;return store(storage,port);
}
export function chooseRoute(storage,id){
  const port=readStation(storage);
  if(![0,1,2,3].includes(id)||id===2&&!port.levels.nova||id===3&&!port.levels.forge)return false;
  port.routes[id%2]=id;
  return store(storage,port);
}
export function flightTicket(s){
  if(!s.log)return;
  return {id:s.log.id,fit:s.fit,pull:!!s.pull,spent:!!s.siege.rebooted,ships:s.fleet.routes};
}

// Only campaign voyages carry boosts. League scores and timed duels pay
// station points but always use stock equipment to protect those records.
export function boardFlight(storage,s,saved){
  if(!s.fleet||s.log)return;
  const port=readStation(storage);
  const slot=s.fleet.challenge?'duel':s.tour?.league?'score':s.fleet.slot||'fleet';
  const ticket=saved?.ticket,returning=validId(ticket?.id);
  const id=returning?ticket.id:saved?'legacy-'+String(saved.seed):
    globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  const entry=port.logs[slot];
  // Only a new launch supersedes the slot. Returning to a pre-station save
  // starts at the old score so restoring history cannot mint points.
  const eligible=!returning||!entry||entry.id===id;
  if(eligible&&entry?.id!==id){
    const prior=saved?safe(saved.score):0;
    port.logs[slot]={id,high:prior,prior};
    store(storage,port);
  }
  const posted=eligible&&entry?.id===id?entry.high-entry.prior:0;
  s.log={id,slot,eligible,posted,goals:port.goals};
  if(s.fleet.challenge||s.tour?.league)return;
  const fit=s.fit={};
  for(const m of modules){
    const unlocked=port.levels[m.id];
    const rank=saved?Math.min(unlocked||0,safe(ticket?.fit?.[m.id])):unlocked;
    if(rank)fit[m.id]=rank;
  }
  s.pull=!!fit.drive&&(saved?ticket?.pull===true:!!port.pull);
  s.siege.stowage=fit.chamber||0;
  if(saved)s.siege.rebooted=ticket?.spent===true;
  else {
    const extra=(fit.keel||0)*12;
    s.siege.hull+=extra;s.siege.maxHull+=extra;
  }
  const route=saved?ticket?.ships:port.routes;
  s.fleet.routes=[fit.nova&&route?.[0]===2?2:0,fit.forge&&route?.[1]===3?3:1];
}
export function postScore(storage,s,objective){
  const log=s.log;
  if(!log?.eligible)return 0;
  if(objective&&log.goals[objective])return 0;
  const port=readStation(storage),saved=port.logs[log.slot];
  if(saved?.id!==log.id)return 0;
  const delta=Math.max(0,safe(s.score)-saved.high);
  const goal=Object.hasOwn(goals,objective)&&!port.goals[objective];
  if(!delta&&!goal)return 0;
  if(goal)port.goals[objective]=true;
  saved.high+=delta;port.earned+=delta;
  if(!Number.isSafeInteger(port.earned)||!store(storage,port))return 0;
  log.posted=saved.high-saved.prior;
  log.goals=port.goals;
  return delta;
}
export function stationMilestone(s,event){
  switch(event.type){
    case 'contract':return 'contract';
    case 'deck-flight':return 'wing';
    case 'deck-kill':case 'deck-rip':case 'deck-down':return 'kill';
    case 'deck-hop':return s.deck?.spring?'jet':null;
    case 'refuelled':return 'fuel';
    case 'homecoming':return event.success?'capture':null;
    case 'command-down':return s.siege.wave===2?'first':s.siege.wave===4?'second':'final';
    default:return null;
  }
}

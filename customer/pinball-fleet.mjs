import {createTour,earnedRank} from './pinball-scoring.mjs';
import {packCounters,unpackCounters} from './pinball-flight-log.mjs';
import {syncCores} from './pinball-reactors.mjs';
import {flightTicket,postScore,readStation} from './pinball-station.mjs';
import {bumpers,rollovers,shooter} from './pinball-table.mjs';

export const ships = [
  {id:'lantern',name:'Lantern',role:'Listening ship',color:'#73e2e2',hull:'#165065',
    bumpers,rollovers,relay:{x:223,y:387},gate:{x:223,y:164},repair:12},
  {id:'copperwake',name:'Copperwake',role:'Forge ship',color:'#ffbc76',hull:'#6d382d',
    bumpers:[{x:130,y:236,r:26},{x:315,y:256,r:30},{x:159,y:315,r:23}],
    rollovers:[{x:126,y:109},{x:223,y:91},{x:313,y:121}],relay:{x:272,y:372},gate:{x:281,y:168},repair:18},
  {id:'nightglass',name:'Nightglass',role:'Command ship',color:'#cbb5ff',hull:'#423362',
    bumpers:[{x:108,y:246,r:25},{x:325,y:228,r:25},{x:223,y:313,r:30}],
    rollovers:[{x:141,y:115},{x:235,y:91},{x:330,y:117}],relay:{x:184,y:390},gate:null},
];

export const tenders=[
  {id:'solace',name:'Solace',role:'Repair tender',color:'#6afac7',hull:'#234e50',gate:{x:205,y:141},
    bumpers:[{x:128,y:197,r:29},{x:224,y:259,r:31},{x:310,y:335,r:27}],
    rollovers:[{x:105,y:116},{x:245,y:103},{x:332,y:114}],relay:{x:183,y:392}},
  {id:'kestrel',name:'Kestrel',role:'Escort carrier',color:'#ffd473',hull:'#64503a',gate:{x:266,y:165},
    bumpers:[{x:336,y:194,r:26},{x:164,y:276,r:34},{x:277,y:305,r:28}],
    rollovers:[{x:136,y:94},{x:216,y:108},{x:313,y:109}],relay:{x:261,y:395}},
  {id:'aster',name:'Aster',role:'Stellar observatory',color:'#b7a5ff',hull:'#3b4275',gate:{x:215,y:149},
    bumpers:[{x:150,y:211,r:25},{x:309,y:193,r:24},{x:222,y:339,r:24}],
    rollovers:[{x:93,y:118},{x:221,y:88},{x:331,y:118}],relay:{x:222,y:403},
    beacons:[{x:302,y:369},{x:124,y:291},{x:230,y:143}]},
  {id:'ember',name:'Ember',role:'Thermal foundry',color:'#ff917f',hull:'#6a222e',gate:{x:201,y:154},
    bumpers:[{x:121,y:237,r:23},{x:321,y:232,r:24},{x:222,y:298,r:29}],
    rollovers:[{x:101,y:92},{x:208,y:101},{x:304,y:92}],relay:{x:223,y:389}}
];
export const shipFor = fleet => fleet ? tenders[fleet.visit?.id]??ships[fleet.index] : null;
export const routeId=(fleet,side)=>fleet?.routes?.[side]??side;
export const destination=(fleet,lane=0)=>lane===0?ships[fleet.visit?fleet.index:fleet.index+1]:tenders[routeId(fleet,lane<0?0:1)];
export const missionGoods=['Repair +50 · Hull pulses','Escort · Cover fire','Chart stars · Nova field','Breach towers · Twin escort'];
export const missionTasks=['Strike four bumpers','Free four magnetic clamps','Roll through the three lit stars in sequence','Destroy the four moving cooling towers'];
export const missionUnits=['4 BUMPERS','4 CLAMPS','3 STARS','4 TOWERS'];

function beginLaunch(table,control,gate){
  table.phase='flight';table.lift=0;
  table.fleet.flight={time:0,origin:gate,aiming:true,lane:0,power:0,age:0,
    held:!!control.fire,charging:false,lastTurn:0,drift:0,lateralVelocity:0,rings:0};
  table.trail.length=0;table.echoes.length=0;
  Object.assign(table.ball,{x:gate.x,y:gate.y,vx:0,vy:0});
  table.events.push({type:'cannon-ready'});
}

export function startRaid(table){
  table.fleet.opening=true;
  table.siege.stage='departing';table.fleet.departure=true;
  beginLaunch(table,{},ships[0].gate);
  table.fleet.flight.lane=1;
}
export function lanes(fleet){
  return fleet.visit||fleet.forwardOnly?[0]:fleet.opening?[-1,1]:[-1,0,1];
}
// Sample edges at input time as well as simulation time. A tap can begin and
// end between two frames. lastTurn also prevents counting one hold twice.
export function steerLauncher(fleet,control){
  const f=fleet.flight;
  if(!f?.aiming)return;
  const turn=Number(!!control.right)-Number(!!control.left);
  if(!fleet.visit&&!fleet.forwardOnly){
    if(turn&&turn!==f.lastTurn)f.lane=fleet.opening?turn:Math.max(-1,Math.min(1,f.lane+turn));
    if(lanes(fleet).includes(control.course))f.lane=control.course;
    f.lastTurn=turn;
  }
  if(turn||control.course!=null)f.held=false;
}
function aimLaunch(table,dt,control){
  const {fleet}=table,f=fleet.flight;
  f.age+=dt;
  steerLauncher(fleet,control);
  // Carrying auto-fire through the capture is an accessible straight-through
  // launch. Releasing it hands control back to the player at zero charge.
  if(f.held&&(!control.fire||control.charge))f.held=false;
  if(f.held){
    f.power=Math.max(0,(f.age-2.6)/1.4);
    if(f.age<4)return;
  }else{
    if(control.fire||control.charge){
      f.charging=true;
      f.power=Math.min(1,f.power+dt*.8);
      return;
    }
    if(!f.charging){f.power=0;return;}
  }
  f.aiming=false;
  f.power=Math.min(1,f.power);
  f.precise=f.power>=.64&&f.power<=.86;
  f.duration=2.95-f.power*.9;
  if(f.precise){table.score+=1500*table.multiplier;table.siege.flux=100;}
  f.shield=!!f.lane;f.credits=[];
  table.events.push({type:'fleet-launch'});
}

// Each crossing is resolved at its fractional time, including fast shots
// between frames. The receiver's magnetic funnel recentres the final approach.
export const slipstream=[{time:.26,x:0},{time:.5,x:82},{time:.74,x:-82}];
export function ringOffset(f,ring){return (f.lane<0?-1:1)*ring.x;}
export function flyBall(table,dt,control){
  const f=table.fleet.flight;
  const turn=control.course??(Number(!!control.right)-Number(!!control.left));
  const oldTime=f.time,oldX=f.drift;
  if(f.bounced){
    f.time=Math.max(0,f.time-dt*.95);f.drift*=Math.exp(-dt*8);
    if(!f.time){
      const lane=f.lane;
      beginLaunch(table,control,f.origin);table.fleet.flight.lane=lane;
      table.fleet.flight.retry=true;
    }
    return;
  }
  f.time=Math.min(1,oldTime+dt/f.duration);
  const goal=f.time<.78?turn*99:0;
  f.lateralVelocity+=((goal-oldX)*182-f.lateralVelocity*24)*dt;
  f.drift+=f.lateralVelocity*dt;
  if(oldTime<.84&&f.time>=.84&&f.shield){
    if(f.power+.13*f.rings<.58){
      f.bounced=true;table.events.push({type:'siege-alarm'});return;
    }
    f.breached=true;table.events.push({type:'breach'});
    for(const points of f.credits)payRing(table,points);
  }
  for(const ring of slipstream){
    if(ring.time<=oldTime||ring.time>f.time)continue;
    const crossing=oldX+(f.drift-oldX)*(ring.time-oldTime)/(f.time-oldTime);
    if(Math.abs(crossing-ringOffset(f,ring))>43)continue;
    f.rings++;f.flash=f.time;
    const points=(f.rings===3?2500:500)*table.multiplier;
    if(f.shield)f.credits.push(points);
    else payRing(table,points);
  }
}
function payRing(table,points){
  table.score+=points;
  table.siege.flux=Math.min(100,table.siege.flux+10);
  table.events.push({type:'slipstream',points});
}

function completeVisit(table,success){
  const {fleet,siege}=table;
  fleet.visit.complete=true;fleet.visit.success=success;fleet.departure=true;
  siege.enemies.length=siege.warnings.length=siege.bolts.length=0;
  siege.stage='departing';
  // Awards travel as cargo until the ball actually lands back at home.
  table.events.push({type:success?'tender-cleared':'tender-timeout'});
}
const checkpointKey='inta.arcade.relay-fleet.v1';
export const approachNames=Object.freeze({fleet:'Relay Fleet',fuel:'Fuel run',raid:'Raid a ship'});
const slotKey=slot=>slot==='fleet'?checkpointKey:slot==='fuel'||slot==='raid'?checkpointKey+'.'+slot:null;

export function fleetCheckpoint(table) {
  const {fleet,siege}=table;
  // The hatch, landing and upgrade events can all repair a relay before
  // its next physics tick. Project that repair without changing live cells
  // or consuming their restart events in the middle of an event dispatch.
  const copy={fleet,events:[],siege:{...siege,cores:siege.cores?.map(c=>({...c}))}};
  const coreHp=syncCores(copy,ships[fleet.index])?.map(c=>c.hp);
  return {version:1,index:fleet.index,captured:fleet.captured??[0,0],fuel:fleet.fuel??0,armament:siege.armament,seed:siege.seed,
    score:table.score,wave:siege.wave,coreHp,ticket:flightTicket(table),hull:siege.hull,maxHull:siege.maxHull,upgrades:siege.upgrades,overload:siege.overload||0,
    rank:table.tour?.rank,points:table.tour?.points,counters:packCounters(table),
    multiplier:table.multiplier,ball:table.ballNumber,kills:siege.kills,flux:siege.flux,orbitMask:table.orbitMask};
}

export function readFleetCheckpoint(storage,slot='fleet') {
  const key=slotKey(slot);
  if(!key)return null;
  try {
    const record=JSON.parse(storage.getItem(key));
    if(record?.version!==1||!Number.isInteger(record.index)||!ships[record.index]||
      !['pulse','lance','fan','bank','chain'].includes(record.armament))return null;
    const valid=(value,low,high)=>Number.isFinite(value)&&value>=low&&value<=high;
    const keel=record.ticket?.fit?.keel;
    const limit=160+(Number.isInteger(keel)&&valid(keel,1,3)?keel*12:0);
    if(!valid(record.maxHull,100,limit)||!valid(record.hull,1,record.maxHull)||
      !valid(record.score,0,1e9)||!valid(record.seed,0,0xffffffff)||
      !valid(record.multiplier,1,5)||!valid(record.ball,1,5)||!valid(record.kills,0,500))return null;
    const upgrades={};
    for(const name of ['split','capacitor','vent','vector','shield','impact','escort','siphon','shatter','feed','magazine']){
      const amount=record.upgrades?.[name];
      if(Number.isInteger(amount)&&valid(amount,1,name==='split'?1:3))upgrades[name]=amount;
    }
    const captured=[0,1].map(i=>Number.isInteger(record.captured?.[i])&&valid(record.captured[i],1,6)?record.captured[i]:0);
    // The cheapest award is six volleys for a 450-point spring core.
    // Keep the old allowance and permit legitimately stacked rewards.
    const allowance=Math.max(72,Math.floor(record.score/75));
    const overload=Number.isSafeInteger(record.overload)&&valid(record.overload,0,allowance)?record.overload:0;
    const fuel=Number.isInteger(record.fuel)?record.fuel&5:0;
    // Older checkpoints only recorded the ship. A missing or invalid
    // wave cannot skip a fuel mission or take the player to another ship.
    const first=record.index*2+1,ready=record.index===1||fuel&(1<<record.index);
    const wave=record.wave===first+1&&ready?first+1:first;
    const cells=record.coreHp;
    const coreHp=Array.isArray(cells)&&cells.length===3&&
      cells.every((hp,i)=>valid(hp,0,record.maxHull*(i===2?.5:.25)))&&
      Math.abs(cells[0]+cells[1]+cells[2]-record.hull)<1e-6?cells:null;
    return {...record,...earnedRank(record),slot,captured,overload,fuel,wave,coreHp,upgrades,flux:valid(record.flux,0,100)?record.flux:0,orbitMask:[1,2].includes(record.orbitMask)?record.orbitMask:0};
  }catch{return null;}
}

// Apply a validated dock record to a fresh cabinet. Physical motion, held
// inputs, active enemies and temporary deck effects never cross the dock.
export function restoreFleetCheckpoint(table,saved){
  table.tour=createTour(false,saved);
  Object.assign(table.fleet,{slot:saved.slot,index:saved.index,fuel:saved.fuel,captured:[...saved.captured]});
  Object.assign(table,{score:saved.score,multiplier:saved.multiplier,ballNumber:saved.ball,orbitMask:saved.orbitMask});
  Object.assign(table.siege,{seed:saved.seed,flux:saved.flux,overload:saved.overload,wave:saved.wave,
    armament:saved.armament,hull:saved.hull,maxHull:saved.maxHull,kills:saved.kills,upgrades:{...saved.upgrades}});
  unpackCounters(table,saved);
  const cells=syncCores(table,ships[saved.index]);
  if(saved.coreHp)cells.forEach((c,i)=>{c.hp=saved.coreHp[i];});
}

export function storeFleetCheckpoint(storage,table,slot=table?.fleet?.slot??'fleet',owner=table?.log?.id) {
  const key=slotKey(slot);
  if(!key||table?.tour?.league||table?.fleet?.challenge)return;
  try {
    // An older tab finishing a voyage cannot write over the pilot's next
    // flight or clear its newer dock. Unticketed legacy saves still work.
    if(owner){
      const current=readStation(storage).logs[slot];
      if(current&&owner!==current.id)return;
      const last=readFleetCheckpoint(storage,slot);
      if(table&&last?.ticket?.id===owner&&last.score>table.score)return;
    }
    if(table){
      postScore(storage,table);
      storage.setItem(key,JSON.stringify(fleetCheckpoint(table)));
    }
    else storage.removeItem(key);
  }catch{/* The current run still works without storage. */}
}

export function stepFleet(table,dt,control) {
  const {fleet,ball,siege}=table;
  if (fleet.flight) {
    const flight=fleet.flight;
    if(flight.aiming){aimLaunch(table,dt,control);return;}
    flyBall(table,dt,control);
    if(flight.time<1)return;
    const returning=fleet.visit;
    if(flight.lane){
      fleet.visit={id:routeId(fleet,flight.lane<0?0:1),seconds:22+(table.fit?.scope||0)*3,hits:0,complete:false};
    }else{
      if(!returning){fleet.index++;table.spine=null;}
      fleet.visit=null;fleet.forwardOnly=false;
    }
    fleet.flight=null;
    fleet.departure=false;
    // The cannon enters via the receiving ship's launch lane. The same ball,
    // score, upgrades and remaining hull continue into the next engagement.
    table.skyRoute=false;
    Object.assign(ball,{x:shooter.x,y:shooter.y-60,vx:-4,vy:-1165});
    table.inShooter=true;
    siege.rounds=null;
    table.phase='playing';
    table.saveUntil=table.t+8;
    table.ballSaveUsed=false;
    if(returning){
      if(returning.success){
        fleet.captured??=[0,0];
        fleet.captured[returning.id%2]||=siege.wave;
        table.score+=2500*table.multiplier;
        siege.overload=(siege.overload||0)+3*(table.fit?.cargo||0);
        if(returning.id===0)siege.hull=Math.min(siege.maxHull,siege.hull+50);
        else if(returning.id===2)siege.flux=100;
        else siege.upgrades.escort=Math.min(3,(siege.upgrades.escort??0)+1);
        if(table.fit?.relay){
          table.focus=1;table.focusLock=false;
          siege.hull=Math.min(siege.maxHull,siege.hull+25);
          for(const sign of [-1,1])table.echoes.push({x:223+sign*64,y:203,vx:sign*277,vy:347});
          table.events.push({type:'multiball'});
        }
      }
      fleet.departure=fleet.forwardOnly=!fleet.opening;
      fleet.opening=false;
      siege.stage=fleet.departure?'departing':'combat';
      siege.nextSpawn=siege.elapsed+2;
      table.events.push({type:'homecoming',id:returning.id,success:returning.success});
      return;
    }
    if(fleet.visit){
      siege.stage='sortie';
      // Kestrel's hangar has four moving clamps. They use the same damage
      // and intercept rules as combat drones, without spawning another wave.
      if(fleet.visit.id===1)for(let n=0;n<4;n++){
        const x=[135,313,96,332][n],y=n<2?119:385;
        siege.enemies.push({type:'scout',clamp:true,id:++siege.sequence,phase:n*Math.PI/2,
          x,y,anchorX:x,anchorY:y,hp:5,maxHp:5,radius:16,ramAt:0,age:0,stagger:0});
      }
      // The inner pair counter-rotate. A bank shot through the two rings
      // can break both assemblies, and a fast ram bypasses the stalks.
      if(fleet.visit.id===3)for(let n=0;n<4;n++){
        const radius=n<2?154:72,phase=n*Math.PI+(n<2?0:Math.PI/2);
        siege.enemies.push({type:'scout',clamp:true,tower:true,id:++siege.sequence,phase,
          x:223+Math.cos(phase)*radius,y:253+Math.sin(phase)*radius,orbit:radius,
          hp:7,maxHp:7,radius:21,ramAt:0,age:0,stagger:0});
      }
      table.events.push({type:'tender-arrived'});
      return;
    }
    table.ballNumber=Math.max(1,table.ballNumber-1);
    siege.stage='combat';
    siege.nextSpawn=siege.elapsed+2.1;
    siege.hull=Math.min(siege.maxHull,siege.hull+(ships[fleet.index-1].repair??0));
    table.score+=750;
    table.events.push({type:'fleet-arrived'});
    return;
  }
  if(fleet.visit&&!fleet.visit.complete){
    const mission=fleet.visit;
    if(table.phase==='playing')mission.seconds=Math.max(0,mission.seconds-dt);
    if(mission.id===2&&table.phase==='playing'&&!table.inShooter&&!table.orbit){
      const target=tenders[2].beacons[mission.hits];
      if(target&&Math.hypot(ball.x-target.x,ball.y-target.y)<=31){
        mission.hits++;
        const points=1250*table.multiplier;
        table.score+=points;table.flashes.push({...target,points,t:table.t});
        table.events.push({type:'aster-star',count:mission.hits});
      }
    }
    const cleared=mission.hits>=(mission.id===2?3:4);
    if(cleared||mission.seconds===0)completeVisit(table,cleared);
    return;
  }
  const towing=fleet.departure&&control.fire&&!control.aim&&!table.inShooter&&!table.orbit&&table.phase==='playing';
  // Pull the sphere vertically into the field before it crosses the metal
  // bumpers. Releasing the magnet drops it back to the physical table.
  table.lift=Math.max(0,Math.min(54,(table.lift||0)+(towing?dt*128:-dt*126)));
  if(!fleet.departure||table.inShooter||table.orbit||table.phase!=='playing')return;
  const gate=shipFor(fleet).gate;
  const dx=gate.x-ball.x,dy=gate.y-ball.y;
  const range=Math.hypot(dx,dy);
  if(range<=26){
    beginLaunch(table,control,gate);
    return;
  }
  // The open launcher has a wide capture field in the upper playfield.
  // Momentum and collisions still carry the ball into the socket.
  const pull=control.fire&&!control.aim?1450:range<145?1050:0;
  if(pull){
    const guided=control.fire&&!control.aim;
    const damping=guided?Math.min(10,1600/range):1.65;
    ball.vx+=(dx/range*pull-damping*ball.vx)*dt;
    ball.vy+=(dy/range*pull-damping*ball.vy-(guided?740:0))*dt;
    // A straight tractor beam from directly below a pop bumper can hold the
    // ball against its rubber forever. Steer tangentially until the line to
    // the socket clears and the magnet lifts us above the obstacles.
    if(towing&&table.lift<26)for(const b of shipFor(fleet).bumpers){
      const rx=b.x-ball.x,ry=b.y-ball.y;
      const along=(rx*dx+ry*dy)/range,across=(rx*dy-ry*dx)/range;
      if(along<0||along>Math.min(102,range)||Math.abs(across)>b.r+12)continue;
      const bias=across<0?-1:1;
      ball.vx-=bias*dy/range*2600*dt;
      ball.vy+=bias*dx/range*2600*dt;
      break;
    }
  }
}

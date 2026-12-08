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

export const shipFor = fleet => fleet ? ships[fleet.index] : null;
const checkpointKey='inta.arcade.relay-fleet.v1';

export function fleetCheckpoint(table) {
  const {fleet,siege}=table;
  return {version:1,index:fleet.index,armament:siege.armament,seed:siege.seed,
    score:table.score,hull:siege.hull,maxHull:siege.maxHull,upgrades:siege.upgrades,
    multiplier:table.multiplier,ball:table.ballNumber,kills:siege.kills};
}

export function readFleetCheckpoint(storage) {
  try {
    const record=JSON.parse(storage.getItem(checkpointKey));
    if(record?.version!==1||!Number.isInteger(record.index)||!ships[record.index]||
      !['pulse','lance','fan'].includes(record.armament))return null;
    const valid=(value,low,high)=>Number.isFinite(value)&&value>=low&&value<=high;
    if(!valid(record.maxHull,100,160)||!valid(record.hull,1,record.maxHull)||
      !valid(record.score,0,1e9)||!valid(record.seed,0,0xffffffff)||
      !valid(record.multiplier,1,5)||!valid(record.ball,1,5)||!valid(record.kills,0,500))return null;
    const upgrades={};
    for(const name of ['split','capacitor','vent','vector','shield','impact']){
      const amount=record.upgrades?.[name];
      if(Number.isInteger(amount)&&valid(amount,1,name==='split'?1:3))upgrades[name]=amount;
    }
    return {...record,upgrades};
  }catch{return null;}
}

export function storeFleetCheckpoint(storage,table) {
  try {
    if(table)storage.setItem(checkpointKey,JSON.stringify(fleetCheckpoint(table)));
    else storage.removeItem(checkpointKey);
  }catch{/* The current run still works without storage. */}
}

export function stepFleet(table,dt,control) {
  const {fleet,ball,siege}=table;
  if (fleet.flight) {
    const flight=fleet.flight;
    flight.time=Math.min(1,flight.time+dt/1.65);
    if(flight.time<1)return;
    fleet.index++;
    fleet.flight=null;
    fleet.departure=false;
    // The cannon enters via the receiving ship's launch lane. The same ball,
    // score, upgrades and remaining hull continue into the next engagement.
    Object.assign(ball,{x:shooter.x,y:shooter.y-60,vx:-4,vy:-1165});
    table.inShooter=true;
    table.phase='playing';
    table.saveUntil=table.t+8;
    table.ballSaveUsed=false;
    table.ballNumber=Math.max(1,table.ballNumber-1);
    siege.stage='combat';
    siege.nextSpawn=siege.elapsed+2.1;
    siege.hull=Math.min(siege.maxHull,siege.hull+(ships[fleet.index-1].repair??0));
    table.score+=750;
    table.events.push({type:'fleet-arrived'});
    return;
  }
  if(!fleet.departure||table.inShooter||table.phase!=='playing')return;
  const gate=shipFor(fleet).gate;
  const dx=gate.x-ball.x,dy=gate.y-ball.y;
  const range=Math.hypot(dx,dy);
  if(range<=26){
    table.phase='flight';
    fleet.flight={time:0,origin:gate};
    table.trail.length=0;
    ball.vx=0;ball.vy=0;
    table.events.push({type:'fleet-launch'});
    return;
  }
  // The open launcher has a wide capture field in the upper playfield.
  // Momentum and collisions still carry the ball into the socket.
  const pull=control.fire&&!control.aim?1450:range<145?1050:0;
  if(pull){
    ball.vx+=dx/range*pull*dt;
    ball.vy+=dy/range*pull*dt;
  }
}

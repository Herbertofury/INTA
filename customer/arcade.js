import {gameSaves} from './pinball-saves.mjs';
import {logFlight} from './pinball-flight-log.mjs';
import {debrief} from './pinball-debrief.mjs';
import {beginLesson,flyLesson,mountSchool,sightRing,lessons} from './pinball-school.mjs';
import {bridge,updateKit} from './pinball-bridge.mjs';
import {captureFinish,startReview} from './pinball-replay.mjs';
import {batContact,checkClimb,clearStreak,recoilRam,stuntPanel} from './pinball-kinetics.mjs';
import {chronicle,compass} from './pinball-gyro.mjs';
import {exitImpulse,keyAim,paintKick} from './pinball-thrust.mjs';
import {boardFlight,postScore,stationMilestone} from './pinball-station.mjs';
import {stationConsole,portButton} from './pinball-port.mjs';
import {playFoil} from './pinball-acoustics.mjs';
import {awardFoil,readMedals,duelMoves,prepareDuel,readDuels,saveDuel,techniqueHint} from './pinball-duel.mjs';
import {commandPanel,flatCommand} from './pinball-command-panel.mjs';
import {flatChips,trackScore} from './pinball-reel.mjs';
import {cards,capsuleShot,createTour,openTour,recordNames,sendWave,shotPaid} from './pinball-scoring.mjs';
import {machines,lampStatus,bowEdge} from './pinball-meridian.mjs';
import {flatWells,chambers} from './pinball-reactor-art.mjs';
import {capacity,reload,coreNames} from './pinball-reactors.mjs';
import {rampStep,skyway} from './pinball-skyways.mjs';
import {isLong,longRails,longFlippers,laneLogic,drawExtension} from './pinball-spine.mjs';
import {prepareMascotAtlas,mascotAtlasFrame} from './mascot-atlas.mjs';
import {roomFor} from './pinball-rooms.mjs';
import {stepDeck,dismount,mapDeck} from './pinball-boarding.mjs';
import {refitExchange} from './pinball-refit.mjs';
import {armaments,supportRank,redraft,chooseSiegeUpgrade,createDailySiege,createEndlessSiege,createSiege,siegeUpgrades,stepSiege} from './pinball-siege.mjs';
import {orbitWires,enterOrbit,advanceOrbit} from './pinball-table.mjs';
import {approachNames,destination,routeId,missionGoods,missionTasks,missionUnits,tenders,startRaid,steerLauncher,lanes,slipstream,ringOffset,readFleetCheckpoint,restoreFleetCheckpoint,shipFor,ships,stepFleet,storeFleetCheckpoint} from './pinball-fleet.mjs';
import {PINBALL,bumpers,cabinetRail,circuit,drain,flipperAngle,flipperLength,flipperRubber,flippers,laneGuides,laneHeads,launchGate,launchGateSegment,rollovers,shooter,shooterRail,slingFaces,slingSegments,solidRails} from './pinball-table.mjs';
/* INTA customer arcade. Original pinball, with thin adapters over the shared
 * Cyber Survivors and Packet Duel engines. No game starts before Play.
 * Local scores are entertainment data; games never touch service requests. */

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const recordKey = 'inta.customer.arcade.v1';
const validScore = value => Number.isSafeInteger(value)&&value>=0;
const dailyScores = value => Object.fromEntries(Object.entries(value||{})
  .filter(([day,score])=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&validScore(score))
  .sort(([a],[b])=>b.localeCompare(a)).slice(0,14));
const readRecord = () => {
  let saved;
  try { saved=JSON.parse(gameSaves.getItem(recordKey) || '{}'); } catch { saved={}; }
  const record=Object.fromEntries(['pinball','siege','endless','endlessWave','fleet','survivors',...recordNames].map(key=>[key,validScore(saved?.[key])?saved[key]:0]));
  record.daily=dailyScores(saved?.daily);
  return record;
};
const writeRecord = value => gameSaves.setItem(recordKey,JSON.stringify(value));

const CHARACTER_ACTIONS = Object.freeze({
  idle:['RestPose','Idle1_1','Idle','Blink','Acknowledge'],
  left:['MoveLeft','MovingLeft','LookLeft','RestPose'],
  right:['MoveRight','MovingRight','LookRight','RestPose'],
  up:['MoveUp','MovingUp','LookUp','RestPose'],
  down:['MoveDown','MovingDown','LookDown','RestPose'],
  start:['Wave','Greet','Greeting','Pleased','RestPose'],
  celebrate:['Congratulate','Pleased','GetAttention','Wave','RestPose'],
  think:['Thinking','Think','Explain','Acknowledge','RestPose'],
  recover:['Sad','Alert','Explain','RestPose'],
});

/** Sample original converted ACS frames from a caller-owned game clock.
 * No timers, audio, network work or hidden animation loop. */
const characterAnimationCache = new WeakMap();
export function sampleCharacterFrame(data,action='idle',elapsed=0,motion=true) {
  if(!data?.animations||!Array.isArray(data.framesize)||data.framesize.length!==2||data.framesize.some(v=>!Number.isFinite(v)||v<=0||v>2048))return null;
  const key=motion?action:'idle';let cache=characterAnimationCache.get(data);
  if(!cache){cache=new Map();characterAnimationCache.set(data,cache);}
  if(!cache.has(key)){
    const names=Object.keys(data.animations),lookup=new Map(names.map(name=>[name.toLowerCase(),name]));
    let name=(CHARACTER_ACTIONS[key]||CHARACTER_ACTIONS.idle).map(value=>lookup.get(value.toLowerCase())).find(Boolean);
    name??=lookup.get('restpose')||names.find(value=>data.animations[value]?.frames?.some(frame=>frame.images?.length));
    const frames=data.animations[name]?.frames?.slice(0,400)||[];
    const visible=frame=>Array.isArray(frame?.images)&&frame.images.some(image=>Array.isArray(image)&&image.length>=2&&image.slice(0,2).every(v=>Number.isFinite(v)&&v>=0));
    const fallback=frames.find(visible)||names.flatMap(value=>data.animations[value]?.frames?.slice(0,1)||[]).find(visible);
    const durations=frames.map(frame=>clamp(Number(frame.duration)||100,16,2500));
    cache.set(key,{frames,durations,fallback,total:Math.min(12000,durations.reduce((a,b)=>a+b,0))});
  }
  const {frames,durations,fallback,total}=cache.get(key);if(!fallback||!frames.length)return null;if(!motion)return fallback;
  let time=(Number.isFinite(elapsed)?Math.max(0,elapsed):0)%total,previous=fallback;
  for(let i=0;i<frames.length;i++){if(frames[i].images?.length)previous=frames[i];if(time<durations[i])return previous;time-=durations[i];}
  return previous;
}

/** Decode exactly one selected character. Stale fetches cannot replace it. */
export function createArcadeCharacter({assetBase,fetcher=(...args)=>fetch(...args),imageFactory=()=>new Image(),onChange=()=>{}}={}) {
  let catalog=new Map(),current=null,controller=null,pendingImage=null,generation=0,dead=false;
  function disposeImage(image){if(!image)return;image.onload=image.onerror=null;image.src='';}
  function invalidate(){generation++;controller?.abort();controller=null;disposeImage(pendingImage);pendingImage=null;disposeImage(current?.image);for(const piece of current?.atlas||[])disposeImage(piece.image);current=null;}
  return {
    setCatalog(items){catalog=new Map((items||[]).filter(item=>/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id)&&typeof item.name==='string').map(item=>[item.id,{id:item.id,name:item.name}]));},
    async select(id){
      if(dead||!catalog.has(id))return false;if(current?.id===id)return true;
      invalidate();const token=generation;controller=new AbortController();
      try{
        const response=await fetcher(new URL(`${id}/agent.json`,assetBase),{signal:controller.signal});if(!response.ok)throw Error('Character data unavailable.');
        const data=await response.json();if(token!==generation||dead)return false;if(!sampleCharacterFrame(data))throw Error('Character frames unavailable.');
        if(id==='dot'||id==='saeko'){
          const atlas=await prepareMascotAtlas(new URL(`${id}/map.png`,assetBase).href,{fetcher,signal:controller.signal});
          if(token!==generation||dead){for(const piece of atlas)disposeImage(piece.image);return false;}
          current={...catalog.get(id),data,atlas};controller=null;onChange({id,status:'ready'});return true;
        }
        const image=imageFactory();pendingImage=image;
        await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('Character image unavailable.'));image.src=new URL(`${id}/map.png`,assetBase).href;controller.signal.addEventListener('abort',()=>reject(Error('Character changed.')),{once:true});});
        if(token!==generation||dead){disposeImage(image);return false;}
        image.onload=image.onerror=null;pendingImage=null;current={...catalog.get(id),data,image};controller=null;onChange({id,status:'ready'});return true;
      }catch(error){if(token===generation&&!dead){disposeImage(pendingImage);pendingImage=null;controller=null;onChange({id,status:'unavailable'});}return false;}
    },
    draw(ctx,x,y,height,elapsed=0,action='idle',motion=true){
      if(!current||!ctx)return false;const frame=sampleCharacterFrame(current.data,action,elapsed,motion);if(!frame)return false;
      const [w,h]=current.data.framesize,scale=Math.min(height/h,height*1.35/w),width=w*scale,drawHeight=h*scale;
      for(const image of frame.images||[]){const [sx,sy]=image;if(!Number.isFinite(sx)||!Number.isFinite(sy)||sx<0||sy<0)continue;const cell=current.atlas?mascotAtlasFrame(current.atlas,sx,sy):null;if(current.atlas&&!cell)continue;ctx.drawImage(cell?.image||current.image,cell?.x??sx,cell?.y??sy,w,h,x-width/2,y-drawHeight+height*.22,width,drawHeight);}
      return true;
    },
    get id(){return current?.id||null;},
    get name(){return current?.name||null;},
    destroy(){if(dead)return;dead=true;invalidate();catalog.clear();},
  };
}

const CHARACTER_CUES = Object.freeze({
  pinball:{overdrive:['Double points for ten seconds. Use those flippers!','Congratulate'],start:['Three balls, one familiar friend. Let’s keep the signal alive.','Wave'],circuit:['Circuit complete! Your multiplier is growing.','Congratulate'],'ball-lost':['Another ball, another chance. Try timing the flipper a little later.','Explain'],defeat:['Good game. Your best score stays here whenever you return.','Acknowledge'],wave:['The relay held. Pick an upgrade for the next wave.','Congratulate'],victory:['Signal secured! The whole station can hear us again.','Congratulate']},
  survivors:{start:['I’m in the arena with you. Keep moving; your defenses fire automatically.','Wave'],level:['Choose the defense that covers the threats you are seeing.','Thinking'],victory:['Environment secured. Open the field notes to see the real defensive lessons.','Congratulate'],defeat:['We can try a different security stack. Every run teaches something.','Explain']},
  cards:{start:['I’ll watch your side of the table. Keep a balance of affordable cards and defenses.','Wave'],turn:['Check your energy and your opponent’s Guard before choosing a target.','Thinking'],victory:['Signal secured! Careful trades made the difference.','Congratulate'],defeat:['A fresh opening hand can change the match. Let’s try again.','Explain'],draw:['A close match. Try another opening to break the tie.','Acknowledge']},
});
export function arcadeCompanionEvent(game,type,character,details={}) {
  const cue=game==='pinball'&&type==='start'&&details.mode&&details.mode!=='classic'
    ? ['Drones incoming. Let’s keep the relay online.','Wave'] : CHARACTER_CUES[game]?.[type];
  if(!cue)return null;
  return {...details,game,type,character,text:cue[0],animation:cue[1]};
}

/** Turn the shared Hub's links into real customer-site destinations. */
export function cardDestination(href,tools=[]) {
  let destination=href;
  if(href==='#checklist')destination='https://herbertofury.github.io/INTA/#checklist';
  else if(href.startsWith('#tool/')){const tool=tools.find(item=>item.id===href.slice(6));destination=tool?.homepage||tool?.sourceUrl||'';}
  try{const url=new URL(destination);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}
}

/** One cancellable animation loop. A paused game owns zero scheduled frames. */
export function createFrameLoop(onFrame,{request=callback=>requestAnimationFrame(callback),cancel=id=>cancelAnimationFrame(id)}={}) {
  let enabled=false,pending=null,disposed=false,epoch=0;
  function schedule(){const ticket=epoch;pending=request(now=>tick(now,ticket));}
  function stop(){enabled=false;epoch++;if(pending!==null)cancel(pending);pending=null;}
  function tick(now,ticket){if(ticket!==epoch||!enabled||disposed)return;pending=null;try{onFrame(now);}catch(error){stop();throw error;}if(enabled&&!disposed&&pending===null)schedule();}
  return {
    start(){if(disposed||enabled)return;enabled=true;epoch++;schedule();},
    stop,
    destroy(){stop();disposed=true;},
    get running(){return enabled&&!disposed;}
  };
}

export {PINBALL};
// W3C Standard Gamepad button indices, stored as a mask for press and release edges.
const PINBALL_PAD = Object.freeze({action:1,focus:1<<8,nudge:1<<1,fire:1<<2,left:(1<<4)|(1<<6),right:(1<<5)|(1<<7),start:1<<9,up:1<<12,down:1<<13});
const PINBALL_MODES = {
  classic:{title:'Packet Pinball',tab:'Classic table',start:'Play Pinball',guide:'Light the rollover lanes for a multiplier. Keep three balls alive with your flippers.'},
  siege:{title:'Signal Siege',tab:'Signal Siege',start:'Start Siege',guide:'Defend the relay through five waves. Use recoil to steer and draft upgrades between waves.'},
  daily:{title:'Daily Relay',tab:'Daily Relay',start:'Start Daily Relay',guide:'The same seed all day for every player. A new relay challenge starts at midnight UTC.'},
  endless:{title:'Endless Relay',tab:'Endless Relay',start:'Start Endless Relay',guide:'Survive as long as you can. A stronger carrier arrives every fifth wave.'},
  fleet:{title:'Relay Fleet',tab:'Relay Fleet',start:'Deploy',guide:'Defend three ships. After clearing a ship, hold Fire to recoil toward the lit cannon and ride it to the next deck.'},
};
export function createPinballState() {
  return {ball:{x:shooter.x,y:shooter.y,vx:0,vy:0},phase:'ready',score:0,ballNumber:1,balls:3,
    multiplier:1,lights:[false,false,false],bumperFlash:[0,0,0],targetFlash:[0,0,0],
    left:0,right:0,charge:0,t:0,lastScore:0,combo:0,events:[],trail:[],saveUntil:0,returning:null,inShooter:false,
    nudgeTimes:[],tiltUntil:0,gateCooldown:0,slingCooldown:[0,0],ballSaveUsed:false,
    chargeHits:0,overdriveUntil:0,skillUntil:0,flashes:[],orbit:null,orbitMask:0,
    echoes:[],focus:1,slowed:false,focusLock:false};
}

export function launchPinball(state) {
  if (state.phase !== 'ready') return false;
  reload(state);
  state.ball.vy = -(1070 + state.charge * 230);
  state.ball.vx = -4;
  state.phase = 'playing';state.inShooter=true;
  openTour(state);
  state.skyRoute=isLong(state)&&!state.fleet.departure&&state.charge>=.9;
  if(!state.ballSaveUsed)state.saveUntil = Math.max(state.saveUntil,state.t+8);
  state.skillUntil = state.charge >= .62 && state.charge <= .84 ? state.t + 3.2 : 0;
  state.charge = 0; state.events.push({type:'launch'}); return true;
}

function scoreHit(s, amount, x, y, type = 'bumper') {
  s.combo = s.t - s.lastScore < 2 ? Math.min(5, s.combo + 1) : 1;
  s.lastScore = s.t;
  const points = amount * s.multiplier * (s.t < s.overdriveUntil ? 2 : 1);
  if(type==='bumper'&&s.siege?.stage==='sortie'&&s.fleet.visit.id===0)s.fleet.visit.hits++;
  if(type==='bumper'&&s.siege?.upgrades.siphon)s.siege.flux=Math.min(100,s.siege.flux+4*s.siege.upgrades.siphon);
  if (type === 'bumper' && s.t >= s.overdriveUntil && ++s.chargeHits === 8) {
    s.chargeHits = 0;
    s.overdriveUntil = s.t + 10;
    s.events.push({type:'overdrive'});
  }
  s.flashes.push({x,y,points,t:s.t});
  if(type==='orbit-pair'||type==='vault'||type==='prism-split'||type==='bumper'&&s.overdriveUntil===s.t+10){
    if(!s.echoes.length){
      for(const sign of [-1,1])s.echoes.push({x:223+sign*65,y:type==='vault'||type==='prism-split'?-726:369,vx:sign*160,vy:-385});
      s.events.push({type:'multiball'});
    }
  }
  if (s.flashes.length > 18) s.flashes.shift();
  s.score += points;
  s.events.push({type,x,y,points});
  if(s.tour)shotPaid(s,type,points,y);
}

function segmentBounce(b, ax, ay, bx, by, thickness = 0, restitution = .79, surfaceX = 0, surfaceY = 0) {
  const radius = PINBALL.radius+thickness;
  if(b.x+radius<Math.min(ax,bx)||b.x-radius>Math.max(ax,bx)||
    b.y+radius<Math.min(ay,by)||b.y-radius>Math.max(ay,by))return false;
  const ex = bx-ax, ey = by-ay;
  const u = clamp(((b.x-ax)*ex+(b.y-ay)*ey)/(ex*ex+ey*ey || 1),0,1);
  const px = ax+u*ex, py = ay+u*ey;
  let nx = b.x-px, ny = b.y-py, distance = Math.hypot(nx,ny);
  if (distance >= radius) return false;
  if (distance < .001) { const length = Math.hypot(ex,ey)||1; nx = -ey/length; ny = ex/length; distance = 0; }
  else { nx /= distance; ny /= distance; }
  b.x += nx*(radius-distance+.08); b.y += ny*(radius-distance+.08);
  const toward = (b.vx-surfaceX)*nx+(b.vy-surfaceY)*ny;
  if (toward < 0) { b.vx -= (1+restitution)*toward*nx; b.vy -= (1+restitution)*toward*ny; }
  return toward < 0;
}

function returnBall(s,reason) {
  clearStreak(s);
  s.phase='returning';s.lift=0;s.skyRoute=false;
  s.returning={started:s.t,fromX:reason==='short-launch'?shooter.x:clamp(s.ball.x,48,390)};
  Object.assign(s.ball,{x:s.returning.fromX,y:drain.y,vx:0,vy:0});
  s.inShooter=false;s.trail=[];s.charge=0;s.skillUntil=0;
  s.events.push({type:reason});
}

function advanceReturn(s) {
  const progress=clamp((s.t-s.returning.started)/.72,0,1);
  if(progress<.82){
    s.ball.x=s.returning.fromX+(shooter.x-s.returning.fromX)*progress/.82;
    s.ball.y=drain.y;
  }else{
    s.ball.y=drain.y+(shooter.y-drain.y)*(progress-.82)/.18;
    s.ball.x=shooter.x;
  }
  if(progress<1)return;
  s.returning=null;s.phase='ready';s.events.push({type:'returned'});
}

export function stepPinball(s, dt, input = {}) {
  if (!Number.isFinite(dt) || dt <= 0 || dt > .05 || s.phase === 'over' || s.siege?.stage==='draft') return;
  if(s.deck){stepDeck(s,dt,input);return;}
  if(!input.focus)s.focusLock=false;
  s.slowed=!!input.focus&&!s.focusLock&&s.phase==='playing'&&s.focus>0;
  s.focus=clamp(s.focus+dt*(s.slowed?-1/(2+.5*(s.fit?.chrono||0)):.09),0,1);
  if(!s.focus)s.focusLock=true;
  if(s.slowed)dt*=.36;
  const steps=Math.max(1,Math.ceil(dt*240));
  for (let index=0;index<steps&&s.phase!=='over';index++) {
    simulatePinball(s,dt/steps,input);
    if (s.siege) stepSiege(s,dt/steps,input);
    if(s.siege?.recovery)checkClimb(s);
    if (s.fleet) stepFleet(s,dt/steps,input);
    if (s.siege?.stage==='draft') break;
  }
}

// Echoes share switches, impulses and score. Their loss never consumes a
// reserve. If the shooter drains, control transfers to a surviving echo.
function stepEchoes(s,dt,leftOld,rightOld) {
  for(let i=s.echoes.length-1;i>=0;i--){
    const b=s.echoes[i],oldY=b.y;
    b.vy+=PINBALL.gravity*dt;
    b.x+=b.vx*dt;b.y+=b.vy*dt;
    if(b.y>drain.y){s.echoes.splice(i,1);continue;}
    for(const edge of isLong(s)?longRails:solidRails)segmentBounce(b,...edge,2,.74);
    if(isLong(s))laneLogic(s,b,oldY,scoreHit,dt);
    segmentBounce(b,...launchGateSegment,2,.72);
    for(const face of slingSegments)if(segmentBounce(b,...face,3,.68))b.vy=Math.min(b.vy,-245);
    for(const f of isLong(s)?longFlippers:flippers){
      const q=flipperAngle(f,s[f.side]),old=flipperAngle(f,f.direction===1?leftOld:rightOld);
      const omega=(q-old)/dt;
      segmentBounce(b,f.x,f.y,f.x+Math.cos(q)*flipperLength,f.y+Math.sin(q)*flipperLength,
        flipperRubber,.63,-omega*(b.y-f.y),omega*(b.x-f.x));
    }
    if(s.tour)capsuleShot(s,b,scoreHit);
    for(const [j,pop] of (shipFor(s.fleet)?.bumpers??bumpers).entries()){
      const dx=b.x-pop.x,dy=b.y-pop.y,d=Math.hypot(dx,dy)||1;
      if(d>pop.r+9)continue;
      const x=dx/d,y=dy/d;
      b.x=pop.x+x*(pop.r+9.1);b.y=pop.y+y*(pop.r+9.1);
      const kick=230-1.45*Math.min(0,b.vx*x+b.vy*y);
      b.vx+=kick*x;b.vy+=kick*y;
      if(s.bumperFlash[j]<.03){s.bumperFlash[j]=.22;scoreHit(s,100,pop.x,pop.y,'bumper');}
    }
    const speed=Math.hypot(b.vx,b.vy);
    if(speed>1450){b.vx*=1450/speed;b.vy*=1450/speed;}
  }
}

function simulatePinball(s, dt, input) {
  s.t += dt;
  if(s.phase==='flight')return;
  s.gateCooldown = Math.max(0,s.gateCooldown-dt);
  s.bumperFlash = s.bumperFlash.map(v=>Math.max(0,v-dt));
  s.targetFlash = s.targetFlash.map(v=>Math.max(0,v-dt));
  const tilt = s.t < s.tiltUntil;
  const leftOld = s.left, rightOld = s.right;
  // Standard pad triggers can hold a cradle part-way or make a quiet
  // short pass. Shoulders and digital inputs always retain a full stroke.
  const left=tilt||!input.left?0:clamp(input.leftPower??1,0,1);
  const right=tilt||!input.right?0:clamp(input.rightPower??1,0,1);
  s.left+=clamp(left-s.left,-dt*12,dt*(6+12*left));
  s.right+=clamp(right-s.right,-dt*12,dt*(6+12*right));
  if (leftOld===0&&s.left>0 || rightOld===0&&s.right>0) s.events.push({type:'flipper-up'});
  if(s.phase==='returning'){advanceReturn(s);return;}
  if (s.phase === 'ready') { if (input.charge) s.charge = Math.min(1,s.charge+dt*.72); return; }
  if(s.spine&&!tilt&&(s.left>leftOld||s.right>rightOld||input.fire||input.nova))s.spine.voltage=1;
  if(s.echoes.length)stepEchoes(s,dt,leftOld,rightOld);
  const b=s.ball, oldY=b.y;
  if(s.orbit){
    const ride=s.orbit;
    if(ride.ramp){rampStep(s,dt,scoreHit);if(!s.orbit)exitImpulse(s,ride);return;}
    const exit=advanceOrbit(s,dt);
    if(!s.orbit)exitImpulse(s,ride);
    if(s.tour)capsuleShot(s,b,scoreHit);
    if(exit)scoreHit(s,exit==='orbit-pair'?1500:350,b.x,b.y,exit);
    return;
  }
  const extended=isLong(s),raised=s.lift>=26;
  if(s.fit?.brake&&s.slowed&&input.left&&input.right&&!tilt&&!s.inShooter){
    const damp=Math.exp(-dt*7);
    b.vx*=damp;b.vy=b.vy*damp-dt*PINBALL.gravity;
  }
  if(s.physics)s.physics.step(b,dt,s.inShooter,extended,raised);
  else{
    b.vy+=PINBALL.gravity*dt;
    const drag=Math.pow(.9992,dt*120); b.vx*=drag; b.vy*=drag;
    b.x+=b.vx*dt; b.y+=b.vy*dt;
    for(const rail of extended?longRails:solidRails){
      if(raised&&rail[1]>=455&&rail[3]>=455&&rail[0]>70&&rail[0]<380)continue;
      segmentBounce(b,...rail,2,.74);
    }
    if(!s.inShooter)segmentBounce(b,...launchGateSegment,2,.72);
  }
  if(s.inShooter && b.x<shooter.railX-PINBALL.radius)s.inShooter=false;
  if(s.tour)capsuleShot(s,b,scoreHit);
  if(s.skyRoute&&!s.inShooter&&b.y<138&&b.x<=282&&b.x>=154){
    // The top rollover doubles as a diverter. A full plunger feeds the
    // open bore, where the two induction spinners take over.
    b.vx=(223-b.x)*650/Math.max(25,b.y+52);b.vy=-650;
    s.skyRoute=false;
  }
  if(extended&&!raised)laneLogic(s,b,oldY,scoreHit,dt);
  enterOrbit(s,oldY);
  if(s.orbit)return;
  // Beveled lane entries shed a near-stationary ball toward the corresponding inlane.
  if(Math.abs(b.vx)<8&&Math.abs(b.vy)<13){
    for(const [x,y] of laneHeads){
      if(Math.abs(b.x-x)<3&&b.y<y&&y-b.y<12)b.vx=x<drain.x?28:-28;
    }
  }
  const ship=shipFor(s.fleet);
  const activeBumpers=ship?.bumpers??bumpers;
  const activeRollovers=ship?.rollovers??rollovers;
  for (let i=0;i<activeBumpers.length;i++) {
    const bumper=activeBumpers[i],dx=b.x-bumper.x,dy=b.y-bumper.y,d=Math.hypot(dx,dy)||1;
    if ((s.lift||0)<26 && d < bumper.r+PINBALL.radius) {
      const nx=dx/d,ny=dy/d;
      b.x=bumper.x+nx*(bumper.r+PINBALL.radius+.2);b.y=bumper.y+ny*(bumper.r+PINBALL.radius+.2);
      const velocity=b.vx*nx+b.vy*ny;
      // Free play has no invaders. A deliberate recoil strike on a pop
      // bumper pays the same Meteor trick, before its impulse reverses.
      if(velocity<0&&s.tour?.league)recoilRam(s,Math.hypot(b.vx,b.vy));
      if (velocity<0) {b.vx-=velocity*1.4*nx;b.vy-=velocity*1.4*ny;}
      b.vx+=nx*230;b.vy+=ny*230;
      if(s.bumperFlash[i] < .03){s.bumperFlash[i]=.22;scoreHit(s,100,bumper.x,bumper.y);}
    }
  }
  for(let i=0;i<activeRollovers.length;i++) {
    const target=activeRollovers[i];
    if(Math.hypot(b.x-target.x,b.y-target.y)<27 && s.targetFlash[i]===0){
      s.targetFlash[i]=.8;
      if (s.t < s.skillUntil) {
        s.skillUntil = 0;
        scoreHit(s,700,target.x,target.y,'skill');
      }
      if(!s.lights[i]){s.lights[i]=true;scoreHit(s,250,target.x,target.y,'target');}
      if(s.lights.every(Boolean)){s.multiplier=Math.min(5,s.multiplier+1);s.lights.fill(false);scoreHit(s,500,232,145,'circuit');}
    }
  }
  if(!raised)for(const flipper of extended?longFlippers:flippers) {
    const {x,y,side,direction}=flipper,old=direction===1?leftOld:rightOld;
    const amount=s[side],angle=flipperAngle(flipper,amount);
    const endX=x+Math.cos(angle)*flipperLength,endY=y+Math.sin(angle)*flipperLength;
    const omega=(flipperAngle(flipper,amount)-flipperAngle(flipper,old))/dt;
    const contact=segmentBounce(b,x,y,endX,endY,flipperRubber,.63,-omega*(b.y-y),omega*(b.x-x));
    // Reload on real incoming contact, never on an empty flipper swing.
    if(contact&&!tilt&&s.siege&&(amount>old||Math.hypot(b.vx,b.vy)>64)){
      batContact(s,flipper,s.siege.rounds===0,amount>old&&b.y<y);
      reload(s,flipper);
    }
    if(contact && amount>old && b.y<y) {
      b.vy=Math.min(b.vy,-475*(side==='left'?left:right));
      s.events.push({type:'flip'});
    }
  }
  if(!raised)for (const [index,face] of slingSegments.entries()) {
    s.slingCooldown[index]=Math.max(0,s.slingCooldown[index]-dt);
    if(segmentBounce(b,...face,3,.68)&&s.slingCooldown[index]===0){
      b.vx+=(index===0?1:-1)*145;b.vy=Math.min(b.vy,-245);
      s.slingCooldown[index]=.28;
      scoreHit(s,25,b.x,b.y,'sling');
    }
  }
  const speed=Math.hypot(b.vx,b.vy);
  if(speed>1450){b.vx*=1450/speed;b.vy*=1450/speed;}
  if (b.y < (extended?bowEdge-25:-30) || ![b.x,b.y,b.vx,b.vy].every(Number.isFinite)) {
    if(!Number.isFinite(b.x))b.x=drain.x;
    returnBall(s,'save');return;
  }
  if(s.inShooter && b.y>shooter.y && b.vy>0){returnBall(s,'short-launch');return;}
  if(b.y>drain.y){
    if(s.echoes.length){s.ball=s.echoes.pop();s.trail.length=0;return;}
    if(s.fleet?.departure||s.fleet?.visit){returnBall(s,'save');}
    else if(s.t<s.saveUntil){s.saveUntil=0;s.ballSaveUsed=true;returnBall(s,'save');}
    else if(routeId(s.fleet,0)===0&&supportRank(s,0)>=2&&s.siege.rescueWave!==s.siege.wave){
      s.siege.rescueWave=s.siege.wave;returnBall(s,'solace-rescue');
    }
    else if(s.ballNumber<s.balls){s.ballNumber++;s.ballSaveUsed=false;returnBall(s,'drain');}
    else if(s.fleet&&!s.tour?.league&&s.siege.hull>35){
      s.siege.hull-=35;s.ballSaveUsed=false;returnBall(s,'rebuild');
    }
    else{s.phase='over';if(s.siege)s.siege.stage='lost';s.events.push({type:'over'});s.trail=[];}
    return;
  }
  if(oldY<circuit.y && b.y>=circuit.y && Math.abs(b.x-circuit.x)<87 && s.gateCooldown===0){scoreHit(s,50,b.x,b.y,'gate');s.gateCooldown=.4;}
}

export function nudgePinball(s, direction=1) {
  if(s.phase!=='playing'||s.deck||s.t<s.tiltUntil||s.orbit)return false;
  s.nudgeTimes=s.nudgeTimes.filter(t=>s.t-t<2);
  s.nudgeTimes.push(s.t);
  if(s.nudgeTimes.length>=3){s.tiltUntil=s.t+3;s.events.push({type:'tilt'});return false;}
  s.ball.vx+=direction*100;s.ball.vy-=105;s.events.push({type:'nudge'});return true;
}

export function audioSystem() {
  let context=null,enabled=false,mixer=null,voiceBus=null,session=0;
  function silence(){
    session++;
    // Disconnect scheduled tails before suspending. A new run must never
    // resume a queued blast from the pause menu or previous game.
    mixer?.disconnect();mixer=null;voiceBus=null;
    if(context&&context.state==='running')context.suspend().catch(()=>{});
  }
  function unlock(){
    if(!enabled)return;
    try{
      context??=new (window.AudioContext||window.webkitAudioContext)();
      session++;
      if(!mixer){
        mixer=context.createDynamicsCompressor();
        mixer.threshold.value=-8;mixer.knee.value=4;mixer.ratio.value=7;
        mixer.attack.value=.003;mixer.release.value=.095;
        mixer.connect(context.destination);
      }
      if(context.state!=='closed')context.resume().catch(()=>{});
    }catch{/* The cabinet can also be played with sound unavailable. */}
  }
  function finish(won){
    if(!enabled||!mixer||context.state!=='running')return;
    const stamp=++session,now=context.currentTime;
    const tune=won?[329,493,659,988,1318]:[392,293,174,110];
    tune.forEach((p,i)=>{
      const source=note(now+.075*i,p,p*1.004,.46,.071,'triangle');
      if(i===tune.length-1)source.onended=()=>{if(session===stamp)silence();};
    });
  }
  const samples = {breach:'drone-down.ogg','cover-fire':'pulse.ogg','repair-pulse':'shield.ogg',refuelled:'transfer-dock.ogg',dismount:'transfer-launch.ogg','siege-fire':'pulse.ogg','siege-kill':'drone-down.ogg','siege-alarm':'shield.ogg',
    'fleet-launch':'transfer-launch.ogg','fleet-arrived':'transfer-dock.ogg',
    'orbit-enter':'transfer-launch.ogg','orbit-exit':'transfer-dock.ogg',nova:'shield.ogg',
    'flipper-up':'flipper.ogg',bumper:'bumper.ogg'};
  const clips = new Map();
  let beat=0,nextBeat=0;
  const bass=[38,38,34,36],steps=[0,7,12,15,19,15,12,7];
  function note(at,pitch,tail,length,level,type='sine'){
    const voice=context.createOscillator(),env=context.createGain();
    voice.type=type;voice.frequency.setValueAtTime(pitch,at);
    voice.frequency.exponentialRampToValueAtTime(tail,at+length);
    env.gain.setValueAtTime(.0001,at);
    env.gain.linearRampToValueAtTime(level,at+.007);
    env.gain.exponentialRampToValueAtTime(.0001,at+length);
    voice.connect(env).connect(voiceBus??mixer);
    voice.start(at);voice.stop(at+length+.005);
    return voice;
  }
  // Audio-clock lookahead runs from the active table animation. No timers or
  // hidden playback. Swap the harmony on docking and add pulse on boss waves.
  function score(s) {
    if(!enabled||!mixer||context.state!=='running'||s.phase==='ready')return;
    const now=context.currentTime,threat=s.deck?.drones.length??s.siege?.enemies.length??0;
    const danger=s.deck?.drones.find(e=>e.type==='danger');
    const commander=!s.deck&&s.siege?.enemies.find(e=>e.parts);
    if(nextBeat<now)nextBeat=now;
    while(nextBeat<now+.085){
      const root=440*2**((bass[(beat>>4)%4]+(s.fleet?.index??0)*2-69)/12);
      if(beat%4===0)note(nextBeat,129,38,.19,.079);
      if(beat%2===0)note(nextBeat,root,root,.26,.043,'triangle');
      const semitone=steps[beat%8];
      const pitch=root*4*2**(semitone/12);
      if(beat%2||threat>=3||s.phase==='flight')note(nextBeat,pitch,pitch*.995,.22,.014,'triangle');
      if(threat>1&&beat%4===2)note(nextBeat,760,205,.066,.012);
      if(danger){
        // Four contrapuntal chimes repeat against the existing bass figure.
        const index=beat%16;
        if(index===0||index===3||index===7||index===12){
          const scale=s.deck.late?[19,15,10,14]:[19,16,14,21];
          const chime=root*4*2**(scale[index===0?0:index===3?1:index===7?2:3]/12);
          note(nextBeat,chime,chime*.998,.37,.029);
          note(nextBeat+.027,chime*1.495,chime*1.502,.41,.013);
        }
        if(danger.links&&beat%2)note(nextBeat,148,39,.15,.069,'triangle');
      }
      if(commander&&beat%4===3){
        note(nextBeat,root*2,root*2.005,.31,.034,'triangle');
        note(nextBeat,commander.exposed?181:113,38,.18,.07);
      }
      beat++;nextBeat+=s.slowed?.25:s.phase==='flight'?.088:commander?.exposed?.091:commander?.105:danger?.links?.096:threat>=3?.115:.135;
    }
  }
  // Short layered synth voices leave the score audible. No active audio
  // graph is kept alive when sound is disabled or the cabinet is hidden.
  const coils={
    pulse:[714,115,.12,'sine'],lance:[1510,77,.34,'triangle'],
    fan:[299,59,.17,'triangle'],bank:[1050,250,.13,'sine'],chain:[1250,143,.17,'triangle']
  };
  const shipCues={
    command:[.107,[73,110,220,218,147]],
    'command-pulse':[.145,[220,330,440]],'pod-break':[.047,[1210,673,262,98]],
    'command-open':[.089,[330,392,494,659]],'command-down':[.078,[330,493,660,988,1318]],
    'deck-block':[.065,[260,349,700]],'deck-pod':[.035,[871,591]],trick:[.047,[659,987,1319]],contract:[.083,[392,494,587,784]],'pilot-rank':[.052,[440,554,660]],
    'rail-bank':[.06,[660,881,1109]],'dual-bank':[.074,[523,659,784,1046,1318]]
  };
  function shipAudio(type){
    const at=context.currentTime;
    if(type==='capsule'){
      const pitch=620+((beat%6)*44);
      note(at,pitch,pitch*1.52,.16,.037);return;
    }
    const [gap,tones]=shipCues[type];
    const falling=type==='pod-break'||type==='command-down';
    for(let i=0;i<tones.length;i++){
      const tone=tones[i];
      note(at+i*gap,tone,tone*(falling?.65:1.024),.43,.043,'triangle');
    }
    if(falling||type==='command')note(at,198,32,.57,.125);
  }
  function suitAudio(type){
    const at=context.currentTime,id=type.slice(5);
    if(coils[id]){
      const [pitch,end,dur,voice]=coils[id];
      note(at,pitch,end,dur,.064,voice);note(at,155,46,.13,.097);
      if(id==='fan')note(at+.015,349,49,.17,.038,'triangle');
      if(id==='chain'||id==='bank')note(at+.061,end*1.5,pitch*.67,.059,.025);
    }else if(id==='linked'){
      [139.6,209.3,279.2].forEach((p,i)=>note(at+i*.085,p*2,p,.44,.072,'triangle'));
    }else if(id==='unlink'||id==='unlocked'){
      const n=id==='unlink'?2:5;
      for(let i=0;i<n;i++)note(at+i*.052,221*1.31**i,221*1.31**i,.33,.075,'triangle');
    }else if(id==='guard'){
      note(at,503,189,.1,.059,'triangle');note(at+.04,1172,694,.17,.036);
    }else if(id==='shatter'){
      [1226,1603,2180,2645,3010].forEach((p,i)=>note(at+.029*i,p,p*.23,.28,.049));
      note(at,232,52,.32,.091,'triangle');
    }else if(id==='grab'){
      note(at,97,301,.23,.12,'triangle');note(at+.032,1720,131,.17,.044);
      note(at+.081,449,69,.155,.06,'triangle');
    }else if(id==='reversal'){
      [392,784,1319,1760].forEach((p,i)=>note(at+.09*i,p/2,p,.24,.043,'triangle'));
      note(at+.18,120,590,.39,.083);
    }else if(id==='feather'){
      for(let j=0;j<7;j++)note(at+.22+j*.047,2060-143*j,289-j*22,.11,.061,'triangle');
    }else if(id==='meltdown'){
      [83,166,247].forEach((p,i)=>note(at+i*.064,p,p*3.1,.46,.071,'triangle'));
      note(at+.54,167,23,.42,.124);
    }else if(id==='rip'){
      note(at,167,24,.42,.17,'triangle');note(at+.044,392,48,.21,.072);
      note(at+.12,1770,235,.15,.024,'triangle');
    }else if(id==='diving'){
      [244,365,488].forEach((n,i)=>note(at+i*.18,n,n*1.31,.32,.036,'triangle'));
    }else if(id==='swoop'){
      note(at,1196,49,.43,.064,'triangle');note(at+.08,313,81,.37,.08);
    }else if(id==='fan-shot'){
      [1318,1760,2217].forEach((v,i)=>note(at+i*.032,v,v*.23,.28,.035,'triangle'));
    }else if(id==='shear'||id==='stagger'||id==='breach'){
      [1870,1210,570,398,206].forEach((v,i)=>note(at+i*.048,v,v*.48,.24,.059,'triangle'));
      note(at,95,33,.48,.095);
    }else if(id==='flight'){
      [330,415,493,659,988,1318].forEach((v,i)=>note(at+i*.079,v,v*1.018,.32,.042,'triangle'));
    }else if(id==='wind'){
      note(at,136,581,.92,.057,'triangle');note(at+.32,292,872,.71,.044);
    }else if(id==='crash'){
      note(at,180,37,.52,.126,'triangle');note(at+.026,912,129,.253,.039);
    }else if(id==='motor'||id==='dodge'){
      [493,740,987,1480].forEach((v,i)=>note(at+i*.047,v,v*1.02,.17,.042,'triangle'));
    }else if(id==='cell'){
      [659.26,987.77,1318.5].forEach((v,i)=>note(at+i*.063,v,v,.32,.047));
    }else if(id==='wave'){
      note(at,81,41,.52,.14);note(at,219,1661,.36,.059,'triangle');
      note(at+.14,1249,122,.31,.038);
    }else if(id==='kill'){
      note(at,243,39,.23,.116,'triangle');note(at+.033,832,201,.086,.047);
    }else if(id==='enemy')note(at,307,112,.18,.024,'triangle');
    else if(id==='hurt'){note(at,102,57,.25,.105,'triangle');note(at+.09,203,73,.24,.045);}
    else if(id==='parry'){note(at,329,1068,.09,.08);note(at+.04,862,1378,.22,.052,'triangle');}
    else if(id==='core'){note(at,1280,980,.082,.034);note(at+.016,1923,1441,.083,.023);}
    else if(id==='land'){note(at,106,44,.102,.044,'triangle');note(at,600,98,.049,.017);}
    else if(id==='hop')note(at,120,575,.21,.043,'triangle');
    else if(id==='dash'){note(at,123,795,.105,.07);note(at+.05,324,53,.19,.059);}
  }
  function playSample(name,type) {
    const owner=context,bus=mixer;
    if (!clips.has(name)) clips.set(name,fetch(new URL('./assets/pinball/'+name,import.meta.url))
      .then(response=>{if(!response.ok)throw Error('Sound unavailable');return response.arrayBuffer();})
      .then(buffer=>owner.decodeAudioData(buffer)).catch(()=>null));
    clips.get(name).then(clip=>{
      if(!clip||!enabled||owner!==context||bus!==mixer||context.state!=='running')return;
      const source=context.createBufferSource(),gain=context.createGain();
      source.buffer=clip;
      gain.gain.value=type==='siege-fire'?.22:type==='flipper-up'?.32:.33;
      source.connect(gain).connect(bus);
      source.start();
    });
  }
  return {
    score,unlock,finish,
    set(value){enabled=!!value;if(!enabled)silence();},
    play(type,deck){
      if(!enabled||!mixer||context.state!=='running')return;
      if(type?.startsWith('deck-')){
        voiceBus=playFoil(context,mixer,type.slice(5),deck);
        try{suitAudio(type);}finally{voiceBus=null;}
        return;
      }
      if(shipCues[type]||type==='capsule'){shipAudio(type);return;}if(samples[type]){playSample(samples[type],type);return;}const oscillator=context.createOscillator(),gain=context.createGain(),now=context.currentTime;const frequencies={capsule:817,'rail-bank':1553,'dual-bank':2020,contract:1370,'pilot-rank':1760,defend:215,machine:1584,'machine-hit':1053,lock:510,'lock-pair':1421,'high-entry':986,star:1689,constellation:1900,reload:1380,empty:138,'drive-pulse':342,'core-offline':96,'core-online':1320,skyway:1700,'prism-split':1250,spinner:1190,'spine-in':670,vault:1760,'drop-bank':880,slipstream:1550,'tender-cleared':1980,'cannon-ready':520,'orbit-pair':1480,'multiball':1760,bank:810,'siege-hit':230,skill:1230,target:940,circuit:1260,launch:180,flip:120,drain:120,over:100,save:880,sling:420,gate:680,hit:520,upgrade:1000,'siege-victory':1250,'siege-wave':980};const frequency=frequencies[type];if(!frequency)return;oscillator.type='triangle';oscillator.frequency.setValueAtTime(frequency,now);oscillator.frequency.exponentialRampToValueAtTime(Math.max(60,frequency*.65),now+.12);gain.gain.setValueAtTime(.055,now);gain.gain.exponentialRampToValueAtTime(.001,now+.15);oscillator.connect(gain);gain.connect(mixer);oscillator.start(now);oscillator.stop(now+.17);},
    stop:silence,
    destroy(){session++;mixer?.disconnect();mixer=null;context?.close().catch(()=>{});context=null;clips.clear();}
  };
}

function path(ctx,points,color,width=1) {ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();}
function circle(ctx,x,y,r,fill,stroke,width=1){ctx.beginPath();ctx.arc(x,y,r,0,TAU);if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}}
function text(ctx,value,x,y,size,color='#eae7df',align='center',weight=600){ctx.font=`${weight} ${size}px ui-sans-serif,system-ui,sans-serif`;ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(value,x,y);}

function paintPinballDeck(ctx,mode,ship) {
  const W=PINBALL.width,H=PINBALL.height;
  const accent=ship?.color??(mode==='endless'?'#b884dc':mode==='classic'?'#f3b777':'#58d8c0');
  ctx.clearRect(0,0,W,H);
  ctx.fillStyle='#0b1019';ctx.fillRect(0,0,W,H);
  const finish=ctx.createLinearGradient(0,32,0,655);
  finish.addColorStop(0,ship?.hull??(mode==='classic'?'#1d5269':'#38284c'));finish.addColorStop(.55,'#172743');finish.addColorStop(1,'#111827');
  ctx.save();ctx.beginPath();
  cabinetRail.forEach(([x,y],index)=>index?ctx.lineTo(x,y):ctx.moveTo(x,y));
  ctx.closePath();ctx.clip();ctx.fillStyle=finish;ctx.fillRect(0,0,W,H);
  const tableGlow=ctx.createRadialGradient(223,259,25,223,259,307);
  tableGlow.addColorStop(0,'#a6d8f13b');tableGlow.addColorStop(1,'#6eb9ed00');
  ctx.fillStyle=tableGlow;ctx.fillRect(0,0,W,H);
  for(const direction of [-1,1]){
    const x=anchor=>223+direction*anchor;
    for(let step=0;step<4;step++){
      path(ctx,[[x(74+step*17),61],[x(113+step*15),142],[x(113+step*15),320],[x(80+step*13),373]],'#a4bdd123',1);
      circle(ctx,x(80+step*13),373,3,'#38465e','#9bb6d55c');
    }
    for(let i=0;i<4;i++){
      const y=129+i*52;
      path(ctx,[[x(193),y],[x(162),y+15],[x(162),y+29]],'#a1bfcc31',2);
    }
    path(ctx,[[x(178),471],[x(172),539],[x(146),614]],'#324d68',31);
    path(ctx,[[x(178),471],[x(172),539],[x(146),614]],'#6195ad70',1);
    path(ctx,[[x(125),456],[x(81),529],[x(47),551]],'#538dad24',32);
    path(ctx,[[x(125),456],[x(81),529],[x(47),551]],'#8edbca4c',2);
  }
  ctx.fillStyle='#101b2d';ctx.fillRect(shooter.railX,shooter.gateY,42,479);
  path(ctx,[[shooter.x,189],[shooter.x,595]],'#536d8760',2);
  for(let y=242;y<575;y+=63)path(ctx,[[shooter.x-5,y+4],[shooter.x,y],[shooter.x+5,y+4]],'#a8c0d375',1.5);
  ctx.restore();

  ctx.lineJoin='round';ctx.lineCap='round';
  for(const rail of [cabinetRail,shooterRail,...laneGuides]){
    path(ctx,rail,'#0a111e',13);path(ctx,rail,'#a1b5c8',5);path(ctx,rail,'#e1e9f2ba',1.5);
  }
  for(const [x,y] of laneHeads)circle(ctx,x,y,4,'#e7c593','#253b50',1.25);
  for(const face of slingFaces){
    const [top,base]=face;
    const side=top[0]<223?-1:1;
    const foot=[base[0]+side*24,base[1]+7];
    ctx.beginPath();ctx.moveTo(...top);ctx.lineTo(...base);ctx.lineTo(...foot);ctx.closePath();
    ctx.fillStyle='#293c57';ctx.fill();
    path(ctx,face,'#0c1524',14);path(ctx,face,accent,6);path(ctx,face,'#f0e3d78e',1.5);
    circle(ctx,...top,4,'#172a3e','#d4dfec',1.5);circle(ctx,...base,4,'#172a3e','#d4dfec',1.5);
  }
  ctx.lineJoin='miter';ctx.lineCap='butt';

  const apron=ctx.createLinearGradient(0,631,0,678);
  apron.addColorStop(0,'#27384e');apron.addColorStop(1,'#0a101b');
  ctx.fillStyle=apron;ctx.fillRect(28,633,386,39);
  ctx.fillStyle='#070c15';ctx.fillRect(drain.x-43,638,86,27);
  path(ctx,[[29,633],[drain.x-47,633],[drain.x-43,638]],'#8b9aaf',2);
  path(ctx,[[drain.x+43,638],[drain.x+47,633],[413,633]],'#8b9aaf',2);
  text(ctx,'OUTLANE',61,624,8,'#acb9ca');text(ctx,'OUTLANE',382,624,8,'#acb9ca');
}

function paintSiege(ctx,s,art,aim,motion) {
  const {siege}=s;
  const ship=shipFor(s.fleet);
  const {x:relayX,y:relayY}=ship?.relay??{x:232,y:387};
  const pulse=motion?(1+Math.sin(s.t*3))*.5:0;
  const draw=(image,x,y,size,angle=0)=>{
    if(!image?.naturalWidth)return;
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);
    const height=size*image.naturalHeight/image.naturalWidth;
    ctx.drawImage(image,-size/2,-height/2,size,height);ctx.restore();
  };
  if(!flatWells(ctx,s,motion?s.t:0)){
    circle(ctx,relayX,relayY,25,'#0c192c',ship?.color??'#66dbd5',2);
    circle(ctx,relayX,relayY,33+pulse*2,null,'#2de2d348',2);
    draw(art.relay,relayX,relayY,56);
    ctx.fillStyle='#26344b';ctx.fillRect(relayX-58,relayY+33,116,4);
    ctx.fillStyle=siege.hull>32?'#7fe4b5':'#ff886a';ctx.fillRect(relayX-58,relayY+33,116*siege.hull/siege.maxHull,4);
  }
  if(ship?.beacons&&s.fleet.visit&&!s.fleet.visit.complete){
    ship.beacons.forEach(({x,y},i)=>{
      const color=i===s.fleet.visit.hits?'#fff5be':i<s.fleet.visit.hits?'#76ffce':'#b186ff';
      circle(ctx,x,y,26,'#231846a9',color,2);text(ctx,i<s.fleet.visit.hits?'✓':String(i+1),x,y+6,16,color);
    });
  }
  if(siege.deflector)circle(ctx,s.ball.x,s.ball.y,15,null,'#77fff7',1.6);
  if(siege.ember&&siege.stage==='combat')draw(art.gunner,siege.ember.x,siege.ember.y,25,Math.PI);
  for(const enemy of siege.enemies){
    if(enemy.parts){flatCommand(ctx,enemy);continue;}
    const size=enemy.radius*2;
    if(enemy.stagger)circle(ctx,enemy.x,enemy.y,enemy.radius+5,'#ffcf7873');
    circle(ctx,enemy.x,enemy.y,enemy.radius+2,'#12152c','#ab75c657',1);
    draw(art[enemy.type],enemy.x,enemy.y,size*1.25,Math.sin(enemy.age*2)*.17+Math.PI);
    if(enemy.hp<enemy.maxHp||enemy.type==='carrier'){
      ctx.fillStyle='#342743';ctx.fillRect(enemy.x-size/2,enemy.y-enemy.radius-8,size,3);
      ctx.fillStyle=enemy.type==='carrier'?'#fc8da0':'#f8b670';
      ctx.fillRect(enemy.x-size/2,enemy.y-enemy.radius-8,size*enemy.hp/enemy.maxHp,3);
    }
  }
  for(const warning of siege.warnings){
    ctx.setLineDash([3,6]);
    path(ctx,[[warning.x,warning.y],[warning.x+Math.cos(warning.angle)*175,warning.y+Math.sin(warning.angle)*175]],'#ff876da0',1.5);
    ctx.setLineDash([]);
  }
  for(const bolt of siege.bolts){
    path(ctx,[[bolt.x-bolt.vx*.022,bolt.y-bolt.vy*.022],[bolt.x,bolt.y]],bolt.hostile?'#ff497b55':(bolt.color??'#51f6df')+'65',6);
    circle(ctx,bolt.x,bolt.y,bolt.hostile?4:3,bolt.hostile?'#ff936e':bolt.color??'#baffef');
  }
  if(aim&&s.phase==='playing'){
    circle(ctx,aim.x,aim.y,8,null,'#b9f8eb',1.1);
    for(const [x,y] of [[1,0],[-1,0],[0,1],[0,-1]])path(ctx,[[aim.x+x*11,aim.y+y*11],[aim.x+x*16,aim.y+y*16]],'#b9f8eb',1.1);
  }
}

function mapOffset(s){
  if(!isLong(s))return [1,240,340];
  const zoom=clamp((170-s.ball.y)/290,0,1);
  return [1-.31*zoom,240-17*zoom,Math.min(340,Math.max(bowEdge+450,s.ball.y+35))];
}
function paintPinball(ctx,s,{motion,art,aim,deck}) {
  const ship=shipFor(s.fleet);
  if(s.fleet?.flight){paintFleetFlight(ctx,s.fleet,art,motion);return;}
  ctx.drawImage(deck,0,0);
  if(isLong(s))drawExtension(ctx,s);
  for(const echo of s.echoes)circle(ctx,echo.x,echo.y,9,'#f2c182','#fff',2);
  for(const [side,wire] of orbitWires.entries()){
    const lit=(s.orbitMask&(1<<side))!==0;
    const color=lit?'#ffc169':side?'#f37bbd':'#7cf6ff';
    for(const offset of [-9,9])path(ctx,wire.map(p=>[p.x+offset,p.y]),color,1.6);
    text(ctx,lit?'✓':'↑',wire[0].x,399,20,color);
  }
  if(s.siege?.novaAt!=null&&s.t-s.siege.novaAt<.43){
    const {x,y}=s.siege.novaOrigin;
    circle(ctx,x,y,460*(s.t-s.siege.novaAt),null,'#ffcf87',4);
  }
  path(ctx,launchGate,s.inShooter?'#7d989a85':'#d4e3f3',3);
  if(s.phase==='returning'){
    path(ctx,[[s.returning.fromX,drain.y],[shooter.x,drain.y],[shooter.x,shooter.y]],'#f4cf9c87',3);
    text(ctx,'BALL RETURN',drain.x,677,9,'#edceaa','center',750);
  }else text(ctx,'DRAIN',drain.x,657,10,'#90a1b6','center',750);
  for(const [index,face] of slingFaces.entries()){
    const flash=s.slingCooldown[index];
    if(flash>.16)path(ctx,face,`rgba(255,242,208,${(flash-.16)/.12})`,4);
  }
  if(s.siege){
    const combatMode=s.siege.endless?'endless':s.siege.day?'daily':'siege';
    text(ctx,(ship?.name??PINBALL_MODES[combatMode].title).toUpperCase(),223,150,25,'#f2eafa','center',800);
    text(ctx,ship?.role.toUpperCase()??'RELAY DEFENSE',223,174,10,ship?.color??'#92ded9');
  }else{
    text(ctx,'PACKET',232,177,36,'#eae7df','center',800);
    text(ctx,'P I N B A L L',232,198,13,'#a8b9d2');
  }
  for(const [i,r] of (ship?.rollovers??rollovers).entries()) {
    circle(ctx,r.x,r.y,17,s.lights[i]?'#e9b77a':'#152239',s.lights[i]?'#ffe3b8':'#6382ae',2);
    text(ctx,['I','T','A'][i],r.x,r.y+5,13,s.lights[i]?'#162033':'#a3b8d8');
  }
  for(const [i,b] of (ship?.bumpers??bumpers).entries()) {
    const flash=s.bumperFlash[i]>0;
    if (flash) {
      const glow=ctx.createRadialGradient(b.x,b.y,b.r*.6,b.x,b.y,b.r+37);
      glow.addColorStop(0,'#ffd29585');glow.addColorStop(1,'#ffc37400');
      circle(ctx,b.x,b.y,b.r+37,glow);
    }
    circle(ctx,b.x,b.y,b.r+9,'#0b1322','#29466a',3);
    const component=art?.['vpe-pop-bumper'];
    if(component?.naturalWidth){
      const diameter=(b.r+6)*2;
      ctx.drawImage(component,b.x-diameter/2,b.y-diameter/2,diameter,diameter);
      if(flash)circle(ctx,b.x,b.y,b.r-4,'#ffcc7b85');
      text(ctx,'100',b.x,b.y+5,13,'#10263c');
    }else{
      circle(ctx,b.x,b.y,b.r+3,flash?'#e9be89':'#2b4264',flash?'#ffe4bf':'#5173a5',3);
      circle(ctx,b.x,b.y,b.r-4,flash?'#f7d7af':'#18283f','#94b6e1',1.5);
      circle(ctx,b.x-6,b.y-7,b.r-12,flash?'#ffe8c6':'#37537a');
      text(ctx,'100',b.x,b.y+7,13,flash?'#302b28':'#e5eaf1');
    }
  }
  text(ctx,`${s.multiplier}×`,232,463,34,'#efc48c','center',800);
  if (s.t < s.overdriveUntil) {
    text(ctx,'OVERDRIVE · DOUBLE POINTS',232,485,11,'#ffdc9d');
    ctx.fillStyle='#ffad67';ctx.fillRect(153,496,158*(s.overdriveUntil-s.t)/10,4);
  } else {
    text(ctx,'OVERDRIVE CHARGE',232,485,10,'#a4bfd4');
    for (let i=0;i<8;i++) {
      ctx.fillStyle=i<s.chargeHits?'#efbf81':'#304656';
      ctx.fillRect(153+i*20,496,17,4);
    }
  }
  if (motion) for (const hit of s.flashes) {
    const age=s.t-hit.t;
    if(age>.68)continue;
    ctx.save();ctx.globalAlpha=1-age/.68;
    for(let i=0;i<7;i++){
      const phase=i*Math.PI*2/7;
      circle(ctx,hit.x+Math.cos(phase)*(12+age*56),hit.y+Math.sin(phase)*(12+age*56),2,'#f8c681');
    }
    text(ctx,`+${hit.points}`,hit.x,hit.y-20-age*34,13,'#ffe6b7');ctx.restore();
  }
  ctx.setLineDash([4,5]);path(ctx,[[circuit.x-87,circuit.y],[circuit.x+87,circuit.y]],'#d4ad73',2);ctx.setLineDash([]);
  if(!s.siege)text(ctx,'SIGNAL GATE',circuit.x,circuit.y+17,10,'#e7bf8a');
  flatChips(s,ctx);
  if(s.siege&&art)paintSiege(ctx,s,art,aim,motion);
  if(s.siege&&!s.fleet?.flight)paintKick(ctx,s,aim,motion);
  if(s.siege?.escort)circle(ctx,s.siege.escort.x,s.siege.escort.y,9,'#08191d','#abffab',3);
  for(const arc of s.siege?.arcs??[])path(ctx,[[arc.x,arc.y],[arc.toX,arc.toY]],'#ccf9ff',3);
  if(s.fleet?.departure){
    const {x,y}=ship.gate;
    const halo=motion?Math.sin(s.t*5)*3:0;
    circle(ctx,x,y,34+halo,'#071a31','#d8edff85',2);
    circle(ctx,x,y,26,'#19364f',ship.color,4);
    circle(ctx,x,y,16,'#83dce842','#ffffff95',1);
    text(ctx,'TRANSFER CANNON',x,y+49,11,'#dceefe','center',800);
  }
  for(const flipper of isLong(s)?longFlippers:flippers) {
    const {x,y,side,direction}=flipper,angle=flipperAngle(flipper,s[side]);
    const end=[x+Math.cos(angle)*flipperLength,y+Math.sin(angle)*flipperLength];
    const component=art?.['vpe-flipper'];
    if(component?.naturalWidth){
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);if(direction===-1)ctx.scale(1,-1);
      ctx.globalAlpha=s.t<s.tiltUntil?.55:1;
      ctx.drawImage(component,-19.4,-19,104,38);ctx.restore();
    }else{
      ctx.lineCap='round';path(ctx,[[x,y],end],'#0b1019',flipperRubber*2+4);path(ctx,[[x,y],end],s.t<s.tiltUntil?'#707b89':'#e9bd85',flipperRubber*2);path(ctx,[[x,y-2],[end[0],end[1]-2]],'#fff0d0',3);ctx.lineCap='butt';
      circle(ctx,x,y,7,'#8e6b43','#f4d4a7',2);
    }
  }
  ctx.fillStyle='#0a111d';ctx.fillRect(429,626,16,32);ctx.fillStyle='#b2c8de';ctx.fillRect(432,632+s.charge*15,10,7);
  if(s.phase==='ready'){
    ctx.fillStyle='#263447';ctx.fillRect(398,548,7,78);
    ctx.fillStyle='#e1bd7f';ctx.fillRect(398,561,7,17);
    ctx.fillStyle='#87c3b4';ctx.fillRect(398,626-s.charge*78,7,s.charge*78);
    path(ctx,[[437,601],[437,549]],'#638db9',2);path(ctx,[[432,557],[437,549],[442,557]],'#638db9',2);}
  if(motion&&s.phase==='playing') {
    for(let i=0;i<s.trail.length;i++){const p=s.trail[i];circle(ctx,p.x,p.y,2+i*.35,`rgba(170,207,255,${i/s.trail.length*.2})`);}
  }
  if(s.phase!=='over'&&(motion||s.phase!=='returning')) {
    const b=s.ball;circle(ctx,b.x+2,b.y+4,10,'#0008');
    const steel=ctx.createRadialGradient(b.x-3,b.y-4,1,b.x,b.y,9);steel.addColorStop(0,'#fff');steel.addColorStop(.35,'#d9e7f6');steel.addColorStop(1,'#4b6683');circle(ctx,b.x,b.y,9,steel);circle(ctx,b.x-3,b.y-4,2,'#fff');
  }
  if(s.t<s.tiltUntil)text(ctx,'T I L T',232,522,21,'#eeac99');
  else if(s.phase==='playing'&&s.t<s.saveUntil)text(ctx,'BALL SAVE ACTIVE',232,522,10,'#c5dafa');
}

function paintFleetFlight(ctx,fleet,art,motion){
  const {time,origin}=fleet.flight,from=shipFor(fleet),to=destination(fleet,fleet.flight.lane);
  const fade=ctx.createRadialGradient(315,205,15,230,260,440);
  fade.addColorStop(0,'#234464');fade.addColorStop(1,'#060917');
  ctx.fillStyle=fade;ctx.fillRect(0,0,480,680);
  for(let i=0;i<90;i++){
    const x=(i*137.51)%480,y=(i*77.13+(motion?time*70:0))%680;
    circle(ctx,x,y,i%7===0?1.5:.65,i%4===0?'#d8e8ff':'#7593b7');
  }
  function hull(x,y,ship,width){
    const image=art[`fleet-${ship.id}`];
    if(image?.naturalWidth)ctx.drawImage(image,x-width/2,y-width/2,width,width);
    else{
      circle(ctx,x,y,width*.27,ship.hull,ship.color,3);
      for(let i=-1;i<=1;i++)for(let d=0;d<4;d++){
        ctx.fillStyle=d===2?ship.color:'#354563';
        ctx.fillRect(x+i*width*.19-width*.065,y-width*.22+d*width*.11,width*.13,width*.095);
      }
    }
  }
  if(fleet.flight.aiming){
    for(const lane of lanes(fleet)){
      const dest=destination(fleet,lane);
      const x=240+lane*148,y=189-69*lane;
      hull(x,y,dest,119);
      text(ctx,dest.name,x,y+70,16,fleet.flight.lane===lane?'#7affdf':'#fff');
    }
    hull(240,540,from,240);
    path(ctx,[[240,488],[240+fleet.flight.lane*148,282-69*fleet.flight.lane]],'#7affdf',3);
    circle(ctx,240,488,12,'#fff');return;
  }
  const startX=origin.x*.42,startY=508,endX=355,endY=192;
  hull(startX+32,startY+1,from,225);hull(endX-26,endY-10,to,255);
  const arc=t=>[startX+(endX-startX)*t,startY+(endY-startY)*t-96*Math.sin(t*Math.PI)];
  ctx.setLineDash([3,7]);
  path(ctx,Array.from({length:21},(_,index)=>arc(index/20)),'#a4d4fba0',2);
  ctx.setLineDash([]);
  const f=fleet.flight;
  for(const ring of slipstream){
    if(ring.time<time)continue;
    const [rx,ry]=arc(ring.time);
    circle(ctx,rx+ringOffset(f,ring)*.42,ry,18,'#11304c88','#ffcc70',3);
  }
  if(f.shield&&!f.breached){const [bx,by]=arc(.84);circle(ctx,bx,by,40,'#63b1ee44',f.bounced?'#ff515d':'#99faff',4);}
  const [cx,y]=arc(time),x=cx+f.drift*.42;
  if(motion){
    const wake=Array.from({length:10},(_,index)=>{const [u,v]=arc(Math.max(0,time-(9-index)*.009));return [u+f.drift*.42,v];});
    ctx.lineCap='round';
    path(ctx,wake,'#53bfff48',13);path(ctx,wake,'#b2deffb0',3);
    ctx.lineCap='butt';
  }
  circle(ctx,x,y,18,'#a0e9ff40');circle(ctx,x,y,7,'#f4fbff','#8edfff',2);
  text(ctx,from.name.toUpperCase(),startX,580,13,from.color);
  text(ctx,to.name.toUpperCase(),endX,113,16,to.color);
  text(ctx,f.bounced?'Shield held. Charge beyond the gold mark.':'←  STEER THROUGH RINGS  →     '+f.rings+' / 3',240,642,13,'#c6def1','center',800);
}

function mountPinball(host,options) {
  let s=createPinballState(),mode='fleet',running=false,last=0,acc=0,scoreStamp=0,destroyed=false,begun=false;
  let gamepadIndex=null,gamepadButtons=0,gamepadCharge=false,padConsumed=0,expanded=false;
  let device=window.matchMedia('(pointer:coarse)').matches?'touch':'keys';
  const keys=new Set(),pointerHolds=new Map(),sessions=new Map();
  let settings=options.settings,notice='Ready to play.';
  const art={};
  // The board and rail artwork is static. Only game pieces and feedback animate.
  const deck=document.createElement('canvas');
  deck.width=PINBALL.width;deck.height=PINBALL.height;
  const record=options.record;
  const modeName=()=>PINBALL_MODES[mode].title;
  host.innerHTML=`<section class="inta-pinball" aria-labelledby="inta-pinball-title">
    <div class="inta-arcade-intro"><div><span class="inta-arcade-kicker">INTA   /   ORBITAL SERIES</span><h3 id="inta-pinball-title">Packet Pinball<span>.</span></h3><p>Ten flippers. Five weapons. Three ships to save.</p></div><div class="inta-arcade-record"><span>PERSONAL BEST</span><strong data-high>${record.pinball.toLocaleString()}</strong><small data-record-scope>Saved on this browser</small></div></div>
    <div class="inta-pinball-modes" role="group" aria-label="Pinball mode">${Object.entries(PINBALL_MODES).map(([id,choice])=>`<button type="button" data-mode="${id}" aria-pressed="${id===mode}">${choice.tab}</button>`).join('')}</div>
    <ol class="inta-fleet-route" data-fleet-route aria-label="Fleet route" hidden></ol>
    <div class="inta-pinball-layout"><div class="inta-pinball-cabinet"><div class="inta-pinball-scoreboard"><div><span>SCORE</span><strong data-score>000000</strong></div><div><span data-ball-label>BALL</span><strong data-ball>1 / 3</strong></div><div><span data-boost-label>BOOST</span><strong data-boost>1×</strong></div></div><div class="inta-pinball-screen"><canvas width="480" height="680" tabindex="0" aria-label="Packet Pinball playfield">Use the flipper buttons and Launch to play Packet Pinball.</canvas><div class="inta-game-overlay" data-overlay></div><button class="inta-next-wave" type="button" data-next-wave hidden title="Enter or D-pad up">Fight now</button></div><div class="inta-pinball-controls"><button type="button" data-hold="left" title="Left arrow or A">Left flipper</button><button type="button" data-launch title="Hold Space and release to launch">Launch</button><button type="button" data-hold="fire" hidden title="Hold X to use automatic aim">Fire</button><button type="button" data-hold="right" title="Right arrow or D">Right flipper</button></div></div>
    <aside class="inta-pinball-aside"><div class="inta-orbit-views" role="group" aria-label="Camera"><button type="button" data-view="track">Chase</button><button type="button" data-view="table">Wide</button><button type="button" data-view="low">Low angle</button><button type="button" data-view="top">Overhead</button><button type="button" data-view="flat">2D</button><button type="button" data-optics hidden aria-pressed="false" title="Toggle luminous highlights and contact shadows">Studio lighting</button></div><h4 data-guide-title>Classic table</h4><ol data-guide></ol><p data-gamepad-guide hidden>Use the shoulder buttons to flip. Hold and release the bottom face button to launch. The left face button fires, the right stick aims, and Start pauses. Use the D-pad and bottom face button to choose upgrades.</p><div class="inta-arcade-inline-controls"><button type="button" data-pause disabled>Pause</button><button type="button" data-nudge disabled title="Three quick nudges cause a tilt">Nudge</button><button type="button" data-restart>New game</button><button type="button" data-fullscreen>Fullscreen</button></div><p class="inta-game-status" role="status" data-notice>${notice}</p></aside></div></section>`;
  const q=selector=>host.querySelector(selector),canvas=q('canvas'),ctx=canvas.getContext('2d'),overlay=q('[data-overlay]');
  const clock=createFrameLoop(loop);
  const takes=new WeakMap();
  let review=null,restoreScreen=null,port=null;
  const controls={left:false,right:false,charge:false,fire:false,aim:null,nova:false};
  // A phone tap can begin and end between two renders. Give digital
  // presses a short mechanical stroke. Analogue triggers keep their
  // full travel, including an intentionally soft cradle.
  const flick={left:0,right:0};
  function pressBat(side){
    if(!s.deck&&running&&(side==='left'||side==='right')&&s.phase==='playing'&&!s.fleet?.flight)flick[side]=5;
  }
  const gamepadAim={x:0,y:0};
  const cabinet=q('.inta-pinball-cabinet');
  cabinet.querySelector('.inta-pinball-controls').append(q('[data-fullscreen]'));
  const screen=q('.inta-pinball-screen');
  const startWave=q('[data-next-wave]');
  const school=mountSchool(screen,q('.inta-pinball-controls'),gameSaves);
  let music=gameSaves.getItem('inta.arcade.music')!=='off',cursor=null;
  let hover=null,queued=null,keyboardTarget=null;
  function queueVolley(aim=null){
    if(s.siege&&!s.deck&&!s.inShooter&&s.phase==='playing'&&s.t>=s.tiltUntil){
      queued={aim,until:s.t+.105};
    }
  }
  const musicButton=document.createElement('button');
  musicButton.type='button';musicButton.dataset.soundtrack='';
  function syncMusic(){
    musicButton.setAttribute('aria-pressed',String(music));
    musicButton.textContent=music?'Music on':'Music off';
    musicButton.title='Music plays with Arcade sound enabled';
  }
  q('.inta-arcade-inline-controls').append(musicButton);
  syncMusic();
  const section=q('.inta-pinball');
  const deckControls=document.createElement('div');
  deckControls.className='inta-orbit-toolbar';
  deckControls.append(q('.inta-pinball-modes'),q('.inta-orbit-views'));
  // Preserve full, accessible names even on narrow cabinets.
  const shortNames={classic:'Classic',siege:'Siege',daily:'Daily',endless:'Endless',fleet:'Fleet',
    track:'Chase',table:'Wide',low:'Low',top:'Top',flat:'2D',studio:'Studio'};
  for(const b of deckControls.querySelectorAll('button')){
    const title=b.textContent;
    const id=b.dataset.mode||b.dataset.view||'studio';
    b.setAttribute('aria-label',title);
    if(!b.title)b.title=title;
    b.innerHTML='<span>'+title+'</span><span aria-hidden="true">'+shortNames[id]+'</span>';
  }
  section.prepend(deckControls);
  const guide=q('[data-guide]'),details=document.createElement('details');
  details.innerHTML='<summary>Flight manual &amp; controls</summary>';
  guide.before(details);details.append(q('[data-guide-title]'),guide);
  const lower=q('.inta-pinball-aside');
  lower.prepend(q('[data-fleet-route]'));
  lower.append(q('.inta-arcade-intro'));
  const radar=document.createElement('div');
  radar.className='inta-orbit-radar';
  screen.append(radar);
  const toast=document.createElement('output');
  toast.className='inta-orbit-toast';screen.append(toast);
  let toastUntil=-1;
  function announce(value){
    toast.textContent=value;toastUntil=s.t+3;
  }
  const launchHud=document.createElement('div');
  launchHud.className='inta-orbit-target';launchHud.hidden=true;
  launchHud.innerHTML='<strong></strong><div><i></i></div><small>← → select · Hold and release Fire or Space</small>';
  screen.append(launchHud);
  function updateLaunch(){
    const f=s.fleet?.flight;
    toast.hidden=!!s.school||s.t>=toastUntil||!!s.deck||!!f||!running;
    launchHud.hidden=!f?.aiming;
    if(!f?.aiming)return;
    const to=destination(s.fleet,f.lane);
    launchHud.firstChild.textContent=to.name+' · '+(s.fleet.visit?'Return to base':f.lane?missionGoods[routeId(s.fleet,f.lane<0?0:1)]:'Main route');
    launchHud.querySelector('i').style.width=(f.power*100)+'%';
    launchHud.lastChild.textContent=f.held?'Release Fire to aim  ·  Keep holding for direct flight':
      (lanes(s.fleet).length===1?'':'← → select   ·   ')+(f.charging?'Release in gold for a charged Nova':f.lane?'Hold Fire to gold to breach the shield':'Hold and release Fire or Space');
  }
  const rendererCanvas=document.createElement('canvas');
  rendererCanvas.className='inta-foundry';
  rendererCanvas.hidden=true;rendererCanvas.setAttribute('aria-hidden','true');
  canvas.after(rendererCanvas);
  const novaButton=document.createElement('button');
  novaButton.type='button';novaButton.dataset.hold='nova';novaButton.title='Nova • C or gamepad Y clears enemy fire and damages nearby drones';
  q('[data-hold=right]').before(novaButton);
  const actions=document.createElement('div');
  actions.className='inta-deck-actions';actions.hidden=true;
  actions.innerHTML='<button type="button" data-boot title="Jet jump (Shift)">Jump</button><button type="button" data-wave title="Clear incoming fire and stun nearby drones (C)">Wave</button><button type="button" data-sight aria-pressed="false" title="Steady aim (hold Z or right mouse)">Aim</button><button type="button" data-lock title="Free mouse look (L). Escape releases the pointer.">Mouse look</button><button type="button" data-rip hidden title="Rip a nearby open core (R or right bumper)">Rip core</button>';
  screen.append(actions);
  const waveButton=q('[data-wave]'),lookButton=q('[data-lock]');
  const sightButton=q('[data-sight]'),ripButton=q('[data-rip]');
  let locked=false,sightToggle=false,mouseAim=false,mouseTrigger=false;
  // Mouse buttons are independent. The Pointer Events API reports down/up
  // only for the first and last button of a chord.
  function chord(e){
    if(!running||!s.deck||e.sourceCapabilities?.firesTouchEvents||e.button!==2&&e.button!==0)return;
    if(e.type==='mousedown'&&e.target!==canvas)return;
    const isDown=e.type==='mousedown';
    if(e.button===2)mouseAim=isDown;
    else {mouseTrigger=isDown;if(isDown)controls.tapFire=true;}
    if(isDown&&e.button===2){e.preventDefault();canvas.focus({preventScroll:true});}
    refreshInput();
  }
  function releaseLook(){
    if(document.pointerLockElement===canvas)document.exitPointerLock();
    locked=false;
  }
  async function toggleLook(){
    if(!s.deck||!running||lost||view==='flat')return;
    if(locked){releaseLook();return;}
    canvas.focus({preventScroll:true});
    try{await canvas.requestPointerLock();}
    catch{lockError();}
  }
  function lockError(){
    if(!s.deck)return;
    lookButton.textContent='Drag to aim';
    q('[data-notice]').textContent='Mouse capture is unavailable here. Hold and drag on the playfield to aim and fire.';
  }
  function lookChange(){
    locked=document.pointerLockElement===canvas;
    if(locked&&(!running||!s.deck||lost||view==='flat'))releaseLook();
    lookButton.textContent=locked?'Esc to release':'Mouse look';
    lookButton.setAttribute('aria-pressed',String(locked));
    if(!locked){
      mouseAim=mouseTrigger=controls.tapFire=false;
      pointerHolds.clear();pads.clear();
      controls.stickX=controls.stickZ=0;refreshInput();
    }
  }
  function aimDelta(dx,dy){
    if(s.deck.execution)return;
    const sensitivity=1-.5*s.deck.zoom;
    s.deck.yaw+=dx*.0035*sensitivity;
    s.deck.pitch=clamp(s.deck.pitch-dy*.0033*sensitivity,-1.22,1.22);
  }
  function mouseLook(e){if(locked&&running&&s.deck)aimDelta(e.movementX,e.movementY);}
  let foundry=null,physics=null,lost=false,view='track',loading=false;
  const stored=gameSaves.getItem('inta.arcade.camera');
  if(['track','table','low','top','flat'].includes(stored))view=stored;
  function syncView(){
    const in3d=!!foundry&&view!=='flat'&&!lost;
    if(!in3d&&review)closeReview(false);
    const replay=q('[data-finish-film]');if(replay)replay.hidden=!in3d;
    if(!in3d&&locked)releaseLook();
    if(!in3d&&s.locker)closeLocker();
    const foil=q('[data-foil-award]');if(foil)foil.hidden=!in3d;
    const fitting=q('[data-fit-suit]');
    if(fitting)fitting.hidden=!in3d;
    lookButton.hidden=!in3d||!canvas.requestPointerLock;
    sightButton.hidden=!in3d;
    cabinet.dataset.view=in3d?view:'flat';
    cabinet.dataset.engine=physics?'rapier':'fixed';
    foundry?.visible(in3d);
    q('[data-optics]').hidden=!in3d||!foundry?.supportsOptics;
    q('[data-optics]').setAttribute('aria-pressed',String(!!foundry?.cinematic));
    for(const button of host.querySelectorAll('[data-view]')){
      button.setAttribute('aria-pressed',String(button.dataset.view===(lost?'flat':view)));
    }
  }
  function initGraphics(){
    if(loading||foundry||view==='flat')return;
    loading=true;
    import('./pinball-3d.mjs').then(({mountFoundry})=>{
      if(destroyed)return;
      foundry=mountFoundry(rendererCanvas,()=>{lost=true;syncView();paint();},()=>{lost=false;syncView();paint();},()=>{if(destroyed)return;if(s.locker){updateLocker();paint();}else if(s.deck&&!running)paint();});
      if(gameSaves.getItem('inta.arcade.optics')==='off')foundry.lights(false);
      syncView();paint();
    }).catch(err=>{
      lost=true;syncView();q('[data-notice]').textContent='3D graphics unavailable. Playing in 2D.';
      console.warn('Packet Pinball using Canvas',err);
    }).finally(()=>loading=false);
  }
  import('./pinball-physics.mjs').then(({createRailPhysics})=>{
    if(destroyed)return;
    physics=createRailPhysics();syncView();
  }).catch(err=>console.warn('Packet Pinball using fixed-step JS',err));
  function chooseWeapon(id){
    s.siege.armament=id;
    updateKit(overlay,s,gameSaves);
    const deploy=q('[data-fleet-deploy]');
    if(deploy)deploy.dataset.fleetDeploy=id;
  }
  function cycleWeapon(delta){
    const list=Object.keys(armaments);
    const id=list[(list.indexOf(s.siege.armament)+list.length+delta)%list.length];
    chooseWeapon(id);
    if(document.activeElement?.dataset.weapon)q('[data-weapon="'+id+'"]').focus({preventScroll:true});
  }
  function loadArt(names,extension='png'){
    for(const name of names){
      if(art[name])continue;
      const image=new Image();image.onload=()=>{if(!destroyed&&!running)paint();};
      image.src=new URL(`./assets/pinball/${name}.${extension}`,import.meta.url).href;
      art[name]=image;
    }
  }
  const scoreKey=()=>s.tour?.league?recordNames[s.fleet.index]:mode==='classic'?'pinball':mode;
  const bestScore=()=>s.siege?.day ? record.daily[s.siege.day]||0 : record[scoreKey()]||0;

  function fightNow(){
    if(!running||!sendWave(s))return;
    events();updateScore();canvas.focus({preventScroll:true});
  }
  function scoringLine(state){
    const t=state.tour,c=cards[t.card];
    const progress=c.lines.map(([kind,n],j)=>t.counts[j]+'/'+n+' '+({
      spinner:'rotors',bumper:'pops',star:'star','machine-hit':'lit',coil:'rail',skyway:'ramp',lock:'locks',target:'switches'
    })[kind]).join(' or ');
    return (t.paid?c.gift+' online':c.name)+'\n'+(t.paid?'+'+t.bonus.toLocaleString()+' pts':progress);
  }
  function leaveBridge(){
    if(!s.bridge)return;
    delete cabinet.dataset.duelScreen;delete s.bridge;
  }
  function selectScoreShip(){
    leaveBridge();
    if(report)closeReport();
    paint();
    overlay.hidden=false;
    overlay.innerHTML=`<section class="inta-score-hall" aria-label="Score run">
      <header><span>Score run</span><button data-score-back type="button">Back</button></header>
      <h4>Pick a ship</h4>
      <p>Three balls. No invasions. Your fleet save stays put.</p>
      <div>${ships.map(({id,name},n)=>`<button type="button" data-score-ship="${n}">
        <img src="${new URL('./assets/pinball/fleet-'+id+'.webp',import.meta.url).href}" width="88" height="88" alt="">
        <strong>${name}</strong><span>${machines[id].name}</span>
        <small>${record[recordNames[n]]?'Best '+record[recordNames[n]].toLocaleString():'Set a record'}</small></button>`).join('')}</div>
    </section>`;
    overlay.querySelector('[data-score-ship]').focus({preventScroll:true});
  }
  function lesson(index){
    if(!s.fleet||!lessons[index]||(!s.school&&cabinet.dataset.duelScreen!=='bridge'))return;
    const restore=s.school?.restore||s.siege.armament;
    stop();fresh();s.physics=physics;
    beginLesson(s,index,restore,stepPinball);
    updateFleetRoute();resume();paint();
    q('[data-notice]').textContent='Recoil school. Practice does not affect your run.';
  }
  function graduate(){
    if(!s.school)return;
    const restore=s.school.restore;
    stop();fresh();s.siege.armament=restore;showMode();
    q('[data-notice]').textContent=school.record.first()<0?'All six tricks cleared.':'Ready to play.';
    q('[data-school]').focus({preventScroll:true});
  }
  function nextLesson(){
    const p=s.school;
    if(!p)return;
    const next=p.stage==='done'?school.record.first(p.index+1):(p.index+1)%lessons.length;
    if(next<0)graduate();else lesson(next);
  }
  function startScoreRun(index){
    if(!s.fleet||!Number.isInteger(index)||!ships[index])return;
    const weapon=s.siege.armament;
    fresh();s.fleet.index=index;s.balls=3;s.tour=createTour(true);
    s.siege.armament=weapon;
    paintPinballDeck(deck.getContext('2d'),mode,shipFor(s.fleet));
    updateFleetRoute();resume();s.charge=.97;launch();
    notice='Three balls on '+ships[index].name+'. Hit both rail banks within 12 seconds for multiball.';
    q('[data-notice]').textContent=notice;
  }
  let report=null;
  function closeReport(){
    report.stop();report=null;delete s.debrief;delete cabinet.dataset.duelScreen;
  }
  function showReport(){
    if(report)closeReport();
    cabinet.dataset.duelScreen='report';
    report=debrief(s,gameSaves,overlay,settings.motion!==false,paint);
    s.debrief=report.view;
    q('[data-again]').focus({preventScroll:true});paint();syncControllerClock();
  }
  function flyAgain(){
    if(s.tour?.league){startScoreRun(s.fleet.index);return;}
    const {slot}=s.fleet,weapon=s.siege.armament;
    fresh();s.siege.armament=weapon;
    if(slot)s.fleet.slot=slot;
    updateFleetRoute();paintPinballDeck(deck.getContext('2d'),mode,shipFor(s.fleet));
    resume();
    if(slot==='raid')startRaid(s);
    else{s.charge=slot==='fuel'?.72:.96;launch();if(slot==='fuel')dismount(s);}
    events();paint();
  }
  const pads=new Map();
  function flipCamera(){
    if(!s.deck)return;
    s.fleet.camera=s.deck.camera=s.deck.camera==='third'?'first':'third';
    gameSaves.setItem('inta.arcade.deckView',s.deck.camera);
    if(view==='flat'&&!lost){view='track';syncView();initGraphics();}
    updateScore();canvas.focus({preventScroll:true});
  }
  function updateScore(){
    const deck=s.deck,tour=s.tour;
    startWave.hidden=!tour?.scoring||tour.league||!running||!!deck||s.phase!=='playing';
    if(!startWave.hidden){
      const title='Fight now   ·   '+Math.ceil(tour.remaining)+'s';
      if(startWave.textContent!==title)startWave.textContent=title;
    }
    cabinet.dataset.onFoot=String(!!deck);
    actions.hidden=!deck||!running;
    if(!deck&&locked)releaseLook();
    if(deck){
      deck.device=device;
      sightButton.setAttribute('aria-pressed',String(!!controls.sight));
      ripButton.hidden=deck.grab==null;
      waveButton.disabled=deck.charge<100;
      waveButton.textContent=waveButton.disabled?Math.floor(deck.charge)+'%':'Wave';
      waveButton.setAttribute('aria-label',waveButton.disabled?'Wave charging, '+Math.floor(deck.charge)+' percent':'Discharge wave');
      const duel=deck.duel,foe=duel&&deck.drones[0];
      radar.textContent=duel?Math.max(0,Math.ceil(duel.limit-(duel.grip??duel.hit??deck.t)))+' s   /   '+roomFor(deck).name:deck.cells.length?'FUEL   '+(3-deck.cells.length)+' / 3':'RETURN TO BALL';
      q('[data-score]').textContent=String(s.score).padStart(6,'0');
      q('[data-ball-label]').textContent='SUIT';q('[data-ball]').textContent=deck.shield+'%';
      q('[data-boost-label]').textContent=duel?'DANGER':'DRONES';q('[data-boost]').textContent=duel?(foe?.hp??0):deck.drones.length;
      novaButton.disabled=!running||lost;novaButton.hidden=false;
      novaButton.textContent=deck.camera==='third'?'1st person':'3rd person';
      novaButton.title='Switch view (V)';novaButton.setAttribute('aria-label',novaButton.textContent);
      q('[data-launch]').textContent=deck.dash>0?'Dash '+deck.dash.toFixed(1):'Dash';
      q('[data-launch]').title='Dash · Space';q('[data-launch]').disabled=!running;
      q('[data-hold=fire]').disabled=!running;
      q('[data-hold=left]').textContent='Move left';q('[data-hold=right]').textContent='Move right';
      q('[data-pause]').disabled=!!(duel?.preview||duel?.result);q('[data-pause]').textContent=running?'Pause':'Resume';
      q('[data-nudge]').disabled=true;
      return;
    }
    novaButton.title='Nova • C or gamepad Y clears incoming fire';
    const siege=s.siege;
    novaButton.hidden=!siege;
    novaButton.disabled=!running||s.phase!=='playing'||!siege||siege.flux<100||s.inShooter||!!s.fleet?.departure;
    novaButton.textContent=siege?.flux>=100?'Nova':'⚡ '+(siege?.flux??0)+'%';
    novaButton.setAttribute('aria-label','Nova • '+(siege?.flux??0)+'% charged');
    const message=s.fleet?.flight?.aiming?'LAUNCH BAY':s.fleet?.flight?s.fleet.flight.rings+'/3 RINGS':s.siege?.stage==='sortie'?(s.fleet.visit.hits+'/'+missionUnits[s.fleet.visit.id]+' · '+Math.ceil(s.fleet.visit.seconds)+'s'):s.fleet?.departure?'HOLD FIRE  /  TRANSFER':s.phase==='ready'?running?'CHARGE SPACE':'STANDBY':s.phase==='returning'?'RECOVERING':siege? siege.enemies.length+' INBOUND':'CLASSIC';
    const route=s.orbit?.ramp||isLong(s)&&s.spine?.ramp?.until>s.t&&s.spine.ramp.id;
    const status=isLong(s)&&s.ball.y< -1060?machines[shipFor(s.fleet).id].name.toUpperCase()+' / '+lampStatus(s,shipFor(s.fleet).id):route?(skyway(route).title+' / '+(s.orbit?.ramp?'RIDE':skyway(route).award)).toUpperCase():(isLong(s)&&s.ball.y<24?(s.ball.y<-540?'Crown vault':'Drop bank'):shipFor(s.fleet)?.name||PINBALL_MODES[mode].tab).toUpperCase()+'   /   '+message;
    const allies=s.fleet?.captured?.map((v,i)=>v?tenders[routeId(s.fleet,i)].name.toUpperCase()+' '+['','I','II','III'][supportRank(s,i)]:'').filter(Boolean).join('  +  ');
    const bonuses=[allies,siege?.overload&&('OVERLOAD  '+siege.overload)].filter(Boolean).join('  /  ');
    const display=tour?.scoring&&s.phase==='playing'?scoringLine(s):bonuses&&siege.stage==='combat'?status+'\n'+bonuses:status;
    if(radar.textContent!==display)radar.textContent=display;
    q('[data-score]').textContent=String(s.score).padStart(6,'0');
    q('[data-ball-label]').textContent=tour?.league?'BALL':siege?'WAVE':'BALL';
    q('[data-ball]').textContent=tour?.league?s.ballNumber+' / '+s.balls:siege?.endless?String(siege.wave):siege?`${siege.wave} / ${s.fleet?6:5}`:`${s.ballNumber} / 3`;
    q('[data-boost-label]').textContent=tour?.scoring?'BOOST':siege?'RELAY':'BOOST';
    q('[data-boost]').textContent=tour?.scoring?(s.multiplier*(s.t<s.overdriveUntil?2:1))+'×':siege?`${Math.ceil(100*siege.hull/siege.maxHull)}%`:s.multiplier+'×';
    q('[data-high]').textContent=bestScore().toLocaleString();
    q('[data-record-scope]').textContent=gameSaves.temporary?'Saved until page reload':tour?.league?shipFor(s.fleet).name+' score run':siege?.day?`${siege.day} UTC · This browser`:
      siege?.endless&&record.endlessWave?`Furthest wave ${record.endlessWave}`:'Saved on this browser';
    q('[data-launch]').disabled=!running||(!s.fleet?.flight?.aiming&&!['ready','playing'].includes(s.phase));
    q('[data-launch]').title=s.phase==='playing'?'Hold Space or gamepad Back to slow time':'Hold Space and release to launch';
    q('[data-launch]').textContent=s.fleet?.flight?.aiming?'Charge':s.phase==='ready'?'Launch':s.phase==='returning'?'Returning':s.phase==='flight'?'In transit':'Focus '+Math.round(s.focus*100)+'%';
    q('[data-hold=fire]').disabled=!running||(!s.fleet?.flight?.aiming&&s.phase!=='playing');
    for(const side of ['left','right']){
      const button=q('[data-hold='+side+']');
      const caption=s.fleet?.flight?(s.fleet.flight.aiming?'Select ':'Steer ')+side:(side==='left'?'Left':'Right')+' flipper';
      if(button.textContent!==caption)button.textContent=caption;
    }
    q('[data-pause]').disabled=s.phase==='over'||siege?.stage==='draft'||!begun;
    q('[data-pause]').textContent=running?'Pause':'Resume';
    q('[data-nudge]').disabled=!!s.school||s.phase!=='playing'||!running;
  }
  function perks(){
    const traits=[
      ['Hull repair','Extra ball save each wave','Repairs charge Nova'],
      ['Cover fire','Crossfire','Chain volleys'],
      ['Nova +20','Nova +30','Nova +40'],
      ['Twin escort','Piercing escort','Plasma escort']
    ];
    return [0,1].flatMap(i=>{
      const which=routeId(s.fleet,i),list=traits[which];
      const rank=supportRank(s,i);
      return rank?[{name:tenders[which].name,level:rank,active:list[rank-1],next:list[rank]}]:[];
    });
  }
  function updateFleetRoute(){
    const route=q('[data-fleet-route]');
    route.hidden=!s.fleet;
    if(!s.fleet){route.replaceChildren();return;}
    route.innerHTML=ships.map((ship,index)=>`<li ${index===s.fleet.index?'aria-current="step"':''}>
      <img src="${new URL(`./assets/pinball/fleet-${ship.id}.webp`,import.meta.url).href}" alt="" width="54" height="54">
      <span><strong>${ship.name}</strong><small>${index<s.fleet.index?'Secured':index===s.fleet.index?ship.role:'Ahead'}</small></span></li>`).join('');
    for(const ally of perks())route.insertAdjacentHTML('beforeend',`<li class="inta-orbit-ally"><span><strong>${ally.name} · Rank ${ally.level}</strong><small>${ally.active}${ally.next?' · Next — '+ally.next:''}</small></span></li>`);
  }
  function paint(){
    if(destroyed)return;
    updateLaunch();
    const studying=!!s.school&&running;
    if(cabinet.hasAttribute('data-practice')!==studying)cabinet.toggleAttribute('data-practice',studying);
    school.update(s,device,running,cabinet.dataset.duelScreen==='bridge');
    const aim=controls.aim||keyboardTarget||(!controls.fire&&running&&hover&&s.siege&&!s.deck&&s.phase==='playing'?point(hover):null);
    if(foundry&&!lost&&view!=='flat'){
      try{foundry.draw(review?.deck?{...s,deck:review.deck}:s,mode,view,settings.motion!==false,aim);return;}
      catch(error){lost=true;syncView();console.warn('3D view interrupted',error);}
    }
    if(!ctx)return;
    if(s.deck){mapDeck(ctx,s.deck);return;}
    ctx.save();
    if(isLong(s)&&!s.fleet.flight){
      const [scale,x,y]=mapOffset(s);
      ctx.fillStyle='#070d22';ctx.fillRect(0,0,480,680);
      ctx.translate(240,340);ctx.scale(scale,scale);ctx.translate(-x,-y);
    }
    paintPinball(ctx,s,{motion:settings.motion!==false,art,aim,deck});
    if(s.siege)compass(ctx,s,aim,settings.motion!==false,(x,y)=>[x,y]);
    ctx.restore();
    if(s.fleet?.flight)return;
    chambers(ctx,s,480,680,settings.motion!==false);
    if(s.school){
      const [zoom,cx,cy]=mapOffset(s);
      sightRing(ctx,s,480,680,(x,y)=>[240+zoom*(x-cx),340+zoom*(y-cy)]);
      return;
    }
    stuntPanel(ctx,s,480,680,settings.motion!==false);
    trackScore(ctx,s,480,680);commandPanel(ctx,s,480,680);
    if(!isLong(s)||s.ball.y>280)options.character?.draw(ctx,350,470,64,s.t*1000,s.phase==='over'?(s.siege?.stage==='victory'?'celebrate':'recover'):s.phase==='ready'?'think':'idle',settings.motion!==false);
  }
  function clearControls(){
    hover=queued=keyboardTarget=null;flick.left=flick.right=0;
    releaseLook();
    sightToggle=mouseAim=mouseTrigger=false;
    controls.sight=false;controls.course=null;cursor=null;keys.clear();pointerHolds.clear();pads.clear();
    Object.assign(controls,{jump:false,tapJump:false,rip:false,tapRip:false,tapFire:false,tapWave:false,tapDash:false,forward:false,backward:false,stickX:0,stickZ:0,manual:false,auto:false,turn:0,tilt:0});
    gamepadCharge=false;
    Object.assign(controls,{focus:false,nova:false,left:false,right:false,charge:false,fire:false,aim:null});
    host.querySelectorAll('[data-held]').forEach(button=>button.removeAttribute('data-held'));
  }
  function stop(){
    if(refit)closeRefit();
    if(port)closeStation(false);
    if(report)closeReport();
    if(review)closeReview(false);
    running=false;clock.stop();last=0;acc=0;clearControls();saveHigh();updateScore();paint();
  }
  function openStation(){
    if(!s.fleet||running||review||s.locker||port||s.school)return;
    options.audio.stop();
    restoreScreen={children:[...overlay.childNodes],screen:cabinet.dataset.duelScreen};
    cabinet.dataset.duelScreen='port';
    port=stationConsole({storage:gameSaves,overlay,motion:settings.motion!==false,render:paint,
      sound:()=>{options.audio.unlock();options.audio.play('upgrade');},log:s.log,close:closeStation});
    s.station=port.state;paint();syncControllerClock();
  }
  function closeStation(redraw=true){
    if(!port)return;
    port.destroy();port=null;delete s.station;
    if(restoreScreen.screen)cabinet.dataset.duelScreen=restoreScreen.screen;
    else delete cabinet.dataset.duelScreen;
    overlay.replaceChildren(...restoreScreen.children);restoreScreen=null;
    if(!redraw)return;
    const invitation=q('[data-station]');
    if(invitation)invitation.outerHTML=portButton(gameSaves,s);
    if(s.bridge)updateKit(overlay,s,gameSaves);
    syncView();paint();syncControllerClock();
    q('[data-station]')?.focus({preventScroll:true});
  }
  function replayButton(){
    if(!takes.has(s.deck)||s.deck.execution||!s.deck.dangerWon)return '';
    return `<button type="button" data-finish-film ${!foundry||lost||view==='flat'?'hidden':''}>Replay finish</button>`;
  }
  function openReview(){
    const take=takes.get(s.deck);
    if(!take||running||review||!foundry||lost||view==='flat')return;
    options.audio.stop();
    restoreScreen={children:[...overlay.childNodes],screen:cabinet.dataset.duelScreen};
    cabinet.dataset.duelScreen='film';
    review=startReview({take,overlay,view:s.deck.camera,motion:settings.motion!==false,
      render:paint,canvas:rendererCanvas,wake:syncControllerClock});
    review.prompt(device);review.init();
  }
  function closeReview(redraw=true){
    if(!review)return;
    review=null;
    if(restoreScreen.screen)cabinet.dataset.duelScreen=restoreScreen.screen;
    else delete cabinet.dataset.duelScreen;
    overlay.replaceChildren(...restoreScreen.children);restoreScreen=null;
    syncControllerClock();
    if(redraw){
      paint();q('[data-finish-film]')?.focus({preventScroll:true});
    }
  }
  function pause(reason='Your game is paused.'){
    if(review){review.halt();return;}
    if(!running)return;
    stop();notice=reason;q('[data-notice]').textContent=notice;overlay.hidden=false;
    overlay.innerHTML=`<h4>Game paused.</h4><p>${esc(reason)}</p><button type="button" data-start class="inta-arcade-primary">Resume ${modeName()}</button>${replayButton()}${s.school?'<button type="button" data-exit-school>Exit lesson</button>':portButton(gameSaves,s)}`;
    options.audio.stop();
    if(host.contains(document.activeElement))overlay.querySelector('button').focus({preventScroll:true});
  }
  function fresh(){
    if(refit)closeRefit();
    if(port)closeStation(false);
    if(report)closeReport();
    if(review)closeReview(false);
    delete cabinet.dataset.duelScreen;
    toastUntil=-1;
    s=createPinballState();
    if(mode!=='classic') {
      s.siege=mode==='daily'?createDailySiege():mode==='endless'?createEndlessSiege(Date.now()):createSiege(Date.now());
      s.balls=5;
    }
    if(mode==='fleet'){
      s.fleet={index:0,flight:null,departure:false,captured:[0,0]};
      if(gameSaves.getItem('inta.arcade.deckView')==='third')s.fleet.camera='third';
      s.siege.armament='pulse';
      s.tour=createTour();
      paintPinballDeck(deck.getContext('2d'),mode,shipFor(s.fleet));
    }
    begun=false;
  }
  function resume(){
    if(destroyed||port||review||s.locker||s.deck?.duel?.preview||s.deck?.duel?.result||s.siege?.stage==='draft')return;
    if(s.phase==='over'||(!begun&&s.siege?.day&&s.siege.day!==new Date().toISOString().slice(0,10)))fresh();
    leaveBridge();
    if(s.school)begun=true;
    if(!begun){
      begun=true;options.react?.('start',{mode});boardFlight(gameSaves,s);
      if(s.fleet&&!s.fleet.challenge&&!s.fleet.slot&&!s.tour?.league)storeFleetCheckpoint(gameSaves,s);
    }

    running=true;overlay.hidden=true;updateScore();options.audio.unlock();clock.start();canvas.focus({preventScroll:true});
  }
  function saveHigh(){
    if(s.school)return;
    if(begun&&s.log)postScore(gameSaves,s);
    if(s.fleet?.challenge)return;
    const scoreImproved=s.score>bestScore();
    const waveImproved=s.siege?.endless&&begun&&s.siege.wave>record.endlessWave;
    if(!scoreImproved&&!waveImproved)return;
    if(scoreImproved){
      const day=s.siege?.day;
      if(day)record.daily=dailyScores({...record.daily,[day]:s.score});
      else record[scoreKey()]=s.score;
    }
    if(waveImproved)record.endlessWave=s.siege.wave;
    writeRecord(record);
  }
  const emblems={
    feed:'M26 13a10 10 0 1 0 0 6 M26 6v7h-7 M17 9l-6 8h5l-1 6 6-8h-5z',
    magazine:'M4 8h24v16H4z M9 12v8 M14 12v8 M19 12v8 M24 12v8',
    shield:'M16 3 27 7v9q-1 8-11 13Q6 24 5 16V7z M10 15l4 4 8-8',
    capacitor:'M5 9h22 M5 23h22 M16 4v5 M16 23v5 M9 16h14 M16 12v8',
    split:'M16 28V4 M16 19 5 8 M16 19 27 8 M5 14V8h6 M21 8h6v6',
    vent:'M8 12l8-8 8 8 M8 20l8-8 8 8 M8 28l8-8 8 8',
    vector:'M4 27 16 4l12 23-12-7z M16 24v5',
    impact:'M16 5a11 11 0 1 1-.1 0z M10 16a6 6 0 0 1 6-6 M6 24l-3 3 M12 27l-2 2',
    escort:'M4 11 13 15 16 6 19 15 28 11 25 21 18 20 16 26 14 20 7 21z',
    siphon:'M24 8A11 11 0 1 0 27 16 M24 3v5h-5 M16 10v12 M10 16h12',
    shatter:'M16 2v7 M16 23v7 M2 16h7 M23 16h7 M6 6l5 5 M21 21l5 5 M26 6l-5 5 M11 21l-5 5 M16 13l3 3-3 3-3-3z',
    repair:'M11 4h10v7h7v10h-7v7H11v-7H4V11h7z'
  };
  let refit=null;
  function closeRefit(){
    if(!refit)return;
    refit.stop();delete s.refit;refit=null;delete cabinet.dataset.duelScreen;
  }
  function draft(){
    overlay.hidden=false;closeRefit();
    if(s.fleet){
      cabinet.dataset.duelScreen='refit';
      refit=refitExchange(s,overlay,emblems,settings.motion!==false,paint);
      s.refit=refit.view;
      overlay.querySelector('[data-upgrade]')?.focus({preventScroll:true});paint();return;
    }
    overlay.innerHTML=`<h4>Wave ${s.siege.wave} cleared</h4><p>Choose an upgrade for the next wave.</p><div class="inta-siege-draft">${s.siege.choices.map(key=>`<button type="button" data-upgrade="${key}"><svg aria-hidden="true" viewBox="0 0 32 32" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" fill="none"><path d="${emblems[key]}"/></svg><small>${key==='repair'?'Instant':'Rank 0'+((s.siege.upgrades[key]??0)+1)}</small><strong>${siegeUpgrades[key].name}</strong><span>${siegeUpgrades[key].description}</span></button>`).join('')}</div>`;
    overlay.querySelector('button')?.focus({preventScroll:true});
  }
  let drag=null,medals=readMedals(gameSaves);
  function updateLocker(){
    if(!s.locker||!foundry)return;
    const {look,status}=foundry.kit;
    for(const b of overlay.querySelectorAll('[data-flight-color]'))b.setAttribute('aria-pressed',String(+b.dataset.flightColor===look.scheme));
    q('[data-face-toggle]').setAttribute('aria-pressed',String(look.closed));
    q('[data-face-toggle]').disabled=status!=='ready';
    q('[data-face-toggle]').textContent=status==='sealed'?'Visor offline':look.closed?'Open visor':'Seal helmet';
    q('[data-fit-closeup]').textContent=s.locker.close?'Full suit':'Portrait';
    q('[data-fit-heading]').textContent=status==='loading'?'Fitting suit':status==='sealed'?'Flight helmet':'Iona Vale';
    q('[data-fit-angle]').value=String(Math.round(s.locker.angle*180/Math.PI));
  }
  function openLocker(){
    if(!s.fleet||begun||!foundry||lost||view==='flat')return;
    leaveBridge();
    foundry.kit.upgrade(medals);
    s.locker={close:false,angle:-.42};
    cabinet.dataset.locker='open';
    overlay.innerHTML=`<section class="inta-flight-locker" aria-label="Flight suit">
      <div class="inta-flight-title"><small>FLIGHT CREW &nbsp; / &nbsp; 01</small><h4 data-fit-heading>Iona Vale</h4></div>
      <button type="button" data-fit-finish>Done</button>
      <label class="inta-flight-rotate">Rotate<input data-fit-angle type="range" min="-180" max="180" value="-24" aria-label="View angle in degrees"></label>
      <div class="inta-flight-kit"><div role="group" aria-label="Suit finish">
      ${foundry.kit.finishes.map((name,i)=>`<button type="button" data-flight-color="${i}"><i></i>${name}</button>`).join('')}
      </div><div><button type="button" data-fit-closeup>Portrait</button><button type="button" data-face-toggle>Seal helmet</button></div></div>
    </section>`;
    q('[data-fit-angle]').addEventListener('input',e=>{
      s.locker.angle=(+e.target.value)*Math.PI/180;paint();
    },opts);
    updateLocker();paint();q('[data-fit-finish]')?.focus({preventScroll:true});
  }
  function closeLocker(){
    drag=null;delete s.locker;delete cabinet.dataset.locker;
    menu();paint();q('[data-fit-suit]')?.focus({preventScroll:true});
  }
  function showDuel(index=0,weapon=s.siege.armament){
    fresh();
    s.siege.armament=weapon;
    s.fleet.index=index;s.fleet.challenge=true;
    s.phase='playing';dismount(s);s.events.length=0;
    prepareDuel(s.deck);menu();updateScore();paint();
    q('[data-duel-go]').focus({preventScroll:true});
  }
  function duelCard(){
    const d=s.deck,log=readDuels(gameSaves),best=log[+d.late],mask=best.mask;
    cabinet.dataset.duelScreen='choice';
    const names=duelMoves.map(([name],i)=>
      `<button type="button" data-technique="${i}" aria-pressed="false" data-earned="${!!(mask&1<<i)}" aria-label="${name}${mask&1<<i?', earned':''}">${name}</button>`).join('');
    overlay.innerHTML=`<section class="inta-danger" aria-label="Duel Danger">
      <div class="inta-danger-content">
        <small>ONE LIFE &nbsp; / &nbsp; ${d.duel.limit} S &nbsp; / &nbsp; ${esc(armaments[d.weapon].name)}</small>
        <h4>Danger</h4>
        <div class="inta-danger-field" role="group" aria-label="Arena">
          <button type="button" data-duel-area="0" aria-pressed="${!d.late}">Sunwell</button>
          <button type="button" data-duel-area="2" aria-pressed="${d.late}">Nightglass · Elite</button>
        </div>
        <span>Finishers &nbsp; ${duelMoves.filter((_,i)=>mask&1<<i).length}/4${best.ms?' &nbsp; · &nbsp; Best '+(best.ms/1000).toFixed(2)+' s':''}</span>
        <div class="inta-danger-moves" role="group" aria-label="Finisher instructions">${names}</div>
        <p data-tech-tip aria-live="polite"></p>
        <div class="inta-danger-enter">
          <button class="inta-arcade-primary" data-duel-go type="button">Start duel</button>
          <button data-duel-exit type="button">Back</button>
        </div>
      </div>
      <label class="inta-danger-spin">Rotate<input type="range" min="-180" max="180" value="${Math.round(d.duel.angle*180/Math.PI)}" aria-label="Rotate Danger"></label>
    </section>`;
    q('.inta-danger-spin input').addEventListener('input',e=>{
      d.duel.angle=e.target.value*Math.PI/180;paint();
    });
    duelTip(Math.max(0,duelMoves.findIndex((_,i)=>!(mask&1<<i))));
  }
  function duelTip(i){
    for(const b of overlay.querySelectorAll('[data-technique]'))b.setAttribute('aria-pressed',String(+b.dataset.technique===i));
    q('[data-tech-tip]').textContent=techniqueHint(i,device,s.deck.late);
  }
  function inputFrom(kind){
    if(kind===device)return;
    device=kind;
    if(!s?.deck)return;
    if(review){review.prompt(kind);return;}
    s.deck.device=kind;
    if(s.deck.duel?.preview){
      const selected=q('[data-technique][aria-pressed="true"]');
      if(selected)duelTip(+selected.dataset.technique);
    }
  }
  function startDuel(){
    delete cabinet.dataset.duelScreen;
    s.deck.duel.preview=false;resume();
    notice=device==='pad'?'X fires, LB triggers Wave and RB grabs an exposed core. Y switches views.':
      device==='touch'?'Drag left to move. Drag right to aim and fire. Tap Wave, get close and tap Rip core.':
      'Defeat Danger before time runs out. Fire with X, use C for Wave and R to rip her core.';
    q('[data-notice]').textContent=notice;paint();
  }
  function duelResult(){
    const d=s.deck,{ms,won,finish}=d.duel.result;
    const {record,unsaved}=d.duel;
    cabinet.dataset.duelScreen='result';
    const recovered=won&&d.finishes>0&&!!medals;
    overlay.innerHTML=`<section class="inta-danger-result" aria-label="Duel results">
      <small>${roomFor(d).title} &nbsp; / &nbsp; ${won?'VICTORY':'DEFEAT'}</small>
      <h4>${esc(finish)}</h4>
      <p>${(ms/1000).toFixed(2)} s${unsaved?' · Saved until page reload':record?' · New best time':''} &nbsp; / &nbsp; ${s.score.toLocaleString()} points</p>
      ${recovered?`<div class="inta-reel-tools">${replayButton()}<button type="button" class="inta-foil-award" data-foil-award ${!foundry||lost||view==='flat'?'hidden':''}>${d.duel.newFoil?'Morpho unlocked':'Morpho'} · Try on wings</button></div>`:''}
      <div class="inta-danger-enter"><button class="inta-arcade-primary" data-duel-retry type="button">Rematch</button>
      <button data-duel-area="${s.fleet.index}" type="button">Setup</button><button data-duel-exit type="button">Back</button></div>
      ${portButton(gameSaves,s)}
    </section>`;
  }
  function exitDuel(){
    const weapon=s.siege.armament;
    stop();fresh();s.siege.armament=weapon;showMode();
    q('[data-notice]').textContent='Ready to play.';
    q('[data-duel]').focus({preventScroll:true});
  }
  function menu(){
    overlay.hidden=false;
    delete cabinet.dataset.duelScreen;
    if(s.deck?.duel){
      if(s.deck.duel.preview){duelCard();return;}
      if(s.deck.duel.result){duelResult();return;}
    }
    if(s.siege?.stage==='draft'){draft();return;}
    if(s.result){showReport();return;}
    const {title,guide,start}=PINBALL_MODES[mode];
    if(s.fleet&&!begun){
      const slots=Object.keys(approachNames).map(slot=>readFleetCheckpoint(gameSaves,slot)).filter(Boolean);
      const checkpoints=slots.map(({index,slot,score,wave})=>{
        const label=slot==='fleet'?'Resume':approachNames[slot];
        return `<button type="button" data-fleet-continue="${slot}" title="${score.toLocaleString()} points">${label} at ${ships[index].name}${wave%2?'':' · Wave '+wave}</button>`;
      }).join('');
      s.bridge=true;cabinet.dataset.duelScreen='bridge';
      overlay.innerHTML=bridge(s,gameSaves,checkpoints,!!foundry&&!lost&&view!=='flat');
      chooseWeapon(s.siege.armament);
      return;
    }
    overlay.innerHTML=`<button type="button" data-start class="inta-arcade-primary">${begun&&s.phase!=='over'?'Resume':start}</button>`;
  }
  function showMode(){
    const siege=!!s.siege;
    paintPinballDeck(deck.getContext('2d'),mode,shipFor(s.fleet));
    const section=host.querySelector('.inta-pinball');
    section.classList.toggle('inta-siege',siege);
    section.dataset.pinballMode=mode;
    host.querySelectorAll('[data-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.mode===mode)));
    q('[data-hold=fire]').hidden=!siege;
    q('[data-guide-title]').textContent=siege?'Defend the relay':'Classic table';
    q('[data-guide]').innerHTML=siege?'<li><strong>Launch and aim</strong><span>Hold Space to charge. Aim and hold click, or hold X or Fire for automatic aim.</span></li><li><strong>Use the recoil</strong><span>Shots push the ball back. Ram drones at speed to conserve your next shot.</span></li><li><strong>Survive five waves</strong><span>Draft an upgrade when each wave clears. The carrier changes its attack when damaged.</span></li>':'<li><strong>Launch the ball</strong><span>Hold Space or Launch. Release in the amber band and hit a lane for the skill shot.</span></li><li><strong>Keep it moving</strong><span>Use ← and →, A and D, or the touch flippers. Each ball has one eight-second save.</span></li><li><strong>Build a multiplier</strong><span>Light three lanes for a multiplier. Eight bumper hits activate double scoring.</span></li>';
    if(s.siege?.endless)q('[data-guide] li:last-child').innerHTML='<strong>Watch for carriers</strong><span>Draft an upgrade after each wave. A stronger carrier appears every fifth wave.</span>';
    if(s.fleet)q('[data-guide] li:last-child').outerHTML='<li><strong>Ride the outer wire</strong><span>Hold the matching flipper on a middle-deck scoop to feed the ramp. Gain a ball save on Lantern, double points and stronger shots on Copperwake, or multiball on Nightglass. Ride both sides in quick succession for a Nova.</span></li><li><strong>Bring reinforcements home</strong><span>Hold Fire to reach the cannon. Release, steer with flippers, then charge and release in gold. Hit four Solace bumpers, break four Kestrel clamps, chart Aster’s stars in order or strike all four Ember towers. Fly back to secure continuing support.</span></li><li><strong>On foot</strong><span>Collect three cells and return to the ball. WASD moves, Q/E turns, X auto-fires, Space dashes and Shift jumps. Use C for a shockwave, V to switch view and L for optional mouse look. Drag right to aim and fire. Use the left half to move on touch. Steady your aim with right click or Z. Aim at a drone’s core for more damage, dash through a pulse to send it back and defeat a Warden for 15 hull repair.</span></li>';
    q('[data-guide]').insertAdjacentHTML('afterbegin','<li><strong>Flip &amp; slow time</strong><span>A and D or arrow keys flip. Squeeze a controller trigger partway for a short pass or tap a shoulder for full power. Hold Space in play for Focus. Release to recharge. P pauses, F toggles fullscreen.</span></li>');
    if(s.fleet)q('[data-guide]').insertAdjacentHTML('beforeend','<li><strong>Rip a drone core</strong><span>Face a scout at close range and press R, right bumper or Rip core. Weaken or stun larger drones first. A successful rip restores 24 shield, refreshes dash and stores two charged volleys for the pinball. Wardens yield four.</span></li>');
    if(s.fleet)q('[data-guide]').insertAdjacentHTML('beforeend','<li><strong>Upper decks</strong><span>Shoot the centre or launch at full power. Drop all four side targets to repair 15 hull. Light the three crown lanes for multiball and a full Nova.</span></li><li><strong>Formation upgrades</strong><span>Every two waves Solace adds a ball save, then Nova energy. Kestrel gains crossfire, then chain shots. Launch a raid at the start to reach rank three.</span></li>');
    if(s.fleet)q('[data-guide]').insertAdjacentHTML('beforeend','<li><strong>Recoil steering</strong><span>Point and fire to push the ball the other way. Gold dots show the start of your flight. After building Vector coils, select Pull in the Ball lab to reverse the kick on your next run. Hold Space to slow time or aim with I J K L and fire with X. A flipper hit reloads the chamber.</span></li><li><strong>Score before the invasion</strong><span>Complete either objective in the upper right to claim a bonus. Press Enter, D-pad up or Fight now to start combat early. Score run lets you play any ship for three balls without a wave timer.</span></li><li><strong>Clear both rails</strong><span>Follow the lights to collect five capsules. Sweep the other rail within 12 seconds to release echo balls. Fire with no target to recoil up the table. A full Nova launches multiball during a scoring break.</span></li>');
    if(s.fleet)q('[data-guide]').insertAdjacentHTML('beforeend','<li><strong>Reach the machine hall</strong><span>Hold the plunger to 90% or more. Light all five stars for 7,500 points, 20 hull and echo balls. Hit opposite locks within 18 seconds for multiball. Hit each moving target to light the ship’s machine and raise the multiplier.</span></li><li><strong>Break the wings</strong><span>Orange wings warn of a fan of darts or a dive. Hit one wing repeatedly to disable its darts. Deflect a dart or break her guard, then face Danger up close and press R for Wingbreaker. She carries six charged volleys plus eight more for the finisher. The first successful grab also unlocks Morpho wings in Flight suit. Each new finisher lights another mark on the pack.</span></li>');
    if(s.fleet)q('[data-guide]').insertAdjacentHTML('beforeend','<li><strong>Meridian space station</strong><span>Each new point you score in fleet games buys a point of permanent gear. Open the station on pause or between launches. Start a new fleet run, raid or fuel run to use it. Resumes keep their original kit. Duels and Score Run always fly stock.</span></li>');
    if(s.fleet)q('[data-guide]').insertAdjacentHTML('beforeend','<li><strong>Chain recoil tricks</strong><span>Fire a manual shot within a third of a second after flipping. Change direction in midair, launch from a wire, save a drain, ram a drone or reload an empty magazine. Link different moves within 3.6 seconds for up to 5× trick points.</span></li>');
    if(siege)q('[data-guide]').insertAdjacentHTML('beforeend','<li><strong>Reload on contact</strong><span>Get the ball back to a flipper for a fresh magazine. Spread fire spends one round per volley. The transfer thruster has a separate supply.</span></li>');
    if(s.fleet)q('[data-guide]').insertAdjacentHTML('beforeend','<li><strong>Defend three cores</strong><span>Flash red means a drone is drilling through a core. Hit it or fire to knock it loose. Lose the last core and the run ends. Orbit jackpots and Solace bring disabled cores back online.</span></li>');
    if(siege)q('[data-guide]').insertAdjacentHTML('beforeend','<li><strong>Nova · C / gamepad Y</strong><span>Build charge with drone kills. A full pulse clears incoming fire and hits nearby enemies.</span></li>');
    q('[data-guide]').insertAdjacentHTML('beforeend','<li><strong>Orbit jackpot</strong><span>Shoot up both arrow ramps to raise the multiplier'+(siege?' and repair 18 relay points':'')+'.</span></li>');
    if(mode==='fleet')q('[data-guide] li:nth-child(2) span').textContent='Your first ball launches automatically. Hold X to auto-aim or press and drag on the deck. Space launches the next ball. After five balls each rebuild costs 35 relay points.';
    canvas.setAttribute('aria-label',`${modeName()} playfield. Arrows control flippers, Space launches${siege?', X fires':''}.`);
    if(siege)loadArt(['scout','gunner','rammer','carrier','relay']);
    if(s.fleet)loadArt(ships.map(ship=>`fleet-${ship.id}`),'webp');
    updateFleetRoute();menu();updateScore();paint();
  }
  function events(){
    if(!s.events.length)return;
    if(s.school){
      for(const e of s.events.splice(0))options.audio.play(e.type);
      return;
    }
    for(const e of s.events.splice(0)){
      if(s.log){
        const goal=stationMilestone(s,e);
        if(goal)postScore(gameSaves,s,goal);
      }
      options.audio.play(e.type,s.deck);
      switch(e.type){
        case 'command':notice=e.name+' inbound. Break the two engine pods to interrupt their attacks.';announce(e.name+'   /   Hit the engines');break;
        case 'pod-break':notice=(e.side<0?'Left':'Right')+' engine down. Firing sequence stopped.';announce('Engine offline   +'+e.points);break;
        case 'command-open':notice=e.name+' vulnerable. Ram the exposed core.';announce('Core exposed');break;
        case 'command-down':notice=e.name+' disabled.';announce(e.name+' down');break;
        case 'survey':notice='Score freely before the next wave. Earn bonuses by completing the lit route.';break;
        case 'contract':announce(cards[e.card].name+'   /   +'+e.points+'   /   '+cards[e.card].gift);break;
        case 'rail-bank':announce('Rail cleared   /   +'+e.points);break;
        case 'dual-bank':announce('Double rail   /   +'+e.points+'   /   Multiball');break;
        case 'pilot-rank':notice='Pilot rank '+(e.rank+1)+' · '+['Double points and ball save','Full Focus','Repair and '+(s.tour.league?'echo balls':'charged volleys')][e.gift];break;
        case 'defend':notice='Wave '+s.siege.wave+' incoming. Protect your cores.';announce('Defend the cores');break;
        case 'empty':notice='Empty. Hit a flipper to reload.';break;
        case 'deck-block':notice='Suit barrier absorbed a hit.';break;
        case 'trick':notice=e.name+' · '+e.chain+'× chain · +'+e.points.toLocaleString()+' points';break;
        case 'reload':if(e.dry)notice='Reloaded. '+capacity(s.siege)+' volleys ready.';break;
        case 'core-offline':announce(coreNames[e.core]+' core offline');break;
        case 'core-online':announce(coreNames[e.core]+' core restored');break;
        case 'machine':announce(machines[shipFor(s.fleet).id].award+'  +'+e.points);break;
        case 'constellation':announce('Five stars  /  +'+e.points+'  /  Hull +20');break;
        case 'high-entry':notice='You reached '+machines[shipFor(s.fleet).id].name+'. Hit the moving targets.';break;
        case 'lock-pair':announce('Locks linked  /  Multiball');break;
        case 'vault':announce('Crown jackpot  ·  Multiball');break;
        case 'drop-bank':announce('Targets cleared  ·  Hull +15');break;
        case 'formation-upgrade':updateFleetRoute();announce(perks().map(a=>a.name+'  /  '+a.active).join('   ·   '));break;
        case 'solace-rescue':announce('Solace recovered your ball');break;
        case 'dismount':clearControls();notice='On foot! Retrieve three cells and bring them to the ball.';break;
        case 'deck-diving':notice='Danger is diving. Dodge across the marked path or dash into her.';break;
        case 'deck-linked':notice='Danger linked to both jump pads. Cross the gold rings or return darts.';break;
        case 'deck-unlink':notice='One link left. Reach the gold ring or return another dart.';break;
        case 'deck-unlocked':notice='Both links broken. Dash and Wave ready.';break;
        case 'deck-guard':notice='Break the guard with Wave, dash or a wing hit.';break;
        case 'deck-shatter':notice='Guard down. Close in for a finisher.';break;
        case 'deck-shear':notice='Wing severed. The fan is weaker. Close in to rip the core.';break;
        case 'deck-stagger':notice='Shot returned. Danger is staggered!';break;
        case 'deck-breach':notice='Danger exposed. Close in and use Wingbreaker.';break;
        case 'duel-complete':{
          stop();
          const {record,unsaved}=saveDuel(gameSaves,s.deck);
          Object.assign(s.deck.duel,{record,unsaved:unsaved||gameSaves.temporary});
          options.react?.(e.won?'victory':'defeat',{mode,score:s.score});
          options.audio.finish(e.won);
          notice=e.finish+' · '+(e.ms/1000).toFixed(2)+' seconds.';
          menu();q('[data-duel-retry]').focus({preventScroll:true});break;
        }
        case 'deck-flight':notice=s.deck?.duel?'Danger defeated.':'Danger defeated. Shield repaired and six overload volleys stored.';break;
        case 'deck-wind':notice='Warden shockwave. Jump, dash or use your Wave to clear it.';break;
        case 'deck-rip':{
          const d=s.deck;
          notice=e.style+' +'+e.score+(d.duel?'':' · Shield recovered. Charged volleys stored.');
          if(d.lastBreak?.type==='danger'){
            const old=medals;
            medals=awardFoil(gameSaves,e.style,old);
            if(!old&&medals){
              if(d.duel)d.duel.newFoil=true;
              notice+=' Morpho wings unlocked in Flight suit.';
            }
          }
          break;
        }
        case 'deck-motor':notice=s.deck?.duel?'Overdrive for six seconds.':'Overdrive for six seconds. Six charged volleys stored for the ball.';break;
        case 'deck-cell':notice=s.deck?.cells.length?'Cell recovered. Follow the fuel signal.':'All three cells secured. Head back to the ball.';break;
        case 'refuelled':
          storeFleetCheckpoint(gameSaves,s);
          clearControls();announce('Fuel online  /  Nova charged'+(e.repair?'  /  +'+e.repair+' hull':''));notice=e.overload?'Reactor restored. '+e.overload+' overload volleys ready.':'Reactor restored. Back to the ball.';break;
        case 'breach':notice='Shield breached.';break;
        case 'repair-pulse':notice='Solace sent a repair pulse.';break;
        case 'cover-fire':notice='Kestrel flying cover.';break;
        case 'homecoming':
          paintPinballDeck(deck.getContext('2d'),mode,shipFor(s.fleet));
          notice=e.success?(tenders[e.id].name+' secured · '+missionGoods[e.id]):'Back aboard. Contract expired.';
          announce(notice);updateFleetRoute();
          if(!s.fleet.departure)storeFleetCheckpoint(gameSaves,s);
          break;
        case 'multiball': notice='Multiball! Keep any one of the three in play.';break;
        case 'orbit-exit': notice='One orbit lit. Hit the opposite ramp for a jackpot.';break;
        case 'orbit-pair': options.react?.('circuit',{multiplier:s.multiplier,score:s.score});notice='Twin orbit jackpot! '+s.multiplier+'× multiplier.';break;
        case 'nova': notice='Nova discharged. Incoming fire cleared.';break;
        case 'overdrive': options.react?.('overdrive',{score:s.score});notice='Overdrive grants double points for ten seconds.';break;
        case 'skill': notice='Skill shot!';break;
        case 'circuit': options.react?.('circuit',{multiplier:s.multiplier,score:s.score});notice=`Circuit complete. ${s.multiplier}× multiplier.`;break;
        case 'save': notice='Ball saved. Returning to the shooter.';break;
        case 'rebuild': notice='The ship spent 35 relay points rebuilding your last ball.';break;
        case 'drain': options.react?.('ball-lost',{ball:s.ballNumber,score:s.score});notice='Returning the next ball.';break;
        case 'short-launch': notice='Short launch. Returning to the shooter.';break;
        case 'returned': notice=`Ball ${s.ballNumber} of ${s.balls} is ready. Launch when ready.`;break;
        case 'tilt': notice='Tilt. Your flippers return in three seconds.';break;
        case 'launch': notice='Ball in play.';break;
        case 'siege-alarm': notice=`Relay at ${Math.ceil(100*s.siege.hull/s.siege.maxHull)}% integrity.`;break;
        case 'siege-wave': options.react?.('wave',{score:s.score});stop();draft();notice='Wave clear. Choose an upgrade.';break;
        case 'cannon-ready': notice='Use the flippers to choose a route. Charge and release Fire to launch.';break;
        case 'fleet-launch': notice='Use the flippers to steer through the gold rings.';break;
        case 'slipstream': notice='Slipstream bonus  +'+e.points.toLocaleString();break;
        case 'tender-arrived':
          paintPinballDeck(deck.getContext('2d'),mode,shipFor(s.fleet));
          notice=missionTasks[s.fleet.visit.id]+' in '+Math.ceil(s.fleet.visit.seconds)+' seconds. Fire supplies recoil steering.';announce(missionTasks[s.fleet.visit.id]);break;
        case 'aster-star':announce('Charted  '+e.count+' / 3');break;
        case 'aster-pulse':notice='Aster is recharging Nova.';break;
        case 'deflect':notice='Deflector absorbed a hit. Reload to rearm.';break;
        case 'tender-cleared': notice='Contract complete! Fly to the lit cannon to rejoin the fleet.';announce('Fly home to secure the ship');break;
        case 'tender-timeout': notice='Time expired. Use the cannon to rejoin the fleet.';break;
        case 'fleet-arrived':
          paintPinballDeck(deck.getContext('2d'),mode,shipFor(s.fleet));
          storeFleetCheckpoint(gameSaves,s);
          updateFleetRoute();
          notice=`Docked at ${shipFor(s.fleet).name}. Defend the relay.`;
          break;
        case 'siege-victory':
        case 'over': {
          const league=s.tour?.league;
          const won=e.type==='siege-victory';
          options.react?.(won?'victory':'defeat',{score:s.score});stop();overlay.hidden=false;
          if(s.fleet&&logFlight(gameSaves,s,won)){
            if(!league)storeFleetCheckpoint(gameSaves,null,s.fleet.slot,s.log.id);
            showReport();
            notice=league?'Score run complete.':won?'All three ships secured.':'Flight complete.';break;
          }
          overlay.innerHTML=`<h4>${won?'Relay secured':s.siege?.failure==='cores'?(s.fleet?'All cores offline':'Relay offline'):s.siege?'Mission ended':'Game over'}</h4><p>${s.score.toLocaleString()} points${s.siege?` · ${s.siege.kills} drones down · Wave ${s.siege.wave}`:''}</p><button class="inta-arcade-primary" type="button" data-restart>Play again</button>${portButton(gameSaves,s)}`;
          overlay.querySelector('button').focus({preventScroll:true});
          if(s.fleet&&!s.tour?.league&&!s.fleet.challenge)storeFleetCheckpoint(gameSaves,null,s.fleet.slot,s.log?.id);
          notice=won?(s.fleet?'All three ships secured.':'All five waves cleared.'):'Game finished.';break;
        }
      }
    }
    q('[data-notice]').textContent=notice;updateScore();
  }
  function step(){
    if(s.phase==='ready'||s.physics===undefined)s.physics=physics;
    // Queue a short click across a display refresh, but never fire a
    // stored tap after a drain, tilt, transfer or change of scene.
    const play=s.siege&&!s.deck&&s.phase==='playing'&&!s.inShooter;
    keyboardTarget=play&&keys.size?keyAim(keys,s.ball):null;
    if(queued&&(!play||s.t>queued.until||s.t<s.tiltUntil))queued=null;
    const tap=queued&&s.siege.elapsed+1/120>=s.siege.cooldown;
    const aim=controls.aim||keyboardTarget||(tap&&queued.aim);
    let input=tap||keyboardTarget?{...controls,aim,fire:!!tap||controls.fire}:controls;
    if(flick.left||flick.right){
      if(!s.deck&&s.phase==='playing'){
        if(input===controls)input={...input};
        if(flick.left){input.left=true;input.leftPower=1;flick.left--;}
        if(flick.right){input.right=true;input.rightPower=1;flick.right--;}
      }else flick.left=flick.right=0;
    }
    if(s.school){
      const stage=s.school.stage;
      flyLesson(s,1/120,input,stepPinball);
      if(s.school.stage==='done'&&stage!=='done')school.record.mark(s.school.index);
      if(tap)queued=null;
      events();return;
    }
    stepPinball(s,1/120,input);
    if(settings.motion!==false&&!s.deck&&s.phase==='playing')chronicle(s);
    if(tap)queued=null;
    if(s.deck?.execution?.progress===0&&s.deck.execution.type==='danger'){
      takes.set(s.deck,captureFinish(s));
    }
    controls.tapFire=controls.tapJump=controls.tapRip=controls.tapWave=controls.tapDash=false;
    events();
  }
  function advance(ms){
    if(!running||!Number.isFinite(ms))return;
    acc+=Math.min(10,Math.max(0,ms/1000));
    while(acc>=1/120&&running){acc-=1/120;step();}
    last=0;updateScore();paint();
  }
  function wakeLesson(){
    if(running&&s.school)clock.start();
  }
  function loop(now){
    if(!host.isConnected){destroy();return;}
    readGamepad();
    if(review){review.tickAt(now);return;}
    if(!running){syncControllerClock();return;}
    if(music)options.audio.score(s);
    if(cursor&&controls.aim&&controls.aim!==gamepadAim)controls.aim=point(cursor);
    acc+=Math.min(.08,last?(now-last)/1000:0);last=now;
    const stepped=acc>=1/120;
    while(acc>=1/120&&running){acc-=1/120;step();}

    paint();if(now-scoreStamp>180){updateScore();scoreStamp=now;}
    // An idle shot cue needs no world simulation or GPU frames. Pads
    // must still be sampled because the browser has no button events.
    if(s.school&&gamepadIndex===null&&stepped&&s.school.stage!=='fired'&&s.school.stage!=='stroke'){
      last=acc=0;clock.stop();
    }
  }
  function launch(){if(!running)return;options.audio.unlock();if(launchPinball(s)){events();updateScore();}}
  function click(e){
    const button=e.target.closest('button');if(!button||!host.contains(button))return;
    if(port){
      if(overlay.contains(button)){port.act(button);return;}
      if(button.dataset.mode||button.hasAttribute('data-restart'))closeStation();
      else if(!button.dataset.view&&!button.hasAttribute('data-optics')&&!button.hasAttribute('data-soundtrack')&&!button.hasAttribute('data-fullscreen'))return;
    }
    if(button.hasAttribute('data-school')){lesson(Math.max(0,school.record.first()));return;}
    if(s.school){
      if(button.hasAttribute('data-exit-school')){graduate();return;}
      if(button.hasAttribute('data-replay-lesson')){lesson(s.school.index);return;}
      if(button.hasAttribute('data-next-lesson')){nextLesson();return;}
      if(button.dataset.drill!=null){lesson(+button.dataset.drill);return;}
      if(button.hasAttribute('data-nudge'))return;
    }
    if(button.hasAttribute('data-station')){openStation();return;}
    if(button.hasAttribute('data-again')&&report){flyAgain();return;}
    if(button===startWave){fightNow();return;}
    if(button.hasAttribute('data-finish-film')){openReview();return;}
    if(button.hasAttribute('data-reel-close')){closeReview();return;}
    if(button.hasAttribute('data-duel')){showDuel();return;}
    if(s.deck?.duel){
      if(button.hasAttribute('data-duel-exit')){exitDuel();return;}
      if(button.hasAttribute('data-foil-award')&&foundry&&medals){
        exitDuel();foundry.kit.upgrade(medals);foundry.kit.change(3,foundry.kit.look.closed);openLocker();return;
      }
      if(button.dataset.duelArea!=null){showDuel(+button.dataset.duelArea);return;}
      if(button.hasAttribute('data-duel-retry')){showDuel(s.fleet.index);startDuel();return;}
      if(button.hasAttribute('data-duel-go')){startDuel();return;}
      if(button.dataset.technique!=null){duelTip(+button.dataset.technique);return;}
    }
    if(button.hasAttribute('data-rally')&&s.fleet){selectScoreShip();return;}
    if(button.hasAttribute('data-score-back')){fresh();showMode();overlay.querySelector('[data-rally]')?.focus({preventScroll:true});return;}
    if(button.dataset.scoreShip!=null){startScoreRun(Number(button.dataset.scoreShip));return;}
    if(button.hasAttribute('data-fit-suit')){openLocker();return;}
    if(s.locker){
      if(button.hasAttribute('data-fit-finish')){closeLocker();return;}
      const kit=foundry.kit;
      if(button.hasAttribute('data-fit-closeup'))s.locker.close=!s.locker.close;
      else if(button.hasAttribute('data-face-toggle'))kit.change(kit.look.scheme,!kit.look.closed);
      else if(button.hasAttribute('data-flight-color'))kit.change(+button.dataset.flightColor,kit.look.closed);
      else if(button.dataset.mode||button.dataset.view)closeLocker();
      else if(!button.hasAttribute('data-optics')&&!button.hasAttribute('data-soundtrack')&&!button.hasAttribute('data-fullscreen'))return;
      if(s.locker){updateLocker();paint();}
    }
    if(button===novaButton&&s.deck){flipCamera();return;}
    if(s.deck&&running&&actions.contains(button)){
      if(button===lookButton)toggleLook();
      else if(button===waveButton)controls.tapWave=true;
      else if(button===ripButton)controls.tapRip=true;
      else if(button===sightButton){sightToggle=!sightToggle;refreshInput();updateScore();}
      else controls.tapJump=true;
      canvas.focus({preventScroll:true});return;
    }
    if(s.fleet&&!begun&&(button.hasAttribute('data-walk')||button.hasAttribute('data-raid'))){
      s.fleet.slot=button.hasAttribute('data-walk')?'fuel':'raid';
      resume();
      if(button.hasAttribute('data-raid'))startRaid(s);
      else{s.charge=.72;launch();dismount(s);}
      events();paint();return;
    }
    if(button.hasAttribute('data-soundtrack')){
      music=!music;syncMusic();
      gameSaves.setItem('inta.arcade.music',music?'on':'off');
      if(music&&!settings.sound){
        host.closest('.inta-arcade')?.querySelector('[data-arcade-sound][aria-pressed=false]')?.click();
      }
      if(running)canvas.focus({preventScroll:true});return;
    }
    if(button.hasAttribute('data-optics')&&foundry){
      const on=foundry.lights(!foundry.cinematic);
      gameSaves.setItem('inta.arcade.optics',on?'on':'off');
      syncView();paint();return;
    }
    if(button.dataset.view){
      view=button.dataset.view;
      gameSaves.setItem('inta.arcade.camera',view);
      syncView();initGraphics();paint();if(running)canvas.focus({preventScroll:true});return;
    }
    if(button.dataset.weapon&&s.fleet&&!begun){chooseWeapon(button.dataset.weapon);return;}
    if(button.dataset.mode&&button.dataset.mode!==mode){
      stop();sessions.set(mode,{state:s,begun});mode=button.dataset.mode;
      const saved=sessions.get(mode);if(saved){s=saved.state;begun=saved.begun;}else fresh();
      if(!begun&&s.siege?.day&&s.siege.day!==new Date().toISOString().slice(0,10))fresh();
      notice='Ready to play.';q('[data-notice]').textContent=notice;showMode();syncControllerClock();return;
    }
    if(button.hasAttribute('data-fleet-continue')){
      const saved=readFleetCheckpoint(gameSaves,button.dataset.fleetContinue||'fleet');
      if(!saved){menu();return;}
      fresh();restoreFleetCheckpoint(s,saved);boardFlight(gameSaves,s,saved);
      paintPinballDeck(deck.getContext('2d'),mode,shipFor(s.fleet));updateFleetRoute();resume();return;
    }
    if(button.dataset.fleetDeploy&&s.fleet){
      s.siege.armament=button.dataset.fleetDeploy;resume();s.charge=.96;launch();return;
    }
    if(button.hasAttribute('data-redraft')&&redraft(s)){
      options.audio.play('upgrade');draft();return;
    }
    if(button.dataset.upgrade&&chooseSiegeUpgrade(s,button.dataset.upgrade)){
      closeRefit();events();
      if(s.fleet&&!s.deck&&!s.fleet.departure)storeFleetCheckpoint(gameSaves,s);
      if(s.fleet?.departure){notice='Transfer cannon armed. Hold Fire to steer toward it.';q('[data-notice]').textContent=notice;}
      options.audio.play('upgrade');resume();return;
    }
    if(button.hasAttribute('data-start'))resume();
    else if(button.hasAttribute('data-pause'))running?pause():resume();
    else if(button.hasAttribute('data-restart')){saveHigh();fresh();if(s.fleet){stop();showMode();}else resume();}
    else if(button.hasAttribute('data-nudge')){nudgePinball(s,s.ball.x<240?1:-1);events();}
    else if(button.hasAttribute('data-launch')&&e.detail===0)launch();
    else if(button.hasAttribute('data-fullscreen'))toggleFullscreen();
  }
  function refreshInput(pad=gamepadButtons,stick=controls.aim===gamepadAim?gamepadAim:null){
    const pointerActions=[...pointerHolds.values()];
    const held=name=>pointerActions.includes(name);
    controls.leftPower=controls.rightPower=1;
    controls.left=keys.has('left')||held('left')||!!(pad&PINBALL_PAD.left);
    controls.right=keys.has('right')||held('right')||!!(pad&PINBALL_PAD.right);
    if(s.fleet?.flight?.aiming)steerLauncher(s.fleet,controls);
    controls.charge=keys.has('charge')||held('charge')||held('course')||gamepadCharge;
    controls.focus=s.phase==='playing'&&(keys.has('charge')||held('charge')||!!(pad&PINBALL_PAD.focus));
    controls.nova=keys.has('nova')||held('nova')||!!(pad&8);
    controls.fire=keys.has('fire')||held('fire')||held('aim')||!!(pad&PINBALL_PAD.fire);
    if(s.deck){
      controls.rip=keys.has('rip')||!!(pad&(1<<5));
      controls.jump=keys.has('jump');
      controls.forward=keys.has('forward');controls.backward=keys.has('backward');
      controls.turn=Number(keys.has('turnRight'))-Number(keys.has('turnLeft'));
      controls.tilt=Number(keys.has('lookUp'))-Number(keys.has('lookDown'));
      controls.sight=view!=='flat'&&(sightToggle||mouseAim||keys.has('sight')||!!(pad&(1<<6)));
      controls.manual=held('look')||mouseTrigger||(controls.sight&&controls.fire);
      controls.auto=controls.fire&&!controls.manual;
      controls.fire||=controls.manual;
    }
    if(!held('aim'))controls.aim=stick;
    wakeLesson();
  }
  function syncControllerClock(){
    if(destroyed||running)return;
    if(review?.active&&!document.hidden){clock.start();return;}
    if(gamepadIndex!==null&&settings.games!==false&&!document.hidden&&document.hasFocus()&&host.contains(document.activeElement))clock.start();
    else clock.stop();
  }
  function controllerConnection(e){
    if(e.type==='gamepadconnected'&&e.gamepad.mapping==='standard'&&gamepadIndex===null)gamepadIndex=e.gamepad.index;
    if(e.type==='gamepaddisconnected'&&e.gamepad.index===gamepadIndex){controls.stickX=controls.stickZ=controls.tilt=0;gamepadIndex=null;gamepadButtons=padConsumed=0;gamepadCharge=false;refreshInput(0,null);}
    q('[data-gamepad-guide]').hidden=gamepadIndex===null;
    wakeLesson();
    syncControllerClock();
  }
  function readGamepad(){
    if(gamepadIndex===null||!host.contains(document.activeElement))return;
    let pad;
    try{pad=navigator.getGamepads()?.[gamepadIndex];}catch{return;}
    if(!pad?.connected)return;
    const raw=pad.buttons.reduce((mask,button,index)=>mask|(button.pressed?1<<index:0),0);
    // Selecting Start or Resume must never spend the pilot's dash. Only
    // allow a button used by a menu to reach play after physical release.
    padConsumed&=raw;
    const buttons=raw&~padConsumed;
    const pressed=buttons&~gamepadButtons;
    gamepadButtons=buttons;
    if(device!=='pad'&&(pressed||pad.axes.some(x=>Math.abs(x)>.22)))inputFrom('pad');
    if(!running){
      if(pressed&8&&cabinet.dataset.duelScreen==='bridge'){
        padConsumed|=raw;gamepadButtons=0;lesson(Math.max(0,school.record.first()));return;
      }
      if(review&&!overlay.hidden)review.pad(pad,performance.now());
      if(!pressed||overlay.hidden)return;
      const left=pressed&(1<<14),right=pressed&(1<<15);
      const delta=Number(!!right)-Number(!!left);
      const bumper=Number(!!(pressed&32))-Number(!!(pressed&16));
      if(review){
        if(pressed&2){closeReview();return;}
        if(pressed&8){review.toggle();return;}
        if(pressed&PINBALL_PAD.start){review.play();return;}
        if(pressed&4){review.changeRate();return;}
        if(delta||bumper){review.seek(review.status().frame+delta+12*bumper);return;}
      }else{
        if(refit&&pressed&8&&q('[data-redraft]')){q('[data-redraft]').click();return;}
        if(pressed&2){
          const back=q('[data-port-exit],[data-duel-exit],[data-fit-finish],[data-score-back]');
          if(back){back.click();return;}
        }
        if(bumper){
          if(port){port.selectWing(s.station.wing+bumper);return;}
          if(report){report.next(bumper);return;}
          if(s.bridge){cycleWeapon(bumper);return;}
          const rotate=q('.inta-danger-spin input,[data-fit-angle]');
          if(rotate){
            rotate.value=String(((+rotate.value+bumper*15+540)%360)-180);
            rotate.dispatchEvent(new Event('input'));return;
          }
        }
      }
      const choices=[...overlay.querySelectorAll('button:enabled')].filter(b=>!b.hidden&&b.getClientRects().length);
      if(!choices.length)return;
      const focus=choices.indexOf(document.activeElement);
      if(delta||pressed&(PINBALL_PAD.up|PINBALL_PAD.down)){
        const direction=delta||(pressed&PINBALL_PAD.up?-1:1);
        const origin=focus<0&&direction<0?0:focus;
        choices[(origin+direction+choices.length)%choices.length].focus({preventScroll:true});
      }
      if(pressed&(PINBALL_PAD.action|PINBALL_PAD.start)){
        padConsumed|=raw;
        gamepadButtons=0;
        (choices.find(button=>button===document.activeElement)||choices[0]).click();
      }
      return;
    }
    if(pressed&PINBALL_PAD.start){pause();return;}
    if(s.school){
      if(pressed&(1|2|8|1<<14|1<<15)){
        padConsumed|=raw;gamepadButtons=0;
        if(pressed&2)graduate();
        else if(pressed&8)lesson(s.school.index);
        else if(pressed&(1<<14))lesson((s.school.index+lessons.length-1)%lessons.length);
        else nextLesson();
        return;
      }
    }
    if(!startWave.hidden&&(pressed&PINBALL_PAD.up)){fightNow();return;}
    if(s.deck){
      if(pressed&8)flipCamera();
      refreshInput(buttons,null);
      const axis=i=>Math.abs(pad.axes[i]||0)>.17?pad.axes[i]:0;
      if(!pads.size||![...pads.values()].some(p=>p.kind==='walk')){
        controls.stickX=axis(0);controls.stickZ=-axis(1);
      }
      controls.turn+=axis(2);controls.tilt-=axis(3);
      controls.charge=!!(buttons&PINBALL_PAD.action)||keys.has('charge')||[...pointerHolds.values()].includes('charge');
      controls.jump||=!!(buttons&2);
      controls.nova=keys.has('nova')||!!(buttons&(1<<4));
      controls.left=keys.has('left');controls.right=keys.has('right');
      if(buttons&(1<<7)){controls.auto=false;controls.manual=true;controls.fire=true;}
      return;
    }
    if(pressed&16)pressBat('left');
    if(pressed&32)pressBat('right');
    if(!s.school&&pressed&PINBALL_PAD.nudge){nudgePinball(s,s.ball.x<240?1:-1);events();}
    if((pressed&PINBALL_PAD.action)&&(s.phase==='ready'||s.fleet?.flight?.aiming))gamepadCharge=true;
    if(gamepadCharge&&!(buttons&PINBALL_PAD.action)){gamepadCharge=false;launch();}
    const x=pad.axes[2]||0,y=pad.axes[3]||0;
    gamepadAim.x=s.ball.x+x*180;gamepadAim.y=s.ball.y+y*180;
    refreshInput(buttons,x*x+y*y>.09?gamepadAim:null);
    for(let i=0;i<=1;i++){
      const side=i?'right':'left',trigger=pad.buttons[6+i];
      if(!Number.isFinite(trigger?.value)||buttons&(16<<i)||padConsumed&(64<<i)||
          keys.has(side)||pointerHolds.size&&[...pointerHolds.values()].includes(side))continue;
      const power=clamp((trigger.value-.06)/.90,0,1);
      controls[side+'Power']=power;
      controls[side]=power>0;
    }
    if(pressed&PINBALL_PAD.fire)queueVolley(controls.aim&&{...controls.aim});
  }
  function syncFullscreen(){
    cabinet.classList.toggle('inta-pinball-expanded',expanded);
    q('[data-fullscreen]').textContent=expanded||document.fullscreenElement===cabinet?'Exit fullscreen':'Fullscreen';
  }
  async function toggleFullscreen(){
    if(expanded){expanded=false;syncFullscreen();return;}
    if(document.fullscreenElement===cabinet){await document.exitFullscreen().catch(()=>{});return;}
    try{if(cabinet.requestFullscreen){await cabinet.requestFullscreen();return;}}catch{/* Try the viewport layout. */}
    if(!destroyed){expanded=true;syncFullscreen();}
  }
  const keyActions={arrowleft:'left',a:'left',arrowright:'right',d:'right',' ':'charge',x:'fire',c:'nova',p:'pause',shift:'nudge'};
  function key(e){
    if(e.type==='keydown'&&!e.repeat&&host.contains(document.activeElement))inputFrom('keys');
    if(refit&&host.contains(document.activeElement)){
      if(e.type!=='keydown'||e.repeat)return;
      const cards=overlay.querySelectorAll('[data-upgrade]');
      if(e.key.toLowerCase()==='r'&&q('[data-redraft]')){
        e.preventDefault();q('[data-redraft]').click();
      }else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
        e.preventDefault();
        const index=[...cards].indexOf(document.activeElement);
        const sign=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1;
        cards[(index+sign+cards.length)%cards.length].focus({preventScroll:true});
      }else if(e.key.toLowerCase()==='f'){e.preventDefault();toggleFullscreen();}
      return;
    }
    if(port&&host.contains(document.activeElement)){
      if(e.type==='keydown'&&e.key.toLowerCase()==='f'&&!e.repeat){e.preventDefault();toggleFullscreen();return;}
      port.key(e);return;
    }
    if(review&&host.contains(document.activeElement)){
      if(review.key(e)){e.preventDefault();return;}
      if(e.type!=='keydown'||e.repeat)return;
      if(e.key==='Escape'){e.preventDefault();closeReview();}
      else if(e.key.toLowerCase()==='v'){e.preventDefault();review.toggle();}
      else if(e.key.toLowerCase()==='f'){e.preventDefault();toggleFullscreen();}
      else if(e.key.toLowerCase()==='p'){e.preventDefault();review.play();}
      return;
    }
    if(s.school&&running&&e.type==='keydown'&&!e.repeat&&host.contains(document.activeElement)){
      const k=e.key.toLowerCase();
      if(k==='escape'&&!expanded&&document.fullscreenElement!==cabinet){e.preventDefault();graduate();return;}
      if(k==='r'){e.preventDefault();lesson(s.school.index);return;}
      if(k==='enter'&&e.target===canvas){e.preventDefault();nextLesson();return;}
    }
    if(s.bridge&&host.contains(document.activeElement)&&e.type==='keydown'&&!e.repeat){
      if(e.key.toLowerCase()==='t'&&cabinet.dataset.duelScreen==='bridge'){
        e.preventDefault();lesson(Math.max(0,school.record.first()));return;
      }
      if(['ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault();cycleWeapon(e.key==='ArrowLeft'?-1:1);return;
      }
      if(e.key.toLowerCase()==='f'){e.preventDefault();toggleFullscreen();return;}
    }
    if(report&&host.contains(document.activeElement)&&e.type==='keydown'&&!e.repeat){
      if(['ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault();report.next(e.key==='ArrowLeft'?-1:1);return;
      }
      if(e.key.toLowerCase()==='f'){e.preventDefault();toggleFullscreen();return;}
      if(e.key==='Escape'&&!expanded){e.preventDefault();q('[data-score-back]').click();return;}
    }
    if(s.deck?.duel&&!running&&host.contains(document.activeElement)&&e.type==='keydown'&&e.key==='Escape'&&!expanded){
      e.preventDefault();exitDuel();return;
    }
    if(s.locker&&host.contains(document.activeElement)){
      if(e.type==='keydown'&&e.key==='Escape'){e.preventDefault();closeLocker();}
      return;
    }
    if(e.type==='keydown'&&e.key==='Escape'&&expanded){expanded=false;syncFullscreen();return;}
    if(!host.contains(document.activeElement))return;
    const focused=e.target.dataset||{};
    const symbol=e.key.toLowerCase();
    if(symbol==='enter'&&e.type==='keydown'&&!e.repeat&&e.target===canvas&&!startWave.hidden){e.preventDefault();fightNow();return;}
    if(symbol==='f'&&e.type==='keydown'&&!e.repeat&&e.target===canvas){e.preventDefault();toggleFullscreen();return;}
    if(s.deck&&symbol==='v'&&e.type==='keydown'&&!e.repeat){e.preventDefault();flipCamera();return;}
    if(s.deck&&symbol==='l'&&e.type==='keydown'&&!e.repeat&&e.target===canvas&&canvas.requestPointerLock){e.preventDefault();toggleLook();return;}
    const walk=s.deck&&({r:'rip',shift:'jump',j:'jump',z:'sight',i:'lookUp',k:'lookDown',w:'forward',arrowup:'forward',s:'backward',arrowdown:'backward',q:'turnLeft',e:'turnRight',arrowleft:'turnLeft',arrowright:'turnRight'}[symbol]);
    const steer=s.siege&&!s.deck&&e.target===canvas&&({i:'north',j:'west',k:'south',l:'east'}[symbol]);
    const action=walk||steer||(e.key===' '&&focused.hold?focused.hold:keyActions[symbol]);
    if(!action||e.target.matches('input,select,textarea')||(e.target.matches('button')&&!focused.hold&&!e.target.hasAttribute('data-launch')&&action!=='pause'))return;
    if(action==='fire'&&!s.siege||s.school&&action==='nudge')return;
    e.preventDefault();
    if(e.type==='keydown'){
      if(action==='pause'&&!e.repeat){running?pause():resume();return;}
      if(!running)return;
      if(!e.repeat)pressBat(action);
      if(action==='fire'&&!s.deck&&!e.repeat)queueVolley(keyAim(keys,s.ball));
      if(s.deck&&!e.repeat){
        if(action==='charge')controls.tapDash=true;
        if(action==='jump')controls.tapJump=true;
        if(action==='rip')controls.tapRip=true;
        if(action==='nova')controls.tapWave=true;
      }
      if(action==='nudge'&&!e.repeat){nudgePinball(s,s.ball.x<240?1:-1);events();}
      keys.add(action);
    }else{
      const wasHeld=keys.delete(action);
      if(wasHeld&&action==='charge'&&s.phase==='ready')launch();
    }
    refreshInput();
  }
  function point(e){
    const bounds=canvas.getBoundingClientRect();
    const scale=Math.min(bounds.width/canvas.width,bounds.height/canvas.height);
    const left=bounds.left+(bounds.width-canvas.width*scale)/2;
    const top=bounds.top+(bounds.height-canvas.height*scale)/2;
    if(foundry&&!lost&&view!=='flat'){
      const {x,y}=foundry.aimPoint((e.clientX-bounds.left)/bounds.width,(e.clientY-bounds.top)/bounds.height);
      // Clamping axes independently rotates the shot near an edge. Keep
      // the ray direction when aiming into space outside the deck.
      if(s.phase==='playing'&&Number.isFinite(x)&&Number.isFinite(y))return {x,y};
      return isLong(s)?{x:clamp(x,-86,532),y:clamp(y,bowEdge,660)}:{x:clamp(x,27,453),y:clamp(y,27,660)};
    }
    const [zoom,x,y]=mapOffset(s);
    return{x:x+((e.clientX-left)/scale-240)/zoom,y:y+((e.clientY-top)/scale-340)/zoom};
  }
  function laneAt(e){
    const rect=canvas.getBoundingClientRect();
    const u=(e.clientX-rect.left)/rect.width;
    return u<.35?-1:u>.65?1:0;
  }
  function pointer(e){
    if(e.type==='pointerdown')inputFrom(e.pointerType==='touch'?'touch':'keys');
    if(refit)return;
    if(port){port.pointer(e);return;}
    if(e.pointerType==='mouse'&&e.type==='pointermove'&&!s.deck&&s.siege&&running){
      hover=e.target===canvas?{clientX:e.clientX,clientY:e.clientY}:null;
      wakeLesson();
    }
    if(s.locker){
      if(e.type==='pointerdown'&&overlay.contains(e.target)&&!e.target.closest('button,label,input')){
        drag={id:e.pointerId,x:e.clientX};
        overlay.setPointerCapture?.(e.pointerId);
      }else if(drag?.id===e.pointerId){
        if(e.type==='pointermove'){
          const turn=s.locker.angle+(drag.x-e.clientX)*.013;
          s.locker.angle=Math.atan2(Math.sin(turn),Math.cos(turn));drag.x=e.clientX;
          updateLocker();paint();
        }else drag=null;
      }
      return;
    }
    if(e.type==='pointermove'){
      const origin=pads.get(e.pointerId);
      if(origin&&s.deck){
        const dx=e.clientX-origin.x,dy=e.clientY-origin.y;
        if(origin.kind==='look'||origin.kind==='mouseLook'){
          if(!locked)aimDelta(dx*1.36,dy*1.36);
          origin.x=e.clientX;origin.y=e.clientY;
        }else{
          controls.stickX=clamp(dx/38,-1,1);controls.stickZ=clamp(-dy/38,-1,1);
        }
        return;
      }
      if(pointerHolds.get(e.pointerId)==='course'){controls.course=laneAt(e);return;}
      if(pointerHolds.get(e.pointerId)==='aim'){cursor={clientX:e.clientX,clientY:e.clientY};controls.aim=point(e);}
      return;
    }
    if(e.type==='pointerdown'){
      if(!running||e.button!==0)return;
      const button=e.target.closest('[data-hold],[data-launch]');
      if(s.deck&&e.target===canvas){
        const rect=canvas.getBoundingClientRect();
        const kind=e.pointerType==='mouse'?'mouseLook':e.pointerType==='touch'&&e.clientX<rect.left+rect.width/2?'walk':'look';
        if(kind==='look')controls.tapFire=true;
        pads.set(e.pointerId,{x:e.clientX,y:e.clientY,kind});
        pointerHolds.set(e.pointerId,kind);if(!locked)canvas.setPointerCapture(e.pointerId);
        canvas.focus({preventScroll:true});refreshInput();return;
      }
      if(s.deck&&button===novaButton)return;
      const aim=e.target===canvas?point(e):null;
      const plunger=aim&&s.phase==='ready'&&aim.x>shooter.railX&&aim.y>shooter.y-35;
      const action=aim&&s.fleet?.flight?'course':plunger?'charge':aim&&s.siege&&s.phase==='playing'?'aim':button?.disabled?null:button?.dataset.hold||(button?'charge':null);
      if(!action)return;
      pressBat(action);
      pointerHolds.set(e.pointerId,action);
      e.target.setPointerCapture?.(e.pointerId);
      if(button)button.dataset.held='true';
      if(s.deck&&action==='charge')controls.tapDash=true;
      if(action==='course')controls.course=laneAt(e);
      if(action==='aim'){
        cursor={clientX:e.clientX,clientY:e.clientY};
        controls.aim=aim;canvas.focus({preventScroll:true});
        queueVolley(aim);
      }
      if(action==='fire')queueVolley();
      options.audio.unlock();
    }else{
      const action=pointerHolds.get(e.pointerId);
      if(!action)return;
      if(e.type==='pointercancel'&&(action==='aim'||action==='fire'))queued=null;
      if(action==='mouseLook'&&e.type==='pointercancel')mouseAim=mouseTrigger=controls.tapFire=false;
      if(action==='walk')controls.stickX=controls.stickZ=0;
      pads.delete(e.pointerId);
      pointerHolds.delete(e.pointerId);if(action==='aim')cursor=null;if(action==='course')controls.course=null;
      e.target.closest('[data-hold],[data-launch]')?.removeAttribute('data-held');
      if(!s.deck&&action==='charge'&&e.type==='pointerup')launch();
    }
    refreshInput();
  }
  function visibility(){if(document.hidden){if(running||review)pause('Paused while you are away.');else if(s.deck?.duel?.result&&host.getClientRects().length)options.audio.stop();}syncControllerClock();}
  function blur(){pause('Paused when the window lost focus.');syncControllerClock();}
  function focusOutside(e){
    if(!host.contains(e.target)){
      clearControls();gamepadButtons=0;
      if(running&&e.target.closest('dialog,[role="dialog"]'))pause('Your service request comes first. Resume when you are ready.');
    }
    syncControllerClock();
  }
  const subscriptions=new AbortController();
  const opts={signal:subscriptions.signal};
  canvas.addEventListener('contextmenu',e=>{if(s.deck&&running)e.preventDefault();},opts);
  canvas.addEventListener('pointerleave',()=>{hover=null;wakeLesson();},opts);
  canvas.addEventListener('mousedown',chord,opts);document.addEventListener('mouseup',chord,opts);
  host.addEventListener('click',click,opts);
  for(const type of ['pointerdown','pointerup','pointermove','pointercancel','lostpointercapture'])host.addEventListener(type,pointer,opts);
  for(const type of ['keydown','keyup'])document.addEventListener(type,key,opts);
  document.addEventListener('visibilitychange',visibility,opts);document.addEventListener('focusin',focusOutside,opts);window.addEventListener('blur',blur,opts);
  document.addEventListener('fullscreenchange',syncFullscreen,opts);
  document.addEventListener('pointerlockchange',lookChange,opts);
  document.addEventListener('pointerlockerror',lockError,opts);
  document.addEventListener('mousemove',mouseLook,opts);
  window.addEventListener('gamepadconnected',controllerConnection,opts);
  window.addEventListener('gamepaddisconnected',controllerConnection,opts);
  window.addEventListener('focus',syncControllerClock,opts);
  try{for(const pad of navigator.getGamepads?.()||[])if(pad?.connected&&pad.mapping==='standard')controllerConnection({type:'gamepadconnected',gamepad:pad});}catch{/* Gamepad permission can be unavailable. */}
  const observer=new ResizeObserver(()=>{if((!running||s.school)&&screen.clientWidth)paint();});
  observer.observe(screen);
  function destroy(){if(destroyed)return;stop();clock.destroy();destroyed=true;subscriptions.abort();observer.disconnect();physics?.destroy();foundry?.destroy();}
  loadArt(['vpe-flipper','vpe-pop-bumper']);
  fresh();showMode();syncView();initGraphics();
  return{destroy,pause(){if(expanded){expanded=false;syncFullscreen();}pause();},refreshCharacter:paint,advance,inspect:()=>({
    school:s.school&&{...s.school,ticking:clock.running},refit:s.refit?.items,station:port?.inspect(),fit:s.fit,pull:!!s.pull,banked:s.log?.posted,review:review?.status(),locker:s.locker&&{...s.locker,...foundry.kit.look,status:foundry.kit.status},coords:s.deck?'metres (+x right, +y up, -z forward)':isLong(s)?'Starship x -86 to 532, y -1774 to 652, +y down':'480 × 680 • origin upper left • +x right • +y down',spine:s.spine,view:cabinet.dataset.view,engine:cabinet.dataset.engine,render:foundry?.stats(),orbit:s.orbit,orbitMask:s.orbitMask,flux:s.siege?.flux,focus:s.focus,slowed:s.slowed,echoes:s.echoes.length,left:s.left,right:s.right,phase:s.phase,running,ball:{...s.ball},ballNumber:s.ballNumber,inShooter:s.inShooter,score:s.score,
    result:s.result,mode,tour:s.tour,multiplier:s.multiplier,charge:s.charge,chargeHits:s.chargeHits,overdrive:s.t<s.overdriveUntil,
    device,deck:s.deck&&{room:roomFor(s.deck).name,x:s.deck.x,y:s.deck.y,z:s.deck.z,yaw:s.deck.yaw,pitch:s.deck.pitch,
      time:s.deck.t,grab:s.deck.grab,finisher:s.deck.execution?.type,technique:s.deck.execution?.route,execution:s.deck.execution?.progress,finishes:s.deck.finishes,reclaimed:s.deck.reclaimed,
      view:s.deck.camera,duel:s.deck.duel,overdrive:s.deck.overdrive-s.deck.t,bonus:s.deck.bonus,breakers:s.deck.breakers.length,drones:s.deck.drones.length,cells:s.deck.cells,hp:s.deck.shield,weapon:s.deck.weapon,
      gear:s.deck.gear,barrier:s.deck.barrier,pod:s.deck.pod,charge:s.deck.charge,shots:s.deck.shots,zoom:s.deck.zoom,critical:s.deck.critical,parries:s.deck.parries,kills:s.deck.kills,dash:s.deck.dash,grounded:s.deck.grounded,locked,
      targets:s.deck.drones.map(({i,type,x,z,h,hp,aim,stun,swoop,lost,angle,fold,fray,parried,ward,links})=>({i,type,x,z,h,hp,alert:!!aim,stun:stun>s.deck.t,diving:!!swoop,lost,...(type==='danger'?{angle,fold,fray,parried,ward,links}:{})})),incoming:s.deck.orbs.length},
    fleet:s.fleet&&{captured:s.fleet.captured,support:[supportRank(s,0),supportRank(s,1)],fuel:s.fleet.fuel,forwardOnly:s.fleet.forwardOnly,ship:shipFor(s.fleet).name,index:s.fleet.index,departure:s.fleet.departure,gate:shipFor(s.fleet).gate,flight:s.fleet.flight?.time,aiming:s.fleet.flight?.aiming,course:s.fleet.flight?.lane,power:s.fleet.flight?.power,drift:s.fleet.flight?.drift,rings:s.fleet.flight?.rings,visit:s.fleet.visit,armament:s.siege.armament},
    siege:s.siege&&{stage:s.siege.stage,wave:s.siege.wave,day:s.siege.day,endless:s.siege.endless,hull:s.siege.hull,kills:s.siege.kills,shots:s.siege.shots,
      rounds:s.siege.rounds,capacity:capacity(s.siege),reloads:s.siege.reloads||0,overload:s.siege.overload,kick:s.siege.kick,
      failure:s.siege.failure,cores:s.siege.cores?.map(({hp,max})=>({hp,max})),latched:s.siege.enemies.filter(e=>e.latched).map(e=>e.target),
      commander:s.siege.enemies.find(e=>e.parts),enemies:s.siege.enemies.length,bolts:s.siege.bolts.length,choices:[...s.siege.choices],upgrades:{...s.siege.upgrades}}}),
    setSettings(value){settings=value;if(!settings.motion){s.trail=[];review?.halt();}if(settings.games===false)pause();paint();}};
}

let enginePromise;
async function sharedEngines(base) {
  if(!enginePromise)enginePromise=(async()=>{await import(new URL('threat-catalog.js',base));await Promise.all([import(new URL('cyber-survivors.js',base)),import(new URL('card-game.js',base))]);if(!window.INTASurvivors||!window.INTACardGame)throw Error('Game engines did not initialize.');return{survivors:window.INTASurvivors,cards:window.INTACardGame,threats:window.INTAThreats};})().catch(e=>{enginePromise=null;throw e;});
  return enginePromise;
}

function mountSurvivors(host,{engine,threats,settings:initialSettings,audio,record,character,react=()=>{}}) {
  let settings=initialSettings,state=null,last=0,acc=0,running=false,destroyed=false,keys=new Set(),target=null,hudStamp=0,avatarAction='idle';
  let waypoint=null,atlasResume=false,pulseEffect,world,preview,layout,fallbackFullscreen=false,physics,makePhysics;
  import('./survivors-physics.mjs').then(module=>{
    if(destroyed)return;
    makePhysics=module.createCargoPhysics;
    if(state)physics=makePhysics(state,engine.arena(state));
  }).catch(()=>{});
  const views={endpoint:'Quarantine Deck',network:'Relay Station',ai:'Model Vault'};
  const toolIcons={suricata:'suricata.png',yara:'yara-x.png',backup:'restic.png'};
  host.innerHTML=`<section class="inta-survivors" aria-labelledby="inta-survivors-title">
    <div class="inta-arcade-intro"><div><span class="inta-arcade-kicker">INTA / CONTAINMENT DIVISION</span><h3 id="inta-survivors-title">Cyber Survivors<span>.</span></h3><p>Explore 35 districts. Bring relays online to recover integrity and earn telemetry. Launch cargo into incoming threats with your pulse.</p></div><div class="inta-arcade-record"><span>BEST CONTAINMENT</span><strong data-best>${record.survivors}</strong><small>Threats contained</small></div></div>
    <div class="inta-survivors-setup"><label>Specialist<select data-role>${Object.entries(engine.roles).map(([key,r])=>`<option value="${key}">${esc(r.name)}</option>`).join('')}</select></label><label>Environment<select data-stage>${Object.entries(engine.stages).map(([key,s])=>`<option value="${key}">${esc(s.name)}</option>`).join('')}</select></label><label>Session<select data-duration><option value="120">2 minutes</option><option value="300">5 minutes</option><option value="900">15 minutes</option><option value="0">Endless</option></select></label><button type="button" class="inta-arcade-primary" data-start>Start run</button></div>
    <div class="inta-survivors-hud"><div><span>INTEGRITY</span><strong data-health>—</strong></div><div><span>ELAPSED</span><strong data-time>0:00</strong></div><div><span>LEVEL</span><strong data-level>1</strong></div><div><span>CONTAINED</span><strong data-kills>0</strong></div></div>
    <div class="inta-survivors-screen">
      <canvas class="inta-survivors-input" width="960" height="540" tabindex="0" aria-label="Cyber Survivors arena. WASD or arrow keys move. Drag on the arena on touch screens. E releases a defensive pulse. P or Space pauses."></canvas>
      <div class="inta-game-overlay" data-overlay><span class="inta-arcade-kicker">CONTAINMENT PROTOCOL</span><h4 data-zone-title>Quarantine Deck</h4><p>Move with WASD, arrow keys, or drag. Press E for a defensive pulse.<br>Collect telemetry to unlock stronger defenses.</p><button type="button" data-start class="inta-arcade-primary">Launch mission</button></div>
      <div class="inta-relay-atlas" role="dialog" aria-label="Station atlas" hidden></div><div class="inta-survivors-dock"><button type="button" data-atlas disabled>Map · M</button><button type="button" data-pause disabled>Pause</button><button type="button" data-pulse disabled>Pulse · E</button><button type="button" data-survivors-full aria-label="Enter fullscreen" aria-pressed="false">Fullscreen</button></div>
    </div>
    <div class="inta-survivors-build" data-build>Choose your specialist and environment to begin.</div><p class="inta-game-status" role="status" data-status>All damage and timing are game balance. No changes are made to your computer.</p>
    <details class="inta-arcade-casebook"><summary>Field notes &amp; documented threats</summary><div data-archive><p>Contain threats to unlock their real defensive responses.</p></div></details>
    <p class="inta-arcade-fine"><a href="https://kenney.nl/assets/space-kit" target="_blank" rel="noopener noreferrer">Space Kit</a> and <a href="https://opengameart.org/content/modular-space-kit" target="_blank" rel="noopener noreferrer">Modular Space Kit</a> models by Kenney · Original threat drone designs</p>
  </section>`;
  const q=selector=>host.querySelector(selector),screen=q('.inta-survivors-screen'),canvas=q('canvas'),ctx=canvas.getContext('2d'),overlay=q('[data-overlay]');
  const clock=createFrameLoop(loop);
  const colors={rush:'#ffad78',swarm:'#f0d461',shield:'#c6b0ff',burst:'#ff6f90',drain:'#51e3f0'};
  function updatePreview(){
    const stage=q('[data-stage]').value;
    preview=engine.newRun(0,'analyst',stage,120,{world:'campus'});
    const label=q('[data-zone-title]');
    if(label)label.textContent=views[stage];
    if(!state)paint();
  }
  function toolIcon(id, withName=false) {
    if(!Object.hasOwn(toolIcons,id))return '';
    const url=new URL(`./assets/cyber-survivors/${toolIcons[id]}`,import.meta.url);
    return `<img class="inta-survivors-tool-icon" src="${esc(url.href)}" alt="${id==='backup'?'Restic':''}" decoding="async">${withName&&id==='backup'?'<span>Related tool: Restic</span>':''}`;
  }
  function useFallback(){
    if(world)world.destroy();
    world=null;
    delete screen.dataset.world;
    if(!destroyed)paint();
  }
  import('./survivors-world.mjs').then(({createSurvivorsWorld})=>{
    if(destroyed)return;
    world=createSurvivorsWorld(screen,{threats,onDraw:paint,onUnavailable:useFallback});
    screen.dataset.world='3d';
    paint();
  }).catch(useFallback);
  q('[data-stage]').addEventListener('change',updatePreview);
  let buildSignature='';
  const health=q('[data-health]'),time=q('[data-time]'),level=q('[data-level]'),kills=q('[data-kills]'),activeBuild=q('[data-build]'),pauseButton=q('[data-pause]'),pulseButton=q('[data-pulse]');
  function hud(){
    if(!state)return;
    health.textContent=`${Math.ceil(state.hp)} / ${state.max}`;
    time.textContent=`${Math.floor(state.t/60)}:${String(Math.floor(state.t%60)).padStart(2,'0')}`;
    level.textContent=state.level;
    kills.textContent=state.kills;
    const signature=JSON.stringify(state.build);
    if(signature!==buildSignature){
      activeBuild.innerHTML=Object.entries(state.build).map(([id,r])=>`<span>${toolIcon(id)}${esc(engine.weapons[id].name)} <b>${r}</b></span>`).join('');
      buildSignature=signature;
    }
    pauseButton.textContent=running?'Pause':'Resume';
    pauseButton.disabled=state.phase!=='running';
    q('[data-atlas]').disabled=state.phase!=='running';
    pulseButton.disabled=!running||state.pulseCooldown>0;
    pulseButton.textContent=state.pulseCooldown>0?`Pulse · ${Math.ceil(state.pulseCooldown)}s`:'Pulse · E';
  }
  function map(view,width,height){
    const w=width<460?86:129,h=w*layout.height/layout.width,left=width-w-13,top=13;
    const mx=x=>left+x/layout.width*w,my=y=>top+y/layout.height*h;
    ctx.fillStyle='#081525e6';
    ctx.fillRect(left-4,top-4,w+8,h+8);
    ctx.strokeStyle='#7897aa';
    ctx.lineWidth=1;
    ctx.strokeRect(left,top,w,h);
    ctx.fillStyle='#8098af';
    layout.districts.forEach((r,i)=>{ctx.fillStyle=view.visited.includes(i)?'#66ffbb':'#687c96';ctx.fillRect(mx(r.x)-1,my(r.y)-1,3,3);});
    ctx.fillStyle='#efb77e';
    for(const crate of view.crates)ctx.fillRect(mx(crate.x)-1,my(crate.y)-1,2,2);
    ctx.fillStyle='#ee778a';
    for(const e of view.enemies)ctx.fillRect(mx(e.x)-1,my(e.y)-1,2,2);
    circle(ctx,mx(view.x),my(view.y),3,'#b0fffc');
  }
  function paint(){
    if(!ctx||!preview)return;
    const view=state||preview;
    layout=engine.arena(view);
    const is3d=Boolean(world);
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(!width||!height)return;
    const pixelRatio=Math.min(devicePixelRatio||1,2);
    const rasterWidth=Math.round(width*pixelRatio),rasterHeight=Math.round(height*pixelRatio);
    if(canvas.width!==rasterWidth||canvas.height!==rasterHeight){
      canvas.width=rasterWidth;
      canvas.height=rasterHeight;
    }
    ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
    ctx.clearRect(0,0,width,height);
    const fit=Math.min(width/1050,height/675);
    const left=width/2-view.x*fit,top=height/2-view.y*fit;
    const project=(x,y,h=0)=>is3d?world.project(x,y,layout,h):{x:left+x*fit,y:top+y*fit-h*10};
    if(is3d)world.render(view,layout,{running,preview:!state,motion:settings.motion!==false,pulse:pulseEffect,pulseRange:engine.PULSE_RANGE});
    else {
      const ground=ctx.createRadialGradient(width*.53,height*.42,0,width*.53,height*.42,width*.72);
      ground.addColorStop(0,'#254a5c');
      ground.addColorStop(1,'#0c152b');
      ctx.fillStyle=ground;
      ctx.fillRect(0,0,width,height);
      ctx.lineWidth=1;
      for(let i=0;i<=23;i++){const x=left+i*layout.width*fit/23;path(ctx,[[x,top],[x,height-top]],'#45788a55');}
      for(let i=0;i<=15;i++){const y=top+i*layout.height*fit/15;path(ctx,[[left,y],[width-left,y]],'#45788a55');}
      ctx.strokeStyle='#72acc3';
      ctx.strokeRect(left+.5,top+.5,width-2*left-1,height-2*top-1);
      for(const [kind,x,y,radius] of layout.props){const p=project(x,y);circle(ctx,p.x,p.y,radius*fit,'#426177','#94bac9',1.5);text(ctx,kind.toUpperCase(),p.x,p.y+4,9,'#f0f5ff');}
      for(const crate of view.crates){const p=project(crate.x,crate.y);ctx.save();ctx.translate(p.x,p.y);ctx.rotate(settings.motion===false?0:crate.spin);ctx.fillStyle='#c98753';ctx.fillRect(-18*fit,-18*fit,36*fit,36*fit);ctx.restore();}
      for(const drop of view.drops){const d=project(drop.x,drop.y);circle(ctx,d.x,d.y,2.8,'#9cfafa');}
      if(pulseEffect&&view.t-pulseEffect.t<.55){
        const p=project(pulseEffect.x,pulseEffect.y),fade=1-(view.t-pulseEffect.t)/.55;
        ctx.save();ctx.globalAlpha=fade;
        circle(ctx,p.x,p.y,engine.PULSE_RANGE*fit*(settings.motion===false?1:1-fade*.85),null,'#a0fbec',3);
        ctx.restore();
      }
    }
    if(!state)return;
    const ship=project(view.x,view.y,.78);
    const packetColors={yara:'#75e9ff',suricata:'#ffaf72',backup:'#89ffc6',filter:'#ffcc74',input:'#d8a7ff',access:'#92c1ff',rate:'#ff90aa',patch:'#a9fa8a'};
    if(!is3d)for(const shot of view.packets){
      const p=project(shot.x,shot.y,.72),tint=packetColors[shot.weapon];
      circle(ctx,p.x,p.y,8,tint+'44');
      circle(ctx,p.x,p.y,4,tint);
      circle(ctx,p.x,p.y,1.8,'#fff');
    }
    for(const flash of view.impacts){
      const p=project(flash.x,flash.y,.65);
      ctx.save();ctx.globalAlpha=Math.min(1,flash.life*5);
      circle(ctx,p.x,p.y,settings.motion===false?6:5+(1-flash.life/.23)*13,null,packetColors[flash.weapon],2);
      ctx.restore();
    }
    text(ctx,layout.districts[view.district].name.toUpperCase(),14,23,12,'#f5fbff','left');
    text(ctx,view.visited.length+' / 35 RELAYS',14,40,10,'#9ae9e6','left');
    if(waypoint!==null){
      const mark=layout.districts[waypoint],dx=mark.x-view.x,dy=mark.y-view.y;
      if(Math.hypot(dx,dy)<100)waypoint=null;
      else text(ctx,mark.name+' '+['E','SE','S','SW','W','NW','N','NE'][(Math.round(Math.atan2(dy,dx)/(Math.PI/4))+8)%8],14,57,11,'#f7d38b','left');
    }
    for(const e of view.enemies){
      const threat=threats[e.id],color=colors[threat.style],p=project(e.x,e.y,e.boss ? .87 : .62);
      if(!is3d) {
        circle(ctx,p.x,p.y,(e.boss?23:14)*fit,'#182335',color,2);
        if(e.shield)circle(ctx,p.x,p.y,17*fit,null,'#ded9f6',1.5);
      }
      if(e.boss&&p.x>0&&p.x<width&&p.y>20&&p.y<height) {
        text(ctx,threat.name,p.x,p.y-22,12,'#f6f4fd');
        ctx.fillStyle='#263041';ctx.fillRect(p.x-35,p.y+17,70,4);
        ctx.fillStyle=color;ctx.fillRect(p.x-35,p.y+17,70*Math.max(0,e.hp/e.max),4);
      }
      if(e.boss&&e.attack>0){
        const middle=project(e.x,e.y),edge=project(e.x+105,e.y),north=project(e.x,e.y+105);
        ctx.beginPath();ctx.ellipse(middle.x,middle.y,Math.max(1,Math.abs(edge.x-middle.x)),Math.max(1,Math.abs(north.y-middle.y)),0,0,TAU);
        ctx.strokeStyle='#ff745c';ctx.lineWidth=2;ctx.stroke();
      }
    }
    if(view.hitCd||!is3d)circle(ctx,ship.x,ship.y,18, is3d?null:'#43678d',view.hitCd?'#ffb28b':'#8be0e6',2);
    character?.draw(ctx,ship.x,ship.y-6,is3d?39:36,view.t*1000,avatarAction,settings.motion!==false);
    if(target){const p=project(target.x,target.y);circle(ctx,p.x,p.y,9,null,'#a0d3ea',1.5);}
    if(is3d)map(view,width,height);
    const barWidth=Math.min(300,width*.45),barTop=height-26;
    text(ctx,`TELEMETRY ${view.xp} / ${engine.need(view)}`,14,barTop-5,10,'#c1dce9','left');
    ctx.fillStyle='#263449';ctx.fillRect(14,barTop,barWidth,4);
    ctx.fillStyle='#8ae8e3';ctx.fillRect(14,barTop,barWidth*clamp(view.xp/engine.need(view),0,1),4);
  }
  function archive(){if(!state)return;q('[data-archive]').innerHTML=state.archive.length?state.archive.map(id=>{const t=threats[id];return `<article><span>${esc(t.type)}</span><h4>${esc(t.name)}</h4><p>${esc(t.impact)}</p><p><strong>Response:</strong> ${esc(t.defense)}</p><a href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">Read the ${esc(t.source)} reference</a></article>`;}).join(''):'<p>Contain threats to unlock their real defensive responses.</p>';}
  function save(){if(state&&state.kills>record.survivors){record.survivors=state.kills;writeRecord(record);q('[data-best]').textContent=record.survivors;}}
  function stop(){running=false;clock.stop();last=0;acc=0;keys.clear();target=null;save();hud();paint();audio.stop();}
  function pause(reason='You can return to your game whenever you are ready.'){if(!running)return;stop();overlay.hidden=false;overlay.innerHTML=`<span class="inta-arcade-kicker">YOUR PROGRESS IS HERE</span><h4>Paused.</h4><p>${esc(reason)}</p><button type="button" data-resume class="inta-arcade-primary">Resume run</button>`;}
  function resume(){if(!state||state.phase!=='running')return;running=true;overlay.hidden=true;audio.unlock();hud();canvas.focus({preventScroll:true});clock.start();}
  function start(){stop();waypoint=null;q('.inta-relay-atlas').hidden=true;state=engine.newRun(Date.now()>>>0,q('[data-role]').value,q('[data-stage]').value,Number(q('[data-duration]').value),{world:'campus'});physics?.destroy();physics=makePhysics?.(state,engine.arena(state));pulseEffect=null;avatarAction='idle';react('start');archive();q('[data-status]').textContent='Move to avoid threats. Your security stack attacks automatically.';resume();}
  function changedPhase(){if(state.phase==='upgrade'){react('level',{level:state.level});stop();audio.unlock();audio.play('upgrade');overlay.hidden=false;overlay.innerHTML=`<span class="inta-arcade-kicker">LEVEL ${state.level}</span><h4>Build your defense.</h4><p>Choose one upgrade to continue.</p><div class="inta-upgrade-options">${state.choices.map(id=>`<button type="button" data-upgrade="${id}">${toolIcon(id,true)}<strong>${esc(id==='repair'?'Restore backup':engine.weapons[id].name)}</strong><span>${esc(id==='repair'?'Restore 30 integrity.':engine.weapons[id].info)}</span></button>`).join('')}</div>`;q('[data-upgrade]')?.focus({preventScroll:true});}else if(['victory','defeat'].includes(state.phase)){react(state.phase,{level:state.level,score:state.kills,bosses:state.bossKills});stop();archive();overlay.hidden=false;overlay.innerHTML=`<span class="inta-arcade-kicker">${state.phase==='victory'?'ENVIRONMENT SECURED':'RUN COMPLETE'}</span><h4>${state.kills} threats<br>contained.</h4><p>${state.bossKills} bosses · Level ${state.level}<br>Your field notes are available below.</p><button type="button" data-start class="inta-arcade-primary">Play again</button>`;q('[data-status]').textContent=state.phase==='victory'?'Run won. Read your field notes to connect the game with real defensive actions.':'Run complete. A different specialist or upgrade can change your approach.';}}
  function loop(now){if(!running||destroyed)return;if(!host.isConnected){destroy();return;}acc+=Math.min(.08,last?(now-last)/1000:0);last=now;let dx=Number(keys.has('arrowright')||keys.has('d'))-Number(keys.has('arrowleft')||keys.has('a')),dy=Number(keys.has('arrowdown')||keys.has('s'))-Number(keys.has('arrowup')||keys.has('w'));if(target&&!dx&&!dy){dx=target.x-state.x;dy=target.y-state.y;if(Math.hypot(dx,dy)<10)dx=dy=0;}avatarAction=Math.abs(dx)>Math.abs(dy)?(dx<0?'left':'right'):dy?(dy<0?'up':'down'):'idle';while(acc>=1/60&&running){engine.step(state,1/60,dx,dy,physics);acc-=1/60;if(state.phase!=='running')changedPhase();}if(now-hudStamp>200){hud();hudStamp=now;if(state.notice&&q('[data-status]').textContent!==state.notice)q('[data-status]').textContent=state.notice;}paint();}
  function pulse() {
    if (!running || !engine.usePulse(state)) return;
    pulseEffect={x:state.x,y:state.y,t:state.t};
    audio.play('target');
    q('[data-status]').textContent='Defensive pulse deployed. It recharges in nine seconds.';
    hud();
  }
  function toggleAtlas(){
    if(state?.phase!=='running')return;
    const atlas=q('.inta-relay-atlas');
    if(!atlas.hidden){
      atlas.hidden=true;
      if(atlasResume)resume();
      else q('[data-atlas]').focus();
      return;
    }
    atlasResume=running;
    if(running)pause();
    atlas.hidden=false;
    atlas.innerHTML='<h4>Station atlas</h4><p>Choose a dark relay to plot a course. Online relays allow instant transit.</p><div class="inta-relay-grid">'+layout.districts.map((r,i)=>
      '<button type="button" data-relay="'+i+'" aria-label="'+esc(r.name)+'" data-online="'+state.visited.includes(i)+'" title="'+esc(r.name)+'">'+(i===state.district?'◆ ':state.visited.includes(i)?'● ':'')+esc(r.name)+'</button>').join('')+'</div><button type="button" data-close-atlas>Close map</button>';
    atlas.querySelector('[data-relay="'+state.district+'"]').focus();
  }
  function click(e){const b=e.target.closest('button');if(!b||!host.contains(b))return;if(b.hasAttribute('data-atlas')||b.hasAttribute('data-close-atlas'))toggleAtlas();
    else if(b.hasAttribute('data-relay')){
      const i=Number(b.dataset.relay),relay=layout.districts[i];
      if(state.visited.includes(i)){
        state.x=relay.x;state.y=relay.y;state.district=i;waypoint=null;
        physics?.destroy();physics=makePhysics?.(state,layout);
      }else waypoint=i;
      toggleAtlas();paint();
    }else if(b.hasAttribute('data-start'))start();else if(b.hasAttribute('data-resume'))resume();else if(b.hasAttribute('data-pause'))running?pause():resume();else if(b.hasAttribute('data-pulse')){pulse();canvas.focus({preventScroll:true});}else if(b.hasAttribute('data-survivors-full'))toggleFullscreen();else if(b.dataset.upgrade&&engine.upgrade(state,b.dataset.upgrade))resume();}
  function key(e){
    if(!host.contains(document.activeElement))return;
    const k=e.key.toLowerCase();
    if(e.type==='keydown'&&!e.repeat&&(k==='m'||(k==='escape'&&!q('.inta-relay-atlas').hidden))&&!e.target.matches('select,input,textarea')){e.preventDefault();toggleAtlas();return;}
    if(!q('.inta-relay-atlas').hidden||e.target.matches('select,input,textarea,button'))return;if(k==='e'&&e.type==='keydown'&&!e.repeat){e.preventDefault();pulse();return;}if(['arrowleft','arrowright','arrowup','arrowdown','w','a','s','d',' ','p'].includes(k)){e.preventDefault();if(e.type==='keydown'){if((k===' '||k==='p')&&!e.repeat){running?pause():resume();return;}keys.add(k);}else keys.delete(k);}}
  function point(e){
    const rect=canvas.getBoundingClientRect();
    const fit=Math.min(rect.width/1050,rect.height/675);
    const left=rect.left+rect.width/2-state.x*fit,top=rect.top+rect.height/2-state.y*fit;
    const hit=world?.pick(e.clientX,e.clientY,layout)||{x:(e.clientX-left)/fit,y:(e.clientY-top)/fit};
    target={x:clamp(hit.x,17,layout.width-17),y:clamp(hit.y,17,layout.height-17)};
  }
  function updateFullscreen(){
    const fullscreen=fallbackFullscreen||document.fullscreenElement===screen;
    screen.classList.toggle('inta-survivors-expanded',fallbackFullscreen);
    const button=q('[data-survivors-full]');
    button.textContent=fullscreen?'Exit fullscreen':'Fullscreen';
    button.setAttribute('aria-label',fullscreen?'Exit fullscreen':'Enter fullscreen');
    button.setAttribute('aria-pressed',String(fullscreen));
    paint();
    if(running)canvas.focus({preventScroll:true});
  }
  async function toggleFullscreen(){
    if(document.fullscreenElement===screen){await document.exitFullscreen();return;}
    if(!fallbackFullscreen&&screen.requestFullscreen){
      try{await screen.requestFullscreen();return;}catch{if(destroyed)return;}
    }
    fallbackFullscreen=!fallbackFullscreen;updateFullscreen();
  }
  function escapeFullscreen(e){
    if(e.key==='Escape'&&fallbackFullscreen){fallbackFullscreen=false;updateFullscreen();}
  }
  document.addEventListener('fullscreenchange',updateFullscreen);
  document.addEventListener('keydown',escapeFullscreen);
  function down(e){if(!running)return;canvas.setPointerCapture?.(e.pointerId);canvas.focus({preventScroll:true});point(e);}
  function move(e){if(target)point(e);}
  function up(){target=null;}
  function hidden(){if(document.hidden)pause('Paused while the tab is in the background.');}
  function blur(){pause('Paused when the window lost focus.');}
  function focusOutside(e){if(running&&!host.contains(e.target)&&e.target.closest('dialog,[role="dialog"]'))pause('Your service request comes first.');}
  host.addEventListener('click',click);document.addEventListener('keydown',key);document.addEventListener('keyup',key);document.addEventListener('visibilitychange',hidden);document.addEventListener('focusin',focusOutside);window.addEventListener('blur',blur);canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);
  function destroy(){if(destroyed)return;stop();clock.destroy();destroyed=true;physics?.destroy();world?.destroy();world=null;document.removeEventListener('fullscreenchange',updateFullscreen);document.removeEventListener('keydown',escapeFullscreen);if(document.fullscreenElement===screen)document.exitFullscreen().catch(()=>{});host.removeEventListener('click',click);document.removeEventListener('keydown',key);document.removeEventListener('keyup',key);document.removeEventListener('visibilitychange',hidden);document.removeEventListener('focusin',focusOutside);window.removeEventListener('blur',blur);canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointercancel',up);}
  updatePreview();return{destroy,pause,refreshCharacter:paint,inspect:()=>state&&({phase:state.phase,running,x:state.x,y:state.y,
    health:state.hp,level:state.level,kills:state.kills,pulseCooldown:state.pulseCooldown||0,world:world?.stats()||null,physics:physics?"Rapier 2D":"portable",packets:state.packets.length,impacts:state.impacts.length,district:state.district,visited:state.visited.length,stage:state.stage,crates:state.crates.map(({x,y})=>({x,y}))}),setSettings(value){settings=value;if(settings.games===false)pause();paint();}};
}

/** Mount a dormant arcade. Games start only after an explicit play action.
 * settings: {sound, motion, games, character}; characterCatalog defaults to the
 * existing mascot catalog. onCompanionEvent carries meaningful game moments. */
export function mountArcade(container,{onExit=()=>{},onCompanionEvent=()=>{},settings={},characterCatalog=null,characterBase=new URL('./assets/mascots/',import.meta.url),engineBase=new URL('./game-engines/',import.meta.url),initialGame='pinball'}={}) {
  if(!container)throw Error('An arcade container is required.');
  let active=null,current='pinball',destroyed=false,catalog=[],requestedCharacter='',portraitAction='idle';
  let prefs={sound:false,motion:!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,games:true,character:'clippy',...settings};
  const panes=new Map(),audio=audioSystem(),record=readRecord();audio.set(prefs.sound);
  container.innerHTML=`<section class="inta-arcade" aria-label="INTA after-hours arcade"><header class="inta-arcade-header"><div><span class="inta-arcade-kicker">INTA AFTER HOURS</span><h2>A little play, while you stay.</h2></div><button type="button" data-arcade-exit title="Leave the arcade and return to the INTA customer website.">Back to INTA</button></header><div class="inta-arcade-bar"><div class="inta-arcade-tabs" role="tablist" aria-label="Choose a game"><button type="button" role="tab" aria-selected="true" data-game="pinball" id="inta-game-pinball" aria-controls="inta-game-panel">Packet Pinball</button><button type="button" role="tab" aria-selected="false" tabindex="-1" data-game="survivors" id="inta-game-survivors" aria-controls="inta-game-panel">Cyber Survivors<span>REAL-TIME ACTION</span></button><button type="button" role="tab" aria-selected="false" tabindex="-1" data-game="cards" id="inta-game-cards" aria-controls="inta-game-panel">Packet Duel<span>STRATEGY CARDS</span></button></div><button class="inta-arcade-sound" type="button" data-arcade-sound aria-pressed="${!!prefs.sound}" title="Optional synthesized game sounds. Off by default.">${prefs.sound?'Sound on':'Sound off'}</button></div><div class="inta-arcade-companion"><canvas width="88" height="88" data-character-preview aria-hidden="true"></canvas><label>Play with a familiar friend<select data-arcade-character aria-label="Choose your playable character and game companion" title="The selected character is your Survivors avatar and your companion in Pinball and Packet Duel."><option value="clippy">Clippy</option></select></label><div class="inta-arcade-companion-words"><p data-character-cue role="status">Your companion joins every game. In Survivors, you play as the character you choose.</p><small data-character-status>Loading the character catalog…</small><button type="button" data-character-retry hidden>Retry character</button></div></div><div class="inta-arcade-panel" id="inta-game-panel" role="tabpanel" aria-labelledby="inta-game-pinball"></div></section>`;
  const q=selector=>container.querySelector(selector),panel=q('.inta-arcade-panel'),select=q('[data-arcade-character]');
  const character=createArcadeCharacter({assetBase:characterBase,onChange({status}){
    if(destroyed)return;
    q('[data-character-status]').textContent=status==='ready'?'Original character artwork. Your choice follows you between games.':'Character art could not load. The game remains playable; try again.';
    q('[data-character-retry]').hidden=status==='ready';paintPortrait();
    for(const pane of panes.values())pane.controller?.refreshCharacter?.();
  }});
  function paintPortrait(){const canvas=q('[data-character-preview]'),ctx=canvas?.getContext('2d');if(!ctx)return;ctx.clearRect(0,0,88,88);character.draw(ctx,44,66,72,650,portraitAction,prefs.motion!==false);}
  function react(game,type,details={}){
    const event=arcadeCompanionEvent(game,type,prefs.character,details);if(!event||destroyed)return;
    portraitAction=type==='victory'||type==='circuit'||type==='overdrive'?'celebrate':type==='defeat'||type==='ball-lost'?'recover':type==='start'?'start':'think';
    q('[data-character-cue]').textContent=`${catalog.find(item=>item.id===prefs.character)?.name||'Your companion'}: ${event.text}`;paintPortrait();
    try{onCompanionEvent(event);}catch(error){console.warn('INTA game companion:',error.message);}
  }
  async function selectCharacter(id,{notify=false,retry=false}={}){
    if(destroyed||!catalog.length)return;
    const selected=catalog.find(item=>item.id===String(id).toLowerCase())||catalog.find(item=>item.id==='clippy')||catalog[0];
    prefs={...prefs,character:selected.id};select.value=selected.id;
    if(!retry&&requestedCharacter===selected.id)return;
    requestedCharacter=selected.id;portraitAction='idle';
    q('[data-character-status]').textContent=`Loading ${selected.name}…`;q('[data-character-retry]').hidden=true;
    if(notify)container.dispatchEvent(new CustomEvent('inta:arcade-settings',{bubbles:true,detail:{character:selected.id}}));
    await character.select(selected.id);
  }
  const catalogReady=characterCatalog?Promise.resolve(characterCatalog):import(new URL('./mascot.js',import.meta.url)).then(module=>module.CHARACTERS);
  catalogReady.then(items=>{
    if(destroyed)return;catalog=items.filter(item=>/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id)&&typeof item.name==='string');
    character.setCatalog(catalog);select.innerHTML=catalog.map(item=>`<option value="${item.id}">${esc(item.name)}</option>`).join('');
    selectCharacter(prefs.character);
  }).catch(()=>{if(!destroyed)q('[data-character-status]').textContent='The character catalog could not load. Games are still available.';});
  const oldInspect=window.render_game_to_text,oldAdvance=window.advanceTime;
  const inspect=window.render_game_to_text = () => JSON.stringify({game:current,...active?.inspect?.()});
  const advance=window.advanceTime=ms=>active?.advance?.(ms);
  function restoreHooks(){
    if(window.render_game_to_text===inspect)window.render_game_to_text=oldInspect;
    if(window.advanceTime===advance)window.advanceTime=oldAdvance;
  }
  function sync(){container.querySelectorAll('.inta-arcade-tabs [data-game]').forEach(b=>{const chosen=b.dataset.game===current;b.setAttribute('aria-selected',String(chosen));b.tabIndex=chosen?0:-1;});panel.setAttribute('aria-labelledby',`inta-game-${current}`);q('[data-arcade-sound]').setAttribute('aria-pressed',String(!!prefs.sound));q('[data-arcade-sound]').textContent=prefs.sound?'Sound on':'Sound off';container.dataset.motion=String(prefs.motion!==false);}
  async function selectGame(name){
    if(!['pinball','survivors','cards'].includes(name)||destroyed)return;
    active?.pause();active=null;audio.stop();current=name;sync();
    for(const [key,pane] of panes){pane.host.hidden=key!==name;pane.host.inert=key!==name;}
    const cached=panes.get(name);if(cached){active=cached.controller;return;}
    const gameHost=document.createElement('div');gameHost.dataset.arcadeGame=name;panel.append(gameHost);
    const pane={host:gameHost,controller:null};panes.set(name,pane);
    function attach(controller){pane.controller=controller;if(current===name)active=controller;else controller.pause?.();}
    if(name==='pinball'){attach(mountPinball(gameHost,{settings:prefs,audio,record,character,react:(type,details)=>react('pinball',type,details)}));return;}
    gameHost.innerHTML='<div class="inta-arcade-loading" role="status">Opening the game…</div>';
    try{
      const engines=await sharedEngines(engineBase);if(destroyed||panes.get(name)!==pane)return;
      if(name==='survivors'){attach(mountSurvivors(gameHost,{engine:engines.survivors,threats:engines.threats,settings:prefs,audio,record,character,react:(type,details)=>react('survivors',type,details)}));return;}
      let style=document.querySelector('link[data-inta-card-style]');
      if(!style){style=document.createElement('link');style.rel='stylesheet';style.href=new URL('card-game.css',engineBase);style.dataset.intaCardStyle='true';document.head.append(style);}
      const response=await fetch(new URL('card-tools.json',engineBase));if(!response.ok)throw Error(`Card catalog unavailable (${response.status}).`);
      const data=await response.json();if(destroyed||panes.get(name)!==pane)return;
      engines.cards.mount(gameHost,data);
      function rewriteLinks(){for(const link of gameHost.querySelectorAll('a[href]')){const destination=cardDestination(link.getAttribute('href'),data.tools);if(destination){link.href=destination;link.target='_blank';link.rel='noopener noreferrer';}}}
      rewriteLinks();let resultNode=null;
      // The canonical card engine renders synchronously. Inspect the resulting
      // game state once after that action, with no observer or polling loop.
      const route=e=>{
        rewriteLinks();const button=e.target.closest('button[data-move]');if(!button||button.disabled)return;
        const move=button.dataset.move;
        if(['play','deal','pass','target','power'].includes(move)){audio.unlock();audio.play('hit');}
        const result=gameHost.querySelector('.inta-duel-final');
        if(result&&result!==resultNode){resultNode=result;const draw=result.querySelector('h2')?.textContent==='Draw';react('cards',draw?'draw':result.dataset.win==='true'?'victory':'defeat');}
        else if(['deal','start','retry'].includes(move)){resultNode=null;react('cards','start');}
        else if(move==='pass')react('cards','turn');
      };
      gameHost.addEventListener('click',route);attach({destroy(){gameHost.removeEventListener('click',route);},pause(){},setSettings(){}});
    }catch(error){
      if(destroyed||panes.get(name)!==pane)return;
      gameHost.innerHTML=`<div class="inta-arcade-loading" role="alert"><h3>The game could not load.</h3><p>Check your connection, then try again. Pinball is already available.</p><button type="button" data-retry-game="${name}">Try again</button><button type="button" data-game="pinball">Play Pinball</button></div>`;
      console.warn('INTA arcade:',error.message);
    }
  }
  function click(e){const button=e.target.closest('button');if(!button||!container.contains(button))return;if(button.dataset.game)selectGame(button.dataset.game);else if(button.dataset.retryGame){const stale=panes.get(button.dataset.retryGame);stale?.controller?.destroy();stale?.host.remove();panes.delete(button.dataset.retryGame);selectGame(button.dataset.retryGame);}else if(button.hasAttribute('data-character-retry'))selectCharacter(prefs.character,{retry:true});else if(button.hasAttribute('data-arcade-exit')){active?.pause();onExit();}else if(button.hasAttribute('data-arcade-sound')){prefs={...prefs,sound:!prefs.sound};audio.set(prefs.sound);audio.unlock();audio.play('target');sync();container.dispatchEvent(new CustomEvent('inta:arcade-settings',{bubbles:true,detail:{sound:prefs.sound}}));}}
  function change(e){if(e.target===select)selectCharacter(select.value,{notify:true});}
  function tabKeys(e){if(e.target.getAttribute('role')!=='tab')return;const tabs=[...container.querySelectorAll('.inta-arcade-tabs [role="tab"]')],index=tabs.indexOf(e.target);let next;if(e.key==='ArrowRight')next=(index+1)%tabs.length;else if(e.key==='ArrowLeft')next=(index+tabs.length-1)%tabs.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=tabs.length-1;else return;e.preventDefault();tabs[next].focus();selectGame(tabs[next].dataset.game);}
  container.addEventListener('click',click);container.addEventListener('change',change);container.addEventListener('keydown',tabKeys);selectGame(initialGame);
  return{selectGame,pause(){active?.pause();audio.stop();},setSettings(value){prefs={...prefs,...value};audio.set(prefs.sound);for(const pane of panes.values())pane.controller?.setSettings(prefs);if(value.character!==undefined)selectCharacter(value.character);paintPortrait();sync();},destroy(){if(destroyed)return;destroyed=true;restoreHooks();for(const pane of panes.values())pane.controller?.destroy();panes.clear();active=null;character.destroy();audio.destroy();container.removeEventListener('click',click);container.removeEventListener('change',change);container.removeEventListener('keydown',tabKeys);container.replaceChildren();}};
}

import {commission,flyCommand,commandContact,crackCommand,pickPod} from './pinball-command.mjs';
import {recoilRam} from './pinball-kinetics.mjs';
import {impulse,fireImpulse} from './pinball-thrust.mjs';
import {launchNova,runTour} from './pinball-scoring.mjs';
import {bowEdge} from './pinball-meridian.mjs';
import {readyRounds,spendRound,syncCores,targetCore,boarderContact,breach} from './pinball-reactors.mjs';
import {PINBALL} from './pinball-table.mjs';
import {dismount} from './pinball-boarding.mjs';
import {shipFor,ships} from './pinball-fleet.mjs';

// Signal Siege shares Packet Pinball's table, ball and fixed-step clock.
const maxWave = 5;
const relay = {x:232,y:387};
export const armaments = {
  pulse:{name:'Pulse coil',description:'Balanced fire and recoil.',speed:680,recoil:impulse.pulse,delay:.235,damage:1,pierce:0,color:'#64f5e0'},
  lance:{name:'Ion lance',description:'Pierces one extra drone. A heavy kick rewards deliberate aim.',speed:1080,recoil:impulse.lance,delay:.45,damage:2,pierce:1,color:'#f6c580'},
  fan:{name:'Arc spreader',description:'Three wide pulses with a strong kick for close defense.',speed:590,recoil:impulse.fan,delay:.37,damage:1,pierce:0,color:'#c5a9ff'},
  bank:{name:'Prism driver',description:'Banks twice off the cabinet. Each bounce adds damage.',speed:870,recoil:impulse.bank,delay:.305,damage:1,banks:2,color:'#fa71ad'},
  chain:{name:'Storm link',description:'Arcs from the first target to its two closest neighbours.',speed:735,recoil:impulse.chain,delay:.48,damage:2,links:2,color:'#8ed4ff'},
};
const kinds = {
  scout:{hp:2,radius:14,speed:26,points:170},
  gunner:{hp:4,radius:17,speed:15,points:310},
  rammer:{hp:6,radius:21,speed:21,points:480},
  carrier:{hp:45,radius:35,speed:8,points:2400},
};

export const siegeUpgrades = Object.freeze({
  feed:{name:'Trickle charger',description:'Regenerate a round every 1.8 seconds per rank, including while the ball is airborne.'},
  magazine:{name:'Deep cells',description:'Store two more volleys on every reload.'},
  split:{name:'Forked signal',description:'Add a side shot, alternating left and right. Keeps the main shot on target.'},
  capacitor:{name:'Pulse capacitor',description:'Increases pulse damage and projectile speed.'},
  vent:{name:'Rapid cycling',description:'Shortens the cooldown between bursts.'},
  vector:{name:'Vector thruster',description:'Boosts weapon recoil for sharper course corrections.'},
  shield:{name:'Shield relay',description:'Restores 40 integrity and increases maximum integrity by 20.'},
  impact:{name:'Reinforced ball',description:'Increases damage when you ram a drone at speed.'},
  escort:{name:'Wingmate',description:'Deploy an autonomous interceptor. Further upgrades speed up its fire.'},
  siphon:{name:'Induction loop',description:'Each hit on a reactor gives four extra points of Nova charge per rank.'},
  shatter:{name:'Starburst',description:'Destroyed drones release a radial volley. Add two more shards per rank.'},
  repair:{name:'Emergency repair',description:'Restore 25 relay integrity before the next wave.'},
});

export function createSiege(seed = 18332) {
  return {seed:seed>>>0, wave:1, stage:'combat', hull:100, maxHull:100, spawned:0, nextSpawn:.6, cooldown:0, safeUntil:0,
    sequence:0, kills:0, shots:0, elapsed:0, enemies:[], bolts:[], warnings:[], choices:[], upgrades:{},
    flux:0,overload:0,novaAt:null,novaOrigin:null,arcs:[]};
}

export function createDailySiege(now = Date.now()) {
  const day = new Date(now).toISOString().slice(0,10);
  const seed = Math.imul(Math.floor(now / 86400000),0x9e3779b1) >>> 0;
  return {...createSiege(seed),day};
}

export function createEndlessSiege(seed) {
  return {...createSiege(seed),endless:true};
}

function rand(siege) {
  siege.seed = (Math.imul(siege.seed,1664525)+1013904223)>>>0;
  return siege.seed / 4294967296;
}

function drone(siege,command=false) {
  const index = siege.spawned++;
  const wave = siege.wave;
  const bossWave=command||(siege.armament?wave===6:wave%maxWave===0);
  const type = bossWave && index === 0 ? 'carrier' : wave >= 3 && index%4 === 3 ? 'rammer' :
    wave >= 2 && index%3 === 1 ? 'gunner' : 'scout';
  const stats = kinds[type];
  const bossTier=type==='carrier'?(siege.armament?2:Math.min(5,Math.floor(wave/maxWave)-1)):0;
  const hp=stats.hp+bossTier*8;
  return {id:++siege.sequence,type,x:type==='carrier'?232:75+rand(siege)*315,y:42-stats.radius,hp,maxHp:hp,bossTier,
    phase:rand(siege)*Math.PI*2, radius:stats.radius, age:0,nextFire:siege.elapsed+1.1+rand(siege)*1.8,ramAt:0,stagger:0};
}

function launchBolt(siege,x,y,angle,speed,damage,hostile=false,weapon) {
  siege.bolts.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,damage,hostile,life:!hostile&&y<0?Math.max(1.35,(760-y)/speed):1.35,
    pierce:weapon?.pierce??0,color:weapon?.color,hit:0,banks:weapon?.banks??0,links:weapon?.links??0});
}

function intersects(ax,ay,bx,by,x,y,radius) {
  const dx=bx-ax,dy=by-ay;
  const along=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy || 1)));
  return Math.hypot(x-ax-dx*along,y-ay-dy*along)<radius;
}

function damageDrone(table,enemy,damage,part) {
  const siege=table.siege;
  if (enemy.hp<=0) return;
  if(enemy.latched){
    const core=siege.cores?.[enemy.target];
    if(core){
      const q=Math.atan2(enemy.y-core.y,enemy.x-core.x);
      enemy.x+=Math.cos(q)*16;enemy.y+=Math.sin(q)*16;
    }
    enemy.latched=false;enemy.bite=0;
  }
  if(enemy.parts)damage=crackCommand(table,enemy,damage,part);
  enemy.hp-=damage;
  enemy.stagger=.11;
  if (enemy.hp>0) {
    table.events.push({type:'siege-hit',x:enemy.x,y:enemy.y});
    return;
  }
  if(enemy.clamp)table.fleet.visit.hits++;
  else siege.kills++;
  siege.flux=Math.min(100,siege.flux+14);
  if(siege.upgrades.shatter){
    const count=2+2*siege.upgrades.shatter;
    for(let j=0;j<count;j++)launchBolt(siege,enemy.x,enemy.y,j*Math.PI*2/count+enemy.phase,345,1,false,{color:'#ffb23c'});
  }
  const points=kinds[enemy.type].points*table.multiplier;
  table.score+=points;
  table.flashes.push({x:enemy.x,y:enemy.y,points,t:table.t});
  if (table.flashes.length>18) table.flashes.shift();
  table.events.push({type:'siege-kill',x:enemy.x,y:enemy.y,points});
}

function arcChain(table,target,bolt) {
  const {siege}=table;
  const hit=new Set([target]);
  for(let n=0;n<bolt.links;n++){
    let next=null,range=132;
    for(const other of siege.enemies){
      if(other.hp<=0||hit.has(other))continue;
      const d=Math.hypot(other.x-target.x,other.y-target.y);
      if(d<range){range=d;next=other;}
    }
    if(!next)break;
    hit.add(next);
    siege.arcs.push({x:target.x,y:target.y,toX:next.x,toY:next.y,until:table.t+.16});
    damageDrone(table,next,Math.max(1,bolt.damage-n));
    target=next;
  }
}

// Nova is a manually timed defence. It clears incoming rounds immediately,
// but only damages targets in range of the current ball position.
function nova(table){
  const {siege,ball}=table;
  siege.flux=0;
  launchNova(table);
  siege.novaAt=table.t;
  siege.novaOrigin={x:ball.x,y:ball.y};
  siege.bolts=siege.bolts.filter(b=>!b.hostile);
  siege.warnings.length=0;
  for(const enemy of siege.enemies){
    if(Math.hypot(enemy.x-ball.x,enemy.y-ball.y)<=198+enemy.radius)damageDrone(table,enemy,8);
  }
  table.events.push({type:'nova'});
}

function endSiege(table,victory) {
  table.siege.stage=victory ? 'victory' : 'lost';
  table.phase='over';
  table.events.push({type:victory?'siege-victory':'over'});
}

export function redraft(table){
  const g=table.siege;
  if(!table.fleet||g?.stage!=='draft'||!g.redraft||g.reissued===g.wave)return false;
  const rest=Object.keys(siegeUpgrades).filter(id=>id!=='repair'&&!g.choices.includes(id)&&
    (g.upgrades[id]||0)<(id==='split'?1:3));
  if(rest.length<3)return false;
  g.choices=Array.from({length:3},()=>rest.splice(Math.floor(rand(g)*rest.length),1)[0]);
  g.reissued=g.wave;g.redraft=false;
  return true;
}
function nextDraft(table) {
  const siege=table.siege;
  if (siege.wave===(table.fleet?6:maxWave)&&!siege.endless) {
    endSiege(table,true);
    return;
  }
  const available=Object.keys(siegeUpgrades).filter(key=>key!=='repair'&&
    (table.fleet||!['escort','siphon','shatter','feed','magazine'].includes(key))&&(siege.upgrades[key]??0)<(key==='split'?1:3));
  siege.choices=[];
  // Every captain gets a chance to invest in hull repairs on the first
  // wave. Later drafts can consume hull for extra launches.
  if(table.fleet&&siege.wave===1&&available.includes('shield')){
    siege.choices.push(...available.splice(available.indexOf('shield'),1));
  }
  while (siege.choices.length<3 && available.length) {
    siege.choices.push(available.splice(Math.floor(rand(siege)*available.length),1)[0]);
  }
  if(siege.endless&&siege.choices.length<3)siege.choices.push('repair');
  siege.bolts.length=siege.warnings.length=0;
  siege.hull=Math.min(siege.maxHull,siege.hull+10);
  siege.stage='draft';
  siege.redraft=!!(table.fleet&&table.tour?.paid&&available.length>=3);
  table.events.push({type:'siege-wave',wave:siege.wave});
}

export function chooseSiegeUpgrade(table,key) {
  const siege=table.siege;
  if (siege?.stage!=='draft' || !siege.choices.includes(key)) return false;
  if(key==='repair')siege.hull=Math.min(siege.maxHull,siege.hull+25);
  else siege.upgrades[key]=(siege.upgrades[key]??0)+1;
  if (key==='shield') {
    siege.maxHull+=20;
    siege.hull=Math.min(siege.maxHull,siege.hull+40);
  }
  siege.redraft=false;
  siege.wave++;
  if(table.fleet?.captured?.some(w=>w&&[2,4].includes(siege.wave-w)))table.events.push({type:'formation-upgrade'});
  siege.spawned=0;
  siege.nextSpawn=siege.elapsed+1.6;
  siege.stage='combat';
  siege.choices=[];
  if(table.fleet&&siege.wave===2*(table.fleet.index+1)+1&&table.fleet.index<ships.length-1){
    table.fleet.departure=true;
    siege.stage='departing';
  }
  if(table.fleet&&(siege.wave===2||siege.wave===6)&&!(table.fleet.fuel&(1<<table.fleet.index)))dismount(table);
  table.ballSaveUsed=false;
  table.saveUntil=table.t+8;
  return true;
}

// Captures persist through jumps. Surviving two waves in formation upgrades
// the ally. Its arrival side and colour match the ship seen in orbit.
export function supportRank(table,i){
  const wave=table.fleet?.captured?.[i];
  return wave?1+Math.min(2,(table.fit?.rank||0)+Math.floor(Math.max(0,table.siege.wave-wave)/2)):0;
}
function support(table,time,relay){
  const g=table.siege,repair=supportRank(table,0),raid=supportRank(table,1);
  const aster=table.fleet.routes?.[0]===2,ember=table.fleet.routes?.[1]===3;
  if(g.aid&&g.aid.until<=time)g.aid=null;
  if(aster&&repair&&time>=(g.repairAt??0)&&g.flux<100){
    g.flux=Math.min(100,g.flux+10+10*repair);
    g.repairAt=time+7-repair;
    g.aid={until:time+1.1,...relay,aster:true};
    table.events.push({type:'aster-pulse'});
  }else if(!aster&&repair&&time>=(g.repairAt??0)&&g.hull<g.maxHull){
    g.hull=Math.min(g.maxHull,g.hull+4*repair);
    if(repair===3)g.flux=Math.min(100,g.flux+30);
    g.repairAt=time+10-repair;
    g.aid={until:time+1.1,...relay};
    table.events.push({type:'repair-pulse'});
  }
  if(raid&&ember){
    const tender=g.ember??={nextShot:0};
    tender.x=223+148*Math.sin(time*1.8);tender.y=206+68*Math.cos(time*2.5);
    if(g.enemies.length&&time>=tender.nextShot){
      const e=g.enemies.reduce((a,b)=>a.hp>b.hp?a:b);
      launchBolt(g,tender.x,tender.y,Math.atan2(e.y-tender.y,e.x-tender.x),880,2+raid,false,{pierce:raid-1,color:'#ff917f'});
      tender.nextShot=time+1.12-.21*raid;
    }
  }else if(raid&&time>=(g.raidAt??0)&&g.enemies.length){
    const count=raid+1;
    for(let n=0;n<count;n++){
      const target=g.enemies[n%g.enemies.length],y=88+n*93;
      const x=raid>=2&&n%2?31:448;
      launchBolt(g,x,y,Math.atan2(target.y-y,target.x-x),870,2+raid,false,{color:'#ffcd68',pierce:raid-1,links:raid===3?2:0});
    }
    g.raidAt=time+6-raid*.83;g.salvo=time;
    table.events.push({type:'cover-fire'});
  }
}
function rescueTarget(ship,visit,ball){
  // Aim through the gap between the slings before seeking the next pad.
  // Pulling directly toward the pad from underneath a sling traps the ball.
  const pad=ship.beacons?.[visit.hits]??ship.bumpers[visit.hits%ship.bumpers.length];
  if(ball.y<=366)return pad;
  const bend=Math.min(1,(ball.y-366)/107);
  return {x:pad.x+(223-pad.x)*bend,y:pad.y+(347-pad.y)*bend};
}
export function stepSiege(table,dt,input) {
  const siege=table.siege;
  const sortie=siege.stage==='sortie',departing=siege.stage==='departing';
  if ((!departing&&!sortie&&siege.stage!=='combat') || table.phase!=='playing') return;
  const ship=shipFor(table.fleet);
  if(siege.hull<=0){siege.failure='cores';siege.hull=0;endSiege(table,false);return;}
  const targetRelay=ship?.relay??relay;
  const {ball}=table;
  const cores=syncCores(table,ship);
  readyRounds(siege,dt);
  const time=siege.elapsed+=dt;
  const scoring=runTour(table,dt);
  if(siege.arcs.length)siege.arcs=siege.arcs.filter(a=>a.until>table.t);
  // Solace's rescue coils pull only while firing in the active playfield.
  // Counter gravity and damp transverse drift. The ball still has to make
  // real bumper contacts before the tender will follow the player home.
  const course=sortie&&table.fleet.visit.id%2===0;
  if(course&&!table.inShooter&&!table.orbit&&input.fire&&!input.aim&&table.t>=table.tiltUntil){
    const target=rescueTarget(ship,table.fleet.visit,ball);
    siege.guidance={x:target.x,y:target.y,until:table.t+.18};
    const x=target.x-ball.x,y=target.y-ball.y;
    const range=Math.hypot(x,y)||1;
    const pull=Math.min(1,315/range);
    const accel=310*pull+Math.max(0,ball.y-380),loss=Math.exp(-dt*(.44+.87*pull));
    ball.vx=ball.vx*loss+dt*accel*x/range;
    ball.vy=ball.vy*loss+dt*(accel*y/range-PINBALL.gravity*.66);
  }
  if(input.nova&&!siege.heldNova&&siege.flux>=100&&!departing&&!table.inShooter&&table.t>=table.tiltUntil)nova(table);
  siege.heldNova=!!input.nova;
  const total=Math.min(18,4+siege.wave*2);
  if (!scoring&&!departing&&!sortie&&time>=siege.nextSpawn && siege.spawned<total) {
    const count=table.fleet?Math.min(total-siege.spawned,3+table.fleet.index):1;
    for(let i=0;i<count;i++){
      const command=!!table.fleet&&siege.wave%2===0&&siege.spawned===0;
      const enemy=drone(siege,command);
      if(command)commission(table,enemy);
      if(table.fleet&&enemy.type!=='carrier'){
        const offset=(i+.5)/count;
        enemy.x=54+offset*342;
        enemy.y=49+Math.abs(offset-.5)*64;
        if(table.fleet.index===1&&siege.spawned%2===0){enemy.x=i%2?61:389;enemy.y=136+18*i;}
        if(table.fleet.index===2&&i>2){enemy.y=301;enemy.x=i%2?55:390;}
      }
      siege.enemies.push(enemy);
    }
    const interval=siege.wave%maxWave===0?1.7:Math.max(.72,1.75-siege.wave*.19);
    siege.nextSpawn=time+interval*(table.fleet?count*.85:1);
  }
  if(!scoring&&siege.stage==='combat'&&table.fleet?.captured)support(table,time,targetRelay);
  // Repairs and formation abilities change the shared reserve.
  if(cores&&siege.coreBudget!==siege.hull)syncCores(table,ship);
  const wing=siege.upgrades.escort;
  if(wing&&!departing){
    const drone=siege.escort??={nextShot:0};
    drone.x=targetRelay.x+Math.cos(time*1.7)*55;
    drone.y=targetRelay.y+Math.sin(time*1.7)*36;
    const threat=siege.enemies.find(e=>e.hp>0);
    if(threat&&time>=drone.nextShot){
      launchBolt(siege,drone.x,drone.y,Math.atan2(threat.y-drone.y,threat.x-drone.x),830,1,false,{color:'#99ff99'});
      drone.nextShot=time+.76/wing;
    }
  }else siege.escort=null;
  if (input.fire && time>=siege.cooldown && !table.inShooter && table.t>=table.tiltUntil) {
    let aim=input.aim;
    if(!aim&&course){
      const target=rescueTarget(ship,table.fleet.visit,ball);
      aim={x:ball.x*2-target.x+.15*ball.vx,y:ball.y*2-target.y+.15*ball.vy};
    }
    // With no target, assist aims into the climb even on a Pull build.
    const sign=table.pull?-1:1;
    if(!aim&&scoring)aim={x:ball.x+sign*Math.max(-92,Math.min(92,(ball.x-223)*.56)),y:ball.y+sign*182};
    if(!aim&&departing)aim={x:2*ball.x-ship.gate.x,y:2*ball.y-ship.gate.y};
    if(!aim){
      let nearest=Infinity;
      for(const enemy of siege.enemies){
        const distance=((enemy.x-ball.x)**2+(enemy.y-ball.y)**2)*(enemy.latched?.24:1);
        if(enemy.hp>0&&distance<nearest){nearest=distance;aim=enemy.parts?pickPod(enemy,ball):enemy;}
      }
    }
    const drive=departing||course;
    if(!aim&&table.fleet)aim={x:ball.x,y:ball.y+sign*100};
    if(aim&&(drive||spendRound(table))){
      const angle=Math.atan2(aim.y-ball.y,aim.x-ball.x);
      // Spend one charge per offensive burst. Navigation recoil, tender
      // contracts and stray shots at an empty table preserve the reward.
      const solar=siege.overload>0&&!departing&&!sortie&&siege.enemies.some(e=>e.hp>0);
      if(solar)siege.overload--;
      const flash=!drive&&siege.flashUntil>table.t;
      if(flash)siege.flashUntil=0;
      const boost=(siege.upgrades.capacitor??0)+(table.t<table.spine?.heatUntil?1:0)+(solar?2:0)+(flash?2:0);
      const weapon=armaments[siege.armament]??armaments.pulse;
      const prism=table.spine?.high?.phaseUntil>table.t;
      const spread=siege.armament==='fan'?(prism||siege.upgrades.split?[-.36,-.18,0,.18,.36]:[-.25,0,.25]):prism?[-.135,0,.135]:siege.upgrades.split?[0,siege.shots%2?-.21:.21]:[0];
      if(!drive)for (const offset of spread) launchBolt(siege,ball.x,ball.y,angle+offset,weapon.speed+boost*85,weapon.damage+boost,false,solar||flash?{...weapon,color:flash?'#78fff5':'#ffe375',pierce:Number(flash)+Number(solar)+(weapon.pierce||0)}:weapon);
      fireImpulse(table,angle,drive&&!input.aim,!!input.aim);
      siege.aimAt={angle,t:table.t};
      siege.cooldown=time+weapon.delay/Math.pow(1.25,siege.upgrades.vent??0);
      if(!drive)siege.shots++;
      table.events.push({type:drive?'drive-pulse':'siege-fire'});
    }
  }

  for (const enemy of siege.enemies) {
    if (enemy.hp<=0) continue;
    enemy.age+=dt;
    enemy.stagger=Math.max(0,enemy.stagger-dt);
    const carrier=enemy.type==='carrier';
    const phase=enemy.hp/enemy.maxHp;
    const core=targetCore(siege,enemy,targetRelay);
    const direction=Math.atan2(core.y-enemy.y,core.x-enemy.x);
    const speed=kinds[enemy.type].speed+Math.min(15,siege.wave)*2;
    if(enemy.parts)flyCommand(table,enemy,dt);
    else if(enemy.tower){
      const q=enemy.phase+enemy.age*(enemy.orbit>100?.55:-1.04);
      enemy.x=223+Math.cos(q)*enemy.orbit;
      enemy.y=253+Math.sin(q)*enemy.orbit*.91;
    }else if(enemy.clamp){
      enemy.x=enemy.anchorX+Math.sin(enemy.age*1.7+enemy.phase)*38;
      enemy.y=enemy.anchorY+Math.cos(enemy.age*1.7+enemy.phase)*21;
    }else{
      enemy.x+=(Math.cos(direction)*speed*.6+Math.sin(enemy.age*2+enemy.phase)*21)*dt;
      if (!carrier || enemy.y<125) enemy.y+=Math.sin(direction)*speed*dt;
    }
    if(!carrier&&!enemy.clamp&&siege.hull>0){
      boarderContact(table,enemy,core,time);
      if(enemy.hp<=0)continue;
    }
    if (!enemy.parts&&(carrier || enemy.type==='gunner') && time>enemy.nextFire && enemy.y>65) {
      const angle=Math.atan2(ball.y-enemy.y,ball.x-enemy.x);
      const fan=carrier ? (phase<.45 ? [-.43,-.22,0,.22,.43] : [-.29,0,.29]) : [0];
      for (const offset of fan) siege.warnings.push({x:enemy.x,y:enemy.y,angle:angle+offset,until:time+.5,damage:carrier?10:5});
      enemy.nextFire=time+(carrier&&phase<.45?1.65:2.75)-enemy.bossTier*.09;
    }
    for(const echo of table.echoes){
      if(time<=enemy.ramAt)continue;
      const pod=commandContact(enemy,echo.x,echo.y,echo.x,echo.y,9);
      if(!pod)continue;
      damageDrone(table,enemy,3+(siege.upgrades.impact??0),pod);
      enemy.ramAt=time+.23;
    }
    if(!table.orbit&&!table.inShooter&&time>enemy.ramAt&&enemy.hp>0){
      const pod=commandContact(enemy,ball.x,ball.y,ball.x,ball.y,9);
      if(!pod)continue;
      const dx=ball.x-pod.x,dy=ball.y-pod.y,d=Math.hypot(dx,dy);
      if(d<=.001)continue;
      enemy.ramAt=time+.23;
      const speed=Math.hypot(ball.vx,ball.vy);
      const nx=dx/d,ny=dy/d,toward=ball.vx*nx+ball.vy*ny;
      if(toward<0)recoilRam(table,speed);
      if (toward<0) { ball.vx-=1.65*toward*nx; ball.vy-=1.65*toward*ny; }
      ball.x=pod.x+nx*(pod.radius+9.2);
      ball.y=pod.y+ny*(pod.radius+9.2);
      if(speed>95)damageDrone(table,enemy,Math.ceil(speed*(1+(siege.upgrades.impact??0)*.4+(table.fit?.ram||0)*.25)/245),pod);
      if(speed>=460&&table.fit?.pair&&!(siege.pairAt>time)&&!table.echoes.length){
        siege.pairAt=time+12;
        for(const sign of [-1,1])table.echoes.push({...ball,vx:sign*342,vy:-629});
        table.events.push({type:'multiball'});
      }
    }
  }
  for (let index=siege.warnings.length-1;index>=0;index--) {
    const warning=siege.warnings[index];
    if (time<warning.until) continue;
    launchBolt(siege,warning.x,warning.y,warning.angle,warning.speed??225,warning.damage,true);
    if(warning.origin){
      const bolt=siege.bolts.at(-1);
      bolt.color=warning.tint;bolt.command=true;bolt.life=2.16;
    }
    siege.warnings.splice(index,1);
  }
  for (let index=siege.bolts.length-1;index>=0;index--) {
    const bolt=siege.bolts[index],ax=bolt.x,ay=bolt.y;
    bolt.life-=dt;
    bolt.x+=bolt.vx*dt;
    bolt.y+=bolt.vy*dt;
    if (bolt.hostile) {
      if (!table.orbit&&!table.inShooter&&intersects(ax,ay,bolt.x,bolt.y,ball.x,ball.y,12)) {
        if(siege.deflector){
          siege.deflector=false;siege.bolts.splice(index,1);
          table.events.push({type:'deflect'});continue;
        }
        ball.vx+=bolt.vx*.24;
        ball.vy+=bolt.vy*.24;
        if(time>=siege.safeUntil){
          const node=cores?.filter(r=>r.hp>0).sort((a,b)=>
            Math.hypot(a.x-ball.x,a.y-ball.y)-Math.hypot(b.x-ball.x,b.y-ball.y))[0];
          breach(table,node,bolt.damage);
          siege.safeUntil=time+.3;
        }
        bolt.life=0;
      }
    } else {
      if(bolt.banks>0&&!(table.fleet&&!table.fleet.visit&&bolt.y<32)&&(bolt.x<30||bolt.x>450||bolt.y<32||bolt.y>663)){
        if(bolt.x<30||bolt.x>450){bolt.x=bolt.x<30?60-bolt.x:900-bolt.x;bolt.vx*=-1;}
        if(bolt.y<32||bolt.y>663){bolt.y=bolt.y<32?64-bolt.y:1326-bolt.y;bolt.vy*=-1;}
        bolt.banks--;bolt.damage++;
        table.events.push({type:'bank',x:bolt.x,y:bolt.y});
      }
      let target,part;
      for(const enemy of siege.enemies){
        if(enemy.id===bolt.hit||enemy.hp<=0)continue;
        if(enemy.parts){
          part=commandContact(enemy,ax,ay,bolt.x,bolt.y);
          if(!part)continue;
        }else if(!intersects(ax,ay,bolt.x,bolt.y,enemy.x,enemy.y,enemy.radius+2))continue;
        target=enemy;break;
      }
      if(target){
        damageDrone(table,target,bolt.damage,part);
        if(bolt.links)arcChain(table,target,bolt);
        if(bolt.pierce>0){bolt.hit=target.id;bolt.pierce--;}
        else bolt.life=0;
      }
    }
    const high=table.fleet&&!table.fleet.visit&&bolt.y<32;
    if (bolt.life<=0 || bolt.x<(high?-86:28) || bolt.x>(high?532:452) || bolt.y<(high?bowEdge:30) || bolt.y>665) siege.bolts.splice(index,1);
  }
  siege.enemies=siege.enemies.filter(enemy=>enemy.hp>0);
  if (siege.hull<=0) { siege.hull=0; endSiege(table,false); }
  else if (!scoring&&!departing&&!sortie&&siege.spawned===total && siege.enemies.length===0) nextDraft(table);
}

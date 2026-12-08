// Signal Siege shares Packet Pinball's table, ball and fixed-step clock.
const maxWave = 5;
const relay = {x:232,y:387};
const kinds = {
  scout:{hp:2,radius:14,speed:26,points:170},
  gunner:{hp:4,radius:17,speed:15,points:310},
  rammer:{hp:6,radius:21,speed:21,points:480},
  carrier:{hp:45,radius:35,speed:8,points:2400},
};

export const siegeUpgrades = Object.freeze({
  split:{name:'Forked signal',description:'Fire two diverging pulses. Each carries less recoil.'},
  capacitor:{name:'Pulse capacitor',description:'Increases pulse damage and projectile speed.'},
  vent:{name:'Rapid cycling',description:'Shortens the cooldown between bursts.'},
  vector:{name:'Vector thruster',description:'Boosts weapon recoil for sharper course corrections.'},
  shield:{name:'Shield relay',description:'Restores 40 integrity and increases maximum integrity by 20.'},
  impact:{name:'Reinforced ball',description:'Increases damage when you ram a drone at speed.'},
  repair:{name:'Emergency repair',description:'Restore 25 relay integrity before the next wave.'},
});

export function createSiege(seed = 18332) {
  return {seed:seed>>>0, wave:1, stage:'combat', hull:100, maxHull:100, spawned:0, nextSpawn:.6, cooldown:0, safeUntil:0,
    sequence:0, kills:0, shots:0, elapsed:0, enemies:[], bolts:[], warnings:[], choices:[], upgrades:{}};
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

function drone(siege) {
  const index = siege.spawned++;
  const wave = siege.wave;
  const type = wave % maxWave === 0 && index === 0 ? 'carrier' : wave >= 3 && index%4 === 3 ? 'rammer' :
    wave >= 2 && index%3 === 1 ? 'gunner' : 'scout';
  const stats = kinds[type];
  const bossTier=type==='carrier'?Math.min(5,Math.floor(wave/maxWave)-1):0;
  const hp=stats.hp+bossTier*8;
  return {id:++siege.sequence,type,x:type==='carrier'?232:75+rand(siege)*315,y:42-stats.radius,hp,maxHp:hp,bossTier,
    phase:rand(siege)*Math.PI*2, radius:stats.radius, age:0,nextFire:siege.elapsed+1.1+rand(siege)*1.8,ramAt:0,stagger:0};
}

function launchBolt(siege,x,y,angle,speed,damage,hostile=false) {
  siege.bolts.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,damage,hostile,life:1.35});
}

function intersects(ax,ay,bx,by,x,y,radius) {
  const dx=bx-ax,dy=by-ay;
  const along=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy || 1)));
  return Math.hypot(x-ax-dx*along,y-ay-dy*along)<radius;
}

function damageDrone(table,enemy,damage) {
  const siege=table.siege;
  if (enemy.hp<=0) return;
  enemy.hp-=damage;
  enemy.stagger=.11;
  if (enemy.hp>0) {
    table.events.push({type:'siege-hit',x:enemy.x,y:enemy.y});
    return;
  }
  siege.kills++;
  const points=kinds[enemy.type].points*table.multiplier;
  table.score+=points;
  table.flashes.push({x:enemy.x,y:enemy.y,points,t:table.t});
  if (table.flashes.length>18) table.flashes.shift();
  table.events.push({type:'siege-kill',x:enemy.x,y:enemy.y,points});
}

function endSiege(table,victory) {
  table.siege.stage=victory ? 'victory' : 'lost';
  table.phase='over';
  table.events.push({type:victory?'siege-victory':'over'});
}

function nextDraft(table) {
  const siege=table.siege;
  if (siege.wave===maxWave&&!siege.endless) {
    endSiege(table,true);
    return;
  }
  const available=Object.keys(siegeUpgrades).filter(key=>key!=='repair'&&(siege.upgrades[key]??0)<(key==='split'?1:3));
  siege.choices=[];
  while (siege.choices.length<3 && available.length) {
    siege.choices.push(available.splice(Math.floor(rand(siege)*available.length),1)[0]);
  }
  if(siege.endless&&siege.choices.length<3)siege.choices.push('repair');
  siege.bolts.length=siege.warnings.length=0;
  siege.hull=Math.min(siege.maxHull,siege.hull+10);
  siege.stage='draft';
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
  siege.wave++;
  siege.spawned=0;
  siege.nextSpawn=siege.elapsed+1.6;
  siege.stage='combat';
  siege.choices=[];
  table.ballSaveUsed=false;
  table.saveUntil=table.t+8;
  return true;
}

export function stepSiege(table,dt,input) {
  const siege=table.siege;
  if (siege.stage!=='combat' || table.phase!=='playing') return;
  const {ball}=table;
  const time=siege.elapsed+=dt;
  const total=Math.min(18,4+siege.wave*2);
  if (time>=siege.nextSpawn && siege.spawned<total) {
    siege.enemies.push(drone(siege));
    const interval=siege.wave%maxWave===0?1.7:Math.max(.72,1.75-siege.wave*.19);
    siege.nextSpawn=time+interval;
  }
  if (input.fire && time>=siege.cooldown && !table.inShooter && table.t>=table.tiltUntil) {
    const aim=input.aim ?? siege.enemies.filter(enemy=>enemy.hp>0).reduce((target,enemy)=>!target ||
      Math.hypot(enemy.x-ball.x,enemy.y-ball.y)<Math.hypot(target.x-ball.x,target.y-ball.y)?enemy:target,null);
    if(aim){
      const angle=Math.atan2(aim.y-ball.y,aim.x-ball.x);
      const boost=siege.upgrades.capacitor??0;
      const recoil=105+35*(siege.upgrades.vector??0);
      const spread=siege.upgrades.split ? [-.14,.14] : [0];
      for (const offset of spread) launchBolt(siege,ball.x,ball.y,angle+offset,680+boost*85,1+boost);
      ball.vx-=Math.cos(angle)*recoil;
      ball.vy-=Math.sin(angle)*recoil;
      siege.cooldown=time+.235/Math.pow(1.25,siege.upgrades.vent??0);
      siege.shots++;
      table.events.push({type:'siege-fire'});
    }
  }

  for (const enemy of siege.enemies) {
    if (enemy.hp<=0) continue;
    enemy.age+=dt;
    enemy.stagger=Math.max(0,enemy.stagger-dt);
    const carrier=enemy.type==='carrier';
    const phase=enemy.hp/enemy.maxHp;
    const direction=Math.atan2(relay.y-enemy.y,relay.x-enemy.x);
    const speed=kinds[enemy.type].speed+Math.min(15,siege.wave)*2;
    enemy.x+=(Math.cos(direction)*speed*.6+Math.sin(enemy.age*2+enemy.phase)*21)*dt;
    if (!carrier || enemy.y<125) enemy.y+=Math.sin(direction)*speed*dt;
    if (!carrier && Math.hypot(enemy.x-relay.x,enemy.y-relay.y)<enemy.radius+16) {
      siege.hull-=enemy.type==='rammer'?22:12;
      enemy.hp=0;
      table.events.push({type:'siege-alarm'});
      continue;
    }
    if ((carrier || enemy.type==='gunner') && time>enemy.nextFire && enemy.y>65) {
      const angle=Math.atan2(ball.y-enemy.y,ball.x-enemy.x);
      const fan=carrier ? (phase<.45 ? [-.43,-.22,0,.22,.43] : [-.29,0,.29]) : [0];
      for (const offset of fan) siege.warnings.push({x:enemy.x,y:enemy.y,angle:angle+offset,until:time+.5,damage:carrier?10:5});
      enemy.nextFire=time+(carrier&&phase<.45?1.65:2.75)-enemy.bossTier*.09;
    }
    const dx=ball.x-enemy.x,dy=ball.y-enemy.y,d=Math.hypot(dx,dy);
    if (time>enemy.ramAt && d<enemy.radius+9 && d>.001) {
      enemy.ramAt=time+.23;
      const speed=Math.hypot(ball.vx,ball.vy);
      const nx=dx/d,ny=dy/d,toward=ball.vx*nx+ball.vy*ny;
      if (toward<0) { ball.vx-=1.65*toward*nx; ball.vy-=1.65*toward*ny; }
      ball.x=enemy.x+nx*(enemy.radius+9.2);
      ball.y=enemy.y+ny*(enemy.radius+9.2);
      if (speed>95) damageDrone(table,enemy,Math.ceil(speed*(1+(siege.upgrades.impact??0)*.4)/245));
    }
  }
  for (let index=siege.warnings.length-1;index>=0;index--) {
    const warning=siege.warnings[index];
    if (time<warning.until) continue;
    launchBolt(siege,warning.x,warning.y,warning.angle,225,warning.damage,true);
    siege.warnings.splice(index,1);
  }
  for (let index=siege.bolts.length-1;index>=0;index--) {
    const bolt=siege.bolts[index],ax=bolt.x,ay=bolt.y;
    bolt.life-=dt;
    bolt.x+=bolt.vx*dt;
    bolt.y+=bolt.vy*dt;
    if (bolt.hostile) {
      if (intersects(ax,ay,bolt.x,bolt.y,ball.x,ball.y,12)) {
        ball.vx+=bolt.vx*.24;
        ball.vy+=bolt.vy*.24;
        if(time>=siege.safeUntil){
          siege.hull-=bolt.damage;
          siege.safeUntil=time+.3;
          table.events.push({type:'siege-alarm'});
        }
        bolt.life=0;
      }
    } else {
      const target=siege.enemies.find(enemy=>enemy.hp>0&&intersects(ax,ay,bolt.x,bolt.y,enemy.x,enemy.y,enemy.radius+2));
      if (target) { damageDrone(table,target,bolt.damage); bolt.life=0; }
    }
    if (bolt.life<=0 || bolt.x<28 || bolt.x>452 || bolt.y<30 || bolt.y>665) siege.bolts.splice(index,1);
  }
  siege.enemies=siege.enemies.filter(enemy=>enemy.hp>0);
  if (siege.hull<=0) { siege.hull=0; endSiege(table,false); }
  else if (siege.spawned===total && siege.enemies.length===0) nextDraft(table);
}

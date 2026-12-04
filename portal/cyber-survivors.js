/* Cyber Survivors browser reference implementation; simulation-only. */
(function(root){const threats=typeof module==='object'&&module.exports?require('./threat-catalog.js'):root.INTAThreats;const api=(function survivors(root, threats) {
  "use strict";
  const W=960,H=540, LIMIT=220, SAVE="inta.cyber-survivors.run.v1", RECORD="inta.cyber-survivors.record.v1";
  const weapons={
    yara:{name:"YARA-X",counter:"Patch management",damage:19,interval:.48,radius:260,targets:1,info:"Pattern-matching pulse; precise damage to nearby threats."},
    suricata:{name:"Suricata",counter:"Network segmentation",damage:14,interval:.66,radius:205,targets:3,info:"Intercept several nearby network threats."},
    filter:{name:"Email filtering",counter:"Email filtering",damage:13,interval:.53,radius:180,targets:3,info:"Blocks clusters of deceptive traffic."},
    input:{name:"Input validation",counter:"Input validation",damage:15,interval:.58,radius:230,targets:2,info:"Strong against AI manipulation and poisoned context."},
    access:{name:"Least privilege",counter:"Least privilege",damage:12,interval:.72,radius:210,targets:4,info:"Limits simulated identity and tool misuse."},
    rate:{name:"Rate limiting",counter:"Rate limiting",damage:11,interval:.42,radius:160,targets:3,info:"Rapid area interception against traffic floods."},
    patch:{name:"Patch management",counter:"Patch management",damage:23,interval:.9,radius:250,targets:2,info:"Contain vulnerability-themed enemies; extra damage on matching threats."},
    backup:{name:"Immutable backups",counter:"Immutable backups",damage:17,interval:.8,radius:170,targets:3,info:"Recovery pulse; especially effective against destructive threats."}
  };
  const roles={analyst:{name:"SOC Analyst",starter:"yara",hp:100},engineer:{name:"Security Engineer",starter:"suricata",hp:110},responder:{name:"Incident Responder",starter:"backup",hp:120},ai:{name:"AI Security Engineer",starter:"input",hp:95}};
  const stages={
    endpoint:{name:"Endpoint",ids:["lint-sprite","flicker-wisp","echo-moth","phase-loom","prism-jolt","shadow-burst","eclipse-behemoth","violet-comet"],bosses:["prism-jolt","eclipse-behemoth","violet-comet","phase-loom"]},
    network:{name:"Enterprise network",ids:["pixel-mite","neon-mimic","spectral-decoy","velvet-sentinel","lint-sprite","shadow-burst"],bosses:["neon-mimic","pixel-mite","velvet-sentinel"]},
    ai:{name:"AI infrastructure",ids:["glass-gremlin","moonglass-golem","chrome-phantom","mirage-vessel","opal-chimera","dream-cache","echo-rewind","gravity-wave"],bosses:["chrome-phantom","mirage-vessel","gravity-wave","opal-chimera"]}
  };
  const station={width:1840,height:1200};
  // Positions are shared by collision, placement and the 3D view. The hub's
  // original arena remains the default for older clients and saved runs.
  const plans={
    endpoint:{props:[['server',460,310,48],['server',1380,310,48],['station',460,890,52],['station',1380,890,52],['reactor',920,250,61],['reactor',920,950,61]],crates:[[710,490],[1130,490],[710,710],[1130,710],[370,600],[1470,600]]},
    network:{props:[['reactor',300,600,63],['reactor',1540,600,63],['server',620,320,47],['server',1220,880,47],['station',1220,320,52],['station',620,880,52]],crates:[[750,440],[1090,440],[750,760],[1090,760],[520,600],[1320,600]]},
    ai:{props:[['reactor',525,360,64],['reactor',1315,840,64],['station',1315,360,48],['station',525,840,48],['server',920,240,48],['server',920,960,48]],crates:[[705,600],[1135,600],[750,480],[1090,720],[340,470],[1500,730]]},
  };
  const CRATE_RADIUS=23;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const own=(o,k)=>Object.hasOwn(o,k), dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  function random(s){let n=s.rng||0xabc123;n^=n<<13;n^=n>>>17;n^=n<<5;s.rng=n>>>0;return s.rng/4294967296;}
  const classicArena={width:W,height:H};
  function arena(s){return s?.world==='campus'?campuses[s.stage]:s?.world==='station'?stationArenas[s.stage]:classicArena;}
  const stationArenas=Object.fromEntries(Object.entries(plans).map(([name,plan])=>[name,{...station,...plan}]));
  function buildCampus(stage) {
    const columns=7,rows=5,props=[],crates=[],districts=[];
    const names=['Dock','Relay','Observatory','Foundry','Exchange','Archive','Harbor'];
    const wings=['North','Upper','Central','Lower','South'];
    for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
      const offsetX=col*station.width,offsetY=row*station.height;
      const plan=plans[stage],center=col===3&&row===2;
      const flip=(row+col)%2===1;
      const projectX=x=>offsetX+(flip&&!center?station.width-x:x);
      districts.push({name:wings[row]+' '+names[col],x:offsetX+station.width/2,y:offsetY+station.height/2});
      plan.props.forEach(([kind,x,y,r],i)=>{
        if(center||(i+row+col)%3!==0)props.push([kind,projectX(x),offsetY+y,r]);
      });
      plan.crates.forEach(([x,y],i)=>{
        if(center||i===(row+col)%6||i===(row+col+3)%6)crates.push([projectX(x),offsetY+y]);
      });
    }
    return {width:columns*station.width,height:rows*station.height,columns,rows,props,crates,districts};
  }
  const campuses=Object.fromEntries(Object.keys(plans).map(key=>[key,buildCampus(key)]));
  function flyPackets(s,dt){
    for(const effect of s.impacts)effect.life-=dt;
    s.impacts=s.impacts.filter(effect=>effect.life>0);
    s.packets=s.packets.filter(shot=>{
      const target=s.enemies.find(e=>e.uid===shot.target&&e.hp>0);
      if(!target)return false;
      const dx=target.x-shot.x,dy=target.y-shot.y,d=Math.hypot(dx,dy),step=dt*580;
      if(d>step+7){
        shot.x+=dx/d*step;shot.y+=dy/d*step;
        return true;
      }
      const weapon=weapons[shot.weapon];
      hit(s,target,shot.damage,weapon.counter);
      s.impacts.push({x:target.x,y:target.y,life:.23,weapon:shot.weapon});
      if(shot.weapon==='backup'&&target.hp<=0)s.hp=Math.min(s.max,s.hp+2);
      return false;
    });
  }
  function newRun(seed,role="analyst",stage="endpoint",duration=300,{world}={}){
    if(!own(roles,role)||!own(stages,stage)||![120,300,900,1800,0].includes(duration))throw Error("Invalid run");
    const r=roles[role], layout=arena({stage,world});
    const run={version:1,rng:seed>>>0,role,stage,duration,t:0,hp:r.hp,max:r.hp,x:layout.width/2,y:layout.height/2,level:1,xp:0,kills:0,bossKills:0,nextBoss:45,nextSpawn:0,hitCd:0,build:{[r.starter]:1},cool:{},enemies:[],drops:[],archive:[],phase:"running",choices:[],notice:"",serial:0};
    if(world==='campus')Object.assign(run,{packets:[],impacts:[],visited:[],district:17});
    if(world==='station'||world==='campus') {run.world=world; run.crates=layout.crates.map(([x,y])=>({x,y,vx:0,vy:0,spin:0}));}
    return run;
  }
  function separate(body,x,y,radius){
    const dx=body.x-x,dy=body.y-y,distanceSq=dx*dx+dy*dy;
    if(distanceSq>=radius*radius)return false;
    const distance=Math.sqrt(distanceSq);
    body.x=x+(distance?dx/distance:1)*radius;
    body.y=y+(distance?dy/distance:0)*radius;
    return true;
  }
  function constrain(body,r,layout){
    for(const [,x,y,radius]of layout.props)separate(body,x,y,r+radius);
    body.x=clamp(body.x,r,layout.width-r);body.y=clamp(body.y,r,layout.height-r);
  }
  function stepCrates(s,dt,layout){
    for(const crate of s.crates){
      crate.x+=crate.vx*dt;crate.y+=crate.vy*dt;
      const x=crate.x,y=crate.y;
      constrain(crate,CRATE_RADIUS,layout);
      if(x!==crate.x)crate.vx*=-.36;
      if(y!==crate.y)crate.vy*=-.36;
      for(const other of s.crates){
        if(other===crate||!separate(crate,other.x,other.y,CRATE_RADIUS*2))continue;
        other.vx+=crate.vx*.42;other.vy+=crate.vy*.42;crate.vx*=.55;crate.vy*=.55;
      }
      const speed=Math.hypot(crate.vx,crate.vy);
      if(speed>95){
        for(const enemy of s.enemies){
          if(enemy.hp>0&&separate(enemy,crate.x,crate.y,CRATE_RADIUS+(enemy.boss?23:12))){
            enemy.hp-=Math.min(enemy.boss?12:24,Math.round(speed*.06));crate.vx*=.62;crate.vy*=.62;
          }
        }
      }
      const drag=Math.max(0,1-3.8*dt);
      crate.vx=clamp(crate.vx*drag,-490,490);crate.vy=clamp(crate.vy*drag,-490,490);
      crate.spin+=speed*dt*.009;
    }
  }
  function spawn(s,id,boss=false){
    if(!own(threats,id)||s.enemies.length>=LIMIT)return false;
    const d=threats[id],a=random(s)*Math.PI*2,scale=1+s.t/105;
    const hp=Math.round((boss?185:d.style==="shield"?37:21)*scale),layout=s.world?arena(s):null;
    const enemy={uid:++s.serial,id,x:clamp(s.x+Math.cos(a)*520,8,(layout?.width??W)-8),y:clamp(s.y+Math.sin(a)*340,8,(layout?.height??H)-8),hp,max:hp,boss,shield:d.style==="shield"?1:0,attack:0,pulse:0};
    if(layout)constrain(enemy,boss?23:12,layout);
    s.enemies.push(enemy);return true;
  }
  function hit(s,e,damage,counter){
    const matched=threats[e.id].counter===counter;
    if(e.shield){e.shield=0;if(!matched)return 0;}
    const amount=Math.round(damage*(matched?1.65:1));e.hp-=amount;return amount;
  }
  function offer(s){
    const ids=Object.keys(weapons).filter(id=>(s.build[id]||0)<5);
    const result=[];while(ids.length&&result.length<3){result.push(ids.splice(Math.floor(random(s)*ids.length),1)[0]);}
    if(result.length<3)result.push("repair");s.choices=result;s.phase="upgrade";
  }
  const need=s=>6+(s.level-1)*4;
  function upgrade(s,id){
    if(s.phase!=="upgrade"||!s.choices.includes(id))return false;
    if(id==="repair")s.hp=Math.min(s.max,s.hp+30);else s.build[id]=(s.build[id]||0)+1;
    s.choices=[];s.phase="running";return true;
  }
  const PULSE_COOLDOWN=9, PULSE_RANGE=132;
  function usePulse(s) {
    if (s?.phase!=="running" || (s.pulseCooldown || 0) > 0) return false;
    const layout=s.world?arena(s):null;
    s.pulseCooldown = PULSE_COOLDOWN;
    for (const enemy of s.enemies) {
      const dx=enemy.x-s.x, dy=enemy.y-s.y, distance=Math.hypot(dx,dy);
      if (enemy.hp<=0 || distance>PULSE_RANGE) continue;
      if (enemy.shield) enemy.shield=0;
      else enemy.hp-=enemy.boss?22:32;
      const force=enemy.boss?12:44, length=distance || 1;
      enemy.x=clamp(enemy.x+dx/length*force,8,(layout?.width??W)-8);
      enemy.y=clamp(enemy.y+dy/length*force,8,(layout?.height??H)-8);
      if(layout)constrain(enemy,enemy.boss?23:12,layout);
    }
    if(layout)for(const crate of s.crates){
      const dx=crate.x-s.x,dy=crate.y-s.y,distance=Math.hypot(dx,dy);
      if(distance>PULSE_RANGE+CRATE_RADIUS)continue;
      const speed=420-distance;
      crate.vx+=(distance?dx/distance:1)*speed;crate.vy+=(distance?dy/distance:0)*speed;
    }
    return true;
  }
  function step(s,dt,dx=0,dy=0,physics=null){
    if(s.phase!=="running"||!Number.isFinite(dt)||dt<=0||dt>.1)return;
    s.t+=dt;s.hitCd=Math.max(0,s.hitCd-dt);
    if (s.pulseCooldown) s.pulseCooldown=Math.max(0,s.pulseCooldown-dt);const d=Math.hypot(dx,dy)||1;
    const layout=s.world?arena(s):null;
    const speed=layout?235:185;
    s.x=clamp(s.x+dx/d*speed*dt,12,(layout?.width??W)-12);
    s.y=clamp(s.y+dy/d*speed*dt,12,(layout?.height??H)-12);
    if(layout&&physics){
      physics.step(s,dt,dx/d*speed,dy/d*speed);
    }else if(layout){
      constrain(s,17,layout);
      for(const crate of s.crates)if(separate(s,crate.x,crate.y,CRATE_RADIUS+17)){
        crate.vx+=dx/d*220*dt;crate.vy+=dy/d*220*dt;
      }
      constrain(s,17,layout);
      stepCrates(s,dt,layout);
    }
    if(s.world==='campus'){
      flyPackets(s,dt);
      s.district=Math.min(4,Math.floor(s.y/station.height))*7+Math.min(6,Math.floor(s.x/station.width));
      const relay=layout.districts[s.district];
      if(!s.visited.includes(s.district)&&Math.hypot(s.x-relay.x,s.y-relay.y)<100){
        s.visited.push(s.district);
        if(s.visited.length>1){s.hp=Math.min(s.max,s.hp+12);s.xp+=3;}
        s.notice=relay.name+' relay online · '+s.visited.length+'/35 stations';
      }
    }
    const stage=stages[s.stage];
    if(s.t>=s.nextBoss){
      const id=stage.bosses[Math.floor(s.nextBoss/45-1)%stage.bosses.length];
      if(spawn(s,id,true)){s.notice="Boss: "+threats[id].name;s.nextBoss+=45;}
    }
    if(s.t>=s.nextSpawn){spawn(s,stage.ids[Math.floor(random(s)*stage.ids.length)]);s.nextSpawn=s.t+Math.max(.13,.8-s.t*.003);}
    for(const e of s.enemies){
      if(e.hp<=0)continue;
      const type=threats[e.id].style, v=(e.boss?39:type==="rush"?119:type==="swarm"?83:59)*(1+Math.min(s.t/300,1)*.35);
      const xx=s.x-e.x,yy=s.y-e.y,dd=Math.hypot(xx,yy)||1;
      e.x+=xx/dd*v*dt;e.y+=yy/dd*v*dt;const wasCasting=e.attack>0;e.attack=Math.max(0,e.attack-dt);e.pulse=Math.max(0,e.pulse-dt);
      if(layout){
        const beforeX=e.x,beforeY=e.y,r=e.boss?23:12;
        constrain(e,r,layout);
        for(const crate of s.crates)separate(e,crate.x,crate.y,r+CRATE_RADIUS);
        if(Math.abs(beforeX-e.x)+Math.abs(beforeY-e.y)>.1){
          const side=e.uid%2?1:-1;
          e.x-=yy/dd*v*dt*side;e.y+=xx/dd*v*dt*side;constrain(e,r,layout);
        }
      }
      if(e.boss&&e.pulse===0){e.pulse=3.6;e.attack=.85;}
      // Ring warning before a boss pulse, distinct from ordinary contact damage.
      if(e.boss&&wasCasting&&e.attack===0&&dd<105&&s.hitCd===0){s.hp-=14;s.hitCd=.65;}
      if(dd<(e.boss?25:17)&&s.hitCd===0){
        s.hp-=e.boss?12:type==="burst"?10:type==="drain"?8:6;s.hitCd=.55;
        if(type==="drain")s.xp=Math.max(0,s.xp-1);
      }
    }
    for(const [id,lv] of Object.entries(s.build)){
      const w=weapons[id];s.cool[id]=(s.cool[id]||0)-dt;if(s.cool[id]>0)continue;
      const targets=s.enemies.filter(e=>e.hp>0&&dist(e,s)<=w.radius+lv*9).sort((a,b)=>dist(a,s)-dist(b,s)).slice(0,w.targets+Math.floor((lv-1)/2));
      if(!targets.length)continue;
      s.cool[id]=w.interval/ (1+(lv-1)*.15);
      for(const e of targets){
        if(s.world==='campus')s.packets.push({x:s.x,y:s.y,target:e.uid,weapon:id,damage:w.damage+7*(lv-1)});
        else hit(s,e,w.damage+7*(lv-1),w.counter);
      }
      if(s.world!=="campus"&&id==="backup"&&targets.some(e=>e.hp<=0))s.hp=Math.min(s.max,s.hp+2);
    }
    s.enemies=s.enemies.filter(e=>{
      if(e.hp>0)return true;s.kills++;if(e.boss){s.bossKills++;s.notice="Contained: "+threats[e.id].name;}
      if(!s.archive.includes(e.id))s.archive.push(e.id);
      if(s.drops.length<300)s.drops.push({x:e.x,y:e.y,value:e.boss?12:1});return false;
    });
    s.drops=s.drops.filter(g=>{const dd=dist(s,g);if(dd<85&&dd>14){g.x+=(s.x-g.x)/dd*230*dt;g.y+=(s.y-g.y)/dd*230*dt;}if(dist(s,g)<17){s.xp+=g.value;return false;}return true;});
    if(s.hp<=0){s.hp=0;s.phase="defeat";return;}
    if(s.duration&&s.t>=s.duration){s.phase="victory";return;}
    if(s.xp>=need(s)){s.xp-=need(s);s.level++;offer(s);}
  }
  // Session state is local and separate from technician work. Do not restore untrusted arbitrary shapes.
  function restore(raw){
    try {
      const s=typeof raw==="string"?JSON.parse(raw):raw;
      if(!s||s.version!==1||!own(roles,s.role)||!own(stages,s.stage)||![0,120,300,900,1800].includes(s.duration))return null;
      if(!["running","upgrade","victory","defeat"].includes(s.phase)||!Number.isFinite(s.t)||s.t<0||s.t>86400||!Number.isFinite(s.hp)||s.hp<0||s.hp>roles[s.role].hp||s.max!==roles[s.role].hp)return null;
      if(s.world!==undefined&&s.world!=='station'&&s.world!=='campus')return null;
      const layout=arena(s);
      if(!Number.isFinite(s.x)||!Number.isFinite(s.y)||s.x<0||s.x>layout.width||s.y<0||s.y>layout.height)return null;
      if(s.world&&(!Array.isArray(s.crates)||s.crates.length!==layout.crates.length||s.crates.some(c=>
        !c||!['x','y','vx','vy','spin'].every(k=>Number.isFinite(c[k]))||c.x<0||c.x>layout.width||c.y<0||c.y>layout.height||Math.max(Math.abs(c.vx),Math.abs(c.vy))>1000)))return null;
      if(s.world==='campus'){
        if(!Array.isArray(s.visited)||s.visited.some(i=>!Number.isInteger(i)||!layout.districts[i]))return null;
        if(!Array.isArray(s.packets)||s.packets.some(p=>!p||!own(weapons,p.weapon)||![p.x,p.y,p.damage,p.target].every(Number.isFinite)))return null;
        if(!Array.isArray(s.impacts)||s.impacts.some(p=>!p||!own(weapons,p.weapon)||![p.x,p.y,p.life].every(Number.isFinite)))return null;
      }
      if(!s.build||!Object.keys(s.build).length||Object.entries(s.build).some(([k,v])=>!own(weapons,k)||!Number.isInteger(v)||v<1||v>5))return null;
      if(!s.cool||Object.entries(s.cool).some(([k,v])=>!own(weapons,k)||!Number.isFinite(v)))return null;
      if(!Array.isArray(s.enemies)||s.enemies.length>LIMIT||s.enemies.some(e=>!own(threats,e.id)||!["x","y","hp","max","attack","pulse","shield"].every(k=>Number.isFinite(e[k]))))return null;
      if(!Array.isArray(s.drops)||s.drops.length>300||s.drops.some(g=>!["x","y","value"].every(k=>Number.isFinite(g[k]))))return null;
      if(!Array.isArray(s.archive)||s.archive.some(k=>!own(threats,k))||!Array.isArray(s.choices)||s.choices.some(k=>k!=="repair"&&!own(weapons,k)))return null;
      if(!["rng","level","xp","kills","bossKills","nextBoss","nextSpawn","hitCd","serial"].every(k=>Number.isFinite(s[k])&&s[k]>=0))return null;
      return s;
    }catch{return null;}
  }
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const read=(k,f)=>{try{return JSON.parse(root.localStorage.getItem(k))??f}catch{return f}};
  const write=(k,v)=>{try{root.localStorage.setItem(k,JSON.stringify(v))}catch{}};
  let cleanup=null;
  function unmount(){if(cleanup)cleanup();cleanup=null;}
  function mount(host,{characterName="Defender",drawCharacter=null,onCompanionEvent=()=>{},motion=true}={}){
    unmount();
    let state=restore(read(SAVE,null)),paused=true,frame=0,last=0,acc=0,lastSave=0,keys=new Set(),pointer=null,record=read(RECORD,{wins:0,best:0,archive:[]}),status="",avatarAction="idle";
    function companion(type,detail={}){try{onCompanionEvent({game:"survivors",type,character:characterName,...detail});}catch{}}
    if(!record||typeof record!=="object")record={wins:0,best:0,archive:[]};
    if(!Array.isArray(record.archive))record.archive=[];
    record.archive=record.archive.filter(id=>own(threats,id));
    record.wins=Number.isSafeInteger(record.wins)?Math.max(0,record.wins):0;record.best=Number.isSafeInteger(record.best)?Math.max(0,record.best):0;
    host.innerHTML='<section class="cs"><header><div><p>INTA FIELD ARCADE / REAL-TIME SURVIVAL</p><h1>Cyber Survivors</h1><p>Move to survive. Defenses attack automatically. Every threat is documented.</p></div><a href="#packet-duel">Packet Duel ↗</a></header><div class="cs-controls"><label>Role <select data-role></select></label><label>Environment <select data-stage></select></label><label>Duration <select data-duration><option value="120">2 min</option><option value="300" selected>5 min</option><option value="900">15 min</option><option value="1800">30 min</option><option value="0">Endless</option></select></label><button data-start>New run</button><button data-pause>Resume</button></div><div class="cs-hud" aria-live="off"></div><div class="cs-arena"><canvas width="960" height="540" tabindex="0" aria-label="Cyber Survivors arena. Move with WASD or arrow keys, or drag on the arena."></canvas><div class="cs-overlay" hidden></div></div><p class="cs-help">WASD / arrow keys · touch and drag · Space pauses · no real system changes. All damage, health and timing are game balance.</p><div class="cs-build"></div><details><summary>Threat archive &amp; field reports</summary><div class="cs-archive"></div></details></section>';
    const find=q=>host.querySelector(q), canvas=find("canvas"),ctx=canvas.getContext("2d"),overlay=find(".cs-overlay"),hud=find(".cs-hud"),pause=find("[data-pause]");
    const options=(o)=>Object.entries(o).map(([id,v])=>'<option value="'+id+'">'+esc(v.name)+'</option>').join("");
    find("[data-role]").innerHTML=options(roles);find("[data-stage]").innerHTML=options(stages);
    function save(){if(state)write(SAVE,state);write(RECORD,record);}
    function archive(){find(".cs-archive").innerHTML=record.archive.length?record.archive.map(id=>{const t=threats[id];return '<article><h3>'+esc(t.name)+'</h3><small>'+esc(t.type)+'</small><p>'+esc(t.impact)+'</p><p><b>Defensive response:</b> '+esc(t.defense)+'</p><a href="'+esc(t.url)+'" target="_blank" rel="noopener noreferrer">'+esc(t.source)+' ↗</a></article>';}).join(""):"Contain threats to unlock factual field reports.";}
    function ui(){
      pause.disabled=!state||state.phase!=="running";pause.textContent=paused?"Resume":"Pause";
      hud.textContent=state?"Integrity "+Math.ceil(state.hp)+"/"+state.max+" · "+Math.floor(state.t)+"s · Level "+state.level+" · XP "+state.xp+"/"+need(state)+" · Contained "+state.kills+" · Bosses "+state.bossKills:"Select a role and environment to begin.";
      find(".cs-build").textContent=state?Object.entries(state.build).map(([id,lv])=>weapons[id].name+" Lv."+lv).join(" · ")+" | "+state.notice:"Best containment: "+record.best+" · Victories: "+record.wins;
      overlay.hidden=!!state&&!paused&&state.phase==="running";
      if(!state)overlay.innerHTML="<h2>Ready for deployment?</h2><p>Real threats. Automatic defensive fire. Choose your first upgrade as you collect telemetry.</p>";
      else if(state.phase==="upgrade")overlay.innerHTML="<h2>Upgrade your security stack</h2>"+state.choices.map(id=>'<button data-up="'+id+'"><b>'+esc(id==="repair"?"Restore backup":weapons[id].name)+'</b><small>'+esc(id==="repair"?"Restore 30 integrity":weapons[id].info+" · Level "+((state.build[id]||0)+1))+'</small></button>').join("");
      else if(state.phase==="victory"||state.phase==="defeat")overlay.innerHTML="<h2>"+(state.phase==="victory"?"Infrastructure secured":"Incident response ended")+"</h2><p>"+state.kills+" threats contained · "+state.bossKills+" bosses · field reports saved.</p>";
      else overlay.innerHTML="<h2>Paused</h2><p>Return to work whenever needed. Resume this run later.</p><button data-resume>Resume run</button>";
      archive();
    }
    const color={rush:"#fb923c",swarm:"#facc15",shield:"#a78bfa",burst:"#fb7185",drain:"#38bdf8"};
    function paint(){
      if(!ctx)return;ctx.fillStyle="#090e18";ctx.fillRect(0,0,W,H);ctx.strokeStyle="#182435";ctx.lineWidth=1;
      for(let x=0;x<W;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
      for(let y=0;y<H;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
      if(!state)return;
      for(const g of state.drops){ctx.fillStyle="#5eead4";ctx.fillRect(g.x-3,g.y-3,6,6);}
      for(const e of state.enemies){
        const t=threats[e.id];ctx.fillStyle=color[t.style];ctx.beginPath();ctx.arc(e.x,e.y,e.boss?20:9,0,Math.PI*2);ctx.fill();
        if(e.shield){ctx.strokeStyle="#e0e7ff";ctx.stroke();}
        if(e.boss){ctx.fillStyle="#e2e8f0";ctx.font="12px system-ui";ctx.textAlign="center";ctx.fillText(t.name,e.x,e.y-25);ctx.fillStyle="#334155";ctx.fillRect(e.x-30,e.y+24,60,4);ctx.fillStyle="#f43f5e";ctx.fillRect(e.x-30,e.y+24,60*Math.max(0,e.hp/e.max),4);if(e.attack>0){ctx.strokeStyle="#fb7185";ctx.lineWidth=2;ctx.beginPath();ctx.arc(e.x,e.y,105,0,Math.PI*2);ctx.stroke();}}
      }
      let drawn=false;
      if(typeof drawCharacter==="function"){try{drawn=drawCharacter(ctx,{x:state.x,y:state.y,height:58,elapsed:state.t*1000,action:avatarAction,motion})===true;}catch{}}
      ctx.strokeStyle=state.hitCd?"#fff":"#93c5fd";ctx.lineWidth=2;
      if(!drawn){ctx.fillStyle=state.hitCd?"#fff":"#60a5fa";ctx.beginPath();ctx.arc(state.x,state.y,12,0,Math.PI*2);ctx.fill();ctx.stroke();}
      else{ctx.beginPath();ctx.arc(state.x,state.y,18,0,Math.PI*2);ctx.stroke();}
      ctx.fillStyle="#e2e8f0";ctx.font="12px system-ui";ctx.textAlign="center";ctx.fillText(drawn?characterName:roles[state.role].name,state.x,state.y-(drawn?52:17));
    }
    function setPause(v){paused=v;keys.clear();pointer=null;acc=0;last=0;if(paused&&frame){root.cancelAnimationFrame(frame);frame=0;}save();ui();paint();if(!paused){canvas.focus({preventScroll:true});if(!frame)frame=root.requestAnimationFrame(loop);}}
    function loop(now){
      frame=0;if(!host.isConnected){unmount();return;}
      if(state&&!paused&&state.phase==="running"){
        acc+=Math.min(.1,last?(now-last)/1000:0);const old=state.phase;
        let dx=Number(keys.has("arrowright")||keys.has("d"))-Number(keys.has("arrowleft")||keys.has("a")),dy=Number(keys.has("arrowdown")||keys.has("s"))-Number(keys.has("arrowup")||keys.has("w"));
        if(pointer&&!dx&&!dy){dx=pointer.x-state.x;dy=pointer.y-state.y;if(Math.hypot(dx,dy)<9)dx=dy=0;}
        avatarAction=Math.abs(dx)>Math.abs(dy)?(dx<0?"left":"right"):dy?(dy<0?"up":"down"):"idle";
        while(acc>=1/60&&state.phase==="running"){step(state,1/60,dx,dy);acc-=1/60;}
        const newIds=state.archive.filter(id=>!record.archive.includes(id));if(newIds.length){record.archive.push(...newIds);archive();}
        if(old!==state.phase){companion(state.phase==="upgrade"?"level":state.phase,{level:state.level,score:state.kills});paused=true;record.best=Math.max(record.best,state.kills);if(state.phase==="victory")record.wins++;save();ui();}else if(now-lastSave>1000){hud.textContent="Integrity "+Math.ceil(state.hp)+"/"+state.max+" · "+Math.floor(state.t)+"s · Level "+state.level+" · XP "+state.xp+"/"+need(state)+" · Contained "+state.kills+" · Bosses "+state.bossKills;find(".cs-build").textContent=Object.entries(state.build).map(([id,lv])=>weapons[id].name+" Lv."+lv).join(" · ")+" | "+state.notice;save();lastSave=now;}
      }
      last=now;paint();if(!paused&&state?.phase==="running")frame=root.requestAnimationFrame(loop);
    }
    function key(e){if(e.target!==canvas)return;const k=e.key.toLowerCase();if(["arrowright","arrowleft","arrowup","arrowdown","w","a","s","d"," "].includes(k)){e.preventDefault();if(k===" "&&!e.repeat&&state?.phase==="running")setPause(!paused);else keys.add(k);}}
    function up(e){keys.delete(e.key.toLowerCase());}
    function point(e){const r=canvas.getBoundingClientRect();pointer={x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height};}
    function down(e){if(!state||paused)return;canvas.setPointerCapture?.(e.pointerId);point(e);canvas.focus({preventScroll:true});}
    function move(e){if(pointer)point(e);}
    function release(){pointer=null;}
    function visibility(){if(root.document.hidden&&state?.phase==="running")setPause(true);}
    function blur(){if(state?.phase==="running"&&!paused)setPause(true);}
    function click(e){const b=e.target.closest("button");if(!b)return;if(b.hasAttribute("data-start")){if(state&&["running","upgrade"].includes(state.phase)&&!root.confirm("Replace the saved run?"))return;state=newRun(Date.now()>>>0,find("[data-role]").value,find("[data-stage]").value,Number(find("[data-duration]").value));avatarAction="idle";companion("start");setPause(false);}else if(b.hasAttribute("data-pause")||b.hasAttribute("data-resume")){if(state?.phase==="running")setPause(!paused);}else if(b.dataset.up&&state&&upgrade(state,b.dataset.up))setPause(false);}
    host.addEventListener("click",click);canvas.addEventListener("keydown",key);root.addEventListener("keyup",up);canvas.addEventListener("pointerdown",down);canvas.addEventListener("pointermove",move);canvas.addEventListener("pointerup",release);canvas.addEventListener("pointercancel",release);root.document.addEventListener("visibilitychange",visibility);root.addEventListener("blur",blur);
    cleanup=()=>{save();root.cancelAnimationFrame(frame);host.removeEventListener("click",click);canvas.removeEventListener("keydown",key);root.removeEventListener("keyup",up);canvas.removeEventListener("pointerdown",down);canvas.removeEventListener("pointermove",move);canvas.removeEventListener("pointerup",release);canvas.removeEventListener("pointercancel",release);root.document.removeEventListener("visibilitychange",visibility);root.removeEventListener("blur",blur);};
    ui();paint();
    const dispose=cleanup;
    return {pause(){setPause(true);},setCharacter({name,draw}){if(typeof name==="string")characterName=name;if(typeof draw==="function"||draw===null)drawCharacter=draw;paint();},destroy(){if(cleanup===dispose)unmount();}};
  }
  return {newRun,step,spawn,hit,upgrade,usePulse,PULSE_RANGE,restore,mount,unmount,weapons,roles,stages,need,arena};
})(root,threats);if(typeof module==='object'&&module.exports)module.exports=api;else root.INTASurvivors=api;})(typeof globalThis!=='undefined'?globalThis:this);

import {nearestLink} from './pinball-duel.mjs';
import {lensPose} from './pinball-director.mjs';
import {dangerRig,dangerArt} from './pinball-danger-model.mjs';
import {renderPod} from './pinball-companion.mjs';
import {breakArt,salvageHUD} from './pinball-break-art.mjs';
import {tracer,debris,airborne} from './pinball-discharge.mjs';
import {finishPose,eyePose,goal,roomFor,obstacle,hatch,floorAt,clamp} from './pinball-rooms.mjs';
import {plotDeck,tools} from './pinball-boarding.mjs';
import {word} from './pinball-art.mjs';
import {buildAtrium} from './pinball-atrium.mjs';
import {moth,makeSleeve,rounded} from './pinball-crew.mjs';

const tau=2*Math.PI,iron='#304258',dark='#08172a',white='#fffbed',fuel='#5bffd1',amber='#ffc661',coral='#ff4464';

// Intercept rings use the spring locations. The energy strand stops at
// cover instead of drawing through a pillar or forcing a camera change.
function drawRelays(live,d,room,t){
  const e=d.drones[0];
  if(!e?.links)return;
  const {piece,bar,glow,pose,ring}=live;
  for(const {x,z,on} of d.duel.links){
    if(!on)continue;
    const h=1.75+.125*Math.sin(t*3+x),color='#ffc651';
    ring(x,z,.138,1.5,color);ring(x,z,.154,1.25,white);glow(x,z,.2,5.2,color);
    for(let j=0;j<12;j++){
      const a=t*.72+j*tau/12,u=x+Math.cos(a)*1.33,v=z+Math.sin(a)*1.33;
      pose('shell',u,v,.278,.17,.19,.36,j%2?iron:'#bc7d54','metal',0,-a);
      pose('shell',u,v,.393,.134,.04,.252,j%3?color:white,'light',0,-a);
      if(j%2===0){
        const y=.54+((j*.6+t*1.24)%1.9);
        bar(u,v,y,u,v,y+.22,.024,.024,color,'light');
      }
    }
    piece('gem',x,z,h,.48,1.67,.48,'#bd653d','glass',t);
    piece('gem',x,z,h,.28,1.31,.28,white,'light',t);
    for(const sign of [-1,1]){
      pose('ring',x,z,h,.81,.59,.81,sign>0?color:'#ff8467','light',1.1,sign*t,sign*.58);
    }
    const u=e.x-x,v=e.z-z,a=e.h-h;
    const n=obstacle(room,x,z,h,u,v,a,1).t;
    if(n<.997)continue;
    bar(x,z,h,e.x,e.z,e.h,.038,.033,'#ff71d7','light');
    for(let i=0;i<4;i++){
      const m=(i/4+t*.65)%1;
      piece('gem',x+u*m,z+v*m,h+a*m,.117,.173,.117,white,'light',t+m);
    }
  }
}

function beacon(b,x,z,y,t,on,returning){
  const {piece,disc,ring,bar,glow}=b,tint=on?fuel:amber;
  const lift=y+1.28+Math.sin(2.66*t+x)*.115;
  disc(x,z,y+.1,1.02,.19,iron);disc(x,z,y+.214,.84,.039,dark);
  ring(x,z,y+.24,.91,tint);ring(x,z,y+.23,.61,white);
  glow(x,z,y+.32,4.7,tint);
  if(returning){
    const height=lift-.11-(returning.hidden?2.5:0);
    piece('sphere',x,z,height,.82,.82,.82,'#bbd9eb');
    for(const v of [-1,0,1])ring(x,z,height+v*.32,v?.77:.838,tint);
    for(let i=0;i<4;i++){
      const angle=tau*i/4+t;
      const u=x+1.34*Math.cos(angle),v=z+1.34*Math.sin(angle);
      disc(u,v,y+.23,.11,.43,iron);disc(u,v,y+.52,.1,.22,tint,'light');
    }
  }else{
    disc(x,z,lift,.28,.92,fuel,'light','stud');
    for(const h of [-1,1]){
      disc(x,z,lift+.53*h,.394,.212,iron,'metal','stud');
      disc(x,z,lift+.681*h,.275,.11,amber,'metal','stud');
      ring(x,z,lift+.47*h,.407,white);
    }
    for(let j=0;j<4;j++){
      const a=j*tau/4+t,c=Math.cos(a),s=Math.sin(a);
      disc(x+c*.34,z+s*.34,lift,.047,1.32,white,'metal','stud');
      bar(x+c*.31,z+s*.31,lift+1.11,x,z,lift+.88,.076,.059,fuel,'light');
    }
  }
}

function effects(b,d,room,motion,t,hands,sockets){
  const {bar,glow,piece,pose}=b;
  airborne(b,d,room,t);
  breakArt(b,d,room,motion,hands,sockets);
  for(const o of d.orbs){
    const color=o.friendly?fuel:o.type==='lancer'?amber:coral;
    piece('sphere',o.x,o.z,o.h,.154,.154,.154,color,'light');
    const angle=Math.atan2(d.x-o.x,d.z-o.z);
    pose('plane',o.x,o.z,o.h,2.37,1,2.37,color,'bloom',Math.PI/2,angle);
    bar(o.x,o.z,o.h,o.x-.063*o.vx,o.z-.063*o.vz,o.h-.063*o.vy,.075,.06,white,'light');
    glow(o.x,o.z,floorAt(room,o.x,o.z)+.055,2.63,color);
  }
  for(const r of d.rings){
    const m=(d.t-r.time)/.52;
    const radius=r.r*(1-(1-m)**2);
    if(r.surge||r.r>=3){
      // Dynamic blast radii can be wider than the camera pullback.
      // Ground the expanding wave so it never passes through the lens.
      const floor=floorAt(room,r.x,r.z)+.057;
      if(motion)b.piece('ring',r.x,r.z,floor,radius,.43,radius,r.c,'glass');
      glow(r.x,r.z,floor,(1-m)*Math.min(6,r.r),r.c);
    }else{
      if(motion)b.ring(r.x,r.z,r.h,radius,r.c,'glass');
      glow(r.x,r.z,r.h,r.r*2*(1-m),r.c);
    }
  }
  for(const f of d.blasts)debris(b,f,d,room,motion);
  for(const l of d.traces)tracer(b,l,d,motion,t);
}

export function createHangar(T,batch,geos,mats,expose,kit,repaint){
  geos.shell??=rounded(T);
  geos.spark??=new T.IcosahedronGeometry(1,1);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1,.041,175);
  scene.background=new T.Color('#071529');
  const live=batch(scene,geos,mats,false,true);
  const rig=dangerRig(T,scene);
  rig.ready.then(repaint);
  const suit=makeSleeve(T,batch,geos,mats,kit);
  const point=new T.Vector3();
  let atrium,room;
  function draw(renderer,hud,d,w,h,motion){
    if(room!==roomFor(d)){
      atrium?.destroy();room=roomFor(d);
      atrium=buildAtrium(T,scene,batch,geos,mats,room,d.late);
      renderer.shadowMap.needsUpdate=true;
    }
    if(d.duel?.preview){
      // Frame the actual opponent in the chosen room. The pose is frozen
      // until the player starts, including on a slow first asset load.
      const e=d.drones[0],narrow=w/h<1.1,t=1.37;
      const hero={...e,angle:-.28+d.duel.angle,h:2.27};
      const display={...d,t};
      const az=narrow?.21:.31,distance=narrow?6.1:5.22;
      camera.position.set(e.x+Math.sin(az)*distance,1.49,e.z+Math.cos(az)*distance);
      camera.lookAt(e.x,narrow?2.42:2.06,e.z);
      camera.fov=narrow?Math.min(81,48*h/w):50;
      camera.setViewOffset(w,h,narrow?0:-w*.196,narrow?h*.235:0,w,h);
      camera.updateMatrixWorld();
      atrium.draw(live,display,t);rig.begin();
      dangerArt(live,rig,hero,display,room,t,motion,0,floorAt);
      live.piece('plane',e.x,e.z,.064,3.44,1,3.44,'#000000','shade');
      const pilot=kit.attach(scene);
      pilot.root.visible=false;
      try{live.end();expose(scene,camera,true);}
      finally{pilot.root.visible=true;camera.clearViewOffset();}
      return;
    }
    const t=motion?d.t:0,s=Math.sin(d.yaw),c=Math.cos(d.yaw);
    const at=(x,z,y)=>[d.x+x*c+z*s,d.z+x*s-z*c,d.y+y];
    const lens=d.review&&d.lens&&lensPose(room,d,w/h);
    const cam=lens||finishPose(room,d,eyePose(room,d),motion),back=cam.back;
    const bob=!lens&&motion&&d.grounded?.019*(1-d.zoom)*Math.sin(d.step*2):0;
    const landing=!lens&&motion?Math.max(0,.14-d.t+d.landAt):0;
    camera.position.set(cam.x,cam.h+bob-landing*.49,cam.z);
    const kick=!lens&&motion&&d.heat>.5?(d.heat-.5)*.014:0;
    const momentum=motion&&d.execution?Math.sin(d.execution.progress*Math.PI):0;
    const fov=lens?.fov??((w<h?88:71)-momentum*(back>0?3:8)+(motion?7*clamp((d.dash-.76)*6,0,1):0)-d.zoom*21);
    if(camera.fov!==fov||camera.aspect!==w/h){
      camera.fov=fov;camera.aspect=w/h;camera.updateProjectionMatrix();
    }
    camera.lookAt(cam.x+9*Math.sin(cam.yaw??d.yaw),cam.h+Math.tan(cam.pitch+kick)*9,cam.z-9*Math.cos(cam.yaw??d.yaw));
    camera.updateMatrixWorld();
    const project=(x,z,y)=>{
      point.set(x,y,z).project(camera);
      if(Math.abs(point.x)>1.04||Math.abs(point.y)>1.1||point.z>1||point.z<0)return;
      return [(point.x+1)*.5*w,(1-point.y)*.5*h];
    };
    atrium.draw(live,d,t);
    if(!d.duel)beacon(live,0,10,0,t,!!d.cells.length,{hidden:Math.hypot(d.x,d.z-10)<1.37});
    for(const b of d.cells)beacon(live,b.x,b.z,b.y,t,true,false);
    rig.begin();
    if(d.execution?.remnant)dangerArt(live,rig,d.execution.remnant,d,room,t,motion,d.execution.progress,floorAt);
    for(const e of d.drones){
      if(e.type==='danger')dangerArt(live,rig,e,d,room,t,motion,d.execution?.id===e.i?d.execution.progress:0,floorAt);
      else moth(live,e,d,t);
      live.piece('plane',e.x,e.z,floorAt(room,e.x,e.z)+.064,e.r*4,1,e.r*4,'#000000','shade');
    }
    renderPod(live,d,t);
    if(d.duel?.links)drawRelays(live,d,room,t);
    const pilot=kit.attach(scene);
    pilot.pose(d,t,motion,false,back<=.81);
    const hands=back<=.81?suit.prepare(camera,w/h,d,t,motion):d.execution?pilot.anchors():null;
    const target=d.execution?.type==='danger'&&
      (d.execution.remnant||d.drones.find(e=>e.i===d.execution.id));
    effects(live,d,room,motion,t,hands,target?rig.anchors(target):null);
    if(back>.81&&(d.dash>.81||!d.grounded)){
      const tint=tools[d.weapon].color;
      for(const side of [-1,1]){
        const x=side*.125,h=d.dash>.81?.72:.88;
        live.bar(...at(x,-.125,1.11),...at(x,-.24,h),.046,.046,tint,'light');
        live.glow(...at(x,-.16,1.01),.41,tint);
      }
    }
    live.piece('plane',d.x,d.z,floorAt(room,d.x,d.z)+.044,1.91,1,1.68,'#000000','shade');
    live.end();expose(scene,camera,true);
    if(back<=.81)suit.draw(renderer,d,t,motion);
    if(!d.review)overlay(hud,d,w,h,project,room,motion);
  }
  return {draw,get danger(){return rig.status;},destroy(){rig.dispose();atrium?.destroy();suit.destroy();live.destroy();}};
}

function overlay(ctx,d,w,h,project,room,motion){
  const compact=w<660||h<425,px=w*.5,py=h*.5;
  const ink='#041020e6',spec=tools[d.weapon];
  ctx.save();
  const vignette=ctx.createRadialGradient(px,py,.27*h,px,py,Math.hypot(px,py));
  vignette.addColorStop(0,'#01061800');vignette.addColorStop(.55,'#01061813');vignette.addColorStop(1,'#00051387');
  ctx.fillStyle=vignette;ctx.fillRect(0,0,w,h);
  if(d.execution){
    salvageHUD(ctx,d,w,h,motion,word);
    ctx.restore();
    return;
  }
  const line=(x,z,u,v,color,width=1)=>{
    ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(x,z);ctx.lineTo(u,v);ctx.lineWidth=width;ctx.stroke();
  };
  const plate=(x,y,width,height)=>{
    ctx.fillStyle=ink;ctx.beginPath();ctx.moveTo(x+6,y);ctx.lineTo(x+width,y);
    ctx.lineTo(x+width,y+height-6);ctx.lineTo(x+width-6,y+height);ctx.lineTo(x,y+height);ctx.lineTo(x,y+6);ctx.closePath();ctx.fill();
  };
  const since=d.t-d.hurt;
  if(since<.56){
    const edge=ctx.createRadialGradient(px,py,h*.18,px,py,Math.hypot(px,py));
    edge.addColorStop(0,'#ff244200');edge.addColorStop(.76,'#ff213bbb');edge.addColorStop(1,'#ff153aee');
    ctx.globalAlpha=(1-since/.56)*(motion?1:.46);ctx.fillStyle=edge;ctx.fillRect(0,0,w,h);
    ctx.globalAlpha=1;ctx.save();ctx.translate(px,py);ctx.rotate(d.incoming-d.yaw);
    ctx.beginPath();ctx.arc(0,0,Math.min(100,h*.17),-2,-1.13);ctx.strokeStyle=coral;ctx.lineWidth=5;ctx.stroke();ctx.restore();
  }
  // Health bars follow their subjects on the camera plane, independent of
  // view direction. Hide the marker after a target ducks behind cover.
  for(const e of d.drones){
    if(e.i===d.execution?.id)continue;
    const v=project(e.x,e.z,e.h+1.13*e.r+.34);
    if(!v||v[1]<57)continue;
    const [x,y]=v,W=e.type==='danger'?89:e.type==='warden'?66:33;
    if(obstacle(room,d.x,d.z,d.y+1.55,e.x-d.x,e.z-d.z,e.h-d.y-1.55,1).t<.997)continue;
    ctx.fillStyle=ink;ctx.fillRect(x-W*.5-2,y-2,W+4,7);
    ctx.fillStyle=e.aim?amber:coral;ctx.fillRect(x-W*.5,y,W*e.hp/e.max,3);
    if(e.type==='warden'){
      ctx.fillStyle=ink;ctx.fillRect(x-35,y-16,70,16);
      word(ctx,e.breakAt?'CHARGING':'WARDEN',x,y-5,10,e.breakAt?amber:white,1);
    }
    if(e.type==='danger'){
      ctx.fillStyle=ink;ctx.fillRect(x-46.5,y-16,93,16);
      const sign=e.links?'LINK ×'+e.links:e.stun>d.t?(e.elite&&!e.lost&&!e.cracked&&!e.parried?'ARMORED':'STAGGER'):e.aim?.strike?'EVADE':e.aim?'VOLLEY':e.ward?'GUARD':e.cracked?'EXPOSED':'DANGER';
      word(ctx,sign,x,y-5,10,e.aim?amber:white,1);
      for(const side of [-1,1]){
        ctx.fillStyle=(e.lost&(side<0?1:2))?'#4b4c58':fuel;
        ctx.fillRect(x+side*37-4,y-10,8,2);
      }
    }
    if(e.aim)line(x-W*.5,y+6,x-W*.5+W*(1-(e.aim.end-d.t)/e.aim.duration),y+6,amber,2);
  }
  for(const mark of d.marks){
    const u=(d.t-mark.time)/.56,v=project(mark.x,mark.z,mark.h+.54+(motion?u:0));
    if(!v)continue;
    ctx.globalAlpha=Math.min(1,(1-u)*3);ctx.shadowColor='#091120';ctx.shadowBlur=4;
    word(ctx,mark.kill?'KO':String(mark.n),v[0]+11,v[1],mark.kill?17:13,mark.kill?amber:white,0);
    ctx.shadowBlur=0;ctx.globalAlpha=1;
  }
  const charge=d.drones.some(e=>e.breakAt);
  const danger=d.breakers.some(q=>!q.passed&&Math.hypot(d.x-q.x,d.z-q.z)<q.r+10);
  if(d.execution||d.grab!=null||d.t-d.lastBreak?.time<1.38){
    salvageHUD(ctx,d,w,h,motion,word);
  }else if(charge||danger){
    const z=py+38;
    plate(px-89,z,178,26);
    word(ctx,charge?'SHOCKWAVE  /  GET READY':'JUMP  /  DASH  /  WAVE',px,z+17,11,charge?amber:'#ff9cac',1);
  }else if(d.t-d.parryAt<.71){
    word(ctx,'PULSE RETURN',px,py+49,13,fuel,1);
  }else if(d.t-d.coreAt<.46){
    word(ctx,'CORE HIT',px,py+49,12,amber,1);
  }else if(d.t-d.lastKill<1.4&&d.streak>=2){
    word(ctx,d.streak+'×  CHAIN',px,py+49,13,amber,1);
  }
  const hit=d.t-d.hitAt<.13;
  const gap=7+(motion?d.heat*5:0)-d.zoom*3;
  if(d.zoom>.12){
    ctx.save();ctx.globalAlpha=d.zoom*.9;const r=Math.min(w,h)*.185;
    for(const start of [-.56,Math.PI-.56]){
      ctx.beginPath();ctx.arc(px,py,r,start,start+1.12);
      ctx.lineWidth=2;ctx.strokeStyle=spec.color;ctx.stroke();
    }
    for(const dir of [-1,1])for(let n=-4;n<=4;n++){
      line(px+dir*r*.94,py+n*6,px+dir*(r*.94+(n%2?4:8)),py+n*6,spec.color,1.5);
    }
    ctx.restore();
  }
  if(d.dash>0){
    ctx.beginPath();ctx.arc(px,py,26,.3*Math.PI,.3*Math.PI+.4*Math.PI*(1-d.dash));
    ctx.lineWidth=3;ctx.strokeStyle=fuel;ctx.stroke();
  }
  ctx.save();ctx.translate(px,py);ctx.rotate(hit?.785:0);
  for(let i=0;i<4;i++){
    ctx.rotate(tau/4);
    line(gap,0,gap+5,0,'#082032ab',4);line(gap,0,gap+5,0,hit?amber:white,2);
  }
  ctx.restore();
  ctx.fillStyle=hit?amber:white;ctx.fillRect(px-1.5,py-1.5,3,3);
  const link=d.duel&&nearestLink(d);
  const target=link??(d.duel?d.drones[0]??d.lastBreak??d:goal(d)),distance=Math.ceil(Math.hypot(d.x-target.x,d.z-target.z));
  const angle=Math.atan2(target.x-d.x,d.z-target.z)-d.yaw;
  const show=compact?75:59,top=h<370?53:show;
  const color=d.cells.length?fuel:amber;
  const text=link?'CROSS RING   '+distance+' m':d.duel?(d.dangerWon?'DANGER DOWN':target.ward?(distance<=12?'WAVE   /   '+distance+' m':'CLOSE TO 12 m'):'DANGER   '+distance+' m'):d.respawn?'SUIT RESTART':d.t-d.lastCell<.95?'CELL RECOVERED':(d.cells.length?'FUEL CELL':'REJOIN BALL')+'   '+distance+' m';
  plate(px-88,top-15,176,28);
  ctx.save();ctx.translate(px-66,top);ctx.rotate(angle);
  ctx.beginPath();ctx.moveTo(0,-8);ctx.lineTo(6,6);ctx.lineTo(0,3);ctx.lineTo(-6,6);ctx.fillStyle=color;ctx.fill();ctx.restore();
  word(ctx,text,px+10,top+3,11,white,1);
  const size=Math.max(63,Math.min(127,w*.243,h*.266)),m=w-size/2-14,b=h-size/2-14;
  plate(m-size/2-4,b-size/2-5,size+8,size+10);
  plotDeck(ctx,d,m,b,size);
  const x=compact?10:18,z=h-(compact?52:66),width=compact?137:185;
  plate(x,z,width,compact?41:52);
  ctx.fillStyle=spec.color;ctx.fillRect(x,z+8,3,compact?25:34);
  word(ctx,spec.name.toUpperCase(),x+width/2,z+16,compact?10:12,white,1);
  ctx.fillStyle='#37435b';ctx.fillRect(x+13,z+22,width-26,4);
  ctx.fillStyle=d.charge===100?spec.color:amber;ctx.fillRect(x+13,z+22,(width-26)*d.charge/100,4);
  word(ctx,(d.charge===100?'WAVE READY':'WAVE  '+Math.floor(d.charge)+'%')+'   ·   '+d.kills+' KO',x+width/2,z+(compact?36:42),compact?8:10,spec.color,1);
  for(let j=0;j<d.barrier;j++){
    const u=x+width-9-j*7;
    ctx.fillStyle=fuel;ctx.fillRect(u,z+7,4,9);
  }
  if(link&&!compact){
    plate(px-166,h-49,332,30);
    word(ctx,'CROSS BOTH GOLD RINGS OR RETURN DARTS',px,h-30,10,amber,.55);
  }else if(d.overdrive>d.t){
    const txt=!d.duel&&d.cacheAt>d.t-1.8?'+6 CHARGED VOLLEYS':'OVERDRIVE   '+(d.overdrive-d.t).toFixed(1)+' s';
    plate(px-82,h-49,164,30);word(ctx,txt,px,h-30,11,amber,.6);
  }else if(!compact&&d.t<5.6){
    plate(px-192,h-49,384,30);
    const hint=d.device==='pad'?'STICKS MOVE + AIM   /   A DASH   /   B JUMP   /   LB WAVE':
      d.device==='touch'?'DRAG LEFT TO MOVE   /   DRAG RIGHT TO AIM + FIRE':
      'WASD MOVE   /   SPACE DASH   /   SHIFT JUMP   /   C WAVE';
    const guard=d.device==='pad'?'LB WAVE':d.device==='touch'?'TAP WAVE':'C WAVE';
    word(ctx,d.drones[0]?.ward?'BREAK GUARD   /   '+guard+', DASH OR CUT A WING':hint,px,h-30,10,white,.65);
  }
  ctx.restore();
}

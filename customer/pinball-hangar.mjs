import {bulkheads,blocked,goal,hatch} from './pinball-boarding.mjs';
import {word} from './pinball-art.mjs';

const tau=2*Math.PI,steel='#354460',night='#111b30',titanium='#9cbed5',
  amber='#ff963d',mint='#69ffe1',coral='#ff3759',white='#e2fbff';

// Reuse the cabinet's mesh pools, star field, palette and render context.
// Only build the machine room when a player physically enters it.
export function createHangar(T,batch,geos,mats,sky,fighter){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1,.055,110);
  scene.background=sky;scene.fog=new T.Fog(0x091229,10,54);
  const fixed=batch(scene,geos,mats),live=batch(scene,geos,mats);
  const {piece,bar,disc,ring}=fixed;
  const box=(...a)=>piece('box',...a);
  const sun=new T.DirectionalLight(0xffe0ae,2.1);
  sun.position.set(-6,8,-4);
  const wash=new T.DirectionalLight(0x68dfff,1.73);
  wash.position.set(0,4,-6);
  const rim=new T.DirectionalLight(0xff6530,.62);
  rim.position.set(-6,4,7);
  scene.add(sun,wash,rim,new T.HemisphereLight(0xadcaff,0x886385,1.2));
  for(let z=-13;z<=13;z+=2){
    for(let x=-10;x<=10;x+=2){
      box(x,z,-.106,1.974,.2,1.976,(x+z)%4===1?'#344660':'#26344a');
      if(Math.abs(x)===6||x===0){
        box(x,z-.78,.002,1.77,.01,.034,'#54667d');
        for(const d of [-1,1])disc(x+d*.86,z-.84,.002,.038,.012,titanium,'metal','stud');
      }
    }
    for(const d of [-1,1]){
      const x=10.98*d;
      box(x,z,.55,.42,1.12,2,night);
      box(x,z,6.1,.52,1.4,2,steel);
      box(x-d*.24,z,1.02,.05,.08,1.88,z<0?mint:amber,'light');
      box(x-d*.34,z,5.5,.2,.16,1.65,white,'light');
      box(x-d*.26,z,.52,.12,.53,1.6,steel);
      for(let j=0;j<6;j++)box(x-d*.34,z-.53+j*.21,.5,.08,.35,.087,night);
      box(d*2,z,.012,.077,.018,1.65,z<1?mint:amber,'light');
      box(d*8,z,.01,.13,.017,1.91,'#c38144');
      if(z%4===1||z%4===-3){
        bar(x,z,0,x-d*.4,z,5.9,.44,.36,titanium);
        bar(x,z,1.1,x-d*.2,z+1.8,5.7,.22,.28,steel);
        bar(x-d*.27,z,5.1,d*8,z,7.6,.5,.48,night);
        bar(d*8,z,7.6,0,z,7.6,.54,.38,steel);
        bar(x-d*.35,z,5.1,d*8,z,7.48,.12,.13,mint,'light');
      }
      if(z%4===-1||z%4===3)for(const dir of [-1,1])
        bar(d*8,z-.37,.02,d*8+.32*dir,z+.03,.02,.088,.02,amber,'light');
    }
  }
  for(const d of [-1,1]){
    for(let i=0;i<4;i++)bar(d*(4+i*.38),-14,7.23,d*(4+i*.38),14,7.23,.32,.32,i===2?amber:night);
    bar(d*1.4,-14,7.3,d*1.4,14,7.3,.12,.14,white,'light');
    for(let x=-10;x<=10;x+=2){
      const z=d*14;
      box(x,z,3.45,1.98,6.9,.24,Math.abs(x)<3?night:steel);
      box(x,z-d*.14,1.05,1.88,1.68,.13,'#19263b');
      for(let i=0;i<7;i++)box(x,z-d*.23,.62+i*.16,1.44,.08,.14,night);
      box(x,z-d*.19,5.84,1.82,.13,.13,d<0?mint:amber,'light');
      if(Math.abs(x)>1){
        bar(x,z,1.9,x,z-d*.48,4.9,.32,.3,titanium);
        box(x,z-d*.42,3.4,.11,1.88,.11,d<0?mint:amber,'light');
      }
    }
    for(let j=0;j<3;j++)for(const side of [-1,1]){
      const x=side*(1.85+j*.31),z=d*(13.65-j*.22);
      bar(x,z,0,x,z,3.4,.32,.32,night);
      bar(x,z,3.4,x*.62,z,4.3,.32,.32,steel);
      bar(x*.62,z,4.3,0,z,4.3,.32,.32,titanium);
      box(x-side*.18,z,2.1,.054,2.27,.09,d<0?mint:amber,'light');
    }
  }
  for(const [x,z,r] of bulkheads){
    disc(x,z,3.5,r*.77,7,steel);
    for(let i=0;i<8;i++){
      const a=i*tau/8;
      box(x+Math.sin(a)*.94,z+Math.cos(a)*.94,3.45,.25,6.84,.25,i%2?night:titanium);
      box(x+Math.sin(a),z+Math.cos(a),3.4,.16,4.7,.16,z<0?mint:amber,'light');
    }
    for(const h of [.27,.82,1.2,5.68,6.12,6.7]){
      disc(x,z,h,r,.28,night);ring(x,z,h+.13,r,h<1||h>6?amber:titanium);
    }
  }
  disc(0,10,.055,1.74,.11,night);ring(0,10,.111,1.66,amber);
  for(let i=0;i<24;i++){
    const a=i*tau/24;
    piece('box',Math.sin(a)*1.43,10+Math.cos(a)*1.43,.12,.13,.05,.22,i%3===0?white:steel,'light',-a);
  }
  fixed.end();
  function draw(renderer,hud,d,w,h,motion){
    const t=motion?d.t:0,s=Math.sin(d.yaw),c=Math.cos(d.yaw);
    const at=(right,front,height)=>[d.x+right*c+front*s,d.z+right*s-front*c,height];
    const third=d.camera==='third';
    let back=0;
    if(third)for(let n=.15;n<=3.6;n+=.15){
      if(blocked(d.x-n*s,d.z+n*c,.14))break;
      back=n;
    }
    const pitch=d.pitch;
    const bob=motion?.029*Math.sin(d.step*2):0;
    const elevated=1.57+back*.32+bob;
    camera.position.set(d.x-back*s,elevated,d.z+back*c);
    camera.fov=(w<h?86:69)+(motion&&d.dash>.86?7:0);
    camera.aspect=w/h;camera.updateProjectionMatrix();
    camera.lookAt(d.x+8*s,1.53+Math.tan(pitch)*8,d.z-8*c);
    rim.color.set(d.late?'#ff3265':'#ff8933');
    wash.intensity=1.72+Math.sin(t*2)*.16;
    const {piece,bar,disc,ring,glow,shade}=live;
    const sphere=(x,z,h,r,color,material='metal')=>piece('sphere',x,z,h,r,r,r,color,material);
    const tint=d.cells.length?amber:mint;
    const berth=Math.min(1,Math.max(0,Math.hypot(d.x,d.z-10)-1.45));
    const ballY=.9-(1-berth)*1.7;
    sphere(0,10,ballY,.78,titanium);
    for(const a of [-1,0,1])ring(0,10,ballY+a*.36,a?.7:.79,tint);
    ring(0,10,.15,1.25+.12*Math.sin(5*t),tint);glow(0,10,.24,4,tint);
    for(const cell of d.cells){
      const {x,z}=cell,y=1.18+.12*Math.sin(2.75*t+x);
      disc(x,z,.1,.94,.16,steel);ring(x,z,.2,.78,mint);glow(x,z,.32,4,'#26e9bf');
      disc(x,z,y,.32,1,mint,'light','stud');
      for(const a of [-1,1]){
        disc(x,z,y+a*.5,.43,.19,night,'metal','stud');
        ring(x,z,y+a*.42,.41,white);disc(x,z,y+a*.63,.25,.13,titanium);
      }
      for(let i=0;i<4;i++){
        const q=i*tau/4+t;
        disc(x+Math.cos(q)*.36,z+Math.sin(q)*.36,y,.047,1,steel,'metal','stud');
      }
      for(const a of [-1,1])bar(x+a*.31,z,2.8,x,z,2.5,.09,.08,mint,'light');
    }
    for(const e of d.drones){
      const color=e.hurt>d.t-.1?white:e.fire-d.t<.4?'#ffbe42':coral;
      const yaw=Math.atan2(d.x-e.x,d.z-e.z);
      fighter(live,e.x,e.z,e.h,.82,e.i%2?'gunner':'rammer',color,-yaw);
      sphere(e.x,e.z,e.h,.33,night);
      sphere(e.x+Math.sin(yaw)*.31,e.z+Math.cos(yaw)*.31,e.h,.16,color,'light');
      shade(e.x,e.z,3);
      for(let i=0;i<e.hp;i++)piece('box',e.x-.31+i*.21,e.z,e.h+.75,.17,.051,.094,color,'light');
    }
    for(const o of d.orbs){
      sphere(o.x,o.z,o.h,.17,coral,'light');
      bar(o.x,o.z,o.h,o.x-.08*o.vx,o.z-.08*o.vz,o.h,.06,.06,white,'light');
      glow(o.x,o.z,.063,1.9,'#ff2618');
    }
    for(const b of d.blasts)for(let i=0;i<15;i++){
      const r=(d.t-b.time)*5,a=i*2.4;
      const x=b.x+r*Math.sin(a),z=b.z+r*Math.cos(a);
      bar(x,z,b.h+r*Math.cos(i*7),x+.14*Math.sin(a),z+.14*Math.cos(a),b.h+r*Math.cos(i*7)+.14,.07,.08,i%3?amber:mint,'light');
    }
    for(const l of d.traces)bar(l.x,l.z,l.h,l.u,l.v,l.y,.043,.05,mint,'light');
    if(back>.65){
      const run=Math.min(1,Math.hypot(d.vx,d.vz)/5);
      for(const a of [-1,1]){
        const k=a*Math.sin(d.step*1.9)*.29*run;
        bar(...at(a*.16,0,.8),...at(a*.18,k*.52+.09,.42),.21,.25,steel);
        bar(...at(a*.18,k*.52+.09,.42),...at(a*.17,k,.14),.18,.23,night);
        bar(...at(a*.17,k,.12),...at(a*.17,k+.12,.12),.22,.2,steel);
        sphere(...at(a*.32,0,1.28),.19,titanium);
        bar(...at(a*.32,0,1.28),...at(a*.33,.43,1.1),.18,.22,steel);
      }
      disc(d.x,d.z,.82,.30,.065,amber,'light','stud');
      for(const j of [-1,1]){
        sphere(...at(.29*j,.018,1.58),.088,steel);
        disc(...at(.2*j,-.09,1.38),.048,.19,amber,'metal','stud');
        bar(...at(.26*j,.02,.81),...at(.34*j,.04,1.29),.08,.09,amber);
      }
      disc(d.x,d.z,1.02,.33,.64,steel,'metal','stud');
      sphere(...at(0,0,1.62),.295,titanium);ring(d.x,d.z,1.6,.294,mint);
      for(const a of [-1,1]){
        disc(...at(a*.16,-.29,1.12),.116,.55,night,'metal','stud');
        disc(...at(a*.16,-.29,1.12),.121,.28,amber,'light','stud');
      }
      shade(d.x,d.z,1.7);
    }
    const kick=d.heat*.85;
    const grip=(a,n,y)=>at(a+.29,n-kick,y+Math.tan(pitch)*(n+.15));
    bar(...grip(0,.28,1.13),...grip(0,.88,1.29),.24,.22,night);
    for(const a of [-1,1]){
      bar(...grip(a*.1,.39,1.21),...grip(a*.1,.78,1.31),.075,.1,titanium);
      bar(...grip(a*.08,.48,1.28),...grip(a*.08,.81,1.35),.026,.034,mint,'light');
    }
    for(let i=0;i<5;i++){
      const u=.35+i*.07;
      bar(...grip(-.074,u,1.18+i*.018),...grip(.074,u,1.18+i*.018),.028,.044,i===0?amber:steel);
    }
    sphere(...grip(0,1.05,1.31),.069+kick,mint,'light');
    live.end();renderer.render(scene,camera);
    overlay(hud,d,w,h);
  }
  return {draw,destroy(){fixed.destroy();live.destroy();}};
}

function overlay(ctx,d,w,h){
  const size=Math.min(118,w*.22,h*.25),r=size/2,m=w-r-12,b=h-r-15;
  if(d.t-d.hurt<.29){
    ctx.strokeStyle='#ff374a9c';ctx.lineWidth=14;ctx.strokeRect(0,0,w,h);
  }
  ctx.fillStyle='#031528d9';ctx.fillRect(m-r,b-r,size,size);
  ctx.strokeStyle='#87b3c2';ctx.lineWidth=1;ctx.strokeRect(m-r,b-r,size,size);
  const point=(p,tint,radius)=>{
    ctx.fillStyle=tint;ctx.beginPath();ctx.arc(m+p.x*size/30,b+p.z*size/30,radius,0,tau);ctx.fill();
  };
  for(const [x,z] of bulkheads)point({x,z},'#607496',size*.048);
  for(const c of d.cells)point(c,mint,4);
  for(const e of d.drones)point(e,coral,2);
  point(hatch,amber,4);
  const x=m+d.x*size/30,z=b+d.z*size/30;
  ctx.strokeStyle=white;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,z);
  ctx.lineTo(x+Math.sin(d.yaw)*8,z-Math.cos(d.yaw)*8);ctx.stroke();point(d,white,3);
  ctx.beginPath();ctx.arc(w/2,h/2,7,0,tau);ctx.stroke();ctx.fillStyle=mint;ctx.fillRect(w/2-1,h/2-1,2,2);
  const dest=goal(d),a=Math.atan2(dest.x-d.x,d.z-dest.z)-d.yaw;
  const y=w<610?67:79,px=w/2;
  ctx.fillStyle='#071532eb';ctx.fillRect(px-123,y-19,246,33);
  word(ctx,d.respawn?'SUIT RESTART':(d.cells.length?'COLLECT FUEL':'RETURN TO BALL')+'    '+Math.ceil(Math.hypot(d.x-dest.x,d.z-dest.z))+' M',px+12,y+2,12,white,1);
  ctx.save();ctx.translate(px-99,y-3);ctx.rotate(a);ctx.fillStyle=d.cells.length?mint:amber;
  ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(8,7);ctx.lineTo(0,4);ctx.lineTo(-8,7);ctx.fill();ctx.restore();
  if(w>675){
    ctx.fillStyle='#010d20c9';ctx.fillRect(w/2-273,h-42,546,26);
    word(ctx,'WASD   MOVE     •     DRAG   AIM     •     X   AUTO FIRE     •     SPACE   DASH     •     V   VIEW',w/2,h-24,11,white,.7);
  }else if(d.t<6){
    ctx.fillStyle='#04172be6';ctx.fillRect(10,h-65,Math.min(183,w*.56),52);
    word(ctx,'LEFT    /    DRAG TO MOVE',Math.min(100,w*.32),h-44,10,mint,0);
    word(ctx,'RIGHT    /    AIM + FIRE',Math.min(100,w*.32),h-26,10,white,0);
  }
}

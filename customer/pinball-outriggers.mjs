// Physical assemblies anchored outside the live playing lane. The wave
// mechanics, switch lights and moving pickup all use the same rail samples.
import {skyway} from './pinball-skyways.mjs';
const tau=Math.PI*2,steel='#8797a2',white='#ffedcf',carbon='#101828',
  brass='#ffaf54',indigo='#483469',nickel='#d2dbcf',orange='#ff582c',blue='#37bcff';

// Rotational surfaces allow the reflector, tapered nozzle and suspension
// crystal to be instanced like the rest of the deck hardware.
function turned(T,n,profile,flat=false){
  const positions=[],idx=[];
  for(const [r,z] of profile){
    for(let j=0;j<n;j++){
      const q=j*tau/n;positions.push(r*Math.cos(q),z,r*Math.sin(q));
    }
  }
  for(let i=1;i<profile.length;i++)for(let j=0;j<n;j++){
    const a=(i-1)*n+j,b=(i-1)*n+(j+1)%n;idx.push(a,a+n,b,a+n,b+n,b);
  }
  let geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setIndex(idx);
  if(flat)geo=geo.toNonIndexed();
  geo.computeVertexNormals();return geo;
}

export function hardwareGeometry(T){
  return {
    dish:turned(T,48,[[.001,0],[.14,.01],[.43,.082],[.71,.23],[.92,.37],[1,.456],[.999,.49],[.96,.47],[.72,.31],[.49,.202],[.18,.14],[.001,.124]]),
    jet:turned(T,12,[[.001,-.5],[.59,-.5],[.78,-.39],[1,.31],[1,.46],[.91,.5],[.88,.45],[.62,-.32],[.001,-.32]],true),
    gem:turned(T,6,[[.001,-.55],[.84,-.13],[1,.17],[.68,.36],[.001,.59]],true)
  };
}

function railings(b,ramp,d){
  const {bar,piece,disc}=b,{path3d:wire,metal,tint}=ramp;
  const at=(p,k,z)=>[223+d*(p.x-223+k*p.nx),p.y+k*p.ny,p.lift+z];
  let pier;
  for(let i=1;i<wire.length;i++){
    const u=wire[i-1],v=wire[i];
    for(const k of [-10,10]){
      bar(...at(u,k,2.7),...at(v,k,2.7),3.5,4.5,k===-10?nickel:brass);
      bar(...at(u,k,5.3),...at(v,k,5.3),1.5,1.1,k===-10?metal:tint,'light');
    }
    if(i%3===1){
      bar(...at(u,-11,0),...at(u,11,0),2.2,2.6,steel);
      bar(...at(u,-9,1),...at(u,9,1),1.1,1,carbon);
    }
    if(i%9===5&&u.lift>22){
      const [x,y,z]=at(u,-12,0);
      const [xx,yy]=at(u,-22,0);
      bar(xx,yy,-16,x,y,z,4,5,steel);
      disc(x,y,z+4,3.6,5,carbon,'metal','stud');
      disc(x,y,z+7,2.7,1,white,'light','stud');
      disc(xx,yy,-16,12,7,carbon,'metal','stud');
      // Every support foot returns to the hull, even on the outer loop.
      if(pier)bar(...pier,xx,yy,-16,9,8,steel);
      if(pier)bar(pier[0],pier[1],-11,xx,yy,-11,1.8,2,metal,'light');
      pier=[xx,yy,-16];
      bar(xx,yy,-19,223-d*149,yy,-30,10,7,carbon);
    }
  }
  for(const k of [-1,1]){
    const x=223+d*(wire[0].x-223+13*k),y=wire[0].y;
    bar(x+k*d*7,y+21,1,x,y,5,4,5,nickel);
    bar(x+k*d*7,y+21,4,x,y,8,2,2,metal,'light');
    disc(x,y,6,4,12,carbon);disc(x,y,13,3.4,2,tint,'light');
  }
}

// A two-axis listening array, with parabolic face, feed tripod, gimbal
// cage and tessellated indigo photovoltaic wings.
function observatory(b,x,y,z,r,d){
  const {disc,bar,ring,piece,glow}=b;
  const R=r/50;
  disc(x,y,z-19,r*1.05,27,carbon,'metal','stud');
  disc(x,y,z-8,r*.98,17,brass);
  disc(x,y,z-1,r*.94,12,carbon);
  ring(x,y,z+8,r*.86,'#2bdace');
  piece('dish',x,y,z+3,r*.8,r*.94,r*.8,'#f5e7c8');
  ring(x,y,z+r*.46+3,r*.799,brass,'metal');
  ring(x,y,z+r*.23+4,r*.407,'#46647a','metal');
  for(let j=0;j<12;j++){
    const q=tau*j/12,c=Math.cos(q),s=Math.sin(q);
    const arm=(l,h)=>[x+c*l*r,y+s*l*r,z+3+r*h];
    bar(...arm(.41,.188),...arm(.775,.449),1.2,1.6,'#68595a');
    if(j%4===0)bar(...arm(.7,.411),...arm(0,.89),3.2*R,3*R,carbon);
    piece('box',...arm(.96,.118),8*R,4,6*R,j%3?steel:white,'metal',q);
  }
  disc(x,y,z+.9*r,7*R,10*R,carbon);
  disc(x,y,z+.94*r,5*R,5*R,'#72ffe0','light');
  glow(x,y,z+r,76*R,'#27e3dd');
  for(const k of [-1,1]){
    const py=y+k*(r+26);
    bar(x,y,z-16,x,py,z-10,11,18,brass);
    piece('box',x,py,z-11,90*R,10,40,'#8eb0bf');
    for(let n=0;n<6;n++)for(let m=0;m<2;m++){
      const xx=x+(n-2.5)*14.2*R,yy=py+(m-.5)*18;
      piece('box',xx,yy,z-4,13.4*R,4,16.5,n%3?'#1a3559':'#3c509a');
      piece('box',xx,yy,z-1,11*R,1,1,m?'#529ebc':'#6fe5e2','light');
    }
    bar(x+d*r,py-k*17,z-2,x+d*r,py+k*22,z-2,3,4,brass);
  }
}

function casting(b,x,y,z,r,d){
  const {disc,ring,piece,bar,glow}=b;
  piece('box',x,y,z-21,r*1.91,42,200,'#442129');
  for(const sign of [-1,1]){
    const X=x+sign*r*.82;
    bar(X,y-92,z+1,X,y+90,z+1,14,6,carbon);
    bar(X,y-87,z+4,X,y+88,z+4,7,4,orange,'light');
    for(let j=-3;j<=3;j++){
      const yy=y+j*23;
      piece('box',X,yy,z+8,r*.47,9,8,steel,'metal',-.35*d);
    }
  }
  for(const k of [-1,1]){
    const xx=x+k*14;
    piece('jet',xx,y-72,z+9,12,29,12,'#9c573d');
    disc(xx,y-72,z+20,10,3,orange,'light');ring(xx,y-72,z+23,11,brass);
    glow(xx,y-72,z+19,63,orange);
  }
  piece('jet',x,y,z+7,r,38,r,'#512b24');
  ring(x,y,z+25,r*.98,brass,'metal');disc(x,y,z+14,r*.8,14,'#ff8a37','light');
  disc(x,y,z+21,r*.39,9,'#ffdc6d','light');ring(x,y,z+24,r*.7,orange);
  glow(x,y,z+22,2.89*r,'#ff4b14');
  for(let i=0;i<14;i++){
    const q=i*tau/14;
    piece('box',x+Math.cos(q)*r*.98,y+Math.sin(q)*r*.98,z+26,14,10,8,i%2?'#562d24':'#b37f62','metal',q);
  }
  for(let j=0;j<7;j++)piece('box',x,y+r+11+j*6,z+7,r,7,3,j%3?steel:brass);
}

function sanctuary(b,x,y,z,r,d){
  const {piece,bar,disc,ring,glow}=b;
  disc(x,y,z-7,r,20,carbon,'metal','stud');
  ring(x,y,z+4,r*.84,'#9353e7');
  for(let j=0;j<6;j++){
    const q=j*tau/6;
    const spine=(k,h)=>[x+r*k*Math.cos(q),y+r*k*Math.sin(q),z+h];
    bar(...spine(.6,2),...spine(1.2,13),9,8,indigo);
    bar(...spine(.65,6),...spine(1.28,18),2,2,'#c5cafa','light');
    disc(...spine(.67,7),4,4,nickel,'metal','stud');
  }
  for(const k of [-1,1]){
    for(const n of [0,1]){
      const dx=x+d*(r*.8-n*18),dy=y+k*(r*1.35+13*n);
      bar(x,y,z-14,dx,dy,z+12,10,8,steel);
      b.pose('gem',dx,dy,z+17,r*.37,r*1.64,r*.31,n?'#b1d0f6':'#a080fb','prism',k*1.31,-k*d*.46,.1);
      bar(dx-6*d,dy-9*k,z+32,dx+13*d,dy+19*k,z+28,2,2,n?'#7ff5ff':'#ffaeff','light');
      glow(dx,dy,z+14,r*2.7,'#5e39e8');
    }
  }
  piece('gem',x,y,z+31,r*.62,r*1.38,r*.62,'#6c4d98','prism');
  ring(x,y,z+39,r*.69,'#e5afff');glow(x,y,z+58,2*r,'#8c4fee');
}

// Wing hardware sits outside each rail. The lower antenna mast, hot
// crucible or iris shares its construction and animation with the bow.
function mounts(id,upper,fn){
  for(const d of [-1,1]){
    if(upper){
      fn(223+d*294,-877,9,47,d);
      fn(223+d*376,-338,4,58,d);
    }else{
      fn(240+d*(id==='nightglass'?395:351),id==='nightglass'?203:309,40,54,d);
    }
  }
}
export function makeOutriggers(b,id,upper=true){
  const ramp=skyway(id);
  if(!ramp)return;
  const attach=id==='lantern'?observatory:id==='copperwake'?casting:sanctuary;
  mounts(id,upper,(x,y,z,r,d)=>{
    if(upper){
      b.bar(x-d*123,y,-29,x,y,-18,112,28,carbon);
      for(const sign of [-1,1])b.bar(x-d*99,y+sign*65,-12,x,y+sign*91,z-12,19,15,steel);
    }
    attach(b,x,y,z,r,d);
  });
  if(!upper)return;
  for(const d of [-1,1]){
    const x=223+d*308;
    b.bar(223+d*114,-519,-36,x,-581,-32,68,24,carbon);
    b.bar(x,-584,-32,x,-477,-18,32,18,steel);
    railings(b,ramp,d);
  }
}

function spin(b,id,x,y,z,r,d,t){
  const {piece,glow,bar,disc,pose}=b;
  if(id==='lantern'){
    const q=t*.9*d;
    for(const k of [-1,1]){
      const dx=Math.cos(q)*r*.94*k,dy=Math.sin(q)*r*.94*k;
      piece('box',x+dx,y+dy,z+17,r*.22,6,7,'#4cfddb','light',q);
      glow(x+dx,y+dy,z+21,r*.87,'#44edcf');
    }
  }else if(id==='copperwake'){
    for(let n=0;n<9;n++){
      const q=d*t*1.55+n*tau/9;
      piece('box',x+Math.cos(q)*r*.62,y+Math.sin(q)*r*.62,z+29,r*.7,7,r*.2,'#442a2a','metal',q+.43);
    }
    const f=.5+.5*Math.cos(t*3.2+d);
    disc(x,y,z+25+f*11,r*.295,15,'#71362d','metal','stud');
    disc(x,y,z+34+f*11,r*.209,3,'#ffdb67','light','stud');
    glow(x,y,z+45,r*(1.65+f*.8),'#ff6d12');
    for(let n=0;n<9;n++){
      const t0=(t*1.19+n*.61)%1;
      const u=x+Math.sin(n*93+t0)*r*.65;
      bar(u,y-72-t0*20,z+18+t0*70,u+d*3,y-73-t0*24,z+26+t0*70,1.5,1.7,t0<.64?brass:orange,'light');
    }
  }else{
    const q=t*d*.7,y0=z+51+Math.cos(t*1.6+x)*6;
    pose('ring',x,y,y0,r*.77,r*.77,r*.77,'#9fedff','light',.69,q,.31);
    for(const n of [0,1,2]){
      const a=q+n*tau/3,xx=x+Math.cos(a)*r*.86,yy=y+Math.sin(a)*r*.86;
      pose('gem',xx,yy,y0,6,25,6,'#a6d5ff','metal',-.45,-a,.73);
      glow(xx,yy,y0,29,'#9467ff');
    }
  }
}

export function lightOutriggers(b,id,t,s,label,upper=true){
  const ramp=skyway(id);
  if(!ramp)return;
  mounts(id,upper,(x,y,z,r,d)=>spin(b,id,x,y,z,r,d,t));
  if(!upper)return;
  for(const d of [-1,1]){
    const wire=ramp.path3d;
    const lit=s.orbit?.ramp===id&&d===(s.orbit.side?-1:1);
    const open=s[d===1?'left':'right']>.55;
    for(let j=0;j<6;j++){
      const p=wire[Math.floor((t*.72+j/6)%1*wire.length)];
      b.glow(223+d*(p.x-223),p.y,p.lift+8,lit?59:33,lit?white:ramp.tint);
    }
    if(open&&!s.fleet.departure){
      const x=223-d*147;
      b.glow(x,-195,12,82,ramp.tint);
      b.ring(x,-195,8,24,ramp.metal);
    }
  }
  if(s.spine?.ramp?.until>s.t){
    label(s.spine.ramp.combo?'CROSSOVER   +   NOVA':ramp.award.toUpperCase(),223,-700,42,14,white);
  }
}

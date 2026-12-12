import {commands} from './pinball-command.mjs';

const tau=Math.PI*2,pi=Math.PI;
const alloy='#d4dbcf',ink='#10152c',gold='#db853e',slate='#48516a',pearl='#fff1d7';
const clamp=x=>Math.max(0,Math.min(1,x));
const paint=[
  {shell:'#e5ce9d',rim:'#ffc270',accent:'#d16a32',trim:'#163c4c',glaze:'#166786'},
  {shell:'#8a4c42',rim:'#ffaf5a',accent:'#c84128',trim:'#2c3441',glaze:'#771f18'},
  {shell:'#afa1d1',rim:'#ffd6ab',accent:'#923489',trim:'#301a52',glaze:'#42165e'}
];

// A series of changing chine profiles, in nose-to-tail order. The sloping
// sections produce hard light breaks along hull edges without a texture
// atlas. Each design reuses these stampings across its moving assemblies.
function stamping(T,sections){
  const pts=[],n=8,faces=[];
  for(const [z,r,h,offset=0] of sections){
    for(const [x,y] of [[-.57,1],[.57,1],[.93,.49],[1,-.11],[.6,-.73],[-.6,-.73],[-1,-.11],[-.93,.49]]){
      pts.push(x*r,offset+h*y,z);
    }
  }
  for(let i=1;i<sections.length;i++)for(let j=0;j<n;j++){
    const a=(i-1)*n+j,b=(i-1)*n+(j+1)%n;
    faces.push(a,a+n,b,b,a+n,b+n);
  }
  for(let i=1;i<n-1;i++){
    const u=n*(sections.length-1);
    faces.push(0,i,i+1,u,u+i+1,u+i);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  g.setIndex(faces);
  const geo=g.toNonIndexed();
  geo.computeVertexNormals();return geo;
}
// Convex facets of the laminated outer vanes. The centre ridge
// catches a different reflection from the sunk border when the foil opens.
function foil(T,side){
  const vertices=[[.48,-.49,.4],[0,0,0],[.13,-.51,.05],[.57,-.92,.11],[1,-1,.18],
    [.89,-.43,.035],[.59,-.12,.035],[.29,.04,0]];
  const faces=[];
  for(let i=1;i<vertices.length;i++){
    const j=i===vertices.length-1?1:i+1;
    faces.push(0,...(side>0?[j,i]:[i,j]));
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices.flatMap(([x,z,y])=>[side*x,y,z]),3));
  geometry.setIndex(faces);
  const geo=geometry.toNonIndexed();geo.computeVertexNormals();return geo;
}
export function commandGeometry(T){
  return {
    foilL:foil(T,-1),foilR:foil(T,1),
    beak:stamping(T,[[-.5,.2,.25,0],[-.24,.51,.4],[.05,.47,.5,.03],[.33,.25,.2,-.05],[.5,.067,.05,-.19]]),
    cowl:stamping(T,[[-.5,.26,.24],[-.39,.47,.38],[-.04,.5,.5],[.33,.5,.39],[.5,.31,.21]]),
    scute:stamping(T,[[-.5,.43,.24,-.1],[-.26,.5,.3],[-.06,.37,.43],[.5,.015,.014,.45]]),
    shard:stamping(T,[[-.5,.07,.08],[-.13,.5,.44],[.115,.32,.36,.1],[.5,.014,.05,.11]])
  };
}

function plume(b,x,y,z,r,t,c,hot){
  const run=r*(3.15+.37*Math.cos(t*26+x));
  b.pose('jet',x,y,z,r,1.35*r,r,ink,'metal',-pi/2);
  b.pose('ring',x,y-r*.58,z,r,.7*r,r,alloy,'metal',-pi/2);
  b.pose('ring',x,y-r*.64,z,r*.83,r*.91,r*.83,c,'light',-pi/2);
  b.pose('shard',x,y-run*.38,z,1.57*r,r,run,hot,'glass',0,pi);
  b.piece('shard',x,y-run*.33,z,.79*r,r*.8,run*.74,c,'light',pi);
  b.glow(x,y-run*.43,z,r*5.8,hot);
}
function turbine(b,x,y,z,r,t,p,c,flash,exposed=false){
  const {disc,piece,ring,glow}=b;
  disc(x,y,z,r,6,p.trim,'metal','stud');
  disc(x,y,z+4,r*.93,4,p.rim);
  disc(x,y,z+6,r*.87,3,ink);
  ring(x,y,z+8,r*.985,flash?pearl:p.rim,'metal');
  for(let n=0;n<12;n++){
    const u=t+n*tau/12,a=Math.cos(u),v=Math.sin(u);
    piece('beak',x+a*r*.68,y+v*r*.68,z+7,.19*r,.17*r,.42*r,n%3?slate:p.shell,'metal',u-.68);
    if(n%3===0)piece('box',x+a*r*.87,y+v*r*.87,z+9,.15*r,1.25,1.1,c,'light',u+pi/2);
  }
  disc(x,y,z+8,r*.56,3,p.glaze,'metal','stud');
  ring(x,y,z+10,r*.49,exposed?pearl:c);
  disc(x,y,z+11,r*.32,4,c,'light','stud');
  piece('gem',x,y,z+13,r*.33,r*.29,r*.33,flash||exposed?pearl:c,'light',-t);
  glow(x,y,z+15,r*(flash?3:2),c);
}
function linkage(b,e,p,z,c,t){
  const {bar,piece,disc}=b;
  const x=e.x,y=e.y,k=p.side,s=paint[e.flag],u=p.x,v=p.y;
  const a=Math.atan2(v-y,u-x);
  const hx=x+(u-x)*.59,hy=y+(v-y)*.45-12;
  for(const side of [-1,1]){
    bar(x+k*12,y+side*10,z,hx,hy+side*8,z+7,7,8,s.trim);
    bar(hx,hy+side*8,z+7,u,v+side*9,z,5,5,alloy);
    bar(x+k*28,y+side*11,z+7,hx,hy+side*9,z+9,1.2,1.4,c.eye,'light');
    bar(hx,hy+side*9,z+9,u-k*17,v+side*10,z+7,1.35,1,c.tint,'light');
  }
  piece('cowl',hx,hy,z+5,25,8,26,s.accent,'metal',a+.5*pi);
  disc(hx,hy,z+10,8.5,3.1,s.trim,'metal','stud');
  disc(hx,hy,z+12,5.5,2,s.rim,'metal','stud');
  b.ring(hx,hy,z+13,4.7,c.eye);
  if(e.flag===0){
    const wave=Math.cos(e.age*2)*.18;
    for(let n=0;n<4;n++){
      const alpha=k*(-2.6+n*.26+wave);
      const r=31+n*7;
      const fx=hx-Math.sin(alpha)*r*.5,fy=hy+Math.cos(alpha)*r*.5;
      piece('scute',fx,fy,z,16,8,r,n%2?s.rim:s.shell,'metal',alpha);
      piece('scute',fx,fy,z+1,11,9,r*.89,s.glaze,'metal',alpha);
      piece('scute',fx,fy,z+3,1,4,r,c.eye,'light',alpha);
    }
  }
  if(e.flag===1){
    const lift=3.3*Math.sin(t*4);
    const gx=(x+hx)*.5;
    piece('cowl',gx,y-6,z+1,27,17,57,s.trim);
    for(let i=0;i<6;i++)piece('cowl',gx,y+i*6.3-21,z+8+Math.cos(t*3+i),24,5,4,i%2?s.accent:slate);
    bar(gx-k*5,y-17,z+12,gx-k*5,y+lift+4,z+13,2,1,c.eye,'light');
    bar(gx+k*6,y-13,z+13,gx+k*6,y+lift+18,z+15,3,2,gold);
  }
  if(e.flag===2){
    for(let i=0;i<4;i++){
      const flare=Math.cos(2*t+i*.42)*.11;
      const alpha=k*(i<2?-2.3-i*.31+flare:-.76+.39*(i-2)-flare);
      const length=[96,73,69,52][i];
      const fx=hx-Math.sin(alpha)*length*.32,fy=hy+Math.cos(alpha)*length*.32;
      const depth=z+3-i*2;
      piece('shard',fx,fy,depth,36,11,length,s.trim,'metal',alpha);
      piece('shard',fx,fy,depth+3,31,9,length*.92,i%2?s.glaze:s.accent,'prism',alpha);
      piece('shard',fx,fy,depth+5.2,16,5,length*.79,s.shell,'metal',alpha);
      piece('shard',fx,fy,depth+7.4,3.2,4,length*.78,i%2?c.tint:c.eye,'light',alpha);
    }
  }
}
function vanes(b,e,p,z,t,c){
  const {piece,bar,disc,ring,glow}=b;
  const k=p.side,s=paint[e.flag],x=p.x,y=p.y;
  const tx=p.outer.x,ty=p.outer.y;
  const dz=p.radius+4;
  if(e.flag===0){
    // Gliding bank of five gold feathers with a filigree sun disc.
    const tilt=ty-y+20;
    for(let j=4;j>=0;j--){
      const angle=k*(2.11+.183*j);
      const l=61+Math.sin(j*.85)*16;
      const sx=x+k*(30-4*j),sy=y-4-j*6+tilt*.62;
      piece('scute',sx,sy,z+6+j,19,12,l,ink,'metal',-angle);
      piece('scute',sx,sy,z+8+j,16,10,l*.98,gold,'metal',-angle);
      piece('scute',sx,sy,z+10+j,12,7,l*.94,j%2?alloy:s.shell,'metal',-angle);
      piece('scute',sx,sy,z+12+j,2.4,4,l*.83,c.eye,'light',-angle);
    }
    bar(x,y,z+3,tx,ty,z+15,16,11,s.trim);
    disc(tx,ty,z+14,14,7,s.rim,'metal','stud');
    disc(tx,ty,z+18,11,3,ink);ring(tx,ty,z+21,9.1,c.tint);
    piece('gem',tx,ty,z+21,7,10,7,s.glaze,'metal',t*.74);
    glow(tx,ty,z+24,28,c.tint);
  }else if(e.flag===1){
    // Red foundry presses. Telescoping chrome pistons meet the moving
    // hazard-striped block and a glowing U-shaped shoe.
    const dx=x+32*k,dy=y-35;
    piece('cowl',dx,dy,z+2,41,29,58,s.trim);
    piece('cowl',dx,dy-6,z+5,37,26,41,s.accent);
    plume(b,dx,dy-32,z+3,13,t,c.eye,c.hot);
    for(const j of [-1,1]){
      bar(dx+j*7,dy,z+2,tx+j*6,ty,z+7,8,9,slate);
      bar(dx+j*7,dy,z+8,tx+j*6,ty,z+12,5,6,alloy);
    }
    for(let j=0;j<4;j++){
      piece('box',dx,dy+9*j-16,z+14,29,6,6,j===2?ink:s.trim);
      piece('box',dx,dy+9*j-15,z+18,19,2,1.5,c.hot,'light');
    }
    piece('cowl',tx,ty,z+11,38,23,39,s.trim);
    piece('cowl',tx,ty,z+14,34,22,34,s.accent);
    for(let j=0;j<4;j++)piece('box',tx+(j-1.5)*7,ty+3,z+25,4,2,14,j%2?ink:s.rim,'metal',-.45*k);
    bar(tx-16*k,ty,z+6,tx-11*k,ty+16,z+7,5,10,gold);
    bar(tx-11*k,ty+15,z+7,tx+10*k,ty+15,z+7,3,5,c.eye,'light');
  }else{
    const sx=x-k*22,sy=y+4;
    const shape=k>0?'foilR':'foilL',l=82,h=Math.max(42,y-ty+34);
    // A dark perimeter and champagne inlay isolate each wing from the
    // other blue and violet lights. Both sides sweep about the same pin.
    piece(shape,sx,sy,z+4,l,15,h,ink);
    piece(shape,sx+1*k,sy-1,z+6,l*.96,14,h*.965,s.rim);
    piece(shape,sx+4*k,sy-4,z+8,l*.86,17,h*.853,s.glaze);
    piece(shape,sx+8*k,sy-7,z+10,l*.76,19,h*.74,s.accent,'prism');
    for(let i=0;i<6;i++){
      const x1=sx+k*(i*7+27),y1=sy-h*(.32+i*.094);
      bar(sx,sy,z+13,x1,y1,z+17,2,2,ink);
      bar(x1,y1,z+17,sx+k*(.61+.06*i)*l,sy-(.17+.145*i)*h,z+14,1.24,1.6,i%3===0?c.eye:s.rim,'light');
    }
    for(let j=0;j<3;j++){
      const angle=k*(-.93+.16*j);
      piece('shard',sx+k*(41-j*11),sy+13,z+4-j*4,23,9,77-j*6,s.trim,'metal',angle);
      piece('shard',sx+k*(41-j*11),sy+13,z+5-j*4,17,9,73-j*6,j%2?s.rim:s.accent,'metal',angle);
      piece('shard',sx+k*(41-j*11),sy+13,z+7-j*4,3,11,64-j*6,c.tint,'light',angle);
    }
    disc(tx,ty,z+19,13,6,s.trim,'metal','stud');
    ring(tx,ty,z+24,11,s.rim,'metal');
    piece('gem',tx,ty,z+25,9,8,9,c.tint,'light',t*1.44);
    piece('gem',tx,ty,z+26,4,11,7,ink,'metal',t*.89);
    glow(tx,ty,z+26,25,c.tint);
  }
}
function nacelle(b,e,p,z,t,g,c){
  const k=p.side,r=p.radius,x=p.x,y=p.y;
  const s=paint[e.flag],hit=g.elapsed-p.spark<.09;
  const primed=p.ready>=g.elapsed;
  const lamp=primed?c.hot:hit?pearl:c.tint;
  const {piece,bar,disc,ring,glow}=b;
  b.shade(x,y,3.2*r);
  linkage(b,e,p,z,c,t);
  vanes(b,e,p,z,t,c);
  const outer=e.flag===1?1.2:1;
  piece('cowl',x,y-5,z,2.26*r,23,63*outer,s.trim);
  piece('cowl',x,y-8,z+4,1.94*r,27,56*outer,s.shell);
  for(let i=0;i<3;i++){
    const fx=x+k*(r+2+i*3);
    piece('scute',fx,y+i*5,z+1,8,9,38-i*7,s.accent,'metal',-.25*k);
    piece('box',fx,y-7+i*5,z+5,2,2,11,c.eye,'light',-.25*k);
  }
  plume(b,x,y-r*1.26,z,r*.54,t,c.eye,c.tint);
  turbine(b,x,y,z+11,r,t*2.35*k,s,lamp,hit);
  // The sockets are the targets. Their dials deplete independently.
  for(let n=0;n<9;n++){
    const a=(n-4)*.26+pi/2;
    piece('box',x+Math.cos(a)*(r+3),y+Math.sin(a)*(r+3),z+22,3.7,1.68,2.4,
      n<p.hp/p.max*9?lamp:ink,n<p.hp/p.max*9?'light':'metal',a+pi/2);
  }
  if(primed){
    const ratio=clamp((g.elapsed-p.warning)/(p.ready-p.warning));
    ring(x,y,z+24,r*(1.8-ratio*.81),c.hot);
    glow(x,y,z+28,19+79*ratio,c.hot);
  }
}

function core(b,e,z,t,c){
  const {piece,bar,disc,ring,glow}=b;
  const p=paint[e.flag],open=e.exposed;
  const x=e.x,y=e.y,r=e.radius,h=open?1:0;
  const flash=e.stagger>0;
  const color=flash?pearl:open?c.hot:c.eye;
  b.shade(x,y+3,4.36*r);
  piece('beak',x,y,z,1.88*r,34,3.3*r,p.trim);
  piece('beak',x,y,z+6,1.74*r,30,3.15*r,p.shell);
  for(const side of [-1,1]){
    const k=side,xx=x+k*r*.74;
    // Three raised armour layers share a hinge. They retract when the
    // stabilisers go, revealing the spinning double iris underneath.
    const hinge=(r*.61+9*h)*k;
    const q=k*(.26+.21*h);
    piece('scute',x+hinge,y+4,z+16,.74*r,17,r*2.4,p.trim,'metal',q);
    piece('scute',x+hinge,y+4,z+19,.65*r,16,r*2.24,p.accent,'metal',q);
    piece('scute',x+hinge,y+5,z+21,.5*r,13,r*2.07,p.rim,'metal',q);
    bar(x+hinge+8*k,y-12,z+25,x+hinge-4*k,y+21,z+25,2.4,1.4,color,'light');
    for(let j=0;j<5;j++){
      piece('box',xx+j*1.3*k,y-11-4*j,z+26,8,2,2,j===2?c.eye:p.trim,j===2?'light':'metal',.43*k);
    }
    plume(b,x+k*12,y-r*1.12,z+5,8,t,color,c.tint);
    // Bracket arm at the severed wing root.
    if(!e.parts[side<0?0:1].hp){
      bar(xx,y-13,z,xx+k*19,y-6,z+10,13,7,p.trim);
      for(let n=0;n<6;n++){
        const angle=n*1.05+t*1.89;
        const ux=xx+k*21+Math.sin(angle)*6;
        bar(xx+k*11,y-8,z+7,ux,y-3+Math.sin(n+1)*7,z+14+Math.cos(n)*6,
          2,2,Math.cos(angle)>.2?gold:c.hot,Math.cos(angle)>.2?'metal':'light');
      }
    }
  }
  if(e.flag===0){
    const n=y-28;
    ring(x,n,z+3,35,gold,'metal');
    ring(x,n,z+3.4,32,c.tint);
    for(let i=0;i<24;i++){
      const q=i*pi/12+t*.33;
      const ray=d=>[x+Math.cos(q)*d,n+Math.sin(q)*d,z+3];
      bar(...ray(32),...ray(i%3===0?44:37),i%3===0?3:1.4,1.7,i%3===0?pearl:p.rim,'light');
    }
  }
  const snout=e.flag===1?'cowl':'beak';
  piece(snout,x,y+r*.8,z+13,r*.89,14,r*1.25,ink);
  piece(snout,x,y+r*.85,z+17,r*.72,16,r*1.21,p.glaze,'metal');
  piece('scute',x,y+r*.88,z+22,r*.38,7,r*.94,color,'light');
  if(e.flag===0){
    for(let j=0;j<15;j++){
      const a=pi+j*pi/14;
      const q=pi*1.5+a;
      const r=j%2?29:38;
      piece('scute',x+Math.cos(a)*r,y+Math.sin(a)*r-8,z+8,9,6,37,p.rim,'metal',q);
    }
  }
  if(e.flag===1){
    for(const k of [-1,1]){
      const dx=x+k*29,dy=y+27;
      piece('cowl',dx,dy,z+4,29,24,57,p.accent,'metal',.22*k);
      for(let j=0;j<3;j++){
        bar(dx-11,dy-6+6*j,z+13,dx+11,dy-6+6*j,z+13,3,6,slate);
        bar(dx-8,dy-6+6*j,z+16,dx+8,dy-6+6*j,z+16,1.4,2,pearl,'light');
      }
      disc(dx,dy+17,z+15,8,4,p.trim,'metal','stud');
      ring(dx,dy+17,z+17,5.5,c.hot);
    }
  }
  if(e.flag===2){
    for(const side of [-1,1])for(let j=0;j<3;j++){
      const q=.31*side+j*.32*side;
      piece('shard',x+side*(12+j*9),y-48+j*7,z+9-j*2,15,21,61,p.accent,'prism',pi+q);
      piece('shard',x+side*(12+j*9),y-51+j*7,z+13-j*2,5,18,54,c.tint,'light',pi+q);
    }
  }
  const halo=r*(.7+.108*h);
  turbine(b,x,y,z+21,halo,t*(open?-3:1.18),p,color,flash,open);
  for(let j=0;j<8;j++){
    const u=j*pi/4-t*.82;
    piece('cowl',x+halo*Math.cos(u),y+halo*Math.sin(u),z+31,9,5,6,j%2?p.rim:alloy,'metal',u+pi/2);
  }
  if(e.flag===2){
    // Iris reacting to shield loss.
    for(const k of [-1,1]){
      const blink=1.2*Math.cos(t*4);
      for(const j of [-1,1])bar(x+k*18,y,z+36,x,y+j*(9+blink),z+36,5,5,p.glaze);
    }
    piece('gem',x,y,z+36,6,10,13,ink,'metal',.11*Math.cos(t*2.1));
    piece('gem',x,y,z+40,2,7,8,c.tint,'light');
  }
  if(open){
    ring(x,y,z+32,halo*(1.34+.13*Math.sin(7*t)),c.hot,'glass');
    glow(x,y,z+36,72+14*Math.sin(t*9),c.hot);
  }
}

function rupture(b,x,y,z,time,v,c,scale,motion){
  if(time<0||time>1.13||!motion)return;
  const t=time/1.13,p=1-t;
  const flare=clamp(1-t*3.31);
  if(flare>0){
    b.glow(x,y,z+21,177*flare*scale,c.tint);
    b.glow(x,y,z+22,84*flare*scale,pearl);
    b.ring(x,y,z+2,(7+42*(1-flare))*scale,c.hot,'glass');
  }
  for(let j=0;j<23;j++){
    const q=j*2.41+1.81*v,d=(22+((j*19)%51))*Math.sqrt(t)*scale;
    const px=x+Math.cos(q)*d+v*t*21,py=y+Math.sin(q)*d;
    const lift=Math.max(1,z+time*(35+j%4*35)-182*time*time);
    const r=(1+j%5)*scale*p;
    b.pose(j%2?'scute':'cowl',px,py,lift,r*1.6,r,r*3.9,j%4?slate:c.tint,
      j%4?'metal':'light',q+time*8,-q,time*j);
    if(j%3===0)b.bar(px,py,lift,px-14*Math.cos(q)*p,py-14*Math.sin(q)*p,lift+4,1.26*p,1,p>.77?pearl:c.hot,'light');
  }
}

export function commandShip(b,e,g,t,motion){
  const c=commands[e.flag];
  const z=32+3*Math.sin(t*2.53);
  for(const p of e.parts){
    if(p.hp>0)nacelle(b,e,p,z,t,g,c);
    else rupture(b,p.x,p.y,z,g.elapsed-p.broken,p.side,c,.81,motion);
  }
  core(b,e,z+4,t,c);
}
export function commandWreck(b,s,motion){
  const v=s.siege?.fall;
  if(v)rupture(b,v.x,v.y,44,s.t-v.at,0,commands[v.flag],1.62,motion);
}

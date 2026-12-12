import {greenhouse,coronaY,star} from './pinball-canopy.mjs';
import {resonator,floatingGlass,vaultRoof} from './pinball-prism.mjs';
import {floorAt,hatch} from './pinball-rooms.mjs';
import {surface,radial} from './pinball-art.mjs';

const TAU=Math.PI*2;
const iron='#17273b',rim='#d7eff6',black='#091328',hot='#ffb84e';
function dice(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
function texture(T,c){
  const tex=new T.CanvasTexture(c.canvas);
  tex.colorSpace='srgb';tex.anisotropy=4;return tex;
}
function loop(c,x,z,r,color,w=.05,start=0,end=TAU){
  c.beginPath();c.arc(x,z,r,start,end);c.strokeStyle=color;c.lineWidth=w;c.stroke();
}
function mark(c,word,x,z,size,color){
  c.font='900 '+size+'px "Segoe UI", sans-serif';c.textAlign='center';c.fillStyle=color;c.fillText(word,x,z);
}
function path(c,points,fill,stroke,strokeWidth=.025){
  c.beginPath();
  for(const [x,z] of points)c.lineTo(x,z);
  c.closePath();
  if(fill){c.fillStyle=fill;c.fill();}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=strokeWidth;c.stroke();}
}
function badge(c,x,z,r,accent,iris){
  c.save();c.translate(x,z);c.scale(r,r);
  for(const [v,t,w] of [[1,accent,.009],[.975,accent,.022],[.84,'#c4fbefb4',.009],[.43,accent,.036],[.18,accent,.03]])loop(c,0,0,v,t,w);
  for(let i=0;i<96;i++){
    c.rotate(TAU/96);
    c.fillStyle=i%8===0?'#ffedd8':accent;c.fillRect(-.007,.85,.014,i%4===0?.09:.03);
    if(i%8===0){
      path(c,[[0,.8],[.06,.59],[0,.46],[-.06,.59]],i%16===0?accent:null,'#e8efdfb8',.012);
      if(iris)loop(c,0,-.46,.325,accent,.012);
    }
  }
  c.restore();
}

// Painted non-repeating floor plates with contact shadows and projected
// window light. Bake only on entry and reuse during rendering.
function deckPrint(room,late){
  const c=surface(2*room.width*48,48*(room.back-room.front)),rnd=dice(59),pal=room.colors;
  const w=room.width,f=room.front,H=room.back-f;
  const bg=late?'#161629':'#13242f',pale=late?'#969ec7':'#9eb9b9';
  c.scale(48,48);c.translate(w,-f);
  c.fillStyle=bg;c.fillRect(-w,f,2*w,H);
  const panel=(x,z,width,length,bright)=>{
    const a=x+.026,b=x+width-.026,m=z+.026,n=z+length-.026;
    const light=c.createLinearGradient(a,m,b,n);
    light.addColorStop(0,bright?(late?'#49507b':'#788b8a'):late?'#2f3654':'#475d65');
    light.addColorStop(.1,bright?(late?'#363b62':'#62787b'):late?'#252c46':'#384f5c');
    light.addColorStop(1,bright?(late?'#2f365c':'#455864'):late?'#151e38':'#243540');
    path(c,[[a+.12,m],[b-.14,m],[b,m+.14],[b,n-.12],[b-.12,n],[a+.12,n],[a,n-.12],[a,m+.12]],light,'#acc9cf70',.018);
    c.fillStyle='#e2f6fe56';c.fillRect(a+.18,m+.018,width-.42,.023);
    for(const xx of [a+.14,b-.14])for(const zz of [m+.13,n-.13]){
      c.fillStyle='#0c1621';c.fillRect(xx-.04,zz-.04,.08,.08);
      c.fillStyle=pale;c.fillRect(xx-.026,zz-.025,.052,.024);
    }
    if(rnd()>.64){
      c.fillStyle='#0b1523';
      for(let j=0;j<6;j++)c.fillRect(b-.61+j*.069,n-.27,.037,.176);
    }
  };
  for(let x=-w;x<w;x+=2)for(let z=f;z<room.back;z+=2)panel(x,z,2,2,Math.abs(x+1)<3||Math.abs(x+1)>room.wing[1]||Math.abs(z-room.cells[1][1])<1.5);
  for(let z=f;z<room.back-1;z+=2){
    for(const d of [-1,1]){
      c.fillStyle=pal.lamp+'65';c.fillRect(d*2.52,z,.046,2);
      c.fillStyle=pal.trim;c.fillRect(d*2.39,z+.08,.048,1.4);
      c.fillStyle=bg;c.fillRect(d*2.72-.084,z,.17,2);
      for(let i=0;i<5;i++){
        c.fillStyle=i===4?pal.lamp:'#9dadbc69';
        c.fillRect(d*2.72-.048,z+i*.41+.03,.096,.2);
      }
    }
  }
  for(const z of [-2,room.ramp[0]+2.5]){
    badge(c,0,z,2.25,pal.trim+'95',late);
  }
  for(const [x,z] of room.cells){
    badge(c,x,z,2.42,'#91ffeba0',!late);
    radial(c,x,z,3.8,'#56ffeb70','#1fffad2d','#0000');
  }
  for(const [x,z] of room.springs){
    radial(c,x,z,2.7,'#ffb536ba','#ff963f44','#0000');
    loop(c,x,z,1.28,'#e6b165',.052);
  }
  for(const d of [-1,1]){
    const x=d*(room.wing[1]-.82);
    c.fillStyle='#070d1e6b';c.fillRect(x-.48,f,.96,H);
    for(let i=0;i<H*4;i++)c.fillRect(x-.38,f+i*.25,.76,.147);
    for(let i=0;i<4;i++){
      const z=room.ramp[0]-.54-i;
      c.fillStyle=pal.trim;
      path(c,[[.08*d,z],[1.24*d,z+.42],[1.24*d,z+.56],[.08*d,z+.18]],pal.trim+'c4');
    }
  }
  c.save();c.globalCompositeOperation='screen';
  for(let i=0;i<7;i++){
    const x=rnd()*(2*w)-w;
    radial(c,x,rnd()*H+f,6,pal.lamp+'34','#0000');
  }
  c.restore();
  // Soft, oblique patches of window light break up the modular tiling.
  for(let z=f-12;z<room.back+14;z+=6){
    const light=c.createLinearGradient(-w,z,w,z-2);
    light.addColorStop(0,late?'#8386fc45':'#ffefb7ae');light.addColorStop(.65,late?'#8386fc20':'#ffdf9b38');light.addColorStop(1,'#0000');
    path(c,[[-w,z],[-w,z+3],[w,z+14],[w,z+11]],light);
    path(c,[[-w,z+.8],[-w,z+1],[w,z+12],[w,z+11.8]],'#0c14273a');
  }
  for(const [x,z,r] of room.towers){
    radial(c,x+.4,z+.25,r*2.6,'#040a17','#020713ca','#01052063','#0000');
    path(c,[[x-r,z+r*.7],[x+r,z-r],[x+9+r,z+2],[x+9-r,z+4]],'#03091850');
    loop(c,x,z,r+.22,pal.trim+'bc',.065);
  }
  for(const [x,z,s,h] of room.boxes){
    c.save();c.translate(x+.15,z+.12);c.scale(s+.65,h+.66);
    radial(c,0,0,1.54,'#010619ff','#000816bf','#0000');c.restore();
  }
  for(const d of [-1,1]){
    const edge=c.createLinearGradient(d*w,0,d*(w-2),0);
    edge.addColorStop(0,'#06091af2');edge.addColorStop(1,'#06091a00');
    c.fillStyle=edge;c.fillRect(d*w,f,-d*2,H);
  }
  for(let i=0;i<21000;i++){
    c.fillStyle=i%2?'#00081424':'#fffffe12';c.fillRect((rnd()-.5)*2*w,f+rnd()*H,.021+rnd()**8*.24,.021);
  }
  mark(c,late?'N  /  06':'L  /  02',0,2.2,.53,'#f2efdbd9');
  loop(c,hatch.x,hatch.z,2.18,'#ffd16a',.092);
  return c;
}

function terrain(T,room,late){
  const {width:w,front:f,back:b,ramp:[a,m],wing:[u,v]}=room;
  const xs=[-w,-v,-u,u,v,w],zs=[f,m,a,b],positions=[],uv=[];
  const push=(x,z)=>{positions.push(x,floorAt(room,x,z),z);uv.push((x+w)/(2*w),(b-z)/(b-f));};
  for(let i=1;i<xs.length;i++)for(let j=1;j<zs.length;j++){
    const x=xs[i-1],y=xs[i],z=zs[j-1],t=zs[j];
    push(x,z);push(x,t);push(y,t);push(x,z);push(y,t);push(y,z);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({map:texture(T,deckPrint(room,late)),metalness:.22,roughness:.47});
  return new T.Mesh(g,mat);
}

// One continuous horizon around the hangar. It rotates with the world
// instead of sliding with the player's view. The sun and station sit outside.
function horizon(T,late){
  const c=surface(3072,1024),w=3072,h=1024,rnd=dice(late?79:951);
  const sky=c.createLinearGradient(0,0,0,h);
  const colors=late?['#02041a','#0b0a2b','#392d82','#58418e','#1e144f','#08081d','#030417']:
    ['#020b25','#11314c','#4885a4','#ffb879','#645569','#152940','#071329'];
  colors.forEach((col,i)=>sky.addColorStop(i/6,col));c.fillStyle=sky;c.fillRect(0,0,w,h);
  c.globalCompositeOperation='screen';
  for(let i=0;i<2200;i++){
    const x=rnd()*w,y=h*(.395+.115*Math.cos(x/w*TAU)+.077*Math.sin(3*x/w*TAU)+.11*(rnd()+rnd()-1));
    const r=rnd()**2*102+4;
    const color=i%2?late?'#d38eff23':'#ffd0a122':late?'#638bff33':'#76e2ff22';
    radial(c,x,y,r,color,'#0000');
    if(x<110)radial(c,x+w,y,r,color,'#0000');
    if(x>w-110)radial(c,x-w,y,r,color,'#0000');
  }
  for(let i=0;i<8000;i++){
    const x=rnd()*w,y=rnd()*h,r=rnd()**6*1.41+.32;
    c.fillStyle=i%3?'#fff5dfbc':'#cdeeffc2';c.fillRect(x,y,r,r);
    if(i%89===0){
      radial(c,x,y,6+r*6,'#fff','#92ceff40','#0000');
      c.fillRect(x-4,y,9,.62);c.fillRect(x,y-5,.73,10);
    }
  }
  c.globalCompositeOperation='source-over';
  for(const [x,y,r] of [[430,439,190],[2420,470,97],[1770,291,35]]){
    const disc=c.createRadialGradient(x+r*.32,y-r*.32,0,x,y,r);
    disc.addColorStop(0,late?'#0a0a25':'#704c57');disc.addColorStop(.8,late?'#1b185e':'#bf7872');
    disc.addColorStop(.97,late?'#9b80fa':'#ffc995');disc.addColorStop(1,'#ffffe8');
    c.save();c.translate(x,y);c.rotate(-.3);
    c.strokeStyle='#f7eaee9c';c.lineWidth=6;c.beginPath();c.ellipse(0,0,r*1.59,r*.185,0,Math.PI,TAU);c.stroke();c.restore();
    c.fillStyle=disc;c.beginPath();c.arc(x,y,r,0,TAU);c.fill();
    c.save();c.translate(x,y);c.rotate(-.3);
    for(let n=0;n<17;n++){
      c.strokeStyle=n%4?'#cec9ff5a':'#f7e7d15f';c.lineWidth=1+rnd()*3;
      c.beginPath();c.ellipse(0,0,r*(1.3+n*.033),r*(.18+n*.002),0,0,Math.PI);c.stroke();
    }
    c.restore();
  }
  const geo=new T.CylinderGeometry(100,100,180,128,1,true);
  const m=new T.MeshBasicMaterial({side:T.DoubleSide,map:texture(T,c),fog:false,depthWrite:false});
  const pano=new T.Mesh(geo,m);
  pano.renderOrder=-4;
  return pano;
}

// Fronds consist of curved pairs of folded faces. Per-vertex gradients and
// bent stems give the sun garden a distinct silhouette from either side.
function growth(T,room,late){
  const pts=[],rgb=[],rnd=dice(late?11:62),color=new T.Color();
  const face=(a,b,c,tint,s=.8)=>{
    color.set(tint);
    for(const [i,v] of [a,b,c].entries()){
      pts.push(...v);const q=s*(i===2?1.1:.9);rgb.push(color.r*q,color.g*q,color.b*q);
    }
  };
  for(const [x,z,s,l,height,use] of room.boxes){
    if(use!=='garden'&&!(late&&use==='power'))continue;
    const y=floorAt(room,x,z)+height-.11;
    for(let i=0;i<(late?19:85);i++){
      const u=x+(rnd()-.5)*1.71*s,v=z+(rnd()-.5)*1.71*l;
      const angle=rnd()*TAU,dx=Math.sin(angle),dz=Math.cos(angle);
      if(late){
        const h=.57+rnd()*2.72,r=.13+rnd()*.37;
        for(let j=0;j<5;j++){
          const at=(q,g)=>[u+Math.sin(q*TAU/5)*r+dx*g*.2,y+g,v+Math.cos(q*TAU/5)*r+dz*g*.2];
          const top=[u+dx*h*.22,y+h,v+dz*h*.22];
          const tint=['#804bd4','#351c75','#ac65fd','#5244b3','#278bd0'][j];
          face(at(j,0),at(j+1,0),at(j,h*.65),tint,.55);
          face(at(j+1,0),at(j,h*.65),at(j+1,h*.65),tint,.8);
          face(at(j,h*.65),at(j+1,h*.65),top,j===0?'#d9bbff':tint,1.8);
        }
        continue;
      }
      const bloom=i%9===0,h=(bloom?1.05:.37)+rnd()*.71,span=rnd()*.73+.18;
      const tint=bloom?i%2?'#ff7431':'#ffd955':['#0ea577','#058279','#46bf71','#24bdb5','#abc84c'][i%5];
      const leaf=(k,n)=>{
        const g=(.035+.106*Math.sin(k*Math.PI))*(1-k**6)*n;
        return [u+dx*k*k*span+dz*g,y+(1.33*k-.43*k*k)*h-Math.abs(g)*.42,v+dz*k*k*span-dx*g];
      };
      for(let j=0;j<4;j++)for(const n of [-1,1]){
        const p=j/4,q=p+.25,shade=(n>0?.51:.31)+p*.82;
        face(leaf(p,0),leaf(q,0),leaf(p,n),tint,shade);
        face(leaf(p,n),leaf(q,0),leaf(q,n),tint,shade+.15);
      }
    }
  }
  if(!late)greenhouse(room,face,rnd);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  return new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
}
function sign(T,room,late,front){
  const c=surface(1536,240),col=room.colors;
  c.fillStyle='#080f1e';c.fillRect(0,0,1536,240);
  const t=front?col.lamp:hot;
  for(const d of [0,1]){
    c.fillStyle=t;c.fillRect(0,d*234,1536,6);
    for(let i=0;i<5;i++){
      const x=768+(d?1:-1)*(723-31*i),s=d?1:-1;
      path(c,[[x,57],[x-s*14,57],[x-s*37,120],[x-s*14,186],[x,186],[x-23*s,120]],t);
    }
  }
  c.letterSpacing='9px';
  mark(c,front?room.title:'RECOVERY DOCK',768,127,76,'#f8f7ee');
  mark(c,front?(late?'NIGHTGLASS   /   06':'LANTERN   /   02'):'RELAY   /   01',768,190,32,t);
  const label=new T.Mesh(new T.PlaneGeometry(8,1.25),new T.MeshBasicMaterial({map:texture(T,c)}));
  label.rotation.y=front?0:Math.PI;
  label.position.set(0,front?room.ramp[2]+5.6:4.63,front?room.front+.47:room.back-.47);
  return label;
}

// Principal structural frames follow the same break points as the floor.
// Rose window on Nightglass, brass orrery on Lantern.
function trusses(b,room,late){
  const {bar,piece,pose,disc,ring}=b;
  const box=(...args)=>piece('box',...args);
  const {front:f,back:l,width:w,colors:p}=room;
  const beam=late?'#373260':'#b6c3bd',edge=late?'#8163b1':'#aa6436';
  for(const d of [-1,1]){
    const x=d*w;
    const breaks=[f,room.ramp[1],room.ramp[0],l];
    for(let j=1;j<breaks.length;j++){
      const m=breaks[j-1],n=breaks[j];
      const h0=floorAt(room,x,m),h1=floorAt(room,x,n);
      for(const [h,depth,tint] of [[-1.4,3.8,iron],[.57,.97,p.steel],[1.12,.135,p.metal],[1.25,.057,p.lamp]]){
        bar(x,m,h0+h,x,n,h1+h,.35,depth,tint,h===1.25?'light':'metal');
      }
    }
    const count=late?8:7;
    for(let j=0;j<=count;j++){
      const z=f+j*6,h=floorAt(room,x,z),u=w*(late?.57:.655);
      const roofH=11.65+(late?1.45:0);
      bar(x,z,h-1,x,z,7.4,.75,.74,iron);
      bar(x-.34*d,z,h+1,x-.34*d,z,7.4,.26,.59,beam);
      bar(x-.49*d,z,h+1.23,x-.49*d,z,6.24,.072,.15,p.lamp,'light');
      bar(x,z,6.74,u*d,z,roofH,.64,.65,p.steel);
      bar(x-.3*d,z,6.5,u*d-.15*d,z,roofH-.35,.19,.23,edge);
      bar(u*d,z,roofH,0,z,roofH+1,.53,.7,beam);
      bar(x,z,7.2,x,z,10.28,.49,.49,iron);
      if(j<count){
        bar(x,z,7.63,x,z+6,7.63,.75,1.1,p.steel);
        bar(x-.41*d,z+.34,7.4,x-.41*d,z+5.66,7.4,.08,.12,p.trim,'light');
        bar(u*d,z,roofH,u*d,z+6,roofH,.48,.45,iron);
        const r=late?.76:1;
        for(let i=-1;i<=1;i++){
          const xx=d*(u+i*.42*r);
          bar(xx,z,roofH-.39,xx,z+6,roofH-.39,.23,.15,i===0?p.trim:p.metal,i===0?'light':'metal');
        }
        // Windows look out through three layers of structural outriggers.
        bar(x+d*2.1,z,h-1,x+d*1.75,z+5.8,8.1,.65,.48,iron);
        if(j%2===1){
          bar(x+d*3.2,z,h-2,x+d*3.2,z,14,.9,1.3,edge);
          bar(x+d*3.2,z,9,x+d*5.1,z,10,.58,.57,beam);
        }
      }
      const depth=late?.5:.75;
      if(j%2===0){
        const xx=d*(u-.26);
        bar(xx,z,roofH-.5,xx,z,7.67,.12,.12,p.metal);
        disc(xx,z,7.65,depth,.26,iron);disc(xx,z,7.45,depth*.92,.18,p.sun,'light');
        ring(xx,z,7.44,depth,p.trim);
      }
    }
    if(!late)for(let i=0;i<3;i++){
      const xx=d*(.54+i*.38);
      bar(xx,f,late?13.64:12.2,xx,l,late?13.64:12.2,.24,.36,i===0?p.lamp:iron,i===0?'light':'metal');
    }
  }
  if(late)vaultRoof(b,room);
  for(const z of [f,l]){
    const front=z===f,dir=front?1:-1,L=front?room.ramp[2]:0;
    for(const d of [-1,1]){
      box(d*(w+5)*.5,z,L+2,w-5,8,.45,p.steel);
      for(let i=0;i<w-5;i+=2){
        const x=d*(5.66+i);
        box(x,z+dir*.23,L+2.1,1.75,6.86,.42,iron);
        box(x,z+dir*.45,L+2.2,1.54,6.5,.16,i%6?beam:edge);
        box(x,z+dir*.57,L+2.73,1.31,2.63,.11,iron);
        for(let j=0;j<9;j++)box(x,z+dir*.67,L+1.63+j*.27,1,.1,.17,p.steel);
        box(x,z+dir*.64,L+4.48,1.11,.16,.19,i%6===0?p.trim:p.lamp,'light');
      }
      for(let i=0;i<3;i++){
        const zz=z+dir*(.12+i*.16),x=d*(4.9-i*.47);
        bar(x,zz,L-.35,x,zz,L+3,.43,.3,beam);
        bar(x,zz,L+3,x*.63,zz,L+5,.43,.3,beam);
        bar(x-d*.24,zz,L+.19,x-d*.24,zz,L+2.98,.074,.1,i===2?p.trim:iron,i===2?'light':'metal');
      }
    }
    box(0,z,L+2.18,9.96,5.1,.11,iron);
    for(let i=-6;i<=6;i++)box(i*.49,z+dir*.12,L+1.53,.45,3,.09,p.steel);
    for(const h of [.15,.41,3.04,3.25])box(0,z+dir*.26,L+h,6.28,.08,.18,front?p.lamp:hot,'light');
    box(0,z,L+5.2,10.6,2.04,.54,iron);
    for(let i=0;i<20;i++){
      const q=i*TAU/20;
      pose('box',Math.cos(q)*6,z-dir*1.6,L+5.7+Math.sin(q)*6,.33,1.43,.41,p.metal,'metal',0,0,q);
    }
  }
  // A distant sun and inhabited ring sit behind the front portal.
  const Y=late?16:14;
  for(const [r,z,col] of [[6.56,-17,p.trim],[7.14,-17,p.lamp],[8.44,-18,edge],[8.67,-18,iron]]){
    pose('ring',0,f+z,Y,r,r*.32,r,col,'light',Math.PI/2);
  }
  pose('plane',0,f-18,Y,31,1,31,late?'#8047fa':'#ff912e','bloom',Math.PI/2);
}

function equipment(b,room,late){
  const {piece,disc,ring,bar,glow}=b;
  const {colors:p}=room;
  const box=(...a)=>piece('box',...a);
  for(const [x,z,r] of room.towers){
    const y=floorAt(room,x,z),H=11.66-y;
    if(late){resonator(b,x,z,y,r,H);continue;}
    disc(x,z,y+H*.5,r*.74,H,'#496071');
    const shelf=coronaY(z);
    disc(x,z,shelf,r*1.25,.26,iron);
    disc(x,z,shelf-.13,r*1.15,.083,p.metal);
    ring(x,z,shelf-.17,r*1.12,p.trim);
    for(let j=0;j<9;j++){
      const h=y+1.72+.8*j;
      disc(x,z,h,.853*r,.054,p.steel);
      if(j===2||j===6)ring(x,z,h+.075,.804*r,p.lamp);
    }
    for(let j=0;j<(late?8:12);j++){
      const a=j*TAU/(late?8:12),s=Math.sin(a)*r,c=Math.cos(a)*r;
      piece('shell',x+s*.82,z+c*.82,y+H*.5,r*.232,H-.35,.143,j%3?p.steel:p.metal,'metal',-a);
      if(j%3===0)box(x+s*.911,z+c*.911,y+H*.5,r*.045,H-3.81,.033,p.lamp,'light',-a);
      if(j%2===0)bar(x+s*.88,z+c*.88,y+H-2.6,x+s*1.8,z+c*1.8,y+H-.3,.32,.26,p.steel);
    }
    for(const v of [.16,.51,1.25,H-1.43,H-.54]){
      disc(x,z,v+y,r+.025,.28,iron);
      disc(x,z,v+y+.12,r+.036,.072,v>1?p.metal:p.steel);
      ring(x,z,v+y-.09,r+.04,v===1.25?p.trim:p.lamp);
    }
    glow(x,z,y+.06,5.84,p.lamp);
  }
  for(const [x,z,s,t,h,use] of room.boxes){
    const y=floorAt(room,x,z),col=use==='garden'?p.metal:use==='power'?p.steel:'#7286a0';
    // Extend the plinth below sloped platforms. Collision uses the top face.
    box(x,z,y+(h-1.25)/2,s*2.01,h+1.25,t*2,iron);
    box(x,z,y+h*.6,s*2.018,h*.6,t*2.018,col);
    box(x,z,y+h-.11,s*2.05,.19,t*2.05,black);
    box(x,z,y+h-.17,s*2.06,.055,t*2.06,use==='cover'?p.trim:p.lamp,'light');
    for(const d of [-1,1])for(const u of [-1,1]){
      box(x+s*d,z+u*t,y+h/2,.14,h,.14,p.steel);
      disc(x+s*d,z+u*t,y+h,.078,.03,p.metal,'metal','stud');
    }
    if(use!=='garden'){
      for(let i=0;i<7;i++)for(const d of [-1,1]){
        box(x+s*d*1.012,z+t*(i-3)*.24,y+.52*h,.06,h*.39,t*.09,black);
        box(x+s*(i-3)*.24,z+t*d*1.012,y+.52*h,s*.09,h*.39,.06,black);
      }
    }
  }
  for(const [x,z] of room.springs){
    const y=floorAt(room,x,z);
    disc(x,z,y,.98,.12,iron);ring(x,z,y+.065,.91,hot);ring(x,z,y+.065,.78,p.metal);
    for(const d of [-1,1])for(const v of [-1,0,1])
      bar(x,z-.11+v*.325,y+.081,x+d*.39,z+.08+v*.325,y+.081,.095,.028,hot,'light');
  }
  disc(0,10,.034,1.86,.09,iron);
  for(let j=0;j<32;j++){
    const a=j*TAU/32;
    box(1.68*Math.sin(a),10+1.68*Math.cos(a),.097,.14,.057,.32,j%4?hot:rim,'light',-a);
  }
}

export function buildAtrium(T,scene,batch,geos,mats,room,late){
  const fixed=batch(scene,geos,mats,true,true);
  const {colors:p,front:f}=room;
  const photosphere=star(T,f,late);
  const meshes=[terrain(T,room,late),growth(T,room,late),horizon(T,late),sign(T,room,late,true),sign(T,room,late,false),photosphere];
  const sun=new T.DirectionalLight(p.sun,late?1.85:2.22);
  sun.position.set(-34,39,-33);
  sun.target.position.set(0,0,-8);
  sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);
  Object.assign(sun.shadow.camera,{left:-34,right:34,bottom:-30,top:30,near:4,far:105});
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.035;sun.shadow.bias=-.00055;
  meshes[0].receiveShadow=true;
  meshes[1].receiveShadow=meshes[1].castShadow=true;
  scene.add(sun.target);
  const blue=new T.DirectionalLight(p.lamp,late?1.27:.84);
  blue.position.set(7,3,-5);
  const warm=new T.DirectionalLight(p.trim,late?1.52:.95);
  warm.position.set(-5,5,6);
  const bounce=new T.HemisphereLight(late?'#c8caff':'#deffff',late?'#8a458c':'#f4b57a',late?1.04:1.25);
  scene.fog=new T.Fog(late?'#271348':'#728a9c',7,late?92:119);
  scene.add(...meshes,sun,blue,warm,bounce);
  trusses(fixed,room,late);equipment(fixed,room,late);fixed.end();
  const rnd=dice(8);
  const particles=Array.from({length:170},()=>[room.width*(rnd()*2-1),f+(room.back-f)*rnd(),rnd()*9,.012+rnd()*.016]);
  return {
    draw(b,d,t){
      meshes[2].position.set(d.x,2,d.z);
      photosphere.material.uniforms.phase.value=t;
      if(late)floatingGlass(b,room,t);
      warm.intensity=(late?1.52:.95)+Math.max(0,.19-(d.t-d.hurt))*6;
      const {piece,pose}=b;
      const y=late?16:14;
      for(let i=0;i<24;i++){
        const a=TAU*i/24+t*.09,r=10+Math.sin(i*TAU/8);
        pose('box',Math.sin(a)*r,f-17,y+Math.cos(a)*r,i%2?.27:1.6,1.86,.8,i%2?rim:iron,i%2?'light':'metal',0,0,-a);
        if(i%4===0)pose('plane',Math.sin(a)*r,f-16.25,y+Math.cos(a)*r,5,1,5,p.trim,'bloom',Math.PI/2);
      }
      for(const [x,z,h,r] of particles){
        const u=x+.83*Math.sin(t*.57+x+z),v=h+.52*Math.sin(t*.85+x);
        if((u-d.x)**2+(z-d.z)**2>450)continue;
        piece('stud',u,z,v,r,r,r,late?p.lamp:'#ffddb3','light');
      }
      for(const [x,z] of room.springs){
        const y=floorAt(room,x,z),m=(t*1.44)%1;
        b.ring(x,z,y+.08+.58*m,.9-m*.23,p.trim,'glass');
      }
    },
    destroy(){
      fixed.destroy();sun.shadow.dispose();scene.remove(sun.target);
      scene.remove(...meshes,sun,blue,warm,bounce);
      for(const mesh of meshes){
        mesh.geometry.dispose();mesh.material.map?.dispose();mesh.material.dispose();
      }
    }
  };
}

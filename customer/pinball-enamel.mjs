// Original screen prints. All paths are local to their die, in playfield
// units. Bake them into the existing two deck maps at ship change.
import {radial} from './pinball-art.mjs';
const tau=Math.PI*2,ink='#050d20',ivory='#ffecc7';
const plates={
  lantern:{base:'#071e35',mid:'#154759',trim:'#ffd83f',edge:'#ffcf7d',inlay:'#77eee2'},
  copperwake:{base:'#27151b',mid:'#6c2c22',trim:'#ff7535',edge:'#fac275',inlay:'#ffad45'},
  nightglass:{base:'#180f32',mid:'#382568',trim:'#b278ff',edge:'#d4c7ff',inlay:'#7fddff'},
  solace:{base:'#0a2430',mid:'#236360',trim:'#7fffbb',edge:'#d6fff4',inlay:'#65ffd4'},
  kestrel:{base:'#181c27',mid:'#39475c',trim:'#e98b2a',edge:'#ffd575',inlay:'#fff4b2'},
  aster:{base:'#131532',mid:'#393967',trim:'#beadff',edge:'#daebff',inlay:'#5fffea'},
  ember:{base:'#250e28',mid:'#77393b',trim:'#ff7d53',edge:'#fed69d',inlay:'#ffd354'}
};

function seed(n){
  return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
}
function grad(c,x,y,u,v,colors){
  const g=c.createLinearGradient(x,y,u,v);
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));return g;
}
function ring(c,r,col,w=1,a=0,b=tau){
  c.lineWidth=w;c.strokeStyle=col;c.beginPath();c.arc(0,0,r,a,b);c.stroke();
}
function dot(c,r,col){c.beginPath();c.arc(0,0,r,0,tau);c.fillStyle=col;c.fill();}
function path(c,d,fill,stroke,width=1){
  const p=new Path2D(d);
  if(fill){c.fillStyle=fill;c.fill(p);}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p);}
}
function repeat(c,n,fn){
  c.save();for(let i=0;i<n;i++){fn(i);c.rotate(tau/n);}c.restore();
}
function sides(c,fn){
  c.save();fn(1);c.scale(-1,1);fn(-1);c.restore();
}
function circleMarks(c,r,n,l,metal){
  repeat(c,n,k=>{
    c.fillStyle=metal;c.fillRect(-.6,-r,k%5?1:2,k%5?l*.4:l);
  });
}
function flare(c,x,y,size,tint){
  c.save();c.translate(x,y);c.scale(size,size);
  path(c,'M0 -1 Q.05 -.1 .76 0 Q.05 .06 0 1 Q-.05 .07 -.76 0 Q-.05 -.1 0 -1',tint);
  c.restore();
}

function heliograph(c,p){
  // A mariner's astrolabe. Gilt compass, star chart and two interlocking
  // inclined ellipses enclose the glass over the listening array.
  const gold=grad(c,-42,-105,50,96,['#ad7146',ivory,'#bc8341','#754f38','#ffdc86']);
  const blue=grad(c,-85,-90,55,89,['#90fff5','#1ca9a0','#124964','#2ca0a3']);
  sides(c,()=>{
    for(let n=0;n<5;n++){
      c.save();c.translate(0,13*n);c.scale(1-n*.056,1);
      path(c,'M42 -24 Q110 -35 184 -69 L166 -47 Q142 -33 49 -11Z',n%2?gold:blue,ink,3);
      path(c,'M89 -29 Q142 -47 170 -53',null,ivory+'89',1);
      c.restore();
    }
  });
  dot(c,88,ink);ring(c,84,gold,3);ring(c,77,gold,1);
  dot(c,73,p.mid);circleMarks(c,81,100,4,p.edge);
  const dusk=c.createRadialGradient(9,13,12,0,0,73);
  dusk.addColorStop(0,'#227485');dusk.addColorStop(.7,'#0d394f');dusk.addColorStop(1,'#05162e');
  dot(c,73,dusk);ring(c,72,blue,2);
  for(const r of [26,44,59,68])ring(c,r,'#9ae6e191',.75);
  const rnd=seed(563);
  for(let k=0;k<70;k++){
    const q=rnd()*tau,r=19+rnd()*48;
    flare(c,r*Math.sin(q),r*Math.cos(q),rnd()**4*3.8+.6,ivory+'af');
  }
  repeat(c,8,i=>{
    c.save();if(i%2)c.scale(.78,.76);
    path(c,'M0 -86 L9 -27 L0 -6 L-9 -27Z',ink,gold,1.6);
    path(c,'M0 -82 L6 -30 L0 -27Z',gold);
    path(c,'M0 -82 L-6 -30 L0 -27Z',blue);
    c.restore();
  });
  for(const q of [-.44,.44]){
    c.save();c.rotate(q);c.scale(1,.27);
    ring(c,97,ink,6);ring(c,97,gold,2);c.restore();
  }
  dot(c,31,ink);ring(c,30,gold,3);
  repeat(c,16,k=>{
    c.fillStyle=k%2?p.edge:'#f5ffff';c.fillRect(-.8,-26,1.6,6);
  });
  dot(c,16,gold);ring(c,19,gold,1);
  path(c,'M6 -14 A16 16 0 0 0 -5 15 A11 14 0 0 1 6 -14','#bf653c');
  flare(c,-8,-9,13,'#ffffe4');
}

function smelter(c,p){
  // A cast-steel gate over the glowing rails of an induction forge.
  const steel=grad(c,-110,-90,86,79,['#fff1bd','#756566','#d39b6a','#644537','#a79378']),
        heat=grad(c,0,-107,0,74,['#7f2719','#ea4b16','#ffad2e','#ffe66d']);
  sides(c,()=>{
    for(let n=0;n<3;n++){
      c.save();c.translate(0,n*25);
      path(c,'M48 -55 L95 -55 L121 -80 H188 V-60 H133 L107 -35 H48Z',ink,steel,1);
      path(c,'M48 -46 H96 L122 -70 H185',null,heat,4);
      for(let j=0;j<6;j++){c.fillStyle='#090f1df7';c.fillRect(135+j*8,-77,3,16);}
      c.restore();
    }
  });
  dot(c,89,ink);
  repeat(c,12,k=>{
    path(c,'M-19 -72 L-13 -92 L12 -92 L18 -72 L11 -63 H-12Z',steel,ink,3);
    path(c,'M-10 -77 L-7 -87 H7 L11 -77Z',k%2?ink:'#752d25');
  });
  ring(c,76,steel,6);ring(c,67,heat,6);ring(c,60,p.edge,1);
  const furnace=c.createRadialGradient(0,14,1,0,2,62);
  furnace.addColorStop(0,'#ffe284');furnace.addColorStop(.45,'#d84f0c');furnace.addColorStop(1,'#300f19');
  dot(c,57,furnace);
  repeat(c,12,()=>path(c,'M0 -60 Q-40 -41 -17 -9 L-25 1 L-36 -28 L-24 -54Z',ink,'#be7737',1));
  path(c,'M-39 -10 H-15 L-10 -15 H19 L34 -12 L28 3 L15 7 Q6 16 28 26 H-27 Q-6 14 -19 6 L-36 0Z',ink,ivory,1.7);
  path(c,'M-12 -13 Q-21 -39 1 -46 Q-7 -34 1 -28 Q10 -41 10 -53 Q32 -28 13 -16Z',heat,'#ffdc7a',1.4);
  path(c,'M-10 -5 H19',null,'#fcab46',2);
  flare(c,-35,-10,13,ivory);
}
function iris(c,p){
  // Rose window with leaded amethyst, a split pupil and opal pinstripes.
  const opal=grad(c,-85,-40,95,40,['#d6b8ff','#6186ef','#7ef7ff','#eed7ff','#966fea']);
  const glass=grad(c,0,-90,0,72,['#8c67f9','#4d3597','#131e44','#57488b']);
  sides(c,()=>{
    for(let i=0;i<4;i++){
      c.save();c.rotate((i-1.5)*.27);
      path(c,'M63 -20 L141 -14 L182 0 L141 14 L63 20Z',glass,ink,3);
      path(c,'M72 -13 L165 0 L133 6 L91 5Z',null,opal,1.2);
      path(c,'M150 0 L122 -8 L89 0Z',opal);
      c.restore();
    }
  });
  dot(c,91,ink);ring(c,88,opal,1);
  repeat(c,12,i=>{
    path(c,'M0 -96 Q38 -77 0 -34 Q-37 -77 0 -96Z',glass,ink,4);
    path(c,'M0 -91 Q26 -71 0 -48 Q-26 -71 0 -91Z',i%2?'#785ac0':'#252963',opal,1.4);
    path(c,'M0 -86 L8 -68 L0 -57Z',i%2?'#e0a7ff':'#91fff0');
    path(c,'M0 -86 L-8 -68 L0 -57Z','#7652ac');
  });
  dot(c,50,ink);ring(c,47,opal,2);
  path(c,'M-66 0 Q0 -76 66 0 Q0 76 -66 0Z',ink,opal,3);
  path(c,'M-49 0 Q0 -52 49 0 Q0 52 -49 0Z',opal);
  dot(c,24,ink);ring(c,19,'#7cf1ff',1.3);
  path(c,'M0 -24 L8 0 L0 26 L-8 0Z','#dd9dff');
  flare(c,-6,-7,10,'#fff');
}

function tender(c,p,deck){
  if(deck==='aster'){
    dot(c,95,p.base);ring(c,86,p.trim,2);
    repeat(c,24,()=>path(c,'M-1 -78L-2 -90L2 -90L1 -78Z',p.edge));
    repeat(c,3,()=>{
      c.beginPath();c.ellipse(0,0,112,34,.25,0,Math.PI*2);
      c.strokeStyle=p.inlay;c.lineWidth=1.75;c.stroke();
      path(c,'M0 -112L-6 -99L0 -87L6 -99Z',p.edge);
    });
    repeat(c,4,()=>path(c,'M0 -62L14 0L-14 0Z',p.trim));
    dot(c,11,p.edge);return;
  }
  if(deck==='ember'){
    repeat(c,8,()=>path(c,'M-8 -11L-53 -83L-26 -114L6 -27Z',p.trim,ink,3));
    dot(c,45,ink);ring(c,38,p.inlay,3);
    path(c,'M0 -27Q0 0 19 -6Q28 15 1 26Q-37 14 0 -27Z',p.edge);return;
  }
  const med=deck==='solace';
  if(med){
    dot(c,90,p.base);ring(c,84,p.inlay,2);ring(c,80,p.inlay,1);
    repeat(c,12,()=>ring(c,73,'#58b4ae',4,.05,.49));
    repeat(c,4,()=>path(c,'M-16 0V-56H16V0Z',p.edge));
    path(c,'M-126 0H-53L-43 -22L-28 29L-19 -10L-9 0H7L15 -24L30 23L44 0H126',null,'#126264',6);
    path(c,'M-126 0H-53L-43 -22L-28 29L-19 -10L-9 0H7L15 -24L30 23L44 0H126',null,p.trim,2);
  }else{
    sides(c,()=>{
      for(let n=0;n<3;n++){
        c.save();c.translate(0,n*18);path(c,'M12 10L144 -49L115 -19L14 23Z',n?p.trim:p.edge,ink,2);c.restore();
      }
    });
    path(c,'M0 -90L12 -45L23 -22L67 33L15 15L10 42L30 60L15 58L0 72L-15 58L-30 60L-10 42L-15 15L-67 33L-23 -22L-12 -45Z',p.edge,ink,4);
    path(c,'M0 -68L7 -17L0 50L-7 -17Z',p.base);
  }
}

function badge(c,id,scale,x,y){
  const p=plates[id];
  c.save();c.translate(x,y);c.scale(scale,scale);
  radial(c,0,0,167,'#050513f5','#050b19df','#07091800');
  if(id==='lantern')heliograph(c,p);
  else if(id==='copperwake')smelter(c,p);
  else if(id==='nightglass')iris(c,p);
  else tender(c,p,id);
  c.restore();
}

function panelling(c,p,id,x,y,wide,high){
  c.save();c.translate(x,y);c.scale(wide/440,high/510);
  const bronze=grad(c,-195,-150,180,163,[p.edge,'#573b32',p.edge,'#98777b','#f4e0a8']);
  const star=id==='lantern',factory=id==='copperwake',glass=id==='nightglass';
  sides(c,()=>{
    if(star){
      path(c,'M18 -258 V-218 C18 -128 183 -172 183 0 C183 134 62 137 62 188 V261',null,ink,22);
      for(const k of [-1,1]){
        c.save();c.translate(k*5,0);
        path(c,'M18 -258 V-218 C18 -128 183 -172 183 0 C183 134 62 137 62 188 V261',null,k===1?bronze:p.inlay,1.8);
        c.restore();
      }
      for(let j=0;j<3;j++)ring(c,127+j*13,p.edge+'66',.9,-1.5,1.41);
      for(let j=0;j<5;j++){
        c.save();c.translate(119,-70+j*35);flare(c,0,0,j%2?4:8,p.edge);c.restore();
      }
    }else if(glass){
      for(let j=0;j<5;j++){
        c.save();c.translate(-j*5,0);
        path(c,'M29 -251 L49 -185 L183 -68 L183 58 L48 188 L23 255',null,j%2?ink:p.edge+'99',j%2?4:1);
        c.restore();
      }
      for(let j=0;j<4;j++){
        c.save();c.translate(118,-155+j*95);
        path(c,'M0 -37 L22 0 L0 37 L-22 0Z','#361d628c','#b593ff',1.5);
        path(c,'M0 -37 L0 37 L22 0Z','#528cea3d');c.restore();
      }
    }else{
      for(const dx of [0,9,18]){
        c.save();c.translate(dx,0);
        path(c,'M46 -258 V-164 L112 -105 V103 L49 166 V252',null,ink,6);
        path(c,'M46 -258 V-164 L112 -105 V103 L49 166 V252',null,dx===9?p.inlay:bronze,dx===9?2:1.3);
        c.restore();
      }
      if(factory||id==='kestrel'){
        for(const k of [-1,1])for(let n=0;n<14;n++){
          c.save();c.translate(151,k*(70+n*9));c.rotate(.5);c.fillStyle=n%2?ink:p.edge;
          c.fillRect(-10,-4,20,8);c.restore();
        }
      }
    }
    if(factory){
      for(const k of [-1,1])for(let n=0;n<3;n++){
        c.save();c.translate(177,k*(37+n*10));c.scale(1,k);
        path(c,'M0 0L19 8L37 0',null,p.trim,4);c.restore();
      }
    }
  });
  c.restore();
}

function scatter(c,p,y,h,w,s){
  const rnd=seed(s);c.save();c.translate(223,y);
  for(let k=0;k<h*.8;k++){
    const x=(rnd()-.5)*w,r=rnd()*h,brightness=rnd();
    if(brightness>.975)flare(c,x,r,3.1,p.edge);
    else{c.fillStyle=brightness>.5?p.edge+'80':p.inlay+'60';c.fillRect(x,r,1,1);}
  }
  c.restore();
}
export function applyEnamel(c,id,high){
  const p=plates[id];
  if(!p)return;
  const y=high?-1024:0,h=high?1056:680;
  c.save();
  const inkWash=grad(c,14,0,428,0,[p.base,p.mid,p.base,p.mid,p.base]);
  c.globalCompositeOperation='multiply';c.globalAlpha=.79;
  c.fillStyle=inkWash;c.fillRect(-97,y,640,h);
  c.globalCompositeOperation='source-over';
  c.globalAlpha=.59;c.fillStyle=inkWash;c.fillRect(-97,y,640,h);
  if(id==='lantern'||id==='nightglass')scatter(c,p,y,h,575,high?141:28411);
  if(high){
    c.globalAlpha=.73;
    panelling(c,p,id,223,-792,465,450);
    panelling(c,p,id,223,-329,609,470);
    c.globalAlpha=.81;badge(c,id,.9,223,-345);
    c.globalAlpha=.73;badge(c,id,.89,223,-888);
    // Scalloped crown and recessed inlay around each flipper pair.
    for(const cy of [-548,-76]){
      c.save();c.translate(223,cy);
      sides(c,()=>{
        path(c,'M12 21 H59 L140 -14 L206 -87 L184 -18 L102 40 H37Z',p.base,p.edge+'9a',2);
        path(c,'M14 26 H60 L142 -10 L192 -64',null,p.inlay,1.4);
        for(let k=0;k<5;k++){
          c.save();c.translate(102+k*8,19-k*3);
          path(c,'M0 0L6 -4L-3 10L-8 14Z',k?p.edge:p.inlay);c.restore();
        }
      });
      c.restore();
    }
  }else{
    panelling(c,p,id,223,283,367,599);
    c.globalAlpha=.79;
    badge(c,id,.83,223,207);
    c.save();c.translate(223,465);
    ring(c,68,ink,9);ring(c,70,p.edge,1.5);circleMarks(c,66,90,5,p.edge);
    ring(c,56,p.inlay,1.5);
    sides(c,()=>{
      for(let j=0;j<3;j++){
        c.save();c.translate(-12,10*j);
        path(c,'M80 10L132 -12L123 -1L80 18Z',j%2?p.trim:p.edge,ink,1.4);c.restore();
      }
    });
    c.restore();
    if(id==='kestrel'){
      c.save();c.translate(223,353);
      for(let j=0;j<3;j++)for(const d of [-1,1]){
        c.fillStyle=p.edge;c.fillRect(75*d-8,67-10*j,16,5);
      }
      c.restore();
    }
  }
  c.restore();
}

// Inset legend plates use real panel cut-outs, small fasteners and a
// ship-specific enamel border. Brightest accents stay on physical switches.
export function placard(c,id,x,y,title,sub,w=140){
  const p=plates[id]??plates.lantern;
  c.save();c.translate(x,y);
  const h=sub?34:21,r=w/2;
  c.beginPath();
  for(const [xx,yy] of [[-r+8,0],[r-8,0],[r,7],[r,h-7],[r-8,h],[8-r,h],[-r,h-7],[-r,7]])c.lineTo(xx,yy);
  c.closePath();c.fillStyle=grad(c,0,0,0,h,[p.mid,'#071328','#07101f']);c.fill();
  c.strokeStyle=p.edge+'a6';c.lineWidth=1.3;c.stroke();
  c.fillStyle=p.edge;
  for(const d of [-1,1])c.fillRect(d*(r-6)-1,h/2-2,2,4);
  c.textAlign='center';c.letterSpacing='1.8px';
  c.font='900 12px "Segoe UI",sans-serif';c.fillStyle='#fff5de';c.fillText(title,0,15,w-20);
  if(sub){c.font='800 9px "Segoe UI",sans-serif';c.fillStyle=p.inlay;c.fillText(sub,0,27,w-21);}
  c.restore();
}

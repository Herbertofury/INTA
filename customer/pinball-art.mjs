// Original screen print for the orbital foundry cabinet. Only regenerate
// the playfield when changing ships. No external images or remote requests.
import {cabinetRail,orbitWires,bumpers,rollovers} from './pinball-table.mjs';
const TAU=Math.PI*2;
export function surface(w,h,scale=1){
  const canvas=document.createElement('canvas');
  canvas.width=w*scale;canvas.height=h*scale;
  const c=canvas.getContext('2d');c.scale(scale,scale);return c;
}
export function radial(c,x,y,r,...colors){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
  c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
}
function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
function line(c,points,color,width=1,fill){
  c.beginPath();
  for(const [x,y] of points)c.lineTo(x,y);
  if(fill){c.closePath();c.fillStyle=fill;c.fill();}
  if(width){c.strokeStyle=color;c.lineWidth=width;c.stroke();}
}
function ring(c,x,y,r,color,w=1,a=0,b=TAU){
  c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.arc(x,y,r,a,b);c.stroke();
}
export function word(c,label,x,y,size,color,spacing=1){
  c.font='900 '+size+'px "Segoe UI", sans-serif';
  c.textAlign='center';c.letterSpacing=spacing+'px';c.fillStyle=color;c.fillText(label,x,y);
}
export function stars(c,w,h,seed=5){
  const rnd=random(seed);
  c.fillStyle='#030515';c.fillRect(0,0,w,h);
  c.save();c.globalCompositeOperation='lighter';
  for(let i=0;i<230;i++){
    const u=rnd(),x=u*w,y=h*(.54-.42*u+.3*(rnd()-.5));
    radial(c,x,y,rnd()*92+6,rnd()<.42?'#620e471d':'#1532ae16','#06063708','#0000');
  }
  for(let i=0;i<1800;i++){
    const x=rnd()*w,y=rnd()*h,r=.15+rnd()**5*1.25;
    c.fillStyle=i%6?'#cceaffab':'#ffba97de';c.fillRect(x,y,r,r);
    if(r>1.35){
      radial(c,x,y,7,'#acdfffbb','#385fff32','#0000');
      c.fillStyle='#d4ffffbb';c.fillRect(x-4,y,8,.45);c.fillRect(x,y-4,.45,8);
    }
  }
  c.restore();
}
function saturn(c,x,y,r,accent,pink,seed){
  const rnd=random(seed);
  c.save();c.translate(x,y);c.rotate(-.32);
  radial(c,0,0,r*1.8,pink+'de',pink+'a8','#39129933','#0000');
  function dust(a){
    for(let i=0;i<94;i++){
      const R=r*(1.19+i/118);
      if(i>33&&i<39||i>73&&i<82)continue;
      c.beginPath();c.ellipse(0,0,R,R*.175,0,a,a+Math.PI);
      c.lineWidth=.2+1.15*rnd();
      c.strokeStyle=(i%4===0?accent:i%3===0?'#ffe8d8':pink)+(i%4===1?'b9':'59');c.stroke();
    }
  }
  dust(Math.PI);
  c.save();c.beginPath();c.arc(0,0,r,0,TAU);c.clip();
  const atm=c.createRadialGradient(r*.28,r*.51,.18*r,r*.2,r*.48,1.52*r);
  ['#05051b','#090d32','#252068',pink,'#fff2c7'].forEach((v,i)=>atm.addColorStop([0,.49,.73,.933,1][i],v));
  c.fillStyle=atm;c.fillRect(-r,-r,r*2,r*2);
  for(let i=0;i<320;i++){
    const v=r*(rnd()*2-1);
    c.strokeStyle=i%3?'#ffba990d':'#03002221';c.lineWidth=rnd()*2.6;c.beginPath();
    c.moveTo(-r,v);c.quadraticCurveTo(0,v+r*.31,r,v+Math.sin(v/3)*4);c.stroke();
  }
  c.restore();ring(c,0,0,r,'#fffddcd4',2,3.32,5.6);dust(0);
  c.globalCompositeOperation='lighter';
  radial(c,-r*.67,-r*.72,46,pink,'#ff574537','#0000');
  line(c,[[-r*1.5,-r*.72],[r*.32,-r*.72]],'#ffe8bc88',.55);
  c.restore();
}
export function printDeck(c,ship,mode,accent,pink){
  const seed=ship?.id==='nightglass'?19:ship?.id==='copperwake'?61:8;
  const rnd=random(seed);
  c.fillStyle='#060a14';c.fillRect(0,0,480,680);
  c.save();c.beginPath();
  for(const p of cabinetRail)c.lineTo(...p);
  c.lineTo(454,673);c.lineTo(41,673);c.closePath();c.clip();
  stars(c,480,680,seed);
  saturn(c,221,209,seed===19?104:95,accent,pink,seed);
  if(seed!==8)saturn(c,seed===19?344:103,150,25,accent,pink,33);
  c.save();c.translate(223,467);
  for(let n=0;n<60;n++){
    c.rotate(TAU/60);
    c.fillStyle=n%5?accent+'55':'#ffddbda8';
    c.fillRect(-.7,62,1.5,n%5?3:9);
  }
  for(const r of [47,58,75])ring(c,0,0,r,accent+'55',.8);
  for(let n=0;n<4;n++)ring(c,0,0,54,n%2?accent:pink,2,n*1.57+.23,n*1.57+1.3);
  c.restore();
  for(const d of [-1,1]){
    c.save();c.translate(223,0);c.scale(d,1);
    line(c,[[5,674],[5,635],[119,562],[156,501],[161,401],[200,331],[200,670]],'#49658d',2,'#111b32');
    line(c,[[12,651],[115,593],[168,510],[181,365],[196,371],[197,674],[12,674]],'#367bb0',1,'#070919');
    for(let j=0;j<6;j++){
      const u=6*j;
      line(c,[[55+u,657],[134+u,590],[177+u/2,522],[177+u/2,412]],j%3===0?accent+'9a':'#3a4674',1);
      line(c,[[16+u,545],[68+u,493],[68+u,438],[98+u,397],[98+u,346]],accent+'49',.9);
    }
    for(let i=0;i<21;i++)line(c,[[7+8*i,595],[7+8*i,593],[7+8*i,587-i*.9]],accent+'4f',2);
    for(let j=0;j<10;j++)line(c,[[132+3*j,76],[170+2*j,135],[170+2*j,330],[140+j,381]],accent+'30',1);
    for(let i=0;i<8;i++)line(c,[[105,429+i*9],[115,451+i*9]],i%3===0?'#ffbb71':pink+'66',2);
    c.restore();
  }
  for(const [side,wire] of orbitWires.entries()){
    const points=wire.map(p=>[p.x,p.y]);
    line(c,points,'#000323ae',27);
    line(c,points,side?pink+'33':accent+'33',17);
    for(let i=0;i<4;i++){
      const x=wire[0].x,y=403-i*12;
      line(c,[[x-9,y],[x,y-6],[x+9,y]],side?pink:accent,2);
    }
  }
  for(const b of ship?.bumpers??bumpers){
    radial(c,b.x+3,b.y+10,55,'#010317','#020517ed','#02041700');
    ring(c,b.x,b.y,b.r+9,'#fff7eabb',.6);
    for(let i=0;i<12;i++)ring(c,b.x,b.y,b.r+6,accent+'c7',2,i*.524,i*.524+.34);
  }
  for(const [i,t] of (ship?.rollovers??rollovers).entries()){
    radial(c,t.x,t.y,42,'#0a1737ff','#101d449e','#0000');
    ring(c,t.x,t.y,17,accent,1);ring(c,t.x,t.y,20,'#fff9',.55);
    word(c,'ABC'[i],t.x,t.y+6,16,'#fff7dc');
  }
  line(c,[[136,352],[310,352]],'#ffc378a3',1.4);
  for(let i=0;i<21;i++)c.fillRect(137+i*8.5,350,1,5);
  if(mode==='classic')word(c,'S I G N A L   G A T E',223,368,8,'#ffdeb0');
  word(c,(ship?.name||'PERIHELION').toUpperCase(),224,70,14,'#fff4d6',3.3);
  word(c,'O R B I T A L    /    0 '+(seed===8?1:seed===61?2:3),223,55,7.3,accent);
  word(c,'I N T A',223,634,10,accent);
  for(let j=0;j<16;j++){
    const y=201+j*23;
    line(c,[[429,y+3],[435,y-3],[441,y+3]],j%3?'#91eaff80':'#ffb473',2);
  }
  for(let i=0;i<6000;i++){
    c.fillStyle=rnd()>.5?'#ffffff0a':'#00021c18';c.fillRect(480*rnd(),680*rnd(),.6,.5);
  }
  c.restore();
}

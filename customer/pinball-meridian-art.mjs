// The dial, rollers, lock lamps and moving bumpers are drawn at the same
// coordinates as the playfield contacts, including while a slow shot rolls.
import {machines,stars,captureWells,highPairs,machineTargets,lampStatus} from './pinball-meridian.mjs';
import {placard} from './pinball-enamel.mjs';

const tau=2*Math.PI,ink='#0a1527',steel='#476072',brass='#d89751',silver='#b9d6d5',snow='#fff6ca',fire='#ffa522';

function wreath(b,x,y,r,n,z,colour,angle=0){
  for(let i=0;i<n;i++){
    const a=angle+tau*i/n;
    b.piece('box',x+r*Math.cos(a),y+r*Math.sin(a),z,6,3,i%2?4:6,colour,'metal',a);
  }
}
function lockStar(b,x,y,z,colour,finish='light'){
  for(let i=0;i<5;i++){
    const q=tau*i/5-Math.PI/2;
    b.bar(x+14*Math.cos(q),y+14*Math.sin(q),z,x+14*Math.cos(q+tau*.4),y+14*Math.sin(q+tau*.4),z,2,1,colour,finish);
  }
}
export function buildMeridian(b,id){
  const {sockets,tint,accent}=machines[id];
  const {disc,ring,bar,piece,shade}=b;
  // Ribbed nose cone, two staggered light combs and recessed point lamps.
  piece('box',223,-1792,-8,159,20,37,ink);
  for(const d of [-1,1])for(let i=0;i<7;i++){
    const x=223+d*(7+11*i);
    bar(x,-1777,2,x+5*d,-1841+4*i,6,9,12,steel);
    bar(x,-1782,9,x+5*d,-1834+4*i,13,3,2,i%3?tint:accent,'light');
  }
  for(const [x,y] of stars){
    disc(x,y,1.5,23,2,brass);
    disc(x,y,3,21,2,ink);
    ring(x,y,4,18,steel,'metal');
  }
  for(const [x,y] of captureWells){
    const d=x<223?1:-1;
    shade(x,y,86);disc(x,y,1.5,27,2,brass,'metal','stud');
    disc(x,y,3,25,2,steel);disc(x,y,4,20,2,ink);
    for(const u of [-1,1]){
      bar(x+u*23,y,4,x+d*19+u*20,y-51,4,6,6,steel);
      bar(x+u*23,y,8,x+d*19+u*20,y-51,8,2,1,tint,'light');
    }
  }
  for(const [x,y,r] of sockets){
    shade(x,y,4*r);
    disc(x,y,4,r+3,7,ink);disc(x,y,8,r,5,silver);
    disc(x,y,14,r*.82,11,steel);ring(x,y,12,r*.87,tint);
    disc(x,y,20,r*.95,5,brass);disc(x,y,23,r*.84,3,ink);
    ring(x,y,25,r*.71,accent);
    wreath(b,x,y,r*.84,8,25,silver);
    if(id==='copperwake'){
      disc(x,y,26,r*.45,4,brass,'metal','stud');
      disc(x,y,29,r*.31,2,ink,'metal','stud');
      for(let i=-1;i<=1;i++)piece('box',x+i*5,y,31,2,1,r*.36,fire,'light');
    }else if(id==='nightglass'){
      piece('gem',x,y,30,r*.46,21,r*.58,'#6459c0','metal',.31);
      ring(x,y,28,r*.5,tint);
    }else{
      piece('sphere',x,y,24,r*.51,9,r*.51,'#d2a148');
      ring(x,y,28,r*.43,tint);
    }
  }
  for(const [left,y] of highPairs)for(const d of [-1,1]){
    const x=d===-1?left:446-left;
    disc(x,y,2,19,3,ink);ring(x,y,4,17,tint);
    for(let i=0;i<3;i++){
      const yy=y+23+i*10;
      bar(x-5,yy,2,x+5,yy,2,2,1,accent,'light');
    }
  }
  if(id==='copperwake'){
    for(const y of [-1505,-1355])for(const d of [-1,1]){
      for(const j of [-1,1]){
        bar(223+d*68,y+j*14,1,223+d*159,y+j*14,1,4,2,brass);
        bar(223+d*69,y+j*10,1,223+d*158,y+j*10,1,1.5,2,accent,'light');
      }
    }
  }
}

export function turnMeridian(b,s,id,t,label){
  const a=s.spine?.high,m=machines[id],{tint,accent}=m;
  const {piece,ring,bar,glow,disc,shade}=b;
  for(const [i,[x,y]] of stars.entries()){
    const lit=!!(a?.stars&1<<i)||s.t-a?.apex<1.2;
    lockStar(b,x,y,5,lit?snow:brass,lit?'light':'metal');
    if(lit){ring(x,y,5,19,fire);glow(x,y,6,86,fire);}
  }
  for(const [i,[x,y]] of captureWells.entries()){
    const chosen=a?.well===i+1&&s.t<a.lockedUntil;
    ring(x,y,6,17,chosen?snow:tint);
    const q=10+6*Math.sin(t*4);
    ring(x,y,6,q,chosen?fire:accent);
    if(chosen)glow(x,y,9,120,fire);
    if(Math.abs(s.ball.y-y)<505)label(chosen?Math.ceil(a.lockedUntil-s.t)+'s':'LOCK',x,y+39,4,10,chosen?snow:tint);
  }
  for(const [i,[x,y,r]] of m.sockets.entries()){
    if(s.t<a?.cool[i])glow(x,y,36,r*5,snow);
  }
  for(const y of [-1049,-1222])for(const d of [-1,1])for(let i=0;i<3;i++){
    const level=i===2-(Math.floor(6*t)%3);
    bar(223,y+i*11,3,223+d*24,y+i*11+9,3,3,2,level?snow:tint,'light');
  }
  const lit=s.t-a?.recent<1;
  if(id==='lantern'){
    // A planetarium under glass. The ball rolls over the centre; only the
    // satellite crowns stand proud of the deck.
    glow(223,-1439,2,98+Math.sin(t*1.5)*7,fire);
    for(let j=0;j<6;j++){
      const q=j*tau/6+t*.28;
      piece('box',223+Math.cos(q)*46,-1439+Math.sin(q)*46,1,11,1,2,snow,'light',q);
    }
  }
  if(id==='copperwake'){
    const q=t*1.24;
    for(const d of [-1,1]){
      const x=223+37*d;
      disc(x,-1430,1,32,1,steel);disc(x,-1430,2,25,1,ink);
      wreath(b,x,-1430,32,16,2,brass,d*q);
      ring(x,-1430,3,11,accent);
      for(let i=0;i<5;i++){
        const h=i*tau/5+q*d;
        bar(x,-1430,2,x+Math.cos(h)*26,-1430+Math.sin(h)*26,2,6,1,brass);
      }
    }
  }
  const targets=machineTargets(id,s.t);
  for(const [i,{x,y,r,q,side}] of targets.entries()){
    const on=a?.targets&1<<i,age=s.t-a?.hitTimes?.[i];
    const bounce=age<.39?Math.sin(age*8)*8:0;
    const z=25+bounce,c=lit||age<.2?snow:on?fire:tint;
    if(id==='lantern'){
      bar(223,-1439,1,x,y,1,6,1,brass);
      bar(223,-1439,2,x,y,2,2,1,tint,'light');
    }else if(id==='copperwake'){
      bar(223+159*side,y,2,x,y,2,13,2,silver);
      bar(223+159*side,y,3,x,y,3,2,1,ink);
    }
    shade(x,y,r*3.8);
    disc(x,y,7,r,12,ink);ring(x,y,10,r,c);
    disc(x,y,14+bounce*.45,r*.84,10+bounce,silver);
    disc(x,y,z-5,r,6,brass);disc(x,y,z-1,r*.85,4,ink);
    ring(x,y,z+1,r*.77,c);
    if(id==='nightglass'){
      piece('gem',x,y,z+7,14,28,11,on?'#ff935a':'#909aff','metal',q);
      piece('gem',x,y,z+10,8,25,7,c,'light',q);
    }else if(id==='copperwake'){
      piece('can',x,y,z+3,12,6,12,brass,'metal',q);
      disc(x,y,z+7,9,3,ink,'metal','stud');
      for(const d of [-1,1])piece('box',x+d*4,y,z+9,3,2,11,c,'light',-.22);
    }else{
      piece('sphere',x,y,z+2,12,10,12,on?'#ffb842':'#5ba1c4');
      piece('sphere',x+3,y-3,z+5,7,7,7,c,'light');
    }
    if(on||lit||age<.36)glow(x,y,z+11,lit||age<.2?142:70,c);
  }
  if(Math.abs(s.ball.y+1380)<578)label(lampStatus(s,id),223,-1644,3,11,lit?snow:tint);
}

function polygon(c,points,fill,line,width=1){
  c.beginPath();
  for(const p of points)c.lineTo(...p);
  c.closePath();
  if(fill){c.fillStyle=fill;c.fill();}
  if(line){c.strokeStyle=line;c.lineWidth=width;c.stroke();}
}
function dial(c,x,y,r,fill,edge,w=1){
  c.beginPath();c.arc(x,y,r,0,tau);
  if(fill){c.fillStyle=fill;c.fill();}
  if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke();}
}
function solar(c){
  c.save();c.translate(223,-1439);
  const g=c.createRadialGradient(0,0,30,0,0,245);
  g.addColorStop(0,'#c27426');g.addColorStop(.45,'#134550');g.addColorStop(1,'#071829');
  dial(c,0,0,220,g,'#b89856',3);
  for(let i=0;i<36;i++){
    c.rotate(tau/36);
    polygon(c,[[0,39],[12,121],[0,i%2?151:212],[-12,121]],i%2?'#0b3545':'#206076','#a07f48',1);
    if(!(i%2))polygon(c,[[0,123],[5,155],[0,196],[-5,155]],'#b18341','#e9be73');
    c.fillStyle='#fde7aa';c.fillRect(-1.5,205,3,9);
    dial(c,0,120,2,'#cc8f33');
  }
  for(const r of [34,50,62,89,115,122,201,214])dial(c,0,0,r,null,r===89?'#ffed96':'#e3bd76',r===89?1.7:.85);
  for(let j=0;j<18;j++){
    c.rotate(tau/18);
    polygon(c,[[0,23],[5,31],[0,j%2?47:56],[-5,31]],'#d87528','#f7c36a');
  }
  dial(c,0,0,28,'#db6415','#fbec92',2);
  dial(c,-4,-4,19,'#ffce5b');
  c.restore();
}
function forge(c){
  c.save();c.translate(223,-1430);
  const g=c.createLinearGradient(-88,0,88,0);
  for(const [stop,colour] of [[0,'#151924'],[.14,'#62251d'],[.35,'#db5922'],[.5,'#ffbc3e'],[.65,'#db5922'],[.86,'#62251d'],[1,'#151924']])g.addColorStop(stop,colour);
  c.fillStyle=g;c.fillRect(-85,-208,170,431);
  for(let i=-8;i<=9;i++){
    const y=i*23;
    for(let d=-1;d<=1;d+=2){
      polygon(c,[[d*242,y-23],[d*98,y-23],[d*27,y-5],[d*27,y+9],[d*243,y-4]],i%2?'#401f22':'#60312a','#0a1527',3);
      polygon(c,[[d*131,y-18],[d*72,y-14],[d*33,y-1],[d*164,y-11]],'#8b4937');
      c.fillStyle='#ff9349';c.fillRect(d*160-1,y-13,54*d,2);
      dial(c,d*108,y-11,3.5,'#241721','#c58348');
    }
  }
  for(const d of [-1,1])for(const e of [-1,1]){
    c.save();c.scale(d,e);
    for(let j=0;j<2;j++){
      const w=174+j*10;
      c.beginPath();c.moveTo(28,29);c.lineTo(61,11);c.lineTo(w,11);
      c.lineTo(w+16,27);c.lineTo(w+16,132);c.lineTo(w-18,166);
      c.strokeStyle=ink;c.lineWidth=10;c.stroke();c.strokeStyle=j?'#d58237':'#f3b68e';c.lineWidth=3;c.stroke();
    }
    c.restore();
  }
  c.restore();
}
function phase(c){
  c.save();c.translate(223,-1411);c.scale(1.12,.93);
  dial(c,0,0,236,'#11112e','#959ce3',3);
  for(let i=0;i<12;i++){
    c.rotate(tau/12);
    for(const d of [-1,1]){
      c.save();c.scale(d,1);
      polygon(c,[[0,44],[39,135],[21,176],[0,214]],d<0?'#593277':'#37347a','#0a142d',3);
      polygon(c,[[9,100],[34,138],[24,162],[4,194]],d<0?'#8057a8':'#2c5b97','#a397cf');
      polygon(c,[[0,72],[12,119],[0,149]],'#8ec0cf','#232446');
      polygon(c,[[42,147],[60,217],[26,206]],'#282356','#756994');
      c.restore();
    }
    dial(c,0,221,5,'#080d2b','#876db1',2);
    for(let j=-3;j<=3;j++){c.rotate(.045);c.fillStyle='#8b7ca1';c.fillRect(-.7,228,1.4,j?5:8);}
    c.rotate(-7*.045);
  }
  dial(c,0,0,64,'#171135','#b9a8ed',2);
  dial(c,0,0,54,'#7970c2','#a9d3fa',3);
  dial(c,-9,-7,48,'#140c2a','#e6dbe2');
  c.restore();
}

export function engraveMeridian(c,id){
  const {name,task,tint,accent}=machines[id];
  c.save();
  const g=c.createLinearGradient(0,-1774,0,-976);
  g.addColorStop(0,'#080d16dc');g.addColorStop(.48,ink+'86');g.addColorStop(1,ink+'00');
  c.fillStyle=g;c.fillRect(-96,-1774,641,798);
  for(const d of [-1,1]){
    for(let i=0;i<4;i++){
      c.beginPath();
      for(const [x,y] of [[82,-988],[62,-1073],[76,-1122],[207,-1226],[247,-1393],[263,-1531],[200,-1622],[123,-1661],[69,-1711]]){
        c.lineTo(223+d*(x+6*i),y);
      }
      c.strokeStyle=i===1?tint+'b3':ink;c.lineWidth=i===1?2:3;c.stroke();
    }
  }
  (id==='lantern'?solar:id==='copperwake'?forge:phase)(c);
  for(const [x,y] of stars){
    c.save();c.translate(x,y);c.rotate((x-223)*.0018);
    for(const d of [-1,1]){
      polygon(c,[[d*20,-18],[d*14,-38],[d*37,-39],[d*31,26],[d*14,38],[d*25,15]],ink,accent,1.6);
      c.fillStyle=tint;c.fillRect(d*31,-27,2,38);
    }
    c.restore();
  }
  for(const [x,y,r] of machines[id].sockets){
    dial(c,x,y,r+11,ink,accent,1.5);
    dial(c,x,y,r+7,'#114155',tint,2);
  }
  for(const [x,y] of highPairs)for(const d of [-1,1]){
    c.save();c.translate(d===-1?x:446-x,y);c.scale(-d,1);
    polygon(c,[[-14,0],[-3,-38],[19,-49],[67,-30],[79,-6],[73,19],[50,40],[0,23]],'#060d1c9e','#060e1b',3);
    c.beginPath();c.arc(0,0,71,-.45,.45);c.strokeStyle=tint;c.lineWidth=2;c.stroke();
    c.restore();
  }
  placard(c,id,223,-1114,name.toUpperCase(),task,170);
  c.restore();
}
export function planMeridian(c,s,id){
  const {sockets,tint,accent}=machines[id],a=s.spine?.high;
  c.save();
  engraveMeridian(c,id);
  for(const [i,[x,y]] of stars.entries()){
    const lit=a?.stars&1<<i;
    dial(c,x,y,21,ink,lit?snow:tint,2);
    const p=[];
    for(let j=0;j<10;j++){const r=j%2?7:15;p.push([x+r*Math.sin(j*tau/10),y-r*Math.cos(j*tau/10)]);}
    polygon(c,p,lit?snow:accent);
  }
  for(const [x,y,r] of sockets){dial(c,x,y,r,ink,tint,4);dial(c,x,y,r*.55,accent);}
  for(const [i,{x,y,r}] of machineTargets(id,s.t).entries()){
    const lit=a?.targets&1<<i;
    dial(c,x,y,r,lit?fire:tint,ink,4);dial(c,x,y,r*.65,ink,snow,2);
    dial(c,x,y,r*.35,lit?snow:accent);
  }
  for(const [i,[x,y]] of captureWells.entries()){
    dial(c,x,y,20,ink,a?.well===i+1?fire:tint,4);dial(c,x,y,11,ink,accent,2);
  }
  c.fillStyle=snow;c.textAlign='center';c.font='800 13px system-ui';
  c.fillText(lampStatus(s,id),223,-1644);
  c.restore();
}

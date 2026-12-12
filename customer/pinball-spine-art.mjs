import {nose,upperRails,switches,crowns,banks,kickers,spinners} from './pinball-spine.mjs';
const iron='#344458',navy='#152131',nickel='#9caeb5',amber='#ffac43',pearl='#fff1d8',tau=2*Math.PI;

// Structure follows the same folded hull line as the collision mesh. Each
// rib joins its opposite number across the centre of the keel.
export function spineFixture(b,a,p){
  const {bar,ring,disc,piece,glow}=b;
  const box=(...args)=>piece('box',...args);
  for(const [x,y,u,v] of upperRails){
    const d=x<223?-1:1;
    bar(x,y,7,u,v,7,11,15,iron);
    bar(x,y,15,u,v,15,6,3,nickel);
    bar(x,y,17,u,v,17,2.4,1,a,'light');
    disc(x,y,9,6,17,iron,'metal','stud');
    disc(x,y,18,3,1,pearl,'light','stud');
    if(y===v)continue;
    const n=Math.ceil(Math.abs(v-y)/13);
    for(let j=0;j<n;j++){
      const m=(j+.5)/n,xx=x+(u-x)*m,yy=y+(v-y)*m;
      const w=Math.abs(xx-223);
      box(223+d*w*.5,yy,-9,w+4,17,Math.abs(v-y)/n+.08,j%5===0?'#283843':'#394956');
      box(xx+d*27,yy,-21,67,40,Math.abs(v-y)/n+.4,j%2?navy:iron);
      if(j%4===1)box(xx+d*21,yy,1,13,3,4,amber,'light');
    }
    bar(x+d*36,y,-7,u+d*36,v,-7,44,38,iron);
    bar(x+d*36,y,14,u+d*36,v,14,36,7,navy);
    bar(x+d*46,y,19,u+d*46,v,19,2,2,p,'light');
    for(const k of [.12,.28,.44,.6,.76,.92]){
      const xx=x+(u-x)*k,yy=y+(v-y)*k;
      box(xx+d*33,yy,19,15,4,4,nickel,'metal',d*.3);
      if(k===.12||k===.6)glow(xx,yy,17,93,p);
    }
  }
  box(223,-1041,-5,224,12,51,navy);
  for(const d of [-1,1]){
    for(const y of [-563,-91]){
      const x=223+d*203;
      box(x,y,-34,142,18,153,navy);
      for(let j=0;j<6;j++){
        const edge=x+12*d*j;
        bar(edge,y-70,-19,edge-24*d,y+36,-19,7,11,iron);
        if(j%2)bar(edge,y-70,-13,edge-24*d,y+36,-13,2,1,a,'light');
      }
    }
  }
  for(const y of [-704,-232]){
    const w=y===-704?317:437;
    box(223,y,-.4,w,1,170,'#34465a');
    for(const d of [-1,1]){
      for(let n=0;n<6;n++)box(223+d*(w/2-38),y-47+n*18,.4,47,1,6,navy,'metal',d*.26);
      for(let n=0;n<14;n++)box(223+d*93,y-70+n*10,1,5,1,5,n%3?iron:p,'light');
    }
  }
  for(const d of [-1,1]){
    for(const y of [-369,-885]){
      const x=223+d*(y===-369?365:273);
      box(x,y,-27,92,65,235,navy);
      box(x,y,3,80,12,214,iron);
      for(let j=0;j<7;j++)box(x,y-74+j*17,16,62,12,10,j%2?iron:nickel,'metal',d*.26);
      for(const u of [-1,1])box(x+31*u,y,15,5,11,184,u>0?amber:a,'light');
      disc(x,y+76,24,30,25,navy);ring(x,y+76,37,23,a);
      disc(x,y+76,39,15,5,nickel,'metal','stud');
      glow(x,y+128,6,131,a);
    }
    for(const [y0,y1] of [[-438,-157],[-950,-746]]){
      const x=223+d*(y0===-438?220:145);
      bar(x,y0,1,x,y1,1,3,1,navy);
      for(let y=y0;y<y1;y+=19){
        disc(x,y,1,5,3,navy,'metal','stud');disc(x,y,4,3,2,pearl,'light','stud');
      }
    }
  }
  for(const {x,y,r} of switches){
    disc(x,y,6,r+4,12,navy);disc(x,y,14,r,6,amber);
    disc(x,y,20,r-1,8,iron);ring(x,y,25,r-3,p);ring(x,y,26,r-8,nickel);
    disc(x,y,25,r-11,4,navy);disc(x,y,29,r*.23,6,a,'light','stud');
    for(let k=0;k<10;k++){
      const angle=tau*k/10;
      box(x+(r-8)*Math.cos(angle),y+(r-8)*Math.sin(angle),27,6,2,3,amber,'metal',angle);
    }
  }
  for(const [x,y] of kickers){
    ring(x,y,3,20,amber);disc(x,y,1,19,3,navy);
    for(const d of [-1,1])for(const k of [-1,1])bar(x,y+6*k-4,5,x+d*8,y+6*k+4,5,3,2,a,'light');
  }
  for(const [x,y] of spinners){
    for(const d of [-1,1]){
      box(x+d*63,y,19,8,38,15,iron);
      disc(x+d*63,y,40,6,3,amber,'light','stud');
    }
    bar(x-63,y,34,x+63,y,34,3,3,nickel);
  }
}
export function liveSpine(b,s,a,p,t,label){
  const {glow,ring,bar,disc,piece}=b,g=s.spine;
  for(const [i,[x,y]] of crowns.entries()){
    const lit=g?.crown&(1<<i);
    ring(x,y,3,22,lit?amber:a);disc(x,y,2,20,3,navy);
    if(lit)glow(x,y,8,88,amber);
    label('I II III'.split(' ')[i],x,y,6,12,lit?pearl:a);
  }
  for(const [i,[x,y]] of banks.entries()){
    const down=g?.bank&(1<<i),h=down?2:29;
    piece('box',x,y,h*.5,16,h,41,navy);
    piece('box',x,y,h,13,2,33,down?iron:amber,'light');
    if(!down)for(const v of [-1,0,1])piece('box',x,y+10*v,h+1,10,2,3,iron,'metal',.44);
  }
  for(const [i,[x,y]] of spinners.entries()){
    const roll=Math.max(0,(g?.spin[i]||0)-s.t);
    for(let j=-3;j<=3;j++){
      const q=roll**2*22;
      bar(x-47,y+j*3*Math.cos(q),34+j*3*Math.sin(q),x+47,y+j*3*Math.cos(q),34+j*3*Math.sin(q),3,3,j===0||Math.abs(j)===3?a:navy,j===0?'light':'metal');
    }

  }
  for(const [i,point] of switches.entries()){
    const {x,y,r}=point;
    if(g?.cool[i]>s.t)glow(x,y,42,156,p);
    for(let n=0;n<3;n++){
      const q=t*1.7+n*tau/3;
      disc(x+r*.46*Math.cos(q),y+r*.46*Math.sin(q),29,2.5,2,pearl,'light','stud');
    }
  }
  for(const y of [-606,-126]){
    for(const d of [-1,1])for(let i=0;i<3;i++){
      bar(223,y+i*10,1,223+d*17,y+i*10+7,1,3,2,i===Math.floor(t*8)%3?pearl:a,'light');
    }
  }
  if(g?.lastJackpot>s.t-1.5)label('VAULT JACKPOT',223,-780,40,15,pearl);

}

// Engraved steel on the two upper decks. One transparent canvas follows the
// collision outline. No new geometry or textures are built during a rally.
export function engrave(c,a,p){
  c.clearRect(0,0,640,1056);
  c.save();
  c.translate(97,1024);c.beginPath();c.moveTo(...nose[0]);for(const point of nose)c.lineTo(...point);
  c.closePath();c.clip();
  c.fillStyle='#0b1422';c.fillRect(-97,-1024,640,1056);
  for(let j=0;j<11;j++)for(let i=-2;i<=2;i++){
    c.save();c.translate(223+i*132,-981+j*99);
    const g=c.createLinearGradient(0,-49,0,49);
    g.addColorStop(0,'#536472');g.addColorStop(.1,'#43535e');g.addColorStop(1,i%2?'#1b2736':'#2a3847');
    c.fillStyle=g;c.beginPath();c.moveTo(-65,-33);c.lineTo(-49,-49);c.lineTo(49,-49);c.lineTo(65,-33);c.lineTo(65,32);
    c.lineTo(49,49);c.lineTo(-49,49);c.lineTo(-65,33);c.closePath();c.fill();
    c.lineWidth=1;c.strokeStyle='#9eb3c176';c.stroke();
    for(const u of [-1,1])for(const v of [-1,1]){
      c.fillStyle='#243442';c.fillRect(u*55-2,v*31-2,4,4);
      c.fillStyle='#a3b3b9';c.fillRect(u*55-1,v*31,2,1);
    }
    if(i)for(let k=-3;k<=3;k++){
      c.fillStyle='#18202a';c.fillRect(k*7-2,-33,4,9);
      c.fillStyle='#8295ac';c.fillRect(k*7-2,-24,4,1);
    }
    c.restore();
  }
  for(const d of [-1,1]){
    const arc=(x,y)=>c.lineTo(223+d*x,y);
    for(let j=0;j<4;j++){
      c.beginPath();arc(28+j*6,28);arc(28+j*6,-136);arc(200+j*6,-282);arc(200+j*6,-394);
      arc(77+j*6,-518);arc(77+j*6,-602);arc(182+j*6,-752);arc(182+j*6,-895);
      c.strokeStyle=j===1?a+'99':'#0c192b';c.lineWidth=j===1?2:3;c.stroke();
    }
    for(const y of [-346,-793])for(let k=0;k<7;k++){
      c.save();c.translate(223+d*(115+k*7),y+14);c.rotate(-d*.5);
      c.fillStyle=k%2?'#c28749':'#182431';c.fillRect(0,-12,5,19);c.restore();
    }
  }
  for(const {x,y} of switches){
    const wash=c.createRadialGradient(x,y,5,x,y,79);
    wash.addColorStop(0,p);wash.addColorStop(.51,p+'66');wash.addColorStop(1,'#0000');
    c.fillStyle=wash;c.fillRect(x-79,y-79,158,158);
  }
  c.textAlign='center';c.letterSpacing='2px';
  for(const [y,name,aim] of [[-770,'CROWN VAULT','LIGHT ALL THREE'],[-336,'DROP BANK','HULL REPAIR'],[-613,'SKY SPIN',''],[-178,'INDUCTION','']]){
    c.fillStyle='#0c1521bf';c.fillRect(154,y-17,138,aim?40:22);
    c.font='900 13px Segoe UI';c.fillStyle='#ffefdb';c.fillText(name,223,y);
    c.fillStyle=a;c.font='700 9px Segoe UI';c.fillText(aim,223,y+15);
  }
  c.restore();
}

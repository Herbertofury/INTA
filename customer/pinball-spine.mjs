import {solidRails,flippers} from './pinball-table.mjs';

// One continuous rail network. The throat replaces the short, straight top
// edge of the old cabinet. The service launches keep their compact boards.
export const isLong=s=>!!s.fleet&&!s.fleet.visit;
export const isGate=edge=>edge[1]===32&&edge[3]===32;
export const nose=[
  [141,32],[141,-18],[4,-97],[-72,-182],[-86,-252],[-86,-388],[-65,-450],
  [10,-512],[64,-550],[10,-620],[-12,-700],[-12,-875],[23,-956],[115,-1016],[331,-1016],
  [423,-956],[458,-875],[458,-700],[436,-620],[382,-550],[436,-512],[511,-450],[532,-388],
  [532,-252],[518,-182],[442,-97],[303,-18],[303,32]
];
export const upperRails=nose.slice(1).map(([x,y],n)=>[...nose[n],x,y]);
export const longRails=solidRails.filter(edge=>!isGate(edge)).concat(upperRails);
export const longFlippers=[...flippers];
for(const y of [-76,-553]){
  for(const f of flippers)longFlippers.push({...f,y});
}
export const switches=[
  {x:16,y:-266,r:30},{x:430,y:-266,r:30},{x:109,y:-390,r:25},{x:337,y:-390,r:25},
  {x:72,y:-820,r:26},{x:374,y:-820,r:26},{x:223,y:-898,r:37}
];
export const banks=[[-40,-318],[-40,-369],[486,-318],[486,-369]];
export const crowns=[[115,-931],[223,-979],[331,-931]];
export const kickers=[[76,-195],[370,-195],[68,-719],[378,-719]];
export const spinners=[[223,-221],[223,-656]];

export function laneLogic(s,b,oldY,hit){
  const game=s.spine??={bank:0,crown:0,cool:[],spin:[0,0],lastJackpot:-9,until:0};
  function score(n,x,y,points,type){
    if(game.cool[n]>s.t)return;
    game.cool[n]=s.t+.32;
    hit(s,points,x,y,type);
  }
  if(oldY>=23&&b.y<23&&b.x>=141&&b.x<=303&&!s.fleet.departure&&s.t>=game.until){
    game.until=s.t+2.4;b.vy=Math.min(-1038,b.vy);
    b.vx=(223-b.x)*Math.abs(b.vy)/77;
    s.events.push({type:'spine-in'});
  }
  if(b.y>22)return;
  if(oldY>=-90&&b.y< -90&&Math.abs(b.x-223)<43){
    // A second guide corrects the transverse speed left by the entry coil.
    b.vx=(223-b.x)*5;
  }
  for(let i=0;i<switches.length;i++){
    const {x,y,r}=switches[i],dx=b.x-x,dy=b.y-y,d=Math.hypot(dx,dy);
    if(d>r+9)continue;
    const nx=d?dx/d:1,ny=d?dy/d:0;
    b.x=x+nx*(r+9.2);b.y=y+ny*(r+9.2);
    const kick=222-1.6*Math.min(0,b.vx*nx+b.vy*ny);
    b.vx+=kick*nx;b.vy+=kick*ny;score(i,x,y,180,'bumper');
  }
  for(let i=0;i<banks.length;i++){
    const [x,y]=banks[i],bit=1<<i;
    if(game.bank&bit||Math.abs(b.x-x)>18||Math.abs(b.y-y)>27)continue;
    game.bank|=bit;
    b.vx=(x<0?1:-1)*Math.max(388,Math.abs(b.vx));b.vy-=143;
    hit(s,375,x,y,'target');
    if(game.bank===15){
      game.bank=0;
      s.siege.hull=Math.min(s.siege.maxHull,s.siege.hull+15);
      hit(s,1750,x,y,'drop-bank');
    }
  }
  for(let i=0;i<crowns.length;i++){
    const [x,y]=crowns[i],bit=1<<i;
    if(game.crown&bit||Math.hypot(b.x-x,b.y-y)>32)continue;
    game.crown|=bit;hit(s,625,x,y,'target');
    if(game.crown===7){
      game.crown=0;game.lastJackpot=s.t;
      s.siege.flux=100;hit(s,5000,223,-830,'vault');
    }
  }
  for(let i=0;i<kickers.length;i++){
    const [x,y]=kickers[i];
    if(s.fleet.departure||Math.hypot(b.x-x,b.y-y)>20||game.cool[10+i]>s.t)continue;
    score(10+i,x,y,460,'sling');
    // Preserve the angle and momentum of the entry. Opposing scoops
    // with identical fixed exits can otherwise feed each other forever.
    const dir=x<223?1:-1,angle=(b.x-x)/20;
    const speed=Math.hypot(b.vx,b.vy);
    b.vx=dir*(i%2?201:146)+angle*121+b.vx*.21;
    b.vy=-Math.min(960,590+speed*.42+dir*angle*100);
  }
  for(let i=0;i<spinners.length;i++){
    const [x,y]=spinners[i];
    if((b.y-y)*(oldY-y)>0||Math.abs(b.x-x)>62||game.cool[16+i]>s.t)continue;
    game.spin[i]=s.t+1.2;
    score(16+i,x,y,125*Math.max(1,Math.floor(Math.abs(b.vy)/180)),'spinner');
    if(b.vy< -318){
      b.vy=Math.min(-962,b.vy);
      if(i===0)b.vx=(223-b.x)*2.61;
      else b.vx=(b.x<223?1:-1)*284;
    }
  }
}

export function drawExtension(ctx,s){
  const g=s.spine;
  ctx.save();ctx.beginPath();ctx.moveTo(...nose[0]);for(const p of nose)ctx.lineTo(...p);
  ctx.fillStyle='#182341';ctx.fill();ctx.lineWidth=6;ctx.strokeStyle='#6aeee0';ctx.stroke();
  function disc(x,y,r,c){
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=c;ctx.fill();
  }
  for(const [i,b] of switches.entries()){
    disc(b.x,b.y,b.r,g?.cool[i]>s.t?'#fff':'#fe8659');disc(b.x,b.y,b.r-7,'#10223a');
    disc(b.x,b.y,12,'#f1ba67');
  }
  for(const [i,[x,y]] of crowns.entries())disc(x,y,18,g?.crown&(1<<i)?'#ffce57':'#618ca6');
  for(const [i,[x,y]] of banks.entries()){
    ctx.fillStyle=g?.bank&(1<<i)?'#253804':'#ffc150';ctx.fillRect(x-7,y-20,14,40);
  }
  for(const [x,y] of kickers){disc(x,y,20,'#55ffcb');disc(x,y,15,'#142031');}
  for(const [x,y] of spinners){
    ctx.fillStyle='#4dcdb6';ctx.fillRect(x-62,y-5,124,10);
  }
  ctx.textAlign='center';ctx.font='800 15px system-ui';ctx.fillStyle='#efffff';
  ctx.fillText('CROWN VAULT',223,-770);ctx.fillText('DROP BANK',223,-323);
  ctx.restore();
}

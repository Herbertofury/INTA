// The deck uses metres. +x is starboard, -z is forward, y is height.
// Table time stays frozen from dismount until the player reaches the sphere.
export const hatch={x:0,z:10};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const bulkheads=[[-4,3,1.15],[4,3,1.15],[-4,-4,1.15],[4,-4,1.15]];
export function dismount(table){
  if(table.deck||!table.fleet)return;
  const late=table.fleet.index===2;
  table.deck={late,t:0,x:hatch.x,z:hatch.z-3,yaw:0,pitch:0,vx:0,vz:0,shield:100,hurt:-5,heat:0,
    camera:table.fleet.camera??'third',cool:0,dash:0,dashHeld:false,step:0,streak:0,
    cells:(late?[[-8,6],[8,6],[0,-11]]:[[-8,-7],[8,-7],[0,-11]]).map(([x,z])=>({x,z})),
    drones:Array.from({length:late?7:4},(_,i)=>({x:0,z:-9,h:1.5,i,hp:late?5:3,fire:1.6+i*.49,hurt:-5})),
    orbs:[],blasts:[],traces:[],respawn:0};
  table.events.push({type:'dismount'});
}
export function goal(deck){
  let target=hatch,nearest=Infinity;
  for(const c of deck.cells){
    const d=Math.hypot(deck.x-c.x,deck.z-c.z);
    if(d<nearest){target=c;nearest=d;}
  }
  return target;
}
export function blocked(x,z,r=.4){
  return Math.abs(x)>11-r||Math.abs(z)>14-r||bulkheads.some(([a,b,c])=>(a-x)**2+(b-z)**2<(r+c)**2);
}
function clearLine(x,z,dx,dz){
  for(const [a,b,r] of bulkheads){
    const k=clamp(((a-x)*dx+(b-z)*dz)/(dx*dx+dz*dz||1),0,1);
    if((a-x-k*dx)**2+(b-z-k*dz)**2<r*r)return false;
  }
  return true;
}
function shoot(s,d,input){
  const automatic=input.auto||!input.manual;
  let closest=Infinity,target=null;
  const dx=Math.sin(d.yaw),dz=-Math.cos(d.yaw);
  for(const e of d.drones){
    const u=e.x-d.x,v=e.z-d.z,l=Math.hypot(u,v);
    const error=Math.hypot(u*dz-v*dx,e.h-1.5-l*Math.tan(d.pitch));
    if(!automatic&&(dx*u+dz*v<0||error>1+l*.055))continue;
    const weight=automatic?l:error;
    if(weight<closest&&clearLine(d.x,d.z,u,v)){closest=weight;target=e;}
  }
  let range=0;
  if(!target)while(range<34&&!blocked(d.x+dx*range,d.z+dz*range,.02))range+=.12;
  d.heat=.11;d.cool=s.siege.armament==='lance'?.31:.115;
  d.traces.push({x:d.x+dx*.72-dz*.28,z:d.z+dz*.72+dx*.28,h:1.27,
    u:target?.x??d.x+range*dx,v:target?.z??d.z+range*dz,y:target?.h??1.5+range*Math.tan(d.pitch),time:d.t});
  s.events.push({type:'siege-fire'});
  if(!target)return;
  target.hp-=(s.siege.armament==='lance'?3:1)+(s.siege.upgrades.capacitor??0);
  target.hurt=d.t;
  if(target.hp>0)return;
  d.drones.splice(d.drones.indexOf(target),1);
  d.blasts.push({...target,time:d.t});d.streak++;
  s.score+=150*d.streak*s.multiplier;s.events.push({type:'siege-kill'});
}
export function stepDeck(s,dt,k){
  const d=s.deck;
  d.t+=dt;
  if(d.respawn>0){d.respawn=Math.max(0,d.respawn-dt);return;}
  d.yaw+=(k.turn||0)*dt*2.65;
  d.pitch=clamp(d.pitch+(k.tilt||0)*dt*1.6,-.83,.83);
  const f=clamp((k.forward||0)-(k.backward||0)+(k.stickZ||0),-1,1);
  const side=clamp((k.right?1:0)-(k.left?1:0)+(k.stickX||0),-1,1);
  if(k.charge&&!d.dashHeld&&d.dash<=0){
    d.dash=1.03;s.events.push({type:'launch'});
  }
  d.dashHeld=k.charge;d.dash=Math.max(0,d.dash-dt);
  const speed=(d.dash>.86?19:7.6)/Math.max(1,Math.hypot(f,side)),blend=1-Math.exp(-dt*22);
  const c=Math.cos(d.yaw),q=Math.sin(d.yaw);
  d.vx+=((side*c+f*q)*speed-d.vx)*blend;d.vz+=((side*q-f*c)*speed-d.vz)*blend;
  const x=d.x+d.vx*dt,z=d.z+d.vz*dt;
  if(!blocked(x,d.z))d.x=x;
  if(!blocked(d.x,z))d.z=z;
  d.step+=Math.hypot(d.vx,d.vz)*dt;
  for(const e of d.drones){
    const a=d.t*.91+e.i*2.4;
    e.x=(e.i%2?1:-1)*(e.i===0?1.4:7.4)+Math.sin(a)*1.55;
    e.z=-10+(e.i%4)*4.1+Math.cos(a)*1.4;e.h=1.65+Math.sin(2*a)*.48;
    if(e.fire<d.t){
      e.fire=d.t+(d.late?1.55:2.15);
      const dx=d.x-e.x,dz=d.z-e.z,speed=(d.late?9:7.2)/(Math.hypot(dx,dz)||1);
      d.orbs.push({x:e.x,z:e.z,vx:dx*speed,vz:dz*speed,h:e.h});
    }
  }
  for(let i=d.orbs.length-1;i>=0;i--){
    const o=d.orbs[i];o.x+=o.vx*dt;o.z+=o.vz*dt;
    if(blocked(o.x,o.z,.1)){d.orbs.splice(i,1);continue;}
    if(Math.hypot(o.x-d.x,o.z-d.z)<.69){
      d.orbs.splice(i,1);
      if(d.dash>.86||d.t-d.hurt<.42)continue;
      d.shield-=16;d.hurt=d.t;d.streak=0;s.events.push({type:'siege-alarm'});
      if(d.shield<=0){
        Object.assign(d,{x:0,z:hatch.z-3,vx:0,vz:0,shield:100,yaw:0,pitch:0,respawn:1.4,orbs:[]});
        return;
      }
    }
  }
  d.cool-=dt;d.heat=Math.max(0,d.heat-dt);
  if(k.fire&&d.cool<=0)shoot(s,d,k);
  while(d.traces.length&&d.traces[0].time<d.t-.095)d.traces.shift();
  while(d.blasts.length&&d.blasts[0].time<d.t-.36)d.blasts.shift();
  for(let i=d.cells.length-1;i>=0;i--){
    const cell=d.cells[i];
    if(Math.hypot(cell.x-d.x,cell.z-d.z)>1.24)continue;
    d.cells.splice(i,1);s.events.push({type:'skill'});s.score+=500*s.multiplier;
    d.shield=Math.min(100,d.shield+15);
  }
  if(!d.cells.length&&Math.hypot(hatch.x-d.x,hatch.z-d.z)<1.55){
    s.deck=null;s.siege.flux=100;s.saveUntil=s.t+8;
    s.fleet.fuel=(s.fleet.fuel||0)|(1<<s.fleet.index);
    s.events.push({type:'refuelled'});
  }
}

export function mapDeck(ctx,d){
  ctx.save();
  ctx.fillStyle='#051025';ctx.fillRect(0,0,480,680);
  ctx.translate(240,342);ctx.scale(18,18);
  ctx.strokeStyle='#506681';ctx.lineWidth=.06;
  for(let x=-11;x<11;x+=2)for(let z=-14;z<14;z+=2){
    ctx.fillStyle=(x+z)%4===1?'#1e3753':'#1c314a';
    ctx.fillRect(x,z,2,2);ctx.strokeRect(x,z,2,2);
  }
  function dot({x,z},r,color){
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,z,r,0,Math.PI*2);ctx.fill();
  }
  for(const [x,z,r] of bulkheads){
    dot({x,z},r,'#7ba3af');dot({x,z},r*.88,'#071529');
  }
  dot(hatch,1.45,'#ffad67');dot(hatch,1,'#101934');
  for(const cell of d.cells)dot(cell,.65,'#69ffe0');
  for(const e of d.drones)dot(e,.8,'#ff5580');
  for(const o of d.orbs)dot(o,.28,'#ff8967');
  ctx.strokeStyle='#aef7ff';ctx.lineWidth=.09;
  for(const l of d.traces){ctx.beginPath();ctx.moveTo(l.x,l.z);ctx.lineTo(l.u,l.v);ctx.stroke();}
  dot(d,.49,'#fff');
  ctx.beginPath();ctx.moveTo(d.x,d.z);ctx.lineTo(d.x+Math.sin(d.yaw),d.z-Math.cos(d.yaw));ctx.stroke();ctx.restore();
  ctx.font='bold 16px system-ui';ctx.textAlign='center';ctx.fillStyle='#f1fcff';
  ctx.fillText(d.cells.length?'Collect the green fuel cells':'Return to the orange hatch',240,632);
  ctx.fillText('WASD or drag left to move  ·  X to fire',240,660);
}

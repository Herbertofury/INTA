// Command ships use a single health budget. Each reactor pod is a physical
// target. A centre hit passes through the deflector, a direct pod hit breaks
// the deflector faster. Only the parent counts toward the wave manifest.
export const commands=[
  {name:'Daybreak',id:'kite',core:14,guard:5,span:70,r:31,period:3.6,tint:'#ffac46',hot:'#ff5731',eye:'#50fff5'},
  {name:'Bellows',id:'mill',core:23,guard:7,span:81,r:34,period:3.3,tint:'#ff6941',hot:'#ff3c25',eye:'#ffde80'},
  {name:'Vesper',id:'moth',core:41,guard:10,span:95,r:37,period:2.85,tint:'#ff69b5',hot:'#ee375e',eye:'#94eeff'}
];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=x=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
export function commission(s,e){
  const g=s.siege;
  e.flag=Math.min(2,s.fleet.index);
  const c=commands[e.flag];
  const hp=c.core+c.guard*2;
  const home=clamp(s.ball.y-136,-1470,158);
  Object.assign(e,{hp,maxHp:hp,x:223,y:home-163,from:home-163,home,
    radius:c.r,pass:0,exposed:false,commandAt:g.elapsed,nextFire:g.elapsed+2.46,
    parts:[-1,1].map(side=>({side,hp:c.guard,max:c.guard,radius:19+e.flag,x:223+side*c.span*.3,y:home-162,
      spark:-9,broken:-10,ramAt:0,warning:-10,ready:-10}))});
  s.events.push({type:'command',name:c.name,tint:c.tint});
  return e;
}
function order(s,e,p,angle,delay,dmg){
  const g=s.siege,c=commands[e.flag];
  const until=g.elapsed+delay;
  if(p){p.warning=g.elapsed;p.ready=Math.max(p.ready,until);}
  g.warnings.push({x:p?.x??e.x,y:p?.y??e.y,angle,until,damage:dmg,origin:e.id,
    side:p?.side??0,tint:p?c.tint:c.hot,speed:195+e.flag*17,at:g.elapsed});
}
function orders(s,e){
  const g=s.siege,c=commands[e.flag],a=s.ball;
  const centre=Math.atan2(a.y-e.y,a.x-e.x);
  const pass=e.pass++;
  for(const p of e.parts){
    if(p.hp<=0)continue;
    const aim=Math.atan2(a.y-p.y,a.x-p.x);
    if(e.flag===0){
      order(s,e,p,aim,p.side<0?.82:1.06,6);
    }else if(e.flag===1){
      for(let j=0;j<3;j++)order(s,e,p,aim+.19*(j-1)*p.side,.81+.19*j,7);
    }else{
      const sign=pass%2?-1:1;
      for(let j=0;j<3;j++)order(s,e,p,aim+sign*p.side*(.29-j*.2),.79+.12*j,8);
    }
  }
  if(e.exposed){
    const n=1+e.flag;
    for(let j=-n;j<=n;j++)order(s,e,null,centre+j*.185,.62+.077*Math.abs(j),7+e.flag);
  }else if(e.flag===2||pass%2===1)order(s,e,null,centre,.95,7);
  g.nextSignal=g.elapsed+.35;
  e.nextFire=g.elapsed+c.period*(e.exposed?.64:1);
  s.events.push({type:'command-pulse'});
}

export function flyCommand(s,e,dt){
  const g=s.siege,clock=g.elapsed,c=commands[e.flag],t=e.age;
  const debut=smooth(t/1.44);
  // Crossing decks takes time. The craft cannot teleport onto the ball
  // or stay parked at the drains. Shooting across an open lane is viable.
  const desired=clamp(s.ball.y-136,-1470,158);
  const hold=e.exposed&&clock-e.breachAt<1.1;
  if(!hold&&t>1.45&&clock-(e.lock??-5)>.2){
    const distance=desired-e.home;
    const rate=distance>0?144:184;
    if(Math.abs(distance)>89)e.home+=clamp(distance,-rate*dt,rate*dt);
  }
  e.x=223+debut*(54-e.flag*7)*Math.sin((.74+.1*e.flag)*t+e.phase);
  e.y=e.from+(e.home-e.from)*debut+9*Math.sin(t*1.7);
  const open=.36+.64*smooth((t-.28)/1.02);
  e.span=open*(c.span+Math.sin(t*1.88)*8);
  for(const p of e.parts){
    if(p.hp<=0)continue;
    const reach=p.side*e.span;
    p.x=e.x+reach;
    p.y=e.y+(e.flag===1?17:-9)+Math.cos(t*2.06+1.05*p.side)*(e.flag===2?24:12);
    // The armour tips are additional physical banking surfaces. Store their
    // transforms once for impacts, the incident shot test and both renderers.
    const sweep=Math.cos(t*2.7+p.side*.52);
    p.outer??={side:p.side,radius:[13,15,16][e.flag],tip:true};
    p.outer.x=p.x+p.side*(e.flag===1?26:e.flag===2?40:39);
    p.outer.y=p.y+(e.flag===0?-20+9*sweep:e.flag===1?27+9*sweep:-36+21*sweep);
    p.outer.hp=p.hp;
  }
  for(const w of g.warnings){
    if(w.origin!==e.id)continue;
    const socket=w.side?e.parts[w.side>0?1:0]:e;
    w.x=socket.x;w.y=socket.y;
  }
  if(clock>=e.nextFire&&!hold){
    orders(s,e);e.lock=clock+1.2;
  }
}

// Return the point in the trajectory that's encountered first. Keep the
// old centre collider for true centre hits, even if a wing is behind it.
export function commandContact(e,ax,ay,bx,by,margin=2){
  if(!e.parts)return e.hp>0&&(ax-e.x)**2+(ay-e.y)**2<=(e.radius+margin)**2?e:null;
  let best=Infinity,target=null;
  const dx=bx-ax,dy=by-ay,scale=dx*dx+dy*dy;
  const test=p=>{
    if(p.hp<=0)return;
    const u=p.x-ax,v=p.y-ay,r=p.radius+margin;
    if(Math.abs(u)>r+Math.abs(dx)||Math.abs(v)>r+Math.abs(dy))return;
    const dot=u*dx+v*dy;
    const distance=u*u+v*v-r*r;
    let at=0;
    if(distance>0){
      if(dot<=0||scale<1e-9)return;
      const disc=dot*dot-scale*distance;
      if(disc<0)return;
      at=(dot-Math.sqrt(disc))/scale;
    }
    if(at<=1&&at<best){target=p;best=at;}
  };
  test(e);
  for(const p of e.parts)if(p.hp>0){
    test(p);
    if(p.outer)test(p.outer);
  }
  return target;
}
function cancel(g,e,side){
  for(let j=g.warnings.length-1;j>=0;j--){
    const w=g.warnings[j];
    if(w.origin===e.id&&(!side||w.side===side))g.warnings.splice(j,1);
  }
}
function shed(s,e,p){
  const g=s.siege,c=commands[e.flag];
  cancel(g,e,p.side);
  p.broken=g.elapsed;
  const points=(900+400*e.flag)*s.multiplier;
  s.score+=points;g.flux=Math.min(100,g.flux+22);
  s.flashes.push({x:p.x,y:p.y,points,t:s.t});
  if(s.flashes.length>18)s.flashes.shift();
  s.events.push({type:'pod-break',x:p.x,y:p.y,side:p.side,points,tint:c.tint});
}
// Energy from a ram travels through the shield. A deliberate contact on
// one of the exposed parts has a higher yield than a hit on the main body.
export function crackCommand(s,e,amount,part){
  const g=s.siege,c=commands[e.flag];
  if(part?.tip)part=e.parts[part.side<0?0:1];
  const direct=part&&part!==e&&part.hp>0;
  const force=amount+(direct?Math.ceil(amount*.5):0);
  let left=force;
  while(!e.exposed&&left>0){
    const p=direct&&part.hp>0?part:e.parts.find(v=>v.hp>0);
    if(!p)break;
    const n=Math.min(p.hp,left);left-=n;p.hp-=n;p.spark=g.elapsed;
    if(!direct)g.arcs.push({x:e.x,y:e.y,toX:p.x,toY:p.y,until:s.t+.14});
    if(!p.hp)shed(s,e,p);
    if(!e.parts.some(v=>v.hp>0)){
      e.exposed=true;e.breachAt=g.elapsed;
      e.nextFire=g.elapsed+1.18;cancel(g,e);
      s.events.push({type:'command-open',name:c.name});
    }
  }
  if(e.hp<=force){
    cancel(g,e);
    g.fall={x:e.x,y:e.y,at:s.t,flag:e.flag,phase:e.phase};
    s.events.push({type:'command-down',name:c.name,tint:c.tint});
  }
  return force;
}
export function pickPod(e,b){
  let best=Infinity,target;
  for(const p of e.parts){
    if(p.hp<=0)continue;
    const dd=(p.x-b.x)**2+(p.y-b.y)**2;
    if(dd<best){best=dd;target=p;}
  }
  return target||e;
}

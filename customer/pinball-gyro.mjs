// The sphere is the hit surface. A non-colliding gimbal follows the aim,
// shocks travel along the muzzle axis and the optical compass stays legible
// even with the ball below a ramp or viewed from the whole-table camera.
import {capacity} from './pinball-reactors.mjs';
import {traceKick,driveMode} from './pinball-thrust.mjs';

const dark='#071229',cream='#fff7de',gold='#ffc357',light='#6cf8ff';
const rim=['#8dd7fd','#fcb353','#ac91ff','#ff8bc1','#c1eaff'];
const tools=['pulse','lance','fan','bank','chain'];
const palette=g=>rim[tools.indexOf(g.armament)]||rim[0];
function orient(s,aim){
  const g=s.siege,b=s.ball,k=g.kick;
  if(k&&s.t>=k.time&&s.t-k.time<.082)return Math.atan2(k.dy,k.dx);
  if(aim)return Math.atan2(aim.y-b.y,aim.x-b.x);
  if(g.aimAt&&s.t-g.aimAt.t<.36)return g.aimAt.angle;
  let nearest=Infinity,target;
  for(const e of g.enemies){
    const d=((e.x-b.x)**2+(e.y-b.y)**2)*(e.latched?.24:1);
    if(e.hp>0&&d<nearest){nearest=d;target=e;}
  }
  if(target)return Math.atan2(target.y-b.y,target.x-b.x);
  // X with no target is a climb. Its direction is always down the table.
  return !s.pull&&s.fleet&&!s.inShooter&&s.phase==='playing'?Math.PI/2:-Math.PI/2;
}

export function chronicle(s){
  const {x,y}=s.ball;
  const trail=s.trail,last=trail.at(-1);
  if(last&&Math.max(Math.abs(last.x-x),Math.abs(last.y-y))>82)trail.length=0;
  if(last&&s.t>=last.t&&s.t-last.t<1/100)return;
  const p=trail.length>=13?trail.shift():{};
  p.x=x;p.y=y;p.t=s.t;p.lift=s.orbit?.lift||s.lift||0;
  trail.push(p);
}

// One bucket per existing material. All housings, moving sleeves, hot exhaust
// and tracer paths share the cabinet's instance buffers and are transient.
export function gimbal(b,s,aim,z,motion){
  const {x,y}=s.ball,g=s.siege,angle=orient(s,aim);
  const u=Math.cos(angle),v=Math.sin(angle);
  const k=g.kick,age=k?s.t-k.time:9;
  const fire=motion&&age>=0?Math.max(0,1-age/.176):0;
  const drive=driveMode(s),empty=g.rounds===0&&!drive;
  const color=empty?'#ff7764':s.t<g.flashUntil?light:palette(g);
  const heat=s.t<g.flashUntil||g.overload>0;
  const {bar,disc,ring,piece,glow}=b;
  if(motion){
    const trail=s.trail;
    const bright=heat||s.t<s.overdriveUntil;
    for(let i=1;i<trail.length;i++){
      const a=trail[i-1],c=trail[i],f=1-(s.t-a.t)/.195;
      if(f<=0||Math.abs(a.x-c.x)+Math.abs(a.y-c.y)<.88)continue;
      bar(a.x,a.y,a.lift+9,c.x,c.y,c.lift+9,7*f,3*f,bright?'#e7812d':'#2086ae','glass');
      bar(a.x,a.y,a.lift+9,c.x,c.y,c.lift+9,2.1*f,1.3*f,bright?'#fff1be':light,'light');
      if(i%2===0)glow(c.x,c.y,c.lift+9,33*f,bright?'#ff9f37':'#1787af');
    }
  }
  // Ceramic equator, a tungsten pivot, amber aft power cells. Keep the
  // mirrored pinball shell visible through the middle of the mechanism.
  ring(x,y,z+9.4,9.5,dark,'metal');
  ring(x,y,z+11.3,9.4,heat?gold:color);
  for(const sign of [-1,1]){
    const back=sign*5.6;
    piece('box',x-u*7-v*back,y-v*7+u*back,z+11,6,5,4,dark,'metal',angle);
    piece('box',x-u*10-v*back,y-v*10+u*back,z+11,1,3,3,empty?'#fc4f50':gold,'light',angle);
    const r=8.5*sign,sideX=x-v*r,sideY=y+u*r;
    const slide=fire*fire*5.6;
    piece('box',sideX,sideY,z+10,13.5,6.5,4.5,dark,'metal',angle);
    disc(sideX,sideY,z+13,3.3,2.4,'#d4974f','metal','stud');
    disc(sideX,sideY,z+14.3,2,1,color,'light','stud');
    const length=g.armament==='lance'?17:g.armament==='fan'?10:13.5;
    const f=length-slide;
    const muzzle=(a,d,w,h,tint,finish='metal')=>bar(sideX+u*a,sideY+v*a,z+11,sideX+u*d,sideY+v*d,z+11,w,h,tint,finish);
    muzzle(2.5,f,3.15,3.1,'#c1cbdc');
    muzzle(f-3,f+.5,4.2,5,dark);
    muzzle(f-.8,f+.4,4.32,5.1,color,'light');
    if(fire){
      const end=11+(g.armament==='lance'?30:18)*fire;
      muzzle(f+1,end,fire*2.3,fire*2.3,cream,'light');
      glow(sideX+u*f,sideY+v*f,z+13,fire*44,heat?gold:color);
      for(let j=0;j<3;j++){
        const jx=k.x+k.dx*(9+age*(112+j*49))-k.dy*sign*(6+age*50*j);
        const jy=k.y+k.dy*(9+age*(112+j*49))+k.dx*sign*(6+age*50*j);
        bar(jx,jy,k.lift+11+j,jx+u*4*fire,jy+v*4*fire,k.lift+12+j,1.35*fire,1.35*fire,j%2?cream:color,'light');
      }
    }
  }
  if(motion&&k&&age>=0&&age<.18){
    ring(k.x,k.y,k.lift+8,5+age*125,age<.072?cream:color,'glass');
  }
  // A heavy coil, prism and fork should be distinguishable in flight.
  if(g.armament==='lance'||g.armament==='fan'){
    const width=g.armament==='lance'?4:9;
    piece('box',x+u*(10-fire*4),y+v*(10-fire*4),z+10,7,5,width,dark,'metal',angle);
    piece('box',x+u*(12-fire*4),y+v*(12-fire*4),z+13,2,1,width-1,color,'light',angle);
  }
  if(g.armament==='chain'||g.armament==='bank'){
    for(const side of [-1,1]){
      const r=side*12;
      piece('box',x-v*r,y+u*r,z+10,6,2,3,cream,'metal',angle);
      piece('box',x-v*r,y+u*r,z+11.1,5,1,2,color,'light',angle);
    }
  }
}

// An open reticle, with a notch on the shot side and an amber chevron on
// the impulse side. Never move the centre of the actual physical ball.
export function compass(ctx,s,aim,motion,project,width,height){
  if(!s.siege||s.deck||s.phase!=='playing'||s.inShooter||s.fleet?.flight)return;
  const {x,y}=s.ball,g=s.siege,drive=driveMode(s),lift=(s.orbit?.lift||s.lift||0)+9;
  const q=orient(s,aim);
  const [x0,y0]=project(x,y,lift),[x1,y1]=project(x+Math.cos(q)*12,y+Math.sin(q)*12,lift);
  const r=Math.min(42,Math.max(width<500?14:16,Math.hypot(x1-x0,y1-y0)+6));
  if(height&&(x0< -r||x0>width+r||y0< -r||y0>height+r))return;
  const a=Math.atan2(y1-y0,x1-x0);
  const n=capacity(g),f=drive?1:(g.rounds??n)/n;
  const t=s.t-g.reloaded?.time;
  const reloading=t>=0&&t<.34&&motion;
  const tint=!f?'#ff7363':reloading?cream:drive||f>.25?light:gold;
  const line=(c,w)=>{
    ctx.strokeStyle='#020b20d9';ctx.lineWidth=w+2.3;ctx.stroke();
    ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke();
  };
  ctx.save();
  // Draw the trajectory last in screen coordinates to stay readable on
  // the underside of reversing wires and on panned ultrawide cameras.
  if(aim){
    traceKick(s,aim,(tx,ty,i)=>{
      const [u,v]=project(tx,ty,lift);
      if(Math.hypot(u-x0,v-y0)<r+6)return;
      ctx.beginPath();ctx.arc(u,v,i===7?4.7:1.65,0,Math.PI*2);
      if(i===7)line(gold,1.7);
      else{ctx.fillStyle=gold;ctx.fill();ctx.lineWidth=.85;ctx.strokeStyle=dark;ctx.stroke();}
    });
  }
  ctx.translate(x0,y0);ctx.rotate(a);
  ctx.lineCap='round';ctx.lineJoin='round';
  for(const sign of [-1,1]){
    const start=sign*.83,end=sign*2.22;
    ctx.beginPath();ctx.arc(0,0,r,start,end,sign<0);line('#375073',1.7);
    if(f>0){
      ctx.beginPath();ctx.arc(0,0,r,end,end+(start-end)*f,sign>0);line(tint,1.7);
    }
  }
  if(reloading){
    ctx.globalAlpha=1-t/.34;
    ctx.beginPath();ctx.arc(0,0,r+19*t/.34,0,Math.PI*2);line(light,1.8);
    ctx.globalAlpha=1;
  }
  if(aim||g.kick&&s.t-g.kick.time<.32){
    const x=r+2;
    ctx.beginPath();ctx.moveTo(x-4,-4);ctx.lineTo(x+1,0);ctx.lineTo(x-4,4);line(f?cream:'#ff6d68',2);
    if(f){
      const sign=(aim?s.pull:g.kick?.pull)?1:-1;
      const at=sign>0?x+6:x;
      ctx.beginPath();ctx.moveTo(sign*(at-3),-4);ctx.lineTo(sign*(at+1),0);ctx.lineTo(sign*(at-3),4);line(gold,2);
    }
  }
  ctx.restore();
}

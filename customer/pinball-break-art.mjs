import {clamp,floorAt} from './pinball-rooms.mjs';
import {profileOf,breakRoute} from './pinball-salvage.mjs';

const shield='#ffb860',hot='#ff6744',amber='#ff9b36',white='#fffbd5',wire='#521426';
const plating={danger:'#3694c1',skate:'#ef512c',sentinel:'#f7e7c9',lancer:'#e4a850',warden:'#9f76d3'};
const ichor=['#8f0024','#cf132c','#7e071f','#da1022','#5f071f'];
const tau=2*Math.PI;
const unit=(n)=>((Math.sin(n*41.27+8.92)*4108.164%1)+1)%1;
function threads(b,from,to,sag,wiggle,tint,thickness){
  let prev=from;
  for(let i=1;i<=7;i++){
    const t=i/7,s=Math.sin(t*Math.PI);
    const p=[from[0]+(to[0]-from[0])*t+wiggle*s*Math.sin(tau*t),
      from[1]+(to[1]-from[1])*t+wiggle*s*Math.cos(tau*t),
      from[2]+(to[2]-from[2])*t-sag*s];
    b.bar(...prev,...p,thickness,thickness,tint);
    prev=p;
  }
}

// Retractable coil. The shuttle and collars share a moving local frame
// along the line between the glove and the locking socket.
function tetherLine(b,hand,hook,charge,a,cast,spread,u,motion){
  const dx=hook[0]-hand[0],dz=hook[1]-hand[1],dy=hook[2]-hand[2];
  const horizontal=Math.hypot(dx,dz);
  const theta=Math.atan2(horizontal,dy),azimuth=Math.atan2(dx,dz);
  const len=Math.hypot(horizontal,dy);
  if(len<.002||cast<=.01)return;
  const l=cast*(2-cast);
  const at=k=>[hand[0]+dx*k,hand[1]+dz*k,hand[2]+dy*k];
  const sag=.065*(1-spread);
  const tip=at(l);
  threads(b,hand,tip,sag,0,'#542432',.026);
  const wave=motion?a*u*19:0;
  for(const turn of [-1,1]){
    let prev=hand;
    for(let i=1;i<=15;i++){
      const k=i/15,bow=Math.sin(k*Math.PI),q=k*13+wave;
      const offset=.023*turn*bow;
      const p=at(k*l);
      p[0]+=offset*Math.cos(q)*Math.cos(azimuth);
      p[1]-=offset*Math.cos(q)*Math.sin(azimuth);
      p[2]+=offset*Math.sin(q)-bow*sag;
      b.bar(...prev,...p,.011,.011,turn===1?white:charge,'light');
      prev=p;
    }
  }
  for(const [k,r,h,tint,material] of [[0,.035,.065,'#433947','metal'],[.035,.041,.014,charge,'light'],
    [.916,.045,.064,'#29273e','metal'],[.96,.059,.076,'#c77948','metal'],[1,.064,.026,white,'light']]){
    b.pose('stud',...at(k*l),r,h,r,tint,material,theta,azimuth);
  }
  const r=.057+.045*spread;
  b.pose('ring',...tip,r,.19,r,charge,'light',theta,azimuth);
  if(motion)for(let i=0;i<3;i++){
    const k=1-((u*4+i/3)%1),p=at(k*l);
    p[2]-=sag*Math.sin(Math.PI*k);
    b.pose('ring',...p,.037,.112,.037,charge,'light',theta,azimuth);
  }
}

function tether(b,d,v,motion,hands,sockets){
  const f=d.execution,u=f.progress;
  const nx=Math.cos(d.yaw),nz=Math.sin(d.yaw);
  const right=(x,z,h)=>[d.x+nx*x+nz*z,d.z+nz*x-nx*z,d.y+h];
  const pull=clamp((u-.24)/.28,0,1),spread=Math.sin(pull*Math.PI/2);
  const cast=clamp(u/.15,0,1),release=clamp((u-.5)*3,0,1);
  const reverse=f.route==='reversal',shear=f.route==='feather',crush=f.route==='meltdown';
  const charge=reverse?'#2af0ff':shear?'#d6a2ff':crush?hot:shield;
  const focus=sockets?.core??[f.x+f.dx,f.z+f.dz,(v?.h??f.h)];
  const reach=Math.hypot(focus[0]-d.x,focus[1]-d.z);
  const dock=right(.177*release+(shear?f.hand*.24*(1-release):0),
    Math.min(1,reach)*(.92-(reverse?.21:.45)*pull),1.406-.34*release+(reverse?.24:0));
  if(f.route&&u<.78){
    // Scissor the charge along the exposed wing, wind a returned bolt into
    // a helix, or trap the reactor between two collapsing iris rings.
    const t=motion?u:.43;
    const core=right(0,reach*.89,(v?.h??d.y+1.56)-d.y);
    const fold=clamp((u-.46)/.24,0,1);
    if(reverse){
      for(let j=0;j<2;j++){
        const path=k=>{
          const r=(.36+.23*Math.sin(Math.PI*k))*(1-.8*fold);
          const angle=(t*2-k*.97+j*.5)*tau;
          return right(Math.sin(angle)*r,.38+k*(reach-.11),1.56+Math.cos(angle)*r+.18*k);
        };
        let from=path(0);
        for(let i=1;i<=28;i++){
          const p=path(i/28),width=(1-fold)*(.012+.023*i/28);
          b.bar(...from,...p,width,width,j?charge:white,'light');
          from=p;
        }
      }
    }
    if(shear){
      const hook=sockets?.spars[+(f.hand>0)]??right(f.hand*(1.32+.55*spread),reach+.15,2.16+.58*spread);
      const span=.5-.33*Math.cos(clamp((u-.29)*3.4,0,1)*Math.PI);
      const v=hands?.[+(f.hand<0)]??right(-f.hand*(.24+.17*span),.63,1.19+.37*cast-.31*(1-span));
      threads(b,v,hook,.074*(1-pull),.005,charge,.017*(1-fold));
      threads(b,v,hook,.074*(1-pull),.005,white,.009*(1-fold));
      for(let j=0;j<7;j++){
        const k=(t*2+j/7)%1,span=(1-fold)*.017;
        const point=v.map((a,i)=>a+(hook[i]-a)*k);
        point[2]-=.074*(1-pull)*Math.sin(Math.PI*k);
        b.piece('gem',...point,span,.039*(1-fold),span,j%3?white:charge,'light',t*6);
      }
    }
    if(crush){
      for(let i=0;i<3;i++){
        const r=.92-.81*pull+fold*(1.7-i*.33);
        b.pose('ring',...core,r,.27*(1-fold),r,i?charge:white,'light',Math.PI*.5+.74*(i-1),-d.yaw+t*3);
        for(let j=0;j<8;j++){
          const angle=tau*j/8+i*.43+t*2;
          const p=right(Math.cos(angle)*r,reach*.89+i*.06,1.54+Math.sin(angle)*r);
          b.piece('gem',...p,.045*(1-fold),.13*(1-fold),.049*(1-fold),i?charge:white,'light',angle);
        }
      }
    }
  }
  const center=focus.map((v,i)=>v+(dock[i]-v)*pull);
  if(!f.spent&&v){
    b.pose('ring',v.x,v.z,v.h,v.r*(1.26-.47*cast),.6,v.r*(1.26-.47*cast),charge,'light',Math.PI/2,-d.yaw);
    for(const a of [-1,1]){
      const span=crush?(.52-.46*spread):.36+.61*spread;
      const index=+(a>0);
      const wing=sockets?.hooks[index]??right(a*span*v.r,reach-v.r*(.25+.17*pull),v.h-d.y+.18*a*spread);
      const hand=hands?.[index]??right(a*(.17+.104*spread),.36,1.26+.17*cast-.17*spread);
      tetherLine(b,hand,wing,charge,a,cast,spread,u,motion);
      if(v.type==='danger'&&!(v.lost&(a<0?1:2))){
        const tip=sockets?.spars[index]??right(a*(.22+spread*.95),reach+v.r*.08,v.h-d.y+.42+.19*spread);
        threads(b,wing,tip,.074,.018,hot,.024);
        threads(b,hand,tip,.043,.036,white,.011);
        b.piece('gem',...wing,.066,.17,.096,amber,'light');
      }else if(v.type!=='danger')b.pose('shell',...wing,.29*v.r,.56*v.r,.43*v.r,plating[v.type],'metal',.12,-d.yaw,-a*spread*.68);
      threads(b,center,wing,.27*(1-pull),.05,wire,.034);
      threads(b,center,wing,.15,.044,hot,.019);
    }
  }
  if(u>.24&&u<.82){
    const r=(.066+.059*spread)*(1-release);
    b.piece('gem',...center,r,r*1.73,r,'#fe3150','prism');
    b.pose('ring',...center,r*1.25,r*.56,r*1.25,white,'light',1.31,-d.yaw,motion?u*5:0);
    b.pose('plane',...center,r*6,1,r*6,'#ff513a','bloom',Math.PI/2,-d.yaw);
  }
}
function wreck(b,d,f,room,motion){
  const t=d.t-f.time;
  if(t>=13)return;
  const fade=clamp((13-t)*1.34,0,1);
  const x=f.x,z=f.z,y=f.y,r=f.r,a=f.yaw,s=Math.sin(a),c=Math.cos(a);
  const at=(u,v,h)=>[x+c*u+s*v,z+s*u-c*v,h];
  const burst=motion?Math.min(1,t*1.2):1,stage=Math.min(t,1.35);
  for(const k of [-1,1]){
    const wide=f.type==='danger'?2.38:f.type==='lancer'?2.75:f.type==='warden'?1.76:1.22;
    const u=k*r*(.69+wide*burst),v=.28+r*burst*(k===1?1.1:.49);
    const p=at(u,v+(f.type==='danger'?.68:0),0),floor=floorAt(room,p[0],p[1]);
    const alt=motion?Math.max(floor+.15*r,y+(3.6+k)*stage-9.8*stage*stage):floor+.15*r;
    const transit=alt>floor+.16*r;
    const tilt=transit?k*(.49+stage*6):.04;
    const turn=-a+burst*k*.84;
    p[2]=alt;
    if(Math.abs(p[0])>room.width||p[1]<room.front||p[1]>room.back)continue;
    if(f.type==='danger'&&!(f.lost&(k<0?1:2))){
      // Iridescent vanes detach in curved sections instead of drone shells.
      for(let j=0;j<5;j++){
        const v=turn+j*.27,spread=(j-2)*.26;
        const wx=p[0]+Math.sin(v)*spread,wz=p[1]+Math.cos(v)*spread;
        const wy=alt+.028*j;
        b.pose('gem',wx,wz,wy,.24*fade,.092*fade,(.8-j*.083)*fade,'#162b4a','metal',tilt,v,tilt*.41);
        b.pose('gem',wx,wz,wy+.017,.195*fade,.1*fade,(.73-j*.081)*fade,j%2?'#7456bc':'#2cb0c6','metal',tilt,v,tilt*.41);
      }
    }else if(f.type!=='danger')b.pose('shell',...p,r*.85*fade,r*.3*fade,r*wide*fade,plating[f.type],'metal',tilt,turn,tilt*.87);
    if(f.type!=='danger')b.pose('shell',p[0],p[1],alt+.046,r*.61*fade,r*.36*fade,r*.76*fade,'#152334','metal',tilt,turn,tilt*.93);
    b.pose('stud',p[0],p[1],alt+.081,r*.22*fade,r*.46*fade,r*.22*fade,'#826a63','metal',tilt,turn);
    if(f.type==='danger'&&f.lost){
      const height=alt+.093;
      b.pose('ring',p[0],p[1],height,r*.26*fade,.31*fade,r*.26*fade,'#ff8527','light',tilt,turn);
      b.pose('stud',p[0],p[1],height+.027,.11*fade,.41*fade,.11*fade,'#e6ad60','metal',tilt,turn);
    }
    for(let j=0;j<4;j++){
      const v=at(u-k*(.45+j*.12)*r,.4+j*.14,Math.max(floor+.023,alt-.56-.32*Math.sin(stage*12+j)));
      threads(b,p,v,transit?.24:-.05,motion?.13*Math.cos(stage*7+j):0,[wire,'#a59657','#1b1d27',hot][j],.022*fade);
    }
    if(!transit)b.piece('plane',p[0],p[1],floor+.022,r*1.54*fade,1,r*2*fade,'#000000','shade');
  }
  // Pressurised red hydraulic fluid. Each stream follows a seeded arc and
  // spreads on contact with its actual floor rather than crossing the ramp.
  if(t<.32&&motion){
    const k=1-t/.32;
    b.pose('ring',x,z,y,.9*(1-k)+.07,.24,.9*(1-k)+.07,hot,'light',Math.PI/2,-f.yaw);
    for(let j=0;j<13;j++){
      const q=j*2.4+unit(f.seed),rad=(1-k)*(.4+unit(j)*1.67);
      const flare=n=>at(Math.cos(q)*n,.18+.32*n,y+Math.sin(q)*n);
      b.bar(...flare(rad),...flare(rad+.35*k),.015*k,.019*k,j%3?amber:white,'light');
    }
  }
  const count=f.type==='danger'?94:f.type==='warden'?74:50;
  for(let j=0;j<count;j++){
    const seed=f.seed*81+j,m=unit(seed),v=unit(seed+310),a=unit(seed+19)*tau;
    const speed=(1.2+m*6)*r,up=v*7.4-1.8;
    const k=motion?Math.max(0,t-m*.072):2;
    const impact=(up+Math.sqrt(Math.max(0,up*up+39.2*(y-f.floor))))/19.6;
    const time=Math.min(k,impact),h=y+up*time-9.8*time*time;
    const dx=Math.cos(a)*speed,dy=Math.sin(a)*speed*.62+1.15;
    const pos=at(dx*time,dy*time,h);
    if(Math.abs(pos[0])>=room.width||pos[1]<room.front||pos[1]>room.back)continue;
    const floor=floorAt(room,pos[0],pos[1]);
    const w=(.019+.048*v)*fade,paint=ichor[j%5];
    if(time===impact||h<=floor+.019){
      const rad=w*(1.6+v*2)*Math.min(1,.5+5*(k-time));
      b.pose('spark',pos[0],pos[1],floor+.017+j*.00031,rad,.012,rad*(.5+.25*m),paint,'metal',0,a);
    }else if(k>0){
      const tail=at(dx*(time-.027),dy*(time-.027),h-.027*(up-19.6*time));
      b.bar(...pos,...tail,w,w,paint);
      b.piece('spark',...pos,w,w*1.25,w,paint);
      if(j%4===0)b.bar(...pos,...at(dx*(time-.071),dy*(time-.071),h-.071*(up-19.6*time)),.013,.013,hot,'light');
    }
  }
}
export function breakArt(b,d,room,motion,hands,sockets){
  const v=d.drones.find(e=>d.execution?.id===e.i);
  if(d.execution)tether(b,d,v,motion,hands,sockets);
  for(const f of d.wrecks)wreck(b,d,f,room,motion);
  if(d.grab!=null){
    const e=d.drones.find(e=>e.i===d.grab);
    if(!e)return;
    const phase=motion?Math.sin(d.t*9):0;
    b.pose('ring',e.x,e.z,e.h,e.r*1.53,.43,e.r*1.53,shield,'light',Math.PI/2,-d.yaw);
    for(const a of [-1,1]){
      const h=e.h+a*e.r*(1.67+.12*phase);
      for(const k of [-1,1]){
        b.bar(e.x,e.z,h,e.x+k*e.r*.28*Math.cos(d.yaw),e.z+k*e.r*.28*Math.sin(d.yaw),h+e.r*a*.2,.045,.045,shield,'light');
      }
    }
  }
}

export function salvageHUD(ctx,d,w,h,motion,word){
  const f=d.lastBreak,t=f?d.t-f.time:10;
  const e=d.drones.find(e=>e.i===d.grab);
  if(t<1.35&&motion){
    ctx.save();
    ctx.globalAlpha=Math.min(1,(1.35-t)*2)*.81;
    for(let j=0;j<72;j++){
      const q=unit(j+17)*tau,m=unit(j+49),r=(.47+m*.17)*Math.min(1,.71+t*2.81);
      const x=w*(.5+r*Math.cos(q)),y=h*(.5+r*Math.sin(q)+t*t*(.027+.039*m));
      const size=Math.min(w,h)*(.002+.021*unit(j+129)**3);
      ctx.fillStyle=ichor[j%5];ctx.beginPath();ctx.ellipse(x,y,size*(1.2+.59*m),size*.61,q,0,tau);ctx.fill();
      if(j%2){
        ctx.beginPath();ctx.ellipse(x,y+size*.39,size*.27,size*(.71+t*.85),.022,0,tau);ctx.fill();
      }
    }
    ctx.restore();
  }
  const input=d.device==='pad'?'RB':d.device==='touch'?'TAP':'R';
  const label=e?.type==='danger'?profileOf({type:'danger',route:breakRoute(d,e)}).name.toUpperCase():'RIP CORE';
  const message=d.execution&&!d.execution.spent?profileOf(d.execution).name.toUpperCase():
    t<1.38?f.name.toUpperCase()+'    +'+f.score:e?input+'   /   '+label:null;
  if(!message)return;
  const x=w*.5,y=d.execution?h-(h>430?91:48):h*.5+(w<520?-49:Math.min(85,h*.16));
  const size=w<570?11:14;
  const width=Math.max(202,message.length*size*.71+24);
  ctx.fillStyle='#150f1ae6';ctx.fillRect(x-width/2,y-18,width,28);
  ctx.fillStyle=shield;ctx.fillRect(x-width/2,y+9,width*(d.execution?d.execution.progress:1),2);
  word(ctx,message,x,y,size,shield,.7);
  if(t<1.38&&h>430)word(ctx,'SHIELD  +24    /    '+(f.benefit||'OVERDRIVE'),x,y+29,11,white,.4);
}

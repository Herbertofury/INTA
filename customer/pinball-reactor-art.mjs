import {capacity,coreColor} from './pinball-reactors.mjs';
import {armaments} from './pinball-siege.mjs';

const tau=Math.PI*2,alloy='#95a4bc',iron='#202a3b',blue='#10172c',ivory='#fff7d8';
const glint='#84fff0',crimson='#ff5248';
function segments(core){return core.index===2?12:8;}
function struck(g,core){return g.enemies.some(e=>e.latched&&e.target===core.index);}

// Reactor wells sit flush with the plating. The ball can always roll across
// them, including a dead well with an intact pressure cage.
export function wells(b,s,t){
  const g=s.siege,{ring,disc,bar,glow}=b;
  if(!g.cores||s.fleet?.visit)return false;
  for(const c of g.cores){
    const {x,y,hp}=c,r=c.index===2?23:17,colour=coreColor(c,s.t);
    const attack=struck(g,c),lit=hp>0,n=segments(c);
    disc(x,y,1.3,r+3,2.5,iron,'metal','stud');
    ring(x,y,2.8,r+1.5,alloy,'metal');
    disc(x,y,2.9,r,1.5,blue);
    for(let i=0;i<n;i++){
      const q=tau*i/n-Math.PI/2;
      const active=i<hp/c.max*n;
      const dx=Math.cos(q),dy=Math.sin(q);
      bar(x+dx*r*.74,y+dy*r*.74,4,x+dx*r*.91,y+dy*r*.91,4,r*.24,1,active?colour:'#443849',active?'light':'metal');
    }
    ring(x,y,4,r*.63,lit?colour:'#714142');
    if(lit){
      const q=t*(attack?4:1.46);
      for(let j=0;j<3;j++){
        const a=q+tau*j/3;
        bar(x+Math.cos(a)*r*.25,y+Math.sin(a)*r*.25,4.4,x+Math.cos(a+.73)*r*.53,y+Math.sin(a+.73)*r*.53,4.5,3,1.3,alloy);
      }
      disc(x,y,4,r*.24,2,colour,'light','stud');glow(x,y,8,r*2.6,colour);
      if(attack){
        ring(x,y,6,r+5+3*Math.sin(8*t),crimson);
        glow(x,y,12,3.9*r,'#ff240b');
      }
    }else{
      for(const d of [1,-1])bar(x-r*.3,y-r*d*.3,4.5,x+r*.3,y+r*d*.3,4.5,2,1,crimson,'light');
      const age=s.t-c.at;
      if(age<1)ring(x,y,7,r+age*45,age<.5?ivory:crimson);
    }
  }
  for(const e of g.enemies){
    const c=g.cores[e.target];
    if(!e.latched||!c?.hp)continue;
    bar(e.x,e.y,22,c.x,c.y,6,3,4,'#5c1819');
    for(let j=0;j<3;j++){
      const a=(t*2+j/3)%1;
      disc(e.x+(c.x-e.x)*a,e.y+(c.y-e.y)*a,23-16*a,2.8,3,crimson,'light','stud');
    }
  }
  return true;
}
export function coils(b,s,t){
  const g=s.siege,p=g.guidance;
  if(p&&s.t<p.until){
    b.ring(p.x,p.y,12,13+6*Math.sin(t*7),glint);
    for(let i=0;i<5;i++){
      const a=(i+t*4%1)/5;
      b.disc(s.ball.x+(p.x-s.ball.x)*a,s.ball.y+(p.y-s.ball.y)*a,18,1.5+a,1,glint,'light','stud');
    }
  }
  const r=g.reloaded,age=s.t-r?.time;
  if(age<.44){
    b.ring(r.x,r.y,14,9+67*age,r.dry?ivory:glint);
    b.glow(r.x,r.y,15,95*(1-age/.44),glint);
  }
}

export function flatWells(ctx,s,t){
  const g=s.siege;
  ctx.save();
  const arc=(x,y,r,color,w=1,start=0,len=tau)=>{
    ctx.strokeStyle=color;ctx.lineWidth=w;ctx.beginPath();ctx.arc(x,y,r,start,start+len);ctx.stroke();
  };
  if(g.guidance?.until>s.t){
    const p=g.guidance;
    arc(p.x,p.y,13+6*Math.sin(t*7),glint,2);
    ctx.setLineDash([3,9]);ctx.lineDashOffset=-t*40;ctx.beginPath();ctx.moveTo(s.ball.x,s.ball.y);
    ctx.lineTo(p.x,p.y);ctx.stroke();ctx.setLineDash([]);
  }
  const r=g.reloaded,age=s.t-r?.time;
  if(age<.44)arc(r.x,r.y,9+67*age,r.dry?ivory:glint,2);
  if(!g.cores||s.fleet?.visit){ctx.restore();return false;}
  for(const c of g.cores){
    const {x,y,hp}=c,r=c.index===2?23:17,color=coreColor(c,s.t),n=segments(c);
    arc(x,y,r,alloy);ctx.fillStyle=blue;ctx.fill();
    for(let i=0;i<n;i++)arc(x,y,r*.82,i<hp/c.max*n?color:iron,3,tau*i/n-1.57,tau*.7/n);
    arc(x,y,r*.59,color,1.5);
    if(hp)arc(x,y,r*.24,color,r*.36);
    else{
      ctx.beginPath();ctx.strokeStyle=crimson;ctx.lineWidth=2;
      for(const d of [-5,5]){ctx.moveTo(x+d,y-5);ctx.lineTo(x-d,y+5);}
      ctx.stroke();
    }
    if(hp&&struck(g,c))arc(x,y,r+4+3*Math.sin(t*8),crimson,2);
  }
  ctx.restore();return true;
}

export function chambers(ctx,s,w,h,motion){
  const g=s.siege;
  if(!g||s.phase==='ready'&&!s.t||s.phase==='over'||s.phase==='flight'||s.deck||g.stage==='draft')return;
  const defensive=g.cores&&!s.fleet?.visit,drive=s.fleet?.departure||s.fleet?.visit?.id%2===0;
  const large=w>=710, scale=large?1:Math.min(.94,w/398),base=large?17:9;
  const weapon=armaments[g.armament]||armaments.pulse;
  const n=capacity(g),rounds=g.rounds??n,age=s.t-g.reloaded?.time;
  const color=drive?glint:!rounds?'#ff8872':rounds<=n*.25?'#ffcf7c':weapon.color;
  const y=h-base-(defensive?69:46)*scale;
  ctx.save();ctx.translate(base,y);ctx.scale(scale,scale);
  ctx.fillStyle='#050d1fed';
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(173,0);ctx.lineTo(185,12);ctx.lineTo(185,defensive?69:46);
  ctx.lineTo(0,defensive?69:46);ctx.closePath();ctx.fill();
  ctx.fillStyle=color;ctx.fillRect(0,0,2,defensive?69:46);
  ctx.textBaseline='middle';ctx.font='bold 12px ui-monospace,Consolas,monospace';
  ctx.textAlign='left';
  const text=drive?'THRUST':!rounds?'HIT A FLIPPER':age<.55?'RELOADED':s.pull?'PULL · '+weapon.name.split(' ')[0].toUpperCase():weapon.name.toUpperCase();
  ctx.fillText(text,11,15);
  ctx.textAlign='right';ctx.fillStyle=ivory;
  ctx.fillText(drive?'READY':rounds+'/'+n,174,15);
  const size=164/n;
  for(let i=0;i<n;i++){
    ctx.fillStyle=drive||i<rounds?(motion&&age<.35&&Math.abs(age*3-i/n)<.18?ivory:color):'#303448';
    ctx.fillRect(11+size*i,27,size-1.8,8);
  }
  if(defensive){
    ctx.font='bold 10px ui-monospace,Consolas,monospace';ctx.textAlign='left';
    for(const [i,idx] of [0,2,1].entries()){
      const c=g.cores[idx],x=11+i*57;
      const alarm=c.hp>0&&struck(g,c);
      ctx.fillStyle=alarm?'#ff835a':c.hp?'#a4bcd1':'#fd8170';
      ctx.fillText(c.hp?(alarm?'! ':'')+['PORT','MAIN','STBD'][i]:'OFFLINE',x,47);
      ctx.fillStyle='#39303e';ctx.fillRect(x,55,49,4);
      ctx.fillStyle=alarm?crimson:coreColor(c,s.t);
      ctx.fillRect(x,55,49*c.hp/c.max,4);
    }
  }
  ctx.restore();
}

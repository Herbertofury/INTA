import {commands} from './pinball-command.mjs';

export function flatCommand(ctx,e){
  const c=commands[e.flag],color=e.exposed?c.hot:c.eye;
  const disk=(x,y,r,tint)=>{
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=tint;ctx.fill();
  };
  const outline=(x,y,r,tint,ratio=1)=>{
    ctx.beginPath();ctx.arc(x,y,r,-Math.PI/2,Math.PI*(ratio*2-.5));
    ctx.strokeStyle=tint;ctx.lineWidth=2;ctx.stroke();
  };
  const plate=(x,y,w,h,tint,a=0)=>{
    ctx.save();ctx.translate(x,y);ctx.rotate(a);
    ctx.beginPath();ctx.moveTo(-w,-h*.49);ctx.lineTo(-w*.73,-h);ctx.lineTo(w*.74,-h);
    ctx.lineTo(w,-h*.4);ctx.lineTo(w*.82,h*.45);ctx.lineTo(0,h);ctx.lineTo(-w*.86,h*.45);ctx.closePath();
    ctx.fillStyle=tint;ctx.fill();ctx.lineWidth=1.4;ctx.strokeStyle='#f3d6a1';ctx.stroke();ctx.restore();
  };
  ctx.save();
  for(const p of e.parts){
    if(!p.hp)continue;
    ctx.lineWidth=13;ctx.strokeStyle='#0b1128';ctx.beginPath();
    ctx.moveTo(e.x,e.y);ctx.lineTo(p.x,p.y);ctx.stroke();
    ctx.lineWidth=3;ctx.strokeStyle=c.tint;ctx.stroke();
    for(let i=0;i<=e.flag;i++)plate(p.x-p.side*(18+i*6),p.y-18,10,32,
      i%2?'#612265':'#193459',p.side*(.55-.29*i));
    if(p.outer){
      const q=p.outer;
      ctx.strokeStyle='#11152f';ctx.lineWidth=16;
      ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();
      ctx.strokeStyle=c.tint;ctx.lineWidth=4;ctx.stroke();
      plate(q.x,q.y,q.radius,q.radius*1.39,'#192535',e.flag===1?-.12*p.side:2.39*p.side);
      disk(q.x,q.y,q.radius*.57,c.eye);disk(q.x,q.y,q.radius*.34,'#231d2e');
    }
    plate(p.x,p.y,p.radius+2,p.radius*1.57,'#181932');
    disk(p.x,p.y,p.radius*.71,c.tint);
    disk(p.x,p.y,p.radius*.52,'#21163a');
    outline(p.x,p.y,p.radius,c.eye,p.hp/p.max);
    disk(p.x,p.y,6,'#fff3db');
  }
  plate(e.x,e.y,e.radius,e.radius*1.15,'#241d39');
  disk(e.x,e.y,e.radius*.78,e.stagger?'#ffefaa':c.tint);
  disk(e.x,e.y,e.radius*.63,'#0d0a22');
  disk(e.x,e.y,e.radius*.47,color);
  disk(e.x,e.y,e.radius*.29,'#fffbe3');
  outline(e.x,e.y,e.radius+2,color,e.hp/e.maxHp);
  ctx.restore();
}

export function commandPanel(ctx,s,w,h){
  const e=s.siege?.enemies.find(e=>e.parts);
  if(!e||s.phase!=='playing')return;
  const c=commands[e.flag],ink='#071020ee';
  const thin=w<643||h<410;
  const width=thin?154:218;
  const x=w-width-(thin?10:16),y=h-(thin?90:117);
  ctx.save();
  ctx.translate(x,y);ctx.beginPath();ctx.moveTo(0,9);ctx.lineTo(10,0);ctx.lineTo(width,0);
  ctx.lineTo(width,42);ctx.lineTo(0,42);ctx.closePath();ctx.fillStyle=ink;ctx.fill();
  ctx.font='800 '+(thin?10:12)+'px "Segoe UI",sans-serif';ctx.textBaseline='middle';ctx.letterSpacing='.9px';
  ctx.fillStyle='#fff3de';ctx.textAlign='left';ctx.fillText(c.name.toUpperCase(),10,13);
  ctx.textAlign='right';ctx.fillStyle=e.exposed?c.hot:c.tint;
  ctx.fillText(e.exposed?'EXPOSED':'PODS  '+e.parts.filter(p=>p.hp>0).length,width-9,13);
  const full=width-18,half=full/2-2,core=e.hp-e.parts[0].hp-e.parts[1].hp;
  ctx.fillStyle='#3b2c41';ctx.fillRect(9,23,full,5);
  ctx.fillStyle=e.exposed?c.hot:c.tint;ctx.fillRect(9,23,full*core/c.core,5);
  for(const p of e.parts){
    const side=p.side===-1?9:width-9-half;
    ctx.fillStyle=p.hp?'#345673':'#402030';ctx.fillRect(side,32,half,3);
    ctx.fillStyle=c.eye;ctx.fillRect(side,32,half*p.hp/p.max,3);
  }
  ctx.restore();
}

// Reveal the actual ball through the overhanging parts of a hull. Projection
// uses the very same camera, including tilt and the reticle's parallax.
export function revealBall(ctx,s,project){
  const e=s.siege.enemies.find(e=>e.parts);
  const b=s.ball;
  if(!e||s.orbit||s.inShooter||Math.abs(b.y-e.y)>121||Math.abs(b.x-e.x)>e.span+73)return;
  const [x,y]=project(b.x,b.y,9);
  const [a,d]=project(b.x+9,b.y,9);
  const r=Math.max(3,Math.hypot(a-x,d-y));
  ctx.save();
  ctx.lineWidth=2.8;ctx.strokeStyle='#030b1dd6';ctx.beginPath();ctx.arc(x,y,r+2,0,tau);ctx.stroke();
  ctx.lineWidth=1.6;ctx.strokeStyle='#8affeb';ctx.stroke();
  const pos=b.y-e.y;
  if(pos<0||e.parts.some(p=>p.hp&&Math.abs(b.x-p.x)<p.radius+9)){
    ctx.beginPath();ctx.arc(x,y,r*.48,0,tau);ctx.fillStyle='#ebfffaaf';ctx.fill();
  }
  ctx.restore();
}
const tau=Math.PI*2;

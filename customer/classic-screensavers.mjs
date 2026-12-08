import {createDVDRenderer} from './dvd-video.mjs';

export const SCREEN_SAVERS=Object.freeze([{id:'pipes',name:'Pipes'},{id:'stars',name:'Starfield'},{id:'mystify',name:'Mystify'},{id:'marquee',name:'Flying words'},{id:'dvd-video',name:'DVD VIDEO'}]);
const clamp=(v,min,max)=>Math.min(Math.max(Number(v)||0,min),Math.max(min,max));

/** Shared, timer-free painter used by both the illustrated home PC and desktop. */
export function createScreensaverRenderer(canvas,kind='pipes'){
  const ctx=canvas?.getContext?.('2d');if(!ctx)throw new TypeError('A 2D canvas is required.');
  if(kind==='dvd-video')return createDVDRenderer(canvas,ctx);
  const mode=SCREEN_SAVERS.some(item=>item.id===kind)?kind:'pipes';let data=null,ticks=0,stopped=false;
  const w=canvas.width,h=canvas.height,scale=Math.max(.35,Math.min(1.3,w/650));
  if(mode==='stars')data=Array.from({length:Math.max(30,Math.min(90,Math.round(w/7)))},()=>({x:(Math.random()-.5)*w,y:(Math.random()-.5)*h,z:Math.random()*w+1}));
  else if(mode==='mystify')data=Array.from({length:5},()=>({x:Math.random()*w,y:Math.random()*h,vx:(Math.random()-.5)*6*scale,vy:(Math.random()-.5)*6*scale}));
  else if(mode==='pipes')data={x:w/2,y:h/2,angle:0,hue:32,steps:0};
  else data={x:w*.15,y:h*.35,vx:2*scale,vy:1.3*scale};
  ctx.fillStyle='#081219';ctx.fillRect(0,0,w,h);
  function draw(){
    if(stopped)return;ticks++;
    if(mode==='stars'){
      ctx.fillStyle='#061019';ctx.fillRect(0,0,w,h);
      for(const star of data){star.z-=6*scale;if(star.z<=1){star.z=w;star.x=(Math.random()-.5)*w;star.y=(Math.random()-.5)*h;}const x=w/2+star.x*w/star.z,y=h/2+star.y*w/star.z,r=Math.min(4,Math.max(.5,(1-star.z/w)*3*scale));ctx.fillStyle=`rgba(219,237,249,${Math.max(.2,1-star.z/w)})`;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();}
    }else if(mode==='mystify'){
      ctx.fillStyle='rgba(5,12,20,.12)';ctx.fillRect(0,0,w,h);ctx.strokeStyle=`hsl(${(ticks*.9)%360} 78% 68%)`;ctx.lineWidth=Math.max(1,1.4*scale);ctx.beginPath();data.forEach((p,i)=>{p.x+=p.vx;p.y+=p.vy;if(p.x<4||p.x>w-4)p.vx*=-1;if(p.y<4||p.y>h-4)p.vy*=-1;i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y);});ctx.closePath();ctx.stroke();
    }else if(mode==='pipes'){
      const p=data;if(p.steps>165){ctx.fillStyle='rgba(6,14,19,.08)';ctx.fillRect(0,0,w,h);}
      if(ticks%3===1){const old={x:p.x,y:p.y};if(Math.random()<.3)p.angle+=(Math.random()<.5?-1:1)*Math.PI/2;const step=24*scale;p.x+=Math.cos(p.angle)*step;p.y+=Math.sin(p.angle)*step;if(p.x<20*scale||p.x>w-20*scale||p.y<20*scale||p.y>h-20*scale){p.x=clamp(p.x,25*scale,w-25*scale);p.y=clamp(p.y,25*scale,h-25*scale);p.angle+=Math.PI/2;p.hue=(p.hue+65)%360;}ctx.lineCap='round';ctx.lineWidth=11*scale;ctx.strokeStyle=`hsl(${p.hue} 55% 36%)`;ctx.beginPath();ctx.moveTo(old.x,old.y);ctx.lineTo(p.x,p.y);ctx.stroke();ctx.lineWidth=4*scale;ctx.strokeStyle=`hsl(${p.hue} 80% 74%)`;ctx.beginPath();ctx.moveTo(old.x-2*scale,old.y-2*scale);ctx.lineTo(p.x-2*scale,p.y-2*scale);ctx.stroke();ctx.fillStyle=`hsl(${p.hue} 70% 60%)`;ctx.beginPath();ctx.arc(p.x,p.y,6*scale,0,Math.PI*2);ctx.fill();p.steps++;}
    }else{
      ctx.fillStyle='#081219';ctx.fillRect(0,0,w,h);const p=data,text='Stay curious.',size=Math.max(16,Math.min(58,w/10));ctx.font=`italic ${size}px Georgia,serif`;const width=ctx.measureText(text).width;p.x+=p.vx;p.y+=p.vy;if(p.x<10||p.x+width>w-10)p.vx*=-1;if(p.y<size+10||p.y>h-25)p.vy*=-1;ctx.fillStyle=`hsl(${30+ticks*.3} 70% 74%)`;ctx.fillText(text,p.x,p.y);if(w>300){ctx.font='14px sans-serif';ctx.fillStyle='#adbdc4';ctx.fillText('INTA Computer Services',p.x,p.y+24);}
    }
  }
  return {draw,destroy(){stopped=true;data=null;},getState:()=>({mode,frames:ticks,stopped})};
}


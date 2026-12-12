import {ships} from './pinball-fleet.mjs';
import {stunts} from './pinball-kinetics.mjs';
import {reload} from './pinball-reactors.mjs';
import {createTour,openTour} from './pinball-scoring.mjs';

// Each setup describes the instant before a move. The actual flipper,
// wire, collision solver, ammo and award events decide the result.
const b=ships[0].bumpers[0];
export const lessons=[
  {id:'cut',drive:'bank',start:[209,438,196,0],vector:[1,0],
    task:'Reverse the drift',tip:'Fire right as you travel right. The kick sends you left.'},
  {id:'rescue',drive:'lance',start:[223,529,0,130],vector:[0,1],
    task:'Escape the drain',tip:'Fire down to lift the ball out of the drain.'},
  {id:'ram',drive:'chain',start:[b.x,b.y-b.r-52,0,139],vector:[0,-1],
    task:'Ram the bumper',tip:'Fire up to drive into the brass bumper below.'},
  {id:'wire',drive:'fan',start:[91,401,0,-460],vector:[1,0],
    task:'Load the wire',tip:'Shoot on the rail. Your kick releases at the exit.'},
  {id:'return',drive:'pulse',start:[168,514,0,92],vector:[0,-1],
    task:'Refill on contact',tip:'Fire up. Your last shot drives you onto the flipper.'},
  {id:'pop',drive:'lance',start:[166,551,0,196],vector:[0,1],
    task:'Fire off a flip',tip:'Fire down within a third of a second of a flip.'}
];
const keys={'1,0':'L','0,1':'K','0,-1':'I'};
const directions={'1,0':'right','0,1':'down','0,-1':'up'};
export function course(storage){
  const key='inta.pinball.practice.v1';
  const total=(1<<lessons.length)-1;
  const read=()=>{const n=Number(storage.getItem(key));return Number.isInteger(n)&&n>=0&&n<=total?n:0;};
  return {read,mark(index){const next=read()|1<<index;storage.setItem(key,String(next));return next;},
    count:()=>{const mask=read();return lessons.reduce((n,_,i)=>n+((mask>>i)&1),0);},
    first:(start=0)=>{
      const mask=read();
      for(let n=0;n<lessons.length;n++){
        const i=(n+start)%lessons.length;
        if(!(mask&1<<i))return i;
      }
      return -1;
    }};
}
export function beginLesson(s,index,restore,advance){
  const item=lessons[index];
  const [x,y,vx,vy]=item.start;
  Object.assign(s.ball,{x,y,vx,vy});
  s.fleet.index=0;s.tour=createTour(true);
  s.phase='playing';s.siege.armament=item.drive;
  reload(s);openTour(s);
  if(item.id==='return')s.siege.rounds=1;
  if(item.id==='wire'){
    for(let i=0;i<20;i++)advance(s,1/120,{});
  }
  s.events.length=0;
  s.school={index,restore,stage:item.id==='pop'?'flip':'aim',start:s.t};
}
export function flyLesson(s,dt,input,advance){
  const p=s.school,lesson=lessons[p.index];
  if(p.stage==='done'||p.stage==='retry')return;
  // Let a player read both cues at their own pace. While aiming, the
  // game clock is stopped, including any live flipper bonus window.
  if(p.stage==='flip'){
    if(!input.left)return;
    p.stage='stroke';p.start=s.t;
  }
  if(p.stage==='aim'){
    if(!input.fire||!input.aim){if(input.fire)p.manual=true;return;}
    p.stage='fired';p.start=s.t;
  }
  advance(s,dt,p.stage==='stroke'?{...input,fire:false}:input);
  if(p.stage==='stroke'&&s.siege.stroke){
    p.stage='aim';p.start=s.t;return;
  }
  if(!p.cleared&&s.tour.tricks?.[lesson.id]){
    p.cleared={at:s.t,points:s.tour.stunt.points};
  }
  if(s.phase!=='playing'||(p.cleared?s.t-p.cleared.at>.18:s.t-p.start>1.3)){
    p.stage=p.cleared?'done':'retry';
  }
}
export function lessonText(p,device){
  const {id,vector,task,tip}=lessons[p.index];
  const [name]=stunts[id];
  const step=p.stage;
  const pad=device==='pad';
  const press=pad?'LB':device==='touch'?'Left flipper':'A or ←';
  const dir=directions[vector],key=keys[vector];
  const how=pad?'Right stick '+dir+' + X':device==='touch'?'Tap the ring':'Click the ring or '+key+' + X';
  const advice=step==='flip'?'Hit the falling ball with the left flipper.':
    step==='done'?({
      cut:'Drift reversed. Use the kick to change lanes.',
      rescue:'Clear of the drain. Save a round for the next fall.',
      ram:'Direct hit. Faster rams also crush drones.',
      wire:'Kick released. Opposite shots on a rail cancel out.',
      return:'Full chamber. Contact with a flipper reloads you.',
      pop:'Snap shot. Chain different tricks for up to 5×.'
    })[id]:p.manual&&step==='aim'?'Aim by hand for a trick. Automatic fire won’t count.':tip;
  const input=step==='flip'||step==='stroke'?press:
    step==='aim'?how:step==='done'?'+'+p.cleared.points.toLocaleString()+' points':step==='retry'?'Try again':task;
  return {name,advice,input};
}

// The marker lies on the same plane as aimPoint(), even on a raised
// rail. It only points at the shot. The player's actual ray is used.
export function sightRing(c,s,w,h,project){
  const p=s.school;
  if(p.stage!=='aim'){delete p.ring;return;}
  const {x,y}=s.ball,z=9+(s.orbit?.lift||s.lift||0);
  const [dx,dy]=lessons[p.index].vector;
  const [u,v]=project(x,y,z);
  const [x1,y1]=project(x+dx*90,y+dy*90,z);
  const length=Math.hypot(x1-u,y1-v)||1,nx=(x1-u)/length,ny=(y1-v)/length;
  const size=Math.max(13,Math.min(h*.041,21));
  const gap=size+6;
  const reach=Math.max(12,Math.min(Math.max(55,Math.min(w,h)*.15),120,
    nx===0?Infinity:((nx>0?w-gap:gap)-u)/nx,ny===0?Infinity:((ny>0?h-gap:gap)-v)/ny));
  const a=u+nx*reach,b=v+ny*reach;
  p.ring=[a/w,b/h];
  c.save();
  c.translate(a,b);
  c.lineWidth=3;c.strokeStyle='#64ffe3';c.fillStyle='#051528e0';
  c.shadowBlur=7;c.shadowColor='#021622';
  c.beginPath();c.arc(0,0,size,0,Math.PI*2);c.fill();c.stroke();
  c.rotate(Math.atan2(ny,nx));
  c.strokeStyle='#fff';c.lineWidth=2;c.lineCap='round';
  c.beginPath();c.moveTo(-size*.32,-size*.43);c.lineTo(size*.19,0);
  c.lineTo(-size*.32,size*.43);c.stroke();
  if(reach>size+34){
    c.beginPath();c.lineWidth=2;c.setLineDash([2,6]);
    c.moveTo(-size-6,0);c.lineTo(21-reach,0);c.stroke();
  }
  c.restore();
}

export function mountSchool(screen,controls,storage){
  const record=course(storage);
  const guide=document.createElement('div');
  guide.className='inta-school';guide.hidden=true;
  guide.innerHTML=`<div class="inta-school-title"><span></span><strong></strong><b></b></div>
    <p role="status"></p><div role="group" aria-label="Choose a recoil lesson">${lessons.map(({id},i)=>
      `<button data-drill="${i}" type="button" aria-label="${stunts[id][0]}">${i+1}</button>`).join('')}</div>`;
  screen.append(guide);
  const button=(attr,text,title='')=>{
    const b=document.createElement('button');
    b.type='button';b.setAttribute('data-'+attr,'');b.textContent=text;b.hidden=true;
    if(title)b.title=title;
    controls.insertBefore(b,controls.lastElementChild);
    return b;
  };
  const start=button('school','Recoil school','Learn six tricks without changing your run. Press T or Y on a gamepad.');
  const retry=button('replay-lesson','Retry','R or gamepad Y');
  const advance=button('next-lesson','Next','Enter or gamepad A');
  const exit=button('exit-school','Exit','Escape or gamepad B');
  const marks=[...guide.querySelectorAll('button')];
  let stamp='';
  function update(s,device,running,canStart){
    const p=s.school;
    const next=p&&running?[p.index,p.stage,p.manual,device].join('.'):(canStart?'start':'');
    if(stamp===next)return;
    stamp=next;
    const active=!!p&&running;
    start.hidden=!canStart;
    retry.hidden=advance.hidden=exit.hidden=guide.hidden=!active;
    if(canStart){
      const count=record.count();
      start.innerHTML=`<i aria-hidden="true"></i> Recoil school <span>${count} / ${lessons.length}</span>`;
    }
    if(!active)return;
    const {name,advice,input}=lessonText(p,device);
    const mask=record.read();
    guide.dataset.stage=p.stage;
    guide.querySelector('span').textContent='0'+(p.index+1);
    guide.querySelector('strong').textContent=name;
    guide.querySelector('b').textContent=input;
    guide.querySelector('p').textContent=advice;
    const done=p.stage==='done';
    advance.textContent=done?(record.first()<0?'Finish':'Next'):'Skip';
    retry.toggleAttribute('data-gold',p.stage==='retry');
    advance.toggleAttribute('data-gold',done);
    marks.forEach((btn,i)=>{
      const pass=!!(mask&1<<i);
      btn.setAttribute('aria-pressed',String(i===p.index));
      btn.textContent=pass?'✓':String(i+1);
      btn.title=stunts[lessons[i].id][0]+(pass?' · Cleared':'');
      btn.toggleAttribute('data-pass',pass);
    });
  }
  return {update,record};
}

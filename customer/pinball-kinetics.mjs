import {shotPaid} from './pinball-scoring.mjs';

// Precision stunts reward changes to the ball's flight, never mouse movement
// or a free towing pulse. Choose a new technique to extend the chain.
export const stunts={
  pop:['Snap shot',400],rescue:['Drain rescue',1550],wire:['Sling exit',950],
  ram:['Meteor',1100],cut:['Cutback',650],return:['Last round',900]
};
const eligible=s=>s.tour&&s.phase==='playing'&&!s.inShooter&&s.t>=s.tiltUntil&&
  !s.fleet.visit&&!s.fleet.departure&&!s.fleet.flight&&s.siege.stage==='combat';
function award(s,id){
  if(!eligible(s))return;
  const t=s.tour,prior=t.stunt;
  if(prior&&prior.id===id&&s.t-prior.t<1.1)return;
  const [name,base]=stunts[id];
  const chain=prior&&prior.id!==id&&s.t-prior.t<3.6?Math.min(5,prior.chain+1):1;
  const points=base*chain*s.multiplier*(s.t<s.overdriveUntil?2:1);
  const stunt=t.stunt={id,name,chain,t:s.t,points};
  const hits=t.tricks??={};
  hits[id]=(hits[id]||0)+1;
  t.style=(t.style||0)+points;t.link=Math.max(chain,t.link||0);
  s.score+=points;
  s.events.push({type:'trick',name,points,chain});
  shotPaid(s,id,points,s.ball.y);
  return stunt;
}

export function batContact(s,flipper,dry,struck){
  if(!eligible(s))return;
  const g=s.siege;
  if(struck&&(!g.stroke||s.t-g.stroke.t>.08)){
    g.stroke={x:flipper.x,y:flipper.y,t:s.t};
  }
  if(dry&&g.lastAimed!=null&&s.t-g.lastAimed<2.6)award(s,'return');
}
export function recoilMove(s,kick,manual,vx,vy){
  if(!manual||!eligible(s))return;
  const g=s.siege;
  g.lastAimed=kick.time;kick.aimed=true;
  if(s.orbit){s.orbit.steered=true;return;}
  const b=s.ball;
  const away=kick.pull?1:-1;
  const along=away*(vx*kick.dx+vy*kick.dy);
  if(b.y>490&&b.y<647&&b.x>113&&b.x<342&&vy>64&&b.vy< -40){
    // Verify the ball climbed out on its own. A drain or a reset cannot
    // pay this award, and being nudged below a rail is not a rescue.
    g.recovery={t:s.t,y:b.y};
  }else if(g.stroke&&s.t-g.stroke.t<.34){
    g.stroke=null;
    award(s,'pop');
  }else if(along< -92&&along+kick.magnitude>65&&Math.hypot(vx,vy)>177){
    award(s,'cut');
  }
}
export function checkClimb(s){
  const g=s.siege,r=g?.recovery;
  if(!r)return;
  if(!eligible(s)||s.t-r.t>.5||s.ball.y>r.y+10){g.recovery=null;return;}
  if(s.ball.y<r.y-32){
    g.recovery=null;award(s,'rescue');
  }
}
export function recoilRam(s,speed){
  const k=s.siege.kick;
  if(speed<460||!k?.aimed||k.impact||s.t-k.time>.64)return;
  const b=s.ball;
  if((k.dx*b.vx+k.dy*b.vy)*(k.pull?1:-1)<=110)return;
  k.impact=true;award(s,'ram');
}
export function clearStreak(s){
  if(!s.tour||!s.siege)return;
  s.tour.stunt=null;
  s.siege.stroke=s.siege.recovery=s.siege.lastAimed=null;
  if(s.siege.kick)s.siege.kick.aimed=false;
}
export function wireShot(s,ride){
  if(!ride.steered||Math.hypot(ride.kx||0,ride.ky||0)<105)return;
  ride.steered=false;award(s,'wire');
}

export function stuntPanel(c,s,w,h,motion){
  const trick=s.tour?.stunt;
  if(!trick||s.phase!=='playing'||s.fleet.visit||s.fleet.departure||s.deck)return;
  const age=s.t-trick.t;
  if(age<0||age>3.6)return;
  const small=w<680;
  const title=trick.name.toUpperCase()+'   +'+trick.points.toLocaleString();
  c.save();
  c.font='800 '+(small?10:13)+'px "Segoe UI", sans-serif';
  const width=Math.max(114,c.measureText(title).width+50);
  const x=small?8:17,y=h-(small?100:127);
  c.translate(x,y+(motion?Math.max(0,1-age*7)*8:0));
  c.globalAlpha=motion?Math.min(1,(3.6-age)*3):1;
  c.textBaseline='middle';c.textAlign='left';c.letterSpacing='0px';
  c.fillStyle='#071021ea';c.fillRect(0,0,width,28);
  c.fillStyle=trick.chain>=3?'#fff0a6':'#ffb759';
  c.fillRect(0,0,32,28);c.fillRect(33,26,(width-33)*(1-age/3.6),2);
  c.fillStyle='#16122d';c.fillText(trick.chain+'×',9,14);
  c.fillStyle='#fffce9';c.fillText(title,39,14);
  c.restore();
}

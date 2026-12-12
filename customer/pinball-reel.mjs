import {capsules} from './pinball-scoring.mjs';

const pearl='#ffffe7',coin='#ffbe45',aqua='#5eeaff',night='#091935',steel='#537183';
export function railChips(s,b,t){
  const v=s.tour;
  if(!v||s.fleet.visit||s.fleet.departure||s.fleet.flight)return;
  for(const [side,wire] of capsules.entries()){
    const special=v.runs[1-side]>0&&s.t-v.runs[1-side]<12;
    const c=special?coin:side?'#ffc96c':aqua;
    for(const [j,p] of wire.entries()){
      const age=s.t-(v.stamp[j+side*5]??-22)+1.22,taken=(v.banks[side]&1<<j)||age<1.22;
      const x=p.x,y=p.y,z=p.lift+6;
      if(taken){
        b.ring(x,y,z,5.8,steel,'metal');
        if(age<.38)b.ring(x,y,z+4+age*28,5+32*age,age<.18?pearl:c);
      }else{
        const spin=.5+.5*Math.sin(4.5*t-j*.78);
        b.disc(x,y,z,8,3,steel,'metal','stud');
        b.disc(x,y,z+2,6,1,night);
        b.ring(x,y,z+3,6.6,c);
        b.piece('gem',x,y,z+5,3.2,4,4.8,spin>.6?pearl:c,'light',.2*Math.sin(t*5+j));
        if(spin>.7||special)b.glow(x,y,z+8,29+12*spin,c);
      }
    }
  }
}
export function flatChips(s,c){
  const v=s.tour;
  if(!v||s.fleet.visit||s.fleet.departure||s.fleet.flight)return;
  for(const [side,wire] of capsules.entries()){
    for(const [j,p] of wire.entries()){
      const got=v.banks[side]&1<<j||v.stamp[j+side*5]>s.t;
      c.beginPath();c.arc(p.x,p.y,7.2,0,Math.PI*2);
      c.fillStyle=got?night:side?coin:aqua;c.fill();c.lineWidth=2;c.strokeStyle=got?steel:pearl;c.stroke();
    }
  }
}
export function trackScore(c,s,w,h){
  const v=s.tour;
  if(!v||s.fleet.visit||s.fleet.departure||s.fleet.flight||s.phase!=='playing')return;
  const scale=Math.max(.72,Math.min(1,(w-32)/458,h/358)),x=w-16*scale,y=h-16*scale;
  const combo=s.t-v.picked<1.1;
  const chain=Math.max(v.runs[0],v.runs[1]);
  const paired=chain>0&&s.t-chain<12;
  const last=s.t-v.last;
  const msg=last<1.38?['DOUBLE  +  SAVE','FOCUS REFILL',v.league?'ECHO BALLS':'HULL  + 7'][v.rank%3]:
    combo?'CAPSULE   ×'+v.combo:paired?(v.runs[1]===chain?'LEFT':'RIGHT')+' RAIL   '+Math.ceil(12-s.t+chain)+'s':'RANK  '+(v.rank+1);
  c.save();c.translate(x,y);c.scale(scale,scale);
  c.beginPath();c.moveTo(-149,-33);c.lineTo(-141,-41);c.lineTo(0,-41);c.lineTo(0,0);c.lineTo(-149,0);c.closePath();
  c.fillStyle='#040f21e0';c.fill();
  c.font='800 11px "Segoe UI",sans-serif';c.textBaseline='middle';c.textAlign='left';c.letterSpacing='1px';
  c.fillStyle=combo||paired||last<1.38?coin:pearl;c.fillText(msg,-135,-26,125);
  c.fillStyle='#2c4556';c.fillRect(-135,-14,122,4);
  c.fillStyle=coin;c.fillRect(-135,-14,122*v.points/v.goal,4);
  if(!combo&&!paired&&last>1.38){
    c.textAlign='right';c.font='600 9px "Segoe UI",sans-serif';c.fillStyle='#a5d1dc';c.letterSpacing='.4px';
    c.fillText(Math.round(100*v.points/v.goal)+'%',-13,-26);
  }
  c.restore();
}

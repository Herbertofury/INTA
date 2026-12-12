// Seeded playbacks of both boarding rooms with primary fire, all five kits,
// patrols, low and high camera sweeps, coasting, dashes and elevation changes.
import {createHash} from 'node:crypto';
import {dismount,stepDeck,tools} from '../customer/pinball-boarding.mjs';
import {eyePose,roomFor,sightPitch} from '../customer/pinball-rooms.mjs';
import {dangerTargets} from '../customer/pinball-danger.mjs';
const hash=createHash('sha256');
let ticks=0,fired=0,kills=0,impacts=0,goals=0;
for(let i=0;i<20;i++)for(const index of [0,2]){
  const weapon=Object.keys(tools)[i%5];
  const s={events:[],score:0,siege:{armament:weapon,upgrades:{},maxHull:100,hull:60},fleet:{index,camera:i%3?'third':'first'},multiplier:1,t:0};
  dismount(s);
  const d=s.deck,room=roomFor(d);
  for(let tick=0;tick<4800&&s.deck;tick++){
    const t=tick/120+i;
    const manual=t%6>1.5,k={turn:.45*Math.sin(t*.93),forward:t%5<3.9,backward:t%5>4.4,left:t%8<2.1,
      right:t%11>8,fire:t%4<3.7,jump:tick%267===19,charge:tick%197===23,nova:tick%1705===621,
      manual,auto:!manual,sight:manual,tilt:Math.sin(t*2)*.11,rip:tick%57===0};
    stepDeck(s,1/120,k);ticks++;
    if(tick%3===0){
      const w=eyePose(room,d);
      const h=sightPitch(room,d,e=>e.type==='danger'?dangerTargets(e):[e]);
      hash.update(JSON.stringify([w.x,w.z,w.h,h,s.score,d.shield,d.x,d.z,d.y,d.yaw,d.pitch]));
    }
    impacts+=s.events.length;
    if(s.events.length){hash.update(JSON.stringify(s.events));s.events.length=0;}
  }
  hash.update(JSON.stringify([s.score,d,d.shots,d.kills]));
  fired+=d.shots;kills+=d.kills;goals+=3-d.cells.length;
}
console.log(JSON.stringify({ticks,fired,kills,impacts,goals,digest:hash.digest('hex')}));

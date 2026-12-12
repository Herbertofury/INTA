import {obstacle} from './pinball-rooms.mjs';

// A deployed table escort follows the crew member into the hangar. Resolve
// the tether against the room first, then test the firing line from the pod.
export function wingman(d,room,rank,closest,attack){
  const bot=d.pod??={next:d.t+.54,fire:-4,shots:0};
  const u=Math.cos(d.yaw),v=Math.sin(d.yaw);
  const rise=.57+.06*Math.sin(d.t*4.3);
  const x=1.21*u+.4*v,z=1.21*v-.4*u,h=d.y+1.38;
  const length=obstacle(room,d.x,d.z,h,x,z,rise,1,.24).t;
  bot.x=d.x+x*length;bot.z=d.z+z*length;bot.h=h+rise*length;
  bot.angle=d.yaw;bot.rank=rank;
  if(d.execution||d.respawn||bot.next>d.t)return;
  const e=closest(room,d,bot.x,bot.z,bot.h,19,false);
  if(!e){bot.next=d.t+.1;return;}
  bot.next=d.t+1.31-rank*.21;bot.fire=d.t;bot.shots++;
  bot.angle=Math.atan2(e.x-bot.x,bot.z-e.z);
  attack(bot,e);
}

export function renderPod(b,d,t){
  const p=d.pod;
  if(!p||d.execution)return;
  const {x,z,h}=p,angle=p.angle;
  const u=Math.cos(angle),v=Math.sin(angle);
  const flash=d.t-p.fire<.11;
  const warm='#ffbf6b',tint=flash?'#fffed9':'#79ffda';
  const shell='#f1c985',dark='#15203c',sky='#81a8c7';
  const body=(s,f,y,w,height,l,c,m='metal')=>b.pose('shell',x+s*u+f*v,z+s*v-f*u,h+y,w,height,l,c,m,0,-angle);
  body(0,0,0,.29,.215,.31,dark);
  body(0,-.025,.076,.218,.152,.238,shell);
  body(0,-.022,-.092,.21,.112,.213,sky);
  body(0,.138,0,.237,.056,.058,tint,'light');
  for(let j=0;j<p.rank;j++)body((j-(p.rank-1)/2)*.049,0,.152,.024,.015,.091,tint,'light');
  for(const side of [-1,1]){
    const offset=side*.218;
    body(side*.143,-.02,-.02,.14,.07,.084,sky);
    body(offset,0,.032,.122,.122,.323,dark);
    body(offset,.076,.09,.11,.046,.202,shell);
    body(offset,.123,.034,.102,.044,.141,tint,'light');
    body(offset,-.032,.098,.094,.03,.041,warm,'light');
    const a=x+u*offset+v*.194,c=z+v*offset-u*.194;
    b.glow(a,c,h+.03,flash?.66:.275,tint);
    for(const mark of [-1,1]){
      const q=t*17+mark*Math.PI;
      b.pose('shell',a+v*Math.cos(q)*.108,c-u*Math.cos(q)*.108,h+.107+Math.sin(q)*.064,
        .082,.02,.148,sky,'metal',q,-angle);
    }
  }
}

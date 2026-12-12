import {floorAt,clamp} from './pinball-rooms.mjs';

const ivory='#fff9cf',amber='#ffc661',smoke='#263649';
// All fragments derive from the hit event. No separate particle update,
// random number stream, or one-off GPU allocations on a busy wave.
export function debris(b,f,d,room,motion){
  const {pose,piece,bar,glow}=b;
  const u=clamp((d.t-f.time)/.69,0,1),fade=1-u;
  const y0=floorAt(room,f.x,f.z),k=f.r;
  const angle=Math.atan2(d.x-f.x,d.z-f.z);
  glow(f.x,f.z,y0+.055,fade*k*12,f.c);
  if(!motion){
    pose('plane',f.x,f.z,f.h,fade*3,1,fade*3,f.c,'bloom',Math.PI/2,angle);
    return;
  }
  // Broken ceramic shell caught in the outward pressure front.
  for(let i=0;i<11;i++){
    const q=i*2.399,speed=(i%3+1)*1.78;
    const len=1.46*k+(1-fade**2)*speed*k;
    const x=f.x+Math.cos(q)*len,z=f.z+Math.sin(q)*len;
    const h=f.h+u*(1.47+i%5)*k-6.51*u*u;
    if(h<floorAt(room,x,z))continue;
    const r=k*fade*(.31+(i%4)*.078);
    pose(i%3?'shell':'gem',x,z,h,r,r*(i%2?.44:.7),r*1.16,i%3?smoke:f.c,
      i%3?'metal':'prism',q-u*5,u*12+i,i-u*12);
    if(i%2)bar(x,z,h,x-.33*Math.cos(q),z-.33*Math.sin(q),h-u*.24,.036*fade,.045*fade,f.c,'light');
  }
  if(u<.34){
    const m=1-u/.34,len=(.38+Math.sqrt(1-m)*2.48)*k;
    for(let i=0;i<7;i++){
      const v=i*2.4;
      const r=(i%3===1?1.03:.78)*m*k;
      piece('spark',f.x+len*.47*Math.cos(v),f.z+len*.47*Math.sin(v),
        f.h+len*.33*Math.cos(v*2),r,r*1.16,r,i%2?amber:f.c,'light');
    }
    piece('spark',f.x,f.z,f.h,.9*m*k,.9*m*k,.9*m*k,ivory,'light');
    pose('ring',f.x,f.z,f.h,len,m*.36,len,ivory,'light',Math.PI*.5,angle);
    pose('plane',f.x,f.z,f.h,m*11,1,m*11,'#ffbd7b','bloom',Math.PI/2,angle);
    pose('plane',f.x,f.z,f.h+.1,m*21,1,m*1.45,'#ffbc5e','bloom',Math.PI/2,angle);
  }
  pose('plane',f.x,f.z,f.h+u*.7,fade*k*9,1,fade*k*9,'#ff6f22','bloom',Math.PI/2,angle);
  for(let i=0;i<22;i++){
    const v=i*2.399,x=Math.cos(v),z=Math.sin(v),len=(1-fade**2)*(1.76+i%7)*k;
    const y=f.h+Math.sin(i*11)*len+u*1.34-2*u*u;
    if(y<floorAt(room,f.x+x*len,f.z+z*len))continue;
    const l=len+fade*.67;
    bar(f.x+x*len,f.z+z*len,y,f.x+x*l,f.z+z*l,y+fade*.15,.042*fade,.076*fade,i%3===0?ivory:i%2?f.c:amber,'light');
  }
}

// Hits resolve on the simulation tick. The visible leading edge then travels
// along the exact ray, including any reflected or linked segments.
export function tracer(b,l,d,motion,t){
  const {bar,piece,pose}=b;
  const g=clamp((d.t-l.time)/.146,0,1),fade=1-g;
  const lightning=l.style==='chain'||l.style==='arc',lance=l.style==='lance',fan=l.style==='fan';
  const w=lance?.058:fan?.023:.031;
  const X=l.u-l.x,Z=l.v-l.z,Y=l.y-l.h;
  const length=Math.hypot(X,Y,Z);
  const u=motion?Math.min(1,(g+.06)*2.48):1;
  const r=fan?.067:lance?.147:.094;
  const up=[l.x+u*X,l.z+u*Z,l.h+u*Y];
  const billboard=(at,span,color)=>{
    pose('plane',...at,span,1,span,color,'bloom',Math.PI/2,-d.yaw);
  };
  const at=k=>[l.x+X*k,l.z+Z*k,l.h+Y*k];
  if(length>.03){
    if(lightning){
      const pts=Math.min(18,Math.ceil(length*1.18)+2);
      let p=at(0);
      const side=Math.atan2(-Z,X),u=Math.sin(side),v=Math.cos(side);
      for(let i=1;i<=pts;i++){
        const q=at(i/pts),m=i<pts?.183*fade:0,f=m*Math.sin(i*13.5+t*93);
        q[0]+=u*f;q[1]+=v*f;q[2]+=m*Math.cos(4.1*i+t*80);
        bar(...p,...q,w*fade,w*fade,ivory,'light');
        bar(...p,...q,w*3*fade,w*2*fade,l.color,'glass');
        p=q;
      }
    }else{
      // Luminous moving packet, filament and its afterimage.
      const trail=at(Math.max(0,u-(1.44+fade*1.51)/length));
      bar(...at(0),...up,w*fade,w*fade,l.color,'light');
      bar(...trail,...up,w*2.6*fade,w*2.6*fade,ivory,'light');
      bar(...trail,...up,w*5*fade,w*5*fade,l.color,'glass');
      if(lance&&motion){
        const a=Math.atan2(-X,-Z),m=Math.atan2(Y,Math.hypot(X,Z));
        for(let i=1;i<=3;i++){
          const radius=.23*(.7+i*.2)*fade;
          pose('ring',...at(u*i*.25),radius,.19,radius,l.color,'glass',Math.PI/2-m,a);
        }
      }
      piece('spark',...up,r,r,r,ivory,'light');billboard(up,.96,l.color);
    }
  }
  // Contact debris fans back towards the shooter instead of penetrating walls.
  if(u<1||l.miss)return;
  const hit=at(1);
  billboard(hit,2.39*fade,l.color);
  if(!motion)return;
  const f=(g-.34)*1.5;
  for(let i=0;i<(fan?3:6);i++){
    const h=i*2.4,a=Math.sin(h)*1.08,c=Math.cos(h)*1.08;
    const q=(.49+i*.086)*Math.max(.02,f),back=q/(length||1);
    const x=l.u-back*X+a*q,z=l.v-back*Z+c*q,y=l.y-back*Y+q*(i%3-.54)-.39*q*q;
    bar(x,z,y,x+.17*a*fade,z+.17*c*fade,y+.15*(i%2?1:-1)*fade,.029*fade,.038*fade,i%2?l.color:ivory,'light');
  }
}

const tau=Math.PI*2;
export function airborne(b,d,room,t){
  const {piece,glow,pose,ring,bar}=b;
  for(const m of d.motors){
    const y=m.h+Math.sin(t*2+m.x)*.101;
    const a=Math.atan2(d.x-m.x,d.z-m.z);
    const color='#ffce53';
    const at=(q,r)=>[m.x+Math.cos(q)*Math.cos(a)*r,m.z-Math.cos(q)*Math.sin(a)*r,y+Math.sin(q)*r];
    for(let i=0;i<6;i++){
      const q=t*.78+i*tau/6;
      const r=.53+.045*Math.cos(t*2.4+i*3.14);
      bar(...at(q-.422,r),...at(q+.422,r),.064,.065,i%2?color:ivory,'light');
      if(i%2===0)pose('gem',...at(q,r*1.16),.074,.193,.094,color,'prism',0,a,q);
    }
    pose('ring',m.x,m.z,y,.463,.53,.463,smoke,'metal',Math.PI/2,a);
    pose('gem',m.x,m.z,y,.243,.817,.243,'#ffba36','metal',0,t*1.75);
    piece('spark',m.x,m.z,y,.121,.354,.12,ivory,'light');
    ring(m.x,m.z,y,.289,color);
    pose('plane',m.x,m.z,y,1.61,1,1.61,color,'bloom',Math.PI/2,a);
    for(let j=0;j<3;j++){
      const p=(j+t*1.66)%3;
      const H=y-3.36+.89*p;
      for(const dir of [-1,1])bar(...at(0,0).slice(0,2),H+.109,...at(0,dir*.218).slice(0,2),H,.037,.046,color,'glass');
    }
    glow(m.x,m.z,floorAt(room,m.x,m.z)+.08,3.56,color);
  }
  for(const e of d.drones)if(e.breakAt){
    const h=floorAt(room,e.x,e.z),time=e.breakAt-d.t;
    const r=.93+time*3;
    ring(e.x,e.z,h+.116,r,'#ff416b');ring(e.x,e.z,h+.16,.937,ivory);
    glow(e.x,e.z,h+.22,7,'#ff2c58');
    for(let i=0;i<8;i++){
      const a=i*tau/8+t*3;
      bar(e.x+.76*Math.cos(a),e.z+.76*Math.sin(a),e.h-.11,e.x+r*Math.cos(a),e.z+r*Math.sin(a),h+.05,.047,.046,'#ff6884','light');
    }
  }
  for(const shock of d.breakers){
    // Sample both ramps and side terraces, so the advancing wave never
    // disappears under a walkway. It terminates at the hull perimeter.
    const count=Math.ceil(32+shock.r*4);
    const at=i=>{
      const q=i*tau/count;
      const x=shock.x+shock.r*Math.sin(q),z=shock.z+shock.r*Math.cos(q);
      if(Math.abs(x)>room.width||z<room.front||z>room.back)return;
      return [x,z,floorAt(room,x,z)+.29];
    };
    let start=at(0);
    for(let i=1;i<=count;i++){
      const end=at(i);
      if(start&&end){
        bar(...start,...end,.141,.157,'#ff4966','light');
        bar(...start,...end,.48,.495,'#ef2046','glass');
        if(i%4===1)pose('gem',...end,.084,.71,.084,'#ffb069','light',0,0,Math.sin(i+t)*.4);
      }
      start=end;
    }
  }
}

// Small original Web Audio voices. A short, shared noise bed drives the
// vanes, servos and metal strain. No looping samples or background timer.
const noiseCache=new WeakMap();
function noise(context){
  if(!noiseCache.has(context)){
    const buffer=context.createBuffer(1,Math.ceil(context.sampleRate*1.2),context.sampleRate);
    const data=buffer.getChannelData(0);
    let seed=4823;
    for(let i=0;i<data.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      data[i]=seed/2147483648-1;
    }
    noiseCache.set(context,buffer);
  }
  return noiseCache.get(context);
}

export function bearing(d){
  const e=d?.drones.find(x=>x.type==='danger')??d?.lastBreak;
  if(!e)return 0;
  const x=e.x-d.x,z=e.z-d.z;
  return .79*(x*Math.cos(d.yaw)+z*Math.sin(d.yaw))/Math.max(.6,Math.hypot(x,z));
}

export function playFoil(context,destination,kind,d){
  const now=context.currentTime;
  const stereo=(pan,at=now,to=pan,time=0)=>{
    if(!context.createStereoPanner)return destination;
    const stage=context.createStereoPanner();
    stage.pan.setValueAtTime(pan,at);
    if(time)stage.pan.linearRampToValueAtTime(to,at+time);
    stage.connect(destination);
    return stage;
  };
  function gust(delay,duration,from,to,level,q,pan,end=pan){
    const source=context.createBufferSource(),filter=context.createBiquadFilter(),env=context.createGain();
    const start=now+delay,stop=start+duration;
    source.buffer=noise(context);
    filter.type='bandpass';filter.Q.value=q;
    filter.frequency.setValueAtTime(from,start);
    filter.frequency.exponentialRampToValueAtTime(to,stop);
    env.gain.setValueAtTime(.0001,start);
    env.gain.linearRampToValueAtTime(level,start+Math.min(.018,duration*.19));
    env.gain.exponentialRampToValueAtTime(.0001,stop);
    source.connect(filter).connect(env).connect(stereo(pan,start,end,duration));
    source.start(start,.14*((delay*231)%1));source.stop(stop+.01);
  }
  switch(kind){
    case 'fan-shot':{
      const pan=bearing(d);
      for(const sign of [-1,1])gust(sign>0?.038:0,.305,2200,210,.108,1.41,pan,.81*sign);
      return stereo(pan);
    }
    case 'diving':case 'swoop':{
      const pan=bearing(d),far=pan<0?.74:-.74;
      if(kind==='swoop'){
        gust(0,.64,1230,83,.253,.74,pan,far);
        gust(.092,.41,3870,281,.109,2.6,pan,far);
        return stereo(pan,now,far,.33);
      }
      gust(0,.79,246,5390,.17,3.1,pan);
      return stereo(pan);
    }
    case 'grab':
      gust(0,.205,4060,780,.159,3,.21);
      gust(.085,.44,186,1228,.21,1.43,-.51,.21);break;
    case 'feather':case 'shear':
      for(let j=0;j<6;j++)gust(.036*j,.181,6732-j*247,1894,.097,2.1,(j-2.5)*.3);
      break;
    case 'rip':
      // Separately panned teeth accelerate as the harness pulls apart.
      gust(0,.53,275,46,.34,.82,0);
      for(let j=0;j<8;j++){
        const a=(j%2?.58:-.58);
        gust(.021+.041*j-.002*j*j,.108,1831-j*45,283+j*98,.196,1.14,a*.29,a);
      }
      gust(.18,.69,4610,175,.13,.78,.38,-.38);
      break;
    case 'linked':case 'shatter':case 'unlocked':
      for(const sign of [-1,1]){
        const up=kind==='linked';
        gust(0,.64,up?580:3732,up?4270:118,.145,1.64,up?.8*sign:0,up?0:.8*sign);
      }break;
    case 'guard':case 'stagger':case 'breach':
      return stereo(bearing(d));
  }
  return destination;
}

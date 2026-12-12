// One articulated opponent per boarding sortie. The original bend pivots,
// hair chains, hand weights and two pairs of articulated vanes survive the
// web conversion. No frame-by-frame mesh uploads or DOM overlays.
const clamp=n=>Math.max(0,Math.min(1,n));
const ease=x=>{const u=clamp(x);return u*u*(3-2*u);};
const uri=new URL('./assets/pinball/danger.bin',import.meta.url);

function release(group){
  const owned=new Set();
  group.traverse(o=>{
    if(o.skeleton)owned.add(o.skeleton);
    if(o.geometry)owned.add(o.geometry);
    if(o.material){
      owned.add(o.material);
      if(o.material.map){owned.add(o.material.map);owned.add(o.material.map.image);}
    }
  });
  owned.forEach(x=>{x.dispose?.();x.close?.();});group.removeFromParent();
}

async function load(T,signal){
  const response=await fetch(uri,{signal});
  if(!response.ok)throw Error('Danger asset HTTP '+response.status);
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
  const raw=await new Response(stream).arrayBuffer();
  if(signal.aborted)return;
  const {scene}=await new T.GLTFLoader().parseAsync(raw,'');
  if(signal.aborted){release(scene);return;}
  return scene;
}

// Luminous foil follows the supplied circuit pattern rather than a decal
// glued to the screen. The same shader animates flight and overload.
function coat(mesh,u){
  const mat=mesh.material,wing=mat.name==='Filaments',eye=mat.name==='Eyes';
  const glint=wing?'feather':eye?'pupil':'enamel';
  mat.customProgramCacheKey=()=>glint;
  mat.onBeforeCompile=p=>{
    Object.assign(p.uniforms,u);
    // Keep the edge attached to the suit even during a full camera sweep.
    p.vertexShader='varying vec3 laminate;\n'+p.vertexShader;
    p.vertexShader=p.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n laminate = position;');
    p.fragmentShader='varying vec3 laminate; uniform float beat, priming, scorch, fracture, peel, elite, polarity;\n'+p.fragmentShader;
    p.fragmentShader=p.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 coat=diffuseColor.rgb;
      float wire=smoothstep(.055,.22,coat.b-coat.r)*smoothstep(.15,.55,coat.g);
      float band=sin(beat*3.8+vViewPosition.x*4.0+vViewPosition.y*3.0)*.5+.5;

      vec3 charged=mix(mix(vec3(.055,.83,1.),vec3(.91,.22,1.),elite),vec3(1.,.113,.027),priming);
      charged=mix(charged,vec3(.07,1.,.78),polarity);
      vec3 circuit=mix(charged,vec3(1.,.49,.092),fracture*.82);
      ${wing?`
        float glass=smoothstep(.24,.63,coat.b);
        float shimmer=.5+.5*cos(band*3.+vViewPosition.x);
        vec3 film=mix(mix(vec3(.19,.062,.47),vec3(.22,.018,.47),elite),
          mix(vec3(.014,.77,1.),vec3(1.,.126,.42),elite),shimmer*.72);
        float vein=smoothstep(.89,1.,cos(8.*laminate.y+5.*abs(laminate.x)-beat*4.));
        film+=vec3(.95,.45,.032)*vein*elite*.64;
        diffuseColor.rgb=mix(coat*.67,film,glass*.85);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.17,.014),glass*priming*.9);
      `:eye?`
        diffuseColor.rgb=mix(vec3(.28,.002,.009),vec3(1.,.52,.11),max(coat.g,coat.b));
      `:`
        vec3 base=mix(coat*vec3(.85,.95,1.15),vec3(.87,.956,1.),smoothstep(.25,.7,coat.g)*.56);
        diffuseColor.rgb=mix(base,mix(vec3(.022,.013,.061),base*vec3(.96,.68,.85),smoothstep(.11,.8,coat.g)),elite*.86);
        diffuseColor.rgb=mix(diffuseColor.rgb,circuit*.82,wire*.65);
      `}
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      float rim=pow(1.-abs(dot(normalize(vViewPosition),normal)),3.);
      ${wing?`
        totalEmissiveRadiance+=glass*(.13+.15*band)*mix(film,circuit,priming)+circuit*(.12+.37*rim)*wire;
      `:eye?`
        totalEmissiveRadiance+=vec3(1.,.027,.003)*(.71+priming)+2.*coat.g;
      `:`
        totalEmissiveRadiance+=circuit*(wire*(.38+.32*band+priming)+rim*(.15+priming*.44));
      `}
      totalEmissiveRadiance+=vec3(1.,.31,.095)*scorch;
      if(peel>.001){
        vec3 cell=floor(laminate*43.);
        float flake=fract(sin(dot(cell,vec3(17.22,93.6,8.7)))*531.39);
        float flow=.36*length(laminate-vec3(0.,1.19,.0))+.042*sin(laminate.y*24.+laminate.x*15.);
        float edge=min(.99,flow)+.095*flake-peel*1.1;
        if(edge<0.)discard;
        totalEmissiveRadiance+=mix(vec3(1.,.29,.041),charged,polarity)*2.65*(1.-smoothstep(0.,.054,edge));
      }
    `);
  };
  mat.needsUpdate=true;
  mesh.frustumCulled=false;
}
export function bindDanger(T,avatar){
  const u={beat:{value:0},priming:{value:0},scorch:{value:0},fracture:{value:0},peel:{value:0},elite:{value:0},polarity:{value:0}};
  const joints=new Map();
  avatar.traverse(o=>{
    if(o.isBone)joints.set(o.name,{node:o,home:o.position.clone()});
    if(o.isSkinnedMesh)coat(o,u);
  });
  const rot=(name,x,y,z)=>{
    const joint=joints.get(name);
    joint.node.rotation.set(x,y,z,'YXZ');
    return joint.node;
  };
  const articulate=joints.has('GD_pupil_L');
  function slide(name,x,y,z){
    const {node,home}=joints.get(name);
    node.position.set(home.x+x,home.y+y,home.z+z);
    return node;
  }
  function pose(e,t,motion,progress=0,finish,pilot){
    avatar.visible=true;
    const a=motion?t:0,armed=e.aim?clamp(1-(e.aim.end-t)/e.aim.duration):0;
    const attack=motion?clamp(1-(t-e.lastVolley)/.42)||0:0;
    const rush=e.swoop?Math.sin(Math.PI*clamp((t-e.swoop.start)/e.swoop.duration)):0;
    const stunned=+(e.stun>t||!!progress);
    const r=e.r||.84;
    const stagger=clamp(1-(t-e.hurt)/.23)||0;
    const seize=ease(progress/.31),rip=ease((progress-.34)/.17),collapse=ease((progress-.5)/.39);
    const damage=+!!e.cracked;
    const active=Math.sin(progress*Math.PI);
    const shear=finish?.route==='feather'?active*finish.hand:0;
    const reverse=finish?.route==='reversal'?active:0;
    const crush=finish?.route==='meltdown'?active:0;
    const brace=seize*(1-collapse);
    const jolt=ease((progress-.37)/.115)*(1-ease((progress-.49)/.17));
    // Track the person, not their camera. Clamp the neck and let both
    // irises complete the motion, even when the player dashes past.
    const dx=pilot?pilot.x-e.x:0,dz=pilot?pilot.z-e.z:1;
    const delta=pilot?Math.atan2(dx,dz)-e.angle:0;
    const look=(1-rip)*Math.max(-.51,Math.min(.51,Math.atan2(Math.sin(delta),Math.cos(delta))));
    const tilt=pilot?(1-rip)*Math.atan2(e.h+.41-pilot.y-1.55,Math.max(2,Math.hypot(dx,dz))):0;
    if(articulate){
      const squint=clamp(.82*armed+.61*attack+.75*rush+.54*stagger);
      const blink=motion?ease(1-Math.abs((a+.97)%4.38-.102)/.092):0;
      const shut=clamp(.45*squint+.68*jolt+.77*collapse+blink);
      const breath=motion?.006*(1+Math.sin(2.5*a)):0;
      rot('G_jaw',breath+.049*attack+.032*rush+.081*jolt+.029*brace,0,0);
      slide('G_lip_low_base',0,-.0016*jolt,.00078*brace);
      slide('G_lip_up_base',0,.0008*squint+.00135*jolt,.0014*brace);
      for(const side of ['R','L']){
        const v=side==='L'?1:-1;
        slide('GS_lip_side_'+side,.0006*v*brace,-.0027*brace-.0014*squint+.0017*v*shear,0);
        slide('GS_eyebrow_in_'+side,-v*.0014*squint,.0026*brace-.0048*squint-.001*shut,0);
        slide('GS_eyebrow_in_tip_'+side,0,.0023*brace-.0027*squint-.001*shut,0);
        slide('GS_eyebrow_mid_'+side,0,.0024*brace-.0016*squint+.002*v*shear,0);
        slide('GS_eyebrow_out_'+side,.0006*v*brace,.0016*squint+.001*v*shear,0);
        slide('GS_eyebrow_out_tip_'+side,.0008*v*squint,.001*squint,0);
        slide('GD_eyelid_up_'+side,0,-.0112*shut,.0038*shut);
        slide('GS_doubleeyelid_'+side,0,-.007*shut,.0026*shut);
        slide('GD_eyelid_low_'+side,0,.0043*shut,.0018*shut);
        const focus=1-.19*armed+.15*brace-.21*collapse;
        const pupil=slide('GD_pupil_'+side,.0048*look-v*.00078*brace,-.004*tilt-.0031*shut,-.0017*shut);
        pupil.scale.set(focus,focus*(1-.89*shut),1);
      }
    }
    u.elite.value=e.elite?1:0;
    u.polarity.value=reverse;
    const vertical=motion?Math.sin(2.3*a+1)*.037:0;
    const scale=r*1.56;
    avatar.position.set(e.x,e.h-1.24*scale+vertical+.17*seize-.18*collapse+reverse*.39-crush*.37,e.z);
    avatar.scale.setScalar(scale);
    avatar.rotation.order='YXZ';
    avatar.rotation.set(.16*rush-.068*attack+.19*stunned-.36*rip+.51*collapse-crush*.38,e.angle+shear*.49+reverse*.37,
      Math.sin(1.98*a)*.048+Math.cos(14*a)*.07*stagger-.43*shear+.21*reverse,'YXZ');
    u.beat.value=a;u.priming.value=armed+attack*(1-armed);
    u.scorch.value=stagger*.46+.4*Math.max(0,1-Math.abs(progress-.495)*14);
    u.fracture.value=damage;u.peel.value=ease((progress-.63)/.31);
    rot('G_pelvis',-.08+.22*rush,Math.sin(a)*.105,.062);
    rot('G_stomach',.08+.19*armed-.26*attack,-.08-.18*rip,-.07);
    rot('G_chest',-.09+.21*stunned,-.19+.3*armed,.036+.18*rip+.19*shear);
    rot('G_neck',-.085-.2*stunned,.06,.016);
    rot('GD_head',.05-.22*armed+.18*stunned-.18*attack-.41*rip+.44*tilt-.21*jolt,
      .21-.27*armed+.53*look-.19*shear+.17*jolt,.062*Math.sin(a*1.74)-.16*brace+.24*jolt);
    rot('GD_CS00_hairBack_base',-.09+.19*Math.sin(2*a)-.64*rush,Math.sin(a)*.14,-.15*attack);
    for(const side of 'RML'){
      const dir=side==='L'?1:side==='R'?-1:0;
      for(const i of [2,4]){
        const bone='GP_CS00_hairBack_'+side+'_A0'+i+'_';
        if(joints.has(bone))rot(bone,-.16+.16*Math.sin(a*3-i*.9+dir)-rush*.34,.1*dir,.09*Math.sin(a*2.4-i));
      }
    }
    for(const side of ['L','R']){
      const v=side==='L'?1:-1;
      const drift=Math.sin(a*2.54+v*.84),long=side==='L'?1:0;
      const reach=clamp(armed+attack);
      const loose=clamp(stunned+.8*collapse);
      rot('G_thigh_'+side,-.08-.39*long-.07*drift+.55*rush-.31*stunned-.49*long*reverse+.24*v*shear,.28*v,.113*v+.075*brace*v);
      rot('G_calf_'+side,.27+.38*long+.06*drift+.31*stunned+.14*armed+.48*long*reverse+.35*crush,0,.026*v);
      rot('GD_foot_'+side,.31-.103*drift-.1*long,0,.04*v);
      rot('GD_shldr_'+side,0,-v*.036,v*(.025+.069*armed-.04*loose));
      const resist=brace*(1-jolt*.84);
      rot('G_uparm_'+side,-.08*drift+resist*(long?.46:-.19),-v*(.35+reach*.72-rush*.69-.37*loose+.56*resist),
        v*(-1.04+.074*drift+.77*reach-.31*loose+.61*seize+.33*rip+.52*reverse-.57*crush)+shear*.53+.36*resist);
      rot('G_lowarm_'+side,.11+v*.19*resist,-v*(.57+.09*drift-.36*reach-.42*loose+resist*(long?.83:.41)),v*(.05-.14*armed+.27*resist));
      rot('GD_hand_'+side,.22*resist,-v*(.13+.13*resist),v*(.09+.12*drift+.27*armed-.37*resist));
      for(const digit of 'abcde'){
        const n='GD_fng_'+digit+'1_'+side;
        if(joints.has(n))rot(n,0,-v*(digit==='a'?.13:.34+.23*armed),-v*.1);
        if(articulate){
          const curl=.18+armed*.36+resist*.61+stagger*.26-.12*jolt;
          rot('GD_fng_'+digit+'2_'+side,0,-v*curl*(digit==='a'?.4:1),0);
          rot('GD_fng_'+digit+'3_'+side,0,-v*.63*curl,0);
        }
      }
      // Feather sections articulate progressively towards the wing tips.
      // Folded silhouettes fit the narrow corridors and charge opens them.
      const wing=(n,x,y,z)=>rot(side+'_Wing_'+n,x,y*v,z*v);
      const q=.5+.5*Math.sin(a*2.85+v*.08);
      const sweep=.29+.25*q+.51*rush-.31*armed+.52*stunned;
      const lift=.03+drift*.047+.12*armed-.21*attack+.36*collapse;
      for(const n of ['Base','Base_B']){
        const bone=wing(n,0,sweep,n==='Base'?lift:-.17-.11*q);
        const origin=joints.get(side+'_Wing_'+n).home;
        bone.position.copy(origin);
        bone.position.x+=v*(.82*rip+.71*collapse+.57*Math.abs(shear)*rip);
        bone.position.y+=rip*.22-.76*collapse-.38*reverse+.25*shear*v;
        bone.position.z-=rip*.33;
        const gone=e.lost&(v<0?1:2);
        const loss=gone?ease((t-e.fell[v<0?0:1])/.32):0;
        const span=(1-(e.fold||0)*.6)*(1-.985*loss);
        bone.position.x+=v*loss*1.14*(1-loss);
        bone.position.y-=.21*loss;
        bone.scale.set(.65*span,(n==='Base'?.67:.52)*span,.74*span);
      }
      wing('Limb',-.03,.032,.06);
      wing('01',0,.062,.05*drift);
      wing('02',0,.12*q,.03+.13*armed);
      wing('03',0,.14*q+.28*stunned,-.045+.14*attack);
      wing('04',0,.08*q,-.12+.12*armed);
      wing('05',0,.09*q,-.04);
      wing('B_01',0,.11*q,.1*drift+.26*armed);
      wing('B_02',0,.11*q,.03-.21*rip);
      wing('B_03',0,.16*q,.18*drift);
    }
  }
  const point=new T.Vector3();
  function sample(name,x=0,y=0,z=0){
    const node=joints.get(name).node;
    point.set(x,y,z).applyMatrix4(node.matrixWorld);
    return [point.x,point.z,point.y];
  }
  function anchors(e){
    avatar.updateMatrixWorld(true);
    return {
      core:sample('G_chest',0,.041,.153),
      hooks:['R','L'].map((side,i)=>e.lost&(1<<i)?
        sample('GD_shldr_'+side,0,.015,.062):sample(side+'_Wing_01',0,.165,.036)),
      spars:['R','L'].map(side=>sample(side+'_Wing_02',0,.037,.031))
    };
  }
  return {pose,anchors,object:avatar,dispose(){release(avatar);}};
}
export function dangerRig(T,scene){
  const abort=new AbortController();
  let loaded,failed=false;
  const ready=load(T,abort.signal).then(group=>{
    if(!group)return;
    loaded=bindDanger(T,group);
    group.visible=false;scene.add(group);
    return loaded;
  }).catch(error=>{
    failed=!abort.signal.aborted;
    if(failed)console.warn('Danger material could not be decoded.',error);
  });
  return {ready,get status(){return loaded?'rigged':failed?'field':'decoding';},begin(){if(loaded)loaded.object.visible=false;},
    anchors(e){return loaded?.anchors(e);},
    pose(...args){if(!loaded)return false;loaded.pose(...args);return true;},
    dispose(){abort.abort();loaded?.dispose();loaded=null;}};
}

const azure='#47eaff',white='#ffffd6',amber='#ff773d';
export function dangerArt(live,rig,e,d,room,t,motion,progress,floorAt){
  const {piece,pose,bar}=live,s=Math.sin(e.angle),c=Math.cos(e.angle);
  const ready=rig.pose(e,d.t,motion,progress,d.execution?.id===e.i?d.execution:null,d.duel?.preview?null:d);
  const aim=e.aim,prime=aim?clamp(1-(aim.end-d.t)/aim.duration):0;
  const pt=(dx,dz,h)=>[e.x+c*dx+s*dz,e.z-s*dx+c*dz,e.h+h];
  const spark=e.stun>d.t?white:aim?amber:e.cracked?'#f3485c':e.elite?'#d78fff':azure;
  const pulse=1+.14*Math.sin(6*t);
  // The arrival field is also a visible, targetable energy silhouette if
  // the model stream is still decoding or the graphics driver lacks WebP.
  if(!ready){
    live.piece('gem',e.x,e.z,e.h,.39,1.72,.39,'#253751');
    for(const v of [-1,1])for(let j=0;j<4;j++){
      const q=j*.64;
      const end=pt(v*(1.74-.21*j),0,1.17-q*1.17);
      const p=pt(.21*v,0,.23-.19*j);
      bar(...p,...end,.146,.062,spark,'light');
      piece('gem',...end,.32,.25,.155,spark,'glass');
    }
  }
  if(!d.duel?.preview&&(e.ward||d.t-e.shed<.45)){
    const f=e.ward?0:clamp((d.t-e.shed)/.45);
    const ping=motion&&d.t-e.blockedAt<.126;
    const tint=ping?'#fff7cb':'#67ede5';
    // A segmented iris leaves both wing hinges exposed.
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6+t*.5,cos=Math.cos(a),sin=Math.sin(a);
      const r=.74+(ping?.07:0)+f*(1+.18*(i%4));
      const p=pt(cos*r,.63+.19*f,sin*r-.09-f*f);
      const b=pt(cos*r-sin*.18,.63+.19*f,sin*r+cos*.18-.09-f*f);
      bar(...p,...b,.031*(1-f),.039*(1-f),tint,'light');
      pose('gem',...p,.095*(1-f),.126*(1-f),.06,tint,'glass',a,e.angle,a+f*6);
    }
  }
  if(progress<.47){
    const heart=pt(.013,.286+.084*Math.sin(progress*5),.019);
    pose('ring',...heart,.127,.07,.127,spark,'light',Math.PI/2,e.angle);
    piece('gem',...heart,.079,.13,.087,white,'light',e.angle);
    pose('plane',...heart,.59*pulse,1,.59*pulse,spark,'bloom',Math.PI/2,e.angle);
  }
  for(const v of [-1,1]){
    const k=v<0?0:1;
    const lost=e.lost&(1<<k);
    const tt=lost?d.t-e.fell[k]:0;
    if(tt>.74||progress>.86)continue;
    const range=(1-.59*(e.fold||0)),w=v*(1.58*range+tt*1.43);
    const pin=pt(w,-.71,.51-tt*tt*4);
    if(!lost&&(aim||e.fray?.[k]||e.ward&&!d.duel?.preview)&&progress===0){
      const r=.31+.062*prime;
      pose('ring',...pin,r,.26,r,spark,'light',Math.PI/2,e.angle);
      pose('plane',...pin,1.47*pulse,1,1.47*pulse,spark,'bloom',Math.PI/2,e.angle);
      for(let j=0;j<4;j++){
        const q=j*Math.PI/2+t*v*2.23;
        const b=pt(w+.39*Math.cos(q),-.61,.51+.39*Math.sin(q));
        piece('gem',...b,.045,.11,.049,white,'light');
      }
    }
    if(lost||progress>.33){
      const burst=lost?tt:clamp((progress-.33)*1.91);
      for(let j=0;j<19;j++){
        const phase=j*2.41+v*.23;
        const spread=burst*(.64+.12*(j%11));
        const x=w+v*spread*(1+Math.cos(phase)*.74);
        const height=.48+.68*Math.cos(phase)+spread*(2+.27*(j%7))-burst*burst*8;
        const p=pt(x,-.69+spread*Math.sin(phase),height);
        const r=.21*(1-clamp(burst*1.26));
        if(p[2]<floorAt(room,p[0],p[1])||r<=0)continue;
        pose('gem',...p,r*.48,r*1.96,r*.25,j%4?'#368ca2':amber,j%4?'metal':'light',burst*11,phase,burst*6);
      }
    }
  }
  if(aim?.strike){
    const distance=Math.hypot(aim.x-e.x,aim.z-e.z);
    const steps=Math.max(3,Math.ceil(distance/.63));
    for(let i=0;i<steps;i++){
      const x=e.x+(aim.x-e.x)*i/steps,z=e.z+(aim.z-e.z)*i/steps;
      const y=floorAt(room,x,z)+.065;
      for(const v of [-1,1]){
        bar(x+v*.52*c,z-v*.52*s,y,x+.39*s,z+.39*c,y,.086,.028,i/steps<prime?white:amber,'light');
      }
    }
    live.ring(aim.x,aim.z,floorAt(room,aim.x,aim.z)+.061,.91+prime,amber);
  }
  if(e.swoop){
    for(const sign of [-1,1]){
      for(let i=0;i<4;i++){
        bar(...pt(.8*sign,-.21,.14*i),...pt((.8+.19*i)*sign,-1.47-.43*i,-.18+.2*i),.036,.052,i%2?azure:white,'light');
      }
    }
  }
}

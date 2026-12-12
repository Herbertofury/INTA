import {commandGeometry,commandShip,commandWreck} from './pinball-command-art.mjs';
import {commandPanel,revealBall} from './pinball-command-panel.mjs';
import {railChips,trackScore} from './pinball-reel.mjs';
import {wells,coils,chambers} from './pinball-reactor-art.mjs';
import {sapphire} from './pinball-prism.mjs';
import {createOptics} from './pinball-optics.mjs';
import {hardwareGeometry,makeOutriggers,lightOutriggers} from './pinball-outriggers.mjs';
import {isGate,isLong,longFlippers} from './pinball-spine.mjs';
import {spineFixture,liveSpine,engrave} from './pinball-spine-art.mjs';
import {armour,fittings,wake,dryDock,cosmos,starChart} from './pinball-hull.mjs';
import * as T from './assets/cyber-survivors/renderer-vendor.mjs';
import {solidRails,launchGateSegment,flippers,flipperLength,flipperAngle,slingSegments,orbitWires,bumpers,rollovers} from './pinball-table.mjs';
import {crewKit} from './pinball-locker.mjs';
import {createBench} from './pinball-refit-art.mjs';
import {createInsignia} from './pinball-insignia.mjs';
import {createPortArt} from './pinball-port-art.mjs';
import {createHangar} from './pinball-hangar.mjs';
import {shipFor,ships,destination,tenders,routeId,lanes,slipstream,ringOffset} from './pinball-fleet.mjs';
import {surface,radial,printDeck,stars,word} from './pinball-art.mjs';

const TAU=2*Math.PI;
import {sightRing} from './pinball-school.mjs';
import {stuntPanel} from './pinball-kinetics.mjs';
import {compass,gimbal} from './pinball-gyro.mjs';
const gun='#27304c',ink='#080f24',silver='#b1c7dc',brass='#ed9950',white='#fff8d4',ice='#67faff',hot='#ff357b';
const palettes={aster:['#ac99ff','#38ecc8'],ember:['#ff6a5a','#ffca5a'],solace:['#87ffc4','#3fc7d7'],kestrel:['#ffde79','#ed6156'],classic:[ice,hot],siege:['#45ffd0','#ff506b'],daily:['#9de8ff','#a06bff'],
  endless:['#dd99ff','#ff6832'],lantern:['#52ffdf','#ff9e53'],copperwake:['#ffb13e','#dc4540'],nightglass:['#b181ff','#37e7ff']};

// All pieces use table coordinates (x, down-table, elevation). Batch the
// fixtures once per deck, stream moving pieces into separate instance buffers.
function batching(scene,geos,materials,stationary=false,metres=false){
  const buckets=new Map(),part=new T.Object3D(),color=new T.Color();
  function push(type,finish,tint){
    const key=type+finish;
    let b=buckets.get(key);
    if(!b){
      b={used:0,objects:[],size:32};
      buckets.set(key,b);
    }
    if(b.used===b.size||!b.mesh){
      if(b.mesh){scene.remove(b.mesh);b.mesh.dispose();b.size*=2;}
      const m=b.mesh=new T.InstancedMesh(geos[type],materials[finish],b.size);
      if(finish==='metal'||finish==='prism'){m.castShadow=stationary;m.receiveShadow=true;}
      m.frustumCulled=false;
      scene.add(m);
      for(let j=0;j<b.used;j++){
        m.setMatrixAt(j,b.objects[j].matrix);m.setColorAt(j,b.objects[j].color);
      }
    }
    part.updateMatrix();color.set(tint);
    const i=b.used++;
    b.mesh.setMatrixAt(i,part.matrix);b.mesh.setColorAt(i,color);
    // Keep the current instances available when a burst grows the pool.
    if(!b.objects[i])b.objects.push({matrix:part.matrix.clone(),color:color.clone()});
    else{b.objects[i].matrix.copy(part.matrix);b.objects[i].color.copy(color);}
  }
  function piece(type,x,y,z,w,h,d,tint,finish='metal',angle=0){
    part.position.set(x,z,y);part.scale.set(w,h,d);part.rotation.set(0,-angle,0);push(type,finish,tint);
  }
  function bar(x,y,z,xx,yy,zz,width,height,tint,finish='metal'){
    const dx=xx-x,dy=yy-y,dz=zz-z;
    part.position.set((x+xx)/2,(z+zz)/2,(y+yy)/2);
    part.scale.set(width,height,Math.hypot(dx,dy,dz)+(metres?.003:.24));
    part.rotation.set(-Math.atan2(dz,Math.hypot(dx,dy)),Math.atan2(dx,dy),0,'YXZ');
    push('box',finish,tint);
  }
  function pose(type,x,y,z,w,h,d,tint,finish='metal',pitch=0,yaw=0,roll=0){
    part.position.set(x,z,y);part.scale.set(w,h,d);
    part.rotation.set(pitch,yaw,roll,'YXZ');push(type,finish,tint);
  }
  function facet(x,y,z,r,twist,roll,tint,finish){
    part.position.set(x,z,y);part.scale.set(r,r,1);
    part.rotation.set(roll,twist,0);push('glass',finish,tint);
  }
  const disc=(x,y,z,r,h,color,finish='metal',type='can')=>piece(type,x,y,z,r,h,r,color,finish);
  const ring=(x,y,z,r,color,finish='light')=>piece('ring',x,y,z,r,r,r,color,finish);
  const glow=(x,y,z,r,color)=>piece('plane',x,y,z,r,1,r,color,'bloom');
  const shade=(x,y,r)=>piece('plane',x+2,y+4,.3,r,1,r,'#000000','shade');
  function end(){
    for(const b of buckets.values()){
      b.mesh.count=b.used;b.mesh.visible=b.used>0;
      if(b.used){
        b.mesh.instanceMatrix.needsUpdate=true;
        b.mesh.instanceColor.needsUpdate=true;
      }
      b.used=0;
    }
  }
  return {piece,bar,disc,ring,glow,shade,facet,pose,end,destroy(){for(const b of buckets.values()){scene.remove(b.mesh);b.mesh.dispose();}buckets.clear();}};
}

function fixtures(batch,ship,a,p,classic){
  const {piece,disc,bar,ring,glow,end}=batch;
  if(classic)piece('box',240,340,-14,468,25,679,ink);
  else fittings(batch,ship,a);
  const extended=ships.includes(ship);
  if(extended){
    spineFixture(batch,a,p,ship.id);
    makeOutriggers(batch,ship.id,false);
  }
  for(const [x,y,u,v] of solidRails){
    if(extended&&isGate([x,y,u,v]))continue;
    bar(x,y,6,u,v,6,8,12,gun);
    bar(x,y,12.2,u,v,12.2,5,1.8,silver);
    bar(x,y,13.5,u,v,13.5,2,1,a,'light');
    disc(x,y,7,4.1,13,silver,'metal','stud');
    disc(x,y,14,2,1,white,'light','stud');
  }
  // Side rocket housings, milled ribs, vents, screws and running lights.
  for(const d of [-1,1]){
    const X=v=>240+v*d;
    for(let i=0;i<5;i++){
      const y=199+i*90,x=X(225);
      piece('box',x,y,6,18,23,87,gun);
      piece('box',x,y,18,14,2,80,i%2?gun:ink);
      piece('box',X(232),y,18,2,2,83,brass);
      for(let n=0;n<7;n++)piece('box',x,y-20+n*6,20,10,2,2,n%4===0?brass:silver,'metal',d*.31);
      for(const off of [-32,32])disc(x,y+off,21,3,2,brass,'metal','stud');
    }
    for(let i=0;i<4;i++){
      const x=X(215-i*11),y=119-i*23;
      bar(x,y,6,x-14*d,y-25,6,18,18,gun);
      bar(x,y,16,x-14*d,y-25,16,5,2,i%2?a:p,'light');
    }
    const origin=d<0?0:1;
    const points=orbitWires[origin];
    for(let i=1;i<points.length;i++){
      const b=points[i],c=points[i-1],nx=b.y-c.y,ny=c.x-b.x,length=Math.hypot(nx,ny);
      const offset=t=>[t.x+nx/length*9,t.y+ny/length*9,t.lift+3];
      const along=t=>[t.x-nx/length*9,t.y-ny/length*9,t.lift+3];
      for(const pos of [offset,along]){
        const start=pos(c),end=pos(b);
        bar(...start,...end,3.8,3.8,brass);
        start[2]+=2.1;end[2]+=2.1;
        bar(...start,...end,1.6,1,origin?p:a,'light');
      }
      if(i%3===0)bar(...offset(c),...along(c),2,1.5,silver);
      if(i%9===0){
        const pole=d<0?offset(b):along(b);
        disc(pole[0],pole[1],pole[2]*.5,3,pole[2],gun,'metal','stud');
        disc(pole[0],pole[1],pole[2]+2,3,2,white,'light','stud');
      }
    }
    const [x,y,u,v]=slingSegments[origin];
    bar(x,y,6,u,v,6,10,12,gun);bar(x,y,13,u,v,13,6,2,p,'light');
    for(const [sx,sy] of [[x,y],[u,v]]){
      disc(sx,sy,8,7,16,silver);disc(sx,sy,17,4,2,brass,'metal','stud');
      ring(sx,sy,18,5,white);
    }
    for(let n=0;n<6;n++){
      const q=origin?446-104:104;
      bar(q,n*6+458,2,q-d*(11+n*2),n*6+473,2,2,2,a,'light');
    }
  }
  for(const [i,b] of (ship?.bumpers??bumpers).entries()){
    const {x,y,r}=b,color=i===2?a:p;
    disc(x,y,2,r+4,4,gun);disc(x,y,7,r,6,brass);
    disc(x,y,13,r-2,5,color,'light');disc(x,y,19,r,7,silver);
    disc(x,y,23,r-2,3,gun);ring(x,y,24,r-3,color);ring(x,y,25,r-10,brass,'metal');
    disc(x,y,25,r-11,2,ink);
    for(let n=0;n<16;n++){
      const q=TAU*n/16,dx=Math.cos(q),dy=Math.sin(q);
      piece('box',x+dx*(r-6),y+dy*(r-6),25,4,2,1.85,n%4?color:white,'light',q+.35);
    }
    glow(x,y,16,108,i===2?a:p);
  }
  bar(39,664,3,447,664,3,5,7,gun);bar(39,664,7,447,664,7,1,1,a,'light');
  for(let n=0;n<11;n++)piece('box',435,626+n*3.1,5,16,4,1.8,silver,'metal',.18);
  for(const t of ship?.rollovers??rollovers)ring(t.x,t.y,1.5,20,a);
  end();
}
function fighter(b,x,y,h,r,type,color,angle=0){
  const c=Math.cos(angle),s=Math.sin(angle);
  const pt=(dx,dy,z)=>[x+r*(dx*c-dy*s),y+r*(dx*s+dy*c),h+z*r];
  const strip=(from,to,w,d,t,m)=>b.bar(...pt(...from),...pt(...to),w*r,d*r,t,m);
  const carrier=type==='carrier',ram=type==='rammer',gunner=type==='gunner';
  for(const side of [-1,1]){
    const spread=carrier?1.22:gunner?.92:ram?.78:1;
    strip([side*.14,.15,0],[side*spread,ram?.82:-.52,.04],.45,.28,gun);
    strip([side*.15,.34,.14],[side*spread,ram?.91:-.35,.17],.12,.09,color,'light');
    strip([side*.62,gunner?.75:.15,.19],[side*.62,-.75,.22],.22,.29,silver);
    strip([side*.62,-.46,.38],[side*.62,-.76,.37],.16,.05,color,'light');
    if(carrier||gunner){
      strip([side*.84,.59,0],[side*.84,-.94,.14],.28,.31,brass);
      strip([side*.84,.51,.21],[side*.84,-.86,.32],.09,.07,white,'light');
    }
    if(carrier)for(let i=0;i<5;i++)strip([side*.37,i*.23-.68,.26],[side*.75,i*.23-.68,.26],.07,.07,color,'light');
    b.glow(...pt(side*.62,-.86,.31),r*.9,color);
  }
  strip([0,-.91,0],[0,.77,.02],.56,.54,ram?brass:gun);
  strip([0,-.59,.3],[0,.88,.32],.31,.18,silver);
  strip([0,-.16,.43],[0,.53,.43],.18,.1,color,'light');
  b.disc(...pt(0,.08,.5),r*.22,r*.12,color,'light','stud');
}

function makeTexture(ctx){
  const texture=new T.CanvasTexture(ctx.canvas);
  texture.colorSpace='srgb';return texture;
}
function materials(){
  const flare=surface(96,96),contact=surface(64,64);
  radial(flare,48,48,48,'#fff','#ffffff72','#ffffff18','#ffffff00');
  radial(contact,32,32,32,'#fff','#ffffffef','#ffffffb0','#ffffff00');
  return {
    prism:sapphire(T),
    metal:new T.MeshStandardMaterial({metalness:.44,roughness:.29}),
    light:new T.MeshBasicMaterial(),
    glass:new T.MeshBasicMaterial({transparent:true,opacity:.34,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending}),
    bloom:new T.MeshBasicMaterial({transparent:true,map:makeTexture(flare),depthWrite:false,blending:T.AdditiveBlending}),
    shade:new T.MeshBasicMaterial({transparent:true,map:makeTexture(contact),depthWrite:false})
  };
}
function orbSurface(){
  const m=new T.MeshStandardMaterial({color:0xd3ebff,roughness:.18,metalness:.63});
  // Reflect the two strip lamps, dark playfield and canopy on the chrome shell.
  // An analytic reflection avoids six cube-map passes for each rolling ball.
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',[
      'vec3 r = reflect(-normalize(vViewPosition),normal);',
      'float roof = smoothstep(0.13,0.20,r.y);',
      'float lightBar = 1.0 - smoothstep(0.12,0.16,abs(r.y-0.59));',
      'float rim = pow(1.0-max(0.0,dot(normal,normalize(vViewPosition))),2.1);',
      'vec3 reflection = mix(vec3(0.016,0.023,0.065),vec3(0.47,0.72,0.88),roof);',
      'reflection += vec3(0.07,0.73,1.0)*(1.0-smoothstep(0.06,0.16,abs(r.y+0.65)));',
      'reflection += vec3(1.0,0.2,0.12)*smoothstep(0.76,0.92,r.x);',
      'outgoingLight = outgoingLight*0.35 + reflection + vec3(lightBar*1.5+rim);',
      '#include <opaque_fragment>'
    ].join('\n'));
  };
  return m;
}

export function mountFoundry(canvas,onLost,onRestored,repaint=()=>{}){
  const kit=crewKit(T,repaint);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  let optics=null,cinema=false,frames=0;
  renderer.info.autoReset=false;
  function lights(on){
    try{
      if(on)optics??=createOptics(T,renderer);
      else {optics?.destroy();optics=null;}
    }catch(err){console.warn('Packet Pinball lighting',err);}
    return cinema=!!optics;
  }
  const supportsOptics=lights(true);
  function expose(scene,camera,boarding=false){
    if(cinema){
      try{optics.render(scene,camera,boarding);return;}
      catch(err){
        renderer.setRenderTarget(null);lights(false);
        console.warn('Packet Pinball using direct illumination',err);
      }
    }
    renderer.render(scene,camera);
  }
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(26,480/680,16,8600);
  const field=new T.Group();scene.add(field);
  const cast=new T.Raycaster(),ground=new T.Plane(new T.Vector3(0,1,0),-9),hit=new T.Vector3();
  const light=new T.DirectionalLight(0xfff5de,2.35);
  light.position.set(-140,550,80);
  light.target.position.set(240,0,340);
  scene.add(light.target);
  // A single cached depth pass per hull. No shadow renders in steady play.
  renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;
  light.castShadow=true;light.shadow.mapSize.set(1536,1536);
  Object.assign(light.shadow.camera,{left:-690,right:1250,top:2010,bottom:-772,near:5,far:3200});
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.bias=-.001;light.shadow.normalBias=.75;
  const rim=new T.DirectionalLight(0x87dfff,1.07);
  rim.position.set(140,90,140);
  scene.add(light,rim,new T.HemisphereLight(0xbcdeff,0x814a9b,.95));
  const geos={...hardwareGeometry(T),...commandGeometry(T),box:new T.BoxGeometry(),can:new T.CylinderGeometry(1,1,1,36),
    stud:new T.CylinderGeometry(1,1,1,8),plane:new T.PlaneGeometry().rotateX(-Math.PI/2),
    ring:new T.TorusGeometry(1,.05,6,48).rotateX(-Math.PI/2),
    sphere:new T.IcosahedronGeometry(1,4)};
  geos.glass=new T.CylinderGeometry(1,1,.6,6).rotateX(Math.PI/2);
  const mats=materials();
  const fixed=batching(field,geos,mats,true),moving=batching(scene,geos,mats);
  const hull=new T.Mesh(new T.BufferGeometry(),new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.44,metalness:.57}));
  hull.castShadow=hull.receiveShadow=true;field.add(hull);
  const dust=cosmos(),background=surface(1536,960);
  scene.background=makeTexture(background);
  const art=surface(480,680,2),map=makeTexture(art);
  const plate=new T.Mesh(geos.plane,new T.MeshStandardMaterial({map,roughness:.48,metalness:.21,alphaTest:.5}));
  plate.receiveShadow=true;
  plate.scale.set(480,1,680);plate.position.set(240,0,340);field.add(plate);
  const etch=surface(640,1824,1.5);
  const inlay=new T.Mesh(geos.plane,new T.MeshStandardMaterial({map:makeTexture(etch),alphaTest:.5,roughness:.54,metalness:.27}));
  inlay.scale.set(640,1,1824);inlay.position.set(223,.15,-880);inlay.receiveShadow=true;field.add(inlay);
  const echoes=[0,1].map(()=>new T.Mesh(geos.sphere,new T.MeshStandardMaterial({color:0xffc052,metalness:.35,emissive:0x914206})));
  scene.add(...echoes);
  const chrome=orbSurface(),ball=new T.Mesh(geos.sphere,chrome);scene.add(ball);
  const hud=surface(480,680,2);
  let width=0,height=0,dpr=2,track=340,pan=0,prevTime=-1;
  hud.canvas.className='inta-orbit-hud';hud.canvas.setAttribute('aria-hidden','true');
  canvas.after(hud.canvas);
  let previous='',a=ice,p=hot,cam='',angle=0;
  const arrival=new T.Group();
  scene.add(arrival);
  const landing=batching(arrival,geos,mats);
  const receivingHull=new T.Mesh(new T.BufferGeometry(),hull.material);
  const landingArt=surface(480,680,2);
  const landingSkin=plate.material.clone();
  landingSkin.map=makeTexture(landingArt);
  const receivingPlate=new T.Mesh(geos.plane,landingSkin);
  receivingPlate.scale.copy(plate.scale);receivingPlate.position.copy(plate.position);
  const receivingInlay=inlay.clone();receivingInlay.material=inlay.material.clone();
  const landingEtch=surface(640,1824,1.5);
  receivingInlay.material.map=makeTexture(landingEtch);
  arrival.add(receivingHull,receivingPlate,receivingInlay);
  let waitingId=null;
  arrival.visible=false;
  function prepareDestination(next){
    if(waitingId===next.id)return;
    waitingId=next.id;
    receivingHull.geometry.dispose();
    receivingHull.geometry=armour(next);
    const [primary,secondary]=palettes[next.id];
    dryDock(landingArt,next,primary,secondary);
    landingSkin.map.needsUpdate=true;
    receivingInlay.visible=ships.includes(next);
    if(receivingInlay.visible){
      engrave(landingEtch,primary,secondary,next.id);
      receivingInlay.material.map.needsUpdate=true;
    }
    fixtures(landing,next,primary,secondary,false);
  }
  // Each optional dock is assembled only on first approach. Reuse the
  // existing material and mesh pools, including the flight-deck stencils.
  const tendersInView=[];
  function sideDock(i){
    if(tendersInView[i])return tendersInView[i].group;
    const tender=tenders[i],group=new T.Group();
    const dock=new T.Mesh(armour(tender),hull.material);
    const print=surface(480,680,2);
    const [primary,secondary]=palettes[tender.id];
    dryDock(print,tender,primary,secondary);
    const skin=plate.material.clone();skin.map=makeTexture(print);
    const tile=new T.Mesh(geos.plane,skin);tile.position.copy(plate.position);tile.scale.copy(plate.scale);
    group.add(dock,tile);scene.add(group);
    const fittings=batching(group,geos,mats);
    fixtures(fittings,tender,primary,secondary,false);
    group.position.set(i?1130:-1130,0,-2400);
    group.visible=false;
    tendersInView[i]={group,dispose(){dock.geometry.dispose();skin.map.dispose();skin.dispose();fittings.destroy();}};
    return group;
  }
  const vec=new T.Vector3();
  function project(x,y,z=0){
    vec.set(x,z,y).project(camera);return [(1+vec.x)*width/2,(1-vec.y)*height/2];
  }
  function label(value,x,y,z,font,color){
    const [u,v]=project(x,y,z);
    if(u< -110||v< -15||u>width+110||v>height+15)return;
    hud.lineJoin='round';hud.lineWidth=3;hud.strokeStyle='#020620ed';
    hud.font='900 '+font+'px "Segoe UI", sans-serif';hud.textAlign='center';hud.letterSpacing='1px';
    hud.strokeText(value,u,v);
    word(hud,value,u,v,font,color);
  }
  function aimPoint(u,v){
    cast.setFromCamera(new T.Vector2(u*2-1,1-v*2),camera);
    cast.ray.intersectPlane(ground,hit);
    return {x:hit.x,y:hit.z};
  }
  function fit(view,s,motion){
    const w=canvas.clientWidth||480,h=canvas.clientHeight||680;
    const aspect=w/h;
    const ratio=Math.min(2,window.devicePixelRatio||1);
    const resize=w!==width||h!==height||dpr!==ratio;
    if(resize){
      width=w;height=h;dpr=ratio;
      hud.canvas.width=w*ratio;hud.canvas.height=h*ratio;hud.scale(ratio,ratio);
      renderer.setSize(Math.round(w*ratio),Math.round(h*ratio),false);
      camera.aspect=aspect;
    }
    const sky=scene.background,sx=Math.min(1,aspect/1.6)*.962,sy=Math.min(1,1.6/aspect)*.962;
    sky.repeat.set(sx,sy);
    if(s.bridge){
      const portrait=aspect<1.22;
      const span=portrait?Math.max(626,665/aspect):Math.max(730,930/aspect);
      const tilt=view==='top'?.01:view==='low'?.91:.71;
      const azimuth=view==='top'?0:-.34;
      const dist=1220;
      camera.fov=360/Math.PI*Math.atan(span/2/dist);
      camera.position.set(223+Math.sin(azimuth)*Math.sin(tilt)*dist,Math.cos(tilt)*dist,
        361+Math.cos(azimuth)*Math.sin(tilt)*dist);
      camera.lookAt(223,0,361);
      camera.setViewOffset(w,h,w*(portrait?-.245:-.173),h*(portrait?.17:.077),w,h);
      camera.updateMatrixWorld();
      sky.offset.set((1-sx)*.88,(1-sy)*.69);
      prevTime=-1;cam='';track=340;pan=0;
      return;
    }
    if(camera.view?.enabled)camera.clearViewOffset();
    const wide=aspect>1.06;
    const flight=!!s.fleet?.flight;
    const long=isLong(s)&&!flight,overview=!s.school&&long&&(view==='table'||view==='top'||!motion);
    const follow=motion&&(view==='track'&&wide||long&&!overview)&&s.phase==='playing';
    // Bias an active duel toward the space between both subjects. The
    // lead stays bounded, even when the ball flies across several decks.
    const flagship=follow&&s.siege?.enemies.find(e=>e.parts);
    const gap=flagship?flagship.y-s.ball.y:0;
    const duel=flagship?Math.min(1,flagship.age*1.52)*Math.max(0,Math.min(1,(814-Math.abs(gap))/365)):0;
    const focus=duel*Math.max(-123,Math.min(91,.42*gap-35));
    const target=s.school?Math.max(174,Math.min(473,s.ball.y-23)):overview?-561:follow?Math.max(long?-1570:163,Math.min(wide?489:330,s.ball.y+s.ball.vy*.083+focus)):340;
    const elapsed=s.t-prevTime;
    const k=s.school||elapsed<0||view!==cam||!motion||prevTime<0||flight||resize||overview?1:1-Math.exp(-elapsed*(long?12:10));
    track+=(target-track)*k;
    sky.offset.set(.5*(1-sx),(1-sy)*(.5+(motion?Math.max(-.2,Math.min(.2,track/4300)):0)));
    prevTime=s.t;
    angle=flight?.32:view==='top'?.0001:overview?.4:view==='low'?.78:.565;
    const wideHeight=s.school?Math.max(526,625/aspect):flight?798:follow?Math.max(475+duel*(69+Math.min(216,Math.abs(gap)*.49)),675/aspect):693;
    const upstairs=long?Math.max(0,Math.min(1,(250-track)/330)):0;
    const span=overview?Math.max(2630,957/aspect):wide?Math.max(wideHeight,upstairs*824/aspect):Math.max(702,(526+210*upstairs)/aspect);
    const dist=overview?4060:wide?1030:1630;
    const want=360/Math.PI*Math.atan(span/2/dist);
    camera.fov+=(want-camera.fov)*(cam!==view||flight||!follow||resize?1:k*.57);
    cam=view;camera.updateProjectionMatrix();
    const z=track+Math.sin(angle)*(overview?255:wide?88:60);
    const lead=follow&&s.orbit?.ramp?(s.orbit.side?1:-1)*Math.min(1,Math.sin(s.orbit.u*Math.PI)*1.48)*154:0;
    pan+=(lead-pan)*k;
    const cx=long?223+pan:240;
    camera.position.set(cx,Math.cos(angle)*dist,z+Math.sin(angle)*dist);
    camera.lookAt(cx,0,z);camera.updateMatrixWorld();
  }
  let hangar,portArt,bench,insignia;
  function transit(s,t,motion){
    const {index,flight,visit}=s.fleet;
    const {origin,lane,aiming,power}=flight;
    const u=flight.time,arch=4*u*(1-u),wide=width>height;
    const available=lanes(s.fleet);
    arrival.visible=available.includes(0);
    if(arrival.visible)prepareDestination(destination(s.fleet));
    const rise=dir=>dir<0?-241:dir>0?408:108;
    const dist=dir=>dir===0?2630:dir===-1?2000:2380;
    const offset=dir=>dir*(wide?982:655);
    for(const dir of available){
      const group=dir===0?arrival:sideDock(routeId(s.fleet,dir<0?0:1));
      group.visible=true;
      // The flotilla is staggered in altitude and depth. Roll around each
      // ship's receiving lane, then level the chase camera for touchdown.
      const bank=(.36-dir*.115)*(motion?(1-u)**2:1),roll=dir*.26*(motion?1-u:1);
      group.rotation.set(bank,0,roll);
      group.position.set(offset(dir)+435*(1-Math.cos(roll)),
        rise(dir)+552*Math.sin(bank)-435*Math.sin(roll)*Math.cos(bank),
        -dist(dir)+552*(1-Math.cos(bank))-435*Math.sin(roll)*Math.sin(bank));
    }
    const dx=offset(lane),endX=435+dx,endY=552-dist(lane);
    const heightOfArc=188+power*132;
    const point=f=>[origin.x+(endX-origin.x)*f,origin.y+(endY-origin.y)*f,
      9+4*f*(1-f)*heightOfArc+27*(1-f)+rise(lane)*f];
    const [cx0,y,z]=point(u);
    const x=cx0+flight.drift*Math.min(1,(1-u)*6);
    const ease=Math.min(1,Math.max(0,(u-.62)/.38));
    const arrive=ease*ease*(3-2*ease);
    if(motion){
      const d=wide?1:1.46;
      camera.fov=(wide?Math.max(53,100*height/width):74)-arrive*(wide?12:28);
      camera.position.set(cx0+(240+dx-cx0)*arrive,
        (164+arch*153+z)*(1-arrive)+(1000+rise(lane))*arrive*d,
        y+(278+arch*116)*d+(wide?318:443)*arrive);
      camera.lookAt(cx0+lane*44*(1-arrive),z*(1-arrive)+rise(lane)*arrive+28*(1-arrive)-4,
        y-202-8*arrive);
    }else{
      camera.fov=55;
      camera.position.set(240,wide?3270:Math.max(4500,2500*height/width),505);camera.lookAt(240,0,-956);
    }
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    const {bar,disc,ring,glow}=moving;
    for(const direction of available){
      const dest=destination(s.fleet,direction),cx=240+offset(direction);
      // Attach the exhaust to the banked hull in world space.
      const group=direction===0?arrival:sideDock(routeId(s.fleet,direction<0?0:1));
      group.updateMatrixWorld();
      for(const d of [-1,1]){
        vec.set(240+d*316,3,502).applyMatrix4(group.matrixWorld);
        const jet=vec.x,h=vec.y,cy=vec.z;
        for(let j=0;j<5;j++){
          const length=(65+37*j)*(1+.07*Math.sin(t*13+d));
          bar(jet,cy,h-6,jet,cy+length,h-8,24-4*j,20-3*j,j<2?white:dest.color,'light');
          glow(jet,cy+length,h,145-14*j,dest.color);
        }
      }
      if(aiming){
        const [xLabel,yLabel]=project(cx,265-dist(direction),rise(direction)+265);
        const labelWidth=wide?(direction===lane?118:99):77;
        const sy=Math.max(58,yLabel),sx=Math.max(labelWidth*.5+5,Math.min(width-labelWidth*.5-5,xLabel));
        hud.fillStyle='#040e1bec';hud.fillRect(sx-labelWidth/2,sy-14,labelWidth,25);
        hud.fillStyle=dest.color;hud.fillRect(sx-labelWidth/2,sy+10,labelWidth,direction===lane?3:1);
        word(hud,dest.name.toUpperCase(),sx,sy+3,wide?12:10,direction===lane?white:dest.color,wide?1:0);
      }
    }
    // A twin-rail magnetic cradle is an actual foreground model. The same
    // tangent as the trajectory orients its two longitudinal guide coils.
    const theta=Math.atan2(dx+435-origin.x,origin.y-endY);
    const cradle=(side,n,h)=>[origin.x+Math.cos(theta)*side+Math.sin(theta)*n,
      origin.y+Math.sin(theta)*side-Math.cos(theta)*n,h+n*(4*heightOfArc-27+rise(lane))/Math.hypot(dx+435-origin.x,origin.y-endY)];
    disc(origin.x,origin.y,5,38,10,gun);ring(origin.x,origin.y,10,36,a);
    for(const d of [-1,1]){
      bar(...cradle(d*16,-22,31),...cradle(d*16,68,31),10,12,gun);
      bar(...cradle(d*16,-21,38),...cradle(d*16,69,38),6,2,silver);
      bar(...cradle(d*11,-21,35),...cradle(d*11,69,35),2,2,a,'light');
      for(let i=0;i<8;i++){
        const pt=cradle(d*17,-16+i*11,40);
        disc(...pt,4,3,i<8*power?white:brass,'light','stud');
        if(i<8*power)glow(...pt,24,a);
      }
    }
    for(let i=1;i<49;i++){
      const f=i/49;
      if(f<u)continue;
      disc(...point(f),3+f*4,3,flight.precise?white:ice,'light','stud');
      if(i%4===0)glow(...point(f),21+f*25,a);
    }
    if(!aiming){
      for(const ring of slipstream){
        if(ring.time<u-.045)continue;
        const [rx,ry,rz]=point(ring.time),center=rx+ringOffset(flight,ring);
        const tint=ring.time<u?ice:'#ffae30';
        for(let i=0;i<24;i++){
          const v=i*TAU/24,w=v+TAU*.036;
          bar(center+Math.cos(v)*51,ry,rz+Math.sin(v)*51,center+Math.cos(w)*51,ry,rz+Math.sin(w)*51,5,5,i%6?tint:white,'light');
          if(i%6===0)glow(center+Math.cos(v)*51,ry,rz+Math.sin(v)*51,58,tint);
        }
      }
    }
    if((flight.shield||(aiming&&lane))&&(u<.96||flight.bounced)){
      const [bx,by,bz]=point(.84);
      const crack=flight.breached?(u-.84)*8:0;
      // A hex laminate splits outward from the actual point of impact.
      for(let row=-4;row<=4;row++)for(let col=-4;col<=4;col++){
        const lx=col*30+(row%2)*15,lz=26*row;
        if(lx*lx+lz*lz>126**2)continue;
        const phase=col*1.713+row*5.784,shard=crack*(1.65+.68*Math.sin(phase));
        const fx=bx+lx*(1+shard)+shard*41*Math.cos(phase),fy=by+shard*137*Math.cos(phase);
        const fz=bz+lz*(1+shard)+shard*42*Math.sin(phase);
        moving.facet(fx,fy,fz,16.1,shard*Math.cos(phase)*3,shard*1.84,
          flight.bounced?'#ff4343':crack?'#ceffff':Math.sin(phase)>.54?'#73eaff':'#267dea','glass');
        if(crack&&row%2===0)bar(fx,fy,fz,fx+5,fy+15,fz+4,2,3,ice,'light');
      }
      for(let n=0;n<28;n++){
        const v=n*TAU/28,tint=n%4===0?white:flight.bounced?hot:'#45dbf6';
        const r=137+crack*(160+n%3*86);
        const pt=(radius,angle)=>[bx+radius*Math.cos(angle),by+crack*100*Math.sin(n*8),bz+radius*Math.sin(angle)];
        bar(...pt(r,v),...pt(r,v+.22),12,10,gun);
        bar(...pt(r-6,v),...pt(r-6,v+.22),6,4,tint,'light');
        bar(...pt(r-8,v),...pt(r-16-n%3*5,v+.045+crack),2,2,tint,'light');

        if(crack)bar(...pt(r-100,v),...pt(r-82,v+crack*.2),12,7,silver);
      }

    }
    if(!aiming&&motion)for(let j=1;j<=16;j++){
      const f=Math.max(0,u-j*.003);
      const pos=point(f),next=point(Math.min(u,f+.0031));
      pos[0]+=x-cx0;next[0]+=x-cx0;
      bar(...pos,...next,3,2,a,'light');
      glow(...pos,67-j*3,'#208ac1');
    }
    ball.position.set(x,z,y);ball.scale.setScalar(9+arch*8);
    glow(x,y,z-2,49+power*27,'#21a7ee');
    if(!aiming){
      const title=flight.bounced?'SHIELD HELD  ·  CHARGE TO GOLD':flight.breached?'SHIELD BREACHED':flight.flash&&u-flight.flash<.09?'RING  '+flight.rings+' / 3':destination(s.fleet,lane).name.toUpperCase();
      word(hud,title,width/2,width<680?69:50,width<680?11:14,white,2);
      if(u<.75)word(hud,'←  STEER THROUGH THE RINGS  →',width/2,height-37,12,'#ffdc83',1);
    }
  }
  function draw(s,mode,view,motion,aim){
    frames++;renderer.info.reset();fit(view,s,motion);
    if(s.refit){
      hud.clearRect(0,0,width,height);
      bench??=createBench(T,batching,geos,mats,dust,makeTexture);
      bench.draw(s.refit,width,height,expose);return;
    }
    if(s.station){
      hud.clearRect(0,0,width,height);
      portArt??=createPortArt(T,batching,geos,mats,dust,makeTexture);
      portArt.draw(s.station,width,height,expose);
      return;
    }
    if(s.debrief){
      hud.clearRect(0,0,width,height);
      insignia??=createInsignia(T,batching,geos,mats,dust,makeTexture,chrome);
      insignia.draw(s.debrief,width,height,expose);return;
    }
    if(s.locker){
      hud.clearRect(0,0,width,height);
      kit.draw(s.locker,width,height,expose,hud);
      return;
    }
    if(s.deck){
      hangar??=createHangar(T,batching,geos,mats,expose,kit,repaint);
      hud.clearRect(0,0,width,height);
      hangar.draw(renderer,hud,s.deck,width,height,motion);
      return;
    }
    const ship=shipFor(s.fleet),key=ship?.id||mode;
    if(key!==previous){
      previous=key;[a,p]=palettes[key];
      starChart(background,dust,key);scene.background.needsUpdate=true;
      rim.color.set(({nightglass:'#b69aff',copperwake:'#ff9162',solace:'#83ffdc',kestrel:'#ffb864'})[key]??'#78edff');
      hull.geometry.dispose();hull.visible=mode!=='classic';
      inlay.visible=isLong(s);
      if(inlay.visible){engrave(etch,a,p,key);inlay.material.map.needsUpdate=true;}
      if(hull.visible){
        hull.geometry=armour(ship);
        dryDock(art,ship,a,p);
      }else printDeck(art,ship,mode,a,p);
      map.needsUpdate=true;fixtures(fixed,ship,a,p,!hull.visible);
      renderer.shadowMap.needsUpdate=true;
    }
    hud.clearRect(0,0,width,height);
    const t=motion?s.t:0,b=s.ball,g=s.siege;
    arrival.visible=!!s.fleet?.flight;
    for(const dock of tendersInView)if(dock)dock.group.visible=false;
    if(s.fleet?.departure&&!arrival.visible){
      prepareDestination(destination(s.fleet));
      if(!s.fleet.visit){sideDock(routeId(s.fleet,0));sideDock(routeId(s.fleet,1));}
    }
    ball.visible=s.phase!=='over';
    for(const [i,mesh] of echoes.entries()){
      const echo=s.echoes[i];mesh.visible=!!echo&&!arrival.visible;
      if(!mesh.visible)continue;
      mesh.position.set(echo.x,9,echo.y);mesh.scale.setScalar(9);
      moving.shade(echo.x,echo.y,28);moving.glow(echo.x,echo.y,6,39,'#ff9b32');
    }
    if(s.slowed&&!arrival.visible){
      moving.ring(b.x,b.y,18+(s.orbit?.lift||0),18,ice);
      word(hud,'FOCUS  '+Math.ceil(s.focus*100)+'%',width/2,height-25,12,ice);
    }
    if(arrival.visible){
      transit(s,t,motion);moving.end();expose(scene,camera);return;
    }
    const {bar,piece,disc,ring,glow,shade}=moving;
    if(hull.visible)wake(moving,ship,a,t);
    if(!s.inShooter){
      const [x,y,xx,yy]=launchGateSegment;
      bar(x,y,7,xx,yy,7,3,7,brass);bar(x,y,11,xx,yy,11,2,2,white,'light');
    }
    railChips(s,moving,t);
    for(const [side,wire] of orbitWires.entries()){
      const lit=s.orbitMask&(1<<side),color=lit?'#ffba3e':side?p:a;
      for(let n=0;n<3;n++){
        const point=wire[Math.floor((t*23+n*13)%40)];
        glow(point.x,point.y,point.lift+6,25,color);
      }
      ring(wire[0].x,404,2,13,color);
      if(lit)glow(wire[0].x,404,4,60,color);
      const [x,y,u,v]=slingSegments[side];
      if(s.slingCooldown[side]>.13)glow((x+u)/2,(y+v)/2,18,105,p);
    }
    for(const [i,cap] of (ship?.bumpers??bumpers).entries()){
      const {x,y,r}=cap,f=s.bumperFlash[i]/.22,color=i===2?a:p;
      const z=27+f*5;
      const radius=r*.44;
      disc(x,y,z,radius,5,f>.4?white:color,'light');
      disc(x,y,z+3,radius*.72,2,ink);
      for(let j=0;j<3;j++){
        const q=TAU*j/3+t*(i===2?1:-1);
        piece('box',x+Math.cos(q)*4,y+Math.sin(q)*4,z+5,6,2,2,white,'light',q+.7);
      }
      glow(x,y,z+6,28+f*120,color);
      if(f>0)ring(x,y,z+4,r+15*(1-f),white);
    }
    for(const [i,target] of (ship?.rollovers??rollovers).entries()){
      if(s.lights[i]||s.targetFlash[i]>.42){
        ring(target.x,target.y,4,16,white);glow(target.x,target.y,6,74,'#ffb03c');
      }
    }
    if(isLong(s)){
      liveSpine(moving,s,a,p,t,label);
      lightOutriggers(moving,key,t,s,label,false);
    }
    for(const flipper of isLong(s)?longFlippers:flippers){
      const {x,y,side}=flipper,q=flipperAngle(flipper,s[side]);
      const dx=Math.cos(q),dy=Math.sin(q),ex=x+dx*flipperLength,ey=y+dy*flipperLength;
      const lit=s.t<s.tiltUntil?gun:s[side]>.1?white:p;
      bar(x,y,6,ex,ey,6,15,12,lit,'light');
      bar(x,y,13,ex,ey,13,11,3,silver);
      bar(x+dx*12,y+dy*12,15,ex,ey,15,6,2,gun);
      bar(x+dx*21,y+dy*21,17,ex-dx*4,ey-dy*4,17,2,1,lit,'light');
      disc(x,y,10,11,19,brass);disc(x,y,20,7,2,ink);ring(x,y,21,6,a);
      disc(ex,ey,7,7,13,lit,'light');disc(ex,ey,15,5,2,silver);
      shade(x,y,40);shade(ex,ey,29);
      if(s[side]>.1)glow(ex,ey,16,43,p);
    }
    const power=s.t<s.overdriveUntil;
    for(let n=0;n<8;n++){
      const color=power?(n<(s.overdriveUntil-s.t)*.8?p:gun):n<s.chargeHits?'#ffba65':gun;
      piece('box',181+n*12,491,2,9,2,4,color,'light');
    }
    label(s.multiplier+'×',223,468,3,30,white);
    label(power?'OVERDRIVE':'CHARGE',223,483,4,9,power?p:a);
    if(s.t<s.tiltUntil)label('TILT',223,525,10,17,p);
    else if(s.t<s.saveUntil)label('BALL SAVE',223,524,8,10,a);
    if(s.phase==='ready'){
      piece('box',435,621+s.charge*23,11,20,9,6,brass);
      bar(398,622,6,398,540,6,6,2,gun);
      bar(398,571,7,398,553,7,6,2,'#ffb441','light');
      bar(398,622,9,398,622-82*s.charge,9,3,2,a,'light');
      glow(435,625,10,48,a);
    }
    if(g){
      combat(s,ship,aim,t,motion);coils(moving,s,t);
      chambers(hud,s,width,height,motion);
      if(!s.school)stuntPanel(hud,s,width,height,motion);
      revealBall(hud,s,project);
      if(!s.school)trackScore(hud,s,width,height);
      commandPanel(hud,s,width,height);
    }
    if(hull.visible){
      for(const side of [-1,1]){
        const x=223+side*99;
        glow(x,571,1,108,'#bc3210');
        glow(x,571,17,53,'#a82913');
      }
    }
    const lift=s.orbit?.lift||s.lift||0;
    ground.constant=-(9+lift);
    ball.position.set(b.x,9+lift,b.y);ball.scale.setScalar(9);
    if(ball.visible){
      shade(b.x,b.y,28+lift*.48);
      glow(b.x,b.y,lift+1,54,power?p:'#248f95');
      if(g)gimbal(moving,s,aim,lift,motion);
      else if(motion)s.trail.forEach((pt,i)=>glow(pt.x,pt.y,8+(pt.lift||0),4+i*2,power?p:'#2875bd'));
    }
    if(motion)for(const f of s.flashes){
      const age=s.t-f.t;
      if(age>.53)continue;
      if(age<.26){
        glow(f.x,f.y,39,(1-age/.26)*89,age<.08?white:'#ff8628');
        for(let n=0;n<4;n++){
          const q=f.t+n*TAU/4;
          glow(f.x+Math.cos(q)*age*100,f.y+Math.sin(q)*age*100,33,38*(1-age/.26),'#ff4d15');
        }
      }
      if(age<.32)for(let i=0;i<8;i++){
        const q=TAU*i/8+f.t,dx=Math.cos(q),dy=Math.sin(q),h=age*(180+i%3*60);
        bar(f.x+dx*h,f.y+dy*h,30,f.x+dx*(h+9),f.y+dy*(h+9),33,1.8,1.8,i%2?a:white,'light');
      }
      hud.globalAlpha=1-age/.53;
      label('+'+f.points,f.x,f.y-age*54,39,13,white);hud.globalAlpha=1;
    }
    if(s.bridge)hud.clearRect(0,0,width,height);
    else if(g)compass(hud,s,aim,motion,project,width,height);
    if(s.school)sightRing(hud,s,width,height,project);
    moving.end();expose(scene,camera);
  }

  function combat(s,ship,aim,t,motion){
    const g=s.siege,{bar,ring,disc,glow,shade,piece}=moving;
    const {x,y}=ship?.relay??{x:232,y:387};
    if(!wells(moving,s,t)){
      disc(x,y,1.5,23,3,gun,'metal','stud');ring(x,y,4,19,a);
      disc(x,y,4,14,3,ink);ring(x,y,6,11,white);
      disc(x,y,6,7,4,a,'light','stud');glow(x,y,10,66,'#32a1bc');
      for(let j=0;j<3;j++){
        const q=t*2+j*TAU/3;
        disc(x+Math.cos(q)*10,y+Math.sin(q)*10,6,3,2,a,'light','stud');
      }
    }
    if(s.fleet?.departure){
      const gate=ship.gate;
      ring(gate.x,gate.y,15,25,a);ring(gate.x,gate.y,19,19+3*Math.sin(t*4),white);
      glow(gate.x,gate.y,4,85,a);label('HOLD FIRE',gate.x,gate.y+43,14,12,white);
      if(s.lift>0){
        const {x,y}=s.ball;
        bar(x,y,9+s.lift,gate.x,gate.y,27,1.8,1.8,a,'light');
        ring(x,y,s.lift,16,a);glow(x,y,s.lift+5,78,'#378fed');
      }
    }
    if(g.aid){
      const f=g.aid.until-g.elapsed;
      bar(-86,86,55,x,y,24,3*f,3,ice,'light');glow(x,y,36,110*f,'#53ffaa');
      ring(x,y,23,21+45*(1-f),ice);label(g.aid.aster?'ASTER  +':'SOLACE  +',x,y+54,32,13,ice);
    }
    if(g.elapsed-g.salvo<1){
      for(let j=0;j<3;j++)fighter(moving,491+36*j,96+j*58+115*(g.elapsed-g.salvo),63,19,'gunner','#ffca75',Math.PI*.63);
      label('KESTREL',395,230,80,13,'#ffca75');
    }
    if(g.deflector)ring(s.ball.x,s.ball.y,19,16,ice);
    if(g.flashUntil>s.t)glow(s.ball.x,s.ball.y,22,63,ice);
    if(ship?.beacons&&s.fleet.visit&&!s.fleet.visit.complete)ship.beacons.forEach(({x:bx,y:by},n)=>{
      const lit=n===s.fleet.visit.hits,done=n<s.fleet.visit.hits;
      const color=lit?white:done?ice:'#987cde',r=lit?29:19;
      ring(bx,by,12,r,color);ring(bx,by,9,r+5,color);
      if(lit)glow(bx,by,14,78,'#ba82ff');
      for(let i=0;i<4;i++){
        const q=t*1.42+i*TAU/4,u=Math.cos(q),v=Math.sin(q);
        bar(bx+r*u,by+r*v,14,bx+(r+7)*u,by+(r+7)*v,14,3,2,color,'light');
      }
      label(done?'✓':String(n+1),bx,by+3,22,16,color);
    });
    if(g.ember&&g.stage==='combat')fighter(moving,g.ember.x,g.ember.y,43,14,'gunner','#ff7655',Math.PI);
    if(g.escort)fighter(moving,g.escort.x,g.escort.y,31,11,'scout','#6aff82',Math.PI);
    if(aim&&s.phase==='playing'){
      const sight=9+(s.orbit?.lift||s.lift||0);
      ring(aim.x,aim.y,sight,11,white);
      const dx=aim.x-s.ball.x,dy=aim.y-s.ball.y,count=Math.min(80,Math.floor(Math.hypot(dx,dy)/14));
      for(let n=1;n<count;n++)disc(s.ball.x+dx*n/count,s.ball.y+dy*n/count,sight,1.5,1,a,'light','stud');

    }
    commandWreck(moving,s,motion);
    for(const e of g.enemies){
      if(e.parts){commandShip(moving,e,g,t,motion);continue;}
      const main=e.stagger>0?white:e.type==='carrier'?'#ffa44b':e.type==='gunner'?'#dc77ff':'#ff3861';
      shade(e.x,e.y,e.radius*3.1);
      if(e.tower){
        disc(e.x,e.y,11,23,18,gun,'metal','stud');ring(e.x,e.y,19,22,a);
        disc(e.x,e.y,26,16,18,'#943832','metal','stud');ring(e.x,e.y,34,15,white);
        for(let j=0;j<10;j++){
          const q=t*1.7+j*TAU/10,dx=Math.cos(q),dy=Math.sin(q);
          bar(e.x+dx*6,e.y+dy*6,36,e.x+dx*15-dy*5,e.y+dy*15+dx*5,40,4,3,j%2?brass:a);
          if(j<e.hp)disc(e.x+dx*19,e.y+dy*19,28,2.5,8,white,'light','stud');
        }
        glow(e.x,e.y,40,52,'#ff4c12');continue;
      }
      if(e.clamp){
        for(const d of [-1,1]){
          bar(e.x+d*16,e.y-13,29,e.x+d*16,e.y+13,29,6,7,brass);
          bar(e.x+d*16,e.y-13,33,e.x+d*16,e.y+13,33,3,2,main,'light');
        }
        ring(e.x,e.y,27,22,main);
      }
      if(e.type==='carrier'){
        for(let j=0;j<6;j++){
          const q=t*1.5+j*TAU/6,u=e.x+Math.cos(q)*41,v=e.y+Math.sin(q)*41;
          disc(u,v,33,6,11,gun,'metal','stud');disc(u,v,40,4,3,main,'light','stud');
          glow(u,v,45,28,main);
        }
      }
      fighter(moving,e.x,e.y,36+Math.sin(t*4+e.id)*2,e.radius,e.type,main,Math.atan2(e.x-x,y-e.y));
      glow(e.x,e.y,2,e.radius*4,'#b22d14');
      const width=e.radius*1.8;
      bar(e.x-width/2,e.y-e.radius-3,51,e.x+width/2,e.y-e.radius-3,51,3,1,ink);
      bar(e.x-width/2,e.y-e.radius-3,52,e.x+width*(e.hp/e.maxHp-.5),e.y-e.radius-3,52,2,1,main,'light');
    }
    const boss=g.enemies.find(e=>e.type==='carrier'&&!e.parts);
    if(boss){
      const w=Math.min(width*.36,228),x=width-w-18,y=height-31;
      hud.fillStyle='#030b1de0';hud.fillRect(x-6,y-6,w+12,34);
      hud.fillStyle='#140c26';hud.fillRect(x,y,w,5);
      hud.fillStyle='#ff7356';hud.fillRect(x,y,w*boss.hp/boss.maxHp,5);
      word(hud,boss.hp/boss.maxHp<.45?'CARRIER   /   OVERLOAD':'CARRIER',x+w/2,y+20,width>720?11:8,white,1);
    }
    for(const w of g.warnings){
      const {x,y,angle}=w;
      for(let j=0;j<(w.origin?18:9);j++){
        const l=15+j*15,dx=Math.cos(angle),dy=Math.sin(angle);
        bar(x+dx*l,y+dy*l,24,x+dx*(l+7),y+dy*(l+7),24,1.6,2,w.tint||hot,'light');
      }
    }
    for(const bolt of g.bolts){
      const c=bolt.hostile?bolt.color||'#ff3d55':bolt.color||a;
      if(bolt.command){
        const theta=Math.atan2(bolt.vy,bolt.vx)-Math.PI*.5;
        piece('shard',bolt.x,bolt.y,28,8,8,24,c,'light',theta+Math.PI);
        piece('shard',bolt.x,bolt.y,31,4,4,17,white,'light',theta+Math.PI);
        ring(bolt.x,bolt.y,28,7,c,'glass');
        glow(bolt.x,bolt.y,28,49,c);
        continue;
      }
      const scale=14/Math.hypot(bolt.vx,bolt.vy);
      bar(bolt.x,bolt.y,21,bolt.x-bolt.vx*scale,bolt.y-bolt.vy*scale,20,3,3,c,'light');
      disc(bolt.x,bolt.y,23,3,2,white,'light','stud');glow(bolt.x,bolt.y,24,39,c);
    }
    for(const arc of g.arcs)bar(arc.x,arc.y,46,arc.toX,arc.toY,46,3,2,ice,'light');
    if(g.novaAt!==null&&s.t-g.novaAt<.43){
      const {x,y}=g.novaOrigin;
      ring(x,y,37,(s.t-g.novaAt)*460,white);ring(x,y,22,(s.t-g.novaAt)*401,a);
    }
  }
  const lost=e=>{e.preventDefault();onLost();};
  canvas.addEventListener('webglcontextlost',lost);
  canvas.addEventListener('webglcontextrestored',onRestored);
  return {draw,aimPoint,kit,lights,supportsOptics,get cinematic(){return cinema;},visible(show){canvas.hidden=hud.canvas.hidden=!show;},
    stats(){return {...renderer.info.render,frame:frames,cinema,danger:hangar?.danger};},
    destroy(){
      canvas.removeEventListener('webglcontextlost',lost);
      canvas.removeEventListener('webglcontextrestored',onRestored);
      bench?.destroy();portArt?.destroy();insignia?.destroy();hangar?.destroy();kit.destroy();optics?.destroy();
      for(const dock of tendersInView)dock?.dispose();
      receivingInlay.material.map.dispose();receivingInlay.material.dispose();
      fixed.destroy();moving.destroy();landing.destroy();receivingHull.geometry.dispose();landingSkin.map.dispose();landingSkin.dispose();
      for(const g of Object.values(geos))g.dispose();
      light.shadow.dispose();
      for(const e of echoes)e.material.dispose();
      for(const m of [...Object.values(mats),chrome,plate.material,inlay.material]){m.map?.dispose();m.dispose();}
      hull.material.dispose();hull.geometry.dispose();scene.background.dispose();renderer.dispose();renderer.forceContextLoss();
      hud.canvas.remove();canvas.remove();
    }};
}

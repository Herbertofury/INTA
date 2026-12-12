import {gameSaves} from './pinball-saves.mjs';
import {readMedals} from './pinball-duel.mjs';
import {pilotSurfaces} from './pinball-iona.mjs';
import {uniformNames} from './pinball-tailor.mjs';
import {makePilot} from './pinball-pilot.mjs';

const key='inta.arcade.flight-suit.v1';
function loadLook(medals){
  try{
    const saved=JSON.parse(gameSaves.getItem(key));
    if(Number.isInteger(saved?.scheme)&&uniformNames[saved.scheme]&&(saved.scheme!==3||medals))return {scheme:saved.scheme,closed:saved.closed===true};
  }catch{}
  return {scheme:0,closed:false};
}
function stage(T){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.01,24);
  const sun=(p,c,i)=>{const light=new T.DirectionalLight(c,i);light.position.set(...p);scene.add(light);};
  sun([-4,4,-6],0xffedd4,1.84);sun([4,1,-1],0xa8cbff,1.14);
  sun([-1,2,4],0xffb78e,2.5);sun([3,2,4],0x39eaff,2.65);
  scene.add(new T.HemisphereLight(0xfff5e1,0xc9948b,1.1));
  const bg=document.createElement('canvas');bg.width=1400;bg.height=980;
  const ctx=bg.getContext('2d'),glow=ctx.createRadialGradient(700,350,12,700,405,759);
  glow.addColorStop(0,'#235065');glow.addColorStop(.52,'#0b2436');glow.addColorStop(1,'#040d19');
  ctx.fillStyle=glow;ctx.fillRect(0,0,bg.width,bg.height);
  for(let i=0;i<80;i++){
    ctx.fillStyle=i%8?'#80f5ff08':'#8cd7df10';ctx.fillRect(0,15*i,1400,1);
    ctx.fillRect(i*18,0,1,980);
  }
  for(let j=0;j<3;j++){
    ctx.fillStyle='#00e4ff0a';ctx.beginPath();ctx.moveTo(350+j*70,0);
    ctx.lineTo(410+j*70,0);ctx.lineTo(970+j*70,980);ctx.lineTo(789+j*70,980);ctx.fill();
  }
  const tex=new T.CanvasTexture(bg);tex.colorSpace='srgb';scene.background=tex;
  const plinth=new T.Mesh(new T.CylinderGeometry(.527,.59,.14,80),new T.MeshStandardMaterial({color:'#183040',metalness:.46,roughness:.51}));
  plinth.position.y=-.077;scene.add(plinth);
  const band=new T.Mesh(new T.TorusGeometry(.511,.006,6,80),new T.MeshBasicMaterial({color:'#74f7eb'}));
  band.position.y=-.005;band.rotation.x=Math.PI/2;scene.add(band);
  return {scene,camera,destroy(){
    for(const m of [plinth,band]){m.geometry.dispose();m.material.dispose();}tex.dispose();
  }};
}
export function crewKit(T,refresh){
  let medals=readMedals(gameSaves);
  const controller=new AbortController(),look=loadLook(medals);
  let pending=false,error=false,surfaces=null,model,booth,revision=0;
  function invalidate(){model?.destroy();model=null;revision++;}
  function prepare(){
    if(pending||surfaces||error)return;
    pending=true;
    pilotSurfaces(controller.signal).then(data=>{
      if(controller.signal.aborted)return;
      surfaces=data;invalidate();refresh();
    }).catch(err=>{
      if(controller.signal.aborted)return;
      error=true;console.warn('Flight helmet sealed while the pilot mesh is unavailable.',err);
      refresh();
    }).finally(()=>{pending=false;});
  }
  function attach(scene){
    prepare();
    if(!model)model=makePilot(T,scene,surfaces,look.scheme,look.closed||!surfaces,medals);
    if(model.root.parent!==scene)scene.add(model.root);
    return model;
  }
  function change(scheme,closed){
    if(!Number.isInteger(scheme)||!uniformNames[scheme]||scheme===3&&!medals)return;
    if(scheme===look.scheme&&closed===look.closed)return;
    Object.assign(look,{scheme,closed:!!closed});
    gameSaves.setItem(key,JSON.stringify(look));
    invalidate();
  }
  const still={x:0,y:0,z:0,vx:0,vz:0,step:0,dash:0,yaw:0,heat:0,zoom:0,pitch:0,grounded:true,weapon:'pulse',landAt:-10,t:0};
  function draw(state,w,h,expose,hud){
    booth??=stage(T);
    const {scene,camera}=booth;
    const pilot=attach(scene);
    pilot.pose(still,0,false,true);
    const r=state.angle,close=state.close,ratio=w/h;
    const controls=h<395?77:100;
    const extent=(close?.85:1.96)*h/Math.max(150,h-controls);
    const depth=extent*.5/Math.tan(camera.fov*Math.PI/360);
    const centre=close?1.426:.878;
    const high=centre-controls/h*extent*.47;
    camera.position.set(Math.sin(r)*depth,high+depth*.078,-Math.cos(r)*depth);
    camera.aspect=ratio;camera.updateProjectionMatrix();camera.lookAt(0,high,0);
    expose(scene,camera,true);
    const x=w*.5,y=h*.395;
    hud.save();hud.translate(x,y);
    hud.strokeStyle='#9ec4cc66';hud.lineWidth=1.5;
    const inner=Math.min(w*.426,(h-controls)*.44);
    for(let j=0;j<72;j++){
      const q=Math.PI*j/36;
      if(Math.abs(Math.cos(q))<.63)continue;
      const u=Math.cos(q),v=Math.sin(q),len=j%3?3:11;
      hud.beginPath();hud.moveTo(inner*u,inner*v);hud.lineTo((inner+len)*u,(inner+len)*v);hud.stroke();
    }
    hud.restore();
  }
  function upgrade(mask){
    if(medals===mask)return;
    medals=mask;
    if(look.scheme===3)invalidate();
  }
  return {look,change,draw,prepare,attach,upgrade,get finishes(){return medals?uniformNames:uniformNames.slice(0,3);},get revision(){return revision;},get data(){return surfaces;},
    get status(){return error?'sealed':surfaces?'ready':'loading';},
    destroy(){controller.abort();invalidate();booth?.destroy();surfaces=null;}};
}

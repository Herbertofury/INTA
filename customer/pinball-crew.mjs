import {tailor} from './pinball-tailor.mjs';
import {arm} from './pinball-suit.mjs';
import {grip} from './pinball-grip.mjs';
import {attachment,skins} from './pinball-gauntlet.mjs';
import {tools,frames} from './pinball-boarding.mjs';

const tau=2*Math.PI,onyx='#0c1525',iron='#293c51',silver='#a7bec4',pearl='#faf1d6',rust='#e46b22',teal='#7ffff6';

// An octagonal chamfer around the plate edges gives equipment a continuous
// specular highlight at grazing angles. The base meshes remain shared.
export function rounded(T){
  const g=new T.BoxGeometry(1,1,1,6,6,6),v=g.attributes.position,n=g.attributes.normal;
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),y=v.getY(i),z=v.getZ(i);
    const core=t=>Math.max(-.404,Math.min(.404,t));
    const dx=x-core(x),dy=y-core(y),dz=z-core(z),length=Math.hypot(dx,dy,dz);
    v.setXYZ(i,core(x)+.096*dx/length,core(y)+.096*dy/length,core(z)+.096*dz/length);
    n.setXYZ(i,dx/length,dy/length,dz/length);
  }
  return g;
}
// A wrist-mounted field coil. Draw in its own depth pass to prevent the
// foreground from clipping when the player is pressed against a wall.
export function makeSleeve(T,batching,geos,mats,kit){
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(66,1,.015,6);
  const group=new T.Group();scene.add(group);
  const gloves=new T.Group();
  const left=new T.Group(),right=new T.Group();gloves.add(left,right);
  gloves.scale.setScalar(.001);scene.add(gloves);
  let gear,version=-1;
  const hands=[];
  function dress(){
    if(version===kit.revision)return;
    gear?.dispose();left.clear();right.clear();hands.length=0;
    gear=tailor(T,kit.look.scheme);version=kit.revision;
    for(const a of [-1,1]){
      const node=a<0?left:right;
      const {shoulder,elbow}=arm(gear,node,a);
      node.add(elbow);node.remove(shoulder);
      elbow.position.set(0,231,0);
      hands.push(grip(T,gear,elbow,a,kit.data));
    }
  }
  function arms(d,t,walking,aspect,swing,steady){
    dress();
    for(const hand of hands)hand.curl(d.execution);
    const f=d.execution?.progress||0,rip=Math.sin(f*Math.PI),wave=Math.max(0,1-(d.t-d.pulse)*1.95);
    const clash=wave?Math.sin(Math.PI*Math.sqrt(wave)):0;
    const thrust=clash*.81+rip+(d.dash>.81?.28:0);
    const heave=walking*(1-steady);
    const v=Math.min(1,1.09*aspect);
    gloves.scale.setScalar(.001*v);
    left.position.set(-238+67*thrust+9*swing-58*rip,-446+217*thrust+101*heave+52*swing-90*steady,-493-58*clash-39*heave+58*swing);
    left.rotation.set(1.67+.22*heave+.09*swing+.25*thrust,.72-.21*thrust,-.49-.41*thrust,'YXZ');
    right.position.set(258-147*rip,-378+219*rip,-439-94*rip);
    right.rotation.set(1.48+.39*rip,-.38-.18*rip,.174+.57*rip,'YXZ');
    if(f>0){
      const pull=Math.max(0,Math.min(1,(f-.29)*3.4));
      const span=.5-.33*Math.cos(pull*Math.PI);
      const route=d.execution.route,wind=route==='reversal'?rip:0;
      const press=route==='meltdown'?rip:0;
      const stroke=route==='feather'?rip*d.execution.hand:0;
      for(const [node,a] of [[left,-1],[right,1]]){
        const q=3.7*f;
        const h=wind*137*Math.cos(q)+stroke*(166-294*span);
        node.position.set(a*(224+104*span-190*press+127*wind*Math.sin(q)),
          -412+302*rip-115*span+a*h+press*34,-482-210*rip+182*span-103*press-a*stroke*121);
        node.rotation.set(1.6+.23*rip+wind*.24,.22*a+stroke*.21,-a*(.11+.23*rip+.65*press)+.7*wind,'YXZ');
      }
    }
    right.visible=f>0;
    if(rip){group.position.y-=.7*Math.min(1,rip*1.86);group.rotation.x-=.42*rip;}
  }
  const b=batching(group,geos,mats,false,true);
  const key=new T.DirectionalLight(0xffeedc,2.33),edge=new T.DirectionalLight(0x79dfff,1.82);
  key.position.set(-1,2,.45);edge.position.set(1,1,-2);
  scene.add(key,edge,new T.HemisphereLight(0xe3f3ff,0xc7956d,1.19));
  const shell=(...a)=>b.piece('shell',...a);
  const axial=(x,z,h,r,len,color,material='metal',shape='stud')=>
    b.pose(shape,x,z,h,r,len,r,color,material,Math.PI/2);
  const hoop=(x,z,h,r,color,finish='light')=>b.pose('ring',x,z,h,r,r,r,color,finish,Math.PI/2);
  return {
    prepare(camera,aspect,d,t,motion){
      const fire=motion?d.heat:0,walking=Math.min(1,Math.hypot(d.vx,d.vz)*.125);
      const swing=motion?Math.sin(d.step*1.48)*walking:0;
      const zoom=Math.min(1,aspect*1.13);
      const steady=d.zoom,land=motion?Math.max(0,d.landAt+.183-d.t):0;
      group.position.set((.358-.136*steady)*zoom+swing*.014,-.295+.024*steady-.025*fire-.011*Math.abs(swing)-.185*land-(motion?.007*Math.sin(t*2.7):0),-.293+.048*fire+.034*steady);
      group.rotation.set(.145-.032*steady+.084*fire,(.159-.079*steady)*zoom,-.127*(1-steady)+swing*.067+(motion&&d.dash>.81?.28:0));
      group.scale.setScalar(.715*zoom);
      arms(d,t,walking,aspect,swing,steady);
      cam.aspect=aspect;cam.updateProjectionMatrix();cam.updateMatrixWorld();
      if(d.execution)return hands.map(hand=>hand.anchor(camera,cam));
    },
    draw(renderer,d,t,motion){
      const fire=motion?d.heat:0;
      const {pose,bar}=b,col=tools[d.weapon].color;
      const skin=skins[d.weapon];
      const plates=['#fff4df','#c9ece7','#57587a','#99e4e5'][kit.look.scheme];
      // Gauntlet, fabric cuff and lapped forearm armour.
      pose('shell',.045,.014,-.108,.224,.198,.518,onyx,'metal',-.23,-.27,-.1);
      for(let i=0;i<6;i++){
        pose('stud',.014+i*.013,-.15+i*.035,-.064-i*.009,.117,.026,.104,i===2?rust:iron,'metal',1.27,-.3);
      }
      shell(-.027,-.222,-.086,.205,.21,.29,onyx);
      for(let i=0;i<4;i++){
        const z=-.333+i*.05;
        shell(-.127,z,-.065,.056,.091,.046,iron);
        shell(-.149,z,-.043,.028,.042,.037,i===3?rust:plates);
      }
      // Insulator vanes, ceramic shroud, capacitor ribs and coils.
      axial(0,-.36,.033,.114,.52,onyx,'metal','can');
      axial(0,-.17,.032,.134,.163,iron);
      axial(0,-.091,.033,.12,.015,onyx);
      hoop(0,-.077,.033,.089,skin,'metal');
      axial(0,-.08,.033,.068,.03,iron);
      axial(0,-.065,.033,.045,.012,col,'light');
      for(let i=0;i<6;i++){
        const phase=tau*i/6;
        axial(.08*Math.cos(phase),-.081,.033+.08*Math.sin(phase),.009,.018,silver);
      }
      shell(0,-.312,.162,.15,.07,.36,plates);
      shell(0,-.334,.199,.094,.017,.266,onyx);
      for(let i=0;i<10;i++){
        shell(0,-.233-i*.022,.209,.065,.006,.012,i<=d.charge*.095?col:iron,'light');
      }
      for(const a of [-1,1]){
        pose('shell',a*.119,-.34,.066,.071,.156,.39,skin,'metal',.069,0,a*-.16);
        pose('shell',a*.112,-.285,.115,.082,.083,.223,plates,'metal',.13,0,a*-.3);
        shell(a*.147,-.365,.052,.025,.056,.267,onyx);
        shell(a*.163,-.365,.052,.008,.017,.212,col,'light');
        for(let n=0;n<4;n++)pose('shell',a*.14,-.44+n*.028,.132,.054,.01,.012,iron,'metal',0,.36*a,a*-.3);
        bar(a*.093,-.164,.145,a*.104,-.096,.066,.017,.012,silver);
      }
      attachment(b,d,t,col,fire);
      b.end();
      edge.color.set(col);edge.intensity=1.35+fire*2;
      renderer.autoClear=false;
      try{renderer.clearDepth();renderer.render(scene,cam);}finally{renderer.autoClear=true;}
    },destroy(){gear?.dispose();b.destroy();}
  };
}

export function moth(b,e,d,t){
  const {bar,piece,pose}=b;
  const a=e.angle,c=Math.cos(a),s=Math.sin(a),r=e.r;
  const pt=(right,forward,lift)=>[e.x+(right*c+forward*s)*r,e.z+(forward*c-right*s)*r,e.h+lift*r];
  const beam=(from,to,w,h,col,mat)=>bar(...pt(...from),...pt(...to),w*r,h*r,col,mat);
  const plate=(x,z,h,w,H,l,col,mat,roll=0)=>pose('shell',...pt(x,z,h),w*r,H*r,l*r,col,mat,0,a,roll);
  const orb=(x,z,h,width,col,mat='metal')=>piece('sphere',...pt(x,z,h),width*r,width*r,width*r,col,mat);
  const {type}=e,major=type==='warden',skate=type==='skate',dart=type==='lancer';
  const charged=e.aim?1-Math.max(0,e.aim.end-d.t)/e.aim.duration:0;
  const hit=d.t-e.hurt<.105,light=hit?pearl:charged>.6?'#fff165':frames[type].tint;
  const armour=hit?'#ffcba4':major?'#a282d4':dart?'#e68d34':skate?'#da412b':'#f4e5ca';
  const roll=skate?Math.sin(t*3+e.i)*.16:0;
  const face=(h,z,dr,col,mat)=>pose('ring',...pt(0,z,h),dr*r,dr*r,dr*r,col,mat,Math.PI/2,a);
  orb(0,0,0,.54,onyx);
  plate(0,-.04,.29,.94,.42,.72,armour,'metal',roll);
  plate(0,0,-.26,.83,.32,.68,iron);
  orb(0,.38,.03,.33,iron);
  face(.03,.614,.239,light);
  orb(0,.626,.03,.165+charged*.068,light,'light');
  orb(0,.742,.039,.082,pearl,'light');
  face(.03,.6,.304,armour,'metal');
  for(const k of [-1,1]){
    const o=Math.sin(t*4+e.i)*.083;
    if(skate){
      beam([.23*k,0,.01],[.86*k,-.21,o],.23,.21,iron);
      plate(.8*k,-.15,o,.38,.25,1.24,armour,'metal',k*.27);
      plate(.81*k,-.16,o+.13,.16,.047,.92,light,'light');
      beam([k*.73,.11,o-.02],[k*.85,.58,o-.29],.176,.174,iron);
      orb(.85*k,.58,o-.29,.096,light,'light');
      beam([.47*k,-.18,.1],[.79*k,-.61,.75],.111,.111,silver);
    }else if(dart){
      beam([k*.22,0,.18],[k*.72,-.17,1.18],.193,.19,armour);
      beam([k*.42,-.08,.49],[k*.65,-.17,1.08],.059,.26,light,'light');
      beam([k*.37,.02,-.2],[k*.21,.63,-.88],.205,.18,onyx);
      beam([k*.21,.63,-.88],[k*.21,1.26,-.85],.14,.15,light,'light');
      plate(.62*k,.19,.03,.28,.42,.81,iron,'metal',k*-.35);
    }else{
      const spread=major?1.46:1.08;
      beam([k*.16,0,.1],[k*spread,-.31,.38+o],.223,.24,iron);
      for(let j=0;j<(major?4:3);j++){
        const x=(spread-j*.147)*k;
        const u=j*.29;
        plate(x,.09,.421+o-u,.235,.46,.76,armour,'metal',-k*.53);
        plate(x,.481,.421+o-u,.123,.288,.035,light,'light',-k*.53);
      }
      orb(.65*k,.143,-.39,.245,iron);
      orb(.65*k,.35,-.39,.14,light,'light');
    }
  }
  if(major){
    face(.23,-.37,1.44,'#ffbd4f','light');
    face(.23,-.39,1.55,onyx,'metal');
    for(let j=0;j<16;j++){
      const angle=t*.74+j*tau/16;
      plate(Math.sin(angle)*1.62,-.4,.23+Math.cos(angle)*1.62,.162,.37,.2,j%4?armour:light,j%4?'metal':'light',-angle);
    }
  }
  pose('plane',...pt(0,.79,.05),r*(1.4+charged*2.9),1,r*(1.4+charged*2.9),light,'bloom',Math.PI/2,a);
  if(e.aim){
    const {x,z,h}=e.aim;
    b.ring(x,z,h-.99,.41+1.46*(1-charged),light);
    if(dart||major)for(let i=0;i<14;i++){
      const end=j=>[e.x+(x-e.x)*j,e.z+(z-e.z)*j,e.h+(h-e.h)*j];
      bar(...end(i/14),...end((i+.52)/14),.026,.025,light,'light');
    }
  }
}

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
export function makeSleeve(T,batching,geos,mats){
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(66,1,.015,6);
  const group=new T.Group();scene.add(group);
  const b=batching(group,geos,mats,false,true);
  const key=new T.DirectionalLight(0xffeedc,2.33),edge=new T.DirectionalLight(0x79dfff,1.82);
  key.position.set(-1,2,.45);edge.position.set(1,1,-2);
  scene.add(key,edge,new T.HemisphereLight(0xe3f3ff,0xc7956d,1.19));
  const shell=(...a)=>b.piece('shell',...a);
  const axial=(x,z,h,r,len,color,material='metal',shape='stud')=>
    b.pose(shape,x,z,h,r,len,r,color,material,Math.PI/2);
  const hoop=(x,z,h,r,color,finish='light')=>b.pose('ring',x,z,h,r,r,r,color,finish,Math.PI/2);
  return {
    draw(renderer,aspect,d,t,motion){
      const fire=motion?d.heat:0,walking=Math.min(1,Math.hypot(d.vx,d.vz)*.125);
      const swing=motion?Math.sin(d.step*1.48)*walking:0;
      const zoom=Math.min(1,aspect*1.13);
      const steady=d.zoom,land=motion?Math.max(0,d.landAt+.183-d.t):0;
      group.position.set((.358-.136*steady)*zoom+swing*.014,-.295+.024*steady-.025*fire-.011*Math.abs(swing)-.185*land-(motion?.007*Math.sin(t*2.7):0),-.293+.048*fire+.034*steady);
      group.rotation.set(.145-.032*steady+.084*fire,(.159-.079*steady)*zoom,-.127*(1-steady)+swing*.067+(motion&&d.dash>.81?.28:0));
      group.scale.setScalar(.715*zoom);
      cam.aspect=aspect;cam.updateProjectionMatrix();
      const {pose,bar}=b,col=tools[d.weapon].color;
      const skin=skins[d.weapon];
      // Gauntlet, fabric cuff and lapped forearm armour.
      pose('shell',.045,.014,-.108,.224,.198,.518,onyx,'metal',-.23,-.27,-.1);
      for(let i=0;i<6;i++){
        pose('stud',.014+i*.013,-.15+i*.035,-.064-i*.009,.117,.026,.104,i===2?rust:iron,'metal',1.27,-.3);
      }
      shell(-.027,-.222,-.086,.205,.21,.29,onyx);
      for(let i=0;i<4;i++){
        const z=-.333+i*.05;
        shell(-.127,z,-.065,.056,.091,.046,iron);
        shell(-.149,z,-.043,.028,.042,.037,i===3?rust:pearl);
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
      shell(0,-.312,.162,.15,.07,.36,pearl);
      shell(0,-.334,.199,.094,.017,.266,onyx);
      for(let i=0;i<10;i++){
        shell(0,-.233-i*.022,.209,.065,.006,.012,i<=d.charge*.095?col:iron,'light');
      }
      for(const a of [-1,1]){
        pose('shell',a*.119,-.34,.066,.071,.156,.39,skin,'metal',.069,0,a*-.16);
        pose('shell',a*.112,-.285,.115,.082,.083,.223,pearl,'metal',.13,0,a*-.3);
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
    },destroy(){b.destroy();}
  };
}

export function diver(b,d,at,t,motion){
  const col=tools[d.weapon].color;
  const {bar,pose,ring,disc}=b;
  const plate=(x,z,h,w,v,r,tint,finish='metal')=>
    pose('shell',...at(x,z,h),w,v,r,tint,finish,0,-d.yaw);
  const step=motion?Math.min(1,Math.hypot(d.vx,d.vz)/6):0;
  const speed=step*Math.sin(d.step*1.71);
  const hip=d.grounded?.83+Math.abs(speed)*.037:.85;
  for(const side of [-1,1]){
    const lead=d.grounded?speed*side*.37:side*.18;
    const lift=d.grounded?Math.max(0,side*Math.cos(d.step*1.71))*.23*step:side>0?.24:.1;
    const knee=at(.169*side,.16+lead*.49,.45+lift),ankle=at(.184*side,lead,.15+lift);
    bar(...at(.14*side,0,hip),...knee,.231,.216,iron);
    bar(...knee,...ankle,.187,.198,pearl);
    plate(side*.17,.18+lead*.45,.435+lift,.198,.159,.179,rust);
    plate(.179*side,lead+.03,.132+lift,.21,.21,.36,onyx);
    plate(.179*side,lead-.143,.166+lift,.135,.047,.044,col,'light');
    const elbow=at(side*.362,-.053,hip+.17);
    bar(...at(side*.276,.04,hip+.49),...elbow,.183,.162,iron);
    bar(...elbow,...at(side*.19,.39,hip+.318),.146,.17,silver);
    plate(.326*side,.04,hip+.47,.223,.24,.252,pearl);
    plate(.399*side,.04,hip+.47,.099,.13,.26,rust);
  }
  plate(0,0,hip+.169,.501,.531,.38,iron);
  plate(0,0,hip+.38,.583,.351,.45,pearl);
  plate(0,-.205,hip+.31,.442,.491,.212,onyx);
  plate(0,-.32,hip+.3,.293,.366,.072,rust);
  plate(0,-.364,hip+.32,.218,.19,.036,iron);
  for(let k=0;k<4;k++)plate(0,-.383,hip+.264+k*.04,.157,.02,.016,col,'light');
  for(const side of [-1,1]){
    const x=.226*side;
    disc(...at(x,-.246,hip+.3),.082,.48,iron);
    disc(...at(x,-.246,hip+.3),.085,.29,pearl);
    ring(...at(x,-.246,hip+.21),.082,col);
    if(d.dash>.81||!d.grounded)bar(...at(x,-.246,hip+.1),...at(x,-.38,hip-.26),.052,.067,col,'light');
  }
  ring(...at(0,.046,hip+.559),.226,col);
  b.piece('sphere',...at(0,.03,hip+.785),.255,.255,.25,pearl);
  plate(0,.131,hip+.769,.521,.185,.353,onyx);
  for(const a of [-1,1]){
    plate(.243*a,0,hip+.781,.082,.161,.159,rust);
    plate(.17*a,-.164,hip+.761,.086,.088,.052,col,'light');
  }
  plate(.19,.423,hip+.46,.195,.193,.69,iron);
  plate(.19,.655,hip+.535,.115,.039,.348,col,'light');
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

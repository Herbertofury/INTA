import {surface} from './pinball-art.mjs';
import {starChart} from './pinball-hull.mjs';

// A pressed, winged pinball badge. Share the live ball's polished metal
// and the game's lighting pass. Each filled notch is a cleared wave.
const tau=Math.PI*2,ink='#0b1730',navy='#1c3955',pearl='#e8faff';
const palettes=[
  ['#aac4dd','#6293b7','#5df2ff'],
  ['#ffda80','#b36e28','#56fff4'],
  ['#e8f5ff','#829eba','#6acbff'],
  ['#ffb881','#a85938','#ff9556']
];
// Sweep chamfered sections along the flight feather. The same curved
// profile supplies both sides, with the winding set before uploading.
function feather(T,len,span,dir){
  const vertices=[];
  function quad(a,b,c,d){
    if(dir<0)vertices.push(...a,...c,...b,...a,...d,...c);
    else vertices.push(...a,...b,...c,...a,...c,...d);
  }
  const steps=20;
  let p;
  for(let i=0;i<=steps;i++){
    const u=i/steps,x=dir*u*len;
    const lead=-span*u*u*(1.24-.24*u);
    const tip=1-u**5;
    const tail=lead+(15+2*u)*tip+1.5;
    const bevel=Math.min(1.22,(tail-lead)*.26),r=2.95*(.4+.6*tip);
    const ring=[
      [x,-r,tail-bevel],[x,-r,lead+bevel],
      [x,-r+bevel,lead],[x,r-bevel,lead],
      [x,r,lead+bevel],[x,r,tail-bevel],
      [x,r-bevel,tail],[x,-r+bevel,tail]
    ];
    if(i)for(let j=0;j<8;j++){
      const k=(j+1)%8;
      quad(p[j],p[k],ring[k],ring[j]);
    }
    if(!i||i===steps){
      const row=i?ring:[...ring].reverse();
      for(let j=1;j<4;j++)quad(row[j-1],row[j],row[7-j],row[8-j]);
    }
    p=ring;
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.computeVertexNormals();return g;
}
function stamp(b,s){
  const {pose,disc,ring,bar,glow,piece}=b;
  const [metal,edge,neon]=palettes[s.place];
  for(const sign of [-1,1]){
    for(let j=0;j<3;j++){
      const mesh='feather'+j+(sign<0?'L':'');
      const x=sign*(56-6*j),y=5+j*17;
      piece(mesh,x,y,-7,1,1,1,edge);
      piece(mesh,x,y-3,0,1,1,1,metal);
      piece(mesh,x+sign*2,y-6,4,.83,.65,.55,j===0?pearl:edge);
    }
    for(let j=0;j<3;j++){
      const x=sign*(93-j*9);
      bar(x,3+j*16,5,x+sign*9,1+j*16,5,1.7,1.8,neon,'light');
    }
  }
  for(const [r,h,z,c] of [[85,13,2,navy],[81,14,7,edge],[78,6,14,metal],[74,5,17,ink],
    [68,3,19,edge],[65,4,20,navy],[60,3,21,ink]])disc(0,0,z,r,h,c);
  ring(0,0,15,79,metal,'metal');
  ring(0,0,22,62,metal,'metal');
  for(let i=0;i<60;i++){
    const a=i*tau/60,u=Math.cos(a),v=Math.sin(a);
    const d=i%5===0?6:2.8;
    bar(u*(70-d/2),v*(70-d/2),20,u*(70+d/2),v*(70+d/2),20,i%5?1.1:3,2,i%5?metal:neon,i%5?'metal':'light');
  }
  const n=s.league?3:6;
  for(let j=0;j<n;j++){
    const a=(j-(n-1)*.5)*.32;
    const x=Math.sin(a)*51,y=-Math.cos(a)*51;
    const lit=s.progress>j;
    disc(x,y,23,6.15,4,lit?metal:navy,'metal','stud');
    disc(x,y,25,4.3,3,ink);
    disc(x,y,26,3.2,3,lit?neon:navy,lit?'light':'metal','stud');
    if(lit)glow(x,y,29,18,neon);
  }
  for(const z of [23,27]){
    disc(0,-5,z,z===23?36:32,5,z===23?navy:edge);
    ring(0,-5,z+3,z===23?34:29,z===23?metal:neon,z===23?'metal':'light');
  }
  disc(0,-5,29,28,4,ink);
  for(const sign of [-1,1]){
    const x=sign*43,y=19;
    bar(x,y,29,sign*10,43,29,16,7,edge);
    bar(x,y,32,sign*10,43,32,12,5,metal);
    bar(x,y-1,35,sign*11,41,35,2.4,1,neon,'light');
    disc(x,y,29,11,10,edge);disc(x,y,34,8,5,metal);
    disc(x,y,36,5,2,ink);disc(x,y,37,2.8,2,neon,'light');
    disc(sign*10,43,30,7,8,metal);
    for(let j=0;j<3;j++){
      const a=(j-1)*.22;
      pose('box',sign*48*Math.cos(a),Math.sin(a)*47-9,24,6,3,6,j===1?metal:edge,'metal',0,.78);
    }
  }
  pose('box',0,76,20,22,5,22,edge,'metal',0,.785);
  pose('box',0,76,23,16,3,16,metal,'metal',0,.785);
  pose('box',0,76,25,10,3,10,ink,'metal',0,.785);
  pose('box',0,76,27,6,2,6,neon,'light',0,.785);
  b.end();
}
export function createInsignia(T,batching,geos,mats,dust,texture,chrome){
  const scene=new T.Scene(),rig=new T.Group(),camera=new T.PerspectiveCamera(15,1,2,60000);
  const sky=surface(1536,960);scene.background=texture(sky);
  const feathers={};
  for(const dir of [-1,1])for(const [i,len,span] of [[0,93,57],[1,82,50],[2,63,35]]){
    feathers['feather'+i+(dir<0?'L':'')]=feather(T,len,span,dir);
  }
  const cast=batching(rig,{...geos,...feathers},mats);
  const ball=new T.Mesh(geos.sphere,chrome);
  ball.position.set(0,42,-5);ball.scale.setScalar(25);rig.add(ball);
  const key=new T.DirectionalLight(0xffdda9,2.92),edge=new T.DirectionalLight(0x9beaff,2.4);
  key.position.set(-3,2,4);edge.position.set(3,1,1);
  scene.add(key,edge,rig,new T.HemisphereLight(0xb4ddff,0x8b6084,1.55));
  let last;
  return {
    draw(s,w,h,expose){
      if(s!==last){
        stamp(cast,s);last=s;
        starChart(sky,dust,s.sky);scene.background.needsUpdate=true;
      }
      const {x,y,size}=s.layout();
      camera.position.set(0,0,320*h/Math.max(40,size)/(2*Math.tan(15*Math.PI/360)));
      camera.setViewOffset(w,h,w*.5-x,h*.5-y,w,h);
      const r=w/h;
      scene.background.repeat.set(Math.min(1,r/1.6),Math.min(1,1.6/r));
      scene.background.offset.y=(1-scene.background.repeat.y)*.5;
      rig.rotation.set(1.4+s.tilt,-.16+s.turn,0,'YXZ');
      expose(scene,camera,true);
    },
    destroy(){
      cast.destroy();
      for(const geo of Object.values(feathers))geo.dispose();
      scene.background.dispose();
    }
  };
}

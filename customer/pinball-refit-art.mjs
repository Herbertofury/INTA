const dark='#18283e',steel='#627c98',ivory='#e2f3f8',gold='#e78c3e',ink='#071122',white='#fff9ed';
const tau=2*Math.PI;

// Everything is drawn with the same metals, cylinders, facets and optics
// used by the live machine. No screenshot cards or extra WebGL contexts.
function forge(b,{key,color:c,rank}){
  const {piece,bar,disc,ring,pose,glow}=b;
  const tower=(x,y,h,r,z=0)=>{
    disc(x,y,z,r,h,dark,'metal','stud');
    disc(x,y,z,r+.4,h*.52,c,'light');
    for(const side of [-1,1]){
      disc(x,y,z+side*h*.36,r+1.5,h*.17,steel,'metal','stud');
      disc(x,y,z+side*h*.48,r+.7,h*.1,ivory);
      disc(x,y,z+side*h*.54,r*.72,h*.09,gold);
      disc(x,y,z+side*h*.61,r*.46,h*.12,ink);
      for(const dir of [-1,1])piece('box',x+side*r*.8,y+dir*r*.57,z,2,h*.62,2,ink);
    }
  };
  const fan=(r,h,base,n)=>{
    for(let i=0;i<n;i++){
      const q=i*tau/n,x=r*Math.cos(q),y=r*Math.sin(q);
      piece('box',x,y,base,6,h,7,i%3?steel:ivory,'metal',q);
      piece('box',x*1.04,y*1.04,base,7,h*.35,6,c,'light',q);
    }
  };
  switch(key){
    case 'feed':
      for(let j=0;j<2;j++){
        const x=24*j-12;
        tower(x,0,46,10);
        for(let i=0;i<5;i++)ring(x,0,(i-2)*5,10.8,i%2?ink:gold,'metal');
      }
      piece('box',0,0,17,44,4,13,ivory);
      bar(-12,0,22,12,0,22,5,4,steel);break;
    case 'magazine':
      for(const sign of [-1,1]){
        piece('box',0,0,sign*15,56,7,32,steel);
        piece('box',0,0,sign*18,51,4,26,ink);
        for(let j=-1;j<=1;j++)tower(j*16,sign*7.9,39,5.7);
        piece('box',0,sign*15,0,54,8,4,ivory);
        piece('box',0,sign*17.25,0,40,2,1,c,'light');
      }
      break;
    case 'shield':
      disc(0,0,-17,28,8,dark,'metal','stud');
      ring(0,0,-13,24,gold,'metal');
      piece('sphere',0,0,1,27,27,27,c,'glass');
      piece('sphere',0,0,1,16,16,16,steel);
      ring(0,0,0,28,ivory,'metal');ring(0,0,3,28,c);
      for(let n=0;n<3;n++)pose('ring',0,0,1,27,24,27,n===1?c:gold,n===1?'light':'metal',Math.PI/2,n*1.047);
      fan(24,12,-12,8);
      break;
    case 'capacitor':
      tower(0,0,44,12);
      for(let j=0;j<3;j++){
        const q=j*tau/3;
        tower(Math.cos(q)*19,Math.sin(q)*19,29,6,-4);
      }
      for(const z of [-16,11])ring(0,0,z,26,ivory,'metal');
      break;
    case 'split':
      for(const sign of [-1,1]){
        pose('box',sign*10,0,6,9,47,11,ivory,'metal',0,0,sign*-.48);
        pose('box',sign*10,6,6,4,40,2,c,'light',0,0,sign*-.48);
        tower(sign*22,0,13,6,23);
      }
      tower(0,0,27,12,-14);
      piece('gem',0,0,15,13,30,13,c,'light');break;
    case 'vent':
      disc(0,0,-6,30,14,dark);
      ring(0,0,2,29,ivory,'metal');ring(0,0,2,25,c);
      for(let i=0;i<10;i++){
        const q=i*tau/10;
        pose('box',Math.cos(q)*14,Math.sin(q)*14,5,18,2,6,steel,'metal',.37,-q+.24);
      }
      tower(0,0,16,8,4);fan(31,9,-6,12);break;
    case 'vector':
      tower(0,0,41,14,-1);
      for(let j=0;j<5;j++){
        const width=13+3*j;
        disc(0,0,4*j+10,width,4,j%2?gold:steel);
        ring(0,0,4*j+11,width,j===3?c:ivory,j===3?'light':'metal');
      }
      fan(17,15,-8,10);
      disc(0,0,27,20,3,dark);disc(0,0,29,16,2,c,'light');disc(0,0,30,10,3,white,'light');
      glow(0,0,31,63,c);
      break;
    case 'impact':
      piece('sphere',0,0,0,25,25,25,steel);
      for(let i=0;i<6;i++)pose('ring',0,0,0,25.4,27,25.4,i%2?ivory:gold,'metal',1.37,i*1.047);
      for(const z of [-11,11])ring(0,0,z,24,c);
      fan(25,14,0,12);disc(0,0,24,10,5,ink);ring(0,0,27,7,c);break;
    case 'escort':
      piece('box',0,0,0,21,14,28,dark);piece('box',0,0,5,17,11,24,ivory);
      piece('sphere',0,4,8,7,5,9,steel);piece('box',0,14,0,16,3,4,c,'light');
      for(const side of [-1,1]){
        bar(side*4,10,2,side*28,-8,-1,10,5,steel);
        bar(side*4,9,5,side*28,-9,2,5,3,ivory);
        bar(side*17,15,0,side*17,-19,0,10,10,gold);
        bar(side*17,16,2,side*17,-16,2,8,10,dark);
        bar(side*17,-8,7,side*17,9,7,2,1,c,'light');
        pose('can',side*17,-18,0,3,5,3,c,'light',Math.PI/2);
        pose('box',side*18,-8,7,2,18,10,ivory,'metal',-.55,0,-side*.2);
      }
      break;
    case 'siphon':
      for(const sign of [-1,1]){
        disc(0,0,sign*21,25,5,steel,'metal','stud');
        disc(0,0,sign*24,20,3,ivory);
        disc(0,0,sign*26,14,3,dark);
        ring(0,0,sign*28,10,c);
      }
      tower(0,0,32,9);
      for(let j=0;j<3;j++)for(let i=0;i<16;i++){
        const a=i*.32+j*tau/3,q=a+.32;
        bar(Math.cos(a)*19,Math.sin(a)*19,i*2.25-18,Math.cos(q)*19,Math.sin(q)*19,i*2.25-15.75,5,4,j===1?gold:c,j===1?'metal':'light');
      }
      break;
    case 'shatter':
      piece('sphere',0,0,0,11,11,11,white,'light');glow(0,0,0,71,c);
      for(let i=0;i<11;i++){
        const q=i*tau/11;
        pose('shard',Math.cos(q)*22,Math.sin(q)*22,Math.sin(3*q)*12,8,10,21,i%3?gold:ivory,'metal',Math.sin(3*q)*.44,-q-1.57,.6);
        pose('shard',Math.cos(q)*14,Math.sin(q)*14,Math.sin(3*q)*7,4,7,15,c,'light',Math.sin(3*q)*.44,-q-1.57);
      }
      break;
  }
  b.end();
}
export function createBench(T,batch,geos,mats,dust,texture){
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(7,1,5,80000);
  const sun=new T.DirectionalLight(0xffefdc,4.6),fill=new T.DirectionalLight(0x819aff,3.9);
  const rim=new T.DirectionalLight(0x72efff,3.1);
  sun.position.set(-2,3,3);fill.position.set(1,-1.5,2);rim.position.set(2,2,-2);
  scene.add(sun,fill,rim,new T.HemisphereLight(0xaaddff,0x9775b0,1.44));
  scene.background=texture(dust);
  const mounts=Array.from({length:3},()=>{
    const group=new T.Group();scene.add(group);
    return {group,base:batch(group,geos,mats)};
  });
  return {draw(view,w,h,expose){
    const blocks=view.layout();
    cam.aspect=w/h;cam.position.set(0,0,h/(2*Math.tan(7*Math.PI/360)));cam.updateProjectionMatrix();
    mounts.forEach((m,i)=>{
      const p=view.items[i];
      if(!(m.group.visible=!!p))return;
      if(p.key!==m.id){forge(m.base,p);m.id=p.key;}
      const slot=blocks[i],spin=view.turns[i];
      m.group.position.set(slot.x-w/2,h/2-slot.y,0);
      const tilt=p.key==='vent'?1.04:p.key==='vector'?.81:p.key==='escort'?.89:.5;
      m.group.rotation.set(tilt+.13*spin,-.54+.74*spin,.23-.19*spin);
      m.group.scale.setScalar(slot.size/84*(1+.14*spin));
    });
    expose(scene,cam,true);
  },destroy(){mounts.forEach(m=>m.base.destroy());scene.background.dispose();}};
}

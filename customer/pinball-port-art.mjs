import {modules,wings} from './pinball-station.mjs';
import {starChart} from './pinball-hull.mjs';
import {surface} from './pinball-art.mjs';

const ink='#121b36',iron='#3a5374',pearl='#c2d9e9',gilt='#e19241',aqua='#78fffc',mist='#f5fbff';
const turn=2*Math.PI;

// Modular orbital drydock. A purchase physically assembles a pressurised
// segment on its own arm. Subsequent ranks add lit windows on that segment.
function habitat(b){
  const {bar,disc,piece,ring,glow}=b;
  for(const [z,r,h,c] of [[-64,6,14,iron],[-53,16,10,ink],[-46,21,5,gilt],[-40,24,7,pearl],[-25,18,22,iron],[-11,37,10,ink],[-4,41,6,pearl],[2,33,13,iron],[10,34,6,ink],[15,32,5,pearl],[20,25,4,gilt],[26,17,8,ink],[32,18,3,pearl],[38,7,9,gilt],[46,10,6,ink],[52,7,5,pearl]]){
    disc(0,0,z,r,h,c,'metal','stud');
  }
  for(let j=0;j<8;j++){
    const a=turn*j/8,x=Math.cos(a),y=Math.sin(a);
    bar(35*x,35*y,-4,16*x,16*y,-39,5,5,iron);
    bar(13*x,13*y,-42,13*x,13*y,-72-(j%2)*14,1.7,1.7,pearl);
    bar(25*x,25*y,14,8*x,8*y,35,3,4,pearl);
    piece('box',27*x,27*y,18,11,5,6,iron,'metal',a);
    piece('box',27*x,27*y,20.6,7,1,1.8,aqua,'light',a);
    piece('box',8*x,8*y,57,1,17,1,gilt);
    piece('box',8*x,8*y,66,1.6,1.6,1.6,j%2?aqua:mist,'light');
  }
  piece('sphere',0,0,58,5,5,5,mist,'light');glow(0,0,60,50,aqua);
  ring(0,0,-24,18,aqua);ring(0,0,26,17,aqua);
  ring(0,0,-51,17,gilt,'metal');
  // Split counter-rotating habitation bands, open at the four gates.
  for(let j=0;j<64;j++){
    const a=(j+.5)*turn/64,angle=a+Math.PI/2,x=Math.cos(a),y=Math.sin(a),n=j%16;
    const gap=n<2||n>=14;
    piece('box',69*x,69*y,-9,7.1,7,7,iron,'metal',angle);
    piece('box',73*x,73*y,-9,7.3,2,1,gap?gilt:aqua,gap?'metal':'light',angle);
    if(gap)continue;
    piece('box',82*x,82*y,0,8.15,14,16,ink,'metal',angle);
    piece('box',82*x,82*y,7,7.85,5,16,n%5?pearl:gilt,'metal',angle);
    piece('box',90*x,90*y,-1,6,2,1,n%5?aqua:mist,'light',angle);
    piece('box',82*x,82*y,10,5,1.4,n%3?6:12,iron,'metal',angle);
    if(n%3===0)bar(78*x,78*y,0,42*x,42*y,-4,4,6,iron);
    if(n===2||n===13){
      piece('box',79*x,79*y,15,4,14,14,iron,'metal',angle);
      piece('box',79*x,79*y,22,3,1,11,mist,'light',angle);
    }
  }
  // Folded solar ribbons on the outside of the ring.
  for(let j=0;j<4;j++){
    const a=(j+.5)*turn/4,x=Math.cos(a),y=Math.sin(a);
    bar(88*x,88*y,-4,178*x,178*y,-4,3,3,pearl);
    for(const side of [-1,1])for(let k=0;k<4;k++){
      const u=104+k*19,X=u*x-12*y*side,Y=u*y+12*x*side;
      piece('box',X,Y,-4,18,1.7,20,gilt,'metal',a);
      piece('box',X,Y,-2.9,16.4,.8,18,'#234fa9','metal',a);
      for(let i=-1;i<=1;i++)piece('box',X+4*x*i,Y+4*y*i,-2.3,.52,.34,18,'#739add','light',a);
    }
    disc(177*x,177*y,-4,2,3,'#ff6268','light');
  }
  b.end();
}
function docks(b,state){
  const {piece,bar,disc,glow,ring}=b;
  for(let i=0;i<4;i++){
    const a=turn*i/4,x=Math.cos(a),y=Math.sin(a);
    const X=(r,s)=>r*x-s*y,Y=(r,s)=>r*y+s*x;
    const selected=state.wing===i,tint=wings[i].color;
    const paint=(r,s,z,w,h,d,c,m)=>piece('box',X(r,s),Y(r,s),z,w,h,d,c,m,a);
    const pipe=(r,s,z,u,v,h,g,c,m)=>bar(X(r,s),Y(r,s),z,X(u,v),Y(u,v),h,g,g,c,m);
    paint(88,0,0,118,9,14,iron);
    for(const side of [-1,1]){
      paint(97,side*10,2,117,5,3,pearl);
      paint(98,side*8,6,115,1,1.5,selected?tint:iron,selected?'light':'metal');
      for(let j=0;j<6;j++)pipe(38+j*17,side*9,-2,51+j*17,side*9,-11,2,gilt);
    }
    disc(119*x,119*y,-1,36,11,ink,'metal','stud');
    disc(119*x,119*y,5,34,4,iron,'metal','stud');
    ring(119*x,119*y,6,31,tint,selected?'light':'metal');
    const row=modules.slice(i*6,i*6+6);
    for(const [j,m] of row.entries()){
      const angle=j*turn/6+.52,r=119+21*Math.cos(angle),s=21*Math.sin(angle);
      const rank=state.levels[m.id]||0,chosen=state.id===m.id;
      const u=X(r,s),v=Y(r,s),h=rank?16+rank*7:3;
      disc(u,v,9,8.3,6,ink,'metal','stud');
      disc(u,v,10+h/2,7.6,h,rank?pearl:iron,'metal','stud');
      disc(u,v,11+h,6.9,2,rank?gilt:ink,'metal','stud');
      disc(u,v,12+h,4.8,1,chosen?mist:rank?tint:iron,chosen||rank?'light':'metal','stud');
      for(let l=1;l<=rank;l++)ring(u,v,11+l*7,7.8,tint);
      if(chosen){
        glow(u,v,14+h,32,tint);
        ring(u,v,16+h,9,tint);
        if(state.pulse>0){
          ring(u,v,18+h+state.pulse*12,9+13*state.pulse,tint);
          glow(u,v,23+h,90*state.pulse,tint);
        }
      }
    }
    disc(119*x,119*y,15,10,21,ink,'metal','stud');
    disc(119*x,119*y,26,8,2,tint,'light','stud');
    piece('sphere',119*x,119*y,28,7,7,7,selected?mist:iron,selected?'light':'metal');
    if(selected)glow(119*x,119*y,30,46,tint);
    for(const side of [-1,1]){
      paint(151,side*10,-1,42,9,6,pearl);
      paint(162,side*10,4,14,2,5,gilt);
      paint(171,side*10,0,3,6,5,tint,'light');
      if(i===3&&state.levels[side<0?'nova':'forge']){
        const hull=side<0?'#ac99ff':'#f88673';
        paint(166,side*20,0,38,6,11,hull);
        for(const d of [-1,1])pipe(171,side*20,0,159,side*20+d*10,1,3,pearl);
        paint(151,side*20,3,3,4,8,tint,'light');
      }
    }
  }
  b.end();
}

export function createPortArt(T,batch,geos,mats,dust,texture){
  const scene=new T.Scene(),craft=new T.Group(),camera=new T.PerspectiveCamera(27,1,1,6400);
  const background=surface(1536,960);
  starChart(background,dust,'lantern');
  scene.background=texture(background);
  const rim=new T.DirectionalLight(0x80dfff,2.2),sun=new T.DirectionalLight(0xffe1bc,3.45);
  sun.position.set(-2,4,2);rim.position.set(3,1,-4);
  scene.add(craft,rim,sun,new T.HemisphereLight(0xafd7ff,0x845399,1.22));
  const planet=batch(craft,geos,mats),arm=batch(craft,geos,mats);
  habitat(planet);
  return {
    draw(state,w,h,expose){
      const {x,y,size}=state.frame();
      const radius=Math.max(64,size);
      const range=394*h/radius/(2*Math.tan(27*Math.PI/360));
      camera.position.set(0,range*.597,range*.802);
      camera.lookAt(0,0,0);
      camera.setViewOffset(w,h,w*.5-x,h*.5-y,w,h);
      const ratio=w/h;
      scene.background.repeat.set(Math.min(1,ratio/1.6),Math.min(1,1.6/ratio));
      scene.background.offset.y=(1-scene.background.repeat.y)*.5;
      craft.rotation.set(.08,-state.angle,-.105);
      docks(arm,state);expose(scene,camera,true);
    },
    destroy(){planet.destroy();arm.destroy();scene.background.dispose();}
  };
}

// Wayfarer class • CNC-cut heat shield, outriggers and engine housings.
// Geometry is assembled into one indexed surface per vessel, including bevels.
import {applyEnamel,placard} from './pinball-enamel.mjs';
import * as T from './assets/cyber-survivors/renderer-vendor.mjs';
import {surface,radial,stars,word} from './pinball-art.mjs';
import {cabinetRail,rollovers,bumpers} from './pinball-table.mjs';
const full=Math.PI*2;
export function armour(ship) {
  const pos=[],rgb=[],indices=[];
  const base=ship?.id==='copperwake'?'#b35726':ship?.id==='nightglass'?'#514d72':'#466577';
  const edge='#18232d',shell=({aster:'#a69ae3',ember:'#d35b46',solace:'#e1f3e8',kestrel:'#d49348'})[ship?.id]||'#84969b';
  function polygon(points,bottom,top,metal,bevel){
    const count=points.length;
    const x=points.reduce((n,p)=>n+p[0],0)/count,y=points.reduce((n,p)=>n+p[1],0)/count;
    const tone=new T.Color(metal);
    function vertex(v,k){
      pos.push(...v);rgb.push(tone.r*k,tone.g*k,tone.b*k);
      return pos.length/3-1;
    }
    function layer([u,v],shrink,h){
      const l=Math.max(.1,Math.hypot(x-u,y-v));
      return [u+(x-u)*shrink/l,h,v+(y-v)*shrink/l];
    }
    function quad(a,b,c,d,k){
      const i=vertex(a,k);vertex(b,k);vertex(c,k);vertex(d,k);
      indices.push(i,i+1,i+2,i,i+2,i+3);
    }
    const center=vertex([x,top,y],1);
    for(let n=0;n<count;n++){
      const a=points[n],b=points[(n+1)%count];
      const u=layer(a,0,top-bevel),v=layer(b,0,top-bevel),s=layer(a,bevel*1.5,top),t=layer(b,bevel*1.5,top);
      quad(layer(a,0,bottom),u,v,layer(b,0,bottom),.38);
      quad(u,s,t,v,1.3);
      indices.push(center,vertex(s,1),vertex(t,1));
    }
  }
  polygon([[112,4],[346,4],[470,93],[477,565],[412,675],[68,675],[1,563],[9,104]],-56,-2,edge,13);
  polygon([[123,6],[344,6],[408,42],[77,42]],-4,3,base,6);
  for(const d of [-1,1]){
    const X=x=>240+x*d;
    const part=(pts,b,t,m,r)=>polygon(pts.map(([x,y])=>[X(x),y]),b,t,m,r);
    const capital=ship?.id==='nightglass',forge=ship?.id==='copperwake';
    if(ship?.id==='aster'){
      // Triple split solar vanes, each carried by a separate tapered arm.
      for(let j=0;j<3;j++){
        const y=105+j*144,x=415+(j===1?41:0);
        part([[210,y],[295,y-11],[x,y-109],[x+20,y-68],[364,y+36],[217,y+51]],-38,-11,edge,7);
        part([[305,y+3],[x-1,y-95],[x+11,y-68],[346,y+19]],-12,7,shell,6);
      }
    }else if(ship?.id==='ember'){
      part([[215,451],[320,119],[403,47],[407,533],[348,649],[279,584]],-56,-6,edge,9);
      part([[310,503],[346,134],[388,80],[389,519],[348,612]],-9,16,shell,11);
      for(let i=0;i<6;i++){
        const y=209+46*i;
        part([[342,y],[440,y-73],[430,y-28],[368,y+23]],16,29,edge,6);
      }
    }else if(ship?.id==='kestrel'){
      // Arrowhead carrier with two swept launch outriggers.
      part([[224,398],[319,169],[364,223],[497,627],[360,559],[275,476]],-48,-7,edge,9);
      part([[340,335],[395,387],[482,606],[376,536]],-14,16,shell,8);
      part([[410,477],[429,498],[459,572],[424,542]],13,22,edge,4);
      part([[257,61],[314,-95],[336,82],[298,141]],-44,1,shell,9);
    }else if(ship?.id==='solace'){
      // Broad scalloped emergency pontoons and a heavy heat shield.
      part([[205,93],[275,19],[396,13],[471,82],[471,224],[420,283],[314,281]],-63,-8,edge,12);
      part([[328,46],[386,30],[450,91],[450,211],[417,248],[359,224]],-13,5,shell,11);
      part([[220,479],[380,468],[379,594],[315,641],[208,618]],-64,-35,shell,9);
    }else if(capital){
      part([[222,153],[434,70],[509,159],[459,418],[270,544]],-61,-31,edge,16);
      part([[361,139],[429,98],[486,165],[460,308],[389,249]],-34,19,shell,9);
    }
    // Forked keel, trailing radiator webs, stepped wing root and tank fairing.
    part([[165,158],[222,85],[281,108],[314,498],[237,663],[172,600]],-46,-6,base,14);
    part([[206,206],[291,112],[capital?449:389,forge?249:363],[376,529],[220,590]],-48,-18,edge,16);
    part([[243,249],[303,166],[capital?442:389,forge?250:370],[367,391],[266,386]],-18,2,base,7);
    part([[237,553],[262,391],[369,402],[364,477],[339,511]],-18,4,shell,8);
    part([[227,109],[266,68],[308,165],[299,288],[237,246]],-15,28,shell,12);
    part([[225,263],[296,295],[300,413],[226,395]],-16,17,base,8);
    part([[223,408],[304,431],[278,544],[221,598]],-15,18,base,8);
    part([[213,591],[275,559],[235,628],[153,682],[117,678],[164,644]],-30,4,shell,8);
    for(const extra of [0,forge?79:69]){
      const r=extra?29:35;
      const cx=316+extra,cy=extra?(capital?139:274):97;
      part([[cx-r,cy+45],[cx-7,cy],[cx+r,cy+38],[cx+r,463],[cx,495],[cx-r,465]],-25,23,edge,12);
      for(let i=0;i<3;i++){
        const y=cy+52+i*((450-cy-52)/3),len=(450-cy-52)/3-4;
        part([[cx-r+1,y+6],[cx-4,y],[cx+r-1,y+9],[cx+r-1,y+len],[cx-r+1,y+len]],2,36-i*4,i===1?base:shell,9);
      }
    }
    part([[37,669],[134,614],[207,604],[185,670],[124,691],[61,687]],-44,-1,base,9);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  return geo;
}

export function fittings(batch,ship,a){
  const {disc,piece,bar,ring,glow}=batch;
  const metal='#4c6068',coal='#101820',nickel='#b9c5bf',amber='#ff9240';
  for(const d of [-1,1]){
    const X=x=>240+x*d;
    for(const offset of [0,ship?.id==='copperwake'?79:69]){
      const x=X(316+offset);
      for(let i=0;i<4;i++){
        piece('box',x,461+i*13,4,offset?47:57,46-i*4,11,i%2?metal:coal);
        piece('box',x,467+i*13,5,offset?41:51,40-i*4,1,i%2?amber:a,'light');
      }
      const y=offset?(ship?.id==='nightglass'?211:340):192;
      for(let i=0;i<7;i++)piece('box',x,y+i*7,36,26,3,4,coal,'metal',-.1*d);
      bar(x-3,y-23,37,x-3,y-13,37,6,2,a,'light');
      for(const j of [-1,1])bar(x+19*j,y-14,35,x+19*j,436,27,2,3,nickel);
      for(let i=0;i<5;i++){
        piece('box',x+14*d,396+i*6,29,4,1.5,3,amber,'light');
        piece('box',x-5*d,396+i*6,29,14,1.5,4,coal);
      }
    }
    if(ship?.id==='aster'){
      for(let i=0;i<3;i++){
        const x=415+(i===1?41:0),y=105+i*144;
        for(let j=0;j<6;j++){
          const u=j/5;
          bar(X(335+(x-335)*u),y-12-76*u,8,X(352+(x-349)*u),y+7-75*u,8,4,2,j%2?amber:a,'light');
        }
        disc(X(x),y-81,9,13,12,metal);ring(X(x),y-81,16,11,a);
      }
    }else if(ship?.id==='ember'){
      for(let j=0;j<6;j++){
        const y=209+j*46;
        bar(X(367),y,30,X(426),y-46,30,8,3,j%2?amber:a,'light');
        bar(X(350),y-3,29,X(406),y-48,29,3,2,metal);
      }
    }else if(ship?.id==='solace'){
      const cx=X(391);
      disc(cx,139,12,50,14,coal);disc(cx,139,22,43,7,metal);ring(cx,139,27,37,a);
      for(let j=0;j<8;j++){
        const q=j*full/8;
        piece('box',cx+Math.cos(q)*29,139+Math.sin(q)*29,28,9,4,3,amber,'light',q);
      }
      for(const axis of [0,1])piece('box',cx,139,29,38,4,11,a,'light',axis*Math.PI*.5);
    }else if(ship?.id==='kestrel'){
      for(let j=0;j<3;j++){
        bar(X(386+j*14),449+j*28,18,X(417+j*14),521+j*28,17,7,2,j===0?a:amber,'light');
      }
      bar(X(308),-53,7,X(291),55,5,9,3,a,'light');
    }else if(ship?.id==='nightglass'){
      for(let j=0;j<4;j++){
        bar(X(381+j*16),152,21,X(422+j*12),188,21,8,3,a,'light');
      }
    }
    for(const y of [207,335,465]){
      const x=X(y===335?262:258),z=y===207?28:y===335?18:19;
      disc(x,y,z,24,8,coal);disc(x,y,z+4,21,5,metal);
      disc(x,y,z+7,16,3,coal);ring(x,y,z+9,19,y===335?a:amber);
      for(let i=0;i<12;i++){
        const q=i*full/12;
        piece('box',x+Math.cos(q)*12,y+Math.sin(q)*12,z+10,8,2,3,nickel,'metal',q+.5);
      }
      disc(x,y,z+12,7,4,metal);disc(x,y,z+15,4,2,amber,'light','stud');
      for(let i=0;i<4;i++){
        const q=i*full/4+.78;
        disc(x+22*Math.cos(q),y+22*Math.sin(q),z+6,2,1,nickel,'metal','stud');
      }
    }
    for(let i=0;i<9;i++){
      const y=257+i*6;
      bar(X(241),y,25,X(281),y+9,26,4,5,i===4?amber:coal,i===4?'light':'metal');
    }
    // External fuel lines with couplers.
    for(const path of [223,234,289]){
      let last=[X(path),106,17];
      for(let i=1;i<=15;i++){
        const next=[X(path+11*Math.sin(i*.58)),106+i*27,24+Math.sin(i*.6)*5];
        bar(...last,...next,5,5,coal);
        disc(...next,4,7,i%3===0?amber:metal,'metal','stud');
        last=next;
      }
    }
    for(const y of [135,308,441,572]){
      const x=X(211);
      disc(x,y,8,9,20,coal,'metal','stud');
      disc(x,y,19,6,6,nickel);disc(x,y,24,4,5,amber,'light');
      glow(x,y,26,53,'#b74511');
    }
    for(let i=0;i<6;i++){
      const x=X(116+10*i),y=657-i*5;
      piece('box',x,y,4,6,6,27,coal,'metal',d*.4);
      piece('box',x,y,8,2,1,19,i%3?amber:a,'light',d*.4);
    }
  }
}
export function wake(moving,ship,a,time){
  for(const sign of [-1,1])for(const offset of [0,ship?.id==='copperwake'?79:69]){
    const x=240+sign*(316+offset);
    for(let n=0;n<6;n++){
      const k=n/6;
      const l=72+11*Math.sin(time*17+sign+offset);
      const y=506+k*l;
      moving.glow(x,y,2,104-63*k,n<2?a:'#126197');
      moving.bar(x,y,3,x,y+l/6,3,17-3*n,3,n<2?'#baffff':a,'light');
      for(const d of [-1,1])moving.bar(x+d*(13-2*n),y,2,x+d*(11-2*n),y+l/6,2,2,2,'#3aabf0','light');
    }
  }
}
function panel(c,pts,light,dark){
  c.save();c.beginPath();
  for(const [x,y] of pts)c.lineTo(x,y);
  c.closePath();c.strokeStyle='#03090c';c.lineWidth=2;c.stroke();
  c.clip();
  const g=c.createLinearGradient(...pts[0],...pts[Math.floor(pts.length/2)]);
  g.addColorStop(0,light);g.addColorStop(1,dark);c.fillStyle=g;c.fill();
  c.translate(.65,1);c.lineWidth=1;c.strokeStyle='#ebfbff60';c.stroke();c.restore();
}
export function dryDock(c,ship,a,p){
  c.clearRect(0,0,480,680);c.save();c.beginPath();
  for(const [x,y] of cabinetRail)c.lineTo(x,y);
  c.lineTo(447,662);c.lineTo(47,662);c.closePath();c.clip();
  c.fillStyle='#111921';c.fillRect(0,0,480,680);
  const main=ship?.id==='copperwake'?'#99735b':ship?.id==='nightglass'?'#68637d':'#7b8a89';
  for(let i=0;i<6;i++){
    const y=48+i*107;
    panel(c,[[173,y],[273,y],[297,y+25],[297,y+82],[275,y+105],[170,y+105],[149,y+82],[149,y+25]],main,'#35404a');
    for(const d of [-1,1]){
      const X=x=>223+x*d;
      panel(c,[[X(78),y+22],[X(54),y-1],[X(75),y-24],[X(187),y-24],[X(187),y+21]],'#48505b','#27313a');
      panel(c,[[X(76),y+24],[X(149),y+24],[X(149),y+81],[X(76),y+81]],i%2?'#586673':main,'#384653');
      for(let n=0;n<5;n++){
        c.fillStyle='#17222b';c.fillRect(X(94+n*6),y+28,3,9);
      }
      for(const u of [82,139,169])for(const v of [15,75]){
        c.fillStyle='#aec4d3';c.fillRect(X(u),y+v+1,2,2);
        c.fillStyle='#101625';c.fillRect(X(u),y+v,2,2);
      }
    }
  }
  for(const d of [-1,1]){
    const X=x=>223+d*x;
    panel(c,[[X(133),64],[X(194),64],[X(194),578],[X(108),634],[X(79),561],[X(133),482]],'#2c3e4a','#19232a');
    for(let i=0;i<53;i++){
      c.fillStyle=i%4?'#151b22':'#a58343';c.fillRect(X(162)-10,121+i*7,20,3);
    }
    for(let i=0;i<8;i++){
      c.fillStyle=i%2?'#232935':'#c48737';
      c.fillRect(X(152)-9,528+i*7,18,5);
    }
    for(const y of [128,315,448,558]){
      radial(c,X(187),y,88,p+'d8',p+'50','#0000');
    }
    radial(c,X(140),250,122,'#060811f0','#050915ab','#0000');
    for(let i=0;i<3;i++){
      const x=X(132),y=398+i*9;
      c.strokeStyle='#eaebd6';c.lineWidth=3;c.beginPath();c.moveTo(x-8,y+5);c.lineTo(x,y);c.lineTo(x+8,y+5);c.stroke();
    }
    const end=X(40);
    panel(c,[[X(172),564],[X(115),554],[end,595],[end,651],[X(156),626]],'#1a232c','#404750');
    radial(c,X(84),576,86,p+'cc',p+'41','#0000');
    for(let i=0;i<5;i++){
      c.fillStyle=p;c.fillRect(X(53+7*i)-2,618-i*4,4,9);
    }
  }
  // Stencilled ceramic service tiles, inspection stripes, deck abrasion.
  applyEnamel(c,ship?.id,false);
  placard(c,ship?.id,223,45,(ship?.name||'VANGUARD').toUpperCase(),'',153);
  c.fillStyle='#091a29dd';c.fillRect(174,341,98,21);
  word(c,({aster:'STAR MAP',ember:'EXCHANGER',kestrel:'AIR WING',solace:'MED BAY',nightglass:'COMMAND',copperwake:'FOUNDRY'})[ship?.id]||'POWER BUS',223,355,9,'#f6ead8',2);
  const relay=ship?.relay??{x:232,y:387};
  for(const d of [-1,1])for(let n=0;n<3;n++){
    const start=223+103*d;
    c.beginPath();c.moveTo(start,d<0?270:291);c.lineTo(start,359+n*5);
    c.lineTo(start-d*34,393+n*5);c.lineTo(relay.x,relay.y+n*4);
    c.strokeStyle=n===1?a+'b3':'#152131';c.lineWidth=n===1?1.25:2;c.stroke();
  }
  for(const d of [-1,1])for(let j=0;j<2;j++){
    const x=223+d*133,y=158+j*193;
    c.save();c.translate(x,y);c.rotate(-d*1.57);c.fillStyle='#0a1521ac';c.fillRect(-32,-6,64,13);
    word(c,j?'ORBIT':'UPLINK',0,2.6,7,'#fff3d3',1.5);c.restore();
  }
  for(const b of ship?.bumpers??bumpers){
    radial(c,b.x+4,b.y+9,62,'#040713','#050712f0','#0000');
    radial(c,b.x,b.y,58,p+'eb',p+'76','#0000');
  }
  for(const [i,t] of (ship?.rollovers??rollovers).entries()){
    radial(c,t.x,t.y,34,'#111d2c','#0d1824f3','#0000');
    word(c,'ABC'[i],t.x,t.y+6,17,'#fff7e6');
  }
  c.fillStyle='#14202c';c.fillRect(417,115,39,560);
  for(let n=0;n<34;n++){c.fillStyle=n%3===2?a:'#485256';c.fillRect(427,183+n*13,16,3);}
  c.fillStyle='#101b27';c.beginPath();c.arc(223,466,47,0,full);c.fill();
  for(let i=0;i<44;i++){
    c.save();c.translate(223,466);c.rotate(i*full/44);
    c.fillStyle=i%4===0?a:'#586974';c.fillRect(0,44,1.5,5);c.restore();
  }
  word(c,'INTA',223,635,13,'#dedbcc',2);
  let n=123;
  const rng=()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<32000;i++){
    c.fillStyle=i%2?'#FFFFFF12':'#0d121929';
    c.fillRect(rng()*480,rng()*680,rng()**6*5+.3,.46);
  }
  const vignette=c.createRadialGradient(230,330,52,230,330,336);
  vignette.addColorStop(0,'#ffd9ac08');vignette.addColorStop(.66,'#08133222');vignette.addColorStop(1,'#030910d9');
  c.fillStyle=vignette;c.fillRect(0,0,480,680);
  c.restore();
}
// Build a single reusable, deterministically lit background. Accumulating
// octaves from short, filtered noise planes keeps the field off the frame loop.
function nebula(c){
  const w=768,h=480,layer=surface(w,h),dust=surface(w,h);
  let seed=9017;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  layer.globalCompositeOperation='lighter';
  for(let octave=0;octave<7;octave++){
    const nx=9<<octave,ny=5<<octave,plane=surface(nx,ny);
    const noise=plane.createImageData(nx,ny),data=noise.data;
    for(let j=0;j<data.length;j+=4){
      data[j]=data[j+1]=data[j+2]=255*rand();data[j+3]=255;
    }
    plane.putImageData(noise,0,0);
    layer.globalAlpha=.29*.78**octave;layer.drawImage(plane.canvas,0,0,w,h);
  }
  const pixels=layer.getImageData(0,0,w,h),data=pixels.data;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4;
    const cloud=data[i]/255;
    const edge=(y-.42*h+.29*(x-320))/h+.06*Math.cos(x*.018)+.28*(cloud-.55);
    const power=Math.max(0,(cloud-.34)*2.7)*Math.exp(-21*edge*edge);
    const gas=power*power*(.72+rand()*.28);
    const hot=.5+.5*Math.sin(x*.013+y*.023+2*cloud);
    data[i]=gas*(23+117*hot);
    data[i+1]=gas*(33+43*(1-hot));
    data[i+2]=gas*(104-21*hot);
    data[i+3]=255;
  }
  dust.putImageData(pixels,0,0);c.save();c.globalCompositeOperation='screen';
  c.drawImage(dust.canvas,0,0,1536,960);
  for(let i=0;i<2800;i++){
    const x=rand()*1536,y=rand()*960;
    c.fillStyle=i%3?'#efeaff64':'#93caff64';c.fillRect(x,y,1,1);
  }
  c.restore();
}
export function cosmos(){
  const c=surface(1536,960);
  stars(c,1536,960,212);
  radial(c,40,520,900,'#065778','#05497173','#0000');
  radial(c,1520,395,740,'#632938','#55113242','#0000');
  nebula(c);
  return c;
}

// Paint a fresh orbital horizon only on docking. The expensive nebula is
// retained once. Texture cropping and parallax stay on the GPU.
const horizons={
  lantern:{col:'#258fa8',edge:'#89e8fa',aura:'#2a757c',dusk:'#112a51',sun:'#ffa84e',x:-104,y:658,r:336,tilt:-.84,rings:true},
  copperwake:{col:'#cb4c2b',edge:'#ffd799',aura:'#8c382b',dusk:'#491827',sun:'#ff6322',x:1600,y:597,r:348,tilt:.69,rings:true},
  nightglass:{col:'#754bc4',edge:'#feabed',aura:'#52248b',dusk:'#27084c',sun:'#a38aff',x:118,y:341,r:195,tilt:-.15,eclipse:true},
  solace:{col:'#4fc4b2',edge:'#f6fac4',aura:'#0e7564',dusk:'#052c38',sun:'#ffffa3',x:1412,y:580,r:254,tilt:.2},
  kestrel:{col:'#cf8745',edge:'#ffca75',aura:'#76513b',dusk:'#351c32',sun:'#ffd949',x:-81,y:342,r:443,tilt:-.38},
  aster:{col:'#464bb3',edge:'#d7cdff',aura:'#342b91',dusk:'#121746',sun:'#47fff3',x:1258,y:583,r:314,tilt:-.46},
  ember:{col:'#ac3036',edge:'#ff9750',aura:'#8c3827',dusk:'#45102a',sun:'#ff9b4b',x:149,y:65,r:387,tilt:.12}
};

function sunburst(c,x,y,r,col){
  c.save();c.translate(x,y);c.globalCompositeOperation='lighter';
  radial(c,0,0,r*13,col+'b7',col+'31',col+'07','#0000');
  radial(c,0,0,r*4,'#FFFFE8',col+'99',col+'11','#0000');
  radial(c,0,0,r*1.45,'#ffffff','#fffde4','#fff9bdaa','#0000');
  c.scale(1,.022);radial(c,0,0,r*21,'#fffaef',col+'68','#0000');
  c.restore();
}
function annulus(c,r,front,edge,rand){
  c.save();
  c.scale(1,.284);
  for(let j=0;j<206;j++){
    const rad=(1.226+j*.004)*r;
    if((j>87&&j<99)||(j>139&&j<148))continue;
    c.strokeStyle=j%3?edge:'#abcee4';c.globalAlpha=(.11+.39*rand())*(j<87?.99:.49);
    c.lineWidth=rand()*r*.009+.4;c.beginPath();c.arc(0,0,rad,front?0:Math.PI,front?Math.PI:full);
    c.stroke();
  }
  c.restore();
}
function gasGiant(c,p,rand){
  const {x,y,r,edge,col}=p;c.save();c.translate(x,y);c.rotate(p.tilt);
  if(p.rings)annulus(c,r,false,edge,rand);
  radial(c,0,0,r*1.47,p.aura,p.aura+'c9',p.aura+'85','#0000');
  const flip=x>768?-1:1;
  if(p.eclipse){
    for(let i=0;i<240;i++){
      const q=rand()*full;
      c.save();c.rotate(q);c.translate(r,0);c.scale(1,.36);
      radial(c,0,0,rand()*93+9,edge+'48',col+'27','#0000');c.restore();
    }
  }
  c.save();
  c.beginPath();c.arc(0,0,r,0,full);c.clip();
  const bands=c.createLinearGradient(0,-r,0,r);
  bands.addColorStop(0,edge);bands.addColorStop(.25,col);
  bands.addColorStop(.66,p.dusk);bands.addColorStop(1,p.aura);
  c.fillStyle=bands;c.fillRect(-r,-r,r*2,r*2);
  for(let j=0;j<365;j++){
    const u=j/365,y0=(u-.5)*2.09*r;
    const wobble=Math.sin(u*55)*.008;
    c.lineWidth=(.001+rand()**3*.019)*r;
    c.strokeStyle=j%3?(j%5?'#ffffff12':edge+'4a'):'#1c06383a';
    c.beginPath();c.moveTo(-r,y0);c.bezierCurveTo(-r*.23,y0+r*(.06+wobble),
      r*.22,y0+r*(.08-wobble),r,y0);c.stroke();
  }
  // The two gradient circles must be nested. Intersecting circles
  // collapse to the last stop on several canvas renderers.
  const shade=c.createRadialGradient(-r*.36*flip,r*.2,r*.08,0,0,r);
  shade.addColorStop(0,'#030817fe');shade.addColorStop(.48,'#050e29db');
  shade.addColorStop(.85,'#09133463');shade.addColorStop(.98,p.dusk+'08');
  shade.addColorStop(1,edge+'d4');
  c.fillStyle=shade;c.fillRect(-r,-r,r*2,r*2);
  if(!p.eclipse){
    const scatter=c.createRadialGradient(0,0,r*.932,0,0,r);
    scatter.addColorStop(0,edge+'00');scatter.addColorStop(.86,edge+'6c');scatter.addColorStop(1,'#fffde5c2');
    c.fillStyle=scatter;c.fillRect(-r,-r,r*2,r*2);
    const terminator=c.createRadialGradient(-r*.62*flip,r*.03,r*.28,-r*.53*flip,r*.1,r*1.37);
    terminator.addColorStop(0,'#03071bfc');terminator.addColorStop(.73,'#050818cf');
    terminator.addColorStop(.89,'#050b2131');terminator.addColorStop(1,p.col+'19');
    c.fillStyle=terminator;c.fillRect(-r,-r,r*2,r*2);
  }
  if(p.eclipse){
    const halo=c.createRadialGradient(0,0,r*.75,0,0,r);
    halo.addColorStop(0,'#080727');halo.addColorStop(.96,'#240b42');halo.addColorStop(1,edge);
    c.fillStyle=halo;c.fillRect(-r,-r,2*r,2*r);
  }
  c.restore();
  if(p.rings)annulus(c,r,true,edge,rand);
  if(p.eclipse)sunburst(c,flip*r*.94,-r*.34,20,'#fa4fff');
  c.restore();
}
export function starChart(c,dust,id){
  let s=72;
  const rand=()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);
  const p=horizons[id]||horizons.lantern,mirrored=p.x>768;
  c.save();
  if(mirrored){c.translate(1536,0);c.scale(-1,1);}
  c.drawImage(dust.canvas,0,0);c.restore();
  c.save();
  c.fillStyle=p.dusk+'57';c.fillRect(0,0,1536,960);
  radial(c,p.x,p.y,725,p.aura,p.aura+'88','#0000');
  const sx=mirrored?129:1397,sy=p.eclipse?603:313;
  sunburst(c,sx-34,sy-13,17,p.sun);
  const moon=c.createRadialGradient(18,15,2,7,0,61);
  moon.addColorStop(0,'#050813');moon.addColorStop(.78,p.dusk);
  moon.addColorStop(.96,p.col);moon.addColorStop(1,p.edge);
  c.save();c.translate(sx+29,sy+20);
  c.beginPath();c.arc(0,0,53,0,full);c.fillStyle=moon;c.fill();c.restore();
  gasGiant(c,p,rand);
  // Pairs of navigation lights in a receding debris belt.
  for(let j=0;j<118;j++){
    const u=rand(),x=(mirrored?1-u:u)*1536,y=201+u*626+rand()**2*115+Math.cos(u*15)*25;
    const r=rand()**3*9+.9;
    c.save();c.translate(x,y);c.rotate(rand()*full);
    c.beginPath();
    for(let k=0;k<7;k++){
      const q=full*k/7,h=(.56+.52*rand())*r;
      c.lineTo(Math.cos(q)*h*1.3,Math.sin(q)*h);
    }
    c.closePath();c.fillStyle='#0b1026';c.fill();
    c.lineWidth=.65;c.strokeStyle=p.edge+'62';c.stroke();c.restore();
  }
  c.restore();
}

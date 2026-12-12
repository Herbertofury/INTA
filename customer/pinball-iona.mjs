// Iona Vale, salvage pilot. Face and glove topology from Blender Studio's
// human base meshes. All sculpted suit, hair and avionics are local to INTA.
export async function pilotSurfaces(signal){
  const response=await fetch(new URL('./assets/pinball/iona.bin',import.meta.url),{signal});
  if(!response.ok)throw Error('Pilot mesh unavailable');
  return readSurfaces(await response.arrayBuffer());
}
export function readSurfaces(file){
  const view=new DataView(file);
  if(view.getUint32(0)!==0x494f4e31)throw Error('Unrecognized pilot mesh');
  const parts=[];
  let cursor=4;
  for(let p=0;p<4;p++){
    const count=view.getUint32(cursor,true),length=view.getUint32(cursor+4,true);
    cursor+=8;
    if(count>20000||!count||length%3||cursor+count*6+length*2>file.byteLength)throw Error('Invalid pilot surface');
    const points=new Int16Array(file,cursor,count*3);
    cursor+=count*6;
    const indices=new Uint16Array(file,cursor,length);
    if(indices.some(i=>i>=count))throw Error('Invalid pilot triangles');
    cursor+=length*2;
    parts.push({points,indices});
  }
  if(cursor!==file.byteLength)throw Error('Incomplete pilot mesh');
  return parts;
}
function adapt({points,indices},fn){
  const vertices=[];
  for(let i=0;i<points.length;i+=3)vertices.push(fn(points[i]/125,points[i+1]/125,points[i+2]/125));
  return {vertices,indices};
}
function gaussian(x,y,w,h){return Math.exp(-(x*x/(w*w)+y*y/(h*h)));}
function silk(points,n=4){
  const smooth=[];
  for(let j=0;j<points.length-1;j++){
    const a=points[Math.max(0,j-1)],b=points[j],c=points[j+1],d=points[Math.min(j+2,points.length-1)];
    for(let k=0;k<n;k++){
      const t=k/n;
      smooth.push(b.map((p,i)=>p+.5*t*(c[i]-a[i]+t*(2*a[i]-5*p+4*c[i]-d[i]+t*(3*(p-c[i])+d[i]-a[i])))));
    }
  }
  return [...smooth,points.at(-1)];
}
function bareFace(b,model){
  const {oval,cord,raw,mix}=b;
  // Straighten the bridge slightly, widen the palpebral opening and taper
  // the cheek. Both eyes follow exactly the same local sculpt.
  function shape(x,y,z){
    const q=Math.abs(x);
    const lid=gaussian(q-33,y,21,12);
    const jaw=gaussian(q-48,y+72,34,38);
    return [x*(1-.089*jaw),y*(1+.32*lid),
      z+5*gaussian(q,y+32,12,19)-2*gaussian(q,y+97,38,18)];
  }
  const {vertices,indices}=adapt(model[0],shape);
  // Close the neck extraction boundary into the flexible collar.
  const edges=new Set(),cnt=vertices.length;
  for(let i=0;i<indices.length;i+=3){
    for(let k=0;k<3;k++){
      const a=indices[i+k],b=indices[i+(k+1)%3];
      if(vertices[a][1]>-91||vertices[b][1]>-91)continue;
      if(!edges.delete(b*cnt+a))edges.add(a*cnt+b);
    }
  }
  const joins=[],bridge=new Map();
  const extend=i=>{
    if(!bridge.has(i)){
      const [x,,z]=vertices[i];
      bridge.set(i,vertices.length);vertices.push([x*.79,-170,z*.75+9]);
    }
    return bridge.get(i);
  };
  for(const e of edges){
    const a=Math.floor(e/cnt),b=e%cnt;
    joins.push(b,a,extend(a),b,extend(a),extend(b));
  }
  raw(vertices,[...indices,...joins],(x,y,z)=>{
    const u=Math.abs(x);
    const cheek=gaussian(u-41,y+31,22,14);
    const socket=gaussian(u-33,y-5,20,10);
    const lipstick=gaussian(u,y+67,32,8);
    const lip=z< -80?Math.min(1,Math.max(0,1.3-Math.pow(u/20,2)-Math.pow((y+67-.95*Math.sin(.35*u))/9.4,2))):0;
    let c=mix('complexion','lip',.31*cheek+.19*lipstick+.12*gaussian(u,y+32,21,9));
    c=mix(c,'seal',.48*socket+.19*gaussian(u,y+43,11,3)+.22*gaussian(u,y+88,26,6));
    if(lip)c=mix(c,'lip',lip*(y< -69?.82:1));
    if(lip&&Math.abs(y+67+1.6*Math.cos(u*.1))<1.5)c=mix(c,'shadow',.81);
    return c;
  });
  const verticesOnFace=vertices;
  for(const [n,a] of [[1,1],[2,-1]]){
    const {vertices,indices}=adapt(model[n],shape);
    raw(vertices,indices,'white');
    const x=a*32.55;
    oval(x,.6,-72.03,5.68,6.53,1.6,'lash',24);
    oval(x,.44,-72.44,5.09,6.03,1.59,(i)=>mix('gold','iris',i/6+.23),24);
    oval(x,1,-73.73,2.81,3.57,.52,'black');
    oval(x-1.65,3.55,-74.58,1.12,1.35,.95,'glint',8,6);
    oval(x+2.53,-2.56,-74.24,.45,.5,.37,'glint',8,6);
    function line(points,c='lash'){cord(silk(points.map(([u,v,w,r])=>[a*u,v,w,r])),1,c,8,.84);}
    line([[17,0,-70,.15],[22,3.1,-72,.57],[26,5.3,-72.68,.94],[32,6.27,-72.77,1.01],[37,6.12,-72.35,1.24],[42,4.3,-70.1,1.31],[46,2.4,-68.33,1.41],[50,4.6,-65.22,.24]]);
    line([[21,-1.8,-70.8,.08],[28,-4,-72.1,.32],[34,-4.4,-72.5,.35],[40,-3.35,-70,.48],[45,.2,-68.1,.55]]);
    for(let i=0;i<5;i++)line([[36+i*2,6-i*.69,-73+i,1],[38+i*2,7.5-i*.77,-73.6+i,.38],[39+i*2.38,8.1-i*.42,-74+i,.02]]);
    line([[13.8,13.3,-78.8,.84],[17,14.8,-78.8,2.1],[23,16.8,-77.37,2.48],[30,18.9,-76.94,2.4],[39,20.23,-75,1.95],[47,19.3,-70.7,1.38],[56,14.5,-65,.1]],'brow');
    // A few freckles around each cheek using the actual skin surface.
    for(let j=0;j<18;j++){
      const u=a*(14+((j*41+n*5)%30)),v=-21-((j*13+n*9)%14);
      let d=1e4,h=0;
      for(const [X,Y,Z] of verticesOnFace){
        if(Z> -65)continue;
        const q=(X-u)**2+(Y-v)**2;
        if(q<d){d=q;h=Z;}
      }
      oval(u,v,h-.27,.29+j%4*.118,.36+j%4*.11,.34,'taupe',6,3);
    }
  }
  cord([[-20,-67,-86,.01],[-14,-68,-91.1,.36],[-7,-69,-92.67,.81],[0,-69.18,-93.62,.91],[7,-69,-92.67,.81],[14,-68,-91.1,.37],[20,-67,-86,.01]],.55,'shadow',8,.77);
}

function hair(b){
  const {loft,oval}=b;
  const cord=(path,...args)=>b.cord(silk(path,4),...args);
  const cap=[
    [-101,64,57,53],[-62,81,78,35],[-14,86,94,13],[24,87,102,8],[56,80,93,5],
    [82,69,74,4],[102,48,53,7],[113,27,33,7],[118,2,2,12]
  ];
  loft(cap,'fibre',48,-Math.PI,Math.PI,([x,y,z],a,i)=>{
    const mask=Math.pow(Math.max(0,Math.cos(a)),.31);
    return [x, y+mask*[140,109,69,34,5,0,0,0,0][i], z+mask*[28,15,8,9,0,0,0,0,0][i]];
  });
  // Combed strands splay out from the short side part and tuck behind
  // the acoustic pads. A smooth taper prevents flat card edges in profile.
  const shades=['auburn','braid','fibre','braid','auburn','braid'];
  for(const a of [-1,1]){
    for(let j=0;j<16;j++){
      const q=j/15,offset=Math.sin(j*4);
      const path=[
        [-19+q*34,84+26*Math.sin(q*3),-70+q*126,8],
        [a*(31+q*26),95-q*14+8*Math.sin(q*2.7)+offset,-64+q*133,13],
        [a*(62+q*5),84-q*17,-51+q*138,14],
        [a*(79-q*9),61-q*35,-25+q*135,12],
        [a*(84-q*36),30-q*36,15+q*100,10],
        [a*52,16-q*26,95,1]
      ];
      cord(path,7,shades[j%6],9,.85);
      if(j%3===0)cord(path.map(([x,y,z,r])=>[x+a*r*.62,y+r*.63,z-r*.33,1]),.9,'strand',5);
    }
    for(let j=0;j<7;j++){
      const p=j/6,sign=a>0?1:0;
      const strand=[
        [-19,81+p*8,-63+p*21,6],
        [a*(7+27*p),74+p*14,-82+16*p,10],
        [a*(22+28*p),62+p*18,-89+p*14,12],
        [a*(37+20*p),50+p*8,-86+p*7,10],
        [a*(55+10*p),36+p*4,-74+9*p,9],
        [a*(63+12*p),9,-61+p*22,7],
        [a*(65+11*p),-27-p*14,-57+p*34,5],
        [a*(61+20*p),-48-55*p,-31+p*14,1],
        [a*(57+26*p),-56-55*p,-35+p*13,.15]
      ];
      if(!sign)strand[1][0]-=17;
      cord(strand,6,shades[(j+2)%6],10,.82);
      cord(strand.map(([x,y,z,w])=>[x,y,z-w*.83,w*.072]),.48,'strand',5);
    }
    for(let j=0;j<3;j++){
      const v=3*j;
      cord([[a*70,58,-41,1],[a*69,26,-64,1],[a*(68+v),-5,-61,.7],[a*66,-52-v,-53,.72],[a*(48+v),-81,-63,.08]],1,'braid',6);
    }
  }
  for(let j=0;j<5;j++)cord([[-23,89,-61,7],[-16+2*j,64+j*2,-97,6],[0+3*j,45+j*2,-95,4],[19+j*3,36+j*2,-85,2],[31+j*3,33+j,-79,.13]],2,shades[j],8);
  oval(0,58,112,48,42,44,'braid');
  // Crown guard between the swept hair and the comms harness.
  cord([[-96,42,4,10],[-71,85,4,8],[-40,113,4,7],[0,122,4,7],[40,113,4,7],[71,85,4,8],[96,42,4,10]],8,'iron',10,2.1);
  cord([[-94,46,-8],[-70,87,-8],[-40,117,-8],[0,125,-8],[40,117,-8],[70,87,-8],[94,46,-8]],2.8,'gold');
}

export function helmet(tailor,parent,model,closed=false){
  const b=tailor.joint(parent,'Iona / helmet',0,482,-14),{plaque,oval,loft,cord}=b;
  if(model&&!closed){
    bareFace(b,model);
    hair(b);
  }else{
    oval(0,3,5,111,133,127,'bone',32,18);
    oval(0,1,-39,106,101,111,'black',32,18);
    oval(0,3,-42,102,92,112,(i,j)=>b.mix('screen','chrome',Math.pow(Math.max(0,i/17-.18),3)),40,24);
    cord([[-83,50,-85],[-64,62,-111],[-33,68,-121],[0,69,-122],[33,68,-121],[64,62,-111],[83,50,-85]],2,'ice');
    cord([[-84,-47,-87],[-58,-65,-110],[0,-79,-101],[58,-65,-110],[84,-47,-87]],3,'brass');
  }
  // Independent seal ring and mechanically suspended ear capsules.
  loft([[-107,83,94,36],[-88,99,111,25],[-57,106,114,25],[4,106,118,24],[19,100,114,22]],
    'black',28,.78,Math.PI*2-.78);
  for(const a of [-1,1]){
    const side=(x,y,z,h,w,d,c)=>oval(x*a,y,z,h,w,d,c,20,13);
    side(91,-9,4,27,62,48,'iron');
    side(99,-8,4,24,54,43,'bone');
    side(109,-9,3,19,43,35,'black');
    side(116,-10,3,14,36,30,'coral');
    side(119,-10,3,13,29,24,'brass');
    side(122,-10,3,12,25,21,'seal');
    side(125,-10,3,11,18,15,'ice');
    side(129,-10,3,8,11,9,'bright');
    const line=(p,r,c)=>cord(p.map(([x,y,z])=>[a*x,y,z]),r,c);
    line([[88,-44,-25],[77,-79,-37],[68,-97,-22],[60,-119,2]],9,'bone');
    line([[95,-45,-25],[87,-78,-37],[75,-96,-22],[68,-110,-2]],2,'gold');
    line([[104,17,4],[99,52,12],[82,74,48],[64,85,75],[33,89,101]],10,'iron');
    line([[110,17,4],[104,52,12],[88,74,48],[69,85,75],[33,89,105]],5,'coral');
    plaque(a*110,-34,37,21,37,24,'porcelain',-.18*a);
    for(let i=0;i<3;i++)plaque(a*121,-39+i*7,33,2,3,14,'black');
    plaque(a*84,-7,67,36,65,28,'iron',.1*a);
    plaque(a*84,-6,81,24,51,4,'ice',.1*a);
  }
  cord([[-106,-40,-23],[-91,-65,-56],[-79,-71,-83],[-62,-72,-99],[-48,-74,-103]],3.3,'black');
  oval(-47,-74,-103,13,6,7,'iron');oval(-47,-74,-109,7,3,3,'ice');
  const head=b.seal();
  const tail=[];
  if(model&&!closed){
    const cinch=tailor.joint(head,'Hair clasp',0,62,123);
    cinch.oval(0,5,6,38,36,32,'brass');cinch.oval(0,8,16,39,34,32,'coral');
    cinch.plaque(0,9,45,22,13,4,'ice');
    let pivot=cinch.seal();
    for(let j=0;j<8;j++){
      const g=tailor.joint(pivot,'Braid '+j,0,j?-54:0,j?0:27);
      const w=34-2.6*j;
      for(let i=0;i<3;i++){
        const a=i*2*Math.PI/3;
        const l=Array.from({length:8},(_,k)=>{
          const q=a+k*.152+j*.921,r=w*.52;
          return [Math.sin(q)*r,-k*9+4,Math.cos(q)*r,j===7?w*(1-k/7)*.69:w*.64];
        });
        g.cord(l,w*.6,i===1?'auburn':'braid',10);
        g.cord(l.map(([x,y,z,r])=>[x*1.9,y,z*1.9,r*.09]),1,'strand',5);
      }
      if(j===6)g.loft([[-48,w+3,w+3],[-43,w+6,w+6],[-18,w+6,w+6],[-14,w+3,w+3]],i=>i===2?'bright':'brass',14);
      pivot=g.seal();tail.push(pivot);
    }
  }
  return {head,tail};
}

// Glove fingers follow a curved knuckle path. The two poses share vertex
// topology, so a grip change never requires more network or model work.
export function glove(tailor,parent,a,data,closed=false,y=-248){
  const b=tailor.joint(parent,a>0?'Right glove':'Left glove',0,y,0);
  const {raw,cord,loft,oval,plaque}=b;
  if(data){
    const {vertices,indices}=adapt(data[3],(x,v,z)=>{
      const t=Math.max(0,-v-99-(x>65?17:0));
      const k=closed?.025:.006;
      const q=t*k;
      const len=(1-Math.cos(q))/k;
      const Y=v+t-Math.sin(q)/k-(z-4)*Math.sin(q);
      const X=(z-4)*Math.cos(q)+8-len;
      const thumb=Math.max(0,(x-49)/44);
      return [a*(X*.94-thumb*(closed?46:9)),Y*.94,-x*.93+(closed?33:3)*thumb];
    });
    raw(vertices,indices,(x,y,z)=>y> -96?'weave':Math.abs(x)>13?'pad':'stretch');
  }
  loft([[-108,17,27],[-87,26,49],[-59,28,47],[-27,31,38],[-4,29,37],[28,32,39]],'weave',14);
  plaque(25*a,-56,0,18,62,73,'iron');
  plaque(31*a,-57,0,14,51,65,'bone');
  plaque(38*a,-57,0,4,31,30,'coral',0,.14);
  for(let j=0;j<4;j++){
    const z=-33+j*21;
    oval(a*21,-91,z,13,16,11,'iron',10,6);
    oval(a*29,-95,z,7,10,8,'porcelain',10,6);
    // Ceramic knuckles. The nylon glove continues under every segment.
    const X=a*(closed?-27:2),bottom=(closed?-153:-177)+Math.abs(j-1)*10;
    const p=[a*21,-94,z],m=[a*(closed?21:20),-115,z],e=[a*(closed?3:15),closed?-140:-139,z],tip=[X,bottom,z];
    cord([p,m,e,tip],[11,11,10,8][j],'weave',9);
    for(const [v,w] of [[m,10],[e,9],[tip,7]])oval(...v,w,w,w,v===tip?'pad':'iron',8,5);
    cord([p,m],9,'coral',8);cord([m,e],7,'pad',8);
    if(!data)oval(...tip,6,9,7,'black',10,5);
  }
  cord([[0,-47,-35],[-a*12,-75,-54],[-a*31,-96,-57],[-a*46,-119,-41]],13,'pad',10);
  oval(-a*23,-86,-56,13,17,12,'bone',10,5);
  // Flexible pressure cuff.
  for(let j=0;j<3;j++){
    const h=-22+j*12;
    loft([[h,32,38],[h+2,39,43],[h+10,39,43],[h+12,33,38]],j===2?'gold':'iron',16);
  }
  return b.seal();
}

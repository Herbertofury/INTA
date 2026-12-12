// Iona's EVA pressure garment, life-support stack and flight hardware.
// Mirrored fittings share the same joint-local design.
export function fitting(b,x,y,z,r=10,color='iron',side=1){
  b.oval(x,y,z,r,r,r*.52,color,12,6);
  b.oval(x,y,z+side*r*.38,r*.6,r*.6,r*.21,'black',8,6);
  b.plaque(x,y,z+side*r*.58,r*.68,r*.185,1,'bright',.47);
}
export function patch(b,x,y,z,size,flip=1){
  const coords=[[0,1.2],[.94,-.76],[-.94,-.76],[0,1.2]];
  for(let i=0;i<3;i++){
    const p=coords.slice(i,i+2).map(([u,v])=>[x+u*size*flip,y+v*size,z]);
    b.cord(p,size*.16,['coral','ice','gold'][i],8);
  }
  b.oval(x,y,z,size*.206,size*.206,size*.22,'spark',10,6);
}
export function body(tailor,root){
  const lower=tailor.joint(root,'Hip gasket'), {loft,plaque,oval,cord}=lower;
  loft([[-109,118,55],[-78,157,100,12],[-28,177,119,11],[24,177,117,6],
    [91,159,110],[148,131,97],[204,125,94],[262,149,112],[310,141,98]],
    i=>i===2?'stretch':'weave',32);
  // Segmented extension joints at the waist. The hard plates float above a
  // carbon undersuit that remains intact when the upper body twists.
  for(let j=0;j<4;j++){
    const y=92+j*34,w=151-j*7,d=107-j*4;
    loft([[y,w-2,d],[y+9,w+3,d+4],[y+28,w+2,d+1],[y+32,w-5,d-2]],
      i=>i===0?'black':j%2?'stretch':'pad',26,-1.03,1.03,([x,y,z],a)=>[x,y-16*Math.cos(a*2),z]);
  }
  for(const f of [-1,1]){
    cord([[f*73,39,-97],[f*71,131,-94],[f*50,189,-97],[f*70,248,-105]],4,'iron');
    cord([[f*68,52,101],[f*47,127,103],[f*58,175,93],[f*60,244,106]],6,'coral');
    for(let i=0;i<8;i++)plaque(f*(137-i*2),106+i*13,0,15,6,66,'pad',f*.13);
  }
  loft([[-6,170,122,5,0,.82],[0,179,128,5,0,.82],[53,176,125,5,0,.82],[59,166,121,5,0,.82]],'black',32);
  loft([[6,180,129,5,0,.82],[13,184,131,5,0,.82],[43,183,130,5,0,.82],[49,177,125,5,0,.82]],'iron',32);
  for(const a of [-1,1]){
    // Ceramic belt hooks, folded tool pouches and emergency pull tabs.
    plaque(a*81,28,-119,36,56,18,'brass',0,-a*.21);
    plaque(a*82,28,-126,17,38,12,'black',0,-a*.21);
    plaque(a*83,28,-133,10,19,8,'ice');
    plaque(a*179,-13,3,45,116,107,'black',-a*.11);
    plaque(a*195,-14,0,31,92,101,'coral',-a*.11);
    plaque(a*208,-14,0,14,71,66,'iron',-a*.11);
    for(let j=0;j<3;j++)plaque(a*206,-39+24*j,0,14,10,84,'brass',-a*.11);
    for(let j=0;j<2;j++){
      const x=(57+64*j)*a,z=125-25*j;
      plaque(x,12,z,59,82,49,'weave',0,a*(.18+j*.4));
      plaque(x,28,z+18,54,30,25,'pad',0,a*(.18+j*.4));
      plaque(x,14,z+29,14,29,7,'bright');
    }
  }
  plaque(0,23,-131,107,62,20,'black');
  plaque(0,23,-139,92,51,16,'bone');
  plaque(0,23,-148,59,40,8,'iron');
  patch(lower,0,22,-153,12);
  lower.seal();
  const b=tailor.joint(root,'Rib cage',0,196,0);
  b.loft([[-22,126,92],[34,145,112],[69,157,127,-5],[136,168,142,-8],[188,170,137,-3],
    [224,181,118,1],[263,202,101,3],[284,183,83,4],[305,106,67,8],[320,68,61]],
    i=>i<3?'stretch':'weave',32);
  const plate=[
    [13,131,115,-3],[35,145,134,-6],[104,169,156,-12],[150,180,153,-10],[204,186,134,-5],[254,191,108,0],[284,137,94,0],[292,92,83,2]
  ];
  const shape=([x,y,z],a,i)=>[x,y+Math.sin(Math.abs(a)*1.45)*(i<3?51:19),z];
  for(const a of [-1,1]){
    const start=a<0?-1.135:.018,end=a<0?-.018:1.135;
    b.loft(plate,(i,j)=>i<2?'edge':i===6?'porcelain':'bone',14,start,end,shape);
    b.loft(plate.map(([y,w,d,z])=>[y,w+3,d+4,z]),'coral',5,a<0?-.765:.605,a<0?-.605:.765,shape);
    b.cord([[a*6,17,-119],[a*6,47,-143],[a*6,106,-170],[a*6,151,-166],[a*6,213,-138],[a*6,279,-96]],4,'brass');
    b.cord([[a*108,56,-83],[a*136,118,-104],[a*143,177,-103],[a*135,236,-96],[a*139,274,-66],[a*146,297,-13],[a*144,271,74],[a*116,154,104]],14,'black');
    b.cord([[a*106,56,-91],[a*137,118,-112],[a*144,177,-111],[a*135,236,-105],[a*139,274,-75],[a*146,305,-13],[a*144,280,74],[a*116,160,113]],9,'pad');
    b.plaque(a*141,216,-114,43,40,19,'iron',-.18*a,-a*.43);
    b.plaque(a*144,214,-125,30,24,8,'gold',-.18*a,-a*.43);
    b.plaque(a*146,215,-129,16,16,7,'seal',-.18*a,-a*.43);
    for(let k=0;k<4;k++)b.plaque(a*(44-k*5),54+k*10,-155-k*4.2,32-k*4,5,6,'iron',.32*a);
    fitting(b,a*71,153,-152,7,'iron',-1);
    b.oval(a*168,168,13,22,96,75,'stretch');
    for(let k=0;k<7;k++)b.plaque(a*182,104+17*k,0,17,7,77,'black');
  }
  b.plaque(-68,202,-138,58,34,11,'weave',-.224,.37);
  for(let i=0;i<4;i++)b.plaque(-84+i*10,207-i*2.41,-139-i*4.1,5,16,6,i===0?'coral':'porcelain',-.24);
  b.plaque(56,182,-152,57,46,14,'black',.12,-.24);
  patch(b,55,181,-162,16);
  // The locking collar sits just below the jaw. Soft ribbed neck seal above.
  b.loft([[234,120,118],[269,123,119],[306,109,110],[341,88,94,6],[362,74,74,4],[388,64,66,4]],
    'black',32);
  for(let i=0;i<5;i++){
    const y=284+i*13.8,w=135-i*8.1;
    b.loft([[y,w-8,w-5,9],[y+4,w,w+3,9],[y+12,w-5,w-1,9]],i===0?'brass':i===2?'porcelain':'iron',32);
  }
  b.plaque(0,269,-128,56,43,22,'black');
  b.plaque(0,270,-141,36,20,6,'ice');
  // Two compact propellant bottles, radiator vanes and reactor spine.
  b.plaque(0,143,127,200,334,83,'weave');
  b.plaque(0,137,162,176,288,56,'coral');
  b.plaque(0,131,192,126,251,38,'black');
  b.plaque(0,129,207,88,229,17,'iron');
  b.plaque(0,217,218,63,45,8,'black');patch(b,0,215,224,17);
  for(let j=0;j<8;j++){
    b.plaque(0,54+j*18,215,73,15,13,'black');
    b.plaque(0,57+j*18,222,60,6,3,j>5?'ice':'bright');
  }
  for(const a of [-1,1]){
    b.cord([[a*78,306,48],[a*90,325,91],[a*138,295,142],[a*147,258,136]],12,'black');
    b.cord([[a*78,306,51],[a*90,333,91],[a*138,303,142],[a*156,258,136]],5,'brass');
    b.loft([[-2,21],[16,36],[54,35],[61,40],[236,39],[258,33],[270,21],[271,3]].map(([y,w])=>[y,w,w,134,126*a]),
      i=>i===3||i===4?'porcelain':i<3?'iron':'edge',18);
    for(let i=0;i<3;i++){
      const y=[46,181,225][i];
      b.loft([[y,38,38,134,a*126],[y+5,44,44,134,a*126],[y+21,44,44,134,a*126],[y+24,38,38,134,a*126]],i===1?'coral':'iron',18);
    }
    b.plaque(a*125,119,171,25,77,14,'black');
    b.plaque(a*125,119,179,10,68,6,'ice');
    b.oval(a*126,-3,134,19,5,19,'ember');
    b.cord([[a*126,34,134],[a*153,-16,139],[a*157,-71,129],[a*143,-120,90],[a*134,-175,78]],9,'iron');
  }
  return b.seal();
}

function jointPin(b,x,y,z,a,size){
  const ring=(r,d,col)=>b.oval(x+d*a,y,z,r*.32,r,r,col,13,8);
  ring(size,0,'iron');ring(size*.73,size*.18,'black');
  ring(size*.53,size*.27,'brass');ring(size*.32,size*.38,'ice');
}
function wrap(b,y,r,d,col,spacing=9){
  b.loft([[y-3,r,d],[y,r+4,d+4],[y+spacing,r+4,d+4],[y+spacing+3,r,d]],col,18);
}
export function leg(tailor,parent,a){
  const b=tailor.joint(parent,a>0?'Starboard hip':'Port hip',a*91,0,0);
  b.loft([[-438,50,56],[-409,61,68],[-375,62,67],[-329,64,73,-6],[-225,80,96,-9],[-144,86,109,-6],
    [-91,92,108,2],[-43,96,112,5],[2,90,100,0],[38,61,67,0]],i=>i<4?'weave':'stretch',24);
  b.oval(0,-416,-5,61,61,65,'black');
  for(let j=0;j<5;j++)wrap(b,-389+j*12,62+j*.7,69+j,'pad',4);
  const front=[
    [-328,58,73,-8],[-304,70,84,-7],[-238,82,98,-9],[-167,88,110,-8],
    [-122,94,114,-6],[-89,90,114,0]
  ];
  const bend=([x,y,z],angle,i)=>[x,y+(i<=1?23:34)*Math.sin(angle)*a,z];
  b.loft(front,i=>i===1?'edge':'bone',17,-1.34,1.34,bend);
  for(const s of [-1,1]){
    b.loft(front.map(([y,w,d,z])=>[y,w+3,d+3,z]),s*a>0?'coral':'edge',4,s<0?-.88:.72,s<0?-.72:.88,bend);
  }
  b.plaque(a*43,-178,-100,32,56,12,'weave',.1*a,-.43*a);
  for(let j=0;j<3;j++)b.plaque(a*47,-192+j*12,-106,24,5,6,j?'porcelain':'gold',0,-.48*a);
  b.cord([[a*54,-388,17],[a*68,-327,42],[a*78,-256,44],[a*93,-210,26],[a*93,-91,24]],6,'iron');
  for(const [y,r,d] of [[-144,91,121],[-233,85,108]]){
    wrap(b,y,r,d,'black',20);wrap(b,y+4,r+2,d+2,'pad',9);
  }
  b.plaque(a*93,-179,5,37,141,101,'iron',a*.055);
  b.plaque(a*108,-176,5,29,110,90,'weave',a*.055);
  b.plaque(a*117,-158,5,17,55,80,'coral',a*.055);
  b.plaque(a*120,-189,5,17,38,25,'brass',a*.055);
  b.plaque(0,-193,101,105,98,21,'black');
  b.plaque(0,-191,114,78,83,8,'pad');
  b.plaque(0,-183,119,20,46,6,'ice');
  b.plaque(0,-182,124,10,33,4,'screen');
  const hip=b.seal();
  const k=tailor.joint(hip,'Knee',0,-419,0);
  k.loft([[-410,44,51,8],[-344,44,53,4],[-265,46,57,7],[-187,56,70,16],[-123,63,73,7],[-44,62,61],[8,52,54]],'weave',20);
  jointPin(k,a*55,4,0,a,37);
  k.oval(0,-13,-54,64,75,42,'iron');
  k.oval(0,-11,-66,57,67,35,'bone');
  k.plaque(0,-11,-96,58,58,20,'edge');
  k.plaque(0,-11,-105,43,43,8,'coral',.785);
  for(let j=0;j<3;j++)k.plaque(0,-20+9*j,-110,26,3,6,'weave');
  const shin=[[-348,41,48,0],[-328,52,60,0],[-213,56,62,-1],[-112,66,76,2],[-84,61,73,1],[-69,57,69]];
  k.loft(shin,i=>i===1?'edge':'bone',20,-1.858,1.858,([x,y,z],q,i)=>[x,y+(i<3?4:28)*Math.cos(q),z]);
  k.cord([[0,-343,-50],[0,-260,-63],[0,-157,-72],[0,-70,-81]],7,'iron');
  k.cord([[0,-321,-59],[0,-240,-70],[0,-99,-82]],2.8,'ice');
  k.plaque(0,-173,68,80,157,34,'iron');k.plaque(0,-170,84,65,150,24,'coral');
  for(let i=0;i<6;i++)k.plaque(0,-207+17*i,97,44,8,7,'black');
  for(const s of [-1,1]){
    k.cord([[s*38,-352,28],[s*51,-237,29],[s*62,-161,39],[s*64,-70,20]],7,'black');
    k.cord([[s*42,-339,34],[s*51,-222,37],[s*62,-156,50],[s*64,-79,29]],3,'brass');
  }
  wrap(k,-338,54,60,'coral',20);
  for(let i=0;i<3;i++)wrap(k,-379+i*13,49,58,'black',6);
  const knee=k.seal();
  const foot=tailor.joint(knee,'Mag boot',0,-388,0);
  foot.loft([[-95,46,116,-54,0,.69],[-81,57,134,-59,0,.68],[-59,57,136,-59,0,.7],
    [-39,56,128,-55,0,.7],[-18,54,91,-22],[18,51,69,-5],[52,51,59,4],[74,40,52,6]],i=>i<3?'black':'pad',23);
  foot.loft([[-85,57,132,-58,0,.6],[-72,59,138,-59,0,.6],[-51,58,136,-59,0,.62],
    [-26,54,125,-54,0,.64],[-21,47,117,-54,0,.68]],i=>i===0?'iron':i===1?'brass':'bone',20,-1.61,1.61);
  foot.plaque(0,-65,51,116,51,61,'black');foot.plaque(0,-34,56,106,49,64,'iron');
  foot.plaque(0,-46,88,77,11,9,'ice');
  for(let j=0;j<5;j++)foot.plaque(0,-15+j*10,-123+j*14,99,11,27,j===3?'coral':'weave');
  for(let j=0;j<5;j++)foot.plaque(0,-89,-145+j*24,99,11,13,'iron');
  jointPin(foot,a*50,13,0,a,29);
  return {hip,knee,ankle:foot.seal()};
}

export function arm(tailor,parent,a){
  const b=tailor.joint(parent,'Outer arm',a*193,244,-2);
  b.loft([[-303,39,46],[-278,46,52],[-210,53,56],[-116,59,68],[-42,65,73],[4,65,61],[51,48,50],[64,12,12]],'stretch',20);
  b.oval(0,-276,0,47,48,49,'black');
  for(let j=0;j<5;j++)wrap(b,-256+j*12,47+j*1.32,55,'weave',5);
  wrap(b,-187,55,60,'brass',11);
  wrap(b,-156,58,69,'weave',25);
  b.plaque(a*57,-142,-9,26,75,77,'iron');
  b.plaque(a*69,-140,-6,12,56,61,'bone');
  for(let j=0;j<3;j++)b.plaque(a*76,-157+j*14,0,4,6,36,j===0?'coral':'black');
  b.loft([[-103,65,76,0,a*9],[-82,74,87,0,a*9],[-68,78,96,-3,a*11],[-63,79,97,-3,a*11],[-39,82,100,-3,a*12],[-35,82,101,-3,a*12],[23,81,97,-3,a*12],[54,73,85,-2,a*9],[69,51,57,-1,a*6],[78,4,4]],
    i=>i===0?'black':i<3?'iron':i<5?'coral':'bone',22,-Math.PI,Math.PI,([x,y,z])=>[x,y-.243*x*a,z]);
  b.plaque(a*37,0,-93,63,38,14,'black',-.19*a,-.4*a);
  b.plaque(a*39,-2,-99,54,20,11,'iron',-.19*a,-.4*a);
  b.plaque(a*40,1,-104,39,8,8,'ice',-.19*a,-.4*a);
  jointPin(b,a*87,-23,0,a,36);
  for(let j=0;j<3;j++)b.plaque(a*36,11-12*j,89,45,6,15,'weave',.13*a,a*.36);
  b.cord([[42*a,-143,46],[55*a,-78,62],[27*a,-54,92],[-28*a,-46,86]],4,'brass');
  const shoulder=b.seal();
  const k=tailor.joint(shoulder,'Elbow',0,-277,0);
  jointPin(k,42*a,0,0,a,29);
  k.oval(0,-21,31,52,62,38,'iron');
  k.loft([[-249,34,37],[-218,40,47],[-128,46,51],[-79,54,63],[-41,49,51],[8,36,44]],'weave',20);
  k.loft([[-211,41,46],[-193,46,51],[-93,60,67],[-66,61,69],[-35,54,55]],i=>i===0?'edge':i===1?'coral':'porcelain',20);
  k.plaque(a*51,-118,0,24,131,74,'black',-.09*a);
  k.plaque(a*65,-119,0,13,120,58,'coral',-.09*a);
  k.plaque(a*74,-119,0,7,81,32,'screen',-.09*a);
  k.plaque(a*78,-123,0,5,62,12,'ice',-.09*a);
  for(let j=0;j<5;j++)k.plaque(0,-89-j*18,61-j*3,47,7,9,'iron');
  wrap(k,-237,41,45,'iron',18);wrap(k,-218,42,46,'ice',5);
  return {shoulder,elbow:k.seal()};
}

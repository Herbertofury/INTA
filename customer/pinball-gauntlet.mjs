// Tool heads connect to the same wrist socket. Distances are in sleeve
// space, longitudinal axis -Z, temperatures and charge come from the run.
const graphite='#0b1625',alloy='#28384f',ceramic='#fff0d1',titanium='#91a8bc',gold='#d6843c';
const tau=Math.PI*2;
export const skins={pulse:'#00747b',lance:'#e17d24',fan:'#ae372d',bank:'#aa2867',chain:'#395ec5'};

export function attachment(b,d,t,col,fire){
  const {piece,pose,bar}=b,name=d.weapon,skin=skins[name],height=.056;
  const pump=fire*(.056+d.zoom*.027);
  const plate=(x,z,h,w,H,l,c,roll=0,yaw=0,finish='metal')=>
    pose('shell',x,z,h,w,H,l,c,finish,0,yaw,roll);
  const cyl=(x,z,h,r,l,c,finish='metal',shape='stud')=>pose(shape,x,z,h,r,l,r,c,finish,Math.PI/2);
  const band=(x,z,h,r,c,finish='light')=>pose('ring',x,z,h,r,r,r,c,finish,Math.PI/2);
  const flare=(x,z,h,r)=>{
    if(!d.heat)return;
    const burst=r*d.heat;
    pose('plane',x,z-.042,h,burst,1,burst,col,'bloom',Math.PI/2);
    piece('sphere',x,z-.067,h,burst*.094,burst*.094,burst*.11,'#fff6d9','light');
  };
  const collar=(z,r,color=alloy)=>{
    cyl(0,z,height,r,.05,color);
    cyl(0,z+.024,height,r*.98,.015,graphite);
    band(0,z+.032,height,r*.922,col);
  };
  function rails(r,z,n,angle,len,h=height){
    for(let i=0;i<n;i++){
      const a=i*tau/n+angle,x=Math.sin(a),y=Math.cos(a);
      plate(r*x,z,h+r*y,.07,.041,len,i%2?ceramic:skin,-a);
      plate((r+.022)*x,z,h+(r+.022)*y,.045,.013,len*.76,graphite,-a);
      plate((r+.03)*x,z+len*.08,h+(r+.03)*y,.014,.005,len*.43,col,-a,0,'light');
    }
  }
  // Raised serial marks and latches, visible even on the compact heads.
  for(const k of [-1,1]){
    for(let j=0;j<3;j++){
      plate(.146*k,-.332+j*.024,.125,.027,.009,.011,graphite,-k*.27);
    }
    for(const z of [-.34,-.202]){
      piece('stud',.113*k,z,.157,.009,.009,.009,alloy);
      piece('box',.113*k,z,.163,.009,.001,.002,titanium);
    }
    plate(k*.106,-.219,.156,.062,.017,.019,skin,-k*.27);
    plate(k*.099,-.233,.16,.062,.019,.007,gold,-k*.27);
    plate(k*.146,-.52+pump,.079,.038,.105,.091,alloy,k*-.1);
  }
  if(name==='lance'){
    // Long ceramic rails slide around a three-stage compressor.
    const tip=-1.083+pump*1.3;
    cyl(0,-.758,height,.072,.574,graphite);
    for(let j=0;j<8;j++){
      const z=-.51-j*.063+pump;
      cyl(0,z,height,.083,.029,j%2?skin:alloy);
      band(0,z-.017,height,.082,col);
    }
    for(const k of [-1,1]){
      plate(.119*k,-.76+pump*.42,.064,.064,.143,.57,ceramic);
      plate(.123*k,-.779+pump*.42,.123,.061,.047,.477,skin);
      plate(.112*k,-.807,.148,.028,.011,.34,graphite);
      plate(.112*k,-.807,.154,.012,.005,.33,col,0,0,'light');
    }
    collar(tip+.04,.143,skin);cyl(0,tip-.021,height,.088,.112,alloy);
    band(0,tip-.056,height,.085,ceramic,'metal');
    // A moving pressure dial shows the time left until the next pulse.
    plate(0,-.412,.229,.085,.062,.155,graphite);
    cyl(0,-.457,.28,.063,.216,skin);
    cyl(0,-.37,.28,.075,.081,alloy);
    cyl(0,-.33,.28,.063,.013,graphite);
    cyl(0,-.319,.28,.046,.013,'#341918','light','can');
    band(0,-.321,.28,.047,gold);
    for(let i=0;i<11;i++){
      const q=-2.3+i*.46;
      plate(Math.sin(q)*.036,-.309,.28+Math.cos(q)*.036,.0035,.009,.003,i<8?col:'#f84f25',-q,0,'light');
    }
    const a=1.97-Math.max(0,d.cool)*11.24;
    bar(0,-.302,.28,.033*Math.sin(a),-.302,.28+.033*Math.cos(a),.004,.005,'#ffffd8','light');
    cyl(0,-.301,.28,.006,.003,gold,'light');
    flare(0,tip-.058,height,.99);
  }else if(name==='fan'){
    // Five independent petals, opening to show the same spread as the shot.
    const wide=1-.46*d.zoom;
    plate(0,-.531+pump,.071,.462,.193,.172,skin);
    plate(0,-.575+pump,.167,.429,.038,.064,graphite);
    for(let i=-2;i<=2;i++){
      const a=i*.094*wide,z=-.641+pump-.035*(2-Math.abs(i));
      const x=i*(.091+.021*fire),h=.065+.02*(2-Math.abs(i));
      pose('stud',x,z,h,.056,.255,.056,alloy,'metal',Math.PI/2,-a);
      plate(x,z,h+.054,.079,.039,.208,i%2?ceramic:skin,0,-a);
      plate(x,z+.025,h+.074,.03,.006,.127,graphite,0,-a);
      plate(x,z+.025,h+.078,.018,.005,.093,col,0,-a,'light');
      band(x,z-.05,h,.063,col);band(x,z-.078,h,.063,ceramic,'metal');
      flare(x,z-.127,h,.49);
    }
    for(const k of [-1,1])plate(.241*k,-.558+pump,.072,.048,.148,.181,ceramic,k*-.32,-k*.19);
  }else if(name==='bank'){
    // A faceted crystal hangs between two split hexagonal housings.
    cyl(0,-.65,height,.056,.366,col,'light');
    for(const k of [-1,1]){
      plate(k*.145,-.626+pump*.47,.002,.046,.147,.435,skin,k*.38);
      plate(k*.156,-.624,.072,.044,.03,.39,ceramic,k*.38);
      plate(k*.123,-.698,.076,.009,.012,.25,col,k*.38,0,'light');
    }
    pose('gem',0,-.641,height+.037,.15,.39,.162,'#eb439c','prism',Math.PI/2,t*.14,t*.58);
    for(let n=0;n<3;n++){
      const z=-.571-n*.09+pump*(n-1);
      pose('ring',0,z,height+.034,.161,.094,.161,n===1?col:ceramic,n===1?'light':'metal',Math.PI/2,.25*Math.cos(t+n*2),0);
    }
    collar(-.528,.168,skin);collar(-.826+pump*.37,.156,skin);
    rails(.134,-.812,6,t*.43,.116);
    flare(0,-.862+pump*.37,height,.74);
  }else if(name==='chain'){
    // Independent induction fork with a visible arc between the contacts.
    for(const k of [-1,1]){
      const x=k*(.144+fire*.043),y=.067;
      bar(k*.071,-.43,y,x,-.605,y,.128,.119,alloy);
      cyl(x,-.719+pump,y,.072,.306,skin);
      for(let i=0;i<6;i++){
        const z=-.568-i*.049+pump;
        cyl(x,z,y,.081,.03,i%2?ceramic:alloy);
        band(x,z+.017,y,.084,col);
      }
      plate(x,-.619+pump,y+.086,.043,.031,.187,skin);
      cyl(x,-.887+pump,y,.054,.138,titanium);
      piece('sphere',x,-.951+pump,y,.041,.041,.041,col,'light');
      flare(x,-.959+pump,y,.64);
    }
    const at=j=>[(.144+fire*.043)*(j/4-1),-.949+pump,.067+Math.sin(j*3.14159/8)*Math.cos(t*31+j*24)*.058];
    for(let j=0;j<8;j++)bar(...at(j),...at(j+1),.013,.008,'#ebffff','light');
    collar(-.55,.133);band(0,-.582,height,.118,col);
  }else{
    // The standard pulse coil advances the ceramic vanes once per discharge.
    const span=-.808+pump,angle=t*.24+fire*.47;
    cyl(0,-.664,height,.093,.382,graphite);
    for(let i=0;i<7;i++){
      const z=-.50-(.297-pump)*i/6;
      cyl(0,z,height,.104,.022,i%2?skin:alloy);
      band(0,z+.016,height,.102,col);
    }
    rails(.127,-.649+pump,5,angle,.31);
    collar(span,.143,skin);
    cyl(0,span-.047,height,.11,.09,graphite);band(0,span-.066,height,.108,col);
    flare(0,span-.101,height,.79);
  }
}

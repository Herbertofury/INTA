// Cut-glass inlay shared by the science deck and its interior. A layered
// reflection, keyed to the actual view direction, keeps the silhouettes
// legible without a screen-space refraction buffer.
export function sapphire(T){
  return new T.ShaderMaterial({
    vertexShader:`
    varying vec3 local;
    varying vec3 facing;
    varying vec3 eye;
    varying vec3 pigment;
    void main(){
      vec4 p=instanceMatrix*vec4(position,1.);
      vec4 mv=modelViewMatrix*p;
      eye=-mv.xyz;
      local=position;
      mat3 basis=mat3(instanceMatrix);
      vec3 inv=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
      facing=normalMatrix*(basis*(normal/max(inv,vec3(.00001))));
      pigment=instanceColor;
      gl_Position=projectionMatrix*mv;
    }`,
    fragmentShader:`
    varying vec3 local;
    varying vec3 facing;
    varying vec3 eye;
    varying vec3 pigment;
    void main(){
      vec3 n=normalize(facing);
      vec3 ray=normalize(eye);
      vec3 reflected=reflect(-ray,n);
      float cosV=abs(dot(n,ray));
      float edge=pow(1.-clamp(cosV,0.,1.),3.);
      float h=local.y+.5;
      float rip=local.x+.6*local.z+h;
      float facet=.5+.5*reflected.x;
      vec3 fire=mix(vec3(.04,.16,.57),pigment,.45+.41*reflected.y);
      vec3 light=mix(vec3(.13,.07,.34),vec3(.43,.89,1.),smoothstep(.05,.99,facet));
      vec3 col=mix(fire*.25,light,.54*(h*h));
      float split=fract(rip*.93+reflected.y*.39);
      col+=fire*.28*smoothstep(.18,.22,split);
      col+=vec3(.39,.31,.52)*smoothstep(.72,.74,split)*.25;
      col+=vec3(.74,.46,.83)*edge;
      col+=vec3(.46,.98,1.)*(1.-smoothstep(.0,.045,abs(split-.68)))*.44;
      col+=vec3(1.,.23,.38)*pow(abs(h-.56)*1.84,4.)*.49;
      col+=pow(max(0.,dot(reflected,normalize(vec3(.4,.84,.51)))),27.)*1.88;
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`
  });
}
const tau=2*Math.PI,ink='#171331',silver='#cbd6fa',purple='#6c509b',pink='#ff63ab',ice='#62edff';
export function resonator(b,x,z,y,r,H){
  const {piece,disc,ring,bar,pose,glow}=b;
  piece('stud',x,z,y+.011,r*1.08,1.14,r*1.08,ink);
  disc(x,z,y+.61,r*1.01,.16,silver,'metal','stud');
  ring(x,z,y+.7,r*.939,ice);
  piece('jet',x,z,y+1,r*.96,.48,r*.96,'#674b93');
  ring(x,z,y+1.19,r*.954,pink);
  const center=y+(H-.02)*.5;
  piece('stud',x,z,center,r*.64,H-.06,r*.64,'#302857');
  piece('gem',x,z,center,r*.912,(H-1.6)*.91,r*.912,'#8d45fe','prism');
  const count=6;
  for(let j=0;j<count;j++){
    const a=j*tau/count;
    const at=(q,h)=>[x+r*Math.cos(a)*q,z+r*Math.sin(a)*q,y+h];
    bar(...at(.97,.66),...at(.95,H*.76),.136,.15,ink);
    bar(...at(.82,1.18),...at(1.014,H*.29),.25,.27,silver);
    bar(...at(1.015,H*.29),...at(.77,H*.46),.18,.16,purple);
    bar(...at(1.032,H*.31),...at(.78,H*.46),.051,.147,j%2?ice:pink,'light');
    bar(...at(.993,H*.34),...at(.944,H*.71),.042,.063,'#bb7cfe','light');
    bar(...at(.933,H*.78),...at(1.6,H-.29),.24,.34,purple);
    bar(...at(.91,H*.81),...at(.68,H-.21),.21,.16,silver);
    pose('gem',...at(.96,H*.29),.155,.68,.173,ice,'prism',0,-a);
    pose('gem',...at(1.034,1.31),.168,.62,.168,j%2?ice:pink,'prism',0,-a);
  }
  for(const [u,h] of [[.8,.12],[.77,.16],[.7,.2],[.76,.82],[.9,.94]]){
    disc(x,z,y+H*h,r*u,.109,purple);ring(x,z,y+H*h+.061,r*u,ice);
  }
  glow(x,z,y+.075,r*5.25,'#9048f3');
}

export function floatingGlass(b,room,t){
  for(const [x,z,r] of room.towers){
    const height=4.66+.65*Math.cos(t*.9+x);
    for(const d of [-1,1]){
      b.pose('ring',x,z,height+d*.22,r*1.36,r*.42,r*1.36,d===1?ice:pink,'light',.38*d,t*.36,.27);
      const a=x+t*.62+Math.PI*d*.5;
      b.pose('gem',x+Math.cos(a)*1.36*r,z+Math.sin(a)*1.36*r,height+.27,.22,.86,.22,'#efb2fb','prism',.64,-a,.33);
    }
  }
  for(let j=0;j<9;j++){
    const z=room.front+3+j*5.27,h=12.47+Math.cos(t+j)*.38;
    b.pose('gem',0,z,h,.83,3.54,.83,'#7e49ff','prism',.11,t*.59,.09);
    b.ring(0,z,h,1.28,j%2?ice:pink);
    b.glow(0,z,h-.68,5.7,'#7542ff');
  }
}

export function vaultRoof(b,room){
  const {piece,bar,pose}=b,w=room.width;
  for(const d of [-1,1]){
    for(let j=0;j<9;j++){
      const z=room.front+j*6;
      const start=w*d,end=8.4*d;
      bar(start,z,5.5,end,z,10.33,.7,.67,'#553566');
      bar(end,z,10.33,0,z,17.3,.49,.61,ink);
      bar(start-d*.17,z,5.4,end-d*.23,z,10.05,.16,.22,'#b1bffc','light');
      bar(end-d*.23,z,10.05,d*.43,z,16.33,.13,.23,pink,'light');
      for(let k=0;k<3;k++){
        const x=d*(7.76+k*3.8);
        const y=11.56-k*1.42;
        bar(x,z,y,x,z,y-1.26,.114,.116,silver);
        pose('gem',x,z,y-1.2,.43,1.68,.43,'#9788fc','prism',0,k*.8);
      }
      if(j===8)continue;
      const x=d*(w+5);
      // The tall diamond panes extend beyond the outer glazing.
      for(let k=0;k<3;k++){
        const row=z+1+k*2;
        pose('gem',x,row,5+k%2*.72,.86,9+k%2*4,1.23,k%2?'#761cad':'#3e256a','prism',0,.6);
        piece('box',x,row,3.25,.58,.17,1.8,'#dea7d8','light');
      }
    }
  }
}

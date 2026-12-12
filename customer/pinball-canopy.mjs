import {floorAt} from './pinball-rooms.mjs';

// Growing stations follow the collision columns. All foliage and flowers
// are baked into the existing coloured mesh in a single draw call.
const TAU=Math.PI*2;
export function greenhouse(room,face,random){
  const leaves=['#11996b','#34b270','#238859','#6fd04d','#50c093','#98cf50','#025456'];
  const petal=['#ff4f47','#ff7250','#ff4989','#ffc447','#ff7836'];
  const shade=['#08504d','#184c42','#006154','#077162'];
  // Folded leaves catch light on the top and the underside of the rib.
  function frond([x,y,z],a,length,width,rise,droop,col,factor=1){
    const dx=Math.sin(a),dz=Math.cos(a);
    const at=(k,side)=>{
      const forward=k*(1.22-.22*k)*length;
      const w=width*(k===1?0:Math.sin(Math.PI*(k**.83)))*side;
      return [x+dx*forward+w*dz,y+rise*k-droop*k*k-Math.abs(w)*.58,z+dz*forward-dx*w];
    };
    for(let i=0;i<4;i++){
      const p=i/4,q=(i+1)/4,root=at(p,0),tip=at(q,0);
      for(const k of [-1,1]){
        const lit=(k<0?.42:.7)+.65*p;
        const l=at(p,k),r=at(q,k);
        if(i>0)face(l,root,tip,col,factor*lit);
        if(i<3)face(l,r,tip,col,factor*(lit+.08));
      }
    }
  }
  function flower(point,size,tint){
    for(let i=0;i<5;i++){
      const a=i*TAU/5;
      frond(point,a,size,size*.41,size*.45,size*1.14,tint,1.36);
      frond(point,a+.27,size*.53,size*.31,size*-.8,size*.17,'#ffcf59',1.8);
    }
    const [x,y,z]=point;
    for(let i=0;i<4;i++){
      const p=a=>[x+size*.35*Math.sin(a),y-size*.25,z+size*.35*Math.cos(a)];
      face(p(i*TAU/4),p((i+1)*TAU/4),[x,y-1.3*size,z],'#ffd98b',2.2);
    }
  }
  function vines(x,y,z,a,len){
    const dx=Math.sin(a),dz=Math.cos(a);
    const knot=k=>{
      const lean=.18*Math.sin(k*7+a)+k*.17;
      return [x+dx*lean,y-len*k,z+dz*lean];
    };
    const count=Math.ceil(len/.243);
    for(let j=0;j<count;j++){
      const q=j/count,p=knot(q),n=knot((j+1)/count),w=.026*(1-q*.79);
      const m=[p[0]+w,p[1],p[2]-w],v=[n[0]+w,n[1],n[2]-w];
      face(p,n,m,'#84754d');face(m,n,v,'#a4a546');
      const t=.38*(1-q*.42)+random()*.18;
      frond(p,a+j*2.39,t,.32*t,.13,.37,leaves[j%leaves.length],.59+q*.59);
    }
    if(random()<.68)flower(knot(1),.2+.21*random(),petal[Math.floor(random()*petal.length)]);
  }
  for(const [x,z,r] of room.towers){
    const y=coronaY(z);
    for(let i=0;i<52;i++){
      const a=i*2.39996,u=Math.sin(a),v=Math.cos(a),l=i%3;
      const t=.69+random()*1.45;
      const h=y+l*.094+random()*.17;
      frond([x+u*r*.72,h,z+v*r*.72],a,t,t*.19,.46+l*.94,t*.54+.28,
        l===0?shade[i%4]:leaves[i%7],l===0?.87:1.05);
      if(i%6===1)vines(x+u*r*1.17,y+.04,z+v*r*1.17,a,.81+random()*1.95);
      if(i%5===4)flower([x+u*(r+.33),y+.66,z+v*(r+.33)],.21+random()*.28,petal[i%4]);
    }
  }
  for(const [x,z,w,h,height,use] of room.boxes){
    if(use!=='garden')continue;
    const ground=floorAt(room,x,z);
    for(let i=0;i<12;i++){
      const point=[x+(random()-.5)*1.12*w,ground+height-.08,z+(random()-.5)*1.36*h];
      for(let j=0;j<7;j++){
        const v=.59+random()*.97;
        frond(point,j*TAU/7+i,v,v*.21,v*2.76,v*1.6,leaves[j],.93);
      }
    }
  }
}
export function coronaY(z){return z<-18?9.78:z<-6?7.72:z>0?6.44:7.29;}

// A photosphere behind the greenhouse and an eclipse on the other side of
// the relay. Noise is evaluated on the sphere, never across the viewport.
export function star(T,front,late){
  const shader=new T.ShaderMaterial({
    uniforms:{phase:{value:0},umbra:{value:late?1:0}},
    vertexShader:`
      varying vec3 n;
      varying vec3 viewRay;
      varying vec3 world;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        viewRay=-p.xyz;
        n=normalMatrix*normal;
        world=normalize(position);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform float phase;
      uniform float umbra;
      varying vec3 n;
      varying vec3 viewRay;
      varying vec3 world;
      float hash(vec2 p) {
        vec3 s=fract(p.xyy*vec3(.1031,.1030,.0973));
        s+=dot(s,s.yzx+33.33);
        return fract((s.x+s.y)*s.z);
      }
      float noise(vec2 p){
        vec2 u=floor(p),a=fract(p);
        a=a*a*(3.-2.*a);
        return mix(mix(hash(u),hash(u+vec2(1,0)),a.x),
                   mix(hash(u+vec2(0,1)),hash(u+vec2(1)),a.x),a.y);
      }
      void main(){
        vec3 d=normalize(world);
        float face=clamp(dot(normalize(viewRay),normalize(n)),0.,1.);
        float a=phase*.044;
        vec2 uv=vec2(d.x*.91+d.z*.17+a,d.y);
        float swirl=noise(uv*6.+a);
        uv+=.124*vec2(swirl,noise(uv.yx*5.-a));
        float spot=.54*noise(uv*15.)+.27*noise(uv*37.-a)+.19*noise(uv*77.+2.*a);
        vec3 fire=mix(vec3(1.,.125,.004),vec3(1.6,.907,.29),smoothstep(.16,.7,spot));
        fire+=vec3(.86,.53,.22)*face*face;
        float line=1.-smoothstep(.04,.31,face);
        vec3 night=mix(vec3(.006,.002,.026),vec3(.085,.018,.158),spot);
        night+=vec3(.57,.044,.88)*pow(1.-face,2.8);
        vec3 col=mix(fire,night,umbra);
        col+=line*mix(vec3(1.25,.86,.33),vec3(1.3,.38,1.8),umbra);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(new T.IcosahedronGeometry(6.37,6),shader);
  mesh.position.set(0,late?16:14,front-17);
  return mesh;
}

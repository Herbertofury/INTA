// Iona's flight suit. Authoring coordinates are millimetres, Y up and
// -Z forward. All trim on a joint is welded into one indexed draw.
export const fabrics={
  weave:['#152336',.86,.05,0],stretch:['#263446',.81,.06,0],pad:['#385064',.62,.18,0],
  black:['#081525',.49,.38,0],iron:['#5d7278',.39,.56,0],bright:['#c2d2cd',.24,.61,0],
  brass:['#de9957',.29,.58,0],bone:['#f5e7ce',.35,.15,0],porcelain:['#fff4df',.32,.16,0],
  edge:['#adab9e',.42,.31,0],coral:['#f3482c',.31,.31,0],scarlet:['#a32f28',.49,.23,0],
  taupe:['#846456',.75,.03,0],gold:['#ffb048',.34,.27,0],ice:['#4ce9ea',.18,.1,2.3],
  spark:['#bafffa',.15,0,2.4],ember:['#ff9d4f',.24,0,2.5],ruby:['#fa513a',.22,.01,1.9],
  chrome:['#65bdd1',.13,.52,.2],screen:['#0f3943',.27,.37,.08],
  seal:['#341d29',.41,.28,0],fibre:['#1d101d',.48,.1,0],braid:['#462130',.38,.13,0],
  auburn:['#68313a',.44,.13,0],strand:['#954d44',.41,.16,0],
  complexion:['#cb8060',.63,.018,.065],lash:['#2d101b',.78,0,0],brow:['#45212a',.72,0,0],
  lip:['#a14348',.4,0,.04],shadow:['#682a31',.68,.01,0],
  white:['#f8e2cc',.39,.03,.09],iris:['#3a2012',.2,.07,.06],glint:['#fff6d3',.12,0,1.9]
};
export const uniformNames=['Sunrise','Tidal','Eclipse','Morpho'];
const overrides=[
  {},
  {bone:'#c9ece7',porcelain:'#e2fffb',coral:'#18758c',scarlet:'#1e4861',chrome:'#61cbe4',ice:'#ffbc65',spark:'#ffeac3',gold:'#ff9945',weave:'#0a1b36'},
  {bone:'#384360',porcelain:'#57587a',coral:'#c42d66',scarlet:'#752653',edge:'#5d6581',weave:'#150d26',pad:'#424056',ice:'#ff76bf',spark:'#ffd8ea',chrome:'#b399d9',bright:'#f1c7aa'},
  {bone:'#193859',porcelain:'#99e4e5',coral:'#5754b7',scarlet:'#272462',edge:'#175d73',weave:'#100d2b',pad:'#2d3464',ice:'#4dfaff',spark:'#e5e8ff',chrome:'#8e85ff',bright:'#f7ca91',gold:'#ffc36a'}
];
const tau=Math.PI*2;
export function tailor(T,scheme=0){
  const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.65,metalness:.28});
  const palette=new Map(),meshes=[];
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec3 finish; varying vec3 vFinish;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFinish=finish;');
    shader.fragmentShader='varying vec3 vFinish;\n'+shader.fragmentShader
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=vFinish.y;')
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=vFinish.x;')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance=diffuseColor.rgb*vFinish.z;')
      .replace('#include <opaque_fragment>',`
        float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        outgoingLight+=edge*vec3(.106,.24,.31)*(.43+vFinish.y);
        #include <opaque_fragment>`);
  };
  function ink(c){
    if(typeof c!=='string')return c;
    if(!palette.has(c)){
      const [base,r,m,l]=fabrics[c];
      const col=new T.Color(overrides[scheme]?.[c]||base);
      palette.set(c,[col.r,col.g,col.b,r,m,l]);
    }
    return palette.get(c);
  }
  function mix(a,b,f){
    const p=ink(a),q=ink(b),k=Math.min(1,Math.max(0,f));
    return p.map((n,i)=>n+(q[i]-n)*k);
  }
  function joint(parent,name,x=0,y=0,z=0){
    const node=new T.Group();node.name=name;parent.add(node);node.position.set(x,y,z);
    const pos=[],col=[],idx=[],props=[];
    function vertex(x,y,z,c){
      const tint=ink(c);
      pos.push(x,y,z);col.push(tint[0],tint[1],tint[2]);props.push(tint[3],tint[4],tint[5]);
    }
    function raw(vertices,indices,paint){
      const offset=pos.length/3;
      for(const v of vertices)vertex(...v,typeof paint==='function'?paint(...v):paint);
      for(const i of indices)idx.push(offset+i);
    }
    function grid(cols,rows,closed,point,paint){
      const offset=pos.length/3;
      for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
        const p=point(i,j,j/(closed?cols:cols-1));
        vertex(...p,typeof paint==='function'?paint(i,j,p):paint);
        if(i===0||!j&&!closed)continue;
        const b=offset+i*cols+j,a=b+(j?-1:cols-1);
        idx.push(a-cols,a,b-cols,b-cols,a,b);
      }
    }
    function loft(rows,c,n=20,a=-Math.PI,b=Math.PI,mod){
      grid(n,rows.length,b-a>=tau-.00001,(i,j,k)=>{
        const [y,w,d,z=0,x=0,p=1]=rows[i],q=a+(b-a)*k;
        const curve=h=>Math.sign(h)*Math.pow(Math.abs(h),p);
        const point=[x+w*curve(Math.sin(q)),y,z-d*curve(Math.cos(q))];
        return mod?mod(point,q,i,k):point;
      },c);
    }
    function oval(x,y,z,w,h,d,c,n=16,m=9,tilt=0){
      const u=Math.cos(tilt),v=Math.sin(tilt);
      grid(n,m+1,true,(i,j,k)=>{
        const a=k*tau,r=Math.PI*(i/m-.5),l=Math.cos(r),dx=Math.sin(a)*w*l,dy=Math.sin(r)*h;
        return [x+u*dx-v*dy,y+dy*u+v*dx,z-Math.cos(a)*d*l];
      },c);
    }
    function plaque(x,y,z,w,h,d,c,tilt=0,bank=0,p=.38){
      const l=Math.min(2.1,h*.19,w*.16,d*.25);
      const ct=Math.cos(tilt),st=Math.sin(tilt),cb=Math.cos(bank),sb=Math.sin(bank);
      const rows=[[-h/2,.01,.01],[-h/2,w/2-l,d/2-l],[-h/2+l,w/2,d/2],[h/2-l,w/2,d/2],[h/2,w/2-l,d/2-l],[h/2,.01,.01]];
      loft(rows.map(([a,b,r])=>[a,b,r,0,0,p]),c,12,-Math.PI,Math.PI,([a,b,r])=>{
        const px=ct*a-st*b;
        return [x+cb*px+sb*r,y+ct*b+st*a,z+cb*r-sb*px];
      });
    }
    // A continuous tapered tube around the centreline. Transport the
    // previous frame rather than flipping the profile at vertical tangents.
    function cord(points,r,c,n=7,flat=1){
      const tangent=new T.Vector3(),u=new T.Vector3(0,0,1),v=new T.Vector3();
      grid(n,points.length,true,(i,j,k)=>{
        const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
        if(!j){
          tangent.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
          if(Math.abs(tangent.dot(u))>.99)u.set(1,0,0);
          v.crossVectors(tangent,u).normalize();
          u.crossVectors(v,tangent).normalize();
        }
        const [x,y,z,w=r]=points[i],du=Math.cos(tau*k)*w*flat,dv=-Math.sin(tau*k)*w;
        return [x+u.x*du+v.x*dv,y+u.y*du+v.y*dv,z+u.z*du+v.z*dv];
      },c);
    }
    function seal(){
      if(!idx.length)return node;
      const geo=new T.BufferGeometry();
      for(const [key,arr] of [['position',pos],['color',col],['finish',props]])geo.setAttribute(key,new T.Float32BufferAttribute(arr,3));
      geo.setIndex(idx);geo.computeVertexNormals();geo.computeBoundingSphere();
      const mesh=new T.Mesh(geo,material);mesh.name=name;mesh.receiveShadow=true;
      node.add(mesh);meshes.push(mesh);pos.length=col.length=props.length=idx.length=0;
      return node;
    }
    return {node,raw,grid,loft,oval,plaque,cord,seal,ink,mix};
  }
  return {joint,ink,mix,dispose(){for(const m of meshes)m.geometry.dispose();material.dispose();}};
}

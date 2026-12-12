// Reclaimed foil for Iona's flight pack. Each wing and its airbrake pivot
// independently on the existing propellant tank. Units are millimetres.
const teal=[.046,.65,.72,.22,.53,.4],violet=[.31,.092,.64,.32,.45,.34];
const pale=[.63,.89,1,.19,.67,.28];
function blade(b,side,upper){
  // Four cubic edge controls, root to tip. A raised leading edge gives
  // each translucent-looking cell a different reflection as the foil folds.
  const left=upper?[[0,12],[125,252],[340,383],[596,379]]:[[4,-11],[85,-124],[205,-343],[324,-396]];
  const right=upper?[[0,-11],[198,8],[524,103],[596,379]]:[[7,15],[193,27],[370,-95],[324,-396]];
  const curve=(p,t,i)=>{
    const q=1-t;
    return p[0][i]*q*q*q+3*p[1][i]*t*q*q+3*p[2][i]*q*t*t+p[3][i]*t*t*t;
  };
  function pos(t,u,n=0){
    const arc=Math.sin(Math.PI*t);
    const x=curve(left,t,0)*(1-u)+curve(right,t,0)*u;
    const y=curve(left,t,1)*(1-u)+curve(right,t,1)*u;
    return [side*x,y,34*t+arc*(15+22*u+18*Math.sin(u*3.14159))+n];
  }
  const line=(a,z,n,f)=>Array.from({length:n+1},(_,j)=>f(a+(z-a)*j/n));
  const edges=[.009,.21,.463,.743,.995];
  const warp=(p,u)=>u+.106*Math.sin(u*Math.PI)*Math.sin(Math.PI*(p-.13));
  const border=(t,u,n=0)=>pos(t,warp(t,u),n);
  for(const u of edges)b.cord(line(.02,1,21,t=>border(t,u)),u<.02||u>.95?6:2.65,'black');
  for(const u of [.008,.987]){
    b.cord(line(.03,.996,24,t=>border(t,u,3.3)),3,'bright');
    b.cord(line(.2,.958,23,t=>border(t,u,5.5)),1.56,'ice');
  }
  for(let j=0;j<4;j++){
    const start=edges[j],width=edges[j+1]-start;
    const base=b.mix(teal,violet,j*.236+(upper?0:.12));
    for(let k=0;k<3;k++){
      const a=[.072,.394,.718][k]+.038*Math.sin(j*1.82+k),z=[.394,.718,.988][k]+(k===2?0:.038*Math.sin(j*1.82+k+1));
      b.grid(7,12,false,(i,_,u)=>{
        const v=i/11,scallop=Math.sin(u*Math.PI),life=Math.sin(v*Math.PI);
        const t=a+(z-a)*v+.046*(.5-u)+(.017-.015*scallop)*(1-v*2);
        const w=start+width*(.5+(u-.5)*(.78+.191*life));
        return border(t,w,.6+life*scallop*7);
      },(i,n)=>{
        if(n===0||n===6||i===0||i===11)return 'screen';
        return b.mix(base,pale,.07+.33*(i/11)**2+.19*Math.sin(n*.52));
      });
    }
  }
  const link=border(.78,.22,6);
  b.oval(...link,17,17,9,'black');
  b.oval(...link,12,12,12,'gold');
  b.oval(...link,7,7,14,'spark');
  b.cord([pos(0,.11,5),pos(.088,.11,6),pos(.16,.11,6),pos(.29,.11,7)],9,'iron');
  b.cord([pos(.02,.11,9),pos(.096,.11,13),pos(.16,.11,13)],5,'gold');
  b.oval(0,0,0,29,29,34,'black');
  b.oval(0,0,12,24,24,26,'iron');
  b.oval(0,0,23,16,16,18,'ice');
  return b.seal();
}
export function makeFoils(kit,torso,medals){
  const pack=kit.joint(torso,'Wing carriage',0,185,204);
  const leaves=[];
  for(const side of [-1,1]){
    pack.cord([[42*side,4,0],[89*side,7,2],[126*side,49,2]],18,'iron');
    pack.cord([[45*side,-15,0],[97*side,-34,0],[123*side,-3,0]],12,'black');
    for(const upper of [true,false]){
      const b=kit.joint(pack.node,upper?'Solar vane':'Brake vane',side*(upper?126:111),upper?46:4,upper?8:34);
      leaves.push({side,upper,mesh:blade(b,side,upper)});
    }
  }
  pack.plaque(0,2,22,85,110,18,'black');
  for(let j=0;j<4;j++){
    const x=j%2?14:-14,y=j<2?19:-12;
    pack.plaque(x,y,32,20,20,6,medals&1<<j?'spark':'pad',.785);
  }
  pack.seal();
  return (showcase,fly,boost,reach,clock)=>{
    for(const {mesh,side,upper} of leaves){
      const open=showcase?1:Math.min(1,.22+.48*fly+.71*boost+.44*reach);
      const beat=Math.sin(clock*4.82+(upper?0:1.18))*(.032+.2*fly);
      mesh.rotation.order='ZYX';
      mesh.rotation.set(upper?-.058:.137,-side*((1-open)*1.36+.11+beat),side*(upper?-.057:-.087)*(1-open));
    }
  };
}

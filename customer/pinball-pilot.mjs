import {makeFoils} from './pinball-morpho.mjs';
import {tailor} from './pinball-tailor.mjs';
import {helmet} from './pinball-iona.mjs';
import {grip} from './pinball-grip.mjs';
import {body,leg,arm} from './pinball-suit.mjs';

const clamp=(a,x,y)=>Math.max(x,Math.min(a,y));
function bracer(studio,arm){
  const b=studio.joint(arm,'Coil socket',65,-181,0);
  b.loft([[-194,33,35],[-176,38,41],[-97,39,43],[-54,43,45],[66,43,43],[118,31,33],[124,5,6]],
    i=>i<2?'iron':i===2?'coral':i===4?'bone':'black',16);
  for(const [y,r,col] of [[-193,32,'ice'],[-153,40,'iron'],[-116,41,'coral'],[-95,42,'brass'],[29,47,'iron'],[52,45,'ice']]){
    b.loft([[y,r,r],[y+4,r+3,r+3],[y+12,r,r]],col,16);
  }
  b.plaque(38,-51,0,21,139,55,'black');
  for(let i=0;i<8;i++)b.plaque(50,-80+i*13,0,6,7,39,'ice');
  b.oval(0,-193,0,22,4,23,'spark');b.oval(0,119,0,21,6,21,'ice');
  return b.seal();
}

export function makePilot(T,parent,data,scheme=0,closed=false,medals=0){
  const tailorKit=tailor(T,scheme);
  const root=new T.Group(),pelvis=new T.Group();
  parent.add(root);root.add(pelvis);root.scale.setScalar(.001);
  const torso=body(tailorKit,pelvis),{head,tail}=helmet(tailorKit,torso,data,closed);
  const foils=scheme===3?makeFoils(tailorKit,torso,medals):null;
  const sides=[-1,1].map(a=>{
    const gait=leg(tailorKit,pelvis,a),sleeve=arm(tailorKit,torso,a);
    const grasp=grip(T,tailorKit,sleeve.elbow,a,data);
    if(a>0)sleeve.tool=bracer(tailorKit,sleeve.elbow);
    return {a,...gait,...sleeve,...grasp};
  });
  head.scale.setScalar(1.034);
  let oldYaw=0,lag=0,priorTime=-1;
  function pose(d,t,motion,showcase=false,first=false){
    const run=clamp(Math.hypot(d.vx,d.vz)*.119,0,1),active=motion?run:0;
    const q=d.step*1.48,swing=Math.sin(q),side=Math.cos(q);
    const yaw=d.yaw||0,fire=motion?d.heat:0;
    const stride=active*(d.grounded?1:.24);
    const vault=d.grounded?0:1,dash=d.dash>.75?clamp((d.dash-.75)*8,0,1):0;
    const turn=Math.atan2(Math.sin(yaw-oldYaw),Math.cos(yaw-oldYaw));
    const dt=clamp(t-priorTime,0,.08);
    lag=motion&&!showcase&&!d.execution&&priorTime>=0?clamp(lag*Math.exp(-dt*8)+turn,-.8,.8):0;
    priorTime=t;oldYaw=yaw;
    const forward=clamp((Math.sin(yaw)*d.vx-Math.cos(yaw)*d.vz)/6,-1,1);
    const across=clamp((Math.cos(yaw)*d.vx+Math.sin(yaw)*d.vz)/6,-1,1);
    const landing=motion?clamp((.16-d.t+d.landAt)*6.2,0,1):0;
    const brace=motion?Math.max(landing,dash*.7):0;
    const idle=motion?Math.sin(t*2.4):0;
    const finish=d.execution;
    const shred=finish?Math.sin(finish.progress*Math.PI):0;
    const pluck=finish?.route==='feather'?shred*finish.hand:0;
    const crane=finish?.route==='reversal'?shred:0,crush=finish?.route==='meltdown'?shred:0;
    const twist=(pluck||crane||crush)?Math.cos(finish.progress*Math.PI*1.67):0;
    root.position.set(d.x,d.y,d.z);root.rotation.y=-yaw;
    torso.visible=!first;
    if(!first&&foils)foils(showcase,motion?vault:0,motion?dash:0,motion?shred:0,motion?t:0);
    pelvis.position.set((showcase?16:0)+swing*15*stride,901-18*stride+13*stride*Math.cos(q*2)-57*brace-37*shred,first?100:0);
    pelvis.rotation.set(-brace*.08,showcase?.115:stride*swing*.17,showcase?.047:.027*side*stride);
    torso.rotation.set((showcase?.021:-.083)-.18*forward-.27*brace+.086*fire-.19*shred+idle*.009+.28*crane*twist-.18*crush,
      showcase?-.23:.19-swing*stride*.23+lag*.22+.29*shred+pluck*twist*.55-.36*crane,-.069*across+pluck*.19-(showcase?.055:0));
    head.rotation.set(d.pitch*.72-torso.rotation.x*.58+.015*idle-.146*shred,
      showcase?.14+.076*Math.sin(t*.69):-.16+lag*.26,showcase?.063:across*.054);
    for(let j=0;j<tail.length;j++){
      const node=tail[j],f=j/7;
      node.rotation.set((j===0?-1.04:j===1?.29:j===2?.36:j===3?.16:j===4?.27:0)
        -(j===0?.6*active:0)+.024*Math.sin(t*3-j*.22)+active*Math.sin(q-j*.58)*.07,
        .02,.021*Math.cos(t*2-j*.27)+lag*(.3-f*.22)+stride*.1*Math.sin(q-j*.37));
    }
    for(const {a,hip,knee,ankle,shoulder,elbow,hand,curl} of sides){
      curl(finish);
      const leap=(a>0?.35:1.04)*vault;
      const rise=Math.max(0,-a*side)*stride;
      const bend=.24+.92*rise+.56*brace+.3*shred+.64*leap;
      const step=forward*stride*a*swing;
      hip.rotation.set(bend*.47+.59*step+.52*leap+(showcase?.089*a:0),
        a*(showcase?-.14:-.059)-across*.18,a*(.108+.04*brace)+a*swing*stride*across*.36);
      knee.rotation.x=-bend;
      ankle.rotation.x=-hip.rotation.x+bend-rise*.47+.15*leap;
      ankle.rotation.z=-hip.rotation.z;
      const lift=Math.max(0,d.zoom||0);
      let armSwing=0;
      if(showcase){
        shoulder.rotation.set(a>0?.12:-.27,a<0?.28:0,a*(a>0?.158:.34));
        elbow.rotation.set(a>0?.21:.74,0,a<0?.34:0);
        hand.rotation.set(-.19,.018,a>0?-.13:.06);
      }else{
        const aim=a>0?1:lift;
        armSwing=-a*stride*swing;
        const reach=shred*(a>0?.83:1.04);
        shoulder.rotation.set(.14+armSwing*.41*(1-aim)+.81*aim+.37*lift+fire*.16+reach*.54+.35*shred+a*(pluck*twist*.83+crane*.45),
          a*(.19+.19*lift)+a*reach*.08+pluck*.26,a*(.23+.18*brace+.18*aim-.18*reach-.28*crush+.27*crane));
        elbow.rotation.set(.57+aim*(.199+d.pitch*.73)+.18*armSwing*(1-aim)+.17*brace+reach*.24,.02,-a*.29);
        hand.rotation.set(-.1+.05*fire,0,a*.03);
      }
    }
  }
  return {root,pose,anchors:()=>sides.map(v=>v.anchor()),destroy(){parent.remove(root);tailorKit.dispose();}};
}

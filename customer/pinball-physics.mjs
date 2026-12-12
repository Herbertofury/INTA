import {isGate,upperRails} from './pinball-spine.mjs';
// Rapier handles free motion, continuous sweeps, rebound and rail contacts.
// Rubber kicks, switch closures, recoil and the raised wires are actuators
// shared with the JS fallback. A metre is 40 playfield units.
import R from './assets/cyber-survivors/rapier.mjs';
import {PINBALL,solidRails,launchGateSegment} from './pinball-table.mjs';
await R.init();
const unit=40;
export function createRailPhysics(){
  const world=new R.World({x:0,y:PINBALL.gravity/unit});
  world.maxCcdSubsteps=3;
  function rail([x,y,x2,y2],bounce=.74){
    return world.createCollider(R.ColliderDesc.capsule(Math.hypot(x2-x,y2-y)/(2*unit),2/unit)
      .setRotation(Math.atan2(y2-y,x2-x)-Math.PI/2)
      .setTranslation((x+x2)/(unit*2),(y+y2)/(unit*2))
      .setFriction(.025).setRestitution(bounce));
  }
  const throat=rail(solidRails.find(isGate));
  const guides=[];
  for(const edge of solidRails)if(!isGate(edge)){
    const collider=rail(edge);
    if(edge[1]>=455&&edge[3]>=455&&edge[0]>70&&edge[0]<380)guides.push(collider);
  }
  const spine=upperRails.map(edge=>rail(edge));
  let expanded;

  const gate=rail(launchGateSegment,.72);
  const ball=world.createRigidBody(R.RigidBodyDesc.dynamic().setCanSleep(false)
    .setLinearDamping(.096).setCcdEnabled(true));
  world.createCollider(R.ColliderDesc.ball(PINBALL.radius/unit)
    .setRestitutionCombineRule(R.CoefficientCombineRule.Max).setFriction(.035),ball);
  let open=false,air=false;
  return {
    step(b,dt,inShooter,long=false,lifted=false){
      if(air!==lifted){air=lifted;for(const collider of guides)collider.setEnabled(!air);}
      if(long!==expanded){expanded=long;throat.setEnabled(!long);for(const collider of spine)collider.setEnabled(long);}
      if(open!==inShooter){open=inShooter;gate.setEnabled(!open);}
      const pos=ball.translation();
      if(Math.abs(pos.x*unit-b.x)+Math.abs(pos.y*unit-b.y)>.001)
        ball.setTranslation({x:b.x/unit,y:b.y/unit},true);
      ball.setLinvel({x:b.vx/unit,y:b.vy/unit},true);
      world.timestep=dt;
      world.step();
      const p=ball.translation(),v=ball.linvel();
      b.x=p.x*unit;b.y=p.y*unit;b.vx=v.x*unit;b.vy=v.y*unit;
    },
    destroy(){world.free();}
  };
}

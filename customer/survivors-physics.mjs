import RAPIER from './assets/cyber-survivors/rapier.mjs';

await RAPIER.init();
const unit = 40;

export function createCargoPhysics(run, layout) {
  const world = new RAPIER.World({x:0,y:0});
  function disc(body, radius, density) {
    world.createCollider(RAPIER.ColliderDesc.ball(radius/unit).setDensity(density).setRestitution(.22),body);
  }
  for (const [,x,y,r] of layout.props) {
    world.createCollider(RAPIER.ColliderDesc.ball(r/unit).setTranslation(x/unit,y/unit));
  }
  const w=layout.width/unit,h=layout.height/unit;
  for(const [x,y,rx,ry] of [[-1,h/2,1,h],[w+1,h/2,1,h],[w/2,-1,w,1],[w/2,h+1,w,1]]){
    world.createCollider(RAPIER.ColliderDesc.cuboid(rx,ry).setTranslation(x,y));
  }
  const player=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(run.x/unit,run.y/unit).lockRotations());
  disc(player,17,4);
  const cargo=run.crates.map(c=>{
    const body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(c.x/unit,c.y/unit)
      .setLinvel(c.vx/unit,c.vy/unit).setRotation(c.spin).setLinearDamping(3.3).setAngularDamping(3).setCcdEnabled(true));
    world.createCollider(RAPIER.ColliderDesc.cuboid(.47,.47).setDensity(1).setFriction(.7).setRestitution(.33),body);
    return body;
  });
  return {
    step(state,dt,vx,vy){
      player.setLinvel({x:vx/unit,y:vy/unit},true);
      cargo.forEach((body,i)=>{
        const c=state.crates[i],v=body.linvel();
        if(Math.abs(v.x*unit-c.vx)+Math.abs(v.y*unit-c.vy)>.1){
          body.setLinvel({x:c.vx/unit,y:c.vy/unit},true);
          body.setAngvel((c.vx-c.vy)/120,true);
        }
      });
      world.timestep=dt;
      world.step();
      const position=player.translation();
      state.x=position.x*unit;state.y=position.y*unit;
      cargo.forEach((body,i)=>{
        const c=state.crates[i],p=body.translation(),v=body.linvel();
        Object.assign(c,{x:p.x*unit,y:p.y*unit,vx:v.x*unit,vy:v.y*unit,spin:body.rotation()});
        const speed=Math.hypot(c.vx,c.vy);
        if(speed<95)return;
        for(const e of state.enemies){
          const dx=e.x-c.x,dy=e.y-c.y,d=Math.hypot(dx,dy);
          if(d>(e.boss?46:35)||c.vx*dx+c.vy*dy<=0)continue;
          e.hp-=Math.min(e.boss?12:24,speed*.06);
          e.x+=dx/(d||1)*16;e.y+=dy/(d||1)*16;
          body.setLinvel({x:v.x*.6,y:v.y*.6},true);
          c.vx*=.6;c.vy*=.6;
          break;
        }
      });
    },
    destroy(){world.free();},
  };
}

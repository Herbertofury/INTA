import {glove} from './pinball-iona.mjs';

function smooth(t){
  const x=Math.min(1,Math.max(0,t));
  return x*x*(3-2*x);
}

// Both glove shapes use the same topology. Let the vertex shader close the
// fingers and roll the knuckle plates without uploading new buffers per frame.
export function grip(T,tailor,parent,a,data){
  const hand=glove(tailor,parent,a,data,false);
  const target=glove(tailor,parent,a,data,true);
  target.removeFromParent();
  const mesh=hand.children[0],shape=target.children[0].geometry;
  const geo=mesh.geometry;
  for(const part of ['position','normal'])geo.morphAttributes[part]=[shape.attributes[part]];
  mesh.updateMorphTargets();
  mesh.morphTargetInfluences[0]=a>0?.76:.08;
  geo.computeBoundingSphere();
  const tip=new T.Vector3();
  function curl(f){
    const rest=a>0?.76:.08;
    let amount=rest;
    if(f){
      const u=f.progress;
      const hook=f.route==='feather'&&a===-f.hand;
      const palm=rest*(1-smooth(u/.1));
      const hold=smooth((u-(hook?.088:.14))/.11)*(1-smooth((u-.55)/.17));
      amount=(palm+hold)*(1-smooth((u-.76)/.21))+rest*smooth((u-.76)/.21);
    }
    mesh.morphTargetInfluences[0]=amount;
  }
  function anchor(camera,foreground){
    tip.set(-a*23,-113,-7);
    hand.localToWorld(tip);
    if(foreground){
      // The sleeve is a separate depth pass with a stable FOV. Reproject
      // its palm into the room camera at the same eye depth so the cable
      // follows the fingers on both a portrait phone and a wide display.
      tip.applyMatrix4(foreground.matrixWorldInverse);
      const src=foreground.projectionMatrix.elements,dst=camera.projectionMatrix.elements;
      tip.x=tip.x*src[0]/dst[0];
      tip.y=tip.y*src[5]/dst[5];
      tip.applyMatrix4(camera.matrixWorld);
    }
    return [tip.x,tip.z,tip.y];
  }
  return {hand,curl,anchor};
}

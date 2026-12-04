import * as THREE from 'three/webgpu';

const fabric = 'bug_body_roof_ragtop_fabric';
const front = 0.25584;
const rear = -0.71449;
const middle = -0.207293;

export function mountHerbieRagtop(body, play, stop) {
  const handle = body.getObjectByName('bug_body_roof_ragtop_handle');
  if (!handle || !body.getObjectByName(fabric)) return null;
  body.updateWorldMatrix(true,true);
  const inverseBody = body.matrixWorld.clone().invert();
  const handlePosition = handle.position.clone();
  const handleRotation = handle.quaternion.clone();
  const rotation = new THREE.Quaternion();
  const axis = new THREE.Vector3(0,0,1);
  const vertex = new THREE.Vector3();
  const roofPieces = new Map();
  const panels = [
    fabric, fabric + '.a', fabric + '.b', fabric + '.1', fabric + '.2',
    'bug_interior_covering_ragtop_cover.1','bug_interior_covering_ragtop_cover.2',
    'bug_body_roof_ragtop_bar1','bug_body_roof_ragtop_bar2','bug_body_roof_ragtop_hook',
  ];
  for (const name of panels) {
    const part = body.getObjectByName(name);
    if (!part) continue;
    const sections = [];
    part.traverse(mesh => {
      if (!mesh.isMesh) return;
      const geometry = mesh.geometry.clone();
      const fromPart = inverseBody.clone().multiply(mesh.matrixWorld);
      const toPart = fromPart.clone().invert();
      const source = geometry.attributes.position;
      const coordinates = new Float32Array(source.count * 3);
      for (let index = 0; index < source.count; index++) {
        vertex.fromBufferAttribute(source,index).applyMatrix4(fromPart).toArray(coordinates,index*3);
      }
      const position = new THREE.BufferAttribute(new Float32Array(coordinates.length),3);
      geometry.setAttribute('position',position);
      mesh.geometry = geometry;
      mesh.frustumCulled = false;
      sections.push({geometry,position,toPart,coordinates});
    });
    roofPieces.set(name,{part,sections});
  }

  let opened = false;
  let progress = 0;
  let time = 0;
  let stage = -1;
  const latch = type => (type.includes('bar1') || type.endsWith('hook')) ? front :
    type.includes('bar2') ? middle : null;

  function slide(z, opening) {
    const t = THREE.MathUtils.clamp((z - rear) / (front - rear),0,1);
    return THREE.MathUtils.lerp(z,rear + 0.18 * t,opening);
  }

  function refresh() {
    const movement = THREE.MathUtils.smoothstep(progress,0,1);
    const nextStage = movement < 0.24 ? 0 : movement < 0.52 ? 1 : 2;
    if (nextStage !== stage) {
      stage = nextStage;
      const visible = [fabric,fabric + '.a',fabric + '.b'];
      for (const name of visible) {
        const group = roofPieces.get(name);
        if (group) group.part.visible = name === visible[stage];
      }
      const firstFold = roofPieces.get(fabric + '.1');
      const secondFold = roofPieces.get(fabric + '.2');
      if (firstFold) firstFold.part.visible = stage > 0;
      if (secondFold) secondFold.part.visible = stage > 1;
    }
    handle.position.z = handlePosition.z + slide(front,movement) - front;
    handle.position.y = handlePosition.y + movement * 0.045;
    handle.quaternion.copy(handleRotation).multiply(rotation.setFromAxisAngle(axis,Math.sin(progress * Math.PI) * -0.52));
    for (const [name,{part,sections}] of roofPieces) {
      if (!part.visible) continue;
      const rigid = latch(name);
      const foldOffset = name.endsWith('.1') || name.endsWith('bar1') || name.endsWith('hook') ? 0.06 :
        name.endsWith('.2') || name.endsWith('bar2') ? 0.04 : 0;
      for (const {geometry,position,toPart,coordinates} of sections) {
        for (let index = 0; index < position.count; index++) {
          vertex.fromArray(coordinates,index*3);
          const anchor = rigid ?? vertex.z;
          const wave = rigid === null && foldOffset ? Math.sin(Math.PI * THREE.MathUtils.clamp((vertex.z - rear)/(front-rear),0,1)) : 1;
          vertex.z += slide(anchor,movement) - anchor;
          vertex.y += movement * foldOffset * wave;
          vertex.applyMatrix4(toPart);
          position.setXYZ(index,vertex.x,vertex.y,vertex.z);
        }
        position.needsUpdate = true;
        if (geometry.index) geometry.computeVertexNormals();
      }
    }
  }
  refresh();

  return {
    handle,
    toggle(powered) {
      if (!powered) return 'The ragtop needs accessory power.';
      opened = !opened;
      play('ragtop.ogg',true);
      return opened ? 'Opening the ragtop.' : 'Closing the ragtop.';
    },
    update(dt,powered) {
      const target = opened ? 1 : 0;
      if (!powered || progress === target) {
        stop('ragtop.ogg');
        return;
      }
      time += dt;
      if (time < 0.025) return;
      const distance = Math.abs(target - progress);
      const speed = 0.4 * THREE.MathUtils.clamp(distance / 0.08,0.1,1);
      const step = Math.min(distance,time * speed);
      progress += Math.sign(target - progress) * step;
      if (distance <= step + 0.0001) progress = target;
      time = 0;
      refresh();
    },
    describe:() => progress,
  };
}

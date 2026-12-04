import * as THREE from 'three/webgpu';
// Nunito ExtraBlack outlines from the pinned Nunito font and OFL in the runtime.
import glyphs from './inta-wordmark.json';

// Pixel-edge contours from the approved application-192.png alpha channel.
const outline = [[95,15],[99,17],[104,25],[170,142],[184,163],[184,166],[8,166],[37,112]];
const aperture = [[92,91],[89,92],[85,98],[83,104],[74,117],[71,126],[79,138],[111,138],[117,129],[118,124],[101,93],[99,91]];

function pathFromPixels(points) {
  return points.map(([x,y]) => new THREE.Vector2((x - 96) * .013, (166 - y) * .013));
}

function emblemGeometry() {
  const shape = new THREE.Shape(pathFromPixels(outline));
  shape.holes.push(new THREE.Path(pathFromPixels(aperture)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: .28, bevelEnabled: true, bevelThickness: .035, bevelSize: .026, bevelSegments: 3,
  });
  const positions = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < positions.count; i++) {
    uv.setXY(i, (positions.getX(i) / .013 + 96) / 192, (positions.getY(i) / .013 + 26) / 192);
  }
  return geo;
}

export async function installLandingBrand(area) {
  const game = area.game;
  const references = area.references.items.get('letters');
  const map = await new THREE.TextureLoader().loadAsync('./inta-application.png');
  for (const ref of references) {
    const object = ref.userData.object;
    game.objects.disable(object);
    for (const [key, item] of game.objects.list) {
      if (item === object) {
        // Physics retains its original handles until the world is disposed.
        game.objects.list.delete(key);
        break;
      }
    }
  }
  const first = references[0], last = references.at(-1);
  const center = new THREE.Vector3().addVectors(first.position, last.position).multiplyScalar(.5);
  const rotation = first.quaternion.clone();
  const light = new THREE.MeshStandardMaterial({color: 0xf3ddc5, roughness: .37, metalness: .15});
  const edge = new THREE.MeshStandardMaterial({color: 0x865137, roughness: .45, metalness: .38});
  const coordinates = [-1.30, -.05, 1.22, 2.55];

  area.intaBrandBodies = [];
  function place(name, mesh, x) {
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox;
    const dimensions = box.getSize(new THREE.Vector3());
    const base = box.getCenter(new THREE.Vector3());
    mesh.position.set(-base.x, -box.min.y, -base.z);
    const group = new THREE.Group();
    group.name = name;
    group.add(mesh);
    const position = new THREE.Vector3(x, -.16, 0).applyQuaternion(rotation).add(center);
    const ground = game.world.floor?.physical.colliders[0];
    const hit = ground?.castRay(new game.RAPIER.Ray({x:position.x,y:5,z:position.z}, {x:0,y:-1,z:0}), 10, false);
    if (hit >= 0) position.y = 5 - hit + .015;
    const {physical} = game.objects.add({model: group, updateMaterials: false}, {
      type: 'fixed', position, rotation, mass: .65, sleeping: true,
      colliders: [{shape:'cuboid', parameters: [dimensions.x * .44, dimensions.y / 2, dimensions.z * .45],
        position: {x:0, y:dimensions.y / 2, z:0}}],
    });
    area.intaBrandBodies.push(physical.body);
    const collider = physical.colliders[0];
    collider.setActiveEvents(game.RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS);
    collider.setContactForceEventThreshold(5);
    physical.onCollision = (force, point, other) => {
      if (physical.body.isFixed()) {
        const car = game.physicalVehicle?.chassis.physical.body;
        if (!car || other?.handle !== car.handle || Math.abs(game.player.accelerating) < .01) return;
        const from = car.translation();
        const at = physical.body.translation();
        const direction = new THREE.Vector3(at.x - from.x, 0, at.z - from.z).normalize();
        physical.body.setBodyType(game.RAPIER.RigidBodyType.Dynamic, true);
        physical.type = 'dynamic';
        physical.body.applyImpulseAtPoint(direction.multiplyScalar(1.15),
          {x:at.x, y:at.y + dimensions.y * .6, z:at.z}, true);
      }
      game.audio.groups.get('hitBrick').playRandomNext(force, point);
    };
  }

  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const front = new THREE.MeshStandardMaterial({map, roughness: .3, metalness: .12});
  const enamel = new THREE.MeshStandardMaterial({color: 0x294e73, roughness: .39, metalness: .38});
  place('INTA application mark', new THREE.Mesh(emblemGeometry(), [front, enamel]), -3.16);
  for (const [index, letter] of [...'INTA'].entries()) {
    const path = new THREE.ShapePath();
    for (const [command, ...points] of glyphs[letter]) {
      if (command === 'closePath') path.currentPath.closePath();
      else path[command](...points.map(value => value * 1.83));
    }
    const geometry = new THREE.ExtrudeGeometry(path.toShapes(), {
      depth: .3, bevelEnabled: true, bevelThickness: .047, bevelSize: .033, bevelSegments: 3, curveSegments: 10,
    });
    place('INTA ' + letter, new THREE.Mesh(geometry, [light, edge]), coordinates[index]);
  }
  document.documentElement.dataset.intaLandmark = 'ready';
}

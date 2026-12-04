import * as THREE from 'three/webgpu';
import { InteractivePoints } from './Game/InteractivePoints.js';

// Look for verges beyond the fast-travel pad, with a free approach from the pad.
export const stations = [
  ['projects', 'PC workshop', 'pc-builder', [-.9, .9, 1.7, -1.7]],
  ['lab', 'PC repair lab', 'workstation', [.9, -.9, 1.7, -1.7]],
  ['timeMachine', 'Technology Museum', 'technology-museum', [-.9, .9, 1.7, -1.7]],
  ['bowling', 'Arcade', 'arcade', [-.9, .9, 1.7, -1.7]],
  ['landing', 'Support desk', 'services', [-1.7, 2.1, -.9, 1.7]],
  ['behindTheScene', 'Discovery room', 'discover', [-.9, .9, 1.7, -1.7]],
];

function siteForStation(game, spawn, angles, personal, landing) {
  const {world} = game.physics;
  const {Cuboid, Ray, QueryFilterFlags} = game.RAPIER;
  const terrain = game.world.floor?.physical.colliders[0];
  if (!terrain) return null;
  const width = personal ? 1.23 : .66;
  const depth = personal ? .58 : .24;
  const footprint = new Cuboid(width + .35, .64, depth + .35);
  const approach = new Cuboid(.65, .55, .65);
  const up = THREE.Object3D.DEFAULT_UP;
  const groundAt = point => {
    const distance = terrain.castRay(new Ray({x:point.x,y:6,z:point.z}, {x:0,y:-1,z:0}), 10, false);
    return distance >= 0 ? 6 - distance : NaN;
  };
  for (const offset of angles) {
    for (const distance of [6, 7.5, 9, 10.5]) {
      const bearing = spawn.rotation + offset;
      const position = new THREE.Vector3(
        spawn.position.x + Math.sin(bearing) * distance, 0,
        spawn.position.z + Math.cos(bearing) * distance,
      );
      if (landing && Math.hypot(position.x - 44, position.z - 41.6) < 4.35) continue;
      position.y = groundAt(position);
      if (!Number.isFinite(position.y)) continue;
      const direction = spawn.position.clone().sub(position).setY(0).normalize();
      const rotation = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(direction.x, direction.z));
      const front = position.clone().addScaledVector(direction, depth + 1.25);
      const floor = groundAt(front);
      if (Math.abs(position.y) > 1.4 || !Number.isFinite(floor) || Math.abs(floor - position.y) > .26) continue;
      const overlaps = (center, shape) => world.intersectionWithShape(center, rotation, shape,
        QueryFilterFlags.EXCLUDE_SENSORS, undefined, terrain);
      const occupied = overlaps(position.clone().addScaledVector(up, .78), footprint);
      const obstructed = overlaps(front.clone().setY(floor + .75), approach);
      if (!occupied && !obstructed) return {position, rotation, front: front.setY(floor + 1.65), width, depth};
    }
  }
  return null;
}

function makePlaque(label, logo) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const draw = (subtitle = 'INTA Computer Services') => {
    ctx.fillStyle = '#fff5e3';
    ctx.fillRect(0, 0, 512, 128);
    if (logo.naturalWidth) ctx.drawImage(logo, 12, 20, 84, 84);
    ctx.fillStyle = '#352d29';
    ctx.font = '700 42px Nunito';
    ctx.fillText(label, 112, 60, 382);
    ctx.fillStyle = '#91492d';
    ctx.font = '600 28px Nunito';
    ctx.fillText(subtitle, 112, 102, 382);
    texture.needsUpdate = true;
  };
  draw();
  return { material: new THREE.MeshBasicMaterial({ map: texture }), draw };
}

export function installCampus(game, navigate) {
  const wood = new THREE.MeshStandardMaterial({ color: 0x805943, roughness: 0.86 });
  const top = new THREE.MeshStandardMaterial({ color: 0xe8cfab });
  const unit = new THREE.BoxGeometry();
  const logo = new Image();
  const plaques = [];
  let currentBuild;
  const refresh = () => {
    for (const { plaque, personal } of plaques)
      plaque.draw(personal ? currentBuild?.name || 'Choose a build' : undefined);
  };
  logo.onload = refresh;
  logo.src = './inta-icon.png';
  for (const [area, label, route, angles] of stations) {
    const spawn = game.respawns.getByName(area);
    const personal = area === 'projects';
    const site = siteForStation(game, spawn, angles, personal, area === 'landing');
    if (!site) continue;
    const {position, rotation, front, width, depth} = site;
    const group = new THREE.Group();
    group.name = 'INTA ' + label;
    const block = (material, x, y, z, width, height, depth) => {
      const mesh = new THREE.Mesh(unit, material);
      mesh.scale.set(width, height, depth);
      mesh.position.set(x, y, z);
      group.add(mesh);
    };
    const plaque = makePlaque(label, logo);
    plaques.push({ plaque, personal });
    if (personal) {
      block(wood, -1.02, .46, 0, .18, .92, .9);
      block(wood, 1.02, .46, 0, .18, .92, .9);
      block(top, 0, .99, 0, 2.45, .18, 1.12);
    } else {
      block(wood, 0, .5, 0, .14, 1, .14);
      block(top, 0, 1.03, 0, 1.32, .46, .15);
    }
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(personal ? 2.35 : 1.26, personal ? .59 : .315), plaque.material);
    plate.position.set(0, personal ? .71 : 1.04, personal ? .575 : .079);
    group.add(plate);
    game.objects.add({ model: group, updateMaterials: false }, {
      type: 'fixed', position, rotation,
      colliders: [{shape:'cuboid', parameters:[width,.62,depth], position:{x:0,y:.62,z:0}}]
    });
    const approach = front;
    const buttons = game.inputs.interactiveButtons;
    const remove = () => buttons.removeItems(['interact']);
    const target = personal ? 'inspect-build' : route;
    game.interactivePoints.create(approach, label, InteractivePoints.ALIGN_LEFT, InteractivePoints.STATE_CONCEALED,
      () => navigate(target), () => buttons.addItems(['interact']), remove, remove);

    if (personal) {
      // Load the credited PC Anatomy asset from its shared catalog on approach.
      // Its materials and proportions are preserved independently of the saved parts list.
      let loading = false;
      game.ticker.events.on('tick', () => {
        if (loading || game.player.position.distanceToSquared(position) > 18 ** 2) return;
        loading = true;
        import('three/addons/libs/meshopt_decoder.module.js').then(({ MeshoptDecoder }) =>
          game.resourcesLoader.getLoader('gltf').setMeshoptDecoder(MeshoptDecoder)
            .loadAsync('../pc-anatomy/models/system_unit_update.glb')
        ).then(({ scene }) => {
          const bounds = new THREE.Box3().setFromObject(scene);
          const size = bounds.getSize(new THREE.Vector3());
          const center = bounds.getCenter(new THREE.Vector3());
          const scale = Math.min(2.1 / size.x, 1.7 / size.y, 1 / size.z);
          scene.scale.multiplyScalar(scale);
          scene.position.set(-center.x * scale, 1.08 - bounds.min.y * scale, -center.z * scale);
          group.add(scene);
        }).catch(() => { /* The desk and its accessible build inspection stay usable. */ });
      }, 12);
    }
  }
  document.documentElement.dataset.intaStations = String(plaques.length);
  refresh();
  return build => { currentBuild = build; refresh(); };
}

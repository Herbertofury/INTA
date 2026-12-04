import * as THREE from 'three/webgpu';
import { InteractivePoints } from './Game/InteractivePoints.js';

// Surveyed spots with foliage behind each sign and clear pavement in front.
const stations = [
  ['PC workshop', 'inspect-build', [[43, 13, 0], [38.5, 13, 0], [27.5, 12.5, -.46]]],
  ['PC repair lab', 'workstation', [[18.5, 12.5, 0], [21.5, 10, .9]]],
  ['Technology Museum', 'technology-museum', [[-54.15, -50.5, Math.PI / 2], [-55, -50.5, Math.PI / 2]]],
  ['Arcade', 'arcade', [[22.5, 67, -.46], [17.5, 58, 0]]],
  ['Support desk', 'services', [[35.5, 42.5, 0], [39.5, 42.5, .46]]],
  ['Behind the scene', 'behindTheScene', [[43, -12, .46], [42, -9.5, .46]]],
];

function siteForStation(game, sites) {
  const {world} = game.physics;
  const {Cuboid, Ray, QueryFilterFlags} = game.RAPIER;
  const terrain = game.world.floor?.physical.colliders[0];
  if (!terrain) return null;
  const width = 1.04, depth = .28, height = 1.7;
  const footprint = new Cuboid(width + .18, height / 2, depth + .22);
  const approach = new Cuboid(.95, .64, 1.55);
  const up = THREE.Object3D.DEFAULT_UP;
  const groundAt = point => {
    const distance = terrain.castRay(new Ray({x:point.x,y:6,z:point.z}, {x:0,y:-1,z:0}), 10, false);
    return distance >= 0 ? 6 - distance : NaN;
  };
  for (const [x, z, bearing] of sites) {
    const position = new THREE.Vector3(x, 0, z);
    position.y = groundAt(position);
    if (!Number.isFinite(position.y)) continue;
    const direction = new THREE.Vector3(Math.sin(bearing), 0, Math.cos(bearing));
    const rotation = new THREE.Quaternion().setFromAxisAngle(up, bearing);
    const front = position.clone().addScaledVector(direction, 2.4);
    const floor = groundAt(front);
    if (Math.abs(position.y) > .18 || !Number.isFinite(floor) || Math.abs(floor - position.y) > .15) continue;
    const overlaps = (center, shape) => world.intersectionWithShape(center, rotation, shape,
      QueryFilterFlags.EXCLUDE_SENSORS, undefined, terrain);
    const occupied = overlaps(position.clone().addScaledVector(up, height / 2 + .025), footprint);
    const obstructed = overlaps(front.clone().setY(floor + .66), approach);
    if (!occupied && !obstructed) {
      front.x -= Math.cos(bearing) * .83;
      front.z += Math.sin(bearing) * .83;
      return {position, rotation, front: front.setY(floor + 1.82), width, depth};
    }
  }
  return null;
}

function addBlock(group, geometry, material, x, y, z, width, height, depth) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(width, height, depth);
  group.add(mesh);
}

function installWorkshopDisplay(game, unit, wood, top) {
  const position = new THREE.Vector3(41.078426, -.009672, 14.742718);
  const rotation = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -1.081);
  const display = new THREE.Group();
  display.name = 'INTA workshop computer display';
  for (const side of [-1, 1]) addBlock(display, unit, wood, side * 1.02, .46, 0, .18, .92, .9);
  addBlock(display, unit, top, 0, .99, 0, 2.45, .18, 1.12);
  game.objects.add({model:display, updateMaterials:false}, {
    type:'fixed', position, rotation,
    colliders:[{shape:'cuboid', parameters:[1.23,.62,.58], position:{x:0,y:.62,z:0}}],
  });
  let loading = false;
  game.ticker.events.on('tick', () => {
    if (loading || game.player.position.distanceToSquared(position) > 18 ** 2) return;
    loading = true;
    // Load the credited PC Anatomy model from the existing shared catalog.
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
      display.add(scene);
    }).catch(() => { /* The workshop marker still opens the customer's build. */ });
  }, 12);
}

function makePlaque(label, logo) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 264;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const draw = (subtitle = '') => {
    ctx.fillStyle = '#213e43';
    ctx.fillRect(0, 0, 768, 264);
    ctx.strokeStyle = '#d6ba8d';
    ctx.lineWidth = 8;
    ctx.strokeRect(11, 11, 746, 242);
    if (logo.naturalWidth) ctx.drawImage(logo, 38, 70, 118, 118);
    ctx.fillStyle = '#fff0d4';
    ctx.font = '900 76px Nunito';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 186, subtitle ? 110 : 132, 543);
    if (subtitle) {
      ctx.fillStyle = '#abe7dc';
      ctx.font = '750 38px Nunito';
      ctx.fillText(subtitle, 186, 188, 543);
    }
    texture.needsUpdate = true;
  };
  draw();
  return { material: new THREE.MeshBasicMaterial({ map: texture }), draw };
}

export function installCampus(game, navigate) {
  const wood = new THREE.MeshStandardMaterial({ color: 0x805943, roughness: .86, emissive: 0x321d15, emissiveIntensity: .45 });
  const top = new THREE.MeshStandardMaterial({ color: 0xe8cfab, emissive: 0x77654d, emissiveIntensity: .35 });
  const unit = new THREE.BoxGeometry();
  installWorkshopDisplay(game, unit, wood, top);
  const logo = new Image();
  const plaques = [], signs = [];
  let currentBuild;
  const refresh = () => {
    for (const { plaque, personal } of plaques)
      plaque.draw(personal ? currentBuild?.name || 'Choose a build' : undefined);
  };
  logo.onload = refresh;
  logo.src = './inta-icon.png';
  for (const [label, route, sites] of stations) {
    const personal = route === 'inspect-build';
    const site = siteForStation(game, sites);
    if (!site) continue;
    const {position, rotation, front, width, depth} = site;
    const group = new THREE.Group();
    group.name = 'INTA ' + label;
    const block = (...args) => addBlock(group, unit, ...args);
    const plaque = makePlaque(label, logo);
    plaques.push({ plaque, personal });
    for (const side of [-1, 1]) {
      block(wood, side * .75, .54, 0, .15, 1.08, .16);
      block(wood, side * .75, .075, 0, .31, .15, .53);
    }
    block(top, 0, 1.16, 0, 2.02, .71, .16);
    for (const side of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.96, .67), plaque.material);
      plate.position.set(0, 1.16, side * .085);
      if (side < 0) plate.rotation.y = Math.PI;
      group.add(plate);
    }
    let lastBump = -Infinity;
    const {physical} = game.objects.add({ model: group, updateMaterials: false }, {
      type: 'dynamic', position, rotation, sleeping: true, friction: .7,
      colliders: [
        {shape:'cuboid', parameters:[width, .09, depth], mass:.035, position:{x:0,y:.09,z:0}},
        {shape:'cuboid', parameters:[width, .31, .09], mass:.285, position:{x:0,y:1.16,z:0}},
      ],
      contactThreshold:5,
      onCollision(force, point) {
        game.audio.groups.get('hitBrick').playRandomNext(force, point);
        const body = physical.body;
        const now = game.ticker.elapsed;
        const center = body.translation();
        const direction = new THREE.Vector3(center.x, 0, center.z).sub(game.player.position).setY(0);
        const distance = direction.length();
        if (distance < .05 || distance > 2.6 || now - lastBump < .8 || game.physicalVehicle.xzSpeed < .8) return;
        // Give a bumper hit leverage at the panel so the light stand tips.
        lastBump = now;
        direction.multiplyScalar(body.mass() * Math.min(2.8, 1 + force * .03) / distance);
        body.applyImpulseAtPoint(direction, {x:center.x, y:center.y + 1.45, z:center.z}, true);
      },
    });
    signs.push({label, body:physical.body});
    const approach = front;
    const buttons = game.inputs.interactiveButtons;
    const remove = () => buttons.removeItems(['interact']);
    const interact = route === 'behindTheScene' ? () => game.menu.open(route) : () => navigate(route);
    game.interactivePoints.create(approach, label, InteractivePoints.ALIGN_LEFT, InteractivePoints.STATE_CONCEALED,
      interact, () => buttons.addItems(['interact']), remove, remove);

  }
  document.documentElement.dataset.intaStations = String(plaques.length);
  refresh();
  return {
    updateBuild(build) { currentBuild = build; refresh(); },
    describe() { return signs.map(({label, body}) => ({label, position:body.translation(), rotation:body.rotation(), dynamic:!body.isFixed()})); },
  };
}

import * as THREE from 'three/webgpu';
import { InteractivePoints } from './Game/InteractivePoints.js';

// Each desk sits beside an original fast-travel point, facing the approach.
// Keep the author's rooms, moving machinery, physics and game triggers intact.
export const stations = [
  ['projects', 'PC workshop', 'pc-builder', -3.4, 1.9],
  ['lab', 'PC repair lab', 'workstation', 2.8, -2.2],
  ['timeMachine', 'Technology Museum', 'technology-museum', -2.8, 1.9],
  ['bowling', 'Arcade', 'arcade', -3.1, 1.8],
  ['landing', 'Support desk', 'services', -3.0, -1.9],
  ['behindTheScene', 'Discovery room', 'discover', -2.8, 2.0],
];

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
  for (const [area, label, route, dx, dz] of stations) {
    const spawn = game.respawns.getByName(area).position;
    const group = new THREE.Group();
    group.name = 'INTA ' + label;
    const position = new THREE.Vector3(spawn.x + dx, 0, spawn.z + dz);
    const block = (material, x, y, z, width, height, depth) => {
      const mesh = new THREE.Mesh(unit, material);
      mesh.scale.set(width, height, depth);
      mesh.position.set(x, y, z);
      group.add(mesh);
    };
    const personal = area === 'projects';
    const plaque = makePlaque(label, logo);
    plaques.push({ plaque, personal });
    block(wood, -1.02, .46, 0, .18, .92, .9);
    block(wood, 1.02, .46, 0, .18, .92, .9);
    block(top, 0, .99, 0, 2.45, .18, 1.12);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(2.35, .59), plaque.material);
    plate.position.set(0, .71, .575);
    group.add(plate);
    game.objects.add({ model: group, updateMaterials: false }, {
      type: 'fixed', position, colliders: [{shape:'cuboid', parameters:[1.23,.54,.57], position:{x:0,y:.54,z:0}}]
    });
    const approach = position.clone().add(new THREE.Vector3(0, 1.7, 1.2));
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
  refresh();
  return build => { currentBuild = build; refresh(); };
}

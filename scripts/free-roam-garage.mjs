import * as THREE from 'three/webgpu';
import { color, mix, uniform, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshDefaultMaterial } from './Game/Materials/MeshDefaultMaterial.js';
import { createPaintWheel, isPaintHex } from './inta-paint-wheel.js';

const bayName = 'inta-garage';
const preferenceKey = 'inta.freeRoam.paint';
const effectsKey = 'inta.freeRoam.lights';
const paints = {
  red: { label: 'INTA Red', swatch: '#ee4549' },
  'inta-green': { label: 'INTA Green', swatch: '#79ce38', shadow: '#236339' },
  'inta-blue': { label: 'INTA Blue', swatch: '#40aaff', shadow: '#253995' },
};

function makeVehicleLighting(vehicle) {
  const glow = uniform(new THREE.Color());
  const boost = uniform(new THREE.Color());
  const glowMix = uniform(0);
  const boostMix = uniform(0);
  const preview = uniform(0);
  const tint = (output, pigment, amount) => {
    const peak = output.r.max(output.g).max(output.b);
    return vec4(mix(output.rgb, pigment.mul(peak), amount), output.a);
  };
  vehicle.parts.chassis.traverse(mesh => {
    if (!mesh.isMesh || !/^cellsEnergy/i.test(mesh.name)) return;
    const material = mesh.material.clone();
    material.outputNode = tint(tint(material.outputNode, glow, glowMix), boost, preview.mul(boostMix));
    mesh.material = material;
  });
  const energy = vehicle.parts.energy;
  if (energy?.material.outputNode) {
    energy.material.outputNode = tint(energy.material.outputNode, boost, boostMix.mul(vehicle.boostAnimation.mixUniform));
  }
  const trails = vehicle.boostTrails.instance;
  return (colors, showBoost) => {
    if (colors.glow) glow.value.set(colors.glow);
    if (colors.boost) {
      boost.value.set(colors.boost);
      trails.intaTint.value.copy(boost.value);
    }
    glowMix.value = colors.glow ? 1 : 0;
    boostMix.value = trails.intaTintMix.value = colors.boost ? 1 : 0;
    preview.value = showBoost ? 1 : 0;
  };
}

// Paved verge on the inside of the northwest circuit bend.
function findBay(game) {
  const terrain = game.world.floor.physical.colliders[0];
  const { Ray, Cuboid, QueryFilterFlags } = game.RAPIER;
  const anchor = new THREE.Vector3(-59.4375, 0, -36);
  const rotation = new THREE.Quaternion();
  const at = (x, y, z) => new THREE.Vector3(x, y, z).add(anchor);
  function height(x, z) {
    const p = at(x, 6, z);
    const hit = terrain.castRay(new Ray(p, {x: 0, y: -1, z: 0}), 8, false);
    return hit >= 0 ? p.y - hit : NaN;
  }
  const floor = height(0, 0);
  if (!Number.isFinite(floor) || floor < -.15) return null;
  for (const x of [-2.65, 0, 2.65]) {
    for (const z of [-2.9, 0, 2.65, 5.1, 7.5]) {
      const y = height(x, z);
      if (!Number.isFinite(y) || Math.abs(y - floor) > .15) return null;
    }
  }
  anchor.y = floor;
  const occupied = (x, y, z, rx, ry, rz) => game.physics.world.intersectionWithShape(
    at(x, y, z), rotation, new Cuboid(rx, ry, rz), QueryFilterFlags.EXCLUDE_SENSORS, undefined, terrain,
  );
  if (occupied(0, 1.55, -.1, 2.66, 1.54, 2.79) ||
      occupied(0, .91, 5.1, 1.65, .9, 2.5)) return null;
  return { anchor, approach: at(0, .7, 6.9), rotation };
}

function makeSign() {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 176;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#111010';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#cfb484';
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, 748, 156);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffedc9';
  ctx.font = 'bold 65px Nunito, sans-serif';
  ctx.fillText('INTA PAINTWORKS', 122, 76, 615);
  ctx.fillStyle = '#e5c69b';
  ctx.font = 'bold 23px Nunito, sans-serif';
  ctx.fillText('DRIVE IN FOR A RESPRAY', 125, 131);
  for (const [index, paint] of Object.values(paints).entries()) {
    ctx.fillStyle = paint.swatch;
    ctx.fillRect(40 + index * 18, 52, 10, 67);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshBasicMaterial({map, toneMapped: false});
}

function buildBay(game, {anchor, rotation}) {
  const model = new THREE.Group();
  model.name = 'INTA Paintworks';
  const canopy = new THREE.Group();
  model.add(canopy);
  const shell = new MeshDefaultMaterial({colorNode:color('#315b60')});
  const trim = new MeshDefaultMaterial({colorNode:color('#e8c894')});
  const frame = new MeshDefaultMaterial({colorNode:color('#533943')});
  const deck = new MeshDefaultMaterial({colorNode:color('#847678'), hasLightBounce:false});
  const stripe = new MeshDefaultMaterial({colorNode:color('#f5cb82'), hasLightBounce:false});
  const fixture = new THREE.MeshBasicMaterial({color:0xffe8aa, toneMapped:false});
  const pilot = new THREE.MeshBasicMaterial({color:0x91f0da, toneMapped:false});
  const batches = new Map();
  const roofing = new Map();
  const transform = new THREE.Object3D();
  const block = (material, x, y, z, width, height, depth, pitch = 0, parts = batches) => {
    const geometry = new THREE.BoxGeometry();
    transform.position.set(x, y, z);
    transform.rotation.set(pitch, 0, 0);
    transform.scale.set(width, height, depth);
    transform.updateMatrix();
    geometry.applyMatrix4(transform.matrix);
    if (!parts.has(material)) parts.set(material, []);
    parts.get(material).push(geometry);
  };
  // Set the surface flush with the verge so the wheels cross the seam naturally.
  block(deck, 0, -.015, -.24, 4.84, .075, 5.12);
  block(deck, 0, -.015, 2.76, 3.66, .075, .88);
  block(shell, 0, 1.17, -2.56, 4.88, 2.35, .22);
  block(frame, 0, .35, -2.43, 4.84, .51, .14);
  block(trim, 0, 2.21, 1.51, 4.81, .55, .26);
  block(frame, 0, 2.56, -.63, 5.12, .18, 4.12, -.105, roofing);
  block(shell, 0, 2.66, -.64, 5.28, .13, 4.17, -.105, roofing);
  for (let i = -5; i <= 5; i++) block(trim, i * .45, 2.736, -.64, .033, .035, 4.08, -.105, roofing);
  for (const side of [-1, 1]) {
    const x = side * 2.26;
    block(shell, x, .53, -.57, .21, 1.04, 3.95);
    block(frame, x, 1.17, -.59, .26, .11, 3.91);
    for (const z of [-2.44, 1.49]) {
      block(trim, x, 1.11, z, .26, 2.23, .33);
      block(frame, x, .13, z, .36, .26, .42);
    }
    for (const z of [-2, -1.34, -.68, -.02, .64, 1.3]) {
      block(stripe, side * 1.55, .026, z, .085, .006, .32);
    }
    block(frame, side * 1.2, 2.29, -.66, .18, .11, 2.51, -.09);
    block(fixture, side * 1.2, 2.227, -.66, .09, .035, 2.38, -.09);
    block(frame, side * 2.03, .29, 2.38, .16, .56, .16);
    block(trim, side * 2.03, .45, 2.38, .18, .10, .18);
    block(pilot, x, 1.72, 1.674, .11, .35, .026);
  }
  for (const [i, paint] of Object.values(paints).entries()) {
    const sample = new MeshDefaultMaterial({colorNode:color(paint.swatch)});
    block(sample, (i - 1) * 1.15, 1.51, -2.412, .99, .47, .035);
  }
  for (const [parts, group] of [[batches, model], [roofing, canopy]]) {
    for (const [material, shapes] of parts) {
      group.add(new THREE.Mesh(mergeGeometries(shapes), material));
      for (const shape of shapes) shape.dispose();
    }
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.86, .88), makeSign());
  sign.position.set(0, 2.32, 1.65);
  model.add(sign);
  game.objects.add({model, updateMaterials:false}, {
    type:'fixed', position:anchor, rotation,
    colliders:[
      ...[-2.26, 2.26].map(x => ({shape:'cuboid', parameters:[.15, .58, 2.12], position:{x, y:.58, z:-.52}})),
      {shape:'cuboid', parameters:[2.43, 1.16, .12], position:{x:0, y:1.16, z:-2.56}},
      ...[-2.03, 2.03].map(x => ({shape:'cuboid', parameters:[.09, .29, .09], position:{x, y:.29, z:2.38}})),
    ],
  });
  return canopy;
}

export function installGarage(game, site = findBay(game), getCustomization = () => null) {
  if (!site) return null;
  const canopy = buildBay(game, site);
  game.respawns.items.set(bayName, {
    name:bayName, position:site.approach, rotation:Math.PI / 2,
  });
  const modal = game.modals.items.get(bayName);
  const dialog = modal.element;
  const choices = dialog.querySelector('[data-inta-paints]');
  const applyButton = dialog.querySelector('[data-inta-apply-paint]');
  const status = dialog.querySelector('[data-inta-paint-status]');
  const taskLight = uniform(0);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let selection, applied, lastVehicle, original, originalMaterial, canopyOpen = 0, visited = false;
  const clearLights = {glow:null, boost:null};
  let lighting, savedLights = {...clearLights}, previewLights = savedLights;
  let activeCustomization = null;
  let customLights = {...clearLights};
  let customPaint = 'factory';
  try {
    const saved = localStorage.getItem(preferenceKey);
    if (Object.hasOwn(paints, saved)) applied = saved;
    const lights = JSON.parse(localStorage.getItem(effectsKey));
    for (const channel of ['glow','boost'])
      if (isPaintHex(lights?.[channel])) savedLights[channel] = lights[channel];
  } catch { /* Painting still works with storage unavailable. */ }
  const resetWheel = createPaintWheel(dialog.querySelector('[data-inta-effect-wheel]'), (colors, channel, changed) => {
    previewLights = colors;
    updateLights(colors, channel === 'boost');
    if (changed) applyButton.disabled = false;
  });

  function updateLights(colors, boost) {
    lighting(colors,boost);
    activeCustomization?.setLights(colors,boost);
  }

  function prepareCustomization() {
    const next = getCustomization() ?? null;
    if (activeCustomization === next) return;
    activeCustomization = next;
    customPaint = 'factory';
    customLights = {...clearLights};
    if (activeCustomization) {
      try {
        const saved = localStorage.getItem(`${preferenceKey}:${next.key}`);
        if (Object.hasOwn(paints,saved)) customPaint = saved;
        const lights = JSON.parse(localStorage.getItem(`${effectsKey}:${next.key}`));
        for (const channel of ['glow','boost']) {
          if (isPaintHex(lights?.[channel])) customLights[channel] = lights[channel];
        }
      } catch { /* Current choices continue to work for this page. */ }
      activeCustomization.setPaint(customPaint,paints[customPaint]?.swatch);
    }
    previewLights = activeCustomization ? customLights : savedLights;
    updateLights(previewLights,false);
  }

  function prepareVehicle() {
    const vehicle = game.world.visualVehicle;
    if (lastVehicle === vehicle) return;
    lastVehicle = vehicle;
    lighting = makeVehicleLighting(vehicle);
    lighting(savedLights, false);
    for (const [name, paint] of Object.entries(paints)) {
      const material = paint.shadow
        ? game.materials.createGradient(name, paint.swatch, paint.shadow)
        : vehicle.paints.choices.red.clone();
      const pigment = paint.shadow ? material._colorNode : vehicle.paints.choices.red._colorNode;
      const worldLight = material.outputNode;
      material.outputNode = vec4(mix(worldLight.rgb, pigment, taskLight), worldLight.a);
      vehicle.paints.choices[name] = material;
    }
    if (applied) vehicle.paints.changeTo(applied);
  }

  function highlight(name) {
    for (const button of choices.children)
      button.setAttribute('aria-pressed', String(button.dataset.intaPaint === name));
  }
  function paintPreview(name, label) {
    selection = name;
    if (activeCustomization) activeCustomization.setPaint(name,paints[name]?.swatch);
    else lastVehicle.paints.changeTo(name);
    highlight(name);
    applyButton.disabled = false;
    status.textContent = label + ' preview';
  }
  const factory = document.createElement('button');
  factory.type = 'button';
  factory.dataset.intaPaint = 'factory';
  factory.textContent = 'Factory cream';
  factory.hidden = true;
  factory.addEventListener('click', () => paintPreview('factory',factory.textContent));
  choices.append(factory);
  for (const [name, {label, swatch}] of Object.entries(paints)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.intaPaint = name;
    const chip = document.createElement('span');
    chip.style.backgroundColor = swatch;
    chip.setAttribute('aria-hidden', 'true');
    button.append(chip, label);
    button.addEventListener('click', () => paintPreview(name,label));
    choices.append(button);
  }
  modal.events.on('open', () => {
    prepareVehicle();
    prepareCustomization();
    factory.hidden = !activeCustomization;
    factory.textContent = activeCustomization?.factoryLabel ?? 'Factory cream';
    const material = lastVehicle.parts.bodyPainted.material;
    originalMaterial = material;
    original = activeCustomization?.paint ??
      (Object.keys(lastVehicle.paints.choices).find(key => lastVehicle.paints.choices[key] === material) || 'red');
    selection = undefined;
    highlight(original);
    applyButton.disabled = true;
    status.textContent = original === 'factory' ? factory.textContent : paints[original]?.label || '';
    resetWheel(activeCustomization ? customLights : savedLights);
  });
  modal.events.on('close', () => {
    if (activeCustomization && selection) {
      activeCustomization.setPaint(customPaint,paints[customPaint]?.swatch);
    } else if (selection && originalMaterial) {
      lastVehicle.parts.bodyPainted.material = originalMaterial;
      for (const wheel of lastVehicle.wheels.items)
        if (wheel.painted) wheel.painted.material = originalMaterial;
    }
    previewLights = activeCustomization ? customLights : savedLights;
    updateLights(previewLights, false);
    game.canvasElement.focus({preventScroll:true});
  });
  applyButton.addEventListener('click', () => {
    if (activeCustomization) {
      if (selection) customPaint = selection;
      customLights = {...previewLights};
      try {
        localStorage.setItem(`${preferenceKey}:${activeCustomization.key}`,customPaint);
        localStorage.setItem(`${effectsKey}:${activeCustomization.key}`,JSON.stringify(customLights));
      } catch { /* Current choices still apply. */ }
      game.modals.close();
      return;
    }
    if (selection) {
      applied = selection;
      originalMaterial = lastVehicle.paints.choices[applied];
    }
    savedLights = {...previewLights};
    try {
      if (applied) localStorage.setItem(preferenceKey, applied);
      localStorage.setItem(effectsKey, JSON.stringify(savedLights));
    } catch { /* Current choices still apply. */ }
    game.modals.close();
  });
  game.ticker.events.on('tick', () => {
    prepareVehicle();
    prepareCustomization();
    const p = game.player.position;
    const x = p.x - site.anchor.x, z = p.z - site.anchor.z;
    const target = modal.isOpen ? 1 : 0;
    const speed = reduceMotion.matches ? 1 : .14;
    canopyOpen = THREE.MathUtils.lerp(canopyOpen, target, speed);
    canopy.scale.z = 1 - .76 * canopyOpen;
    canopy.position.z = -2.7 * .76 * canopyOpen;
    taskLight.value = Math.max(0, Math.min(1, (2 - z) * 1.4)) * .85 * canopyOpen;
    if (Math.abs(x) > 2.5 || Math.abs(z) > 3) visited = false;
    if (visited || game.player.intaOnFoot || !game.inputs.filters.has('wandering') || game.modals.current || game.menu.current?.isOpen ||
        Math.abs(x) >= 1.25 || z < -1.65 || z > 1.38 ||
        Math.abs(p.y - site.anchor.y) > 1.4 || game.physicalVehicle.xzSpeed > 2.1) return;
    visited = true;
    const chassis = game.physicalVehicle.chassis.physical.body;
    chassis.setLinvel({x:0, y:chassis.linvel().y, z:0}, true);
    game.modals.open(bayName);
  }, 12);
  prepareVehicle();
  return () => ({
    location: site.anchor.toArray(),
    approach: site.approach.toArray(),
    paint: activeCustomization?.paint ?? (Object.keys(lastVehicle.paints.choices).find(key => lastVehicle.paints.choices[key] === lastVehicle.parts.bodyPainted.material)
      || game.achievements.rewards.current.name),
    lights: {...previewLights},
    boostTrail: lastVehicle.boostTrails.left.alpha > 0,
    open: modal.isOpen,
  });
}

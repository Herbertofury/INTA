import * as THREE from 'three/webgpu';
import { color, length, mix, smoothstep, texture, uniform, uv } from 'three/tsl';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import assets from './inta-herbie-assets.js';
import { installRadio } from './inta-herbie-radio.js';
import { createHerbieTrust, herbieTorque, readTorqueCurves } from './inta-herbie-trust.js';
import { createHerbieFollower } from './inta-herbie-follow.js';
import { mountHerbieLights } from './inta-herbie-lights.js';
import { mountHerbieRagtop } from './inta-herbie-ragtop.js';
import { createHerbieExcitement } from './inta-herbie-excitement.js';
import { odometerAngles, speedometerAngle } from './inta-herbie-odometer.js';

const covers = [
  { name: 'Left door', names: /^(bug_door_L$|bug_door_FL_|bug_door_window_L|bug_door_vent_L|bug_trim_door_L|bug_door_L_mirror)/u,
    center: [0.72, 0.64, 0.22], axis: 'y', angle: -1.07, target: 'bug_door_FL_handle' },
  { name: 'Right door', names: /^(bug_door_R$|bug_door_FR_|bug_door_window_R|bug_door_vent_R|bug_trim_door_R|bug_door_R_mirror)/u,
    center: [-0.72, 0.64, 0.22], axis: 'y', angle: 1.07, target: 'bug_door_FR_handle' },
  { name: 'Front luggage compartment', names: /^(bug_hood$|bug_hood_handle|bug_hood_hinges|bug_trim_hood)/u,
    center: [0, 0.8, 0.7], axis: 'x', angle: -0.87, target: 'bug_hood_handle' },
  { name: 'Rear engine compartment', names: /^(bug_trunk$|bug_trunk_handle)/u,
    center: [0, 0.84, -1.25], axis: 'x', angle: 0.84, target: 'bug_trunk_handle' },
  { name: 'Glovebox', names: /^bug_dashboard_glovebox_(hatch|knob)/u,
    center: [-0.29, 0.88, 0.538], axis: 'x', angle: -1.02, target: 'bug_dashboard_glovebox_knob' },
];
const carSelection = 'inta:free-roam:vehicle';
const trustKey = 'inta:free-roam:herbie-trust';
const personalityKey = 'inta:free-roam:herbie-personality';
const mileageKey = 'inta:free-roam:beetle-odometer';
const driverHeightAdjustment = -0.83;
const originalGoodyearRadius = 0.3415;
const corners = ['FR', 'FL', 'RR', 'RL'];

async function loadVehicleBuffer(configuration) {
  const buffer = new Uint8Array(configuration.modelBytes);
  const abort = new AbortController();
  const jobs = configuration.modelParts.map(async part => {
    const response = await fetch(part.url,{signal:abort.signal});
    if (!response.ok || !response.body) throw Error('Herbie model download failed: ' + response.status);
    const reader = response.body.getReader();
    let position = 0;
    let segmentIndex = 0;
    try {
      while (true) {
        const {value,done} = await reader.read();
        if (done) break;
        const end = position + value.byteLength;
        if (end > part.bytes) throw Error('Herbie model chunk has extra data');
        for (let index = segmentIndex; index < part.segments.length; index++) {
          const [source, destination, size] = part.segments[index];
          if (source >= end) break;
          const from = Math.max(position, source);
          const to = Math.min(end, source + size);
          buffer.set(value.subarray(from - position, to - position), destination + from - source);
          if (to === source + size) segmentIndex++;
        }
        position = end;
      }
      if (position !== part.bytes) throw Error('Incomplete Herbie model chunk');
    } finally {
      reader.releaseLock();
    }
  });
  try {
    await Promise.all(jobs);
    return buffer.buffer;
  } catch (error) {
    abort.abort();
    throw error;
  }
}

function mountMirrors(body) {
  const mirrors = [];
  for (const name of ['bug_int_mirror', 'bug_door_L_mirror_teardrop']) {
    const assembly = body.getObjectByName(name);
    // The mirror assembly has the original chrome surround and a separate
    // reflectance mesh. gltfpack may merge identical base materials by value.
    assembly?.traverse(mesh => {
      if (!mesh.isMesh || /chrome/u.test(mesh.material.name)) return;
      const normals = mesh.geometry.attributes.normal;
      if (!normals) return;
      const surface = new THREE.Vector3();
      const sample = new THREE.Vector3();
      for (let index = 0; index < normals.count; index++) {
        surface.add(sample.fromBufferAttribute(normals,index));
      }
      if (surface.lengthSq() < 0.01) return;
      mesh.geometry.computeBoundingBox();
      const center = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
      const direction = surface.normalize();
      const horizontal = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP,direction).normalize();
      const vertical = new THREE.Vector3().crossVectors(direction,horizontal);
      if (horizontal.lengthSq() < 0.01) return;
      const geometry = mesh.geometry.clone();
      const position = geometry.attributes.position;
      const uv = new Float32Array(position.count * 2);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let index = 0; index < position.count; index++) {
        sample.fromBufferAttribute(position,index).sub(center);
        const x = sample.dot(horizontal);
        const y = sample.dot(vertical);
        uv[2*index] = x;
        uv[2*index+1] = y;
        minX = Math.min(minX,x); maxX = Math.max(maxX,x);
        minY = Math.min(minY,y); maxY = Math.max(maxY,y);
      }
      if (maxX === minX || maxY === minY) return;
      for (let index = 0; index < uv.length; index+=2) {
        uv[index] = 1 - (uv[index] - minX) / (maxX - minX);
        uv[index+1] = 1 - (uv[index+1] - minY) / (maxY - minY);
      }
      const aspect = (maxX-minX)/(maxY-minY);
      const reflection = new THREE.RenderTarget(256, Math.round(256 / aspect), {type:THREE.HalfFloatType});
      const glass = new THREE.MeshBasicMaterial({map:reflection.texture,color:0xe6edf5,toneMapped:false});
      const camera = new THREE.PerspectiveCamera(46, aspect, 0.065, 95);
      geometry.setAttribute('uv', new THREE.BufferAttribute(uv,2));
      mirrors.push({mesh, center, direction, reflection, glass, camera, geometry, base:mesh.material, source:mesh.geometry});
    });
  }
  return mirrors;
}

function setupModel(game, scene, status, curves, radio, key, configuration) {
  const body = scene.getObjectByName('Herbie');
  if (!body) throw Error('The converted Herbie scene is missing its named body');
  const root = new THREE.Group();
  const mount = new THREE.Group();
  mount.rotation.y = Math.PI / 2;
  mount.position.y = driverHeightAdjustment;
  root.add(mount);
  mount.add(body);
  root.visible = false;
  const controller = new AbortController();
  const eventOptions = {signal:controller.signal};
  const ticks = [];
  function onTick(callback,order) {
    ticks.push(callback);
    game.ticker.events.on('tick',callback,order);
  }
  body.traverse(object => {
    if (!object.isMesh || object.material.transparent) return;
    object.castShadow = true;
    object.receiveShadow = true;
  });

  // Folio's daylight is mostly authored in node materials. The converted car
  // uses glTF PBR, so it needs fill on faces the existing sun does not reach.
  const fill = new THREE.HemisphereLight(0xffecd4, 0x717a96, 1.73);
  root.add(fill);
  const { physicalVehicle: car, player } = game;
  const original = game.world.visualVehicle;
  const originalObjects = [original.parts.chassis, ...original.wheels.items.map(wheel => wheel.container)];
  const originalRadius = car.wheels.settings.radius;
  const originalPositions = car.wheels.items.map(wheel => wheel.basePosition.clone());
  const originalHeights = {...car.suspensionsHeights};
  const tireBounds = new THREE.Box3();
  body.updateWorldMatrix(true,true);
  const wheels = corners.map((corner, index) => {
    const steering = body.getObjectByName(`wheel_${corner}`);
    if (!steering) throw Error(`Missing original wheel ${corner}`);
    const roll = new THREE.Group();
    const tire = steering.children.find(part => /(?:^|_)tire_/u.test(part.name));
    const measuredRadius = tire ? tireBounds.setFromObject(tire).getSize(new THREE.Vector3()).y * 0.5 : 0;
    const sourceRadius = configuration.tireRadii?.[corner[0]];
    const radius = sourceRadius ?? (Number.isFinite(measuredRadius) && measuredRadius > 0 ? measuredRadius : originalGoodyearRadius);
    roll.add(...[...steering.children]);
    steering.add(roll);
    return {
      steering, roll, index, radius,
      wheelPosition: new THREE.Vector3(steering.position.z, originalPositions[index].y, -steering.position.x),
    };
  });
  const driveRadius = (wheels[2].radius + wheels[3].radius) / 2;
  const steeringWheel = body.getObjectByName('bug_steeringwheel');
  const speedometer = body.getObjectByName('bug_needle_speedo');
  const drums = Array.from({length:5}, (_, index) => body.getObjectByName(`bug_odometer_digit${index + 1}`));
  const drumRest = drums.map(drum => drum?.quaternion.clone());
  let mileage = Math.max(0, Number(localStorage.getItem(mileageKey)) || 0);
  let lastSavedMileage = mileage;
  let odometerElapsed = 0.1;
  const drumAxis = new THREE.Vector3(-1,0,0);
  function saveMileage() {
    if (mileage === lastSavedMileage) return;
    try {
      localStorage.setItem(mileageKey, String(mileage));
      lastSavedMileage = mileage;
    } catch { /* The current drive still keeps its mileage. */ }
  }
  const needle = body.getObjectByName('bug_radio_needle');
  const tuningKnob = body.getObjectByName('bug_radio_knobs_tune');
  const volumeKnob = body.getObjectByName('bug_radio_knobs_volume');
  const ignitionKey = body.getObjectByName('bug_ignition_key');
  const wiperSwitch = body.getObjectByName('bug_controls_dashboard_wiper_knob');
  const fuelCap = body.getObjectByName('bug_fueltank_cap');
  const fuelCapPosition = fuelCap?.position.clone();
  const fuelCapRotation = fuelCap?.quaternion.clone();
  const wiperBlades = ['bug_wiper_L','bug_wiper_R'].map(name => {
    const object = body.getObjectByName(name);
    return object ? {object, rest:object.quaternion.clone()} : null;
  }).filter(Boolean);
  const steeringStart = steeringWheel?.quaternion.clone();
  const speedometerStart = speedometer?.quaternion.clone();
  const needleStart = needle?.position.clone();
  const tuningStart = tuningKnob?.quaternion.clone();
  const volumeStart = volumeKnob?.quaternion.clone();
  const ignitionStart = ignitionKey?.quaternion.clone();
  const axisZ = new THREE.Vector3(0, 0, 1);
  const audio = new Map();
  const playEffect = (name,loop = false) => {
    if (!assets[name] || game.audio.mute.active || document.hidden) return;
    if (!audio.has(name)) audio.set(name, new Audio(assets[name]));
    const sound = audio.get(name);
    sound.currentTime = 0;
    sound.loop = loop;
    sound.volume = loop ? 0.31 : 0.62;
    sound.play().catch(() => {});
  };
  const roof = mountHerbieRagtop(body,playEffect,name => audio.get(name)?.pause());
  const rotation = new THREE.Quaternion();
  const raycaster = new THREE.Raycaster();
  const cursor = new THREE.Vector2();
  const actionTargets = new Map();
  const hint = document.querySelector('[data-inta-vehicle-hint]');
  const lensBounds = new THREE.Box3();
  const lensSurface = new THREE.Raycaster();
  const toBody = body.matrixWorld.clone().invert();
  const boostAnchors = ['L','R'].map((side,index) => {
    const trails = original.boostTrails;
    const reference = index ? trails.rightReference : trails.leftReference;
    const trail = index ? trails.right : trails.left;
    const lens = body.getObjectByName(`bug_taillight_us_${side}_glass`);
    const redGlass = [];
    lens?.traverse(part => {
      if (part.isMesh && /^bug_ta(?:il|li)light_us_glass_R[LR](?:\.|$)/u.test(part.material.name)) redGlass.push(part);
    });
    // COLLADA lamp nodes share the model origin. Locate the exposed red lens
    // itself, excluding the amber indicator in the same assembly.
    const bounds = lensBounds.makeEmpty();
    for (const part of redGlass) {
      if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
      bounds.union(part.geometry.boundingBox.clone().applyMatrix4(toBody.clone().multiply(part.matrixWorld)));
    }
    if (bounds.isEmpty()) throw Error(`Missing Herbie ${side} rear lamp geometry`);
    const position = bounds.getCenter(new THREE.Vector3());
    position.z = bounds.min.z - .12;
    const origin = body.localToWorld(position.clone());
    const direction = body.localToWorld(position.clone().add(new THREE.Vector3(0,0,1))).sub(origin).normalize();
    lensSurface.set(origin,direction);
    const hit = lensSurface.intersectObjects(redGlass,false)[0];
    if (hit) body.worldToLocal(position.copy(hit.point));
    else position.z = bounds.min.z;
    position.z -= .012;
    return {reference,trail,position,originalPosition:reference.position.clone(),parent:reference.parent};
  });
  const lamps = mountHerbieLights(game,body);
  let boostMix = 0;
  let boostPreview = false;
  const controlDistance = 9.5;
  const box = new THREE.Box3();
  const targets = covers.map(cover => {
    const parts = body.children.filter(object => cover.names.test(object.name));
    const pivot = new THREE.Group();
    pivot.position.fromArray(cover.center);
    body.add(pivot);
    body.updateMatrixWorld(true);
    for (const part of parts) pivot.attach(part);
    const target = pivot.getObjectByName(cover.target);
    if (target) addControl(target,cover.name,() => {
      entry.open = !entry.open;
      status.textContent = cover.name + (entry.open ? ' opened.' : ' closed.');
      if (cover.name === 'Glovebox') playEffect(entry.open ? 'glovebox-open.ogg' : 'glovebox-close.ogg');
    });
    const entry = { cover, pivot, open: false };
    return entry;
  });
  let ignition = 2;
  let shown = false;
  let hornPressed = false;
  let wipers = false;
  let wiperPosition = 0;
  let wiperDirection = 1;
  let capOpen = false;
  let capProgress = 0;
  let trustFrames = 0;
  let lastSpeed = 0;
  let personality = localStorage.getItem(personalityKey) !== 'classic';
  const trust = createHerbieTrust(Number(localStorage.getItem(trustKey)));
  const personalityRow = document.querySelector('[data-inta-personality-row]');
  const togglePersonality = personalityRow.querySelector('[data-inta-personality]');
  const trustText = personalityRow.querySelector('[data-inta-trust]');
  const call = document.querySelector('[data-inta-follow]');
  const follower = createHerbieFollower(game);
  const excitement = createHerbieExcitement();
  function showPersonality() {
    togglePersonality.textContent = personality ? 'Herbie mode' : 'Classic mode';
    togglePersonality.setAttribute('aria-pressed', String(personality));
    trustText.textContent = personality ? `Trust ${trust.value}` : '';
  }
  togglePersonality.addEventListener('click', () => {
    personality = !personality;
    localStorage.setItem(personalityKey, personality ? 'herbie' : 'classic');
    showPersonality();
  },eventOptions);
  function showFollow() {
    const available = shown && personality && player.intaOnFoot;
    if (!available && follower.active) follower.set(false);
    call.hidden = !available;
    call.textContent = follower.active ? 'Stay here' : 'Call Herbie';
  }
  call.addEventListener('click', () => {
    if (call.hidden) return;
    follower.set(!follower.active);
    if (follower.active) {
      targets[0].open = targets[1].open = false;
      playEffect('requesting.ogg');
    }
    showFollow();
  },eventOptions);
  const horn = assets['horn.ogg'] ? new Audio(assets['horn.ogg']) : null;
  if (horn) horn.preload = 'none';

  function addControl(object, label, action, adjust) {
    if (object) actionTargets.set(object, {label,action,adjust});
  }
  function toggleLid(lid) {
    const label = lid.side === 'L' ? 'Left eyelid' : 'Right eyelid';
    lid.target = lid.target === 0 ? 1 : 0;
    status.textContent = `${label} ${lid.target ? 'engaged' : 'restored'}.`;
  }
  addControl(ignitionKey, 'Ignition key', () => {
    ignition = (ignition + 1) % 3;
    status.textContent = ['Ignition off.', 'Accessory power.', 'Engine running.'][ignition];
  });
  addControl(lamps.lightsSwitch,'Headlights',() => { status.textContent = lamps.cycle(); });
  addControl(lamps.lever,'Turn signal',event => { status.textContent = lamps.indicate(event.shiftKey ? 1 : -1); });
  for (const lid of lamps.lids) {
    const label = lid.side === 'L' ? 'Left eyelid' : 'Right eyelid';
    addControl(lid.part,label,() => toggleLid(lid));
  }
  addControl(roof?.handle,'Ragtop latch',() => { status.textContent = roof.toggle(ignition !== 0); });
  document.addEventListener('keydown', event => {
    if (!shown || player.intaOnFoot || event.repeat || document.querySelector('dialog:modal') ||
        game.modals.current || game.menu.current?.isOpen ||
        event.target.closest('button,input,select,textarea,[contenteditable="true"]')) return;
    if (event.code === 'KeyL') status.textContent = lamps.cycle();
    if (event.code === 'BracketLeft' || event.code === 'BracketRight') {
      const left = event.code === 'BracketLeft';
      const lid = event.shiftKey && lamps.lids.find(part => part.side === (left ? 'L' : 'R'));
      if (lid) toggleLid(lid);
      else status.textContent = lamps.indicate(left ? -1 : 1);
    }
    if (event.code === 'KeyU' && roof) status.textContent = roof.toggle(ignition !== 0);
    if (event.code === 'KeyZ' && (game.view.intaPerspective === 'cockpit' || player.intaOnFoot)) {
      findControl(0,0,game.view.camera)?.action(event);
    }
  },eventOptions);
  if (wiperBlades.length === 2) addControl(wiperSwitch,'Windshield wipers',() => {
    wipers = !wipers;
    status.textContent = wipers ? 'Windshield wipers on.' : 'Windshield wipers off.';
  });
  addControl(tuningKnob,'Radio tuning',event => radio.tune(event.shiftKey ? -1 : 1),radio.tune);
  addControl(volumeKnob,'Radio power and volume',event => event.shiftKey ? radio.adjustVolume(1) : radio.toggle(),radio.adjustVolume);
  addControl(fuelCap,'Fuel cap',() => {
    if (!targets[2].open) return;
    capOpen = !capOpen;
    playEffect(capOpen ? 'fuel-cap-open.ogg' : 'fuel-cap-close.ogg');
    status.textContent = capOpen ? 'Fuel cap opened.' : 'Fuel cap seated.';
  });
  for (let index = 0; index < 5; index++) {
    const preset = body.getObjectByName(`bug_radio_buttons${index + 1}`) ?? body.getObjectByName(`bug_radio_buttons.${index + 1}`);
    addControl(preset,`Radio preset ${index + 1}`,event => radio.preset(index,event.shiftKey));
  }
  const windows = targets.slice(0, 2).map(({pivot}, index) => {
    const side = index === 0 ? 'L' : 'R';
    const sign = side === 'L' ? 1 : -1;
    const crank = pivot.getObjectByName(`bug_door_F${side}_window_handle`);
    const glass = pivot.getObjectByName(`bug_door_window_${side}_glass`);
    const latch = pivot.getObjectByName(`bug_door_vent_${side}_handle`);
    const vent = new THREE.Group();
    // Pivot line through dv1f/dv2f on the original door vent nodes.
    vent.position.set(0.553 * sign, 1.25446, 0.253692).sub(pivot.position);
    pivot.add(vent);
    pivot.updateMatrixWorld(true);
    for (const name of [`bug_door_vent_${side}`,`bug_door_vent_${side}_glass`,`bug_door_vent_${side}_handle`]) {
      const part = pivot.getObjectByName(name);
      if (part) vent.attach(part);
    }
    const state = {
      crank, glass, vent, sign, start:glass?.position.clone(), crankRest:crank?.quaternion.clone(),
      ventAxis:new THREE.Vector3(0.032836 * sign, -0.23619, 0.012).normalize(),
      lowered:false, open:false, travel:0,
    };
    addControl(crank,side === 'L' ? 'Driver window crank' : 'Passenger window crank',() => {
      state.lowered = !state.lowered;
      playEffect(state.lowered ? 'window-down.ogg' : 'window-up.ogg');
      status.textContent = (side === 'L' ? 'Driver' : 'Passenger') + (state.lowered ? ' window lowered.' : ' window raised.');
    });
    addControl(latch,'Vent window latch',() => {
      state.open = !state.open;
      status.textContent = state.open ? 'Vent window opened.' : 'Vent window closed.';
    });
    return state;
  });
  const mirrors = mountMirrors(body);
  const originalPaint = configuration.sourcePaint ?? [0.82,0.83,0.71];
  const cream = color(new THREE.Color().setRGB(...originalPaint,THREE.SRGBColorSpace));
  const respray = uniform(new THREE.Color());
  const resprayAmount = uniform(0);
  const paintMaterials = new Map();
  body.traverse(mesh => {
    if (!mesh.isMesh || !/^bug_body_paint\./u.test(mesh.material.name) || !mesh.material.map) return;
    const original = mesh.material;
    if (!paintMaterials.has(original)) {
      const paint = new THREE.MeshPhysicalNodeMaterial();
      THREE.MeshPhysicalMaterial.prototype.copy.call(paint, original);
      const livery = texture(original.map,uv(original.map.channel)).rgb;
      const matchingCream = smoothstep(0.012,0.065,length(livery.sub(cream))).oneMinus();
      paint.colorNode = mix(livery,respray,matchingCream.mul(resprayAmount));
      paintMaterials.set(original,paint);
    }
    mesh.material = paintMaterials.get(original);
  });
  const spread = new THREE.PointLight(0xb980ef,0,3.2,1.45);
  spread.position.set(0,-0.43,0);
  root.add(spread);
  let paintName = 'factory';
  let reflecting = false;
  const mirrorPoint = new THREE.Vector3();
  const mirrorNormal = new THREE.Vector3();
  const mirrorRay = new THREE.Vector3();
  const mirrorQuaternion = new THREE.Quaternion();
  const mirrorViewProjection = new THREE.Matrix4();
  const mirrorFrustum = new THREE.Frustum();
  const {renderer} = game.rendering;
  let mirrorFrame = 0;
  let nextMirror = 0;

  function reflectMirrors(enabled) {
    if (reflecting === enabled) return;
    reflecting = enabled;
    nextMirror = 0;
    for (const mirror of mirrors) {
      mirror.mesh.material = enabled ? mirror.glass : mirror.base;
      mirror.mesh.geometry = enabled ? mirror.geometry : mirror.source;
    }
  }

  function renderMirror() {
    const viewCamera = game.view.camera;
    mirrorFrustum.setFromProjectionMatrix(mirrorViewProjection.multiplyMatrices(viewCamera.projectionMatrix,viewCamera.matrixWorldInverse),
      viewCamera.coordinateSystem,viewCamera.reversedDepth);
    let mirror;
    for (let index=0;index<mirrors.length;index++) {
      const surface=mirrors[mirrorFrame++ % mirrors.length];
      surface.mesh.updateWorldMatrix(true,false);
      if(mirrorFrustum.intersectsObject(surface.mesh)){mirror=surface;break;}
    }
    if (!mirror) return;
    const previous = renderer.getRenderTarget();
    const previousMrt = renderer.getMRT();
    const previousAutoClear = renderer.autoClear;
    mirror.mesh.getWorldQuaternion(mirrorQuaternion);
    mirror.mesh.localToWorld(mirrorPoint.copy(mirror.center));
    mirrorNormal.copy(mirror.direction).applyQuaternion(mirrorQuaternion);
    mirrorRay.copy(mirrorPoint).sub(viewCamera.position).normalize().reflect(mirrorNormal);
    mirror.camera.position.copy(mirrorPoint).addScaledVector(mirrorRay, 0.06);
    mirror.camera.lookAt(mirrorPoint.addScaledVector(mirrorRay, 1));
    try {
      // The camera pass happens before the main renderer and excludes both
      // mirror surfaces. WebGPU never reads a target it is writing to.
      for (const surface of mirrors) surface.mesh.visible = false;
      renderer.setMRT(null);
      renderer.setRenderTarget(mirror.reflection);
      renderer.autoClear = true;
      renderer.render(game.scene, mirror.camera);
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setMRT(previousMrt);
      renderer.autoClear = previousAutoClear;
      for (const surface of mirrors) surface.mesh.visible = true;
    }
  }

  onTick(() => {
    if (!shown) return;
    if (call.hidden === Boolean(personality && player.intaOnFoot)) showFollow();
    const speed = Math.abs(car.forwardSpeed);
    // A rolling RPM estimate uses the VW release's first forward gear and
    // final drive. This adapter does not simulate shifts or converter slip.
    const rpm = Math.min(8000, Math.max(850, speed * 60 / car.wheels.perimeter * 2.06 * 4.12));
    car.intaTorqueScale = personality && curves ? herbieTorque(curves, rpm, trust.value) / herbieTorque(curves, rpm, 0) : 1;
    if (personality && !player.intaOnFoot && ignition === 2) {
      trustFrames += Math.min(game.ticker.deltaScaled, 0.05) * 60;
      while (trustFrames >= 1) {
        trustFrames--;
        if (trust.sample({wheelSpeed:speed, steeringInput:player.steering, obstructed:lastSpeed - speed > 1.1})) {
          localStorage.setItem(trustKey, String(trust.value));
          showPersonality();
        }
      }
    }
    lastSpeed = speed;
    if (ignition < 2) {
      player.accelerating = 0;
      player.boosting = 0;
    }
    if (player.intaOnFoot && personality) follower.update();
    const reaction = excitement.update(game.ticker.deltaScaled, {
      trust:personality ? trust.value : 0, powered:ignition > 0, stationary:Math.abs(car.forwardSpeed) <= 2,
      seated:!player.intaOnFoot, doorOpen:targets[0].open, following:follower.active,
    });
    car.intaFrontHop = reaction.pulse;
    if (reaction.horn) playEffect(reaction.horn);
    if (reaction.door !== null) targets[0].open = reaction.door;
  }, 1);
  onTick(() => {
    if (!shown) return;
    root.position.copy(car.position);
    root.quaternion.copy(car.quaternion);
    const dt = game.ticker.deltaScaled;
    const stiffness = 1 - Math.exp(-dt * 16);
    const speed = car.forwardSpeed;
    if (Math.abs(speed) >= 0.2 && wheels.some(({index}) => car.controller.wheelIsInContact(index))) mileage += Math.abs(speed) * dt;
    odometerElapsed += dt;
    if (odometerElapsed >= 0.1) {
      odometerElapsed = 0;
      const angles = odometerAngles(mileage, configuration.imperial);
      drums.forEach((drum,index) => {
        if (drum) drum.quaternion.copy(drumRest[index]).multiply(rotation.setFromAxisAngle(drumAxis, THREE.MathUtils.degToRad(angles[index])));
      });
      if (mileage - lastSavedMileage >= 25) saveMileage();
    }
    for (const {steering, roll, index, radius} of wheels) {
      const wheel = car.wheels.items[index];
      const originalHeight = original.wheels.items[index].container.position.y;
      const center = wheel.suspensionLength === null ? originalHeight : wheel.basePosition.y - wheel.suspensionLength;
      steering.position.y = THREE.MathUtils.lerp(steering.position.y,
        center - driverHeightAdjustment, stiffness);
      steering.rotation.y = index < 2 ? original.wheels.steering : 0;
      if (!player.braking || Math.abs(player.accelerating) > 0.01) {
        roll.rotation.x = (roll.rotation.x + speed * dt / radius) % (Math.PI * 2);
      }
    }
    for (const {cover, pivot, open} of targets) {
      pivot.rotation[cover.axis] = THREE.MathUtils.lerp(pivot.rotation[cover.axis], open ? cover.angle : 0, stiffness);
    }
    for (const state of windows) {
      state.travel = THREE.MathUtils.lerp(state.travel, state.lowered ? 1 : 0, 1 - Math.exp(-dt * 2.6));
      if (state.glass) {
        // dw1's travel is the original window hydro's 7.5x extension
        // from the closed position, converted into glTF's axes.
        state.glass.position.copy(state.start);
        state.glass.position.x += state.sign * 0.04713 * state.travel;
        state.glass.position.y -= 0.3051 * state.travel;
        state.glass.position.z += 0.00456 * state.travel;
      }
      if (state.crank) state.crank.quaternion.copy(state.crankRest).multiply(rotation.setFromAxisAngle(axisZ, state.travel * THREE.MathUtils.degToRad(2200)));
      state.vent.quaternion.slerp(rotation.setFromAxisAngle(state.ventAxis, state.open ? 0.58 * state.sign : 0), stiffness);
    }
    if (fuelCap) {
      capProgress = THREE.MathUtils.lerp(capProgress, capOpen ? 1 : 0, stiffness);
      fuelCap.position.copy(fuelCapPosition).y += capProgress * 0.075;
      fuelCap.quaternion.copy(fuelCapRotation).multiply(rotation.setFromAxisAngle(axisZ, -capProgress * Math.PI));
    }
    if (steeringWheel) steeringWheel.quaternion.copy(steeringStart).multiply(rotation.setFromAxisAngle(axisZ, original.wheels.steering * -5.8));
    if (speedometer) speedometer.quaternion.copy(speedometerStart).multiply(rotation.setFromAxisAngle(axisZ,
      THREE.MathUtils.degToRad(speedometerAngle(configuration.speedometer,speed))));
    if (ignitionKey) ignitionKey.quaternion.copy(ignitionStart).multiply(rotation.setFromAxisAngle(axisZ, -0.58 * ignition));
    const boosting = ignition === 2 && !player.intaOnFoot && car.goingForward && player.boosting && player.accelerating > 0;
    boostMix = THREE.MathUtils.lerp(boostMix,boosting ? 1 : 0,1 - Math.exp(-dt * (boosting ? 25 : 12)));
    lamps.update(ignition !== 0,game.view.intaPerspective === 'cockpit',boostPreview ? 1 : boostMix);
    roof?.update(dt,ignition !== 0);
    if (ignition !== 0 && (wipers || wiperPosition > 0)) {
      if (wiperPosition === 0) playEffect('wipers.ogg');
      wiperPosition = THREE.MathUtils.clamp(wiperPosition + dt * 60 * 0.023 * wiperDirection, 0, 1);
      if (wiperPosition === 1 || wiperPosition === 0) wiperDirection *= -1;
      for (const {object, rest} of wiperBlades) {
        object.quaternion.copy(rest).multiply(rotation.setFromAxisAngle(axisZ, wiperPosition * (Math.PI * 2 / 3)));
      }
    }
    const radioState = radio.update(configuration.hasRadio && ignition !== 0,
      targets[0].open || targets[1].open || (roof?.describe() ?? 0) > 0.18 ||
      windows.some(state => state.open || state.travel > 0.35));
    if (needle) needle.position.x = needleStart.x - (radioState.frequency - 87.5) / 20.5 * 0.163;
    if (tuningKnob) tuningKnob.quaternion.copy(tuningStart).multiply(rotation.setFromAxisAngle(axisZ, -Math.PI * 8 * (radioState.frequency - 87.5) / 20.5));
    if (volumeKnob) volumeKnob.quaternion.copy(volumeStart).multiply(rotation.setFromAxisAngle(axisZ, -radioState.volume * Math.PI * 1.4));

    const honking = game.inputs.actions.get('honk')?.active;
    if (horn && honking && !hornPressed && !player.intaOnFoot && !player.intaParkedCamera && !game.audio.mute.active) {
      horn.currentTime = 0;
      horn.volume = 0.5;
      horn.play().catch(() => {});
    }
    hornPressed = honking;
  // Folio publishes physics at 5 and samples the boost emitters at 8.
  }, 6);
  onTick(() => {
    reflectMirrors(shown && game.view.intaPerspective === 'cockpit');
    const time = game.ticker.elapsed;
    if (reflecting && time >= nextMirror && !game.intaRadioOpen && !game.modals.current && !game.menu.current?.isOpen) {
      nextMirror = time + (game.quality.level === 0 ? 1 / 50 : 1 / 30);
      renderMirror();
    }
  }, 997);

  function pause() {
    saveMileage();
    radio.pause();
    horn?.pause();
    for (const sound of audio.values()) sound.pause();
  }
  const clickableParts = [...actionTargets.keys()];
  function findControl(x,y,camera) {
    cursor.set(x,y);
    raycaster.setFromCamera(cursor,camera);
    raycaster.far = controlDistance;
    const hit = raycaster.intersectObjects(clickableParts,true)[0];
    if (!hit) return null;
    const obscured = raycaster.intersectObject(body,true).find(item => item.object.visible && !item.object.material?.transparent);
    if (obscured && obscured.distance + 0.033 < hit.distance &&
        !box.setFromObject(hit.object).containsPoint(obscured.point)) return null;
    let object = hit.object;
    while (object && !actionTargets.has(object)) object = object.parent;
    return actionTargets.get(object) ?? null;
  }
  let nextHover = 0;
  function pointerControl(event,camera) {
    const bounds = game.canvasElement.getBoundingClientRect();
    return findControl((event.clientX-bounds.left)/bounds.width*2-1,
      1-(event.clientY-bounds.top)/bounds.height*2,camera);
  }
  function clearHover() {
    hint.hidden = true;
    game.canvasElement.style.cursor = '';
  }

  game.scene.add(root);
  window.addEventListener('pagehide', saveMileage, {signal:controller.signal});
  return {
    show(state) {
      shown = state;
      root.visible = state;
      personalityRow.hidden = !state;
      if (state) showPersonality();
      for (const object of originalObjects) object.visible = !state;
      for (const {reference,trail,position,originalPosition,parent} of boostAnchors) {
        (state ? body : parent).add(reference);
        reference.position.copy(state ? position : originalPosition);
        trail.intaWidth.value = state ? .46 : 1;
        trail.lastPosition.set(Infinity,Infinity,Infinity);
      }
      if (!state) boostMix = 0;
      car.intaRearDrive = state;
      if (!state) car.intaFrontHop = null;
      car.wheels.settings.radius = state ? driveRadius : originalRadius;
      car.wheels.perimeter = car.wheels.settings.radius * Math.PI * 2;
      for (const [name, length] of Object.entries(originalHeights)) {
        car.suspensionsHeights[name] = length + (state ? originalRadius - driveRadius : 0);
      }
      for (const {index, wheelPosition, radius} of wheels) {
        const position = state ? wheelPosition : originalPositions[index];
        car.wheels.items[index].basePosition.copy(position);
        car.controller.setWheelChassisConnectionPointCs(index, position);
        car.controller.setWheelRadius(index, state ? radius : originalRadius);
      }
      if (!state) {
        clearHover();
        reflectMirrors(false);
        pause();
      }
      showFollow();
    },
    pause,
    destroy() {
      pause();
      controller.abort();
      for (const tick of ticks) game.ticker.events.off('tick',tick);
      reflectMirrors(false);
      root.removeFromParent();
      const geometries = new Set();
      const materials = new Set();
      const textures = new Set();
      root.traverse(object => {
        if (!object.isMesh) return;
        geometries.add(object.geometry);
        for (const material of [object.material].flat()) materials.add(material);
      });
      for (const mirror of mirrors) {
        mirror.reflection.dispose();
        geometries.add(mirror.geometry);
        materials.add(mirror.glass);
      }
      for (const material of paintMaterials.keys()) materials.add(material);
      for (const material of materials) {
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
        material.dispose();
      }
      for (const geometry of geometries) geometry.dispose();
      for (const texture of textures) texture.dispose();
    },
    customization: {
      key:key === 'bug_hrb_1969' ? 'herbie-1969' : key,
      factoryLabel:key === 'bug_hrb_1969' ? 'Factory cream' : 'Original finish',
      get paint() { return paintName; },
      setPaint(name, swatch) {
        paintName = name;
        resprayAmount.value = swatch ? 1 : 0;
        if (swatch) respray.value.set(swatch);
      },
      setLights(colors,preview) {
        boostPreview = preview;
        lamps.setBoostColor(colors.boost);
        const active = colors.glow;
        spread.intensity = active ? 11 : 0;
        if (active) spread.color.set(active);
      },
    },
    cameras: {
      cockpit: { point: [-0.18, 1.24 + driverHeightAdjustment, -0.2555], fov: 55, pitch: -0.09 },
      hood: { point: [1.22, 0.92 + driverHeightAdjustment, 0], fov: 65 },
      bumper: { point: [2.15, 0.51 + driverHeightAdjustment, 0], fov: 70 },
    },
    interact(event, camera) {
      pointerControl(event,camera)?.action(event);
    },
    adjustment(event, camera) {
      return pointerControl(event,camera)?.adjust;
    },
    hover(event,camera) {
      if (!event) { clearHover(); return; }
      if (event.pointerType !== 'mouse' || performance.now() < nextHover) return;
      nextHover = performance.now() + 72;
      const control = pointerControl(event,camera);
      if (!control) { clearHover(); return; }
      hint.textContent = control.label;
      hint.hidden = false;
      game.canvasElement.style.cursor = 'pointer';
    },
    describe: () => ({
      model:configuration.name, ignition, personality, trust:trust.value, wipers, capOpen,
      following:follower.active, mirrors:reflecting ? mirrors.length : 0,
      lighting:lamps.describe(),
      odometer:{meters:mileage, imperial:configuration.imperial},
      tires:wheels.map(({radius,steering})=>({radius,model:steering.children[0]?.children.find(part=>/(?:^|_)tire_/u.test(part.name))?.name})),
      ragtop:roof?.describe(),
      windows:windows.map(({lowered,open}) => ({lowered, ventOpen:open})),
      openings:targets.filter(item => item.open).map(item => item.cover.name), radio:radio.describe(),
    }),
  };
}

export function installHerbie(game) {
  const button = document.querySelector('[data-inta-herbie]');
  const radioButton = document.querySelector('[data-inta-radio]');
  const status = document.querySelector('[data-inta-perspective-status]');
  const row = document.querySelector('[data-inta-vehicle-row]');
  const select = row.querySelector('[data-inta-vehicle]');
  const defaultKey = 'bug_hrb_1969';
  const previousKey = 'inta:free-roam:herbie-edition';
  const {configurations} = assets;
  let chosen = localStorage.getItem(previousKey);
  if (!Object.hasOwn(configurations,chosen)) chosen = defaultKey;
  let model;
  let loadedKey;
  let active;
  let loadCurves;
  if (!configurations[defaultKey]) return () => active;
  const radio = installRadio(game,game.physicalVehicle,assets['radio-snow.ogg'],status);
  for (const [key,configuration] of Object.entries(configurations)) select.add(new Option(configuration.name,key));
  select.value = chosen;
  row.hidden = select.options.length < 2;
  button.hidden = false;
  async function driveHerbie(key) {
    const configuration = configurations[key];
    if (!configuration || button.disabled) return false;
    button.disabled = select.disabled = true;
    button.textContent = `Loading ${configuration.name}…`;
    try {
      if (!model || loadedKey !== key) {
        const loader = game.resourcesLoader.getLoader('gltf');
        loader.setMeshoptDecoder(MeshoptDecoder);
        const buffer = await loadVehicleBuffer(configuration);
        if (assets['dynamic_torque_graph.csv']) {
          loadCurves ??= fetch(assets['dynamic_torque_graph.csv']).then(async response => {
            if (!response.ok) throw Error('Herbie torque table download failed: ' + response.status);
            return readTorqueCurves(await response.text());
          }).catch(error => {
            loadCurves = undefined;
            throw error;
          });
        }
        const [gltf, curves] = await Promise.all([
          loader.parseAsync(buffer, ''),
          loadCurves,
        ]);
        if (active) active.show(false);
        let next;
        try {
          next = setupModel(game,gltf.scene,status,curves,radio,key,configuration);
        } catch (error) {
          if (active) active.show(true);
          throw error;
        }
        model?.destroy();
        model = next;
        loadedKey = key;
      }
      model.show(true);
      active = model;
      radioButton.hidden = !configuration.hasRadio;
      localStorage.setItem(carSelection, 'herbie-1969');
      localStorage.setItem(previousKey,key);
      button.textContent = 'Original car';
      status.textContent = configuration.name + ' selected.';
      return true;
    } catch (error) {
      console.error('Could not load the original Herbie model', error);
      button.textContent = active ? 'Original car' : 'Retry Herbie';
      status.textContent = 'That Herbie edition could not load. The current vehicle is ready.';
      return false;
    } finally {
      button.disabled = select.disabled = false;
    }
  }
  select.addEventListener('change',async () => {
    const selection = select.value;
    if (!active || await driveHerbie(selection)) {
      chosen = selection;
      localStorage.setItem(previousKey,chosen);
    } else select.value = chosen;
  });
  button.addEventListener('click',() => {
    if (!active) {
      driveHerbie(chosen);
      return;
    }
    active.show(false);
    active = null;
    radioButton.hidden = true;
    localStorage.setItem(carSelection,'standard');
    button.textContent = 'Drive Herbie';
    status.textContent = 'Original vehicle selected.';
  });
  if (localStorage.getItem(carSelection) === 'herbie-1969') driveHerbie(chosen);
  return () => active;
}

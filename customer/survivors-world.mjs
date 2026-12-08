import {
  AdditiveBlending, AmbientLight, Box3, BoxGeometry, BufferGeometry, CanvasTexture,
  Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide,
  Float32BufferAttribute, Fog, GLTFLoader, Group, HemisphereLight, IcosahedronGeometry,
  InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera,
  Plane, PlaneGeometry, Points, PointsMaterial, Raycaster, RingGeometry, Scene, TorusGeometry,
  Vector2, Vector3, WebGLRenderer,
} from './assets/cyber-survivors/renderer-vendor.mjs';

const scale = 1 / 40;
const palette = {
  endpoint: { deck: '#173044', alternate: '#214057', edge: '#62edff', glow: '#afb2ff', label: '01 / ENDPOINT', bay: 'QUARANTINE DECK' },
  network: { deck: '#192b39', alternate: '#31414c', edge: '#ffc66d', glow: '#54ffcd', label: '02 / NETWORK', bay: 'RELAY STATION' },
  ai: { deck: '#262644', alternate: '#373961', edge: '#c8a1fd', glow: '#42fbf7', label: '03 / AI INFRASTRUCTURE', bay: 'MODEL VAULT' },
};
const signatures = {
  rush: { color: '#ff904d', geometry: new ConeGeometry(.86, 1.85, 3).rotateX(Math.PI / 2) },
  swarm: { color: '#f0d461', geometry: new IcosahedronGeometry(.74, 0) },
  shield: { color: '#ae92ff', geometry: new CylinderGeometry(.86, 1.07, .65, 6) },
  burst: { color: '#ff557b', geometry: new IcosahedronGeometry(.97, 1) },
  drain: { color: '#4ce5f2', geometry: new ConeGeometry(.94, 1.65, 5).rotateX(Math.PI / 2) },
};
const modelFiles = {
  server: 'machine_wireless.glb', station: 'satelliteDish_detailed.glb', reactor: 'machine_generatorLarge.glb',
  ship: 'craft_cargoA.glb', canister: 'barrel.glb', rock: 'meteor_detailed.glb',
  tower:'chimney_detailed.glb',vault:'structure_closed.glb',tank:'machine_barrelLarge.glb',turret:'turret_single.glb',
  corridor: 'corridor-wide.glb', hatch: 'gate-door-window.glb',
};
const sources = new Map();
const loadModel = (name) => {
  if (!sources.has(name)) {
    const url = new URL(`./assets/cyber-survivors/${modelFiles[name]}`, import.meta.url);
    const task = new GLTFLoader().loadAsync(url.href).then(gltf => gltf.scene);
    sources.set(name, task);
    task.catch(() => sources.delete(name));
  }
  return sources.get(name);
};

export function createSurvivorsWorld(element, { threats, onDraw, onUnavailable }) {
  const renderer = new WebGLRenderer({ alpha: false, antialias: true, powerPreference: 'high-performance' });
  const surface = renderer.domElement;
  surface.className = 'inta-survivors-world';
  surface.setAttribute('aria-hidden', 'true');
  element.prepend(surface);
  const scene = new Scene();
  scene.background = new Color('#05091a');
  scene.fog = new Fog('#0c142b', 29, 90);
  const camera = new PerspectiveCamera(41, 16 / 9, .1, 120);
  scene.add(new AmbientLight('#aec6ff', .55), new HemisphereLight('#cce9ff', '#5a346e', 1.7));
  const sun = new DirectionalLight('#ffe6cc', 2.1);
  sun.position.set(-8, 16, 7);
  scene.add(sun);

  const group = new Group();
  scene.add(group);
  const local = new Set();
  const staticMaterial = (color, metalness = .26) => own(new MeshStandardMaterial({ color, metalness, roughness: .62 }));
  const lightMaterial = (color) => own(new MeshBasicMaterial({ color }));
  const neutral = staticMaterial('#526478');
  const crateMaterial = staticMaterial('#b26a42', .35);
  const hullMaterial = staticMaterial('#7799b8');
  const shadowMaterial = own(new MeshBasicMaterial({ map: softShadow(), transparent: true, depthWrite: false }));
  const floorShadow = own(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const onFloor = new Plane(new Vector3(0, 1, 0), 0);
  const marker = new Object3D(), vector = new Vector3(), look = new Vector3();
  const ray = new Raycaster(), ndc = new Vector2();
  const particles = new InstancedMesh(own(new IcosahedronGeometry(.22, 0)), lightMaterial('#8dfafa'), 400);
  const packetMesh=own(new InstancedMesh(own(new IcosahedronGeometry(.19,1)), lightMaterial('#ffffff'), 512));
  packetMesh.frustumCulled=false;
  const spectrum={yara:0x77eaff,suricata:0xff9f60,backup:0x68ffb0,filter:0xffd074,input:0xb89aff,access:0x99c8ff,rate:0xff8faa,patch:0xaaff82};
  const shotColor=new Color();
  scene.add(packetMesh);
  const eyes = new InstancedMesh(own(new BoxGeometry(.36, .16, .28)), lightMaterial('#fdf2c1'), 220);
  const halos = new InstancedMesh(own(new RingGeometry(.94, 1, 32).rotateX(-Math.PI / 2)),
    own(new MeshBasicMaterial({ color: '#c6b9ff', side: DoubleSide, transparent: true, opacity: .8 })), 220);
  const enemyGroups = Object.fromEntries(Object.entries(signatures).map(([id, kind]) => {
    const mesh = new InstancedMesh(kind.geometry, own(new MeshStandardMaterial({
      color: kind.color, emissive: kind.color, emissiveIntensity: .36, metalness: .48, roughness: .35,
    })), 220);
    scene.add(mesh);
    mesh.frustumCulled = false;
    return [id, mesh];
  }));
  eyes.frustumCulled = particles.frustumCulled = halos.frustumCulled = false;
  const ship = new Group();
  const dome = new Mesh(own(new IcosahedronGeometry(.58, 0)), hullMaterial);
  dome.position.y = .53;
  const shipLight = new Mesh(own(new RingGeometry(.82, .88, 40).rotateX(-Math.PI / 2)), lightMaterial('#89f8ff'));
  shipLight.position.y = .031;
  ship.add(dome, shipLight, shadow(2.5));
  scene.add(ship, particles, halos, eyes);
  const pulse = new Mesh(own(new RingGeometry(.95, 1, 72).rotateX(-Math.PI / 2)),
    own(new MeshBasicMaterial({ color: '#86fcff', transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })));
  scene.add(pulse);

  const stars = [];
  for (let i = 1; i <= 1500; i++) {
    stars.push(Math.sin(i * 41.41) * (32 + i % 55), -10 - (i % 23), Math.cos(i * 13.76) * (28 + i % 54));
  }
  const nebula = own(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(stars, 3)));
  scene.add(new Points(nebula, own(new PointsMaterial({ color: '#a7caff', size: .135, transparent: true, opacity: .8 }))));
  const planet = new Mesh(own(new IcosahedronGeometry(8.8, 4)), staticMaterial('#655890', 0));
  planet.position.set(25, -10, -34);
  scene.add(planet);
  for (let i = 0; i < 4; i++) {
    const rings = new Mesh(own(new RingGeometry(10.8 + i * 1.55, 11.5 + i * 1.55, 80)), own(new MeshBasicMaterial({
      color: i % 2 ? '#c1a2e2' : '#89b5f3', side: DoubleSide, transparent: true, opacity: .32 - i * .05, depthWrite: false,
    })));
    rings.rotation.set(-1.1, -.35, .2);
    rings.position.copy(planet.position);
    scene.add(rings);
  }

  let stage, generation = 0, disposed = false, crates = [], heading = 0, previousX, previousY;
  let lastWidth = 0, lastHeight = 0, lastRatio = 0;
  const zoneResources = new Set();
  const models = Object.keys(modelFiles);
  let modelCount = 0;
  let pendingDraw=0;
  const resize = new ResizeObserver(() => { if (!disposed && !latest?.running) onDraw(); });
  let latest;
  resize.observe(element);
  surface.addEventListener('webglcontextlost', unavailable);

  function own(resource) { local.add(resource); return resource; }
  function zone(resource) { zoneResources.add(resource); return resource; }
  function unavailable(event) { event.preventDefault(); onUnavailable(); }
  function softShadow() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 48;
    const ctx = canvas.getContext('2d');
    const fade = ctx.createRadialGradient(24, 24, 5, 24, 24, 24);
    fade.addColorStop(0, '#000b');
    fade.addColorStop(1, '#0000');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 48, 48);
    return own(new CanvasTexture(canvas));
  }
  function shadow(size) {
    const mesh = new Mesh(floorShadow, shadowMaterial);
    mesh.scale.set(size, 1, size);
    mesh.position.y = .02;
    return mesh;
  }
  function box(parent, geometry, material, x, y, z, width = 1, height = 1, depth = 1) {
    const object = new Mesh(geometry, material);
    object.position.set(x, y, z);
    object.scale.set(width, height, depth);
    parent.add(object);
    return object;
  }
  function install(name, destination, width, fallback, version = generation) {
    loadModel(name).then(template => {
      if (disposed || version !== generation) return;
      const mesh = template.clone(true);
      const bounds = new Box3().setFromObject(mesh);
      const size = bounds.getSize(new Vector3());
      const center = bounds.getCenter(new Vector3());
      const factor = width / Math.max(size.x, size.z);
      mesh.scale.setScalar(factor);
      mesh.position.set(-center.x * factor, -bounds.min.y * factor + .12, -center.z * factor);
      destination.add(mesh);
      if (fallback) fallback.visible = false;
      modelCount++;
      if (!latest?.running && !pendingDraw) pendingDraw=requestAnimationFrame(()=>{pendingDraw=0;if(!disposed&&!latest?.running)onDraw();});
    }).catch(() => {});
  }
  function floorLabel(colors, x, z, angle) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = colors.edge;
    ctx.fillRect(0, 10, 11, 105);
    ctx.font = '700 28px monospace';
    ctx.fillText(colors.label, 28, 43);
    ctx.fillStyle = '#dcefff';
    ctx.font = 'bold 46px sans-serif';
    ctx.fillText(colors.bay, 25, 95);
    const map = zone(new CanvasTexture(canvas));
    const mat = zone(new MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: DoubleSide }));
    const plate = new Mesh(zone(new PlaneGeometry(12, 3).rotateX(-Math.PI / 2)), mat);
    plate.position.set(x, .008, z);
    plate.rotation.y = angle;
    group.add(plate);
  }
  function batchBoxes(boxes) {
    const materials = new Map();
    group.updateMatrixWorld(true);
    for (const mesh of boxes) {
      if (!materials.has(mesh.material)) materials.set(mesh.material, new Map());
      const geometries = materials.get(mesh.material);
      if (!geometries.has(mesh.geometry)) geometries.set(mesh.geometry, []);
      geometries.get(mesh.geometry).push(mesh);
    }
    for (const [material, geometries] of materials) {
      for (const [geometry, meshes] of geometries) {
        if (meshes.length < 2) continue;
        const batch = zone(new InstancedMesh(geometry, material, meshes.length));
        meshes.forEach((mesh, i) => {
          batch.setMatrixAt(i, mesh.matrixWorld);
          mesh.removeFromParent();
        });
        group.add(batch);
      }
    }
  }
  const cube = own(new BoxGeometry(1, 1, 1));
  const ring = own(new RingGeometry(.84, .9, 48).rotateX(-Math.PI / 2));
  const cylinder = own(new CylinderGeometry(1, 1.08, 1, 32));
  function makeZone(name, layout) {
    stage = name;
    generation++;
    modelCount = 0;
    group.clear();
    const lastShipModel = ship.getObjectByName('ship-model-slot');
    if (lastShipModel) ship.remove(lastShipModel);
    for (const resource of zoneResources) resource.dispose();
    zoneResources.clear();
    const colors = palette[name];
    const width = layout.width * scale, depth = layout.height * scale;
    const deck = zone(new MeshStandardMaterial({ color: colors.deck, roughness: .68, metalness: .24 }));
    const dark = zone(new MeshStandardMaterial({ color: '#101627', roughness: .62, metalness: .42 }));
    const painted = zone(new MeshStandardMaterial({ color: colors.alternate, roughness: .64, metalness: .3 }));
    const brass = zone(new MeshStandardMaterial({ color: '#b08345', roughness: .66, metalness: .31 }));
    const rail = zone(new MeshBasicMaterial({ color: colors.edge }));
    const amber = zone(new MeshBasicMaterial({ color: colors.glow }));
    const floor = box(group, cube, dark, 0, -.65, 0, width + 1.1, 1.22, depth + 1.1);
    floor.name = 'structural deck';
    const color = new Color();
    for(const [sector,relay] of layout.districts.entries()){
      const tiles=zone(new InstancedMesh(cube,deck,23*15));
      tiles.position.set(relay.x*scale-width/2,0,relay.y*scale-depth/2);
      for(let j=0;j<15;j++)for(let i=0;i<23;i++){
        const idx=j*23+i;
        marker.position.set((i-11)*2,-.069,(j-7)*2);
        marker.scale.set(1.965,.135,1.965);
        marker.rotation.set(0,0,0);
        marker.updateMatrix();
        tiles.setMatrixAt(idx,marker.matrix);
        color.setHSL(.52+(sector%7)*.024,.12+(sector%3)*.07,.67+((i*43+j*17)%31)/120);
        tiles.setColorAt(idx,color);
      }
      group.add(tiles);
    }
    const boxes = [];
    const staticBox = (...args) => { boxes.push(box(...args)); };
    layout.districts.forEach((relay,i)=>{
      const x=relay.x*scale-width/2,z=relay.y*scale-depth/2;
      floorLabel({...colors,label:'RELAY '+String(i+1).padStart(2,'0'),bay:relay.name.toUpperCase()},x+8,z+4.3,0);
      staticBox(group,ring,i%2?rail:amber,x,.04,z,2.9,1,2.9);
      staticBox(group,cube,painted,x,.008,z+7,width/layout.columns-.5,.014,.72);
      staticBox(group,cube,rail,x,.019,z+7,width/layout.columns-1,.012,.05);
      staticBox(group,cube,painted,x-6,.008,z,.64,.014,depth/layout.rows);
      staticBox(group,cube,amber,x-6,.021,z,.055,.014,depth/layout.rows-.5);
    });
    for (const side of [-1, 1]) {
      staticBox(group, cube, neutral, 0, -.23, side * depth / 2, width, .53, .26);
      staticBox(group, cube, rail, 0, .065, side * depth / 2, width, .041, .058);
      staticBox(group, cube, neutral, side * width / 2, -.23, 0, .26, .53, depth);
      staticBox(group, cube, rail, side * width / 2, .065, 0, .058, .041, depth);
      staticBox(group, cube, painted, side * 6, .016, 0, 1.03, .028, depth - 1.2);
      for (const lane of [-.45, .45]) staticBox(group, cube, rail, side * 6 + lane, .033, 0, .04, .018, depth - 1.2);
      for (let i = -3; i <= 3; i++) {
        staticBox(group, cube, dark, i * 6.25, .06, side * (depth / 2 - .31), 1.2, .24, .42);
        staticBox(group, cube, amber, i * 6.25, .2, side * (depth / 2 - .31), .84, .044, .14);
        staticBox(group, cube, painted, i * 6.25, .011, side * 3, 4.5, .021, .36);
        staticBox(group, cube, amber, i * 6.25, .028, side * 3, 4.15, .012, .055);
        for (const indent of [-.28, 0, .28]) staticBox(group, cube, brass, i * 6.25 + indent, .018, side * (depth / 2 - .84), .14, .025, .42);
      }
    }
    floorLabel(colors, -10, 10, 0);
    floorLabel(colors, 10, -10, 0);
    for (const size of [3.1, 3.7]) staticBox(group, ring, rail, 0, .031, 0, size, 1, size);
    for (const [type, x, y, size] of layout.props) {
      const pad = new Group();
      pad.position.set(x * scale - width / 2, 0, y * scale - depth / 2);
      pad.add(shadow(size * scale * 3));
      staticBox(pad, cylinder, neutral, 0, .11, 0, size * scale, .22, size * scale);
      staticBox(pad, cylinder, rail, 0, .04, 0, size * scale * 1.04, .06, size * scale * 1.04);
      staticBox(pad, ring, amber, 0, .041, 0, size * scale * 1.32, 1, size * scale * 1.32);
      const socket = new Group();
      socket.position.y = .22;
      socket.rotation.y = x > layout.width / 2 ? -.35 : 2.8;
      pad.add(socket);
      const core = box(socket, cylinder, neutral, 0, .62, 0, .65, 1.23, .65);
      const col=Math.floor(x/1840),row=Math.floor(y/1200);
      const industry=['tank','server','station','tower','reactor','vault','turret'][col];
      const installation=(Math.floor(y/50)+row)%3===0?industry:type;
      install(installation, socket, size * scale * 1.75, core);
      group.add(pad);
    }
    for (const side of [-1, 1]) {
      const gateway = new Group();
      gateway.rotation.y = Math.PI;
      gateway.position.set(side * 10.5, -.8, -depth / 2 - 1.4);
      install('hatch', gateway, 4.3);
      const tunnel = new Group();
      tunnel.position.set(0, 0, 3.1);
      install('corridor', tunnel, 6.4);
      gateway.add(tunnel);
      group.add(gateway);
      staticBox(group, cube, dark, side * 10.5, -1.02, -depth / 2 - 4, 7, .45, 9.4);
      staticBox(group, cube, rail, side * 10.5 + 3.45, -.78, -depth / 2 - 4, .055, .045, 9.4);
    }
    batchBoxes(boxes);
    crates = layout.crates.map((_, index) => {
      const cargo = new Group();
      cargo.add(shadow(1.75));
      box(cargo, cube, crateMaterial, 0, .35, 0, .94, .68, .93);
      for (const x of [-.3, .3]) box(cargo, cube, neutral, x, .705, 0, .085, .055, .94);
      box(cargo, cube, amber, 0, .71, 0, .23, .024, .24);
      if (index === 0 || index === 3) {
        const supply = new Group();
        supply.position.set(.32, .73, -.3);
        install('canister', supply, .19);
        cargo.add(supply);
      }
      group.add(cargo);
      return cargo;
    });
    for (let i = 0; i < 4; i++) {
      const rock = new Group();
      rock.position.set((i % 2 ? -1 : 1) * (28 + i * 4), -3 - i, 13 - i * 9);
      rock.rotation.set(i * 2, i * .6, i);
      install('rock', rock, 3.6 + i * .8);
      group.add(rock);
    }
    const slot = new Group();
    slot.name = 'ship-model-slot';
    slot.position.y = .2;
    ship.add(slot);
    dome.visible = true;
    install('ship', slot, 1.65, dome);
  }
  function render(state, layout, options) {
    if (disposed) return;
    latest = options;
    if (stage !== state.stage) makeZone(state.stage, layout);
    const width = element.clientWidth, height = element.clientHeight;
    if (width < 1 || height < 1) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    if (lastWidth !== width || lastHeight !== height || lastRatio !== ratio) {
      lastWidth = width;
      lastHeight = height;
      lastRatio = ratio;
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
    const halfX = layout.width / 2, halfY = layout.height / 2;
    const place = (object, x, y, h) => object.position.set((x - halfX) * scale, h, (y - halfY) * scale);
    place(ship, state.x, state.y, 0);
    if (previousX !== undefined && options.motion) {
      const dx = state.x - previousX, dy = state.y - previousY;
      if (Math.abs(dx) + Math.abs(dy) > .06) heading = Math.atan2(dx, dy);
    }
    ship.rotation.y = heading;
    previousX = state.x;
    previousY = state.y;
    const wide = Math.max(0, 1.45 - camera.aspect);
    const focusX = ship.position.x;
    const focusZ = ship.position.z;
    camera.position.set(focusX, (options.preview ? 23 : 15.4) + wide * 7, focusZ + (options.preview ? 19 : 11.3) + wide * 5);
    look.set(focusX, 0, focusZ - 2.8);
    camera.lookAt(look);
    for (const mesh of Object.values(enemyGroups)) mesh.count = 0;
    halos.count = eyes.count = 0;
    for (const enemy of state.enemies) {
      const mesh = enemyGroups[threats[enemy.id]?.style] || enemyGroups.shield;
      const size = enemy.boss ? 1.75 : .84;
      place(marker, enemy.x, enemy.y, size * .65 + (options.motion ? .10 * Math.sin(state.t * 6 + enemy.uid) : 0));
      marker.rotation.set(0, Math.atan2(state.x - enemy.x, state.y - enemy.y), 0);
      marker.scale.setScalar(size);
      marker.updateMatrix();
      mesh.setMatrixAt(mesh.count++, marker.matrix);
      marker.translateZ(size * .61);
      marker.position.y += size * .13;
      marker.updateMatrix();
      eyes.setMatrixAt(eyes.count++, marker.matrix);
      if (enemy.shield || enemy.boss) {
        marker.position.y = .07;
        marker.scale.setScalar(enemy.boss ? 2 : 1.13);
        marker.updateMatrix();
        halos.setMatrixAt(halos.count++, marker.matrix);
      }
    }
    for (const mesh of Object.values(enemyGroups)) mesh.instanceMatrix.needsUpdate = true;
    eyes.instanceMatrix.needsUpdate = true;
    halos.instanceMatrix.needsUpdate = true;
    particles.count = Math.min(state.drops.length, particles.instanceMatrix.count);
    for (let i = 0; i < particles.count; i++) {
      const drop = state.drops[i];
      place(marker, drop.x, drop.y, options.motion ? .35 + .12 * Math.sin(state.t * 4 + i) : .35);
      marker.rotation.set(0, options.motion ? state.t * 2 + i : 0, 0);
      marker.scale.set(1, 1.6, 1);
      marker.updateMatrix();
      particles.setMatrixAt(i, marker.matrix);
    }
    particles.instanceMatrix.needsUpdate = true;
    crates.forEach((crate, i) => {
      const body = state.crates[i];
      place(crate, body.x, body.y, 0);
      crate.rotation.y = options.motion ? body.spin : 0;
    });
    packetMesh.count=0;
    for(const shot of state.packets){
      const enemy=state.enemies.find(e=>e.uid===shot.target);
      if(!enemy)continue;
      const angle=Math.atan2(enemy.x-shot.x,enemy.y-shot.y);
      for(let k=0;k<(options.motion?3:1);k++){
        const size=1-k*.27;
        place(marker,shot.x-Math.sin(angle)*k*7,shot.y-Math.cos(angle)*k*7,.68);
        marker.scale.set(size,size,size*1.65);
        marker.rotation.set(0,angle,0);
        marker.updateMatrix();
        packetMesh.setMatrixAt(packetMesh.count,marker.matrix);
        packetMesh.setColorAt(packetMesh.count++,shotColor.setHex(k?spectrum[shot.weapon]:0xfaffff));
      }
    }
    packetMesh.instanceMatrix.needsUpdate=true;
    if(packetMesh.instanceColor)packetMesh.instanceColor.needsUpdate=true;
    const effect = options.pulse;
    pulse.visible = Boolean(effect && state.t - effect.t < .55);
    if (pulse.visible) {
      const fraction = (state.t - effect.t) / .55;
      place(pulse, effect.x, effect.y, .07);
      pulse.scale.setScalar(options.pulseRange * scale * (options.motion ? .15 + .85 * fraction : 1));
      pulse.material.opacity = .9 * (1 - fraction);
    }
    renderer.render(scene, camera);
  }
  function project(x, y, layout, height = 0) {
    vector.set((x - layout.width / 2) * scale, height, (y - layout.height / 2) * scale).project(camera);
    return { x: (vector.x + 1) * element.clientWidth / 2, y: (1 - vector.y) * element.clientHeight / 2 };
  }
  function pick(x, y, layout) {
    const bounds = element.getBoundingClientRect();
    ndc.set((x - bounds.left) / bounds.width * 2 - 1, 1 - (y - bounds.top) / bounds.height * 2);
    ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(onFloor, vector)) return null;
    return { x: vector.x / scale + layout.width / 2, y: vector.z / scale + layout.height / 2 };
  }
  function destroy() {
    disposed = true;
    cancelAnimationFrame(pendingDraw);
    resize.disconnect();
    surface.removeEventListener('webglcontextlost', unavailable);
    surface.remove();
    group.clear();
    scene.clear();
    for (const resource of [...zoneResources, ...local]) resource.dispose();
    renderer.dispose();
  }
  return { render, project, pick, destroy, stats: () => ({
    models: modelCount, requestedModels: models.length, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
  }) };
}

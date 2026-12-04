import * as THREE from 'three/webgpu';
import { color, uniform } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { InteractivePoints } from './Game/InteractivePoints.js';
import { MeshDefaultMaterial } from './Game/Materials/MeshDefaultMaterial.js';
import { Trees } from './Game/World/Trees.js';
import { Foliage } from './Game/World/Foliage.js';
import { Flowers } from './Game/World/Flowers.js';
import { Scenery } from './Game/World/Scenery.js';
import { Benches } from './Game/World/Benches.js';
import { Lanterns } from './Game/World/Lanterns.js';
import { installLandingBrand } from './inta-brand.js';
import { socialLinks } from './inta-profile.js';
import { arrival, checkpoints, circuitLength, garage, heightRange, nearRoad, overlook, paddock, quayBoardwalk,
  quayFurnishings, quayPlinthRadius, quayStations, raceStep, randomAt, resolution,
  roadWidth, routes, sampleGround, size, social, stops, tileSize } from './inta-coast-layout.js';

const palette = {
  lane: '#f3d5b5', asphaltEdge: '#62505a', rumble: '#ae5249', cream: '#e9d5ad', shadow: '#243f43',
  honey: '#dfad64', copper: '#af704c', terra: '#b57e62', sage: '#648d79', rail: '#a8b5ac',
  stone: '#8e9d94', wood: '#805846', beam: '#464448', moss: '#4b6e57', light: '#ffd390',
};

function terrainData() {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./inta-coast-worker.js', import.meta.url), { type: 'module' });
    const finish = (callback, result) => { worker.terminate(); callback(result); };
    worker.onmessage = event => finish(resolve, event.data);
    worker.onerror = event => finish(reject, new Error(event.message || 'Juniper Coast terrain could not load.'));
  });
}

function createTerrain({ pixels, heights, textureSize }) {
  const texture = new THREE.DataTexture(pixels, textureSize, textureSize);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const geometry = new THREE.PlaneGeometry(size, size, resolution, resolution);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) positions.setY(i, heights[i]);
  return { terrainTexture: texture, terrainModel: { scene: { children: [{ geometry }] } } };
}

function makeMap({pixels, textureSize}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = textureSize;
  const context = canvas.getContext('2d');
  const image = context.createImageData(textureSize, textureSize);
  for (let i = 0; i < pixels.length; i += 4) {
    const [pave, grass, water] = [pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255];
    const light = (pixels[i + 3] - 62) * .54;
    image.data[i] = water ? 49 - water * 23 : 138 + pave * 44 - grass * 66 + light;
    image.data[i + 1] = water ? 126 - water * 62 : 130 + pave * 34 - grass * 13 + light;
    image.data[i + 2] = water ? 134 - water * 55 : 104 + pave * 36 - grass * 24 + light;
    image.data[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  const at = position => (position / size + .5) * textureSize;
  for (const [index, route] of [...routes].reverse().entries()) {
    const width = roadWidth[routes.length - index - 1] * textureSize / size;
    context.beginPath();
    context.moveTo(at(route[0][0]), at(route[0][1]));
    for (const [x,z] of route.slice(1)) context.lineTo(at(x), at(z));
    context.lineJoin = context.lineCap = 'round';
    context.lineWidth = width + 3;
    context.strokeStyle = '#efe0b1';
    context.stroke();
    context.lineWidth = width;
    context.strokeStyle = index === routes.length - 1 ? '#384e55' : '#647572';
    context.stroke();
  }
  return canvas.toDataURL();
}

const materials = new Map();
function pigment(hex, emissive = 0, doubleSided = false) {
  const key = `${hex}:${emissive}:${doubleSided}`;
  if (!materials.has(key)) materials.set(key, emissive
    ? new THREE.MeshBasicMaterial({color:new THREE.Color(hex).multiplyScalar(1 + emissive),toneMapped:false})
    : new MeshDefaultMaterial({colorNode:color(hex),hasLightBounce:false,side:doubleSided ? THREE.DoubleSide : THREE.FrontSide}));
  return materials.get(key);
}

const transform = new THREE.Object3D();
const up = new THREE.Vector3(0,1,0);
function batch(group) {
  const items = new Map();
  function add(geometry, material, x, y, z, yaw = 0, pitch = 0) {
    if (geometry.index) {
      const original = geometry;
      geometry = original.toNonIndexed();
      original.dispose();
    }
    transform.position.set(x, y, z);
    transform.rotation.set(pitch, yaw, 0, 'YXZ');
    transform.updateMatrix();
    geometry.applyMatrix4(transform.matrix);
    if (!items.has(material)) items.set(material, []);
    items.get(material).push(geometry);
  }
  return {
    add,
    block(material, x, y, z, w, h, d, yaw = 0, pitch = 0) {
      add(new THREE.BoxGeometry(w, h, d), material, x, y, z, yaw, pitch);
    },
    finish(shadow = true) {
      for (const [material, parts] of items) {
        const mesh = new THREE.Mesh(mergeGeometries(parts), material);
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        group.add(mesh);
        for (const geometry of parts) geometry.dispose();
      }
      return group;
    },
  };
}

function sign(text, detail, width) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 232;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#111010';
  ctx.fillRect(0, 0, 768, 232);
  ctx.strokeStyle = '#c79f63';
  ctx.lineWidth = 7;
  ctx.strokeRect(13, 13, 742, 206);
  ctx.fillStyle = '#fff0cc';
  ctx.font = '900 67px Nunito, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(text, 384, detail ? 97 : 119, 696);
  if (detail) {
    ctx.font = '800 31px Nunito, sans-serif';
    ctx.fillStyle = '#d8b27d';
    ctx.fillText(detail, 384, 165, 655);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * .302), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
  mesh.renderOrder = 3;
  return mesh;
}

function plaque(group, title, caption, x, y, z, width, yaw = 0) {
  const face = sign(title, caption, width);
  face.position.set(x,y,z);
  face.rotation.y = yaw;
  group.add(face);
}

function groundHeight(game, x, z) {
  const ray = new game.RAPIER.Ray({x,y:12,z},{x:0,y:-1,z:0});
  const terrain = game.world.floor.physical.colliders[0];
  const hit = terrain.castRay(ray,16,false);
  return hit >= 0 ? 12 - hit : sampleGround(x,z).height;
}

function fixed(game, group, x, z, colliders = []) {
  const y = groundHeight(game,x,z);
  if (colliders.length) {
    const shapes = colliders.map(collider => {
      if (!Array.isArray(collider)) return collider;
      const [x,y,z,w,h,d,yaw = 0] = collider;
      return { shape:'cuboid', position:{x,y,z}, parameters:[w / 2,h / 2,d / 2],
        quaternion: new THREE.Quaternion().setFromAxisAngle(up,yaw) };
    });
    game.objects.add({model:group, updateMaterials:false}, {
      type:'fixed', position:{x,y,z}, colliders:shapes,
    });
  } else {
    group.position.set(x,y,z);
    game.scene.add(group);
  }
}

function lantern(builder, x, y, z) {
  builder.block(pigment(palette.beam), x,y + 1.1,z,.09,2.2,.09);
  builder.block(pigment(palette.copper), x,y + 2.16,z,.33,.10,.33);
  builder.block(pigment(palette.light, .86), x,y + 2.32,z,.24,.27,.24);
  builder.add(new THREE.ConeGeometry(.28,.22,4),pigment(palette.shadow),x,y + 2.56,z,Math.PI / 4);
}

function point(game, x, z, name, activate) {
  return game.interactivePoints.create(new THREE.Vector3(x, sampleGround(x,z).height + .13, z), name,
    InteractivePoints.ALIGN_RIGHT, InteractivePoints.STATE_CONCEALED, activate,
    () => game.inputs.interactiveButtons.addItems(['interact']),
    () => game.inputs.interactiveButtons.removeItems(['interact']),
    () => game.inputs.interactiveButtons.removeItems(['interact']));
}

function makeCircuit(game) {
  const roadTiles = new Map();
  const vertex = (route, point, offset) => {
    const [x,z] = route[point];
    const loop = route === routes[0];
    const [px,pz] = route[point === 0 && loop ? route.length - 2 : Math.max(0,point - 1)];
    const [nx,nz] = route[point === route.length - 1 && loop ? 1 : Math.min(route.length - 1,point + 1)];
    const magnitude = Math.hypot(nx - px, nz - pz);
    const vx = x - (nz - pz) / magnitude * offset;
    const vz = z + (nx - px) / magnitude * offset;
    return [vx,sampleGround(vx,vz).height + .055,vz];
  };
  const strip = (tile, tag, route, i, min, max, elevation) => {
    const a = vertex(route,i,min), b = vertex(route,i,max);
    const c = vertex(route,i + 1,min), d = vertex(route,i + 1,max);
    if (!tile[tag]) tile[tag] = { positions:[],uvs:[] };
    for (const [x,y,z] of [a,b,c,b,d,c]) tile[tag].positions.push(x,y + elevation,z);
    tile[tag].uvs.push(i,0,i,1,i+1,0,i,1,i+1,1,i+1,0);
  };
  for (const [index, route] of routes.entries()) {
    const half = roadWidth[index] / 2;
    for (let i = 0; i < route.length - 1; i++) {
      const [x,z] = route[i];
      const key = `${Math.floor(x / tileSize)},${Math.floor(z / tileSize)}`;
      if (!roadTiles.has(key)) roadTiles.set(key, {});
      const tile = roadTiles.get(key);
      const junction = index === 0 ? nearRoad(x,z).connectorDistance < 4.25 : nearRoad(x,z).mainDistance < 4.1;
      strip(tile, 'road', route,i,-half,half,index === 0 ? .008 : 0);
      if (!junction) strip(tile, 'asphaltEdge', route,i,-half - .23,-half,-.01);
      if (!junction) strip(tile, 'asphaltEdge', route,i,half,half + .23,-.01);
      if (index === 0 && !junction) {
        strip(tile, 'lane', route,i,-half + .22,-half + .30,.011);
        strip(tile, 'lane', route,i,half - .30,half - .22,.011);
        if (i % 8 < 3) strip(tile,'lane',route,i,-.045,.045,.013);
        if (x < -67 || z < -62 || (x > 62 && z > 10)) {
          const color = i % 8 < 4 ? 'rumble' : 'cream';
          strip(tile,color,route,i,-half - .49,-half + .09,.028);
          strip(tile,color,route,i,half - .09,half + .49,.028);
        }
      }
    }
  }
  const road = new THREE.Group();
  road.name = 'Juniper Circuit road tiles';
  let nativeRoadMaterial;
  for (const tile of roadTiles.values()) {
    for (const [tag, {positions,uvs}] of Object.entries(tile)) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry,tag === 'road' ? nativeRoadMaterial : pigment(palette[tag],0,true));
      if (tag === 'road' && !nativeRoadMaterial) {
        mesh.material.dispose();
        new Scenery(mesh);
        nativeRoadMaterial = mesh.material;
      }
      mesh.receiveShadow = true;
      road.add(mesh);
    }
  }
  game.scene.add(road);
  return roadTiles.size;
}

function courseGuardrails(game) {
  const points = routes[0];
  const steel = pigment(palette.rail), base = pigment(palette.beam);
  let segment;
  function finish() {
    if (!segment) return;
    segment.parts.finish();
    fixed(game,segment.group,segment.x,segment.z,segment.colliders);
    segment = undefined;
  }
  for (let i = 4; i < points.length - 4; i += 4) {
    const [x,z] = points[i];
    if (!(x < -69 && z > -5 && z < 31 || x > 74 && z > 18 && z < 42)) { finish(); continue; }
    const [ax,az] = points[i-2], [bx,bz] = points[i+2];
    const length = Math.hypot(bx-ax,bz-az);
    const sign = x < 0 ? -1 : 1;
    const shiftX = x + sign * 4.18;
    if (nearRoad(shiftX,z).distance < 3.75) { finish(); continue; }
    if (segment && Math.hypot(shiftX-segment.x,z-segment.z) > 12) finish();
    if (!segment) {
      const group = new THREE.Group();
      segment = {group,parts:batch(group),x:shiftX,z,colliders:[]};
    }
    const dx = shiftX - segment.x, dz = z - segment.z;
    const y = sampleGround(shiftX,z).height - sampleGround(segment.x,segment.z).height;
    const turn = Math.atan2(bx - ax,bz - az);
    segment.parts.block(base,dx,y + .45,dz,.14,1.02,.14);
    segment.parts.block(steel,dx,y + .75,dz,.13,.23,length + .22,turn);
    segment.parts.block(pigment(palette.honey,.40),dx - sign * .08,y + .75,dz,.024,.095,.32);
    segment.colliders.push([dx,y + .46,dz,.20,.98,.25]);
    segment.colliders.push([dx,y + .74,dz,.15,.24,length + .20,turn]);
  }
  finish();
}

function arrivalPlaza(game, travel) {
  const structure = new THREE.Group();
  const parts = batch(structure);
  const stone = pigment(palette.stone), wood = pigment(palette.wood), cream = pigment(palette.cream);
  const bronze = pigment(palette.copper), dark = pigment(palette.shadow);
  const bays = [];
  for (const side of [-1,1]) {
    const x = side * 4.55;
    for (const z of [-9.55,-7.3]) {
      parts.block(stone,x,.38,z,.87,.76,.91);
      parts.block(bronze,x,.81,z,.93,.12,.97);
      parts.block(wood,x,2.06,z,.24,2.44,.28);
      bays.push([x,1.55,z,.82,3.16,.83]);
    }
    lantern(parts,x,.03,4.7);
    parts.block(dark,side * 6.45,.27,-7.35,2.48,.52,1.44);
    parts.block(cream,side * 6.45,.51,-7.35,2.60,.10,1.54);
    parts.block(pigment('#736d51'),side * 6.45,.57,-7.35,2.42,.04,1.34);
    bays.push([side * 6.45,.26,-7.35,2.5,.51,1.42]);
  }
  for (const z of [-9.55,-7.3]) parts.block(wood,0,3.30,z,10.28,.29,.29);
  for (let i = -10; i <= 10; i++) parts.block(i % 4 ? wood : bronze,i * .47,3.53,-8.35,.12,.15,3.05);
  parts.block(dark,0,2.87,-7.17,5.10,1.11,.13);
  plaque(structure,'JUNIPER COAST','ARRIVAL GARDEN',0,2.87,-7.095,4.64);

  // Stone inlays stitch the plaza together while keeping the west exit flush.
  for (let i = 0; i < 52; i++) {
    const angle = i * Math.PI * 2 / 52;
    if (Math.abs(angle - Math.PI) < .32) continue;
    const x = Math.cos(angle) * 9.9, z = Math.sin(angle) * 9.9;
    parts.block(i % 4 ? cream : bronze,x,.035,z,.26,.021,.93,-angle);
  }
  const fountainX = 6.1, fountainZ = -2.6;
  parts.add(new THREE.CylinderGeometry(2.14,2.28,.33,16),dark,fountainX,.17,fountainZ);
  parts.add(new THREE.CylinderGeometry(1.98,2.09,.28,16),stone,fountainX,.43,fountainZ);
  parts.add(new THREE.TorusGeometry(1.88,.135,6,32).rotateX(-Math.PI / 2),cream,fountainX,.60,fountainZ);
  parts.add(new THREE.CylinderGeometry(.47,.74,.85,10),stone,fountainX,.93,fountainZ);
  parts.add(new THREE.CylinderGeometry(.93,.61,.20,16),bronze,fountainX,1.43,fountainZ);
  parts.add(new THREE.TorusGeometry(.83,.09,6,20).rotateX(-Math.PI / 2),cream,fountainX,1.57,fountainZ);
  parts.add(new THREE.CylinderGeometry(.16,.25,.36,9),stone,fountainX,1.72,fountainZ);
  parts.add(new THREE.OctahedronGeometry(.19),pigment(palette.honey,.31),fountainX,2.0,fountainZ);
  const basin = new MeshDefaultMaterial({colorNode:color('#459f9c'),hasWater:false,hasLightBounce:false,hasDropShadows:false});
  const highlights = new THREE.MeshBasicMaterial({color:0xa7d9cf,transparent:true,opacity:.40,depthWrite:false});
  const waveRings = [];
  for (const [radius,y] of [[1.82,.584],[.77,1.558]]) {
    const water = new THREE.Mesh(new THREE.CircleGeometry(radius,36),basin);
    water.rotation.x = -Math.PI / 2;
    water.position.set(fountainX,y,fountainZ);
    structure.add(water);
    for (const ratio of [.48,.69,.86]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(radius * ratio,radius * ratio + .014,36),highlights);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(fountainX,y + .003,fountainZ);
      structure.add(ring);
      waveRings.push(ring);
    }
  }
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  game.ticker.events.on('tick',() => {
    if (reduceMotion.matches || Math.hypot(game.player.position.x - arrival.x,game.player.position.z - arrival.z) > 32) return;
    const time = game.ticker.elapsed;
    for (const [index,ring] of waveRings.entries()) ring.scale.setScalar(1 + Math.sin(time * 1.45 + index * .8) * .035);
    highlights.opacity = .38 + Math.sin(time * 1.1) * .10;
  },10);
  bays.push([fountainX,.31,fountainZ,3.9,.60,3.9]);
  parts.finish();
  fixed(game,structure,arrival.x,arrival.z,bays);
  const heading = new THREE.Quaternion().setFromAxisAngle(up,.15);
  const references = [-2.8,2.8].map(x => ({position:new THREE.Vector3(arrival.x + 2.0 + x,0,arrival.z + 5.2), quaternion:heading, userData:{}}));
  const landmark = { game, isIn: true, references: { items: new Map([['letters',references]]) } };
  game.world.areas.landing = landmark;
  void installLandingBrand(landmark).catch(error => console.error('Juniper Coast landmark',error));
  game.ticker.events.on('tick',() => { landmark.isIn = Math.hypot(game.player.position.x - arrival.x,game.player.position.z - arrival.z) < arrival.radius; },9);
  const ferry = new THREE.Group();
  const shelter = batch(ferry);
  shelter.block(pigment(palette.shadow),0,.53,-.28,2.36,1.06,.24);
  shelter.block(cream,0,1.41,-.30,2.55,.12,.57);
  shelter.block(wood,-1.05,.60,-.23,.22,1.3,.41);
  shelter.block(wood,1.05,.60,-.23,.22,1.3,.41);
  plaque(ferry,'MAINLAND FERRY','RETURN TO LANDING',0,.90,-.145,1.97);
  shelter.finish();
  fixed(game,ferry,arrival.x - 8.5,arrival.z + 2.2,[[0,.5,-.28,2.36,1,.25]]);
  point(game,arrival.x - 8.5,arrival.z + 3.4,'Return to the mainland',() => travel('mainland'));
}

function socialQuay(game) {
  const plaza = new THREE.Group();
  plaza.name = 'Social Quay';
  const parts = batch(plaza);
  const copper = pigment(palette.copper), sandstone = pigment(palette.cream);
  const wood = pigment(palette.wood), shadow = pigment(palette.shadow);
  const solid = [];
  const plankColors = [wood,pigment('#976b50'),pigment('#8c604e'),pigment('#ab7a56')];
  const {inside,outside,from,to} = quayBoardwalk;
  const count = 82;
  const step = (to - from) / count;
  const polar = (radius,angle) => new THREE.Vector2(radius * Math.cos(angle),-radius * Math.sin(angle));
  for (let i = 0; i < count; i++) {
    const a = from + i * step, b = a + step - .0022;
    const top = new THREE.Shape([polar(inside,a),polar(outside,a),polar(outside,b),polar(inside,b)]);
    parts.add(new THREE.ShapeGeometry(top).rotateX(-Math.PI / 2),plankColors[(i * 23 + (i >> 2)) % plankColors.length],0,.046,0);
    for (const radius of [inside + .095,outside - .095]) {
      const angle = (a + b) / 2;
      parts.block(shadow,radius * Math.cos(angle),.047,radius * Math.sin(angle),.027,.014,.032);
    }
  }
  const ring = radius => new THREE.RingGeometry(radius - .045,radius + .045,64).rotateX(-Math.PI / 2);
  for (const [radius,material] of [[2.63,copper],[2.81,sandstone]]) parts.add(ring(radius),material,0,.020,0);
  for (let i = 0; i < 8; i++) {
    const length = i % 2 ? 1.46 : 2.42;
    const shape = new THREE.Shape([new THREE.Vector2(0,0),new THREE.Vector2(-.26,.40),new THREE.Vector2(0,length),new THREE.Vector2(.26,.40)]);
    parts.add(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2),i % 2 ? sandstone : copper,0,.022,0,i * Math.PI / 4);
  }

  const entrance = { x:4.75, z:9.35 };
  for (const x of [entrance.x - 1.34,entrance.x + 1.34]) {
    parts.block(shadow,x,.065,entrance.z,.40,.20,.44);
    parts.block(wood,x,.64,entrance.z,.18,1.28,.17);
    parts.block(copper,x,1.29,entrance.z,.24,.075,.24);
  }
  parts.block(shadow,entrance.x,.89,entrance.z,2.90,.85,.13);
  plaque(plaza,'SOCIAL QUAY','FIND INTA ONLINE',entrance.x,.90,entrance.z + .071,2.72);
  plaque(plaza,'SOCIAL QUAY','FIND INTA ONLINE',entrance.x,.90,entrance.z - .071,2.72,Math.PI);
  solid.push([entrance.x,.65,entrance.z,2.95,1.3,.23]);

  const originals = game.resources.areasModel.scene.getObjectByName('social').children;
  for (const [index, link] of socialLinks.entries()) {
    const {x,z,yaw} = quayStations[index];
    parts.add(new THREE.CylinderGeometry(.81,quayPlinthRadius,.29,6),shadow,x,.095,z,yaw);
    parts.add(new THREE.CylinderGeometry(.58,.63,.63,6),sandstone,x,.545,z,yaw);
    parts.add(new THREE.CylinderGeometry(.73,.64,.16,6),copper,x,.926,z,yaw);
    const prefix = `${link.name.toLowerCase()}physicaldynamic`;
    const original = originals.find(mesh => mesh.isMesh && mesh.name.toLowerCase().startsWith(prefix));
    const sculpture = original.clone(false);
    sculpture.geometry = original.geometry.clone();
    sculpture.geometry.computeBoundingBox();
    const box = sculpture.geometry.boundingBox;
    const dimensions = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    sculpture.geometry.translate(-center.x,-box.min.y,-center.z);
    sculpture.scale.setScalar(Math.min(1.32 / Math.max(dimensions.x,dimensions.z),1.13 / dimensions.y));
    sculpture.position.set(x,1.006,z);
    sculpture.rotation.set(0,yaw,0);
    sculpture.castShadow = sculpture.receiveShadow = true;
    game.materials.updateObject(sculpture);
    plaza.add(sculpture);
    plaque(plaza,link.name,'',x + Math.sin(yaw) * .63,.584,z + Math.cos(yaw) * .63,1.11,yaw);
    solid.push({shape:'cylinder',position:{x,y:.15,z},parameters:[.21,.85]},
      {shape:'cylinder',position:{x,y:.59,z},parameters:[.42,.67]});
    point(game,social.x + x + Math.sin(yaw) * 1.52,social.z + z + Math.cos(yaw) * 1.52,link.name,() => {
      if (link.url) window.open(link.url, '_blank','noopener,noreferrer');
      else game.modals.open(link.modal);
    });
  }
  for (const angle of [2.63,3.52,4.39,5.27,6.17,6.82]) {
    const x = 10.44 * Math.cos(angle), z = 10.44 * Math.sin(angle);
    parts.block(shadow,x,.095,z,.31,.26,.31);
    lantern(parts,x,.19,z);
    solid.push([x,.48,z,.29,1.05,.29]);
  }
  parts.finish();
  fixed(game,plaza,social.x,social.z,solid);
  point(game,social.x,social.z + 5.6,'Connect with INTA',() => game.modals.open('inta-coast-social'));
}

function garageApron(game) {
  const group = new THREE.Group();
  const trim = batch(group);
  const stone = pigment(palette.stone), wood = pigment(palette.wood);
  for (const side of [-1,1]) {
    const x = side * 4.2;
    lantern(trim,x,.04,3.2);
    trim.block(stone,x,.27,1.8,1.65,.55,1.85);
    trim.block(pigment(palette.moss),x,.57,1.8,1.49,.09,1.65);
    for (let i = 0; i < 4; i++) {
      trim.add(new THREE.IcosahedronGeometry(.38,1),pigment(i % 2 ? '#a69d70' : '#8c8772'),x + (i % 2 - .5) * .68,.68,1.55 + (i >> 1) * .50);
    }
    trim.block(wood,x,.40,-1.33,.58,.11,1.7);
    trim.block(wood,x + side * .26,.67,-1.33,.09,.42,1.7);
  }
  trim.finish();
  fixed(game,group,garage.x,garage.z,[[-4.2,.27,1.8,1.65,.55,1.85],[4.2,.27,1.8,1.65,.55,1.85]]);
}

function overlookAndPaddock(game) {
  const deck = new THREE.Group();
  const parts = batch(deck);
  const wood = pigment(palette.wood), sage = pigment(palette.sage), cream = pigment(palette.cream);
  const posts = [[0,.085,-2.6,7,.17,4.2]];
  for (let i = -6; i <= 6; i++) {
    parts.block(wood,i * .54,.095,-2.6,.52,.16,4.2);
    if (i % 3 === 0) {
      parts.block(sage,i * .54,.68,-4.65,.12,1.15,.14);
      posts.push([i * .54,.62,-4.65,.15,1.08,.15]);
    }
  }
  parts.block(cream,0,1.16,-4.65,6.81,.12,.14);
  posts.push([0,.62,-4.65,6.81,1.08,.18]);
  lantern(parts,-3.4,.05,-1);
  lantern(parts,3.4,.05,-1);
  plaque(deck,'NORTH LOOKOUT','JUNIPER COAST',0,.81,-4.53,2.10);
  parts.finish();
  fixed(game,deck,overlook.x,overlook.z,posts);

  const gantry = new THREE.Group();
  const start = batch(gantry);
  for (const side of [-1,1]) {
    start.block(sage,0,1.5,side * 3.70,.29,3,.32);
    start.block(cream,0,.15,side * 3.70,.63,.27,.63);
    lantern(start,-2.4,.02,side * 4.2);
  }
  start.block(wood,0,3.05,0,.33,.54,7.83);
  start.block(cream,0,3.37,0,.56,.10,8.05);
  plaque(gantry,'JUNIPER CIRCUIT',`${Math.round(circuitLength)} M`,.18,3.05,0,3.25,Math.PI / 2);
  plaque(gantry,'JUNIPER CIRCUIT',`${Math.round(circuitLength)} M`,-.18,3.05,0,3.25,-Math.PI / 2);
  for (let row = 0; row < 2; row++) for (let i = -6; i <= 6; i++) {
    start.block(pigment((i + row) % 2 ? palette.cream : palette.shadow),row * .30,.089,i * .47,.30,.016,.47);
  }
  start.finish();
  fixed(game,gantry,paddock.x,paddock.z - 2,[[0,1.45,-3.70,.37,2.9,.37],[0,1.45,3.70,.37,2.9,.37]]);
}

class CoastTrees extends Trees {
  // Rapier trunks follow the occupied scenery tiles below.
  setPhysical() {}
}

function placement([x,y,z,s,yaw = 0]) {
  const object = new THREE.Object3D();
  object.position.set(x,y,z);
  object.scale.setScalar(s);
  object.rotation.y = yaw;
  object.updateMatrixWorld();
  return object;
}

function nativePlantings(game, tiles) {
  const random = randomAt(281);
  const curated = [
    [34,41,'cherry'],[38,37,'cherry'],[46,37,'birch'],[51,38,'cherry'],[54,43,'cherry'],[55,48,'oak'],[53,55,'cherry'],[35,56,'oak'],
    ...quayFurnishings.trees.map(([x,z,species]) => [social.x + x,social.z + z,species]),
    [-54,-54,'cherry'],[-42,-48,'birch'],[-35,-57,'cherry'],[45,-49,'birch'],[58,-48,'cherry'],[58,-39,'oak'],
  ];
  function tileAt(x,z) {return tiles.find(tile => Math.abs(tile.x-x) <= tileSize / 2 && Math.abs(tile.z-z) <= tileSize / 2);}
  for (const [x,z,species] of curated) {
    if (nearRoad(x,z).distance < 4.6) continue;
    const y = groundHeight(game,x,z);
    if (y < -.03) continue;
    tileAt(x,z).trees.push([x,y,z,.60 + random() * .18,random() * Math.PI * 2,species]);
  }
  const scrub = quayFurnishings.scrub.map(([x,z]) => [social.x + x,social.z + z]);
  for (const [x,z] of [[35,42],[34,54],[37,39],[49,39],[52,42],[54,53],[51,56],[56,-47],[45,-45],...scrub]) {
    const height = groundHeight(game,x,z);
    if (height < -.10 || nearRoad(x,z).distance < 2.75) continue;
    tileAt(x,z).scrub.push([x,height + .39,z,1.10 + random() * .34,random() * Math.PI * 2]);
  }
}

function streamFoliage(game, tiles) {
  nativePlantings(game,tiles);
  const forests = [
    ['oak','#b4b536','#d8cf3b'], ['birch','#ff4f2b','#ff903f'], ['cherry','#ff6d6d','#ff9990'],
  ].map(([species,dark,light]) => {
    const entries = tiles.flatMap(tile => tile.trees.filter(tree => tree[5] === species).map(tree => ({tile,tree})));
    const references = entries.map(({tree}) => placement(tree));
    const forest = new CoastTrees(species,game.resources[`${species}TreesVisualModel`].scene,references,dark,light);
    return { forest,entries };
  });
  const scrub = tiles.flatMap(tile => tile.scrub.map(plant => ({tile,plant})));
  const bushes = new Foliage(scrub.map(({plant}) => placement([plant[0],plant[1] + .22,plant[2],plant[3],plant[4]])),
    uniform(color('#a8a834')),uniform(color('#d8cf3b')));
  const active = new Set();
  const colliders = new Map();
  function compact(entries, attribute, mesh, leafCount = 1) {
    const source = attribute.array.slice();
    attribute.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    return () => {
      let count = 0;
      const step = leafCount * 16;
      for (const [index,{tile}] of entries.entries()) {
        if (!active.has(tile)) continue;
        attribute.array.set(source.subarray(index * step,(index + 1) * step),count * 16);
        count += leafCount;
      }
      mesh.count = count;
      mesh.visible = count > 0;
      attribute.needsUpdate = true;
    };
  }
  const refresh = forests.flatMap(({forest,entries}) => [
    compact(entries,forest.bodies.instanceMatrix,forest.bodies),
    compact(entries,forest.leaves.instanceMatrix,forest.leaves.mesh,forest.modelParts.leaves.length),
  ]);
  refresh.push(compact(scrub,bushes.instanceMatrix,bushes.mesh));
  game.world.cherryTrees = forests[2].forest;
  const {RigidBodyDesc,ColliderDesc} = game.RAPIER;
  const distance = tile => Math.hypot(tile.x - game.player.position.x,tile.z - game.player.position.z);
  function add(tile) {
    active.add(tile);
    colliders.set(tile,tile.trees.map(([x,y,z,s]) => {
      const body = game.physics.world.createRigidBody(RigidBodyDesc.fixed().setTranslation(x,y + 1.5*s,z));
      game.physics.world.createCollider(ColliderDesc.cylinder(1.5*s,.19*s),body);
      return body;
    }));
  }
  tiles.filter(tile => distance(tile) < 47).forEach(add);
  refresh.forEach(write => write());
  let frame = 0;
  game.ticker.events.on('tick',() => {
    if (++frame % 4 !== 0) return;
    let changed = false;
    const next = tiles.filter(tile => !active.has(tile) && distance(tile) < 53).sort((a,b) => distance(a)-distance(b))[0];
    if (next) { add(next); changed = true; }
    for (const tile of active) {
      if (distance(tile) < 67) continue;
      for (const body of colliders.get(tile)) game.physics.world.removeRigidBody(body);
      active.delete(tile);
      colliders.delete(tile);
      changed = true;
    }
    if (changed) refresh.forEach(write => write());
  },10);
  return () => ({sceneryTiles:active.size,nativeTrees:forests.reduce((total,{forest}) => total + forest.bodies.count,0)});
}

function gravelAndPlantings(game) {
  const patches = new THREE.Group();
  const parts = batch(patches);
  const random = randomAt(3891);
  const limestone = pigment('#b7bcb0');
  const sand = pigment('#d2b799');
  const flowerClusters = [];
  for (const p of [arrival,garage,social,overlook]) {
    for (let i = 0; i < 37; i++) {
      const angle = random() * Math.PI * 2, dist = p.radius + random() * 2.65;
      const x = p.x + Math.cos(angle) * dist, z = p.z + Math.sin(angle) * dist;
      const cell = sampleGround(x,z);
      if (cell.roadEdge < 1.2 || cell.height < -.15) continue;
      const s = .14 + random() * .27;
      parts.add(new THREE.DodecahedronGeometry(s,0).scale(1.3,.55,.8),i % 2 ? limestone : sand,x,cell.height + s * .16,z,angle);
      if (i % 2 === 0) flowerClusters.push(placement([x,cell.height,z,1]));
    }
  }
  parts.finish(false);
  game.scene.add(patches);
  for (const [x,z] of [[36.5,40.65],[49.5,40.65],[35,54],[50,55],[48,-46],[-29,22]]) {
    flowerClusters.push(placement([x,sampleGround(x,z).height + .18,z,1]));
  }
  game.resources.flowersReferencesModel = {scene:{children:flowerClusters}};
  game.world.flowers = new Flowers();
}

function furnishLevel(game) {
  const atQuay = ([x,z,yaw]) => [social.x + x,social.z + z,yaw];
  const positionAssets = (key,locations) => {
    const original = game.resources[key].scene.children[0];
    const local = original.clone();
    local.position.set(0,0,0);
    local.rotation.set(0,0,0);
    local.scale.setScalar(1);
    const baseOffset = -new THREE.Box3().setFromObject(local,true).min.y;
    game.resources[key] = {scene:{children:locations.map(([x,z,yaw]) => {
      const item = original.clone();
      item.position.set(x,groundHeight(game,x,z) + baseOffset + .008,z);
      item.rotation.set(0,yaw,0);
      item.scale.setScalar(1);
      return item;
    })}};
  };
  positionAssets('benchesModel',[[40.2,41.45,0],[45.5,41.45,0],[51.8,51.4,-.8],[-47.4,-56.6,.2],...quayFurnishings.benches.map(atQuay)]);
  positionAssets('lanternsModel',[[36,41.7,0],[50.4,41.9,0],[35.1,54.5,.3],[50.5,54.2,0],[47.5,-39.5,.3],[54.5,-39.5,0],...quayFurnishings.lanterns.map(atQuay)]);
  game.world.benches = new Benches();
  game.world.lanterns = new Lanterns();
}

function timeTrial(game) {
  const hud = document.querySelector('[data-inta-lap]');
  const clock = hud.querySelector('output');
  const notice = hud.querySelector('[data-inta-lap-status]');
  const bestLabel = hud.querySelector('[data-inta-lap-best]');
  let state = {phase:'idle'}, elapsed = 0, lastTime, previous = game.player.position.toArray();
  let best;
  const key = 'inta.freeRoam.juniperLap';
  try {
    const saved = Number(localStorage.getItem(key));
    if (Number.isFinite(saved) && saved > 0) best = saved;
  } catch { /* The time trial still works without persistence. */ }
  const display = value => {
    const ticks = Math.floor(value * 100);
    return `${Math.floor(ticks / 6000)}:${String(Math.floor(ticks / 100) % 60).padStart(2,'0')}.${String(ticks % 100).padStart(2,'0')}`;
  };
  function writeBest() { bestLabel.textContent = best ? `Best ${display(best)}` : ''; }
  function start() {
    state = {phase:'ready'};
    elapsed = 0;
    lastTime = undefined;
    hud.hidden = false;
    clock.value = '0:00.00';
    notice.textContent = 'Cross the line westbound';
    writeBest();
  }
  point(game,paddock.x + 3.2,paddock.z - 2.1,'Time trial',start);
  hud.querySelector('button').addEventListener('click',() => {
    state = {phase:'idle'};
    hud.hidden = true;
    game.canvasElement.focus({preventScroll:true});
  });
  game.ticker.events.on('tick',() => {
    const point = game.player.position.toArray();
    const next = raceStep(state,previous,point,elapsed);
    previous = point;
    if (next.phase === 'lap') {
      elapsed += game.ticker.deltaScaled;
      const current = display(elapsed - next.start);
      if (current !== lastTime) {
        clock.value = current;
        lastTime = current;
      }
      if (next !== state) notice.textContent = next.gate < checkpoints.length ? `Checkpoint ${next.gate + 1} of ${checkpoints.length}` : 'Return to the start line';
    }
    if (next.phase === 'done' && next !== state) {
      notice.textContent = next.result;
      if (next.lap) {
        clock.value = display(next.lap);
        if (!best || next.lap < best) {
          best = next.lap;
          try { localStorage.setItem(key,String(best)); } catch { /* Persistence is optional. */ }
          writeBest();
        }
      }
    }
    state = next;
  },11);
  return () => state;
}

export async function loadCoast(travel) {
  const generated = await terrainData();
  const resources = createTerrain(generated);
  let mapTexture;
  let readTiles;
  let readRace;
  let roadTiles;
  return {
    id: 'juniper-coast', heightRange, resources,
    respawns: () => new Map(stops.map(stop => [stop.id,{name:stop.id,
      position:new THREE.Vector3(stop.x,sampleGround(stop.x,stop.z).height + (stop.id === 'landing' ? 2.4 : .72),stop.z),
      rotation:stop.rotation,
    }])),
    mapLocations: stops.map(stop => ({name:stop.name,respawnName:stop.id,offset:{x:0,y:0}})),
    mapTexture: () => mapTexture ??= makeMap(generated),
    bay: { anchor:new THREE.Vector3(garage.x,0,garage.z),
      rotation:new THREE.Quaternion(), approach:new THREE.Vector3(garage.x,.7,garage.z + 6.9) },
    install(game) {
      roadTiles = makeCircuit(game);
      courseGuardrails(game);
      arrivalPlaza(game,travel);
      socialQuay(game);
      overlookAndPaddock(game);
      garageApron(game);
      gravelAndPlantings(game);
      furnishLevel(game);
      readTiles = streamFoliage(game,generated.tiles);
      readRace = timeTrial(game);
    },
    describe: () => ({id:'juniper-coast',size,circuitLength:Math.round(circuitLength),...readTiles?.(),roadTiles,lap:readRace?.()}),
  };
}

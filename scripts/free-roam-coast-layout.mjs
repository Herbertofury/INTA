export const size = 192;
export const resolution = 128;
export const tileSize = 24;
export const heightRange = [-2.4, 8];
export const arrival = { x: 43, z: 48, radius: 13 };
export const garage = { x: 51, z: -43, radius: 12 };
export const social = { x: -23, z: 17, radius: 13 };
export const quayBoardwalk = { inside: 11.05, outside: 12.55, from: 2.50, to: 6.95 };
export const quayPlinthRadius = .94;
export const quayStations = Array.from({length:8},(_, index) => {
  const angle = (158 + index * (222 / 7)) * Math.PI / 180;
  const x = Math.cos(angle) * 8.45, z = Math.sin(angle) * 8.45;
  return { x, z, yaw:Math.atan2(-x,-z) };
});
export const quayFurnishings = {
  benches: [[-7.45,8.2,.72],[8.1,7.9,-.62]],
  lanterns: [[-7.85,10.25,0],[8.65,9.6,.3]],
  trees: [[-13.9,5.2,'cherry'],[11.9,8.8,'birch'],[14.35,-5.2,'cherry'],[14.35,2.5,'oak']],
  scrub: [[-13.7,3.75],[12.9,8.95],[13.85,-7.1],[14.05,4.6]],
};
export const overlook = { x: -45, z: -57, radius: 9 };
export const paddock = { x: 41, z: 67, radius: 8 };
export const plazas = [arrival, garage, social, overlook, paddock];
export const stops = [
  { id: 'landing', name: 'Arrival garden', x: arrival.x, z: arrival.z, rotation: Math.PI },
  { id: 'coast-circuit', name: 'Juniper Circuit', x: 44, z: 64.9, rotation: Math.PI },
  { id: 'inta-garage', name: 'INTA Paintworks', x: 51, z: -36.1, rotation: Math.PI / 2 },
  { id: 'coast-social', name: 'Social Quay', x: -22, z: 22, rotation: Math.PI / 2 },
  { id: 'coast-overlook', name: 'North Lookout', x: -45, z: -57, rotation: 0 },
];

const track = [
  [41,65], [18,65], [-3,55], [-24,63], [-46,60], [-66,46], [-77,23], [-72,1],
  [-61,-21], [-73,-46], [-56,-64], [-23,-68], [-7,-53], [14,-56], [29,-74],
  [50,-70], [69,-58], [72,-36], [58,-17], [63,5], [78,29], [69,51],
];
const connectors = [
  [[23,66],[24,53],[23,43],[15,35],[6,32],[-8,31],[-23,31],[-35,28],[-52,24],[-64,14],[-73,1]],
  [[63,5],[45,-2],[27,-10],[10,-17],[-6,-29],[-22,-35],[-44,-40],[-72,-45]],
  [[71,-38],[64,-35],[56,-36],[51,-37],[50,-45]],
];

const clamp = (value, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, value));
const lerp = (a, b, amount) => a + (b - a) * amount;
const smooth = (start, end, value) => {
  const t = clamp((value - start) / (end - start));
  return t * t * (3 - 2 * t);
};

function curve(points, loop) {
  const at = i => points[loop ? (i + points.length) % points.length : clamp(i, 0, points.length - 1)];
  const output = [];
  for (let i = 0; i < points.length - Number(!loop); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const steps = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]));
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      output.push(b.map((p, axis) => p + .5 * t * (c[axis] - a[axis] + t * (
        2 * a[axis] - 5 * p + 4 * c[axis] - d[axis] + t * (3 * p - a[axis] - 3 * c[axis] + d[axis])))));
    }
  }
  output.push(loop ? output[0] : points.at(-1));
  return output;
}

export const routes = [curve(track, true), ...connectors.map(points => curve(points, false))];
export const roadWidth = [6.4, 4.2, 4.3, 4.3];
export const circuitLength = routes[0].slice(1).reduce((length, [x,z], i) =>
  length + Math.hypot(x - routes[0][i][0], z - routes[0][i][1]), 0);
export const checkpoints = (() => {
  const circuit = routes[0];
  let distance = 0, target = 34;
  const gates = [];
  for (let i = 1; i < circuit.length; i++) {
    distance += Math.hypot(circuit[i][0] - circuit[i-1][0], circuit[i][1] - circuit[i-1][1]);
    if (distance < target) continue;
    if (target > circuitLength - 21) break;
    gates.push(circuit[i]);
    target += 34;
  }
  return gates;
})();

function roadIndex() {
  const bins = new Map();
  for (const [route, points] of routes.entries()) {
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, az] = points[i], [bx, bz] = points[i + 1];
      const dx = bx - ax, dz = bz - az;
      const segment = { ax, az, dx, dz, inverse: 1 / (dx * dx + dz * dz), route };
      for (let z = Math.floor((Math.min(az,bz) - 14) / 8); z <= Math.floor((Math.max(az,bz) + 14) / 8); z++) {
        for (let x = Math.floor((Math.min(ax,bx) - 14) / 8); x <= Math.floor((Math.max(ax,bx) + 14) / 8); x++) {
          const key = (z + 32) * 64 + x + 32;
          if (!bins.has(key)) bins.set(key, []);
          bins.get(key).push(segment);
        }
      }
    }
  }
  return bins;
}

const roads = roadIndex();
export function nearRoad(x, z) {
  let best = Infinity, main = Infinity, connector = Infinity, route = -1;
  for (const edge of roads.get((Math.floor(z / 8) + 32) * 64 + Math.floor(x / 8) + 32) ?? []) {
    const px = x - edge.ax, pz = z - edge.az;
    const t = clamp((px * edge.dx + pz * edge.dz) * edge.inverse);
    const d2 = (px - edge.dx * t) ** 2 + (pz - edge.dz * t) ** 2;
    if (edge.route === 0) main = Math.min(main,d2);
    else connector = Math.min(connector,d2);
    if (d2 < best) { best = d2; route = edge.route; }
  }
  return { route, distance: Math.sqrt(best), mainDistance: Math.sqrt(main), connectorDistance: Math.sqrt(connector) };
}

export function raceStep(state, previous, next, time) {
  if (state.phase === 'idle' || state.phase === 'done') return state;
  const [x,,z] = next;
  const passedLine = previous[0] > paddock.x && x <= paddock.x && Math.abs(z - 65) < 3.55 && Math.abs(previous[0] - x) < 9;
  if (state.phase === 'ready') return passedLine ? {phase:'lap', start:time, gate:0} : state;
  if (Math.hypot(x - previous[0],z - previous[2]) > 9 || nearRoad(x,z).mainDistance > 7) {
    return {phase:'done', result:'Off course'};
  }
  const target = checkpoints[state.gate];
  if (target && Math.hypot(target[0] - x,target[1] - z) < 6.5) return {...state,gate:state.gate + 1};
  if (!target && passedLine) return {phase:'done',result:'Lap complete',lap:time - state.start};
  return state;
}

export function sampleGround(x, z) {
  const road = nearRoad(x, z);
  const roadEdge = road.distance - (roadWidth[road.route] ?? 0) / 2;
  const entrance = Math.hypot((x - clamp(x,24,arrival.x)) * 1.15,z - arrival.z) - 2.75;
  const plazaEdge = Math.min(entrance,...plazas.map(p => Math.hypot(x - p.x, z - p.z) - p.radius));
  const island = Math.hypot((x + 1) / 93, z / 91) + .042 * Math.sin(z * .138) + .036 * Math.cos(x * .129);
  const lagoon = Math.hypot((x + 38) / 26, (z - 4) / 18) + .052 * Math.cos(x * .42 + z * .21);
  const northLake = Math.hypot((x - 3) / 21, (z + 47) / 13) + .06 * Math.cos(z * .41);
  const gardenPond = Math.hypot((x - 44) / 12, (z - 29) / 8) + .055 * Math.sin(x * .37);
  const water = Math.max(smooth(.93, 1.095, island), 1 - smooth(.83, 1.18, lagoon),
    1 - smooth(.78, 1.12, northLake),1 - smooth(.78,1.08,gardenPond));
  const ridge = 5.7 * Math.exp(-((x + 39) ** 2 / 310 + (z + 20) ** 2 / 440));
  const meadow = 2.9 * Math.exp(-((x - 38) ** 2 / 460 + (z - 19) ** 2 / 250));
  const ripple = .33 * Math.sin(x * .14 + z * .08) * Math.cos(z * .21) + .14 * Math.cos(x * .27 - z * .28);
  const slope = lerp(.38 + ridge + meadow + ripple, -2.35, water);
  const grading = Math.min(smooth(-1.4, 5, roadEdge), smooth(-1, 6, plazaEdge));
  const crest = (1.32 * Math.exp(-((x + 62) ** 2 / 390 + (z + 43) ** 2 / 295))
    + .82 * Math.exp(-((x - 65) ** 2 / 290 + (z - 12) ** 2 / 345))) * smooth(-.9,8,plazaEdge);
  const height = lerp(crest, slope, grading);
  const paving = 1 - smooth(-.9, .5, plazaEdge);
  const grass = smooth(-.21, .25, height) * smooth(-.3, 2.3, roadEdge) * smooth(-.5, 2.8, plazaEdge);
  return { height, paving, grass, roadEdge, plazaEdge };
}

export function randomAt(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

import {CATEGORY_SLOTS, categoryLabel} from './pc-builder-snapshot.mjs';
import { BUILD_SLOTS, getBuildPart } from './pc-builder-catalog.mjs';

export const BUILD_STORAGE_KEY = 'inta:pc-builder:v1';
export const BUILD_CHANGE_EVENT = 'inta:active-build-changed';
const SCHEMA_VERSION = 1;
const validId = value => typeof value === 'string' && /^[\w-]{1,96}$/u.test(value);
const requiredSlots = ['case', 'motherboard', 'cpu', 'memory', 'bootStorage', 'powerSupply', 'cooler'];
const compatibilityLevels = ['incompatible', 'unknown', 'conditional', 'compatible'];
export const CONFIG_SLOTS = Object.freeze({...Object.fromEntries(Object.entries(CATEGORY_SLOTS).map(([category, slot]) => [slot, categoryLabel(category)])), ...BUILD_SLOTS});
const relatedChecks = {
  case: ['board-case', 'psu-case', 'cooler-height', 'gpu-clearance'],
  motherboard: ['board-case', 'cpu-socket', 'cpu-firmware', 'memory-type', 'memory-capacity', 'memory-profile', 'drive-slot', 'gpu-slot', 'display'],
  cpu: ['cpu-socket', 'cpu-firmware', 'memory-type', 'memory-capacity', 'cooler-socket', 'display'],
  memory: ['memory-type', 'memory-capacity', 'memory-profile'],
  bootStorage: ['drive-slot'],
  gpu: ['gpu-slot', 'gpu-clearance', 'gpu-power-wattage', 'gpu-connectors'],
  powerSupply: ['psu-case', 'gpu-power-wattage', 'gpu-connectors'],
  cooler: ['cooler-height', 'cooler-socket'],
};
const checkDependencies = {
  case: ['motherboard', 'powerSupply', 'cooler'],
  motherboard: ['case', 'cpu', 'memory', 'bootStorage'],
  cpu: ['motherboard', 'cooler'],
  memory: ['motherboard', 'cpu'],
  bootStorage: ['motherboard'],
  gpu: ['motherboard', 'case', 'powerSupply'],
  powerSupply: ['case'],
  cooler: ['case', 'cpu'],
};

function resultFor(checks) {
  const status = compatibilityLevels.find(level => checks.some(item => item.status === level)) ?? 'unknown';
  return { status, checks };
}

function storedBuilds(storage) {
  const raw = (storage ?? globalThis.localStorage).getItem(BUILD_STORAGE_KEY);
  if (!raw) return { version: SCHEMA_VERSION, activeId: null, builds: [] };
  const value = JSON.parse(raw);
  if (value?.version !== SCHEMA_VERSION || !Array.isArray(value.builds)) {
    throw Error('This build library cannot be read by this version of PC Builder.');
  }
  return { version: SCHEMA_VERSION, activeId: value.activeId, builds: value.builds.map(normalizeBuild) };
}

function normalizeParts(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid parts list.');
  const parts = {};
  for (const slot of Object.keys(CONFIG_SLOTS)) {
    if (Object.hasOwn(input, slot) && !validId(input[slot])) {
      throw Error(`The build contains an invalid ${CONFIG_SLOTS[slot].toLowerCase()} identifier.`);
    }
    if (Object.hasOwn(input, slot)) parts[slot] = input[slot];
  }
  return parts;
}

function normalizeAssembly(parts, assembly = {}) {
  if (!assembly || typeof assembly !== 'object' || Array.isArray(assembly)) throw Error('Invalid assembly.');
  const priorInstances = assembly.instances ?? [];
  const priorConnections = assembly.connections ?? [];
  if (!Array.isArray(priorInstances) || !Array.isArray(priorConnections)) throw Error('Invalid assembly records.');
  const instances = Object.entries(parts).map(([slot, catalogId]) => {
    const prior = priorInstances.find(item => item?.slot === slot && item.catalogId === catalogId);
    const transform = prior?.transform ?? null;
    if (transform !== null && (!Array.isArray(transform) || transform.length !== 16 || !transform.every(Number.isFinite))) throw Error('Invalid component transform.');
    return {instanceId: prior?.instanceId && validId(prior.instanceId) ? prior.instanceId : 'part-' + slot,
      slot, catalogId, transform, appearance: /^#[a-f0-9]{6}$/iu.test(prior?.appearance) ? prior.appearance : null};
  });
  const ids = new Set(instances.map(item => item.instanceId));
  if (ids.size !== instances.length) throw Error('Duplicate build instance.');
  const connections = priorConnections.filter(edge => edge && ids.has(edge.from) && ids.has(edge.to) && edge.from !== edge.to && validId(edge.kind))
    .map(({from, to, kind}) => ({from, to, kind}));
  return {instances, connections};
}

const intents = ['Keep', 'Upgrade', 'Replace', 'Find exact replacement'];
export {intents as UPGRADE_INTENTS};

// A saved build can travel without the report or the original browser's inventory.
// Keep only the protocol tags and slots the corresponding importers actually supply.
const reportSlots = new Map([
  ['windows-system-information', ['cpu', 'motherboard', 'gpu', 'bootStorage']],
  ['windows-cim', ['cpu', 'motherboard', 'gpu', 'memory', 'bootStorage']],
  ['windows-dxdiag', ['cpu', 'gpu']],
]);
function normalizeUpgrade(value = {}) {
  const capturedAt = typeof value.capturedAt === 'string' && Number.isFinite(Date.parse(value.capturedAt)) ? value.capturedAt : null;
  const original = {};
  const originalSources = {};
  const decisions = {};
  for (const slot of Object.keys(BUILD_SLOTS)) {
    const model = value.original?.[slot];
    if (typeof model === 'string' && model.trim()) {
      original[slot] = model.trim().slice(0, 100);
      const reviewed = value.originalSources?.[slot];
      // A changed model in an edited export must not inherit its predecessor's source.
      if (capturedAt && original[slot] === model && reviewed?.model === model && reportSlots.get(reviewed.source)?.includes(slot)) {
        originalSources[slot] = {model, source: reviewed.source};
      }
    }
    if (intents.includes(value.decisions?.[slot])) decisions[slot] = value.decisions[slot];
  }
  return {original, ...(Object.keys(originalSources).length ? {originalSources} : {}), decisions, capturedAt,
    goal: typeof value.goal === 'string' ? value.goal.slice(0,120) : '', budget: typeof value.budget === 'string' ? value.budget.slice(0,40) : ''};
}

export function reviseBuild(build, changes) {
  const prior = normalizeBuild(build);
  const {parts, assembly, upgrade} = prior;
  return normalizeBuild({...prior, ...changes, history: [...prior.history, {parts, assembly, upgrade}]});
}

export function undoBuild(build) {
  const previous = build.history.at(-1);
  return previous ? normalizeBuild({...build, ...previous, history: build.history.slice(0,-1)}) : build;
}

export function normalizeBuild(value) {
  if (value?.version !== SCHEMA_VERSION || !validId(value.id) || typeof value.name !== 'string' ||
    !value.name.trim() || value.name.length > 80 || !value.parts || typeof value.parts !== 'object' ||
    Array.isArray(value.parts)) throw Error('Choose a valid INTA PC Builder file.');
  const parts = normalizeParts(value.parts);
  const assembly = normalizeAssembly(parts, value.assembly);
  const upgrade = normalizeUpgrade(value.upgrade);
  if (value.history !== undefined && !Array.isArray(value.history)) throw Error('Invalid build history.');
  const history = (value.history ?? []).map(item => {
    const parts = normalizeParts(item.parts);
    return {parts, assembly: normalizeAssembly(parts, item.assembly), upgrade: normalizeUpgrade(item.upgrade)};
  });
  return {
    version: SCHEMA_VERSION,
    id: value.id,
    name: value.name.trim(),
    parts, assembly, upgrade, history,
    updatedAt: typeof value.updatedAt === 'string' && !Number.isNaN(Date.parse(value.updatedAt)) ? value.updatedAt : null,
  };
}

export function createBuild(name = 'My PC', parts = {}) {
  const id = globalThis.crypto.randomUUID?.() ?? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  return normalizeBuild({ version: SCHEMA_VERSION, id, name, parts });
}

export function readBuildLibrary(storage) {
  try {
    return storedBuilds(storage);
  } catch {
    return { version: SCHEMA_VERSION, activeId: null, builds: [], unreadable: true };
  }
}

export function readActiveBuild(storage) {
  const { activeId, builds } = readBuildLibrary(storage);
  return builds.find(build => build.id === activeId) ?? null;
}

export function saveActiveBuild(value, storage) {
  const build = normalizeBuild(value);
  const library = storedBuilds(storage);
  const existing = library.builds.find(item => item.id === build.id);
  if (existing && existing.updatedAt !== build.updatedAt) {
    throw Error('This build changed in another tab. Reopen it or save a copy.');
  }
  const previous = existing ? Date.parse(existing.updatedAt) : 0;
  build.updatedAt = new Date(Math.max(Date.now(), (previous || 0) + 1)).toISOString();
  const index = library.builds.findIndex(item => item.id === build.id);
  if (index < 0) library.builds.unshift(build);
  else library.builds[index] = build;
  library.activeId = build.id;
  (storage ?? globalThis.localStorage).setItem(BUILD_STORAGE_KEY, JSON.stringify(library));
  if (globalThis.window) window.dispatchEvent(new CustomEvent(BUILD_CHANGE_EVENT, { detail: build }));
  return build;
}

export function selectActiveBuild(id, storage) {
  const library = storedBuilds(storage);
  const build = library.builds.find(item => item.id === id);
  if (!build) throw Error('Open a saved build first.');
  library.activeId = id;
  (storage ?? globalThis.localStorage).setItem(BUILD_STORAGE_KEY, JSON.stringify(library));
  if (globalThis.window) window.dispatchEvent(new CustomEvent(BUILD_CHANGE_EVENT, { detail: build }));
  return build;
}

export function getBuildCompatibility(parts = {}) {
  const partAt = slot => {
    const part = getBuildPart(parts[slot]);
    return part?.slot === slot ? part : undefined;
  };
  const chassis = partAt('case')?.specs;
  const board = partAt('motherboard')?.specs;
  const cpu = partAt('cpu')?.specs;
  const memory = partAt('memory')?.specs;
  const drive = partAt('bootStorage')?.specs;
  const gpu = partAt('gpu')?.specs;
  const psu = partAt('powerSupply')?.specs;
  const cooler = partAt('cooler')?.specs;
  const checks = [];

  function check(id, pass, good, bad) {
    checks.push({ id, status: pass ? 'compatible' : 'incompatible', message: pass ? good : bad });
  }

  for (const slot of Object.keys(CONFIG_SLOTS)) {
    if (parts[slot] && !partAt(slot)?.specs) {
      checks.push({ id: `unknown-${slot}`, status: 'unknown', message: `Identify the exact ${CONFIG_SLOTS[slot].toLowerCase()} before checking fit.` });
    }
  }
  const missing = requiredSlots.filter(slot => !parts[slot]);
  if (missing.length) checks.push({ id: 'missing-parts', status: 'unknown', message: `Still needed: ${missing.map(slot => BUILD_SLOTS[slot]).join(', ')}.` });

  if (chassis && board) check('board-case', chassis.boardFormats.includes(board.format),
    `The case supports ${board.format} motherboards.`, `The ${board.format} motherboard does not fit a case specified for ${chassis.boardFormats.join(', ')}.`);

  if (cpu && board) {
    const sameSocket = board.socket === cpu.socket;
    check('cpu-socket', sameSocket, `The processor and board share the ${board.socket} socket.`,
      `The processor requires ${cpu.socket}, but the board has ${board.socket}.`);
    if (sameSocket && board.cpuFamilies.includes(cpu.family)) {
      checks.push({ id: 'cpu-firmware', status: 'conditional', message: `The board supports ${cpu.family}. Verify the exact processor and installed BIOS version on MSIâ€™s CPU support list.` });
    } else if (sameSocket) {
      checks.push({ id: 'cpu-firmware', status: 'unknown', message: 'Exact motherboard firmware support for this processor has not been verified.' });
    }
  }

  if (memory && board) {
    const maxCapacity = Math.min(board.memoryMax, cpu?.memoryMax ?? Infinity);
    const memoryTypeFits = board.memoryType === memory.type && (!cpu || cpu.memoryTypes.includes(memory.type));
    check('memory-type', memoryTypeFits,
      `The selected ${memory.type} memory matches the platform.`,
      `The selected memory is ${memory.type}, but the board requires ${board.memoryType}. Check the processorâ€™s supported memory generation too.`);
    check('memory-capacity', memory.modules <= board.memorySlots && memory.capacity <= maxCapacity,
      `${memory.modules} modules and ${memory.capacity} GB are within the listed slot and capacity limits.`,
      `The selected memory exceeds the platform limit of ${board.memorySlots} slots or ${maxCapacity} GB.`);
    if (memoryTypeFits) checks.push({ id: 'memory-profile', status: 'conditional', message: `Advertised memory speed requires the ${memory.profile} profile and should be checked against the boardâ€™s memory list. The kit has a lower default speed.` });
  }

  if (drive && board) check('drive-slot', board.m2Protocols.includes(drive.protocol) && board.m2Lengths.includes(drive.m2Length),
    `The primary M.2 slot accepts an ${drive.m2Length} ${drive.protocol} drive.`,
    `The selected ${drive.m2Length} ${drive.protocol} drive does not match the primary M.2 slot.`);

  if (chassis && psu) check('psu-case', chassis.psuFormats.includes(psu.format) && psu.length <= chassis.maxPsuLength,
    `The ${psu.format} power supply fits the published ${chassis.maxPsuLength} mm depth limit.`,
    `The case specifies ${chassis.psuFormats.join(' or ')} power supplies up to ${chassis.maxPsuLength} mm. Check for a manufacturer-supported adapter before buying an unlisted form factor.`);

  if (chassis && cooler) check('cooler-height', cooler.height <= chassis.maxCoolerHeight,
    `The ${cooler.height} mm cooler fits the ${chassis.maxCoolerHeight} mm height limit.`,
    `The ${cooler.height} mm cooler exceeds the case limit of ${chassis.maxCoolerHeight} mm.`);

  if (cpu && cooler) check('cooler-socket', cooler.sockets.includes(cpu.socket),
    `The cooler has a listed ${cpu.socket} mount. Verify the kit contents and cooling capacity for this CPU.`,
    `The cooler does not list a ${cpu.socket} mount.`);

  if (gpu && board) check('gpu-slot', board.pcieGpuSlot,
    'The board has a full-length PCIe graphics slot.', 'The board lacks a full-length PCIe graphics slot.');
  if (gpu && chassis) {
    const fits = gpu.length <= chassis.maxGpuLength && gpu.width <= (chassis.maxGpuWidth ?? Infinity) &&
      gpu.thickness <= (chassis.maxGpuThickness ?? Infinity) && Math.ceil(gpu.slots) <= chassis.gpuSlots;
    check('gpu-clearance', fits, 'The card is within the published case limits we can check. Verify fan, radiator and power-cable clearance.',
      'The graphics card exceeds the caseâ€™s listed length, width, thickness or slot limits.');
  }
  if (gpu && psu) {
    check('gpu-power-wattage', psu.watts >= gpu.minPsuW,
      `The supply meets the graphics card vendorâ€™s ${gpu.minPsuW} W minimum. Allow for the CPU and other components when sizing the full system.`,
      `The graphics card vendor specifies at least ${gpu.minPsuW} W, but the supply is ${psu.watts} W.`);
    check('gpu-connectors', psu.pcieCables >= gpu.connectors,
      `The supply includes enough separate PCIe cables for ${gpu.connectors} graphics power connector${gpu.connectors === 1 ? '' : 's'}.`,
      'The supply does not include enough separate PCIe 8-pin cables for this graphics card.');
  }
  if (cpu && board && !parts.gpu) check('display', cpu.integratedGraphics && board.integratedGraphicsOutput,
    'Use a motherboard video output with this processorâ€™s integrated graphics.',
    'Add a graphics card for display output with this processor and board.');

  return resultFor(checks);
}

export function compareBuildPart(id, parts = {}) {
  const part = getBuildPart(id);
  if (!part || part.historical) return resultFor([{id: 'unverified-variant', status: 'unknown', message: 'Exact variant, dimensions and compatibility require manufacturer confirmation.'}]);
  const result = getBuildCompatibility({ ...parts, [part.slot]: part.id });
  const checks = result.checks.filter(item => relatedChecks[part.slot].includes(item.id));
  const missing = checkDependencies[part.slot].filter(slot => !getBuildPart(parts[slot])?.specs || getBuildPart(parts[slot]).slot !== slot);
  if (missing.length) checks.unshift({
    id: 'more-parts',
    status: 'unknown',
    message: `Select an identified ${missing.map(slot => CONFIG_SLOTS[slot].toLowerCase()).join(', ')} to finish checking this part.`,
  });
  return resultFor(checks);
}

export function summarizeBuild(build, {includeParts = true} = {}) {
  const parts = includeParts ? Object.entries(CONFIG_SLOTS).flatMap(([slot, label]) => {
    const id = build.parts[slot];
    if (!id) return [];
    const product = getBuildPart(id);
    return [`${label}: ${product?.slot === slot ? `${product.manufacturer} ${product.name} (${product.model})` : `Unverified part (${id})`}`];
  }) : [];
  const { checks } = getBuildCompatibility(build.parts);
  return [
    'Please review this PC parts list and let me know which parts fit and what sourcing or installation would cost.',
    ...parts,
    ...checks.filter(item => item.status !== 'compatible').map(item => item.message),
  ].join('\n');
}

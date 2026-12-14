import {CIM_SOURCE, DXDIAG_SOURCE} from './build-cim-inventory.mjs';
import { BUILD_CATALOG, BUILD_SLOTS, getBuildPart } from './pc-builder-catalog.mjs';
import { WINDOWS_REPORT_SOURCE } from './build-windows-report.mjs';

export const BUILD_INVENTORY_KEY = 'inta:pc-builder:manual-inventory:v1';

function normalizeInventory(parts) {
  return Object.fromEntries(Object.keys(BUILD_SLOTS).flatMap(slot => {
    const value = parts?.[slot];
    return typeof value === 'string' && value.trim() ?
      [[slot, value.trim().replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, 100)]] : [];
  }));
}

const sourceLabels = new Map([
  [WINDOWS_REPORT_SOURCE, 'from Windows System Information'],
  [CIM_SOURCE, 'from CIM inventory'],
  [DXDIAG_SOURCE, 'from DxDiag'],
]);

function normalizeSources(parts, sources) {
  return Object.fromEntries(Object.keys(parts).filter(slot => sourceLabels.has(sources?.[slot]))
    .map(slot => [slot, sources[slot]]));
}

function inventoryView(value) {
  const parts = normalizeInventory(value.parts);
  return { version: 1, source: 'manual', updatedAt: value.updatedAt ?? null, parts, sources: normalizeSources(parts, value.sources) };
}

export function readBuildInventory(storage) {
  try {
    const value = JSON.parse((storage ?? globalThis.localStorage).getItem(BUILD_INVENTORY_KEY));
    if (value?.version === 1) return inventoryView(value);
  } catch {
    // A missing or unreadable local inventory must not block building a PC.
  }
  return inventoryView({});
}

// Re-read on the explicit action, even when a storage event is still queued.
// Unknown v1 fields stay in local storage, never in the comparison or export.
export function saveInventoryEdits(edits, storage = globalThis.localStorage) {
  const raw = storage.getItem(BUILD_INVENTORY_KEY);
  const invalid = 'This inventory could not be read. Nothing was saved.';
  let record;
  try {
    record = raw === null ? {version: 1, source: 'manual', parts: {}} : JSON.parse(raw);
  } catch { throw Error(invalid); }
  const validMap = map => map && typeof map === 'object' && !Array.isArray(map) &&
    Object.keys(BUILD_SLOTS).every(slot => !Object.hasOwn(map, slot) || typeof map[slot] === 'string');
  if (record?.version !== 1 || !validMap(record.parts) ||
      (record.sources !== undefined && !validMap(record.sources)) ||
      (record.updatedAt != null && (typeof record.updatedAt !== 'string' || !Number.isFinite(Date.parse(record.updatedAt))))) {
    throw Error(invalid);
  }

  const inventory = inventoryView(record);
  const slots = Object.keys(BUILD_SLOTS).filter(slot => Object.hasOwn(edits, slot));
  const parts = normalizeInventory(Object.fromEntries(slots.map(slot => [slot, edits[slot].model])));
  const sources = normalizeSources(parts, Object.fromEntries(slots.map(slot => [slot, edits[slot].source])));
  const changed = slots.filter(slot => inventory.parts[slot] !== parts[slot] || inventory.sources[slot] !== sources[slot]);
  const conflicts = changed.filter(slot => edits[slot].base.parts[slot] !== inventory.parts[slot] ||
    edits[slot].base.sources[slot] !== inventory.sources[slot]);
  const writes = changed.filter(slot => !edits[slot].keepSaved);
  // Acknowledging a cleared record must not recreate it.
  if (conflicts.length || (!writes.length && (raw !== null || slots.length))) return {inventory, conflicts};

  record.sources ??= {};
  for (const slot of writes) {
    if (parts[slot]) record.parts[slot] = parts[slot]; else delete record.parts[slot];
    if (sources[slot]) record.sources[slot] = sources[slot]; else delete record.sources[slot];
  }
  record.updatedAt = new Date().toISOString();
  storage.setItem(BUILD_INVENTORY_KEY, JSON.stringify(record));
  return {inventory: inventoryView(record), conflicts};
}

export function saveBuildInventory(parts, storage, sources) {
  const normalized = normalizeInventory(parts);
  const inventory = {
    version: 1, source: 'manual', updatedAt: new Date().toISOString(), parts: normalized, sources: normalizeSources(normalized, sources),
  };
  (storage ?? globalThis.localStorage).setItem(BUILD_INVENTORY_KEY, JSON.stringify(inventory));
  return inventory;
}

const key = text => text.toLowerCase().replace(/\s+/gu, ' ').trim();

function modelMatches(part, observed, imported) {
  const model = key(part.model);
  if (key(observed) === model) return true;
  if (!imported) return false;
  if (part.slot === 'motherboard') return key(observed) === key(`${part.manufacturer} ${part.model}`);
  if (part.slot === 'cpu' && part.manufacturer === 'Intel') {
    const identifier = /\bIntel(?:\(R\))?\s+Core(?:\(TM\))?\s+(i[3579]-\d{4,5}[a-z]{0,2})\b/iu.exec(observed)?.[1];
    return identifier && key(identifier) === model;
  }
  return false;
}

export function describeInventoryModel(model, source) {
  return model ? `${model} · ${sourceLabels.get(source) ?? 'entered manually'}` : 'Unknown';
}

export function compareInventory(inventory, proposed = {}) {
  return Object.entries(BUILD_SLOTS).map(([slot, label]) => {
    const observed = inventory.parts[slot];
    const proposedId = proposed[slot];
    const source = inventory.sources?.[slot];
    const imported = sourceLabels.has(source);
    const matches = observed ? BUILD_CATALOG.filter(part => part.slot === slot && modelMatches(part, observed, imported)) : [];
    const exact = matches.length === 1 ? matches[0] : null;
    const candidate = getBuildPart(proposedId);
    const selected = candidate?.slot === slot ? candidate : null;
    let status = 'No change selected';
    if (proposedId && !observed) status = 'Current hardware unknown';
    else if (proposedId && (!exact || !selected)) status = 'Verify the exact models before comparing fit';
    else if (proposedId && exact.id === proposedId) status = 'Keep';
    else if (proposedId) status = 'Proposed replacement';
    return {
      slot,
      label,
      partId: exact?.id ?? null,
      current: describeInventoryModel(observed, source),
      proposed: selected ? `${selected.manufacturer} ${selected.name}` : proposedId ? 'Unverified model' : 'None selected',
      status,
    };
  });
}

export function inspectBrowserHints(browser) {
  const platform = browser.userAgentData?.platform;
  const rawThreads = browser.hardwareConcurrency;
  const threads = Number.isSafeInteger(rawThreads) && rawThreads > 0 ? `${rawThreads} logical processors reported` : 'Processor count unavailable';
  const rawMemory = browser.deviceMemory;
  const memory = Number.isFinite(rawMemory) && rawMemory > 0 ? `approximately ${rawMemory} GB browser-reported memory` : 'memory estimate unavailable';
  const allowed = ['Windows', 'macOS', 'Linux', 'Android', 'iOS', 'Chrome OS', 'Chromium OS'];
  const name = allowed.includes(platform) ? platform : 'operating system family unavailable';
  return `Browsing device: ${name}, ${threads.toLowerCase()}, ${memory}. Exact components remain unknown until you enter a model. Browser hints are kept out of your saved inventory.`;
}

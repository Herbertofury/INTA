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

function normalizeSources(parts, sources) {
  return Object.fromEntries(Object.keys(parts).filter(slot => [WINDOWS_REPORT_SOURCE, CIM_SOURCE, DXDIAG_SOURCE].includes(sources?.[slot]))
    .map(slot => [slot, sources[slot]]));
}

export function readBuildInventory(storage) {
  try {
    const value = JSON.parse((storage ?? globalThis.localStorage).getItem(BUILD_INVENTORY_KEY));
    if (value?.version === 1) {
      const parts = normalizeInventory(value.parts);
      return { version: 1, source: 'manual', updatedAt: value.updatedAt, parts, sources: normalizeSources(parts, value.sources) };
    }
  } catch {
    // A missing or unreadable local inventory must not block building a PC.
  }
  return { version: 1, source: 'manual', updatedAt: null, parts: {}, sources: {} };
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

export function compareInventory(inventory, proposed = {}) {
  return Object.entries(BUILD_SLOTS).map(([slot, label]) => {
    const observed = inventory.parts[slot];
    const proposedId = proposed[slot];
    const source = inventory.sources?.[slot];
    const sourceLabel = {
      [WINDOWS_REPORT_SOURCE]: 'from Windows System Information',
      [CIM_SOURCE]: 'from CIM inventory',
      [DXDIAG_SOURCE]: 'from DxDiag',
    }[source];
    const imported = Boolean(sourceLabel);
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
      current: observed ? `${observed} · ${sourceLabel ?? 'entered manually'}` : 'Unknown',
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

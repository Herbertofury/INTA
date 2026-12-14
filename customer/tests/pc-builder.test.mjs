import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILD_CATALOG, BUILD_SLOTS, getBuildPart, searchBuildCatalog } from '../pc-builder-catalog.mjs';
import {
  BUILD_STORAGE_KEY, compareBuildPart, createBuild, getBuildCompatibility, normalizeBuild, readBuildLibrary, readActiveBuild,
  reviseBuild, saveActiveBuild, selectActiveBuild, summarizeBuild, undoBuild,
} from '../build-config.mjs';
import { compareInventory, inspectBrowserHints, readBuildInventory, saveBuildInventory } from '../build-inventory.mjs';
import { CIM_SOURCE, DXDIAG_SOURCE } from '../build-cim-inventory.mjs';
import { WINDOWS_REPORT_SOURCE } from '../build-windows-report.mjs';

function storageFixture() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

const compactBuild = Object.freeze({
  case: 'fractal-ridge-pcie4-black',
  motherboard: 'msi-mpg-b650i-edge-wifi',
  cpu: 'amd-ryzen-5-7600-box',
  memory: 'kingston-fury-ddr5-32gb-5600',
  bootStorage: 'samsung-990-pro-2tb',
  cooler: 'noctua-nh-l9x65',
  powerSupply: 'corsair-sf750-na',
});

test('catalog search finds exact product variants without inventing offer data', () => {
  assert.equal(new Set(BUILD_CATALOG.map(part => part.id)).size, BUILD_CATALOG.length);
  for (const part of BUILD_CATALOG) {
    assert.ok(Object.hasOwn(BUILD_SLOTS, part.slot));
    assert.equal(new URL(part.source).protocol, 'https:');
    assert.ok(part.model);
    if (part.retailer) assert.deepEqual(Object.keys(part.retailer), ['name', 'url']);
  }
  assert.deepEqual(searchBuildCatalog('mz-v9p2t0b/am').map(part => part.id), ['samsung-990-pro-2tb']);
  assert.deepEqual(searchBuildCatalog('Samsung', 'memory'), []);
  assert.deepEqual(searchBuildCatalog('2 TB', 'bootStorage').map(part => part.id), ['samsung-990-pro-2tb']);
  assert.deepEqual(searchBuildCatalog('2TB', 'bootStorage').map(part => part.id), ['samsung-990-pro-2tb']);
  assert.equal(getBuildPart('__proto__'), undefined);
});

test('compatible published constraints can still leave BIOS and memory profiles conditional', () => {
  const result = getBuildCompatibility(compactBuild);
  assert.equal(result.status, 'conditional');
  assert.equal(result.checks.find(item => item.id === 'cpu-firmware').status, 'conditional');
  assert.equal(result.checks.find(item => item.id === 'drive-slot').status, 'compatible');
  assert.equal(result.checks.find(item => item.id === 'display').status, 'compatible');
  assert.ok(!result.checks.some(item => item.status === 'incompatible'));
});

test('case dimensions and model constraints report distinct incompatibilities', () => {
  const result = getBuildCompatibility({
    ...compactBuild,
    motherboard: 'msi-pro-b760-p-wifi-ddr4',
    gpu: 'sapphire-pulse-rx-7800-xt',
    cooler: 'noctua-nh-u12s-redux',
    powerSupply: 'corsair-rm750e-2023-na',
  });
  assert.equal(result.status, 'incompatible');
  assert.deepEqual(result.checks.filter(item => item.status === 'incompatible').map(item => item.id),
    ['board-case', 'cpu-socket', 'memory-type', 'psu-case', 'cooler-height', 'gpu-clearance']);
});

test('unknown inventory and misplaced product IDs never pass compatibility', () => {
  const result = getBuildCompatibility({
    ...compactBuild,
    bootStorage: 'unlisted-drive-1',
    memory: 'samsung-990-pro-1tb',
  });
  assert.equal(result.status, 'unknown');
  assert.ok(result.checks.some(item => item.id === 'unknown-memory'));
  assert.ok(result.checks.some(item => item.id === 'unknown-bootStorage'));
  assert.equal(getBuildCompatibility({}).status, 'unknown');
});

test('comparing a replacement reuses the fit rules without changing the draft', () => {
  const result = compareBuildPart('sapphire-pulse-rx-7800-xt', compactBuild);
  assert.equal(result.status, 'incompatible');
  assert.ok(result.checks.some(item => item.id === 'gpu-clearance' && item.status === 'incompatible'));
  assert.equal(compareBuildPart('samsung-990-pro-1tb', compactBuild).status, 'compatible');
  assert.equal(compareBuildPart('samsung-990-pro-1tb', {}).status, 'unknown');
  assert.equal(compactBuild.bootStorage, 'samsung-990-pro-2tb');
});

test('saves and resumes separate builds with a stable active ID and rejects stale overwrite', () => {
  const storage = storageFixture();
  assert.equal(readActiveBuild(storage), null);
  const saved = saveActiveBuild(createBuild('Editing PC', compactBuild), storage);
  assert.deepEqual(readActiveBuild(storage), saved);
  const second = saveActiveBuild(createBuild('Other PC', { cpu: 'intel-core-i5-12400' }), storage);
  assert.deepEqual(readActiveBuild(storage), second);
  assert.equal(readBuildLibrary(storage).builds.length, 2);
  const revision = saveActiveBuild({ ...saved, name: 'Updated compact PC' }, storage);
  assert.notEqual(revision.updatedAt, saved.updatedAt);
  assert.throws(() => saveActiveBuild(saved, storage), /another tab/u);
  assert.deepEqual(selectActiveBuild(second.id, storage), second);
  assert.match(summarizeBuild(saved), /MZ-V9P2T0B\/AM/u);
});

test('invalid future schemas cannot overwrite the stored library', () => {
  const storage = storageFixture();
  const future = JSON.stringify({ version: 3, builds: [] });
  storage.setItem(BUILD_STORAGE_KEY, future);
  assert.ok(readBuildLibrary(storage).unreadable);
  assert.throws(() => saveActiveBuild(createBuild(), storage), /cannot be read/u);
  assert.equal(storage.getItem(BUILD_STORAGE_KEY), future);
  assert.throws(() => normalizeBuild({ ...createBuild(), parts: { cpu: '<script>' } }), /invalid processor/u);
  const unknown = { cpu: 'manufacturer-part-no-longer-listed' };
  assert.deepEqual(normalizeBuild({ ...createBuild(), parts: unknown }).parts, unknown);
});

test('manual inventory survives independently from proposed upgrades and never promotes browser hints', () => {
  const storage = storageFixture();
  const original = saveBuildInventory({ bootStorage: 'mz-v9p1t0b/am', memory: 'unmarked model', serial: 'exclude' }, storage);
  const build = saveActiveBuild(createBuild('Storage upgrade', compactBuild), storage);
  assert.deepEqual(readBuildInventory(storage), original);
  assert.ok(!('serial' in original.parts));
  const compare = compareInventory(original, build.parts);
  assert.equal(compare.find(item => item.slot === 'bootStorage').status, 'Proposed replacement');
  assert.equal(compare.find(item => item.slot === 'memory').status, 'Verify the exact models before comparing fit');
  assert.equal(compare.find(item => item.slot === 'bootStorage').partId, 'samsung-990-pro-1tb');
  assert.match(inspectBrowserHints({ userAgentData: { platform: 'Windows' }, hardwareConcurrency: 8, deviceMemory: 8 }), /8 logical processors/u);
  assert.match(inspectBrowserHints({}), /memory estimate unavailable/u);
  assert.deepEqual(readBuildInventory(storage), original);
});

test('a reviewed original keeps per-slot matching context through save, export, recapture and undo', () => {
  const cpu = '12th Gen Intel(R) Core(TM) i5-12400';
  const original = {cpu, motherboard: 'MSI PRO B760-P WIFI DDR4', gpu: 'NVIDIA GeForce RTX 4060'};
  const originalSources = {
    cpu: {model: cpu, source: DXDIAG_SOURCE},
    motherboard: {model: original.motherboard, source: WINDOWS_REPORT_SOURCE},
    gpu: {model: original.gpu, source: CIM_SOURCE},
  };
  const capturedAt = '2026-12-03T21:43:00Z';
  const storage = storageFixture();
  const captured = reviseBuild(createBuild(), {upgrade: {original, originalSources, capturedAt}});
  saveActiveBuild(captured, storage);
  const restored = normalizeBuild(JSON.parse(JSON.stringify(readActiveBuild(storage))));
  assert.deepEqual(restored.upgrade.originalSources, originalSources);
  const sources = Object.fromEntries(Object.entries(restored.upgrade.originalSources).map(([slot, item]) => [slot, item.source]));
  const matches = compareInventory({parts: restored.upgrade.original, sources});
  assert.equal(matches.find(row => row.slot === 'cpu').partId, 'intel-core-i5-12400');
  assert.equal(matches.find(row => row.slot === 'motherboard').partId, 'msi-pro-b760-p-wifi-ddr4');
  assert.equal(matches.find(row => row.slot === 'gpu').partId, null);
  assert.doesNotMatch(summarizeBuild(restored), /windows-|12th Gen|MSI PRO|NVIDIA GeForce/u);

  const manual = reviseBuild(restored, {upgrade: {original, capturedAt}});
  assert.equal(manual.upgrade.originalSources, undefined);
  assert.equal(compareInventory({parts: manual.upgrade.original}).find(row => row.slot === 'cpu').partId, null);
  const exact = compareInventory({parts: {cpu: 'i5-12400'}}).find(row => row.slot === 'cpu');
  assert.equal(exact.partId, 'intel-core-i5-12400');
  assert.match(exact.current, /entered manually/u);
  const previous = undoBuild(normalizeBuild(JSON.parse(JSON.stringify(manual))));
  assert.deepEqual(previous.upgrade, restored.upgrade);
});

test('originals reject unsupported, anonymous and orphaned source metadata without changing old drafts', () => {
  const draft = createBuild();
  const original = {cpu: 'i5-12400', motherboard: 'MSI PRO B760-P WIFI DDR4', gpu: 'Example adapter'};
  const upgrade = {original, capturedAt: '2026-12-03T21:43:00Z'};
  const originalSources = {
    cpu: {source: 'unreviewed-private-label', model: original.cpu},
    motherboard: {source: DXDIAG_SOURCE, model: original.motherboard},
    gpu: {source: CIM_SOURCE, model: 'Other model', raw: 'unapproved-report'},
    memory: {source: CIM_SOURCE, model: 'No memory selected'},
    extra: {source: WINDOWS_REPORT_SOURCE, model: 'Extra field'},
  };
  const legacy = normalizeBuild({...draft, upgrade});
  const result = normalizeBuild({...draft, upgrade: {...upgrade, originalSources}});
  assert.deepEqual(result, legacy);
  assert.equal(result.upgrade.originalSources, undefined);
  const cpu = {source: CIM_SOURCE, model: original.cpu, partId: 'stale-id', raw: 'private-fields'};
  const clean = normalizeBuild({...draft, upgrade: {...upgrade, originalSources: {cpu}}});
  assert.deepEqual(clean.upgrade.originalSources, {cpu: {model: original.cpu, source: CIM_SOURCE}});
  for (const capturedAt of [null, 'invalid']) {
    const record = normalizeBuild({...draft, upgrade: {original, capturedAt, originalSources: {cpu}}});
    assert.equal(record.upgrade.originalSources, undefined);
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILD_CATALOG, BUILD_SLOTS, getBuildPart, searchBuildCatalog } from '../pc-builder-catalog.mjs';
import {
  BUILD_STORAGE_KEY, compareBuildPart, createBuild, getBuildCompatibility, normalizeBuild, readBuildLibrary, readActiveBuild,
  saveActiveBuild, selectActiveBuild, summarizeBuild,
} from '../build-config.mjs';
import { compareInventory, inspectBrowserHints, readBuildInventory, saveBuildInventory } from '../build-inventory.mjs';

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

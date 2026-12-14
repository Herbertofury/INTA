import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { BUILD_INVENTORY_KEY, readBuildInventory, saveInventoryEdits } from '../build-inventory.mjs';
import { WINDOWS_REPORT_SOURCE } from '../build-windows-report.mjs';
import { CIM_SOURCE } from '../build-cim-inventory.mjs';

const cpu = '12th Gen Intel(R) Core(TM) i5-12400';
const board = 'MSI PRO B760-P WIFI DDR4';

function fixture(raw = null) {
  return {
    raw, writes: 0,
    getItem(key) { assert.equal(key, BUILD_INVENTORY_KEY); return this.raw; },
    setItem(key, value) { assert.equal(key, BUILD_INVENTORY_KEY); this.raw = value; this.writes++; },
  };
}

test('inventory edits merge only touched fields into the latest local record in either commit order', () => {
  const record = {
    version: 1, source: 'manual', future: {note: 'local-only'},
    parts: {dock: 'future dock', memory: 'Unknown memory'}, sources: {dock: 'unknown source'},
  };
  for (const first of ['cpu', 'motherboard']) {
    const storage = fixture(JSON.stringify(record));
    const base = readBuildInventory(storage);
    const changes = {
      cpu: {base, model: cpu, source: WINDOWS_REPORT_SOURCE},
      motherboard: {base, model: board, source: CIM_SOURCE},
    };
    const second = first === 'cpu' ? 'motherboard' : 'cpu';
    saveInventoryEdits({[first]: changes[first]}, storage);
    const {inventory, conflicts} = saveInventoryEdits({[second]: changes[second], serial: {model: 'never'}}, storage);
    assert.deepEqual(conflicts, []);
    assert.equal(storage.writes, 2);
    assert.deepEqual(inventory, readBuildInventory(storage));
    assert.deepEqual(inventory.parts, {memory: 'Unknown memory', cpu, motherboard: board});
    assert.deepEqual(inventory.sources, {cpu: WINDOWS_REPORT_SOURCE, motherboard: CIM_SOURCE});
    assert.doesNotMatch(JSON.stringify(inventory), /future|local-only|dock|never/u);
    assert.deepEqual(JSON.parse(storage.raw), {...record, updatedAt: inventory.updatedAt,
      parts: {...record.parts, cpu, motherboard: board}, sources: {...record.sources, ...inventory.sources}});
    const removed = saveInventoryEdits({cpu: {base: inventory, model: ''}}, storage).inventory;
    assert.deepEqual(removed.sources, {motherboard: CIM_SOURCE});
    assert.deepEqual(removed.parts, {memory: 'Unknown memory', motherboard: board});
  }
});

test('stale model or source decisions block the whole save until reviewed against the latest revision', () => {
  const storage = fixture();
  const empty = readBuildInventory(storage);
  const original = saveInventoryEdits({cpu: {base: empty, model: cpu}}, storage).inventory;
  const peer = saveInventoryEdits({cpu: {base: original, model: cpu, source: WINDOWS_REPORT_SOURCE}}, storage).inventory;
  const edit = {base: original, model: 'Other processor'};
  const attempt = saveInventoryEdits({cpu: edit, motherboard: {base: original, model: board}}, storage);
  assert.deepEqual(attempt, {inventory: peer, conflicts: ['cpu']});
  assert.equal(storage.writes, 2);
  const next = saveInventoryEdits({cpu: {base: peer, model: 'Third processor'}}, storage).inventory;
  for (const keepSaved of [true, false]) {
    assert.deepEqual(saveInventoryEdits({cpu: {...edit, base: peer, keepSaved}}, storage),
      {inventory: next, conflicts: ['cpu']});
  }
  assert.equal(storage.writes, 3);
  assert.deepEqual(saveInventoryEdits({cpu: {...edit, base: next, keepSaved: true}}, storage).inventory, next);
  assert.equal(storage.writes, 3);
  const mine = saveInventoryEdits({cpu: {...edit, base: next}}, storage).inventory;
  assert.deepEqual(mine.parts, {cpu: edit.model});
  assert.deepEqual(mine.sources, {});
  assert.equal(storage.writes, 4);
  assert.deepEqual(saveInventoryEdits({cpu: edit}, storage), {inventory: mine, conflicts: []});
  assert.equal(storage.writes, 4);
});

test('accepting a cleared inventory does not recreate the removed record', () => {
  const storage = fixture(JSON.stringify({version: 1, parts: {cpu}}));
  const base = readBuildInventory(storage);
  storage.raw = null;
  const stale = saveInventoryEdits({cpu: {base, model: 'Local edit'}}, storage);
  assert.deepEqual(stale.conflicts, ['cpu']);
  const reviewed = saveInventoryEdits({cpu: {base: stale.inventory, model: 'Local edit', keepSaved: true}}, storage);
  assert.deepEqual(reviewed.conflicts, []);
  assert.equal(storage.writes, 0);
  assert.equal(storage.raw, null);
});

test('invalid and unsupported stored inventory is not replaced, even on explicit save', () => {
  for (const raw of ['{', 'null', 'false', '[]', '{}', ...[
    {version: 2, parts: {}}, {version: 1}, {version: 1, parts: []}, {version: 1, parts: null},
    {version: 1, parts: {cpu: 1}}, {version: 1, parts: {}, sources: null},
    {version: 1, parts: {}, sources: {cpu: {}}}, {version: 1, parts: {}, updatedAt: 'bad-date'},
  ].map(value => JSON.stringify(value))]) {
    const storage = fixture(raw);
    const base = readBuildInventory(storage);
    assert.throws(() => saveInventoryEdits({cpu: {base, model: cpu}}, storage), /Nothing was saved/u);
    assert.equal(storage.writes, 0);
    assert.equal(storage.raw, raw);
  }
  const legacy = fixture(JSON.stringify({version: 1, parts: {cpu}}));
  const base = readBuildInventory(legacy);
  assert.deepEqual(saveInventoryEdits({motherboard: {base, model: board}}, legacy).inventory.parts, {cpu, motherboard: board});
});

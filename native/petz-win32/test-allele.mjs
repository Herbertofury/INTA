import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const path = process.argv[2];
if (!path) throw new Error('Pass the path to the generated petz-allele-<digest>.wasm file.');
const module = await WebAssembly.compile(await readFile(path));
assert.deepEqual(WebAssembly.Module.imports(module), []);
const {exports} = await WebAssembly.instantiate(module);
const {petz_add_allele_state: add, petz_has_allele_state: has, petz_adjust_allele_weight: adjust} = exports;

assert.equal(add(-1, 3), 8);
assert.equal(add(8, 4), 24);
assert.equal(add(24, 3), 24);
assert.equal(add(0, 31) >>> 0, 0x80000000);
assert.equal(has(-1, 0), 1);
assert.equal(has(-1, 31), 1);
assert.equal(has(24, 3), 1);
assert.equal(has(24, 2), 0);
assert.equal(has(0x80000000, 31), 1);

assert.equal(adjust(0, 2, 25), 0);
assert.equal(adjust(40, 0, 25), 10);
assert.equal(adjust(40, 2, 25), 30);
assert.equal(adjust(101, 0, 25), 25);
assert.equal(adjust(101, 2, 25), 76);
assert.equal(adjust(101, 2, 100), 0);
assert.equal(adjust(101, 0, -25), -25);

console.log('16 assertions passed against three original Petz allele routines.');

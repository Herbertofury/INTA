import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {stampBareCustomerEntry} from '../../scripts/build-customer.mjs';

const tag = '<script type="module" src="customer-site.mjs"></script>';
const page = value => '<!doctype html>\n  ' + value + '\n<link href="petz.css?v=1.5.2">\n'
  + '<script type="module" src="help.js"></script>\n<img src="assets/sample.png">\n';
const stamped = salt => tag.replace('.mjs"', '.mjs?v=' + salt + '"');
const unexpectedRead = () => assert.fail('Explicit or absent entry must not read the module');

test('stamps only the emitted Customer entry by SHA-256 and is deterministic', () => {
  const html = page(tag);
  const first = Buffer.from('export const fixture = 1;\n');
  const second = Buffer.from('export const fixture = 2;\n');
  const expected = data => page(stamped(createHash('sha256').update(data).digest('hex').slice(0, 12)));
  const result = stampBareCustomerEntry(html, () => first);
  assert.equal(result, expected(first));
  assert.equal(stampBareCustomerEntry(html, () => first), result);
  assert.equal(stampBareCustomerEntry(html, () => second), expected(second));
  assert.notEqual(expected(second), result);
  assert.equal(stampBareCustomerEntry(result, unexpectedRead), result);
});

test('preserves an explicit archived stamp and an absent entry', () => {
  const explicit = page(stamped('0255cccb17c4'));
  const missing = page('');
  assert.equal(stampBareCustomerEntry(explicit, unexpectedRead), explicit);
  assert.equal(stampBareCustomerEntry(missing, unexpectedRead), missing);
});

test('refuses ambiguous bare entries and a missing emitted module', () => {
  const duplicated = page(tag + '\n' + tag);
  const mixed = page(tag + '\n' + stamped('0255cccb17c4'));
  for (const html of [duplicated, mixed]) {
    assert.throws(() => stampBareCustomerEntry(html, unexpectedRead), /Ambiguous Customer entry/);
  }
  const missing = Object.assign(new Error('missing emitted module'), {code: 'ENOENT'});
  assert.throws(() => stampBareCustomerEntry(page(tag), () => {throw missing;}), {code: 'ENOENT'});
});

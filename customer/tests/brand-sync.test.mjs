import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('customer scene uses the unified midnight and cream palette, not the retired olive theme', () => {
  const css = read('../styles.css');
  assert.match(css, /\.discovery\{[^}]*background:#111b2a/s);
  assert.match(css, /\.desktop-scene\{[^}]*#172438/s);
  assert.match(css, /html\[data-theme=home\] \.discovery\{[^}]*#f0e3d4/s);
  assert.match(css, /html\[data-theme=home\] \.desktop-scene\{[^}]*#e4d2be/s);
  for (const retired of ['#252d26', '#43503d', '#b0c199', '#3a4a32', '#eff6ce']) {
    assert.equal(css.includes(retired), false, `retired olive palette token remains: ${retired}`);
  }
});

test('customer website and GitHub Pages workspace load the same mascot runtime and assets', () => {
  const customer = read('../index.html');
  const hub = read('../../portal/index.template.html');
  const mascot = read('../mascot.js');
  assert.match(customer, /mountMascot/);
  assert.match(customer, /mascot\.css/);
  assert.match(hub, /\.\/customer\/mascot\.css/);
  assert.match(hub, /import\('\.\/customer\/mascot\.js'\)/);
  assert.match(hub, /inta-public-companion-toggle/);
  assert.match(mascot, /characterPersona/);
  assert.match(mascot, /mountMascot/);
});

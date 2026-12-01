import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('customer appearance UI exposes exactly the two approved themes',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const appearance=html.match(/<select id="theme-setting" name="theme">([\s\S]*?)<\/select>/)?.[1]||'';
  const values=[...appearance.matchAll(/<option value="([^"]+)"/g)].map(match=>match[1]);
  assert.deepEqual(values,['dark','home']);
  assert.doesNotMatch(appearance,/green|emerald|lime|light|system/i);
});

test('legacy green/light/system theme selectors are not emitted by customer styles',()=>{
  const css=readFileSync(new URL('../styles.css',import.meta.url),'utf8');
  assert.doesNotMatch(css,/data-theme\s*=\s*light/i);
  assert.doesNotMatch(css,/data-theme\s*=\s*green/i);
});

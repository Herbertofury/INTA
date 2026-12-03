import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SCREEN_SAVERS} from '../classic-screensavers.mjs';
import {normalizeCapsulePreferences, pickIdleItems, shuffleCapsule, TIME_CAPSULE_CATALOG} from '../time-capsule.mjs';

test('the canonical catalog preserves every original monitor screensaver and surface defaults', () => {
  const known = SCREEN_SAVERS.map(saver => saver.id);
  assert.deepEqual(TIME_CAPSULE_CATALOG.filter(item => item.kind === 'screensaver').map(item => item.id), known);
  const defaults = normalizeCapsulePreferences();
  assert.equal(defaults.delay, null);
  assert.deepEqual(pickIdleItems(defaults, 'pipes').map(item => item.id), ['pipes']);
  assert.deepEqual(pickIdleItems(defaults, 'mystify').map(item => item.id), ['mystify']);
  const selected = normalizeCapsulePreferences({selected: 'stars', delay: 60000});
  assert.equal(selected.delay, 60000);
  assert.deepEqual(pickIdleItems(selected, 'mystify').map(item => item.id), ['stars']);
});

test('idle policy distinguishes unverified video, shuffle, ordered playlist and disabled playback', () => {
  const items = [...TIME_CAPSULE_CATALOG, {id: 'verified-demo', kind: 'video'}];
  const pick = input => pickIdleItems(normalizeCapsulePreferences(input), 'pipes', items).map(item => item.id);
  assert.deepEqual(pick({mode: 'screensavers'}), SCREEN_SAVERS.map(item => item.id));
  assert.deepEqual(pick({mode: 'videos'}), ['verified-demo']);
  assert.deepEqual(pick({mode: 'mixed'}), items.map(item => item.id));
  assert.deepEqual(pick({mode: 'playlist', playlist: ['mystify', 'pipes', 'mystify', 'bad']}), ['mystify', 'pipes']);
  assert.deepEqual(pick({mode: 'off', selected: 'stars'}), []);
  assert.deepEqual(pickIdleItems(normalizeCapsulePreferences({mode: 'videos'}), 'pipes'), []);
});

test('shuffle bags contain each entry once and never immediately repeat a previous draw', () => {
  const picks = shuffleCapsule(TIME_CAPSULE_CATALOG, 'pipes', () => .99);
  assert.notEqual(picks[0].id, 'pipes');
  assert.deepEqual(new Set(picks), new Set(TIME_CAPSULE_CATALOG));
  assert.deepEqual(TIME_CAPSULE_CATALOG.map(item => item.id), SCREEN_SAVERS.map(item => item.id));
});

test('stored preference data is validated and cannot turn unknown titles into launch targets', () => {
  assert.deepEqual(normalizeCapsulePreferences({mode: 'bad', delay: 1, selected: '__proto__',
    playlist: ['javascript:x', 'pipes'], crt: 'true'}), {
    mode: 'legacy', delay: null, selected: null, playlist: ['pipes'], crt: false,
  });
});

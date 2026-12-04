import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advanceDVD} from '../dvd-video.mjs';
import {normalizeCapsulePreferences, pickIdleItems, TIME_CAPSULE_CATALOG} from '../time-capsule.mjs';

const initial = () => ({x: 9, y: 4, maxX: 10, maxY: 5, right: true, down: true, color: 0, corners: 0});

test('DVD reaches a real corner, reflects both axes once, then hits only the top', () => {
  const state = initial();
  advanceDVD(state, 1);
  assert.deepEqual(state, {...initial(), x: 10, y: 5, right: false, down: false, color: 1, corners: 1});
  advanceDVD(state, 5.5);
  assert.deepEqual(state, {...initial(), x: 4.5, y: .5, right: false, color: 2, corners: 1});
});

test('near corner is two wall hits, independent of frame partition', () => {
  const a = {...initial(), y: 3.99999}, b = {...a};
  advanceDVD(a, 8);
  for (let n = 0; n < 32; n++) advanceDVD(b, .25);
  assert.equal(a.corners, 0);
  assert.equal(a.color, 3);
  assert.equal(a.x, b.x);
  assert.ok(Math.abs(a.y - b.y) < 1e-12);
  assert.equal(a.color, b.color);
});

test('DVD and all four original choices survive saved selection and ordered playlists', () => {
  const ids = ['pipes','stars','mystify','marquee','dvd-video'];
  for (const id of ids) {
    const prefs = normalizeCapsulePreferences({selected: id});
    assert.equal(pickIdleItems(prefs,'pipes')[0].id, id);
  }
  assert.deepEqual(pickIdleItems(normalizeCapsulePreferences({mode:'playlist',playlist:ids})).map(i=>i.id),ids);
  assert.equal(TIME_CAPSULE_CATALOG.find(i=>i.id==='dvd-video').collection,'classic');
});

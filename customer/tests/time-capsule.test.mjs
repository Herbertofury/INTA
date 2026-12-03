import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SCREEN_SAVERS} from '../classic-screensavers.mjs';
import {FILMS, FILM_CANDIDATES, FILM_RELEASE, filmSource} from '../time-capsule-films.mjs';
import {fetchFilm} from '../worker.mjs';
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

test('idle policy distinguishes films, shuffle, ordered playlist and disabled playback', () => {
  const items = TIME_CAPSULE_CATALOG;
  const pick = input => pickIdleItems(normalizeCapsulePreferences(input), 'pipes', items).map(item => item.id);
  assert.deepEqual(pick({mode: 'screensavers'}), SCREEN_SAVERS.map(item => item.id));
  assert.deepEqual(pick({mode: 'videos'}), FILMS.map(item => item.id));
  assert.deepEqual(pick({mode: 'mixed'}), items.map(item => item.id));
  assert.deepEqual(pick({mode: 'playlist', playlist: ['mystify', 'pipes', 'mystify', 'bad']}), ['mystify', 'pipes']);
  assert.deepEqual(pick({mode: 'off', selected: 'stars'}), []);
});

test('shuffle bags contain each entry once and never immediately repeat a previous draw', () => {
  const picks = shuffleCapsule(TIME_CAPSULE_CATALOG, 'pipes', () => .99);
  assert.notEqual(picks[0].id, 'pipes');
  assert.deepEqual(new Set(picks), new Set(TIME_CAPSULE_CATALOG));
  assert.equal(new Set(TIME_CAPSULE_CATALOG.map(item => item.id)).size, TIME_CAPSULE_CATALOG.length);
});

test('all original Time Capsule titles use stable distinct library and transport IDs', () => {
  assert.equal(FILM_CANDIDATES.length, 50);
  assert.equal(new Set(FILM_CANDIDATES.map(film => film.src)).size, 50);
  assert.equal(FILM_CANDIDATES.filter(film => film.collection === 'animusic-hd').length, 9);
  assert.equal(FILM_CANDIDATES.filter(film => film.collection === 'dk-eyewitness').length, 40);
});

test('film delivery preserves byte ranges without forwarding visitor data', async () => {
  const film = FILM_CANDIDATES[0];
  const filename = film.id + '.mp4';
  assert.equal(filmSource(film, 'herbertofury.github.io'), FILM_RELEASE + filename);
  assert.equal(filmSource(film, 'localhost'), film.src);
  const request = new Request('https://inta.example/' + film.src, {headers: {
    Range: 'bytes=0-3', Authorization: 'test', Cookie: 'test', Referer: 'https://inta.example/account',
  }});
  const result = await fetchFilm(filename, request, (url, init) => {
    assert.equal(url, FILM_RELEASE + filename);
    assert.deepEqual([...init.headers], [['range', 'bytes=0-3']]);
    return new Response('test', {status: 206, headers: {'Content-Range': 'bytes 0-3/32', 'Set-Cookie': 'test'}});
  });
  assert.equal(result.status, 206);
  assert.equal(result.headers.get('content-range'), 'bytes 0-3/32');
  assert.equal(result.headers.get('content-type'), 'video/mp4');
  assert.equal(result.headers.get('set-cookie'), null);
  assert.equal(await result.text(), 'test');
});

test('stored preference data is validated and cannot turn unknown titles into launch targets', () => {
  assert.deepEqual(normalizeCapsulePreferences({mode: 'bad', delay: 1, selected: '__proto__',
    playlist: ['javascript:x', 'pipes'], crt: 'true'}), {
    mode: 'legacy', delay: null, selected: null, playlist: ['pipes'], crt: false,
  });
});

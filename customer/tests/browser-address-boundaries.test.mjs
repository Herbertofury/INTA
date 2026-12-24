import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLocalAddress, createBrowserSession, navigateBrowser, addBrowserTab, normalizeBookmarks, activeBrowserTab, browserHistoryStep } from '../environment-browser.mjs';

const prefix = 'https://example.invalid/';
const edge = prefix + 'a'.repeat(1000 - prefix.length);

test('preserves exact legal limit but does not silently shorten longer addresses', () => {
  assert.equal(edge.length, 1000);
  assert.equal(resolveLocalAddress(edge).url, edge);
  for (const address of [edge + 'z', 'example.invalid/' + 'x'.repeat(990), prefix + 'é'.repeat(300)]) {
    const result = resolveLocalAddress(address);
    assert.equal(result.kind, 'invalid');
    assert.equal(result.reason, 'length');
    assert.equal(result.url, undefined);
  }
});

test('overlength input cannot mutate a tab, history, visits or bookmarks', () => {
  let session = navigateBrowser(createBrowserSession(), 'inta://printer').session;
  session = navigateBrowser(session, 'inta://help').session;
  session = browserHistoryStep(session, -1);
  const snapshot = JSON.stringify(session);
  for (const input of [edge + 'z', prefix + 'é'.repeat(300), 'printer '.repeat(126)]) {
    assert.equal(navigateBrowser(session, input).session, session);
    assert.equal(addBrowserTab(session, input), session);
    assert.deepEqual(normalizeBookmarks([input, 'inta://printer']), ['inta://printer']);
  }
  assert.equal(JSON.stringify(session), snapshot);
  assert.equal(activeBrowserTab(browserHistoryStep(session, 1)).history[2], 'inta://help');
});

test('ordinary addresses and local search controls remain exact', () => {
  for (const address of ['inta://printer', ' HOME ', 'printer help', 'https://example.invalid/?q=a&b=c', edge]) {
    const result = resolveLocalAddress(address);
    assert.equal(resolveLocalAddress(result.address).address, result.address);
    assert.notEqual(result.kind, 'invalid');
  }
  const query = 'x'.repeat(1000);
  assert.equal(resolveLocalAddress(query).query, query);
  assert.equal(resolveLocalAddress(query + 'x').reason, 'length');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {macGuestURL} from '../mac-guests.mjs';
import {secureResponse} from '../worker.mjs';

test('all built-in Macintosh guests use fixed provider disks', () => {
  for (const [id, disk] of [
    ['mac-system-1', 'System 1.0'],
    ['mac-system-6', 'System 6.0.4'],
    ['mac-system-7', 'System 7.5'],
  ]) {
    const url = macGuestURL(id);
    assert.equal(url.origin, 'https://infinitemac.org');
    assert.equal(url.pathname, '/embed');
    assert.equal(url.searchParams.get('disk'), disk);
    assert.equal(url.searchParams.get('auto_pause'), 'true');
  }
  assert.equal(macGuestURL('https://other.example/disk.iso'), null);
});

test('world rendering can start decoder workers without changing the normal page worker policy', () => {
  const regular = secureResponse(new Response()).headers.get('content-security-policy');
  const world = secureResponse(new Response(), false, true).headers.get('content-security-policy');
  assert.match(regular, /worker-src 'self';/u);
  assert.match(world, /worker-src 'self' blob:;/u);
  assert.match(regular, /frame-src [^;]*https:\/\/infinitemac\.org;/u);
});

test('News admits only its reviewed podcast path and Free Roam retains user-selected HTTPS radio streams', () => {
  const regular = secureResponse(new Response()).headers.get('content-security-policy');
  const world = secureResponse(new Response(), false, true).headers.get('content-security-policy');
  assert.match(regular,/media-src 'self' data: blob: https:\/\/traffic\.libsyn\.com\/securitypodcast\/ https:\/\/content\.libsyn\.com\/p\/;/u);
  assert.match(world,/media-src 'self' data: blob: https:;/u);
  assert.match(world,/connect-src [^;]*; media-src/u);
  assert.match(regular,/connect-src 'self' blob: http:\/\/127\.0\.0\.1:5194 https:\/\/herbertofury\.github\.io\/INTA\/news-digest\.json;/u);
  assert.match(regular,/frame-src [^;]*https:\/\/www\.youtube-nocookie\.com\/embed\//u);
});

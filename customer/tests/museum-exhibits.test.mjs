import test from 'node:test';
import assert from 'node:assert/strict';
import {MICRO_HOUSE_EXHIBIT, OCEAN_PLANET_EXHIBIT, renderMuseumExhibit, validateMuseumExhibit} from '../museum-exhibits.mjs';

test('Museum: Ocean Planet has one immutable records-only entry with exact provenance links', () => {
  const exhibit = OCEAN_PLANET_EXHIBIT;
  assert.equal(validateMuseumExhibit(exhibit), exhibit);
  assert.equal(exhibit.id, 'ocean-planet-1995');
  assert.equal(exhibit.year, 1995);
  assert.equal(exhibit.availability, 'records-only');
  assert.ok(Object.isFrozen(exhibit) && Object.isFrozen(exhibit.tags)
    && Object.isFrozen(exhibit.sources) && exhibit.sources.every(Object.isFrozen));
  assert.deepEqual(exhibit.sources.map(({label, url}) => [label, url]), [
    ['View NASA’s animation record', 'https://science.nasa.gov/svs/ocean-planet-final-version-with-credits/'],
    ['Read the Smithsonian website archive record', 'https://sova.si.edu/record/sia.fa15-248'],
  ]);
});

test('Museum: text-only markup is deterministic and keeps the archive limitation next to its link', () => {
  const exhibit = OCEAN_PLANET_EXHIBIT;
  const html = renderMuseumExhibit();
  assert.equal(html, renderMuseumExhibit(structuredClone(exhibit)));
  assert.match(html, /<article aria-labelledby="ocean-planet-1995-title">\s*<h2 id="ocean-planet-1995-title">Ocean Planet \(1995\)<\/h2>/);
  assert.match(html, /<ul aria-label="Source records">/);
  assert.deepEqual([...html.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map(match => match.slice(1)), [
    ...exhibit.sources.map(({url, label}) => [url, label]),
  ]);
  assert.ok(html.includes('</a> <p>The Smithsonian finding aid points to an April 2015 capture of the 1995 website. Some elements may be missing or broken.</p></li>'));
  assert.doesNotMatch(html, /<(?:audio|embed|img|iframe|link|object|script|source|video)\b|\b(?:download|src|target)=/i);
  const escaped = renderMuseumExhibit({...exhibit, description: '<example> & "quotes"'});
  assert.ok(escaped.includes('&lt;example&gt; &amp; &quot;quotes&quot;'));
});

test('Museum: reject mismatched identity and labels, unsafe URLs, and missing provenance', () => {
  const exhibit = OCEAN_PLANET_EXHIBIT;
  const withFirst = patch => [{...exhibit.sources[0], ...patch}, exhibit.sources[1]];
  for (const invalid of [
    {id: 'ocean-planet-1994'}, {id: ['ocean-planet-1995']}, {year: '1995'}, {availability: 'playable'},
    {archiveNote: ''}, {credits: ' '}, {tags: []}, {sources: []},
    {sources: withFirst({kind: 'archive-record'})}, {sources: withFirst({label: ' '})},
    {sources: withFirst({url: exhibit.sources[1].url})},
    {sources: withFirst({url: 'javascript:alert(1)'})},
    {sources: withFirst({url: 'https://someone:password@example.invalid/'})},
  ]) assert.throws(() => renderMuseumExhibit({...exhibit, ...invalid}), TypeError);
});

test('Museum: Micro House is an immutable source-only exhibit, not a runnable CD', () => {
  const e = MICRO_HOUSE_EXHIBIT;
  assert.equal(validateMuseumExhibit(e), e);
  assert.equal(e.category, 'Knowledge & Discovery');
  assert.equal(e.id, 'micro-house-technical-library-1994');
  assert.equal(e.availability, 'records-only');
  assert.ok(Object.isFrozen(e) && Object.isFrozen(e.tags) && Object.isFrozen(e.sources) && e.sources.every(Object.isFrozen));
  const html = renderMuseumExhibit(e);
  assert.equal(html, renderMuseumExhibit(structuredClone(e)));
  assert.deepEqual([...html.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map(match => match.slice(1)), e.sources.map(({url,label})=>[url,label]));
  assert.ok(html.includes(e.archiveNote));
  assert.doesNotMatch(html, /<(?:audio|embed|img|iframe|link|object|script|source|video)\b|\b(?:download|src|target)=/i);
  for (const invalid of [
    {availability:'playable'}, {sources: [...e.sources].reverse()}, {sources: OCEAN_PLANET_EXHIBIT.sources},
    {sources:[{...e.sources[0],url:'javascript:alert(1)'},e.sources[1]]},
    {sources:[{...e.sources[0],url:e.sources[1].url},e.sources[1]]},
    {archiveNote:''}, {id:'micro-house-technical-library-1995'},
  ]) assert.throws(()=>renderMuseumExhibit({...e,...invalid}), TypeError);
  assert.throws(()=>renderMuseumExhibit({...OCEAN_PLANET_EXHIBIT,sources:e.sources}),TypeError);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTER_PERSONAS, characterPersona } from '../mascot.js';

test('every shipped companion has a distinct authored speech profile', () => {
  const ids = Object.keys(CHARACTER_PERSONAS);
  assert.equal(ids.length, 10);
  assert.equal(new Set(ids.map(id => CHARACTER_PERSONAS[id].greeting)).size, 10);
  assert.equal(new Set(ids.map(id => CHARACTER_PERSONAS[id].rate)).size > 1, true);
  assert.equal(new Set(ids.map(id => CHARACTER_PERSONAS[id].pitch)).size > 1, true);
  for (const persona of Object.values(CHARACTER_PERSONAS)) {
    assert.ok(persona.rate >= 0.75 && persona.rate <= 1.25);
    assert.ok(persona.pitch >= 0.75 && persona.pitch <= 1.3);
    assert.ok(persona.voiceHints.length > 0);
  }
});

test('unknown character ids safely fall back to Clippy', () => {
  assert.deepEqual(characterPersona('not-a-character'), CHARACTER_PERSONAS.clippy);
  assert.deepEqual(characterPersona(undefined), CHARACTER_PERSONAS.clippy);
});

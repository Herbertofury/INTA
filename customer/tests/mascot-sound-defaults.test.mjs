import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSettings} from '../domain.mjs';
import {normalizeCompanionSettings} from '../mascot.js';

test('character sounds default on, preserve mute, and remain separate from spoken hints and game audio',()=>{
  assert.equal(normalizeSettings({}).characterSounds,true);
  assert.equal(normalizeSettings({characterSounds:false}).characterSounds,false);
  assert.equal(normalizeSettings({}).voice,false);
  assert.equal(normalizeSettings({}).sound,false);
  assert.equal(normalizeCompanionSettings().sounds,true);
  assert.equal(normalizeCompanionSettings({sounds:false}).sounds,false);
});

"use strict";
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const {test} = require("node:test");
const {runInNewContext} = require("node:vm");

test("Disabling training feedback cancels a preview before its scheduled end", async () => {
  const controls = new Map();
  const voices = [];
  let clock = 0;
  const noop = () => {};
  const control = (selector) => {
    if (!controls.has(selector)) {
      controls.set(selector, {addEventListener(type, listener) { this[type] = listener; }});
    }
    return controls.get(selector);
  };
  const document = {
    hidden: false,
    addEventListener: noop,
    createElement: () => ({querySelector: control}),
  };
  class AudioContext {
    get currentTime() { return clock; }
    get state() { return "running"; }
    createGain() {
      return {connect: noop, disconnect: noop, gain: {
        setValueAtTime: noop, exponentialRampToValueAtTime: noop,
      }};
    }
    createOscillator() {
      const voice = {
        frequency: {setValueAtTime: noop}, connect: noop, disconnect: noop,
        start(at) { this.begins = at; },
        stop(at = clock) { this.ends = at; },
      };
      voices.push(voice);
      return voice;
    }
  }
  const runtime = {document, AudioContext};
  const sourceFile = join(__dirname, "..", "portal", "training-audio.js");
  runInNewContext(readFileSync(sourceFile, "utf8"), runtime, {filename: sourceFile});
  runtime.INTATrainingAudio.mount({ownerDocument: document, prepend: noop});

  const enable = control('input[type=checkbox]');
  const preview = control('button');
  enable.checked = true;
  enable.change();
  // Native user activation is separately tested by the browser harness.
  await preview.click({isTrusted: true});
  assert.ok(voices.length > 0);
  clock = Math.min(...voices.map((voice) => voice.begins));
  const live = () => voices.filter(({begins, ends}) => begins <= clock && clock < ends);
  assert.ok(live().length > 0, "preview is playing before opt-out");
  assert.ok(voices.every(({ends}) => ends > clock), "no voice has reached its scheduled end");

  enable.checked = false;
  enable.change();
  assert.ok(preview.disabled);
  assert.ok(voices.every(({ends}) => ends <= clock), "opt-out ends active and pending preview voices immediately");
});

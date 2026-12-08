import test from 'node:test';
import assert from 'node:assert/strict';
import {createPCFaultExperiment} from '../pc-faults.mjs';

test('no-power, no-POST and missing boot media fail at different stages and recover on restart', () => {
  for (const [part, stage] of [
    ['powerSupply', 'no-power'],
    ['memory', 'no-post'],
    ['bootStorage', 'no-boot-device'],
  ]) {
    const experiment = createPCFaultExperiment();
    assert.equal(experiment.getState().stage, 'off');
    experiment.dispatch('disconnect', part);
    experiment.dispatch('start');
    assert.equal(experiment.getState().stage, stage, part);
    experiment.dispatch('repair', part);
    assert.equal(experiment.getState().stage, stage, 'Repair does not restart the system');
    experiment.dispatch('start');
    assert.equal(experiment.getState().stage, 'running', part);
  }
});

test('power and POST checks take precedence over boot media failure', () => {
  const experiment = createPCFaultExperiment();
  experiment.dispatch('disconnect', 'bootStorage');
  experiment.dispatch('disconnect', 'memory');
  experiment.dispatch('disconnect', 'powerSupply');
  experiment.dispatch('start');
  assert.equal(experiment.getState().stage, 'no-power');
  experiment.dispatch('repair', 'powerSupply');
  experiment.dispatch('start');
  assert.equal(experiment.getState().stage, 'no-post');
  experiment.dispatch('repair', 'memory');
  experiment.dispatch('start');
  assert.equal(experiment.getState().stage, 'no-boot-device');
  experiment.dispatch('repair', 'bootStorage');
  experiment.dispatch('start');
  assert.equal(experiment.getState().stage, 'running');
});

test('interrupting a running simulation differs from starting it with a missing part', () => {
  for (const [part, interrupted, failedStart] of [
    ['powerSupply', 'no-power', 'no-power'],
    ['memory', 'memory-interrupted', 'no-post'],
    ['bootStorage', 'storage-interrupted', 'no-boot-device'],
  ]) {
    const experiment = createPCFaultExperiment();
    experiment.dispatch('start');
    experiment.dispatch('disconnect', part);
    assert.equal(experiment.getState().stage, interrupted);
    experiment.dispatch('start');
    assert.equal(experiment.getState().stage, failedStart);
    experiment.dispatch('repair', part);
    experiment.dispatch('start');
    assert.equal(experiment.getState().stage, 'running');
  }
});

test('cooling faults heat, throttle and shut down over explicit steps, then allow recovery', () => {
  const experiment = createPCFaultExperiment();
  experiment.dispatch('disconnect', 'cooler');
  assert.equal(experiment.dispatch('thermal-step'), false, 'A powered-off system does not heat up');
  experiment.dispatch('start');
  experiment.dispatch('thermal-step');
  assert.equal(experiment.getState().heat, 1);
  assert.equal(experiment.getState().throttled, false);
  experiment.dispatch('thermal-step');
  assert.equal(experiment.getState().throttled, true);
  experiment.dispatch('thermal-step');
  assert.equal(experiment.getState().stage, 'thermal-shutdown');
  assert.equal(experiment.dispatch('start'), false, 'A restart cannot bypass the thermal limit');
  experiment.dispatch('repair', 'cooler');
  experiment.dispatch('thermal-step');
  experiment.dispatch('start');
  assert.equal(experiment.getState().stage, 'running');
  assert.equal(experiment.getState().throttled, true);
  experiment.dispatch('thermal-step');
  assert.equal(experiment.getState().throttled, false);
  experiment.dispatch('thermal-step');
  assert.equal(experiment.getState().heat, 0);
});

test('undo restores the previous connection, power and heat state, including after reset', () => {
  const experiment = createPCFaultExperiment();
  experiment.dispatch('start');
  experiment.dispatch('disconnect', 'cooler');
  experiment.dispatch('thermal-step');
  experiment.dispatch('power-off');
  experiment.dispatch('reset');
  assert.deepEqual(experiment.getState(), {
    stage: 'off', heat: 0, disconnected: [], throttled: false, canUndo: true,
  });
  experiment.dispatch('undo');
  assert.deepEqual(experiment.getState(), {
    stage: 'off', heat: 1, disconnected: ['cooler'], throttled: false, canUndo: false,
  });
  experiment.dispatch('start');
  experiment.dispatch('repair', 'cooler');
  experiment.dispatch('undo');
  assert.deepEqual(experiment.getState(), {
    stage: 'running', heat: 1, disconnected: ['cooler'], throttled: false, canUndo: false,
  });
  assert.equal(experiment.dispatch('undo'), false);
});

test('missing parts belong to the selected build snapshot, while changes belong only to the experiment', () => {
  const missing = ['bootStorage'];
  const experiment = createPCFaultExperiment({missing});
  const independent = createPCFaultExperiment();
  missing.length = 0;
  assert.equal(experiment.dispatch('repair', 'bootStorage'), false);
  experiment.dispatch('start');
  assert.equal(experiment.getState().stage, 'no-boot-device');
  experiment.dispatch('disconnect', 'memory');
  experiment.getState().disconnected.length = 0;
  assert.deepEqual(experiment.getState().disconnected, ['memory']);
  experiment.dispatch('reset');
  experiment.dispatch('start');
  assert.equal(experiment.getState().stage, 'no-boot-device');
  independent.dispatch('start');
  assert.equal(independent.getState().stage, 'running');
});

test('an incomplete board or processor cannot pass POST in the modeled machine', () => {
  for (const missing of ['motherboard', 'cpu']) {
    const experiment = createPCFaultExperiment({missing: [missing]});
    experiment.dispatch('start');
    assert.equal(experiment.getState().stage, 'incomplete-board');
    assert.equal(experiment.dispatch('repair', missing), false);
  }
});

test('invalid or repeated operations do not replace the last meaningful undo step', () => {
  const experiment = createPCFaultExperiment();
  assert.equal(experiment.dispatch('reset'), false);
  assert.equal(experiment.dispatch('disconnect', '__proto__'), false);
  assert.equal(experiment.dispatch('disconnect', 'memory'), true);
  assert.equal(experiment.dispatch('disconnect', 'memory'), false);
  assert.equal(experiment.dispatch('repair', 'cooler'), false);
  assert.equal(experiment.dispatch('install', 'powerSupply'), false);
  assert.equal(experiment.dispatch('undo'), true);
  assert.deepEqual(experiment.getState().disconnected, []);
});

test('removing the only memory module prevents POST while a second installed module permits boot', () => {
  for (const modules of [1, 2]) {
    const experiment = createPCFaultExperiment({modules});
    experiment.dispatch('disconnect', 'dimm');
    experiment.dispatch('start');
    assert.equal(experiment.getState().stage, modules === 1 ? 'no-post' : 'running');
  }
});

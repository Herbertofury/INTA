import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHerbieTrust, herbieTorque, readTorqueCurves} from '../../scripts/herbie-trust.mjs';
import {createHerbieExcitement} from '../../scripts/herbie-excitement.mjs';
import {odometerAngles,speedometerAngle} from '../../scripts/herbie-odometer.mjs';

test('Herbie interpolates the three source torque curves across the original trust limits', () => {
  const curves = [[80, 110], [15, 20], [6, 8]];
  assert.equal(herbieTorque(curves, 2, 0), 60);
  assert.equal(herbieTorque(curves, 2, 250), 85);
  assert.equal(herbieTorque(curves, 2, 500), 110);
  assert.equal(herbieTorque(curves, 2, -75), 42);
  assert.equal(herbieTorque(curves, 2, -150), 24);
  assert.equal(herbieTorque(curves, 200, 900), 110);
  assert.throws(() => readTorqueCurves('2,3,4\n1,2,3\n0,1,2'), /unexpected format/u);
});

test('trust increases on the 400th qualifying frame and restarts after an obstructed drive', () => {
  const driving = {wheelSpeed:3, steeringInput:0.25, obstructed:false};
  const trust = createHerbieTrust(-10);
  for (let i = 0; i < 399; i++) assert.equal(trust.sample(driving), false);
  assert.equal(trust.sample({...driving, obstructed:true}), false);
  for (let i = 0; i < 399; i++) assert.equal(trust.sample(driving), false);
  assert.equal(trust.sample(driving), true);
  assert.equal(trust.value, -6);
});

test('the original excitement threshold enables short independent suspension pulses', () => {
  const excitement = createHerbieExcitement(() => 0.5);
  const parked = {powered:true,stationary:true,seated:true,doorOpen:false,following:false};
  assert.deepEqual(excitement.update(0.4,{...parked,trust:329}).pulse,[0,0]);
  assert.deepEqual(excitement.update(0.4,{...parked,trust:330}).pulse,[0.55,0.55]);
  assert.deepEqual(excitement.update(0.16,{...parked,trust:330}).pulse,[0,0]);
  assert.deepEqual(excitement.update(0.4,{...parked,trust:500,following:true}).pulse,[0,0]);
});

test('the Beetle odometer uses the original metric and imperial drum carry', () => {
  assert.deepEqual(odometerAngles(-10,false),[0,0,0,0,0]);
  assert.deepEqual(odometerAngles(9950,false),[358,34,0,0,0]);
  assert.deepEqual(odometerAngles(10000,false),[0,36,0,0,0]);
  assert.deepEqual(odometerAngles(1000,false),[36,0,0,0,0]);
  assert.deepEqual(odometerAngles(1609.34,true),[36,0,0,0,0]);
});

test('the Beetle speedometer uses the full calibrated sweep of each original gauge face', () => {
  assert.ok(Math.abs(speedometerAngle('bug_speedo_mph_90',0) + 135) < 0.01);
  assert.ok(Math.abs(speedometerAngle('bug_speedo_mph_90',20.11677)) < 0.01);
  assert.ok(Math.abs(speedometerAngle('bug_speedo_mph_90',70) - 135) < 0.01);
  assert.ok(Math.abs(speedometerAngle('bug_speedo_km_320',44.44444)) < 0.01);
});

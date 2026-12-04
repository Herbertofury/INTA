import test from 'node:test';
import assert from 'node:assert/strict';
import { arrival, checkpoints, circuitLength, garage, nearRoad, overlook, raceStep, routes, sampleGround, size, stops } from '../../scripts/free-roam-coast-layout.mjs';

test('Juniper Coast has a full-sized road loop and clear facility approaches', () => {
  const circuit = routes[0];
  assert.equal(size,192);
  assert.ok(circuitLength > 500);
  assert.deepEqual(circuit[0],circuit.at(-1));
  for (const {x,z} of stops) assert.equal(sampleGround(x,z).height,0);
  assert.ok(nearRoad(arrival.x,arrival.z).distance > arrival.radius);
  for (let x = 25; x <= arrival.x; x++) assert.equal(sampleGround(x,arrival.z).height,0);
  for (const x of [garage.x - 2.65,garage.x,garage.x + 2.65]) {
    for (const z of [garage.z - 2.9,garage.z,garage.z + 7.5]) assert.equal(sampleGround(x,z).height,0);
  }
  assert.ok(nearRoad(overlook.x,overlook.z - 4.65).mainDistance > 3.4);
});

test('a timed lap requires a westbound start and ordered checkpoints on the main circuit', () => {
  const ready = {phase:'ready'};
  const grid = [43,0,65];
  const start = [40,0,65];
  assert.equal(raceStep(ready,start,grid,0),ready);
  const trial = raceStep(ready,grid,start,0);
  assert.deepEqual(trial,{phase:'lap',start:0,gate:0});
  assert.equal(raceStep(trial,grid,start,1).gate,0);
  assert.deepEqual(raceStep(trial,start,[15,0,-21],2),{phase:'done',result:'Off course'});
  let prior = grid;
  let state = ready;
  let time = 0;
  for (const [x,z] of routes[0].slice(1)) {
    const next = [x,0,z];
    state = raceStep(state,prior,next,time += .07);
    prior = next;
  }
  assert.ok(checkpoints.length >= 14);
  assert.equal(state.phase,'done');
  assert.equal(state.result,'Lap complete');
  assert.ok(state.lap > 0);
});

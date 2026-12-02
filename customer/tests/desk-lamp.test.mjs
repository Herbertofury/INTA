import test from 'node:test';
import assert from 'node:assert/strict';
import {limitLampAngle,solveDeskLamp,lampStops} from '../interactive-desk-lamp.mjs';

test('swing-arm geometry keeps both metal links attached through every stop combination',()=>{
  for(const lower of [...lampStops.lower,0])for(const upper of [...lampStops.upper,0])for(const shade of [...lampStops.shade,0]){
    const pose=solveDeskLamp({lower,upper,shade});
    const {elbow,neck,floorX,lens,aim}=pose;
    assert.ok(Math.abs(Math.hypot(elbow.x-59,elbow.y-124)-Math.hypot(18,45))<1e-8);
    assert.ok(Math.abs(Math.hypot(neck.x-elbow.x,neck.y-elbow.y)-Math.hypot(53,35))<1e-8);
    assert.ok(lens.y<151 && aim.y>0);
    assert.ok(floorX>=-48 && floorX<=176);
  }
});

test('head tilt aims the lit spot without moving either arm',()=>{
  const left=solveDeskLamp({shade:25}),right=solveDeskLamp({shade:-45});
  assert.deepEqual(left.neck,right.neck);
  assert.deepEqual(left.elbow,right.elbow);
  assert.ok(left.floorX<right.floorX-80);
  assert.deepEqual(solveDeskLamp({}).elbow,{x:41,y:79});
  assert.equal(limitLampAngle('upper',99),24);
  assert.equal(limitLampAngle('lower',NaN),0);
});

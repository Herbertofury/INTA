import test from 'node:test';
import assert from 'node:assert/strict';
import {companionPosition,companionBubble,companionDestination} from '../companion-layout.mjs';
test('page companion reaches both sides while remaining within the viewport',()=>{
  const viewport={width:1280,height:800},actor={width:124,height:108};
  assert.deepEqual(companionPosition(-500,-500,viewport,actor),{x:8,y:8});
  assert.deepEqual(companionPosition(9999,9999,viewport,actor),{x:1148,y:648});
  assert.equal(companionPosition(650,350,viewport,actor).x,650);
});
test('speech and keyboard controls fit narrow and zoomed viewports',()=>{
  for(const width of [320,390,640,1280])for(const x of [8,100,900]){
    const viewport={width,height:600},actor={width:124,height:108};
    const position=companionPosition(x,400,viewport,actor),bubble=companionBubble(position,viewport,actor);
    assert.ok(bubble.left>=12);assert.ok(bubble.left+bubble.width<=width-11);assert.ok(bubble.top>=12);
  }
});
test('context destination avoids covering the help target when room exists',()=>{
  const point=companionDestination({left:100,right:500,top:100,bottom:300},{width:1000,height:700});
  assert.ok(point.x>500);assert.equal(point.y,192);
});

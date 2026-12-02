import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceGestureSide,shouldHoldSprite} from '../mascot.js';

test('screen directions select the matching original Agent artwork',()=>{
  assert.deepEqual(['Left','Right','Up','Down'].map(sourceGestureSide),['Right','Left','Up','Down']);
});

test('placeholder cells retain the prior sprite without changing source timing',()=>{
  assert.equal(shouldHoldSprite({images:[],duration:0},'GestureRight'),true);
  assert.equal(shouldHoldSprite({images:[],duration:100},'Greeting'),true);
  assert.equal(shouldHoldSprite({images:[],holdPrevious:true},'Wave'),true);
  assert.equal(shouldHoldSprite({images:[[0,0]],holdPrevious:true},'Wave'),false);
  assert.equal(shouldHoldSprite({images:[],holdPrevious:false},'Wave'),false);
  assert.equal(shouldHoldSprite({images:[]},'Show'),false);
  assert.equal(shouldHoldSprite({images:[]},'Hide'),false);
});

test('explicit ACS transitions win and legacy packs retain named returns', async()=>{
  const {companionReturnName}=await import('../mascot.js');
  const keys=new Map(['ReadReturn','LookLeftReturn','Other'].map(name=>[name.toLowerCase(),name]));
  const lookup=name=>keys.get(name.toLowerCase());
  assert.equal(companionReturnName('Read',{returnAnimation:'OTHER',transitionType:0},lookup),'Other');
  assert.equal(companionReturnName('Read',{transitionType:1},lookup),undefined);
  assert.equal(companionReturnName('Read',{transitionType:2},lookup),undefined);
  assert.equal(companionReturnName('LookLeft',{},lookup),'LookLeftReturn');
  assert.equal(companionReturnName('ReadReturn',{},lookup),undefined);
});

test('ACS exit mode and absent exit index keep types and normal branch fallback distinct',async()=>{
  const {companionExitMode,companionReturnName,nextFrameIndex}=await import('../mascot.js');
  const frame={exitBranch:0,branching:{branches:[{frameIndex:7,weight:100}]}};
  assert.equal(companionExitMode({transitionType:1,frames:[frame]}),true);
  assert.equal(companionExitMode({transitionType:2,frames:[frame]}),false);
  assert.equal(companionExitMode({frames:[frame]}),true);
  assert.equal(companionExitMode({frames:[{exitBranch:-1}]}),false);
  assert.equal(companionReturnName('Alert',{transitionType:1,returnAnimation:'Other'},name=>name),undefined);
  assert.equal(nextFrameIndex(frame,2,0,true),0);
  assert.equal(nextFrameIndex({...frame,exitBranch:-1},2,0,true),7);
  assert.equal(nextFrameIndex({...frame,exitBranch:-2},2,0,true),-2);
});

test('settled pose follows explicit source exits only, rejecting invalid and cyclic targets',async()=>{
  const {heldCompanionExitPath}=await import('../mascot.js');
  const frames=[{exitBranch:3},{exitBranch:0},{exitBranch:1},{}];
  assert.deepEqual(heldCompanionExitPath(frames,2),[1,0,3]);
  assert.deepEqual(heldCompanionExitPath(frames,3),[]);
  assert.deepEqual(heldCompanionExitPath(frames,-1),[]);
  assert.deepEqual(heldCompanionExitPath([{exitBranch:1},{exitBranch:0}],0),[1]);
  assert.deepEqual(heldCompanionExitPath([{exitBranch:4}],0),[]);
  const huge=Array.from({length:405},(_,index)=>({exitBranch:index+1}));
  assert.equal(heldCompanionExitPath(huge,0).length,400);
});

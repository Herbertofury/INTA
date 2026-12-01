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

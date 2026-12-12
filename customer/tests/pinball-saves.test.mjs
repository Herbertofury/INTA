import test from 'node:test';
import assert from 'node:assert/strict';
import {cabinetStorage} from '../pinball-saves.mjs';
import {saveDuel,readDuels,readMedals} from '../pinball-duel.mjs';

test('blocked browser storage keeps unlocks in this document only',()=>{
  const denied=()=>{throw new DOMException('denied','SecurityError');};
  const game=cabinetStorage(denied);
  assert.equal(game.getItem('fleet'),null);assert.ok(game.temporary);
  saveDuel(game,{late:false,duel:{result:{won:true,ms:4113,finish:'Wingbreaker'}}});
  assert.equal(readDuels(game)[0].ms,4113);assert.equal(readMedals(game),1);
  assert.equal(readMedals(cabinetStorage(denied)),0);
});

test('if quota is exhausted, newer local checkpoints mask stale data until a successful write',()=>{
  let full=true;
  const data=new Map([['fleet','A'],['foil','1']]);
  function change(fn){
    if(full)throw new DOMException('full','QuotaExceededError');
    fn();
  }
  const game=cabinetStorage(()=>({getItem:k=>data.get(k)??null,
    setItem:(k,v)=>change(()=>data.set(k,v)),removeItem:k=>change(()=>data.delete(k))}));
  assert.equal(game.getItem('fleet'),'A');assert.ok(!game.temporary);
  game.setItem('fleet','B');
  assert.equal(game.getItem('fleet'),'B');assert.equal(data.get('fleet'),'A');
  assert.equal(game.getItem('foil'),'1');assert.ok(game.temporary);
  game.removeItem('fleet');assert.equal(game.getItem('fleet'),null);
  full=false;
  game.setItem('fleet','C');assert.equal(data.get('fleet'),'C');assert.ok(!game.temporary);
  data.set('fleet','D');assert.equal(game.getItem('fleet'),'D');
  game.removeItem('fleet');assert.equal(game.getItem('fleet'),null);assert.equal(data.get('foil'),'1');
});

import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';

// Browser modules remain independently importable without window/document.
const source=await readFile(new URL('../discover.js',import.meta.url),'utf8');
const {createNetworkState,inspectNetworkNode,chooseNetworkAction,NETWORK_CASES,assessMessage,normalizeDiscoveryProgress,mountDiscovery}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));

test('a correct guess cannot bypass observing the relevant network evidence',()=>{
  for(const [caseId,choice] of [['one-device','wifi'],['loose-cable','cable'],['provider-outage','status']]){
    const initial=createNetworkState(caseId),result=chooseNetworkAction(initial,choice);
    assert.equal(result.status,'exploring');
    assert.equal(result.choice,null);
    assert.match(result.feedback,/Gather the clues first/);
    assert.equal(initial.feedback,'','state transitions must not mutate the previous observation');
  }
});

test('collecting clues is repeatable, preserves evidence and rejects nonexistent nodes',()=>{
  const initial=createNetworkState('one-device');
  const first=inspectNetworkNode(initial,'device');
  const second=inspectNetworkNode(inspectNetworkNode(first,'router'),'device');
  assert.deepEqual(initial.inspected,[]);
  assert.deepEqual(second.inspected,['device','router']);
  assert.equal(second.lastNode,'device');
  assert.match(second.feedback,/Wi-Fi switch is off/);
  assert.equal(inspectNetworkNode(second,'__proto__'),second);
  assert.equal(inspectNetworkNode(second,'nonexistent-device'),second);
});

test('one working device keeps a mistaken provider diagnosis recoverable',()=>{
  let state=createNetworkState('one-device');
  state=inspectNetworkNode(inspectNetworkNode(state,'device'),'router');
  state=chooseNetworkAction(state,'provider');
  assert.equal(state.status,'retry');
  assert.deepEqual(state.inspected,['device','router']);
  assert.match(state.feedback,/Another device/);
  state=chooseNetworkAction(state,'wifi');
  assert.equal(state.status,'solved');
  assert.match(state.feedback,/known home network/);
});

test('the loose cable case can be solved without inventing a password or resetting equipment',()=>{
  let state=createNetworkState('loose-cable');
  for(const node of ['router','device'])state=inspectNetworkNode(state,node);
  assert.equal(chooseNetworkAction(state,'password').status,'retry');
  assert.equal(chooseNetworkAction(state,'reset').status,'retry');
  state=chooseNetworkAction(state,'cable');
  assert.equal(state.status,'solved');
  assert.match(state.feedback,/Wi-Fi connects a device to a router/);
  assert.equal(chooseNetworkAction(state,'reset'),state,'a resolved case cannot become failed from a repeated stale input');
});

test('provider case requires the external service clue before accepting an outage conclusion',()=>{
  let state=createNetworkState('provider-outage');
  state=inspectNetworkNode(inspectNetworkNode(state,'device'),'router');
  assert.notEqual(chooseNetworkAction(state,'status').status,'solved');
  state=inspectNetworkNode(state,'internet');
  assert.equal(chooseNetworkAction(state,'replace').status,'retry');
  assert.equal(chooseNetworkAction(state,'reset').status,'retry');
  assert.equal(chooseNetworkAction(state,'status').status,'solved');
});

test('each case remains solvable regardless of clue collection order',()=>{
  for(const item of NETWORK_CASES){
    const answer=item.choices.find(choice=>choice.correct).id;
    for(const nodes of [['device','router','internet'],['internet','router','device'],['router','device','internet']]){
      let state=createNetworkState(item.id);
      for(const node of nodes)state=inspectNetworkNode(state,node);
      for(const choice of item.choices.filter(choice=>!choice.correct))state=chooseNetworkAction(state,choice.id);
      assert.equal(chooseNetworkAction(state,answer).status,'solved');
    }
  }
});

test('invalid case IDs and unknown answers cannot create a completed exercise',()=>{
  const state=createNetworkState('injected');
  assert.equal(state.caseId,'one-device');
  assert.equal(chooseNetworkAction(state,'<script>'),state);
  assert.equal(assessMessage('injected','verify'),null);
  assert.equal(assessMessage('parcel','toString'),null);
});

test('message exercises reject sending secrets and favor independent verification',()=>{
  assert.equal(assessMessage('parcel','pay').correct,false);
  assert.equal(assessMessage('parcel','reply').correct,false);
  assert.equal(assessMessage('parcel','verify').correct,true);
  assert.equal(assessMessage('account','password').correct,false);
  assert.equal(assessMessage('account','code').correct,false);
  assert.equal(assessMessage('account','app').correct,true);
});

test('a plausible library reminder is neither authenticated by its tone nor automatically declared a scam',()=>{
  assert.equal(assessMessage('library','certain').correct,false);
  assert.equal(assessMessage('library','all').correct,false);
  const answer=assessMessage('library','check');
  assert.equal(answer.correct,true);
  assert.match(answer.explanation,/appearance alone is not proof/);
});

test('persisted progress accepts only explicit completion flags and never retains personal fields',()=>{
  assert.deepEqual(normalizeDiscoveryProgress({computer:true,network:1,messages:'true',email:'private@example.com',answers:['secret']}),{computer:true,network:false,messages:false});
  for(const value of [null,undefined,[],42,'bad'])assert.deepEqual(normalizeDiscoveryProgress(value),{computer:false,network:false,messages:false});
  const snapshot={computer:true,network:false,messages:true},copy=normalizeDiscoveryProgress(snapshot);
  copy.computer=false;assert.equal(snapshot.computer,true);
  assert.deepEqual(Object.keys(copy),['computer','network','messages']);
});

test('module import is browser-independent and mount rejects a missing host',()=>{
  assert.throws(()=>mountDiscovery(null),/container element/);
});

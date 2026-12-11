import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('iPhone connector alerts get dry-first instructions and Apple’s specific source',()=>{
  for(const issue of ['My iPhone says Liquid Detected','Liquid Detected in USB-C Connector on my iPhone','My iPhone says Charging Not Available because moisture is in the charging port']){
    const g=buildHelpGuide(issue);
    assert.equal(g.steps[0].id,'iphone-liquid-unplug',issue);
    assert.equal(g.firstActions.length,3);
    assert.match(g.steps[0].instructions.join(' '),/unplug.*both ends/i);
    assert.match(g.steps[0].instructions.join(' '),/do not override/i);
    assert.match(g.steps[1].instructions.join(' '),/30 minutes/i);
    assert.match(g.steps[1].instructions.join(' '),/24 hours/i);
    assert.match(g.steps[1].instructions.join(' '),/no rice/i);
    assert.ok(g.sources.some(({url})=>url==='https://support.apple.com/en-us/102643'));
  }
});

test('actual damage, unrelated charging faults and ambiguous devices are not downgraded to the alert',()=>{
  for(const issue of ['My iPhone was submerged and now says Liquid Detected','I spilled water on my iPhone and it shows Liquid Detected','My iPhone battery is swelling and says Liquid Detected','My iPhone sparked and says Liquid Detected']){
    assert.equal(buildHelpGuide(issue).steps[0].id,'power-damage',issue);
  }
  for(const issue of ['My iPad says Liquid Detected','My Android phone says liquid detected in USB-C','A fake pop-up on my iPhone says Liquid Detected','My iPhone says Charging Not Available when the battery is cold','My iPhone won’t charge','Liquid detected in the laptop battery']){
    assert.ok(!buildHelpGuide(issue).steps[0].id.startsWith('iphone-liquid'),issue);
  }
});

test('drafts do not carry resolved outcomes between a connector alert and physical damage',()=>{
  const alert='My iPhone says Liquid Detected',damage='My iPhone says Liquid Detected after I spilled water on it';
  const initial=recordHelpOutcome(createHelpState(alert),'solved');
  assert.equal(helpDraftRequest(initial,alert+' when I plug in the cable').resolved,true);
  for(const [state,issue] of [[initial,damage],[recordHelpOutcome(createHelpState(damage),'solved'),alert]]){
    for(const intent of ['message','schedule']){
      const request=helpDraftRequest(state,issue,intent);
      assert.equal(request.resolved,false);
      assert.deepEqual(request.attemptedSteps,[]);
    }
    const updated=updateHelpState(state,{issue});
    assert.deepEqual(updated.outcomes,{});
    assert.notEqual(updated.guide.key,state.guide.key);
  }
});

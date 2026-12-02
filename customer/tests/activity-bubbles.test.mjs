import test from 'node:test';
import assert from 'node:assert/strict';
import {describeActivity,mountActivityBubbles} from '../activity-bubbles.mjs';

function element(){return {children:[],dataset:{},setAttribute(){},append(...children){for(const child of children){child.parent=this;this.children.push(child);}},remove(){this.parent.children=this.parent.children.filter(x=>x!==this);}};}
test('bubble toggle suppresses overlays without discarding the private event list',()=>{
  const host=element();host.ownerDocument={createElement:element};
  const tracker=mountActivityBubbles(host);
  try{
    assert.equal(tracker.show({kind:'request-saved',text:'private'}),false);
    for(const kind of ['account-created','request-saved','feedback-saved','fix-reported'])assert.equal(tracker.show(kind),true);
    assert.equal(host.children.length,3);
    tracker.setEnabled(false);
    assert.equal(host.children.length,0);
    tracker.show('feedback-draft');
    assert.equal(host.children.length,0);
    assert.equal(tracker.list()[0].kind,'feedback-draft');
    assert.equal(tracker.list().length,5);
  } finally{tracker.clear();}
});
test('activity wording separates saving, sending, and a reported repair',()=>{
  assert.match(describeActivity('feedback-saved').message,/Saved privately/);
  assert.match(describeActivity('feedback-draft').message,/Send it from your email app/);
  assert.match(describeActivity('fix-reported').title,/You marked this fixed/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {describeActivity,createActivityHistory} from '../activity-bubbles.mjs';
import {chooseScatterPath,sharedActivityModel} from '../shared-activity.mjs';

test('private confirmations accept only known messages, keep 12, and never share form content',()=>{
  const history=createActivityHistory();
  assert.equal(history.show({kind:'request-saved',text:'private'}),false);
  for(let i=0;i<20;i++)assert.equal(history.show('request-saved'),true);
  assert.equal(history.list().length,12);
  history.list()[0].title='unsafe';
  assert.equal(history.list()[0].title,'Request saved');
  history.clear();assert.equal(history.list().length,0);
});
test('activity wording separates saving, sending, and a reported repair',()=>{
  assert.match(describeActivity('feedback-saved').message,/Saved privately/);
  assert.match(describeActivity('feedback-draft').message,/Send it from your email app/);
  assert.match(describeActivity('fix-reported').title,/You marked this fixed/);
  const projected=sharedActivityModel({kind:'fixed',topic:'printer',name:'Alice',text:'private',url:'https://bad.example'});
  assert.equal(projected.title,'A printer issue was reported fixed');
  for(const field of ['name','text','url'])assert.equal(Object.hasOwn(projected,field),false);
  assert.equal(sharedActivityModel({kind:'fixed',topic:'__proto__'}),null);
  assert.equal(sharedActivityModel({kind:'wrong',topic:'printer'}),null);
});
test('scatter spans distinct paths, sizes down on phones and gives each bubble a slow rise',()=>{
  for(const [w,h,diameter] of [[320,680,44],[390,844,44],[1440,900,68]]){
    const paths=[0,1,2,3].map(slot=>chooseScatterPath(w,h,slot,()=>.5));
    assert.equal(new Set(paths.map(x=>x.center)).size,4);
    for(const p of paths){assert.equal(p.diameter,diameter);assert.ok(p.center>=96&&p.center<=w-96);assert.ok(p.duration>=8700&&p.duration<=10800);assert.ok(p.travel>=h*.38&&p.travel<=h*.67);}
    assert.notDeepEqual(chooseScatterPath(w,h,1,()=>.1),chooseScatterPath(w,h,1,()=>.9));
  }
});

test('shared bubbles retain a randomized lane while avoiding interactive controls', async()=>{
  const {chooseClearScatterPath,scatterFrames}=await import('../shared-activity.mjs');
  const control={left:32,right:194,top:260,bottom:490};
  const path=chooseClearScatterPath(420,680,0,[control],()=>.5);
  assert.ok(path);
  for(const {x,y} of scatterFrames(path,420)){
    const center=path.center+x, top=680+y-30, bottom=680+y+30;
    assert.ok(center-30>=control.right||center+30<=control.left||top>=control.bottom||bottom<=control.top);
  }
  assert.equal(chooseClearScatterPath(420,680,0,[{left:0,right:420,top:0,bottom:680}],()=>.5),null);
});

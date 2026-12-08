import test from 'node:test';
import assert from 'node:assert/strict';
import {companionViewport,companionPosition,companionBubble,companionDestination,companionCue,safeOverlayOffset,companionApproach,clearCompanionSweep} from '../companion-layout.mjs';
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

const intersects=(a,b)=>a.left<b.right&&a.left+a.width>b.left&&a.top<b.bottom&&a.top+a.height>b.top;
test('bubble stays clear of its own character even when website controls fill the screen',()=>{
  for(const width of [390,768,1348,1440,1920])for(const height of [300,600,936]){
    const viewport={width,height},actor={width:150,height:113};
    for(const desired of [{x:width-155,y:height-190},{x:12,y:12},{x:width/2,y:height/2}]){
      const position=companionPosition(desired.x,desired.y,viewport,actor);
      const bubble=companionBubble(position,viewport,actor,{width:330,height:250},[{left:0,top:0,right:width,bottom:height,weight:6}]);
      assert.ok(!intersects(bubble,{left:position.x,top:position.y,right:position.x+actor.width,bottom:position.y+actor.height}),JSON.stringify({viewport,position,bubble}));
      assert.ok(bubble.left>=12&&bubble.top>=12);
      assert.ok(bubble.left+bubble.width<=width-12);
      assert.ok(bubble.top+bubble.height<=height-12);
    }
  }
});
test('mobile keyboard and pinch zoom use the visible viewport origin',()=>{
  const viewport={left:90,top:280,width:390,height:290},actor={width:128,height:96};
  const position=companionPosition(9999,9999,viewport,actor),bubble=companionBubble(position,viewport,actor,{width:330,height:420});
  assert.deepEqual(position,{x:344,y:430});
  assert.ok(bubble.left>=102&&bubble.top>=292);
  assert.ok(bubble.left+bubble.width<=468&&bubble.top+bubble.height<=558);
  assert.ok(!intersects(bubble,{left:position.x,top:position.y,right:position.x+128,bottom:position.y+96}));
});
test('a long message scrolls in the available region instead of covering the actor',()=>{
  const viewport={width:390,height:280},actor={width:128,height:96},position=companionPosition(250,190,viewport,actor);
  const bubble=companionBubble(position,viewport,actor,{width:330,height:900});
  assert.ok(bubble.maxHeight<=viewport.height-24);
  assert.ok(bubble.top+bubble.height<=viewport.height-12);
  assert.ok(!intersects(bubble,{left:position.x,top:position.y,right:position.x+128,bottom:position.y+96}));
});
test('scrollbar exclusion and malformed viewport hints cannot push the character beyond the edge',()=>{
  const viewport=companionViewport({width:1348,height:936,left:0,top:0});
  const position=companionPosition(1363-155,936-190,viewport,{width:150,height:113});
  assert.equal(position.x+150,1340);
  assert.deepEqual(companionViewport({width:Infinity,height:-20,left:NaN,top:Infinity}),{left:0,top:0,width:0,height:0,right:0,bottom:0});
});

test('the cue touches the actual edge facing the mascot for every placement',()=>{
  const actor={left:120,top:120,width:40,height:60};
  const result=[
    companionCue('above',actor,{left:90,right:190,top:30,bottom:100}),
    companionCue('below',actor,{left:90,right:190,top:210,bottom:290}),
    companionCue('left',actor,{left:12,right:100,top:70,bottom:200}),
    companionCue('right',actor,{left:175,right:275,top:75,bottom:200}),
  ];
  assert.deepEqual(result,[{direction:'Up',left:140,top:100},{direction:'Down',left:140,top:210},{direction:'Left',left:100,top:150},{direction:'Right',left:175,top:150}]);
  assert.equal(companionCue('fallback',actor,{}),null);
});

test('actionable clearances skip multiple overlapping obstacles and preserve both actor and More',()=>{
  const viewport={left:0,top:0,right:320,bottom:430};
  const inputs=[{left:214,top:270,right:320,bottom:400},{left:150,top:246,right:260,bottom:285}];
  const zones=[{left:214,top:279,right:306,bottom:360},{left:233,top:362,right:288,bottom:393}];
  const result=safeOverlayOffset(zones,inputs,viewport);
  assert.ok(result);
  for(const z of zones)for(const i of inputs)
    assert.ok(z.left+result.x>=i.right+12||z.right+result.x<=i.left-12||z.top+result.y>=i.bottom+12||z.bottom+result.y<=i.top-12);
});
test('placement stays fixed if clear and explicitly yields when every slot is blocked',()=>{
  const viewport={left:20,top:45,right:410,bottom:395};
  const zone={left:220,top:180,right:340,bottom:280};
  assert.deepEqual(safeOverlayOffset([zone],[],viewport),{x:0,y:0});
  assert.equal(safeOverlayOffset([zone],[viewport],viewport),null);
  assert.equal(safeOverlayOffset([{...zone,right:700}],[],viewport),null);
});

test('a nearby mascot only yields when motion leads through it toward a control',()=>{
  const mascot={left:50,top:20,right:110,bottom:100};
  const button={left:118,top:55,right:145,bottom:80};
  const from={x:12,y:60,t:20},current={x:30,y:60,t:38};
  const move=companionApproach(from,current,[button],[mascot]);
  assert.equal(move?.target,button);
  assert.ok(move.left<mascot.left&&move.right>button.left);
  assert.equal(companionApproach(from,current,[{...button,top:90,bottom:114}],[mascot]),null);
  assert.equal(companionApproach(from,{...current,t:190},[button],[mascot]),null);
  assert.equal(companionApproach(current,{x:60,y:61,t:60},[button],[mascot]),null);
  assert.equal(companionApproach(from,current,[{...button,left:35,right:48}],[mascot]),null);
});

test('Stay put never repositions an overlapping actor',()=>{
  const viewport={left:0,top:0,right:400,bottom:400};
  const actor={left:220,top:180,right:340,bottom:280};
  assert.deepEqual(safeOverlayOffset([actor],[],viewport,{fixed:true}),{x:0,y:0});
  const control={left:230,top:200,right:260,bottom:228};
  assert.equal(safeOverlayOffset([actor],[control],viewport,{fixed:true}),null);
  assert.ok(safeOverlayOffset([actor],[control],viewport));
});


test('a Smart return refuses a control or text anywhere along the swept path',()=>{
  const from={x:20,y:150},to={x:130,y:150},size={width:45,height:40};
  const blocked={left:82,right:94,top:170,bottom:176};
  assert.equal(clearCompanionSweep(from,to,size,[blocked]),false);
  assert.equal(clearCompanionSweep(from,to,size,[{...blocked,top:220,bottom:232}]),true);
  assert.equal(clearCompanionSweep(from,to,size,[{...blocked,top:191,bottom:199}]),false);
});

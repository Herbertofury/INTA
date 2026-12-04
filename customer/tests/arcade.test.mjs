import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import {chooseSiegeUpgrade, createDailySiege, createEndlessSiege, createSiege} from '../pinball-siege.mjs';

const {createPinballState,launchPinball,stepPinball,nudgePinball,createFrameLoop,cardDestination}=await import('../arcade.js');

test('pinball requires a deliberate launch and rejects duplicate launches',()=>{
  const state=createPinballState();
  stepPinball(state,1/120,{});
  assert.equal(state.phase,'ready');assert.equal(state.ball.vy,0);
  assert.equal(launchPinball(state),true);assert.equal(launchPinball(state),false);
  assert.equal(state.phase,'playing');assert.ok(state.ball.vy<0);
});

test('physical launch exits shooter lane; two-minute fixed-step play is deterministic and finite',()=>{
  const first=createPinballState(),second=createPinballState();
  launchPinball(first);launchPinball(second);
  let enteredTable=false;
  for(let frame=0;frame<14400;frame++){
    const controls={left:frame%130<35,right:frame%151<40};
    for(const state of [first,second]){
      stepPinball(state,1/120,controls);
      assert.ok(Object.values(state.ball).every(Number.isFinite));
      assert.ok(Math.hypot(state.ball.vx,state.ball.vy)<=1450.0001);
      if(state.phase==='ready')launchPinball(state);
      state.events.length=0;
    }
    if(first.ball.x<400)enteredTable=true;
  }
  assert.ok(enteredTable);assert.deepEqual(first,second);assert.ok(first.score>0);
});

test('three unsaved drains end a game without a fourth ball',()=>{
  const state=createPinballState();
  for(let ball=1;ball<=3;ball++){
    state.phase='playing';state.saveUntil=0;
    state.ball={x:240,y:710,vx:0,vy:50};stepPinball(state,1/120);
    assert.equal(state.ballNumber,Math.min(3,ball+1));
    assert.equal(state.phase,ball===3?'over':'ready');
  }
  const final=structuredClone(state);stepPinball(state,1/120);assert.deepEqual(state,final);
});

test('ball save grants one relaunch per ball instead of an infinite save loop',()=>{
  const state=createPinballState();launchPinball(state);
  state.ball={x:240,y:710,vx:0,vy:50};stepPinball(state,1/120);
  assert.equal(state.ballNumber,1);assert.ok(state.events.some(e=>e.type==='save'));
  launchPinball(state);state.ball={x:240,y:710,vx:0,vy:50};stepPinball(state,1/120);
  assert.equal(state.ballNumber,2);assert.equal(state.ballSaveUsed,false);
});

test('three different rollover lanes earn one circuit multiplier and reset the lane lights',()=>{
  const state=createPinballState();state.phase='playing';
  for(const [x,y] of [[132,113],[231,102],[330,113]]){state.ball={x,y,vx:0,vy:0};stepPinball(state,1/120);}
  assert.equal(state.multiplier,2);assert.deepEqual(state.lights,[false,false,false]);
  assert.equal(state.score,1750);assert.ok(state.events.some(e=>e.type==='circuit'));
});

test('bumper collision produces points and a separating, finite impulse',()=>{
  const state=createPinballState();state.phase='playing';state.ball={x:164,y:190,vx:0,vy:120};
  stepPinball(state,1/120);assert.equal(state.score,100);assert.ok(state.ball.vy<0);
  assert.ok(Math.hypot(state.ball.x-164,state.ball.y-225)>=36.9);
});

test('nudge has a tilt consequence and tilt releases held flippers',()=>{
  const state=createPinballState();launchPinball(state);state.left=1;state.right=1;
  assert.equal(nudgePinball(state),true);assert.equal(nudgePinball(state),true);assert.equal(nudgePinball(state),false);
  assert.ok(state.tiltUntil>state.t);stepPinball(state,1/120,{left:true,right:true});
  assert.ok(state.left<1&&state.right<1);assert.ok(state.events.some(e=>e.type==='tilt'));
});

test('invalid or suspension-sized time steps cannot corrupt the simulation',()=>{
  const state=createPinballState(),before=structuredClone(state);
  for(const dt of [NaN,Infinity,-1,0,10])stepPinball(state,dt,{left:true});
  assert.deepEqual(state,before);
});

test('Signal Siege shoots and recoils along the visual aim direction',()=>{
  const state=createPinballState();
  state.siege=createSiege(18332);
  state.phase='playing';
  state.ball={x:232,y:475,vx:0,vy:0};
  stepPinball(state,1/120,{fire:true,aim:{x:232,y:180}});
  assert.equal(state.siege.shots,1);
  assert.ok(state.siege.bolts[0].vy<0);
  assert.ok(state.ball.vy>90);
  stepPinball(state,1/120,{fire:true,aim:{x:232,y:180}});
  assert.equal(state.siege.shots,1);
});

test('Daily Relay uses one seed throughout a UTC date and rotates at midnight',()=>{
  const start=Date.parse('2026-12-04T00:00:00Z');
  const first=createDailySiege(start);
  assert.equal(first.day,'2026-12-04');
  assert.deepEqual(first,createDailySiege(start+86399999));
  const next=createDailySiege(start+86400000);
  assert.equal(next.day,'2026-12-05');
  assert.notEqual(next.seed,first.seed);
});

test('the shooter lane prevents early fire without blocking the right side of the table',()=>{
  const playAt=(x,y)=>{
    const state=createPinballState();
    state.siege=createSiege();
    state.phase='playing';
    state.ball={x,y,vx:0,vy:0};
    stepPinball(state,1/120,{fire:true});
    return state.siege.shots;
  };
  assert.equal(playAt(437,445),0);
  assert.equal(playAt(408,345),1);
});

test('Signal Siege can complete a seeded five-wave run with four valid drafts',()=>{
  const state=createPinballState();
  state.siege=createSiege(18332);
  state.balls=5;
  let drafts=0;
  for(let frame=0;frame<18000&&state.phase!=='over';frame++){
    if(state.phase==='ready'){state.charge=.76;launchPinball(state);}
    if(state.siege.stage==='draft'){
      assert.equal(chooseSiegeUpgrade(state,'unavailable'),false);
      assert.equal(new Set(state.siege.choices).size,3);
      const preference=['capacitor','shield'].find(key=>state.siege.choices.includes(key));
      assert.equal(chooseSiegeUpgrade(state,preference??state.siege.choices[0]),true);
      drafts++;
    }
    const {x,y,vy}=state.ball;
    if(y>612&&vy>0&&frame%30===0&&state.nudgeTimes.filter(t=>state.t-t<2).length<2)nudgePinball(state,x<240?1:-1);
    stepPinball(state,1/120,{left:y<597&&x<265&&vy>0,right:y<597&&x>215&&vy>0,fire:true});
    assert.ok(Object.values(state.ball).every(Number.isFinite));
    state.events.length=0;
  }
  assert.equal(drafts,4);
  assert.equal(state.siege.stage,'victory');
  assert.ok(state.siege.kills>=30);
});

test('Endless Relay clears the fifth wave into another draft and scales later carriers',()=>{
  const state=createPinballState();
  state.siege=createEndlessSiege(18332);
  launchPinball(state);
  state.siege.wave=5;
  state.siege.spawned=14;
  stepPinball(state,1/120);
  assert.equal(state.siege.stage,'draft');
  assert.ok(chooseSiegeUpgrade(state,state.siege.choices[0]));
  assert.equal(state.siege.wave,6);
  state.siege.wave=10;
  state.siege.nextSpawn=0;
  stepPinball(state,1/120);
  const [carrier]=state.siege.enemies;
  assert.equal(carrier.type,'carrier');
  assert.ok(carrier.hp>45);
});

test('Endless Relay still offers a useful upgrade after all permanent upgrades cap',()=>{
  const state=createPinballState();
  state.siege=createEndlessSiege();
  launchPinball(state);
  Object.assign(state.siege,{wave:18,spawned:18,hull:30,upgrades:{split:1,capacitor:3,vent:3,vector:3,shield:3,impact:3}});
  stepPinball(state,1/120);
  assert.deepEqual(state.siege.choices,['repair']);
  assert.equal(chooseSiegeUpgrade(state,'repair'),true);
  assert.equal(state.siege.hull,65);
  assert.equal(state.siege.stage,'combat');
  assert.equal(state.siege.wave,19);
});

function frameHarness(){
  let serial=0;const pending=new Map(),all=new Map();
  return {pending,all,request(fn){const id=++serial;pending.set(id,fn);all.set(id,fn);return id;},cancel(id){pending.delete(id);},fire(now){const [id,fn]=pending.entries().next().value;pending.delete(id);fn(now);}};
}

test('animation lifecycle is dormant initially, single-scheduled while playing, and empty while paused',()=>{
  const frames=frameHarness(),seen=[],clock=createFrameLoop(t=>seen.push(t),frames);
  assert.equal(frames.pending.size,0);assert.equal(clock.running,false);
  clock.start();clock.start();assert.equal(frames.pending.size,1);
  frames.fire(16);assert.deepEqual(seen,[16]);assert.equal(frames.pending.size,1);
  clock.stop();assert.equal(frames.pending.size,0);assert.equal(clock.running,false);
  clock.start();assert.equal(frames.pending.size,1);frames.fire(32);assert.deepEqual(seen,[16,32]);
  clock.destroy();clock.start();assert.equal(frames.pending.size,0);
});

test('a stale canceled frame cannot wake a resumed or destroyed game',()=>{
  const frames=frameHarness(),seen=[],clock=createFrameLoop(t=>seen.push(t),frames);
  clock.start();const stale=frames.pending.values().next().value;
  clock.stop();clock.start();stale(10);assert.deepEqual(seen,[]);assert.equal(frames.pending.size,1);
  frames.fire(20);assert.deepEqual(seen,[20]);clock.destroy();stale(30);assert.deepEqual(seen,[20]);assert.equal(frames.pending.size,0);
});

test('a game can pause itself during a frame without creating another frame',()=>{
  const frames=frameHarness();let clock;
  clock=createFrameLoop(()=>clock.stop(),frames);clock.start();frames.fire(16);
  assert.equal(clock.running,false);assert.equal(frames.pending.size,0);
});

test('render failure shuts down the frame loop instead of silently consuming frames',()=>{
  const frames=frameHarness(),clock=createFrameLoop(()=>{throw Error('renderer unavailable');},frames);
  clock.start();assert.throws(()=>frames.fire(16),/renderer unavailable/);
  assert.equal(clock.running,false);assert.equal(frames.pending.size,0);
});

test('shared Packet Duel can deal both complete factions from the canonical tool catalog',async()=>{
  const require=createRequire(import.meta.url),engine=require('../../portal/card-game.js');
  const tools=JSON.parse(await readFile(new URL('../../data/tools.json',import.meta.url),'utf8'));
  const cards=engine.prepare({tools});
  for(const faction of ['defender','phantom']){
    const match=engine.createMatch(cards,faction,'adept',42);assert.ok(match);
    assert.equal(match.sides[0].hand.length,3);assert.equal(match.sides[0].deck.length,17);
    const begun=engine.transition(match,cards,{type:'opening',indices:[]});assert.equal(begun.phase,'playing');
  }
});

test('every shared card reference resolves to a canonical HTTPS page, never a missing customer hash',async()=>{
  const require=createRequire(import.meta.url),cards=require('../../portal/card-game.js'),threats=require('../../portal/threat-catalog.js');
  const tools=JSON.parse(await readFile(new URL('../../data/tools.json',import.meta.url),'utf8'));
  assert.equal(cardDestination('#checklist',tools),'https://herbertofury.github.io/INTA/#checklist');
  for(const card of Object.values(cards.prepare({tools}))){
    if(card.tool){const destination=cardDestination(`#tool/${card.tool}`,tools),canonical=tools.find(tool=>tool.id===card.tool);assert.equal(destination,new URL(canonical.homepage||canonical.sourceUrl).href);}
    if(card.rating?.url)assert.equal(cardDestination(card.rating.url,tools),new URL(card.rating.url).href);
  }
  for(const threat of Object.values(threats))assert.equal(cardDestination(threat.url,tools),new URL(threat.url).href);
  assert.equal(cardDestination('#tool/missing',tools),null);
  assert.equal(cardDestination('javascript:alert(1)',tools),null);
  assert.equal(cardDestination('https://name:secret@example.com/',tools),null);
});

test('eight bumper hits earn ten seconds of overdrive and double subsequent points', () => {
  const state = createPinballState();
  launchPinball(state);
  const hit = () => {
    state.ball = {x:164,y:191,vx:0,vy:240};
    state.bumperFlash[0] = 0;
    stepPinball(state,1/120);
  };
  for (let i=0;i<8;i++) hit();
  assert.equal(state.score,800);
  assert.ok(state.events.some(event=>event.type==='overdrive'));
  const deadline=state.overdriveUntil;
  hit();
  assert.equal(state.score,1000);
  assert.equal(state.overdriveUntil,deadline);
});

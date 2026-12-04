"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),g=require("../portal/cyber-survivors.js"),threats=require("../portal/threat-catalog.js");
test("all 20 shared threats have real names, counter and evidence",()=>{assert.equal(Object.keys(threats).length,20);for(const t of Object.values(threats)){assert.ok(t.impact&&t.defense&&t.counter&&t.url.startsWith("https://"));}});
test("deterministic fixed step, automatic attacks and save round trip",()=>{const a=g.newRun(42,"ai","ai",120),b=g.newRun(42,"ai","ai",120);for(let i=0;i<1800;i++){for(const s of [a,b]){if(s.phase==="upgrade")g.upgrade(s,s.choices[0]);g.step(s,1/60,Math.sin(i/90),Math.cos(i/90));}}assert.deepEqual(a,b);assert.ok(a.kills>0);assert.deepEqual(g.restore(JSON.stringify(a)),a);assert.equal(g.restore({version:1,role:"invalid"}),null);});
test("matching defenses deal 65 percent extra, shield absorbs unmatched first hit",()=>{const s=g.newRun(1);g.spawn(s,"glass-gremlin");const e=s.enemies[0],hp=e.hp;assert.equal(g.hit(s,e,20,"Rate limiting"),0);assert.equal(e.hp,hp);assert.equal(g.hit(s,e,20,"Input validation"),33);});
test("bosses, upgrades, victory and capped crowd",()=>{const s=g.newRun(3,"ai","ai",120);s.t=45;g.step(s,1/60);assert.ok(s.enemies.some(e=>e.boss));s.xp=100;g.step(s,1/60);assert.equal(s.phase,"upgrade");assert.equal(g.upgrade(s,"__proto__"),false);assert.ok(g.upgrade(s,s.choices[0]));s.t=120;g.step(s,1/60);assert.equal(s.phase,"victory");const b=g.newRun(2);for(let i=0;i<400;i++)g.spawn(b,"lint-sprite");assert.equal(b.enemies.length,220);});

test("defensive pulse affects nearby enemies and cannot fire again during recharge", () => {
  const run = g.newRun(5);
  g.spawn(run,"lint-sprite");
  g.spawn(run,"lint-sprite");
  const [near,far]=run.enemies;
  near.x=run.x+45;near.y=run.y;far.x=run.x+200;far.y=run.y;
  const farHealth=far.hp;
  assert.equal(g.usePulse(run),true);
  assert.ok(near.hp<near.max);
  assert.ok(near.x>run.x+45);
  assert.equal(far.hp,farHealth);
  assert.equal(g.usePulse(run),false);
  g.step(run,1/60);
  assert.ok(run.pulseCooldown<9);
});

test("station cargo responds to both controls and damages a threat while sliding", () => {
  const run = g.newRun(5,"analyst","endpoint",120,{world:"station"});
  const [cargo] = run.crates;
  const initialX = cargo.x;
  run.nextSpawn = 100;
  run.x = cargo.x - 41;
  run.y = cargo.y;
  for (let frame=0;frame<25;frame++) g.step(run,1/60,1);
  assert.ok(cargo.x > initialX + 5);
  assert.ok(run.x <= cargo.x - 35);
  g.spawn(run,"lint-sprite");
  const [enemy] = run.enemies;
  enemy.x = cargo.x+55;
  enemy.y = cargo.y;
  enemy.hp = enemy.max = 100;
  run.cool.yara = 60;
  assert.ok(g.usePulse(run));
  enemy.x = cargo.x+44;
  const afterPulse = enemy.hp;
  for (let frame=0;frame<6;frame++) g.step(run,1/60);
  assert.ok(enemy.hp < afterPulse, "the sliding cargo deals its own damage");
  assert.deepEqual(g.restore(JSON.stringify(run)),run);
  assert.equal(g.restore({...run,crates:[{...cargo,vx:Infinity}]}),null);
});

test("the station simulation keeps players outside machinery and supports all three environments", () => {
  for (const stage of Object.keys(g.stages)) {
    const run = g.newRun(2,"analyst",stage,120,{world:"station"});
    const layout = g.arena(run);
    const [,x,y,radius] = layout.props[0];
    run.x=x;
    run.y=y+radius+32;
    run.nextSpawn=100;
    for (let frame=0;frame<45;frame++) g.step(run,1/60,0,-1);
    assert.ok(Math.hypot(run.x-x,run.y-y)>=radius+17-1e-6);
    assert.equal(g.arena(run).width,1840);
  }
  const classic=g.newRun(2);
  assert.deepEqual(g.arena(classic),{width:960,height:540});
  assert.equal(classic.crates,undefined);
});

test("campus packets travel before damage and relays award recovery once", () => {
  const run = g.newRun(17,"analyst","network",120,{world:"campus"});
  const layout = g.arena(run);
  assert.equal(layout.districts.length,35);
  assert.equal(layout.width*layout.height,35*1840*1200);
  run.nextSpawn=60;
  g.spawn(run,"lint-sprite");
  const enemy=run.enemies[0];
  enemy.x=run.x+170;
  enemy.y=run.y;
  g.step(run,1/60);
  assert.equal(run.packets.length,1);
  assert.equal(enemy.hp,enemy.max);
  const origin=run.packets[0].x;
  g.step(run,1/60);
  assert.ok(run.packets[0].x>origin);
  assert.deepEqual(g.restore(JSON.stringify(run)),run);
  for(let i=0;i<20;i++)g.step(run,1/60);
  assert.ok(enemy.hp<enemy.max);
  assert.ok(run.impacts.length);
  run.hp=55;
  Object.assign(run,{x:layout.districts[8].x,y:layout.districts[8].y});
  g.step(run,1/60);
  g.step(run,1/60);
  assert.equal(run.hp,67);
  assert.deepEqual(run.visited,[17,8]);
});

test("Rapier moves impulsed cargo and blocks movement through machinery", async () => {
  const {createCargoPhysics}=await import("../customer/survivors-physics.mjs");
  const s=g.newRun(2,"responder","endpoint",120,{world:"campus"});
  const layout=g.arena(s),c=s.crates[0];
  s.x=c.x-75;s.y=c.y;
  let sim=createCargoPhysics(s,layout);
  try {
    const old=c.x;
    g.usePulse(s);
    for(let i=0;i<15;i++)g.step(s,1/60,0,0,sim);
    assert.ok(c.x>old+22);
    sim.destroy();sim=null;
    const [,x,y,r]=layout.props[0];
    s.x=x;s.y=y+r+45;
    sim=createCargoPhysics(s,layout);
    for(let i=0;i<100;i++)g.step(s,1/60,0,-1,sim);
    assert.ok(s.y>=y+r+15);
  } finally {sim?.destroy();}
});

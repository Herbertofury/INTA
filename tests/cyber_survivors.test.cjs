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

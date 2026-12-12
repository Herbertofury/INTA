// Live Edge, real cabinet controls, fixed simulation steps for the contact
// frame. Scene poses and positions come from the game, never test fixtures.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=process.env.INTA_PLAYWRIGHT_MODULE?
  await import(pathToFileURL(process.env.INTA_PLAYWRIGHT_MODULE).href):await import('playwright');
const url=process.env.INTA_PINBALL_QA_URL||'http://127.0.0.1:4893/#arcade';
const dir='outputs/packet-pinball/';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,channel:process.env.INTA_PINBALL_BROWSER||(process.platform==='win32'?'msedge':undefined)});
const errors=[];
async function fight(view,route=''){
  const page=await browser.newPage({viewport:{width:1440,height:1010}});
  page.setDefaultTimeout(10000);
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350));});
  page.on('pageerror',e=>errors.push(e.message));
  let files=0;
  page.on('response',r=>{if(r.url().endsWith('/danger.bin')&&r.ok())files++;});
  const state=()=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
  const step=async ms=>{await page.evaluate(n=>window.advanceTime(n),ms);return (await state()).deck;};
  const clock=new Date('2026-12-12T12:00:00Z');
  await page.clock.install({time:clock});
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForSelector('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');
  assert.equal(files,0);
  await page.locator('[data-walk]').click();
  await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).render?.danger==='rigged');
  if(view==='third')await page.keyboard.press('v');
  await page.clock.pauseAt(new Date(+clock+30000));
  const box=await page.locator('.inta-pinball-cabinet').first().boundingBox();
  const shot=async label=>{
    await page.screenshot({path:dir+'danger-'+view+'-'+(route?route+'-':'')+label+'.png',clip:box});
  };
  const initial=await step(1);
  assert.equal(initial.view,view);assert.equal(files,1);
  const target=d=>d.targets.find(e=>e.type==='danger');
  console.log('Intro',view,initial.time,target(initial));
  await shot('intro');
  // Precision mode has to be usable from the keyboard, including on a
  // large display without a pointing device.
  async function turnTo(yaw,pitch){
    const d=await step(0);
    const delta=yaw-d.yaw;
    const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
    const roll=Math.abs(turn/2.65),lift=Math.abs((pitch-d.pitch)/1.6);
    const h=turn>0?'e':'q',v=pitch>d.pitch?'i':'k';
    await page.keyboard.down(h);await page.keyboard.down(v);
    await step(1000*Math.min(roll,lift));
    await page.keyboard.up(roll>lift?v:h);
    await step(1000*Math.abs(roll-lift));
    await page.keyboard.up(roll>lift?h:v);
  }
  const after=async()=>{
    const d=await step(0);
    console.log(route,d.time,target(d),d.shots,d.parries);
    return d;
  };
  if(route==='reversal'){
    // Clear the scouts before sending a dart through the middle aisle.
    await step(2340-initial.time*1000);await page.keyboard.press('c');
    const wait=await step(8);
    const aim=await step(3990-wait.time*1000),a=target(aim);
    const distance=Math.hypot(a.x-aim.x,a.z-aim.z);
    assert.ok(a.alert);
    await turnTo(Math.atan2(a.x-aim.x,aim.z-a.z),0);
    const contact=wait.time+2.121+(distance-4)/14;
    const waiting=await step(0);
    await step((contact-waiting.time)*1000);
    await shot('dart');
    await page.keyboard.press('Space');
    await step(345);
    const parry=await after();
    assert.ok(parry.parries>0&&target(parry).parried);
    await shot('parry');
  }
  if(route==='feather'||route==='meltdown'){
    for(const sign of route==='feather'?[-1]:[-1,1]){
      const bit=sign<0?1:2;
      for(let tries=0;tries<3;tries++){
        const d=await step(0),e=target(d);
        if(e.lost&bit)break;
        const w=sign*1.59*(1-.59*(e.fold||0));
        const x=e.x+w*Math.cos(e.angle)-.6*Math.sin(e.angle)-d.x;
        const z=e.z-w*Math.sin(e.angle)-.6*Math.cos(e.angle)-d.z;
        await turnTo(Math.atan2(x,-z),Math.atan2(e.h+.61-1.55-d.y,Math.hypot(x,z)));
        await page.keyboard.down('z');await page.keyboard.down('x');
        await step(366);
        await page.keyboard.up('x');await page.keyboard.up('z');
        await step(303);
      }
      assert.ok(target(await after()).lost&bit,'aim at visible vanes');
    }
    await shot('vanes');
    const a=await step(0);
    await turnTo(Math.atan2(target(a).x-a.x,a.z-target(a).z),0);
  }
  const t=target(await step(0));
  const takeTurn=Math.atan2(t.x-initial.x,initial.z-t.z)-(await step(0)).yaw;
  const turn=takeTurn>0?'e':'q';
  await page.keyboard.down(turn);
  await step(1000*Math.abs(takeTurn)/2.65);
  await page.keyboard.up(turn);
  await page.keyboard.down('w');
  let d=await step(0);
  for(let i=0;i<48;i++){
    const e=target(d);
    if(Math.hypot(e.x-d.x,e.z-d.z)<2.49)break;
    const delta=Math.atan2(e.x-d.x,d.z-e.z)-d.yaw;
    const offset=Math.atan2(Math.sin(delta),Math.cos(delta));
    if(Math.abs(offset)>.086){
      const steer=offset>0?'e':'q';
      await page.keyboard.down(steer);
      await step(Math.min(51,1000*Math.abs(offset)/2.65));
      await page.keyboard.up(steer);
    }
    d=await step(35);
  }
  await page.keyboard.up('w');
  if(!route)await page.keyboard.press('c');d=await step(70);
  console.log('Closing',view,d.time,d.x,d.z,d.grab,target(d));
  assert.equal(d.grab,target(d).i);
  await shot('exposed');
  const previousPitch=d.pitch;
  await page.keyboard.press('r');d=await step(411);
  assert.equal(d.finisher,'danger');assert.equal(d.technique,route);
  await shot('grip');
  d=await step(route==='feather'?342:275);await shot('take');
  assert.equal(d.finishes,1);assert.equal(d.reclaimed,8);assert.equal(d.bonus,1);
  assert.equal(target(d),undefined);
  d=await step(281);await shot('shards');
  d=await step(590);await shot('clear');
  assert.ok(Math.abs(d.pitch-previousPitch)<1e-4,'restore aim after releasing');
  assert.equal(d.finisher,undefined);assert.equal(d.finishes,1);
  if(route==='reversal')assert.equal(d.charge,100);
  if(route==='meltdown')assert.ok(d.overdrive>6);
  console.log(route||'Wingbreaker',view,d.reclaimed,(await state()).score);
  await page.keyboard.press('p');
  const live=await state();
  assert.equal(live.running,false);
  await page.locator('[data-finish-film]').click();
  const seek=page.locator('[data-reel-time]');
  await seek.fill('98');
  await page.keyboard.press('v');
  const review=await state();
  assert.equal(review.review.view,view==='third'?'first':'third');
  assert.equal(review.review.frame,98);assert.equal(review.review.playing,false);
  assert.deepEqual(review.deck,live.deck);assert.equal(review.score,live.score);
  await seek.fill('10');await seek.fill('82');await shot('replay');
  await page.keyboard.press('Escape');
  assert.equal((await state()).review,undefined);
  await page.locator('.inta-pinball-cabinet [data-start]').click();
  d=await step(80);
  assert.ok(d.time>live.deck.time);assert.equal(d.finishes,1);
  assert.equal(d.reclaimed,live.deck.reclaimed);assert.equal((await state()).score,live.score);
  await page.close();
}
try{
  const routes=[
    ['first',''],['third',''],['first','feather'],['third','meltdown'],['third','reversal']
  ];
  for(const [view,route] of routes){
    if(!process.env.INTA_PINBALL_SEQUENCE||process.env.INTA_PINBALL_SEQUENCE.split(',').includes(route||'wing'))await fight(view,route);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}

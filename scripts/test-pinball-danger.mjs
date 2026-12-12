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
async function fight(view){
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
    await page.screenshot({path:dir+'danger-'+view+'-'+label+'.png',clip:box});
  };
  const initial=await step(1);
  assert.equal(initial.view,view);assert.equal(files,1);
  const target=d=>d.targets.find(e=>e.type==='danger');
  console.log('Intro',view,initial.time,target(initial));
  await shot('intro');
  const t=target(initial);
  const takeTurn=Math.atan2(t.x-initial.x,initial.z-t.z)-initial.yaw;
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
  await page.keyboard.press('c');d=await step(70);
  console.log('Closing',view,d.time,d.x,d.z,d.grab,target(d));
  assert.equal(d.grab,target(d).i);
  await shot('exposed');
  await page.keyboard.press('r');d=await step(411);
  assert.equal(d.finisher,'danger');
  await shot('grip');
  d=await step(275);await shot('take');
  assert.equal(d.finishes,1);assert.equal(d.reclaimed,8);assert.equal(d.bonus,1);
  assert.equal(target(d),undefined);
  d=await step(281);await shot('shards');
  d=await step(501);await shot('clear');
  assert.equal(d.finisher,undefined);assert.equal(d.finishes,1);
  console.log('Wingbreaker',view,d.reclaimed,(await state()).score);
  await page.close();
}
try{
  await fight('first');await fight('third');assert.deepEqual(errors,[]);
}finally{await browser.close();}

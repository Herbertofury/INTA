// Real pointer, touch and keyboard events against the customer Arcade page.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=process.env.INTA_PLAYWRIGHT_MODULE?
  await import(pathToFileURL(process.env.INTA_PLAYWRIGHT_MODULE).href):await import('playwright');
const source=process.env.INTA_PINBALL_QA_URL||'http://127.0.0.1:4893/#arcade';
const root='outputs/packet-pinball/';
await mkdir(root,{recursive:true});
const browser=await chromium.launch({headless:true,channel:process.env.INTA_PINBALL_BROWSER||(process.platform==='win32'?'msedge':undefined)});
const errors=[];
try{
 for(const [width,height] of [[1366,969],[390,844],[844,390]]){
   const page=await browser.newPage({viewport:{width,height},isMobile:width<900,hasTouch:width<900});
   page.setDefaultTimeout(5000);
   const cabinet=page.locator('.inta-pinball-cabinet');
   const shot=name=>cabinet.screenshot({path:root+'locker-'+width+'-'+name+'.png'});
   const state=()=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
   const use=selector=>width<900?page.locator(selector).tap():page.locator(selector).click();
   let count=0;
   page.on('response',r=>{if(r.url().endsWith('iona.bin'))count++});
   page.on('pageerror',e=>errors.push(e.message));
   page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350));});
   await page.goto(source,{waitUntil:'domcontentloaded'});
   await page.waitForSelector('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');
   assert.equal(count,0);
   await shot('main');await use('[data-fit-suit]');
   await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).locker?.status==='ready');
   assert.equal(count,1);
   await shot('suit');
   await use('[data-fit-closeup]');await shot('portrait');
   await use('[data-flight-color="2"]');
   const box=await page.locator('.inta-flight-locker').boundingBox();
   assert.ok(box.height>180&&box.width>245);
   const x=box.x+box.width*.68,y=box.y+box.height*.35;
   await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-119,y,{steps:6});await page.mouse.up();
   assert.ok((await state()).locker.angle>.3);
   await use('[data-face-toggle]');await shot('alternate');
   assert.equal((await state()).locker.closed,true);
   await use('[data-fit-finish]');
   assert.ok(!(await state()).locker);
   await page.reload({waitUntil:'domcontentloaded'});
   await use('[data-fit-suit]');
   await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).locker?.status==='ready');
   assert.equal((await state()).locker.scheme,2);assert.equal((await state()).locker.closed,true);
   await use('[data-face-toggle]');
   await use('[data-flight-color="1"]');
   await page.keyboard.press('Escape');
   await use('[data-walk]');await page.keyboard.press('v');await page.keyboard.down('w');
   await page.evaluate(()=>window.advanceTime(233));
   await shot('mission');
   const s=await state();
   assert.equal(s.deck.view,'third');assert.equal(s.view,'track');
   assert.equal(count,2);
   console.log(width,'px verified both angles, drag, visor, colour, persistence, mission, requests',count);
   await page.close();
 }
 assert.deepEqual(errors,[]);
}finally{if(errors.length)console.error(errors);await browser.close();}

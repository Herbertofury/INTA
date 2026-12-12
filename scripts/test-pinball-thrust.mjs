// Use real events with the browser clock stopped. A complete click or
// touch can arrive before a single physics tick is possible.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=process.env.INTA_PLAYWRIGHT_MODULE?
  await import(pathToFileURL(process.env.INTA_PLAYWRIGHT_MODULE).href):await import('playwright');
const url=process.env.INTA_PINBALL_QA_URL||'http://127.0.0.1:4893/#arcade';
const dir='outputs/packet-pinball/';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,channel:process.env.INTA_PINBALL_BROWSER||(process.platform==='win32'?'msedge':undefined)});
try{
  for(const touch of [false,true]){
    const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1400,height:970},hasTouch:touch,isMobile:touch});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(6800);
    const frozen=new Date('2026-12-12T12:00:00Z');
    await page.clock.install({time:frozen});
    await page.goto(url,{waitUntil:'domcontentloaded'});
    const root=page.locator('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');
    const field=root.locator('.inta-pinball-screen canvas').first();
    await root.waitFor();
    await page.locator('[data-fleet-deploy]').focus();
    await page.clock.pauseAt(new Date(+frozen+40000));
    await page.keyboard.press('Enter');
    const step=ms=>page.evaluate(delta=>{
      window.advanceTime(delta);return JSON.parse(window.render_game_to_text());
    },ms);
    const start=await step(1230);
    const box=await field.boundingBox(),x=box.x+box.width*.46,y=box.y+box.height*.78;
    assert.equal(start.phase,'playing');
    if(touch)await page.touchscreen.tap(x,y);
    else {await page.mouse.move(x,y);await page.mouse.click(x,y);}
    const thrust=await step(12);
    assert.equal(thrust.siege.shots,1);assert.ok(thrust.siege.kick);
    assert.ok(thrust.siege.kick.dy>.16,'aim follows the projected location');
    assert.equal(thrust.siege.capacity-thrust.siege.rounds,1);
    const coasting=await step(288);
    assert.equal(coasting.siege.shots,1);
    await page.keyboard.down('k');await step(18);
    await page.keyboard.press('x');
    const burst=await step(14);
    assert.equal(burst.siege.shots,2);
    assert.ok(burst.siege.kick.dy>.99);
    const view=await root.boundingBox();
    await page.screenshot({clip:view,path:dir+'recoil-'+(touch?'touch':'pc')+'.png'});
    await page.keyboard.up('k');
    await page.keyboard.down('j');await page.keyboard.down('x');
    const bank=await step(300);await page.keyboard.up('x');await page.keyboard.up('j');
    assert.ok(bank.siege.kick.dx<-.99);
    assert.equal(bank.siege.shots,3);
    await page.keyboard.press('p');
    assert.equal((await step(700)).siege.shots,3);
    assert.deepEqual(errors,[]);
    console.log(touch?'touch':'mouse','inter-frame, held and manual recoil verified',bank.siege.shots,thrust.siege.kick.magnitude);
    await page.close();
  }
}finally{await browser.close()}

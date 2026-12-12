// Exercise the real customer route with local saves blocked or full. The
// browser context is intentionally disposable. No customer data is used.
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
  for(const reason of ['blocked','full']){
    const page=await browser.newPage({viewport:{width:1296,height:900},reducedMotion:'reduce'});
    const errors=[];
    page.setDefaultTimeout(9000);
    page.on('pageerror',err=>errors.push(err.message));
    page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,200));});
    await page.addInitScript(reason=>{
      if(reason==='blocked'){
        Object.defineProperty(window,'localStorage',{configurable:true,
          get:()=>{throw new DOMException('denied','SecurityError');}});
      }else{
        const native=Storage.prototype.setItem;
        Storage.prototype.setItem=function(key,value){
          if(this===localStorage)throw new DOMException('full','QuotaExceededError');
          return native.call(this,key,value);
        };
      }
    },reason);
    const on=()=>page.waitForSelector('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');
    const btn=s=>page.locator(s).first();
    const tap=s=>btn(s).click();
    const state=()=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
    const step=async ms=>{await page.evaluate(n=>window.advanceTime(n),ms);return state();};
    const frozen=new Date('2026-12-12T12:00:00Z');
    await page.clock.install({time:frozen});
    await page.goto(url,{waitUntil:'domcontentloaded'});await on();
    await tap('[data-fleet-deploy]');await step(99);await tap('[data-restart]');
    assert.equal(await btn('[data-fleet-continue="fleet"]').isVisible(),true);
    assert.match(await btn('[data-record-scope]').textContent(),/until page reload/);
    await tap('[data-duel]');
    await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).render?.danger==='rigged');
    await page.clock.pauseAt(new Date(+frozen+45000));
    await tap('[data-duel-go]');
    await page.keyboard.down('w');await step(733);await page.keyboard.up('w');
    await page.keyboard.press('c');await step(40);
    await page.keyboard.press('r');
    const won=await step(1840);
    assert.equal(won.deck.duel.result.finish,'Wingbreaker');
    assert.match(await btn('.inta-danger-result').textContent(),/until page reload/);
    await tap('[data-finish-film]');
    const {review}=await state();
    assert.equal(review.playing,false,'motion preference should also pause the replay');
    await page.clock.runFor(400);
    assert.deepEqual((await state()).review,review);
    await tap('[data-reel-view]');
    await btn('.inta-pinball-cabinet').screenshot({path:dir+'temporary-'+reason+'.png'});
    await tap('[data-reel-close]');await tap('[data-foil-award]');
    assert.equal((await state()).locker.scheme,3);
    await tap('[data-fit-finish]');await tap('[data-duel]');
    assert.equal(await btn('[data-technique="0"]').getAttribute('data-earned'),'true');
    await page.clock.resume();await page.reload({waitUntil:'domcontentloaded'});await on();
    assert.ok(!await btn('[data-fleet-continue]').count());
    await tap('[data-duel]');
    assert.equal(await btn('[data-technique="0"]').getAttribute('data-earned'),'false');
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(reason,'temporary medals, score, fleet checkpoint, reduced motion and reload passed');
  }
}finally{await browser.close();}

// Exercise renderer recovery inside a paused live fight. Browser GL loss
// is simulated through the standard WebGL extension in this test only.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium,firefox,webkit}=process.env.INTA_PLAYWRIGHT_MODULE?
  await import(pathToFileURL(process.env.INTA_PLAYWRIGHT_MODULE).href):await import('playwright');
const name=process.env.INTA_PINBALL_BROWSER||(process.platform==='win32'?'msedge':'chromium');
const engine=name==='firefox'?firefox:name==='webkit'?webkit:chromium;
const browser=await engine.launch({headless:true,channel:['chrome','msedge'].includes(name)?name:undefined,
  executablePath:process.env.INTA_PINBALL_EXE||undefined});
const root='outputs/packet-pinball/';
await mkdir(root,{recursive:true});
const url=process.env.INTA_PINBALL_QA_URL||'http://127.0.0.1:4893/#arcade';
try{
  const page=await browser.newPage({viewport:{width:1248,height:871},reducedMotion:'reduce'});
  page.setDefaultTimeout(13000);
  const issues=[];
  page.on('pageerror',e=>issues.push(e.message));
  page.on('console',m=>{
    if(m.type()==='error')issues.push(m.text().slice(0,260));
    if(m.type()==='warning'&&/Danger|graphics/.test(m.text()))console.log(m.text().slice(0,180));
  });
  const read=()=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
  const step=ms=>page.evaluate(ms=>window.advanceTime(ms),ms);
  const click=sel=>page.locator(sel).first().click();
  const shot=label=>page.locator('.inta-pinball-cabinet').first().screenshot({path:root+name+'-'+label+'.png'});
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForSelector('[data-duel]');
  const gl=await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2'));
  console.log(name,browser.version(),'WebGL2',gl);
  if(gl)await page.waitForSelector('.inta-pinball-cabinet[data-view=track]');
  await click('[data-duel]');
  if(gl){
    await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).render?.danger==='rigged');
    const before=await read();
    await page.waitForTimeout(400);
    assert.equal(before.deck.time,0);
    assert.equal((await read()).deck.time,0);
    await page.locator('.inta-danger-spin input').fill('139');
    await shot('pose');
  }
  await click('[data-duel-go]');await step(520);await click('[data-pause]');
  const held=await read();
  assert.equal(held.running,false);
  await click('[data-fullscreen]');
  await page.waitForFunction(()=>!!(document.fullscreenElement||document.querySelector('.inta-pinball-expanded')));
  assert.deepEqual((await read()).deck,held.deck);
  await click('[data-fullscreen]');
  await page.waitForFunction(()=>!document.fullscreenElement&&!document.querySelector('.inta-pinball-expanded'));
  if(gl){
    const hasExt=await page.evaluate(()=>{
      const gl=document.querySelector('.inta-foundry').getContext('webgl2');
      window.restoreDevice=gl.getExtension('WEBGL_lose_context');window.restoreDevice?.loseContext();
      return !!window.restoreDevice;
    });
    if(hasExt){
      await page.waitForSelector('.inta-pinball-cabinet[data-view=flat]');
      assert.deepEqual((await read()).deck,held.deck);
      await page.waitForTimeout(220);
      await page.evaluate(()=>window.restoreDevice.restoreContext());
      await page.waitForSelector('.inta-pinball-cabinet[data-view=track]');
      assert.deepEqual((await read()).deck,held.deck);
      assert.equal((await read()).render.danger,'rigged');
      console.log('Recovered active rig, physics and camera after device loss');
    }else console.log('Explicit device loss unavailable');
  }
  await click('[data-start]');
  await page.keyboard.press('v');await step(280);await shot('return');
  assert.equal((await read()).deck.view,'third');
  assert.ok(!gl||(await read()).view==='track');
  await click('[data-pause]');
  const old=await read();
  await click('[data-mode=classic]');await click('[data-mode=fleet]');
  assert.deepEqual((await read()).deck,old.deck);
  await click('[data-start]');
  await page.keyboard.press('c');await page.keyboard.down('x');await step(6800);await page.keyboard.up('x');
  const done=await read();assert.equal(done.deck.duel.result.won,true);
  await click('[data-duel-exit]');
  assert.equal((await read()).deck,undefined);
  await click('[data-game=cards]');await page.waitForSelector('.inta-duel');
  const style=await page.locator('.inta-duel').first().evaluate(e=>getComputedStyle(e).position);
  assert.notEqual(style,'absolute','the opponent setup cannot cover Packet Duel');
  assert.deepEqual(issues,[]);
  console.log('Pause, fullscreen, view, victory and game navigation passed');
}finally{await browser.close();}

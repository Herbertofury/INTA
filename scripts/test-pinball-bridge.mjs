// Real player inputs for all five loadouts. The extra resume slots only
// exercise layout and use the complete record the browser just produced.
import {pathToFileURL} from 'node:url';
const {chromium}=process.env.INTA_PLAYWRIGHT_MODULE?
  await import(pathToFileURL(process.env.INTA_PLAYWRIGHT_MODULE).href):await import('playwright');
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const dir='outputs/packet-pinball/';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,channel:process.env.INTA_PINBALL_BROWSER||(process.platform==='win32'?'msedge':undefined)});
try{
  const page=await browser.newPage({viewport:{width:1366,height:915},hasTouch:true});
  page.setDefaultTimeout(5500);
  const errors=[];
  page.on('pageerror',err=>errors.push(String(err)));
  page.on('console',msg=>{if(msg.type()==='error'||msg.text().includes('3D view interrupted'))errors.push(msg.text());});
  const $=sel=>page.locator(sel).first(),click=sel=>$(sel).click();
  const state=()=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
  const step=ms=>page.evaluate(t=>window.advanceTime(t),ms);
  const shot=(name)=>$('.inta-pinball-screen').screenshot({path:dir+'bridge-'+name+'.png'});
  const ready=()=>$('.inta-pinball-cabinet[data-view=track][data-engine=rapier] .inta-bridge').waitFor();
  await page.goto(process.env.INTA_PINBALL_QA_URL||'http://127.0.0.1:4893/#arcade',{waitUntil:'domcontentloaded'});
  await ready();await page.evaluate(()=>document.fonts.ready);await shot('start');
  const gun=key=>'[data-weapon="'+key+'"]';
  for(const [key,mag,impulse] of [['pulse',16,226],['fan',10,323],['bank',12,280],['lance',8,418],['chain',9,401]]){
    await $(gun(key)).tap();
    assert.equal(await $(gun(key)).getAttribute('aria-pressed'),'true');
    assert.equal(await $('[data-fleet-deploy]').getAttribute('data-fleet-deploy'),key);
    const info=await $('[data-weapon-stats]').innerText();
    assert.ok(info.includes(String(impulse))&&info.includes(String(mag)),info);
    await click('[data-fleet-deploy]');await step(1180);
    assert.equal((await state()).siege.capacity,mag);
    await page.keyboard.down('k');await page.keyboard.press('x');await step(20);await page.keyboard.up('k');
    const s=await state();
    assert.equal(s.siege.kick.magnitude,impulse);
    assert.equal(s.fleet.armament,key);
    await page.keyboard.press('p');await click('[data-restart]');await ready();
    console.log(key,mag,impulse);
  }
  await page.evaluate(()=>{
    const key='inta.arcade.relay-fleet.v1',copy=localStorage.getItem(key);
    if(!copy)throw Error('Missing real checkpoint');
    for(const slot of ['fuel','raid'])localStorage.setItem(key+'.'+slot,copy);
  });
  await page.reload({waitUntil:'domcontentloaded'});await ready();
  await page.evaluate(()=>document.fonts.ready);
  for(const [width,height] of [[320,690],[360,760],[390,844],[610,880],[714,382],[810,1080],[844,390],[980,710],[1100,760],[1366,915]]){
    await page.setViewportSize({width,height});
    await $(gun('bank')).tap();
    await page.waitForTimeout(125);
    await shot(width);
    const rects=await $('.inta-bridge').evaluate(root=>{
      const box=el=>{
        const {x,y,right,bottom}=el.getBoundingClientRect();
        return {x,y,right,bottom,label:el.innerText.slice(0,16).trim()};
      };
      let all=[...root.querySelectorAll('button,h4,.inta-bridge-hint,[data-weapon-stats]')].filter(e=>e.getClientRects().length).map(box);
      const overlaps=[];
      for(const [i,a] of all.entries())for(const b of all.slice(i+1)){
        if(Math.min(a.right,b.right)-Math.max(a.x,b.x)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>1)overlaps.push(a.label+' / '+b.label);
      }
      return {overlaps,width:root.scrollWidth-root.clientWidth,height:root.scrollHeight-root.clientHeight};
    });
    console.log(width,JSON.stringify(rects));
    assert.ok(!rects.overlaps.length&&rects.height<=1&&rects.width<=1,'Spill at '+width);
  }
  await click('.inta-orbit-views [data-view=flat]');await shot('flat');
  await click('.inta-orbit-views [data-view=track]');
  await $('[data-fleet-deploy]').focus();await page.keyboard.press('ArrowRight');
  assert.equal(await $('[data-fleet-deploy]').getAttribute('data-fleet-deploy'),'chain');
  await click('[data-station]');await click('[data-port-exit]');await ready();
  assert.equal(await $('[data-fleet-deploy]').getAttribute('data-fleet-deploy'),'chain');
  await click('.inta-pinball-cabinet [data-fullscreen]');await page.waitForTimeout(230);
  await $(gun('fan')).tap();await shot('fullscreen');await click('[data-fleet-deploy]');await step(1250);
  assert.equal((await state()).fleet.armament,'fan');
  assert.equal((await state()).running,true);
  await click('.inta-pinball-cabinet [data-fullscreen]');
  assert.equal((await state()).fleet.armament,'fan');
  assert.deepEqual(errors,[]);
}finally{await browser.close();}

// A new profile, honest points, real inputs. No writes to the game or save.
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
  const page=await browser.newPage({viewport:{width:1366,height:909},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='warning'||e.type()==='error')console.log(e.type(),e.text().slice(0,300));});
  const $=selector=>page.locator(selector).first();
  const select=selector=>$(selector).click();
  const live=()=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
  const field='.inta-pinball-screen';
  const root='.inta-pinball-cabinet[data-view=track][data-engine=rapier]';
  const ready=()=>$(root).waitFor();
  const shot=name=>$(field).screenshot({path:dir+'meridian-'+name+'.png'});
  page.setDefaultTimeout(6000);
  await page.goto(url,{waitUntil:'domcontentloaded'});await ready();
  await shot('launch');
  await select('[data-station]');
  assert.equal((await live()).station.points,0);
  assert.ok(await $('[data-install]').isDisabled());
  await shot('first');
  await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowRight');
  assert.equal((await live()).station.id,'chamber');
  await page.keyboard.press('Escape');
  await select('[data-fleet-deploy]');
  const value=await page.evaluate(()=>{
    for(let i=0;i<75;i++){
      window.advanceTime(140);const s=JSON.parse(window.render_game_to_text());if(s.score>=3200)return s.score;
    }
  });
  assert.ok(value>=3200,'earned enough for Vector coils');
  await page.keyboard.press('p');const paused=await live();
  await select('[data-station]');
  const funds=(await live()).station.points;
  assert.equal(funds,paused.score);
  await select('[data-install=drive]');
  await page.waitForTimeout(620);
  await shot('built');
  let s=await live();
  assert.equal(s.station.points,funds-3200);
  assert.equal(s.station.levels.drive,1);
  assert.deepEqual(s.fit,{});
  await select('[data-polarity="pull"]');assert.equal((await live()).station.pull,true);
  await select('[data-polarity="push"]');assert.equal((await live()).station.pull,false);
  await select('[data-polarity="pull"]');assert.equal((await live()).pull,false);
  for(const [width,height] of [[390,844],[844,390],[320,690],[680,510],[1024,740],[1366,909]]){
    await page.setViewportSize({width,height});
    await $('[data-wing="2"]').tap();
    await $('[data-module=harvest]').tap();
    await page.waitForTimeout(440);
    await shot(width);
    const issues=await $('.inta-port').evaluate(root=>{
      const bounds=root.getBoundingClientRect();
      const list=[...root.querySelectorAll('button,.inta-port-title,.inta-port-spec,.inta-port-buy>span')];
      return list.filter(el=>{
        const r=el.getBoundingClientRect();
        return r.right>bounds.right+.5||r.bottom>bounds.bottom+.5||r.top<bounds.y-.5||r.left<bounds.left-.5||el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1;
      }).map(b=>[b.innerText,b.clientHeight,b.scrollHeight,b.clientWidth,b.scrollWidth]);
    });
    console.log(width,'clipping',JSON.stringify(issues));
    if(issues.length)errors.push([width,issues]);
    await $('[data-wing="3"]').tap();await $('[data-module=forge]').tap();
    assert.equal((await live()).station.id,'forge');
  }
  await select('[data-port-exit]');assert.deepEqual((await live()).ball,paused.ball);
  assert.ok(await $('[data-start]').isVisible());
  await page.reload({waitUntil:'domcontentloaded'});await ready();
  await select('[data-station]');
  assert.equal((await live()).station.points,funds-3200);
  await select('[data-port-exit]');await select('[data-fleet-deploy]');
  assert.equal((await live()).fit.drive,1);assert.equal((await live()).pull,true);
  await page.evaluate(()=>window.advanceTime(1310));
  await page.keyboard.down('k');await page.keyboard.down('x');
  const flight=await page.evaluate(()=>{window.advanceTime(33);return JSON.parse(window.render_game_to_text());});
  assert.ok(flight.siege.kick.pull);assert.ok(flight.siege.kick.dy>.99);
  await shot('reversed');
  await page.keyboard.up('x');await page.keyboard.up('k');await page.keyboard.press('p');
  console.log('Earned',funds,'Spent 3200. Launch retains rank 1. Errors',JSON.stringify(errors));
  assert.deepEqual(errors,[]);
}finally{await browser.close();}

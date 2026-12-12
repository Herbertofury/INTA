// Exercise the visible controls and the cabinet clock, including an actual
// save, page reload, and restoring its existing fleet checkpoint.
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
async function run(width,height,touch,index){
  const page=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch});
  page.setDefaultTimeout(8500);
  page.on('console',m=>{if(m.type()==='error'||m.text().includes('3D view interrupted'))errors.push(m.text().slice(0,220));});
  page.on('pageerror',e=>errors.push(e.message));
  const on=()=>page.waitForSelector('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');
  const btn=s=>page.locator(s).first();
  const click=async s=>{const b=btn(s);if(touch)await b.tap();else await b.click();};
  const state=()=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
  const step=async ms=>{await page.evaluate(n=>window.advanceTime(n),ms);return state();};
  const shot=name=>btn('.inta-pinball-cabinet').screenshot({path:dir+'rally-'+width+'-'+name+'.png'});
  const save=()=>page.evaluate(()=>localStorage.getItem('inta.arcade.relay-fleet.v1'));
  await page.goto(url,{waitUntil:'domcontentloaded'});await on();
  await click('[data-fleet-deploy]');
  let s=await step(1320);
  assert.ok(s.tour.scoring&&s.tour.remaining>20);
  assert.equal(s.siege.enemies,0);
  await shot('warm');
  const old=await save();assert.ok(old);
  if(touch)await click('[data-next-wave]');else await page.keyboard.press('Enter');
  s=await step(901);
  assert.ok(!s.tour.scoring);assert.ok(s.siege.enemies>0);
  for(const shortcut of ['walk','raid']){
    await page.reload({waitUntil:'domcontentloaded'});await on();
    await click('[data-'+shortcut+']');
    const mission=await step(250);
    assert.ok(shortcut==='walk'?mission.deck:mission.fleet.aiming);
    assert.equal(await save(),old,'campaign changed by '+shortcut);
  }
  await page.reload({waitUntil:'domcontentloaded'});await on();
  await click('[data-rally]');await shot('pick');
  const bounds=await btn('.inta-score-hall').evaluate(el=>[el.clientWidth,el.scrollWidth,el.clientHeight,el.scrollHeight]);
  assert.ok(bounds[1]<=bounds[0]+1,'chooser clipped '+bounds);
  await click('[data-score-ship="'+index+'"]');
  s=await step(2075);await shot('active');
  assert.ok(s.tour.league&&s.tour.scoring&&s.tour.remaining===null);
  assert.equal(s.fleet.index,index);assert.equal(s.siege.enemies,0);
  assert.equal(await btn('[data-next-wave]').isVisible(),false);
  const stages=new Set([s.phase]),trail=[];
  // Rank rewards and rail contracts can earn further saves. Watch the
  // actual flight rather than treating three balls as three launches.
  let lastLaunch=0;
  for(let i=0;i<120&&s.phase!=='over';i++){
    if(s.phase==='ready'){
      lastLaunch=i;
      await page.keyboard.down('Space');await step(1400);await page.keyboard.up('Space');
    }
    s=await step(3980);stages.add(s.phase);
    trail.push([i,s.ballNumber,s.phase,s.score,s.echoes,s.ball.x,s.ball.y,s.ball.vx,s.ball.vy,s.orbit]);
    assert.equal(s.siege.enemies,0);
    if(s.phase==='playing'){
      assert.ok(i-lastLaunch<20,'no return on unattended launch '+JSON.stringify(trail.slice(-6)));
      const prev=trail.at(-2);
      if(prev?.[2]==='playing'){
        assert.ok(Math.hypot(s.ball.x-prev[5],s.ball.y-prev[6])>.01,'ball stalled '+JSON.stringify(trail.slice(-2)));
      }
    }
  }
  if(s.phase!=='over'){
    console.log('No-input travel',JSON.stringify(trail));
    await shot('timeout');
  }
  assert.equal(s.phase,'over');assert.equal(s.ballNumber,3);
  assert.ok(s.score>0);assert.equal(await save(),old);
  assert.equal(s.view,'track',errors.join(' '));
  assert.equal(s.result.place,1);
  assert.equal(s.result.slot,'score'+index);
  assert.equal(s.banked,s.score);
  await page.waitForTimeout(505);
  await shot('end');
  for(let j=1;j<3;j++){
    await click('[data-page-no="'+j+'"]');
    assert.equal(await btn('[data-page-no="'+j+'"]').getAttribute('aria-pressed'),'true');
    await shot(j===1?'tricks':'scores');
  }
  await click('[data-station]');assert.ok((await state()).station.earned>=s.score);
  await click('[data-port-exit]');
  assert.equal(await btn('[data-page-no="2"]').getAttribute('aria-pressed'),'true');
  await click('[data-rally]');
  assert.ok((await btn('[data-score-ship="'+index+'"] small').innerText()).toLowerCase().includes('best'));
  await click('[data-score-back]');
  await page.reload({waitUntil:'domcontentloaded'});await on();
  await click('[data-rally]');
  assert.match(await btn('[data-score-ship="'+index+'"] small').innerText(),/best/i);
  await click('[data-score-back]');await click('[data-fleet-continue]');
  const restored=await state();assert.equal(restored.fleet.index,0);assert.equal(restored.tour.league,false);
  assert.equal(restored.score,JSON.parse(old).score);
  console.log(width,'ship',index,'score',s.score,'rank',s.tour.rank+1,'stages',[...stages],bounds,'save restored');
  await page.close();
}
try{
  await run(1366,900,false,0);
  await run(390,844,true,1);
  await run(844,390,true,2);
  assert.deepEqual(errors,[]);
}finally{await browser.close();}

// Exercise the visible controls and the cabinet clock, including a real
// save, page reload, and protection of the existing fleet checkpoint.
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
async function run(width,height,touch){
  const page=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch});
  page.setDefaultTimeout(8500);
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,220));});
  page.on('pageerror',e=>errors.push(e.message));
  const on=()=>page.waitForSelector('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');
  const btn=s=>page.locator(s).first();
  const click=async s=>{const b=btn(s);if(touch)await b.tap();else await b.click();};
  const state=()=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
  const step=async ms=>{await page.evaluate(n=>window.advanceTime(n),ms);return state();};
  const shot=name=>btn('.inta-pinball-cabinet').screenshot({path:dir+'duel-'+width+'-'+name+'.png'});
  const save=()=>page.evaluate(()=>localStorage.getItem('inta.arcade.relay-fleet.v1'));
  await page.goto(url,{waitUntil:'domcontentloaded'});await on();
  await click('[data-fleet-deploy]');await step(420);
  const old=await save();assert.ok(old);
  await page.reload({waitUntil:'domcontentloaded'});await on();
  await click('[data-duel]');
  await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).render?.danger==='rigged');
  await shot('playbill');
  const geometry=async()=>{
    const clipped=await btn('.inta-danger-content').evaluate(node=>node.scrollHeight>node.clientHeight+1||node.scrollWidth>node.clientWidth+1);
    assert.equal(clipped,false,'clipped controls at '+width);
  };
  await geometry();
  assert.equal((await step(5300)).deck.time,0);
  await click('[data-technique="2"]');
  assert.match(await btn('[data-tech-tip]').textContent(),/both wings/);
  await click('[data-duel-area="2"]');
  await shot('elite');await geometry();
  await click('[data-duel-go]');
  let s=await step(420);
  assert.equal(s.deck.targets[0].hp,64);
  assert.equal(s.deck.duel.limit,45);
  assert.equal(s.deck.drones,1);
  await shot('combat');
  await click('[data-pause]');
  const paused=await state();
  assert.equal((await step(3000)).deck.time,paused.deck.time);
  await click('[data-start]');
  for(let i=0;i<6&&s.running;i++)s=await step(10000);
  assert.ok(!s.running&&!s.deck.duel.result.won,'passive player must lose');
  await shot('loss');
  await click('[data-duel-retry]');
  assert.equal((await state()).deck.targets[0].hp,64);
  if(!touch){
    const key=async(k,t)=>{
      await page.keyboard.down(k);s=await step(t);await page.keyboard.up(k);
    };
    await page.keyboard.press('c');await key('x',1670);
    assert.equal(s.deck.targets[0].links,2);
    await shot('linked');
    await key('w',315);await key('d',917);
    assert.equal(s.deck.targets[0].links,1);
    await shot('rise');
    await key('a',1833);
    assert.equal(s.deck.targets[0].links,0);
    await key('x',5400);assert.ok(s.deck.duel.result.won);
    await shot('elite-win');
  }
  await click('[data-restart]');
  assert.equal(await save(),old);
  await click('[data-duel]');await click('[data-duel-go]');
  const touchControl=async fn=>{
    const cdp=await page.context().newCDPSession(page);
    const box=await btn('[data-hold=fire]').boundingBox();
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
    try{await fn();}finally{
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
  };
  const hold=async ms=>{
    if(touch)await touchControl(async()=>{s=await step(ms);});
    else{await page.keyboard.down('x');s=await step(ms);await page.keyboard.up('x');}
  };
  await hold(810);
  assert.equal(s.deck.targets[0].ward,true);
  assert.equal(s.deck.targets[0].hp,48);
  await shot('guard');
  if(touch){
    await click('[data-wave]');
  }else{
    await page.keyboard.press('c');
  }
  s=await step(40);
  assert.equal(s.deck.targets[0].ward,false);
  await hold(6100);
  assert.ok(!s.running&&s.deck.duel.result.won,'fire should beat Danger at '+width+' '+JSON.stringify(s.deck));
  await shot('victory');
  await click('[data-duel-exit]');
  await page.reload({waitUntil:'domcontentloaded'});await on();
  assert.equal(await save(),old);
  await click('[data-duel]');
  assert.match(await btn('.inta-danger-content').textContent(),/Best /);
  // Close to the moving enemy using the regular movement controls.
  // The reward has to be earned, equipped, and present after a reload.
  await click('[data-duel-go]');
  await page.keyboard.down('w');
  s=await step(704);
  await page.keyboard.up('w');
  if(touch)await click('[data-wave]');else await page.keyboard.press('c');
  s=await step(48);
  assert.ok(s.deck.grab!=null,JSON.stringify(s.deck));
  if(touch)await click('[data-rip]');else await page.keyboard.press('r');
  s=await step(1990);
  assert.equal(s.deck.duel.result.finish,'Wingbreaker');
  await shot('unlocked');
  const log=()=>page.evaluate(()=>localStorage.getItem('inta.arcade.danger.v1'));
  const trophy=await log();
  await click('[data-finish-film]');
  await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).review?.frame>2);
  await btn('[data-reel-time]').fill('54');
  const frozen=await state();
  assert.ok(!frozen.review.playing&&frozen.review.frame===54);
  assert.deepEqual(frozen.deck,s.deck);
  await shot('first-film');
  await click('[data-reel-view]');
  assert.equal((await state()).review.view,'third');
  await btn('[data-reel-time]').fill('88');
  await shot('third-film');
  if(!touch){
    const pending=page.waitForEvent('download');
    await click('[data-reel-save]');
    const photo=await pending;
    assert.equal(photo.suggestedFilename(),'Packet-Pinball-Wingbreaker-third-88.png');
    await photo.saveAs(dir+photo.suggestedFilename());
    assert.equal(await photo.failure(),null);
  }
  await btn('[data-reel-time]').fill('54');
  await click('[data-reel-orbit]');
  assert.equal((await state()).review.view,'orbit');
  await shot('orbit');
  if(!touch){
    const frame=await btn('.inta-finish-film').boundingBox();
    await page.mouse.move(frame.x+frame.width*.6,frame.y+frame.height*.45);
    await page.mouse.down();
    await page.mouse.move(frame.x+frame.width*.85,frame.y+frame.height*.54,{steps:9});
    await page.mouse.up();
    const moved=await state();assert.ok(Math.abs(moved.review.lens.angle)>.7);
    assert.ok(moved.review.lens.rise>.21);
    await page.keyboard.press('=');
    assert.ok((await state()).review.lens.span<1);
    await shot('directed');
    await page.keyboard.press('0');
    assert.equal((await state()).review.lens.angle,0);
    await page.keyboard.press('w');assert.ok((await state()).review.lens.rise>.2);
  }
  await click('[data-reel-reset]');
  assert.deepEqual((await state()).review.lens,{angle:0,rise:.165,span:1});
  await btn('[data-reel-time]').fill('21');
  await click('[data-reel-speed]');assert.equal((await state()).review.rate,1);
  await click('[data-reel-play]');
  await page.waitForFunction(()=>{const v=JSON.parse(window.render_game_to_text()).review;return !v.playing&&v.frame===v.length;});
  await click('[data-reel-close]');
  const restored=await state();
  assert.equal(restored.review,undefined);
  assert.deepEqual(restored.deck,s.deck);
  assert.equal(restored.score,s.score);assert.equal(await log(),trophy);
  await click('[data-foil-award]');
  assert.equal((await state()).locker.scheme,3);
  await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).locker?.status==='ready');
  await shot('wings');
  await btn('[data-fit-angle]').focus();await page.keyboard.press('End');
  await shot('pack');
  await click('[data-fit-finish]');
  await page.reload({waitUntil:'domcontentloaded'});await on();
  await click('[data-fit-suit]');assert.equal((await state()).locker.scheme,3);
  await click('[data-fit-finish]');await click('[data-duel]');
  assert.equal(await btn('[data-technique="0"]').getAttribute('data-earned'),'true');
  await click('[data-duel-go]');
  await page.keyboard.press('v');await step(510);await shot('equipped');
  await click('[data-view="flat"]');
  await step(470);await shot('flat');assert.equal((await state()).view,'flat');
  await click('[data-restart]');assert.equal(await save(),old);
  console.log({width,touch,result:s.deck.duel.result,shots:s.deck.shots});
  await page.close();
}
try{
  for(const width of (process.env.INTA_DUEL_WIDTHS||'1366,390,844').split(',').map(Number)){
    await run(width,width===1366?900:width===390?844:390,width<1000);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}

// A W3C standard pad through getGamepads, never injected game state.
// Playwright advances the document's clock including the cabinet RAF loop.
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
  const page=await browser.newPage({viewport:{width:1386,height:940}});
  const errors=[];
  page.setDefaultTimeout(9500);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350));});
  const state=()=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
  const frozen=new Date('2026-12-12T12:00:00Z');
  await page.clock.install({time:frozen});
  await page.goto(url,{waitUntil:'domcontentloaded'});
  const cabinet=page.locator('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');
  await cabinet.waitFor();
  await page.locator('[data-duel]').focus();
  await page.clock.pauseAt(new Date(+frozen+40000));
  await page.evaluate(()=>{
    const pad={mapping:'standard',connected:true,index:0,buttons:Array.from({length:17},()=>({pressed:false})),axes:[0,0,0,0]};
    Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]});
    window.dispatchEvent(Object.assign(new Event('gamepadconnected'),{gamepad:pad}));
  });
  const push=async (buttons=[],axes=[0,0,0,0],ms=32)=>{
    await page.evaluate(({buttons,axes})=>{
      const pad=navigator.getGamepads()[0];
      pad.buttons.forEach((b,i)=>b.pressed=buttons.includes(i));pad.axes=axes;
    },{buttons,axes});
    await page.clock.runFor(ms);
  };
  async function press(button){await push([button]);await push();}
  const focusOn=async selector=>{
    for(let i=0;i<15;i++){
      if(await page.evaluate(sel=>document.activeElement.matches(sel),selector))return;
      await press(13);
      assert.ok(await page.evaluate(()=>document.activeElement.getClientRects().length));
    }
    assert.fail('Missing pad focus on '+selector);
  };
  await press(0);
  assert.equal((await state()).device,'pad');
  assert.match(await page.locator('[data-tech-tip]').textContent(),/LB.*RB/);
  await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).render?.danger==='rigged',null,{polling:50});
  await press(5);
  assert.equal(await page.locator('.inta-danger-spin input').inputValue(),'15');
  await cabinet.screenshot({path:dir+'pad-setup.png'});
  await push([0],[0,0,0,0],180);
  assert.ok((await state()).running);
  assert.equal((await state()).deck.dash,0,'menu press leaked into combat');
  await push();
  await push([],[0,-1,0,0],710);
  await press(4);
  const close=(await state()).deck;
  assert.ok(close.grab!=null,JSON.stringify(close));
  await press(5);await page.clock.runFor(1950);
  const earned=await state();
  assert.equal(earned.deck.duel.result.finish,'Wingbreaker');
  await focusOn('[data-finish-film]');await press(0);await press(9);
  const base=(await state()).review;
  assert.equal(base.playing,false);
  await press(15);assert.equal((await state()).review.frame,base.frame+1);
  await press(14);assert.equal((await state()).review.frame,base.frame);
  await press(5);assert.equal((await state()).review.frame,base.frame+12);
  await press(4);assert.equal((await state()).review.frame,base.frame);
  for(let i=0;i<4;i++)await press(5);
  await press(3);assert.equal((await state()).review.view,'third');
  await press(2);assert.equal((await state()).review.rate,1);
  await cabinet.screenshot({path:dir+'pad-film.png'});
  await push([],[0,0,.67,-.44],115);
  await push([],[0,-.84,0,0],64);await push();
  const lens=(await state()).review;
  assert.equal(lens.view,'orbit');
  assert.ok(lens.lens.rise<.165&&lens.lens.angle<0&&lens.lens.span<1);
  await press(3);assert.equal((await state()).review.view,'first');
  await press(1);
  const closed=await state();
  assert.equal(closed.review,undefined);assert.equal(closed.score,earned.score);
  assert.deepEqual(closed.deck,earned.deck);
  await focusOn('[data-foil-award]');await press(0);
  const angle=(await state()).locker.angle;
  await press(5);assert.ok((await state()).locker.angle>angle);
  await press(1);assert.equal((await state()).locker,undefined);
  await page.locator('[data-duel]').waitFor();
  await focusOn('[data-station]');await press(0);
  assert.equal((await state()).station.wing,0);
  await press(5);assert.equal((await state()).station.wing,1);
  await press(1);assert.equal((await state()).station,undefined);
  await press(3);assert.equal((await state()).school.index,0);
  await push([2],[0,0,1,0],34);await push([],undefined,240);
  assert.equal((await state()).school.stage,'done');
  await press(0);assert.equal((await state()).school.index,1);
  await push([2],[0,0,0,-1]);await push([],undefined,1512);
  assert.equal((await state()).school.stage,'retry');
  await press(3);assert.equal((await state()).school.stage,'aim');
  await push([2],[0,0,0,1],38);await push([],undefined,420);
  assert.equal((await state()).school.stage,'done');
  await press(1);assert.equal((await state()).school,undefined);
  await press(3);assert.equal((await state()).school.index,2);
  await press(1);assert.equal((await state()).school,undefined);
  console.log('Pad recoil school, miss, retry, exit, and next uncleared lesson verified');
  await focusOn('[data-fleet-deploy]');await press(0);
  await page.evaluate(()=>{navigator.getGamepads()[0].buttons[6].value=.33;});
  await push([],undefined,125);
  assert.ok(Math.abs((await state()).left-.3)<.001);
  await push([4],undefined,100);
  assert.equal((await state()).left,1);
  await page.evaluate(()=>{navigator.getGamepads()[0].buttons[6].value=0;});
  await push([],undefined,116);
  assert.equal((await state()).left,0);
  await push([],undefined,995);
  await push([2],[0,0,.6,.8],35);
  const tilt=await state();assert.ok(tilt.siege.kick);
  assert.ok(Math.abs(tilt.siege.kick.dx-.60)<.035&&Math.abs(tilt.siege.kick.dy-.80)<.035);
  console.log('Pad station, variable trigger, shoulder, recoil direction verified');
  assert.deepEqual(errors,[]);
  console.log('Pad navigation, Wave, Wingbreaker, replay controls and suit rotation verified',earned.deck.duel.result);
}finally{await browser.close();}

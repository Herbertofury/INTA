// Repeatable cabinet QA. Browser-synthesised touch and standard gamepad
// events exercise the real bindings. No direct mutation of simulation state.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=process.env.INTA_PLAYWRIGHT_MODULE ?
  await import(pathToFileURL(process.env.INTA_PLAYWRIGHT_MODULE).href) : await import('playwright');
const root='outputs/packet-pinball/';
const url=process.env.INTA_PINBALL_QA_URL||'http://127.0.0.1:4893/#arcade';
await mkdir(root,{recursive:true});
const errors=[];
const browser=await chromium.launch({headless:true,channel:process.env.INTA_PINBALL_BROWSER||(process.platform==='win32'?'msedge':undefined)});
async function setup(touch=false,freeze=false){
  const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1400,height:1030},isMobile:touch,hasTouch:touch});
  const clock=new Date('2026-12-12T12:00:00Z');
  if(freeze)await page.clock.install({time:clock});
  page.setDefaultTimeout(7000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,256));});
  const cabinet=page.locator('.inta-pinball-cabinet').first();
  const open=async()=>{
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.waitForSelector('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');
    await page.locator('[data-walk]').click();
    await page.waitForFunction(()=>!!JSON.parse(window.render_game_to_text()).deck);
  };
  await open();
  const state=()=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
  const step=async ms=>{await page.evaluate(ms=>window.advanceTime(ms),ms);return (await state()).deck;};
  const snap=name=>cabinet.screenshot({path:root+name+'.png',timeout:6000});
  return {page,state,step,snap,cabinet,clock};
}
async function reclaim(touch){
  const {page,state,step,cabinet,clock}=await setup(touch,true);
  if(touch)await page.locator('[data-hold="nova"]').tap();
  // A moving scout can cross the aisle during GPU startup. Follow it
  // with the regular turn buttons and freeze only wall time for capture.
  await page.clock.pauseAt(new Date(+clock+30000));
  const prefix=touch?'rip-third':'rip-first';
  const start=await page.evaluate(()=>{
    const key=(k,v)=>document.querySelector('.inta-pinball-screen canvas').dispatchEvent(new KeyboardEvent(v?'keydown':'keyup',{key:k,bubbles:true}));
    key('w',true);let s=JSON.parse(window.render_game_to_text());
    for(let j=0;j<41;j++){
      const d=s.deck,scout=d.targets.find(e=>e.i===0);
      const yaw=Math.atan2(scout.x-d.x,d.z-scout.z)-d.yaw;
      const steer=yaw>.044?'e':yaw<-.044?'q':null;
      if(steer)key(steer,true);
      window.advanceTime(34);
      if(steer)key(steer,false);
      s=JSON.parse(window.render_game_to_text());
      if(s.deck.grab!=null)break;
    }
    key('w',false);return s;
  });
  assert.equal(start.deck.grab,0,JSON.stringify(start.deck));
  const box=await cabinet.boundingBox();
  const take=name=>page.screenshot({clip:box,path:root+prefix+'-'+name+'.png'});
  await take('target');
  if(touch)await page.locator('[data-rip]').tap();
  else await page.keyboard.press('r');
  await step(193);await take('grip');
  await step(123);await take('impact');
  const after=await step(740);
  assert.equal(after.finishes,1,JSON.stringify(after));assert.equal(after.reclaimed,2);
  assert.equal(after.kills,1);assert.equal(after.view,touch?'third':'first');
  assert.ok((await state()).score>=start.score+500);
  await take('return');
  await page.close();
}
try{
  await reclaim(false);await reclaim(true);
  console.log('First-person and third-person mechanical takedowns and salvage passed');
  const {page,state,step,snap,cabinet}=await setup();
  const $=q=>page.locator(q).first();
  assert.equal((await state()).deck.view,'first');
  await snap('sun-entry');
  const area=await $('.inta-foundry').boundingBox();
  await page.mouse.move(area.x+area.width*.5,area.y+area.height*.5);
  await page.mouse.down({button:'right'});
  assert.ok((await step(216)).zoom>.9);
  await page.mouse.down();
  assert.ok((await step(144)).shots>0);
  await snap('sight-core');
  await page.mouse.up();await page.mouse.up({button:'right'});
  const loose=await step(280);
  assert.ok(loose.zoom<.08);
  assert.equal((await step(170)).shots,loose.shots);
  await page.mouse.down();await page.mouse.down({button:'right'});
  const chord=await step(162);
  assert.ok(chord.shots>loose.shots&&chord.zoom>.85);
  await page.mouse.up();
  const released=await step(295);
  assert.ok(released.zoom>.85);
  assert.equal(released.shots,chord.shots,'Primary release while still sighted must stop firing');
  await page.mouse.up({button:'right'});
  await page.mouse.click(area.x+area.width*.5,area.y+area.height*.5);
  assert.equal((await step(40)).shots,released.shots+1,'Quick clicks must survive a simulation tick');
  await page.keyboard.press('Shift');
  assert.ok(!(await step(95)).grounded);
  await page.keyboard.press('Space');
  assert.ok((await step(58)).dash>0);
  await page.keyboard.press('c');
  assert.ok((await step(33)).charge<90);
  await page.keyboard.press('v');assert.equal((await state()).deck.view,'third');
  await snap('sun-third');
  await page.keyboard.press('v');
  const supports=await page.evaluate(()=>!!document.body.requestPointerLock);
  if(supports){
    await page.keyboard.press('l');
    await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).deck.locked||document.querySelector('[data-lock]').textContent==='Drag to aim');
    if((await state()).deck.locked){
      const was=(await state()).deck.yaw;
      await page.mouse.move(area.x+area.width*.6,area.y+area.height*.5,{steps:4});
      assert.notEqual((await step(43)).yaw,was);
      await page.keyboard.press('p');
      await page.waitForFunction(()=>!document.pointerLockElement);
      assert.equal((await state()).running,false);
      await page.keyboard.press('p');
      await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).running);
      console.log('Mouse lock, aim and automatic release passed');
    }else console.log('Headless pointer lock unavailable. Drag fallback active.');
  }
  if(await $('[data-optics]').isVisible()){
    const before=await state();
    await $('[data-optics]').click();
    assert.equal((await state()).render.cinema,!before.render.cinema);
    await $('[data-optics]').click();
    assert.equal((await state()).render.cinema,before.render.cinema);
    assert.equal((await state()).deck.view,before.deck.view);
  }
  await $('[data-view=flat]').click();
  assert.equal((await state()).view,'flat');
  await snap('plan');
  await $('[data-view=track]').click();
  await page.evaluate(()=>document.querySelector('.inta-pinball-screen canvas').focus());
  await page.evaluate(()=>{
    const pad={mapping:'standard',connected:true,index:0,buttons:Array.from({length:17},()=>({pressed:false})),axes:[0,0,0,0]};
    Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]});
    window.__push=(btns,axes=[0,0,0,0])=>{
      pad.buttons.forEach((b,i)=>b.pressed=btns.includes(i));pad.axes=axes;
    };
    window.dispatchEvent(Object.assign(new Event('gamepadconnected'),{gamepad:pad}));
  });
  const base=(await state()).deck;
  await page.evaluate(()=>window.__push([6,7],[.7,0,.7,.22]));
  await page.waitForFunction(base=>{
    const d=JSON.parse(window.render_game_to_text()).deck;
    return d.shots>base.shots&&d.zoom>.75&&d.x!==base.x&&d.yaw!==base.yaw;
  },base);
  await page.evaluate(()=>window.__push([3]));
  await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).deck.view==='third');
  await page.evaluate(()=>window.__push([]));await page.waitForTimeout(60);
  await page.evaluate(()=>window.__push([9]));
  await page.waitForFunction(()=>!JSON.parse(window.render_game_to_text()).running);
  await page.reload();
  await page.waitForSelector('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');
  await $('[data-walk]').click();
  assert.equal((await state()).deck.view,'third');
  assert.ok(await cabinet.isVisible());
  await page.close();
  console.log('Aim chord, jump, dash, wave, perspective, optics, 2D, controller input and saved view passed');

  const m=await setup(true);
  await m.page.locator('[data-sight]').tap();assert.ok((await m.step(154)).zoom>.77);
  await m.page.locator('[data-boot]').tap();assert.equal((await m.step(75)).grounded,false);
  await m.page.locator('[data-wave]').tap();assert.ok((await m.step(40)).charge<85);
  const screen=await m.page.locator('.inta-foundry').boundingBox();
  const touch=await m.page.context().newCDPSession(m.page);
  const point=(id,x,y)=>({x:screen.x+x*screen.width,y:screen.y+y*screen.height,id});
  const send=(type,...touchPoints)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints});
  const start=(await m.state()).deck;
  await send('touchStart',point(1,.21,.46),point(2,.68,.5));
  await send('touchMove',point(1,.24,.28),point(2,.86,.43));
  const moving=await m.step(300);await m.snap('touch-aim');
  assert.ok(start.z>moving.z&&start.yaw!==moving.yaw&&moving.shots>start.shots);
  await send('touchEnd');
  const stopped=await m.step(350);
  assert.equal(stopped.shots,(await m.step(150)).shots);
  await m.page.locator('[data-hold=nova]').tap();assert.equal((await m.state()).deck.view,'third');
  await m.page.setViewportSize({width:844,height:390});await m.snap('touch-landscape');
  const skip=m.page.locator('.skip-link');
  console.log('Link state after device rotation',await skip.evaluate(el=>({focus:el===document.activeElement,top:el.getBoundingClientRect().top,clip:getComputedStyle(el).clipPath})));
  assert.ok(await skip.evaluate(el=>el.getBoundingClientRect().bottom<0||getComputedStyle(el).clipPath==='inset(50%)'));
  await skip.focus();
  assert.ok(await skip.evaluate(el=>el.getBoundingClientRect().top>=0&&getComputedStyle(el).clipPath==='none'));
  await m.page.close();
  assert.deepEqual(errors,[]);
  console.log('Two simultaneous touches, release, aim, jump, pulse, rotation and perspective passed.');
}finally{await browser.close();}

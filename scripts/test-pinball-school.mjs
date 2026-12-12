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
  const shot=(name)=>$('.inta-pinball-cabinet').screenshot({path:dir+'school-'+name+'.png'});
  const ready=()=>$('.inta-pinball-cabinet[data-view=track][data-engine=rapier] .inta-bridge').waitFor();
  await page.goto(process.env.INTA_PINBALL_QA_URL||'http://127.0.0.1:4893/#arcade',{waitUntil:'domcontentloaded'});
  await ready();
  const snapshot=()=>page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith('inta.')&&!k.includes('practice')&&!k.includes('camera'))));
  const school=()=>$('[data-school]');
  const table=()=>$('.inta-pinball-screen canvas[tabindex]');
  await click('[data-fleet-deploy]');await step(700);
  await page.keyboard.press('p');await click('[data-restart]');await ready();
  await click('[data-weapon=chain]');
  const prior=await snapshot();
  assert.ok(prior['inta.arcade.relay-fleet.v1']);
  await shot('start');
  await school().focus();
  await page.keyboard.press('t');
  await page.waitForFunction(()=>!JSON.parse(window.render_game_to_text()).school.ticking);
  assert.equal((await state()).school.stage,'aim');
  await page.keyboard.press('p');
  assert.equal((await state()).running,false);
  await click('[data-start]');await page.waitForTimeout(120);
  await page.keyboard.down('j');await page.keyboard.press('x');await page.keyboard.up('j');
  await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).school?.stage==='retry');
  assert.equal((await state()).tour.tricks,undefined);
  await page.keyboard.press('r');
  await page.waitForFunction(()=>!JSON.parse(window.render_game_to_text()).school.ticking);
  await page.keyboard.press('Escape');
  assert.deepEqual(await snapshot(),prior);
  const drills=['cut','rescue','ram','wire','return','pop'];
  for(const [width,height,mode,view] of [[1366,915,'keys','track'],[390,844,'touch','track'],[844,390,'touch','low'],[1024,790,'pointer','top'],[810,950,'pointer','flat'],[320,659,'touch','table']]){
    await page.setViewportSize({width,height});
    await click('button[data-view="'+view+'"]');
    const press=sel=>mode==='touch'?$(sel).tap():click(sel);
    await press('[data-school]');
    if(width===844)await press('[data-fullscreen]');
    await page.waitForTimeout(170);
    for(const [index,name] of drills.entries()){
      if(index&&(await state()).school.index!==index)await press('[data-drill="'+index+'"]');
      await step(600);
      const state1=await state();
      assert.equal(state1.school.index,index);
      assert.equal(state1.view,view,errors.join());
      assert.equal(state1.siege.shots,0);
      await shot(width+'-'+name);
      if(index===5){
        assert.equal(state1.school.stage,'flip');
        if(mode==='keys')await page.keyboard.press('a');
        else await press('[data-hold=left]');
        await step(120);
      }
      const p=(await state()).school;
      const fits=await $('.inta-school').evaluate(g=>g.clientWidth+1>=g.scrollWidth);
      assert.ok(fits,'lesson clipped at '+width);
      assert.equal(p.stage,'aim');
      if(mode==='keys'){
        const k='lkilik'[index];
        await page.keyboard.down(k);await page.keyboard.press('x');await page.keyboard.up(k);
      }else{
        const [u,v]=p.ring,{x,y,width:w,height:h}=await table().boundingBox();
        let a=w*u+x,b=h*v+y;
        if(view==='flat'){
          const k=Math.min(w/480,h/680);
          a=x+w/2+(u-.5)*480*k;b=y+h/2+(v-.5)*680*k;
        }
        console.log(width,name,Math.round(a),Math.round(b));
        if(mode==='touch')await page.touchscreen.tap(a,b);else await page.mouse.click(a,b);
      }
      await step(1850);
      const after=await state();
      assert.equal(after.school.stage,'done',JSON.stringify([after.school,after.siege.kick,errors]));
      assert.equal(after.tour.tricks[name],1);
      assert.equal(after.siege.shots,1);
      if(name==='return')assert.equal(after.siege.reloads,1);
      if(index===4)await shot(width+'-pass');
      if(mode==='keys'||index===5)await press('[data-next-lesson]');
    }
    if(width===844)await press('[data-fullscreen]');
    await school().waitFor();
    assert.ok((await school().innerText()).includes('6 / 6'));
    assert.equal((await state()).fleet.armament,'chain');
    assert.deepEqual(await snapshot(),prior);
    console.log(width,mode,view,'clear');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}

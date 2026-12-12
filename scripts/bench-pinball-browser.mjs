// Real-time game pacing in the cabinet, with the actual driver. Do not
// accelerate the clock or force an emulated software GPU for this pass.
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const {chromium}=process.env.INTA_PLAYWRIGHT_MODULE?
  await import(pathToFileURL(process.env.INTA_PLAYWRIGHT_MODULE).href):await import('playwright');
const dir='outputs/packet-pinball/';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,channel:process.env.INTA_PINBALL_BROWSER||(process.platform==='win32'?'msedge':undefined)});
const errors=[],results=[];
try{
  const page=await browser.newPage({viewport:{width:1400,height:1030}});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,256));});
  page.on('pageerror',e=>errors.push(e.message));
  const state=()=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
  const tap=sel=>page.locator(sel).first().click();
  const run=async name=>{
    const snapshot=await state();
    const raw=await page.evaluate(async()=>{
      const gl=document.querySelector('.inta-foundry').getContext('webgl2');
      const debug=gl.getExtension('WEBGL_debug_renderer_info');
      const gpu=debug&&gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
      const frames=[];
      for(let i=0;i<=210;i++)frames.push(await new Promise(requestAnimationFrame));
      return {gpu,width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,frames};
    });
    const after=await state();
    const {frames,...info}=raw;
    const dt=frames.slice(31).map((t,i)=>t-frames[30+i]).sort((a,b)=>a-b);
    const delivered=after.render.frame-snapshot.render.frame;
    assert.ok(delivered>=198,name+' stopped rendering while sampling');
    const measurement={name,...info,rendered:delivered,calls:after.render.calls,triangles:after.render.triangles,studio:after.render.cinema,
      samples:dt.length,hz:dt.length*1000/(frames.at(-1)-frames[30]),medianMs:dt[90],p95Ms:dt[170],maxMs:dt.at(-1)};
    console.log(JSON.stringify(measurement));
    results.push({...measurement,frames});
  };
  await page.goto(process.env.INTA_PINBALL_QA_URL||'http://127.0.0.1:4893/#arcade',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');
  await tap('[data-fleet-deploy]');
  await page.keyboard.down('x');await run('Lantern');await page.keyboard.up('x');
  const dangerBytes=()=>page.evaluate(()=>performance.getEntriesByType('resource').filter(e=>e.name.endsWith('/danger.bin')).map(e=>e.decodedBodySize));
  assert.deepEqual(await dangerBytes(),[]);
  await tap('[data-restart]');await tap('[data-duel]');
  await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).render?.danger==='rigged');
  await page.waitForTimeout(350);
  const base=(await state()).render.frame;
  await page.waitForTimeout(600);
  assert.equal((await state()).render.frame,base,'the setup screen should rest');
  await tap('[data-duel-go]');await page.keyboard.down('x');
  await run('Sunwell, first person');await page.keyboard.up('x');
  await tap('[data-restart]');await tap('[data-duel]');await tap('[data-duel-area="2"]');await tap('[data-duel-go]');
  await page.keyboard.press('v');await page.keyboard.down('x');
  await run('Nightglass, third person');await page.keyboard.up('x');
  await tap('[data-pause]');
  const paused=await state();
  await page.waitForTimeout(600);assert.equal((await state()).render.frame,paused.render.frame);
  await tap('[data-restart]');await tap('[data-walk]');
  await run('Campaign, seven opponents');
  const bodies=await dangerBytes();
  assert.equal(bodies.length,1,'one shared rig request');
  assert.deepEqual(errors,[]);
  await writeFile(dir+(process.env.INTA_BENCH_LABEL||'browser-pacing')+'.json',JSON.stringify({browser:browser.version(),bodies,results},null,2));
}finally{
  await browser.close();
}

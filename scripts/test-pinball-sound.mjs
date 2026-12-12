// Render the foil effects in an offline audio device, then observe the
// active cabinet's real Web Audio output, including pause and mute.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {chromium}=process.env.INTA_PLAYWRIGHT_MODULE?
  await import(pathToFileURL(process.env.INTA_PLAYWRIGHT_MODULE).href):await import('playwright');
const url=process.env.INTA_PINBALL_QA_URL||'http://127.0.0.1:4893/#arcade';
const browser=await chromium.launch({headless:true,channel:process.env.INTA_PINBALL_BROWSER||(process.platform==='win32'?'msedge':undefined)});
try{
  const page=await browser.newPage({viewport:{width:1366,height:922}});
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200));});
  await page.addInitScript(()=>{
    window.devices=[];
    window.AudioContext=class extends AudioContext{
      constructor(...args){
        super(...args);
        window.devices.push(this);
        this.tap=this.createAnalyser();this.tap.fftSize=4096;
      }
      createDynamicsCompressor(){
        const comp=super.createDynamicsCompressor();
        comp.connect(this.tap);return comp;
      }
      loud(){
        const arr=new Float32Array(this.tap.fftSize);this.tap.getFloatTimeDomainData(arr);
        return arr.some(v=>Math.abs(v)>.003);
      }
    };
  });
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForSelector('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');
  const audio=await page.evaluate(async()=>{
    const {playFoil}=await import('./pinball-acoustics.mjs');
    const render=async(kind,x)=>{
      const ctx=new OfflineAudioContext(2,48000,48000);
      playFoil(ctx,ctx.destination,kind,{x:0,z:0,yaw:0,drones:[{type:'danger',x,z:-.1}]});
      const buf=await ctx.startRendering();
      return [0,1].map(i=>{
        const a=buf.getChannelData(i);
        return {energy:a.reduce((s,v)=>s+v*v,0),peak:a.reduce((s,v)=>Math.max(Math.abs(v),s),0)};
      });
    };
    return {left:await render('diving',-3),right:await render('diving',3),
      volley:await render('fan-shot',0),finisher:await render('feather',0),rip:await render('rip',0)};
  });
  assert.ok(audio.left[0].energy>audio.left[1].energy*8);
  assert.ok(audio.right[1].energy>audio.right[0].energy*8);
  for(const {energy,peak} of Object.values(audio).flat())assert.ok(energy>0&&peak<1&&Number.isFinite(peak));
  assert.notEqual(audio.volley[0].energy,audio.finisher[0].energy);
  console.log('Stereo integrals',audio);
  const on=()=>page.waitForFunction(()=>window.devices.some(d=>d.state==='running'&&d.loud()));
  const off=()=>page.waitForFunction(()=>window.devices.length&&window.devices.every(d=>d.state!=='running'));
  const click=s=>page.locator(s).first().click();
  assert.equal(await page.evaluate(()=>devices.length),0);
  await click('[data-arcade-sound]');await on();
  await click('[data-duel]');await click('[data-duel-go]');
  await page.keyboard.down('x');await on();
  await click('[data-pause]');await off();
  await page.keyboard.up('x');await click('[data-start]');
  await page.keyboard.press('c');await on();
  await page.keyboard.down('x');
  await page.evaluate(()=>window.advanceTime(4400));
  await page.keyboard.up('x');
  await page.waitForSelector('[data-duel-retry]');await on();await off();
  await click('[data-duel-retry]');await page.keyboard.down('x');await on();
  await click('[data-arcade-sound]');await off();await page.keyboard.up('x');
  assert.deepEqual(errors,[]);
  console.log('Live duel audio, victory decay, rematch, mute and suspension passed');
}finally{await browser.close();}

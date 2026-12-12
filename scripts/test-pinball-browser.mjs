// Run against the real arcade route. Drive the cabinet with input events and
// its public test clock. Never assign a score, an upgrade or a ship position.
import assert from 'node:assert/strict';
import {deckKey} from '../customer/tests/deck-pilot.mjs';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=process.env.INTA_PLAYWRIGHT_MODULE ?
  await import(pathToFileURL(process.env.INTA_PLAYWRIGHT_MODULE).href) : await import('playwright');
const root='outputs/packet-pinball/';
const url=process.env.INTA_PINBALL_QA_URL||'http://127.0.0.1:4893/#arcade';
await mkdir(root,{recursive:true});
const browser=await chromium.launch({headless:true,channel:process.env.INTA_PINBALL_BROWSER||(process.platform==='win32'?'msedge':undefined)});
const errors=[];
try{
  const page=await browser.newPage({viewport:{width:1400,height:1030}});
  page.setDefaultTimeout(7000);
  page.on('console',m=>{if(['error','warning'].includes(m.type()))console.log(m.type(),m.text().slice(0,650))});
  page.on('pageerror',e=>errors.push(e.message));
  const $=s=>page.locator(s).first();
  const state=async()=>JSON.parse(await page.evaluate(()=>window.render_game_to_text()));
  const shot=async(name,selector='.inta-pinball-cabinet')=>$(selector).screenshot({path:root+name+'.png',timeout:6000});
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForSelector('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');

  await $('[data-weapon=chain]').click();
  await $('[data-fleet-deploy]').click();
  console.log('Started');
  const loadPilot=()=>page.evaluate(()=>{
    const keys=new Set();
    function toggle(key,v){
      if(v===keys.has(key))return;
      if(v)keys.add(key);else keys.delete(key);
      document.querySelector('.inta-pinball-screen canvas').dispatchEvent(new KeyboardEvent(v?'keydown':'keyup',{key,bubbles:true}));
    }
    let frame=0,cradle=0;
    window.clearHeld=()=>keys.clear();window.pilot=(max=15)=>{
      for(let i=0;i<max;i++){
        const s=JSON.parse(window.render_game_to_text());
        if(!s.running||s.phase==='over'||s.deck)return s;
        if(s.phase==='ready'){
          toggle(' ',true);
          window.advanceTime(1030);
          toggle(' ',false);
        }
        const {x,y,vx,vy}=s.ball,p=x+vx*.16;
        // Drop a held cradle, let the ball roll down, then strike again.
        if(y>519&&Math.hypot(vx,vy)<70&&cradle===0)cradle=6;
        const active=cradle===0;
        if(cradle)cradle--;
        toggle('a',active&&y>500&&x>100&&p<224);
        toggle('d',active&&y>500&&x<342&&p>=224);
        toggle('x',s.fleet.departure||y<490||vy<0||s.siege.latched.length>0);
        toggle('c',s.flux>=100&&s.siege.enemies>1);
        if(y>525&&y<630&&vy>0&&Math.abs(p-223)<36&&frame%17===0){toggle('Shift',true);toggle('Shift',false);}
        window.advanceTime(s.phase==='flight'?80:66.667);
        frame++;
        if(s.phase==='flight'||s.fleet.departure||s.siege.commander&&frame%4===0||s.siege.wave===6&&s.siege.enemies>0&&frame%12===0)break;
      }
      return JSON.parse(window.render_game_to_text());
    };
  });
  await loadPilot();
  const marked=new Set(),commanders=new Set(),reloads=[];
  async function redock(wave){
    const record=await page.evaluate(()=>JSON.parse(localStorage.getItem('inta.arcade.relay-fleet.v1')));
    assert.equal(record.wave,wave);
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForSelector('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');
    await loadPilot();
    const button=$('[data-fleet-continue="fleet"]');
    assert.ok((await button.innerText()).includes('Wave '+wave));
    await button.click();
    const s=await state();
    assert.ok(!s.deck);
    assert.equal(s.score,record.score);
    for(const key of ['wave','kills','hull','overload','upgrades'])assert.deepEqual(s.siege[key],record[key],key);
    for(const key of ['captured','index','fuel','armament'])assert.deepEqual(s.fleet[key],record[key],key);
    assert.deepEqual(s.siege.cores.map(c=>c.hp),record.coreHp);
    for(const k of ['tricks','boarding','link','style','capsules','completions','best'])
      assert.deepEqual(s.tour[k],record.counters[k],'redock '+k);
    assert.ok(s.banked>=s.score);
    reloads.push(wave);
    console.log('Redocked',s.fleet.ship,wave,s.score,record.overload,record.coreHp);
  }
  const verifyDocks=process.env.INTA_PINBALL_REDOCK==='1';
  for(let i=0;i<900;i++){
    let s=await page.evaluate(()=>window.pilot());
    const command=s.siege.commander;
    if(command){
      commanders.add(s.siege.wave);
      const stage=command.exposed?'opening':'wings';
      const frame='duel-'+s.siege.wave+'-'+stage;
      if(!marked.has(frame)&&(command.exposed||command.age>1.53)){
        marked.add(frame);
        console.log(frame,command.hp,command.parts.map(p=>p.hp),s.ball.y);
        await shot(frame);
      }
    }
    if(s.deck){
      console.log('Foot mission at',s.siege.wave);
      await shot('foot-'+s.siege.wave);
      await page.keyboard.press('v');
      let held=new Set();
      for(let j=0;j<470&&s.deck;j++){
        const key=deckKey(s.deck);
        for(const old of held)if(key!==old)await page.keyboard.up(old);
        held=new Set([key]);
        await page.keyboard.down(key);await page.keyboard.down('x');
        s=await page.evaluate(()=>{window.advanceTime(45);return JSON.parse(window.render_game_to_text())});
        if(j===27)await shot('foot-firing'+s.siege.wave);
      }
      for(const old of held)await page.keyboard.up(old);
      await page.keyboard.up('x');await page.evaluate(()=>window.clearHeld());
      assert.ok(!s.deck);
      console.log('Fuel returned',s.fleet.fuel);
      if(verifyDocks)await redock(s.siege.wave);
      continue;
    }
    if(s.fleet.aiming){
      console.log('Cannon at',s.fleet.ship);
      await page.keyboard.up('x');
      const choice=s.fleet.visit||s.fleet.forwardOnly?null:s.fleet.index===0?'ArrowLeft':'ArrowRight';
      if(choice)await page.keyboard.down(choice);
      await page.evaluate(()=>window.advanceTime(75));
      if(choice)await page.keyboard.up(choice);
      await shot('cannon'+s.fleet.index+(s.fleet.visit?'return':s.fleet.forwardOnly?'next':''));
      await page.keyboard.down('Space');await page.evaluate(()=>window.advanceTime(840));await page.keyboard.up('Space');
      await page.evaluate(()=>window.advanceTime(56));
      s=await state();
      await page.keyboard.down('x');
      if(!s.fleet.aiming){await page.evaluate(()=>window.advanceTime(810));await shot('transit'+s.fleet.index+(s.fleet.visit?'return':s.fleet.forwardOnly?'next':''));}
    }
    if(s.fleet.visit&&!marked.has(s.fleet.ship)){
      marked.add(s.fleet.ship);console.log('tender',s.fleet.ship,s.siege.stage);
      await shot('deck'+s.fleet.ship);
    }
    let name=s.phase==='flight'?'flight'+s.fleet.index:s.phase==='over'?'end':s.siege.stage==='draft'?'draft'+s.siege.wave:s.siege.enemies>=2?'combat'+s.siege.wave:s.fleet.departure?'gate'+s.fleet.index:'';
    if(name&&!marked.has(name)){
      marked.add(name);console.log(i,name,s.score,s.siege.stage,s.siege.kills);
      if(!name.startsWith('draft')||name==='draft1')await shot('run-'+name);
    }
    if(!s.running){
      if(s.siege.stage==='draft'){
        if(process.env.INTA_PINBALL_REFIT==='1'&&s.siege.wave===1){
          const old=s.siege.choices;
          assert.equal(s.refit.length,3);
          assert.ok(s.refit.every(c=>c.ball&&c.suit&&c.rank===1));
          await page.keyboard.press('ArrowRight');
          assert.equal(await page.evaluate(()=>document.activeElement.dataset.upgrade),old[1]);
          await page.keyboard.press('ArrowUp');
          assert.equal(await page.evaluate(()=>document.activeElement.dataset.upgrade),old[0]);
          assert.equal(await $('[data-redraft]').count(),1,'Earned contract redraw');
          for(const [width,height] of [[320,690],[390,844],[844,390],[680,510],[1024,740],[1400,1030]]){
            await page.setViewportSize({width,height});
            await page.waitForTimeout(215);
            await shot('workbench-'+width,'.inta-pinball-screen');
            const layout=await $('.inta-refit').evaluate(root=>[root,...root.querySelectorAll('button,.inta-refit-powers,.inta-refit-grade')].map(el=>({
              tag:el.className||el.nodeName,clipX:el.scrollWidth-el.clientWidth,clipY:el.scrollHeight-el.clientHeight
            })));
            console.log('Workbench',width,JSON.stringify(layout.filter(el=>el.clipY>2||el.clipX>2)));
            assert.ok(layout.every(el=>el.clipX<=2),'Horizontal spill at '+width);
            assert.ok(layout.every(el=>el.clipY<=2),'Vertical spill at '+width);
          }
          await page.keyboard.press('r');
          s=await state();
          assert.equal(s.refit.length,3);
          assert.ok(s.refit.every(c=>!old.includes(c.key)));
          assert.equal(await $('[data-redraft]').count(),0);
          await page.keyboard.press('r');
          assert.deepEqual((await state()).siege.choices,s.siege.choices);
          await shot('workbench-redraw','.inta-pinball-screen');
        }
        const key=['capacitor','feed','escort','shield','shatter'].find(k=>s.siege.choices.includes(k))??s.siege.choices[0];
        await page.evaluate(()=>window.clearHeld());
        await $('[data-upgrade='+key+']').click();
        if(verifyDocks&&s.siege.wave===3)await redock(4);
      }else break;
    }
  }
  const result=await state();
  console.log('Final',result);
  assert.equal(result.siege.stage,'victory');
  assert.equal(result.siege.wave,6);
  assert.deepEqual([...commanders],[2,4,6]);
  if(verifyDocks)assert.deepEqual(reloads,[2,4,6]);
  assert.equal(result.fleet.captured.length,2);
  assert.ok(result.fleet.captured.every(n=>n>0));
  assert.equal(result.fleet.fuel,5);
  assert.equal(result.view,'track');
  assert.equal(result.result.stats.boarding.wave,6);
  assert.equal(result.result.stats.boarding.sorties,2);
  assert.equal(result.result.place,1);
  assert.equal(result.banked,result.score);
  await page.waitForTimeout(500);
  await shot('report-home','.inta-pinball-screen');
  for(const pageNo of [1,2,3]){
    await page.keyboard.press('ArrowRight');
    assert.equal(await $('[data-page-no="'+pageNo+'"]').getAttribute('aria-pressed'),'true');
    await shot('report-'+pageNo,'.inta-pinball-screen');
  }
  await page.keyboard.press('ArrowRight');
  assert.equal(await $('[data-page-no="0"]').getAttribute('aria-pressed'),'true');
  if(process.env.INTA_PINBALL_REPORT==='1'){
    for(const [width,height] of [[320,690],[390,844],[844,390],[680,510],[1024,740],[1400,1030]]){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(145);
      for(let i=0;i<4;i++){
        await $('[data-page-no="'+i+'"]').click();
        const layout=await $('.inta-results').evaluate(root=>[root,...root.querySelectorAll('button,.inta-results-stack,.inta-results-readout,.inta-results-score')].map(el=>({
          tag:el.className||el.nodeName,clipX:el.scrollWidth-el.clientWidth,clipY:el.scrollHeight-el.clientHeight
        })));
        console.log('Report',width,i,JSON.stringify(layout.filter(el=>el.clipY>2||el.clipX>2)));
        await shot('report-'+width+'-'+i,'.inta-pinball-screen');
        assert.ok(layout.every(el=>el.clipY<=2&&el.clipX<=2),'Clipped report at '+width+', page '+i);
      }
    }
    await $('[data-station]').click();
    assert.equal((await state()).station.earned,result.score);
    await $('[data-install="drive"]').click();
    await $('[data-port-exit]').click();
    assert.equal((await state()).result.stats.shots,result.siege.shots);
    await $('[data-again]').click();
    const again=await state();
    assert.equal(again.fit.drive,1);assert.equal(again.fleet.armament,'chain');
    assert.equal(again.siege.wave,1);assert.equal(again.fleet.index,0);
    assert.equal(again.running,true);assert.ok(!again.result);
    await page.keyboard.press('p');
  }

  if(process.env.INTA_PINBALL_SHIPYARD==='1'){
    await $('[data-station]').click();
    const station=(await state()).station;
    assert.equal(station.earned,result.score);
    console.log('Meridian opening balance',station.points);
    for(const [wing,ids] of [[0,['drive','chamber','hot','ram']],[1,['keel','chrono']],[2,['guard','rush']],[3,['scope','scope','scope','cargo','rank','nova','forge','relay']]]){
      await $('[data-wing="'+wing+'"]').click();
      for(const id of ids){
        await $('[data-module="'+id+'"]').click();
        await $('[data-install="'+id+'"]').click();
      }
    }
    await page.waitForTimeout(450);
    await shot('meridian-yard','.inta-pinball-screen');
    await $('[data-module="nova"]').click();
    await $('[data-berth="0"]').click();
    assert.deepEqual((await state()).station.routes,[0,3]);
    await $('[data-berth="2"]').click();
    const kit=(await state()).station;
    assert.deepEqual(kit.routes,[2,3]);
    console.log('Dock plans',kit);
    for(const [id,name] of [[2,'Aster'],[3,'Ember']]){
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForSelector('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');
      await $('[data-raid]').click();
      assert.deepEqual((await state()).fit,kit.levels);
      assert.equal((await state()).siege.hull,112);
      await page.keyboard.press(id===2?'ArrowLeft':'ArrowRight');
      await page.evaluate(()=>window.advanceTime(72));
      assert.equal((await state()).fleet.course,id===2?-1:1);
      await shot('meridian-'+name+'-cannon');
      const launch=async()=>{
        await page.keyboard.down('Space');await page.evaluate(()=>window.advanceTime(826));await page.keyboard.up('Space');
        await page.evaluate(()=>window.advanceTime(880));await shot('meridian-'+name+'-'+(await state()).fleet.ship+'-transfer');
        return page.evaluate(()=>{
          for(let i=0;i<100;i++){
            const s=JSON.parse(window.render_game_to_text());
            if(s.phase!=='flight'||s.fleet.aiming)return s;
            window.advanceTime(62);
          }
        });
      };
      let s=await launch();
      assert.equal(s.fleet.ship,name);
      await shot('meridian-'+name+'-raid');
      s=await page.evaluate(()=>{
        const keys=new Set();
        function hold(key,v){
          if(v===keys.has(key))return;
          if(v)keys.add(key);else keys.delete(key);
          document.querySelector('.inta-pinball-screen canvas').dispatchEvent(new KeyboardEvent(v?'keydown':'keyup',{key,bubbles:true}));
        }
        for(let i=0;i<1100;i++){
          const s=JSON.parse(window.render_game_to_text());
          if(s.fleet.aiming||!s.running){for(const key of keys)hold(key,false);return s;}
          const {x,y,vx}=s.ball;
          hold('x',true);hold('a',y>510&&x+vx*.15<223);hold('d',y>510&&x+vx*.15>=223);
          if(s.phase==='ready'){hold(' ',true);window.advanceTime(940);hold(' ',false);}
          window.advanceTime(50);
        }
        return JSON.parse(window.render_game_to_text());
      });
      console.log(name,'mission',s.fleet.visit,'aiming',s.fleet.aiming);
      assert.equal(s.fleet.visit.success,true);
      assert.equal(s.fleet.captured[id%2],0);
      s=await launch();
      assert.equal(s.fleet.ship,'Lantern');
      assert.ok(s.fleet.captured[id%2]>0);
      assert.equal(s.echoes,2);
      assert.equal(s.siege.overload,3);
      console.log(name,'home',s.fleet.captured,s.siege.overload,s.echoes);
      await shot('meridian-'+name+'-home');
      await page.keyboard.press('p');
    }
  }

  // A tap may begin and end between simulation frames on a phone.
  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  mobile.on('pageerror',e=>errors.push(e.message));
  await mobile.goto(url,{waitUntil:'domcontentloaded'});
  await mobile.waitForSelector('.inta-pinball-cabinet[data-view=track][data-engine=rapier]');
  await mobile.locator('[data-raid]').tap();
  await mobile.locator('[data-hold=left]').first().tap();
  await mobile.waitForFunction(()=>JSON.parse(window.render_game_to_text()).fleet.course===-1);
  await mobile.locator('.inta-pinball-cabinet').screenshot({path:root+'raid-touch.png'});
  assert.deepEqual(errors,[]);
  console.log('Campaign and touch targeting passed');
}finally{await browser.close()}

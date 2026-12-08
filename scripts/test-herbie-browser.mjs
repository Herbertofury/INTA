import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const {chromium} = process.env.INTA_PLAYWRIGHT_MODULE ?
  await import(pathToFileURL(process.env.INTA_PLAYWRIGHT_MODULE).href) : await import('playwright');

const output = 'outputs/flagship-execution/';
const runtime = 'outputs/flagship-upstream/free-roam-runtime/';
const manifest = JSON.parse(await readFile(runtime+'manifest.json','utf8'));
const sharedChunks = manifest.files.some(file => /inta-[a-f0-9]{20}-herbie\.bin$/.test(file.path));
const defaultChunks = manifest.files.filter(file => /bug_hrb_1969-web\.part\d+\.bin$/.test(file.path)).length;
const modelChunk = /(?:bug_hrb_1969-web\.part\d+|inta-[a-f0-9]{20}-herbie)\.bin$/u;
const testHerbie = sharedChunks || defaultChunks > 0;
const gamePath = manifest.files.find(({path}) => /^assets\/Game-/.test(path)).path;
const base = process.env.INTA_HERBIE_QA_URL || 'http://127.0.0.1:4211/';
const liveRadio = process.env.INTA_HERBIE_TEST_INTERNET_RADIO === '1';
const webgl = process.env.INTA_HERBIE_TEST_WEBGL === '1';
const localArgs = process.platform === 'win32' ? ['--enable-gpu','--use-angle=d3d11'] : [];
await mkdir(output,{recursive:true});
const browser = await chromium.launch({channel:process.env.INTA_HERBIE_BROWSER || 'msedge',args:localArgs});
try {
  for (const mobile of [false,true]) {
    const page = await browser.newPage({viewport:mobile ? {width:390,height:844} : {width:1440,height:960},isMobile:mobile,hasTouch:mobile});
    page.setDefaultTimeout(14500);
    if (webgl) await page.addInitScript(() => { Object.defineProperty(navigator,'gpu',{value:undefined}); });
    await page.addInitScript(() => {
      const RealDate = Date;
      const now = Date.now();
      const offset = Math.floor(now / 240000) * 240000 + 18000 - now;
      window.Date = class extends RealDate {
        constructor(...args) {super(...(args.length ? args : [RealDate.now()+offset]));}
        static now() {return RealDate.now()+offset;}
      };
    });
    const errors = [];
    let transfer = 0;
    page.on('pageerror', error => { errors.push(String(error)); console.log(String(error)); });
    page.on('console', message => { if (message.type() === 'error') { errors.push(message.text()); console.log(message.text()); } });
    page.on('response', response => { if (modelChunk.test(response.url()) && response.ok()) transfer++; });
    const tag = 'herbie-' + (webgl ? 'webgl-' : '') + (mobile ? 'mobile' : 'desktop') + '-';
    await page.goto(new URL('#free-roam',base).href);
    const iframe = page.locator('iframe[title="INTA Free Roam world"]');
    const frame = iframe.contentFrame();
    const canvas = frame.locator('.js-canvas');
    const state = () => canvas.evaluate(() => JSON.parse(window.render_game_to_text()));
    const capture = label => iframe.screenshot({path:output+tag+label+'.png'});
    const checkTailLenses = async (sampling = false) => {
      const result = await canvas.evaluate((_, sampling) => {
        const {left,right,leftReference,rightReference} = qaGame.world.visualVehicle.boostTrails;
        const placements = [[leftReference,left,'L'],[rightReference,right,'R']].map(([reference,trail,side]) => {
          const fixture = reference.parent.getObjectByName(`bug_taillight_us_${side}_glass`);
          const glass = fixture.children.find(part => part.isMesh && /^bug_ta(?:il|li)light_us_glass_R[LR]/u.test(part.material.name));
          glass.geometry.computeBoundingBox();
          const middle = glass.localToWorld(glass.geometry.boundingBox.getCenter(reference.position.clone()));
          const emitter = reference.getWorldPosition(reference.position.clone());
          const sample = trail.dataTexture.source.data.data;
          return {lens:glass.material.name,offset:emitter.distanceTo(middle),
            sampleGap:sampling ? emitter.distanceTo(middle.set(sample[0],sample[1],sample[2])) : 0,
            visible:sampling ? sample[3]>0 : true};
        });
        return {placements,separation:leftReference.position.distanceTo(rightReference.position)};
      },sampling);
      assert.ok(result.separation>1 && result.separation<1.2,JSON.stringify(result));
      assert.ok(result.placements.every(item=>item.visible&&item.offset<.08&&item.sampleGap<.06),JSON.stringify(result));
      return result;
    };
    const profile = () => canvas.evaluate(() => new Promise(resolve => {
      const frames = [];
      let previous;
      function measure(now) {
        if (previous !== undefined) frames.push(now - previous);
        previous = now;
        if (frames.length < 140) requestAnimationFrame(measure);
        else {
          frames.sort((a,b) => a - b);
          resolve({p50Ms:frames[Math.floor(frames.length*.5)],p95Ms:frames[Math.floor(frames.length*.95)]});
        }
      }
      requestAnimationFrame(measure);
    }));
    const connectGame = () => canvas.evaluate(async (_, gamePath) => {
      window.qaGame = Object.values(await import('./'+gamePath)).map(item => item?.getInstance?.()).find(item => item?.physicalVehicle);
    },gamePath);
    const start = async () => {
      await frame.getByRole('button',{name:'Start exploring'}).click({timeout:60000});
      await frame.locator('html.input-filter-wandering').waitFor();
      await connectGame();
    };
    await start();
    const closeHint = page.getByRole('button',{name:'Close companion speech bubble'});
    if (await closeHint.isVisible()) await closeHint.click();
    const renderer = await canvas.evaluate(() => qaGame.rendering.renderer.backend.isWebGLBackend ? 'WebGL' : 'WebGPU');
    if (webgl) assert.equal(renderer,'WebGL');
    const initial = await state();
    assert.equal(initial.region.id,'mainland');
    assert.equal(initial.perspective.mode,'overhead');
    assert.equal(transfer,0);
    const originalFrames = await profile();
    const view = () => frame.getByRole('button',{name:/Camera: .*Change view/});
    if (!mobile) {
      const worldMenu = frame.getByRole('button',{name:'World menu',exact:true});
      await worldMenu.click();
      await frame.locator('.js-navigation-item[data-name="options"]').click();
      await frame.locator('[data-inta-camera-select]').selectOption('photo');
      await frame.locator('.js-menu .js-close').click();
      const photo = frame.getByRole('button',{name:'Take photo',exact:true});
      await photo.waitFor();
      const [download] = await Promise.all([page.waitForEvent('download'),photo.click()]);
      await download.saveAs(output+'herbie-qa-photo.png');
      assert.equal((await state()).perspective.mode,'photo');
      await view().click();
      assert.equal((await state()).perspective.mode,'overhead');
    }
    await view().click();
    await page.waitForTimeout(350);
    assert.equal((await state()).perspective.mode,'chase');
    await capture('original-chase');
    await view().click();
    assert.equal((await state()).perspective.mode,'cockpit');

    if (testHerbie) {
      const choose = frame.getByRole('button',{name:'Drive Herbie',exact:true});
      const started = performance.now();
      await choose.click();
      await frame.getByRole('button',{name:'Original car',exact:true}).waitFor({timeout:110000});
      console.log(JSON.stringify({mobile,vehicleReadyMs:Math.round(performance.now()-started)}));
      if (sharedChunks) assert.ok(transfer > 0);
      else assert.equal(transfer,defaultChunks);
      assert.equal((await state()).vehicle.model,'1969 Herbie');
      await checkTailLenses();
      assert.equal((await state()).vehicle.tires.length,4);
      assert.ok((await state()).vehicle.tires.every(tire=>/^bug_tire_15x4_gy_/.test(tire.model)&&Math.abs(tire.radius-.3415)<.0001));
      await canvas.evaluate(() => {
        qaGame.physicalVehicle.moveTo({x:39.53,y:1.06,z:37.82},Math.PI);
      });
      await page.waitForTimeout(600);
      assert.equal((await state()).vehicle.mirrors,2);
      await capture('cockpit');
      const cockpitFrames = await profile();
      console.log(JSON.stringify({mobile,cockpitFrames}));
      await frame.getByRole('button',{name:'Radio',exact:true}).click();
      const radio = frame.getByRole('dialog',{name:'Herbie’s FM radio'});
      await radio.waitFor();
      await radio.getByRole('button',{name:'Power on'}).click();
      await radio.locator('[data-radio-tuning]').fill('101.1');
      const radioSample = await readFile('outputs/flagship-upstream/herbie-runtime/radio-snow.ogg');
      await radio.locator('[data-radio-files]').setInputFiles({
        name:'QA local audio.ogg', mimeType:'audio/ogg', buffer:radioSample,
      });
      await radio.getByText('QA local audio.ogg',{exact:true}).waitFor();
      await radio.getByText('Tracks saved on this device.',{exact:true}).waitFor();
      await radio.locator('[data-radio-store]').check();
      await radio.locator('[data-radio-preset="0"]').click();
      await radio.locator('[data-radio-store]').uncheck();
      await radio.locator('[data-radio-tuning]').fill('88.1');
      await radio.locator('[data-radio-preset="0"]').click();
      assert.equal((await state()).vehicle.radio.frequency,101.1);
      if (!mobile && liveRadio) {
        await radio.locator('[data-radio-tuning]').fill('98.5');
        await radio.getByText('Add an internet station',{exact:true}).click();
        await radio.getByLabel('Station name').fill('Radio Paradise Main Mix');
        await radio.getByLabel('HTTPS audio stream').fill('https://stream.radioparadise.com/mp3-128');
        await radio.getByRole('button',{name:'Save to this frequency'}).click();
        await radio.getByText('Radio Paradise Main Mix',{exact:true}).waitFor();
        for (let attempt = 0; attempt < 40 && !(await state()).vehicle.radio.playing; attempt++) await page.waitForTimeout(150);
        assert.equal((await state()).vehicle.radio.playing,true);
        await radio.getByRole('button',{name:'Next station',exact:true}).click();
        assert.equal((await state()).vehicle.radio.frequency,101.1);
      }
      await capture('radio');
      await radio.getByRole('button',{name:'Close radio'}).click();
      if (!mobile) {
        const partPoint = name => canvas.evaluate((element, nodeName) => {
          const camera = qaGame.view.camera;
          const part = qaGame.scene.getObjectByName('Herbie').getObjectByName(nodeName);
          const Vector3 = camera.position.constructor;
          const coords = part.getWorldPosition(new Vector3()).project(camera);
          return {x:(coords.x + 1) * element.clientWidth / 2,y:(1 - coords.y) * element.clientHeight / 2};
        }, name);
        const clickPart = async name => canvas.click({position:await partPoint(name)});
        await clickPart('bug_radio_knobs_tune');
        const dial = (await state()).vehicle.radio.frequency;
        assert.equal(dial,101.3);
        await canvas.hover({position:await partPoint('bug_radio_knobs_tune')});
        await page.mouse.wheel(0,-90);
        for (let attempt = 0; attempt < 10 && (await state()).vehicle.radio.frequency === dial; attempt++) await page.waitForTimeout(80);
        assert.equal((await state()).vehicle.radio.frequency,101.5);
        await clickPart('bug_controls_dashboard_wiper_knob');
        assert.equal((await state()).vehicle.wipers,true);
        await page.waitForTimeout(320);
        await capture('wipers');
        await clickPart('bug_controls_dashboard_wiper_knob');
        assert.equal((await state()).vehicle.wipers,false);
        assert.ok((await state()).vehicle.lighting.originalGlowMaterials >= 8);
        await clickPart('bug_controls_dashboard_light_knob');
        assert.equal((await state()).vehicle.lighting.headlights,1);
        await canvas.focus();
        await page.keyboard.press('BracketLeft');
        assert.equal((await state()).vehicle.lighting.indicator,-1);
        await page.keyboard.press('BracketLeft');
        await page.keyboard.press('u');
        for (let attempt = 0; attempt < 32 && (await state()).vehicle.ragtop < 0.999; attempt++) await page.waitForTimeout(150);
        assert.equal((await state()).vehicle.ragtop,1);
        await capture('ragtop-open');
        await canvas.focus();
        await page.keyboard.press('u');
        assert.match(await frame.locator('[data-inta-perspective-status]').textContent(),/Closing the ragtop/);
        for (let attempt = 0; attempt < 32 && (await state()).vehicle.ragtop > 0; attempt++) await page.waitForTimeout(150);
        assert.equal((await state()).vehicle.ragtop,0);
        await frame.getByRole('button',{name:'Radio',exact:true}).click();
        await radio.locator('[data-radio-preset="0"]').click();
        await radio.getByRole('button',{name:'Close radio'}).click();
      }
      for (const id of ['hood','bumper','overhead']) {
        await view().click();
        await page.waitForTimeout(70);
        assert.equal((await state()).perspective.mode,id);
      }
      await capture('exterior');
      if (!mobile) {
        await canvas.focus();
        await page.keyboard.press('u');
        for (let attempt = 0; attempt < 32 && (await state()).vehicle.ragtop < 0.999; attempt++) await page.waitForTimeout(150);
        assert.equal((await state()).vehicle.ragtop,1);
        await capture('ragtop-exterior');
        await canvas.focus();
        await page.keyboard.press('u');
      }
      const herbieFrames = await profile();
      console.log(JSON.stringify({mobile,originalFrames,herbieFrames}));
      if (!mobile) {
        await canvas.focus();
        const before = await state();
        await page.keyboard.down('w');
        await page.waitForTimeout(1000);
        await page.keyboard.up('w');
        const after = await state();
        assert.ok(Math.abs(after.position[0]-before.position[0]) > 1);
        assert.ok(after.vehicle.odometer.meters > before.vehicle.odometer.meters + 1);
        await page.keyboard.press('b',{delay:440});
        const approach = (await state()).garage.location;
        await canvas.evaluate((_, [x,y,z]) => qaGame.physicalVehicle.moveTo({x,y:y+1.06,z:z+2.35},Math.PI/2),approach);
        await canvas.focus();
        await page.keyboard.down('w');
        const garage = frame.getByRole('dialog',{name:'INTA Paintworks'});
        try { await garage.waitFor(); } finally { await page.keyboard.up('w'); }
        await garage.getByRole('button',{name:'INTA Green',exact:true}).click();
        assert.equal((await state()).garage.paint,'inta-green');
        await garage.getByRole('button',{name:'Boost',exact:true}).click();
        const boostHex = garage.getByRole('textbox',{name:'Hex color'});
        await boostHex.fill('#00bfff');
        await boostHex.press('Tab');
        assert.equal((await state()).vehicle.lighting.boostColor,'#00bfff');
        await capture('paintworks');
        await garage.getByRole('button',{name:'Apply changes',exact:true}).click();
        assert.equal((await state()).garage.paint,'inta-green');
        await canvas.evaluate(() => qaGame.physicalVehicle.moveTo({x:39.53,y:1.06,z:37.82},Math.PI));
        await page.waitForTimeout(700);
        await canvas.focus();
        await page.keyboard.down('w');
        await page.keyboard.down('Shift');
        try {
          for(let attempt=0;attempt<18&&!(await state()).garage.boostTrail;attempt++) await page.waitForTimeout(80);
          const boosted=await state();
          assert.equal(boosted.garage.boostTrail,true);
          assert.ok(boosted.vehicle.lighting.boostBrightness>0);
          assert.equal(boosted.vehicle.lighting.boostColor,'#00bfff');
          console.log(JSON.stringify({herbieBoostLenses:await checkTailLenses(true)}));
          await capture('boost');
        } finally {
          await page.keyboard.up('Shift');
          await page.keyboard.up('w');
        }
        const trailJump = await canvas.evaluate(async () => {
          const item = qaGame.world.visualVehicle.boostTrails.left;
          const data = item.dataTexture.source.data.data;
          const before = Array.from(data).some((value,index) => index % 4 === 3 && value > 0);
          const {x,y,z} = qaGame.physicalVehicle.position;
          qaGame.physicalVehicle.moveTo({x:x-30,y,z},Math.PI);
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return {before,after:Array.from(data).some((value,index) => index > 3 && index % 4 === 3 && value > 0)};
        });
        assert.deepEqual(trailJump,{before:true,after:false});
      }
    }

    await canvas.evaluate(() => qaGame.physicalVehicle.moveTo({x:44,y:1.06,z:47},Math.PI));
    await page.waitForTimeout(700);
    await frame.getByRole('button',{name:'Exit vehicle',exact:true}).click();
    await page.waitForTimeout(380);
    assert.equal((await state()).perspective.mode,'walking', await frame.locator('[data-inta-perspective-status]').textContent());
    const walking = await state();
    if (!mobile) {
      await canvas.focus();
      await page.keyboard.down('w');
      await page.waitForTimeout(320);
      await page.keyboard.up('w');
      const walked = await state();
      assert.ok(Math.hypot(walked.position[0]-walking.position[0],walked.position[2]-walking.position[2]) > .45);
      await page.keyboard.down('Control');
      await page.waitForTimeout(200);
      const crouched = await state();
      assert.equal(crouched.perspective.crouched,true);
      assert.ok(crouched.perspective.camera[1] < walked.perspective.camera[1] -.3);
      await page.keyboard.up('Control');
      await page.waitForTimeout(200);
      assert.equal((await state()).perspective.crouched,false);
      const y = walked.position[1];
      await page.keyboard.down('Space');
      await page.waitForTimeout(190);
      assert.ok((await state()).position[1] > y+.11);
      await page.keyboard.up('Space');
      await page.waitForTimeout(800);
      await canvas.click({position:{x:360,y:190}});
      for(let attempt=0;attempt<12&&!(await state()).perspective.locked;attempt++)await page.waitForTimeout(50);
      assert.equal((await state()).perspective.locked,true);
      const yaw=(await state()).perspective.yaw;
      await page.mouse.move(510,218,{steps:4});
      for(let attempt=0;attempt<12&&(await state()).perspective.yaw===yaw;attempt++)await page.waitForTimeout(50);
      assert.notEqual((await state()).perspective.yaw,yaw);
      await canvas.evaluate(()=>document.exitPointerLock());
      for(let attempt=0;attempt<12&&(await state()).perspective.locked;attempt++)await page.waitForTimeout(50);
      assert.equal((await state()).perspective.locked,false);
    }
    await capture('walking');
    if (mobile) {
      const before = (await state()).position;
      const forward = frame.getByRole('button',{name:'Walk forward',exact:true});
      await forward.waitFor();
      const point = await forward.boundingBox();
      const cdp = await page.context().newCDPSession(page);
      const input = {x:point.x+point.width/2,y:point.y+point.height/2};
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[input]});
      await page.waitForTimeout(360);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      const after = (await state()).position;
      assert.ok(Math.hypot(after[0]-before[0],after[2]-before[2]) > .4, JSON.stringify({after,before}));
    }
    await frame.getByRole('button',{name:'Enter vehicle',exact:true}).click();
    assert.equal((await state()).perspective.walking,false);
    if (testHerbie && !mobile) {
      await canvas.evaluate(() => qaGame.physicalVehicle.moveTo({x:45,y:1.06,z:46},Math.PI));
      await page.waitForTimeout(450);
      await frame.getByRole('button',{name:'Exit vehicle',exact:true}).click();
      await canvas.focus();
      await page.keyboard.down('w');
      await page.waitForTimeout(1400);
      await page.keyboard.up('w');
      const before = await canvas.evaluate(() => qaGame.physicalVehicle.position.toArray());
      await frame.getByRole('button',{name:'Call Herbie',exact:true}).click();
      await frame.getByRole('button',{name:'Stay here',exact:true}).waitFor();
      await page.waitForTimeout(1400);
      const after = await canvas.evaluate(() => qaGame.physicalVehicle.position.toArray());
      assert.ok(Math.hypot(after[0]-before[0],after[2]-before[2])>.6,JSON.stringify({before,after}));
      await frame.getByRole('button',{name:'Stay here',exact:true}).click();
      await capture('called');
      await canvas.focus();
      await page.keyboard.press('r');
      await frame.getByRole('button',{name:'Exit vehicle',exact:true}).waitFor();
      assert.equal((await state()).perspective.walking,false);
    }
    if (testHerbie) {
      await frame.getByRole('button',{name:'Original car',exact:true}).click();
      await canvas.evaluate(() => {
        const vehicle = qaGame.world.visualVehicle;
        const {leftReference,rightReference} = vehicle.boostTrails;
        if(leftReference.parent!==vehicle.parts.chassis||rightReference.parent!==vehicle.parts.chassis||
          JSON.stringify(leftReference.position.toArray())!==JSON.stringify([-1.28,.1,-.55])||
          JSON.stringify(rightReference.position.toArray())!==JSON.stringify([-1.28,.1,.55]))throw Error('Original boost emitters did not return to their stock positions');
      });
    }
    assert.equal((await state()).vehicle,undefined);
    if (testHerbie) {
      const savedMileage = await canvas.evaluate(() => Number(localStorage.getItem('inta:free-roam:beetle-odometer')));
      await view().click();
      await page.reload();
      await start();
      assert.equal((await state()).perspective.mode,'chase');
      await frame.getByRole('button',{name:'Drive Herbie',exact:true}).click();
      await frame.getByRole('button',{name:'Radio',exact:true}).click({timeout:30000});
      const reloaded = frame.getByRole('dialog',{name:'Herbie’s FM radio'});
      await reloaded.getByText('QA local audio.ogg',{exact:true}).waitFor();
      assert.ok((await state()).vehicle.odometer.meters >= savedMileage);
      await reloaded.getByRole('button',{name:'Close radio'}).click();
      if (!mobile) {
        const worldMenu = frame.getByRole('button',{name:'World menu',exact:true});
        await worldMenu.click();
        await frame.locator('.js-navigation-item[data-name="options"]').click();
        await frame.locator('[data-inta-camera-select]').selectOption('overhead');
        const editions = frame.locator('[data-inta-vehicle]');
        const options = await editions.locator('option').evaluateAll(rows => rows.map(option => [option.value,option.label]));
        assert.ok(options.length >= 1);
        for (const [key,name] of [...options.slice(1),options[0]]) {
          await editions.selectOption(key);
          for (let attempt = 0; attempt < 120 && (await state()).vehicle.model !== name; attempt++) await page.waitForTimeout(250);
          assert.equal((await state()).vehicle.model,name);
          await checkTailLenses();
          await frame.locator('.js-menu .js-close').click();
          assert.equal(await frame.getByRole('button',{name:'Radio',exact:true}).isVisible(),key !== 'bug_hrb_1997');
          assert.equal((await state()).garage.paint,key === 'bug_hrb_1969' ? 'inta-green' : 'factory');
          if (key === 'bug_hrb_2005') {
            const equipment = await canvas.evaluate(() => {
              const model = qaGame.scene.getObjectByName('Herbie');
              return ['FL','FR','RL','RR'].every(corner => model.getObjectByName('bug_tire_15x4_gy_'+corner));
            });
            assert.equal(equipment,true);
            assert.deepEqual((await state()).vehicle.lighting.eyelids,[0,0]);
            await canvas.focus();
            await page.keyboard.press('Shift+BracketLeft');
            for (let attempt = 0; attempt < 15 && (await state()).vehicle.lighting.eyelids[0] < 1; attempt++) await page.waitForTimeout(75);
            assert.deepEqual((await state()).vehicle.lighting.eyelids,[1,0]);
            await capture('eyelid');
            await page.keyboard.press('Shift+BracketLeft');
            for (let attempt = 0; attempt < 15 && (await state()).vehicle.lighting.eyelids[0] > 0; attempt++) await page.waitForTimeout(75);
            assert.deepEqual((await state()).vehicle.lighting.eyelids,[0,0]);
          }
          await capture(key);
          await worldMenu.click();
          await frame.locator('.js-navigation-item[data-name="options"]').click();
        }
        await frame.locator('.js-menu .js-close').click();
        console.log(JSON.stringify({vehicleSwitching:options.map(([,name]) => name)}));
        const crossing = async (label,region) => {
          await frame.getByRole('button',{name:'World map',exact:true}).click();
          await Promise.all([
            page.waitForEvent('framenavigated',{timeout:60000,predicate:child => child.url().includes('/free-roam/') &&
              (new URL(child.url()).searchParams.get('region') ?? 'mainland') === region}),
            frame.getByRole('button',{name:label,exact:true}).click(),
          ]);
          await frame.locator('html.input-filter-wandering').waitFor({timeout:60000});
          await frame.getByRole('button',{name:'Original car',exact:true}).waitFor({timeout:60000});
          const destination = await state();
          assert.equal(destination.region.id,region);
          assert.equal(destination.vehicle.model,'1969 Herbie');
          assert.ok(destination.vehicle.odometer.meters >= savedMileage);
          assert.equal(destination.garage.paint,'inta-green');
        };
        await crossing('Travel to Juniper Coast','juniper-coast');
        await capture('juniper-arrival');
        await crossing('Return to mainland','mainland');
        console.log(JSON.stringify({crossings:['juniper-coast','mainland'],car:'1969 Herbie'}));
      }
    }
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({mobile,renderer,transfer,initial:initial.position,walking:walking.position,final:(await state()).perspective,errors}));
    await page.close();
  }
} finally {
  await browser.close();
}

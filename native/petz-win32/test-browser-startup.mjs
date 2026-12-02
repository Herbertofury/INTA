import {createReadStream, existsSync, statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {extname, join} from 'node:path';

const [root, originalExe, playwrightPackage, chrome, mode = 'main'] = process.argv.slice(2);
if (!root || !originalExe || !playwrightPackage || !chrome || !/^[a-z0-9-]+$/u.test(mode))
  throw new Error('Pass the build directory, original executable, Playwright package and Chrome binary.');
const {chromium} = createRequire(import.meta.url)(playwrightPackage);
const build = join(root, 'web/recomp');
const artifacts = join(root, 'playwright');
const gameName = 'Petz 5.exe';
const profileName = 'profile-' + mode;
const digest = '908052f1321f70533e1369c748c92462da24089af6b1fd97939a2b2caa6872ab';
const manifest = [{id: 'catz5', title: 'Petz 5', executable: gameName}];
const auxiliary = ['Adoption Center.env', 'Alley Cat.cat', 'Auto-Rolling Ball.toy', 'Family Room.env', 'Editor.env'];
const resources = ['Intro Retail.dll', 'Catz 5 Rez.dll', 'Dogz 5 Rez.dll', 'Petz 5 Rez.dll',
  'Catz 5 Snd.dll', 'Dogz 5 Snd.dll', 'Petz 5 Snd.dll', 'petzsplash.txt', 'catzsplash.txt', 'dogzsplash.txt'];
const originals = originalExe.replace(/[\\/]CATZ5PETZ5[\\/][^\\/]+$/iu, '/Extracted');
const supplemental = new Map([
  ...auxiliary.map(name => [name, join(root, 'aux-media', name)]),
  ...resources.map(name => [`Resource/${name}`, join(originals, name)]),
  ['Skinz/default.bmp', join(originals, 'Default.bmp')],
  ['Skinz/default.pal', join(originals, 'default.pal')],
  ['Resource/Area/Adoption Center.env', join(root, 'aux-media', 'Adoption Center.env')],
  ['Resource/Catz/Alley Cat.cat', join(root, 'aux-media', 'Alley Cat.cat')],
  ['Resource/Toyz/Auto-Rolling Ball.toy', join(root, 'aux-media', 'Auto-Rolling Ball.toy')],
  ['Resource/translationkit.txt', join(originals, 'TranslationKit.txt')],
  ['Resource/translationkitunicode.txt', join(originals, 'TranslationKitUnicode.txt')],
]);
const installer = JSON.parse(await readFile(join(root, 'installer-file-map.json'), 'utf8'));
const staged = new Map(installer.files.map(({path, source}) => [path.toLowerCase(), [path, source]]));
for (const [name, source] of supplemental) staged.set(name.toLowerCase(), [name, source]);
const browserInputs = await Promise.all([...staged.values()].map(async ([name, path]) => ({
  name, size: statSync(path).size,
  sha256: auxiliary.some(module => module.toLowerCase() === name.split('/').at(-1).toLowerCase())
    ? createHash('sha256').update(await readFile(path)).digest('hex') : undefined,
})));
const extensions = new Map([['.html','text/html'],['.js','text/javascript'],['.wasm','application/wasm']]);
const server = createServer((req, res) => {
  res.setHeader('Cross-Origin-Opener-Policy','same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy','require-corp');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  if (path === '/setup') {
    res.setHeader('Content-Type','text/html');
    res.end('<!doctype html><title>Petz 5 startup check</title>');
  } else if (path === '/games.json') {
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(manifest));
  } else if (path === '/favicon.ico') {
    res.writeHead(204).end();
  } else if (path === '/original-exe') {
    res.setHeader('Content-Type','application/octet-stream');
    createReadStream(originalExe).pipe(res);
  } else if (path.startsWith('/input/')) {
    const file = staged.get(decodeURIComponent(path.slice('/input/'.length)).toLowerCase())?.[1];
    if (!file || !existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader('Content-Type','application/octet-stream');
    createReadStream(file).pipe(res);
  } else if (/^\/catz5\/(?:[a-z][-.a-z0-9]*)?$/iu.test(path)) {
    const file = join(build, path.split('/').at(-1) || 'index.html');
    if (!existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader('Content-Type', extensions.get(extname(file)) || 'application/octet-stream');
    createReadStream(file).pipe(res);
  } else res.writeHead(404).end();
});
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(4197, '127.0.0.1', resolve);
});
async function findOriginalFrame(page, samples) {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    const frame = await page.screenshot();
    const matches = await page.evaluate(async ({encoded, samples}) => {
      const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob());
      const context = new OffscreenCanvas(1280, 720).getContext('2d', {willReadFrequently: true});
      context.drawImage(image, 0, 0, 1280, 720);
      image.close();
      return samples.every(([x, y, colors, tolerance]) => {
        const pixel = context.getImageData(x, y, 1, 1).data;
        return colors.every((channel, index) => Math.abs(pixel[index] - channel) <= tolerance);
      });
    }, {encoded: frame.toString('base64'), samples});
    if (matches) return frame;
    await new Promise(resolve => setTimeout(resolve, 800));
  }
  return null;
}


let context;
try {
  await mkdir(artifacts, {recursive: true});
  context = await chromium.launchPersistentContext(join(artifacts, 'chrome-profile'), {
    artifactsDir: artifacts, executablePath: chrome, headless: true,
    args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-background-networking', '--disable-component-update'],
  });
  const origin='http://127.0.0.1:4197';
  const page=context.pages()[0] ?? await context.newPage();
  await page.goto(origin + '/setup');
  const inputs = await page.evaluate(async ({digest, gameName, supplemental, profileName}) => {
    const root = await navigator.storage.getDirectory();
    const id=await root.getDirectoryHandle('catz5',{create:true});
    const game=await id.getDirectoryHandle('game',{create:true});
    await id.getDirectoryHandle(profileName,{create:true});
    const bytes = await (await fetch('/original-exe')).arrayBuffer();
    async function sha256(buffer) {
      const found = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
      return Array.from(found, n => n.toString(16).padStart(2,'0')).join('');
    }
    const actual = await sha256(bytes);
    if (actual !== digest) throw new Error('Original executable SHA-256 failed');
    const dest = await game.getFileHandle(gameName,{create:true});
    if (await sha256(await (await dest.getFile()).arrayBuffer()) !== digest) {
      const w = await dest.createWritable();
      await w.write(bytes);
      await w.close();
    }
    let nextFile = 0, copied = 0;
    await Promise.all(Array.from({length: 6}, async () => {
      while (nextFile < supplemental.length) {
        const {name,size,sha256: expected} = supplemental[nextFile++];
        const parts = name.split('/');
        let folder = game;
        for (const part of parts.slice(0,-1)) folder = await folder.getDirectoryHandle(part, {create:true});
        const file = await folder.getFileHandle(parts.at(-1),{create:true});
        const existing = await file.getFile();
        if (existing.size === size && (!expected || await sha256(await existing.arrayBuffer()) === expected))
          continue;
        const response = await fetch('/input/' + encodeURIComponent(name));
        if (!response.ok) throw new Error('Supplemental file missing: ' + name);
        const data = await response.arrayBuffer();
        if (data.byteLength !== size || (expected && await sha256(data) !== expected))
          throw new Error('Supplemental file changed: ' + name);
        const output = await file.createWritable();
        await output.write(data);
        await output.close();
        copied++;
      }
    }));
    for (const dir of ['Resource', 'Adopted Petz', 'Skinz']) await game.getDirectoryHandle(dir,{create:true});
    const adapter = await navigator.gpu?.requestAdapter();
    return {isolated:crossOriginIsolated,size:bytes.byteLength,adapter:!!adapter,mapped:supplemental.length,copied};
  }, {digest,gameName,supplemental: browserInputs,profileName});
  console.log('Petz 5 browser input', JSON.stringify(inputs));
  const events=[];
  page.on('console', m => events.push([m.type(),m.text()]));
  page.on('pageerror', e => events.push(['pageerror',e.message]));
    const profileDir = '/opfs/catz5/' + profileName;
  const launch = new URLSearchParams({RECOMP_LOG: '1', RECOMP_PROFILE_DIR: profileDir,
    RECOMP_DISCOVERY: profileDir + '/discovered.txt'});
  await page.goto(origin + '/catz5/?' + launch);
  if (mode === 'play' || mode.startsWith('play-')) {
    await page.waitForFunction(() => (window.recompLog ?? []).some(line => line.includes('[host] display mode ')),
      undefined, {timeout: 45000});
    const welcome = await findOriginalFrame(page, [[850, 137, [10, 36, 106], 10], [412, 155, [212, 208, 200], 6]]);
    if (!welcome) throw new Error('The original Welcome to Petz 5 dialog never appeared.');
    await writeFile(join(artifacts, 'petz5-before-done.png'), welcome);

    const canvas = await page.locator('canvas').boundingBox();
    if (!canvas) throw new Error('The original game canvas is missing.');
    await page.mouse.click(canvas.x + canvas.width * 640 / 1280, canvas.y + canvas.height * 561 / 720);
    console.log('Clicked the original Petz 5 Done button.');
    if (mode.startsWith('play-adopt')) {
      const adoption = await findOriginalFrame(page, [
        [362, 249, [11, 96, 158], 12], [631, 242, [11, 96, 158], 12], [420, 198, [255, 255, 252], 12],
      ]);
      if (adoption) {
        await writeFile(join(artifacts, 'petz5-before-adopt.png'), adoption);
        await page.mouse.click(canvas.x + canvas.width * 642 / 1280, canvas.y + canvas.height * 252 / 720);
        console.log('Clicked Adopt Now in the original Petz 5 Adoption Center.');
      } else {
        console.warn('The original Adoption Center pixels did not appear in the allotted time.');
      }
    }

  }

  await page.waitForFunction(() => /stopped|missing|not available|error|no adapter/i.test(document.querySelector('#status').textContent)
    || (window.recompLog ?? []).some(line => /no static entry for indirect|guest process exited|unhandled exception|unreachable|maximum call stack/i.test(line)), undefined, {timeout: 45000}).catch(() => {});
  const display = await page.evaluate(() => ({
    status:document.querySelector('#status').textContent,
    canvas:[document.querySelector('canvas').width,document.querySelector('canvas').height],
    log:(window.recompLog ?? []),
  }));
  const output = {mode, inputs, display, events:events.slice(-250)};
  await writeFile(join(root, 'browser-' + mode + '-startup.json'), JSON.stringify(output,null,2));
  if (display.canvas[0] > 300) await page.screenshot({path: join(artifacts, 'petz5-' + mode + '.png')});
  console.log(JSON.stringify({...output,display:{...display,log:display.log.slice(-22)},events:events.slice(-15)}));
} finally {
  await context?.close();
  await new Promise(resolve => server.close(resolve));
}

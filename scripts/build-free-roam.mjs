import {createHash} from 'node:crypto';
import {createReadStream, createWriteStream} from 'node:fs';
import {copyFile, lstat, mkdir, readdir, readFile, realpath, rename, rm, writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {dirname, extname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {makeBasisCspCompatible} from './free-roam-basis.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const revision = '70764a94756cc4de564e493c8ba46c4b5fe03ed1';
const folder = 'folio-2025-' + revision;
const work = resolve(process.env.INTA_FLAGSHIP_UPSTREAM || join(root, 'outputs', 'flagship-upstream'));
const source = join(work, folder);
const archive = join(work, folder + '.tar.gz');
const runtime = join(work, 'free-roam-runtime');
const fonts = {
  'amatic-sc.ttf': ['81e5d4b23540f0444ddc51fb2ca2b9db6a2820c0/ofl/amaticsc/AmaticSC-Bold.ttf','d367beadee66efbb657d24d3d8f30f3b60633e9d5c8ded7385541cf775cabb4d'],
  'amatic-sc-OFL.txt': ['81e5d4b23540f0444ddc51fb2ca2b9db6a2820c0/ofl/amaticsc/OFL.txt','301f77908df2b00141b4dcea50cc1a586c3afcee78843bd811088e8263623f9d'],
  'nunito.ttf': ['604936664fd62c14271209b51f98e7f495dd1a3e/ofl/nunito/Nunito%5Bwght%5D.ttf','bb55a5ca5c2042335b3991af27c4d0705d0ef41cac6164ac737fd8f2a1e85207'],
  'nunito-OFL.txt': ['a5bd0ea86b2576f86672aab557a6024d272187a5/ofl/nunito/OFL.txt','580df76c95a1ec5ab878ceb25bb3d85c6a076804e9c970c8c6972aea775fdf65'],
};

async function info(path) {
  const stats = await lstat(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (stats?.isSymbolicLink()) throw Error('Refusing symlink ' + path);
  return stats;
}
async function digest(path) {
  const sha = createHash('sha256');
  for await (const chunk of createReadStream(path)) sha.update(chunk);
  return sha.digest('hex');
}
async function download(path, url, sha) {
  if (!(await info(path))) {
    const temporary = path + '.part';
    await info(temporary);
    const response = await fetch(url, {signal: AbortSignal.timeout(300_000)});
    if (!response.ok || !response.body) throw Error('Download failed: ' + url);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(temporary));
    if (await digest(temporary) !== sha) throw Error('Download checksum failed: ' + url);
    await rename(temporary, path);
  }
  if (await digest(path) !== sha) throw Error('Checksum failed: ' + path);
}
function run(program, args, options) {
  const result = spawnSync(program, args, options);
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(program + ' exited ' + result.status);
  return result.stdout;
}
function archived(path) {
  return run('tar', ['-xOf', archive, folder + '/' + path], {encoding:'utf8'}).replaceAll('\r\n', '\n');
}
function npm(args, env = process.env) {
  const options = {cwd:source, stdio:'inherit', env};
  if (process.env.npm_execpath) run(process.execPath, [process.env.npm_execpath, ...args], options);
  else if (process.platform === 'win32') run('cmd.exe', ['/d', '/c', 'npm', ...args], options);
  else run('npm', args, options);
}
function patch(text, anchor, replacement) {
  if (!text.match(anchor)) throw Error('Missing pinned Folio patch anchor ' + anchor);
  return text.replace(anchor, replacement);
}
async function inventory(directory, prefix = '') {
  const files = [];
  for (const entry of (await readdir(directory, {withFileTypes:true})).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    const file = join(directory, entry.name);
    const path = prefix + entry.name;
    if (entry.isDirectory()) files.push(...await inventory(file, path + '/'));
    else if (entry.isFile()) files.push({path, bytes:(await lstat(file)).size, sha256:await digest(file)});
    else throw Error('Unexpected runtime entry ' + path);
  }
  return files;
}

await info(work);
await mkdir(work,{recursive:true});
await download(archive,'https://codeload.github.com/brunosimon/folio-2025/tar.gz/' + revision,'7d43219dbb3ee8d7ebec9e7140d9994f8a7e4c841abc7ab4ea445fae65ed3631');
if (!(await info(source))) run('tar', ['-xf', archive, '-C', work], {stdio:'inherit'});
if (!(await info(join(source, 'node_modules', 'vite', 'package.json')))) npm(['ci','--no-audit','--no-fund']);

for (const [name, [resource, sha]] of Object.entries(fonts)) {
  await download(join(work,name),'https://raw.githubusercontent.com/google/fonts/' + resource,sha);
  await copyFile(join(work,name),join(source,'static','fonts',name));
}
await copyFile(join(source,'license.md'),join(source,'static','folio-license.txt'));
await copyFile(join(root,'assets','inta-brand','application-64.png'),join(source,'static','inta-icon.png'));
await writeFile(join(source,'static','basis','basis_transcoder.js'),
  makeBasisCspCompatible(archived('static/basis/basis_transcoder.js')));

const head = [
  '<title>INTA Free Roam</title>',
  '<meta name="description" content="Explore the INTA Free Roam world.">',
  '<link rel="icon" type="image/png" href="./inta-icon.png">',
  '<link rel="stylesheet" href="./style/index.styl">',
  '<link rel="stylesheet" href="./inta-bridge.css">',
  '</head>',
].join('\n    ');
const destinations = [
  ['pc-builder','PC Builder'], ['workstation','Interactive PC'],
  ['technology-museum','Technology Museum'], ['arcade','Arcade'], ['services','How we help'],
];
const intro = [
  '<div class="title">INTA Free Roam</div>',
  '<p class="text">Drive, explore, and discover the world.</p>',
  '<p class="text" data-inta-build>Choose a build in PC Builder.</p>',
  '<ul class="text" data-inta-build-parts></ul>',
  '<nav class="inta-destinations" aria-label="INTA destinations">',
  ...destinations.map(([id, text]) => '<button type="button" data-inta-destination="' + id + '">' + text + '</button>'),
  '</nav>',
].join('\n                                ');
let html = patch(patch(archived('sources/index.html'), /<title>Bruno's<\/title>[\s\S]*?<\/head>/u, head),
  /<div class="title">Bruno's Home<\/div>[\s\S]*?<p class="text">And don't break anything!<\/p>/u, intro);
html = patch(html, /<body>/u, '<body>\n    <button type="button" class="inta-world-start" data-inta-start hidden>Start exploring</button>');
html = patch(html, /<button class="js-menu-trigger/u, '<button aria-label="World menu" class="js-menu-trigger');
html = patch(html, /<button class="js-map-trigger/u, '<button aria-label="World map" class="js-map-trigger');
await writeFile(join(source,'sources','index.html'),html);
await writeFile(join(source,'sources','index.js'),"import './inta-bridge.js'\n" + archived('sources/index.js'));
await copyFile(join(root,'scripts','free-roam-bridge.mjs'),join(source,'sources','inta-bridge.js'));
await copyFile(join(root,'scripts','free-roam-campus.mjs'),join(source,'sources','inta-campus.js'));
await copyFile(join(root,'scripts','free-roam-brand.mjs'),join(source,'sources','inta-brand.js'));
await copyFile(join(root,'scripts','free-roam-wordmark.json'),join(source,'sources','inta-wordmark.json'));
await copyFile(join(root,'assets','inta-brand','application-192.png'),join(source,'static','inta-application.png'));
const landingFile = 'sources/Game/World/Areas/LandingArea.js';
const landing = patch(archived(landingFile), /    setLetters\(\)[\s\S]*?\n    setKiosk\(\)/u,
  '    setLetters()\n    {\n        void installLandingBrand(this).catch(error => console.error("INTA landmark", error));\n    }\n\n    setKiosk()');
await writeFile(join(source,landingFile), "import { installLandingBrand } from '../../../inta-brand.js';\n" + landing);
const physicsFile = 'sources/Game/Physics/Physics.js';
let physics = patch(archived(physicsFile), /callback1\(force, bodyPosition\)/u, 'callback1(force, bodyPosition, body2)');
physics = patch(physics, /callback2\(force, bodyPosition\)/u, 'callback2(force, bodyPosition, body1)');
await writeFile(join(source, physicsFile), physics);

await writeFile(join(source,'sources','inta-bridge.css'), [
  "@font-face{font-family:'Amatic SC';src:url('../static/fonts/amatic-sc.ttf') format('truetype');font-weight:700;font-display:block}",
  "@font-face{font-family:Nunito;src:url('../static/fonts/nunito.ttf') format('truetype');font-weight:200 1000;font-display:block}",
  '.inta-world-start{position:absolute;z-index:100;inset-block-end:1rem;inset-inline-start:1rem;padding:.55rem .8rem;border:0;border-radius:.4rem;background:#f9f2e6;color:#292c37;font:inherit;cursor:pointer}',
  '.game .menu-trigger,.game .map-trigger{right:auto;left:0}',
  'html:not(.is-mode-touch) .game :is(.menu-trigger,.map-trigger):hover .button-inner{transform:translateX(4px)}',
  '.inta-destinations{display:flex;flex-wrap:wrap;gap:.5rem;margin-block:.75rem}',
  '.inta-destinations button{padding:.45rem .65rem;font:inherit;cursor:pointer;touch-action:manipulation}',
].join('\n'));
const game = patch(archived('sources/Game/Game.js'), /this\.init\(\)/u, [
  'this.init()',
  "            .then(() => window.dispatchEvent(new Event('inta-world-ready')))",
  "            .catch(error => { console.error(error); window.dispatchEvent(new Event('inta-world-error')) })",
].join('\n'));
await writeFile(join(source,'sources','Game','Game.js'),game);
let map = archived('sources/Game/Map.js');
for (const [original, room] of [['Projects','Workshop'],['Lab','Repair lab'],['Time Machine','Museum'],['Bowling','Arcade'],['Landing','Support desk'],['Behind<br /> the scene','Discovery']]) {
  map = patch(map, new RegExp("name: '" + original + "'"), "name: '" + original + "<br />" + room + "'");
}
await writeFile(join(source,'sources','Game','Map.js'),map);
const reveal = patch(archived('sources/Game/Reveal.js'), /const next = \(\) =>\s*\{\s*this.updateStep\(1\)/u, [
  "const enter = document.querySelector('[data-inta-start]')",
  '                    const next = () =>',
  '                    {',
  '                        enter.hidden = true',
  '                        this.updateStep(1)',
].join('\n'));
await writeFile(join(source,'sources','Game','Reveal.js'),patch(reveal, /this.game.inputs.events.on\('introStart', inputCallback\)/u, [
  "this.game.inputs.events.on('introStart', inputCallback)",
  '                    enter.hidden = false',
  "                    enter.addEventListener('click', next, { once: true })",
].join('\n')));
const title = patch(archived('sources/Game/Title.js'), /document\.title = 'Bruno'/u, "document.title = 'INTA Free Roam '");
await writeFile(join(source,'sources','Game','Title.js'),title);

npm(['run','build'], {...process.env,VITE_SERVER_URL:'',VITE_ANALYTICS_TAG:'',VITE_GAME_PUBLIC:'',VITE_MUSIC:'1',VITE_LOG:'',VITE_COMPRESSED:'1',VITE_WHISPERS_COUNT:'30',VITE_PLAYER_SPAWN:'',VITE_DAY_CYCLE_PROGRESS:'',VITE_YEAR_CYCLE_PROGRESS:''});
const dist = join(source,'dist');
for (const master of ['Baguira.wav','Boy.wav','Sudo.wav']) {
  await rm(join(dist,'sounds','musics',master));
}
const files = await inventory(dist);
const manifest = {schema:1, revision, entry:'index.html', files};
await writeFile(join(dist,'manifest.json'),JSON.stringify(manifest,null,2) + '\n');
if (await info(runtime)) {
  const expected = join(await realpath(work), 'free-roam-runtime');
  if (await realpath(runtime) !== expected) throw Error('Free Roam output resolves outside its workspace.');
  const existing = JSON.parse(await readFile(join(runtime,'manifest.json'),'utf8'));
  if (existing.schema !== 1 || existing.revision !== revision) throw Error('Refusing to replace an unrelated runtime.');
  await rm(runtime,{recursive:true});
}
await rename(dist,runtime);
console.log(JSON.stringify({files:files.length,bytes:files.reduce((n, file) => n + file.bytes,0),
  extensions:[...new Set(files.map(file => extname(file.path)))].sort(),runtime}));

import {createHash} from 'node:crypto';
import {createReadStream, createWriteStream} from 'node:fs';
import {copyFile, lstat, mkdir, readdir, readFile, realpath, rename, rm, writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {dirname, extname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {makeBasisCspCompatible} from './free-roam-basis.mjs';
import {mailAddresses, milestones, socialLinks} from './free-roam-profile.mjs';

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
  if (!(typeof anchor === 'string' ? text.includes(anchor) : anchor.test(text))) throw Error('Missing pinned Folio patch anchor ' + anchor);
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
  '<button type="button" data-inta-story>INTA timeline</button>',
  ...destinations.map(([id, text]) => '<button type="button" data-inta-destination="' + id + '">' + text + '</button>'),
  '</nav>',
].join('\n                                ');
let html = patch(patch(archived('sources/index.html'), /<title>Bruno's<\/title>[\s\S]*?<\/head>/u, head),
  /<div class="title">Bruno's Home<\/div>[\s\S]*?<p class="text">And don't break anything!<\/p>/u, intro);
html = patch(html, /<body>/u, '<body>\n    <button type="button" class="inta-world-start" data-inta-start hidden>Start exploring</button>');
html = patch(html, /<button class="js-menu-trigger/u, '<button aria-label="World menu" class="js-menu-trigger');
html = patch(html, /<button class="js-map-trigger/u, '<button aria-label="World map" class="js-map-trigger');
html = patch(html, /<!-- Discord -->[\s\S]*?<!-- Map -->/u, [
  '<section class="js-modal modal inta-story" data-name="inta-story" role="dialog" aria-modal="true" aria-labelledby="inta-story-title">',
  '<div class="content">',
  '<button type="button" class="js-close close" aria-label="Close INTA timeline">×</button>',
  '<h2 class="js-main-focus" id="inta-story-title" tabindex="-1">The INTA timeline</h2>',
  '<ol>',
  ...milestones.map(({year, yearLabel, title, description}) => `<li><time datetime="${year}">${yearLabel ?? year}</time><div><h3>${title}</h3><p>${description}</p></div></li>`),
  '</ol>',
  '<nav aria-label="Connect with INTA">',
  ...socialLinks.filter(({url}) => url).map(({name, url}) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${name}</a>`),
  '</nav>',
  '</div></section>',
  '<section class="js-modal modal inta-story inta-mail" data-name="inta-mail" role="dialog" aria-modal="true" aria-labelledby="inta-mail-title">',
  '<div class="content">',
  '<button type="button" class="js-close close" aria-label="Close email choices">×</button>',
  '<h2 class="js-main-focus" id="inta-mail-title" tabindex="-1">Email INTA</h2>',
  '<ul aria-label="Email addresses">',
  ...mailAddresses.map(address => `<li><a href="mailto:${address}">${address}</a></li>`),
  '</ul></div></section>',
  '<section class="js-modal modal inta-garage" data-name="inta-garage" role="dialog" aria-modal="true" aria-labelledby="inta-garage-title">',
  '<div class="content">',
  '<h2 class="js-main-focus" id="inta-garage-title" tabindex="-1">INTA Paintworks</h2>',
  '<p>Choose a finish and tune your lights.</p>',
  '<div class="inta-paint-options" data-inta-paints aria-label="Paint colors"></div>',
  '<p class="inta-paint-status" data-inta-paint-status role="status"></p>',
  '<div class="inta-effect-wheel" data-inta-effect-wheel></div>',
  '<div class="inta-garage-actions"><button type="button" class="inta-paint-apply" data-inta-apply-paint>Apply changes</button>',
  '<button type="button" class="js-close inta-paint-return">Back to driving</button></div>',
  '</div></section>',
  '<!-- Map -->',
].join('\n'));
await writeFile(join(source,'sources','index.html'),html);
await writeFile(join(source,'sources','index.js'),"import './inta-bridge.js'\n" + archived('sources/index.js'));
await copyFile(join(root,'scripts','free-roam-bridge.mjs'),join(source,'sources','inta-bridge.js'));
await copyFile(join(root,'scripts','free-roam-campus.mjs'),join(source,'sources','inta-campus.js'));
await copyFile(join(root,'scripts','free-roam-brand.mjs'),join(source,'sources','inta-brand.js'));
await copyFile(join(root,'scripts','free-roam-garage.mjs'),join(source,'sources','inta-garage.js'));
await copyFile(join(root,'scripts','free-roam-paint-wheel.mjs'),join(source,'sources','inta-paint-wheel.js'));
await copyFile(join(root,'scripts','free-roam-career.mjs'),join(source,'sources','inta-career.js'));
await copyFile(join(root,'scripts','free-roam-profile.mjs'),join(source,'sources','inta-profile.js'));
await copyFile(join(root,'scripts','free-roam-wordmark.json'),join(source,'sources','inta-wordmark.json'));
await copyFile(join(root,'assets','inta-brand','application-192.png'),join(source,'static','inta-application.png'));
const landingFile = 'sources/Game/World/Areas/LandingArea.js';
const landing = patch(archived(landingFile), /    setLetters\(\)[\s\S]*?\n    setKiosk\(\)/u,
  '    setLetters()\n    {\n        void installLandingBrand(this).catch(error => console.error("INTA landmark", error));\n    }\n\n    setKiosk()');
await writeFile(join(source,landingFile), "import { installLandingBrand } from '../../../inta-brand.js';\n" + landing);
const physicsFile = 'sources/Game/Physics/Physics.js';
await writeFile(join(source, physicsFile), archived(physicsFile));

const cratesFile = 'sources/Game/World/ExplosiveCrates.js';
let crates = patch(archived(cratesFile), 'this.references = references', [
  'const originalIds = new Map(references.map((ref, index) => [ref, index]))',
  '        // Remove the landing stack around (47, 38.5), including its upper crate.',
  '        this.references = references.filter(({ position }) => Math.hypot(position.x - 47, position.z - 38.5) > 1.2)',
  '        if (references.length - this.references.length !== 3) throw new Error("Unexpected landing crate placement")',
].join('\n'));
crates = patch(crates, /        let i = 0\n        for\(const reference/u, '        for(const reference');
crates = patch(crates, 'crate.id = i', 'crate.id = originalIds.get(reference)');
crates = patch(crates, /\n            i\+\+\n/u, '\n');
await writeFile(join(source, cratesFile), crates);

await writeFile(join(source,'sources','data','social.js'), "export { socialLinks as default } from '../inta-profile.js'\n");
const socialFile = 'sources/Game/World/Areas/SocialArea.js';
let social = patch(archived(socialFile), /        let i = 0\n\n        for\(const link of socialData\)/u, '        for(const link of socialData)');
social = patch(social, 'i * Math.PI / (socialData.length - 1)', 'link.slot * Math.PI / 7');
social = patch(social, /                    if\(link.url\)[\s\S]*?this.game.modals.open\(link.modal\)/u,
  "                    if (link.url) window.open(link.url, '_blank', 'noopener,noreferrer')\n                    else this.game.modals.open(link.modal)");
social = patch(social, /\n\s+i\+\+\n/u, '\n');
await writeFile(join(source, socialFile), social);

const consoleFile = 'sources/data/consoleLog.js';
let consoleGuide = patch(archived(consoleFile), /╔═ Socials[\s\S]*?╚[^\n]+/u,
  ['╔═ INTA profiles ═════════╗', ...socialLinks.filter(({url}) => url).map(({name, url}) => `║ ${name} ⇒ ${url}`), '╚═══════════════════════╝'].join('\n'));
consoleGuide = patch(consoleGuide, /╔═ Devlogs[\s\S]*?╚[^\n]+\n\n/u, '');
await writeFile(join(source, consoleFile), consoleGuide);

const careerFile = 'sources/Game/World/Areas/CareerArea.js';
let career = patch(archived(careerFile), 'export class CareerArea extends Area', [
  "import { applyRoadLabel, roadYear } from '../../../inta-career.js'",
  "import { milestones } from '../../../inta-profile.js'",
  'export class CareerArea extends Area',
].join('\n'));
career = patch(career, /        this.setLines\(\)\n        this.setYears\(\)/u, '        this.setYears()\n        this.setLines()');
career = patch(career, /        for\(const group of lineGroups\)\n        \{/u, [
  '        for (const milestone of milestones)',
  '        {',
  '            const group = lineGroups.find(item => item.userData.texture === milestone.track)',
  '            if (!group) throw new Error(`Missing timeline track ${milestone.track}`)',
  '            const offset = milestone.offset ?? 0',
  '            group.position.z -= offset',
].join('\n'));
career = patch(career, 'line.size = parseFloat(line.group.userData.size)', 'line.size = Number(group.userData.size) - offset\n            line.year = milestone.year');
career = patch(career, /            line.texture = this.game.resources[^\n]+\n/u, '');
career = patch(career, "line.textMesh = line.stone.children.find(child => child.name.startsWith('careerText'))",
  "line.textMesh = line.stone.children.find(child => child.name.startsWith('careerText'))\n                line.texture = applyRoadLabel(line.textMesh, milestone.plate)\n                line.textMesh.visible = false");
career = patch(career, 'const alpha = step(0.1, max(textureColor.r, textureColor.g))',
  'max(textureColor.r, textureColor.g).lessThan(.15).discard()');
career = patch(career, 'return vec4(finalColor, alpha)', 'return vec4(finalColor, 1)');
career = patch(career, 'line.elevationTarget = line.isUp ? this.lines.activeElevation : 0',
  'line.textMesh.visible = line.labelReveal.value > .005 && line.stone.position.y > .05\n            line.elevationTarget = line.isUp ? this.lines.activeElevation : 0');
career = patch(career, 'this.year.start = 2008', 'this.year.start = milestones[0].year');
career = patch(career, 'this.year.start + Math.floor(this.year.offsetTarget)',
  'roadYear(this.lines.items, this.game.player.position.z)');
await writeFile(join(source, careerFile), career);

await writeFile(join(source,'sources','inta-bridge.css'), [
  "@font-face{font-family:'Amatic SC';src:url('../static/fonts/amatic-sc.ttf') format('truetype');font-weight:700;font-display:block}",
  "@font-face{font-family:Nunito;src:url('../static/fonts/nunito.ttf') format('truetype');font-weight:200 1000;font-display:block}",
  '.inta-world-start{position:absolute;z-index:100;inset-block-end:1rem;inset-inline-start:1rem;padding:.55rem .8rem;border:0;border-radius:.4rem;background:#f9f2e6;color:#292c37;font:inherit;cursor:pointer}',
  '.game .menu-trigger,.game .map-trigger{right:auto;left:0}',
  'html:not(.is-mode-touch) .game :is(.menu-trigger,.map-trigger):hover .button-inner{transform:translateX(4px)}',
  '.inta-destinations{display:flex;flex-wrap:wrap;gap:.5rem;margin-block:.75rem}',
  '.inta-destinations button{padding:.45rem .65rem;font:inherit;cursor:pointer;touch-action:manipulation}',
  '.modals:has(.inta-story.is-displayed){z-index:10}',
  '.modals .inta-story .content{width:min(37rem,calc(100vw - 2rem));max-height:calc(100dvh - 2rem);overflow:auto;border:1px solid #e2b99260;border-radius:1rem;color:#f3eadc;background:radial-gradient(ellipse at 0 0,#51403c,#25222d 68%);box-shadow:0 1.25rem 4rem #120a19a0}',
  '.inta-story h2{margin:0 2rem 1.2rem 0;font:800 clamp(1.5rem,4vw,2.25rem)/1.15 Nunito,sans-serif}',
  '.inta-story ol{margin:0;padding:0;list-style:none}.inta-story li{display:grid;grid-template-columns:3.45rem 1fr;gap:.8rem;padding:.5rem 0;border-top:1px solid #e2b99232}',
  '.inta-story time{font-weight:800;color:#ffce9e}.inta-story h3{margin:0;font-weight:800}.inta-story p{margin:.12rem 0 .2rem;color:#e9d8d0}',
  '.inta-story nav{display:flex;flex-wrap:wrap;gap:.45rem;margin-top:1rem}.inta-story nav a{padding:.35rem .62rem;color:#ffdfb9;border:1px solid #d6ae8475;border-radius:2rem}.inta-story a:hover{background:#684b46}.inta-story :focus-visible{outline:2px solid #ffd4a5;outline-offset:3px}',
  '.modals .inta-story button.close{right:.75rem;top:.7rem;font-size:1.6rem;cursor:pointer}',
  '.inta-mail ul{padding:0;margin:0;list-style:none}.inta-mail li{display:block}.inta-mail a{display:block;color:#ffdfb9;padding:.35rem 0;overflow-wrap:anywhere}',
  '.modals:has(.inta-garage.is-displayed){z-index:18;align-items:center;justify-content:flex-start;padding:clamp(.65rem,4vw,3rem);background:linear-gradient(90deg,#121b27e6,transparent 66%)}',
  '.modals .inta-garage .content{width:min(22rem,calc(100vw - 2rem));padding:1.15rem;border-radius:.8rem;border:1px solid #a8ccbd77;background:#12252ef5;color:#ffefdb;box-shadow:0 .9rem 2.4rem #140d1b77}',
  '.inta-garage h2{font:850 clamp(1.34rem,3vw,1.84rem)/1.1 Nunito,sans-serif;margin:0}.inta-garage p{margin:.33rem 0 .8rem;color:#dfdbcb}.inta-garage .inta-paint-status{font-size:.82rem;min-height:1.1rem;color:#aef3df;margin:.55rem 0}',
  '.inta-paint-options{display:grid;gap:.32rem}.inta-paint-options button{display:flex;align-items:center;gap:.66rem;text-align:left}.inta-paint-options button span{width:1.7rem;height:1.05rem;border-radius:.25rem;border:1px solid #fff5}',
  '.inta-garage button{font:750 .88rem Nunito,sans-serif;min-height:2.45rem;border-radius:.36rem;padding:.35rem .55rem;border:1px solid #9aafa586;background:#25404a;color:#fff2dc;cursor:pointer;touch-action:manipulation}',
  '.inta-paint-options button[aria-pressed="true"],.inta-garage button:focus-visible{outline:2px solid #8eedce;outline-offset:1px}.inta-garage-actions{display:flex;gap:.45rem;flex-wrap:wrap}.inta-garage button.inta-paint-apply{background:#a8ead4;color:#142e33}.inta-garage button:disabled{opacity:.5;cursor:default}',
  '.modals .inta-garage .content{width:min(23.5rem,calc(100vw - 1.25rem));max-height:calc(100dvh - 1.25rem);overflow:auto}.inta-paint-options{grid-template-columns:repeat(3,minmax(0,1fr))}.inta-paint-options button{font-size:.77rem;gap:.4rem}.inta-paint-options button span{width:.8rem;flex-shrink:0}',
  '.inta-effect-wheel{padding:.7rem;margin:.1rem 0 .7rem;border:1px solid #638e8c63;border-radius:.6rem;background:#081c24}.inta-effect-switch{display:flex;gap:.35rem;margin-bottom:.65rem}.inta-effect-switch button{flex:1;min-height:1.8rem}.inta-effect-switch [aria-pressed="true"]{background:#a8ead4;color:#122e31}',
  '.inta-wheel-layout{display:grid;grid-template-columns:minmax(0,.92fr) minmax(0,1fr);align-items:center;gap:.65rem}.inta-color-wheel{aspect-ratio:1;border-radius:50%;margin:.15rem;position:relative;touch-action:none;cursor:crosshair;border:2px solid #e3faea;box-shadow:0 0 0 3px #32585c,0 6px 16px #030f19;background:radial-gradient(closest-side,#fff,transparent),conic-gradient(from 90deg,red,#ff0,#0f0,#0ff,blue,#f0f,red)}',
  '.inta-color-wheel i{position:absolute;left:var(--pick-x,50%);top:var(--pick-y,50%);width:1rem;height:1rem;transform:translate(-50%,-50%);border:2px solid #fff;border-radius:50%;box-shadow:0 0 0 1px #182930;background:var(--sample);pointer-events:none}',
  '.inta-wheel-fields{display:grid;gap:.2rem;min-width:0}.inta-wheel-fields label{font:700 .68rem Nunito,sans-serif;display:grid;grid-template-columns:4.2rem minmax(0,1fr);align-items:center}.inta-wheel-fields input[type=range]{width:100%;margin:0;accent-color:#96e9cf}.inta-hex-field{grid-template-columns:.92rem 1.65rem minmax(0,1fr)!important;gap:.25rem}.inta-hex-swatch{height:.83rem;border-radius:.18rem;background:var(--sample);border:1px solid #fff6}.inta-hex-field input{width:100%;background:#142e3a;color:#e8f7ed;border:1px solid #71a7a688;border-radius:.25rem;padding:.23rem .32rem;font:600 .72rem monospace}.inta-wheel-fields button{padding:.1rem .3rem;min-height:1.55rem;font-size:.72rem}',
  '@media(max-width:650px){.modals:has(.inta-garage.is-displayed){align-items:flex-end;justify-content:center;padding:.6rem;background:linear-gradient(0deg,#121b27e6,transparent 65%)}.modals .inta-garage .content{padding:.7rem}.inta-paint-options{grid-template-columns:repeat(3,minmax(0,1fr))}.inta-paint-options button{gap:.3rem;line-height:1.05}.inta-paint-options button span{width:.7rem;flex-shrink:0}}',
].join('\n'));
const game = patch(archived('sources/Game/Game.js'), /this\.init\(\)/u, [
  'this.init()',
  "            .then(() => window.dispatchEvent(new Event('inta-world-ready')))",
  "            .catch(error => { console.error(error); window.dispatchEvent(new Event('inta-world-error')) })",
].join('\n'));
await writeFile(join(source,'sources','Game','Game.js'),game);
const map = patch(archived('sources/Game/Map.js'), '        for(const item of this.locations.items)', [
  "        if (this.game.respawns.getByName('inta-garage'))",
  "            this.locations.items.push({ name: 'INTA Paintworks', respawnName: 'inta-garage', offset: { x: 0, y: 0 } })",
  '',
  '        for(const item of this.locations.items)',
].join('\n'));
await writeFile(join(source,'sources','Game','Map.js'),map);
const trailsFile = 'sources/Game/Trails.js';
let trails = patch(archived(trailsFile), '        this.emissiveMultiplier = uniform(5)',
  '        this.emissiveMultiplier = uniform(5)\n        this.intaTint = uniform(new THREE.Color())\n        this.intaTintMix = uniform(0)');
trails = patch(trails, 'modelViewMatrix, positionGeometry', 'modelViewMatrix, mix, positionGeometry');
trails = patch(trails, 'return vec4(vec3(baseColor), ratio.oneMinus().mul(alpha))',
  'return vec4(mix(baseColor, this.intaTint.mul(baseColor.r.max(baseColor.g).max(baseColor.b)), this.intaTintMix), ratio.oneMinus().mul(alpha))');
await writeFile(join(source, trailsFile), trails);
let reveal = patch(archived('sources/Game/Reveal.js'), /const next = \(\) =>\s*\{\s*this.updateStep\(1\)/u, [
  "const enter = document.querySelector('[data-inta-start]')",
  '                    let started = false',
  '                    const next = () =>',
  '                    {',
  '                        if (started) return',
  '                        started = true',
  '                        enter.hidden = true',
  '                        this.game.canvasElement.tabIndex = 0',
  '                        this.game.canvasElement.focus({preventScroll:true})',
  '                        this.updateStep(1)',
  '                        for (const code of new Set(this.game.inputs.keyboard.pressed))',
  "                            if (/^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(code)) this.game.inputs.start('Keyboard.' + code)",
].join('\n'));
reveal = patch(reveal, /value: 30,\n\s*ease: 'back.in\(1.3\)',\n\s*duration: 2 \/ speedMultiplier/u,
  "value: 45,\n                    ease: 'power2.out',\n                    duration: .56 / speedMultiplier");
reveal = patch(reveal, "ease: 'back.in(1.5)',\n                    duration: 1.75 / speedMultiplier",
  "ease: 'power2.out',\n                    duration: .56 / speedMultiplier");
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

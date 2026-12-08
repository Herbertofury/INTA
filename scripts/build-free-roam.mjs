import {createHash} from 'node:crypto';
import {createReadStream, createWriteStream} from 'node:fs';
import {copyFile, lstat, mkdir, readdir, readFile, realpath, rename, rm, writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {dirname, extname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {makeBasisCspCompatible} from './free-roam-basis.mjs';
import {packHerbieModels} from './pack-herbie-models.mjs';
import {mailAddresses, milestones, socialLinks} from './free-roam-profile.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const revision = '70764a94756cc4de564e493c8ba46c4b5fe03ed1';
const folder = 'folio-2025-' + revision;
const work = resolve(process.env.INTA_FLAGSHIP_UPSTREAM || join(root, 'outputs', 'flagship-upstream'));
const source = join(work, folder);
const archive = join(work, folder + '.tar.gz');
const runtime = join(work, 'free-roam-runtime');
const herbie = process.env.INTA_FREE_ROAM_HERBIE === '1' ? join(work, 'herbie-runtime') : null;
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
const vehicleAssets = [];
const herbieVariants = new Map([
  ['bug_hrb_1969','1969 Herbie'], ['bug_hrb_1977','1977 Herbie'], ['bug_hrb_1980_rusty','1980 Rusty Herbie'],
  ['bug_hrb_1997','1997 Herbie'], ['bug_hrb_2005','2005 Herbie'],
]);
const configurations = {};
const vehicleModels = new Map();
async function installConfiguration(directory,configuration) {
  const converted = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
  if (converted.configuration !== configuration || converted.releaseSha256 !== '5b0a3feaff6a0ab8379844cf52f6a6dae62c7d2c8d9680ad9ba5c2ccf3e1e78c') {
    throw Error('Herbie build requires the original VW Type 1 v28 conversion');
  }
  const optimized = JSON.parse(await readFile(join(directory, 'web-manifest.json'), 'utf8'));
  if (optimized.sourceSha256 !== converted.sha256 || await digest(join(directory, configuration + '.glb')) !== converted.sha256) {
    throw Error('Herbie runtime was not built from the checked conversion');
  }
  const chunk = new RegExp(`^${configuration}-web\\.part[0-9]{2}\\.bin$`,'u');
  for (const [name, sha256] of Object.entries(optimized.files)) {
    if (chunk.test(name)) continue;
    const shared = configuration === 'bug_hrb_1969' &&
      /^(?:(?:radio-snow|horn|wipers|glovebox-open|glovebox-close|window-down|window-up|fuel-cap-open|fuel-cap-close|requesting(?:-2)?|ragtop)\.ogg|dynamic_torque_graph\.csv)$/u.test(name);
    if (!shared) throw Error('Unexpected Herbie runtime file: ' + name);
    const input = join(directory, name);
    if (!/^[\da-f]{64}$/u.test(sha256) || await digest(input) !== sha256) throw Error('Herbie runtime asset checksum failed: ' + name);
    const path = `assets/inta-${sha256.slice(0, 12)}-${name}`;
    const file = {name, input, path, bytes:(await lstat(input)).size, sha256, shared};
    vehicleAssets.push(file);
  }
  const model = await readFile(join(directory, configuration + '-web.glb'));
  if (model.length !== optimized.modelBytes || createHash('sha256').update(model).digest('hex') !== optimized.modelSha256) {
    throw Error('Optimized Herbie model checksum failed: ' + configuration);
  }
  vehicleModels.set(configuration, model);
  configurations[configuration] = {
    name:herbieVariants.get(configuration),
    modelBytes:model.length,
    sourcePaint:converted.sourcePaint?.baseColor?.slice(0,3),
    tireRadii:converted.tireRadii,
    hasRadio:converted.originalRadio ?? configuration !== 'bug_hrb_1997',
    imperial:converted.selectedParts?.bug_odometer === 'bug_odometer_imperial',
    speedometer:converted.selectedParts?.skin_speedometer,
  };
}
if (herbie) {
  await installConfiguration(herbie,'bug_hrb_1969');
  const requested = new Set((process.env.INTA_FREE_ROAM_HERBIE_VARIANTS || '').split(',').map(name => name.trim()).filter(Boolean));
  for (const configuration of requested) {
    if (!herbieVariants.has(configuration) || configuration === 'bug_hrb_1969') throw Error('Unknown optional Herbie configuration: ' + configuration);
    await installConfiguration(join(herbie,'variants',configuration),configuration);
  }
  const {parts, modelParts} = packHerbieModels(vehicleModels);
  vehicleAssets.push(...parts);
  for (const [id, parts] of modelParts) configurations[id].modelParts = parts;
}
await writeFile(join(source, 'sources', 'inta-herbie-assets.js'),
  'export default ' + JSON.stringify({...Object.fromEntries(vehicleAssets.filter(file => file.shared).map(({name, path}) => [name, './' + path])), configurations}) + '\n');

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
  '<button type="button" data-inta-region hidden>Choose region</button>',
  ...destinations.map(([id, text]) => '<button type="button" data-inta-destination="' + id + '">' + text + '</button>'),
  '</nav>',
].join('\n                                ');
let html = patch(patch(archived('sources/index.html'), /<title>Bruno's<\/title>[\s\S]*?<\/head>/u, head),
  /<div class="title">Bruno's Home<\/div>[\s\S]*?<p class="text">And don't break anything!<\/p>/u, intro);
html = patch(html, /<body>/u, [
  '<body>',
  '<button type="button" class="inta-world-start" data-inta-start hidden>Start exploring</button>',
  '<div class="inta-perspectives" data-inta-perspectives hidden role="group" aria-label="Free Roam vehicle and camera">',
  '  <button type="button" data-inta-view>Top-down</button><button type="button" data-inta-walk>Exit vehicle</button>',
  '  <button type="button" data-inta-herbie hidden>Drive Herbie</button>',
  '  <button type="button" data-inta-radio hidden>Radio</button>',
  '  <button type="button" data-inta-photo hidden>Take photo</button>',
  '  <button type="button" data-inta-follow hidden>Call Herbie</button>',
  '  <button type="button" data-inta-pointer-lock hidden>Lock mouse</button>',
  '</div>',
  '<div class="inta-walk-pad" data-inta-walk-pad hidden role="group" aria-label="Walk and jump controls">',
  '  <button type="button" aria-label="Walk forward" data-inta-walk-move="forward">↑</button>',
  '  <button type="button" aria-label="Walk left" data-inta-walk-move="left">←</button>',
  '  <button type="button" aria-label="Walk backward" data-inta-walk-move="backward">↓</button>',
  '  <button type="button" aria-label="Walk right" data-inta-walk-move="right">→</button>',
  '  <button type="button" aria-label="Jump" data-inta-walk-move="suspensions">Jump</button>',
  '  <button type="button" aria-label="Run" data-inta-walk-move="boost">Run</button>',
  '  <button type="button" aria-label="Crouch" data-inta-walk-move="brake">Duck</button>',
  '</div>',
  '<div class="inta-perspective-status" data-inta-perspective-status role="status"></div>',
  '<div class="inta-vehicle-hint" data-inta-vehicle-hint hidden aria-hidden="true"></div>',
  '<dialog class="inta-radio-panel" data-inta-radio-dialog aria-labelledby="inta-radio-title">',
  '  <div class="inta-radio-header"><h2 id="inta-radio-title">Herbie’s FM radio</h2><form method="dialog"><button aria-label="Close radio">×</button></form></div>',
  '  <div class="inta-radio-display"><output data-radio-frequency></output><p data-radio-readout role="status"></p></div>',
  '  <label>Tuning <input type="range" min="87.5" max="108" step="0.1" data-radio-tuning></label>',
  '  <label>Volume <input type="range" min="0" max="1" step="0.01" data-radio-volume></label>',
  '  <div class="inta-radio-presets" aria-label="Station presets">',
  ...Array.from({length:5}, (_, index) => `    <button type="button" data-radio-preset="${index}">${index + 1}</button>`),
  '  </div>',
  '  <label><input type="checkbox" data-radio-store> Save current frequency to selected preset</label>',
  '  <div class="inta-radio-transport"><button type="button" data-radio-power>Power on</button><button type="button" data-radio-previous>Previous</button><button type="button" data-radio-next>Next</button></div>',
  '  <div class="inta-radio-transport"><button type="button" data-radio-seek-back>Previous station</button><button type="button" data-radio-seek-forward>Next station</button></div>',
  '  <label><input type="checkbox" data-radio-shuffle> Shuffle tracks</label>',
  '  <label class="inta-radio-import">Add local tracks to this frequency<input type="file" accept="audio/*" multiple data-radio-files></label>',
  '  <details class="inta-radio-stream"><summary>Add an internet station</summary>',
  '    <form data-radio-stream><label>Station name <input name="name" required maxlength="100"></label>',
  '    <label>HTTPS audio stream <input name="url" type="url" required maxlength="2048"></label>',
  '    <button type="submit">Save to this frequency</button></form>',
  '  </details>',
  '  <p class="inta-radio-note" role="status" data-radio-library-status>Music is stored on this device.</p>',
  '</dialog>',
  '<div class="inta-crossing" data-inta-crossing hidden><div><p role="status"></p><button type="button" data-inta-region hidden>Return to mainland</button></div></div>',
  '<aside class="inta-lap" data-inta-lap hidden aria-label="Juniper Circuit time trial">',
  '  <div><strong>Time trial</strong><output aria-live="off" aria-label="Lap time">0:00.00</output></div>',
  '  <div><span role="status" data-inta-lap-status></span><span data-inta-lap-best></span><button type="button" aria-label="Close time trial">×</button></div>',
  '</aside>',
].join('\n'));
html = patch(html, /<button class="js-menu-trigger/u, '<button aria-label="World menu" class="js-menu-trigger');
html = patch(html, /<button class="js-map-trigger/u, '<button aria-label="World map" class="js-map-trigger');
html = patch(html, /(<div class="title">Options<\/div>\s*<table class="options">\s*<tbody>)/u,
  '$1' + [
    '<tr><td><label for="inta-camera-mode">Camera</label></td><td><select id="inta-camera-mode" data-inta-camera-select></select></td></tr>',
    '<tr><td><label for="inta-camera-fov">Field of view</label></td><td><input id="inta-camera-fov" data-inta-camera-fov type="range" min="-15" max="20" value="0"></td></tr>',
    '<tr><td><label for="inta-camera-sensitivity">Look sensitivity</label></td><td><input id="inta-camera-sensitivity" data-inta-camera-sensitivity type="range" min="0.3" max="2.5" step="0.1" value="1"></td></tr>',
    '<tr data-inta-personality-row hidden><td>Vehicle personality <output data-inta-trust></output></td><td><button type="button" data-inta-personality aria-pressed="true">Herbie mode</button></td></tr>',
    '<tr data-inta-vehicle-row hidden><td><label for="inta-vehicle-configuration">Herbie edition</label></td><td><select id="inta-vehicle-configuration" data-inta-vehicle></select></td></tr>',
  ].join('\n'));
html = patch(html, '                <div class="js-map-container map-container">', [
  '                <div class="inta-region-nav" aria-label="Regions">',
  '                    <strong data-inta-coast-coordinates hidden>Juniper Coast</strong>',
  '                    <button type="button" data-inta-region hidden>Choose region</button>',
  '                </div>',
  '                <div class="js-map-container map-container">',
].join('\n'));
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
  '<section class="js-modal modal inta-story" data-name="inta-coast-social" role="dialog" aria-modal="true" aria-labelledby="inta-coast-social-title">',
  '<div class="content"><button type="button" class="js-close close" aria-label="Close Social Quay">×</button>',
  '<h2 class="js-main-focus" id="inta-coast-social-title" tabindex="-1">Social Quay</h2>',
  '<nav aria-label="Connect with INTA">',
  ...socialLinks.filter(({url}) => url).map(({name, url}) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${name}</a>`),
  '</nav><ul aria-label="Email addresses">',
  ...mailAddresses.map(address => `<li><a href="mailto:${address}">${address}</a></li>`),
  '</ul></div></section>',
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
await copyFile(join(root,'scripts','free-roam-perspectives.mjs'),join(source,'sources','inta-perspectives.js'));
await copyFile(join(root,'scripts','free-roam-herbie.mjs'),join(source,'sources','inta-herbie.js'));
await copyFile(join(root,'scripts','free-roam-herbie-follow.mjs'),join(source,'sources','inta-herbie-follow.js'));
await copyFile(join(root,'scripts','free-roam-herbie-lights.mjs'),join(source,'sources','inta-herbie-lights.js'));
await copyFile(join(root,'scripts','free-roam-herbie-ragtop.mjs'),join(source,'sources','inta-herbie-ragtop.js'));
await copyFile(join(root,'scripts','herbie-trust.mjs'),join(source,'sources','inta-herbie-trust.js'));
await copyFile(join(root,'scripts','herbie-excitement.mjs'),join(source,'sources','inta-herbie-excitement.js'));
await copyFile(join(root,'scripts','free-roam-herbie-radio.mjs'),join(source,'sources','inta-herbie-radio.js'));
await copyFile(join(root,'scripts','herbie-odometer.mjs'),join(source,'sources','inta-herbie-odometer.js'));
await copyFile(join(root,'scripts','free-roam-career.mjs'),join(source,'sources','inta-career.js'));
await copyFile(join(root,'scripts','free-roam-profile.mjs'),join(source,'sources','inta-profile.js'));
for (const module of ['regions','coast','coast-layout','coast-worker']) {
  await copyFile(join(root,'scripts',`free-roam-${module}.mjs`),join(source,'sources',`inta-${module}.js`));
}
await copyFile(join(root,'scripts','free-roam-wordmark.json'),join(source,'sources','inta-wordmark.json'));
await copyFile(join(root,'assets','inta-brand','application-192.png'),join(source,'static','inta-application.png'));
const landingFile = 'sources/Game/World/Areas/LandingArea.js';
const landing = patch(archived(landingFile), /    setLetters\(\)[\s\S]*?\n    setKiosk\(\)/u,
  '    setLetters()\n    {\n        void installLandingBrand(this).catch(error => console.error("INTA landmark", error));\n    }\n\n    setKiosk()');
await writeFile(join(source,landingFile), "import { installLandingBrand } from '../../../inta-brand.js';\n" + landing);
const physicsFile = 'sources/Game/Physics/Physics.js';
await writeFile(join(source, physicsFile), archived(physicsFile));
const physicsVehicleFile = 'sources/Game/Physics/PhysicsVehicle.js';
let vehiclePhysics = patch(archived(physicsVehicleFile),
  '            this.controller.setWheelEngineForce(i, engineForce)',
  '            this.controller.setWheelEngineForce(i, this.intaRearDrive ? (i >= 2 ? engineForce * 2 * this.intaTorqueScale : 0) : engineForce)');
vehiclePhysics = patch(vehiclePhysics,
  'this.controller.setWheelSuspensionRestLength(i, this.suspensionsHeights[this.game.player.suspensions[i]])',
  'this.controller.setWheelSuspensionRestLength(i, this.suspensionsHeights[this.game.player.suspensions[i]] + (this.intaFrontHop?.[i] ?? 0) * 0.54)');
await writeFile(join(source, physicsVehicleFile), vehiclePhysics);
const playerFile = 'sources/Game/Player.js';
let player = archived(playerFile);
player = patch(player, "if(action.active)\n                this.honk()",
  "if(action.active && !this.intaOnFoot && !this.intaParkedCamera)\n                this.honk()");
player = patch(player, /const suspensionsUpdate = \(\) =>\n        \{\n            if\(this\.state !== Player\.STATE_DEFAULT\)/u,
  'const suspensionsUpdate = () =>\n        {\n            if(this.intaOnFoot || this.intaParkedCamera || this.state !== Player.STATE_DEFAULT)');
player = patch(player, /this\.game\.inputs\.nipple\.events\.on\('tap', \(\) =>\n        \{\n            this\.game\.inputs\.nipple\.jump\(\)/u,
  "this.game.inputs.nipple.events.on('tap', () =>\n        {\n            if(this.intaOnFoot || this.intaParkedCamera) return\n            this.game.inputs.nipple.jump()");
player = patch(player, '        this.braking = 0\n\n        if(this.state !== Player.STATE_DEFAULT)',
  '        this.braking = 0\n        if(this.game.intaRadioOpen)\n        {\n            this.braking = 1\n            return\n        }\n\n        if(this.state !== Player.STATE_DEFAULT)');
await writeFile(join(source, playerFile), player);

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
  '.inta-perspectives{position:fixed;z-index:8;right:max(.75rem,env(safe-area-inset-right));bottom:max(.7rem,env(safe-area-inset-bottom));display:flex;flex-wrap:wrap;gap:.25rem;justify-content:flex-end;max-width:calc(100% - 1.5rem);padding:.25rem;border:1px solid #a5bab16e;border-radius:.66rem;background:#172526eb;font:700 .8rem Nunito,sans-serif}',
  '.inta-perspectives button{min-height:2.75rem;border:0;border-radius:.36rem;padding:.4rem .69rem;background:transparent;color:#fff0d3;cursor:pointer;font:inherit}.inta-perspectives button:hover,.inta-perspectives button:focus-visible{background:#355151}.inta-perspectives button:focus-visible{outline:2px solid #fff0bd}.inta-perspectives button:disabled{opacity:.55;cursor:default}',
  '.inta-perspectives[hidden],.inta-perspectives button[hidden],html:not(.input-filter-wandering):not(.input-filter-racing) .inta-perspectives{display:none}.inta-perspective-status{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden;white-space:nowrap}',
  '.inta-vehicle-hint{position:fixed;z-index:7;left:50%;bottom:4.5rem;transform:translateX(-50%);padding:.32rem .65rem;border:1px solid #cfbd92a8;border-radius:.34rem;background:#20251eee;color:#fff3d5;box-shadow:0 .25rem .8rem #12121077;font:750 .85rem Nunito,sans-serif;pointer-events:none}.inta-vehicle-hint[hidden],html:not(.input-filter-wandering):not(.input-filter-racing) .inta-vehicle-hint{display:none}',
  '.inta-walk-pad{display:none;position:fixed;z-index:8;left:max(.5rem,env(safe-area-inset-left));bottom:max(4.5rem,calc(env(safe-area-inset-bottom) + 3.6rem));grid-template-columns:repeat(3,2.7rem);gap:.18rem;touch-action:none}.is-mode-touch.input-filter-wandering .inta-walk-pad:not([hidden]){display:grid}.inta-walk-pad button{min-height:2.7rem;border:1px solid #b6c3bb7d;border-radius:.34rem;background:#1a302ed9;color:#fff0d3;font:800 1.08rem Nunito,sans-serif;touch-action:none}.inta-walk-pad button:active{background:#436a60}.inta-walk-pad :first-child{grid-column:2}.inta-walk-pad :nth-child(2){grid-column:1}.inta-walk-pad :nth-child(n+5){font-size:.75rem}',
  '@media(pointer:coarse){.input-filter-wandering .inta-walk-pad:not([hidden]){display:grid}}',
  'html.inta-ground-aim body::after{content:"";position:fixed;z-index:7;left:50%;top:50%;width:5px;height:5px;border:1px solid #131b26;border-radius:50%;background:#fff5df;transform:translate(-50%,-50%);pointer-events:none}',
  '@media(pointer:coarse){.inta-perspectives [data-inta-pointer-lock]{display:none}}',
  '.options [data-inta-personality-row][hidden]{display:none}.options [data-inta-trust]{display:block;font-size:.84em}.options [data-inta-personality]{min-height:2.65rem;padding:.3rem .65rem;border:1px solid #c1baa6;background:#232c2a;color:#f8ecd5;border-radius:.35rem;font:inherit;cursor:pointer}',
  '.options [data-inta-vehicle-row][hidden]{display:none}.options :is([data-inta-camera-select],[data-inta-vehicle]){min-height:2.65rem;max-width:100%;padding:.25rem;border:1px solid #c1baa6;background:#232c2a;color:#f8ecd5;border-radius:.35rem;font:inherit}.options :is([data-inta-camera-fov],[data-inta-camera-sensitivity]){width:min(100%,8rem);accent-color:#c7a96e}',
  '.inta-radio-panel[open]{display:grid;gap:.68rem;width:min(24rem,calc(100vw - 2rem));max-height:calc(100dvh - 2rem);overflow:auto;margin:auto;padding:1rem;background:#272c29;color:#f9f2dc;border:1px solid #a99b78;border-radius:.75rem;box-shadow:0 .6rem 3rem #121311bb;font:650 .9rem Nunito,sans-serif}.inta-radio-panel::backdrop{background:#10181957}.inta-radio-panel:focus-visible{outline:2px solid #f7d29d}',
  '.inta-radio-header,.inta-radio-presets,.inta-radio-transport{display:flex;align-items:center;gap:.36rem}.inta-radio-header{position:sticky;top:-1rem;z-index:1;justify-content:space-between;margin:-1rem -1rem 0;padding:.6rem 1rem;background:#272c29;border-bottom:1px solid #81734866}.inta-radio-header h2{font-size:1.19rem;margin:0}.inta-radio-panel button{min-height:2.55rem;border:1px solid #85775c;border-radius:.32rem;padding:.3rem .58rem;background:#3d3b2e;color:inherit;cursor:pointer;font:inherit}.inta-radio-presets button{flex:1}.inta-radio-panel button:focus-visible{outline:2px solid #f7d29d}.inta-radio-panel button:disabled{opacity:.5;cursor:default}',
  '.inta-radio-display{padding:.6rem .74rem;border:1px solid #817348;border-radius:.27rem;background:#1a241f;color:#f0d19b}.inta-radio-display output{font:700 1.35rem monospace}.inta-radio-display p,.inta-radio-note{margin:.24rem 0 0;font-size:.81rem}.inta-radio-panel input[type=range],.inta-radio-import input{display:block;width:100%;margin:.17rem 0 0;accent-color:#dbb274}.inta-radio-note{color:#cfc8b4}',
  '.inta-radio-stream summary{cursor:pointer}.inta-radio-stream form{display:grid;gap:.45rem;padding-top:.5rem}.inta-radio-stream input{display:block;width:100%;min-height:2.5rem;padding:.3rem .48rem;color:#f9f2dc;background:#1a241f;border:1px solid #85775c;border-radius:.32rem;font:inherit}',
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
  '.inta-paint-options button[hidden]{display:none}',
  '.modals .inta-garage .content{width:min(23.5rem,calc(100vw - 1.25rem));max-height:calc(100dvh - 1.25rem);overflow:auto}.inta-paint-options{grid-template-columns:repeat(3,minmax(0,1fr))}.inta-paint-options button{font-size:.77rem;gap:.4rem}.inta-paint-options button span{width:.8rem;flex-shrink:0}',
  '.inta-effect-wheel{padding:.7rem;margin:.1rem 0 .7rem;border:1px solid #638e8c63;border-radius:.6rem;background:#081c24}.inta-effect-switch{display:flex;gap:.35rem;margin-bottom:.65rem}.inta-effect-switch button{flex:1;min-height:1.8rem}.inta-effect-switch [aria-pressed="true"]{background:#a8ead4;color:#122e31}',
  '.inta-wheel-layout{display:grid;grid-template-columns:minmax(0,.92fr) minmax(0,1fr);align-items:center;gap:.65rem}.inta-color-wheel{aspect-ratio:1;border-radius:50%;margin:.15rem;position:relative;touch-action:none;cursor:crosshair;border:2px solid #e3faea;box-shadow:0 0 0 3px #32585c,0 6px 16px #030f19;background:radial-gradient(closest-side,#fff,transparent),conic-gradient(from 90deg,red,#ff0,#0f0,#0ff,blue,#f0f,red)}',
  '.inta-color-wheel i{position:absolute;left:var(--pick-x,50%);top:var(--pick-y,50%);width:1rem;height:1rem;transform:translate(-50%,-50%);border:2px solid #fff;border-radius:50%;box-shadow:0 0 0 1px #182930;background:var(--sample);pointer-events:none}',
  '.inta-wheel-fields{display:grid;gap:.2rem;min-width:0}.inta-wheel-fields label{font:700 .68rem Nunito,sans-serif;display:grid;grid-template-columns:4.2rem minmax(0,1fr);align-items:center}.inta-wheel-fields input[type=range]{width:100%;margin:0;accent-color:#96e9cf}.inta-hex-field{grid-template-columns:.92rem 1.65rem minmax(0,1fr)!important;gap:.25rem}.inta-hex-swatch{height:.83rem;border-radius:.18rem;background:var(--sample);border:1px solid #fff6}.inta-hex-field input{width:100%;background:#142e3a;color:#e8f7ed;border:1px solid #71a7a688;border-radius:.25rem;padding:.23rem .32rem;font:600 .72rem monospace}.inta-wheel-fields button{padding:.1rem .3rem;min-height:1.55rem;font-size:.72rem}',
  '@media(max-width:650px){.modals:has(.inta-garage.is-displayed){align-items:flex-end;justify-content:center;padding:.6rem;background:linear-gradient(0deg,#121b27e6,transparent 65%)}.modals .inta-garage .content{padding:.7rem}.inta-paint-options{grid-template-columns:repeat(3,minmax(0,1fr))}.inta-paint-options button{gap:.3rem;line-height:1.05}.inta-paint-options button span{width:.7rem;flex-shrink:0}}',
  '.inta-region-nav{position:absolute;z-index:900;left:50%;top:.7rem;transform:translateX(-50%);display:flex;gap:.55rem;align-items:center;white-space:nowrap;color:#f7edce;font:800 .88rem Nunito,sans-serif}.inta-region-nav strong{background:#101d23d9;padding:.5rem .65rem;border-radius:.35rem}.inta-region-nav button,.inta-crossing button{font:800 .88rem Nunito,sans-serif;color:#fff4d6;background:#182e32;border:1px solid #dfa869;border-radius:.35rem;padding:.53rem .72rem;cursor:pointer;min-height:2.5rem}.inta-region-nav button:focus-visible,.inta-crossing button:focus-visible{outline:2px solid #f8d6a4;outline-offset:3px}',
  '.inta-crossing{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:#172727;color:#f9e5bb;font:850 clamp(1rem,3vw,1.55rem) Nunito,sans-serif;text-align:center}.inta-crossing[hidden],[data-inta-region][hidden],[data-inta-coast-coordinates][hidden]{display:none!important}.inta-crossing p{margin:0 0 .75rem}.modals .map .location[role=button]:focus-visible .pin{outline:3px solid #ffdea4;outline-offset:4px}',
  '@media(max-width:520px){.inta-region-nav{top:auto;bottom:.45rem;left:.5rem;transform:none}.inta-region-nav strong{display:none}.inta-region-nav button{font-size:.81rem;padding:.4rem .58rem;min-height:2.55rem}}',
  '.inta-lap{position:absolute;z-index:8;left:.8rem;bottom:.8rem;min-width:11rem;border:1px solid #dca974aa;border-radius:.55rem;padding:.55rem .65rem;background:#182c30e8;color:#fff2d1;font:750 .82rem Nunito,sans-serif;box-shadow:0 6px 18px #131d2290}.inta-lap[hidden]{display:none}.inta-lap div{display:flex;gap:.6rem;align-items:center;justify-content:space-between}.inta-lap output{font:800 1.18rem Nunito,sans-serif;font-variant-numeric:tabular-nums}.inta-lap [data-inta-lap-status],.inta-lap [data-inta-lap-best]{color:#d9d5bc}.inta-lap button{background:#fff1;color:inherit;border:1px solid #fff5;border-radius:.3rem;min-width:1.8rem;min-height:1.8rem;cursor:pointer;font:800 1.1rem Nunito,sans-serif}.inta-lap button:focus-visible{outline:2px solid #f8d6a4}.is-mode-touch .inta-lap{bottom:auto;top:7.45rem;min-width:9rem;font-size:.72rem}',
].join('\n'));
let game = patch(archived('sources/Game/Game.js'), /this\.init\(\)/u, [
  'this.init()',
  "            .then(() => window.dispatchEvent(new Event('inta-world-ready')))",
  "            .catch(error => { console.error(error); window.dispatchEvent(new Event('inta-world-error')) })",
].join('\n'));
game = patch(game, "        const cb = '?cb=1'", [
  "        const cb = '?cb=1'",
  '        const coast = regionId === "juniper-coast"',
  "        const region = coast ? import('../inta-coast.js').then(level => level.loadCoast(travelTo)) : null",
].join('\n'));
game = patch(game, "        ])\n        this.options = new Options()", [
  "        ].filter(([id]) => !coast || id !== 'respawnsReferencesModel'))",
  '        this.intaRegion = await region',
  '        this.options = new Options()',
].join('\n'));
game = patch(game, '            ],\n            (toLoad, total) =>', [
  '            ].filter(([id]) => !coast ||',
  '                /^(foliageTexture|vehicle|floorSlabsTexture|whisperFlameTexture|overlayPatternTexture|interactivePointsKeyIcon.+Texture|achievementsGlyphsTexture|(cherry|oak|birch)TreesVisualModel|benchesModel|lanternsModel|areasModel)$/.test(id)),',
  '            (toLoad, total) =>',
].join('\n'));
game = patch(game, 'this.resources = { ...newResources, ...this.resources }',
  'this.resources = { ...newResources, ...this.resources, ...this.intaRegion?.resources }');
game = patch(game, 'this.tornado = new Tornado()', 'if (!coast) this.tornado = new Tornado()');
game = patch(game, 'if(this.quality.level === 0 &&', 'if(!coast && this.quality.level === 0 &&');
await writeFile(join(source,'sources','Game','Game.js'), "import { regionId, travelTo } from '../inta-regions.js'\n" + game);
const regionWorldFile = 'sources/Game/World/World.js';
const regionWorld = patch(archived(regionWorldFile),'            this.visualTornado = new VisualTornado()', [
  '            if (this.game.intaRegion) {',
  '                this.areas = {}',
  '                this.game.intaRegion.install(this.game)',
  '                return',
  '            }',
  '            this.visualTornado = new VisualTornado()',
].join('\n'));
await writeFile(join(source,regionWorldFile),regionWorld);
const sceneryFile = 'sources/Game/World/Scenery.js';
let scenery = patch(archived(sceneryFile), '    constructor()', '    constructor(roadMesh)');
scenery = patch(scenery, '        this.references = new References()', [
  '        this.references = new References()',
  '        if (roadMesh) {',
  "            this.references.items.set('road',[roadMesh])",
  '            this.setRoad()',
  "            this.game.ticker.events.on('tick', () => this.update())",
  '            return',
  '        }',
].join('\n'));
await writeFile(join(source,sceneryFile),scenery);
const respawnFile = 'sources/Game/Respawns.js';
await writeFile(join(source,respawnFile),patch(archived(respawnFile),'        this.items = new Map()', [
  '        this.items = this.game.intaRegion?.respawns() ?? new Map()',
  '        if (this.game.intaRegion) return',
].join('\n')));
const terrainFile = 'sources/Game/Terrain.js';
let terrain = patch(archived(terrainFile), '        const update = () =>', [
  '        if (this.game.intaRegion) this.colors = [',
  "            { stop: .12, value: '#d0ba8c' },",
  "            { stop: .34, value: '#65bdb0' },",
  "            { stop: .93, value: '#194962' },",
  '        ]',
  '        const update = () =>',
].join('\n'));
terrain = patch(terrain,"uniform(color('#b8b62e'))", "uniform(color(this.game.intaRegion ? '#72905d' : '#b8b62e'))");
await writeFile(join(source,terrainFile),terrain);
const floorFile = 'sources/Game/World/Floor.js';
let floor = patch(archived(floorFile), "        const slabHighColor = uniform(color('#ffcf8b'))", "        const slabHighColor = uniform(color(this.game.intaRegion ? '#dcc6a1' : '#ffcf8b'))");
floor = patch(floor, "        const slabLowColor = uniform(color('#a87762'))", "        const slabLowColor = uniform(color(this.game.intaRegion ? '#a99275' : '#a87762'))");
floor = patch(floor, '            newPosition.y.addAssign(terrainData.b.mul(-1.5).mul(uvDim))', [
  '            const coast = this.game.intaRegion',
  '            const elevation = coast ? terrainData.a.remap(0,1,...coast.heightRange) : terrainData.b.mul(-1.5)',
  '            newPosition.y.addAssign(elevation.mul(uvDim))',
].join('\n'));
await writeFile(join(source,floorFile),floor);
const grassFile = 'sources/Game/World/Grass.js';
await writeFile(join(source,grassFile),patch(archived(grassFile),'            const vertexPosition = position3.add(shape)', [
  '            const vertexPosition = position3.add(shape)',
  '            if (this.game.intaRegion) vertexPosition.y.addAssign(terrainData.a.remap(0,1,...this.game.intaRegion.heightRange))',
].join('\n')));
const overlayFile = 'sources/Game/Overlay.js';
let overlay = patch(archived(overlayFile), "overwrite: true, duration: 2, onComplete:", "overwrite: true, duration: this.game.intaRegion ? .38 : 2, onComplete:");
overlay = patch(overlay, "overwrite: true, duration: 4, onComplete:", "overwrite: true, duration: this.game.intaRegion ? .58 : 4, onComplete:");
await writeFile(join(source,overlayFile),overlay);
let map = patch(archived('sources/Game/Map.js'), '        for(const item of this.locations.items)', [
  '        if (this.game.intaRegion) this.locations.items = this.game.intaRegion.mapLocations',
  "        else if (this.game.respawns.getByName('inta-garage'))",
  "            this.locations.items.push({ name: 'INTA Paintworks', respawnName: 'inta-garage', offset: { x: 0, y: 0 } })",
  '',
  '        for(const item of this.locations.items)',
].join('\n'));
map = patch(map, "            element.classList.add('location')", [
  "            element.classList.add('location')",
  "            element.setAttribute('role','button')",
  "            element.tabIndex = 0",
  "            element.addEventListener('keydown', event => {",
  "                if (event.key === 'Enter' || event.key === ' ') {",
  '                    event.preventDefault()',
  '                    event.stopPropagation()',
  '                    element.click()',
  '                }',
  '            })',
].join('\n'));
map = patch(map, "            const url = this.game.dayCycles.intervalEvents", "            const url = this.game.intaRegion ? this.game.intaRegion.mapTexture() : this.game.dayCycles.intervalEvents");
await writeFile(join(source,'sources','Game','Map.js'),map);
const trailsFile = 'sources/Game/Trails.js';
let trails = patch(archived(trailsFile), '        this.emissiveMultiplier = uniform(5)',
  '        this.emissiveMultiplier = uniform(5)\n        this.intaTint = uniform(new THREE.Color())\n        this.intaTintMix = uniform(0)');
trails = patch(trails, 'modelViewMatrix, positionGeometry', 'modelViewMatrix, mix, positionGeometry');
trails = patch(trails, 'item.alpha = 0', 'item.alpha = 0\n        item.intaWidth = uniform(1)');
trails = patch(trails, 'vec3(positionGeometry.x, positionGeometry.y, 0)', 'vec3(positionGeometry.x.mul(item.intaWidth), positionGeometry.y.mul(item.intaWidth), 0)');
trails = patch(trails, 'axis.assign(axis.normalize())', 'axis.assign(axis.div(sinTheta.max(0.0001)))');
trails = patch(trails, 'return vec4(vec3(baseColor), ratio.oneMinus().mul(alpha))',
  'return vec4(mix(baseColor, this.intaTint.mul(baseColor.r.max(baseColor.g).max(baseColor.b)), this.intaTintMix), ratio.oneMinus().mul(alpha))');
trails = patch(trails, 'const positionDelta = item.lastPosition.clone().sub(item.position)\n            const distance = positionDelta.length()', `const distance = item.lastPosition.distanceTo(item.position)

            // Recovery, fast travel and switching cars must never connect distant trail segments.
            if(distance > 12)
            {
                for(let index = 0; index < data.length; index += 4)
                {
                    data[index] = item.position.x
                    data[index + 1] = item.position.y
                    data[index + 2] = item.position.z
                    data[index + 3] = 0
                }
                item.lastPosition.copy(item.position)
                item.dataTexture.needsUpdate = true
                continue
            }`);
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
reveal = patch(reveal, 'const speedMultiplier = location.hash.match(/skip/i) ? 4 : 1', 'const speedMultiplier = this.game.intaRegion || location.hash.match(/skip/i) ? 4 : 1');
reveal = patch(reveal, /value: 30,\n\s*ease: 'back.in\(1.3\)',\n\s*duration: 2 \/ speedMultiplier/u,
  "value: 45,\n                    ease: 'power2.out',\n                    duration: .56 / speedMultiplier");
reveal = patch(reveal, "ease: 'back.in(1.5)',\n                    duration: 1.75 / speedMultiplier",
  "ease: 'power2.out',\n                    duration: .56 / speedMultiplier");
await writeFile(join(source,'sources','Game','Reveal.js'), "import { finishCrossing } from '../inta-regions.js'\n" + patch(reveal, /this.game.inputs.events.on\('introStart', inputCallback\)/u, [
  "this.game.inputs.events.on('introStart', inputCallback)",
  '                    enter.hidden = false',
  "                    enter.addEventListener('click', next, { once: true })",
  '                    finishCrossing(next)',
].join('\n')));
const title = patch(archived('sources/Game/Title.js'), /document\.title = 'Bruno'/u, "document.title = 'INTA Free Roam '");
await writeFile(join(source,'sources','Game','Title.js'),title);

const env = {...process.env,VITE_SERVER_URL:'',VITE_ANALYTICS_TAG:'',VITE_GAME_PUBLIC:'',VITE_MUSIC:'1',VITE_LOG:'',VITE_COMPRESSED:'1',VITE_WHISPERS_COUNT:'30',VITE_PLAYER_SPAWN:'',VITE_DAY_CYCLE_PROGRESS:'',VITE_YEAR_CYCLE_PROGRESS:''};
let existing;
if (await info(runtime)) {
  const expected = join(await realpath(work), 'free-roam-runtime');
  if (await realpath(runtime) !== expected) throw Error('Free Roam output resolves outside its workspace.');
  existing = JSON.parse(await readFile(join(runtime,'manifest.json'),'utf8'));
  if (existing.schema !== 1 || existing.revision !== revision) throw Error('Refusing to replace an unrelated runtime.');
}
const manifestBytes = files => JSON.stringify({schema:1,revision,entry:'index.html',files},null,2) + '\n';
let files;
if (existing && process.env.INTA_FREE_ROAM_REUSE_STATIC === '1') {
  // A local iteration can rebuild the bundle without rewriting the pinned public assets.
  // Revalidate them before publishing a manifest, including the files owned by INTA.
  const generated = path => path === 'index.html' || path.startsWith('assets/');
  const authored = new Set(['inta-icon.png','inta-application.png','folio-license.txt','basis/basis_transcoder.js',
    ...Object.keys(fonts).map(name => `fonts/${name}`)]);
  const publicFiles = [];
  for (const file of existing.files) {
    if (generated(file.path)) continue;
    if (!/^[\w .@()+,&!'-]+(?:\/[\w .@()+,&!'-]+)*$/u.test(file.path) || file.path.split('/').some(part => part === '..' || part === '.')) {
      throw Error('Unexpected Free Roam asset path');
    }
    const target = join(runtime,file.path);
    if (!(await info(target))?.isFile() || await digest(target) !== file.sha256) throw Error('Run a full rebuild to restore ' + file.path);
    if (!authored.has(file.path)) { publicFiles.push(file); continue; }
    const input = join(source,'static',file.path);
    const sha256 = await digest(input);
    if (sha256 !== file.sha256) await copyFile(input,target);
    publicFiles.push({path:file.path,bytes:(await lstat(input)).size,sha256});
  }
  const configuration = 'vite.inta-bundle.config.mjs';
  await writeFile(join(source,configuration), "import config from './vite.config.js';\nexport default {...config,build:{...config.build,copyPublicDir:false,outDir:'../inta-bundle'}};\n");
  npm(['run','build','--','--config',configuration],env);
  const bundle = join(source,'inta-bundle');
  const compiled = await inventory(bundle);
  await Promise.all(compiled.filter(file => file.path !== 'index.html').map(file => copyFile(join(bundle,file.path),join(runtime,file.path))));
  for (const file of vehicleAssets) {
    const target = join(runtime, file.path);
    if (!(await info(target)) || await digest(target) !== file.sha256) {
      if (file.data) await writeFile(target, file.data);
      else await copyFile(file.input, target);
    }
  }
  await copyFile(join(bundle,'index.html'),join(runtime,'index.html'));
  files = [...publicFiles,...compiled,...vehicleAssets.map(({path,bytes,sha256}) => ({path,bytes,sha256}))].sort((a,b) => a.path.localeCompare(b.path,'en'));
  const pendingManifest = join(runtime,'manifest.json.next');
  await writeFile(pendingManifest,manifestBytes(files));
  await rename(pendingManifest,join(runtime,'manifest.json'));
  const retained = new Set([...compiled,...vehicleAssets].map(file => file.path));
  for (const file of existing.files) {
    if (/^assets\/[\w.-]+$/u.test(file.path) && !retained.has(file.path)) await rm(join(runtime,file.path));
  }
} else {
  npm(['run','build'],env);
  const dist = join(source,'dist');
  for (const file of vehicleAssets) {
    const target = join(dist,file.path);
    if (file.data) await writeFile(target, file.data);
    else await copyFile(file.input, target);
  }
  for (const master of ['Baguira.wav','Boy.wav','Sudo.wav']) await rm(join(dist,'sounds','musics',master));
  files = await inventory(dist);
  await writeFile(join(dist,'manifest.json'),manifestBytes(files));
  if (existing) await rm(runtime,{recursive:true});
  await rename(dist,runtime);
}
console.log(JSON.stringify({files:files.length,bytes:files.reduce((n, file) => n + file.bytes,0),
  extensions:[...new Set(files.map(file => extname(file.path)))].sort(),runtime}));

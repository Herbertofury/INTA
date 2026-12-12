#!/usr/bin/env node
/** Deterministic customer-site build; the technician Hub remains independent. */
import {cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {dirname, extname, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

import {ANATOMY_PREFIX, anatomyAsset, copyAnatomy} from './pc-anatomy-assets.mjs';
import {desktopOrigin} from '../customer/desktop-origin.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'customer');
const OWNER = 'inta-customer-build-v1';
const WORLD_PATH = 'flagship/free-roam/';
const WORLD_DIRECTORY = join(ROOT, 'outputs', 'flagship-upstream', 'free-roam-runtime');
const WORLD_REVISION = '70764a94756cc4de564e493c8ba46c4b5fe03ed1';
let worldInventoryCache;

function freeRoamInventory() {
  const manifest = join(WORLD_DIRECTORY, 'manifest.json');
  if (!regularFile(manifest)) return null;
  const info = lstatSync(manifest);
  const stamp = `${info.mtimeMs}:${info.size}`;
  if (worldInventoryCache?.stamp === stamp) return worldInventoryCache;
  const parsed = JSON.parse(readFileSync(manifest, 'utf8'));
  if (parsed.schema !== 1 || parsed.revision !== WORLD_REVISION || parsed.entry !== 'index.html' || !Array.isArray(parsed.files)) {
    throw Error('Free Roam source must match the pinned world revision.');
  }
  const files = new Map();
  for (const part of parsed.files) {
    if (typeof part.path !== 'string' || !/^[a-z0-9_@/ .-]+$/iu.test(part.path)
      || part.path.split('/').some(name => !name || name.startsWith('.') || name.trim() !== name || name.endsWith('.'))
      || files.has(part.path) || part.path === 'manifest.json'
      || !Number.isSafeInteger(part.bytes) || part.bytes < 0 || part.bytes > 25 * 1024 ** 2
      || !/^[a-f0-9]{64}$/u.test(part.sha256)) throw Error('Invalid Free Roam runtime inventory.');
    files.set(part.path, part);
  }
  if (!files.has('index.html')) throw Error('Free Roam runtime entry is missing.');
  worldInventoryCache = {stamp, manifest, files};
  return worldInventoryCache;
}

function revealFreeRoam(html) {
  return html.replace('data-free-roam-nav hidden', 'data-free-roam-nav');
}
const TOP_EXTENSIONS = new Set(['.html', '.css', '.js', '.mjs', '.json', '.webmanifest', '.wasm']);
const ASSET_EXTENSIONS = new Set(['.png', '.gif', '.jpg', '.jpeg', '.svg', '.webp', '.avif', '.ico', '.woff', '.woff2', '.json', '.txt', '.wasm', '.wav', '.pcm']);
const CORE_EXTENSIONS = new Set(['.wasm', '.js', '.json']);
// Only these browser modules are public. The adjacent converter, validators,
// original TypeScript and any future tests remain source-only.
const COMPANION_RUNTIME_FILES = Object.freeze([
  'assets/mascots/acs-worker.js',
  'assets/mascots/acs-convert.js',
  'assets/mascots/wav-pcm.js',
  'assets/mascots/vendor/vivify/parse.js',
  'assets/mascots/vendor/vivify/binary-reader.js',
  'assets/mascots/vendor/vivify/rle.js',
  'assets/mascots/vendor/vivify/image.js',
]);
const COMPANION_RUNTIME = new Set(COMPANION_RUNTIME_FILES);
const EMULATOR_RUNTIME = new Set(['assets/emulator/libv86.js','assets/emulator/v86-scheduler.js','assets/emulator/seabios-rel-1.16.2-source.tar.gz','assets/emulator/seabios.bin','assets/emulator/vgabios.bin','assets/emulator/freedos-minimal.img','assets/emulator/freedos-kernel2046-source.zip','assets/emulator/freedos-freecom086-source.zip','assets/emulator/kolibri.img']);
const PRIVATE_DIRECTORIES = new Set(['server', 'private', 'test', 'tests', '__tests__', '__fixtures__', 'scripts', 'node_modules']);
export const CARD_TOOL_IDS = Object.freeze(['autoruns', 'process-explorer', 'crystaldiskinfo', 'osquery', 'sysmon', 'wireshark', 'testdisk', 'system-informer', 'clamav', 'ventoy', '7zip', 'restic', 'gparted', 'clonezilla', 'defender-offline', 'adwcleaner', 'malwarebytes', 'rclone', 'winmerge', 'winscp']);
const ENGINE_FILES = Object.freeze(['threat-catalog.js', 'cyber-survivors.js', 'card-game.js', 'card-game.css']);
const BRAND_FILES = Object.freeze(['application-64.png', 'application-192.png', 'application-512.png', 'heritage-192.png']);

function regularFile(path) { return existsSync(path) && lstatSync(path).isFile() && !lstatSync(path).isSymbolicLink(); }
function ensureDirectory(path) {
  if (existsSync(path) && (!lstatSync(path).isDirectory() || lstatSync(path).isSymbolicLink())) throw Error(`Expected a regular directory: ${path}`);
  mkdirSync(path, {recursive: true});
}
function assertRegularTree(path) {
  const info = lstatSync(path);
  if (info.isSymbolicLink() || (!info.isFile() && !info.isDirectory())) throw Error(`Refusing special build input: ${path}`);
  if (info.isDirectory()) for (const item of readdirSync(path)) assertRegularTree(join(path, item));
}
function copy(source, destination) {
  if (!regularFile(source)) throw Error(`Missing regular build input: ${source}`);
  ensureDirectory(dirname(destination));
  cpSync(source, destination, {dereference: false});
}
function privateSourcePath(route) {
  const parts = route.split('/');
  return parts.some(part => part.startsWith('.') || PRIVATE_DIRECTORIES.has(part.toLowerCase()))
    || /(?:^|[._-])(?:test|spec|fixture)(?:[._-]|$)/iu.test(parts.at(-1));
}
function companionSourceFiles() {
  const path = join(SOURCE, 'assets/mascots/provenance.json');
  if (!regularFile(path)) return [];
  const provenance = JSON.parse(readFileSync(path, 'utf8'));
  return Object.values(provenance.characters || {}).flatMap(character => {
    const local = character['source.acs']?.local;
    if (!local) return [];
    if (!/^[a-z0-9-]+\/source\.acs$/u.test(local)) throw Error('An ACS source must identify one catalog character and its source.acs file.');
    return [`assets/mascots/${local}`];
  });
}
function publicSourcePath(route) {
  if (privateSourcePath(route) || /^assets\/mascots\/(?:dot|saeko)\/map\.png$/u.test(route)) return false;
  const extension = extname(route).toLowerCase();
  if (!route.includes('/')) return route !== 'worker.mjs' && TOP_EXTENSIONS.has(extension);
  if (route === 'assets/pinball/iona.bin' || route === 'assets/pinball/danger.bin') return true;
  if (COMPANION_RUNTIME.has(route)) return true;
  if (EMULATOR_RUNTIME.has(route)) return true;
  if (/^assets\/cyber-survivors\/(?:(?:rapier|renderer-vendor)\.mjs|(?:chimney_detailed|structure_closed|machine_barrelLarge|turret_single|barrel|corridor-wide|craft_cargoA|gate-door-window|machine_generatorLarge|machine_wireless|meteor_detailed|satelliteDish_detailed)\.glb)$/u.test(route)) return true;
  if (/^assets\/pinball\/(?:bumper|flipper|pulse|shield|drone-down|transfer-launch|transfer-dock)\.ogg$/u.test(route)) return true;
  if (extension === '.acs') return companionSourceFiles().includes(route);
  if (route.startsWith('assets/')) return ASSET_EXTENSIONS.has(extension);
  if (route.startsWith('core/')) return CORE_EXTENSIONS.has(extension);
  return false;
}
function copyTree(source, destination) {
  if (!existsSync(source)) return;
  assertRegularTree(source);
  for (const item of readdirSync(source, {withFileTypes: true})) {
    const input = join(source, item.name), output = join(destination, item.name);
    const route = relative(SOURCE, input).split(sep).join('/');
    if (privateSourcePath(route)) continue;
    if (item.isDirectory()) copyTree(input, output);
    else if (publicSourcePath(route)) copy(input, output);
  }
}
function writeJson(path, value) { ensureDirectory(dirname(path)); writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`); }

const newsAssets = new Map([
  ['news/reader.js', 'portal/news-reader.js'], ['news/reader.css', 'portal/news-reader.css'],
  ['news/digest.json', 'data/news-digest.json'], ['news/sources.json', 'data/news-sources.json']
]);

export function cardToolCatalog() {
  const all = JSON.parse(readFileSync(join(ROOT, 'data/tools.json'), 'utf8'));
  const tools = CARD_TOOL_IDS.map(id => {
    const tool = all.find(item => item.id === id);
    if (!tool) throw Error(`Packet Duel requires missing canonical tool: ${id}`);
    if (!/^https:\/\//u.test(tool.homepage || tool.sourceUrl || '')) throw Error(`Packet Duel tool has no canonical HTTPS source: ${id}`);
    return tool;
  });
  const brands = JSON.parse(readFileSync(join(ROOT,'data','brand-icons.json'),'utf8'));
  const entries = brands.brands.filter(row => CARD_TOOL_IDS.includes(row.toolId) && row.assetId);
  const assets = Object.fromEntries([...new Set(entries.map(row => row.assetId))].map(id => {
    const asset = brands.assets[id];
    if (!/^assets\/brand-icons\/[a-f0-9]{20}\.png$/u.test(asset?.path))
      throw Error('Packet Duel publisher icon has an invalid path.');
    const bytes = readFileSync(join(ROOT,asset.path));
    if (createHash('sha256').update(bytes).digest('hex') !== asset.sha256)
      throw Error('Packet Duel publisher icon differs from its recorded source.');
    return [id,{dataUri:'data:image/png;base64,' + bytes.toString('base64')}];
  }));
  return {tools,brands:{assets,brands:entries.map(({toolId,assetId})=>({toolId,assetId}))}};
}

/** Resolve only explicitly public source routes; never expose server/tests. */
export function customerAsset(pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  if (!decoded.startsWith('/') || decoded.includes('\\') || decoded.includes('\0') || decoded.split('/').some(part => part === '..' || part.startsWith('.'))) return null;
  const route = decoded === '/' ? 'index.html' : decoded.slice(1);
  if (newsAssets.has(route)) return {path:join(ROOT, newsAssets.get(route)),extension:extname(route)};
  if (route === 'game-engines/card-tools.json') return {data: Buffer.from(`${JSON.stringify(cardToolCatalog())}\n`), extension: '.json'};
  if (route.startsWith(ANATOMY_PREFIX)) return anatomyAsset(route.slice(ANATOMY_PREFIX.length));
  if (route.startsWith(WORLD_PATH)) {
    const world = freeRoamInventory();
    const name = route.slice(WORLD_PATH.length);
    if (!world || (name !== 'manifest.json' && !world.files.has(name))) return null;
    const path = join(WORLD_DIRECTORY, name);
    if (!regularFile(path) || !realpathSync(path).startsWith(`${realpathSync(WORLD_DIRECTORY)}${sep}`)) return null;
    return {path, extension: extname(path).toLowerCase()};
  }
  if (route === 'index.html' && freeRoamInventory()) {
    return {data: Buffer.from(revealFreeRoam(readFileSync(join(SOURCE, route), 'utf8'))), extension: '.html'};
  }
  if (route.startsWith('game-engines/')) {
    const name = route.slice('game-engines/'.length);
    return ENGINE_FILES.includes(name) ? {path: join(ROOT, 'portal', name), extension: extname(name)} : null;
  }
  if (route.startsWith('assets/') && BRAND_FILES.includes(route.slice(7))) return {path: join(ROOT, 'assets/inta-brand', route.slice(7)), extension: '.png'};
  if (!publicSourcePath(route)) return null;
  const filename = resolve(SOURCE, route);
  if (!regularFile(filename)) return null;
  const realSource = realpathSync(SOURCE), actual = realpathSync(filename);
  if (!actual.startsWith(`${realSource}${sep}`)) return null;
  return {path: filename, extension: extname(filename).toLowerCase()};
}

function resetOwnedOutput(directory, markerRelative) {
  if (existsSync(directory)) {
    assertRegularTree(directory);
    const entries = readdirSync(directory);
    if (entries.length) {
      const marker = join(directory, markerRelative);
      if (!regularFile(marker) || JSON.parse(readFileSync(marker, 'utf8')).owner !== OWNER) throw Error(`Refusing to replace an output not owned by this builder: ${directory}`);
    }
    rmSync(directory, {recursive: true});
  }
  ensureDirectory(directory);
}

function buildClient(destination, version, desktop) {
  ensureDirectory(destination);
  for (const [route, source] of newsAssets) copy(join(ROOT, source), join(destination, route));
  copyAnatomy(destination);
  for (const item of readdirSync(SOURCE, {withFileTypes: true})) {
    if (!item.isFile() || !publicSourcePath(item.name)) continue;
    const input = join(SOURCE, item.name), output = join(destination, item.name);
    // Page HTML and its Petz module graph must come from the same release on warm browser caches.
    const references = item.name === 'index.html' ? /(["'])(petz-control\.mjs|petz\.css)\1/gu
      : /^petz5?-[a-z-]+\.mjs$/u.test(item.name) ? /(["'])(\.\/petz5?-[a-z-]+\.mjs)\1/gu : null;
    if (references) {
      const content = readFileSync(input, 'utf8').replace(references, (_, quote, path) => `${quote}${path}?v=${version}${quote}`);
      writeFileSync(output, content);
    } else copy(input, output);
  }
  copyTree(join(SOURCE, 'assets'), join(destination, 'assets'));
  copyTree(join(SOURCE, 'core'), join(destination, 'core'));
  // Exercise the actual worker dependency graph during every build. A newly
  // added parser import must be deliberately made public before publication.
  for (const route of COMPANION_RUNTIME_FILES) {
    const file = join(destination, route);
    if (!regularFile(file)) throw Error(`Missing companion runtime module: ${route}`);
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\b(?:import|export)\s+(?:[^'";]*?\s+from\s*)?['"](\.[^'"]+)['"]/gu)) {
      const dependency = resolve(dirname(file), match[1]);
      if (!dependency.startsWith(`${resolve(destination)}${sep}`) || !regularFile(dependency)) throw Error(`Companion module ${route} imports an unavailable public file: ${match[1]}`);
    }
  }
  for (const route of companionSourceFiles()) if (!regularFile(join(destination, route))) throw Error(`Missing provenance-listed ACS sample: ${route}`);
  for (const name of BRAND_FILES) copy(join(ROOT, 'assets/inta-brand', name), join(destination, 'assets', name));
  for (const name of ENGINE_FILES) copy(join(ROOT, 'portal', name), join(destination, 'game-engines', name));
  if (process.env.INTA_CATZ_STAGE) {
    const staged = realpathSync(process.env.INTA_CATZ_STAGE);
    const manifest = JSON.parse(readFileSync(join(SOURCE, 'petz-release.json'), 'utf8'));
    for (const {file, size, sha256} of Object.values(manifest.artifacts)) {
      if (!/^catz-[a-z]+-[a-f0-9]{64}\.(?:mjs|(?:wasm|bin|pack)\.gz)$/u.test(file)) throw Error('Invalid staged Catz artifact name.');
      const input = join(staged, file);
      const bytes = readFileSync(input);
      if (bytes.length !== size || createHash('sha256').update(bytes).digest('hex') !== sha256) throw Error(`Catz artifact did not match its release manifest: ${file}`);
      copy(input, join(destination, 'petz-media', file));
    }
  }
  writeJson(join(destination, 'game-engines/card-tools.json'), cardToolCatalog());
  let sourceRevision;
  try { sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: ROOT, encoding: 'utf8', stdio: ['ignore','pipe','ignore']}).trim(); }
  catch { /* Build output can be prepared from a source export without Git. */ }
  writeJson(join(destination, 'build-info.json'), {owner: OWNER, product: 'INTA customer website', version, apiVersion: 1, sourceRevision});
  if (!regularFile(join(destination, 'index.html'))) throw Error('Customer index.html has not been authored yet.');
  const index = join(destination, 'index.html');
  let html = readFileSync(index, 'utf8');
  const world = freeRoamInventory();
  if (world) {
    assertRegularTree(WORLD_DIRECTORY);
    for (const {path, bytes, sha256} of world.files.values()) {
      const input = join(WORLD_DIRECTORY, path);
      const content = readFileSync(input);
      if (content.length !== bytes || createHash('sha256').update(content).digest('hex') !== sha256) {
        throw Error(`Free Roam runtime inventory mismatch: ${path}`);
      }
      copy(input, join(destination, WORLD_PATH, path));
    }
    copy(world.manifest, join(destination, WORLD_PATH, 'manifest.json'));
    html = revealFreeRoam(html);
  }
  if (desktop) html = html.replace('</head>', `  <meta name="inta-desktop-origin" content="${desktop}">\n</head>`);
  if (world || desktop) writeFileSync(index, html);
  for (const match of html.matchAll(/(?:src|href)=["']([^"'#?]+)(?:[?#][^"']*)?["']/gu)) {
    const route = match[1];
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/iu.test(route) || route.startsWith('/')) continue;
    const extension = extname(route).toLowerCase();
    if (!extension) continue;
    const target = resolve(destination, route);
    if (!target.startsWith(`${resolve(destination)}${sep}`) || !regularFile(target)) throw Error(`Customer HTML references a missing public asset: ${route}`);
  }
}

export function prepareMigrations() {
  const source = join(SOURCE, 'server/migrations');
  const output = join(ROOT, 'drizzle');
  ensureDirectory(join(output, 'meta'));
  const files = readdirSync(source).filter(name => /^\d{4}_[a-z0-9_]+\.sql$/u.test(name)).sort();
  if (!files.length) throw Error('Customer D1 schema migration is missing.');
  const journalPath = join(output, 'meta/_journal.json');
  const previous = regularFile(journalPath) ? JSON.parse(readFileSync(journalPath, 'utf8')) : {version: '7', dialect: 'sqlite', entries: []};
  if (previous.version !== '7' || previous.dialect !== 'sqlite' || !Array.isArray(previous.entries)) throw Error('Unsupported existing Drizzle journal; preserve and review it before rebuilding.');
  for (const entry of previous.entries) if (!files.includes(`${entry.tag}.sql`)) throw Error(`An existing migration must not disappear: ${entry.tag}`);
  const journal = {version: '7', dialect: 'sqlite', entries: []};
  for (let idx = 0; idx < files.length; idx++) {
    const name = files[idx], tag = name.slice(0, -4);
    const original = readFileSync(join(source, name), 'utf8').trim();
    // These authored schema-only files have one CREATE per statement. Explicit
    // Drizzle breakpoints keep each D1 prepare call to one statement.
    const sql = `${original.replace(/;\s*(?=CREATE\b)/gu, ';\n--> statement-breakpoint\n')}\n`;
    const destination = join(output, name);
    if (regularFile(destination) && readFileSync(destination, 'utf8') !== sql) throw Error(`Do not rewrite an existing migration: ${name}; append a new schema migration.`);
    if (!regularFile(destination)) writeFileSync(destination, sql);
    const existing = previous.entries[idx];
    if (existing && (existing.tag !== tag || existing.idx !== idx)) throw Error('Existing migration order is immutable.');
    journal.entries.push(existing ?? {idx, version: '6', when: Date.parse('2026-11-30T00:00:00Z') + idx, tag, breakpoints: true});
  }
  writeJson(journalPath, journal);
  return output;
}

const packedTypes = new Map(Object.entries({
  '.bin':'application/octet-stream', '.glb':'model/gltf-binary',
  '.js':'text/javascript; charset=utf-8', '.json':'application/json', '.mjs':'text/javascript; charset=utf-8',
  '.wasm':'application/wasm',
}));

function packClientAssets(client) {
  const assets = {};
  function visit(directory) {
    for (const entry of readdirSync(directory, {withFileTypes:true})) {
      if (entry.name === 'packed-assets') continue;
      const file = join(directory, entry.name);
      if (entry.isDirectory()) { visit(file); continue; }
      const type = packedTypes.get(extname(file));
      if (!type || lstatSync(file).size < 24 * 1024) continue;
      const original = readFileSync(file);
      const packed = gzipSync(original, {level:5});
      if (original.length - packed.length < 16384) continue;
      const hash = createHash('sha256').update(original).digest('hex');
      const asset = `packed-assets/${hash}.bin`;
      ensureDirectory(join(client, 'packed-assets'));
      writeFileSync(join(client, asset), packed);
      const route = '/' + relative(client,file).split(sep).map(encodeURIComponent).join('/');
      assets[route] = {asset:'/' + asset, type, bytes:original.length, hash};
      rmSync(file);
    }
  }
  visit(client);
  return assets;
}

export function buildCustomer({pages = false, compact = false, desktop = process.env.INTA_DESKTOP_ORIGIN} = {}) {
  if (pages && compact) throw Error('GitHub Pages requires the unpacked static customer build.');
  const hosting = JSON.parse(readFileSync(join(ROOT, '.openai/hosting.json'), 'utf8'));
  if (!hosting.project_id || hosting.static != null || hosting.d1 !== 'DB') throw Error('Customer Worker requires its existing Sites identity, DB binding and no static-only mode.');
  const runtime = desktopOrigin(desktop, 'https://inta-computer-services.workspace-902914.chatgpt.site');
  if (desktop && !runtime) throw Error('INTA_DESKTOP_ORIGIN must be the dedicated HTTPS desktop origin.');
  const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
  const dist = join(ROOT, 'dist');
  if (existsSync(dist)) {
    if (!lstatSync(dist).isDirectory() || lstatSync(dist).isSymbolicLink()) throw Error('dist must be a regular directory.');
    const previousMarker = join(dist, '.openai/inta-build.json');
    const occupied = readdirSync(dist).filter(name => name !== 'tools');
    if (occupied.length && (!regularFile(previousMarker) || JSON.parse(readFileSync(previousMarker, 'utf8')).owner !== OWNER)) throw Error('Refusing to replace an unowned dist build.');
    // Native release artifacts may live alongside the Site output. Rebuilding
    // the Site must never remove another agent's tools or active work.
    for (const name of ['client', 'server', '.openai']) {
      const generated = join(dist, name);
      if (existsSync(generated)) {assertRegularTree(generated);rmSync(generated, {recursive: true});}
    }
  } else ensureDirectory(dist);
  // The marker records only verified, task-owned generated output for rebuilds.
  writeJson(join(dist, '.openai/inta-build.json'), {owner: OWNER, version});
  buildClient(join(dist, 'client'), version, runtime);
  ensureDirectory(join(dist, 'server'));
  const packedAssets = compact ? packClientAssets(join(dist, 'client')) : {};
  const worker = readFileSync(join(SOURCE, 'worker.mjs'), 'utf8').replace('const BUILD_DESKTOP_ORIGIN = null;', `const BUILD_DESKTOP_ORIGIN = ${JSON.stringify(runtime)};`)
    .replace('const PACKED_ASSETS = {};', `const PACKED_ASSETS = ${JSON.stringify(packedAssets)};`)
    .replace("from './server/api.mjs'", "from './api.mjs'")
    .replace("from './server/retailer-offers.mjs'", "from './retailer-offers.mjs'");
  if (worker.includes("from './server/api.mjs'")) throw Error('Worker API import was not normalized for the deployment.');
  writeFileSync(join(dist, 'server/index.js'), worker);
  for (const name of ['customer-auth.mjs','oauth4webapi.mjs','oauth4webapi.LICENSE.md']) copy(join(SOURCE,'server',name),join(dist,'server',name));
  const requestApi = readFileSync(join(SOURCE, 'server/api.mjs'), 'utf8')
    .replace("from '../parts-request.mjs'", "from './parts-request.mjs'");
  writeFileSync(join(dist, 'server/api.mjs'), requestApi);
  copy(join(SOURCE, 'parts-request.mjs'), join(dist, 'server/parts-request.mjs'));
  const retailerApi = readFileSync(join(SOURCE, 'server/retailer-offers.mjs'), 'utf8')
    .replace("from '../retailer-products.mjs'", "from './retailer-products.mjs'");
  writeFileSync(join(dist, 'server/retailer-offers.mjs'), retailerApi);
  copy(join(SOURCE, 'retailer-products.mjs'), join(dist, 'server/retailer-products.mjs'));
  copy(join(SOURCE, 'desktop-origin.mjs'), join(dist, 'server/desktop-origin.mjs'));
  copy(join(SOURCE, 'time-capsule-films.mjs'), join(dist, 'server/time-capsule-films.mjs'));
  copy(join(SOURCE, 'time-capsule-availability.mjs'), join(dist, 'server/time-capsule-availability.mjs'));
  copy(join(ROOT, '.openai/hosting.json'), join(dist, '.openai/hosting.json'));
  const migrations = prepareMigrations();
  cpSync(migrations, join(dist, '.openai/drizzle'), {recursive: true, dereference: false});
  if (pages) {
    const published = join(ROOT, 'site/customer');
    resetOwnedOutput(published, 'build-info.json');
    cpSync(join(dist, 'client'), published, {recursive: true, dereference: false});
  }
  let fileCount = 0, bytes = 0;
  function count(directory) { for (const name of readdirSync(directory)) {const path = join(directory, name); const info = lstatSync(path); if (info.isDirectory()) count(path); else {fileCount++;bytes += info.size;}} }
  count(dist);
  return {version, output: relative(ROOT, dist), files: fileCount, bytes, pages: pages ? 'site/customer' : null};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const arguments_ = process.argv.slice(2);
  if (arguments_.some(value => !['--pages','--compact'].includes(value))) throw Error('Usage: node scripts/build-customer.mjs [--pages | --compact]');
  console.log(JSON.stringify(buildCustomer({pages: arguments_.includes('--pages'), compact: arguments_.includes('--compact')})));
}

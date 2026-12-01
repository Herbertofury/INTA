#!/usr/bin/env node
/** Deterministic customer-site build; the technician Hub remains independent. */
import {cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, extname, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {stripTypeScriptTypes} from 'node:module';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'customer');
const OWNER = 'inta-customer-build-v1';
const TOP_EXTENSIONS = new Set(['.html', '.css', '.js', '.mjs', '.json', '.webmanifest', '.wasm']);
const ASSET_EXTENSIONS = new Set(['.png', '.gif', '.jpg', '.jpeg', '.svg', '.webp', '.avif', '.ico', '.woff', '.woff2', '.json', '.txt', '.wasm']);
const CORE_EXTENSIONS = new Set(['.wasm', '.js', '.json']);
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
function copyTree(source, destination, extensions) {
  if (!existsSync(source)) return;
  assertRegularTree(source);
  for (const item of readdirSync(source, {withFileTypes: true})) {
    if (item.name.startsWith('.')) continue;
    const input = join(source, item.name), output = join(destination, item.name);
    if (item.isDirectory()) copyTree(input, output, extensions);
    else if (extensions.has(extname(item.name).toLowerCase())) copy(input, output);
  }
}
function writeJson(path, value) { ensureDirectory(dirname(path)); writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`); }

export function cardToolCatalog() {
  const all = JSON.parse(readFileSync(join(ROOT, 'data/tools.json'), 'utf8'));
  const tools = CARD_TOOL_IDS.map(id => {
    const tool = all.find(item => item.id === id);
    if (!tool) throw Error(`Packet Duel requires missing canonical tool: ${id}`);
    if (!/^https:\/\//u.test(tool.homepage || tool.sourceUrl || '')) throw Error(`Packet Duel tool has no canonical HTTPS source: ${id}`);
    return tool;
  });
  return {tools};
}

/** Resolve only explicitly public source routes; never expose server/tests. */
export function customerAsset(pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  if (!decoded.startsWith('/') || decoded.includes('\\') || decoded.includes('\0') || decoded.split('/').some(part => part === '..' || part.startsWith('.'))) return null;
  const route = decoded === '/' ? 'index.html' : decoded.slice(1);
  if (route === 'game-engines/card-tools.json') return {data: Buffer.from(`${JSON.stringify(cardToolCatalog())}\n`), extension: '.json'};
  if (route.startsWith('acs/') && /^[a-z-]+\.js$/u.test(route.slice(4))) { const source = join(SOURCE, 'acs-src', route.slice(4, -3) + '.ts'); return regularFile(source) ? {data: Buffer.from(stripTypeScriptTypes(readFileSync(source, 'utf8'), {mode: 'strip'})), extension: '.js'} : null; }
  if (route.startsWith('game-engines/')) {
    const name = route.slice('game-engines/'.length);
    return ENGINE_FILES.includes(name) ? {path: join(ROOT, 'portal', name), extension: extname(name)} : null;
  }
  if (route.startsWith('assets/') && BRAND_FILES.includes(route.slice(7))) return {path: join(ROOT, 'assets/inta-brand', route.slice(7)), extension: '.png'};
  let allowed = false;
  if (!route.includes('/')) allowed = route !== 'worker.mjs' && TOP_EXTENSIONS.has(extname(route).toLowerCase());
  else if (route.startsWith('assets/')) allowed = ASSET_EXTENSIONS.has(extname(route).toLowerCase());
  else if (route.startsWith('core/')) allowed = CORE_EXTENSIONS.has(extname(route).toLowerCase());
  if (!allowed) return null;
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

function buildClient(destination, version) {
  ensureDirectory(destination);
  for (const item of readdirSync(SOURCE, {withFileTypes: true})) {
    if (item.isFile() && item.name !== 'worker.mjs' && TOP_EXTENSIONS.has(extname(item.name).toLowerCase())) copy(join(SOURCE, item.name), join(destination, item.name));
  }
  copyTree(join(SOURCE, 'assets'), join(destination, 'assets'), ASSET_EXTENSIONS);
  copyTree(join(SOURCE, 'core'), join(destination, 'core'), CORE_EXTENSIONS);
  ensureDirectory(join(destination, 'acs'));
  for (const name of ['binary-reader','rle','image','parse']) { const source=join(SOURCE,'acs-src',name+'.ts'); if(!regularFile(source)) throw Error('Missing reviewed ACS parser source: '+name); writeFileSync(join(destination,'acs',name+'.js'),stripTypeScriptTypes(readFileSync(source,'utf8'),{mode:'strip'})); }
  copy(join(SOURCE,'acs-src','LICENSE-vivify.txt'),join(destination,'acs','LICENSE-vivify.txt'));
  for (const name of BRAND_FILES) copy(join(ROOT, 'assets/inta-brand', name), join(destination, 'assets', name));
  for (const name of ENGINE_FILES) copy(join(ROOT, 'portal', name), join(destination, 'game-engines', name));
  writeJson(join(destination, 'game-engines/card-tools.json'), cardToolCatalog());
  writeJson(join(destination, 'build-info.json'), {owner: OWNER, product: 'INTA customer website', version, apiVersion: 1});
  if (!regularFile(join(destination, 'index.html'))) throw Error('Customer index.html has not been authored yet.');
  const html = readFileSync(join(destination, 'index.html'), 'utf8');
  for (const match of html.matchAll(/(?:src|href)=["']([^"'#?]+)(?:[?#][^"']*)?["']/gu)) {
    const route = match[1];
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/iu.test(route) || route.startsWith('/')) continue;
    const extension = extname(route).toLowerCase();
    if (!extension) continue;
    const target = resolve(destination, route);
    if (!target.startsWith(`${resolve(destination)}${sep}`) || !regularFile(target)) throw Error(`Customer HTML references a missing public asset: ${route}`);
  }
}

function prepareMigrations() {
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

export function buildCustomer({pages = false} = {}) {
  const hosting = JSON.parse(readFileSync(join(ROOT, '.openai/hosting.json'), 'utf8'));
  if (!hosting.project_id || hosting.static != null || hosting.d1 !== 'DB') throw Error('Customer Worker requires its existing Sites identity, DB binding and no static-only mode.');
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
  buildClient(join(dist, 'client'), version);
  ensureDirectory(join(dist, 'server'));
  const worker = readFileSync(join(SOURCE, 'worker.mjs'), 'utf8').replace("from './server/api.mjs'", "from './api.mjs'");
  if (worker.includes("from './server/api.mjs'")) throw Error('Worker API import was not normalized for the deployment.');
  writeFileSync(join(dist, 'server/index.js'), worker);
  copy(join(SOURCE, 'server/api.mjs'), join(dist, 'server/api.mjs'));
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
  if (arguments_.some(value => value !== '--pages')) throw Error('Usage: node scripts/build-customer.mjs [--pages]');
  console.log(JSON.stringify(buildCustomer({pages: arguments_.includes('--pages')})));
}

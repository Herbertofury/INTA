#!/usr/bin/env node
import {spawnSync} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {existsSync, linkSync, lstatSync, readFileSync, readdirSync, realpathSync, renameSync, unlinkSync, writeFileSync} from 'node:fs';
import {extname, isAbsolute, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {gzipSync} from 'node:zlib';

const ROOT_FILES = new Set([
  'CATNAPZ.DLL', 'CATNAPZ.SCR', 'CATZ.EXE', 'CATZ.WAD', 'CATZDLL.DLL', 'CATZHELP.HLP',
  'CATZREZX.DLL', 'EREGLIB.DLL', 'EREGREG1.DLL', 'KITTENZ.WAD', 'README.TXT', 'REGISTER.EXE',
  'SETUP.INS', 'SOSLIB03.DLL',
]);
const MEDIA_EXTENSIONS = {
  adopt: new Set(['.ins']),
  playpenz: new Set(['.bmp']),
  ptzfiles: new Set(['.bdt', '.bhd', '.lnz', '.scp']),
  sounds: new Set(['.wav', '.wvv']),
  winsys: new Set(['.386', '.dll', '.drv', '.wnd']),
};
const SOUND_TABLES = new Set([
  'ptzfiles/bottle/resourc/bottlsnd.txt', 'ptzfiles/cat/resource/catsnd.txt',
  'ptzfiles/cloud/resource/cloudsnd.txt', 'ptzfiles/dog/resource/dogsnd.txt',
  'ptzfiles/mouse/resource/mousesnd.txt',
]);
const MAX_MEDIA_BYTES = 128 * 1024 * 1024;
const PACK_MAGIC = Buffer.from('INTACAT1');
const USAGE = 'Usage: node scripts/package-catz-runtime.mjs --loader <.mjs> --wasm <.wasm> --image <.bin> --game <directory> --output <existing directory>';

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function within(root, candidate) {
  const route = relative(root, candidate);
  return route === '' || (!isAbsolute(route) && route !== '..' && !route.startsWith(`..${sep}`));
}

function regularPath(root, value, kind) {
  const candidate = resolve(value);
  if (!within(root, candidate)) throw new Error(`Path must be within ${root}: ${candidate}`);
  const info = lstatSync(candidate);
  const actual = realpathSync(candidate);
  if (!within(root, actual) || info.isSymbolicLink() || !(kind === 'file' ? info.isFile() : info.isDirectory())) {
    throw new Error(`Expected a regular ${kind}: ${candidate}`);
  }
  return actual;
}

function runtimeInput(root, value, extension, limit) {
  const file = regularPath(root, value, 'file');
  const {size} = lstatSync(file);
  if (extname(file).toLowerCase() !== extension || !size || size > limit) throw new Error(`Unexpected runtime file type or size: ${file}`);
  return readFileSync(file);
}

function checkOutput(output) {
  const git = (...args) => spawnSync('git', ['-C', output, ...args], {stdio: 'ignore'});
  const worktree = git('rev-parse', '--is-inside-work-tree');
  if (worktree.error) throw worktree.error;
  if (worktree.status === 0 && git('check-ignore', '--quiet', '--', 'catz-release.json').status !== 0) {
    throw new Error('Use a Git-ignored directory for Catz release artifacts.');
  }
}

function mediaEntries(game) {
  const files = [];
  const names = new Set();
  let total = 0;
  function add(source, path, size) {
    const identity = path.toLowerCase();
    if (names.has(identity)) throw new Error(`Conflicting game asset paths: ${path}`);
    names.add(identity);
    total += size;
    if (total > MAX_MEDIA_BYTES || files.length >= 8192) throw new Error('The Catz media exceeds the supported pack size.');
    const bytes = readFileSync(source);
    if (bytes.length !== size) throw new Error(`Asset size changed during packaging: ${path}`);
    files.push({path, size, sha256: sha256(bytes), bytes});
  }

  function collect(directory, prefix, extensions) {
    for (const item of readdirSync(directory, {withFileTypes: true})) {
      const extension = extname(item.name).toLowerCase();
      if (extension === '.ini' || extension === '.cat') continue;
      if (!/^[A-Za-z0-9_-]+(?:[. ][A-Za-z0-9_-]+)*$/u.test(item.name)) throw new Error(`Unsupported game asset name: ${item.name}`);
      const source = join(directory, item.name);
      const path = prefix + item.name;
      const identity = path.toLowerCase();
      if (item.isSymbolicLink()) throw new Error(`Symbolic links are not game assets: ${path}`);
      if (item.isDirectory()) {
        const allowed = extensions ?? (Object.hasOwn(MEDIA_EXTENSIONS, identity) ? MEDIA_EXTENSIONS[identity] : null);
        if (allowed) collect(source, `${path}/`, allowed);
      } else if (item.isFile() && (extensions ? extensions.has(extension) || SOUND_TABLES.has(identity) : ROOT_FILES.has(path.toUpperCase()))) {
        add(source, path, lstatSync(source).size);
      }
    }
  }

  collect(game, '', null);
  if (!names.has('catz.wad') || !names.has('catzdll.dll') || !files.some(file => file.path.toLowerCase().startsWith('sounds/'))) {
    throw new Error('The Catz media must contain CATZ.WAD, CATZDLL.DLL and the original sound files.');
  }
  return files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

function gamePack(game) {
  const files = mediaEntries(game);
  const index = Buffer.from(JSON.stringify({files: files.map(({path, size, sha256}) => ({path, size, sha256}))}));
  const header = Buffer.alloc(PACK_MAGIC.length + 4);
  PACK_MAGIC.copy(header);
  header.writeUInt32BE(index.length, PACK_MAGIC.length);
  return Buffer.concat([header, index, ...files.map(file => file.bytes)]);
}

function writeAtomically(output, destination, bytes, publish) {
  const temporary = join(output, `.catz-package-${randomUUID()}.tmp`);
  try {
    writeFileSync(temporary, bytes, {flag: 'wx'});
    publish(temporary, destination);
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary);
  }
}

function storeArtifact(output, role, extension, bytes, encoding) {
  const stored = encoding === 'gzip' ? gzipSync(bytes, {level: 6}) : bytes;
  const digest = sha256(stored);
  const file = `catz-${role}-${digest}${extension}`;
  const target = join(output, file);
  try {
    writeAtomically(output, target, stored, linkSync);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const actual = regularPath(output, target, 'file');
    if (lstatSync(actual).size !== stored.length || sha256(readFileSync(actual)) !== digest) {
      throw new Error(`Content-addressed artifact was modified: ${file}`);
    }
  }
  return {file, size: stored.length, sha256: digest, encoding, decodedSize: bytes.length, decodedSha256: encoding === 'gzip' ? sha256(bytes) : digest};
}

function storeManifest(output, manifest) {
  const filename = join(output, 'catz-release.json');
  if (existsSync(filename)) regularPath(output, filename, 'file');
  writeAtomically(output, filename, `${JSON.stringify(manifest, null, 2)}\n`, renameSync);
}

function main() {
  const flags = ['loader', 'wasm', 'image', 'game', 'output'];
  const options = Object.fromEntries(flags.map(flag => [flag, {type: 'string'}]));
  const {values} = parseArgs({options: {...options, help: {type: 'boolean'}}});
  if (values.help) {
    console.log(USAGE);
    return;
  }
  if (flags.some(flag => !values[flag])) throw new Error(USAGE);

  const policy = JSON.parse(readFileSync(fileURLToPath(new URL('../../storage-policy.json', import.meta.url)), 'utf8'));
  if (policy.project !== 'INTA' || typeof policy.dev_root !== 'string' || !isAbsolute(policy.dev_root)) throw new Error('The INTA storage policy must specify its development root.');
  const root = realpathSync(policy.dev_root);
  const game = regularPath(root, values.game, 'directory');
  const output = regularPath(root, values.output, 'directory');
  if (output === root || within(game, output)) throw new Error('Use a dedicated output directory outside the original media.');
  checkOutput(output);

  const loader = runtimeInput(root, values.loader, '.mjs', 4 * 1024 * 1024);
  const wasm = runtimeInput(root, values.wasm, '.wasm', MAX_MEDIA_BYTES);
  if (!wasm.subarray(0, 8).equals(Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]))) throw new Error('The runtime is not a WebAssembly module.');
  const image = runtimeInput(root, values.image, '.bin', 8 * 1024 * 1024);
  const gameData = gamePack(game);
  const manifest = {
    product: 'catz-1996',
    formatVersion: 1,
    artifacts: {
      loader: storeArtifact(output, 'loader', '.mjs', loader, 'identity'),
      wasm: storeArtifact(output, 'engine', '.wasm.gz', wasm, 'gzip'),
      image: storeArtifact(output, 'image', '.bin.gz', image, 'gzip'),
      game: storeArtifact(output, 'game', '.pack.gz', gameData, 'gzip'),
    },
  };
  storeManifest(output, manifest);
  console.log(JSON.stringify(manifest));
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

const SITES_ORIGIN = 'https://inta-computer-services.workspace-902914.chatgpt.site';
const MIB = 1024 * 1024;
const SHA256 = /^[a-f0-9]{64}$/u;
const GAME_COMPONENT = /^[A-Za-z0-9_-]+(?:[. ][A-Za-z0-9_-]+)*$/u;
const REQUIRED_ARTIFACTS = {
  loader: {prefix: 'loader', extension: '.mjs', encoding: 'identity', maximum: 4 * MIB},
  wasm: {prefix: 'engine', extension: '.wasm.gz', encoding: 'gzip', maximum: 128 * MIB},
  image: {prefix: 'image', extension: '.bin.gz', encoding: 'gzip', maximum: 8 * MIB},
  game: {prefix: 'game', extension: '.pack.gz', encoding: 'gzip', maximum: 132 * MIB},
};

const decoder = new TextDecoder('utf-8', {fatal: true});

export function supportsCatzJspi() {
  return typeof globalThis.WebAssembly?.Suspending === 'function' && typeof globalThis.WebAssembly?.promising === 'function';
}

function trustedUrl(value, relativeTo = globalThis.location?.href) {
  const url = new URL(value, relativeTo);
  const ownOrigin = globalThis.location?.origin;
  const local = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !local) || (url.origin !== ownOrigin && url.origin !== SITES_ORIGIN) || url.username || url.password || url.hash) {
    throw new Error('Catz assets must come from this website or the INTA customer site.');
  }
  return url;
}

async function readBytes(stream, limit, {exact = false, signal} = {}) {
  signal?.throwIfAborted();
  if (!stream) throw new Error('Catz download has no response body.');
  const result = new Uint8Array(limit);
  const reader = stream.getReader();
  let offset = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      if (value.byteLength > limit - offset) throw new Error('Catz download exceeded its declared size.');
      result.set(value, offset);
      offset += value.byteLength;
    }
    if (exact && offset !== limit) throw new Error('Catz download ended before its declared size.');
    return result.subarray(0, offset);
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

async function getResponse(url, signal) {
  const response = await fetch(url, {credentials: 'omit', redirect: 'error', signal});
  if (!response.ok) throw new Error(`Catz download returned HTTP ${response.status}.`);
  return response;
}

async function verifyDigest(bytes, expected, name) {
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
  if (hex !== expected) throw new Error(`Catz integrity check failed for ${name}.`);
}

export function verifyCatzManifest(manifest) {
  const roles = Object.keys(REQUIRED_ARTIFACTS);
  const artifacts = manifest?.artifacts;
  if (manifest?.product !== 'catz-1996' || manifest.formatVersion !== 1 || !artifacts || Object.keys(artifacts).length !== roles.length) {
    throw new Error('This Catz release manifest is unsupported.');
  }
  for (const role of roles) {
    const specification = REQUIRED_ARTIFACTS[role];
    const entry = Object.hasOwn(artifacts, role) ? artifacts[role] : null;
    if (!entry || typeof entry.sha256 !== 'string' || !SHA256.test(entry.sha256) || typeof entry.decodedSha256 !== 'string' || !SHA256.test(entry.decodedSha256) ||
        entry.file !== `catz-${specification.prefix}-${entry.sha256}${specification.extension}` || entry.encoding !== specification.encoding ||
        !Number.isSafeInteger(entry.size) || entry.size < 1 || entry.size > specification.maximum ||
        !Number.isSafeInteger(entry.decodedSize) || entry.decodedSize < 1 || entry.decodedSize > specification.maximum ||
        (entry.encoding === 'identity' && (entry.size !== entry.decodedSize || entry.sha256 !== entry.decodedSha256))) {
      throw new Error(`Invalid Catz release artifact for ${role}.`);
    }
  }
  return artifacts;
}

async function readArtifact(entry, base, signal) {
  const url = new URL(entry.file, base);
  const response = await getResponse(url, signal);
  const stored = await readBytes(response.body, entry.size, {exact: true, signal});
  await verifyDigest(stored, entry.sha256, entry.file);
  if (entry.encoding === 'identity') return stored;

  const stream = new Blob([stored]).stream().pipeThrough(new DecompressionStream('gzip'));
  const decoded = await readBytes(stream, entry.decodedSize, {exact: true, signal});
  await verifyDigest(decoded, entry.decodedSha256, entry.file);
  return decoded;
}

async function parseGamePack(bytes, signal) {
  if (bytes.length < 12 || decoder.decode(bytes.subarray(0, 8)) !== 'INTACAT1') throw new Error('Invalid Catz media signature.');
  const indexLength = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8);
  if (!indexLength || indexLength > 4 * MIB || indexLength > bytes.length - 12) throw new Error('Invalid Catz media index length.');
  let offset = 12 + indexLength;
  const {files} = JSON.parse(decoder.decode(bytes.subarray(12, offset)));
  if (!Array.isArray(files) || !files.length || files.length > 8192) throw new Error('Invalid Catz media index.');

  const media = new Map();
  const names = new Set();
  const directories = new Map();
  let last = '';
  for (const entry of files) {
    signal?.throwIfAborted();
    const {path, size, sha256} = entry ?? {};
    const components = typeof path === 'string' ? path.split('/') : [];
    if (!components.length || path.length > 260 || path <= last || !components.every(part => GAME_COMPONENT.test(part)) || /\.(ini|cat)$/iu.test(path) ||
        !Number.isSafeInteger(size) || size < 0 || size > bytes.length - offset || typeof sha256 !== 'string' || !SHA256.test(sha256)) {
      throw new Error('Invalid Catz media entry.');
    }
    last = path;
    const key = path.toLowerCase();
    if (names.has(key) || directories.has(key)) throw new Error('Conflicting Catz media entry.');
    names.add(key);
    let directory = '';
    for (const component of components.slice(0, -1)) {
      directory += (directory ? '/' : '') + component;
      const directoryKey = directory.toLowerCase();
      if (names.has(directoryKey) || (directories.has(directoryKey) && directories.get(directoryKey) !== directory)) {
        throw new Error('Conflicting Catz media directory.');
      }
      directories.set(directoryKey, directory);
    }
    const content = bytes.subarray(offset, offset + size);
    await verifyDigest(content, sha256, path);
    media.set(path, content);
    offset += size;
  }
  if (offset !== bytes.length || !names.has('catz.wad') || !names.has('catzdll.dll') || !directories.has('sounds')) {
    throw new Error('The Catz media pack is incomplete.');
  }
  return media;
}

/** Verify a release manifest URL or {manifest, baseUrl} before launching Catz. */
export async function loadCatzAssets(source, {signal} = {}) {
  signal?.throwIfAborted();
  if (!supportsCatzJspi() || typeof globalThis.DecompressionStream !== 'function' || !globalThis.crypto?.subtle) {
    throw new Error('This browser cannot run the Catz WebAssembly engine. Use a browser with WebAssembly JSPI and gzip support.');
  }
  let manifest;
  let base;
  if (typeof source === 'string' || source instanceof URL) {
    const url = trustedUrl(source);
    const response = await getResponse(url, signal);
    manifest = JSON.parse(decoder.decode(await readBytes(response.body, 16 * 1024, {signal})));
    base = new URL('.', url);
  } else {
    base = trustedUrl(source?.baseUrl);
    if (!base.pathname.endsWith('/') || base.search) throw new Error('Expected a Catz asset directory URL.');
    manifest = source?.manifest;
  }

  const artifacts = verifyCatzManifest(manifest);
  const loaderUrl = new URL(artifacts.loader.file, base).href;
  await readArtifact(artifacts.loader, base, signal);
  const wasm = await readArtifact(artifacts.wasm, base, signal);
  signal?.throwIfAborted();
  const wasmModule = await WebAssembly.compile(wasm);
  const image = await readArtifact(artifacts.image, base, signal);
  const packed = await readArtifact(artifacts.game, base, signal);
  const media = await parseGamePack(packed, signal);
  signal?.throwIfAborted();
  return {loaderUrl, wasmModule, image, media};
}

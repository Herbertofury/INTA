const MIB = 1024 * 1024;
const SHA = /^[a-f0-9]{64}$/u;
const EXECUTABLE = 'Petz 5.exe';
const EXECUTABLE_SHA = '908052f1321f70533e1369c748c92462da24089af6b1fd97939a2b2caa6872ab';

async function hash(bytes) {
  const result = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(result), value => value.toString(16).padStart(2, '0')).join('');
}

function asset(entry, extension, maximum) {
  return entry && SHA.test(entry.sha256) && entry.file === `${entry.sha256}.${extension}` &&
    Number.isSafeInteger(entry.size) && entry.size > 0 && entry.size <= maximum;
}

function chunks(entries, maximum) {
  if (!Array.isArray(entries) || !entries.length || entries.length > 128 || entries.some(entry =>
    !asset(entry, 'gz', 9 * MIB) || !Number.isSafeInteger(entry.decodedSize) || entry.decodedSize < 1 || entry.decodedSize > 8 * MIB)) {
    throw new Error('The Petz 5 download index contains an invalid archive.');
  }
  const size = entries.reduce((total, entry) => total + entry.decodedSize, 0);
  if (size > maximum) throw new Error('The Petz 5 download exceeds its supported size.');
  return size;
}

function fileGroups(files, size) {
  if (!Array.isArray(files) || !files.length || files.length > 10000) throw new Error('The Petz 5 installer index is invalid.');
  const paths = new Set();
  const groups = new Map();
  let executable = false;
  for (const entry of files) {
    const {path, sha256, offset, size: length} = entry ?? {};
    if (typeof path !== 'string' || path.length > 260 || /[\u0000-\u001f\\:]/u.test(path) ||
        path.split('/').some(part => !part || part === '.' || part === '..') || paths.has(path.toLowerCase()) ||
        !SHA.test(sha256) || !Number.isSafeInteger(offset) || !Number.isSafeInteger(length) ||
        offset < 0 || length < 0 || length > 64 * MIB || offset + length > size) {
      throw new Error('The Petz 5 installer index contains an invalid file.');
    }
    paths.add(path.toLowerCase());
    if (path === EXECUTABLE && sha256 === EXECUTABLE_SHA) executable = true;
    const group = groups.get(sha256) ?? {offset, length, sha256, paths: []};
    if (group.offset !== offset || group.length !== length) throw new Error('The Petz 5 installer index conflicts.');
    group.paths.push(path);
    groups.set(sha256, group);
  }
  const ordered = [...groups.values()].sort((a, b) => a.offset - b.offset || a.length - b.length);
  let offset = 0;
  for (const group of ordered) {
    if (group.offset !== offset) throw new Error('The Petz 5 installer index contains gaps.');
    offset += group.length;
  }
  if (!executable || offset !== size) throw new Error('The original Petz 5 executable or install data is missing.');
  return ordered;
}

async function readExact(stream, bytes, signal) {
  const result = new Uint8Array(bytes);
  const reader = stream.getReader();
  let offset = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      if (value.byteLength > bytes - offset) throw new Error('The Petz 5 download exceeded its declared length.');
      result.set(value, offset);
      offset += value.byteLength;
    }
    if (offset !== bytes) throw new Error('The Petz 5 download ended early.');
    return result;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function getAsset(entry, base, signal) {
  const response = await fetch(new URL(entry.file, base), {signal, redirect: 'error'});
  if (!response.ok || !response.body) throw new Error(`The Petz 5 download returned HTTP ${response.status}.`);
  const bytes = await readExact(response.body, entry.size, signal);
  if (await hash(bytes) !== entry.sha256) throw new Error('The Petz 5 download failed its integrity check.');
  return bytes;
}

async function* inflate(entries, base, signal) {
  for (const part of entries) {
    const stored = await getAsset(part, base, signal);
    const stream = new Blob([stored]).stream().pipeThrough(new DecompressionStream('gzip'));
    yield await readExact(stream, part.decodedSize, signal);
  }
}

async function writeFile(directory, path, bytes) {
  const parts = path.split('/');
  const name = parts.pop();
  for (const part of parts) directory = await directory.getDirectoryHandle(part, {create: true});
  const file = await directory.getFileHandle(name, {create: true});
  const output = await file.createWritable();
  try {
    await output.write(bytes);
    await output.close();
  } catch (error) {
    await output.abort().catch(() => {});
    throw error;
  }
}

export function validatePetz5Manifest(manifest) {
  if (manifest?.product !== 'petz-5' || manifest.formatVersion !== 1 ||
      !asset(manifest.loader, 'js', 4 * MIB) || !asset(manifest.data, 'data', 4 * MIB)) throw new Error('The Petz 5 download index is unsupported.');
  const engineSize = chunks(manifest.engine, 160 * MIB);
  const mediaSize = chunks(manifest.media, 512 * MIB);
  const groups = fileGroups(manifest.files, mediaSize);
  return {engineSize,mediaSize,groups};
}

export async function openPetz5Release(index, {signal, progress} = {}) {
  const manifestUrl = new URL(index, location.href);
  if (manifestUrl.origin !== location.origin) throw new Error('Petz 5 downloads must use this website.');
  const base = new URL('./', manifestUrl);
  const response = await fetch(manifestUrl, {signal, redirect: 'error', cache: 'no-cache'});
  if (!response.ok) throw new Error('The original Petz 5 download is temporarily unavailable.');
  const manifest = await response.json();
  const {engineSize,mediaSize,groups} = validatePetz5Manifest(manifest);

  async function install(id) {
    if (!/^[a-z0-9-]+$/u.test(id)) throw new Error('Invalid Petz 5 installation name.');
    await navigator.locks.request(`inta-petz5-install-${id}`, {signal}, async () => {
      const storage = await navigator.storage.getDirectory();
      const root = await storage.getDirectoryHandle(id, {create: true});
      const target = await root.getDirectoryHandle('game', {create: true});
      await root.getDirectoryHandle('profile', {create: true});
      const stamp = await hash(new TextEncoder().encode(JSON.stringify(manifest.files)));
      const marker = await root.getFileHandle('install-version', {create: true});
      if (await (await marker.getFile()).text() === stamp) {
        try {
          await target.getFileHandle(EXECUTABLE);
          return;
        } catch (error) {
          if (error.name !== 'NotFoundError') throw error;
        }
      }

      const decoded = inflate(manifest.media, base, signal);
      let pending = new Uint8Array();
      let completed = 0;
      try {
        for (const group of groups) {
          const bytes = new Uint8Array(group.length);
          let copied = 0;
          while (copied < bytes.length) {
            if (!pending.length) pending = (await decoded.next()).value;
            const count = Math.min(pending.length, bytes.length - copied);
            bytes.set(pending.subarray(0, count), copied);
            copied += count;
            pending = pending.subarray(count);
          }
          if (await hash(bytes) !== group.sha256) throw new Error(`Original Petz 5 data is damaged: ${group.paths[0]}`);
          for (const path of group.paths) await writeFile(target, path, bytes);
          completed += bytes.length;
          progress?.(completed, mediaSize);
        }
        await writeFile(root, marker.name, stamp);
      } finally {
        await decoded.return();
      }
    });
  }

  async function readEngine() {
    const wasm = new Uint8Array(engineSize);
    let offset = 0;
    for await (const part of inflate(manifest.engine, base, signal)) {
      wasm.set(part, offset);
      offset += part.length;
    }
    return wasm;
  }

  return {
    install,
    readEngine,
    readData: () => getAsset(manifest.data, base, signal),
    loader: new URL(manifest.loader.file, base),
    loaderIntegrity: `sha256-${btoa(String.fromCharCode(...manifest.loader.sha256.match(/../gu).map(byte => Number.parseInt(byte, 16))))}`,
  };
}

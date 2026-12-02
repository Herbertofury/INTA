const sha256 = /^[a-f0-9]{64}$/u;
const mib = 1024 * 1024;
const text = new TextDecoder('utf-8', {fatal: true});

async function exact(stream, size) {
  const result = new Uint8Array(size);
  const reader = stream.getReader();
  let offset = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      if (value.length > size - offset) throw new Error('Catz II download exceeded its declared size.');
      result.set(value, offset);
      offset += value.length;
    }
    if (offset !== size) throw new Error('Catz II download ended early.');
    return result;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function mediaFiles(bytes) {
  if (bytes.length <= 12 || text.decode(bytes.subarray(0, 8)) !== 'INTAP2K1') throw new Error('Invalid Catz II media.');
  const indexSize = new DataView(bytes.buffer, bytes.byteOffset, bytes.length).getUint32(8);
  let offset = 12 + indexSize;
  if (indexSize === 0 || indexSize > 8192 || offset > bytes.length) throw new Error('Invalid Catz II media index.');
  const index = JSON.parse(text.decode(bytes.subarray(12, offset)));
  if (!Array.isArray(index) || index.length !== 19) throw new Error('The original Catz II media is incomplete.');
  const names = new Set();
  const files = index.map(({path, size}) => {
    if (typeof path !== 'string' || !/^\/(?:Petz II\.exe|MMouse\.VxD|Msvcirt\.dll|Resource\/(?:[A-Za-z0-9 +]+\.(?:dll|txt)|Catz\/[A-Za-z0-9 +]+\.cat|Toyz\/[A-Za-z0-9 +]+\.toy))$/u.test(path) ||
      names.has(path.toLowerCase()) || !Number.isSafeInteger(size) || size < 1 || size > bytes.length - offset) {
      throw new Error('Invalid original Catz II media file.');
    }
    names.add(path.toLowerCase());
    const value = bytes.subarray(offset, offset + size);
    offset += size;
    return [path, value];
  });
  if (offset !== bytes.length || !names.has('/petz ii.exe') || !names.has('/resource/intro adopt.dll')) {
    throw new Error('The original Catz II media could not be verified.');
  }
  return files;
}

export async function loadPetz2Release(index) {
  const url = new URL(index, location.href);
  if (url.origin !== location.origin) throw new Error('Catz II downloads must use this website.');
  const response = await fetch(url, {cache: 'no-cache', redirect: 'error'});
  if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('The original Catz II download is temporarily unavailable.');
  }
  const manifest = await response.json();
  if (manifest?.product !== 'catz-ii-adoption-kit' || manifest.formatVersion !== 1) {
    throw new Error('The Catz II release is unsupported.');
  }

  async function asset(entry, extension, limit, decodedLimit) {
    if (!entry || !sha256.test(entry.sha256) || entry.file !== entry.sha256 + extension ||
      !Number.isSafeInteger(entry.size) || entry.size < 1 || entry.size > limit ||
      (decodedLimit && (!Number.isSafeInteger(entry.decodedSize) || entry.decodedSize < 1 || entry.decodedSize > decodedLimit))) {
      throw new Error('Invalid Catz II download index.');
    }
    const assetUrl = new URL(entry.file, url);
    const reply = await fetch(assetUrl, {redirect: 'error'});
    if (!reply.ok || !reply.body) throw new Error(`Catz II download returned HTTP ${reply.status}.`);
    const bytes = await exact(reply.body, entry.size);
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      value => value.toString(16).padStart(2, '0')).join('');
    if (digest !== entry.sha256) throw new Error('The Catz II download failed its integrity check.');
    if (!decodedLimit) return assetUrl.href;
    return exact(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')), entry.decodedSize);
  }

  const [loader, audioWorklet, wasmBinary, pack] = await Promise.all([
    asset(manifest.loader, '.js', mib),
    asset(manifest.audio, '.js', 64 * 1024),
    asset(manifest.engine, '.wasm.gz', 20 * mib, 56 * mib),
    asset(manifest.media, '.pack.gz', 16 * mib, 28 * mib),
  ]);
  return {loader, audioWorklet, wasmBinary, files: mediaFiles(pack)};
}

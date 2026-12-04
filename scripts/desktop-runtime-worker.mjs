/** Serve the desktop on a dedicated origin. The asset store may live under any prefix. */
export const CHUNK_SIZE = 8 * 1024 * 1024;

function byteRange(header, size) {
  if (!header) return [0, size - 1];
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || !size || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return Number.isSafeInteger(start) && start >= 0 && start <= end ? [start, end] : null;
}

export async function desktopResponse(request, files, readChunk) {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, {status:405});
  let path;
  try { path = decodeURIComponent(new URL(request.url).pathname).slice(1) || 'index.html'; }
  catch { return new Response(null, {status:400}); }
  if (!Object.hasOwn(files, path)) return new Response(null, {status:404});
  const file = files[path];
  const range = request.headers.get('range');
  const bounds = byteRange(range, file.size);
  if (!bounds) return new Response(null, {status:416, headers:{'Content-Range':`bytes */${file.size}`}});
  let [offset, end] = bounds;
  const headers = {
    'Content-Type':file.type, 'Accept-Ranges':'bytes', 'Content-Length':String(end-offset+1),
    'X-Content-Type-Options':'nosniff',
    'Cache-Control':path === 'index.html' ? 'no-cache' : 'public, max-age=3600',
  };
  if (file.type === 'text/html') {
    headers['Content-Security-Policy'] = "frame-ancestors https://inta-flagship-staging.workspace-902914.chatgpt.site https://inta-computer-services.workspace-902914.chatgpt.site https://herbertofury.github.io http://127.0.0.1:* http://localhost:*";
    headers['Cross-Origin-Opener-Policy'] = 'same-origin';
    headers['Cross-Origin-Resource-Policy'] = 'cross-origin';
  }
  // Chrome requires workers created by an isolated document to inherit its
  // embedder policy. The wallpaper and several native apps start JS workers.
  if (file.type === 'text/html' || /^(?:application|text)\/javascript$/u.test(file.type)) {
    headers['Cross-Origin-Embedder-Policy'] = 'credentialless';
  }
  if (range) headers['Content-Range'] = `bytes ${offset}-${end}/${file.size}`;
  const body = request.method === 'HEAD' || !file.size ? null : new ReadableStream({
    async pull(controller) {
      const index = Math.floor(offset / CHUNK_SIZE);
      const bytes = await readChunk(file.chunks[index]);
      if (bytes.length !== Math.min(CHUNK_SIZE, file.size-index*CHUNK_SIZE)) throw Error('Incomplete desktop asset');
      const start = offset % CHUNK_SIZE;
      const part = bytes.subarray(start, Math.min(bytes.length, start+end-offset+1));
      controller.enqueue(part);
      offset += part.length;
      if (offset > end) controller.close();
    },
  });
  return new Response(body, {status:range ? 206 : 200, headers});
}

// Deploy independently from the authenticated site. Bind the packed directory as ASSETS.
let inventory;
let compressed;
export default {async fetch(request, env) {
  const asset = name => env.ASSETS.fetch(new URL(name, new URL(env.ASSET_PREFIX || '/', request.url)));
  if (!inventory) {
    const response = await asset('desktop-files.json');
    if (!response.ok) return new Response('Desktop unavailable', {status:503});
    const manifest = await response.json();
    compressed = new Set(manifest.gzip || []);
    inventory = manifest.files;
  }
  return desktopResponse(request, inventory, async hash => {
    const response = await asset('chunks/' + hash);
    if (!response.ok) throw Error('Missing desktop chunk');
    const body = compressed.has(hash) ? response.body.pipeThrough(new DecompressionStream('gzip')) : response.body;
    return new Uint8Array(await new Response(body).arrayBuffer());
  });
}};

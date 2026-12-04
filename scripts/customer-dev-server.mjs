#!/usr/bin/env node
/** Managed preview entry; the Sites daemon starts and owns this process. */
import {createServer} from 'node:http';
import {createReadStream, lstatSync, readFileSync} from 'node:fs';
import {Readable} from 'node:stream';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ROOT, customerAsset} from './build-customer.mjs';
import worker, {catzArtifactPath} from '../customer/worker.mjs';
import {createSqliteD1} from '../customer/server/sqlite-d1.mjs';

const mime = new Map(Object.entries({'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.wasm':'application/wasm','.data':'application/octet-stream','.png':'image/png','.gif':'image/gif','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp','.avif':'image/avif','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.wav':'audio/wav','.pcm':'application/octet-stream','.acs':'application/octet-stream','.mp3':'audio/mpeg','.ogg':'audio/ogg','.glb':'model/gltf-binary','.ktx':'image/ktx','.ttf':'font/ttf','.eot':'application/vnd.ms-fontobject','.md':'text/plain; charset=utf-8'}));

/** The same explicit public routes as the build, testable without a second server. */
export async function fetchCustomerAsset(request) {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', {status: 405, headers: {'Allow': 'GET, HEAD'}});
  // A local-only review surface. It never enters the published client build.
  const reviewRoute = new URL(request.url).pathname;
  const catz = catzArtifactPath(reviewRoute);
  if (catz && process.env.INTA_CATZ_STAGE) {
    try {
      const data = readFileSync(join(process.env.INTA_CATZ_STAGE, catz));
      const type = catz.endsWith('.mjs') ? mime.get('.mjs') : catz.endsWith('.json') ? mime.get('.json') : 'application/octet-stream';
      return new Response(request.method === 'HEAD' ? null : data, {headers: {'Content-Type': type, 'Cache-Control': 'no-store'}});
    } catch { return new Response('Petz runtime file unavailable', {status: 404}); }
  }
  if (reviewRoute === '/__review' || reviewRoute === '/__review.mjs') {
    const script = reviewRoute.endsWith('.mjs');
    const page = readFileSync(join(ROOT, script ? 'scripts/customer-review.mjs' : 'scripts/customer-review.html'));
    return new Response(request.method === 'HEAD' ? null : page, {headers: {'Content-Type': script ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}});
  }

  const pathname = new URL(request.url).pathname;
  if (process.env.INTA_FILM_STAGE && pathname === '/time-capsule-availability.mjs') {
    const available = previewFilmIds();
    const module = 'export const AVAILABLE_FILMS = ' + JSON.stringify(available) + ';\n';
    return new Response(request.method === 'HEAD' ? null : module, {
      headers: {'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store'},
    });
  }
  if (process.env.INTA_FILM_STAGE && /^\/assets\/time-capsule\/[a-z0-9-]+\.jpg$/u.test(pathname)) {
    const id = pathname.split('/').at(-1).slice(0, -4);
    if (previewFilmIds().includes(id)) {
      try {
        const image = readFileSync(join(process.env.INTA_FILM_STAGE, id + '.jpg'));
        return new Response(request.method === 'HEAD' ? null : image, {
          headers: {'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store'},
        });
      } catch {}
    }
  }
  const asset = customerAsset(pathname);
  if (!asset) return new Response('Not found', {status: 404, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
  let data;
  try { data = asset.data || readFileSync(asset.path); }
  catch { return new Response('Not found', {status: 404}); }
  const headers = new Headers({'Content-Type': mime.get(asset.extension) || 'application/octet-stream', 'Content-Length': String(data.length), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'});
  if (asset.extension === '.acs') {
    const character = new URL(request.url).pathname.split('/').at(-2);
    headers.set('Content-Disposition', `attachment; filename="${character}.acs"`);
  }
  return new Response(request.method === 'HEAD' ? null : data, {headers});
}

function previewFilmIds() {
  try {
    const index = JSON.parse(readFileSync(join(process.env.INTA_FILM_STAGE, 'preview-films.json'), 'utf8'));
    if (!Array.isArray(index)) return [];
    return index.filter(id => typeof id === 'string' && /^[a-z0-9-]+$/u.test(id));
  } catch { return []; }
}

function stagedFilm(request, filename) {
  if (!previewFilmIds().includes(filename.slice(0, -4))) return new Response(null, {status: 404});
  const file = join(process.env.INTA_FILM_STAGE, filename);
  let size;
  try {
    const details = lstatSync(file);
    if (!details.isFile() || !details.size) return new Response(null, {status: 404});
    size = details.size;
  } catch { return new Response(null, {status: 404}); }
  const range = request.headers.get('Range');
  const headers = new Headers({'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store'});
  let start = 0, end = size - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/u.exec(range);
    const invalid = () => new Response(null, {status: 416, headers: {'Content-Range': 'bytes */' + size}});
    if (!match || !match[1] && !match[2]) return invalid();
    start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    end = match[1] && match[2] ? Math.min(end, Number(match[2])) : end;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) return invalid();
    headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  headers.set('Content-Length', String(end - start + 1));
  const body = request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(file, {start, end}));
  return new Response(body, {status: range ? 206 : 200, headers});
}

function startPreview() {
  let host = '0.0.0.0';
  let port = Number(process.env.PORT || 4173);
  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--host') host = args[++index];
    else if (arg.startsWith('--host=')) host = arg.slice(7);
    else if (arg === '--port') port = Number(args[++index]);
    else if (arg.startsWith('--port=')) port = Number(arg.slice(7));
    else if (arg === '--strictPort') { /* all binds are strict; never silently choose another port */ }
    else throw Error(`Unsupported preview argument: ${arg}`);
  }
  if (process.env.INTA_FILM_STAGE && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
    throw Error('Bind the original-media preview to a loopback address.');
  }
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) throw Error('Provide a valid preview host and port.');

  const schema = ['0001_service_requests.sql','0002_customer_profiles.sql','0003_shared_activity.sql','0004_customer_continuity.sql'].map(name=>readFileSync(join(ROOT,'customer/server/migrations',name),'utf8')).join('\n');
  const DB = createSqliteD1({schema});
  const env = {DB, INTA_DEVELOPMENT: true, INTA_DESKTOP_ORIGIN: process.env.INTA_DESKTOP_ORIGIN, ASSETS: {fetch: fetchCustomerAsset}};
  if (process.env.INTA_FILM_STAGE) env.FILM_PREVIEW = stagedFilm;
  const server = createServer(async (incoming, outgoing) => {
    try {
      const authority = incoming.headers.host || `localhost:${port}`;
      const url = new URL(incoming.url || '/', `http://${authority}`);
      // The local listener is not the Sites identity dispatch boundary. Remove all
      // user-supplied identity headers and never synthesize a preview account.
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) {
        if (name.toLowerCase().startsWith('oai-authenticated-user-') || value === undefined) continue;
        for (const part of Array.isArray(value) ? value : [value]) headers.append(name, part);
      }
      let response;
      if (['/signin-with-chatgpt', '/signout-with-chatgpt', '/callback'].includes(url.pathname)) {
        response = new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>INTA sign-in preview</title><body><h1>Sign in on the published INTA site</h1><p>This local preview does not simulate a customer account. Platform sign-in and saved requests are available on the published site.</p><p><a href="/#account">Return to INTA</a></p></body></html>', {status: 501, headers: {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
      } else {
        const init = {method: incoming.method, headers};
        if (!['GET', 'HEAD'].includes(incoming.method)) {init.body = Readable.toWeb(incoming);init.duplex = 'half';}
        response = await worker.fetch(new Request(url, init), env);
      }
      outgoing.statusCode = response.status;
      for (const [name, value] of response.headers) outgoing.setHeader(name, value);
      if (!response.body || incoming.method === 'HEAD') outgoing.end();
      else {
        const body = Readable.fromWeb(response.body);
        outgoing.once('close', () => body.destroy());
        body.on('error', () => outgoing.destroy());
        body.pipe(outgoing);
      }
    } catch {
      outgoing.statusCode = 500;
      outgoing.setHeader('Content-Type', 'text/plain; charset=utf-8');
      outgoing.end('INTA preview could not serve this request.');
    }
  });
  server.maxHeadersCount = 64;
  server.requestTimeout = 20000;
  server.headersTimeout = 10000;
  server.on('error', error => {console.error(`INTA preview could not start (${error.code || 'server error'}).`);DB.close();process.exitCode = 1;});
  server.listen(port, host, () => console.log(`INTA customer preview listening on http://${host}:${port} (platform sign-in is not simulated).`));
  let closing = false;
  function close() {if (closing) return;closing = true;server.close(() => {DB.close();process.exit(0);});server.closeIdleConnections();}
  process.on('SIGINT', close);
  process.on('SIGTERM', close);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) startPreview();

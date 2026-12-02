#!/usr/bin/env node
/** Managed preview entry; the Sites daemon starts and owns this process. */
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {Readable} from 'node:stream';
import {extname, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ROOT, customerAsset} from './build-customer.mjs';
import worker, {catzArtifactPath, petz2ArtifactPath} from '../customer/worker.mjs';
import {createSqliteD1} from '../customer/server/sqlite-d1.mjs';

const mime = new Map(Object.entries({'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.wasm':'application/wasm','.png':'image/png','.gif':'image/gif','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp','.avif':'image/avif','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.wav':'audio/wav','.pcm':'application/octet-stream','.acs':'application/octet-stream'}));

/** The same explicit public routes as the build, testable without a second server. */
export async function fetchCustomerAsset(request) {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', {status: 405, headers: {'Allow': 'GET, HEAD'}});
  // A local-only review surface. It never enters the published client build.
  const reviewRoute = new URL(request.url).pathname;
  const petz2 = petz2ArtifactPath(reviewRoute);
  if (petz2 && process.env.INTA_PETZ2_STAGE) {
    try {
      const data = readFileSync(join(process.env.INTA_PETZ2_STAGE, petz2));
      const type = mime.get(extname(petz2)) || 'application/octet-stream';
      return new Response(request.method === 'HEAD' ? null : data, {headers: {'Content-Type': type, 'Cache-Control': 'no-store'}});
    } catch { return new Response('Catz II file unavailable', {status: 404}); }
  }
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

  const asset = customerAsset(new URL(request.url).pathname);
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
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) throw Error('Provide a valid preview host and port.');

  const schema = ['0001_service_requests.sql','0002_customer_profiles.sql','0003_shared_activity.sql'].map(name=>readFileSync(join(ROOT,'customer/server/migrations',name),'utf8')).join('\n');
  const DB = createSqliteD1({schema});
  const env = {DB, INTA_DEVELOPMENT: true, ASSETS: {fetch: fetchCustomerAsset}};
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
      else Readable.fromWeb(response.body).pipe(outgoing);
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

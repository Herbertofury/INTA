/** Sites dispatch owns sign-in and injects trusted visitor identity. */
import {handleCustomerApi} from './server/api.mjs';

const CATZ_RELEASES = 'https://github.com/Herbertofury/INTA/releases/download/';
const CATZ_FILES = /^(?:catz-release\.json|catz-loader-[a-f0-9]{64}\.mjs|catz-engine-[a-f0-9]{64}\.wasm\.gz|catz-image-[a-f0-9]{64}\.bin\.gz|catz-game-[a-f0-9]{64}\.pack\.gz)$/u;
const PETZ5_ASSET = /^\/petz5-media\/(petz5-release(?:-v\d+)?\.json|[a-f0-9]{64}\.(?:js|data|gz))$/u;
const PETZ2_ASSET = /^\/petz2-media\/(petz2-kit-release\.json|[a-f0-9]{64}\.(?:js|wasm\.gz|pack\.gz))$/u;

export function petz2ArtifactPath(pathname) {
  return PETZ2_ASSET.exec(pathname)?.[1];
}

export function catzArtifactPath(pathname) {
  const prefix = '/petz-media/';
  const filename = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : '';
  return CATZ_FILES.test(filename) ? filename : null;
}

async function fetchCatzArtifact(filename, request, assets) {
  let asset = await assets?.fetch(request);
  if (!asset?.ok || asset.headers.get('Content-Type')?.includes('text/html')) {
    const release = /^catz-(?:game|image)-/u.test(filename) ? 'catz-1996-r1' : 'catz-1996-r5';
    asset = await fetch(`${CATZ_RELEASES}${release}/${filename}`, {method: request.method});
  }
  if (!asset.ok) return new Response('The original Catz download is temporarily unavailable.', {status: 503});
  const contentType = filename.endsWith('.mjs') ? 'text/javascript; charset=utf-8'
    : filename.endsWith('.json') ? 'application/json; charset=utf-8' : 'application/octet-stream';
  const cache = filename.endsWith('.json') ? 'public, max-age=300' : 'public, max-age=31536000, immutable';
  return new Response(asset.body, {headers: {'Content-Type': contentType, 'Cache-Control': cache}});
}

async function fetchPetz5Asset(filename, request, assets) {
  let asset = await assets?.fetch(request);
  if (!asset?.ok || asset.headers.get('Content-Type')?.includes('text/html')) {
    asset = await fetch(`${CATZ_RELEASES}petz-5-native-v1/${filename}`, {method: request.method});
  }
  if (!asset.ok) return new Response('The original Petz 5 download is temporarily unavailable.', {status: 503});
  const type = filename.endsWith('.js') ? 'text/javascript; charset=utf-8'
    : filename.endsWith('.json') ? 'application/json; charset=utf-8' : 'application/octet-stream';
  const cache = filename.endsWith('.json') ? 'public, max-age=300' : 'public, max-age=31536000, immutable';
  return new Response(asset.body, {headers: {'Content-Type': type, 'Cache-Control': cache}});
}

export function secureResponse(response, isolated = false) {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  const connect = isolated ? "'self' blob: http://127.0.0.1:5194" : "'self' http://127.0.0.1:5194";
  headers.set('Content-Security-Policy', `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src ${connect}; media-src 'self' data: blob:; frame-src https://1j01.github.io https://ibid-11962.github.io https://kevinshannon.com https://surdu.github.io https://vortitron.github.io; object-src 'none'; base-uri 'self'; form-action 'self' mailto:`);
  if (isolated) {
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  }
  if (!headers.has('Cache-Control')) headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}

export default {
  async fetch(request, env) {
    const api = await handleCustomerApi(request, env);
    if (api) return secureResponse(api);
    if (!['GET', 'HEAD'].includes(request.method)) return secureResponse(new Response('Method not allowed', {status: 405, headers: {'Allow': 'GET, HEAD'}}));
    const url = new URL(request.url);
    const catz = catzArtifactPath(url.pathname);
    if (catz && !env.INTA_DEVELOPMENT) return secureResponse(await fetchCatzArtifact(catz, request, env.ASSETS));
    const petz5 = PETZ5_ASSET.exec(url.pathname)?.[1];
    const petz2 = petz2ArtifactPath(url.pathname);
    if (petz5 && !env.INTA_DEVELOPMENT) return secureResponse(await fetchPetz5Asset(petz5, request, env.ASSETS), petz5.endsWith('.js'));
    if (!env.ASSETS?.fetch) return secureResponse(new Response('The INTA website assets are temporarily unavailable. Call 720-621-9202 or email herb@intacomputerservices.com.', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}}));
    const nativePage = (url.pathname === '/' || url.pathname === '/index.html') && ['2', '5'].includes(url.searchParams.get('petz'));
    return secureResponse(await env.ASSETS.fetch(request), nativePage || Boolean(petz5?.endsWith('.js') || petz2?.endsWith('.js')));
  },
};

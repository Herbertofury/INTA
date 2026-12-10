import {desktopOrigin} from './desktop-origin.mjs';
/** Sites dispatch owns sign-in and injects trusted visitor identity. */
import {handleCustomerApi} from './server/api.mjs';
import {handleRetailerOffers} from './server/retailer-offers.mjs';
import {FILMS, FILM_CANDIDATES, FILM_RELEASE} from './time-capsule-films.mjs';

const filmPaths = items => new Map(items.map(item => ['/' + item.src, item.id + '.mp4']));
const filmsByPath = filmPaths(FILMS);
const previewFilmsByPath = filmPaths(FILM_CANDIDATES);
const BUILD_DESKTOP_ORIGIN = null;
const PACKED_ASSETS = {};

export async function fetchFilm(filename, request, fetchAsset = fetch) {
  const headers = new Headers();
  for (const key of ['Range', 'If-Range']) {
    if (request.headers.has(key)) headers.set(key, request.headers.get(key));
  }
  // Never forward the visitor's cookies, credentials or referring page to the asset host.
  let response;
  try {
    response = await fetchAsset(FILM_RELEASE + filename, {method: request.method, headers, signal: request.signal});
  } catch {
    return new Response(null, {status: 503});
  }
  if (![200, 206, 416].includes(response.status)) {
    await response.body?.cancel();
    return new Response(null, {status: 503});
  }
  const playbackHeaders = new Headers({'Content-Type': 'video/mp4', 'Cache-Control': 'public, max-age=31536000, immutable'});
  for (const key of ['Accept-Ranges', 'Content-Range', 'Content-Length', 'ETag', 'Last-Modified']) {
    if (response.headers.has(key)) playbackHeaders.set(key, response.headers.get(key));
  }
  return new Response(response.body, {status: response.status, headers: playbackHeaders});
}

const CATZ_RELEASES = 'https://github.com/Herbertofury/INTA/releases/download/';
const CATZ_FILES = /^(?:catz-release\.json|catz-loader-[a-f0-9]{64}\.mjs|catz-engine-[a-f0-9]{64}\.wasm\.gz|catz-image-[a-f0-9]{64}\.bin\.gz|catz-game-[a-f0-9]{64}\.pack\.gz)$/u;
const PETZ5_ASSET = /^\/petz5-media\/(petz5-release(?:-v\d+)?\.json|[a-f0-9]{64}\.(?:js|data|gz))$/u;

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

export function secureResponse(response, isolated = false, world = false, desktop = null) {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  const connect = "'self' blob: http://127.0.0.1:5194 https://herbertofury.github.io/INTA/news-digest.json";
  headers.set('Content-Security-Policy', `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'${world ? ' blob:' : ''}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://www.bleepstatic.com https://blogs.windows.com; font-src 'self'; connect-src ${connect}; media-src 'self' data: blob: ${world ? 'https:' : 'https://traffic.libsyn.com/securitypodcast/ https://content.libsyn.com/p/'}; frame-src 'self'${desktop ? ' ' + desktop : ''} https://1j01.github.io https://ibid-11962.github.io https://kevinshannon.com https://surdu.github.io https://vortitron.github.io https://www.youtube-nocookie.com/embed/ https://infinitemac.org; object-src 'none'; base-uri 'self'; form-action 'self' mailto:`);
  if (isolated) {
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  }
  if (!headers.has('Cache-Control')) headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}

export default {
  async fetch(request, env) {
    const api = await handleRetailerOffers(request, env) ?? await handleCustomerApi(request, env);
    if (api) return secureResponse(api);
    if (!['GET', 'HEAD'].includes(request.method)) return secureResponse(new Response('Method not allowed', {status: 405, headers: {'Allow': 'GET, HEAD'}}));
    const url = new URL(request.url);
    const paths = env.INTA_DEVELOPMENT && env.FILM_PREVIEW ? previewFilmsByPath : filmsByPath;
    const film = paths.get(url.pathname);
    if (film) {
      const media = env.INTA_DEVELOPMENT && env.FILM_PREVIEW
        ? await env.FILM_PREVIEW(request, film) : await fetchFilm(film, request);
      return secureResponse(media);
    }
    const catz = catzArtifactPath(url.pathname);
    if (catz && !env.INTA_DEVELOPMENT) return secureResponse(await fetchCatzArtifact(catz, request, env.ASSETS));
    const petz5 = PETZ5_ASSET.exec(url.pathname)?.[1];
    if (petz5 && !env.INTA_DEVELOPMENT) return secureResponse(await fetchPetz5Asset(petz5, request, env.ASSETS), petz5.endsWith('.js'));
    if (!env.ASSETS?.fetch) return secureResponse(new Response('The INTA website assets are temporarily unavailable. Call 720-621-9202 or email herb@intacomputerservices.com.', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}}));
    const nativePage = (url.pathname === '/' || url.pathname === '/index.html') && url.searchParams.get('petz') === '5';
    const packed = PACKED_ASSETS[url.pathname];
    let asset;
    if (packed) {
      const etag = `"${packed.hash}"`;
      const headers = new Headers({'Content-Type':packed.type,'ETag':etag,'Cache-Control':'private, max-age=0, must-revalidate'});
      if (request.headers.get('If-None-Match') === etag) asset = new Response(null, {status:304,headers});
      else {
        const compressed = await env.ASSETS.fetch(new Request(new URL(packed.asset,url), {method:request.method}));
        if (compressed.ok && !compressed.headers.get('Content-Type')?.includes('text/html')) {
          headers.set('Content-Length', String(packed.bytes));
          const body = compressed.body?.pipeThrough(new DecompressionStream('gzip')) ?? null;
          asset = new Response(body, {headers});
        } else {
          await compressed.body?.cancel();
          asset = new Response('Asset temporarily unavailable', {status:503});
        }
      }
    } else asset = await env.ASSETS.fetch(request);
    if (asset.status === 200 && !asset.headers.get('Content-Type')?.includes('text/html') &&
      /^\/flagship\/free-roam\/assets\/inta-[a-f0-9]{20}-herbie\.bin$/u.test(url.pathname)) {
      const headers = new Headers(asset.headers);
      headers.set('Cache-Control', 'private, max-age=31536000, immutable');
      asset = new Response(asset.body, {status:asset.status, headers});
    }
    const desktop = desktopOrigin(env.INTA_DESKTOP_ORIGIN, url) ?? desktopOrigin(BUILD_DESKTOP_ORIGIN, url);
    if (desktop && asset.ok && request.method === 'GET' && asset.headers.get('Content-Type')?.includes('text/html') && (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html'))) {
      const headers = new Headers(asset.headers);
      for (const key of ['Content-Length','Content-Encoding','ETag']) headers.delete(key);
      const html = (await asset.text())
        .replace(/<meta name="inta-desktop-origin" content="[^"]*">/u, '')
        .replace('</head>', `<meta name="inta-desktop-origin" content="${desktop}"></head>`);
      asset = new Response(html, {status:asset.status, headers});
    }
    return secureResponse(asset, nativePage || Boolean(petz5?.endsWith('.js')), url.pathname.startsWith('/flagship/free-roam/'), desktop);
  },
};

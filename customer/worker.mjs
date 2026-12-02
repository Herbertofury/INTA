/** Sites dispatch owns sign-in and injects trusted visitor identity. */
import {handleCustomerApi} from './server/api.mjs';

export function secureResponse(response) {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' data: blob:; frame-src https://1j01.github.io https://ibid-11962.github.io https://kevinshannon.com https://surdu.github.io https://vortitron.github.io; object-src 'none'; base-uri 'self'; form-action 'self' mailto:");
  if (!headers.has('Cache-Control')) headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}

export default {
  async fetch(request, env) {
    const api = await handleCustomerApi(request, env);
    if (api) return secureResponse(api);
    if (!['GET', 'HEAD'].includes(request.method)) return secureResponse(new Response('Method not allowed', {status: 405, headers: {'Allow': 'GET, HEAD'}}));
    if (!env.ASSETS?.fetch) return secureResponse(new Response('The INTA website assets are temporarily unavailable. Call 720-621-9202 or email herb@intacomputerservices.com.', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}}));
    return secureResponse(await env.ASSETS.fetch(request));
  },
};

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  const scope = new URL(self.registration.scope);
  const room = event.request.mode === 'navigate' && (url.pathname === scope.pathname || url.pathname === `${scope.pathname}index.html`)
    && ['2', '5'].includes(url.searchParams.get('petz'));
  const loader = ['petz2-media', 'petz5-media'].some(folder => url.pathname.startsWith(`${scope.pathname}${folder}/`))
    && /^[a-f0-9]{64}\.js$/u.test(url.pathname.split('/').pop());
  if (url.origin !== scope.origin || (!room && !loader)) return;
  event.respondWith(fetch(event.request).then(response => {
    const headers = new Headers(response.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
  }));
});

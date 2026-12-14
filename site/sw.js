const CACHE = "inta-shell-e5f6240dbc4abe90";
const ROOT = self.registration.scope;
const INDEX = new URL("index.html", ROOT).href;
const ASSETS = ["./manifest.webmanifest", "./inta-app-icon.svg", "./inta-touch-icon.png"];
let currentEntry;
async function loadEntry(request) {
  // The two addresses share one offline shell, but the HTTP cache keys them separately.
  // Recover the active address after a worker restarts. Only switches need validation.
  if (!currentEntry) {
    const stored = await caches.match(ROOT, { cacheName: CACHE }).catch(() => null);
    currentEntry ||= stored?.url;
  }
  return request.url.split("#", 1)[0] === currentEntry
    ? fetch(request)
    : fetch(request, { cache: "no-cache" });
}
function isEntry(url) {
  const address = new URL(url);
  address.hash = "";
  return address.href === ROOT || address.href === INDEX;
}
function isDocument(response) {
  const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  return response.status === 200 && type === "text/html" && isEntry(response.url);
}
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const home = await fetch(ROOT, { cache: "reload" });
    if (!isDocument(home)) throw new Error("Missing INTA Hub HTML");
    const cache = await caches.open(CACHE);
    await Promise.all([
      cache.addAll(ASSETS),
      // Pages includes the companion; a standalone Hub can install without it.
      cache.add("./customer/mascot.css").catch(() => {}),
    ]);
    await cache.put(ROOT, home);
    currentEntry = ROOT;
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("inta-shell-") && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || !request.url.startsWith(ROOT)) return;
  const entry = isEntry(request.url);
  // A catalog, customer page or another document must never become the Hub.
  if (request.mode === "navigate" && !entry) return;
  const key = entry ? ROOT : request;
  const network = entry && request.cache === "default" ? loadEntry(request) : fetch(request);
  // Keep refreshes alive without blocking the response on a cache write.
  event.waitUntil(network.then(response => {
    if (entry ? !isDocument(response) : !response.ok) return;
    if (entry) currentEntry = response.url.split("#", 1)[0];
    const copy = response.clone();
    return caches.open(CACHE).then(cache => cache.put(key, copy));
  }).catch(() => {}));
  event.respondWith(network.catch(async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(key)) || Response.error();
  }));
});

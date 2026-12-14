const CACHE = "inta-shell-e5f6240dbc4abe90";
const ROOT = self.registration.scope;
const INDEX = new URL("index.html", ROOT).href;
const ASSETS = ["./manifest.webmanifest", "./inta-app-icon.svg", "./inta-touch-icon.png"];
let currentEntry;
let issued = 0, lastReply = 0, lastSave = 0;
let entryWrite = Promise.resolve();
const pendingEntries = new Set();
async function loadEntry(request) {
  // The two addresses share one offline shell, but the HTTP cache keys them separately.
  // A still-warm hit must not outrank a fresh response pending on the other address.
  const address = request.url.split("#", 1)[0];
  const overlap = [...pendingEntries].some(other => other.url.split("#", 1)[0] !== address);
  pendingEntries.add(request);
  try {
    if (request.cache !== "default") return await fetch(request);
    if (!currentEntry) {
      const stored = await caches.match(ROOT, { cacheName: CACHE }).catch(() => null);
      currentEntry ||= stored?.url;
    }
    if (!overlap && address === currentEntry) return await fetch(request);
    return await fetch(request, { cache: "no-cache" });
  } finally {
    pendingEntries.delete(request);
  }
}
function saveEntry(order, response) {
  if (order < lastSave || !isDocument(response)) return;
  // Only valid replies advance the HTTP alias. An older tab may finish last.
  if (order > lastReply) {
    currentEntry = response.url.split("#", 1)[0];
    lastReply = order;
  }
  const copy = response.clone();
  // Serialize body writes, not fetches. A failed write must not block the next save.
  entryWrite = entryWrite.then(async () => {
    if (order < lastSave) return;
    const cache = await caches.open(CACHE);
    await cache.put(ROOT, copy);
    lastSave = order;
  }).catch(() => {});
  return entryWrite;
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
  const order = entry ? ++issued : 0;
  const network = entry ? loadEntry(request) : fetch(request);
  // Keep refreshes alive without blocking the response on a cache write.
  event.waitUntil(network.then(response => {
    if (entry) return saveEntry(order, response);
    if (!response.ok) return;
    const copy = response.clone();
    return caches.open(CACHE).then(cache => cache.put(request, copy));
  }).catch(() => {}));
  event.respondWith(network.catch(async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(entry ? ROOT : request)) || Response.error();
  }));
});

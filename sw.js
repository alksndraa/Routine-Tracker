// Service worker for offline mode. Network first (so changes to config.js and code show up at once),
// falling back to the cache when offline or when the network takes over 3 s.
// Bump VERSION after changing the file list.
const VERSION = "routine-tracker-v2";
const ASSETS = [
  "./", "index.html", "styles.css", "app.js", "db.js", "demo.js", "config.js",
  "i18n/en.js", "i18n/uk.js", "manifest.json",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; });
    const timeout = new Promise((r) => setTimeout(r, 3000, null));
    try {
      const res = await Promise.race([net, timeout]);
      if (res) return res;
    } catch (err) { /* offline */ }
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    return net.catch(() => (req.mode === "navigate" ? cache.match("index.html") : Response.error()));
  })());
});

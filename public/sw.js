/* Service worker: makes the app installable and lets recognition files and drawings work offline.
   It deliberately NEVER stores pages or API responses, because those can contain private captions.
   Transcripts saved for offline reading are stored by the person, in their own browser (see /offline.html). */
const STATIC = "static-v1";
const SHELL = ["/offline.html", "/logo.png", "/icons/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("static-") && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const CACHEABLE = /^\/(_next\/static|asl|models|mediapipe|icons)\/|^\/logo\.png$/;

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Page loads: network first; if the network is down, show the offline page with saved transcripts.
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/offline.html")));
    return;
  }
  // Static files (fingerprinted bundles, hand drawings, GIFs, recognition models): cache first.
  if (CACHEABLE.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(STATIC).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
  }
});

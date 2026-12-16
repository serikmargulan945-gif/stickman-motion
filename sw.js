const CACHE_NAME = "stickman-motion-v33";
const APP_SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg", "./platform/core.js", "./platform/catalog.js", "./platform/editor.js", "./platform/runtime.js", "./platform/motion-bridge.js", "./platform/motion-camera.js", "./creator.html", "./creator.js", "./creator.css"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith("stickman-motion-") && k !== CACHE_NAME).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req);
    try {
      const response = await fetch(req);
      if (response && (response.ok || response.type === "opaque")) {
        try { await cache.put(req, response.clone()); } catch (e) { /* storage quota or non-cacheable response */ }
      }
      return response;
    } catch (error) {
      if (cached) return cached;
      if (req.mode === "navigate") {
        return (await cache.match("./index.html")) || Response.error();
      }
      return Response.error();
    }
  })());
});

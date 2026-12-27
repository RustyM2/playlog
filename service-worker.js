const CACHE_NAME = "playlog-shell-v19";
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css?build=19",
  "./data.js?build=19",
  "./storage.js?build=19",
  "./ui.js?build=19",
  "./games.js?build=19",
  "./movies.js?build=19",
  "./music.js?build=19",
  "./books.js?build=19",
  "./notes.js?build=19",
  "./backup.js?build=19",
  "./sync.js?build=19",
  "./library.js?build=19",
  "./explore.js?build=19",
  "./updates.js?build=19", "./media.js?build=19", "./finds.js?build=19", "./app.js?build=19",
  "./manifest.json",
  "./icon.svg"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache =>
    cache.addAll(APP_SHELL.map(path => new Request(path, {cache:"reload"})))
  ));
});

self.addEventListener("message", event => {
  if (event.data?.type === "APPLY_UPDATE") event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith("playlog-shell-") && k !== CACHE_NAME)
      .map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Keep HTML, styles and scripts from one release. Bypass the shell during local development.
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const local = ["localhost","127.0.0.1"].includes(url.hostname);
  const cached = () => caches.match(request, {cacheName:CACHE_NAME,ignoreSearch:request.mode==="navigate"});
  event.respondWith((async () => {
    if (!local) {
      const hit = await cached();
      if (hit) return hit;
    }
    try { return await fetch(request); }
    catch { return await cached() || Response.error(); }
  })());
});

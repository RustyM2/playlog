const CACHE_NAME = "playlog-shell-v23";
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css?build=23",
  "./data.js?build=23",
  "./storage.js?build=23",
  "./ui.js?build=23",
  "./games.js?build=23",
  "./movies.js?build=23",
  "./music.js?build=23",
  "./books.js?build=23",
  "./notes.js?build=23",
  "./backup.js?build=23",
  "./sync.js?build=23",
  "./library.js?build=23",
  "./explore.js?build=23",
  "./updates.js?build=23", "./media.js?build=23", "./finds.js?build=23", "./editor.js?build=23", "./journal.js?build=23", "./diary.js?build=23", "./drive.js?build=23", "./app.js?build=23",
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

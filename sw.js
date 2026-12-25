// Offline support. Online: always fetch the newest files and refresh the saved copy.
// Offline (airplane mode): serve the saved copy, so Sarge still opens during the pitch.
const VERSION = "sarge-v6";
const FILES = [
  "./",
  "index.html",
  "css/app.css",
  "js/app.js",
  "js/core.js",
  "js/study.js",
  "js/receipt.js",
  "js/unlock.js",
  "js/vendor/qr.js",
  "js/demo.js",
  "js/timelapse.js",
  "js/store.js",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("index.html"))),
  );
});

// Offline support. Online: always fetch the newest files and refresh the saved copy.
// Serve the saved copy offline.
const VERSION = "sarge-v13";
// The paintings are 2.6 MB together and never change, so each one is downloaded once and kept through updates.
// The app fetches them in the background, and installing never waits for them. Replacing one? Raise this number.
const ART = "sarge-art-1";
const FILES = [
  "./",
  "index.html",
  "css/app.css",
  "js/app.js",
  "js/core.js",
  "js/demo.js",
  "js/start.js",
  "js/story.js",
  "js/study.js",
  "js/receipt.js",
  "js/unlock.js",
  "js/vendor/qr.js",
  "js/timelapse.js",
  "js/store.js",
  "js/ui.js",
  "js/scene.js",
  "fonts/lexend-latin.woff2",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

// GitHub Pages lets a browser keep every file for 10 minutes without asking. So always ask: a phone that had Sarge open
// just before an update would otherwise get the old one again, or half of each in its offline copy.
const fresh = (file) => new Request(file, { cache: "reload" });

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map(fresh))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== ART).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

async function painting(req) {
  const saved = await caches.open(ART);
  const hit = await saved.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await saved.put(req, res.clone()).catch(() => {}); // a full phone still gets to see it
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const { origin, pathname } = new URL(req.url);
  if (req.method !== "GET" || origin !== self.location.origin) return;
  if (pathname.includes("/art/")) return event.respondWith(painting(req));
  event.respondWith(
    fetch(req, { cache: "no-cache" }) // costs nothing extra when a file is still the same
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

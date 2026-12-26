// Offline support. Online: always fetch the newest files and refresh the saved copy.
// Serve the saved copy offline.
const VERSION = "sarge-v14";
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

// GitHub Pages lets a browser keep every file for 10 minutes without asking. Right after an update that would show the old
// version again, or a mix of old and new files. So the worker always asks, and the page always has to ask the worker.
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

async function newest(req) {
  // Asks by address: handed the page's own request, Chrome can answer with the index.html it kept.
  const res = await fetch(req.url, { cache: "no-cache" }); // costs nothing extra when a file is still the same
  const headers = new Headers(res.headers);
  headers.set("cache-control", "no-cache"); // or a tab opened again would use its old files with a new page
  const file = new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  if (res.ok) {
    const copy = file.clone();
    caches.open(VERSION).then((c) => c.put(req, copy));
  }
  return file;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const { origin, pathname } = new URL(req.url);
  if (req.method !== "GET" || origin !== self.location.origin) return;
  if (pathname.includes("/art/")) return event.respondWith(painting(req));
  event.respondWith(
    newest(req).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("index.html"))),
  );
});

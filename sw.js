// Keeps the page itself on the phone, so that it opens without internet. New VERSION = phones fetch the page again.
const VERSION = "ledprops-1b-7";
const FILES = ["./", "index.html", "page.css", "page.js", "store.js", "tell.js", "log.js", "silence.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];

addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => skipWaiting()));
});
addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("ledprops-") && k !== VERSION).map(k => caches.delete(k)))).then(() => clients.claim()));
});
addEventListener("fetch", e => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(registration.scope)) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});

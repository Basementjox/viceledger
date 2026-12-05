/* Vice Ledger offline worker v18: same-origin files only. Never touches other sites or sends anything. Old caches are deleted on activate. */
var CACHE = "vice-ledger-v18";
var CORE = [
  "/",
  "/privacy/",
  "/guide/",
  "/new-players/",
  "/vl-boot.js",
  "/vl-app.js",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png"
];
function isFreshFirst(req, url) {
  if (req.mode === "navigate") return true;
  var p = url.pathname;
  return p === "/" || p === "/index.html" || p === "/privacy" || p === "/privacy/" || p === "/privacy/index.html" || p === "/guide" || p === "/guide/" || p === "/guide/index.html" || p === "/new-players" || p === "/new-players/" || p === "/new-players/index.html" || p === "/vl-boot.js" || p === "/sw.js";
}
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (isFreshFirst(req, url)) {
    e.respondWith(fetch(req).then(function (res) {
      if (res && res.ok && !res.redirected) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () { return caches.match(req).then(function (hit) { return hit || caches.match("/"); }); }));
    return;
  }
  e.respondWith(caches.match(req).then(function (hit) {
    var net = fetch(req).then(function (res) {
      if (res && res.ok && res.type === "basic") { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
      return res;
    });
    if (hit) { net.catch(function () {}); return hit; }
    return net;
  }));
});
// Haelt die Diashow-Seite bereit, falls das iPad ohne Internet neu startet.
var FILES = ["rahmen.html", "rahmen.js", "common.js", "config.js", "icon.png"];
self.addEventListener("install", function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open("seite").then(function (c) { return c.addAll(FILES); }));
});
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || FILES.indexOf(url.pathname.split("/").pop()) < 0) return;
  e.respondWith(fetch(e.request).then(function (r) {
    if (r.ok) { var copy = r.clone(); e.waitUntil(caches.open("seite").then(function (c) { return c.put(e.request, copy); })); }
    return r;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
});

(function () {
  var $ = function (id) { return document.getElementById(id); };
  var SYNC_MS = 3 * 60 * 1000;
  var token = hashTokens()[0] || localStorage.frameToken;
  if (!token) { $("note").textContent = "Bitte den Rahmen-Link aus der Verwaltung öffnen."; return; }
  if (localStorage.frameToken !== token) { // anderer Rahmen: nichts vom alten uebernehmen
    localStorage.removeItem("frameState"); localStorage.frameToken = token;
  }
  var state = JSON.parse(localStorage.frameState || "null") || { frame: null, photos: [], limit: 0 };
  var cache, have = {}, fresh = [], bag = [], last = null, slide = null, timer = null, syncing = false, lastSync = null, problem = "", started = Date.now();
  var key = function (id) { return new URL("foto/" + id, location.href).href.split("#")[0]; };
  var save = function () { localStorage.frameState = JSON.stringify(state); };
  var count = function () { return Object.keys(have).length; };

  function sync() {
    if (syncing) return;
    syncing = true;
    api(token, { action: "list" }).then(function (r) {
      var first = !state.frame;
      state.frame = r.frame; state.photos = r.photos; save();
      lastSync = new Date(); problem = "";
      var listed = {};
      r.photos.forEach(function (p) { listed[p.id] = true; });
      var gone = Object.keys(have).filter(function (id) { return !listed[id]; });
      gone.forEach(function (id) { delete have[id]; });
      if (gone.indexOf(last) >= 0) next();
      return Promise.all(gone.map(function (id) { return cache.delete(key(id)); })).then(function () {
        // Passt nicht alles aufs iPad, bleiben die neuesten Bilder.
        var want = state.limit ? r.photos.slice(0, state.limit) : r.photos;
        return load(want.filter(function (p) { return !have[p.id]; }), first);
      });
    }).catch(function (e) {
      problem = e.message;
      if (e.status === 401) { // Link gesperrt: gespeicherte Bilder entfernen
        have = {}; fresh = []; bag = []; state = { frame: null, photos: [], limit: 0 }; save();
        return caches.delete("fotos").then(function () { return caches.open("fotos"); })
          .then(function (c) { cache = c; next(); });
      }
    }).then(function () { syncing = false; if (!slide) next(); });
  }

  function load(missing, first) {
    if (!missing.length) return Promise.resolve();
    var part = missing.slice(0, 20), full = false;
    return api(token, { action: "urls", ids: part.map(function (p) { return p.id; }) }).then(function (urls) {
      return urls.reduce(function (p, u) {
        return p.then(function () {
          if (full || !u.url) return;
          return fetch(SUPABASE_URL + u.url).then(function (r) {
            if (!r.ok) throw new Error("Bild fehlt");
            return r.blob();
          }).then(function (b) {
            return cache.put(key(u.id), new Response(b, { headers: { "content-type": "image/jpeg" } })).then(function () {
              have[u.id] = true;
              if (first) bag.push(u.id); else fresh.push(u.id);
              if (!slide) next();
            }, function () { full = true; });
          }).catch(function () {}); // einzelnes Bild: naechster Abgleich versucht es erneut
        });
      }, Promise.resolve());
    }).then(function () {
      if (full) return makeRoom();
      return load(missing.slice(20), first);
    });
  }

  function makeRoom() {
    state.limit = Math.max(20, count() - 10); save();
    var old = state.photos.slice(state.limit).filter(function (p) { return have[p.id]; });
    return Promise.all(old.map(function (p) { delete have[p.id]; return cache.delete(key(p.id)); }));
  }

  function pick() {
    var id;
    while (fresh.length) { id = fresh.shift(); if (have[id]) return id; }
    for (var round = 0; round < 2; round++) {
      while (bag.length) { id = bag.pop(); if (have[id] && (id !== last || count() === 1)) return id; }
      bag = Object.keys(have);
      for (var i = bag.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = bag[i]; bag[i] = bag[j]; bag[j] = t; }
    }
    return null;
  }

  function isNight() {
    var f = state.frame, h = new Date().getHours();
    if (!f || f.night_from === f.night_to) return false;
    return f.night_from < f.night_to ? h >= f.night_from && h < f.night_to : h >= f.night_from || h < f.night_to;
  }

  function next() {
    clearTimeout(timer);
    timer = setTimeout(next, (state.frame ? state.frame.seconds : 15) * 1000);
    $("night").hidden = !isNight();
    // Einmal am Tag frisch starten: raeumt Speicher auf und holt Verbesserungen
    if (Date.now() - started > 24 * 3600e3 && navigator.onLine) { location.reload(); return; }
    if (isNight() && slide) return;
    var id = pick();
    if (!id) {
      if (slide) { remove(slide); slide = null; last = null; }
      $("note").textContent = problem || (syncing && !lastSync ? "Bilder werden geladen …" : "Hier erscheinen bald Bilder von der Familie.");
      return;
    }
    if (id === last && slide) return;
    var info = state.photos.filter(function (p) { return p.id === id; })[0] || { uploader: "", caption: "" };
    cache.match(key(id)).then(function (r) {
      if (!r) { delete have[id]; return; }
      return r.blob().then(function (b) { show(id, info, URL.createObjectURL(b)); });
    }).catch(function () {});
  }

  function show(id, info, url) {
    var img = new Image();
    img.onerror = function () { URL.revokeObjectURL(url); };
    img.onload = function () {
      if (!have[id]) { URL.revokeObjectURL(url); return; }
      // Winziges, hochskaliertes Abbild fuellt den Rand weich (schneller als ein Filter)
      var c = el("canvas", { width: 16, height: 12 });
      c.getContext("2d").drawImage(img, 0, 0, 16, 12);
      var s = el("div", { className: "slide" }, [c, img]);
      s.dataset.id = id; s.photoUrl = url;
      s.append(el("p", { textContent: "Von " + info.uploader + (info.caption ? ": " + info.caption : "") }));
      $("stage").append(s);
      s.offsetWidth; // Startzustand festhalten, damit die Ueberblendung laeuft
      s.className = "slide on";
      $("note").textContent = "";
      if (slide) remove(slide);
      slide = s; last = id;
    };
    img.src = url;
  }
  function remove(s) {
    s.className = "slide";
    setTimeout(function () { URL.revokeObjectURL(s.photoUrl); s.remove(); }, 1800);
  }

  // Antippen zeigt kurz den Zustand: hilfreich am Telefon mit Oma und Opa
  document.addEventListener("click", function () {
    $("status").textContent = (state.frame ? state.frame.name : "Bilderrahmen") + "\n" + count() + " von " + state.photos.length + " Bildern gespeichert\n" +
      (lastSync ? "Zuletzt aktualisiert: " + lastSync.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "Noch nicht aktualisiert") +
      (problem ? "\n" + problem : "");
    $("status").hidden = false;
    setTimeout(function () { $("status").hidden = true; }, 8000);
    stayAwake(); sync();
  });

  function stayAwake() { if (navigator.wakeLock) navigator.wakeLock.request("screen").catch(function () {}); }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { stayAwake(); sync(); } });
  window.addEventListener("online", sync);
  window.addEventListener("hashchange", function () { location.reload(); });
  if (navigator.serviceWorker) navigator.serviceWorker.register("sw.js").catch(function () {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if (!window.caches) { $("note").textContent = "Dieses iPad ist leider zu alt für den Bilderrahmen."; return; }

  caches.open("fotos").then(function (c) { cache = c; return c.keys(); }).then(function (keys) {
    var known = {};
    state.photos.forEach(function (p) { known[p.id] = true; });
    return Promise.all(keys.map(function (k) {
      var id = k.url.split("/").pop();
      if (known[id]) have[id] = true; else return cache.delete(k);
    }));
  }).then(function () { stayAwake(); next(); sync(); setInterval(sync, SYNC_MS); });
})();

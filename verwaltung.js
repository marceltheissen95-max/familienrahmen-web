(function () {
  var $ = function (id) { return document.getElementById(id); };
  var token = hashTokens()[0];
  if (!token) { $("intro").textContent = "Bitte deinen Verwaltungs-Link öffnen."; return; }
  function say(t, kind) { $("msg").textContent = t; $("msg").className = "msg " + (kind || "ok"); }
  function bad(e) { say(e.message, "bad"); }
  function call(action, data) { return api(token, Object.assign({ action: action }, data)); }
  function pageLink(page, t) { return new URL(page, location.href).href.split("#")[0] + "#t=" + t; }

  function load() {
    return call("overview").then(function (o) {
      var used = o.frames.reduce(function (s, f) { return s + f.bytes; }, 0);
      $("intro").textContent = Math.round(used / 1e6) + " von " + Math.round(o.max_bytes / 1e6) + " MB belegt";
      $("frames").replaceChildren.apply($("frames"), o.frames.map(function (f) { return card(f, o.links); }));
    }).catch(function (e) { $("intro").textContent = e.message; });
  }

  function field(label, value, type) {
    var i = el("input", { value: value, type: type || "text" });
    if (type) i.inputMode = "numeric";
    return { input: i, node: el("label", { textContent: label }, [i]) };
  }

  function card(f, links) {
    var name = field("Name", f.name), sec = field("Sekunden je Bild", f.seconds, "number");
    var from = field("Nachts aus ab (Uhr)", f.night_from, "number"), to = field("Wieder an ab (Uhr)", f.night_to, "number");
    var photos = el("div", { className: "grid" }), more = el("button", { className: "small", textContent: "Weitere laden", hidden: true });
    var shown = 0;
    function page() {
      call("photos", { frame: f.id, offset: shown }).then(function (rows) {
        shown += rows.length; more.hidden = rows.length < 60;
        rows.forEach(function (p) {
          var tile = el("div", { className: "tile" }, [
            el("img", { src: SUPABASE_URL + p.thumb, alt: p.caption || "Foto von " + p.uploader, loading: "lazy" }),
            el("small", { textContent: p.uploader + ", " + day(p.created_at), title: p.caption }),
            el("button", { textContent: "Löschen", onclick: function () {
              if (!confirm("Dieses Foto endgültig löschen?")) return;
              call("delete", { id: p.id }).then(function () { tile.remove(); shown--; say("Foto gelöscht."); }, bad);
            } })
          ]);
          photos.append(tile);
        });
      }, bad);
    }
    more.onclick = page; page();

    function linkRow(role, title, file) {
      var l = links.filter(function (x) { return x.role === role && x.frame_id === f.id; })[0];
      return el("div", { className: "link" }, [
        el("b", { textContent: title }),
        el("button", { className: "small", textContent: "Link kopieren", onclick: function () {
          var url = pageLink(file, l.token);
          navigator.clipboard.writeText(url).then(function () { say("Kopiert: " + title + ", " + f.name); },
            function () { prompt("Link kopieren:", url); });
        } }),
        el("button", { className: "small", textContent: "Sperren und erneuern", onclick: function () {
          if (!confirm("Der bisherige Link funktioniert dann nicht mehr. Fortfahren?")) return;
          call("renew", { role: role, frame: f.id }).then(function (r) { l.token = r.token; say("Neuer Link ist bereit. Bitte kopieren und verschicken."); }, bad);
        } })
      ]);
    }

    return el("section", {}, [
      el("h2", { textContent: f.name }),
      el("p", { className: "soft", textContent: f.photos + (f.photos === 1 ? " Bild. " : " Bilder. ") + (f.last_seen
        ? "iPad zuletzt online: " + new Date(f.last_seen).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })
        : "Das iPad war noch nicht verbunden.") }),
      linkRow("upload", "Einladung für die Familie", "index.html"),
      linkRow("display", "Link für das iPad", "rahmen.html"),
      el("form", { onsubmit: function (e) {
        e.preventDefault();
        call("settings", { frame: f.id, name: name.input.value, seconds: Number(sec.input.value),
          night_from: Number(from.input.value), night_to: Number(to.input.value) })
          .then(function () { say("Gespeichert."); return load(); }).catch(bad);
      } }, [name.node, el("div", { className: "three" }, [sec.node, from.node, to.node]), el("button", { className: "small", textContent: "Speichern" })]),
      el("h2", { textContent: "Bilder" }), photos, more
    ]);
  }
  load();
})();

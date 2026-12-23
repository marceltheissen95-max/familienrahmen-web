(function () {
  var $ = function (id) { return document.getElementById(id); };
  var frames = [], current = null, queue = [], busy = false;
  var device = localStorage.device || (localStorage.device = newId());
  $("name").value = localStorage.name || "";

  function say(text, kind) { $("msg").textContent = text; $("msg").className = "msg " + (kind || ""); }

  // Wer beide Links hat, sieht beide Rahmen zur Auswahl.
  function start() {
    var stored = JSON.parse(localStorage.tokens || "[]");
    var tokens = hashTokens().concat(stored).filter(function (t, i, all) { return all.indexOf(t) === i; });
    if (!tokens.length) { $("intro").textContent = "Bitte öffne den Einladungslink, den du aus der Familie bekommen hast."; return; }
    Promise.all(tokens.map(function (t) {
      return api(t, { action: "info" }).then(function (f) { return { token: t, id: f.id, name: f.name }; },
        function (e) { return { token: t, error: e }; });
    })).then(function (all) {
      frames = all.filter(function (f) { return !f.error; });
      var failed = all.filter(function (f) { return f.error; });
      // Nur gesperrte Links vergessen, nicht bei Funkloch
      var keep = all.filter(function (f) { return !f.error || f.error.status !== 401 && f.error.status !== 403; })
        .map(function (f) { return f.token; });
      localStorage.tokens = JSON.stringify(keep);
      if (!frames.length) { $("intro").textContent = failed[0].error.message; return; }
      // In der Adresse behalten, damit das Symbol auf dem Home-Bildschirm funktioniert
      history.replaceState(null, "", "#t=" + keep.join(","));
      $("intro").textContent = "Deine Fotos erscheinen nach wenigen Minuten auf dem Bilderrahmen.";
      $("app").hidden = false;
      frames.sort(function (a, b) { return a.id < b.id ? -1 : 1; });
      if (frames.length === 1) choose(frames[0]); else draw();
    });
  }

  function choose(f) { current = f; draw(); loadMine(); }

  function draw() {
    $("frames").replaceChildren.apply($("frames"), frames.map(function (f) {
      var b = el("button", { type: "button", textContent: f.name, disabled: busy, onclick: function () { choose(f); } });
      b.setAttribute("aria-pressed", String(f === current));
      return b;
    }));
    var open = queue.filter(function (q) { return !q.sent; }).length;
    $("send").disabled = busy || !open || !current;
    $("send").textContent = !open ? "Fotos auswählen" : !current ? "Bitte oben auswählen, für wen"
      : (open === 1 ? "1 Foto" : open + " Fotos") + " an " + current.name + " senden";
    $("files").disabled = busy;
  }

  $("files").onchange = function () {
    queue.filter(function (q) { return q.sent; }).forEach(drop);
    Array.prototype.forEach.call($("files").files, function (file) {
      var q = { id: newId(), file: file, url: URL.createObjectURL(file) };
      q.node = el("div", { className: "tile" }, [
        el("img", { src: q.url, alt: file.name }),
        el("button", { type: "button", textContent: "Entfernen", onclick: function () { if (!busy) { drop(q); draw(); } } })
      ]);
      queue.push(q); $("chosen").append(q.node);
    });
    $("files").value = ""; say(""); draw();
  };
  function drop(q) { URL.revokeObjectURL(q.url); q.node.remove(); queue = queue.filter(function (x) { return x !== q; }); }

  function shrink(img, max, quality) {
    var s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
    var g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return new Promise(function (ok, bad) {
      c.toBlob(function (b) { c.width = c.height = 0; b ? ok(b) : bad(new Error("Das Foto konnte nicht verkleinert werden.")); }, "image/jpeg", quality);
    });
  }
  // Das Neuzeichnen entfernt nebenbei Aufnahmeort und andere Metadaten.
  function prepare(q) {
    return new Promise(function (ok, bad) {
      var img = new Image();
      img.onload = function () { ok(img); };
      img.onerror = function () { bad(new Error("„" + q.file.name + "“ kann dieses Gerät nicht lesen.")); };
      img.src = q.url;
    }).then(function (img) { return Promise.all([shrink(img, 2048, 0.8), shrink(img, 320, 0.7)]); });
  }

  $("send").onclick = function () {
    var name = $("name").value.trim(), caption = $("caption").value.trim(), target = current;
    if (!name) { say("Bitte gib deinen Namen ein.", "bad"); $("name").focus(); return; }
    localStorage.name = name;
    var todo = queue.filter(function (q) { return !q.sent; }), done = 0, error = null;
    busy = true; draw();
    todo.reduce(function (p, q) {
      return p.then(function () {
        say("Sende Foto " + (done + 1) + " von " + todo.length + " …");
        return prepare(q).then(function (b) {
          var f = new FormData();
          f.append("id", q.id); f.append("device", device); f.append("name", name); f.append("caption", caption);
          f.append("photo", b[0], "foto.jpg"); f.append("thumb", b[1], "klein.jpg");
          return api(target.token, f);
        }).then(function () {
          q.sent = true; done++; q.node.className = "tile sent"; q.node.lastChild.remove();
          q.node.append(el("small", { textContent: "Gesendet" }));
        }, function (e) { error = e; });
      });
    }, Promise.resolve()).then(function () {
      busy = false; draw(); loadMine();
      if (error) say(done + " von " + todo.length + " gesendet. " + error.message + " Tippe nochmal auf Senden.", "bad");
      else { $("caption").value = ""; say((done === 1 ? "1 Foto ist" : done + " Fotos sind") + " unterwegs zu " + target.name + ".", "ok"); }
    });
  };

  function loadMine() {
    var f = current;
    api(f.token, { action: "mine", device: device }).then(function (rows) {
      if (f !== current) return;
      $("mineBox").hidden = !rows.length;
      $("mine").replaceChildren.apply($("mine"), rows.map(function (r) {
        return el("div", { className: "tile" }, [
          el("img", { src: SUPABASE_URL + r.thumb, alt: r.caption || "Gesendetes Foto", loading: "lazy" }),
          el("small", { textContent: day(r.created_at) }),
          el("button", { type: "button", textContent: "Löschen", onclick: function () {
            if (!confirm("Dieses Foto vom Rahmen „" + f.name + "“ löschen?")) return;
            api(f.token, { action: "delete", id: r.id, device: device }).then(loadMine, function (e) { say(e.message, "bad"); });
          } })
        ]);
      }));
    }, function () {});
  }
  window.onbeforeunload = function () { if (busy) return ""; };
  window.onhashchange = function () { location.reload(); };
  start();
})();

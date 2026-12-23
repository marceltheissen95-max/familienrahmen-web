// Bewusst ohne neueste Sprachfunktionen, damit auch aeltere iPads klarkommen.
function api(token, body) {
  var form = body instanceof FormData;
  var headers = { "x-token": token };
  if (!form) headers["content-type"] = "application/json";
  return fetch(SUPABASE_URL + "/functions/v1/api", {
    method: "POST", headers: headers, body: form ? body : JSON.stringify(body)
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (data) {
      if (r.ok) return data;
      var e = new Error(data.error || "Der Server antwortet gerade nicht.");
      e.status = r.status;
      throw e;
    });
  }, function () { throw new Error("Keine Internetverbindung."); });
}

function el(tag, props, children) {
  var n = document.createElement(tag);
  Object.keys(props || {}).forEach(function (k) { n[k] = props[k]; });
  (children || []).forEach(function (c) { n.append(c); });
  return n;
}

// Schluessel stehen hinter dem #, werden also nie an den Webserver geschickt.
function hashTokens() {
  var m = /[#&]t=([0-9a-f,]+)/.exec(location.hash);
  return m ? m[1].split(",").filter(Boolean) : [];
}

function newId() {
  var b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join("");
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-");
}

function day(iso) { return new Date(iso).toLocaleDateString("de-DE", { day: "numeric", month: "short", year: "numeric" }); }

/* Sips: offline service worker.

   App files are NETWORK-FIRST WITH A TIMEOUT. Open the app with signal and you
   get the newest deploy on that launch, not the one after. With no signal the
   fetch fails fast; with a weak gym-basement signal it gives up after
   NET_TIMEOUT_MS. Either way the cached copy renders.

   Google Fonts are CACHE-FIRST: they never change, and without them the app
   loads offline but in fallback faces.

   Bump CACHE on a deploy that removes or renames files, so the old entries are
   dropped on activate. Plain content edits do not need a bump. */

var CACHE = "sips-v7";
var INBOX = "sips-inbox"; /* tapped alerts, waiting for the app to log them */
var NET_TIMEOUT_MS = 2500;

var CORE = [
  "./",
  "./index.html",
  "./worker/src/core.js",
  "./cactus.js",
  "./manifest.webmanifest",
  "./icon-180.png",
  "./icon-192.png",
  "./icon-512.png"
];

var FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE)
      /* One by one, not addAll: addAll is atomic, so a single missing icon
         would leave the app with no offline copy at all. */
      .then(function (c) {
        return Promise.all(CORE.map(function (u) {
          return c.add(new Request(u, { cache: "reload" })).catch(function () {});
        }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE && k !== INBOX) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function withTimeout(promise, ms) {
  return new Promise(function (resolve, reject) {
    var t = setTimeout(function () { reject(new Error("timeout")); }, ms);
    promise.then(function (v) { clearTimeout(t); resolve(v); },
                 function (err) { clearTimeout(t); reject(err); });
  });
}

function networkFirst(req) {
  var net = fetch(req, { cache: "no-cache" }).then(function (res) {
    if (res && res.status === 200) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); });
    }
    return res;
  });
  return withTimeout(net, NET_TIMEOUT_MS).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      if (req.mode === "navigate") return caches.match("./index.html");
      /* Nothing cached yet — let a slow network finish rather than fail. */
      return net;
    });
  });
}

function cacheFirst(req) {
  return caches.match(req).then(function (hit) {
    return hit || fetch(req).then(function (res) {
      if (res && (res.status === 200 || res.type === "opaque")) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    });
  });
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }

  if (FONT_HOSTS.indexOf(url.hostname) !== -1) { e.respondWith(cacheFirst(req)); return; }
  if (url.origin === self.location.origin) { e.respondWith(networkFirst(req)); return; }
});

/* One Sips alert on the lock screen at a time: clear the old one, show the new one, tell the server it landed.
   iPhone drops the subscription if a push shows nothing, so nothing here may stop the new one from showing. */
self.addEventListener("push", function (e) {
  var d = {}, reg = self.registration, shown = false;
  try { d = e.data.json(); } catch (err) {}
  /* The scroll toll and the bottle question are extras: they leave an unanswered "Take 6 sips" where it is. */
  var extra = d.tag === "toll" || d.tag === "leave";
  /* A slow phone may answer after the new one is up. Then leave everything alone, or the new one would be cleared too. */
  var old = Promise.resolve().then(function () { return reg.getNotifications(); }).then(function (l) { if (!shown) l.forEach(function (n) { if (!extra || n.tag === d.tag) n.close(); }); }).catch(function () {});
  e.waitUntil(Promise.race([old, new Promise(function (r) { setTimeout(r, 500); })]).then(function () {
    shown = true;
    return reg.showNotification(d.title || "Time for water", { body: d.body || "", tag: d.tag || "sips", renotify: true, data: d.log || null, icon: "icon-192.png", badge: "icon-192.png" });
  }).then(function () {
    return Promise.all([
      d.seen ? fetch(d.seen, { method: "POST", mode: "no-cors", keepalive: true }).catch(function () {}) : null,
      "missed" in d && self.navigator.setAppBadge ? self.navigator.setAppBadge(d.missed).catch(function () {}) : null
    ]);
  }));
});
self.addEventListener("notificationclick", function (e) {
  var log = e.notification.data, all = function () { return self.clients.matchAll({ type: "window", includeUncontrolled: true }); };
  e.notification.close();
  /* Tapping means "I drank it". Leave a note for the app and open it. Both at once: iPhone only lets a tap open the app right away. */
  var kept = !log || !log.key ? null : caches.open(INBOX).then(function (c) {
    return c.put("./tap-" + log.key, new Response(JSON.stringify({ key: log.key, n: log.n, s: log.s, at: log.at, t: Date.now() })));
  }).then(all).then(function (l) { l.forEach(function (w) { w.postMessage("tap"); }); }).catch(function () {});
  e.waitUntil(Promise.all([kept, all().then(function (l) {
    return l.length ? l[0].focus() : self.clients.openWindow("./");
  })]));
});

/* The lane rope: one float per sip, laid out as an S, seen from above.
   Drunk floats sit on the water. The rest are still under it.
   Used by the home screen, the first-run screen and the app icon. */
(function (root) {
  "use strict";
  /* an S from one wall of the pool to the other, w x h, for floats b wide */
  function shape(w, h, b) {
    var m = b / 2 + 14, y1 = b / 2 + 4, y3 = h - b, r = Math.min((y3 - y1) / 4, w / 2 - m), y2 = (y1 + y3) / 2, ry = (y3 - y1) / 4,
      l = m + r, e = w - m - r, x0 = w, arc = Math.PI * (r + ry) / 2, a = x0 - l, mid = e - l, len = a + arc + mid + arc + e;
    function at(s) {
      var u;
      if (s < a) return [x0 - s, y1, Math.PI];
      s -= a; if (s < arc) { u = s / arc * Math.PI; return [l - r * Math.sin(u), y1 + ry - ry * Math.cos(u), Math.atan2(ry * Math.sin(u), -r * Math.cos(u))]; }
      s -= arc; if (s < mid) return [l + s, y2, 0];
      s -= mid; if (s < arc) { u = s / arc * Math.PI; return [e + r * Math.sin(u), y2 + ry - ry * Math.cos(u), Math.atan2(ry * Math.sin(u), r * Math.cos(u))]; }
      return [e - (s - arc), y3, Math.PI];
    }
    return { len: len, at: at, bay: y2 - y1, left: l - r, y: [y1, y2, y3] };
  }
  function pill(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

  /* o: n floats, kind(i) -> plain|gym|study|now|missed|"" , b width, col colours,
     from/p: floats from this index on are surfacing, p goes 0 to 1 */
  function draw(cv, w, h, o) {
    var d = o.dpr || Math.min(3, root.devicePixelRatio || 1), c = cv.getContext("2d"), S = shape(w, h, o.b), n = o.n, b0 = o.b, pitch = S.len / n, L = Math.max(1.6, Math.min(pitch * (o.fill || .84), b0 * 1.5)), i, k;
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h);
    var p = o.p === undefined ? 1 : o.p, front = (o.from || 0) * pitch;
    function pos(s) {
      var q = S.at(s), off = 1.5 * Math.sin(s / 41 + .6);
      if (p < 1) { var g = s - front, reach = 30 + p * 330; off += 7 * (1 - p) * (1 - p) * Math.exp(-Math.pow((Math.abs(g) - reach * .6) / 90, 2)) * Math.sin(Math.abs(g) / 17 - p * 16); }
      return [q[0] - Math.sin(q[2]) * off, q[1] + Math.cos(q[2]) * off, q[2]];
    }
    var P = []; for (i = 0; i < n; i++) P.push(pos((i + .5) * pitch));
    function up(k) { return k === "plain" || k === "gym" || k === "study"; }
    function rise(i) { return p < 1 && i >= (o.from || 0) ? Math.max(0, Math.min(1, p * 2.6 - (i - o.from) * .07)) : 1; }
    /* shadow on the pool floor: three soft strokes, cheaper than a blur */
    c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = o.col.shadow;
    [1.02, .8, .55].forEach(function (f) {
      c.lineWidth = o.b * f; c.beginPath();
      for (var j = 0; j < n; j++) {
        if (!up(o.kind(j)) || rise(j) < .5) continue;
        for (var a = -L / 2, first = !j || a > -pitch / 2 + 6 || !up(o.kind(j - 1)); a <= L / 2; a += 4) {
          var q = pos((j + .5) * pitch + a); c[first ? "moveTo" : "lineTo"](q[0] + o.b * .3, q[1] + o.b * .46); first = false;
        }
      }
      c.stroke();
    });
    c.strokeStyle = o.col.cable; c.lineWidth = 2; c.beginPath();
    for (i = 0; i <= S.len; i += 5) { k = pos(i); c[i ? "lineTo" : "moveTo"](k[0], k[1]); } c.stroke();
    for (i = 0; i < n; i++) {
      k = o.kind(i); var q = P[i], b = o.b, lit = Math.cos(q[2]) * .85 - Math.sin(q[2]) * .5 > 0 ? 1 : -1; /* light comes from the upper left */
      c.save(); c.translate(q[0], q[1]); c.rotate(q[2]); c.scale(1, lit);
      if (up(k)) {
        var z = rise(i), g = c.createLinearGradient(0, -b / 2, 0, b / 2), m = o.col[k];
        if (z < 1) { c.globalAlpha = .2 + .8 * z; c.scale(.7 + .3 * z, .7 + .3 * z); }
        g.addColorStop(0, m[0]); g.addColorStop(.3, m[0]); g.addColorStop(.62, m[1]); g.addColorStop(1, m[2]);
        c.fillStyle = g; pill(c, -L / 2, -b / 2, L, b, Math.min(L / 2, b * .16)); c.fill();
      } else if (k) { /* asked for, not drunk: hollow. Missed ones are also shorter. */
        var hb = k === "missed" ? b * .56 : b * .92, lw = Math.min(2.4, L * .28);
        c.strokeStyle = o.col[k]; c.lineWidth = lw; pill(c, -L / 2 + lw / 2, -hb / 2, L - lw, hb, Math.min(L / 2, b * .14)); c.stroke();
      } else { c.fillStyle = o.col.under; pill(c, -L / 2, -b * .43, L, b * .86, Math.min(L / 2, b * .16)); c.fill(); }
      c.restore();
    }
    return S;
  }
  root.Rope = { draw: draw, shape: shape };
})(this);

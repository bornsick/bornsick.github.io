/* The cactus. It droops as you fall behind, flexes at the gym, reads while you study, blooms when the day is done and sleeps at night.
   Every pose is the same set of numbers (body curve, two arms, two colours), so it can move from any pose to any other.
   Used by the home screen, the first-run screen and the app icon. */
(function (root) {
  "use strict";
  var GREEN = [47, 164, 92, 31, 127, 67], DRY = [166, 178, 92, 131, 146, 64];
  /* body: a curve from the soil, as x,y of its two handles and its tip. l and r: shoulder, elbow, wrist, hand. */
  var POSE = {
    ok:    { b: [195, 262, 195, 195, 195, 128], l: [190, 250, 106, 250, 104, 206, 102, 176], r: [200, 264, 284, 264, 286, 222, 288, 194], c: GREEN },
    dry:   { b: [195, 270, 184, 215, 216, 170], l: [186, 268, 103, 268, 99, 292, 96, 316], r: [200, 262, 287, 262, 291, 286, 294, 310], c: DRY },
    gym:   { b: [195, 262, 195, 195, 195, 128], l: [190, 240, 84, 240, 84, 146, 122, 146], r: [200, 240, 306, 240, 306, 146, 268, 146], c: GREEN },
    study: { b: [195, 262, 195, 195, 195, 128], l: [190, 262, 108, 262, 112, 286, 134, 306], r: [200, 262, 282, 262, 278, 286, 256, 306], c: GREEN },
    done:  { b: [195, 262, 195, 195, 195, 128], l: [190, 236, 102, 236, 95, 187, 88, 138], r: [200, 252, 288, 252, 295, 203, 302, 154], c: GREEN },
    sleep: { b: [195, 264, 194, 205, 201, 142], l: [190, 262, 104, 262, 99, 286, 97, 306], r: [200, 266, 286, 266, 291, 290, 293, 310], c: GREEN }
  };
  var INK = "#16301F", still = root.matchMedia ? root.matchMedia("(prefers-reduced-motion: reduce)") : { matches: true };
  /* arms are stored as joint angles, outward = 0, so they swing round the elbow like arms and never fold through themselves */
  function bend(p, d) {
    var x = (p[4] - p[2]) * d, y = p[5] - p[3], X = (p[6] - p[4]) * d, Y = p[7] - p[5], a = Math.atan2(y, x), b = Math.atan2(Y, X);
    if (b - a > Math.PI) b -= 2 * Math.PI; if (a - b > Math.PI) b += 2 * Math.PI;
    return [p[0], p[1], p[2], p[3], Math.hypot(x, y), a, Math.hypot(X, Y), b];
  }
  function arm(q, d) {
    var x = q[2] + d * q[4] * Math.cos(q[5]), y = q[3] + q[4] * Math.sin(q[5]);
    return limb([q[0], q[1], q[2], q[3], x, y, x + d * q[6] * Math.cos(q[7]), y + q[6] * Math.sin(q[7])]);
  }
  function flat(p) { return p.b.concat(bend(p.l, -1), bend(p.r, 1), p.c); }
  function mix(a, b, t) { return a.map(function (x, i) { return x + (b[i] - x) * t; }); }
  function f(n) { return Math.round(n * 10) / 10; }
  function rgb(a) { return "rgb(" + a.map(Math.round).join() + ")"; }
  /* a limb: straight between joints, round at them */
  function limb(p) {
    var s = "M" + f(p[0]) + " " + f(p[1]), i;
    for (i = 1; i < 3; i++) {
      var x = p[2 * i], y = p[2 * i + 1], ax = p[2 * i - 2] - x, ay = p[2 * i - 1] - y, bx = p[2 * i + 2] - x, by = p[2 * i + 3] - y, A = Math.hypot(ax, ay), B = Math.hypot(bx, by), r = Math.min(28, A / 2, B / 2);
      s += "L" + f(x + ax / A * r) + " " + f(y + ay / A * r) + "Q" + f(x) + " " + f(y) + " " + f(x + bx / B * r) + " " + f(y + by / B * r);
    }
    return s + "L" + f(p[6]) + " " + f(p[7]);
  }
  /* the point t of the way up the body, o to the side of the middle, and which way is up there */
  function on(b, t, o) {
    var u = 1 - t, x = u * u * u * 195 + 3 * u * u * t * b[0] + 3 * u * t * t * b[2] + t * t * t * b[4], y = u * u * u * 330 + 3 * u * u * t * b[1] + 3 * u * t * t * b[3] + t * t * t * b[5],
      dx = 3 * u * u * (b[0] - 195) + 6 * u * t * (b[2] - b[0]) + 3 * t * t * (b[4] - b[2]), dy = 3 * u * u * (b[1] - 330) + 6 * u * t * (b[3] - b[1]) + 3 * t * t * (b[5] - b[3]), L = Math.hypot(dx, dy);
    return [x - dy / L * o, y + dx / L * o, Math.atan2(dx, -dy) * 180 / Math.PI];
  }
  function line(d, w, c) { return '<path d="' + d + '" fill="none" stroke="' + (c || INK) + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/>'; }
  function eye(x, y, r) { return '<circle class="eye" cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + INK + '"/>'; }
  /* faces are drawn around 0,0 and ride on the body */
  var FACE = {
    ok: eye(-18, 0, 6.5) + eye(18, 0, 6.5) + line("M-10 17q10 10 20 0", 5),
    dry: line("M-26-12q8-7 15-2M11-14q8-4 14 3", 5) + eye(-18, 0, 5.5) + eye(18, 0, 5.5) + line("M-10 26q10-11 20 0", 5),
    gym: '<path d="M-52-40Q0-54 52-40" stroke="#fff" stroke-width="17" fill="none"/><path d="M-52-40Q0-54 52-40" stroke="#F0492B" stroke-width="5" fill="none"/>' + line("M-29-18l18 7M29-18l-18 7", 6) + eye(-18, 2, 6.5) + eye(18, 2, 6.5) + '<rect x="-15" y="20" width="30" height="13" rx="4" fill="#fff" stroke="' + INK + '" stroke-width="4.5"/>',
    study: '<g fill="#fff" stroke="' + INK + '" stroke-width="5"><circle cx="-20" r="17"/><circle cx="20" r="17"/></g>' + line("M-4-2q4-3 8 0", 5) + eye(-19, 5, 6) + eye(19, 5, 6) + line("M-8 33h16", 5),
    done: line("M-28 0q9-12 18 0M10 0q9-12 18 0", 5.5) + '<path d="M-17 16q17 24 34 0z" fill="' + INK + '" stroke="' + INK + '" stroke-width="4" stroke-linejoin="round"/><g transform="translate(0 -90)">' + [0, 72, 144, 216, 288].map(function (a) { return '<ellipse cy="-17" rx="12" ry="17" fill="#FF5F93" transform="rotate(' + a + ')"/>'; }).join("") + '<circle r="10" fill="#FFD23F"/></g>',
    sleep: line("M-27 0q9 8 18 0M9 0q9 8 18 0", 5) + '<ellipse cy="23" rx="6" ry="7" fill="' + INK + '"/><g opacity=".85">' + line("M66-46h15l-15 18h15", 5, "#fff") + line("M94-84h20l-20 24h20", 6, "#fff") + "</g>"
  };
  var SPINES = [[.13, -22], [.17, 22], [.34, -24], [.38, 24]], ALT = { ok: "The cactus is doing fine", dry: "The cactus is drooping", gym: "The cactus is flexing", study: "The cactus is reading", done: "The cactus is in bloom", sleep: "The cactus is asleep" };

  /* What each goal day adds. Ordinary days grow a flower: 8 places, then the next colour. Nothing is ever taken away. */
  var GIFT = { 3: "arm", 7: "pot", 14: "baby", 21: "pot", 30: "arm", 45: "pot", 60: "baby", 100: "pot" },
    POTS = ["a painted pot", "a blue pot", "a china pot", "a gold pot"], PETAL = [["pink", "#FF5F93", "#FFD23F"], ["yellow", "#FFC933", "#E4582F"], ["white", "#FFFFFF", "#FFC933"], ["purple", "#A06BF0", "#FFD23F"]];
  function grown(n) { var r = { arm: 0, pot: 0, baby: 0, flower: 0 }, i; for (i = 1; i <= n; i++) r[GIFT[i] || "flower"]++; return r; }
  function thing(n) {
    var w = GIFT[n], g = grown(n);
    return w === "arm" ? (g.arm > 1 ? "another little arm" : "a little arm") : w === "pot" ? POTS[g.pot - 1] : w === "baby" ? (g.baby > 1 ? "another baby cactus" : "a baby cactus") : "a " + PETAL[Math.floor((g.flower - 1) / 8) % 4][0] + " flower";
  }
  function news(n) { var w = GIFT[n]; return (w === "pot" ? "got " : w === "baby" ? "has " : "grew ") + thing(n); }
  function plan(n) {
    var i = n + 1, s = (n ? n + (n === 1 ? " goal day" : " goal days") + " so far. The next one brings " : "Every day you reach your goal, it grows. The first one brings ") + thing(i) + ".";
    if (!GIFT[i]) { while (i <= 100 && !GIFT[i]) i++; if (GIFT[i]) s += " Goal day " + i + " brings " + thing(i) + "."; }
    return s + " A missed day never takes anything away.";
  }
  function flower(c) { return [0, 72, 144, 216, 288].map(function (a) { return '<ellipse cy="-7.5" rx="5.6" ry="7.5" fill="' + c[1] + '" transform="rotate(' + a + ')"/>'; }).join("") + '<circle r="4.6" fill="' + c[2] + '"/>'; }
  function pot(i) {
    var c = [["#E4582F", "#B93F1B", "#F4744C"], ["#E4582F", "#B93F1B", "#F4744C"], ["#3566D6", "#234BA8", "#5685F2"], ["#FFFFFF", "#D5DDEE", "#FFFFFF"], ["#F0AE1C", "#C4860B", "#FFD04A"]][i], x, d = "";
    if (i === 1) { for (x = 0; x < 11; x++) d += (x ? "L" : "M") + (137 + x * 11.6) + " " + (x % 2 ? 367 : 381); d = line(d, 5, "#fff") + [130, 156, 182, 208, 234, 260].map(function (x) { return '<circle cx="' + x + '" cy="329" r="4" fill="#fff"/>'; }).join(""); }
    if (i === 2) d = [[143, 366], [169, 366], [195, 366], [221, 366], [247, 366], [156, 384], [182, 384], [208, 384], [234, 384]].map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4.5" fill="#fff"/>'; }).join("");
    if (i === 3) d = line("M120 329H270", 5, "#2F5BD0") + line("M137 374q7-11 14.5 0t14.5 0t14.5 0t14.5 0t14.5 0t14.5 0t14.5 0t14.5 0", 5, "#2F5BD0") + line("M144 390H246", 4, "#2F5BD0");
    if (i === 4) d = '<path d="M195 356l5 10.400 11.400 1.500-8.300 7.900 2 11.300-10.100-5.400-10.100 5.400 2-11.300-8.300-7.900 11.400-1.500z" fill="#fff"/>';
    return '<path d="M124 338H266L251 396Q249 404 241 404H149Q141 404 139 396Z" fill="' + c[0] + '"/><path d="M124 338H266L262 353H128Z" fill="' + c[1] + '"/><rect x="110" y="314" width="170" height="30" rx="9" fill="' + c[2] + '"/>' + d;
  }
  function baby(x, top) {
    return '<g transform="translate(' + x + ' 0)">' + line("M0 386V366", 27, "#1F7F43") + line("M-2 386V366", 22, "#2FA45C") + eye(-6, 368, 2.6) + eye(5, 368, 2.6) + line("M-4 374q3.500 3.500 7 0", 2.4) + '<path d="M-17 384H17L13 404H-13Z" fill="#E4582F"/><rect x="-20" y="380" width="40" height="8" rx="3" fill="#F4744C"/>' + (top ? '<g transform="translate(0 353) scale(.8)">' + flower(PETAL[0]) + "</g>" : "") + "</g>";
  }

  function make(box) {
    box.innerHTML = '<svg viewBox="45 34 300 386" preserveAspectRatio="xMidYMax meet" role="img" style="overflow:visible"><ellipse cx="195" cy="404" rx="128" ry="14" fill="#000" opacity=".13"/><g class="pals"></g>' +
      '<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path class="twigL" stroke-width="24"/><path class="twigR" stroke-width="24"/><path class="armL" stroke-width="46"/><path class="armR" stroke-width="46"/><g class="flex"><ellipse cx="128" cy="224" rx="27" ry="21" fill="#2FA45C"/><ellipse cx="262" cy="224" rx="27" ry="21" fill="#1F7F43"/><path stroke-width="5" stroke="#17693A" d="M114 213q14-9 28 0M248 213q14-9 28 0"/></g><path class="back" stroke-width="104"/><path class="front" stroke-width="90" transform="translate(-7)"/><path class="ribs" stroke-width="5"/><path class="spines" stroke-width="3.4" stroke="#fff" opacity=".85"/></g>' +
      '<g class="bloom"></g><g class="face"></g><g class="pot">' + pot(0) + '</g>' +
      '<g class="book"><path d="M195 300L138 284V340L195 356L252 340V284Z" fill="#FF7A4D"/><path d="M195 294L146 280V328L195 343L244 328V280Z" fill="#fff"/>' + line("M195 294V343", 4, "#D8DCE6") + line("M157 297l26 7M157 311l26 7M233 297l-26 7M233 311l-26 7", 4, "#9AA3B8") + '</g><g class="rain"></g></svg>';
    var svg = box.firstChild, E = {}, cur = null, to, name = "", raf = 0, kick = 0, had = -1, G = grown(0);
    ["pals", "twigL", "twigR", "armL", "armR", "flex", "back", "front", "ribs", "spines", "bloom", "face", "pot", "book", "rain"].forEach(function (c) { E[c] = svg.querySelector("." + c); });
    function put(c, d, col) { E[c].setAttribute("d", d); if (col) E[c].setAttribute("stroke", col); }
    /* a side shoot, always on the outside of the forearm whichever way that points, and the flower on the hand */
    function twig(q, d) { var u = [d * Math.cos(q[5]), Math.sin(q[5])], w = -u[1], n = [-d * u[1] * w, d * u[0] * w], x = q[2] + u[0] * q[4] * .45, y = q[3] + u[1] * q[4] * .45; return "M" + f(x) + " " + f(y) + "Q" + f(x + n[0] * 38) + " " + f(y + n[1] * 38) + " " + f(x + n[0] * 38 + u[0] * 26) + " " + f(y + n[1] * 38 + u[1] * 26); }
    function hand(q, d) { var L = q[6] + 15; return [q[2] + d * (q[4] * Math.cos(q[5]) + L * Math.cos(q[7])), q[3] + q[4] * Math.sin(q[5]) + L * Math.sin(q[7]), d * (q[7] * 180 / Math.PI + 90)]; }
    function elbow(q, d) { return [q[2] + d * 14, q[3] + 10, 0]; }
    function paint(v) {
      var b = v.slice(0, 6), front = rgb(v.slice(22, 25)), back = rgb(v.slice(25, 28)); b[5] -= kick; b[3] -= kick / 2;
      var body = "M195 330C" + b.map(f).join(" "), i, d, q;
      var l = v.slice(6, 14), r = v.slice(14, 22);
      put("armL", arm(l, -1), front); put("armR", arm(r, 1), back);
      put("twigR", G.arm > 0 ? twig(r, 1) : "", back); put("twigL", G.arm > 1 ? twig(l, -1) : "", front);
      put("back", body, back); put("front", body, front);
      for (d = "", i = 0; i <= 8; i++) { q = on(b, .06 + i * .055, -20); d += (i ? "L" : "M") + f(q[0]) + " " + f(q[1]); }
      for (i = 0; i <= 8; i++) { q = on(b, .06 + i * .055, 11); d += (i ? "L" : "M") + f(q[0]) + " " + f(q[1]); }
      put("ribs", d, back);
      put("spines", SPINES.map(function (s) { var q = on(b, s[0], s[1]); return "M" + f(q[0] - 6) + " " + f(q[1] - 4) + "l6 6 6-6"; }).join(""));
      [hand(l, -1), hand(r, 1), on(b, .52, -36), on(b, .42, 38), on(b, .23, 16), elbow(l, -1), elbow(r, 1), on(b, .33, -36)].forEach(function (q, i) { if (E.bloom.children[i]) E.bloom.children[i].setAttribute("transform", "translate(" + f(q[0]) + " " + f(q[1]) + ") rotate(" + f(q[2]) + ")"); });
      q = on(b, .82, 0); E.face.setAttribute("transform", "translate(" + f(q[0]) + " " + f(q[1]) + ") rotate(" + f(q[2] * .45) + ")"); cur = v;
    }
    function go(ms, bump) {
      var a = cur, t0 = 0; cancelAnimationFrame(raf);
      if (!a || still.matches || document.hidden) { kick = 0; paint(to); return; }
      raf = requestAnimationFrame(function step(t) {
        t0 = t0 || t; var p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3); kick = bump ? Math.sin(Math.PI * p) * bump : 0;
        paint(mix(a, to, e)); if (p < 1) raf = requestAnimationFrame(step);
      });
    }
    return {
      /* how: a name from POSE. droop: how far gone, only for dry. 1 is the pose as drawn, more leans and yellows further */
      set: function (how, droop) {
        var v = flat(POSE[how]); if (how === "dry") v = mix(flat(POSE.ok), v, droop).map(function (x, i) { return i > 5 && i < 22 ? v[i] : x; });
        if (to && v.join() === to.join() && how === name) return;
        to = v;
        if (how !== name) { name = how; E.face.innerHTML = FACE[how]; E.book.style.display = how === "study" ? "" : "none"; E.flex.style.opacity = how === "gym" ? 1 : 0; svg.setAttribute("aria-label", ALT[how]); }
        go(550);
      },
      /* n: goal days so far */
      grow: function (n) {
        if (n === had) return;
        var F, h = "", i, was = G, fresh = had >= 0 && n > had; G = grown(n); had = n; F = G.flower;
        for (i = 0; i < Math.min(8, F); i++) h += '<g><g' + (fresh && i === (F - 1) % 8 && F > was.flower ? ' class="pop"' : "") + ">" + flower(PETAL[Math.floor((F - 1 - i) / 8) % 4]) + "</g></g>";
        E.bloom.innerHTML = h; E.pot.innerHTML = pot(G.pot); E.pals.innerHTML = (G.baby > 0 ? baby(73, 0) : "") + (G.baby > 1 ? baby(317, 1) : ""); if (cur) paint(cur);
      },
      /* water lands, the cactus perks up */
      drink: function (n) {
        if (still.matches || document.hidden || !E.rain.animate) return;
        for (var i = 0, m = Math.min(7, 2 + Math.ceil(n / 3)); i < m; i++) (function (i) {
          var x = 138 + (i * 67 + 31) % 116, d = document.createElementNS("http://www.w3.org/2000/svg", "path");
          d.setAttribute("d", "M" + x + " 40c9 13 13 19 13 26a13 13 0 0 1-26 0c0-7 4-13 13-26z"); d.setAttribute("fill", "#3C9DF2"); d.style.opacity = 0; E.rain.appendChild(d);
          d.animate([{ transform: "translateY(-30px)", opacity: 1 }, { transform: "translateY(225px)", opacity: 1, offset: .92 }, { transform: "translateY(240px)", opacity: 0 }], { duration: 480, delay: i * 65, easing: "cubic-bezier(.5,0,.9,.6)" }).onfinish = function () { d.remove(); };
        })(i);
        setTimeout(function () { go(420, 12); }, 330);
      }
    };
  }
  root.Cactus = { make: make, thing: thing, news: news, plan: plan };
})(this);

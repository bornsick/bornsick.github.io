/* Sips: pacing and alert planning. Pure: no DOM, no storage, no network.
   The app, the alert server and tests.js all run this same file.

   The day is cut into slots. Each slot asks for a share of the goal.
   due    = every share asked for so far, including the current slot
   missed = what earlier slots asked for that you have not drunk
   ask    = what to drink now, capped so catching up never means chugging */
(function (root) {
  "use strict";
  var MIN = 60000;
  var WIND_DOWN = 60;      /* no alerts in the last hour before bed */
  var FIRST = 10;          /* first slot, minutes after waking */
  var CAP_ML_HOUR = 700;   /* never ask for more than this per hour */
  var DAY_ROLL = 4;        /* sips before 04:00 belong to the day before */

  function mins(hm) { var p = String(hm).split(":"); return (+p[0]) * 60 + (+p[1] || 0); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  /* The phone uses its own clock. The server runs in UTC, so it sets the phone's offset. */
  var off = null;
  function zone(m) { off = m; }
  function local(ms) { return new Date(ms + (off === null ? -new Date(ms).getTimezoneOffset() : off) * MIN); }
  function day(d) { return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); }
  function hm(ms) { var d = local(ms); return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()); }
  function key(ms) { return day(new Date(local(ms).getTime() - DAY_ROLL * 60 * MIN)); }
  function addDays(k, n) { var p = k.split("-"); return day(new Date(Date.UTC(+p[0], p[1] - 1, +p[2] + n))); }
  function at(k, m) {
    var p = k.split("-");
    return off === null ? new Date(+p[0], p[1] - 1, +p[2], 0, m).getTime() : Date.UTC(+p[0], p[1] - 1, +p[2], 0, m) - off * MIN;
  }

  function goalSips(cfg) { return Math.max(1, Math.round(cfg.goal * 1000 / cfg.sip)); }

  function slots(cfg, k) {
    var w = mins(cfg.wake), s = mins(cfg.sleep);
    if (s <= w) s += 1440;
    var out = [], last = s - WIND_DOWN, m;
    for (m = w + FIRST; m <= last; m += cfg.every) out.push({ t: at(k, m) });
    if (!out.length) out.push({ t: at(k, w + FIRST) });
    var g = goalSips(cfg), all = out.length, n;
    /* Setup day: start from the slot you are in, with that much less to drink. */
    if (cfg.from && key(cfg.from) === k) {
      while (out.length > 1 && out[1].t <= cfg.from) out.shift();
      g = Math.max(1, Math.round(g * out.length / all));
    }
    n = out.length;
    out.forEach(function (o, i) {
      o.due = Math.round(g * (i + 1) / n);
      o.share = o.due - Math.round(g * i / n);
    });
    return out;
  }

  function capFor(cfg, share) {
    var hard = Math.max(1, Math.floor(CAP_ML_HOUR * Math.min(cfg.every, 60) / 60 / cfg.sip));
    return Math.min(hard, Math.max(2, share * 2));
  }

  function askAt(cfg, list, i, done) {
    if (i < 0) return { due: 0, missed: 0, ask: 0, share: 0 };
    var prev = i ? list[i - 1].due : 0;
    return {
      due: list[i].due, share: list[i].share,
      missed: Math.max(0, prev - done),
      ask: Math.min(capFor(cfg, list[i].share), Math.max(0, list[i].due - done))
    };
  }

  function status(cfg, k, done, now) {
    var list = slots(cfg, k), i = -1;
    list.forEach(function (o, j) { if (o.t <= now) i = j; });
    var r = askAt(cfg, list, i, done);
    r.goal = list[list.length - 1].due; r.next = list[i + 1] || null; r.started = i >= 0;
    r.last = i === list.length - 1;
    return r;
  }

  function sips(n) { return n + (n === 1 ? " sip" : " sips"); }

  function wording(a, done, goal, counted, today) {
    var title = "Take " + sips(a.ask);
    var body = done + " of " + goal + " done, " + a.missed + " missed.";
    var extra = Math.min(a.ask - 1, Math.max(0, a.ask - a.share));
    if (!done) body = "Nothing logged yet today. " + (a.missed ? a.missed + " missed." : "Good time to start.");
    if (extra > 0) body += " That's " + (a.ask - extra) + " for now and " + extra + " to catch up.";
    if (today && done) body += " Counted at " + hm(counted) + ".";
    return { title: title, body: body };
  }

  /* "2026-12-26 08:00-11:00 study, 17:45-18:45 gym", one day per line. Returns null if nothing parses. */
  function parsePlan(txt, ties) {
    var out = {}, n = 0;
    String(txt).split("\n").forEach(function (line) {
      var m = line.match(/^\s*(\d{4}-\d\d-\d\d):?\s+(.*)$/); if (!m) return;
      var bl = [];
      m[2].split(/[,;]/).forEach(function (p) {
        var x = p.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)\s*-\s*([01]?\d|2[0-4]):([0-5]\d)\s+(.+)$/); if (!x) return;
        var w = x[5].trim().toLowerCase(), s = x[1] * 60 + +x[2], e = x[3] * 60 + +x[4];
        var t = ties.filter(function (t) { return t.type === "count" && (t.id === w || t.name.toLowerCase() === w); })[0];
        if (t && e > s) bl.push([s, e, t.id]);
      });
      bl.sort(function (a, b) { return a[0] - b[0]; });
      if (bl.length) { out[m[1]] = bl; n++; }
    });
    return n ? out : null;
  }

  /* Planned blocks as times, with back-to-back ones of the same habit joined. */
  function blocks(cfg, k) {
    var out = [];
    ((cfg.plan || {})[k] || []).forEach(function (b) {
      var t = (cfg.ties || []).filter(function (t) { return t.id === b[2]; })[0], l = out[out.length - 1];
      if (!t) return;
      var s = at(k, b[0]), e = at(k, b[1]);
      if (l && l.tie === t && s <= l.e + 5 * MIN) l.e = Math.max(l.e, e); else out.push({ s: s, e: e, tie: t });
    });
    return out;
  }

  function rule(t) { return sips(t.sips) + " every " + (t.per === 1 ? t.unit : t.per + " " + t.unit + "s"); }

  /* The moments worth an alert: hourly slots, except around planned blocks, which get
     one alert when they start, silence, and one when they end. */
  function moments(cfg, k, list) {
    var bl = blocks(cfg, k), near = 15 * MIN, out = [];
    var idx = function (t) { var i = -1; list.forEach(function (o, j) { if (o.t <= t) i = j; }); return i; };
    list.forEach(function (o, i) {
      if (!bl.some(function (b) { return o.t > b.s - near && o.t < b.e + near; })) out.push({ t: o.t, i: i, p: "s" });
    });
    bl.forEach(function (b) {
      out.push({ t: b.s, i: idx(b.s), p: "b", b: b, aim: idx(b.e) });
      if (b.e <= list[list.length - 1].t + 60 * MIN) out.push({ t: b.e, i: idx(b.e), p: "e", b: b });
    });
    return out.sort(function (a, b) { return a.t - b.t; });
  }

  /* The next three days of alerts, soonest first.
     quietUntil: a tied habit is running, so stay silent until then. */
  function plan(cfg, k, done, now, quietUntil, counted) {
    var out = [], goal, d, list, kk, n;
    for (d = 0; d < 3; d++) {
      kk = addDays(k, d); list = slots(cfg, kk); goal = list[list.length - 1].due; n = d ? 0 : done;
      moments(cfg, kk, list).forEach(function (m) {
        if (m.t <= now) return;
        if (quietUntil && m.t < quietUntil) return;
        var a = askAt(cfg, list, m.i, n);
        if (!a.ask && m.p !== "b") return;
        var w = wording(a, n, goal, counted || now, d === 0);
        if (m.p === "b") {
          w.title = m.b.tie.name + " until " + hm(m.b.e);
          var aim = m.aim < 0 ? 0 : list[m.aim].due;
          w.body = "Fill your bottle. " + rule(m.b.tie) + "." + (aim > n ? " Aim for " + aim + " of " + goal + " by the end." : "") + (n ? " " + n + " done so far." : "");
        } else if (m.p === "e") w.title = m.b.tie.name + " done? " + w.title;
        out.push({ id: m.p + kk.replace(/-/g, "") + "-" + hm(m.t).replace(":", ""),
          t: m.t, ask: a.ask, missed: a.missed, title: w.title, body: w.body });
      });
    }
    return out;
  }

  /* A habit started or stopped somewhere else (Hevy, Claude). Same rules on the phone and the server.
     S needs cfg, run and ended. Returns true if it changed anything. */
  function applySignal(S, s) {
    if (s.verb === "plan") { S.cfg.plan = Object.assign({}, S.cfg.plan, s.plan); return true; }
    var t = S.cfg.ties.filter(function (x) { return x.id === s.tie && x.type === "count"; })[0], r = S.run;
    if (!t) return false;
    S.ended = S.ended || {};
    if (s.verb === "stop") { if (r && r.tie === s.tie && r.start <= s.t) { S.run = null; S.ended[s.tie] = s.t; return true; } return false; }
    if (s.t < (S.ended[s.tie] || 0) + 60 * MIN && s.verb === "start") return false; /* looking back at a finished workout */
    if (r && r.tie === s.tie && s.t - r.last < 180 * MIN) { r.last = Math.max(r.last, s.t); return true; }
    if (s.verb !== "start") return false;
    S.run = { tie: s.tie, count: 0, start: s.t, last: s.t }; return true;
  }

  /* count sets or questions -> sips owed by the tie's rule */
  function tieSips(tie, count) { return Math.floor(count / tie.per) * tie.sips; }

  var api = { mins: mins, hm: hm, key: key, addDays: addDays, at: at, goalSips: goalSips, slots: slots,
    capFor: capFor, askAt: askAt, status: status, plan: plan, applySignal: applySignal, zone: zone, tieSips: tieSips, sips: sips,
    parsePlan: parsePlan, blocks: blocks, rule: rule };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Core = api;
})(this);

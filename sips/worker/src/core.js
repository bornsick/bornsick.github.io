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

  function rule(t) { return sips(t.sips) + " every " + (t.per === 1 ? t.unit : t.per + " " + t.unit + "s"); }

  /* The next three days of alerts, soonest first.
     quietUntil: a session is running, so stay silent until then. */
  function upcoming(cfg, k, done, now, quietUntil, counted) {
    var out = [], d, n;
    for (d = 0; d < 3; d++) {
      var kk = addDays(k, d), list = slots(cfg, kk), goal = list[list.length - 1].due;
      n = d ? 0 : done;
      list.forEach(function (o, i) {
        if (o.t <= now || (quietUntil && o.t < quietUntil)) return;
        var a = askAt(cfg, list, i, n);
        if (!a.ask) return;
        var w = wording(a, n, goal, counted || now, d === 0);
        out.push({ t: o.t, ask: a.ask, missed: a.missed, title: w.title, body: w.body });
      });
    }
    return out;
  }

  /* Something happened outside Sips: Hevy was opened or finished, or Claude reported studying.
     Same rules on the phone and the server. S needs cfg, run and ended. Returns true if anything changed.
       start  a session begins, or is still going
       touch  n more sets or questions were done
       stop   it ended
       done   it ended and Hevy says how many sets there were */
  function applySignal(S, s) {
    var t = S.cfg.ties.filter(function (x) { return x.id === s.tie && x.type === "count"; })[0], r = S.run, mine = r && r.tie === s.tie;
    if (!t) return false;
    S.ended = S.ended || {};
    if (s.verb === "stop" || s.verb === "done") {
      S.ended[s.tie] = Math.max(S.ended[s.tie] || 0, s.t);
      if (!mine || r.start > s.t) return false;
      S.run = null; return true;
    }
    /* Hevy gets opened again to look at the workout you just finished. That isn't a new one. */
    if (s.verb === "start" && s.tie === "gym" && s.t < (S.ended.gym || 0) + 60 * MIN) return false;
    if (mine && s.t < r.start) return false;
    expire(S, s.t); r = S.run; mine = r && r.tie === s.tie;
    var opens = s.verb === "start" ? s.k || 1 : 0;
    if (mine) { r.last = Math.max(r.last, s.t); r.count += s.n || 0; r.opens = (r.opens || 0) + opens; return true; }
    S.run = { tie: s.tie, count: s.n || 0, start: s.from || s.t, last: s.t, opens: opens }; return true;
  }

  /* Until when a running session keeps the hourly alerts quiet.
     Hevy opened once and nothing since is probably just a look, so that only counts for 30 minutes. */
  function quiet(S) {
    var r = S.run, t = r && S.cfg.ties.filter(function (x) { return x.id === r.tie; })[0];
    if (!t) return 0;
    return r.last + (r.tie === "gym" && r.opens === 1 && !r.count && !r.sip ? 30 : t.quiet || 60) * MIN;
  }
  /* Sessions also end by themselves. Returns true if one just did. */
  function expire(S, now) {
    if (!S.run || now < quiet(S)) return false;
    S.run = null; return true;
  }

  /* count sets or questions -> sips owed by the tie's rule */
  function tieSips(tie, count) { return Math.floor(count / tie.per) * tie.sips; }

  var api = { mins: mins, hm: hm, key: key, addDays: addDays, at: at, goalSips: goalSips, slots: slots,
    capFor: capFor, askAt: askAt, status: status, upcoming: upcoming, applySignal: applySignal, quiet: quiet, expire: expire, zone: zone, tieSips: tieSips, sips: sips, rule: rule };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Core = api;
})(this);

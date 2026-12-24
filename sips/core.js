/* Sips: pacing and alert planning. Pure: no DOM, no storage, no network. tests.js loads it in Node.

   The day is cut into slots. Each slot asks for a share of the goal.
   due    = every share asked for so far, including the current slot
   missed = what earlier slots asked for that you have not drunk
   ask    = what to drink now, capped so catching up never means chugging */
(function (root) {
  "use strict";
  var MIN = 60000, DAY = 86400000;
  var WIND_DOWN = 60;      /* no alerts in the last hour before bed */
  var FIRST = 10;          /* first slot, minutes after waking */
  var CAP_ML_HOUR = 700;   /* never ask for more than this per hour */
  var DAY_ROLL = 4;        /* sips before 04:00 belong to the day before */

  function mins(hm) { var p = String(hm).split(":"); return (+p[0]) * 60 + (+p[1] || 0); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function hm(ms) { var d = new Date(ms); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function key(ms) {
    var d = new Date(ms);
    if (d.getHours() < DAY_ROLL) d.setDate(d.getDate() - 1);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function addDays(k, n) {
    var p = k.split("-"), d = new Date(+p[0], p[1] - 1, +p[2] + n, 12);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function at(k, m) { var p = k.split("-"); return new Date(+p[0], p[1] - 1, +p[2], 0, m).getTime(); }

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

  /* Every alert that should be waiting on the server, soonest first.
     quietUntil: a tied habit is running, so stay silent until then. */
  function plan(cfg, k, done, now, quietUntil) {
    var out = [], goal, d, list, i, kk, a, n;
    for (d = 0; d < 3; d++) {
      kk = addDays(k, d); list = slots(cfg, kk); goal = list[list.length - 1].due; n = d ? 0 : done;
      for (i = 0; i < list.length; i++) {
        if (list[i].t < now + 20000 || list[i].t > now + 3 * DAY - 60 * MIN) continue;
        if (quietUntil && list[i].t < quietUntil) continue;
        a = askAt(cfg, list, i, n);
        if (!a.ask) continue;
        var w = wording(a, n, goal, now, d === 0);
        out.push({ id: "s" + kk.replace(/-/g, "") + "-" + hm(list[i].t).replace(":", ""),
          t: list[i].t, ask: a.ask, title: w.title, body: w.body,
          sig: [list[i].t, a.ask, a.missed, n, goal].join("|") });
      }
    }
    return out;
  }

  /* What to send and cancel, given what the server already holds. */
  function diff(want, sent, now, spent, budget) {
    var ids = {}, send = [], cancel = [], left = budget - spent;
    want.forEach(function (w) { ids[w.id] = 1; if (!sent[w.id] || sent[w.id].sig !== w.sig) send.push(w); });
    Object.keys(sent).forEach(function (id) {
      if (!ids[id] && sent[id].t > now) cancel.push({ id: id, t: sent[id].t });
    });
    /* Soonest first. When the daily allowance runs low, only the next few get refreshed. */
    var ops = send.map(function (w) { return { op: "send", t: w.t, w: w }; })
      .concat(cancel.map(function (c) { return { op: "cancel", t: c.t, id: c.id }; }))
      .sort(function (a, b) { return a.t - b.t; });
    var room = left <= 0 ? 0 : left < 60 ? Math.min(3, left) : left;
    return { ops: ops.slice(0, room), skipped: Math.max(0, ops.length - room) };
  }

  /* count sets or questions -> sips owed by the tie's rule */
  function tieSips(tie, count) { return Math.floor(count / tie.per) * tie.sips; }

  var api = { mins: mins, hm: hm, key: key, addDays: addDays, at: at, goalSips: goalSips, slots: slots,
    capFor: capFor, askAt: askAt, status: status, plan: plan, diff: diff, tieSips: tieSips, sips: sips };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Core = api;
})(this);

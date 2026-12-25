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
  var LIE_IN = 120;        /* alarm connected but silent so far: start the day this long after the usual time */
  var DAY_ROLL = 4;        /* sips before 04:00 belong to the day before */

  function mins(hm) { var p = String(hm).split(":"); return (+p[0]) * 60 + (+p[1] || 0); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  /* The phone uses its own clock. The server runs in UTC, so it sets the phone's offset in minutes,
     or a function that gives the offset at a moment, so alerts stay right when the clocks change. */
  var off = null;
  function zone(m) { off = m; }
  function offset(ms) { return typeof off === "function" ? off(ms) : off; }
  function local(ms) { return new Date(ms + (off === null ? -new Date(ms).getTimezoneOffset() : offset(ms)) * MIN); }
  function day(d) { return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); }
  function hm(ms) { var d = local(ms); return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()); }
  function key(ms) { return day(new Date(local(ms).getTime() - DAY_ROLL * 60 * MIN)); }
  function addDays(k, n) { var p = k.split("-"); return day(new Date(Date.UTC(+p[0], p[1] - 1, +p[2] + n))); }
  function at(k, m) {
    var p = k.split("-"), u = Date.UTC(+p[0], p[1] - 1, +p[2], 0, m);
    return off === null ? new Date(+p[0], p[1] - 1, +p[2], 0, m).getTime() : u - offset(u - offset(u) * MIN) * MIN;
  }

  function goalSips(cfg) { return Math.max(1, Math.round(cfg.goal * 1000 / cfg.sip)); }

  /* When day k runs, in minutes from midnight. Once an alarm is connected the day starts when you do:
     cfg.wait  an alarm is connected
     cfg.up    { k, m, a } the day that has started, and when. a: only an alarm says so, and there may be a later one
     cfg.down  { k, t } went to bed, so nothing more that day */
  function hours(cfg, k) {
    var w = mins(cfg.wake), s = mins(cfg.sleep);
    if (s <= w) s += 1440;
    if (cfg.up && cfg.up.k === k) w = cfg.up.m; else if (cfg.wait) w += LIE_IN;
    return { w: w, s: s };
  }
  function minute(ms) { var m = mins(hm(ms)); return m < DAY_ROLL * 60 ? m + 1440 : m; }

  /* A sign you're awake: Sips was opened, a session began. sure: a sip was logged, so it counts even before the usual time. */
  function alive(S, t, sure) {
    var c = S.cfg, k = key(t), p = mins(c.wake), m = minute(t);
    if (c.up && c.up.k === k && c.up.a) { c.up = { k: k, m: c.up.m }; return true; }
    if (!c.wait || (c.up && c.up.k >= k) || (!sure && m < p)) return false;
    c.up = { k: k, m: Math.min(m, p + LIE_IN) }; return true;
  }
  function clock(S, s) {
    var c = S.cfg, k = key(s.t), p = mins(c.wake), m = minute(s.t), first = !c.wait, ch = first, h = hours(c, k);
    if (s.verb === "sleep") {
      if (m < h.s - 240 || (c.down && c.down.t >= s.t)) return false; /* a nap isn't bedtime */
      c.down = { k: k, t: s.t }; return true;
    }
    c.wait = true;
    if (c.down && c.down.k === k && c.down.t < s.t) { c.down = null; ch = true; } /* that was an evening nap */
    if (c.up && c.up.k > k) return ch;
    if (c.up && c.up.k === k && c.up.m <= m && !(c.up.a && !s.drank && m - c.up.m <= LIE_IN)) return ch; /* already up */
    if (s.drank || m > p + 360) c.up = { k: k, m: first ? p : p + LIE_IN }; /* some other alarm, later in the day */
    else c.up = { k: k, m: m, a: 1 }; /* with several alarms, the last one you stop is the one that got you up */
    return true;
  }

  function slots(cfg, k) {
    var h = hours(cfg, k), w = h.w, s = h.s;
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
    var f = ahead(cfg, list, Math.max(i, 0), done); r.at = i < 0 ? 0 : list[i].t; r.back = f.t; r.end = f.end; /* the way back, same as the alerts say */
    return r;
  }

  function sips(n) { return n + (n === 1 ? " sip" : " sips"); }

  /* If you take what each alert asks from slot i on: when are you caught up, and where does the day end? */
  function ahead(cfg, list, i, done) {
    var t = 0;
    for (; i < list.length; i++) { done += askAt(cfg, list, i, done).ask; if (!t && done >= list[i].due) t = list[i].t; }
    return { t: t, end: done };
  }

  function tally(done, goal, missed) { return done + " of " + goal + " done, " + (missed || "none") + " missed."; }

  /* What the lock screen says: what to do, then where you stand, then the way back.
     ignored: how many alerts in a row had no sip logged after them */
  function wording(cfg, a, list, i, done, ignored) {
    var goal = list[list.length - 1].due, f = ahead(cfg, list, i, done), last = i === list.length - 1;
    var it = a.ask === 1 ? "it" : "them", hint = cfg.tapped ? "" : "how", way = ""; /* cfg.tapped: they know by now */
    var fact = tally(done, goal, a.missed), first = !i && !done;
    if (first) fact = "First of the day, " + goal + " to go.";
    else if (ignored % 3 === 2) hint = "already";
    else if (last) way = done + a.ask >= goal ? "This finishes the day." : "Last one today.";
    else if (a.missed) way = f.t === list[i].t ? "This catches you up." : f.t ? "Answer each alert and you're caught up by " + hm(f.t) + "." : "You can still reach " + f.end + " today.";
    /* body is the plain version. The cactus's own lines are put in front of the same facts, see voice.js */
    var tap = hint === "how" ? "Then tap here to log " + it + "." : hint ? "Already drank? Tap here to log " + it + "." : "";
    return { title: "Take " + sips(a.ask), body: [tap, fact, way].filter(Boolean).join(" "), fact: fact, way: way, hint: hint, it: it, first: first, last: last, ignored: ignored };
  }

  function rule(t) { return sips(t.sips) + " every " + (t.per === 1 ? t.unit : t.per + " " + t.unit + "s"); }

  /* The next three days of alerts, soonest first.
     quietUntil: a session is running, so stay silent until then.
     drank: when the last sip was logged */
  function upcoming(cfg, k, done, now, quietUntil, drank) {
    var out = [], d, n;
    for (d = 0; d < 3; d++) {
      var kk = addDays(k, d), list = slots(cfg, kk);
      n = d ? 0 : done;
      var ignored = 0;
      list.forEach(function (o, i) {
        if (cfg.down && cfg.down.k === kk && o.t >= cfg.down.t) return;
        var a = askAt(cfg, list, i, n);
        /* a sip or two isn't worth a buzz: let it roll into the next one */
        if (!a.ask || (a.ask * 3 <= a.share && i < list.length - 1)) return;
        if (o.t > now && !(quietUntil && o.t < quietUntil)) {
          var w = wording(cfg, a, list, i, n, ignored);
          w.t = o.t; w.ask = a.ask; w.missed = a.missed; out.push(w);
        }
        if (d || o.t > (drank || 0)) ignored++; /* it asked, and no sip was logged after that */
      });
    }
    return out;
  }

  /* Something happened outside Sips: Hevy was opened or finished, or Claude reported studying.
     Same rules on the phone and the server. S needs cfg, run and ended. Returns true if anything changed.
       start  a session begins, or is still going
       touch  n more sets or questions were done
       stop   it ended
       done   it ended and Hevy says how many sets there were
       wake   the alarm was stopped (drank: sips were already logged that day)
       sleep  going to bed
       toll, leave  an app was opened, or you left home. All that says is that you're awake */
  function applySignal(S, s) {
    if (s.verb === "wake" || s.verb === "sleep") return clock(S, s);
    if (s.verb === "toll" || s.verb === "leave") return alive(S, s.t);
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
    alive(S, s.t);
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

  /* Is this a moment for an extra alert, like the scroll toll? Not at night, not in the last hour before bed,
     not while a session runs, not once the goal is reached. */
  function fine(S, done, now) {
    var c = S.cfg, k = key(now), h = hours(c, k);
    return now >= at(k, h.w) && now < at(k, h.s - WIND_DOWN) && !(c.down && c.down.k === k && now >= c.down.t) && !(S.run && now < quiet(S)) && done < status(c, k, done, now).goal;
  }

  /* count sets or questions -> sips owed by the tie's rule */
  function tieSips(tie, count) { return Math.floor(count / tie.per) * tie.sips; }

  var api = { mins: mins, hm: hm, key: key, addDays: addDays, at: at, goalSips: goalSips, slots: slots, hours: hours, alive: alive, fine: fine, tally: tally,
    capFor: capFor, askAt: askAt, status: status, upcoming: upcoming, applySignal: applySignal, quiet: quiet, expire: expire, zone: zone, tieSips: tieSips, sips: sips, rule: rule };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Core = api;
})(this);

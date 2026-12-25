/* node sips/tests.js */
var C = require("./worker/src/core.js"), assert = require("assert"), n = 0;
function ok(name, f) { f(); n++; console.log("ok  " + name); }
var cfg = { goal: 3, sip: 40, wake: "08:00", sleep: "23:00", every: 60 }, K = "2026-03-10";
var L = C.slots(cfg, K), T = function (h) { return C.at(K, C.mins(h)); };

ok("shares add up to the goal", function () {
  assert.equal(L.reduce(function (s, o) { return s + o.share; }, 0), C.goalSips(cfg)); assert.equal(L[L.length - 1].due, 75); });
ok("no slot in the last hour before bed", function () { assert(L[L.length - 1].t <= T("22:00")); });
ok("bedtime after midnight works", function () {
  var c = Object.assign({}, cfg, { sleep: "01:30" }), l = C.slots(c, K);
  assert(l[l.length - 1].t > C.at(K, 1440)); assert.equal(C.key(C.at(K, 1500)), K); });
ok("before the first slot nothing is due", function () { assert.equal(C.status(cfg, K, 0, T("08:05")).ask, 0); });
ok("a slot that just fired is due, not missed", function () {
  var s = C.status(cfg, K, 0, T("08:11")); assert.equal(s.missed, 0); assert(s.ask > 0); });
ok("next slot turns it into missed", function () {
  assert.equal(C.status(cfg, K, 0, T("09:11")).missed, L[0].due); });
ok("ahead of pace means no ask", function () { assert.equal(C.status(cfg, K, 75, T("20:00")).ask, 0); });
ok("catch-up is capped", function () {
  var s = C.status(cfg, K, 0, T("21:00")); assert(s.missed > 50); assert(s.ask * cfg.sip <= 700); assert(s.ask <= s.share * 2); });
ok("cap holds for every goal, sip size and interval", function () {
  [1, 3, 6].forEach(function (g) { [15, 40, 90].forEach(function (sp) { [30, 45, 60, 90, 120].forEach(function (ev) {
    var c = Object.assign({}, cfg, { goal: g, sip: sp, every: ev });
    C.slots(c, K).forEach(function (o, i, l) { assert(C.askAt(c, l, i, 0).ask * sp <= 700 * Math.min(ev, 60) / 60); }); }); }); }); });
ok("alerts: future only, in order", function () {
  var now = T("14:00"), p = C.upcoming(cfg, K, 30, now, 0), last = now;
  p.forEach(function (a) { assert(a.t > last); last = a.t; }); assert(p.length > 28); });
ok("alerts: drinking ahead removes the next alert", function () {
  var now = T("14:00"); assert(C.upcoming(cfg, K, 60, now, 0)[0].t > C.upcoming(cfg, K, 10, now, 0)[0].t); });
ok("alerts: silent while a session runs", function () {
  assert(C.upcoming(cfg, K, 5, T("14:00"), T("15:30"))[0].t >= T("15:30")); });
ok("alerts: say what to do, done, missed, and the way back", function () {
  var a = C.upcoming(cfg, K, 10, T("14:00"), 0, T("13:30"))[0]; assert.equal(a.title, "Take 12 sips");
  assert(/^10 of 75 done, 22 missed\. Answer each alert and you're caught up by 17:10\.$/.test(a.body), a.body); });
ok("alerts: 'caught up by' comes true, for every goal and pace", function () {
  [2, 3, 4].forEach(function (goal) { [30, 60, 90].forEach(function (every) { [0, 5, 12, 20].forEach(function (d0) {
    var c = Object.assign({}, cfg, { goal: goal, every: every }), a = C.upcoming(c, K, d0, T("13:00"), 0, T("12:59"))[0], m = / by (\d\d:\d\d)/.exec(a.body), d = d0, now = T("13:00");
    if (!m) return;
    while (now < T(m[1])) { a = C.upcoming(c, K, d, now, 0, now)[0]; now = a.t; d += a.ask; }
    var s = C.status(c, K, d, now); assert.equal(s.missed + s.ask, 0); }); }); }); });
ok("alerts: ignored twice asks if you forgot to log, not every time", function () {
  var b = C.upcoming(cfg, K, 0, T("08:00"), 0, 0).filter(function (a) { return C.key(a.t) === K; }).map(function (a) { return /Already drank/.test(a.body); });
  assert.deepEqual(b.slice(0, 6), [false, false, true, false, false, true]); });
ok("alerts: too late to finish says what's still possible", function () {
  assert(/You can still reach \d+ today/.test(C.upcoming(cfg, K, 0, T("18:00"), 0, T("17:30"))[0].body)); });
ok("alerts: a leftover sip waits for the next alert, the last one never does", function () {
  var now = T("14:00"), due = C.status(cfg, K, 0, T("14:10")).due;
  assert(C.upcoming(cfg, K, due - 1, now, 0, now)[0].t > T("14:30")); assert.equal(C.upcoming(cfg, K, 74, T("21:00"), 0, now)[0].title, "Take 1 sip");
  assert.equal(C.upcoming(Object.assign({}, cfg, { goal: 1, sip: 70 }), K, 0, T("08:00"), 0, 0)[0].title, "Take 1 sip"); });
ok("ties: 2 questions per sip", function () { assert.equal(C.tieSips({ per: 2, sips: 1 }, 9), 4); });
ok("setup day starts now, nothing missed, smaller goal", function () {
  var c = Object.assign({}, cfg, { from: T("15:30") }), s = C.status(c, K, 0, T("15:30"));
  assert.equal(s.missed, 0); assert(s.ask > 0 && s.goal < 45); assert.equal(C.status(c, C.addDays(K, 1), 0, T("15:30") + 864e5).goal, 75); });
var ties = [{ id: "gym", type: "count", name: "Gym", unit: "set", per: 1, sips: 1, quiet: 90 }, { id: "study", type: "count", name: "Study", unit: "question", per: 2, sips: 1, quiet: 60 }];
ok("server clock: same answers with the phone's offset", function () {
  var ph = C.at(K, 990), o = -new Date(ph).getTimezoneOffset(); C.zone(o);
  assert.equal(C.at(K, 990), ph); C.zone(-180);
  assert.equal(C.at(K, 480), Date.UTC(2026, 2, 10, 11)); assert.equal(C.key(Date.UTC(2026, 2, 11, 5)), K); assert.equal(C.hm(Date.UTC(2026, 2, 10, 11)), "08:00"); C.zone(null); });
ok("server clock: 08:10 stays 08:10 when the clocks change", function () {
  var ny = function (ms) { return ms < Date.UTC(2026, 2, 8, 7) ? -300 : -240; }; C.zone(ny);
  [["2026-03-07", 13], ["2026-03-08", 12], ["2026-03-09", 12]].forEach(function (x) { var t = C.slots(cfg, x[0])[0].t; assert.equal(new Date(t).toISOString().slice(11, 16), x[1] + ":10"); assert.equal(C.hm(t), "08:10"); });
  C.zone(null); });
var m = 60000, S0 = function () { return { cfg: Object.assign({}, cfg, { ties: ties }), run: null, ended: {} }; }, t0 = T("14:00");
ok("gym: start, reopen Hevy, finish with a set count", function () {
  var S = S0(); assert(C.applySignal(S, { verb: "start", tie: "gym", t: t0 })); S.run.count = 4;
  C.applySignal(S, { verb: "start", tie: "gym", t: t0 + 9 * m }); assert.equal(S.run.count, 4); assert.equal(S.run.last, t0 + 9 * m);
  C.applySignal(S, { verb: "done", tie: "gym", n: 17, t: t0 + 60 * m }); assert.equal(S.run, null);
  assert(!C.applySignal(S, { verb: "start", tie: "gym", t: t0 + 70 * m })); assert.equal(S.run, null); });
ok("study: questions add up, and a break doesn't block the next start", function () {
  var S = S0(); C.applySignal(S, { verb: "start", tie: "study", t: t0 });
  C.applySignal(S, { verb: "touch", tie: "study", n: 10, t: t0 + 20 * m }); C.applySignal(S, { verb: "touch", tie: "study", n: 10, t: t0 + 40 * m }); assert.equal(S.run.count, 20);
  C.applySignal(S, { verb: "stop", tie: "study", t: t0 + 45 * m }); assert.equal(S.run, null);
  assert(C.applySignal(S, { verb: "start", tie: "study", t: t0 + 55 * m })); assert.equal(S.run.count, 0); });
ok("switching from study to gym moves the session", function () {
  var S = S0(); C.applySignal(S, { verb: "start", tie: "study", t: t0 }); C.applySignal(S, { verb: "start", tie: "gym", t: t0 + 5 * m });
  assert.equal(S.run.tie, "gym"); assert(!C.applySignal(S, { verb: "stop", tie: "study", t: t0 + 6 * m })); assert.equal(S.run.tie, "gym"); });
ok("a finish that arrives late can't close a newer session", function () {
  var S = S0(); C.applySignal(S, { verb: "start", tie: "gym", t: t0 }); assert(!C.applySignal(S, { verb: "done", tie: "gym", n: 9, t: t0 - 90 * m })); assert(S.run); });
ok("just looking at Hevy ends by itself, a real workout doesn't", function () {
  var S = S0(); C.applySignal(S, { verb: "start", tie: "gym", t: t0 }); assert.equal(C.quiet(S), t0 + 30 * m);
  assert(!C.expire(S, t0 + 29 * m)); assert(C.expire(S, t0 + 30 * m)); assert.equal(S.run, null);
  assert(C.applySignal(S, { verb: "start", tie: "gym", t: t0 + 40 * m })); /* and doesn't block the real one */
  C.applySignal(S, { verb: "start", tie: "gym", t: t0 + 45 * m }); assert.equal(C.quiet(S), t0 + 135 * m); assert(!C.expire(S, t0 + 90 * m)); });
ok("sips during a session keep it alive", function () { var S = S0(); C.applySignal(S, { verb: "start", tie: "gym", t: t0 }); S.run.sip = 1; S.run.last = t0 + 10 * m; assert.equal(C.quiet(S), t0 + 100 * m); });
ok("many Hevy opens arriving as one signal keep the real start", function () { var S = S0();
  C.applySignal(S, { verb: "start", tie: "gym", t: t0 + 20 * m, from: t0, k: 4 }); assert.equal(S.run.start, t0); assert.equal(C.quiet(S), t0 + 110 * m); });
ok("study goes quiet for an hour after the last question", function () { var S = S0(); C.applySignal(S, { verb: "start", tie: "study", t: t0 }); C.applySignal(S, { verb: "touch", tie: "study", n: 10, t: t0 + 50 * m });
  assert(!C.expire(S, t0 + 109 * m)); assert(C.expire(S, t0 + 110 * m)); });
ok("unknown habits are ignored", function () { assert(!C.applySignal(S0(), { verb: "start", tie: "nope", t: t0 })); });
ok("the home screen and the lock screen give the same way back", function () { var cfg = { goal: 3.7, sip: 40, wake: "07:30", sleep: "23:30", every: 60, ties: [] }, k = "2026-06-10", seen = {};
  C.slots(cfg, k).forEach(function (s) { for (var d = 0; d < 93; d += 7) { var a = C.upcoming(cfg, k, d, s.t - m, 0, 0)[0], r = C.status(cfg, k, d, s.t + m);
    if (!a || a.t !== s.t || !r.missed) continue; assert.equal(r.at, s.t);
    var by = /caught up by (\d\d:\d\d)/.exec(a.body), end = /still reach (\d+)/.exec(a.body), now = /catches you up/.test(a.body);
    if (by) assert.equal(C.hm(r.back), by[1]); if (end) { assert(!r.back); assert.equal(r.end, +end[1]); } if (now) assert.equal(r.back, r.at); seen[by ? "by" : end ? "end" : now ? "now" : "none"] = 1; } });
  assert(seen.by && seen.end && seen.now); });
console.log("ALL PASS " + n);

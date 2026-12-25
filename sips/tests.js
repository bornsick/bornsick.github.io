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
ok("alerts: wording carries done and missed", function () {
  var a = C.upcoming(cfg, K, 10, T("14:00"), 0)[0]; assert(/10 of 75 done, \d+ missed/.test(a.body)); assert(/catch up/.test(a.body)); });
ok("ties: 2 questions per sip", function () { assert.equal(C.tieSips({ per: 2, sips: 1 }, 9), 4); });
ok("setup day starts now, nothing missed, smaller goal", function () {
  var c = Object.assign({}, cfg, { from: T("15:30") }), s = C.status(c, K, 0, T("15:30"));
  assert.equal(s.missed, 0); assert(s.ask > 0 && s.goal < 45); assert.equal(C.status(c, C.addDays(K, 1), 0, T("15:30") + 864e5).goal, 75); });
var ties = [{ id: "gym", type: "count", name: "Gym", unit: "set", per: 1, sips: 1, quiet: 90 }, { id: "study", type: "count", name: "Study", unit: "question", per: 2, sips: 1, quiet: 60 }];
ok("server clock: same answers with the phone's offset", function () {
  var ph = C.at(K, 990), o = -new Date(ph).getTimezoneOffset(); C.zone(o);
  assert.equal(C.at(K, 990), ph); C.zone(-180);
  assert.equal(C.at(K, 480), Date.UTC(2026, 2, 10, 11)); assert.equal(C.key(Date.UTC(2026, 2, 11, 5)), K); assert.equal(C.hm(Date.UTC(2026, 2, 10, 11)), "08:00"); C.zone(null); });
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
console.log("ALL PASS " + n);

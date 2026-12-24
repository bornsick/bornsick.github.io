/* node sips/tests.js */
var C = require("./core.js"), assert = require("assert"), n = 0;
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
ok("plan: future only, unique ids, inside ntfy's 3 days", function () {
  var now = T("14:00"), p = C.plan(cfg, K, 30, now, 0), ids = {};
  p.forEach(function (a) { assert(a.t > now && a.t < now + 3 * 864e5); assert(!ids[a.id]); ids[a.id] = 1; }); assert(p.length > 28); });
ok("plan: drinking ahead removes the next alert", function () {
  var now = T("14:00"); assert(C.plan(cfg, K, 60, now, 0)[0].t > C.plan(cfg, K, 10, now, 0)[0].t); });
ok("plan: silent while a habit runs", function () {
  assert(C.plan(cfg, K, 5, T("14:00"), T("15:30"))[0].t >= T("15:30")); });
ok("plan: wording carries done and missed", function () {
  var a = C.plan(cfg, K, 10, T("14:00"), 0)[0]; assert(/10 of 75 done, \d+ missed/.test(a.body)); assert(/catch up/.test(a.body)); });
ok("diff: unchanged plan sends nothing", function () {
  var now = T("14:00"), p = C.plan(cfg, K, 30, now, 0), sent = {};
  p.forEach(function (a) { sent[a.id] = { t: a.t, sig: a.sig }; });
  assert.equal(C.diff(C.plan(cfg, K, 30, now + 60000, 0), sent, now, 0, 230).ops.length, 0); });
ok("diff: cancels what is no longer wanted", function () {
  var now = T("14:00"), sent = {}; C.plan(cfg, K, 30, now, 0).forEach(function (a) { sent[a.id] = { t: a.t, sig: a.sig }; });
  assert(C.diff(C.plan(cfg, K, 75, now, 0), sent, now, 0, 230).ops.some(function (o) { return o.op === "cancel"; })); });
ok("diff: soonest first, and stops at the daily allowance", function () {
  var now = T("14:00"), p = C.plan(cfg, K, 0, now, 0);
  assert.equal(C.diff(p, {}, now, 200, 230).ops.length, 3); assert.equal(C.diff(p, {}, now, 230, 230).ops.length, 0);
  assert.equal(C.diff(p, {}, now, 200, 230).ops[0].t, p[0].t); });
ok("ties: 2 questions per sip", function () { assert.equal(C.tieSips({ per: 2, sips: 1 }, 9), 4); });
ok("setup day starts now, nothing missed, smaller goal", function () {
  var c = Object.assign({}, cfg, { from: T("15:30") }), s = C.status(c, K, 0, T("15:30"));
  assert.equal(s.missed, 0); assert(s.ask > 0 && s.goal < 45); assert.equal(C.status(c, C.addDays(K, 1), 0, T("15:30") + 864e5).goal, 75); });
console.log("ALL PASS " + n);

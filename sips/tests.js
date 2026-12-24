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
ok("plan: future only, unique ids", function () {
  var now = T("14:00"), p = C.plan(cfg, K, 30, now, 0), ids = {};
  p.forEach(function (a) { assert(a.t > now); assert(!ids[a.id]); ids[a.id] = 1; }); assert(p.length > 28); });
ok("plan: drinking ahead removes the next alert", function () {
  var now = T("14:00"); assert(C.plan(cfg, K, 60, now, 0)[0].t > C.plan(cfg, K, 10, now, 0)[0].t); });
ok("plan: silent while a habit runs", function () {
  assert(C.plan(cfg, K, 5, T("14:00"), T("15:30"))[0].t >= T("15:30")); });
ok("plan: wording carries done and missed", function () {
  var a = C.plan(cfg, K, 10, T("14:00"), 0)[0]; assert(/10 of 75 done, \d+ missed/.test(a.body)); assert(/catch up/.test(a.body)); });
ok("ties: 2 questions per sip", function () { assert.equal(C.tieSips({ per: 2, sips: 1 }, 9), 4); });
ok("setup day starts now, nothing missed, smaller goal", function () {
  var c = Object.assign({}, cfg, { from: T("15:30") }), s = C.status(c, K, 0, T("15:30"));
  assert.equal(s.missed, 0); assert(s.ask > 0 && s.goal < 45); assert.equal(C.status(c, C.addDays(K, 1), 0, T("15:30") + 864e5).goal, 75); });
var ties = [{ id: "gym", type: "count", name: "Gym", unit: "set", per: 1, sips: 1 }, { id: "study", type: "count", name: "Study", unit: "question", per: 2, sips: 1 }];
var PT = "2026-03-10 08:00-11:00 study, 15:30-17:00 study, 17:00-17:30 study, 17:45-18:45 gym\njunk\n2026-03-11: 09:00-10:00 nap";
ok("plan text: known habits only, junk ignored", function () {
  var p = C.parsePlan(PT, ties); assert.deepEqual(Object.keys(p), [K]); assert.equal(p[K].length, 4); assert.equal(C.parsePlan("hello", ties), null); });
ok("planned block: alert at start and end, silence inside", function () {
  var c = Object.assign({}, cfg, { ties: ties, plan: C.parsePlan(PT, ties) }), p = C.plan(c, K, 0, T("07:00"), 0).filter(function (a) { return a.t < T("23:59"); });
  var at = p.map(function (a) { return C.hm(a.t); });
  assert(at.indexOf("08:00") >= 0 && at.indexOf("11:00") >= 0);
  assert(!p.some(function (a) { return a.t > T("08:00") && a.t < T("11:00"); }));
  assert.equal(at.indexOf("17:00"), -1); /* joined blocks */
  assert.equal(new Set(p.map(function (a) { return a.id; })).size, p.length);
  assert(/Study until 11:00/.test(p[0].title) && /1 sip every 2 questions/.test(p[0].body)); });
ok("day with no plan keeps hourly alerts", function () {
  var c = Object.assign({}, cfg, { ties: ties, plan: C.parsePlan(PT, ties) }), k2 = C.addDays(K, 1);
  assert.equal(C.plan(c, k2, 0, C.at(k2, 300), 0).filter(function (a) { return a.t < C.at(k2, 1440); }).length, L.length); });
ok("server clock: same answers with the phone's offset", function () {
  var ph = C.at(K, 990), o = -new Date(ph).getTimezoneOffset(); C.zone(o);
  assert.equal(C.at(K, 990), ph); C.zone(-180);
  assert.equal(C.at(K, 480), Date.UTC(2026, 2, 10, 11)); assert.equal(C.key(Date.UTC(2026, 2, 11, 5)), K); assert.equal(C.hm(Date.UTC(2026, 2, 10, 11)), "08:00"); C.zone(null); });
ok("signals: start, reopen, stop, and no restart right after finishing", function () {
  var S = { cfg: Object.assign({}, cfg, { ties: ties }), run: null, ended: {} }, t = T("14:00"), m = 60000;
  assert(C.applySignal(S, { verb: "start", tie: "gym", t: t })); S.run.count = 4;
  C.applySignal(S, { verb: "start", tie: "gym", t: t + 9 * m }); assert.equal(S.run.count, 4); assert.equal(S.run.last, t + 9 * m);
  C.applySignal(S, { verb: "stop", tie: "gym", t: t + 60 * m }); assert.equal(S.run, null);
  assert(!C.applySignal(S, { verb: "start", tie: "gym", t: t + 70 * m })); assert.equal(S.run, null);
  assert(!C.applySignal(S, { verb: "start", tie: "nope", t: t })); });
console.log("ALL PASS " + n);

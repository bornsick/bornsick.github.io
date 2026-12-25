/* node sips/day.js [-v]: lives whole days against the real alert server code with a fake clock, and reads the lock screen.
   -v prints every alert. Use it to judge the alerts as the person getting them, not only as code. */
const fs = require("fs"), assert = require("assert"), C = require("./worker/src/core.js"), say = process.argv.includes("-v") ? console.log : () => {};
const src = fs.readFileSync(__dirname + "/worker/src/index.js", "utf8").replace(/^import .*$/gm, "").replace("export default", "const worker =").replace("export class", "class") + "\nreturn Sips;";
const MIN = 60000, TOK = "t".repeat(32), DAY = "2026-03-10", OFF = -180;
const cfg = { goal: 3, sip: 40, every: 60, wake: "08:00", sleep: "23:00", ties: [{ id: "gym", type: "count", name: "Gym", unit: "set", per: 1, sips: 1, quiet: 90 }, { id: "study", type: "count", name: "Study", unit: "question", per: 2, sips: 1, quiet: 60 }] };

function world(o = {}) {
  let now, alarm = null; const W = { log: [], lock: [], hevy: [], down: false, offline: false, ...o };
  class Clock extends Date { static now() { return now; } }
  const at = h => { C.zone(OFF); const t = C.at(o.day || DAY, C.mins(h)); return t; };
  const send = async (k, s, d) => { if (W.down) return { ok: false, status: 503, text: async () => "" }; if (!W.offline) { W.lock.push({ t: now, ...d }); await srv.fetch(req(d.seen)); say("  " + time(now) + "  " + d.title + " | " + d.body); } return { ok: true, status: 201 }; };
  const req = (u, b) => ({ url: u, headers: { get: h => h === "authorization" ? "Bearer " + TOK : null }, json: async () => JSON.parse(JSON.stringify(b)) });
  const fetch = async () => ({ ok: true, status: 200, json: async () => ({ workouts: W.hevy.filter(w => Date.parse(w.end_time) <= now) }) });
  const time = t => { C.zone(OFF); return C.hm(t); };
  const Sips = new Function("DurableObject", "C", "newKeys", "send", "Date", "fetch", "setTimeout", "console", src)(
    class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, C, async () => ({ pub: "p" }), send, Clock, fetch, f => f(), { error() {} });
  let ready; const srv = new Sips({ blockConcurrencyWhile: f => { ready = f(); }, storage: { get: async () => null, put: async () => {}, setAlarm: async t => { alarm = t; }, deleteAlarm: async () => { alarm = null; } } }, {});
  const run = { last: 0 }; let ack = 0;
  /* what the app sends */
  W.sync = async x => {
    if (W.offline) return; C.zone(OFF); const k = C.key(now), L = W.log.filter(e => C.key(e.t) === k);
    const r = JSON.parse(await (await srv.fetch(req("https://w/api", { sig: "K", ack, ...x, state: { cfg, offset: OFF, tz: W.tz || "America/Sao_Paulo", day: k, done: L.reduce((a, e) => a + e.n, 0), at: now, last: Math.max(0, ...L.map(e => e.t)), gym: L.filter(e => e.s === "gym").map(e => [e.t, e.n]), run: W.run || null, ended: W.ended || {}, on: true } }))).text());
    C.zone(OFF); const S = { cfg, run: W.run || null, ended: W.ended || {} }; r.signals.forEach(s => { ack = Math.max(ack, s.id); C.applySignal(S, s); }); W.run = S.run; W.ended = S.ended; return r;
  };
  W.drink = async (n, s = "tap") => { W.log.push({ t: now, n, s }); await W.sync(); };
  W.signal = p => srv.fetch(req("https://w/s/K/" + p));
  W.set = h => { now = typeof h === "number" ? h : at(h); }; W.at = at; W.time = time; W.srv = srv;
  /* let time pass until h, waking the server when it asked to be woken; onAlert is you, reacting */
  W.until = async (h, onAlert) => { const end = typeof h === "number" ? h : at(h); while (alarm !== null && alarm <= end) { now = Math.max(now, alarm); alarm = null; const n = W.lock.length; await srv.alarm(); if (onAlert) for (const a of W.lock.slice(n)) await onAlert(a); } now = end; };
  W.begin = async h => { await ready; W.set(h); await W.sync({ sub: { endpoint: "https://web.push.apple.com/x", keys: {} }, hevy: "k" }); W.lock.length = 0; return W; };
  return W;
}
const asks = a => +(/^Take (\d+)/.exec(a.title) || [])[1] || 0, does = W => async a => { await W.drink(asks(a)); };
const list = [], ok = (name, f) => list.push([name, f]);

ok("a real day: study in the morning, gym in the evening", async () => {
  const W = await world().begin("07:00"); let skip = 0;
  await W.until("10:05", does(W));
  await W.signal("start/study"); assert.equal(W.lock.at(-1).title, "Study time");
  for (const h of ["10:20", "10:38", "10:55"]) { await W.until(h, does(W)); await W.signal("nudge/study?n=10"); assert.equal(asks(W.lock.at(-1)), 5); await W.drink(5, "study"); }
  assert.match(W.lock.at(-1).body, /^30 questions so far/);
  assert(!W.lock.some(a => a.tag === "sips" && a.t > W.at("10:05") && a.t < W.at("10:56"))); await W.signal("stop/study");
  await W.until("17:20", async a => { if (++skip % 3) await W.drink(asks(a)); });
  const n = W.lock.length; await W.signal("start/gym"); assert.equal(W.lock.length, n + 1);
  for (const h of ["17:26", "17:33", "17:47", "17:58", "18:12"]) { await W.until(h); await W.signal("start/gym"); }
  const mid = W.lock.slice(n + 1); assert(mid.length >= 1 && mid.length <= 3 && mid.every(a => a.title === "Sip before the next set"), "mid workout: " + mid.length);
  W.hevy = [{ id: "a", start_time: new Date(W.at("17:21")).toISOString(), end_time: new Date(W.at("18:31")).toISOString(), exercises: [{ sets: Array(17).fill({}) }] }];
  await W.until("18:36"); const d = W.lock.at(-1); assert.equal(d.title, "Drank 17 sips?"); assert(d.t - W.at("18:31") <= 4 * MIN);
  await W.sync(); await W.drink(17, "gym"); await W.until("23:00", does(W));
  const by = W.log.reduce((a, e) => a + e.n, 0); say("  " + W.lock.length + " alerts, " + by + " sips"); assert(by >= 74); assert(!W.lock.some(a => /Already drank/.test(a.body))); assert.match(W.lock.at(-1).body, /This finishes the day/); });
ok("not answering 'Drank 17 sips?' isn't followed by a catch-up alert minutes later", async () => {
  const W = await world().begin("16:30"); await W.until("17:20", does(W)); await W.signal("start/gym"); await W.until("17:30"); await W.signal("start/gym");
  W.hevy = [{ id: "a", start_time: new Date(W.at("17:21")).toISOString(), end_time: new Date(W.at("18:05")).toISOString(), exercises: [{ sets: Array(17).fill({}) }] }];
  await W.until("18:34"); assert.equal(W.lock.at(-1).title, "Drank 17 sips?"); });
ok("push service down for 12 minutes: the alert arrives late, once", async () => {
  const W = await world().begin("08:00"); W.down = true; await W.until("08:22"); assert.equal(W.lock.length, 0); W.down = false; await W.until("08:59"); assert.equal(W.lock.length, 1); assert(W.lock[0].t <= W.at("08:23")); });
ok("down for hours: old alerts are dropped, not dumped on you", async () => {
  const W = await world().begin("08:00"); W.down = true; await W.until("11:50"); W.down = false; await W.until("12:09"); assert.equal(W.lock.length, 0); await W.until("12:11"); assert.equal(W.lock.length, 1); });
ok("phone never opened for two days: still one alert an hour, counts start fresh", async () => {
  const W = await world().begin("20:00"); await W.until(W.at("23:00") + 48 * 60 * MIN);
  const day = {}; W.lock.forEach(a => { C.zone(OFF); const k = C.key(a.t); (day[k] = day[k] || []).push(a); }); const v = Object.values(day); assert.equal(v[1].length, 14); assert.equal(v[2].length, 14); assert.match(v[2][0].body, /^First of the day/); });
ok("nothing at night, ever", async () => {
  const W = await world().begin("07:00"); await W.signal("start/study"); await W.until(W.at("12:00") + 48 * 60 * MIN); assert(W.lock.filter(a => a.tag === "sips").every(a => { const h = W.time(a.t); return h >= "08:00" && h <= "22:00"; })); });
ok("lost alerts are counted, and one arriving clears the count", async () => {
  const W = await world().begin("08:00"); W.offline = true; await W.until("10:30"); W.offline = false; assert.equal((await W.sync()).lost, 3); await W.until("11:11"); assert.equal((await W.sync()).lost, 0); });
ok("done early means silence", async () => {
  const W = await world().begin("08:00"); await W.drink(75); await W.until("23:00"); assert.equal(W.lock.length, 0); });
ok("Hevy left open the whole workout: at most one hourly alert, and the sets still come in", async () => {
  const W = await world().begin("16:30"); await W.until("17:20", does(W)); const n = W.lock.length; await W.signal("start/gym");
  W.hevy = [{ id: "a", start_time: new Date(W.at("17:21")).toISOString(), end_time: new Date(W.at("18:40")).toISOString(), exercises: [{ sets: Array(20).fill({}) }] }];
  await W.until("18:59"); const t = W.lock.slice(n).map(a => a.title); assert.equal(t[0], "Gym time"); assert.equal(t.at(-1), "Drank 20 sips?"); assert(t.length <= 3, t.join()); });
ok("setup late in the evening: a small goal, no flood", async () => {
  const c = cfg.from; cfg.from = world().at("20:30"); const W = await world().begin("20:30"); await W.until("23:30"); cfg.from = c; assert(W.lock.length <= 2 && W.lock.every(a => asks(a) <= 12)); });

(async () => { for (const [name, f] of list) { say("\n" + name); await f(); console.log("ok  " + name); } console.log("ALL PASS " + list.length); })().catch(e => { console.error(e); process.exit(1); });

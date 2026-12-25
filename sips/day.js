/* node sips/day.js [-v]: lives whole days against the real alert server code with a fake clock, and reads the lock screen.
   -v prints every alert. Use it to judge the alerts as the person getting them, not only as code. */
const fs = require("fs"), assert = require("assert"), C = require("./worker/src/core.js"), V = require("./worker/src/voice.js"), say = process.argv.includes("-v") ? console.log : () => {};
const src = fs.readFileSync(__dirname + "/worker/src/index.js", "utf8").replace(/^import .*$/gm, "").replace("export default", "const worker =").replace("export class", "class") + "\nreturn Sips;";
const MIN = 60000, TOK = "t".repeat(32), DAY = "2026-03-10", OFF = -180;
const CFG = { goal: 3, sip: 40, every: 60, wake: "08:00", sleep: "23:00", voice: "plain", ties: [{ id: "gym", type: "count", name: "Gym", unit: "set", per: 1, sips: 1, quiet: 90 }, { id: "study", type: "count", name: "Study", unit: "question", per: 2, sips: 1, quiet: 60 }] };

function world(o = {}) {
  let now, alarm = null; const cfg = JSON.parse(JSON.stringify(CFG)), W = { cfg, log: [], lock: [], hevy: [], down: false, offline: false, ...o };
  class Clock extends Date { static now() { return now; } }
  const at = h => { C.zone(OFF); const t = C.at(o.day || DAY, C.mins(h)); return t; };
  const send = async (k, s, d) => { if (W.down) return { ok: false, status: 503, text: async () => "" }; if (!W.offline) { W.lock.push({ t: now, ...d }); await srv.fetch(req(d.seen)); say("  " + time(now) + "  " + d.title + " | " + d.body); } return { ok: true, status: 201 }; };
  const req = (u, b) => ({ url: u, headers: { get: h => h === "authorization" ? "Bearer " + TOK : null }, json: async () => JSON.parse(JSON.stringify(b)) });
  const fetch = async () => ({ ok: true, status: 200, json: async () => ({ workouts: W.hevy.filter(w => Date.parse(w.end_time) <= now) }) });
  const time = t => { C.zone(OFF); return C.hm(t); };
  const Sips = new Function("DurableObject", "C", "V", "Math", "newKeys", "send", "Date", "fetch", "setTimeout", "console", src)(
    class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, C, V, Object.assign(Object.create(Math), { max: Math.max, min: Math.min, round: Math.round, random: () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; } }), async () => ({ pub: "p" }), send, Clock, fetch, f => f(), { error() {} });
  const disk = new Map(); let ready; const srv = new Sips({ blockConcurrencyWhile: f => { ready = f(); }, storage: { get: async k => disk.get(k), put: async (k, v) => { disk.set(k, JSON.parse(JSON.stringify(v))); }, list: async o => new Map([...disk].filter(e => e[0].startsWith(o.prefix))), delete: async l => l.forEach(k => disk.delete(k)), setAlarm: async t => { alarm = t; }, deleteAlarm: async () => { alarm = null; } } }, {});
  let ack = 0; W.tolls = [];
  W.api = async b => JSON.parse(await (await srv.fetch(req("https://w/api", b))).text());
  /* what the app sends */
  W.sync = async x => {
    if (W.offline) return; C.zone(OFF); const k = C.key(now), L = W.log.filter(e => C.key(e.t) === k);
    const r = JSON.parse(await (await srv.fetch(req("https://w/api", { sig: "K", ack, ...x, state: { cfg, offset: OFF, tz: W.tz || "America/Sao_Paulo", day: k, done: L.reduce((a, e) => a + e.n, 0), at: now, last: Math.max(0, ...L.map(e => e.t)), gym: L.filter(e => e.s === "gym").map(e => [e.t, e.n]), run: W.run || null, ended: W.ended || {}, on: true } }))).text());
    C.zone(OFF); const S = { cfg, run: W.run || null, ended: W.ended || {} }; W.reply = r; r.signals.forEach(s => { ack = Math.max(ack, s.id); (s.l || []).forEach(t => { if (!W.tolls.includes(t)) W.tolls.push(t); }); C.applySignal(S, s); }); W.run = S.run; W.ended = S.ended; return r;
  };
  W.drink = async (n, s = "tap") => { W.log.push({ t: now, n, s }); C.zone(OFF); C.alive({ cfg }, now, true); await W.sync(); };
  W.signal = p => srv.fetch(req("https://w/s/K/" + p));
  W.set = h => { now = typeof h === "number" ? h : at(h); }; W.at = at; W.time = time; W.srv = srv;
  /* let time pass until h, waking the server when it asked to be woken; onAlert is you, reacting */
  W.until = async (h, onAlert) => { const end = typeof h === "number" ? h : at(h); while (alarm !== null && alarm <= end) { now = Math.max(now, alarm); alarm = null; const n = W.lock.length; await srv.alarm(); if (onAlert) for (const a of W.lock.slice(n)) await onAlert(a); } now = end; };
  W.begin = async h => { await ready; W.set(h); await W.sync({ sub: { endpoint: "https://web.push.apple.com/x", keys: {} }, hevy: "k" }); W.lock.length = 0; return W; };
  return W;
}
const asks = a => +(/^Take (\d+)/.exec(a.title) || [])[1] || 0, does = W => async a => { await W.drink(asks(a)); }, tap = W => async a => { if (a.log) await W.drink(a.log.n, a.log.s); };
const next = (W, n) => W.at("00:00") + n * 1440 * MIN, sum = (W, k) => W.log.filter(e => { C.zone(OFF); return C.key(e.t) === k; }).reduce((a, e) => a + e.n, 0);
let seed = 7;
const list = [], ok = (name, f) => list.push([name, f]);

ok("a real day: study in the morning, gym in the evening", async () => {
  const W = await world().begin("07:00"); let skip = 0;
  await W.until("10:05", does(W));
  await W.signal("start/study"); assert.equal(W.lock.at(-1).title, "Study time");
  for (const h of ["10:20", "10:38", "10:55"]) { await W.until(h, does(W)); await W.signal("nudge/study?n=10"); assert.equal(asks(W.lock.at(-1)), 5); await W.drink(5, "study"); }
  assert.match(W.lock.at(-1).body, /30 questions so far\.$/);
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
  const day = {}; W.lock.forEach(a => { C.zone(OFF); const k = C.key(a.t); (day[k] = day[k] || []).push(a); }); const v = Object.values(day); assert.equal(v[1].length, 14); assert.equal(v[2].length, 14); assert.match(v[2][0].body, /First of the day/); });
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
  const c = CFG.from; CFG.from = world().at("20:30"); const W = await world().begin("20:30"); await W.until("23:30"); CFG.from = c; assert(W.lock.length <= 2 && W.lock.every(a => asks(a) <= 12)); });

ok("a whole day answered only by tapping the lock screen", async () => {
  const W = await world().begin("07:00"); await W.until("17:20", tap(W)); let i = W.lock.length; await W.signal("start/gym"); assert(!W.lock.at(-1).log);
  for (const h of ["17:30", "17:52", "18:15"]) { await W.until(h); await W.signal("start/gym"); for (; i < W.lock.length; i++) await tap(W)(W.lock[i]); }
  W.hevy = [{ id: "a", start_time: new Date(W.at("17:21")).toISOString(), end_time: new Date(W.at("18:31")).toISOString(), exercises: [{ sets: Array(17).fill({}) }] }];
  await W.until("23:00", tap(W)); const gym = W.log.filter(e => e.s === "gym").reduce((a, e) => a + e.n, 0); assert.equal(gym, 17); assert(sum(W, DAY) >= 75, "sips " + sum(W, DAY));
  assert.equal(new Set(W.lock.filter(a => a.log).map(a => a.log.key)).size, W.lock.filter(a => a.log).length); });
ok("sleeping in: nothing before the alarm, nothing missed, and the goal still fits", async () => {
  const W = await world().begin("20:00"), d2 = next(W, 1), d3 = next(W, 2); await W.until("23:30", does(W)); await W.until(d2 + 480 * MIN); await W.signal("wake"); await W.until(d2 + 1410 * MIN, does(W));
  const n = W.lock.length; await W.until(d3 + 585 * MIN); assert.equal(W.lock.length, n, "buzzed while asleep"); await W.signal("wake"); await W.until(d3 + 1410 * MIN, does(W));
  const day = W.lock.slice(n); assert.equal(W.time(day[0].t), "09:55"); assert(/First of the day/.test(day[0].body), day[0].body); assert(day.every(a => !a.missed)); assert.equal(sum(W, C.addDays(DAY, 2)), 75); });
ok("no alarm that morning: it starts 2 hours after the usual time", async () => {
  const W = await world().begin("08:00"), d2 = next(W, 1); await W.signal("wake"); await W.until("23:30", does(W)); const n = W.lock.length; await W.until(d2 + 700 * MIN); assert.equal(W.time(W.lock[n].t), "10:10"); });
ok("up at 05:30 for an early gym: water starts then", async () => {
  const W = await world().begin("08:00"), d2 = next(W, 1); await W.signal("wake"); await W.until("23:30", does(W)); const n = W.lock.length; await W.until(d2 + 330 * MIN); await W.signal("wake"); await W.until(d2 + 345 * MIN); assert.equal(W.time(W.lock[n].t), "05:40"); });
ok("three alarms in a row: one start, no pile of missed sips", async () => {
  const W = await world().begin("08:00"), d2 = next(W, 1); await W.signal("wake"); await W.until("23:30", does(W)); const n = W.lock.length;
  for (const x of [420, 429, 438]) { await W.until(d2 + x * MIN); await W.signal("wake"); } await W.until(d2 + 520 * MIN); assert.deepEqual(W.lock.slice(n).map(a => W.time(a.t) + " " + a.missed), ["07:28 0", "08:28 5"]); });
ok("going to bed early: silence until the next alarm", async () => {
  const W = await world().begin("08:00"), d2 = next(W, 1); await W.signal("wake"); await W.until("20:30"); const n = W.lock.length; await W.signal("sleep"); await W.until(d2 + 460 * MIN); assert.equal(W.lock.length, n); await W.signal("wake"); await W.until(d2 + 471 * MIN); assert.equal(W.lock.length, n + 1); });
/* the phone's side: the real sw.js with a pretend lock screen. wait: how slow the phone is at listing what's on it */
function phone(wait) {
  const on = {}, lock = [], reg = { getNotifications: () => new Promise(r => setTimeout(() => r(lock.slice()), wait)), showNotification: async (title, o) => { const n = { title, tag: o.tag, data: o.data, close() { const i = lock.indexOf(n); if (i >= 0) lock.splice(i, 1); } }; lock.push(n); } };
  const self = { addEventListener: (k, f) => { on[k] = f; }, location: { origin: "x" }, navigator: {}, registration: reg, clients: { matchAll: async () => [], openWindow: async () => {} } };
  new Function("self", "caches", "fetch", fs.readFileSync(__dirname + "/sw.js", "utf8"))(self, {}, async () => {});
  return { lock, push: d => { let p; on.push({ data: { json: () => d }, waitUntil: x => { p = x; } }); return p; } };
}
ok("a slow phone clears the old alert, never the new one", async () => { for (const wait of [0, 700]) {
  const P = phone(wait); await P.push({ title: "old", tag: "a" }); await new Promise(r => setTimeout(r, 300)); await P.push({ title: "new", tag: "a" }); await new Promise(r => setTimeout(r, 400));
  assert.equal(P.lock.at(-1) && P.lock.at(-1).title, "new", "the new alert is gone, slow by " + wait); if (!wait) assert.equal(P.lock.length, 1); } });

/* opens an app every few minutes from a to b */
const scroll = async (W, a, b, step, on) => { for (let t = a; t <= b; t += step * MIN) { await W.until(t, on); const n = W.lock.length; await W.signal("toll"); if (on) for (const x of W.lock.slice(n)) await on(x); } };
ok("scrolling all day: a sip at most every 20 minutes, and never piled on an hourly alert", async () => {
  const W = await world().begin("07:00"); await scroll(W, W.at("07:01"), W.at("23:59"), 4, tap(W));
  const T = W.lock.filter(a => a.tag === "toll"), H = W.lock.filter(a => a.tag === "sips"); assert(T.length > 12, "tolls " + T.length); assert(H.length > 6);
  T.forEach((a, i) => { assert.equal(a.title, "1 sip first"); assert.match(a.body, /\d+ of 75 done, (none|\d+) missed\./); assert(!i || a.t - T[i - 1].t >= 20 * MIN); const h = W.time(a.t); assert(h >= "08:00" && h < "22:00", h);
    assert(!H.some(x => a.t - x.t < 10 * MIN && a.t >= x.t || x.t - a.t < 3 * MIN && x.t >= a.t)); });
  assert(sum(W, DAY) >= 75 && sum(W, DAY) < 80); });
ok("tolls nobody tapped reach the phone once each, to ask about later", async () => {
  const W = await world().begin("09:00"); await scroll(W, W.at("09:00"), W.at("11:00"), 5); await W.sync(); await scroll(W, W.at("11:05"), W.at("12:00"), 5); await W.sync(); await W.sync();
  assert.deepEqual(W.tolls, W.lock.filter(a => a.tag === "toll").map(a => a.t)); assert(W.tolls.length >= 5); });
ok("no toll at the gym, while studying, at night or once you're done", async () => {
  const W = await world().begin("16:00"), n = () => W.lock.filter(a => a.tag === "toll").length; await W.signal("start/gym"); await W.until("16:10"); await W.signal("start/gym"); await scroll(W, W.at("16:12"), W.at("17:00"), 6); assert.equal(n(), 0);
  await W.drink(75); await scroll(W, W.at("19:00"), W.at("20:00"), 6); assert.equal(n(), 0); const m = W.at("00:30") + 1440 * MIN; await scroll(W, m, m + 120 * MIN, 9); assert.equal(n(), 0); });
ok("scrolling in bed starts the day, but not before the usual time", async () => {
  const W = await world().begin("08:00"), d2 = next(W, 1); await W.signal("wake"); await W.until("23:30", does(W)); const n = W.lock.length; await scroll(W, d2 + 400 * MIN, d2 + 470 * MIN, 10); assert.equal(W.lock.length, n);
  await scroll(W, d2 + 500 * MIN, d2 + 505 * MIN, 10); assert.equal(W.lock[n].title, "1 sip first"); await W.until(d2 + 515 * MIN); assert.equal(W.time(W.lock[n + 1].t), "08:30"); });
ok("200 app openings don't lock out the gym", async () => { const W = await world().begin("08:00"); await scroll(W, W.at("08:00"), W.at("16:00"), 1); await W.signal("start/gym"); assert.equal(W.lock.at(-1).title, "Gym time"); });
ok("leaving home: asks about the bottle once, not at night or when you're done", async () => {
  const W = await world().begin("09:00"), n = () => W.lock.filter(a => a.tag === "leave").length; await W.drink(10); await W.signal("leave"); assert.equal(W.lock.at(-1).title, "Got your bottle?"); assert.match(W.lock.at(-1).body, / 65 sips to go today\.$/); assert(!W.lock.at(-1).log);
  await W.until("09:20"); await W.signal("leave"); assert.equal(n(), 1); await W.until("13:00"); await W.signal("leave"); assert.equal(n(), 2); await W.until("22:30"); await W.signal("leave"); assert.equal(n(), 2); });
ok("the toll leaves an unanswered alert alone, the next hourly one clears both", async () => { const P = phone(0), t = () => P.lock.map(n => n.tag).join();
  await P.push({ title: "a", tag: "sips" }); await P.push({ title: "b", tag: "toll" }); assert.equal(t(), "sips,toll"); await P.push({ title: "c", tag: "toll" }); assert.equal(t(), "sips,toll"); await P.push({ title: "d", tag: "leave" }); assert.equal(t(), "sips,toll,leave"); await P.push({ title: "e", tag: "sips" }); assert.equal(t(), "sips"); });
ok("the cactus learns which tone you answer, and never drops the numbers", async () => {
  let good = 0; for (let r = 1; r <= 8; r++) { seed = r * 7919; const W = await world(); W.cfg.voice = "auto"; await W.begin("07:00"); const who = a => Object.keys(V.SAY).find(k => Object.values(V.SAY[k]).flat().some(l => a.body.startsWith(l))) || "plain";
    await W.until(W.at("07:00") + 14 * 1440 * MIN, async a => { if (who(a) === "dramatic") await W.drink(asks(a)); });
    const H = W.lock.filter(a => a.tag === "sips"), late = H.slice(-60), d = late.filter(a => who(a) === "dramatic").length / 60; if (d > .5) good++;
    H.forEach((a, i) => { assert.match(a.body, /\d+ of 75 done, (none|\d+) missed\.|First of the day, 75 to go\./); const l = a.body.split(/ \d+ of 75| First of/)[0]; if (who(a) !== "plain") assert(!H.slice(Math.max(0, i - 3), i).some(b => b.body.startsWith(l)), "repeated: " + l); });
    say("  dramatic in the last 60: " + Math.round(d * 100) + "%  " + JSON.stringify(W.srv.d.voice)); }
  assert(good >= 7, "learned in " + good + " of 8"); });
ok("a toll sip alone doesn't count as answering the hourly alert", async () => { const W = await world().begin("08:00"); await W.until("08:11"); await W.until("08:31"); await W.signal("toll"); await tap(W)(W.lock.at(-1)); await W.until("09:11"); assert.deepEqual(W.srv.d.voice.plain, [1, 0]); await W.drink(6); assert.deepEqual(W.srv.d.voice.plain, [2, 1]); });
ok("backup: a year goes up, changes follow, and all of it comes back", async () => {
  const W = await world().begin("08:00"), days = {}; for (let i = 1; i <= 400; i++) days[C.addDays(DAY, -i)] = [{ t: i, n: 75, s: "tap" }];
  let r = await W.api({ bak: { m: { v: 1, won: { a: 1 } }, d: days, all: true } }); assert.equal(r.bak.n, 400); r = await W.api({ bak: { m: { v: 1, won: { a: 1, b: 1 } }, d: { [DAY]: [{ t: 1, n: 5, s: "tap" }] } } }); assert.equal(r.bak.n, 401);
  r = await W.api({ bak: { m: { v: 1, won: {} }, d: { [DAY]: [], junk: [1] } } }); assert.equal(r.bak.n, 401); r = await W.api({ restore: true }); assert.deepEqual(r.days, { ...days, [DAY]: [] }); assert.deepEqual(r.meta, { v: 1, won: {} }); assert.equal(r.sig, "K");
  r = await W.api({ bak: { m: { v: 1 }, d: { [DAY]: [] }, all: true } }); assert.equal(r.bak.n, 1); assert.deepEqual(Object.keys((await W.api({ restore: true })).days), [DAY]); });

(async () => { let n = 0; for (const voice of ["plain", "auto"]) { CFG.voice = voice; say("\n==== " + voice); for (const [name, f] of list) { if (voice === "auto" && /tone you answer|toll sip alone/.test(name)) continue; seed = 7; say("\n" + name); await f(); n++; console.log("ok  " + name); } } console.log("ALL PASS " + n); })().catch(e => { console.error(e); process.exit(1); });

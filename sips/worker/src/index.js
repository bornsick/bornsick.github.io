/* Sips alerts: one private object that knows today's sips and sends the next alert on time.
   /api   the phone, with its secret token (the first phone to connect owns the server)
   /s/KEY signals from Shortcuts or Claude. This key can say what you're doing, never read.
          Every alert also reports back here when it lands, so Sips can tell you if they stop landing.
   Hevy has no "workout started" event, so opening Hevy starts the session and we ask Hevy when it's finished. */
import { DurableObject } from "cloudflare:workers";
import C from "./core.js";
import V from "./voice.js";
import { newKeys, send } from "./push.js";

const TOLL_EVERY = 20 * 60000, LEAVE_EVERY = 2 * 36e5, ANSWER = 30 * 60000;
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,OPTIONS", "cache-control": "no-store" };
const out = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "content-type": "application/json" } });
const PUSH = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    const p = new URL(req.url).pathname;
    if (p === "/") return new Response("Sips alerts is running. Copy this page's address into Sips.");
    if (p !== "/api" && !p.startsWith("/s/")) return out({ error: "not found" }, 404);
    if (+req.headers.get("content-length") > (p === "/api" ? 4e6 : 6e4)) return out({ error: "too big" }, 413);
    return env.SIPS.get(env.SIPS.idFromName("me")).fetch(req);
  }
};

export class Sips extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => { this.d = (await ctx.storage.get("d")) || { signals: [], n: 0, used: {}, seen: [] }; const d = this.d; d.heard = d.heard || {}; d.voice = d.voice || {}; d.lines = d.lines || []; });
  }
  get poll() { return +this.env.TEST_POLL || 4 * 60000; } /* how often to ask Hevy during a gym session */
  save() { return this.ctx.storage.put("d", this.d); }
  /* the phone's time zone, right on both sides of a clock change */
  zone() {
    const S = this.d.state; let f;
    try { f = new Intl.DateTimeFormat("en-US", { timeZone: S.tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }); } catch (e) {}
    C.zone(f && S.tz ? ms => {
      const p = {}; for (const x of f.formatToParts(ms)) p[x.type] = +x.value;
      return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 60000) * 60000) / 60000);
    } : S.offset);
  }

  async fetch(req) {
    const p = new URL(req.url).pathname;
    try { return p === "/api" ? await this.api(req) : await this.signal(p.split("/").slice(2), req); }
    catch (e) { console.error(e); return out({ error: "bad request" }, 400); }
  }

  async api(req) {
    const d = this.d, tok = (req.headers.get("authorization") || "").replace("Bearer ", "");
    if (tok.length < 20) return out({ error: "no token" }, 401);
    if (d.token && d.token !== tok) return out({ error: "taken" }, 403);
    const b = await req.json();
    if (b.restore) return d.token ? out(await this.restore()) : out({ error: "empty" }, 404);
    if (!d.token) { d.token = tok; d.keys = await newKeys(); }
    d.origin = new URL(req.url).origin;
    if (b.sig) d.sig = String(b.sig);
    if (b.sub !== undefined) {
      if (b.sub && !PUSH.test(new URL(b.sub.endpoint).hostname) && b.sub.endpoint.indexOf(this.env.TEST_PUSH || "\0")) return out({ error: "bad push address" }, 400);
      d.sub = b.sub; d.dead = false; d.out = [];
    }
    if (b.ack) d.signals = d.signals.filter(s => s.id > b.ack);
    /* two updates can cross on the way: the newer one wins */
    if (b.state && !(d.state && b.state.at < d.state.at && d.state.at - b.state.at < 60000)) {
      d.state = b.state;
      this.heeded(b.state);
      d.signals.forEach(s => this.apply(s)); /* what the phone hasn't seen yet still counts */
    }
    if (b.hevy !== undefined) { d.hevy = String(b.hevy); d.hevyErr = ""; d.polled = 0; }
    if (b.bak) await this.keep(b.bak);
    if (d.state) await this.hevy();
    await this.next();
    let test;
    if (b.test) {
      const n = d.next, later = n && C.key(n.t) !== C.key(Date.now()), day = later && d.state.cfg.wait ? "when you wake up" : (later ? "tomorrow at " : "at ") + (n ? C.hm(n.t) : "");
      test = await this.push({ title: "Alerts are on", body: n ? "Next one " + day + ": " + n.title.toLowerCase() + "." : "This is how they look.", tag: "test" });
    }
    const late = Date.now() - (+this.env.TEST_LATE || 120000);
    return out({ v: 2, pid: d.pid || 0, arr: d.arr || 0, got: d.got || 0, lost: (d.out || []).filter(o => o.t < late).length,
       key: d.keys.pub, signals: d.signals, next: d.next ? { t: d.next.t, title: d.next.title } : null, on: !!d.sub, dead: !!d.dead, hevy: !!d.hevy, hevyErr: d.hevyErr || "", heard: d.heard, voice: d.voice, bak: d.bak || { t: 0, n: 0 }, test });
  }

  async signal([key, verb, id], req) {
    const d = this.d;
    if (!d.sig || key !== d.sig || !d.state) return out({ error: "unknown link" }, 403);
    if (verb === "seen") { /* the phone showed alert number id */
      d.arr = Math.max(d.arr || 0, +id || 0); d.got = Date.now(); d.out = (d.out || []).filter(o => o.id > d.arr);
      await this.save(); return out({ result: "ok" });
    }
    this.zone();
    const now = Date.now(), k = C.key(now), S = d.state, done = S.day === k ? S.done : 0, tie = x => S.cfg.ties.find(t => t.id === x && t.type === "count");
    if (verb === "toll") return this.toll(now, done); /* apps get opened all day, so these don't use up the daily limit */
    d.used = { [k]: (d.used[k] || 0) + 1 };
    if (d.used[k] > 300) return out({ error: "too many today" }, 429);
    if (verb === "nudge") { /* N questions or sets were just done */
      const t = tie(id), n = Math.min(100, Math.max(0, parseInt(new URL(req.url).searchParams.get("n"), 10) || 0));
      if (!t || !n) return out({ error: "use /nudge/study?n=10" }, 400);
      this.apply(this.add({ verb: "touch", tie: id, n, t: now }));
      const s = C.tieSips(t, n);
      if (s) await this.push({ title: "Take " + C.sips(s), body: "Then tap here to log " + (s === 1 ? "it" : "them") + ". " + Math.max(n, S.run ? S.run.count : 0) + " " + t.unit + "s so far.", tag: "nudge", log: { n: s, s: id } });
    } else if (verb === "start" || verb === "stop") {
      const t = tie(id); if (!t) return out({ error: "unknown habit" }, 400);
      C.expire(S, now);
      const fresh = verb === "start" && !(S.run && S.run.tie === id);
      if (verb === "start" && id === "gym") d.gymAt = now;
      if (this.apply(this.add({ verb, tie: id, t: now })) && verb === "start") {
        const gym = id === "gym", c = d.cue || { t: 0 }, going = gym && c.tie === id && now - c.t < 90 * 60000;
        const every = C.sips(t.sips) + " after every " + (t.per > 1 ? t.per + " " + t.unit + "s" : t.unit) + ".";
        if (fresh && !going) {
          d.cue = { tie: id, t: now, from: now };
          await this.push({ title: t.name + " time", body: every + (gym && d.hevy ? " No need to log them, Sips asks at the end." : " Hourly alerts are paused."), tag: "cue" });
        } else if (going && now - Math.max(c.t, S.last || 0) > 20 * 60000) { /* back in Hevy between sets, and no sip for a while */
          c.t = now;
          await this.push({ title: "Sip before the next set", body: "Then tap here to log it. " + Math.round((now - c.from) / 60000) + " min in.", tag: "cue", log: { n: t.sips, s: id } });
        }
      }
    } else if (verb === "wake" || verb === "sleep") { /* the alarm was stopped, or Sleep turned on */
      this.apply(this.add({ verb, t: now, drank: S.day === k && S.done > 0 && (S.last || 0) < now }));
    } else if (verb === "leave") { /* left home */
      d.heard.leave = now; if (C.alive(S, now)) this.add({ verb, t: now });
      if (S.on && C.fine(S, done, now) && now - (d.leftAt || 0) > LEAVE_EVERY) {
        d.leftAt = now;
        await this.push({ title: "Got your bottle?", body: "If not, grab water on the way. " + C.sips(C.status(S.cfg, k, done, now).goal - done) + " to go today.", tag: "leave" });
      }
    } else return out({ error: "unknown signal" }, 400);
    await this.next();
    return out({ result: "ok", session: S.run ? S.run.tie : null });
  }

  /* Did the last hourly alert work? Yes if at least half of what it asked for was logged within half an hour.
     One sip for the scroll toll in between doesn't count. */
  heeded(s) {
    const d = this.d, a = d.said; if (!a) return;
    const same = s.day === a.k, soon = (s.last || 0) - a.t < ANSWER;
    if (same && soon && !(s.last >= a.t && (s.done - a.done) * 2 >= a.ask)) return; /* too early to say */
    V.score(d.voice, a.tone, same && soon); d.said = null;
  }

  /* One of the apps you picked was opened: one sip first. Not if you just drank, or right around an hourly alert. */
  async toll(now, done) {
    const d = this.d, S = d.state;
    if (now - (d.tollAt || 0) < TOLL_EVERY) return out({ result: "ok" });
    const woke = C.alive(S, now), s = { verb: "toll", t: now, l: [] }, st = C.status(S.cfg, C.key(now), done, now);
    if (S.on && d.sub && C.fine(S, done, now) && now - (S.last || 0) >= TOLL_EVERY && !(d.next && d.next.t - now < 3 * 60000) && now - (d.askAt || 0) > 10 * 60000) {
      d.tollAt = now; s.l = [now];
      const v = this.tone();
      await this.push({ title: "1 sip first", body: [V.toll(v, d.lines, Math.random), C.tally(done, st.goal, st.missed), S.cfg.tapped ? "" : "Tap to log it, or tell me later."].filter(Boolean).join(" "), tag: "toll", log: { n: 1, s: "toll", key: "t" + now } });
    }
    d.heard.toll = now;
    if (woke || s.l.length) this.add(s);
    await this.next();
    return out({ result: "ok" });
  }
  tone() { const v = this.d.state.cfg.voice; return V.TONES.includes(v) ? v : V.pick(this.d.voice, Math.random); }

  /* A copy of everything on the phone, one record per day, so a deleted icon isn't the end of it. b: { m: all but the days, d: { day: sips }, all } */
  async keep(b) {
    const st = this.ctx.storage, d = this.d, ks = Object.keys(b.d || {}).filter(k => /^\d{4}-\d\d-\d\d$/.test(k));
    if (b.all) { await st.delete([...(await st.list({ prefix: "bak:" })).keys()]); d.bak = { n: 0 }; }
    d.bak = d.bak || { n: 0 };
    for (const k of ks) { if (!b.all && (await st.get("bak:" + k)) === undefined || b.all) d.bak.n++; await st.put("bak:" + k, b.d[k]); }
    if (b.m) await st.put("bakm", b.m);
    d.bak.t = Date.now();
  }
  async restore() {
    const st = this.ctx.storage, days = {}; for (const [k, v] of await st.list({ prefix: "bak:" })) days[k.slice(4)] = v;
    return { meta: (await st.get("bakm")) || null, days, sig: this.d.sig };
  }

  add(s) {
    const q = this.d.signals, l = q[q.length - 1];
    const e = { ...s, id: ++this.d.n };
    /* opening Hevy 20 times in one workout is one signal: when it began, when last, how often */
    if (l && l.verb === "start" && s.verb === "start" && l.tie === s.tie && s.t - l.t < 90 * 60000) { q.pop(); e.from = l.from || l.t; e.k = (l.k || 1) + 1; }
    if (l && l.verb === "toll" && s.verb === "toll") { q.pop(); e.l = [...l.l, ...s.l].slice(-60); }
    q.push(e); if (q.length > 100) q.shift();
    return s;
  }
  apply(s) { return C.applySignal(this.d.state, s); }

  /* Any workout finished today that we haven't counted? Then the session is over. */
  async hevy() {
    const d = this.d, S = d.state, now = Date.now();
    if (!d.hevy || now - (d.polled || 0) < this.poll - 5000) return;
    d.polled = now; this.zone();
    let j;
    try {
      const r = await fetch((this.env.TEST_HEVY || "https://api.hevyapp.com") + "/v1/workouts?page=1&pageSize=5", { headers: { "api-key": d.hevy } });
      if (r.status === 401 || r.status === 403) { d.hevyErr = "key"; d.hevy = ""; return; }
      if (!r.ok) throw r.status;
      j = await r.json(); d.hevyErr = "";
    } catch (e) { d.hevyErr = "down"; return; }
    for (const w of j.workouts || []) {
      const t = Date.parse(w.end_time), start = Date.parse(w.start_time);
      if (!t || d.seen.includes(w.id) || C.key(t) !== C.key(now)) continue;
      d.seen = [...d.seen, w.id].slice(-40);
      const n = (w.exercises || []).reduce((a, x) => a + (x.sets || []).length, 0), g = S.cfg.ties.find(x => x.id === "gym");
      if (!n || !g) continue;
      this.apply(this.add({ verb: "done", tie: "gym", n, t, start })); if (t > (d.gymAt || 0)) d.gymAt = 0;
      /* same sum as the app, so the alert and the screen agree */
      const had = (S.gym || []).reduce((a, x) => a + (x[0] >= start - 6e5 ? x[1] : 0), 0), left = C.tieSips(g, n) - had;
      if (S.on && now - t < 36e5 && left > 0)
        await this.push({ title: "Drank " + C.sips(left) + "?", body: n + (n === 1 ? " set" : " sets") + " in Hevy" + (had ? ", " + C.sips(had) + " logged" : "") + ". Tap to add " + (had ? "the rest." : "them."), tag: "cue", log: { n: left, s: "gym" } });
    }
  }

  /* Work out the next alert from what is true right now, and wake up for it. */
  async next(after = 0) {
    const d = this.d, S = d.state; d.next = null; d.poll = 0;
    if (S) {
      this.zone();
      const now = Math.max(Date.now(), after), k = C.key(now); C.expire(S, now);
      /* "Drank 15 sips?" is still waiting for an answer, so give it half an hour before asking for more */
      const asked = Math.max(0, ...d.signals.map(s => s.verb === "done" ? s.t + 30 * 60000 : 0));
      if (d.sub && S.on) d.next = C.upcoming(S.cfg, k, S.day === k ? S.done : 0, now, Math.max(C.quiet(S), asked), S.last)[0] || null;
      /* keep looking for the saved workout even if the session went quiet */
      if (d.hevy && d.gymAt && now - d.gymAt < 3 * 36e5) d.poll = Math.max(now + 1000, (d.polled || 0) + this.poll);
    }
    await this.save();
    const wake = Math.min(d.next ? d.next.t : Infinity, d.poll || Infinity);
    if (wake < Infinity) await this.ctx.storage.setAlarm(wake); else await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const d = this.d, now = Date.now(), a = d.next && d.next.t <= now + 1000 ? d.next : null;
    if (a && now < a.t + 20 * 60000) {
      const v = this.tone(), lines = d.lines.slice();
      const st = await this.push({ title: a.title, body: V.speak(a, v, lines, Math.random), missed: a.missed, tag: "sips", log: { n: a.ask, s: "tap" } });
      if (st >= 500 || st === 429) return this.ctx.storage.setAlarm(now + 60000); /* push service is down: same alert, a minute later */
      if (d.said) V.score(d.voice, d.said.tone, false); /* nobody answered the one before */
      d.said = { t: now, tone: v, ask: a.ask, k: C.key(now), done: d.state.day === C.key(now) ? d.state.done : 0 }; d.lines = lines; d.askAt = now;
    }
    if (d.poll) await this.hevy();
    await this.next(a ? a.t : 0); /* never the same one twice */
  }

  async push(data) {
    const d = this.d; if (!d.sub) return 0;
    const id = d.pid = (d.pid || 0) + 1; let st = 0;
    if (data.log) data = { ...data, log: { key: Date.now() + "." + id, ...data.log, at: Date.now() } }; /* tapping the alert logs this, once */
    for (let i = 0; i < 2; i++) {
      if (i) await new Promise(r => setTimeout(r, 1500));
      try {
        const r = await send(d.keys, d.sub, { ...data, seen: d.origin + "/s/" + d.sig + "/seen/" + id });
        st = r.status; if (!r.ok) console.error("push", st, await r.text());
      } catch (e) { st = 599; }
      if (st < 500 && st !== 429) break;
    }
    if (st === 404 || st === 410) { d.sub = null; d.dead = true; }
    else if (st < 300) d.out = [...(d.out || []), { id, t: Date.now() }].slice(-20);
    await this.save();
    return st;
  }
}

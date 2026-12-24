/* Sips alerts: one private object that knows today's sips and sends the next alert on time.
   /api   the phone, with its secret token (the first phone to connect owns the server)
   /s/KEY signals from Shortcuts or Claude. This key can start, stop, nudge and send a schedule, never read. */
import { DurableObject } from "cloudflare:workers";
import C from "./core.js";
import { newKeys, send } from "./push.js";

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,OPTIONS", "cache-control": "no-store" };
const out = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "content-type": "application/json" } });
const PUSH = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    const p = new URL(req.url).pathname;
    if (p === "/") return new Response("Sips alerts is running. Copy this page's address into Sips.");
    if (p !== "/api" && !p.startsWith("/s/")) return out({ error: "not found" }, 404);
    if (+req.headers.get("content-length") > 60000) return out({ error: "too big" }, 413);
    return env.SIPS.get(env.SIPS.idFromName("me")).fetch(req);
  }
};

export class Sips extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => { this.d = (await ctx.storage.get("d")) || { signals: [], n: 0, used: {} }; });
  }
  save() { return this.ctx.storage.put("d", this.d); }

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
    if (!d.token) { d.token = tok; d.keys = await newKeys(); }
    if (b.sig) d.sig = String(b.sig);
    if (b.sub !== undefined) {
      if (b.sub && !PUSH.test(new URL(b.sub.endpoint).hostname) && b.sub.endpoint.indexOf(this.env.TEST_PUSH || "\0")) return out({ error: "bad push address" }, 400);
      d.sub = b.sub; d.dead = false;
    }
    if (b.ack) d.signals = d.signals.filter(s => s.id > b.ack);
    if (b.state) {
      d.state = b.state;
      d.signals.forEach(s => this.apply(s)); /* what the phone hasn't seen yet still counts */
    }
    let test;
    if (b.test) test = await this.push({ title: "Sips is connected", body: "Your alerts will look like this.", tag: "test" });
    await this.next();
    return out({ key: d.keys.pub, signals: d.signals, next: d.next ? { t: d.next.t, title: d.next.title } : null, on: !!d.sub, dead: !!d.dead, test });
  }

  async signal([key, verb, id], req) {
    const d = this.d;
    if (!d.sig || key !== d.sig || !d.state) return out({ error: "unknown link" }, 403);
    C.zone(d.state.offset);
    const now = Date.now(), k = C.key(now), S = d.state, tie = x => S.cfg.ties.find(t => t.id === x && t.type === "count");
    d.used = { [k]: (d.used[k] || 0) + 1 };
    if (d.used[k] > 300) return out({ error: "too many today" }, 429);
    let msg = "ok";
    if (verb === "nudge") { /* N questions or sets were just done */
      const t = tie(id), n = Math.min(100, Math.max(0, parseInt(new URL(req.url).searchParams.get("n"), 10) || 0));
      if (!t || !n) return out({ error: "use /nudge/study?n=10" }, 400);
      const s = C.tieSips(t, n); if (S.run && S.run.tie === id) { S.run.last = now; this.add({ verb: "touch", tie: id, t: now }); }
      if (s) await this.push({ title: "Take " + C.sips(s), body: n + " " + t.unit + "s in. " + C.rule(t) + ".", ask: s, tag: "nudge" });
    } else if (verb === "start" || verb === "stop") {
      const t = tie(id); if (!t) return out({ error: "unknown habit" }, 400);
      const fresh = verb === "start" && !(S.run && S.run.tie === id && now - S.run.last < 3 * 36e5);
      if (this.apply(this.add({ verb, tie: id, t: now })) && fresh)
        await this.push({ title: t.name + " time", body: C.sips(t.sips) + " after every " + (t.per > 1 ? t.per + " " + t.unit + "s" : t.unit) + ". Hourly alerts are paused.", tag: "cue" });
    } else if (verb === "plan") {
      const plan = C.parsePlan(await req.text(), S.cfg.ties);
      if (!plan) return out({ error: "no study or gym blocks found" }, 400);
      this.apply(this.add({ verb, plan, t: now })); msg = Object.keys(plan).length + " days loaded";
    } else return out({ error: "unknown signal" }, 400);
    await this.next();
    return out({ result: msg });
  }

  add(s) {
    const q = this.d.signals, l = q[q.length - 1];
    s.id = ++this.d.n;
    if (l && l.verb === s.verb && l.tie === s.tie && s.verb !== "plan") q.pop(); /* opening Hevy 20 times is one signal */
    q.push(s); if (q.length > 100) q.shift();
    return s;
  }
  apply(s) { return C.applySignal(this.d.state, s); }

  /* Work out the next alert from what is true right now, and wake up for it. */
  async next(after = 0) {
    const d = this.d, S = d.state; d.next = null;
    if (S && d.sub && S.on) {
      C.zone(S.offset);
      const now = Math.max(Date.now(), after), k = C.key(now), r = S.run, t = r && S.cfg.ties.find(x => x.id === r.tie);
      d.next = C.plan(S.cfg, k, S.day === k ? S.done : 0, now, t ? r.last + t.quiet * 60000 : 0, S.at)[0] || null;
    }
    await this.save();
    if (d.next) await this.ctx.storage.setAlarm(d.next.t); else await this.ctx.storage.deleteAlarm();
  }

  async alarm(info) {
    const a = this.d.next;
    if (a && Date.now() < a.t + 20 * 60000) {
      const st = await this.push({ title: a.title, body: a.body, ask: a.ask, missed: a.missed, tag: "sips" });
      if (st >= 500 && info && info.retryCount < 4) throw new Error("push service " + st); /* Cloudflare retries */
    }
    await this.next(a ? a.t : 0); /* never the same one twice */
  }

  async push(data) {
    const d = this.d; if (!d.sub) return 0;
    const r = await send(d.keys, d.sub, data);
    if (r.status === 404 || r.status === 410) { d.sub = null; d.dead = true; await this.save(); }
    else if (!r.ok) console.error("push", r.status, await r.text());
    return r.status;
  }
}

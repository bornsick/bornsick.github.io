/* Web Push with WebCrypto only: VAPID (RFC 8292) and aes128gcm payloads (RFC 8291). */
const enc = new TextEncoder();
export const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const join = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

export async function newKeys() {
  const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  return { pub: b64(await crypto.subtle.exportKey("raw", k.publicKey)), jwk: await crypto.subtle.exportKey("jwk", k.privateKey) };
}

async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}

async function encrypt(sub, text) {
  const ua = unb64(sub.keys.p256dh), auth = unb64(sub.keys.auth), salt = crypto.getRandomValues(new Uint8Array(16));
  const curve = { name: "ECDH", namedCurve: "P-256" };
  const me = await crypto.subtle.generateKey(curve, true, ["deriveBits"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", me.publicKey));
  const peer = await crypto.subtle.importKey("raw", ua, curve, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: peer }, me.privateKey, 256));
  const ikm = await hkdf(auth, shared, join(enc.encode("WebPush: info\0"), ua, pub), 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const iv = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, join(enc.encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, 65]), pub, body);
}

export async function send(keys, sub, data) {
  const url = new URL(sub.endpoint), part = o => b64(enc.encode(JSON.stringify(o)));
  const head = part({ typ: "JWT", alg: "ES256" }) + "." + part({ aud: url.origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: "https://bornsick.github.io" });
  const k = await crypto.subtle.importKey("jwk", keys.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const jwt = head + "." + b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, enc.encode(head)));
  return fetch(url, { method: "POST", body: await encrypt(sub, JSON.stringify(data)), headers: {
    authorization: "vapid t=" + jwt + ", k=" + keys.pub, "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "1800", urgency: "high" } });
}

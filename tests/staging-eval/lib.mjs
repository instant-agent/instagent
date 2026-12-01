// Staging eval client (11-26). Talks to neu.rip's test path the way a real browser does, as sim accounts
// (QUIET_SENDERS: their knocks are recorded, never pushed) or as a stand-in for an imported real person
// (effects written to the trace, never delivered). Keys come only from the environment (GitHub secrets):
//   STAGING_OPS_KEY   relink-relay-staging ops key   (stand-in, resets, withdraw checks)
//   TESTENV_CODE      test environment code           (stand-in sessions)
//   NR_INVITE_KEY     neu.rip invite signing key      (sim sign-in links)
import { createHmac, randomBytes } from "node:crypto";
import http from "node:http";
import tls from "node:tls";
import https from "node:https";

export const RELAY = process.env.STAGING_RELAY || "https://relink-relay-staging.luckily-app.workers.dev";

// workers.dev is unreachable from mainland China without a proxy; GitHub runners need none. When HTTPS_PROXY is set
// (and Node can't use it on its own), relay calls tunnel through it with CONNECT.
const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy || "";
export async function rfetch(url, opt = {}) {
  if (!PROXY || process.env.NODE_USE_ENV_PROXY === "1" && Number(process.versions.node.split(".")[0]) >= 24) return fetch(url, opt);
  const u = new URL(url), p = new URL(PROXY);
  const sock = await new Promise((ok, no) => {
    const r = http.request({ host: p.hostname, port: p.port || 80, method: "CONNECT", path: `${u.hostname}:443` });
    r.on("connect", (res, s) => (res.statusCode === 200 ? ok(s) : no(new Error(`proxy CONNECT ${res.statusCode}`)))); r.on("error", no); r.end();
  });
  return new Promise((ok, no) => {
    const req = https.request({ host: u.hostname, path: u.pathname + u.search, method: opt.method || "GET", headers: opt.headers || {},
      createConnection: () => tls.connect({ socket: sock, servername: u.hostname }) }, (res) => {
      const chunks = []; res.on("data", (c) => chunks.push(c)); res.on("end", () => {
        const buf = Buffer.concat(chunks).toString("utf8"); const h = res.headers;
        ok({ status: res.statusCode, headers: { get: (k) => { const v = h[k.toLowerCase()]; return Array.isArray(v) ? v.join(", ") : v ?? null; }, getSetCookie: () => [].concat(h["set-cookie"] || []) },
          text: async () => buf, json: async () => JSON.parse(buf || "{}") });
      });
    });
    req.on("error", no); if (opt.body) req.write(opt.body); req.end();
  });
}
const env = (k) => { const v = process.env[k]; if (!v) throw new Error(`missing ${k} (set it as a GitHub secret)`); return v; };
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) staging-eval";
export const FORBIDDEN = new Set(["yipeng"]);          // the owner himself: never played, never asked

// ---- a cookie-keeping browser ------------------------------------------------------------------
class Browser {
  constructor() { this.jar = new Map(); }
  cookie() { return [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "); }
  keep(res) {
    for (const c of res.headers.getSetCookie?.() || []) { const [kv] = c.split(";"); const i = kv.indexOf("="); if (i > 0) this.jar.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim()); }
  }
  async go(url, opt = {}) {
    let u = url, res;
    for (let hop = 0; hop < 6; hop++) {
      const req = { ...opt, redirect: "manual", headers: { "User-Agent": UA, ...(this.jar.size ? { Cookie: this.cookie() } : {}), ...(opt.headers || {}) } };
      try { res = await fetch(u, req); } catch { await new Promise((r) => setTimeout(r, 3000)); res = await fetch(u, req); }   // one retry on a network blip
      this.keep(res);
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { u = new URL(res.headers.get("location"), u).toString(); opt = { headers: opt.headers }; continue; }
      return res;
    }
    return res;
  }
}

async function ndjson(res) {
  const out = []; const text = await res.text();
  for (const l of text.split("\n")) { const s = l.trim(); if (!s) continue; try { out.push(JSON.parse(s)); } catch { out.push({ raw: s.slice(0, 300) }); } }
  return out;
}

// what one turn produced, in a stable shape
export function digest(lines) {
  const parts = lines.filter((m) => m.type === "part" && (m.text || "").trim()).map((m) => m.text.trim());
  // the turn's own reply after any parts (what waited for them goes out first as parts; the reply to what they said follows)
  const r = lines.find((m) => m.type === "reply" && (m.reply || "").trim());
  // only its paragraphs not already streamed, as the page shows it (aaa60177): the reply repeats the intro and the "N more"
  // line the parts carried (11-27, the live check read every intro twice)
  if (r) { const seen = new Set(parts.flatMap((p) => p.split(/\n{2,}/).map((x) => x.trim()))); for (const x of r.reply.split(/\n{2,}/).map((y) => y.trim()).filter(Boolean)) if (!seen.has(x)) { parts.push(x); seen.add(x); } }
  const trace = lines.find((m) => m.type === "trace") || {};
  const cards = lines.find((m) => m.cards)?.cards || null;
  const knocks = [];
  for (const s of trace.steps || []) for (const c of s.calls || []) if (c.tool === "knock") {
    let a = {}; try { a = typeof c.args === "string" ? JSON.parse(c.args) : c.args || {}; } catch { /* keep empty */ }
    knocks.push(a.to || a.handle || a.who || a.target || null);
  }
  for (const e of trace.effects || []) if (/knock/i.test(e.kind || e.type || "")) knocks.push(e.to || e.handle || null);
  return { reply: parts.join("\n"), exit: trace.exit || null, judge: trace.judge || null, find: trace.find || null, cards, knocks: knocks.filter(Boolean),
    sent: /\b(Sent to|I've sent|已送达|已发送)\b/.test(parts.join("\n")), trace };
}

// ---- sim accounts: signed in through the neu.rip test link, claimed with their wanted code -------
function inviteLink(handle) {
  const who = `h${handle}.${randomBytes(3).toString("hex").slice(0, 4)}`;       // --test --new: a fresh device each time
  const sig = createHmac("sha256", env("NR_INVITE_KEY")).update(`nr-invite-v1:${who}`).digest().subarray(0, 12).toString("base64url");
  return `https://${handle}.neu.rip/t/${who}.${sig}`;
}

export async function admin(path, body) {
  const r = await rfetch(RELAY + path, { method: "POST", headers: { "content-type": "application/json", "x-relay-key": env("STAGING_OPS_KEY"), "User-Agent": UA }, body: JSON.stringify(body || {}) });
  const t = await r.text(); try { return JSON.parse(t || "{}"); } catch { return { status: r.status, raw: t.slice(0, 300) }; }
}

// claim code of a qa-sim-* account, derived from the ops key so it never needs storing (create-sims.mjs sets it)
export function simCode(handle) {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const d = createHmac("sha256", env("STAGING_OPS_KEY")).update(`qa-sim-code:${handle}`).digest();
  return "QS" + [...d.subarray(0, 8)].map((x) => A[x % A.length]).join("");
}

export class Sim {
  // the six named sims have their own address (<handle>.neu.rip, profiles.js); qa-sim-* accounts sign in on www.neu.rip
  // through the test path and claim with their code
  constructor(handle, node) {
    this.handle = handle; this.node = node || "neurips-2026"; this.b = new Browser(); this.kind = "sim";
    this.qa = handle.startsWith("qa-sim-"); this.origin = this.qa ? "https://www.neu.rip" : `https://${handle}.neu.rip`;
  }
  headers(extra) { return { "content-type": "application/json", "x-andbot-request": "1", Origin: this.origin, Referer: this.origin + "/", ...extra }; }
  async open({ reset = true } = {}) {
    if (reset) this.reset = await admin("/debug/convreset", { handle: this.handle, contacts: [] }).catch((e) => ({ error: String(e) }));
    let me = {};
    if (this.qa) { await this.b.go(`https://www.neu.rip/t/${env("TESTENV_CODE")}`); me = { wanted: simCode(this.handle), person: { name: `Sim ${this.handle.slice(7)}` } }; }
    else { await this.b.go(inviteLink(this.handle)); me = await (await this.b.go(this.origin + "/me", { headers: { Accept: "application/json" } })).json(); }
    const s = await (await this.b.go(this.origin + "/api/identity/session", { method: "POST", headers: this.headers(), body: "{}" })).json();
    this.contact = s?.principal?.contact; this.wanted = me?.wanted; this.person = me?.person;
    if (!this.contact) throw new Error(`${this.handle}: no session`);
    if (this.wanted) await this.say(this.wanted);                                // claim: from here on a member
    return this;
  }
  async say(text, lang) {
    const L = lang || (/[㐀-鿿]/.test(text) ? "zh-Hans" : "en");
    const t0 = Date.now();
    const res = await this.b.go(this.origin + "/api/chat", { method: "POST", headers: this.headers({ accept: "application/x-ndjson" }), body: JSON.stringify({ contact: this.contact, text, stream: true, lang: L, node: this.node }) });
    if (res.status >= 400) return { error: `HTTP ${res.status} ${(await res.text()).slice(0, 200)}`, ms: Date.now() - t0 };
    return { ...digest(await ndjson(res)), ms: Date.now() - t0 };
  }
  async conn() { return (await this.b.go(this.origin + "/api/conn", { headers: this.headers({ Accept: "application/json" }) })).json(); }
  async viewed() { return (await this.b.go(this.origin + "/api/viewed", { method: "POST", headers: this.headers({ Accept: "application/json" }), body: "{}" })).json(); }
}

// ---- stand-in: an imported real person, effects recorded and never delivered ----------------------
export class StandIn {
  constructor(handle, node) {
    if (FORBIDDEN.has(handle)) throw new Error(`refusing to play ${handle}`);
    this.handle = handle; this.node = node || "neurips-2026"; this.kind = "standin";
  }
  base() { return { "x-testenv": env("TESTENV_CODE"), "x-andbot-request": "1", Origin: "https://www.neu.rip", "content-type": "application/json", "User-Agent": UA }; }
  async open() {
    const r = await rfetch(RELAY + "/identity/session", { method: "POST", headers: this.base(), body: "{}" });
    const body = await r.json(); const m = (r.headers.get("set-cookie") || "").match(/__Host-andbot_session=([0-9a-f]{64})/);
    this.contact = body?.principal?.contact; this.tok = m?.[1];
    if (!this.tok) throw new Error(`${this.handle}: no stand-in session`);
    return this;
  }
  async say(text, lang) {
    const L = lang || (/[㐀-鿿]/.test(text) ? "zh-Hans" : "en"); const t0 = Date.now();
    const res = await rfetch(RELAY + "/chat", { method: "POST", headers: { ...this.base(), Cookie: `__Host-andbot_session=${this.tok}`, "x-relay-key": env("STAGING_OPS_KEY"), accept: "application/x-ndjson" },
      body: JSON.stringify({ text, stream: true, lang: L, node: this.node, as: this.handle, standin: true }) });
    if (res.status >= 400) return { error: `HTTP ${res.status} ${(await res.text()).slice(0, 200)}`, ms: Date.now() - t0 };
    return { ...digest(await ndjson(res)), ms: Date.now() - t0 };
  }
}

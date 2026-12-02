import { createLogger } from "./observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/worker-runtime.js");
import { initInbound, claimInbound, finishInbound } from "./instant/inbound-receipt.js";
import { DurableObject } from "cloudflare:workers";

// Durable Objects live where they are first created. A visitor in mainland China / Hong Kong would put their
// thread in an Asian colo, and OpenRouter refuses Anthropic models from there. Create every object in North America.
export function doStub(ns, name) {
  return ns.get(ns.idFromName(name), { locationHint: "enam" });
}

export function httpError(message, status) {
  return Object.assign(new Error(message), { status });
}

export async function hourly(env, key, cap) {
  const k = `chatrl:${key}:${Math.floor(Date.now() / 36e5)}`;
  const a = await rateHit(env, k, cap);
  if (a !== null) return a;
  const n = Number(await env.RL.get(k) || 0);
  if (n >= cap) return false;
  // a count, not a lock: KV takes one write a second per key, so in a burst a count may be missed, never a message
  await env.RL.put(k, String(n + 1), { expirationTtl: 7200 }).catch(() => {});
  return true;
}

// Hourly counts that hold in a burst (11-23, security audit 4.1): KV's read, check, write let a burst of parallel requests
// all read the old count, so a cap (10 connector keys an hour per address, 60 agent calls an hour per key) could be passed.
// A Durable Object takes one request at a time, so its count is exact. 64 of them, chosen by the key, keep it fast; each
// forgets a count two hours on. null: no RATE binding or it failed, and the caller counts in KV as before.
export async function rateHit(env, k, cap) {
  if (!env.RATE) return null;
  let h = 0;
  for (let i = 0; i < k.length; i++) h = h * 31 + k.charCodeAt(i) >>> 0;
  try { return await doStub(env.RATE, `rl${h % 64}`).hit(k, cap, 72e5); } catch (e) { projectLog.error("rate count", 34, e); return null; }
}

// Takes back a count (11-26): a mark taken before work that then failed, so the retry is counted as new.
export async function rateDrop(env, k) {
  if (!env.RATE) return;
  let h = 0;
  for (let i = 0; i < k.length; i++) h = h * 31 + k.charCodeAt(i) >>> 0;
  try { await doStub(env.RATE, `rl${h % 64}`).drop(k); } catch (e) { projectLog.error("rate drop", 42, e); }
}

export class RateCount extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS c (k TEXT PRIMARY KEY, n INTEGER, exp INTEGER)");
  }
  // one more for k unless it is at cap; true when counted
  hit(k, cap, ttl) {
    const sql = this.ctx.storage.sql, now = Date.now();
    if (Math.random() < 0.02) sql.exec("DELETE FROM c WHERE exp < ?", now);
    const r = sql.exec("SELECT n, exp FROM c WHERE k = ?", k).toArray()[0];
    const n = r && r.exp >= now ? r.n : 0;
    if (n >= cap) return false;
    sql.exec("INSERT INTO c (k, n, exp) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET n = excluded.n, exp = excluded.exp", k, n + 1, r && r.exp >= now ? r.exp : now + ttl);
    return true;
  }
  claimInbound(key, token, lease) {
    if (!this.receiptsReady) { initInbound(this.ctx.storage.sql); this.receiptsReady = true; }
    return claimInbound(this.ctx.storage.sql, key, token, lease);
  }
  finishInbound(key, token, ttl) { return finishInbound(this.ctx.storage.sql, key, token, ttl); }
  drop(k) {
    this.ctx.storage.sql.exec("DELETE FROM c WHERE k = ?", k);
  }
}

// Attachments (photos, screenshots, PDFs) are fetched here and handed to Sonnet inline: LoopMessage's
// download links can expire, and the model cannot always fetch them itself.
export function b64(buf) {
  const u8 = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
  return btoa(s);
}

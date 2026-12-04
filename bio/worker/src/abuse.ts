import { createLogger } from "../../../relink-relay/live/observability.js";
const projectLog = createLogger("bio-proxy", "bio/worker/src/abuse.ts");
// Abuse limits for the public /ask: which sites may call it from a browser, durable per-client hourly and daily counts,
// and relay-signature nonces that hold across isolates.
import { DurableObject } from "cloudflare:workers";

// Our own sites: ALLOWED_ORIGIN_DOMAINS (comma-separated; each domain and its subdomains), empty by default. A browser request from anywhere else gets no CORS headers (and /ask refuses it); a request with no Origin
// at all (server to server: the stdio MCP client, a bridge, prewarm, curl) is not a browser and passes.
const DEFAULT_ORIGIN_DOMAINS = "";
type OriginEnv = { ALLOWED_ORIGIN_DOMAINS?: string; LOG_ENV?: string } | undefined;
const originDomains = (env?: OriginEnv): string[] => String(env?.ALLOWED_ORIGIN_DOMAINS || DEFAULT_ORIGIN_DOMAINS).split(",")
  .map((d) => d.trim().toLowerCase().replace(/^\*?\.+|\.+$/g, "")).filter((d) => /^[a-z0-9.-]+\.[a-z0-9-]+$/.test(d));
const originHosts = (env?: OriginEnv): RegExp[] => originDomains(env).map((d) => new RegExp(`^(?:[a-z0-9-]+\\.)*${d.replace(/[.]/g, "\\.")}$`));
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function originAllowed(origin: string | null | undefined, env?: OriginEnv): boolean {
  if (!origin) return false;
  let u: URL;
  try { u = new URL(origin); } catch { return false; }
  if (u.origin !== origin) return false; // "null", paths, userinfo ...
  if (env?.LOG_ENV === "local" && LOCAL_HOSTS.has(u.hostname)) return u.protocol === "http:" || u.protocol === "https:";
  return u.protocol === "https:" && originHosts(env).some((re) => re.test(u.hostname));
}

// The same check inside the /relay iframe page (okOrigin), and who that page tells it is ready (parentOrigin)
export function relayOriginScript(env?: OriginEnv): string {
  return `var OKH=${JSON.stringify(originHosts(env).map((r) => r.source))}.map(function(x){return new RegExp(x)}),LOC=${JSON.stringify(env?.LOG_ENV === "local" ? [...LOCAL_HOSTS] : [])};
function okOrigin(o){try{var u=new URL(o);if(u.origin!==o)return false;if(LOC.indexOf(u.hostname)>=0)return u.protocol==="http:"||u.protocol==="https:";return u.protocol==="https:"&&OKH.some(function(r){return r.test(u.hostname)})}catch(e){return false}}
function parentOrigin(){try{var a=location.ancestorOrigins;if(a&&a.length)return a[0]}catch(e){}try{return document.referrer?new URL(document.referrer).origin:""}catch(e){return ""}}`;
}
export const relayFrameAncestors = (env?: OriginEnv): string =>
  ["'self'", ...originDomains(env).flatMap((d) => [`https://${d}`, `https://*.${d}`]), ...(env?.LOG_ENV === "local" ? ["http://localhost:*", "http://127.0.0.1:*"] : [])].join(" ");

// Same shape as the relay's RateCount (relink-relay/live/worker-runtime.js): SQLite, one request at a time, so a count
// holds in a burst; 64 of them chosen by the key; each count forgotten after its ttl.
export class RateCount extends DurableObject {
  constructor(ctx: DurableObjectState, env: any) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS c (k TEXT PRIMARY KEY, n INTEGER, exp INTEGER)");
  }
  // one more for k unless it is at cap; true when counted
  hit(k: string, cap: number, ttl: number): boolean {
    return this.hits([[k, cap, ttl]]);
  }
  // all or nothing: every key under its cap, then each counted once; false (nothing counted) if any is at cap
  hits(list: Array<[string, number, number]>): boolean {
    const sql = this.ctx.storage.sql, now = Date.now();
    if (Math.random() < 0.02) sql.exec("DELETE FROM c WHERE exp < ?", now);
    const rows = list.map(([k]) => sql.exec("SELECT n, exp FROM c WHERE k = ?", k).toArray()[0] as any);
    const live = rows.map((r) => (r && r.exp >= now ? r : null));
    if (list.some(([, cap], i) => (live[i] ? live[i].n : 0) >= cap)) return false;
    list.forEach(([k, , ttl], i) => {
      const r = live[i];
      sql.exec("INSERT INTO c (k, n, exp) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET n = excluded.n, exp = excluded.exp", k, (r ? r.n : 0) + 1, r ? r.exp : now + ttl);
    });
    return true;
  }
  // like hits, but says which key stopped it: -1 when counted, else the index of the first key at its cap
  take(list: Array<[string, number, number]>): number {
    const sql = this.ctx.storage.sql, now = Date.now();
    const rows = list.map(([k]) => sql.exec("SELECT n, exp FROM c WHERE k = ?", k).toArray()[0] as any);
    const blocked = list.findIndex(([, cap], i) => (rows[i] && rows[i].exp >= now ? rows[i].n : 0) >= cap);
    if (blocked >= 0) return blocked;
    this.hits(list);
    return -1;
  }
}

// null: no RATE binding, it failed, or it was slow; the caller falls back to what it had before (fail open)
async function rateCall(env: any, shardKey: string, list: Array<[string, number, number]>): Promise<boolean | null> {
  if (!env?.RATE) return null;
  let h = 0;
  for (let i = 0; i < shardKey.length; i++) h = (h * 31 + shardKey.charCodeAt(i)) >>> 0;
  try {
    const stub: any = env.RATE.get(env.RATE.idFromName(`rl${h % 64}`), { locationHint: "enam" });
    const r = await Promise.race([
      stub.hits(list) as Promise<boolean>,
      new Promise<null>((res) => setTimeout(() => res(null), 2000)),
    ]);
    return typeof r === "boolean" ? r : null;
  } catch (e: any) {
    projectLog.error("rate count", 83, e);
    return null;
  }
}

const capOf = (v: any, d: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : d; };

// Who is counted: a request a Worker makes carries CF-Worker (the calling Worker's zone, set by Cloudflare), and every
// Worker shares a few egress addresses, so imsg-bridge and the like are counted by their zone, with room for several
// people behind them; everyone else by address.
export function askClient(req: Request): { key: string; mult: number } {
  const w = req.headers.get("cf-worker");
  if (w) return { key: "w:" + w.toLowerCase().slice(0, 200), mult: 5 };
  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "unknown";
  return { key: "ip:" + ip.slice(0, 100), mult: 1 };
}

// The free quota on /ask, per client: 60 an hour and 300 a day. Paying for more is not built yet, so going over only
// answers quota_exceeded with when it resets, for a paid tier to attach to later. ASK_HOUR_CAP / ASK_DAY_CAP override.
// ok: counted; window: the cap that stopped it; null: the counter is not there (the caller keeps only the in-memory
// per-minute limit, as before).
export type AskQuota = { ok: true } | { ok: false; window: "hour" | "day"; limit: number; resets_at: string };
export async function askAllowed(env: any, client: { key: string; mult: number }): Promise<AskQuota | null> {
  const now = Date.now(), hour = Math.floor(now / 36e5), day = Math.floor(now / 864e5);
  const hourCap = capOf(env?.ASK_HOUR_CAP, 60) * client.mult;
  const dayCap = capOf(env?.ASK_DAY_CAP, 300) * client.mult;
  const r = await rateTake(env, client.key, [
    [`bioask:h:${client.key}:${hour}`, hourCap, 72e5],
    [`bioask:d:${client.key}:${day}`, dayCap, 26 * 36e5],
  ]);
  if (r === null) return null;
  if (r < 0) return { ok: true };
  return r === 0
    ? { ok: false, window: "hour", limit: hourCap, resets_at: new Date((hour + 1) * 36e5).toISOString() }
    : { ok: false, window: "day", limit: dayCap, resets_at: new Date((day + 1) * 864e5).toISOString() };
}

// RateCount.take through the same shard choice; null when the object is missing, fails or is slow (a DO still on code
// from before take existed throws here, so for those minutes after a deploy only the per-minute limit holds)
async function rateTake(env: any, shardKey: string, list: Array<[string, number, number]>): Promise<number | null> {
  if (!env?.RATE) return null;
  let h = 0;
  for (let i = 0; i < shardKey.length; i++) h = (h * 31 + shardKey.charCodeAt(i)) >>> 0;
  try {
    const stub: any = env.RATE.get(env.RATE.idFromName(`rl${h % 64}`), { locationHint: "enam" });
    const r = await Promise.race([
      stub.take(list) as Promise<number>,
      new Promise<null>((res) => setTimeout(() => res(null), 2000)),
    ]);
    return typeof r === "number" ? r : null;
  } catch (e: any) {
    projectLog.error("rate take", 134, e);
    return null;
  }
}

// A relay-signature nonce seen once: true the first time, false on a replay, null when the counter is not there.
export async function nonceFirst(env: any, nonce: string): Promise<boolean | null> {
  const k = "biononce:" + nonce.slice(0, 200);
  return rateCall(env, k, [[k, 1, 6e5]]);
}

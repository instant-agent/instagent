import { observeWorker, createLogger } from "../../../relink-relay/live/observability.js";
const projectLog = createLogger("bio-proxy", "bio/worker/src/index.ts");
import { Hono } from "hono";
import { LLM, bioUsage } from "./model-gateway";
import { Redis } from "@upstash/redis/cloudflare";
import { EMBED_MODEL, ragRetrieve } from "./retrieval";
import { spendCapped } from "./model-gateway";
import { asciiSafe } from "./text-encoding";
import { spendCheck } from "./spend-alerts";
import type { Bindings } from "./bindings";
import { askAllowed, askClient, nonceFirst, originAllowed, relayOriginScript, RELAY_FRAME_ANCESTORS } from "./abuse";
import { PROMPT_MODES, systemPrompt, type PromptMode } from "./prompts";

export { LLM };
export { RepGate } from "./rep-gate";
export { RateCount } from "./abuse";

const app = new Hono<{ Bindings: Bindings }>();

// === GLOBAL MONKEY-PATCH: intercept ALL console output before workerd ===
// workerd's Rust layer panics when it tries to slice multi-byte UTF-8 strings
// at byte boundaries (e.g. for log truncation). This patch ensures NO
// non-ASCII string ever reaches the native console implementation.
{
  const _origLog = console.log;
  const _origError = console.error;
  const _origWarn = console.warn;

  function sanitizeArgs(args: any[]): any[] {
    return args.map((a) => {
      if (typeof a === "string") {
        // Replace all non-ASCII with \uXXXX
        return a.replace(/[^\x20-\x7E\n\r\t]/g, (ch: string) => {
          const code = ch.codePointAt(0)!;
          return code > 0xffff
            ? `\\u{${code.toString(16)}}`
            : `\\u${code.toString(16).padStart(4, "0")}`;
        });
      }
      return a;
    });
  }

  const _origDebug = console.debug;
  const _origInfo = console.info;
  const _origTrace = console.trace;

  console.log = (...args: any[]) => _origLog.apply(console, sanitizeArgs(args));
  console.error = (...args: any[]) => _origError.apply(console, sanitizeArgs(args));
  console.warn = (...args: any[]) => _origWarn.apply(console, sanitizeArgs(args));
  console.debug = (...args: any[]) => _origDebug.apply(console, sanitizeArgs(args));
  console.info = (...args: any[]) => _origInfo.apply(console, sanitizeArgs(args));
  console.trace = (...args: any[]) => _origTrace.apply(console, sanitizeArgs(args));
}

// Safe JSON response: encode body as Uint8Array so workerd treats it as binary,
// preventing Rust-layer str-slice panic when the response contains multi-byte UTF-8.
function safeJson(c: any, data: any, status = 200): Response {
  const body = new TextEncoder().encode(JSON.stringify(data));
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
    },
  });
}

// CORS for our own sites only (ported from PR #5 by QiShaoXuan, 11-26; was "*"). A request without Origin is not a
// browser (stdio MCP client, imsg-bridge, prewarm) and passes; a browser on another site gets no CORS headers, and
// /ask refuses it outright, since a "simple" text/plain POST needs no preflight and would still reach the model.
app.use("*", async (c, next) => {
  const origin = c.req.header("origin") || "";
  const allowed = originAllowed(origin);
  if (c.req.method === "OPTIONS") {
    const h: Record<string, string> = { Vary: "Origin" };
    if (allowed) {
      h["Access-Control-Allow-Origin"] = origin;
      h["Access-Control-Allow-Methods"] = "GET, HEAD, POST, OPTIONS";
      h["Access-Control-Allow-Headers"] = c.req.header("access-control-request-headers") || "Content-Type";
      h["Access-Control-Max-Age"] = "86400";
    }
    return new Response(null, { status: 204, headers: h });
  }
  if (origin && !allowed && c.req.path === "/ask") {
    return new Response(JSON.stringify({ error: "Origin not allowed" }), { status: 403, headers: { "Content-Type": "application/json; charset=UTF-8", Vary: "Origin" } });
  }
  await next();
  const set = (h: Headers) => {
    h.delete("Access-Control-Allow-Origin");
    h.append("Vary", "Origin");
    if (allowed) {
      h.set("Access-Control-Allow-Origin", origin);
      h.set("Access-Control-Expose-Headers", "x-andbot-relay");
    }
  };
  try { set(c.res.headers); } catch {
    const r = new Response(c.res.body, c.res);
    set(r.headers);
    c.res = r;
  }
});

// Catch-all: prevent Hono's default error handler from passing raw
// multi-byte strings to console.error (triggers workerd Rust str-slice panic).
app.onError((err, c) => {
  projectLog.error("Unhandled:", 106, asciiSafe(String(err?.message || err)), asciiSafe(String(err?.stack || "")));
  return safeJson(c, { error: "Internal error" }, 500);
});

// Rate limiting: in-memory per client and minute, per isolate. The durable hourly and daily caps (askAllowed, abuse.ts)
// come on top; when their Durable Object is not there this one still holds (fail open, never take /ask down).
const rateMap = new Map<string, { count: number; reset: number }>();
let lastRateCleanup = Date.now();

function checkRate(ip: string): boolean {
  const now = Date.now();
  // Purge expired entries every 2 minutes to prevent unbounded memory growth
  if (now - lastRateCleanup > 120_000) {
    for (const [k, v] of rateMap) {
      if (now > v.reset) rateMap.delete(k);
    }
    lastRateCleanup = now;
  }
  const entry = rateMap.get(ip);
  if (!entry || now > entry.reset) {
    rateMap.set(ip, { count: 1, reset: now + 60_000 });
    return true;
  }
  if (entry.count >= 20) return false;
  entry.count++;
  return true;
}


// ---------------------------------------------------------------------------
// Prompt ownership. System prompts live in prompts.ts and are chosen by `mode`;
// whatever "system" text a caller puts in `messages` is dropped (admin excepted),
// otherwise anyone could POST their own persona/instructions to the paid LLM.
// ---------------------------------------------------------------------------
// Body caps (ported from PR #5 by QiShaoXuan, 11-26; was 12 MiB and 120,000 characters): 2 MiB for a plain request;
// one carrying an image or PDF (base64; i.and.bot compresses images to 4.5 MB of base64) may reach 6 MiB.
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_ATTACH_BODY_BYTES = 6 * 1024 * 1024;
const MAX_TURNS = 12;                     // pages send at most 8 history + 1 new
const MAX_TEXT_CHARS = 32_000;            // per message, text parts only

function hasAttachment(messages: any): boolean {
  return Array.isArray(messages) && messages.some((m: any) => Array.isArray(m?.content) &&
    m.content.some((p: any) => p && (p.type === "image_url" || p.type === "file")));
}

// The body, read up to limit bytes; null if it is longer (Content-Length can be absent or wrong)
async function readLimited(req: Request, limit: number): Promise<Uint8Array | null> {
  if (!req.body) return new Uint8Array(0);
  const rd = req.body.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    n += value.byteLength;
    if (n > limit) { await rd.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out;
}
const EXPAND_MODES = new Set(["home-expand", "full-expand"]);
// Tickers are interpolated into the expand prompt: keep them to plain titles.
const TICKER_RE = /^[\p{L}\p{N} \-&/.'+·()（）]{1,60}$/u;

type ChatMsg = { role: string; content: any };

function textLen(content: any): number {
  if (typeof content === "string") return content.length;
  if (!Array.isArray(content)) return -1;
  let n = 0;
  for (const part of content) {
    if (!part || typeof part !== "object") return -1;
    if (part.type === "text") {
      if (typeof part.text !== "string") return -1;
      n += part.text.length;
    } else if (part.type !== "image_url" && part.type !== "file") {
      return -1;
    }
  }
  return n;
}

// Visitor messages: only user/assistant turns survive, assistant turns stay plain
// strings, and the conversation has to end on a user turn. Returns null if invalid.
function cleanVisitorMessages(raw: any[]): ChatMsg[] | null {
  const kept: ChatMsg[] = [];
  for (const m of raw) {
    if (!m || (m.role !== "user" && m.role !== "assistant")) continue;
    if (m.role === "assistant" && typeof m.content !== "string") return null;
    const n = textLen(m.content);
    if (n < 0 || n > MAX_TEXT_CHARS) return null;
    kept.push({ role: m.role, content: m.content });
  }
  const tail = kept.slice(-MAX_TURNS);
  if (tail.length === 0 || tail[tail.length - 1].role !== "user") return null;
  return tail;
}

const CACHE_PREFIX = "bio:expand:";
// i.and.bot's chat and expand (11-12, the user: "改一下页面上的接口到之前那个bedrock api以及仍然vercel转发"): Sonnet 5.5 from
// Amazon Bedrock through the Vercel proxy (/api/v1/bedrock, LLM.bedrock), as the relay does since 11-04; the OpenRouter
// Sonnet 4.6 call below stays as the fallback (it has answered 403 for Anthropic models since 11-03, so the page's chat
// was down). Bedrock has no openrouter:web_search, so those answers run without it. Thinking can't be turned off on
// Claude 5.5 and counts toward the limit, so Bedrock gets at least 8000.
const AMA_BEDROCK_MODEL = "anthropic/claude-sonnet-5.5";
const amaBedrockTokens = (n: number) => Math.max(n, 8000);
// No TTL — cache never expires, refreshed manually via prewarm --force

function getRedis(env: Bindings) {
  return new Redis({
    url: env.UPSTASH_REDIS_REST_URL,
    token: env.UPSTASH_REDIS_REST_TOKEN,
  });
}

// D1 table auto-init (table pre-created via wrangler d1 execute)
let dbReady = false;
async function ensureTable(db: D1Database) {
  if (dbReady) return;
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS ama_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ip TEXT, question TEXT, answer TEXT,
      model TEXT DEFAULT 'anthropic/claude-sonnet-4.6',
      created_at TEXT DEFAULT (datetime('now'))
    )`
  ).run();
  dbReady = true;
}

app.get("/", (c) => safeJson(c, { name: "Bio Proxy", version: "1.5.0" }));

// =============================================
// /relay — lightweight HTML page for iframe-based CSP bypass.
// Tabbit scripts injected into pages with strict CSP (e.g. X/Twitter)
// cannot fetch api.and.bot directly. Instead, the script creates a hidden
// iframe pointing here. The iframe communicates via postMessage and makes
// same-origin fetch calls to /ask, streaming results back.
// =============================================
// Only our own sites may frame it or talk to it (ported from PR #5 by QiShaoXuan, 11-26; it answered any parent with
// "*"): incoming messages are checked against the same list as CORS and answered to that origin only. (Since 11-16
// relink-relay's api.and.bot/relay route takes this path in production, so this page is reached only on other hosts.)
app.get("/relay", (c) => {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><script>
${relayOriginScript()}
window.addEventListener("message",async function(e){
  if(e.source!==parent||!okOrigin(e.origin))return;
  if(!e.data||e.data.type!=="andbot-req")return;
  var id=e.data.id,to=e.origin;
  try{
    var res=await fetch("/ask",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(e.data.payload)});
    if(!res.ok){parent.postMessage({type:"andbot-res",id:id,error:"HTTP "+res.status},to);return;}
    var reader=res.body.getReader(),dec=new TextDecoder(),buf="";
    while(true){
      var r=await reader.read();
      if(r.done)break;
      buf+=dec.decode(r.value,{stream:true});
      var lines=buf.split("\\n");buf=lines.pop()||"";
      for(var i=0;i<lines.length;i++){
        var line=lines[i];
        if(line.indexOf("data:")!==0)continue;
        var d=line.slice(5).trim();if(!d)continue;
        try{var j=JSON.parse(d);parent.postMessage({type:"andbot-res",id:id,chunk:j},to);}catch(ex){}
      }
    }
    parent.postMessage({type:"andbot-res",id:id,end:true},to);
  }catch(err){parent.postMessage({type:"andbot-res",id:id,error:err.message},to);}
});
var po=parentOrigin();
if(po&&okOrigin(po))parent.postMessage({type:"andbot-ready"},po);
<\/script></body></html>`;
  return c.html(html, 200, { "Content-Security-Policy": "frame-ancestors " + RELAY_FRAME_ANCESTORS });
});

// =============================================
// /zhdata — serve Chinese translation data from D1
// =============================================
let zhDataCache: { data: any; ts: number } | null = null;
const ZH_CACHE_TTL = 300_000; // 5 min in-memory cache

app.get("/zhdata", async (c) => {
  // Serve from memory cache if fresh
  if (zhDataCache && Date.now() - zhDataCache.ts < ZH_CACHE_TTL) {
    return safeJson(c, zhDataCache.data);
  }

  try {
    await ensureZhTable(c.env.DB);
    const row = await c.env.DB.prepare(
      "SELECT value FROM zhdata WHERE key = ?"
    ).bind("zhdata").first<{ value: string }>();

    if (!row) {
      return safeJson(c, { error: "No zhdata found. Run ingest-zh.mjs first." }, 404);
    }

    const data = JSON.parse(row.value);
    zhDataCache = { data, ts: Date.now() };
    return safeJson(c, data);
  } catch (e: any) {
    projectLog.error("zhdata read error:", 310, asciiSafe(String(e)));
    return safeJson(c, { error: "Failed to read zhdata" }, 500);
  }
});

let zhTableReady = false;
async function ensureZhTable(db: D1Database) {
  if (zhTableReady) return;
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS zhdata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT DEFAULT (datetime('now'))
    )`
  ).run();
  zhTableReady = true;
}

app.get("/diag", async (c) => {
  // Burns an OpenRouter call per hit and echoes upstream bodies: operator only.
  if (!c.env.CACHE_ADMIN_KEY || c.req.header("x-admin-key") !== c.env.CACHE_ADMIN_KEY) {
    return safeJson(c, { error: "Forbidden" }, 403);
  }
  const results: Record<string, any> = {
    colo: c.req.header("cf-ray")?.split("-").pop() || "unknown",
    country: c.req.header("cf-ipcountry") || "unknown",
    ip: c.req.header("cf-connecting-ip") || "unknown",
  };

  // Test 1: OpenRouter reachability
  try {
    const t0 = Date.now();
    const res = await fetch("https://openrouter.ai/api/v1/models", {
      headers: { Authorization: `Bearer ${c.env.OPENROUTER_API_KEY}` },
      signal: AbortSignal.timeout(8000),
    });
    results.openrouter = { status: res.status, ms: Date.now() - t0 };
  } catch (e: any) {
    results.openrouter = { error: e.message };
  }

  // Test 2: Vectorize embedding
  try {
    const t0 = Date.now();
    await c.env.AI.run(EMBED_MODEL as any, { queries: ["test"] });
    results.embedding = { ok: true, ms: Date.now() - t0 };
  } catch (e: any) {
    results.embedding = { error: e.message };
  }

  // Test 3: Mini chat completion (same model as /ask)
  const diagModel = "anthropic/claude-sonnet-4.6";
  try {
    const t0 = Date.now();
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${c.env.OPENROUTER_API_KEY}`,
      },
      body: new TextEncoder().encode(JSON.stringify({
        model: diagModel,
        max_tokens: 5,
        messages: [{ role: "user", content: "hi" }],
      })),
      signal: AbortSignal.timeout(15000),
    });
    const body = await res.text();
    results.chat = { model: diagModel, status: res.status, ms: Date.now() - t0, body: asciiSafe(body, 300) };
  } catch (e: any) {
    results.chat = { model: diagModel, error: e.message };
  }

  return safeJson(c, results, 200);
});

// and.bot relay signatures (and.bot protocol v0, §5 and §8.4). A request the and.bot central network forwards to this
// bot carries RFC 9421 Signature-Input / Signature headers and an RFC 9530 Content-Digest, signed with the relay's
// Ed25519 key published at https://relay.and.bot/.well-known/jwks.json. They are checked here and the result goes back
// in the x-andbot-relay response header: verified, invalid or unsigned. Nothing is refused for it: this API is public
// and the web page calls it unsigned (L1-compat); the check is so the bot knows a request really came through the network.
// Kept in sync with the live record under live-2026-10-13-relay-sig/.
// Nonces (ported from PR #5 by QiShaoXuan, 11-26): a nonce is recorded only after a valid signature, in the RateCount
// Durable Object so a replay to another isolate is caught too; the in-memory map stays as the first check and as the
// fallback when the object is not there.
var ANDBOT_JWKS = "https://relay.and.bot/.well-known/jwks.json";
var andbotKeys: { at: number; keys: any[] } = { at: 0, keys: [] };
var andbotNonces = new Map<string, number>();
var andbotB64 = (buf: ArrayBuffer) => { const u8 = new Uint8Array(buf); let x = ""; for (let i = 0; i < u8.length; i += 32768) x += String.fromCharCode.apply(null, u8.subarray(i, i + 32768) as any); return btoa(x); };
async function andbotRelayKey(kid: string) {
  if (Date.now() - andbotKeys.at > 36e5 || !andbotKeys.keys.some((k: any) => k.kid === kid)) {
    const r = await fetch(ANDBOT_JWKS).catch(() => null);
    const j: any = r && r.ok ? await r.json().catch(() => null) : null;
    if (j && Array.isArray(j.keys)) andbotKeys = { at: Date.now(), keys: j.keys };
  }
  const k = andbotKeys.keys.find((x: any) => x.kid === kid && x.crv === "Ed25519");
  return k ? crypto.subtle.importKey("jwk", { kty: "OKP", crv: "Ed25519", x: k.x }, { name: "Ed25519" }, false, ["verify"]) : null;
}
async function andbotVerifyRelay(req: Request, env: any) {
  const input = req.headers.get("signature-input"), sig = req.headers.get("signature");
  if (!input || !sig) return "unsigned";
  try {
    const m = input.match(/^([\w-]+)=(\((?:"[^"]+"\s*)*\))(.*)$/);
    if (!m) return "invalid";
    const [, label, comps, params] = m;
    const p: any = Object.fromEntries([...params.matchAll(/;([\w-]+)=(?:"([^"]*)"|(\d+))/g)].map((x) => [x[1], x[2] !== void 0 ? x[2] : +x[3]]));
    const now = Math.floor(Date.now() / 1e3);
    if (p.tag !== "andbot-relay" || p.alg !== "ed25519" || !p.keyid) return "invalid";
    if (!(p.created <= now + 60 && p.created >= now - 300) || p.expires && p.expires < now) return "invalid";
    const names = [...comps.matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    if (!["@method", "@target-uri", "content-digest"].every((n) => names.includes(n))) return "invalid";
    const digest = `sha-256=:${andbotB64(await crypto.subtle.digest("SHA-256", await req.clone().arrayBuffer()))}:`;
    if ((req.headers.get("content-digest") || "") !== digest) return "invalid";
    if (p.nonce && andbotNonces.has(p.nonce)) return "invalid";
    const value = (n: string) => n === "@method" ? req.method : n === "@target-uri" ? req.url : req.headers.get(n) || "";
    const base = names.map((n) => `"${n}": ${value(n)}`).join("\n") + `\n"@signature-params": ${comps}${params}`;
    const sm = sig.match(new RegExp(`(?:^|,\\s*)${label}=:([^:]+):`));
    const key = sm && await andbotRelayKey(p.keyid);
    if (!key || !sm) return "invalid";
    const ok = await crypto.subtle.verify({ name: "Ed25519" }, key, Uint8Array.from(atob(sm[1]), (ch) => ch.charCodeAt(0)), new TextEncoder().encode(base));
    if (ok && p.nonce) {
      if (andbotNonces.has(p.nonce)) return "invalid";
      if (await nonceFirst(env, String(p.nonce)) === false) return "invalid";
      andbotNonces.set(p.nonce, now);
      for (const [n, t] of andbotNonces) if (t < now - 600) andbotNonces.delete(n);
    }
    return ok ? "verified" : "invalid";
  } catch (e) {
    return "invalid";
  }
}
app.use("/ask", async (c, next) => {
  // the digest reads the whole body: nothing over the cap is read for it (the handler refuses it with 413)
  const declared = parseInt(c.req.header("content-length") || "0", 10);
  if (declared > MAX_ATTACH_BODY_BYTES) return safeJson(c, { error: "Request too large: at most 6 MiB with an attachment, 2 MiB without" }, 413);
  const relay = await andbotVerifyRelay(c.req.raw, c.env);
  if (relay !== "unsigned") projectLog.log("and.bot relay signature:", 446, relay);
  await next();
  try { c.res.headers.set("x-andbot-relay", relay); } catch (e) {}
});
app.post("/ask", async (c) => {
  const ip =
    c.req.header("cf-connecting-ip") ||
    c.req.header("x-forwarded-for") ||
    "unknown";
  const client = askClient(c.req.raw);
  if (!checkRate(client.key)) {
    return safeJson(c,
      { error: "Rate limit exceeded. Try again in a minute." },
      429
    );
  }
  const isAdmin = !!c.env.CACHE_ADMIN_KEY &&
    c.req.header("x-admin-key") === c.env.CACHE_ADMIN_KEY;
  // durable hourly + daily caps per client (ported from PR #5 by QiShaoXuan); null = counter unavailable, fail open
  // over the free quota: machine-readable (error/quota/window/limit/resets_at) so a paid tier can attach later; the
  // message stays neutral
  const quota = isAdmin ? null : await askAllowed(c.env, client);
  if (quota && !quota.ok) {
    const secs = Math.max(1, Math.ceil((Date.parse(quota.resets_at) - Date.now()) / 1000));
    const over = safeJson(c, {
      error: "quota_exceeded",
      quota: "free",
      window: quota.window,
      limit: quota.limit,
      resets_at: quota.resets_at,
      message: quota.window === "day"
        ? "You've reached today's question limit. It resets at " + quota.resets_at + "."
        : "You've reached this hour's question limit. It resets at " + quota.resets_at + ".",
    }, 429);
    over.headers.set("retry-after", String(secs));
    return over;
  }

  const raw = await readLimited(c.req.raw, MAX_ATTACH_BODY_BYTES);
  if (!raw) {
    return safeJson(c, { error: "Request too large: at most 6 MiB with an attachment, 2 MiB without" }, 413);
  }

  let body: {
    messages: Array<{ role: string; content: string }>;
    max_tokens?: number;
    cache_key?: string;
    force?: boolean;
    model?: string;
    prefill_cache?: string;
    // Which server-side prompt to use. The page never sends prompt text.
    mode?: string;
    ticker?: string;
    lang?: string;
  };
  try {
    body = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return safeJson(c, { error: "Invalid JSON body" }, 400);
  }
  if (raw.byteLength > MAX_BODY_BYTES && !hasAttachment((body as any)?.messages)) {
    return safeJson(c, { error: "Request too large: at most 2 MiB without an attachment" }, 413);
  }

  if (
    !body || typeof body !== "object" ||
    !body.messages ||
    !Array.isArray(body.messages) ||
    body.messages.length === 0
  ) {
    return safeJson(c, { error: "messages array is required" }, 400);
  }

  const maxTokens = Math.min(body.max_tokens || 2000, 4000);
  if (body.cache_key != null && typeof body.cache_key !== "string") return safeJson(c, { error: "cache_key must be a string" }, 400);
  let cacheKey: string | null = body.cache_key
    ? CACHE_PREFIX + body.cache_key.toLowerCase().replace(/\s+/g, "-")
    : null;

  const apiKey = c.env.DASHSCOPE_API_KEY;
  if (!apiKey) {
    return safeJson(c, { error: "API key not configured" }, 500);
  }

  // The expand cache has no TTL and its text is rendered into the public bio
  // page, so a cache write is a page edit. Before 2026-09-28 anyone could
  // POST prefill_cache (or force + their own messages) and rewrite a bullet —
  // together with renderMd's unescaped href that was a stored XSS.
  // Only the prewarm scripts (x-admin-key) may write; visitors only read.
  if ((body.prefill_cache !== undefined || body.force) && !isAdmin) {
    return safeJson(c, { error: "Forbidden" }, 403);
  }

  // Assemble the conversation. Visitors never choose the system prompt.
  if (!isAdmin) {
    const mode = (typeof body.mode === "string" && PROMPT_MODES.has(body.mode)
      ? body.mode
      : "ama") as PromptMode;
    const lang = body.lang === "zh" ? "zh" : "en";
    let convo: ChatMsg[] | null;
    let ticker = "";

    if (EXPAND_MODES.has(mode)) {
      // Expand is fully server-built: prompt and request text both come from the ticker.
      ticker = typeof body.ticker === "string" ? body.ticker.trim() : "";
      if (!TICKER_RE.test(ticker)) {
        return safeJson(c, { error: "invalid ticker" }, 400);
      }
      const zh = mode === "full-expand" && lang === "zh";
      convo = [{
        role: "user",
        content: zh
          ? "展开讲述：" + ticker + "。详细说明做了什么、成果和背景。"
          : mode === "full-expand"
            ? "Expand on: " + ticker + ". Give more detail on what was done, the outcomes, and context."
            : "Expand on: " + ticker + ". Give more detail about what PENG did, the outcomes, and context.",
      }];
      // Cache key is derived, not trusted: en and zh stay separate, nothing else is addressable.
      cacheKey = CACHE_PREFIX + (zh ? ticker + "_zh" : ticker).toLowerCase().replace(/\s+/g, "-");
    } else {
      if (body.messages.some((m: any) => m && textLen(m.content) > MAX_TEXT_CHARS)) {
        return safeJson(c, { error: `Message too long: at most ${MAX_TEXT_CHARS} characters of text per message` }, 400);
      }
      convo = cleanVisitorMessages(body.messages);
      if (!convo) return safeJson(c, { error: "invalid messages" }, 400);
      // Chat is never cacheable: a visitor-supplied cache_key would read someone else's expand text.
      cacheKey = null;
    }
    body.messages = [{ role: "system", content: systemPrompt(mode, ticker, lang) }, ...convo];
  }

  // ========================================
  // PREFILL PATH: write pre-generated text directly to cache
  // ========================================
  if (cacheKey && body.prefill_cache && typeof body.prefill_cache === "string") {
    if (c.env.UPSTASH_REDIS_REST_URL) {
      try {
        await getRedis(c.env).set(cacheKey, body.prefill_cache);
        return safeJson(c, { cached: false, text: body.prefill_cache, prefilled: true });
      } catch (e) {
        projectLog.error("Redis prefill error:", 586, asciiSafe(String(e)));
        return safeJson(c, { error: "Redis prefill failed" }, 500);
      }
    }
    return safeJson(c, { error: "Redis not configured" }, 500);
  }

  // ========================================
  // CACHEABLE PATH (expand bullets)
  // Non-streaming: check cache → call API → cache result → return JSON
  // ========================================
  if (cacheKey) {
    // Check cache (skip if force=true)
    if (!body.force && c.env.UPSTASH_REDIS_REST_URL) {
      try {
        const cached = await getRedis(c.env).get<string>(cacheKey);
        if (cached) {
          return safeJson(c, { cached: true, text: cached });
        }
      } catch (e) {
        projectLog.error("Redis read error:", 606, asciiSafe(String(e)));
      }
    }

    // global daily hard cap (spendCapped, model-gateway.ts; ported from PR #5 by QiShaoXuan): fails open, cached a
    // minute; cached answers above still go out
    if (await spendCapped(c.env)) {
      return safeJson(c, { error: "The bot is resting for today. Try again tomorrow." }, 503);
    }

    // Cache miss — Bedrock first (Sonnet 5.5 through Vercel), OpenRouter (Sonnet 4.6) if it fails
    let text = "";
    try {
      const br: any = await new LLM(c.executionCtx as any, c.env).bedrock({ model: AMA_BEDROCK_MODEL, messages: body.messages, max_tokens: amaBedrockTokens(maxTokens) });
      if (br.ok) text = br.text || "";
    } catch (e) {
      projectLog.error("expand bedrock failed, OpenRouter next", 622, asciiSafe(String((e as any)?.message || e)));
    }
    if (!text) {
    const orKeyExpand = c.env.OPENROUTER_API_KEY;
    if (!orKeyExpand) {
      return safeJson(c, { error: "OpenRouter key not configured" }, 500);
    }
    const expandModel = "anthropic/claude-sonnet-4.6";
    const expandCountry = c.req.header("cf-ipcountry") || "";
    const expandCNHK = expandCountry === "CN" || expandCountry === "HK";
    const expandUrl = expandCNHK
      ? "https://vercel-proxy-nine-black.vercel.app/api/v1/chat/completions"
      : "https://openrouter.ai/api/v1/chat/completions";
    const expandKey = expandCNHK ? c.env.PROXY_SECRET : orKeyExpand;

    // Encode body as Uint8Array — avoids workerd Rust str-slice panic.
    const expandBody = new TextEncoder().encode(JSON.stringify({
      model: expandModel,
      max_tokens: maxTokens,
      stream: false,
      messages: body.messages,
    }));
    const apiResponse = await fetch(expandUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${expandKey}`,
        // Vercel proxy uses this instead of its own env copy of the key
        ...(expandCNHK ? { "x-or-key": orKeyExpand } : {}),
      },
      body: expandBody,
    });

    if (!apiResponse.ok) {
      const errBody = await apiResponse.text();
      projectLog.error("OpenRouter expand error:", 657, apiResponse.status, asciiSafe(errBody));
      return safeJson(c, { error: "Upstream API error", status: apiResponse.status, detail: asciiSafe(errBody) }, 502);
    }

    const result: any = await apiResponse.json();
    bioUsage(JSON.stringify({ via: "openrouter", model: result.model || expandModel, in: result.usage?.prompt_tokens || 0, out: result.usage?.completion_tokens || 0, cost: result.usage?.cost ?? null, src: "ask" }), c.env, c.executionCtx);
    text = result.choices?.[0]?.message?.content || "";
    }

    // Write to cache before returning (fast — Upstash REST is ~10ms).
    // Visitors' messages are client-built, so a visitor miss must not land in
    // the shared cache — otherwise any uncached key can be seeded with
    // attacker-chosen text. Keys are filled by prewarm.
    if (isAdmin && text && c.env.UPSTASH_REDIS_REST_URL) {
      try {
        await getRedis(c.env).set(cacheKey, text);
      } catch (e) {
        projectLog.error("Redis write error:", 674, asciiSafe(String(e)));
      }
    }

    return safeJson(c, { cached: false, text });
  }

  // ========================================
  // STREAMING PATH (AMA free-form chat) — Bedrock (Sonnet 5.5 through Vercel) first, OpenRouter / Sonnet 4.6 if it fails
  // ========================================
  const orKey = c.env.OPENROUTER_API_KEY;
  if (await spendCapped(c.env)) {
    return safeJson(c, { error: "The bot is resting for today. Try again tomorrow." }, 503);
  }

  // Extract user's question text (last user message; handle multi-modal content)
  const userMessages = body.messages.filter((m) => m.role === "user");
  const lastContent: unknown = userMessages.length > 0
    ? userMessages[userMessages.length - 1].content
    : "";
  const question = typeof lastContent === "string"
    ? lastContent
    : Array.isArray(lastContent)
      ? lastContent
          .filter((b: any) => b.type === "text")
          .map((b: any) => b.text)
          .join("\n")
      : "";

  // RAG: retrieve relevant chunks from Vectorize + keyword search
  let ragMessages = body.messages;
  let ragChunksCount = 0;
  let ragCharsAdded = 0;
  let ragDebug: any = {};
  if (question && c.env.VECTORIZE && c.env.AI) {
    try {
      const rag = await ragRetrieve(c.env.AI, c.env.VECTORIZE, question);
      ragDebug = rag.debug || {};
      if (rag.texts.length > 0) {
        ragChunksCount = rag.texts.length;
        const ragContext = rag.texts.join("\n\n---\n\n");

        // Collect relevant links from matched chunk metadata
        const linksBlock = rag.links.length > 0
          ? "\n\n## RELEVANT LINKS (MUST include these as markdown hyperlinks when discussing the topics above)\n\n" +
            rag.links.map((l) => `- ${l}`).join("\n")
          : "";

        ragCharsAdded = ragContext.length + linksBlock.length;

        // Inject RAG context + links into the system message.
        // If the caller sent no system message (e.g. bare API / MCP calls),
        // create one — otherwise the retrieved context would be silently dropped
        // and the model falls back to web search / its own priors.
        const ragBlock =
          "\n\n## RETRIEVED CONTEXT (from source documents — use these details to give richer, more specific answers)\n\n" +
          ragContext +
          linksBlock;
        const sysIdx = ragMessages.findIndex((m) => m.role === "system");
        if (sysIdx >= 0) {
          ragMessages = [...ragMessages];
          ragMessages[sysIdx] = {
            ...ragMessages[sysIdx],
            content: ragMessages[sysIdx].content + ragBlock,
          };
        } else {
          ragMessages = [
            {
              role: "system",
              content: systemPrompt("api") + ragBlock,
            },
            ...ragMessages,
          ];
        }
      }
    } catch (e: any) {
      projectLog.error("RAG retrieval error:", 750, asciiSafe(String(e?.message || e)), asciiSafe(String(e?.stack || "")));
      ragDebug = { error: String(e?.message || e) };
    }
  }
  // Calculate total input chars sent to model
  const totalInputChars = ragMessages.reduce((sum, m) => {
    const c = typeof m.content === "string" ? m.content : JSON.stringify(m.content);
    return sum + c.length;
  }, 0);

  // Bedrock: its reply text arrives as plain bytes; the page gets the same SSE as before ({text} …, then {done})
  let bedrockText: ReadableStream<Uint8Array> | null = null;
  try {
    bedrockText = await new LLM(c.executionCtx as any, c.env).bedrockStream({ model: AMA_BEDROCK_MODEL, messages: ragMessages, max_tokens: amaBedrockTokens(maxTokens), end_marker: true });
  } catch (e) {
    projectLog.error("ama bedrock failed, OpenRouter next", 765, asciiSafe(String((e as any)?.message || e)));
  }
  if (bedrockText) {
    const enc = new TextEncoder(), dec = new TextDecoder();
    const db = c.env.DB, ctx = c.executionCtx, rd = bedrockText.getReader();
    let answer = "", tail = "", over = false, first = "";
    // the stream ends with NUL + "END:<stop|length|error|none>" (end_marker): kept apart from the answer, it says how
    // the answer ended. Before 11-18 a stream that failed part-way (an error event after the 200) was sent as a whole
    // answer, and one that failed before its first word as an empty one.
    const take = (t: string) => { if (tail) { tail += t; return ""; } const i = t.indexOf("\u0000"); if (i < 0) return t; tail = t.slice(i); return t.slice(0, i); };
    const next = async () => { const { done, value } = await rd.read(); if (done) { over = true; return take(dec.decode()); } return take(dec.decode(value, { stream: true })); };
    // the first words are waited for before answering: a stream that ends with none goes to OpenRouter below
    try { while (!first && !over) first = await next(); } catch (e) { over = true; projectLog.error("ama bedrock stream read error:", 777, asciiSafe(String(e))); }
    if (first) {
    const out = new ReadableStream<Uint8Array>({
      async start(controller) {
        const say = (t: string) => { if (t) { answer += t; controller.enqueue(enc.encode("data: " + JSON.stringify({ text: t }) + "\n\n")); } };
        let broke = false;
        try {
          say(first);
          while (!over) say(await next());
        } catch (e) {
          broke = true;
          projectLog.error("ama bedrock stream read error:", 788, asciiSafe(String(e)));
        }
        const why = (tail.match(/END:(\w+)/) || [])[1] || "";
        controller.enqueue(enc.encode("data: " + JSON.stringify({
          done: true, via: "bedrock", rag_chunks: ragChunksCount, rag_chars: ragCharsAdded, input_chars: totalInputChars,
          rag_debug: ragDebug, web_search_used: false, web_sources: [],
          ...(broke || why === "error" || why === "none" ? { error: true } : {}),
        }) + "\n\n"));
        if (db && question) {
          ctx.waitUntil(
            ensureTable(db).then(() =>
              db.prepare("INSERT INTO ama_logs (ip, question, answer) VALUES (?, ?, ?)")
                .bind(ip, asciiSafe(question, 5000), asciiSafe(answer, 50000)).run()
            ).catch((e) => projectLog.error("D1 log error:", 801, asciiSafe(String(e))))
          );
        }
        controller.close();
      },
    });
    return new Response(out, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
    });
    }
    projectLog.error("ama bedrock gave no text, OpenRouter next", 811, asciiSafe(tail.slice(1)));
  }

  if (!orKey) {
    return safeJson(c, { error: "OpenRouter key not configured" }, 500);
  }
  const country = c.req.header("cf-ipcountry") || "";
  const isCNHK = country === "CN" || country === "HK";
  const chatModel = "anthropic/claude-sonnet-4.6";

  // CN/HK: route through openrouter-proxy worker for better latency
  const chatUrl = isCNHK
    ? "https://vercel-proxy-nine-black.vercel.app/api/v1/chat/completions"
    : "https://openrouter.ai/api/v1/chat/completions";
  const chatKey = isCNHK ? c.env.PROXY_SECRET : orKey;

  // Attach openrouter:web_search server tool — Sonnet decides per system-prompt rules
  // whether to invoke it. OpenRouter only bills when the tool actually executes.
  const chatPayload: any = {
    model: chatModel,
    max_tokens: maxTokens,
    stream: true,
    messages: ragMessages,
    stream_options: { include_usage: true },
    tools: [{
      type: "openrouter:web_search",
      parameters: { max_results: 5, search_context_size: "low" },
    }],
  };

  // Encode body as Uint8Array so workerd treats it as binary,
  // avoiding Rust str-slice panic on multi-byte UTF-8 boundaries.
  const chatBody = new TextEncoder().encode(JSON.stringify(chatPayload));
  const apiResponse = await fetch(chatUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${chatKey}`,
      // Vercel proxy uses this instead of its own env copy of the key
      ...(isCNHK ? { "x-or-key": orKey } : {}),
    },
    body: chatBody,
  });

  if (!apiResponse.ok) {
    const errBody = await apiResponse.text();
    projectLog.error("OpenRouter error:", 857, apiResponse.status, asciiSafe(errBody));
    return safeJson(c, { error: "Upstream API error", status: apiResponse.status, detail: asciiSafe(errBody) }, 502);
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let buf = "";
  let sentDone = false;
  let fullAnswer = "";
  let lastUsage: any = null;

  // Web-search citation accumulator. Deduped by URL; preserves first-seen title.
  const webSourcesMap = new Map<string, { url: string; title: string }>();
  function collectAnnotations(arr: any) {
    if (!Array.isArray(arr)) return;
    for (const a of arr) {
      const url = a?.url || a?.url_citation?.url;
      if (!url || typeof url !== "string") continue;
      if (webSourcesMap.has(url)) continue;
      const title = String(a?.title || a?.url_citation?.title || url);
      webSourcesMap.set(url, { url, title });
    }
  }

  // Capture DB + executionCtx for use inside transform closure
  const db = c.env.DB;
  const ctx = c.executionCtx;

  // Manual reader loop instead of pipeThrough(TransformStream) —
  // avoids workerd Rust-layer str slice panic on multi-byte UTF-8 chunk boundaries.
  const reader = apiResponse.body!.getReader();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      function emitDone() {
        if (sentDone) return;
        sentDone = true;

        const webSources = [...webSourcesMap.values()];
        // Fallback: if the model invoked web_search but forgot the **Web sources** footer,
        // append it as one final streamed text chunk so the client renders it.
        if (
          webSources.length > 0 &&
          !/\*\*Web sources\*\*/i.test(fullAnswer)
        ) {
          const footer = "\n\n**Web sources**\n" +
            webSources.map((s, i) => `- [${i + 1}] [${s.title}](${s.url})`).join("\n");
          fullAnswer += footer;
          controller.enqueue(
            encoder.encode("data: " + JSON.stringify({ text: footer }) + "\n\n")
          );
        }

        const donePayload: any = {
          done: true,
          rag_chunks: ragChunksCount,
          rag_chars: ragCharsAdded,
          input_chars: totalInputChars,
          rag_debug: ragDebug,
          web_search_used: webSources.length > 0,
          web_sources: webSources,
        };
        if (lastUsage) donePayload.usage = lastUsage;
        bioUsage(JSON.stringify({ via: "openrouter", model: chatModel, stream: true, in: lastUsage?.prompt_tokens || 0, out: lastUsage?.completion_tokens || 0, cost: lastUsage?.cost ?? null, src: "ask" }), c.env, c.executionCtx);
        controller.enqueue(
          encoder.encode("data: " + JSON.stringify(donePayload) + "\n\n")
        );

        // Fire-and-forget: log to D1 after stream completes
        if (db && question) {
          ctx.waitUntil(
            ensureTable(db).then(() =>
              db.prepare(
                "INSERT INTO ama_logs (ip, question, answer) VALUES (?, ?, ?)"
              ).bind(ip, asciiSafe(question, 5000), asciiSafe(fullAnswer, 50000)).run()
            ).catch((e) => projectLog.error("D1 log error:", 931, asciiSafe(String(e))))
          );
        }
      }

      function processBuffer() {
        const lines = buf.split("\n");
        buf = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (data === "[DONE]") {
            emitDone();
            continue;
          }
          try {
            const parsed = JSON.parse(data);
            const choice = parsed.choices?.[0];
            const delta = choice?.delta;
            if (delta?.content) {
              fullAnswer += delta.content;
              controller.enqueue(
                encoder.encode(
                  "data: " + JSON.stringify({ text: delta.content }) + "\n\n"
                )
              );
            }
            // OpenRouter web_search emits url_citation annotations on the delta
            // (Anthropic) or sometimes on the final message object — capture both.
            if (delta?.annotations) collectAnnotations(delta.annotations);
            if (choice?.message?.annotations) collectAnnotations(choice.message.annotations);
            if (parsed.usage) {
              lastUsage = parsed.usage;
            }
            if (choice?.finish_reason) {
              emitDone();
            }
          } catch {
            // skip unparseable
          }
        }
      }

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          processBuffer();
        }
        // Flush remaining bytes from decoder + buffer
        buf += decoder.decode();
        if (buf) processBuffer();
        emitDone();
        controller.close();
      } catch (e) {
        projectLog.error("Stream read error:", 988, asciiSafe(String(e)));
        emitDone();
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
    },
  });
});

export default observeWorker("bio-proxy", {
  fetch: app.fetch,
  async scheduled(_ev: any, env: any, ctx: any) { ctx.waitUntil(spendCheck(env).catch((e: any) => projectLog.error("spend check", 1005, e))); },
});

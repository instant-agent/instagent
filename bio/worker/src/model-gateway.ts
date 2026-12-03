import { withService, observeEnv, logSpan as boundarySpan, logEvent, createLogger } from "../../../relink-relay/live/observability.js";
import { fetchPublic } from "../../../relink-relay/live/public-fetch.js";
const projectLog = createLogger("bio-proxy", "bio/worker/src/model-gateway.ts");
import { WorkerEntrypoint } from "cloudflare:workers";
import type { Bindings } from "./bindings";

// Internal-only LLM access for sibling workers (relink-relay) via a service binding
// with entrypoint = "LLM". Not routable from the internet, so the OpenRouter key
// never leaves this worker. Callers pick a model from MODELS, set max_tokens and
// send the full conversation (no output cap, no message truncation).
// Kept in sync with the live record under live-2026-10-13-relay-sig/ (chatStream,
// end_marker, decide, CN/HK retry via the Vercel proxy, Sonnet 5.5 / Opus 5.5).
// every model call's tokens, kept in D1 (usage_log) for the live board's cost a person (11-06, the user: "人均token成本"):
// the log line as before, and a row; Bedrock gives no price, so its cost is the first-party list price a million tokens
// (Sonnet 5.5 $2 / $10, Haiku 5.5 $0.10 / $0.50, Opus 5.5 $4 / $20, Sonnet 4.6 $3 / $15): an estimate; OpenRouter's own cost when it gives one
const PRICE: Record<string, [number, number]> = { "claude-sonnet-5.5": [2, 10], "claude-haiku-5.5": [0.1, 0.5], "claude-opus-5.5": [4, 20], "claude-sonnet-4.6": [3, 15] };
let USAGE_ENV: any = null, USAGE_CTX: any = null, usageReady = false;
// a call's cost with prompt caching (11-25, PROMPT_CACHE): written cache tokens at 1.25x the input price, read ones at 0.1x
function cachedCost(model: string, inp: number, cw: number, cr: number, out: number): number | null {
  const mk = String(model || "").replace(/-(\d)-(\d)(?!\d)/, "-$1.$2"), k = Object.keys(PRICE).find((x) => mk.includes(x));
  return k ? (inp * PRICE[k][0] + cw * PRICE[k][0] * 1.25 + cr * PRICE[k][0] * 0.1 + out * PRICE[k][1]) / 1e6 : null;
}
// more words for the system prompt, whether it is a string or (cached) blocks
function sysAdd(sys: any, extra: string): any {
  if (Array.isArray(sys)) return [...sys, { type: "text", text: extra }];
  return `${sys ? sys + "\n\n" : ""}${extra}`;
}
// what a call is for (11-06, the user: "deepseek 都是匹配 sonnet都是对话"): told by the model, DeepSeek is the matching and
// the Claude models are the conversation, so the rows need nothing more than the model
const isMatch = (model: string) => /deepseek/i.test(model);
// Global daily hard cap on model spend (ported from PR #5 by QiShaoXuan, 11-26). spendCheck (spend-alerts.ts, the
// 10-minute cron) already sums the last 24 hours (the larger of usage_log and OpenRouter's own count) and keeps that
// figure in spend_cap; here each isolate reads it at most once a minute (one primary-key row), never per call. Above
// SPEND_HARD_CAP_USD (unset: $3000) model calls through this gateway and /ask are refused. It fails open: an invalid or
// non-positive cap, a figure older than 30 minutes (cron not running), a missing table or any error means no cap.
const SPEND_CAP_DEFAULT = 3000, SPEND_CAP_STALE_MS = 30 * 60e3, SPEND_CAP_READ_MS = 60e3;
let spendDay: { read: number; at: number; usd: number } = { read: 0, at: 0, usd: 0 };
export function spendCapUsd(env: any): number | null {
  const v = env?.SPEND_HARD_CAP_USD;
  if (v === undefined || v === null || String(v).trim() === "") return SPEND_CAP_DEFAULT;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}
// the cron's figure, also kept in this isolate straight away
export function noteSpendDay(usd: number, at = Date.now()) {
  if (Number.isFinite(usd)) spendDay = { read: at, at, usd };
}
export async function spendCapped(env: any): Promise<boolean> {
  try {
    const cap = spendCapUsd(env);
    if (cap === null || !env?.DB) return false;
    const now = Date.now();
    if (now - spendDay.read > SPEND_CAP_READ_MS) {
      spendDay.read = now; // one read a minute even when it fails
      const r: any = await env.DB.prepare("SELECT at, usd FROM spend_cap WHERE k = 'day'").first().catch(() => null);
      if (r && Number.isFinite(Number(r.usd))) spendDay = { read: now, at: Number(r.at) || 0, usd: Number(r.usd) };
    }
    if (now - spendDay.at > SPEND_CAP_STALE_MS) return false;
    if (spendDay.usd < cap) return false;
    projectLog.error("SPEND CAP", 59, JSON.stringify({ usd: spendDay.usd, cap, at: spendDay.at }));
    return true;
  } catch {
    return false;
  }
}
const SPEND_CAP_ERROR = "daily model spend cap reached";

// the caller's own name for a call (req.use, e.g. "paper-write"), kept as the usage row's src so its cost is counted
// apart (11-29, the user on the paper agent: "回头看看token消耗再说"); only a short plain word, never "test" (the
// board leaves test rows out)
export function useSrc(req: any): { src?: string } {
  const u = typeof req?.use === "string" ? req.use.trim().toLowerCase() : "";
  return /^[a-z][a-z0-9-]{1,19}$/.test(u) && u !== "test" ? { src: u } : {};
}
export function bioUsage(line: string, env?: any, ctx?: any) {
  projectLog.log("bio usage", 68, line);
  if (env) { USAGE_ENV = env; if (ctx) USAGE_CTX = ctx; }
  const db = USAGE_ENV?.DB;
  if (!db) return;
  try {
    // Bedrock names them claude-sonnet-5-5, the list claude-sonnet-5.5
    const u = JSON.parse(line), m = String(u.model || ""), mk = m.replace(/-(\d)-(\d)(?!\d)/, "-$1.$2"), k = Object.keys(PRICE).find((x) => mk.includes(x));
    const tin = Number(u.in) || 0, tout = Number(u.out) || 0;
    const cost = typeof u.cost === "number" ? u.cost : k ? (tin * PRICE[k][0] + tout * PRICE[k][1]) / 1e6 : 0;
    const p = (async () => {
      if (!usageReady) { await db.prepare("CREATE TABLE IF NOT EXISTS usage_log (at INTEGER, via TEXT, model TEXT, tin INTEGER, tout INTEGER, cost REAL, src TEXT, est INTEGER)").run(); usageReady = true; }
      await db.prepare("INSERT INTO usage_log (at, via, model, tin, tout, cost, src) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(Date.now(), String(u.via || ""), m.slice(0, 80), tin, tout, cost, u.src ? String(u.src).slice(0, 20) : null).run();
    })().catch((e) => projectLog.error("usage log", 80, e));
    try { USAGE_CTX?.waitUntil?.(p); } catch {}
  } catch {}
}

export class LLM extends WorkerEntrypoint<Bindings> {
  private get personalProvider() {
    return this.env.MODEL_PROVIDER === "deepseek" || this.env.MODEL_PROVIDER === "openai-compatible";
  }
  private completionTarget(req: any) {
    if (!this.personalProvider) return { via: "openrouter", model: req.model };
    const visual = req.messages?.some((m: any) => Array.isArray(m.content) && m.content.some((p: any) => p.type !== "text"));
    if (visual) return { via: "openrouter", model: this.env.OPENROUTER_VISION_MODEL };
    if (this.env.MODEL_PROVIDER === "openai-compatible") return { via: "openai-compatible", model: this.env.MODEL_NAME };
    return { via: "deepseek", model: "deepseek-flash" };
  }
  private async completion(body: string) {
    if (this.personalProvider) {
      const request = JSON.parse(body);
      if (this.completionTarget(request).via === "openrouter") {
        if (!this.env.OPENROUTER_VISION_MODEL || !this.env.OPENROUTER_API_KEY) {
          return new Response("Configure OPENROUTER_VISION_MODEL and OPENROUTER_API_KEY for visual material", { status: 422 });
        }
        request.model = this.env.OPENROUTER_VISION_MODEL;
        return fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST", redirect: "manual",
          headers: { Authorization: `Bearer ${this.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify(request)
        });
      }
      const compatible = this.env.MODEL_PROVIDER === "openai-compatible";
      const key = compatible ? this.env.MODEL_API_KEY : this.env.DEEPSEEK_API_KEY;
      if (!key) return new Response("Text model key missing", { status: 503 });
      request.model = this.completionTarget(request).model;
      delete request.reasoning;
      delete request.usage;
      if (request.stream) request.stream_options = { include_usage: true };
      if (compatible) {
        if (!this.env.MODEL_BASE_URL || !request.model) return new Response("Text model configuration incomplete", { status: 503 });
        return fetch(this.env.MODEL_BASE_URL.replace(/\/+$/, "") + "/chat/completions", {
          method: "POST", redirect: "manual",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify(request)
        });
      }
      request.thinking = { type: "disabled" };
      if (request.response_format?.type === "json_schema") {
        const schema = request.response_format.json_schema.schema;
        request.messages = [{ role: "system", content: "Return JSON matching this schema: " + JSON.stringify(schema) }, ...request.messages];
        request.response_format = { type: "json_object" };
      }
      for (const message of request.messages) {
        if (!Array.isArray(message.content)) continue;
        message.content = message.content.map((part: any) => part.text).join("\n");
      }
      return fetch("https://api.deepseek.com/chat/completions", {
        method: "POST", redirect: "manual",
        headers: { Authorization: `Bearer ${this.env.DEEPSEEK_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(request)
      });
    }
    return fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", headers: { Authorization: `Bearer ${this.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" }, body
    });
  }
  constructor(ctx: any, env: any) { super(ctx, observeEnv(env)); USAGE_ENV = env; USAGE_CTX = ctx; }
  // the tokens and cost since a time (ms), for the live board: calls, tokens in and out, cost in dollars, by model.
  // Rows marked src "test" (staging, arm3, testenv, sims from hosting IPs; set from each call's trace, 11-09) are left out
  // a model call another worker made without this one (the relay's direct OpenRouter calls and its Workers AI last
  // resort, 11-23, the user: spend alerts "全面覆盖"), so the spend alerts and the live board count it too
  async record(row: any, remoteLogContext?: any) {
    return withService("bio-proxy", this.env, () => boundarySpan("rpc.record", {}, async () => {
    const n = (x: any) => Number.isFinite(Number(x)) && Number(x) >= 0 ? Number(x) : 0;
    const via = String(row?.via || "other").slice(0, 40), model = String(row?.model || "?").slice(0, 80);
    // Workers AI gives no price: Llama 3.3 70B fp8-fast at its list price ($0.29 / $2.25 a million tokens), an estimate
    const cost = typeof row?.cost === "number" ? n(row.cost) : via === "workers-ai" ? (n(row.in) * 0.293 + n(row.out) * 2.253) / 1e6 : undefined;
    bioUsage(JSON.stringify({ via, model, in: n(row?.in), out: n(row?.out), ...cost !== undefined ? { cost } : {}, src: row?.src }), this.env);
    return { ok: true };

    }, remoteLogContext, "bio-proxy"));
  }
  async usage(since: number, remoteLogContext?: any) {
    return withService("bio-proxy", this.env, () => boundarySpan("rpc.usage", {}, async () => {
    const db = (this.env as any).DB;
    try {
      // a table from before the src column (the history not yet rebuilt) is read whole, as before
      const live = await db.prepare("SELECT src FROM usage_log LIMIT 1").all().then(() => "AND COALESCE(src, '') != 'test'", () => "");
      const rows = (await db.prepare(`SELECT model, COUNT(*) AS calls, SUM(tin) AS tin, SUM(tout) AS tout, SUM(cost) AS cost, SUM(CASE WHEN cost > 0 THEN 0 ELSE tin END) AS tin0, SUM(CASE WHEN cost > 0 THEN 0 ELSE tout END) AS tout0 FROM usage_log WHERE at >= ? ${live} GROUP BY 1`).bind(+since || 0).all()).results || [];
      // rows kept with cost 0 (before Bedrock's names matched the price list, and the ones read back from the logs): priced
      // again from their own tokens
      for (const r of rows as any[]) { const mk = String(r.model || "").replace(/-(\d)-(\d)(?!\d)/, "-$1.$2"), k = Object.keys(PRICE).find((x) => mk.includes(x)); if (k) r.cost = (r.cost || 0) + ((r.tin0 || 0) * PRICE[k][0] + (r.tout0 || 0) * PRICE[k][1]) / 1e6; delete r.tin0; delete r.tout0; }
      const sum = (xs: any[]) => xs.reduce((a: any, r: any) => ({ calls: a.calls + (r.calls || 0), tin: a.tin + (r.tin || 0), tout: a.tout + (r.tout || 0), cost: a.cost + (r.cost || 0) }), { calls: 0, tin: 0, tout: 0, cost: 0 });
      const first = (await db.prepare(`SELECT MIN(at) AS a FROM usage_log WHERE at >= ? ${live}`).bind(+since || 0).first()) as any;
      return { ...sum(rows), chat: sum(rows.filter((r: any) => !isMatch(String(r.model || "")))), match: sum(rows.filter((r: any) => isMatch(String(r.model || "")))), from: first?.a || null, by: rows };
    } catch (e: any) { return { calls: 0, tin: 0, tout: 0, cost: 0, by: [], error: String(e?.message || e).slice(0, 120) }; }

    }, remoteLogContext, "bio-proxy"));
  }
  // Callers may pick a model from this list; anything else falls back to the default.
  // Extra params per model (DeepSeek V4.1 Flash reasons by default; off for agent work).
  static MODELS: Record<string, Record<string, unknown>> = {
    "anthropic/claude-sonnet-4.6": {},
    "anthropic/claude-sonnet-5.5": {},
    "anthropic/claude-opus-5.5": {},
    // pictures again (11-04), from Bedrock; OpenRouter refuses Anthropic models for this account
    "anthropic/claude-haiku-5.5": {},
    "deepseek/deepseek-v4.1-flash": { reasoning: { enabled: false } },
    // the chat model while Anthropic answers 403 through OpenRouter (11-03), reasoning off for reply speed
    "deepseek/deepseek-v4-pro": { reasoning: { enabled: false } },
    // what the relay sees in pictures (figure checks, images people send, photos) while Anthropic answers 403 (11-03)
    "qwen/qwen3-vl-235b-a22b-instruct": {},
    // compared with Sonnet and DeepSeek V4 Pro on the 38 person and archive answers (11-04, the user: "再试试 qwen3.8 和
    // glm", "可以用 glm5.3"); nothing uses them unless a call names them. Reasoning off, as for DeepSeek, for the same reply speed
    // reasoning low, not off: both answered OpenRouter 400 with it off (11-04), which reasoning-only models do
    "qwen/qwen3.8-max-0902": { reasoning: { effort: "low" } },
    // the only size of the Qwen4 series on OpenRouter (11-24, the user: "白名单可以加大吧 你看看qwen4.0有什么尺寸的"), for the
    // search.neu.rip model comparison; reasons by default, the caller sets the effort; nothing uses it unless a call names it
    "qwen/qwen4-max": {},
    // also the relay's fallback when the chosen model fails (FALLBACK_MODEL, 11-04), before Workers AI's Llama
    "z-ai/glm-5.3": { reasoning: { effort: "low" } }
  };
  // The JSON shape an answer must have (relay's llm-json.js, 11-02): OpenRouter's response_format, a JSON schema, which
  // every model in MODELS follows. Anything else is not passed on.
  static format(req: any) {
    const f = req?.response_format;
    return f && f.type === "json_schema" && f.json_schema?.schema ? { response_format: f } : {};
  }
  // A caller may ask for reasoning on one call (true, or an effort level) or off (false): the network's
  // matching reasons, the turns people wait on do not (the user, 11-03: "推理可以开着啊，碰撞不需要那么高速相应").
  static reasoning(r: unknown): Record<string, unknown> {
    if (r === false || r === "none") return { reasoning: { enabled: false } };
    if (r === true) return { reasoning: { enabled: true } };
    if (["minimal", "low", "medium", "high", "xhigh"].includes(r as string)) return { reasoning: { effort: r } };
    return {};
  }
  // Anthropic models on Amazon Bedrock, through the Vercel proxy (11-04, the user: "那就切过去吧，应该就不要用 Replicate
  // 了…留一路 OpenRouter 兜底…effort 用 low"). Replicate is gone (it had no Sonnet 5.5, rewrote conversations as one
  // prompt, read tools back from text, and streamed by polling: 9 s for an answer Bedrock gives in 4–5 s, first words in
  // about 0.85 s). Every call is made from Vercel (iad1, /api/v1/bedrock, which holds the Bedrock key, Global inference
  // profile, no regional premium); this worker sends only the proxy secret. Switched per worker (SONNET_VIA=bedrock) or
  // per call (via: "bedrock" | "openrouter"). Bedrock speaks the Messages API, so the OpenAI-shaped calls the relay makes
  // are turned into it here (system, images, PDFs, tools and their results, a JSON schema) and the answers back.
  // A failed Bedrock call (after its retries) goes on to OpenRouter as before, which stays as the fallback.
  static BEDROCK: Record<string, string> = {
    "anthropic/claude-sonnet-5.5": "claude-sonnet-5-5",
    "anthropic/claude-opus-5.5": "claude-opus-5-5",
    // what reads pictures again (11-04, the user: "原本用 Haiku，后来换成了 Qwen-VL，也可以通过这个切回 Haiku")
    "anthropic/claude-haiku-5.5": "claude-haiku-5-5"
  };
  static VERCEL_BEDROCK = "https://vercel-proxy-nine-black.vercel.app/api/v1/bedrock";
  viaBedrock(req: any) {
    if (this.personalProvider) return null;
    const via = req.via || this.env.SONNET_VIA || "openrouter";
    // "replicate" (a relay not yet told) means Bedrock too: Replicate is no longer called
    return (via === "bedrock" || via === "replicate") && req.model in LLM.BEDROCK ? LLM.BEDROCK[req.model] : null;
  }
  static text(c: any): string {
    return typeof c === "string" ? c : Array.isArray(c) ? c.map((p: any) => p?.text || "").filter(Boolean).join("\n") : "";
  }
  // effort: low unless the call asks for more (the matching's reasons); thinking can't be turned off on Claude 5.5
  static effort(r: unknown): string {
    if (r === true) return "medium";
    return ["medium", "high", "xhigh", "max"].includes(r as string) ? (r as string) : "low";
  }
  // one OpenAI content part -> Anthropic blocks (data: URLs only for pictures and PDFs, which is what the relay sends;
  // an http(s) picture is fetched here, since Bedrock takes no URL sources)
  static async part(p: any): Promise<any[]> {
    if (!p) return [];
    if (typeof p === "string") return p ? [{ type: "text", text: p }] : [];
    if (p.type === "text") return p.text ? [{ type: "text", text: p.text }] : [];
    const dataURL = async (u: string): Promise<[string, string] | null> => {
      const m = /^data:([^;,]+);base64,(.*)$/s.exec(u || "");
      if (m) return [m[1].toLowerCase(), m[2]];
      if (!/^https?:\/\//.test(u || "")) return null;
      try {
        // (11-23, audit 3.5) a named public host on every hop, at most 3 redirects, and 5 MB counted as it arrives
        const { response: r } = await fetchPublic(u, { redirects: 3, timeout: 10000 });
        if (!r || !r.ok || Number(r.headers.get("content-length")) > 5e6 || !r.body) return null;
        const chunks: Uint8Array[] = [];
        let size = 0;
        const rd = r.body.getReader();
        for (;;) {
          const { done, value } = await rd.read();
          if (done) break;
          size += value.byteLength;
          if (size > 5e6) { await rd.cancel().catch(() => {}); return null; }
          chunks.push(value);
        }
        const buf = new Uint8Array(size);
        { let o = 0; for (const c of chunks) { buf.set(c, o); o += c.byteLength; } }
        let s = "";
        for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        return [(r.headers.get("content-type") || "image/jpeg").split(";")[0].trim().toLowerCase(), btoa(s)];
      } catch { return null; }
    };
    if (p.type === "image_url") {
      const d = await dataURL(p.image_url?.url || p.image_url);
      if (!d) return [];
      const type = d[0] === "image/jpg" ? "image/jpeg" : d[0];
      if (!["image/jpeg", "image/png", "image/gif", "image/webp"].includes(type)) return [{ type: "text", text: `(an attachment of type ${type} that cannot be shown)` }];
      return [{ type: "image", source: { type: "base64", media_type: type, data: d[1] } }];
    }
    if (p.type === "file") {
      const d = await dataURL(p.file?.file_data || "");
      return d && d[0] === "application/pdf" ? [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: d[1] } }] : [];
    }
    return [];
  }
  // the relay's OpenAI-shaped request -> a Messages API body
  async toAnthropic(req: any, tools?: any[]) {
    const msgs: any[] = req.messages || [];
    const system = msgs.filter((m) => m.role === "system").map((m) => LLM.text(m.content)).filter(Boolean).join("\n\n");
    const out: any[] = [];
    const push = (role: string, blocks: any[]) => {
      if (!blocks.length) return;
      const last = out[out.length - 1];
      if (last && last.role === role) last.content.push(...blocks); else out.push({ role, content: blocks });
    };
    for (const m of msgs) {
      if (m.role === "system") continue;
      if (m.role === "tool") { push("user", [{ type: "tool_result", tool_use_id: String(m.tool_call_id || "x"), content: LLM.text(m.content) || "(empty)" }]); continue; }
      const parts = Array.isArray(m.content) ? m.content : [m.content];
      const blocks = (await Promise.all(parts.map((p: any) => LLM.part(p)))).flat();
      if (m.role === "assistant") {
        for (const c of m.tool_calls || []) {
          let input: any = {};
          try { input = typeof c.function?.arguments === "string" ? JSON.parse(c.function.arguments || "{}") : c.function?.arguments || {}; } catch {}
          blocks.push({ type: "tool_use", id: String(c.id || `call_${blocks.length}`), name: String(c.function?.name || c.name || "tool"), input });
        }
        push("assistant", blocks);
      } else push("user", blocks);
    }
    // a conversation must open with the user, and an assistant turn may not end it (no prefill on Claude 5.5)
    if (!out.length || out[0].role !== "user") out.unshift({ role: "user", content: [{ type: "text", text: "(start)" }] });
    if (out[out.length - 1].role === "assistant") out.push({ role: "user", content: [{ type: "text", text: "Continue." }] });
    const body: any = {
      model: LLM.BEDROCK[req.model],
      // Messages needs a limit: the caller's (the relay gives Claude 5 at least 8000), else 8000
      max_tokens: Math.min(64000, Number(req.max_tokens) > 0 ? Number(req.max_tokens) : 8000),
      ...system ? { system } : {},
      messages: out,
      output_config: { effort: LLM.effort(req.reasoning) }
    };
    const f = req.response_format;
    if (f?.type === "json_schema" && f.json_schema?.schema) body.output_config.format = { type: "json_schema", schema: f.json_schema.schema };
    if (tools?.length) {
      body.tools = tools.map((t: any) => { const fn = t.function || t; return { name: fn.name, ...fn.description ? { description: fn.description } : {}, input_schema: fn.parameters || { type: "object", properties: {} } }; });
      // forced tool choice is refused on Claude 5.5: "required" and a named tool become auto, said in the prompt
      const tc = req.tool_choice;
      if (tc === "none") body.tool_choice = { type: "none" };
      else {
        body.tool_choice = { type: "auto", ...req.parallel_tool_calls === false ? { disable_parallel_tool_use: true } : {} };
        const named = typeof tc === "object" ? tc?.function?.name : "";
        if (tc === "required" || named) body.system = `${body.system ? body.system + "\n\n" : ""}${named ? `Call the ${named} tool now.` : "Call one of the tools now."}`;
      }
    }
    // the caller asks for prompt caching (PROMPT_CACHE): the system prompt is one block marked as a cache breakpoint, so
    // tools + system are read from Bedrock's cache on the next call with the same prefix (5 minutes)
    if (req.cache && typeof body.system === "string" && body.system) body.system = [{ type: "text", text: body.system, cache_control: { type: "ephemeral" } }];
    return body;
  }
  // one call to Bedrock through Vercel, a busy or dropped one tried again (429: the wait it gives, else 1 s, 2 s…)
  async bedrockFetch(body: any, stream: boolean): Promise<Response> {
    const raw = () => fetch(LLM.VERCEL_BEDROCK, { method: "POST", headers: { Authorization: `Bearer ${this.env.PROXY_SECRET}`, "Content-Type": "application/json" }, body: JSON.stringify({ ...body, ...stream ? { stream: true } : {} }) });
    const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
    let last: Response | null = null;
    for (let i = 0; i < 4; i++) {
      let r: Response | null = null;
      try { r = await raw(); } catch (e) { projectLog.error("bedrock fetch", 297, String((e as any)?.message || e).slice(0, 120)); }
      if (r && r.status !== 429 && r.status < 500) return r;
      if (r) last = r;
      if (i === 3) break;
      const wait = Math.min(8000, 1000 * (Number(r?.headers.get("retry-after")) || i + 1)) + Math.floor(Math.random() * 400);
      logEvent("model.retry", { provider: "bedrock", status: r?.status, attempt: i + 2 }, "warn");
      await sleep(wait);
    }
    return last || new Response("bedrock unreachable", { status: 502 });
  }
  // a JSON schema Bedrock refuses (structured outputs take a subset of JSON Schema): the same call once more with the
  // schema in the system prompt, as the relay's answers are checked against it anyway (llm-json.js)
  async bedrockCall(req: any, tools?: any[], stream = false): Promise<Response> {
    if (await spendCapped(this.env)) return new Response(SPEND_CAP_ERROR, { status: 429 });
    let body = await this.toAnthropic(req, tools);
    let r = await this.bedrockFetch(body, stream);
    if (r.status === 400 && body.output_config.format) {
      const t = await r.clone().text();
      if (/schema|format|output_config/i.test(t)) {
        projectLog.error("bedrock schema refused", 316, t.slice(0, 200));
        const { format, ...oc } = body.output_config;
        body = { ...body, output_config: oc, system: sysAdd(body.system, `Answer with only one JSON object matching this JSON schema, nothing before or after it:\n${JSON.stringify(format.schema)}`) };
        r = await this.bedrockFetch(body, stream);
      }
    }
    return r;
  }
  // a whole answer: {ok, status, text, message (with tool_calls), usage}; a refusal counts as a failure
  async bedrock(req: any, tools?: any[], remoteLogContext?: any): Promise<any> {
    return withService("bio-proxy", this.env, () => boundarySpan("rpc.bedrock", {}, async () => {
    const t0 = Date.now(), model = LLM.BEDROCK[req.model];
    const r = await this.bedrockCall(req, tools);
    const raw = await r.text();
    if (!r.ok) { projectLog.log("bio error", 330, JSON.stringify({ via: "bedrock", model, status: r.status, error: raw.slice(0, 300) })); return { ok: false, status: r.status, error: raw.slice(0, 300), text: "" }; }
    let j: any;
    try { j = JSON.parse(raw); } catch { return { ok: false, status: 502, error: raw.slice(0, 300), text: "" }; }
    if (j.stop_reason === "refusal") { projectLog.log("bio error", 333, JSON.stringify({ via: "bedrock", model, status: 200, error: `refusal ${j.stop_details?.category || ""}` })); return { ok: false, status: 502, error: `refusal ${j.stop_details?.category || ""}`, text: "" }; }
    const blocks: any[] = j.content || [];
    const text = blocks.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
    const calls = blocks.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input || {}) } }));
    const cw = j.usage?.cache_creation_input_tokens || 0, cr = j.usage?.cache_read_input_tokens || 0;
    const usage = { prompt_tokens: (j.usage?.input_tokens || 0) + cw + cr, completion_tokens: j.usage?.output_tokens || 0, total_tokens: (j.usage?.input_tokens || 0) + cw + cr + (j.usage?.output_tokens || 0), via: "bedrock", model };
    const cost = cachedCost(model, j.usage?.input_tokens || 0, cw, cr, usage.completion_tokens);
    bioUsage(JSON.stringify({ ...useSrc(req), via: "bedrock", model, in: usage.prompt_tokens, out: usage.completion_tokens, ...cw || cr ? { cache_write: cw, cache_read: cr } : {}, ...cost != null ? { cost } : {}, s: (Date.now() - t0) / 1000, bedrock_ms: Number(r.headers.get("x-upstream-ms")) || null, stop: j.stop_reason, tools: !!tools?.length }));
    const message: any = { role: "assistant", content: calls.length && !text ? null : text, ...calls.length ? { tool_calls: calls } : {} };
    return { ok: true, status: 200, text, message, usage };

    }, remoteLogContext, "bio-proxy"));
  }
  // the answer as it is written: the reply text as bytes, then (end_marker) NUL + "END:<stop|length|error|none>"
  async bedrockStream(req: any, remoteLogContext?: any): Promise<ReadableStream<Uint8Array>> {
    return withService("bio-proxy", this.env, () => boundarySpan("rpc.bedrockStream", {}, async () => {
    const t0 = Date.now(), model = LLM.BEDROCK[req.model];
    const r = await this.bedrockCall(req, undefined, true);
    if (!r.ok || !r.body) { const e = (await r.text().catch(() => "")).slice(0, 300); projectLog.log("bio error", 351, JSON.stringify({ via: "bedrock", model, status: r.status, error: e, stream: true })); throw new Error(`llm ${r.status}`); }
    const dec = new TextDecoder(), enc = new TextEncoder(), marker = !!req.end_marker;
    let buf = "", event = "", finish = "", failed = false, chars = 0, timing: any = null, out = 0, inp = 0, inp0 = 0, cw = 0, cr = 0;
    const stops: Record<string, string> = { end_turn: "stop", stop_sequence: "stop", tool_use: "stop", max_tokens: "length", refusal: "error" };
    return r.body.pipeThrough(new TransformStream({
      transform(chunk: Uint8Array, ctl: TransformStreamDefaultController<Uint8Array>) {
        buf += dec.decode(chunk, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (line.startsWith("event:")) { event = line.slice(6).trim(); continue; }
          if (!line.startsWith("data:")) continue;
          let j: any;
          try { j = JSON.parse(line.slice(5).trim()); } catch { continue; }
          if (event === "timing") { timing = j; continue; }
          if (event === "error" || j.type === "error") { failed = true; continue; }
          if (j.type === "content_block_delta" && j.delta?.type === "text_delta" && j.delta.text) { chars += j.delta.text.length; ctl.enqueue(enc.encode(j.delta.text)); }
          // the prompt's tokens come once, at the start (11-09: streamed replies were logged without them, ~$2.6 of the
          // conference's $77 had to be estimated)
          if (j.type === "message_start") { const u = j.message?.usage || {}; inp0 = u.input_tokens || 0; cw = u.cache_creation_input_tokens || 0; cr = u.cache_read_input_tokens || 0; inp = inp0 + cw + cr; }
          if (j.type === "message_delta") { if (j.delta?.stop_reason) finish = stops[j.delta.stop_reason] || "stop"; out = j.usage?.output_tokens || out; }
        }
      },
      flush(ctl: TransformStreamDefaultController<Uint8Array>) {
        if (finish === "error") failed = true;
        const cost = cachedCost(model, inp0, cw, cr, out);
        bioUsage(JSON.stringify({ ...useSrc(req), via: "bedrock", model, stream: true, chars, in: inp, out, ...cw || cr ? { cache_write: cw, cache_read: cr } : {}, ...cost != null ? { cost } : {}, s: (Date.now() - t0) / 1000, first_text_ms: timing?.first_text_ms ?? null, finish: failed ? "error" : finish || "none" }));
        if (marker) ctl.enqueue(enc.encode(`\u0000END:${failed ? "error" : finish || "none"}`));
      }
    }));

    }, remoteLogContext, "bio-proxy"));
  }
  async chat(req: any, remoteLogContext?: any) {
    return withService("bio-proxy", this.env, () => boundarySpan("rpc.chat", {}, async () => { return this.chatAs(req);
    }, remoteLogContext, "bio-proxy"));
  }
  async chatAs(req: any, remoteLogContext?: any) {
    return withService("bio-proxy", this.env, () => boundarySpan("rpc.chatAs", {}, async () => {
    if (await spendCapped(this.env)) return { ok: false, status: 429, error: SPEND_CAP_ERROR, text: "" };
    // Bedrock first when this call goes there; a failure goes on to OpenRouter below, the fallback
    if (this.viaBedrock(req)) { const r = await this.bedrock(req); if (r.ok) return { ok: true, status: 200, text: r.text }; }
    const body = JSON.stringify({
        model: req.model && req.model in LLM.MODELS ? req.model : "anthropic/claude-sonnet-4.6",
        ...req.model && req.model in LLM.MODELS ? LLM.MODELS[req.model] : {},
        ...LLM.reasoning(req.reasoning),
        // No max_tokens unless the caller asks: reasoning models spend part of it thinking.
        ...req.max_tokens ? { max_tokens: req.max_tokens } : {},
        ...LLM.format(req),
        messages: req.messages || []
      });
    let r: Response = await this.completion(body);
    // OpenRouter refuses Anthropic models when the visitor is in mainland China / Hong Kong (the Worker's
    // subrequest carries their country). Retry from the US through the Vercel proxy, the same one /ask uses.
    if (!this.personalProvider && r.status === 403 && this.env.PROXY_SECRET) {
      r = await fetch("https://vercel-proxy-nine-black.vercel.app/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${this.env.PROXY_SECRET}`, "x-or-key": this.env.OPENROUTER_API_KEY, "Content-Type": "application/json" },
        body
      });
    }
    // OpenRouter's own reason (11-04: Qwen3.8 Max and GLM 5.3 answered 400 and nothing said why); no prompt in it
    if (!r.ok) { const error = (await r.text()).slice(0, 300); projectLog.log("bio error", 418, JSON.stringify({ ...this.completionTarget(req), status: r.status, error })); return { ok: false, status: r.status, error, text: "" }; }
    const j: any = await r.json();
    bioUsage(JSON.stringify({ ...useSrc(req), ...this.completionTarget(req), model: j.model || this.completionTarget(req).model, in: j.usage?.prompt_tokens || 0, out: j.usage?.completion_tokens || 0, cost: j.usage?.cost ?? null }));
    return { ok: true, status: 200, text: (j.choices?.[0]?.message?.content || "").trim() };

    }, remoteLogContext, "bio-proxy"));
  }
  // The same call with tools (11-03, arm 3 of the comparison: Codex's turns carry function tools and need the calls
  // back, which chat() drops): tools, tool_choice and parallel_tool_calls go through as given, and the answer is the
  // whole message (content and tool_calls) with the usage. Same models, same CN/HK retry.
  async chatTools(req: any, remoteLogContext?: any) {
    return withService("bio-proxy", this.env, () => boundarySpan("rpc.chatTools", {}, async () => {
    if (await spendCapped(this.env)) return { ok: false, status: 429, error: SPEND_CAP_ERROR };
    if (this.viaBedrock(req)) { const r: any = await this.bedrock(req, Array.isArray(req.tools) ? req.tools : []); if (r.ok) return { ok: true, status: 200, message: r.message, usage: r.usage }; }
    const body = JSON.stringify({
      model: req.model && req.model in LLM.MODELS ? req.model : "anthropic/claude-sonnet-4.6",
      ...req.model && req.model in LLM.MODELS ? LLM.MODELS[req.model] : {},
      ...LLM.reasoning(req.reasoning),
      ...req.max_tokens ? { max_tokens: req.max_tokens } : {},
      ...Array.isArray(req.tools) && req.tools.length ? { tools: req.tools, tool_choice: req.tool_choice || "auto", parallel_tool_calls: req.parallel_tool_calls !== false } : {},
      messages: req.messages || []
    });
    let r: Response = await this.completion(body);
    if (!this.personalProvider && r.status === 403 && this.env.PROXY_SECRET) {
      r = await fetch("https://vercel-proxy-nine-black.vercel.app/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${this.env.PROXY_SECRET}`, "x-or-key": this.env.OPENROUTER_API_KEY, "Content-Type": "application/json" },
        body
      });
    }
    if (!r.ok) return { ok: false, status: r.status, error: (await r.text()).slice(0, 300) };
    const j: any = await r.json();
    bioUsage(JSON.stringify({ ...this.completionTarget(req), model: j.model || this.completionTarget(req).model, in: j.usage?.prompt_tokens || 0, out: j.usage?.completion_tokens || 0, cost: j.usage?.cost ?? null, tools: true }));
    return { ok: true, status: 200, message: j.choices?.[0]?.message || {}, usage: j.usage || null };

    }, remoteLogContext, "bio-proxy"));
  }
  // Decisions on TypeSafe's Jev (OpenRouter Decisions API): typed answers for routing judgments. The caller sends
  // a state and typed questions (choice / noul / score) and gets probabilities back; only Jev models, no text.
  async decide(req: any, remoteLogContext?: any) {
    return withService("bio-proxy", this.env, () => boundarySpan("rpc.decide", {}, async () => {
    if (await spendCapped(this.env)) return { ok: false, status: 429, error: SPEND_CAP_ERROR };
    const model = /^~?typesafe\/jev-[\w.-]+$/.test(req.model || "") ? req.model : "typesafe/jev-1.13";
    if (this.personalProvider) return { ok: false, status: 503, error: "Decision provider unavailable" };
    const r = await fetch("https://openrouter.ai/api/alpha/decisions", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, state: req.state, questions: req.questions })
    });
    const text = await r.text();
    if (!r.ok) return { ok: false, status: r.status, error: text.slice(0, 300) };
    try { const d = JSON.parse(text); bioUsage(JSON.stringify({ via: "openrouter", model, decide: true, in: d.usage?.prompt_tokens ?? null, out: d.usage?.completion_tokens ?? null, cost: d.usage?.cost ?? null })); return { ok: true, status: 200, ...d }; } catch (e) { return { ok: false, status: 502, error: text.slice(0, 300) }; }

    }, remoteLogContext, "bio-proxy"));
  }
  // Same call, streamed: returns a byte stream of the reply text as it is generated, so callers can
  // send each finished paragraph right away. Same CN/HK retry through the Vercel proxy.
  async chatStream(req: any, remoteLogContext?: any) {
    return withService("bio-proxy", this.env, () => boundarySpan("rpc.chatStream", {}, async () => {
    if (await spendCapped(this.env)) throw new Error("llm 429");
    // Bedrock's answer as it is written; when it cannot be opened, OpenRouter below as before
    if (this.viaBedrock(req)) {
      try { return await this.bedrockStream(req); } catch (e) { projectLog.error("bedrock stream failed, OpenRouter next", 483, String((e as any)?.message || e).slice(0, 120)); }
    }
    const body = JSON.stringify({
      model: req.model && req.model in LLM.MODELS ? req.model : "anthropic/claude-sonnet-4.6",
      ...req.model && req.model in LLM.MODELS ? LLM.MODELS[req.model] : {},
      ...LLM.reasoning(req.reasoning),
      ...req.max_tokens ? { max_tokens: req.max_tokens } : {},
      ...LLM.format(req),
      stream: true,
      usage: { include: true },
      messages: req.messages || []
    });
    let r: Response = await this.completion(body);
    if (!this.personalProvider && r.status === 403 && this.env.PROXY_SECRET) {
      r = await fetch("https://vercel-proxy-nine-black.vercel.app/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${this.env.PROXY_SECRET}`, "x-or-key": this.env.OPENROUTER_API_KEY, "Content-Type": "application/json" },
        body
      });
    }
    if (!r.ok || !r.body) throw new Error(`llm ${r.status}`);
    // the usage comes in the stream's last chunk (usage.include): the row is written when the stream ends (11-23, before a
    // stream was counted as a call at no cost); a stream the caller dropped is still counted, without tokens
    let su: any = null, logged = false;
    const note = () => { if (logged) return; logged = true; bioUsage(JSON.stringify({ ...this.completionTarget(req), stream: true, in: su?.prompt_tokens || 0, out: su?.completion_tokens || 0, cost: su?.cost ?? null })); };
    const dec = new TextDecoder(), enc = new TextEncoder();
    // end_marker (opt-in): close with NUL + "END:<finish reason>" ("none" when the upstream stopped without one,
    // "error" when it sent an error), so a caller can tell a finished answer from one that broke off
    const marker = !!req.end_marker;
    let buf = "", finish = "", failed = false;
    return r.body.pipeThrough(new TransformStream({
      transform(chunk: Uint8Array, ctl: TransformStreamDefaultController<Uint8Array>) {
        buf += dec.decode(chunk, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line.startsWith("data:")) continue;
          const d = line.slice(5).trim();
          if (d === "[DONE]") continue;
          try {
            const j = JSON.parse(d);
            if (j.error) failed = true;
            if (j.usage) su = j.usage;
            const c = j.choices?.[0];
            const t = c?.delta?.content;
            if (t) ctl.enqueue(enc.encode(t));
            if (c?.finish_reason) finish = String(c.finish_reason);
          } catch {}
        }
      },
      flush(ctl: TransformStreamDefaultController<Uint8Array>) {
        note();
        if (marker) ctl.enqueue(enc.encode(`\u0000END:${failed ? "error" : finish || "none"}`));
      },
      cancel() { note(); }
    } as any));

    }, remoteLogContext, "bio-proxy"));
  }
}

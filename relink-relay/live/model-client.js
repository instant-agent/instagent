import { createLogger, logSpan, logEvent } from "./observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/model-client.js");
import { handlesLoad, anyRenamed, showText, resolveText } from "./handles.js";

export function withTimeout(p, ms, what) {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`${what} timed out after ${Math.round(ms / 1e3)} s`)), ms); })]).finally(() => clearTimeout(t));
}
// Both live answers and empty-reply retries read the same Bio byte stream.
export async function* modelStreamChunks(opening) {
  let stream;
  try {
    stream = await withTimeout(opening, 30000, "stream start");
  } catch (error) {
    // RPC can hand us a stream after its caller has already timed out.
    Promise.resolve(opening).then(late => late.cancel()).catch(() => {});
    throw error;
  }
  const reader = stream.getReader(), decoder = new TextDecoder();
  const deadline = Date.now() + 120000;
  let ended = false;
  try {
    for (;;) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("model stream exceeded its total deadline");
      const { done, value } = await withTimeout(reader.read(), Math.min(40000, remaining), "stream stalled");
      if (done) {
        ended = true;
        const tail = decoder.decode();
        if (tail) yield tail;
        return;
      }
      const chunk = decoder.decode(value, { stream: true });
      if (chunk) yield chunk;
    }
  } finally {
    if (!ended) reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
// How long an answer is comes from the prompt (the persona card: as long as the question needs), never from
// max_tokens. Claude 5 models also think (hidden) before they write, and that counts against max_tokens: a small
// limit cut answers mid-sentence ("场景是 termin"). Every call to them gets at least 8,000 tokens.
function budget(m, n) { return /claude-(sonnet|opus|haiku)-5/.test(String(m || "")) ? Math.max(n, 8e3) : n; }
// PROMPT_CACHE (11-25, the user: "提示词当然缓存啊"): every call says cache: true, and bio-proxy marks the system prompt
// as a cache breakpoint on Bedrock, so the fixed instructions of the judgment, the harness and the cards are read from the
// cache (a tenth of the input price) after the first call in five minutes. Staging first.
// SONNET_VIA (11-03, OpenRouter restricted the account from Anthropic models): every call to bio-proxy carries it as
// via, so "bedrock" sends Anthropic models to Amazon Bedrock through the Vercel proxy (11-04; Replicate before), with
// OpenRouter as bio-proxy's fallback; unset leaves bio-proxy's own choice
const BIO_MODELS = /* @__PURE__ */ new Set(["anthropic/claude-sonnet-4.6", "anthropic/claude-sonnet-5.5", "anthropic/claude-opus-5.5", "anthropic/claude-haiku-5.5", "deepseek/deepseek-v4.1-flash", "deepseek/deepseek-v4-pro", "qwen/qwen3-vl-235b-a22b-instruct", "qwen/qwen3.8-max-0902", "z-ai/glm-5.3"]);
// Bio can also stream the Qwen4 comparison model. Its non-streaming calls use the existing direct route.
const BIO_STREAM_MODELS = new Set([...BIO_MODELS, "qwen/qwen4-max"]);
async function llmRaw(env, messages, maxTokens = 700, strict = false, model = null, exact = false, fmt = null, think = null, use = null) {
  // bio-proxy serves only its own models (any other becomes Sonnet 4.6 there): others go to OpenRouter directly.
  // exact (tests that compare models): fail rather than answer with a different model
  // fmt: the JSON shape the answer must have (llm-json.js responseFormat); the last resort cannot follow one
  // think: reasoning on for this call (bio-proxy; DeepSeek is off by default), for work nobody waits on: the matching.
  // Its thinking counts against max_tokens, so such a call gets at least 16,000.
  const rf = { ...fmt ? { response_format: fmt } : {}, ...think ? { reasoning: think } : {} };
  if (think) maxTokens = Math.max(maxTokens, 16e3);
  const m = model || textModel(env), viaBio = BIO_MODELS.has(m);
  let why = "";
  if (env.BIO_LLM && viaBio) {
    try {
      // use "match": the matching's calls, counted apart in bio-proxy's usage log (the live house's cost a person)
      let r = await withTimeout(env.BIO_LLM.chat({ ...env.SONNET_VIA ? { via: env.SONNET_VIA } : {}, ...env.PROMPT_CACHE === "on" ? { cache: true } : {},  messages: wellFormed(messages), max_tokens: budget(m, maxTokens), model: m, ...rf, ...use ? { use } : {} }), 9e4, "llm");
      if (r.ok && r.text) return r.text;
      // a busy or flaky upstream (429, 5xx) gets one more try before anything weaker (10-28 load test: bursts failed)
      if (!r.ok && (r.status === 429 || r.status >= 500)) {
        logEvent("model.retry", { model: m, provider: "bio", status: r.status, attempt: 2 }, "warn");
        await new Promise((res) => setTimeout(res, 1500));
        r = await withTimeout(env.BIO_LLM.chat({ ...env.SONNET_VIA ? { via: env.SONNET_VIA } : {}, ...env.PROMPT_CACHE === "on" ? { cache: true } : {},  messages: wellFormed(messages), max_tokens: budget(m, maxTokens), model: m, ...rf, ...use ? { use } : {} }), 9e4, "llm retry");
        if (r.ok && r.text) return r.text;
      }
      why = `bio ${r.status}${r.ok ? " empty reply" : ""}${r.error ? ` ${String(r.error).slice(0, 160)}` : ""}; `;
      // an empty reply: once more as a stream, which also says why it ended (bio-proxy's end marker)
      if (r.ok) {
        const stream = env.BIO_LLM.chatStream({ ...env.SONNET_VIA ? { via: env.SONNET_VIA } : {}, ...env.PROMPT_CACHE === "on" ? { cache: true } : {},  messages: wellFormed(messages), max_tokens: budget(m, maxTokens), model: m, end_marker: true, ...rf, ...use ? { use } : {} });
        let raw = "";
        for await (const chunk of modelStreamChunks(stream)) raw += chunk;
        const [t, end] = raw.split("\0END:");
        if (t.trim()) return t.trim();
        why += `stream ended ${end || "without a marker"}; `;
      }
      logEvent("model.fallback", { model: m, provider: "bio", status: r.status }, "warn");
    } catch (e) {
      why = `bio unreachable ${String(e).slice(0, 80)}; `;
      projectLog.error("bio LLM unreachable — falling back", 56, String(e));
    }
  }
  // Answers about a person never fall back to a weaker model: it invents details. Fail instead.
  if (strict && viaBio) throw new Error("llm unavailable (strict)");
  // the fallback (11-04, the user: "Make GLM the fallback"): GLM 5.3 through bio-proxy, before Workers AI's Llama. In the
  // blind comparison of 38 answers it tied Sonnet 5 overall (4.24) and was the fastest; Llama was what made answers vague
  // while Anthropic answered 403. Its reasoning (low) counts against max_tokens, hence the extra room
  const fb = env.FALLBACK_MODEL || "z-ai/glm-5.3";
  if (env.BIO_LLM && viaBio && !exact && m !== fb && BIO_MODELS.has(fb)) {
    try {
      const r = await withTimeout(env.BIO_LLM.chat({ messages: wellFormed(messages), max_tokens: maxTokens + 2e3, model: fb, ...rf }), 6e4, "llm fallback");
      if (r.ok && r.text) { logEvent("model.fallback_selected", { model: fb, provider: "bio" }, "warn"); return r.text; }
      why += `fallback ${fb} ${r.status}${r.error ? ` ${String(r.error).slice(0, 120)}` : ""}; `;
    } catch (e) {
      why += `fallback ${fb} unreachable ${String(e).slice(0, 80)}; `;
    }
  }
  why += "no OpenRouter key";
  if (env.OPENROUTER_API_KEY) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error("openrouter timed out after 90 s")), 90000);
    try {
      const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST", signal: controller.signal,
        headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: m, max_tokens: budget(m, maxTokens), messages: wellFormed(messages), ...rf, usage: { include: true } })
      });
      if (r.ok) {
        const j = await r.json();
        spendNote(env, { via: "openrouter-relay", model: j.model || m, in: j.usage?.prompt_tokens, out: j.usage?.completion_tokens, cost: j.usage?.cost });
        const t = (j.choices?.[0]?.message?.content || "").trim();
        if (t) return t;
      } else {
        why = why.replace("no OpenRouter key", "") + `openrouter ${r.status} ${(await r.text().catch(() => "")).slice(0, 120)}`;
        logEvent("model.fallback", { model: m, provider: "openrouter", status: r.status }, "warn");
      }
    } finally { clearTimeout(timer); }
  }
  if (exact || strict || !viaBio) throw new Error(`llm unavailable for ${m}: ${why}`);
  // the last resort has a 24k-token window: a prompt that cannot fit fails here, plainly, instead of as its 8007
  const raw = JSON.stringify(messages), wide = (raw.match(/[^\x00-\x7f]/g) || []).length, est = Math.round((raw.length - wide) / 4 + wide);
  if (est + maxTokens > 23e3) throw new Error(`llm unavailable for ${m}: ${why}; prompt too long for the fallback (~${est} tokens)`);
  const wm = env.AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  const out = await env.AI.run(wm, { messages, max_tokens: maxTokens });
  spendNote(env, { via: "workers-ai", model: wm, in: out?.usage?.prompt_tokens ?? est, out: out?.usage?.completion_tokens ?? maxTokens });
  const text = typeof out === "string" ? out : out?.response ?? out?.choices?.[0]?.message?.content ?? "";
  return (typeof text === "string" ? text : JSON.stringify(text)).trim();
}
// a model call made here rather than through bio-proxy, written into bio-proxy's usage log (spend alerts, the live board's
// cost); the test relay's rows are marked test. Never waits on or fails the call
function spendNote(env, row) {
  if (!env.BIO_LLM?.record) return;
  try { env.BIO_LLM.record({ ...row, src: env.RELAY_ENV === "staging" ? "test" : "relay" }).catch((e) => projectLog.error("spend note", 105, e)); } catch {}
}
// every model call: the model reads each bot by the name it goes by now (wellFormed, showText) and what it writes comes
// back with those names as the bots' ids (resolveText), so the code around it only ever holds ids (handles.js, 11-05)
export async function llm(env, messages, ...a) {
  return logSpan("model.call", { model: a[2] || textModel(env), stream: false }, () => llmLogged(env, messages, ...a));
}
async function llmLogged(env, messages, ...a) {
  await handlesLoad(env);
  // (wellFormed shows the names on the way to bio-proxy and OpenRouter; the last resort takes the messages as they are)
  const shown = anyRenamed() ? (messages || []).map((m) => typeof m?.content === "string" ? { ...m, content: showText(m.content) } : m) : messages;
  return resolveText(await llmRaw(env, shown, ...a));
}

// Same call, streamed through bio-proxy: onText(textSoFar, done) after each chunk. Falls back to the
// whole reply at once, so callers always get a final onText(full, true).
export function wellFormed(messages) {
  const fix = (t) => typeof t === "string" ? showText(t.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")) : t;
  return (messages || []).map((m) => ({ ...m, content: Array.isArray(m.content) ? m.content.map((c) => c?.type === "text" ? { ...c, text: fix(c.text) } : c) : fix(m.content) }));
}
// All text generation: Sonnet 5.5 since 10-11 (set the TEXT_MODEL var to go back, e.g. anthropic/claude-sonnet-4.6).
export function textModel(env) { return env.TEXT_MODEL || "anthropic/claude-sonnet-5.5"; }
// what reads pictures (11-03, the user: "看图…切 qwen vl"): a figure's check, the images someone sends, a photo's look.
// Kept apart from TEXT_MODEL, which may name a model that cannot see (DeepSeek, while Anthropic answers 403).
// Haiku 5.5 again from 11-04 (the user: "原本用 Haiku，后来换成了 Qwen-VL，也可以通过这个切回 Haiku"), from Bedrock;
// VISION_MODEL = "qwen/qwen3-vl-235b-a22b-instruct" goes back to Qwen VL
export function visionModel(env) { return env.VISION_MODEL || "anthropic/claude-haiku-5.5"; }
// The router (who a message goes to, and the judgment fields): the ROUTER_MODEL var, else the text model.
// POST /admin/routetest runs routing cases on any model, for choosing a faster one.
export function routerModel(env) { return env.ROUTER_MODEL || textModel(env); }

// bio-proxy ends the stream quietly when the upstream breaks off mid-answer (no error, no finish reason), so a cut
// answer looks finished: a reply that stops mid-sentence, or a stream that stalls, is resumed from where it stopped
// (the model continues the same text) before its last paragraph goes out. Up to 2 resumes; then what we have.
const DONE_END = /([\u3002\uFF01\uFF1F!?.\u2026)\uFF09\u300D\u300F"\u201D'\u2019\]\u3011}~\uFF5E:\uFF1A]|https?:\/\/\S+|\p{Extended_Pictographic}\uFE0F?)\s*$/u;
export async function resumeText(env, messages, sofar, maxTokens, strict, model, force = false) {
  let text = sofar;
  for (let t = 0; t < 2 && (force && t === 0 || !DONE_END.test(text.trim())); t++) {
    const tail = text.slice(-240);
    const r = await withTimeout(env.BIO_LLM.chat({ ...env.SONNET_VIA ? { via: env.SONNET_VIA } : {}, ...env.PROMPT_CACHE === "on" ? { cache: true } : {},  model: model || textModel(env), max_tokens: budget(model || textModel(env), maxTokens), messages: wellFormed([...messages, { role: "assistant", content: text }, { role: "user", content: `Your reply above was cut off mid-way, after: \u00AB${tail}\u00BB. Continue it from exactly that point: output only the missing rest, starting with the very next characters (finish the sentence first), same language and style, nothing repeated. If it was in fact complete, output exactly <END>.` }]) }), 6e4, "resume").catch(() => null);
    const more = r?.ok ? String(r.text || "") : "";
    if (!more.trim() || /^\s*<END>\s*$/.test(more)) break;
    // a model that starts over instead of continuing: keep its whole text only if it really contains ours
    text = more.includes(text.slice(0, 60)) ? more.trim() : text + more.replace(/\s*<END>\s*$/, "");
  }
  return text;
}
export async function llmStream(env, messages, maxTokens = 700, onText, strict = false, model) {
  return logSpan("model.call", { model: model || textModel(env), stream: true }, () => llmStreamLogged(env, messages, maxTokens, onText, strict, model));
}
async function llmStreamLogged(env, messages, maxTokens, onText0, strict, model) {
  await handlesLoad(env);
  // what it writes comes back with the names as ids, as llm does (11-27: the streamed people pick wrote the short names
  // the model read, the code keyed by ids dropped every renamed person it picked, and the answer described someone with
  // no card)
  const back = (t) => anyRenamed() ? resolveText(t) : t;
  const onText = onText0 ? (t, done) => onText0(back(t), done) : null;
  if (env.BIO_LLM && BIO_STREAM_MODELS.has(model || textModel(env))) {
    let sofar = "", raw = "", finish = "", broke = false;
    try {
      const stream = env.BIO_LLM.chatStream({ ...env.SONNET_VIA ? { via: env.SONNET_VIA } : {}, ...env.PROMPT_CACHE === "on" ? { cache: true } : {},  messages: wellFormed(messages), max_tokens: budget(model || textModel(env), maxTokens), model: model || textModel(env), end_marker: true });
      for await (const chunk of modelStreamChunks(stream)) {
        raw += chunk;
        // bio-proxy (with end_marker) closes the stream with NUL + "END:<finish reason>"; it never reaches the text
        const nul = raw.indexOf("\u0000");
        if (nul >= 0) finish = (raw.slice(nul).match(/END:([a-z_]+)/) || [])[1] || finish;
        sofar = nul >= 0 ? raw.slice(0, nul) : raw;
        if (onText) await onText(sofar, false);
      }
    } catch (e) {
      broke = true;
      projectLog.error("bio LLM stream broke off", 179, sofar.length, e);
    }
    if (sofar.trim()) {
      let full = sofar;
      // cut: it broke off, the proxy says it did not stop by itself, or (older proxy, no marker) it ends mid-sentence
      const cut = broke || (finish ? !/^(stop|end_turn|stop_sequence)$/.test(finish) : !DONE_END.test(sofar.trim()));
      if (cut) {
        projectLog.error("stream cut, resuming", 186, finish || (broke ? "broke" : "no marker"), sofar.length, JSON.stringify(sofar.slice(-40)));
        full = await resumeText(env, messages, sofar, maxTokens, strict, model, true);
      }
      if (onText) await onText(full, true);
      return back(full.trim());
    }
  }
  const t = await llm(env, messages, maxTokens, strict, model);
  if (onText0) await onText0(t, true);
  return t;
}

// A person's bot answering a human: Sonnet 5.5 too since 10-11 (36-answer comparison: fewer invented motives and
// hobbies than 4.6, more natural Chinese). PERSON_MODEL var to switch back.
export function personModel(env) { return env.PERSON_MODEL || "anthropic/claude-sonnet-5.5"; }

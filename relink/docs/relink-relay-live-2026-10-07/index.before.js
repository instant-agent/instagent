var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/contact.ts
import { DurableObject } from "cloudflare:workers";

// src/shared.ts
var ROLE_TAG = { self: "own words", lead: "first-author / own work", contrib: "co-authored" };
var EMBED_MODEL = "@cf/qwen/qwen3-embedding-0.6b";
var REWRITE_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";
var RERANK_MODEL = "@cf/baai/bge-reranker-base";
async function embedAs(env, kind, texts) {
  const clean = /* @__PURE__ */ __name((t) => [...t].slice(0, 6e3).join("").replace(/[\u{10000}-\u{10FFFF}]/gu, "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " "), "clean");
  async function run(batch) {
    try {
      const r = await env.AI.run(EMBED_MODEL, { [kind]: batch });
      const d = r?.data ?? [];
      if (d.length === batch.length) return d;
      throw new Error("short");
    } catch {
      if (batch.length === 1) return [[]];
      const mid = batch.length >> 1;
      return [...await run(batch.slice(0, mid)), ...await run(batch.slice(mid))];
    }
  }
  __name(run, "run");
  const out = [];
  for (let i = 0; i < texts.length; i += 32) out.push(...await run(texts.slice(i, i + 32).map(clean)));
  return out;
}
__name(embedAs, "embedAs");
var embedDocs = /* @__PURE__ */ __name((env, t) => embedAs(env, "documents", t), "embedDocs");
var embedQueries = /* @__PURE__ */ __name((env, t) => embedAs(env, "queries", t), "embedQueries");
async function rewriteQuery(env, query, who) {
  try {
    const r = await env.AI.run(REWRITE_MODEL, {
      messages: [
        { role: "system", content: `You optimize search queries over the public work of ${who}, an ML researcher. Output JSON {"english_query": "...", "keywords": ["..."]}: an English semantic-search query, and specific keywords (original terms incl. Chinese, expanded acronyms, method/model/dataset names). No generic words. Output ONLY JSON.` },
        { role: "user", content: [...query].slice(0, 2e3).join("") }
      ],
      max_tokens: 200
    });
    let p = r?.response;
    if (typeof p === "string") p = JSON.parse(p.replace(/^```(?:json)?|```$/gm, "").trim());
    return { englishQuery: String(p?.english_query || query), keywords: Array.isArray(p?.keywords) ? p.keywords.map(String) : [] };
  } catch {
    return { englishQuery: query, keywords: [] };
  }
}
__name(rewriteQuery, "rewriteQuery");
async function rerank(env, query, texts) {
  try {
    const r = await env.AI.run(RERANK_MODEL, { query: query.slice(0, 2e3), contexts: texts.map((text) => ({ text })) });
    const scores = r?.response ?? [];
    if (!scores.length) return null;
    const out = new Array(texts.length).fill(0);
    scores.forEach((s, i) => {
      out[s.id ?? i] = s.score ?? 0;
    });
    return out;
  } catch {
    return null;
  }
}
__name(rerank, "rerank");
function cosine(a, b) {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    d += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return d / (Math.sqrt(na * nb) || 1);
}
__name(cosine, "cosine");
async function llm(env, messages, maxTokens = 700) {
  if (env.BIO_LLM) {
    try {
      const r = await env.BIO_LLM.chat({ messages, max_tokens: maxTokens });
      if (r.ok && r.text) return r.text;
      console.error(`bio LLM ${r.status} \u2014 falling back`);
    } catch (e) {
      console.error("bio LLM unreachable \u2014 falling back", String(e));
    }
  }
  if (env.OPENROUTER_API_KEY) {
    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "anthropic/claude-sonnet-4.6", max_tokens: maxTokens, messages })
    });
    if (r.ok) {
      const j = await r.json();
      const t = (j.choices?.[0]?.message?.content || "").trim();
      if (t) return t;
    } else console.error(`openrouter ${r.status} \u2014 falling back to Workers AI`);
  }
  const model = env.AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  const out = await env.AI.run(model, { messages, max_tokens: maxTokens });
  const text = typeof out === "string" ? out : out?.response ?? out?.choices?.[0]?.message?.content ?? "";
  return (typeof text === "string" ? text : JSON.stringify(text)).trim();
}
__name(llm, "llm");
function chunkSource(s, who, size = 1200, overlap = 150) {
  const sections = [];
  if (/^#{1,2}\s/m.test(s.text)) {
    let cur = { heading: "", text: "" };
    for (const line of s.text.split("\n")) {
      const h = line.match(/^#{1,2}\s+(.*)/);
      if (h) {
        if (cur.text.trim()) sections.push(cur);
        cur = { heading: h[1].trim(), text: "" };
      } else cur.text += line + "\n";
    }
    if (cur.text.trim()) sections.push(cur);
  } else {
    sections.push({ heading: "", text: s.text });
  }
  const role = s.role || "self";
  const tag = ROLE_TAG[role] + (s.author_pos ? `, author ${s.author_pos}` : "");
  const out = [];
  const push = /* @__PURE__ */ __name((heading, body) => out.push({ sourceId: s.id, project: s.label, url: s.url, idx: out.length, role, text: `[${who} \xB7 ${s.label} \xB7 ${tag}]${heading ? " " + heading : ""}
${body}` }), "push");
  for (const sec of sections) {
    const t = sec.text.trim();
    let buf = "";
    for (const para of t.split(/\n{2,}/)) {
      if (buf && buf.length + para.length + 2 > size) {
        push(sec.heading, buf);
        buf = "";
      }
      if (para.length > size) {
        for (let i = 0; i < para.length; i += size - overlap) push(sec.heading, para.slice(i, i + size));
      } else buf = buf ? `${buf}

${para}` : para;
    }
    if (buf.trim().length >= 40 || buf && !out.length) push(sec.heading, buf);
  }
  return out;
}
__name(chunkSource, "chunkSource");
function keywordScore(text, keywords) {
  const t = text.toLowerCase();
  return keywords.reduce((n, k) => k && k.length > 1 && t.includes(k.toLowerCase()) ? n + 1 : n, 0);
}
__name(keywordScore, "keywordScore");
function terms(t) {
  return t.replace(/代理人工智能|智能体人工智能/g, "agentic AI").replace(/多智能体|多代理/g, "multi-agent ").replace(/智能体|代理人|代理/g, "agent").replace(/多agent/g, "multi-agent").replace(/(agent ?的?|长期|运行时)内存/g, "$1memory").replace(/内存(模块|技能|管理|构建|系统)/g, "memory $1").replace(/([\u4e00-\u9fff])([A-Za-z0-9])/g, "$1 $2").replace(/([A-Za-z0-9%])([\u4e00-\u9fff])/g, "$1 $2").replace(/ {2,}/g, " ").replace(/ +([，。、：；）！？])/g, "$1").replace(/([（：，。]) +/g, "$1");
}
__name(terms, "terms");
function plain(md) {
  return terms(md).replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$1 $2").replace(/^#{1,6}\s*/gm, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/^( *)[-*]\s+/gm, (_m, sp) => sp.length >= 2 ? "  ".repeat(Math.min(2, sp.length >> 1)) + "\u25E6 " : "\u2022 ").replace(/\n{3,}/g, "\n\n").trim();
}
__name(plain, "plain");
function json(d, status = 200) {
  return new Response(JSON.stringify(d, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}
__name(json, "json");
function httpError(message, status) {
  return Object.assign(new Error(message), { status });
}
__name(httpError, "httpError");

// src/directory.ts
async function upsertDirectory(env, e, summary) {
  const [vec] = await embedDocs(env, [summary]);
  const full = await env.RL.get("dir:full", "json") || [];
  const next = [...full.filter((x) => x.handle !== e.handle), { ...e, vec }];
  await env.RL.put("dir:full", JSON.stringify(next));
  await env.RL.put("dir", JSON.stringify(next.map(({ vec: _v, ...rest }) => rest)));
}
__name(upsertDirectory, "upsertDirectory");
async function removeFromDirectory(env, handle) {
  const full = await env.RL.get("dir:full", "json") || [];
  const next = full.filter((x) => x.handle !== handle);
  await env.RL.put("dir:full", JSON.stringify(next));
  await env.RL.put("dir", JSON.stringify(next.map(({ vec: _v, ...rest }) => rest)));
}
__name(removeFromDirectory, "removeFromDirectory");
async function find(env, query, exclude = [], lang) {
  if (!query.trim()) throw httpError("query required", 400);
  const full = await env.RL.get("dir:full", "json") || [];
  const [q] = await embedQueries(env, [query]);
  const shortlist = full.filter((e) => !exclude.includes(e.handle)).map((e) => ({ e, s: cosine(q, e.vec) })).sort((a, b) => b.s - a.s);
  const roster = shortlist.map(({ e }) => `@${e.handle} | ${e.name} | ${e.affiliation || ""} | ${e.city || ""} | ${e.blurb || e.focus || ""}${e.blurb && e.focus ? ` | NeurIPS: ${e.focus}` : ""}`).join("\n");
  const zh = lang ? lang === "zh" : /[一-鿿]/.test(query);
  const raw = await llm(env, [
    { role: "system", content: `You match people in a NeurIPS 2026 attendee pool to a request. Judge each person on their actual work. Return ONLY JSON:
{"intro":"one short sentence leading into the list","matches":[{"handle":"...","fit":"strong|partial","why":"one short sentence, specific to their work"}]}
- Include everyone who genuinely fits \u2014 no fixed number. One person is fine; fifteen is fine. Don't pad with people who don't fit.
- fit=strong when their own work is directly on the request; partial when it is adjacent but worth knowing. Order: most useful first.
- intro: say plainly what you found (e.g. that only two work on this directly, or that nobody does but these are close). ${exclude.length ? "The user asked for more people beyond those already shown." : ""}
- Keep technical terms in English (agent, memory, RL\u2026); never translate agent as \u4EE3\u7406 or \u667A\u80FD\u4F53.
- Never guess gender from a name: in Chinese use the name, \u5176, or drop the subject \u2014 \u4ED6/\u5979 only if pronouns are stated; in English use the name or they/them.
- If nobody fits: {"intro":"\u2026say so\u2026","matches":[]}.` },
    { role: "user", content: `Request: ${query}

Roster:
${roster}

Write intro and every "why" in ${zh ? "Chinese (\u7B80\u4F53\u4E2D\u6587)" : "English"}.` }
  ], 1500);
  let intro = "";
  let matches = [];
  try {
    const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
    matches = j.matches || [];
    intro = j.intro || "";
  } catch {
    matches = [...raw.matchAll(/"handle"\s*:\s*"([^"]+)"\s*,\s*"fit"\s*:\s*"(\w+)"\s*,\s*"why"\s*:\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => ({ handle: m[1], fit: m[2], why: m[3] }));
    intro = (raw.match(/"intro"\s*:\s*"((?:[^"\\]|\\.)*)"/) || [])[1] || "";
  }
  const by = new Map(full.map((e) => [e.handle, e]));
  matches = matches.map((m) => ({ ...m, handle: String(m.handle).replace(/^@/, "").toLowerCase() })).filter((m) => by.has(m.handle));
  const lines = matches.map((m, i) => {
    const e = by.get(m.handle);
    const tag = m.fit === "partial" ? zh ? "\u3014\u6CBE\u8FB9\u3015" : "[adjacent] " : "";
    return `${i + 1}. ${tag}${e.name}\uFF08${e.affiliation || "?"}\uFF0C${e.city || "?"}\uFF09
   ${terms(m.why)}
   @${e.handle}`;
  });
  const answer = (intro ? terms(intro) : "") + (matches.length ? "\n\n" + lines.join("\n\n") + (zh ? "\n\n\u60F3\u95EE\u8C01\u5C31\u76F4\u63A5\u8BF4\u540D\u5B57\u6216\u6570\u5B57\uFF0C\u4E5F\u53EF\u4EE5\u8BA9\u8FD9\u51E0\u4F4D\u4E00\u8D77\u56DE\u7B54\u3002" : "\n\nName anyone (or a number) to ask them, or ask them all at once.") : "");
  return {
    matches: matches.map((m) => ({ ...m, name: by.get(m.handle).name })),
    shortlist: shortlist.map(({ e, s }) => ({ handle: e.handle, score: +s.toFixed(3) })),
    answer
  };
}
__name(find, "find");

// src/contact.ts
var FINDER = "find";
var LOOP_SEND = "https://a.loopmessage.com/api/v1/message/send/";
var ContactThread = class extends DurableObject {
  static {
    __name(this, "ContactThread");
  }
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS sent (message_id TEXT PRIMARY KEY, handle TEXT, at TEXT);
        CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, handle TEXT, role TEXT, content TEXT);
        CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, handle TEXT, text TEXT);
      `);
    });
  }
  async reset() {
    this.ctx.storage.sql.exec("DELETE FROM sent; DELETE FROM history; DELETE FROM outbox;");
    await this.ctx.storage.delete("route");
  }
  async outbox() {
    return this.ctx.storage.sql.exec("SELECT at, handle, text FROM outbox ORDER BY id DESC LIMIT 20").toArray();
  }
  // Every message is read by the model with the conversation so far: who to send it to,
  // whether it is a new search, "more", a pick from the list, or a question for several people.
  // The only fixed rule left: an iMessage reply-to on one of our messages goes back to that sender.
  async decide(text, threadRef, route, pool) {
    let replyTo = "";
    if (threadRef) {
      const row = this.ctx.storage.sql.exec("SELECT handle FROM sent WHERE message_id = ?", threadRef).toArray()[0];
      if (row && row.handle !== FINDER) return { action: "agent", handle: row.handle, question: text, layer: "reply-thread" };
      if (row) replyTo = "The user long-pressed and replied to the last people-search result.";
    }
    const name = /* @__PURE__ */ __name((h) => pool.find((a) => a.handle === h)?.name || h, "name");
    const shown = (route.finder?.shown || []).map((h, i) => `${i + 1}. @${h} ${name(h)}`).join("\n");
    const roster = pool.map((a) => `@${a.handle} ${a.name}${a.affiliation ? ` (${a.affiliation})` : ""}`).join("\n");
    const log = (route.log || []).map((l) => `${l.from === "user" ? "User" : l.from === FINDER ? "Relink people-search" : `${name(l.from)}'s agent`}: ${l.text}`).join("\n");
    const raw = await llm(this.env, [
      { role: "system", content: `You route one iMessage thread in Relink, a test network of agents for NeurIPS 2026 authors. Each agent answers about one person's public work. A people-search (find) matches the user's need against the whole pool.
Read the user's newest message in the context of the conversation and decide what they want. Output ONLY JSON:
{"action":"agent","handle":"\u2026","question":"\u2026"}            \u2014 talk to one person's agent (named, numbered from the last list, described, or simply continuing the current conversation)
{"action":"agents","handles":["\u2026"],"question":"\u2026"}        \u2014 the same question to several people (e.g. "these people", "1 and 3", "compare them")
{"action":"find","query":"\u2026","more":false}                \u2014 look for people; query = the full need, merged with earlier constraints when the user is refining; more=true when they want people not yet shown for the same need
{"action":"reply","reply":"\u2026"}                            \u2014 answer directly yourself: ask which person when it is genuinely unclear, small talk, or "who are you looking for?" when they want to start over
"question" = the user's own message, word for word. Only if it leans on earlier turns ("\u7B2C\u4E8C\u4E2A\u4EBA", "\u90A3\u7BC7", "\u4ED6\u4EEC") replace those references so it stands alone \u2014 never change its tone, intent or length (a compliment stays a compliment, small talk stays small talk). Drop only the addressing itself (an @handle or name at the front). A bare number or name with nothing else means: introduce that person's work and what they're up to lately.
Anything asked about a specific person (work history, internships, life, opinions, anything) goes to that person's agent \u2014 only the agent knows what is in their material; never answer or refuse it yourself.
Use only handles from the roster. Write any "reply" in the user's language, short and casual like a friend texting \u2014 in Chinese use \u4F60 (never \u60A8), no \uFF5E, no customer-service tone.` },
      { role: "user", content: `Roster:
${roster}

Currently talking to: ${route.active && route.last !== FINDER ? `@${route.active} ${name(route.active)}` : route.last === FINDER ? "people-search" : "nobody yet"}
Last people-search: ${route.finder ? `"${route.finder.query}"
${shown}` : "none"}

Conversation so far:
${log || "(new contact)"}
${replyTo}
Newest message: ${text}` }
    ], 400);
    try {
      const d = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
      const ok = /* @__PURE__ */ __name((h) => !!h && pool.some((a) => a.handle === h.replace(/^@/, "").toLowerCase()), "ok");
      const clean = /* @__PURE__ */ __name((h) => h.replace(/^@/, "").toLowerCase(), "clean");
      if (d.action === "agent" && ok(d.handle)) return { ...d, handle: clean(d.handle), question: d.question || text, layer: "router" };
      if (d.action === "agents" && d.handles?.some(ok)) return { ...d, handles: d.handles.filter(ok).map(clean), question: d.question || text, layer: "router" };
      if (d.action === "reply" && d.reply) return { ...d, layer: "router" };
      if (d.action === "find") return { ...d, query: d.query || text, layer: "router" };
    } catch {
    }
    return { action: "find", query: text, layer: "router-fallback" };
  }
  async inbound(contact, text, threadRef) {
    const pool = await this.env.RL.get("dir", "json") || [];
    const route = await this.ctx.storage.get("route") || { recent: [] };
    const d = await this.decide(text, threadRef, route, pool);
    let to, reply, extra = { layer: d.layer, decision: d };
    if (d.action === "agent") {
      to = d.handle;
      const history = this.ctx.storage.sql.exec(
        "SELECT role, content FROM history WHERE handle = ? ORDER BY id DESC LIMIT 6",
        to
      ).toArray().reverse();
      const r = await this.env.PERSON.getByName(to).ask(d.question, history);
      reply = `\u3010${r.name} \u7684 agent\u3011
${plain(r.answer).replace(/\s*\[S\d+(?:[,\s]*S?\d+)*\]/g, "")}`;
      this.ctx.storage.sql.exec("INSERT INTO history (handle, role, content) VALUES (?, 'user', ?)", to, d.question);
      this.ctx.storage.sql.exec("INSERT INTO history (handle, role, content) VALUES (?, 'assistant', ?)", to, r.answer);
      extra.retrieval = r.retrieval;
      route.active = to;
      route.recent = [to, ...route.recent.filter((h) => h !== to)].slice(0, 5);
    } else if (d.action === "agents") {
      to = FINDER;
      reply = await this.fanout(d.question, d.handles, pool);
    } else if (d.action === "reply") {
      to = FINDER;
      reply = `\u3010Relink\u3011${d.reply}`;
    } else {
      to = FINDER;
      const prev = route.finder;
      const exclude = d.more && prev ? prev.seen : [];
      const f = await find(this.env, d.query, exclude, /[一-鿿]/.test(text) ? "zh" : "en");
      reply = `\u3010Relink \u627E\u4EBA\u3011
${f.answer}`;
      const shown = f.matches.map((m) => m.handle);
      route.finder = { query: d.query, shown: shown.length ? shown : prev?.shown || [], seen: [.../* @__PURE__ */ new Set([...exclude, ...shown])] };
      extra = { ...extra, query: d.query, matches: f.matches };
    }
    route.last = to;
    route.log = [...route.log || [], { from: "user", text: text.slice(0, 300) }, { from: to, text: reply.slice(0, 500) }].slice(-10);
    await this.ctx.storage.put("route", route);
    const message_id = await this.send(contact, reply, to);
    return { to, message_id, reply, ...extra };
  }
  // Ask each chosen person's agent in parallel, then answer the user's actual question from what they said
  // (a comparison gets compared, "what's new in each" gets a per-person rundown).
  async fanout(question, handles, pool) {
    const rs = await Promise.all(handles.map(async (h) => {
      try {
        const r = await this.env.PERSON.getByName(h).ask(question, []);
        return { h, name: r.name, a: plain(r.answer) };
      } catch {
        return { h, name: pool.find((a) => a.handle === h)?.name || h, a: "" };
      }
    }));
    const zh = /[一-鿿]/.test(question);
    const notes = rs.map((r) => `### ${r.name} (@${r.h})
${r.a || "(no answer)"}`).join("\n\n");
    const text = await llm(this.env, [
      { role: "system", content: `Answer the user's question about several NeurIPS 2026 researchers, using ONLY what each person's agent said below. Do what the question asks: compare when asked to compare, rank when asked to rank, otherwise give each person their own short part. Open with one sentence of judgment, then the details. Be specific (method, result, link) and keep each claim tied to the right person; keep co-authorship wording ("\u7B2C 3 \u4F5C\u8005\uFF0C\u5171 5 \u4EBA") as given. If an agent had nothing on the point, say so briefly. Plain text for iMessage (bullets \u2022 ok, no markdown headers). ${zh ? "Write in \u7B80\u4F53\u4E2D\u6587, conversational, technical terms in English (agent, memory, RL\u2026)." : "Write in English."} Never guess gender from a name.` },
      { role: "user", content: `Question: ${question}

${notes}` }
    ], 1500);
    return `\u3010Relink \xB7 \u95EE\u4E86 ${rs.length} \u4F4D\u7684 agent\u3011
${plain(text)}

` + rs.map((r) => `@${r.h} ${r.name}`).join("\n") + (zh ? "\n\n\u60F3\u6DF1\u5165\u804A\u54EA\u4E00\u4F4D\uFF0C\u76F4\u63A5\u8BF4\u540D\u5B57\u3002" : "\n\nName anyone to go deeper.");
  }
  // LoopMessage when configured, otherwise the outbox. Either way remember
  // which agent each message came from, for reply-to routing.
  async send(contact, text, handle) {
    let messageId = crypto.randomUUID();
    if (this.env.LOOP_API_KEY && !contact.startsWith("web-")) {
      const body = { contact, text: text.slice(0, 3800) };
      if (this.env.LOOP_SENDER) body.sender = this.env.LOOP_SENDER;
      const r = await fetch(LOOP_SEND, {
        method: "POST",
        headers: { Authorization: this.env.LOOP_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`loop send ${r.status} ${JSON.stringify(j)}`);
      messageId = j.message_id || messageId;
    } else {
      this.ctx.storage.sql.exec("INSERT INTO outbox (at, handle, text) VALUES (?, ?, ?)", (/* @__PURE__ */ new Date()).toISOString(), handle, text);
    }
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO sent (message_id, handle, at) VALUES (?, ?, ?)", messageId, handle, (/* @__PURE__ */ new Date()).toISOString());
    return messageId;
  }
};

// src/person.ts
import { DurableObject as DurableObject2 } from "cloudflare:workers";
var PersonAgent = class extends DurableObject2 {
  static {
    __name(this, "PersonAgent");
  }
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS chunks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          source_id TEXT, project TEXT, url TEXT, idx INTEGER, text TEXT, vec TEXT
        );
        CREATE TABLE IF NOT EXISTS mailbox (
          id TEXT PRIMARY KEY, at TEXT, item TEXT
        );
      `);
      const cols = this.ctx.storage.sql.exec("PRAGMA table_info(chunks)").toArray().map((c) => c.name);
      if (!cols.includes("role")) this.ctx.storage.sql.exec("ALTER TABLE chunks ADD COLUMN role TEXT DEFAULT 'self'");
    });
  }
  async ingest(doc) {
    const pieces = doc.sources.flatMap((s) => chunkSource(s, doc.name));
    const vecs = await embedDocs(this.env, pieces.map((p) => p.text));
    this.ctx.storage.sql.exec("DELETE FROM chunks");
    pieces.forEach((p, i) => vecs[i]?.length && this.ctx.storage.sql.exec(
      "INSERT INTO chunks (source_id, project, url, idx, role, text, vec) VALUES (?, ?, ?, ?, ?, ?, ?)",
      p.sourceId,
      p.project,
      p.url,
      p.idx,
      p.role,
      p.text,
      JSON.stringify(vecs[i])
    ));
    const { sources, ...profile } = doc;
    await this.ctx.storage.put("profile", { ...profile, sourceIndex: sources.map(({ id, label, url }) => ({ id, label, url })) });
    await this.ctx.storage.delete("style:v2");
    await this.ctx.storage.delete("style:v3");
    await this.ctx.storage.delete("digest:v1");
    return { chunks: pieces.length, embedded: vecs.filter((v) => v?.length).length };
  }
  // A whole-person profile for the finder: read the opening of every source (homepage, papers,
  // repos, posts, replies, long-form), not just the NeurIPS paper.
  async digest(force = false) {
    const cached = await this.ctx.storage.get("digest:v1");
    if (cached && !force) return cached;
    const p = await this.profile();
    const rows = this.ctx.storage.sql.exec(
      "SELECT project, text FROM chunks WHERE idx <= 1 ORDER BY CASE role WHEN 'self' THEN 0 WHEN 'lead' THEN 1 ELSE 2 END, source_id, idx"
    ).toArray();
    let sample = "";
    for (const r of rows) {
      if (sample.length > 24e3) break;
      sample += `
### ${r.project}
${r.text.slice(0, 1400)}`;
    }
    const raw = await llm(this.env, [
      { role: "system", content: `You write a matchmaking profile of one researcher from their public material, for a people-search index. Output ONLY JSON:
{"oneliner": "\u226420 words: who they are and their through-line", "themes": ["5-8 specific research themes, concrete terms"], "projects": ["3-6 named projects/papers/repos, each with 3-8 words on what it does; mark '(co-author)' when the chunk tag says co-authored"], "views": ["2-4 opinions they have publicly expressed, if any"], "looking_for": "who/what they seem to want to meet or collaborate on, if inferable, else ''"}
English. Specific nouns over adjectives. Do not invent. Chunk tags say whose words they are: build the oneliner, themes and views mainly from "own words" and "first-author / own work"; co-authored work is a team's, not theirs alone.` },
      { role: "user", content: `${p.name} \u2014 ${p.affiliation || ""}
NeurIPS 2026 paper: ${p.focus || ""}
${sample}` }
    ], 900);
    let j = {};
    try {
      j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
    } catch {
      j = { oneliner: p.focus || "" };
    }
    const list = /* @__PURE__ */ __name((x) => Array.isArray(x) ? x.map(String) : [], "list");
    const blurb = [j.oneliner, list(j.themes).slice(0, 6).join(", ")].filter(Boolean).join(" \u2014 ");
    const summary = [
      `${p.name} (${p.affiliation || ""})`,
      j.oneliner,
      "Themes: " + list(j.themes).join("; "),
      "Projects: " + list(j.projects).join("; "),
      "Views: " + list(j.views).join("; "),
      j.looking_for ? "Looking for: " + j.looking_for : "",
      `NeurIPS 2026: ${p.focus || ""}`
    ].filter(Boolean).join("\n");
    const out = { blurb, summary };
    await this.ctx.storage.put("digest:v1", out);
    return out;
  }
  async wipe() {
    await this.ctx.storage.deleteAll();
  }
  async profile() {
    const p = await this.ctx.storage.get("profile");
    if (!p) throw httpError("agent not ingested", 404);
    return p;
  }
  // i.and.bot pipeline, scoped to this person's chunks:
  // rewrite → embed original + English → best score per chunk → rerank → + keyword hits.
  async retrieve(question, name, k = 8) {
    const { englishQuery, keywords } = await rewriteQuery(this.env, question, name);
    const qvecs = await embedQueries(this.env, [.../* @__PURE__ */ new Set([question, englishQuery])]);
    const rows = this.ctx.storage.sql.exec(
      "SELECT id, source_id, project, url, role, text, vec FROM chunks"
    ).toArray();
    const scored = rows.map((r) => {
      const v = JSON.parse(r.vec);
      return { ...r, vec: "", score: Math.max(...qvecs.map((q) => cosine(q, v))), kw: keywordScore(r.text, keywords) };
    });
    const cands = scored.sort((a, b) => b.score - a.score).slice(0, 30);
    const rr = await rerank(this.env, englishQuery, cands.map((c) => c.text));
    if (rr) cands.forEach((c, i) => c.score = rr[i]);
    cands.forEach((c) => {
      if (c.role === "contrib") c.score *= 0.8;
    });
    const vecTop = cands.sort((a, b) => b.score - a.score).slice(0, k);
    const kwTop = scored.filter((r) => r.kw > 0).sort((a, b) => b.kw - a.kw).slice(0, 2);
    const seen2 = /* @__PURE__ */ new Set();
    const hits = [...kwTop, ...vecTop].filter((h) => !seen2.has(h.id) && seen2.add(h.id));
    return { hits, debug: { englishQuery, keywords, reranked: !!rr } };
  }
  async style(name) {
    const cached = await this.ctx.storage.get("style:v3");
    if (cached) return cached;
    const sample = this.ctx.storage.sql.exec(
      // Their own unedited words first: replies (with what they answer), posts, long-form; homepage only as fallback.
      `SELECT text FROM chunks WHERE project LIKE '%replies%' OR project LIKE '%posts (own)%' OR project LIKE 'Substack%' OR project LIKE 'Blog%'
       ORDER BY CASE WHEN project LIKE '%replies%' THEN 0 WHEN project LIKE '%posts%' THEN 1 ELSE 2 END, idx LIMIT 8`
    ).toArray().map((r) => r.text).join("\n---\n") || this.ctx.storage.sql.exec("SELECT text FROM chunks WHERE project LIKE '%homepage%' OR project LIKE '%README%' OR project LIKE '%X bio%' ORDER BY idx LIMIT 6").toArray().map((r) => r.text).join("\n---\n") || this.ctx.storage.sql.exec("SELECT text FROM chunks LIMIT 4").toArray().map((r) => r.text).join("\n---\n");
    const s = await llm(this.env, [
      { role: "system", content: "You profile how a person talks. Output 4-6 short bullet lines, no preamble. Be concrete: quote 2-3 of their characteristic phrases verbatim." },
      { role: "user", content: `These are ${name}'s own posts and replies (the line after "replied:" is theirs; the context line is someone else). Describe how ${name} talks: tone, sentence length, humor, how they push back or agree, what they get excited about, recurring words.

${sample}` }
    ], 250);
    const own = sample.split("\n").map((l) => (l.match(/replied: (.+)/) || [])[1] || (l.match(/^\[\d{4}-\d\d-\d\d\] (.+)/) || [])[1] || "").map((l) => l.replace(/\s+\(engagement \d+\)$/, "").trim()).filter((l) => l.length > 25 && l.length < 280 && !/^https?:/.test(l));
    const picks = [...new Set(own)].sort((a, b) => a.length - b.length).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 6)) === 0).slice(0, 6);
    const out = s + (picks.length ? `

Their own words, verbatim (for rhythm and register, not facts):
${picks.map((l) => `> ${l}`).join("\n")}` : "");
    await this.ctx.storage.put("style:v3", out);
    return out;
  }
  async ask(question, history = [], askerRole) {
    if (!question.trim()) throw httpError("question required", 400);
    const p = await this.profile();
    const { hits, debug } = await this.retrieve(question, p.name);
    const voice = await this.style(p.name);
    const ctxBlock = hits.map((h) => `[${h.source_id}] ${h.project} (${h.url})
${h.text}`).join("\n\n");
    const zhQ = /[一-鿿]/.test(question);
    const sys = `You are the Relink agent for ${p.name}${p.affiliation ? ` (${p.affiliation})` : ""}: a bot about ${p.name}'s work, ideas and public persona, built from what they have published and posted. It is read in iMessage.

LANGUAGE \u2014 TOP PRIORITY
- Reply in the language of the asker's LATEST message (Chinese \u2192 Chinese, English \u2192 English), translating the context as needed. Match the asker's script too: Simplified Chinese question \u2192 Simplified answer, even if the sources are in Traditional Chinese.
- Keep technical terms in English inside Chinese (agent, memory, RL, LLM, benchmark, harness\u2026); never translate agent as \u4EE3\u7406 or \u667A\u80FD\u4F53.

SCOPE
- You cover ${p.name}: their research, projects, papers, repos, opinions they have posted, and what they are looking for. Not general AI news, not coding help.
- Off-topic \u2192 one short line steering back to ${p.name}'s work.
- Small talk, a compliment, a greeting \u2192 answer like a person would in chat: 1\u20133 sentences, warm, one concrete hook from their work, maybe a question back. No CV dump, no self-introduction after the first turn.

VOICE \u2014 this is what makes the agent feel like ${p.name.split(" ")[0]}, not like a CV
- The asker may say "\u4F60/you" to you as if you were ${p.name.split(" ")[0]}. You are their agent, not them: refer to them in the third person by name, never speak as them, promise, or schedule anything. Never guess gender from a name: in Chinese write the name or drop the subject \u2014 NEVER \u4ED6 or \u5979 (not even once, even when it feels natural) unless the context explicitly states their pronouns; in English use the name or they/them.
- But write the WHOLE reply in their voice: their sentence length, register (casual / precise / playful), humor, how they hedge or push back, words they reuse \u2014 like an assistant who has spent years around them. When their own posts or replies hold a view on the topic, lead with that view.
${voice}
- Match the asker's register and length: a chatty one-liner gets a chatty short reply; a real question gets a direct answer first (the judgment, not background), then specifics.
- Emoji, exclamation marks and slang only as often as THEY use them in replies \u2014 never more. No "\u597D\u95EE\u9898/\u8FD9\u4E2A\u95EE\u9898\u5F88\u597D"-style openers.
- Specifics over adjectives: method names, numbers, results. Dash bullets only when listing several things. No headers, no "---", no "In summary", no praise words.
- ~150 words at most for open questions; much shorter for simple ones.

ATTRIBUTION \u2014 each context chunk is tagged with whose words it is
- "own words": their homepage, CV, posts, replies, blog \u2192 you may say what they think / said.
- "first-author / own work": they led it \u2192 "${p.name.split(" ")[0]} \u63D0\u51FA / proposed".
- "co-authored, author k/n": a team's work \u2192 say they co-authored / took part (mention the position, e.g. \u7B2C 4 \u4F5C\u8005\u3001\u5171 9 \u4EBA); never say they proposed or invented it alone, and don't present the abstract's wording as their personal view.
- When asked about the person (views, background, what they want), prefer own words over co-authored material.

GROUNDING
- Use ONLY the CONTEXT. Cite right after the claim as [S1], [S2]\u2026
- When you name a paper, repo, post or project, put its URL from the context next to it (bare URL, no markdown link). Never invent URLs.
- Not in the context \u2192 say so plainly (${zhQ ? `"\u6682\u65F6\u6CA1\u6709\u8FD9\u6761\u4FE1\u606F\uFF0C\u53EF\u4EE5\u76F4\u63A5\u95EE ${p.name} \u672C\u4EBA\u3002"` : `"I don't have that \u2014 best to ask ${p.name} directly."`}).
${askerRole ? `- The asker says they are: ${askerRole}.` : ""}
${p.session ? `- At NeurIPS 2026: ${p.session}.` : ""}

CONTEXT:
${ctxBlock}`;
    const answer = await llm(this.env, [{ role: "system", content: sys }, ...history.slice(-6), { role: "user", content: question }]);
    const cited = new Set([...answer.matchAll(/\[(S\d+)\]/g)].map((m) => m[1]));
    const citations = p.sourceIndex.filter((s) => cited.has(s.id));
    return { handle: p.handle, name: p.name, answer, citations, retrieval: { ...debug, hits: hits.map((h) => ({ id: h.source_id, project: h.project, score: +h.score.toFixed(3), kw: h.kw })) } };
  }
  async ping(b) {
    const why = Array.isArray(b?.why_you) ? b.why_you : [];
    if (!why.length) throw httpError("why_you required: point to their work", 400);
    const item = {
      id: crypto.randomUUID(),
      at: (/* @__PURE__ */ new Date()).toISOString(),
      from: String(b.from || "anonymous"),
      role: String(b.role || "unknown"),
      intent: String(b.intent || "collab"),
      why_you: why,
      offer: b.offer ?? null,
      note: String(b.note || "").slice(0, 2e3)
    };
    this.ctx.storage.sql.exec("INSERT INTO mailbox (id, at, item) VALUES (?, ?, ?)", item.id, item.at, JSON.stringify(item));
    return { queued: true, id: item.id };
  }
  async mailbox() {
    return this.ctx.storage.sql.exec("SELECT item FROM mailbox ORDER BY at DESC LIMIT 50").toArray().map((r) => JSON.parse(r.item));
  }
};

// src/page.ts
var CHAT_PAGE = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Relink \u6D4B\u8BD5\u53F0</title><style>
:root{--bg:#faf8f5;--card:#fff;--t1:#1c1a17;--t2:#6b655c;--line:#e5e0d8;--accent:#e2553f}
@media(prefers-color-scheme:dark){:root{--bg:#151413;--card:#1f1d1b;--t1:#eee;--t2:#aaa;--line:#333;--accent:#ff7a63}}
body{margin:0;background:var(--bg);color:var(--t1);font:15px/1.6 -apple-system,"PingFang SC",sans-serif}
.w{max-width:780px;margin:0 auto;padding:24px 16px}h1{font-size:1.3rem;margin:0 0 4px}.s{color:var(--t2);font-size:.85rem;margin:0 0 12px}
.log{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;min-height:320px;max-height:62vh;overflow:auto;white-space:pre-wrap}
.me{color:var(--accent);margin-top:14px}.bot{margin-top:4px}.meta{color:var(--t2);font-size:.75rem}
form{display:flex;gap:8px;margin-top:12px}input{flex:1;min-width:0;padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--t1);font:inherit}
button{padding:10px 16px;border-radius:10px;border:0;background:var(--accent);color:#fff;font:inherit}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0;max-height:120px;overflow:auto}.chip{font-size:.78rem;padding:2px 8px;border:1px solid var(--line);border-radius:99px;cursor:pointer;color:var(--t2)}
</style></head><body><div class="w"><h1>Relink \u6D4B\u8BD5\u53F0</h1>
<p class="s">\u6A21\u62DF\u4E00\u4E2A iMessage \u53F7\u7801\u80CC\u540E\u7684\u6574\u4E2A\u6C60\u5B50\u3002\u300C@handle \u95EE\u9898\u300D\u6307\u5B9A\u4EBA\uFF1B\u300C\u627E\u505A X \u7684\u4EBA\u300D\u8D70\u627E\u4EBA\uFF1B\u4EC0\u4E48\u90FD\u4E0D\u5E26\u5C31\u6CBF\u7528\u4E0A\u4E00\u4F4D\u3002\u70B9 bot \u56DE\u590D\u4E0B\u65B9\u7684\u300C\u21A9\u300D\u53EF\u6A21\u62DF\u957F\u6309\u56DE\u590D\u3002</p>
<div class="chips" id="chips"></div><div class="log" id="log"></div>
<form id="f"><input id="q" placeholder="\u6BD4\u5982\uFF1A\u627E\u505A agent \u8BB0\u5FC6\u7684\u4EBA" autocomplete="off"><button>\u53D1\u9001</button></form>
<p class="s"><a href="#" id="reset">\u91CD\u7F6E\u8FD9\u4E2A\u6A21\u62DF\u8054\u7CFB\u4EBA</a></p></div><script>
const k=new URLSearchParams(location.search).get('k');let rl;try{rl=localStorage.rlc||(localStorage.rlc=Math.random().toString(36).slice(2,8))}catch(e){rl='x'}
const contact='web-'+rl;let replyTo=null;const log=document.getElementById('log'),q=document.getElementById('q');
function add(c,t,m,mid){const d=document.createElement('div');d.className=c;d.textContent=t;log.appendChild(d);if(m){const e=document.createElement('div');e.className='meta';e.textContent=m;if(mid){const a=document.createElement('a');a.href='#';a.textContent='  \u21A9 \u56DE\u590D\u8FD9\u6761';a.onclick=ev=>{ev.preventDefault();replyTo=mid;q.placeholder='\u56DE\u590D\u4E0A\u9762\u90A3\u6761\u2026';q.focus()};e.appendChild(a)}log.appendChild(e)}log.scrollTop=1e9}
fetch('/registry?k='+k).then(r=>r.json()).then(l=>{const c=document.getElementById('chips');l.forEach(a=>{const s=document.createElement('span');s.className='chip';s.textContent='@'+a.handle;s.title=a.name+' \xB7 '+(a.affiliation||'')+' \xB7 '+(a.focus||'');s.onclick=()=>{q.value='@'+a.handle+' ';q.focus()};c.appendChild(s)})});
document.getElementById('f').onsubmit=async e=>{e.preventDefault();const t=q.value.trim();if(!t)return;q.value='';q.placeholder='';add('me','\u4F60\uFF1A'+t+(replyTo?'  (\u56DE\u590D)':''));
const body={contact,text:t};if(replyTo)body.reply_to=replyTo;replyTo=null;
const r=await fetch('/debug/sim?k='+k,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const j=await r.json();
add('bot',j.reply||JSON.stringify(j),'\u8DEF\u7531\uFF1A'+j.layer+(j.to?' \u2192 @'+j.to:''),j.message_id)};
document.getElementById('reset').onclick=async e=>{e.preventDefault();await fetch('/debug/reset?k='+k,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contact})});log.textContent=''};
<\/script></body></html>`;

// src/index.ts
var RESERVED = /* @__PURE__ */ new Set(["i", "api", "www", "relink", "relay", "mail", "find"]);
var index_default = {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    let p = url.pathname;
    try {
      if (p === "/loop" && req.method === "POST") return loopWebhook(req, env, ctx);
      const stw = p.match(/^\/admin\/stash\/([\w.-]+)$/);
      if (stw && req.method === "POST" && url.searchParams.get("t") && await env.RL.get(`stashtok:${url.searchParams.get("t")}`)) {
        await env.RL.put(`stash:${stw[1]}`, await req.text(), { expirationTtl: 86400 });
        return new Response("ok", { headers: { "Access-Control-Allow-Origin": "*" } });
      }
      if (!authed(req, url, env)) return json({ error: "unauthorized" }, 401);
      if (p === "/admin/stash-token" && req.method === "POST") {
        const t = crypto.randomUUID().replace(/-/g, "");
        await env.RL.put(`stashtok:${t}`, "1", { expirationTtl: 3600 });
        return json({ token: t, ttl: 3600 });
      }
      let st;
      if (st = p.match(/^\/admin\/stash\/([\w.-]+)$/)) {
        const cors = { "Access-Control-Allow-Origin": "*" };
        if (req.method === "POST") {
          await env.RL.put(`stash:${st[1]}`, await req.text(), { expirationTtl: 86400 });
          return new Response("ok", { headers: cors });
        }
        return new Response(await env.RL.get(`stash:${st[1]}`) ?? "", { headers: { "content-type": "application/json", ...cors } });
      }
      const sub = url.hostname.match(/^([\w-]+)\.and\.bot$/)?.[1]?.toLowerCase();
      if (sub && !RESERVED.has(sub)) {
        if (p === "/.well-known/agent-card.json" || p === "/card") p = `/a/${sub}/card`;
        else if (p === "/" && req.method === "POST") p = `/a2a/${sub}`;
        else if (["/ask", "/ping", "/mailbox"].includes(p)) p = `/a/${sub}${p}`;
      }
      if (p === "/" && req.method === "GET") return new Response(CHAT_PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
      if (p === "/registry") return json(await env.RL.get("dir", "json") || []);
      if (p === "/find" && req.method === "POST") return json(await find(env, String((await req.json()).query || "")));
      let m;
      if (m = p.match(/^\/a\/([\w-]+)\/card$/)) return json(card(await env.PERSON.getByName(m[1]).profile(), url));
      if ((m = p.match(/^\/a\/([\w-]+)\/ask$/)) && req.method === "POST") {
        const b = await req.json();
        return json(await env.PERSON.getByName(m[1]).ask(String(b.question || ""), b.history || [], b.asker_role));
      }
      if ((m = p.match(/^\/a\/([\w-]+)\/ping$/)) && req.method === "POST") return json(await env.PERSON.getByName(m[1]).ping(await req.json()));
      if (m = p.match(/^\/a\/([\w-]+)\/mailbox$/)) return json(await env.PERSON.getByName(m[1]).mailbox());
      if ((m = p.match(/^\/a2a\/([\w-]+)$/)) && req.method === "POST") return a2a(env, m[1], await req.json());
      if ((m = p.match(/^\/admin\/agent\/([\w-]+)$/)) && req.method === "PUT") {
        const doc = await req.json();
        doc.handle = m[1].toLowerCase();
        const r = await env.PERSON.getByName(doc.handle).ingest(doc);
        const d = await env.PERSON.getByName(doc.handle).digest(true);
        await upsertDirectory(env, { handle: doc.handle, name: doc.name, affiliation: doc.affiliation, city: doc.city, focus: doc.focus, blurb: d.blurb }, d.summary);
        return json({ ok: true, handle: doc.handle, ...r });
      }
      if ((m = p.match(/^\/admin\/redigest\/([\w-]+)$/)) && req.method === "POST") {
        const h = m[1].toLowerCase();
        const stub = env.PERSON.getByName(h);
        const prof = await stub.profile();
        const d = await stub.digest(true);
        await upsertDirectory(env, { handle: h, name: prof.name, affiliation: prof.affiliation, city: prof.city, focus: prof.focus, blurb: d.blurb }, d.summary);
        return json({ ok: true, handle: h, ...d });
      }
      if ((m = p.match(/^\/admin\/agent\/([\w-]+)$/)) && req.method === "DELETE") {
        await removeFromDirectory(env, m[1].toLowerCase());
        await env.PERSON.getByName(m[1].toLowerCase()).wipe();
        return json({ ok: true, removed: m[1] });
      }
      if (p === "/debug/sim" && req.method === "POST") {
        const ev = await req.json();
        const contact = String(ev.contact || "web-anon");
        return json(await env.CONTACT.getByName(contact).inbound(contact, String(ev.text || ""), ev.reply_to));
      }
      if (p === "/debug/outbox") return json(await env.CONTACT.getByName(url.searchParams.get("contact") || "web-anon").outbox());
      if (p === "/debug/reset" && req.method === "POST") {
        await env.CONTACT.getByName(String((await req.json()).contact)).reset();
        return json({ ok: true });
      }
      return json({ error: "not found" }, 404);
    } catch (e) {
      return json({ error: String(e?.message || e) }, e?.status || 500);
    }
  }
};
function authed(req, url, env) {
  const k = req.headers.get("x-relay-key") || url.searchParams.get("k");
  return !!env.TEST_KEY && k === env.TEST_KEY;
}
__name(authed, "authed");
function card(p, url) {
  return {
    name: `${p.name} (agent)`,
    description: `Answers questions about ${p.name}'s public research and work. ${p.focus || ""}`.trim(),
    supportedInterfaces: [{ url: `${url.origin}/a2a/${p.handle}`, protocolBinding: "JSONRPC", protocolVersion: "1.0" }],
    provider: { organization: "Relink (internal test)", url: url.origin },
    version: "0.1.0",
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["text/plain"],
    skills: [
      { id: "ask", name: "Ask about their work", description: "Grounded Q&A over public sources, with citations", tags: ["research", "q&a"] },
      { id: "intent-ping", name: "Leave a professional request", description: "Structured request queued in their mailbox", tags: ["mailbox"] }
    ],
    "x-relink": { handle: p.handle, city: p.city, session: p.session, verification: p.verification }
  };
}
__name(card, "card");
async function a2a(env, handle, rpc) {
  const id = rpc?.id ?? null;
  const err = /* @__PURE__ */ __name((code, message) => json({ jsonrpc: "2.0", id, error: { code, message } }), "err");
  if (!["SendMessage", "message/send"].includes(rpc?.method)) return err(-32601, "method not found");
  const text = (rpc.params?.message?.parts || []).map((x) => x.text || "").join("\n").trim();
  if (!text) return err(-32602, "message needs a text part");
  try {
    const r = await env.PERSON.getByName(handle).ask(text, [], rpc.params?.metadata?.asker_role);
    return json({
      jsonrpc: "2.0",
      id,
      result: {
        kind: "message",
        role: "agent",
        messageId: crypto.randomUUID(),
        contextId: rpc.params?.message?.contextId,
        parts: [{ kind: "text", text: r.answer }, { kind: "data", data: { citations: r.citations } }]
      }
    });
  } catch (e) {
    return err(-32001, String(e?.message || e));
  }
}
__name(a2a, "a2a");
var seen = /* @__PURE__ */ new Set();
async function loopWebhook(req, env, ctx) {
  const auth = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!env.WEBHOOK_SECRET || (req.headers.get("x-bridge-secret") || auth) !== env.WEBHOOK_SECRET) {
    return new Response("unauthorized", { status: 401 });
  }
  const ev = await req.json().catch(() => null);
  if (ev?.event === "message_inbound" && ev.contact && typeof ev.text === "string" && ev.text.trim()) {
    const id = String(ev.webhook_id || ev.message_id || "");
    if (!id || !seen.has(id)) {
      if (id) seen.add(id);
      ctx.waitUntil(env.CONTACT.getByName(ev.contact).inbound(ev.contact, ev.text.trim(), ev.thread?.initial_message_id).catch((e) => console.error("inbound", String(e?.message || e))));
    }
  }
  return new Response("ok");
}
__name(loopWebhook, "loopWebhook");
export {
  ContactThread,
  PersonAgent,
  index_default as default
};
//# sourceMappingURL=index.js.map

export interface Env {
  RL: KVNamespace;                                  // directory: index + per-agent summary vectors
  AI: Ai;
  PERSON: DurableObjectNamespace<import("./person").PersonAgent>;
  CONTACT: DurableObjectNamespace<import("./contact").ContactThread>;
  TEST_KEY: string;
  WEBHOOK_SECRET?: string;
  LOOP_API_KEY?: string;                             // unset → dry run (replies go to the outbox)
  LOOP_SENDER?: string;
  BIO_LLM?: { chat(req: { messages: Msg[]; max_tokens?: number }): Promise<{ ok: boolean; status: number; text: string }> }; // bio-proxy → Sonnet
  OPENROUTER_API_KEY?: string;                       // alternative to BIO_LLM; unset → Workers AI
  AI_MODEL?: string;
}

export type Role = "self" | "lead" | "contrib";
export type Source = { id: string; label: string; url: string; text: string; role?: Role; author_pos?: string };
// What the chunk prefix says about whose words these are — it goes into the vector and the LLM context.
export const ROLE_TAG: Record<Role, string> = { self: "own words", lead: "first-author / own work", contrib: "co-authored" };
export type AgentDoc = {
  handle: string;
  name: string;
  affiliation?: string;
  city?: string;
  session?: string;
  focus?: string;
  links?: Record<string, string>;
  verification?: Record<string, string>;
  sources: Source[];
};
export type Msg = { role: "system" | "user" | "assistant"; content: string };
export type DirEntry = { handle: string; name: string; affiliation?: string; city?: string; focus?: string; blurb?: string; vec: number[] };

// Same retrieval stack as i.and.bot (bio/worker): Qwen3 embedding with the
// documents/queries split, llama-4-scout query rewrite, bge reranker.
export const EMBED_MODEL = "@cf/qwen/qwen3-embedding-0.6b";
export const REWRITE_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";
export const RERANK_MODEL = "@cf/baai/bge-reranker-base";

async function embedAs(env: Env, kind: "documents" | "queries", texts: string[]): Promise<number[][]> {
  const clean = (t: string) => [...t].slice(0, 6000).join("")
    .replace(/[\u{10000}-\u{10FFFF}]/gu, "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ");
  // One bad input fails a whole batch → bisect, so only the bad item is dropped (empty vector).
  async function run(batch: string[]): Promise<number[][]> {
    try {
      const r: any = await env.AI.run(EMBED_MODEL as any, { [kind]: batch } as any);
      const d = (r?.data ?? []) as number[][];
      if (d.length === batch.length) return d;
      throw new Error("short");
    } catch {
      if (batch.length === 1) return [[]];
      const mid = batch.length >> 1;
      return [...(await run(batch.slice(0, mid))), ...(await run(batch.slice(mid)))];
    }
  }
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 32) out.push(...(await run(texts.slice(i, i + 32).map(clean))));
  return out;
}
export const embedDocs = (env: Env, t: string[]) => embedAs(env, "documents", t);
export const embedQueries = (env: Env, t: string[]) => embedAs(env, "queries", t);

// Chinese → English rewrite + keywords, so English-only sources still match.
export async function rewriteQuery(env: Env, query: string, who: string): Promise<{ englishQuery: string; keywords: string[] }> {
  try {
    const r: any = await env.AI.run(REWRITE_MODEL as any, {
      messages: [
        { role: "system", content: `You optimize search queries over the public work of ${who}, an ML researcher. Output JSON {"english_query": "...", "keywords": ["..."]}: an English semantic-search query, and specific keywords (original terms incl. Chinese, expanded acronyms, method/model/dataset names). No generic words. Output ONLY JSON.` },
        { role: "user", content: [...query].slice(0, 2000).join("") },
      ],
      max_tokens: 200,
    } as any);
    let p: any = r?.response;
    if (typeof p === "string") p = JSON.parse(p.replace(/^```(?:json)?|```$/gm, "").trim());
    return { englishQuery: String(p?.english_query || query), keywords: Array.isArray(p?.keywords) ? p.keywords.map(String) : [] };
  } catch {
    return { englishQuery: query, keywords: [] };
  }
}

export async function rerank(env: Env, query: string, texts: string[]): Promise<number[] | null> {
  try {
    const r: any = await env.AI.run(RERANK_MODEL as any, { query: query.slice(0, 2000), contexts: texts.map((text) => ({ text })) } as any);
    const scores: any[] = r?.response ?? [];
    if (!scores.length) return null;
    const out = new Array(texts.length).fill(0);
    scores.forEach((s, i) => { out[s.id ?? i] = s.score ?? 0; });
    return out;
  } catch {
    return null;
  }
}

export function cosine(a: number[], b: number[]) {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return d / (Math.sqrt(na * nb) || 1);
}

export async function llm(env: Env, messages: Msg[], maxTokens = 700): Promise<string> {
  if (env.BIO_LLM) {
    try {
      const r = await env.BIO_LLM.chat({ messages, max_tokens: maxTokens });
      if (r.ok && r.text) return r.text;
      console.error(`bio LLM ${r.status} — falling back`);
    } catch (e) { console.error("bio LLM unreachable — falling back", String(e)); }
  }
  if (env.OPENROUTER_API_KEY) {
    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "anthropic/claude-sonnet-4.6", max_tokens: maxTokens, messages }),
    });
    if (r.ok) {
      const j: any = await r.json();
      const t = (j.choices?.[0]?.message?.content || "").trim();
      if (t) return t;
    } else console.error(`openrouter ${r.status} — falling back to Workers AI`);
  }
  const model = env.AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  const out: any = await env.AI.run(model as any, { messages, max_tokens: maxTokens } as any);
  const text = typeof out === "string" ? out : out?.response ?? out?.choices?.[0]?.message?.content ?? "";
  // Workers AI returns an already-parsed object when the model emits bare JSON.
  return (typeof text === "string" ? text : JSON.stringify(text)).trim();
}

// Like i.and.bot's ingest: one chunk per project section. Markdown (READMEs)
// splits on ## headings; flat text (scraped homepages) splits by size.
// Each chunk is prefixed "[name · project] heading" so the vector carries context.
export function chunkSource(s: Source, who: string, size = 1200, overlap = 150) {
  const sections: { heading: string; text: string }[] = [];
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
  const role: Role = s.role || "self";
  const tag = ROLE_TAG[role] + (s.author_pos ? `, author ${s.author_pos}` : "");
  const out: { sourceId: string; project: string; url: string; idx: number; role: Role; text: string }[] = [];
  const push = (heading: string, body: string) =>
    out.push({ sourceId: s.id, project: s.label, url: s.url, idx: out.length, role, text: `[${who} · ${s.label} · ${tag}]${heading ? " " + heading : ""}\n${body}` });
  for (const sec of sections) {
    const t = sec.text.trim();
    // Pack whole paragraphs (posts, reply+context pairs) so a reply never lands apart from what it answers;
    // only a single paragraph longer than `size` gets sliced.
    let buf = "";
    for (const para of t.split(/\n{2,}/)) {
      if (buf && buf.length + para.length + 2 > size) { push(sec.heading, buf); buf = ""; }
      if (para.length > size) {
        for (let i = 0; i < para.length; i += size - overlap) push(sec.heading, para.slice(i, i + size));
      } else buf = buf ? `${buf}\n\n${para}` : para;
    }
    if (buf.trim().length >= 40 || (buf && !out.length)) push(sec.heading, buf);
  }
  return out;
}

export function keywordScore(text: string, keywords: string[]) {
  const t = text.toLowerCase();
  return keywords.reduce((n, k) => (k && k.length > 1 && t.includes(k.toLowerCase()) ? n + 1 : n), 0);
}

// Llama ignores "keep agent in English" often enough that we enforce it after the fact.
export function terms(t: string) {
  return t.replace(/代理人工智能|智能体人工智能/g, "agentic AI").replace(/多智能体|多代理/g, "multi-agent ")
    .replace(/智能体|代理人|代理/g, "agent").replace(/多agent/g, "multi-agent").replace(/(agent ?的?|长期|运行时)内存/g, "$1memory").replace(/内存(模块|技能|管理|构建|系统)/g, "memory $1")
    .replace(/([\u4e00-\u9fff])([A-Za-z0-9])/g, "$1 $2").replace(/([A-Za-z0-9%])([\u4e00-\u9fff])/g, "$1 $2")
    .replace(/ {2,}/g, " ").replace(/ +([，。、：；）！？])/g, "$1").replace(/([（：，。]) +/g, "$1");
}

export function plain(md: string) {
  return terms(md).replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$1 $2").replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/^( *)[-*]\s+/gm, (_m, sp) => (sp.length >= 2 ? "  ".repeat(Math.min(2, sp.length >> 1)) + "◦ " : "• ")).replace(/\n{3,}/g, "\n\n").trim();
}

export function json(d: unknown, status = 200) {
  return new Response(JSON.stringify(d, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

export function httpError(message: string, status: number) {
  return Object.assign(new Error(message), { status });
}

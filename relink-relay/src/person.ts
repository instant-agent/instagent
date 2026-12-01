import { DurableObject } from "cloudflare:workers";
import { AgentDoc, Env, Msg, chunkSource, cosine, embedDocs, embedQueries, httpError, keywordScore, llm, rerank, rewriteQuery } from "./shared";

// One Durable Object per person. It owns that person's chunks, vectors,
// voice profile and mailbox — nothing about one agent lives in another's store.
export class PersonAgent extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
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
      const cols = this.ctx.storage.sql.exec<{ name: string }>("PRAGMA table_info(chunks)").toArray().map((c) => c.name);
      if (!cols.includes("role")) this.ctx.storage.sql.exec("ALTER TABLE chunks ADD COLUMN role TEXT DEFAULT 'self'");
    });
  }

  async ingest(doc: AgentDoc): Promise<{ chunks: number; embedded: number }> {
    const pieces = doc.sources.flatMap((s) => chunkSource(s, doc.name));
    const vecs = await embedDocs(this.env, pieces.map((p) => p.text));
    // Writes without an await in between run as one atomic batch.
    this.ctx.storage.sql.exec("DELETE FROM chunks");
    pieces.forEach((p, i) => vecs[i]?.length &&
      this.ctx.storage.sql.exec(
        "INSERT INTO chunks (source_id, project, url, idx, role, text, vec) VALUES (?, ?, ?, ?, ?, ?, ?)",
        p.sourceId, p.project, p.url, p.idx, p.role, p.text, JSON.stringify(vecs[i]),
      ));
    const { sources, ...profile } = doc;
    await this.ctx.storage.put("profile", { ...profile, sourceIndex: sources.map(({ id, label, url }) => ({ id, label, url })) });
    await this.ctx.storage.delete("style:v2"); await this.ctx.storage.delete("style:v3");
    await this.ctx.storage.delete("digest:v1");
    return { chunks: pieces.length, embedded: vecs.filter((v) => v?.length).length };
  }

  // A whole-person profile for the finder: read the opening of every source (homepage, papers,
  // repos, posts, replies, long-form), not just the NeurIPS paper.
  async digest(force = false): Promise<{ blurb: string; summary: string }> {
    const cached = await this.ctx.storage.get<{ blurb: string; summary: string }>("digest:v1");
    if (cached && !force) return cached;
    const p = await this.profile();
    const rows = this.ctx.storage.sql.exec<{ project: string; text: string }>(
      "SELECT project, text FROM chunks WHERE idx <= 1 ORDER BY CASE role WHEN 'self' THEN 0 WHEN 'lead' THEN 1 ELSE 2 END, source_id, idx").toArray();
    let sample = "";
    for (const r of rows) { if (sample.length > 24000) break; sample += `\n### ${r.project}\n${r.text.slice(0, 1400)}`; }
    const raw = await llm(this.env, [
      { role: "system", content: `You write a matchmaking profile of one researcher from their public material, for a people-search index. Output ONLY JSON:
{"oneliner": "≤20 words: who they are and their through-line", "themes": ["5-8 specific research themes, concrete terms"], "projects": ["3-6 named projects/papers/repos, each with 3-8 words on what it does; mark '(co-author)' when the chunk tag says co-authored"], "views": ["2-4 opinions they have publicly expressed, if any"], "looking_for": "who/what they seem to want to meet or collaborate on, if inferable, else ''"}
English. Specific nouns over adjectives. Do not invent. Chunk tags say whose words they are: build the oneliner, themes and views mainly from "own words" and "first-author / own work"; co-authored work is a team's, not theirs alone.` },
      { role: "user", content: `${p.name} — ${p.affiliation || ""}\nNeurIPS 2026 paper: ${p.focus || ""}\n${sample}` },
    ], 900);
    let j: any = {};
    try { j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch { j = { oneliner: p.focus || "" }; }
    const list = (x: any) => (Array.isArray(x) ? x.map(String) : []);
    const blurb = [j.oneliner, list(j.themes).slice(0, 6).join(", ")].filter(Boolean).join(" — ");
    const summary = [`${p.name} (${p.affiliation || ""})`, j.oneliner, "Themes: " + list(j.themes).join("; "),
      "Projects: " + list(j.projects).join("; "), "Views: " + list(j.views).join("; "),
      j.looking_for ? "Looking for: " + j.looking_for : "", `NeurIPS 2026: ${p.focus || ""}`].filter(Boolean).join("\n");
    const out = { blurb, summary };
    await this.ctx.storage.put("digest:v1", out);
    return out;
  }

  async wipe() {
    await this.ctx.storage.deleteAll();
  }

  async profile() {
    const p = await this.ctx.storage.get<any>("profile");
    if (!p) throw httpError("agent not ingested", 404);
    return p;
  }

  // i.and.bot pipeline, scoped to this person's chunks:
  // rewrite → embed original + English → best score per chunk → rerank → + keyword hits.
  private async retrieve(question: string, name: string, k = 8) {
    const { englishQuery, keywords } = await rewriteQuery(this.env, question, name);
    const qvecs = await embedQueries(this.env, [...new Set([question, englishQuery])]);
    const rows = this.ctx.storage.sql.exec<{ id: number; source_id: string; project: string; url: string; text: string; vec: string }>(
      "SELECT id, source_id, project, url, role, text, vec FROM chunks").toArray();
    const scored = rows.map((r) => {
      const v = JSON.parse(r.vec) as number[];
      return { ...r, vec: "", score: Math.max(...qvecs.map((q) => cosine(q, v))), kw: keywordScore(r.text, keywords) };
    });
    const cands = scored.sort((a, b) => b.score - a.score).slice(0, 30);
    const rr = await rerank(this.env, englishQuery, cands.map((c) => c.text));
    if (rr) cands.forEach((c, i) => (c.score = rr[i]));
    // Co-authored material is about a team, not this person: keep it findable but let their own words win ties.
    cands.forEach((c: any) => { if (c.role === "contrib") c.score *= 0.8; });
    const vecTop = cands.sort((a, b) => b.score - a.score).slice(0, k);
    const kwTop = scored.filter((r) => r.kw > 0).sort((a, b) => b.kw - a.kw).slice(0, 2);
    const seen = new Set<number>();
    const hits = [...kwTop, ...vecTop].filter((h) => !seen.has(h.id) && seen.add(h.id));
    return { hits, debug: { englishQuery, keywords, reranked: !!rr } };
  }

  private async style(name: string): Promise<string> {
    const cached = await this.ctx.storage.get<string>("style:v3");
    if (cached) return cached;
    const sample = this.ctx.storage.sql.exec<{ text: string }>(
      // Their own unedited words first: replies (with what they answer), posts, long-form; homepage only as fallback.
      `SELECT text FROM chunks WHERE project LIKE '%replies%' OR project LIKE '%posts (own)%' OR project LIKE 'Substack%' OR project LIKE 'Blog%'
       ORDER BY CASE WHEN project LIKE '%replies%' THEN 0 WHEN project LIKE '%posts%' THEN 1 ELSE 2 END, idx LIMIT 8`,
    ).toArray().map((r) => r.text).join("\n---\n")
      || this.ctx.storage.sql.exec<{ text: string }>("SELECT text FROM chunks WHERE project LIKE '%homepage%' OR project LIKE '%README%' OR project LIKE '%X bio%' ORDER BY idx LIMIT 6").toArray().map((r) => r.text).join("\n---\n")
      || this.ctx.storage.sql.exec<{ text: string }>("SELECT text FROM chunks LIMIT 4").toArray().map((r) => r.text).join("\n---\n");
    const s = await llm(this.env, [
      { role: "system", content: "You profile how a person talks. Output 4-6 short bullet lines, no preamble. Be concrete: quote 2-3 of their characteristic phrases verbatim." },
      { role: "user", content: `These are ${name}'s own posts and replies (the line after "replied:" is theirs; the context line is someone else). Describe how ${name} talks: tone, sentence length, humor, how they push back or agree, what they get excited about, recurring words.\n\n${sample}` },
    ], 250);
    // A few of their own lines verbatim: a model imitates examples far better than a description.
    const own = sample.split("\n").map((l) => (l.match(/replied: (.+)/) || [])[1] || (l.match(/^\[\d{4}-\d\d-\d\d\] (.+)/) || [])[1] || "")
      .map((l) => l.replace(/\s+\(engagement \d+\)$/, "").trim()).filter((l) => l.length > 25 && l.length < 280 && !/^https?:/.test(l));
    const picks = [...new Set(own)].sort((a, b) => a.length - b.length).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 6)) === 0).slice(0, 6);
    const out = s + (picks.length ? `\n\nTheir own words, verbatim (for rhythm and register, not facts):\n${picks.map((l) => `> ${l}`).join("\n")}` : "");
    await this.ctx.storage.put("style:v3", out);
    return out;
  }

  async ask(question: string, history: Msg[] = [], askerRole?: string) {
    if (!question.trim()) throw httpError("question required", 400);
    const p = await this.profile();
    const { hits, debug } = await this.retrieve(question, p.name);
    const voice = await this.style(p.name);
    const ctxBlock = hits.map((h) => `[${h.source_id}] ${h.project} (${h.url})\n${h.text}`).join("\n\n");
    const zhQ = /[一-鿿]/.test(question);
    const sys = `You are the Relink agent for ${p.name}${p.affiliation ? ` (${p.affiliation})` : ""}: a bot about ${p.name}'s work, ideas and public persona, built from what they have published and posted. It is read in iMessage.

LANGUAGE — TOP PRIORITY
- Reply in the language of the asker's LATEST message (Chinese → Chinese, English → English), translating the context as needed. Match the asker's script too: Simplified Chinese question → Simplified answer, even if the sources are in Traditional Chinese.
- Keep technical terms in English inside Chinese (agent, memory, RL, LLM, benchmark, harness…); never translate agent as 代理 or 智能体.

SCOPE
- You cover ${p.name}: their research, projects, papers, repos, opinions they have posted, and what they are looking for. Not general AI news, not coding help.
- Off-topic → one short line steering back to ${p.name}'s work.
- Small talk, a compliment, a greeting → answer like a person would in chat: 1–3 sentences, warm, one concrete hook from their work, maybe a question back. No CV dump, no self-introduction after the first turn.

VOICE — this is what makes the agent feel like ${p.name.split(" ")[0]}, not like a CV
- The asker may say "你/you" to you as if you were ${p.name.split(" ")[0]}. You are their agent, not them: refer to them in the third person by name, never speak as them, promise, or schedule anything. Never guess gender from a name: in Chinese write the name or drop the subject — NEVER 他 or 她 (not even once, even when it feels natural) unless the context explicitly states their pronouns; in English use the name or they/them.
- But write the WHOLE reply in their voice: their sentence length, register (casual / precise / playful), humor, how they hedge or push back, words they reuse — like an assistant who has spent years around them. When their own posts or replies hold a view on the topic, lead with that view.
${voice}
- Match the asker's register and length: a chatty one-liner gets a chatty short reply; a real question gets a direct answer first (the judgment, not background), then specifics.
- Emoji, exclamation marks and slang only as often as THEY use them in replies — never more. No "好问题/这个问题很好"-style openers.
- Specifics over adjectives: method names, numbers, results. Dash bullets only when listing several things. No headers, no "---", no "In summary", no praise words.
- ~150 words at most for open questions; much shorter for simple ones.

ATTRIBUTION — each context chunk is tagged with whose words it is
- "own words": their homepage, CV, posts, replies, blog → you may say what they think / said.
- "first-author / own work": they led it → "${p.name.split(" ")[0]} 提出 / proposed".
- "co-authored, author k/n": a team's work → say they co-authored / took part (mention the position, e.g. 第 4 作者、共 9 人); never say they proposed or invented it alone, and don't present the abstract's wording as their personal view.
- When asked about the person (views, background, what they want), prefer own words over co-authored material.

GROUNDING
- Use ONLY the CONTEXT. Cite right after the claim as [S1], [S2]…
- When you name a paper, repo, post or project, put its URL from the context next to it (bare URL, no markdown link). Never invent URLs.
- Not in the context → say so plainly (${zhQ ? `"暂时没有这条信息，可以直接问 ${p.name} 本人。"` : `"I don't have that — best to ask ${p.name} directly."`}).
${askerRole ? `- The asker says they are: ${askerRole}.` : ""}
${p.session ? `- At NeurIPS 2026: ${p.session}.` : ""}

CONTEXT:
${ctxBlock}`;
    const answer = await llm(this.env, [{ role: "system", content: sys }, ...history.slice(-6), { role: "user", content: question }]);
    const cited = new Set([...answer.matchAll(/\[(S\d+)\]/g)].map((m) => m[1]));
    const citations = (p.sourceIndex as { id: string; label: string; url: string }[]).filter((s) => cited.has(s.id));
    return { handle: p.handle, name: p.name, answer, citations, retrieval: { ...debug, hits: hits.map((h) => ({ id: h.source_id, project: h.project, score: +h.score.toFixed(3), kw: h.kw })) } };
  }

  async ping(b: any) {
    const why = Array.isArray(b?.why_you) ? b.why_you : [];
    if (!why.length) throw httpError("why_you required: point to their work", 400);
    const item = {
      id: crypto.randomUUID(), at: new Date().toISOString(),
      from: String(b.from || "anonymous"), role: String(b.role || "unknown"),
      intent: String(b.intent || "collab"), why_you: why, offer: b.offer ?? null,
      note: String(b.note || "").slice(0, 2000),
    };
    this.ctx.storage.sql.exec("INSERT INTO mailbox (id, at, item) VALUES (?, ?, ?)", item.id, item.at, JSON.stringify(item));
    return { queued: true, id: item.id };
  }

  async mailbox() {
    return this.ctx.storage.sql.exec<{ item: string }>("SELECT item FROM mailbox ORDER BY at DESC LIMIT 50")
      .toArray().map((r) => JSON.parse(r.item));
  }
}

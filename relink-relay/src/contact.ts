import { DurableObject } from "cloudflare:workers";
import { Env, Msg, llm, plain } from "./shared";
import { find } from "./directory";

// One Durable Object per human contact (phone / email / web session).
// Holds which agent they're talking to, per-agent history, and the
// sent-message → agent map that makes iMessage "reply to" route exactly.
type Route = {
  active?: string; recent: string[];
  last?: string;                                                 // who answered last: FINDER or a handle
  finder?: { query: string; shown: string[]; seen: string[] };   // last finder turn: what was asked, who was shown
  log?: { from: string; text: string }[];                        // last few turns, so the router reads the conversation, not one line
};
type Decision = {
  action: "agent" | "agents" | "find" | "reply";
  handle?: string; handles?: string[];   // agent / agents
  question?: string;                     // self-contained question for the agent(s), in the user's language
  query?: string; more?: boolean;        // find: full search need; more = same need, people not shown yet
  reply?: string;                        // reply: Relink answers directly (which one?, small talk, "who do you want to find?")
};
type DirLite = { handle: string; name: string; affiliation?: string; focus?: string; blurb?: string };

const FINDER = "find";
const LOOP_SEND = "https://a.loopmessage.com/api/v1/message/send/";

export class ContactThread extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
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
  private async decide(text: string, threadRef: string | undefined, route: Route, pool: DirLite[]): Promise<Decision & { layer: string }> {
    let replyTo = "";
    if (threadRef) {
      const row = this.ctx.storage.sql.exec<{ handle: string }>("SELECT handle FROM sent WHERE message_id = ?", threadRef).toArray()[0];
      if (row && row.handle !== FINDER) return { action: "agent", handle: row.handle, question: text, layer: "reply-thread" };
      if (row) replyTo = "The user long-pressed and replied to the last people-search result.";
    }
    const name = (h: string) => pool.find((a) => a.handle === h)?.name || h;
    const shown = (route.finder?.shown || []).map((h, i) => `${i + 1}. @${h} ${name(h)}`).join("\n");
    const roster = pool.map((a) => `@${a.handle} ${a.name}${a.affiliation ? ` (${a.affiliation})` : ""}`).join("\n");
    const log = (route.log || []).map((l) => `${l.from === "user" ? "User" : l.from === FINDER ? "Relink people-search" : `${name(l.from)}'s agent`}: ${l.text}`).join("\n");
    const raw = await llm(this.env, [
      { role: "system", content: `You route one iMessage thread in Relink, a test network of agents for NeurIPS 2026 authors. Each agent answers about one person's public work. A people-search (find) matches the user's need against the whole pool.
Read the user's newest message in the context of the conversation and decide what they want. Output ONLY JSON:
{"action":"agent","handle":"…","question":"…"}            — talk to one person's agent (named, numbered from the last list, described, or simply continuing the current conversation)
{"action":"agents","handles":["…"],"question":"…"}        — the same question to several people (e.g. "these people", "1 and 3", "compare them")
{"action":"find","query":"…","more":false}                — look for people; query = the full need, merged with earlier constraints when the user is refining; more=true when they want people not yet shown for the same need
{"action":"reply","reply":"…"}                            — answer directly yourself: ask which person when it is genuinely unclear, small talk, or "who are you looking for?" when they want to start over
"question" = the user's own message, word for word. Only if it leans on earlier turns ("第二个人", "那篇", "他们") replace those references so it stands alone — never change its tone, intent or length (a compliment stays a compliment, small talk stays small talk). Drop only the addressing itself (an @handle or name at the front). A bare number or name with nothing else means: introduce that person's work and what they're up to lately.
Anything asked about a specific person (work history, internships, life, opinions, anything) goes to that person's agent — only the agent knows what is in their material; never answer or refuse it yourself.
Use only handles from the roster. Write any "reply" in the user's language, short and casual like a friend texting — in Chinese use 你 (never 您), no ～, no customer-service tone.` },
      { role: "user", content: `Roster:\n${roster}\n\nCurrently talking to: ${route.active && route.last !== FINDER ? `@${route.active} ${name(route.active)}` : route.last === FINDER ? "people-search" : "nobody yet"}\nLast people-search: ${route.finder ? `"${route.finder.query}"\n${shown}` : "none"}\n\nConversation so far:\n${log || "(new contact)"}\n${replyTo}\nNewest message: ${text}` },
    ], 400);
    try {
      const d = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as Decision;
      const ok = (h?: string) => !!h && pool.some((a) => a.handle === h.replace(/^@/, "").toLowerCase());
      const clean = (h: string) => h.replace(/^@/, "").toLowerCase();
      if (d.action === "agent" && ok(d.handle)) return { ...d, handle: clean(d.handle!), question: d.question || text, layer: "router" };
      if (d.action === "agents" && d.handles?.some(ok)) return { ...d, handles: d.handles.filter(ok).map(clean), question: d.question || text, layer: "router" };
      if (d.action === "reply" && d.reply) return { ...d, layer: "router" };
      if (d.action === "find") return { ...d, query: d.query || text, layer: "router" };
    } catch {}
    return { action: "find", query: text, layer: "router-fallback" };
  }

  async inbound(contact: string, text: string, threadRef?: string) {
    const pool: DirLite[] = ((await this.env.RL.get("dir", "json")) as DirLite[] | null) || [];
    const route: Route = (await this.ctx.storage.get<Route>("route")) || { recent: [] };
    const d = await this.decide(text, threadRef, route, pool);
    let to: string, reply: string, extra: any = { layer: d.layer, decision: d };

    if (d.action === "agent") {
      to = d.handle!;
      const history = this.ctx.storage.sql.exec<Msg>(
        "SELECT role, content FROM history WHERE handle = ? ORDER BY id DESC LIMIT 6", to).toArray().reverse();
      const r: any = await (this.env.PERSON as any).getByName(to).ask(d.question!, history);
      // iMessage: no [S#] markers or trailing source list — URLs already sit next to the works they name.
      reply = `【${r.name} 的 agent】\n${plain(r.answer).replace(/\s*\[S\d+(?:[,\s]*S?\d+)*\]/g, "")}`;
      this.ctx.storage.sql.exec("INSERT INTO history (handle, role, content) VALUES (?, 'user', ?)", to, d.question!);
      this.ctx.storage.sql.exec("INSERT INTO history (handle, role, content) VALUES (?, 'assistant', ?)", to, r.answer);
      extra.retrieval = r.retrieval;
      route.active = to;
      route.recent = [to, ...route.recent.filter((h) => h !== to)].slice(0, 5);
    } else if (d.action === "agents") {
      to = FINDER;
      reply = await this.fanout(d.question!, d.handles!, pool);
    } else if (d.action === "reply") {
      to = FINDER;
      reply = `【Relink】${d.reply}`;
    } else {
      to = FINDER;
      const prev = route.finder;
      const exclude = d.more && prev ? prev.seen : [];
      const f = await find(this.env, d.query!, exclude, /[一-鿿]/.test(text) ? "zh" : "en");
      reply = `【Relink 找人】\n${f.answer}`;
      const shown = f.matches.map((m) => m.handle);
      route.finder = { query: d.query!, shown: shown.length ? shown : prev?.shown || [], seen: [...new Set([...exclude, ...shown])] };
      extra = { ...extra, query: d.query, matches: f.matches };
    }
    route.last = to;
    route.log = [...(route.log || []), { from: "user", text: text.slice(0, 300) }, { from: to, text: reply.slice(0, 500) }].slice(-10);
    await this.ctx.storage.put("route", route);
    const message_id = await this.send(contact, reply, to);
    return { to, message_id, reply, ...extra };
  }

  // Ask each chosen person's agent in parallel, then answer the user's actual question from what they said
  // (a comparison gets compared, "what's new in each" gets a per-person rundown).
  private async fanout(question: string, handles: string[], pool: DirLite[]) {
    const rs = await Promise.all(handles.map(async (h) => {
      try { const r: any = await (this.env.PERSON as any).getByName(h).ask(question, []); return { h, name: r.name, a: plain(r.answer) }; }
      catch { return { h, name: pool.find((a) => a.handle === h)?.name || h, a: "" }; }
    }));
    const zh = /[一-鿿]/.test(question);
    const notes = rs.map((r) => `### ${r.name} (@${r.h})\n${r.a || "(no answer)"}`).join("\n\n");
    const text = await llm(this.env, [
      { role: "system", content: `Answer the user's question about several NeurIPS 2026 researchers, using ONLY what each person's agent said below. Do what the question asks: compare when asked to compare, rank when asked to rank, otherwise give each person their own short part. Open with one sentence of judgment, then the details. Be specific (method, result, link) and keep each claim tied to the right person; keep co-authorship wording ("第 3 作者，共 5 人") as given. If an agent had nothing on the point, say so briefly. Plain text for iMessage (bullets • ok, no markdown headers). ${zh ? "Write in 简体中文, conversational, technical terms in English (agent, memory, RL…)." : "Write in English."} Never guess gender from a name.` },
      { role: "user", content: `Question: ${question}\n\n${notes}` },
    ], 1500);
    return `【Relink · 问了 ${rs.length} 位的 agent】\n${plain(text)}\n\n` + rs.map((r) => `@${r.h} ${r.name}`).join("\n") +
      (zh ? "\n\n想深入聊哪一位，直接说名字。" : "\n\nName anyone to go deeper.");
  }

  // LoopMessage when configured, otherwise the outbox. Either way remember
  // which agent each message came from, for reply-to routing.
  private async send(contact: string, text: string, handle: string): Promise<string> {
    let messageId: string = crypto.randomUUID();
    if (this.env.LOOP_API_KEY && !contact.startsWith("web-")) {
      const body: Record<string, string> = { contact, text: text.slice(0, 3800) };
      if (this.env.LOOP_SENDER) body.sender = this.env.LOOP_SENDER;
      const r = await fetch(LOOP_SEND, {
        method: "POST",
        headers: { Authorization: this.env.LOOP_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`loop send ${r.status} ${JSON.stringify(j)}`);
      messageId = j.message_id || messageId;
    } else {
      this.ctx.storage.sql.exec("INSERT INTO outbox (at, handle, text) VALUES (?, ?, ?)", new Date().toISOString(), handle, text);
    }
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO sent (message_id, handle, at) VALUES (?, ?, ?)", messageId, handle, new Date().toISOString());
    return messageId;
  }
}

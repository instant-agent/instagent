// iMessage ⇄ i.and.bot bridge (LoopMessage)
//
// LoopMessage POSTs every inbound iMessage here → we ack 200 at once (it
// retries anything slower than 15s) → in waitUntil we ask api.and.bot/ask
// (same RAG + model as the bio page) → send the answer back via LoopMessage.
//
// Secrets:  LOOP_API_KEY    LoopMessage org API key (dashboard → API → Settings)
//           WEBHOOK_SECRET  any random string; paste the same value into the
//                           dashboard "Webhook header" box (sent as Authorization)
// Optional: LOOP_SENDER     sender-name id (needed only to start new threads)
//           HIST            KV namespace for per-contact short history

interface Env {
  LOOP_API_KEY: string;
  WEBHOOK_SECRET: string;
  LOOP_SENDER?: string;
  ASK_URL?: string;
  HIST?: KVNamespace;
}

type Msg = { role: "system" | "user" | "assistant"; content: string };

const LOOP_SEND = "https://a.loopmessage.com/api/v1/message/send/";
const HIST_TURNS = 6;
const HIST_TTL = 7 * 24 * 3600;

const SYSTEM = `你是衣鹏（Yi Peng）的 agent，正在 iMessage 里回答别人关于他的问题。
- 只根据检索到的资料回答；资料里没有的，直接说不知道，建议对方给衣鹏发邮件。
- 对方用什么语言，你就用什么语言。
- 纯文本：不要 markdown、不要标题、不要加粗；链接直接写完整 URL。
- 简短：最多 3 段，每段 1 到 3 句。
- 你是 agent，不是衣鹏本人：不替他答应任何事，不替他约时间。`;

const FIRST_NOTE = "（我是衣鹏的 agent，回答来自他公开的资料。）\n\n";

const seen = new Set<string>(); // per-isolate guard against webhook retries

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === "GET") return new Response("imsg-bridge ok");
    if (req.method !== "POST" || url.pathname !== "/loop") {
      return new Response("not found", { status: 404 });
    }
    // LoopMessage puts the dashboard "Webhook header" value into Authorization.
    const auth = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const got = req.headers.get("x-bridge-secret") || auth;
    if (!env.WEBHOOK_SECRET || got !== env.WEBHOOK_SECRET) {
      return new Response("unauthorized", { status: 401 });
    }

    let ev: any;
    try {
      ev = await req.json();
    } catch {
      return new Response("bad json", { status: 400 });
    }

    if (ev?.event === "message_inbound" && ev.contact && typeof ev.text === "string" && ev.text.trim()) {
      const id = String(ev.webhook_id || ev.message_id || "");
      if (!id || !seen.has(id)) {
        if (id) seen.add(id);
        ctx.waitUntil(handle(env, ev.contact, ev.text.trim()));
      }
    }
    // Ack every event type so LoopMessage stops retrying.
    return new Response("ok");
  },
};

async function handle(env: Env, contact: string, text: string) {
  try {
    const history = await loadHistory(env, contact);
    const messages: Msg[] = [
      { role: "system", content: SYSTEM },
      ...history,
      { role: "user", content: text },
    ];
    let answer = toPlain(await ask(env, messages));
    if (!answer) answer = "这个问题我暂时答不上来。你可以直接给衣鹏发邮件。";
    if (history.length === 0) answer = FIRST_NOTE + answer;

    await send(env, contact, answer);
    await saveHistory(env, contact, [
      ...history,
      { role: "user", content: text },
      { role: "assistant", content: answer },
    ]);
  } catch (e: any) {
    console.error("bridge error", String(e?.message || e));
  }
}

// api.and.bot/ask streams SSE lines: `data: {"text": "..."}` … `data: [DONE]`
async function ask(env: Env, messages: Msg[]): Promise<string> {
  if (!env.ASK_URL) throw new Error("Configure ASK_URL for your own Bio service");
  const res = await fetch(env.ASK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: messages.filter((m) => m.role !== "system"), mode: "imsg", max_tokens: 700 }),
  });
  if (!res.ok) throw new Error(`ask ${res.status}`);
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    const j: any = await res.json();
    return j.text || "";
  }
  const raw = await res.text();
  let out = "";
  for (const line of raw.split("\n")) {
    if (!line.startsWith("data: ")) continue;
    const data = line.slice(6).trim();
    if (!data || data === "[DONE]") continue;
    try {
      const p = JSON.parse(data);
      if (typeof p.text === "string") out += p.text;
    } catch {}
  }
  return out.trim();
}

async function send(env: Env, contact: string, text: string) {
  const body: Record<string, string> = { contact, text: text.slice(0, 3800) };
  if (env.LOOP_SENDER) body.sender = env.LOOP_SENDER;
  const res = await fetch(LOOP_SEND, {
    method: "POST",
    headers: { Authorization: env.LOOP_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`loop send ${res.status} ${await res.text()}`);
}

// iMessage shows raw text — flatten the markdown the bio bot habitually writes.
function toPlain(md: string): string {
  return md
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, (_, t, u) => (t === u ? u : `${t} ${u}`))
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function loadHistory(env: Env, contact: string): Promise<Msg[]> {
  if (!env.HIST) return [];
  const v = await env.HIST.get(`h:${contact}`, "json");
  return Array.isArray(v) ? (v as Msg[]) : [];
}

async function saveHistory(env: Env, contact: string, msgs: Msg[]) {
  if (!env.HIST) return;
  await env.HIST.put(`h:${contact}`, JSON.stringify(msgs.slice(-HIST_TURNS * 2)), {
    expirationTtl: HIST_TTL,
  });
}

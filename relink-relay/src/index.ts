// Relink relay — internal test of a NeurIPS 2026 agent pool.
//
// Storage: one Durable Object per person (PersonAgent: chunks, vectors, voice,
// mailbox) and one per human contact (ContactThread: routing, history,
// sent-message map). KV holds only the directory used by the finder.
//
//   bot → bot     POST /a2a/:handle            A2A JSON-RPC (SendMessage / message/send)
//                 GET  /a/:handle/card          A2A-shaped agent card
//                 POST /a/:handle/ask           {question} → {answer, citations}
//                 POST /a/:handle/ping          structured request → that person's mailbox
//   human → bot   POST /loop                    LoopMessage webhook: one number, many agents
//                 GET  /                        web test bench (simulated iMessage)
//   discovery     POST /find                    "who works on X" across the pool
//   per-agent host  <handle>.and.bot            same agent endpoints keyed by subdomain
//
// All routes except /loop require TEST_KEY (x-relay-key header or ?k=).

import { ContactThread } from "./contact";
import { find, removeFromDirectory, upsertDirectory } from "./directory";
import { PersonAgent } from "./person";
import { AgentDoc, Env, json } from "./shared";
import { CHAT_PAGE } from "./page";

export { PersonAgent, ContactThread };

const RESERVED = new Set(["i", "api", "www", "relink", "relay", "mail", "find"]);

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    let p = url.pathname;
    try {
      if (p === "/loop" && req.method === "POST") return loopWebhook(req, env, ctx);
      // Stash write with a 1-hour, stash-only token (minted below) so browser code never holds TEST_KEY.
      const stw = p.match(/^\/admin\/stash\/([\w.-]+)$/);
      if (stw && req.method === "POST" && url.searchParams.get("t") && (await env.RL.get(`stashtok:${url.searchParams.get("t")}`))) {
        await env.RL.put(`stash:${stw[1]}`, await req.text(), { expirationTtl: 86400 });
        return new Response("ok", { headers: { "Access-Control-Allow-Origin": "*" } });
      }
      if (!authed(req, url, env)) return json({ error: "unauthorized" }, 401);
      if (p === "/admin/stash-token" && req.method === "POST") {
        const t = crypto.randomUUID().replace(/-/g, "");
        await env.RL.put(`stashtok:${t}`, "1", { expirationTtl: 3600 });
        return json({ token: t, ttl: 3600 });
      }

      // Scratch hand-off for pool building: a browser page POSTs scraped JSON (text/plain + ?k=,
      // so no CORS preflight), local scripts GET it back. Expires after a day.
      let st: RegExpMatchArray | null;
      if ((st = p.match(/^\/admin\/stash\/([\w.-]+)$/))) {
        const cors = { "Access-Control-Allow-Origin": "*" };
        if (req.method === "POST") {
          await env.RL.put(`stash:${st[1]}`, await req.text(), { expirationTtl: 86400 });
          return new Response("ok", { headers: cors });
        }
        return new Response((await env.RL.get(`stash:${st[1]}`)) ?? "", { headers: { "content-type": "application/json", ...cors } });
      }

      // <handle>.and.bot → rewrite to the per-agent routes
      const sub = url.hostname.match(/^([\w-]+)\.and\.bot$/)?.[1]?.toLowerCase();
      if (sub && !RESERVED.has(sub)) {
        if (p === "/.well-known/agent-card.json" || p === "/card") p = `/a/${sub}/card`;
        else if (p === "/" && req.method === "POST") p = `/a2a/${sub}`;
        else if (["/ask", "/ping", "/mailbox"].includes(p)) p = `/a/${sub}${p}`;
      }

      if (p === "/" && req.method === "GET") return new Response(CHAT_PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
      if (p === "/registry") return json((await env.RL.get("dir", "json")) || []);
      if (p === "/find" && req.method === "POST") return json(await find(env, String((await req.json<any>()).query || "")));

      let m: RegExpMatchArray | null;
      if ((m = p.match(/^\/a\/([\w-]+)\/card$/))) return json(card(await (env.PERSON as any).getByName(m[1]).profile(), url));
      if ((m = p.match(/^\/a\/([\w-]+)\/ask$/)) && req.method === "POST") {
        const b = await req.json<any>();
        return json(await (env.PERSON as any).getByName(m[1]).ask(String(b.question || ""), b.history || [], b.asker_role));
      }
      if ((m = p.match(/^\/a\/([\w-]+)\/ping$/)) && req.method === "POST") return json(await (env.PERSON as any).getByName(m[1]).ping(await req.json()));
      if ((m = p.match(/^\/a\/([\w-]+)\/mailbox$/))) return json(await (env.PERSON as any).getByName(m[1]).mailbox());
      if ((m = p.match(/^\/a2a\/([\w-]+)$/)) && req.method === "POST") return a2a(env, m[1], await req.json());

      if ((m = p.match(/^\/admin\/agent\/([\w-]+)$/)) && req.method === "PUT") {
        const doc = (await req.json()) as AgentDoc;
        doc.handle = m[1].toLowerCase();
        const r = await (env.PERSON as any).getByName(doc.handle).ingest(doc);
        const d = await (env.PERSON as any).getByName(doc.handle).digest(true);
        await upsertDirectory(env, { handle: doc.handle, name: doc.name, affiliation: doc.affiliation, city: doc.city, focus: doc.focus, blurb: d.blurb }, d.summary);
        return json({ ok: true, handle: doc.handle, ...r });
      }
      // Rebuild one directory entry from the person's stored material (no re-ingest).
      if ((m = p.match(/^\/admin\/redigest\/([\w-]+)$/)) && req.method === "POST") {
        const h = m[1].toLowerCase();
        const stub = (env.PERSON as any).getByName(h);
        const prof = await stub.profile();
        const d = await stub.digest(true);
        await upsertDirectory(env, { handle: h, name: prof.name, affiliation: prof.affiliation, city: prof.city, focus: prof.focus, blurb: d.blurb }, d.summary);
        return json({ ok: true, handle: h, ...d });
      }
      if ((m = p.match(/^\/admin\/agent\/([\w-]+)$/)) && req.method === "DELETE") {
        await removeFromDirectory(env, m[1].toLowerCase());
        await (env.PERSON as any).getByName(m[1].toLowerCase()).wipe();
        return json({ ok: true, removed: m[1] });
      }
      if (p === "/debug/sim" && req.method === "POST") {
        const ev = await req.json<any>();
        const contact = String(ev.contact || "web-anon");
        return json(await (env.CONTACT as any).getByName(contact).inbound(contact, String(ev.text || ""), ev.reply_to));
      }
      if (p === "/debug/outbox") return json(await (env.CONTACT as any).getByName(url.searchParams.get("contact") || "web-anon").outbox());
      if (p === "/debug/reset" && req.method === "POST") {
        await (env.CONTACT as any).getByName(String((await req.json<any>()).contact)).reset();
        return json({ ok: true });
      }
      return json({ error: "not found" }, 404);
    } catch (e: any) {
      return json({ error: String(e?.message || e) }, e?.status || 500);
    }
  },
};

function authed(req: Request, url: URL, env: Env) {
  const k = req.headers.get("x-relay-key") || url.searchParams.get("k");
  return !!env.TEST_KEY && k === env.TEST_KEY;
}

function card(p: any, url: URL) {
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
      { id: "intent-ping", name: "Leave a professional request", description: "Structured request queued in their mailbox", tags: ["mailbox"] },
    ],
    "x-relink": { handle: p.handle, city: p.city, session: p.session, verification: p.verification },
  };
}

async function a2a(env: Env, handle: string, rpc: any): Promise<Response> {
  const id = rpc?.id ?? null;
  const err = (code: number, message: string) => json({ jsonrpc: "2.0", id, error: { code, message } });
  if (!["SendMessage", "message/send"].includes(rpc?.method)) return err(-32601, "method not found");
  const text = (rpc.params?.message?.parts || []).map((x: any) => x.text || "").join("\n").trim();
  if (!text) return err(-32602, "message needs a text part");
  try {
    const r: any = await (env.PERSON as any).getByName(handle).ask(text, [], rpc.params?.metadata?.asker_role);
    return json({
      jsonrpc: "2.0", id,
      result: {
        kind: "message", role: "agent", messageId: crypto.randomUUID(), contextId: rpc.params?.message?.contextId,
        parts: [{ kind: "text", text: r.answer }, { kind: "data", data: { citations: r.citations } }],
      },
    });
  } catch (e: any) {
    return err(-32001, String(e?.message || e));
  }
}

const seen = new Set<string>();

async function loopWebhook(req: Request, env: Env, ctx: ExecutionContext) {
  const auth = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!env.WEBHOOK_SECRET || (req.headers.get("x-bridge-secret") || auth) !== env.WEBHOOK_SECRET) {
    return new Response("unauthorized", { status: 401 });
  }
  const ev: any = await req.json().catch(() => null);
  if (ev?.event === "message_inbound" && ev.contact && typeof ev.text === "string" && ev.text.trim()) {
    const id = String(ev.webhook_id || ev.message_id || "");
    if (!id || !seen.has(id)) {
      if (id) seen.add(id);
      ctx.waitUntil((env.CONTACT as any).getByName(ev.contact).inbound(ev.contact, ev.text.trim(), ev.thread?.initial_message_id)
        .catch((e: any) => console.error("inbound", String(e?.message || e))));
    }
  }
  return new Response("ok");
}

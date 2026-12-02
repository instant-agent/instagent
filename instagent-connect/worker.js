import { observeWorker, createLogger } from "../relink-relay/live/observability.js";
const projectLog = createLogger("instagent-connect", "instagent-connect/worker.js");
// instagent-connect (connect.instagent.network): a person's own accounts → one agenda.
//
// Sources, all read-only and authorised by the person: calendar links (ICS: iCloud, Google, Outlook, anything),
// Google Calendar / Gmail / Outlook through Composio's managed OAuth, Luma through its official MCP (OAuth, events I go
// to and host), and Luma's registration emails (receipts) read from the connected mailbox. Together with the NeurIPS side
// events andbot-join reads every hour (R2 events/ev/<slug>.json: hosts, featured guests, questions), that is the agenda
// context: what they go to, where they are when, when they are free.
//
// Out: the relay's harness calls the Connect entrypoint (service binding, RPC); phones subscribe to /cal/<token>.ics.
// One Vault Durable Object per owner (the relay's contact id). Secrets are sealed (crypto.js); writes need the owner's yes.

import * as luma from "./luma.js";
import { page, connectPage, donePage, safeBack, backHtml } from "./pages.js";
import { authenticatedForwarder, parseMail, forwarded } from "./mail.js";
import { seal } from "./crypto.js";
import { origin, vault, readCode, readFeed } from "./access.js";
import { tellRelay } from "./relay-notifications.js";
import { Connect } from "./connect-service.js";
import { authConfig } from "./composio.js";

export { Connect };
export { Vault } from "./vault.js";

export default observeWorker("instagent-connect", {
  // cal-<token>@instagent.network (Email Routing → this Worker): read, never answered, never forwarded on
  async email(message, env, ctx) {
    try {
      const to = String(message.to || "").toLowerCase();
      const t = to.match(/^cal-([a-z0-9]{6,20})@/)?.[1];
      if (!t) { message.setReject("no such address"); return; }
      if (message.rawSize > 3e6) { message.setReject("too large"); return; }
      const raw = await new Response(message.raw).text();
      const forwarder = authenticatedForwarder(raw);
      if (!forwarder) { message.setReject("sender not authorized"); return; }
      const owner = await vault(env, `mail:${t}`).pointer();
      if (!owner) { message.setReject("no such address"); return; }
      const m = { ...forwarded(parseMail(raw)), forwarder, token: t };
      const r = await vault(env, owner).mailIn(owner, m);
      if (r.why === "unauthorized") message.setReject("sender not authorized");
      projectLog.log("mail in", 37, JSON.stringify({ ok: r.ok, receipts: r.receipts || 0, invites: r.invites || 0 }));
    } catch (e) { projectLog.error("mail in", 38, String(e && e.message || e).slice(0, 200)); }
  },

  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    const p = u.pathname;
    try {
      if (p === "/oauth/client/luma.json") return Response.json(luma.clientMetadata(origin(env)), { headers: { "cache-control": "public, max-age=300" } });
      if (p === "/") return env.INTERCONTEXT_NETWORK === "off" && !env.PUBLIC_ORIGIN
        ? new Response("Calendar connection links open from your personal bot.")
        : Response.redirect(env.INTERCONTEXT_NETWORK === "off" ? env.PUBLIC_ORIGIN : "https://instagent.network/", 302);
      // local runs only: DEV_KEY exists in .dev.vars, never as a production secret
      if (p === "/dev/rpc" && env.DEV_KEY && req.headers.get("x-dev-key") === env.DEV_KEY) {
        const { method, args } = await req.json();
        const c = new Connect(ctx, env);
        if (typeof c[method] !== "function") return new Response("no such method", { status: 400 });
        return Response.json(await c[method](...(args || [])));
      }

      if (p.startsWith("/c/")) {
        const code = p.slice(3).split("/")[0];
        const c = await readCode(env, code);
        const back = safeBack(u.searchParams.get("back"), !!env.DEV_KEY, env.INTERCONTEXT_NETWORK === "off" ? env.PUBLIC_ORIGIN || "" : null);
        if (!c) return page("链接过期了", "<p>这个连接链接已经过期，回到聊天里再要一个就行。</p><p class=en>This link has expired. Ask in the chat for a new one.</p>" + backHtml("zh", back), 410);
        // the page that sent them asks for them back (?back=): kept with the code, so every step after this one knows it
        if (back && c.b !== back && /^[a-z0-9]{12}$/.test(code)) { c.b = back; await vault(env, `code:${code}`).codePut(c); }
        const v = vault(env, c.o);
        // "calendar" (ics) is the choice page: one tap to sign in to Google / Outlook / Luma / Gmail from the same code,
        // a pasted link for iCloud and the rest
        const oauth = ["luma", ...(env.COMPOSIO_API_KEY ? ["google", "outlook", "gmail"].filter(provider => authConfig(env, provider)) : [])];
        const sub = p.slice(3).split("/")[1];
        if (c.p === "ics" && sub) {
          if (!oauth.includes(sub)) return new Response("not found", { status: 404 });
          if (sub === "luma") return Response.redirect(await v.lumaStart(c.o, c.n, await seal(env, "code", c)), 302);
          return Response.redirect(await v.composioStart(c.o, sub, `${c.n}${sub}`, c.l, c.b), 302);
        }
        if (c.p === "ics") {
          if (req.method === "POST") {
            const form = await req.formData();
            const k = form.get("k") === "ics" ? "ics" : "icloud";
            try {
              const r = await v.icsSave(c.o, form.get("url"));
              ctx.waitUntil(tellRelay(env, c.o, "ics", c.l));
              return donePage(c.l, "calendar", r.events, c.b);
            } catch (e) {
              return connectPage(c.l, code, { oauth, personal: env.INTERCONTEXT_NETWORK === "off", open: k, err: String(e && e.message || e).includes("not a calendar") || String(e && e.message || e).includes("not a link") ? "bad" : "fetch" });
            }
          }
          return connectPage(c.l, code, { oauth, personal: env.INTERCONTEXT_NETWORK === "off" });
        }
        // a sign-in can be started again from the same link while it lasts (a day): one that went wrong is retried,
        // not refused (11-17, the user: "已经用过…还是这样的"); the callback still checks it is this owner's own attempt
        if (c.p === "luma") return Response.redirect(await v.lumaStart(c.o, c.n, await seal(env, "code", c)), 302);
        return Response.redirect(await v.composioStart(c.o, c.p, c.n, c.l, c.b), 302);
      }

      if (p === "/oauth/luma/callback") {
        const state = u.searchParams.get("state") || "";
        const c = await readCode(env, state);
        if (!c) return page("链接过期了", "<p>授权超时了，回到聊天里再要一个连接链接。</p>", 410);
        if (u.searchParams.get("error")) return page("没有连上", `<p>Luma 没有授权。想连的话，回到聊天里再要一个链接。</p>${backHtml(c.l, c.b)}`, 400);
        await vault(env, c.o).lumaFinish(c.o, c.n, u.searchParams.get("code"));
        ctx.waitUntil(tellRelay(env, c.o, "luma", c.l));
        return donePage(c.l, "luma", null, c.b);
      }

      if (p === "/oauth/composio/callback") {
        const o = await readCode(env, u.searchParams.get("o") || "");
        if (!o) return page("链接过期了", "<p>授权超时了，回到聊天里再要一个连接链接。</p>", 410);
        if (/fail|error|cancel/i.test(u.searchParams.get("status") || "")) return page("没有连上", `<p>没有授权。想连的话，回到聊天里再要一个链接。</p>${backHtml(o.l, o.b)}`, 400);
        await vault(env, o.o).composioFinish(o.o, u.searchParams.get("n"));
        ctx.waitUntil(tellRelay(env, o.o, o.p, o.l || "zh"));
        return donePage(o.l || "zh", o.p, null, o.b);
      }

      if (p.startsWith("/cal/") && p.endsWith(".ics")) {
        const f = await readFeed(env, p.slice(5, -4));
        if (!f) return new Response("not found", { status: 404 });
        const body = await vault(env, f.o).feed(f);
        if (!body) return new Response("gone", { status: 410 });
        return new Response(body, { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "private, max-age=300" } });
      }

      return new Response("not found", { status: 404 });
    } catch (e) {
      projectLog.error("connect", 118, p.split("/").slice(0, 3).join("/"), String(e && e.message || e).slice(0, 200));
      return page("没有成功", "<p>这一步没有完成，回到聊天里再试一次。</p><p class=en>That didn't go through. Try again from the chat.</p>", 500);
    }
  },
});

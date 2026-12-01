import { observeWorker } from "../../relink-relay/live/observability.js";
// lab.and.bot: the standalone chat page (10-16), with /api/* and /d/* handed to the relink-relay worker
// (*.workers.dev is unreachable from mainland China, so the page never calls it directly).
// The bare address is NeurIPS; other events are linked with ?c=<code> (user, 10-16); AIE Shanghai's goes to aie.and.bot.
const RELAY_HOST = "relink-relay.luckily-app.workers.dev";
export default observeWorker("andbot-lab", {
  async fetch(req, env) {
    const u = new URL(req.url);
    // lab.and.bot is NeurIPS's; AIE Shanghai lives on aie.and.bot (11-03, the user: "lab.and 后面就放 neurips 那套，aie 的都在
    // 新的这个专门域名"): an AIE link to the chat or the join page goes there
    if (env.INTERCONTEXT_NETWORK !== "off" && /^aiesh26$/i.test(u.searchParams.get("c") || "") && (u.pathname === "/" || u.pathname === "/join" || u.pathname.startsWith("/join/"))) {
      const t = new URL(u.pathname === "/" ? "/" : u.pathname + u.search, "https://aie.and.bot");
      return Response.redirect(t.href, 302);
    }
    // lab.and.bot/join: put yourself into and.bot (the andbot-join worker; its page and its /join/api)
    if (u.pathname === "/join" || u.pathname.startsWith("/join/")) return env.JOIN.fetch(req);
    if (u.pathname.startsWith("/api/")) {
      const t = new URL(req.url);
      // Service bindings select the Worker, so identity requests can retain the
      // browser's origin for same-origin validation, including local development.
      if (!u.pathname.startsWith("/api/identity/") && u.pathname !== "/api/chat") t.hostname = RELAY_HOST;
      t.pathname = u.pathname.slice(4);
      return env.RELAY.fetch(new Request(t, req));
    }
    // answer cards: lab.and.bot/d/<id> (the relay serves the page and its pictures)
    if (u.pathname.startsWith("/d/")) {
      const t = new URL(req.url);
      t.hostname = RELAY_HOST;
      return env.RELAY.fetch(new Request(t, req));
    }
    return env.ASSETS.fetch(req);
  }
});

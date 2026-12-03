import { observeWorker } from "../../relink-relay/live/observability.js";
// lab.and.bot: the standalone chat page (10-16), with /api/* and /d/* handed to the relink-relay worker
// (*.workers.dev is unreachable from mainland China, so the page never calls it directly).
const RELAY_HOST = "relink-relay.luckily-app.workers.dev";
export default observeWorker("andbot-lab", {
  async fetch(req, env) {
    const u = new URL(req.url);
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

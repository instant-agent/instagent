import { observeWorker } from "../../relink-relay/live/observability.js";
// The join (onboarding) site: the standalone chat page, with /join/* handed to the join worker and /api/* and /d/* to
// the relay worker, so the page never calls a Worker's own address directly.
const RELAY_HOST = "relay.invalid";
export default observeWorker("personal-agent-lab", {
  async fetch(req, env) {
    const u = new URL(req.url);
    // /join: create an agent (the join worker; its page and its /join/api)
    if (u.pathname === "/join" || u.pathname.startsWith("/join/")) return env.JOIN.fetch(req);
    if (u.pathname.startsWith("/api/")) {
      const t = new URL(req.url);
      // Service bindings select the Worker, so identity requests can retain the
      // browser's origin for same-origin validation, including local development.
      if (!u.pathname.startsWith("/api/identity/") && u.pathname !== "/api/chat") t.hostname = RELAY_HOST;
      t.pathname = u.pathname.slice(4);
      return env.RELAY.fetch(new Request(t, req));
    }
    // answer cards: /d/<id> (the relay serves the page and its pictures)
    if (u.pathname.startsWith("/d/")) {
      const t = new URL(req.url);
      t.hostname = RELAY_HOST;
      return env.RELAY.fetch(new Request(t, req));
    }
    return env.ASSETS.fetch(req);
  }
});

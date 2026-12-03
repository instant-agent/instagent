import { observeWorker } from "../../relink-relay/live/observability.js";
export default observeWorker("andbot-lab", {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === "/join" || u.pathname.startsWith("/join/")) return env.JOIN.fetch(req);
    if (u.pathname.startsWith("/api/")) {
      const t = new URL(req.url);
      t.pathname = u.pathname.slice(4);
      return env.RELAY.fetch(new Request(t, req));
    }
    if (u.pathname.startsWith("/d/")) {
      return env.RELAY.fetch(req);
    }
    return env.ASSETS.fetch(req);
  }
});

import { observeWorker } from "../relink-relay/live/observability.js";
// instagent.network (onepager.and.bot until 11-16, which now redirects here): static site, plus /api/*, /d/*, /md/* and /doc/* handed to the relink-relay worker.
// *.workers.dev is unreachable from mainland China, so the page never calls it directly.
export default observeWorker("relink-onepager", {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname.startsWith("/api/")) {
      const t = new URL(req.url);
      t.hostname = "relink-relay.luckily-app.workers.dev";
      t.pathname = u.pathname.slice(4);
      const r = new Request(t, req);
      // the page's chat (11-16, the user: "onepager.and.bot 的网页对话不能用了"): since 10-31 the relay's /chat only
      // takes signed-in visitors from lab/aie/relay, so this page got 403 on every message. The page has no sign-in;
      // it speaks to the relay as a bridge, which keys each visitor's web- id to its own contact (web-b…)
      r.headers.delete("x-bridge-key");
      // the page is the network's demo (11-17): its chat goes to the relay's /demo/chat, which lets a visitor look at
      // speakers, organisers and bots open to anyone without a bot of their own; production /chat is unchanged
      if (t.pathname === "/chat" && env.BRIDGE_KEY) {
        const d = new URL(t); d.pathname = "/demo/chat";
        const dr = new Request(d, r); dr.headers.set("x-bridge-key", env.BRIDGE_KEY);
        return env.RELAY.fetch(dr);
      }
      return env.RELAY.fetch(r);
    }
    // answer cards: instagent.network/d/<id> (the relay serves the page, its images and fonts);
    // a bot's Markdown pages: instagent.network/md/<id> and /md/<id>.md (/doc/ from before)
    if (u.pathname.startsWith("/d/") || u.pathname.startsWith("/md/") || u.pathname.startsWith("/doc/")) {
      const t = new URL(req.url);
      t.hostname = "relink-relay.luckily-app.workers.dev";
      return env.RELAY.fetch(new Request(t, req));
    }
    return env.ASSETS.fetch(req);
  }
});

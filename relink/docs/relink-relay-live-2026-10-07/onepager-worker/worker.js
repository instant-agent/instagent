// onepager.and.bot: static site, plus /api/*, /d/*, /md/* and /doc/* handed to the relink-relay worker.
// *.workers.dev is unreachable from mainland China, so the page never calls it directly.
export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname.startsWith("/api/")) {
      const t = new URL(req.url);
      t.hostname = "relink-relay.luckily-app.workers.dev";
      t.pathname = u.pathname.slice(4);
      return env.RELAY.fetch(new Request(t, req));
    }
    // answer cards: onepager.and.bot/d/<id> (the relay serves the page, its images and fonts);
    // a bot's Markdown pages: onepager.and.bot/md/<id> and /md/<id>.md (/doc/ from before)
    if (u.pathname.startsWith("/d/") || u.pathname.startsWith("/md/") || u.pathname.startsWith("/doc/")) {
      const t = new URL(req.url);
      t.hostname = "relink-relay.luckily-app.workers.dev";
      return env.RELAY.fetch(new Request(t, req));
    }
    return env.ASSETS.fetch(req);
  }
};

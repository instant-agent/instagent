// LOCAL ONLY, NEVER DEPLOY. The neu.rip site Worker (relink-onepager/neurips-site/worker.js) as it runs on a person's
// address, served from localhost:
// - every request is handed to the site as https://<LOCAL_HOST>/… (yusen.neu.rip), with the browser's own Origin
//   mapped the same way, which is what DNS and TLS do in production; nothing else in the request changes
// - POST /__local/seed writes the fictional fixture: the public context rows into this Worker's local PC database, the
//   rest through the local relay's /__local/seed
// - GET /__local/login makes a session that owns the fixture's bot and gives it to this browser (the relay's cookie,
//   __Host-andbot_session), then opens the page
// - /api/__local/* from a browser is refused, so the relay's local routes are reached only from here
import site from "../../relink-onepager/neurips-site/worker.js";
import { PC_PEOPLE, PC_SESSIONS } from "./fixture.mjs";

const RELAY_URL = "https://relink-relay-staging.luckily-app.workers.dev";

const PC_SCHEMA = [
  "DROP TABLE IF EXISTS paper_fts", "DROP TABLE IF EXISTS source", "DROP TABLE IF EXISTS paper", "DROP TABLE IF EXISTS person",
  "DROP TABLE IF EXISTS authorship", "DROP TABLE IF EXISTS session", "DROP TABLE IF EXISTS session_item", "DROP TABLE IF EXISTS person_draft",
  "CREATE TABLE source (id TEXT PRIMARY KEY, kind TEXT, url TEXT, fetched_at TEXT, note TEXT)",
  "CREATE TABLE paper (id TEXT PRIMARY KEY, title TEXT, decision TEXT, eventtype TEXT, venue TEXT, session TEXT, room TEXT, poster_position TEXT, start_utc TEXT, end_utc TEXT, start_raw TEXT, openreview_url TEXT, neurips_url TEXT, arxiv_id TEXT, dblp_key TEXT, s2_paper_id TEXT, src TEXT, topic_area TEXT, topic TEXT, code_url TEXT, abstract TEXT, abstract_src TEXT, abstract_url TEXT, fulltext_url TEXT)",
  "CREATE TABLE person (id TEXT PRIMARY KEY, name TEXT, institution TEXT, ror_id TEXT, venues TEXT, n_papers INTEGER, neurips_url TEXT, src TEXT)",
  "CREATE TABLE authorship (paper_id TEXT, person_id TEXT, pos INTEGER, of_n INTEGER, institution TEXT, PRIMARY KEY (paper_id, person_id))",
  "CREATE TABLE session (id TEXT PRIMARY KEY, venue TEXT, kind TEXT, title TEXT, start_utc TEXT, end_utc TEXT, when_raw TEXT, room TEXT, people TEXT, abstract TEXT, links TEXT, bios TEXT, url TEXT, src TEXT)",
  "CREATE TABLE session_item (session_id TEXT, pos INTEGER, time_raw TEXT, start_utc TEXT, name TEXT, type TEXT, people TEXT, abstract TEXT, link TEXT, url TEXT, src TEXT, PRIMARY KEY (session_id, pos))",
  "CREATE TABLE person_draft (person_id TEXT PRIMARY KEY, facets TEXT, built_at TEXT, src TEXT)",
  "CREATE VIRTUAL TABLE paper_fts USING fts5(paper_id UNINDEXED, title, abstract, topic, authors, tokenize='porter unicode61 remove_diacritics 2')",
];

async function seedPc(db) {
  for (const s of PC_SCHEMA) await db.prepare(s).run();
  const q = [db.prepare("INSERT INTO source (id, kind, fetched_at, note) VALUES ('sched', 'fixture', ?1, 'local fixture'), ('np26', 'fixture', ?1, 'local fixture')").bind(new Date().toISOString())];
  for (const p of PC_PEOPLE) {
    q.push(db.prepare("INSERT INTO person (id, name, institution, venues, n_papers, src) VALUES (?1, ?2, ?3, ?4, 1, 'fixture')").bind(p.id, p.name, p.inst, p.venue));
    q.push(db.prepare("INSERT INTO paper (id, title, eventtype, venue, session, start_utc, topic_area, topic, src) VALUES (?1, ?2, 'Poster', ?3, ?4, '2026-12-09T01:00:00.000Z', 'Applications', ?5, 'fixture')").bind(p.pid, p.title, p.venue, `${p.venue} Poster Session (fixture)`, p.topic));
    q.push(db.prepare("INSERT INTO authorship (paper_id, person_id, pos, of_n, institution) VALUES (?1, ?2, 1, 1, ?3)").bind(p.pid, p.id, p.inst));
    q.push(db.prepare("INSERT INTO paper_fts (paper_id, title, abstract, topic, authors) VALUES (?1, ?2, '', ?3, ?4)").bind(p.pid, p.title, p.topic, p.name));
  }
  for (const s of PC_SESSIONS) {
    q.push(db.prepare("INSERT INTO session (id, venue, kind, title, start_utc, end_utc, room, people, abstract, links, bios, src) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, '', 'A fictional session for the local fixture.', '[]', '[]', 'fixture')").bind(s.id, s.venue, s.kind, s.title, s.start, s.end, s.room));
  }
  await db.batch(q);
  return { people: PC_PEOPLE.length, sessions: PC_SESSIONS.length };
}

const relayCall = async (env, path) => {
  const r = await env.RELAY.fetch(new Request(RELAY_URL + path, { method: "POST" }));
  const body = await r.json().catch(() => ({ error: `status ${r.status}` }));
  return { status: r.status, body };
};

export default {
  async fetch(req, env, ctx) {
    const local = new URL(req.url), host = env.LOCAL_HOST || "yusen.neu.rip";
    if (local.pathname.startsWith("/api/__local/")) return new Response("not found", { status: 404 });
    if (local.pathname === "/__local/seed" && req.method === "POST") {
      const pc = await seedPc(env.PC);
      const relay = await relayCall(env, "/__local/seed");
      return Response.json({ pc, relay: relay.body }, { status: relay.status === 200 ? 200 : 502 });
    }
    if (local.pathname === "/__local/login" && req.method === "GET") {
      const r = await relayCall(env, "/__local/session");
      if (!r.body?.ok || !/^[a-f0-9]{64}$/.test(r.body.token || "")) return Response.json(r.body, { status: 502 });
      const h = new Headers({ location: "/", "cache-control": "no-store" });
      h.append("set-cookie", `__Host-andbot_session=${r.body.token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`);
      return new Response(null, { status: 302, headers: h });
    }
    // the request as it reaches the site on its own address
    const u = new URL(req.url);
    u.protocol = "https:"; u.hostname = host; u.port = "";
    const headers = new Headers(req.headers);
    if (headers.get("origin") === local.origin) headers.set("origin", u.origin);
    const init = { method: req.method, headers, redirect: "manual" };
    if (!["GET", "HEAD"].includes(req.method)) init.body = req.body;
    return site.fetch(new Request(u, init), env, ctx);
  },
};

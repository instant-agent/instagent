// LOCAL ONLY. Checks a seeded local stack through the site's port only, as a browser would: signs in at /__local/login,
// then GET /me, POST /api/identity/session, GET /api/conn, GET /api/conn/thread, POST /api/viewed with that cookie.
// Exits non-zero when any of them is not what the fixture wrote. Usage: node scripts/neurip-local/verify.mjs [base]
import assert from "node:assert/strict";
import { CONNECTIONS, OWNER, VIEWED } from "./fixture.mjs";

const base = process.argv[2] || `http://127.0.0.1:${process.env.PORT || 8797}`;
const login = await fetch(`${base}/__local/login`, { redirect: "manual" });
const cookie = (login.headers.get("set-cookie") || "").split(";")[0];
assert.match(cookie, /^__Host-andbot_session=[a-f0-9]{64}$/, "login sets the session cookie");
const H = { cookie, "x-andbot-request": "1", "content-type": "application/json" };
const post = (p) => fetch(base + p, { method: "POST", headers: { ...H, origin: base }, body: "{}" }).then((r) => r.json());
// a same-origin GET in a browser carries Sec-Fetch-Site and no Origin (the site adds the origin)
const get = (p) => fetch(base + p, { headers: { ...H, "sec-fetch-site": "same-origin" } }).then((r) => r.json());

const me = await get("/me");
assert.equal(me.person?.handle, OWNER);
const session = await post("/api/identity/session");
assert.equal(session.ok, true); assert.equal(session.principal?.handle, OWNER);
const conn = await get("/api/conn");
const items = (conn.items || []).map((x) => `${x.dir}:${x.state}:${x.person.handle}`).sort();
assert.equal(items.length, CONNECTIONS.length, "one item per seeded pair");
const mutual = CONNECTIONS.find((c) => c.accept), other = mutual.from === OWNER ? mutual.to : mutual.from;
const thread = await get(`/api/conn/thread?handle=${other}`);
assert.equal(thread.state, "open"); assert.equal(thread.items.length, 1 + mutual.lines.length, "the knock's note and each line");
const viewed = await post("/api/viewed");
assert.ok((viewed.viewed || []).length >= new Set(VIEWED.flatMap((r) => r.data.who || r.data.to || r.data.drawn || [])).size, "every viewed person comes back");

console.log(JSON.stringify({
  me: { handle: me.person.handle, near: me.near.length, events: me.events.length },
  session: { ok: session.ok, handle: session.principal.handle },
  conn: { badge: conn.badge, items },
  thread: { state: thread.state, lines: (thread.items || []).length },
  viewed: viewed.viewed.map((x) => `${x.handle}:${x.level}`),
}, null, 1));

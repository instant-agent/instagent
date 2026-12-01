// B15 (11-30, neurips-mobile-test-1130.md): a visitor without an invitation asked neu.rip "RLHF workshops on Dec 11" and
// got "Networking is by invitation". The user: the schedule and papers are open to them, networking stays by invitation.
// neu.rip sends such a message to the relay's /visitor/chat (the path is the mark); a relay without that route, or no
// session, leaves the invitation card as before. The relay's side: network/visitor.js (and a real turn in
// tests/identity/runtime.test.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import worker from "../../relink-onepager/neurips-site/worker.js";
import { VISITOR_TURN, visitorNow, visitorReach, visitorAllows, visitorAction, visitorLine } from "../../relink-relay/live/network/visitor.js";

const KEY = "test-key";
const token = (who) => `${who}.${createHmac("sha256", KEY).update(`nr-invite-v1:${who}`).digest().subarray(0, 12).toString("base64url")}`;
const PC = { prepare() { const st = { bind: () => st, first: async () => null, all: async () => ({ results: [] }) }; return st; } };

// neu.rip with the relay stood in: every forwarded request is kept, and the relay answers with `answer(path)`
function site(answer, extra = {}) {
  const seen = [];
  const relay = (where) => ({ fetch: async (r) => { const u = new URL(r.url); seen.push({ where, path: u.pathname, h: Object.fromEntries(r.headers) }); return answer(u.pathname); } });
  const env = { PC, INVITE_KEY: KEY, BRIDGE_KEY: "bk", TESTENV_CODE: "TESTCODE9", AGENT_VOUCH_KEY: "avk", RELAY: relay("prod"), STAGING: relay("staging"), ASSETS: { fetch: async () => new Response("") }, ...extra };
  const chat = (path, headers = {}, body = { text: "RLHF workshops on Dec 11", contact: "web-abc12345", node: "neurips-2026" }) =>
    worker.fetch(new Request(`https://www.neu.rip${path}`, { method: "POST", headers: { "content-type": "application/json", "x-invite-key": "forged", "x-agent-key": "forged", ...headers }, body: JSON.stringify(body) }), env, { waitUntil() {} });
  return { seen, chat };
}
const stream = () => new Response('{"type":"reply","reply":"Workshop on RLHF, Dec 11"}\n', { headers: { "content-type": "application/x-ndjson" } });

test("a visitor's question goes to the relay's /visitor/chat and its answer comes back as it streamed", async () => {
  for (const [extra, where] of [[{ NR_DEFAULT_ENV: "test" }, "staging"], [{}, "prod"]]) {
    const s = site((p) => p === "/visitor/chat" ? stream() : new Response("no", { status: 500 }), extra);
    const r = await s.chat("/api/chat", where === "prod" ? { "x-nr-web": "web-abc12345" } : {});
    assert.equal(r.status, 200);
    assert.match(await r.text(), /Workshop on RLHF/);
    const f = s.seen.at(-1);
    assert.equal(f.where, where); assert.equal(f.path, "/visitor/chat");
    // never vouched for, never anyone's session, whatever the browser sent
    assert.equal(f.h["x-invite-key"], undefined); assert.equal(f.h["x-invite-node"], undefined); assert.equal(f.h["x-agent-key"], undefined);
    if (where === "staging") assert.equal(f.h["x-testenv"], "TESTCODE9");
    else assert.equal(f.h["x-bridge-key"], "bk");
  }
});

test("a relay without /visitor/chat (an older one, a rollback) or no session: the invitation card, as before", async () => {
  // 401 is what main's relay answered /visitor/chat with before this route (checked on the real Worker, 11-30)
  for (const status of [401, 403, 404, 500]) {
    const s = site(() => Response.json({ error: "x" }, { status }), { NR_DEFAULT_ENV: "test" });
    const r = await s.chat("/api/chat");
    assert.equal(r.status, 403, String(status));
    assert.deepEqual(await r.json(), { error: "invite_required" });
  }
  // a message too long, or too many: their own answer, so the page shows the count or says try later
  for (const status of [413, 429]) {
    const s = site(() => Response.json({ error: "too_long", max: 500 }, { status }), { NR_DEFAULT_ENV: "test" });
    assert.equal((await s.chat("/api/chat")).status, status);
  }
});

test("invited chats, the first turn and the test switch are as before", async () => {
  const s = site(() => stream());
  await s.chat("/api/chat", { cookie: `nr_inv=${token("gAda")}` });
  assert.equal(s.seen.at(-1).path, "/chat"); assert.equal(s.seen.at(-1).h["x-invite-key"], "bk");
  await s.chat("/api/chat", { cookie: "nr_env=test" });
  assert.equal(s.seen.at(-1).path, "/chat"); assert.equal(s.seen.at(-1).where, "staging");
  const n = s.seen.length, intro = await s.chat("/api/intro", {}, { lang: "en" });
  assert.equal(intro.status, 403, "the first turn is an invited person's only");
  assert.equal(s.seen.length, n);
  // the site's door open (INVITE_ONLY off): everyone's chat is /chat, as before
  const open = site(() => stream(), { INVITE_ONLY: "off" });
  await open.chat("/api/chat");
  assert.equal(open.seen.at(-1).path, "/chat");
});

// the relay's side, network/visitor.js
const pool = [
  { handle: "archive-neurips-2026", kind: "archive", event: "neurips-2026" },
  { handle: "neurips-agenda", kind: "archive", presetAgent: "agenda", event: "neurips-2026" },
  { handle: "ann", name: "Ann" }, { handle: "speaker1", name: "Sam" },
];

test("a visitor's reach: the event's archive and preset agents, and no people search behind it", () => {
  const r = visitorReach({ pool, grants: { ann: { level: "all" }, "neurips-agenda": { level: "all" } }, findReach: { pool }, gated: true, demo: true, asker: { events: ["neurips-2026"] } });
  assert.deepEqual(r.pool.map((x) => x.handle), ["archive-neurips-2026", "neurips-agenda"]);
  assert.deepEqual(Object.keys(r.grants), ["neurips-agenda"]);
  assert.equal(r.findReach, undefined); assert.equal(r.gated, undefined); assert.equal(r.demo, undefined);
  assert.equal(r.visitor, true); assert.deepEqual(r.asker, { events: ["neurips-2026"] });
});

test("a visitor's turn may read the schedule and the papers; anything that reaches people or writes is not run", () => {
  for (const t of ["programme", "about_service", "transcript", "welcome"]) assert.equal(visitorAllows(t, {}, pool), true, t);
  assert.equal(visitorAllows("programme", { query: "RLHF", day: "2026-12-11" }, pool), true);
  assert.equal(visitorAllows("programme", { related: "people", id: "sydney:1" }, pool), false, "who of a session is in the network");
  assert.equal(visitorAllows("ask_person", { handle: "@neurips-agenda" }, pool), true);
  assert.equal(visitorAllows("ask_person", { handle: "agenda" }, pool, (h) => h === "agenda" ? "neurips-agenda" : h), true, "a typed name resolved");
  assert.equal(visitorAllows("ask_person", { handle: "ann" }, pool), false, "a person's bot");
  for (const t of ["find_people", "ask_people", "knock", "want", "tell", "tell_table", "setup_start", "setup_add", "set_handle", "my_page", "status", "role_find", "follow", "talk_comment", "speaker_note", "summon", "share_contact", "show_more", "show_waiting", "answer_network", "prep_link", "set_reach", "cal_add"])
    assert.equal(visitorAllows(t, { handle: "neurips-agenda" }, pool), false, t);
  assert.equal(visitorAction({ action: "reply", reply: "x" }, pool), true);
  assert.equal(visitorAction({ action: "agent", handle: "neurips-agenda" }, pool), true);
  for (const d of [{ action: "agent", handle: "ann" }, { action: "agents", handles: ["neurips-agenda"] }, { action: "find", query: "x" }, { action: "meet", handle: "ann" }]) assert.equal(visitorAction(d, pool), false, d.action);
  assert.match(visitorLine(true), /需要邀请/); assert.match(visitorLine(false), /by invitation/);
});

test("the mark holds for the turn it was given and nowhere else", async () => {
  assert.equal(visitorNow(), null);
  const inside = await VISITOR_TURN.run({ node: "neurips-2026" }, async () => { await Promise.resolve(); return visitorNow(); });
  assert.deepEqual(inside, { node: "neurips-2026" });
  assert.equal(visitorNow(), null);
});

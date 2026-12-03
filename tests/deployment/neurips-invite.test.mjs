// www.neu.rip by invitation (11-19): the signed link, the door, who the visit is, and the first turn written by the Worker
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import worker from "../../relink-onepager/neurips-site/worker.js";

const KEY = "test-key";
const token = (who) => `${who}.${createHmac("sha256", KEY).update(`nr-invite-v1:${who}`).digest().subarray(0, 12).toString("base64url")}`;
const person = { id: "7", name: "Ada Lovelace", institution: "Analytical Engines", venues: "Sydney", n_papers: 1 };
const paper = { id: "11", title: "Notes on the Analytical Engine for Time Series Anomaly Detection", eventtype: "Poster", venue: "Sydney", session: "Sydney Poster Session 1", poster_position: "#S1", start_utc: "2026-12-08T06:00Z", pos: 1, of_n: 2 };
// the library, as far as these routes read it
const PC = { prepare(sql) { let b = []; const st = {
  bind: (...a) => (b = a, st),
  first: async () => (/from person where id/.test(sql) ? (b[0] === "7" ? person : null)
    : /from person_draft/.test(sql) && b[0] === "att:0123456789ab" ? { facets: JSON.stringify({ who: { name: "Mary Somerville", institution: "Royal Society", city: "Sydney" }, interest: [{ en: "Celestial mechanics", zh: "天体力学", g: "globe", q: "On the connexion of the physical sciences", from: "Their CV · self-written", u: "" }, { en: "WiML mentoring", zh: "WiML 导师", g: "people", q: "WiML", from: "Their CV · self-written", u: "" }], taste: [{ en: "Painting", zh: "画画", g: "pen", q: "painting", from: "Their CV · self-written", u: "" }] }) } : null),
  all: async () => ({ results: /from paper_fts/.test(sql) ? [{ pid: "12", title: "Time Series Anomaly Detection at Scale", venue: "Sydney", id: "9", name: "Grace Hopper", institution: "Navy" }, { pid: "13", title: "Retrieval for Everything", venue: "Sydney", id: "10", name: "One Word" }]
    : /select distinct pe.id/.test(sql) ? [{ id: "8", name: "Charles Babbage", institution: "Cambridge" }]
    : /from authorship au join paper p/.test(sql) ? [paper] : [] }),
}; return st; } };
const seen = [];
const env = (extra = {}) => ({ PC, ASSETS: { fetch: async () => new Response("<html><head></head></html>") }, RELAY: { fetch: async (r) => { seen.push({ url: r.url, body: r.method === "POST" ? await r.text() : "", bridge: r.headers.get("x-bridge-key") }); return new Response("{}"); } }, ...extra });
const get = (path, e, cookie) => worker.fetch(new Request(`https://www.neu.rip${path}`, { headers: cookie ? { cookie } : {} }), e, { waitUntil() {} });
const post = (path, e, cookie, body = {}) => worker.fetch(new Request(`https://www.neu.rip${path}`, { method: "POST", headers: { "content-type": "application/json", ...cookie ? { cookie } : {} }, body: JSON.stringify(body) }), e, { waitUntil() {} });

test("the standalone homepage advertises its personal purpose and local address", async () => {
  const response = await worker.fetch(new Request("http://localhost:8884/"), env({ INTERCONTEXT_NETWORK: "off" }), { waitUntil() {} });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /property="og:title" content="Personal Agent"/);
  assert.match(html, /property="og:description" content="Chat with your personal agent and manage your materials\."/);
  assert.match(html, /property="og:url" content="http:\/\/localhost:8884\/"/);
});

test("without the key the site is as open as before", async () => {
  assert.deepEqual(await (await get("/me", env())).json(), { gate: false });
  assert.equal((await post("/api/chat", env(), "", { text: "hi" })).status, 200);
  assert.equal((await get(`/i/${token("p7")}`, env())).headers.get("set-cookie"), null);
});

test("with the key: a door, and only a signed link opens it", async () => {
  const e = env({ INVITE_KEY: KEY });
  assert.deepEqual(await (await get("/me", e)).json(), { gate: true });
  // without an invitation the chat is a visitor's (B15, 11-30): the relay's /visitor/chat, held to the schedule and papers
  assert.equal((await post("/api/chat", e, "", { text: "hi" })).status, 200);
  assert.equal(new URL(seen.at(-1).url).pathname, "/visitor/chat");
  const bad = await get("/i/p7.AAAAAAAAAAAAAAAA", e);
  assert.equal(bad.status, 302); assert.equal(bad.headers.get("location"), "/?invite=bad"); assert.equal(bad.headers.get("set-cookie"), null);
  const other = await get(`/i/p8.${token("p7").split(".")[1]}`, e);
  assert.equal(other.headers.get("set-cookie"), null, "a signature is for one person");
  const ok = await get(`/i/${token("p7")}`, e);
  assert.equal(ok.status, 200); assert.match(await ok.text(), /<html data-inv="1">/, "an invited visit is drawn as one from the first frame");
  assert.match(ok.headers.get("set-cookie"), /^nr_inv=p7\.[\w-]{16}; Path=\/; Max-Age=\d+; HttpOnly; Secure; SameSite=Lax$/);
  assert.equal((await post("/api/chat", e, `nr_inv=${token("p7")}`, { text: "hi" })).status, 200);
  assert.equal((await get("/me", env({ INVITE_KEY: KEY, INVITE_ONLY: "off" }))).status, 200);
  assert.deepEqual(await (await get("/me", env({ INVITE_KEY: KEY, INVITE_ONLY: "off" }))).json(), { gate: false });
});

// keep_vars keeps whatever the Worker already has for a variable the file leaves out, so the door is written out (11-30:
// the 11-21 removal of INVITE_ONLY = "off" left www.neu.rip open, /me {"gate":false})
test("the deployed config names INVITE_ONLY, and with its vars and the key the door is shut", async () => {
  const toml = readFileSync(new URL("../../relink-onepager/neurips-site/wrangler.toml", import.meta.url), "utf8");
  assert.match(toml, /^keep_vars = true$/m, "this test is about keep_vars; revisit it if that goes");
  const vars = Object.fromEntries([...(toml.split(/^\[vars\]$/m)[1] || "").split(/^\[/m)[0].matchAll(/^([A-Z_]+) = "([^"]*)"$/gm)].map((m) => [m[1], m[2]]));
  assert.ok("INVITE_ONLY" in vars, "INVITE_ONLY must be written in [vars], not left out");
  assert.notEqual(vars.INVITE_ONLY, "off");
  const e = env({ ...vars, INVITE_KEY: KEY });
  assert.deepEqual(await (await get("/me", e)).json(), { gate: true });
  await post("/api/chat", e, "", { text: "hi" });
  assert.equal(new URL(seen.at(-1).url).pathname, "/visitor/chat", "a visitor's chat, never /chat");
  assert.equal((await post("/api/chat", e, `nr_inv=${token("p7")}`, { text: "hi" })).status, 200);
  assert.equal(new URL(seen.at(-1).url).pathname, "/chat");
});

test("only a signed invitation in the test environment can scope a new Join draft", async () => {
  const forwarded = [], looked = [];
  const e = env({ INVITE_KEY: KEY, TESTENV_CODE: "fixture", STAGING: {}, INVITEE_CONTACTS: "on", ADOPT_KEY: "fixture-adopt",
    CONTACTS: { async candidatesFor(id) { looked.push(id); return { invitee: { id: "p22" } }; } },
    STAGING_JOIN: { async fetch(request) {
      forwarded.push({ invitee: request.headers.get("x-join-invitee"), trusted: request.headers.get("x-adopt-key") === "fixture-adopt", body: await request.json() });
      return Response.json({ ok: true });
    } },
  });
  const body = { node: "neurips-2026" };
  const create = (cookie) => worker.fetch(new Request("https://www.neu.rip/join/api/draft", { method: "POST", body: JSON.stringify(body),
    headers: { "content-type": "application/json", cookie, "x-join-invitee": "p99", "x-adopt-key": "forged" } }), e, { waitUntil() {} });
  const signed = `nr_inv=${token("p7")}`;
  assert.equal((await create(signed)).status, 200);
  assert.equal((await create("nr_env=test; nr_inv=p7.AAAAAAAAAAAAAAAA")).status, 200);
  assert.equal((await create("nr_env=test; " + signed)).status, 200);
  assert.deepEqual(looked, ["p7"]);
  assert.deepEqual(forwarded, [{ invitee: null, trusted: false, body }, { invitee: null, trusted: false, body }, { invitee: "p22", trusted: true, body }]);
});

test("an invited author: their papers, co-authors (no links of their own, 11-21), and only people whose title shares two words", async () => {
  const d = await (await get("/me", env({ INVITE_KEY: KEY }), `nr_inv=${token("p7")}`)).json();
  assert.equal(d.invited, true); assert.equal(d.person.name, "Ada Lovelace"); assert.equal(d.papers.length, 1);
  assert.equal(d.coauthors[0].name.length > 0, true); assert.equal(d.coauthors[0].link, undefined, "no co-author links until members may invite");
  assert.deepEqual(d.near.map((n) => n.name), ["Grace Hopper"]);
});

test("a named guest who is not in the library", async () => {
  const g = token("g" + Buffer.from("Ada 测试", "utf8").toString("base64url"));
  assert.deepEqual(await (await get("/me", env({ INVITE_KEY: KEY }), `nr_inv=${g}`)).json(), { gate: true, invited: true, guest: { name: "Ada 测试" } });
});

test("the first turn is written by the Worker from the invitation, never by the page", async () => {
  const e = env({ INVITE_KEY: KEY });
  assert.equal((await post("/api/intro", e, "", { text: "I am someone else" })).status, 403);
  seen.length = 0;
  await post("/api/intro", e, `nr_inv=${token("p7")}`, { contact: "web-abc123", text: "I am someone else", lang: "en" });
  const sent = JSON.parse(seen[0].body);
  assert.equal(new URL(seen[0].url).pathname, "/chat");
  assert.match(sent.text, /^I am Ada Lovelace \(Analytical Engines\)/); assert.ok(sent.text.includes("Notes on the Analytical Engine")); assert.ok(!sent.text.includes("someone else"));
  assert.ok(sent.text.length <= 500); assert.equal(sent.node, "neurips-2026"); assert.equal(sent.contact, "web-abc123");
  assert.equal(seen[0].bridge, null);
});

// a person invited by their own address (11-19): yusen.neu.rip and yusen.insta.gent are Chen Yusen's way in
// their own signed link is kept in the cookie, as /i/h<handle>.<sig> leaves it; bare() is a visit without it
const own = (host) => /^yusen\./.test(host) ? { cookie: `nr_inv=${token("hyusen")}` } : {};
const at = (host, path, e, init = {}) => worker.fetch(new Request(`https://${host}${path}`, { ...init, headers: { ...own(host), ...init.headers || {} } }), e, { waitUntil() {} });
const bare = (host, path, e, init = {}) => worker.fetch(new Request(`https://${host}${path}`, init), e, { waitUntil() {} });
test("a profile address opens as his only with his own link once there is a key; others see his public card (11-20)", async () => {
  const e = env({ INVITE_KEY: KEY, INVITE_ONLY: "off" });
  const vis = await (await bare("yusen.neu.rip", "/me", e)).json();
  assert.equal(vis.visitor, true); assert.equal(vis.invited, undefined); assert.equal(vis.person, undefined);
  assert.equal(vis.owner.name, "宇森 Yusen"); assert.ok(vis.ownerFacets.interest.length && vis.ownerFacets.tools.length);
  assert.equal(vis.ownerFacets.intent, undefined, "what he looks for is his only");
  assert.ok(!JSON.stringify(vis).includes("whoever invited"), "no quotes or sources");
  assert.equal((await bare("yusen.neu.rip", "/api/intro", e, { method: "POST", body: "{}" })).status, 403, "his first turn is his");
  assert.notEqual((await bare("yusen.neu.rip", "/api/chat", e, { method: "POST", body: "{}" })).status, 403, "others may write, as on www");
  assert.equal((await (await bare("yusen.neu.rip", "/me", e, { headers: { cookie: `nr_inv=${token("p7")}` } })).json()).visitor, true, "an author's link is not his");
  assert.equal((await (await bare("yusen.neu.rip", "/me", e, { headers: { cookie: `nr_inv=${token("hother")}` } })).json()).visitor, true, "nor someone else's");
  const link = await bare("yusen.neu.rip", `/i/${token("hyusen")}`, e);
  assert.equal(link.status, 200); assert.match(link.headers.get("set-cookie"), /^nr_inv=hyusen\./);
  assert.equal((await bare("www.neu.rip", `/i/${token("hyusen")}`, e)).status, 302, "his link opens his address only");
  assert.deepEqual(await (await get("/me", e, `nr_inv=${token("hyusen")}`)).json(), { gate: false });
  // no key: as open as before
  assert.equal((await bare("yusen.neu.rip", "/me", env())).status, 200);
  assert.equal((await (await bare("yusen.neu.rip", "/me", env())).json()).profile, true);
});
test("a profile address is the invitation, on both domains, and nowhere else", async () => {
  const e = env({ INVITE_KEY: KEY });
  for (const host of ["yusen.neu.rip", "yusen.insta.gent"]) {
    const me = await (await at(host, "/me", e)).json();
    assert.equal(me.invited, true); assert.equal(me.profile, true);
    assert.equal(me.person.id, "h:yusen"); assert.equal(me.person.name, "宇森 Yusen");
    assert.ok(me.facets.intent.length && me.facets.interest.length);
    assert.equal((await at(host, "/api/chat", e, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status, 200);
    assert.ok((await (await at(host, "/", e)).text()).includes(`og:title" content="${host}"`), "the title is the domain they are on");
  }
  // an unknown handle, and www, are not invitations
  // a handle the relay does not have goes to www (11-29, walk 1.3: any handle the relay has is its own address)
  assert.equal((await at("nobody.neu.rip", "/me", e)).headers.get("location"), "https://www.neu.rip/me");
  assert.deepEqual(await (await at("www.neu.rip", "/me", e)).json(), { gate: true });
  await at("nobody.insta.gent", "/api/chat", e, { method: "POST", body: "{}" });
  assert.equal(new URL(seen.at(-1).url).pathname, "/visitor/chat", "not an invitation: a visitor's chat");
});

test("a profile's first turn says who they are and what they look for, from their profile", async () => {
  seen.length = 0;
  const e = env({ INVITE_KEY: KEY });
  await at("yusen.neu.rip", "/api/intro", e, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang: "en", drop: ["intent:4"] }) });
  const sent = JSON.parse(seen.at(-1).body).text;
  assert.match(sent, /宇森 Yusen/); assert.match(sent, /Context research/); assert.match(sent, /Top graduates/); assert.doesNotMatch(sent, /Esports/, "an item taken away is not sent");
  assert.ok(sent.length <= 480);
  assert.doesNotMatch(sent, /own organisation/, "nothing about the company unless asked");
});

test("Hide from my institution tells the relay to keep them apart from their own organisation", async () => {
  seen.length = 0;
  const e = env({ INVITE_KEY: KEY });
  await at("yusen.neu.rip", "/api/intro", e, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang: "en", hide_org: true }) });
  assert.match(JSON.parse(seen.at(-1).body).text, /Never introduce me to anyone from my own organisation/);
  await at("yusen.neu.rip", "/api/intro", e, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang: "en", hide_org: "yes" }) });
  assert.doesNotMatch(JSON.parse(seen.at(-1).body).text, /own organisation/, "only a real true turns it on");
});

test("every quote on a profile names where it was said", async () => {
  const { PROFILES } = await import("../../relink-onepager/neurips-site/profiles.js");
  for (const [h, p] of Object.entries(PROFILES)) for (const k of ["interest", "taste"]) for (const t of p.facets[k] || []) {
    assert.ok(t.q && t.from, `${h} ${k}: ${t.en}`);
    // their own words carry where they were said; what the inviter said of them says so
    if (!/whoever invited you/.test(t.from)) assert.match(t.u, /^https:\/\//, `${h} ${k}: ${t.en} needs its source`);
  }
});

test("the relay takes a person's own address as the NeurIPS page, and nothing else under other domains", async () => {
  const { validIdentityWrite } = await import("../../relink-relay/live/identity-web.js");
  const req = (origin) => new Request("https://relink-relay.luckily-app.workers.dev/identity/session", { method: "POST", headers: { "x-andbot-request": "1", origin } });
  for (const o of ["https://www.neu.rip", "https://yusen.neu.rip", "https://yusen.insta.gent"]) assert.equal(validIdentityWrite(req(o)), true, o);
  for (const o of ["https://evil.example", "https://yusen.neu.rip.evil.example", "http://yusen.neu.rip", "https://a.b.neu.rip"]) assert.equal(validIdentityWrite(req(o)), false, o);
});

test("/t/<code> switches a browser to the relay's test environment, with the code added by the worker (11-20)", async () => {
  const hit = [];
  const STAGING = { fetch: async (r) => { hit.push({ url: r.url, te: r.headers.get("x-testenv") }); return new Response("{}"); } };
  const e = env({ STAGING, TESTENV_CODE: "TESTCODE9" });
  assert.equal((await get("/t/WRONG", e)).status, 404);
  assert.equal((await get("/t/TESTCODE9", env())).status, 404, "nothing without the binding and the code");
  const on = await get("/t/testcode9", e);
  assert.equal(on.status, 302); assert.match(on.headers.get("set-cookie"), /^nr_env=test;/);
  const before = seen.length;
  assert.equal((await post("/api/chat", e, "nr_env=test", { text: "hi" })).status, 200);
  assert.equal(hit.length, 1); assert.equal(hit[0].te, "TESTCODE9"); assert.equal(seen.length, before, "production not reached");
  await post("/api/chat", e, "", { text: "hi" });
  assert.equal(hit.length, 1, "without the cookie it is production");
  assert.match((await get("/t/off", e)).headers.get("set-cookie"), /^nr_env=;/);
});

test("an attendee's link (a<id>) opens their card from their CV draft; no papers, and the first turn says attendee (11-21)", async () => {
  const e = env({ INVITE_KEY: KEY });
  const c = `nr_inv=${token("a0123456789ab")}`;
  const me = await (await get("/me", e, c)).json();
  assert.equal(me.invited, true); assert.equal(me.person.name, "Mary Somerville"); assert.equal(me.person.id, "att:0123456789ab");
  assert.deepEqual(me.papers, []); assert.equal(me.facets.taste[0].en, "Painting"); assert.equal(me.facets.who, undefined, "who stays in the row");
  assert.equal((await (await get("/me", e, `nr_inv=${token("affffffffffff")}`)).json()).person, undefined, "no row, no card");
  // events (11-21, checked live): one event once, not once per city; nothing that shares nothing with them
  const parties = me.events.filter((x) => x.kind === "After Party");
  assert.equal(parties.filter((x) => /wiml/i.test(x.title)).length, 1, "the WiML workshop once, not per city");
  assert.ok(parties.every((x) => /wiml|celestial|mechanics|mentoring/i.test(x.title)), "no filler: " + parties.map((x) => x.title).join(" | "));
  // the city they registered for comes first; another city's events only after it, two at most (11-21)
  assert.equal(me.person.venues, "Sydney");
  const far = me.events.map((x) => !!x.far); assert.ok(far.filter(Boolean).length <= 2); assert.deepEqual(far, [...far].sort((a, b) => a - b), "their city first");
  assert.ok(me.events.filter((x) => x.far).every((x) => x.venue !== "Sydney"));
  // people in batches by what they care about: each carries the item that brings them
  assert.ok(me.near.length >= 1 && me.near.every((n) => n.cl && n.tags[0].en === n.cl && n.link.en.startsWith("Also on ")));
  assert.equal(new Set(me.near.map((n) => n.id)).size, me.near.length, "each person once");
  seen.length = 0;
  await post("/api/intro", e, c, { lang: "en" });
  assert.match(seen.at(-1).body, /a NeurIPS 2026 attendee here by invitation/);
  assert.doesNotMatch(seen.at(-1).body, /when and where I present/);
});

test("by invitation (11-21): the relay hears an invitation only from this site, the test environment passes the door, nobody else", async () => {
  const got = [];
  const paths = [];
  const RELAY = { fetch: async (r) => { paths.push(new URL(r.url).pathname); got.push({ key: r.headers.get("x-invite-key"), node: r.headers.get("x-invite-node") }); return new Response("{}"); } };
  const STAGING = { fetch: async (r) => { got.push({ staging: true, key: r.headers.get("x-invite-key") }); return new Response("{}"); } };
  const e = env({ INVITE_KEY: KEY, BRIDGE_KEY: "bk", RELAY, STAGING, TESTENV_CODE: "TESTCODE9" });
  const forged = { "x-invite-key": "forged", "x-invite-node": "neurips-2026" };
  const chat = (cookie) => worker.fetch(new Request("https://www.neu.rip/api/chat", { method: "POST", headers: { "content-type": "application/json", ...forged, ...cookie ? { cookie } : {} }, body: "{}" }), e, { waitUntil() {} });
  // www is by invitation: without one, a visitor's chat (B15), and what the browser sent of the vouch is gone
  await chat("");
  assert.deepEqual(got.at(-1), { key: null, node: null }); assert.equal(paths.at(-1), "/visitor/chat");
  await chat(`nr_inv=${token("p7")}`);
  assert.deepEqual(got.at(-1), { key: "bk", node: "neurips-2026" }, "a verified invitation is vouched for");
  assert.equal((await chat("nr_env=test")).status, 200, "the test environment passes the door");
  assert.deepEqual(got.at(-1), { staging: true, key: null }, "and never carries the vouch, nor what the browser sent");
  assert.equal((await (await get("/me", e, "nr_env=test")).json()).gate, false);
  assert.equal((await (await get("/me", e)).json()).gate, true);
  // a guest's bridge chat: what the browser sent of the vouch is gone
  const e2 = env({ INVITE_KEY: KEY, INVITE_ONLY: "off", BRIDGE_KEY: "bk", RELAY });
  await worker.fetch(new Request("https://www.neu.rip/api/chat", { method: "POST", headers: { "content-type": "application/json", ...forged }, body: "{}" }), e2, { waitUntil() {} });
  assert.deepEqual(got.at(-1), { key: null, node: null });
  // a bridged chat in the test environment still goes to the test environment, never to production
  const n0 = got.length;
  await worker.fetch(new Request("https://www.neu.rip/api/chat", { method: "POST", headers: { "content-type": "application/json", "x-nr-web": "web-abc12345", cookie: "nr_env=test" }, body: "{}" }), e, { waitUntil() {} });
  assert.equal(got.length, n0 + 1); assert.equal(got.at(-1).staging, true);
  // and an invited bridged chat in production carries the vouch
  await worker.fetch(new Request("https://www.neu.rip/api/chat", { method: "POST", headers: { "content-type": "application/json", "x-nr-web": "web-abc12345", cookie: `nr_inv=${token("p7")}` }, body: "{}" }), e, { waitUntil() {} });
  assert.deepEqual(got.at(-1), { key: "bk", node: "neurips-2026" });
});

test("/t/<code>/<token>: the test environment and the person in one address (11-22)", async () => {
  const STAGING = { fetch: async () => new Response("{}") };
  const e = env({ INVITE_KEY: KEY, STAGING, TESTENV_CODE: "TESTCODE9" });
  const one = (host, path) => worker.fetch(new Request(`https://${host}${path}`), e, { waitUntil() {} });
  const r = await one("yusen.neu.rip", `/t/testcode9/${token("hyusen")}`);
  assert.equal(r.status, 302); assert.equal(r.headers.get("location"), "/");
  const c = r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get("set-cookie")];
  assert.ok(c.some((x) => /^nr_env=test;/.test(x)) && c.some((x) => x.startsWith(`nr_inv=${token("hyusen")};`)), c.join(" | "));
  assert.equal((await one("yusen.neu.rip", `/t/WRONG/${token("hyusen")}`)).status, 404);
  assert.equal((await one("yusen.neu.rip", `/t/testcode9/${token("hother")}`)).headers.get("location"), "/?invite=bad", "a person's link opens only their own address");
  assert.equal((await one("www.neu.rip", `/t/testcode9/${token("p7")}`)).headers.get("location"), "/");
});

test("the test relay by default behind NR_DEFAULT_ENV, the door kept; /t/<code>/reset/<token> starts an account fresh (11-22)", async () => {
  const hit = { staging: 0, prod: 0 };
  const STAGING = { fetch: async () => { hit.staging++; return new Response("{}"); } }, RELAY = { fetch: async () => { hit.prod++; return new Response("{}"); } };
  const e = env({ INVITE_KEY: KEY, STAGING, RELAY, TESTENV_CODE: "TESTCODE9", NR_DEFAULT_ENV: "test" });
  const chat = (cookie) => worker.fetch(new Request("https://www.neu.rip/api/chat", { method: "POST", headers: { "content-type": "application/json", ...cookie ? { cookie } : {} }, body: "{}" }), e, { waitUntil() {} });
  await chat("");
  assert.deepEqual(hit, { staging: 1, prod: 0 }, "a visitor's chat goes to the test relay too (B15)");
  await chat(`nr_inv=${token("p7")}`);
  assert.deepEqual(hit, { staging: 2, prod: 0 }, "an invited chat goes to the test relay with no switch");
  const off = env({ INVITE_KEY: KEY, STAGING, RELAY, TESTENV_CODE: "TESTCODE9" });
  await worker.fetch(new Request("https://www.neu.rip/api/chat", { method: "POST", headers: { "content-type": "application/json", cookie: `nr_inv=${token("p7")}` }, body: "{}" }), off, { waitUntil() {} });
  assert.equal(hit.prod, 1, "without the var it is production, as before");
  const one = (host, path) => worker.fetch(new Request(`https://${host}${path}`), e, { waitUntil() {} });
  const r = await one("yusen.neu.rip", `/t/testcode9/reset/${token("hyusen")}`);
  assert.equal(r.status, 200); assert.match(await r.text(), /localStorage[\s\S]*location\.replace\("\/"\)/);
  const c = r.headers.getSetCookie();
  assert.ok(c.some((x) => /^__Host-andbot_session=;.*Max-Age=0/.test(x)) && c.some((x) => /^nr_env=test;/.test(x)) && c.some((x) => x.startsWith(`nr_inv=${token("hyusen")};`)), c.join(" | "));
  assert.equal((await one("yusen.neu.rip", `/t/WRONG/reset/${token("hyusen")}`)).status, 404, "never without the test code");
  assert.equal((await one("yusen.neu.rip", `/t/testcode9/reset/${token("hother")}`)).headers.get("location"), "/?invite=bad");
});

test("/t/<token>: the short form opens the test environment; a token this browser doesn't hold starts fresh, the same one just opens (11-22)", async () => {
  const STAGING = { fetch: async () => new Response("{}") };
  const e = env({ INVITE_KEY: KEY, STAGING, TESTENV_CODE: "TESTCODE9" });
  const one = (host, path, cookie) => worker.fetch(new Request(`https://${host}${path}`, { headers: cookie ? { cookie } : {} }), e, { waitUntil() {} });
  const tok = token("hyusen");
  const r = await one("yusen.neu.rip", `/t/${tok}`);
  assert.equal(r.status, 200); assert.match(await r.text(), /localStorage[\s\S]*location\.replace\("\/"\)/, "first time: a fresh start");
  const c = r.headers.getSetCookie();
  assert.ok(c.some((x) => /^__Host-andbot_session=;.*Max-Age=0/.test(x)) && c.some((x) => /^nr_env=test;/.test(x)) && c.some((x) => x.startsWith(`nr_inv=${tok};`)), c.join(" | "));
  assert.equal((await one("yusen.neu.rip", `/t/${tok}`, `nr_inv=${tok}`)).status, 200, "a browser from before this generation starts fresh once");
  const same = await one("yusen.neu.rip", `/t/${tok}`, `nr_inv=${tok}; nr_tg=2`);
  assert.equal(same.status, 302); assert.equal(same.headers.get("location"), "/"); assert.ok(!same.headers.getSetCookie().some((x) => /andbot_session/.test(x)), "the same token keeps the session");
  // a send mark makes a new token for the same person: it starts fresh
  const tok2 = token("hyusen.k3x9");
  const nw = await one("yusen.neu.rip", `/t/${tok2}`, `nr_inv=${tok}; nr_tg=2`);
  assert.equal(nw.status, 200); assert.ok(nw.headers.getSetCookie().some((x) => x.startsWith(`nr_inv=${tok2};`)));
  const inv = await (await worker.fetch(new Request("https://yusen.neu.rip/me", { headers: { cookie: `nr_inv=${tok2}` } }), e, { waitUntil() {} })).json();
  assert.ok(inv.invited !== false, "the marked token is an invitation");
  assert.equal((await one("yusen.neu.rip", `/t/${token("hother")}`)).headers.get("location"), "/?invite=bad", "one person's token opens only their address");
  assert.equal((await one("yusen.neu.rip", "/t/hyusen.AAAAAAAAAAAAAAAA")).headers.get("location"), "/?invite=bad");
  assert.equal((await worker.fetch(new Request(`https://yusen.neu.rip/t/${tok}`), env({ INVITE_KEY: KEY }), { waitUntil() {} })).status, 404, "nothing without the test relay");
  assert.equal((await one("yusen.neu.rip", `/t/testcode9/reset/${tok}`)).status, 200, "the long forms still work");
});

test("/peer: someone's card for an invited visitor only, without what they look for or their quotes (11-22)", async () => {
  const e = env({ INVITE_KEY: KEY });
  assert.equal((await get("/peer?id=att:0123456789ab", e)).status, 403, "not for the uninvited");
  const d = await (await get("/peer?id=att:0123456789ab", e, `nr_inv=${token("p7")}`)).json();
  assert.equal(d.facets.interest[0].en, "Celestial mechanics");
  assert.equal(d.facets.intent, undefined); assert.equal(d.facets.taste, undefined);
  assert.ok(!JSON.stringify(d).includes("connexion") && !JSON.stringify(d).includes("self-written"), "no quotes, no sources");
  assert.equal((await get("/peer?id=../x", e, `nr_inv=${token("p7")}`)).status, 400);
});

test("/context: aie's review page for the person's own bot; the old page when there is none (11-22)", async () => {
  const calls = [];
  const join = { fetch: async (r) => {
    if (new URL(r.url).pathname === "/join/api/adopt") { calls.push({ key: r.headers.get("x-adopt-key"), body: await r.json() }); return Response.json({ draft: "0123456789abcdef", token: "0123456789abcdef0123456789abcdef", until: Date.now() + 1e9 }); }
    if (new URL(r.url).pathname === "/join/review") return new Response("<html><head></head><body></body></html>", { headers: { "content-type": "text/html" } });
    return Response.json({ path: new URL(r.url).pathname, method: r.method });
  } };
  // by default /context is neu.rip's own page again (11-23); aie's review page only behind NR_SETTINGS = "aie"
  const off = await worker.fetch(new Request("https://yusen.neu.rip/context?in=1", { headers: { cookie: `nr_inv=${token("hyusen")}` } }), env({ INVITE_KEY: KEY, STAGING_JOIN: join, ADOPT_KEY: "ak" }), { waitUntil() {} });
  assert.equal(off.status, 200); assert.equal(calls.length, 0, "no review link by default");
  const e = env({ INVITE_KEY: KEY, STAGING_JOIN: join, ADOPT_KEY: "ak", NR_SETTINGS: "aie" });
  const own = await worker.fetch(new Request("https://yusen.neu.rip/context?in=1", { headers: { cookie: `nr_inv=${token("hyusen")}` } }), e, { waitUntil() {} });
  assert.equal(own.status, 302);
  assert.equal(own.headers.get("location"), "/join/review?in=1#0123456789abcdef.0123456789abcdef0123456789abcdef");
  assert.equal(calls[0].key, "ak"); assert.equal(calls[0].body.handle, "yusen"); assert.equal(calls[0].body.node, "neurips-2026");
  assert.ok(calls[0].body.aims.some((a) => a.k === "intent") && calls[0].body.aims.every((a) => ["intent", "interest", "taste"].includes(a.k)), "the list starts from their card");
  const none = await get("/context", e);
  assert.equal(none.status, 200, "not invited: the page it had"); assert.equal(calls.length, 1);
  const nokey = await worker.fetch(new Request("https://yusen.neu.rip/context", { headers: { cookie: `nr_inv=${token("hyusen")}` } }), env({ INVITE_KEY: KEY, STAGING_JOIN: join }), { waitUntil() {} });
  assert.equal(nokey.status, 200, "no key: the page it had");
  // the review page and its API come through as aie serves them; inside the sheet a close goes back to the chat
  const page = await (await get("/join/review?in=1", e)).text();
  assert.match(page, /nr-x/); assert.match(page, /nr:'close'/);
  assert.deepEqual(await (await post("/join/api/draft/0123456789abcdef/say", e, "", { text: "x" })).json(), { path: "/join/api/draft/0123456789abcdef/say", method: "POST" });
});

test("invite mail clicks (11-23): a valid /t/ link opened is recorded by sha256(token)[:16], scanners apart, read with OPS_KEY only", async () => {
  const runs = [];
  const OPENS = { prepare(sql) { const st = { bind: (...a) => (st.a = a, st), run: async () => { runs.push({ sql, a: st.a }); return {}; }, all: async () => ({ results: [{ tok: "x", opens: 1 }] }) }; return st; } };
  const waits = [];
  const ctx = { waitUntil(p) { waits.push(p); } };
  const e = env({ INVITE_KEY: KEY, STAGING: { fetch: async () => new Response("{}") }, TESTENV_CODE: "TESTCODE9", OPENS, OPS_KEY: "ops-secret" });
  const tok = token("hyusen");
  const hit = (headers, method = "GET") => worker.fetch(new Request(`https://yusen.neu.rip/t/${tok}`, { method, headers }), e, ctx);
  await hit({ "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1", "accept-language": "zh-CN" });
  await hit({ "user-agent": "Mozilla/5.0 (compatible; Proofpoint URL Defense)", "accept-language": "en" });
  await hit({ "user-agent": "Mozilla/5.0 Chrome/130", "accept-language": "en" }, "HEAD");
  await hit({ "user-agent": "Mozilla/5.0 (Macintosh) Chrome/130 Safari/537.36" });
  await Promise.all(waits);
  const { createHash } = await import("node:crypto");
  const tk = createHash("sha256").update(tok).digest("hex").slice(0, 16);
  assert.equal(runs.length, 4);
  assert.ok(runs.every((r) => r.a[0] === tk && r.a[1] === "yusen" && !JSON.stringify(r.a).includes(tok)), "the hash and handle, never the token");
  assert.deepEqual(runs.map((r) => /opens = opens \+ 1/.test(r.sql) ? r.a[3] : "scan"), ["mobile", "scan", "scan", "scan"], "Proofpoint, HEAD and a request without a language are scans");
  // a bad token records nothing
  await worker.fetch(new Request("https://yusen.neu.rip/t/hyusen.AAAAAAAAAAAAAAAA", { headers: { "user-agent": "Mozilla/5.0", "accept-language": "en" } }), e, ctx);
  await Promise.all(waits); assert.equal(runs.length, 4);
  // the read endpoint: the ops key in a header only
  assert.equal((await worker.fetch(new Request("https://www.neu.rip/admin/invite-opens"), e, ctx)).status, 404);
  assert.equal((await worker.fetch(new Request("https://www.neu.rip/admin/invite-opens?k=ops-secret"), e, ctx)).status, 404);
  assert.equal((await worker.fetch(new Request("https://www.neu.rip/admin/invite-opens", { headers: { "x-ops-key": "ops-secret!" } }), e, ctx)).status, 404);
  const ok = await worker.fetch(new Request("https://www.neu.rip/admin/invite-opens?since=2026-11-01", { headers: { "x-ops-key": "ops-secret" } }), e, ctx);
  assert.equal(ok.status, 200); assert.deepEqual((await ok.json()).rows, [{ tok: "x", opens: 1, first_act: null }]);
  assert.equal((await worker.fetch(new Request("https://www.neu.rip/admin/invite-opens", { headers: { "x-ops-key": "x" } }), env({ OPENS }), ctx)).status, 404, "no key set: nothing");
});

// 11-29, task 1.4: the user's own guest invitation, opened in a browser that had been another account, showed that
// account's Mutuals, requests about its work and its simulation clock before a word was said
test("an invitation the browser does not hold starts a new visit, whichever form the link has", async () => {
  const STAGING = { fetch: async () => new Response("{}") };
  const e = env({ INVITE_KEY: KEY, STAGING, TESTENV_CODE: "TESTCODE9" });
  const cookies = (r) => r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get("set-cookie")];
  const clears = (r) => cookies(r).some((x) => /^__Host-andbot_session=; .*Max-Age=0/.test(x));
  const A = token("p7"), B = token("gAda_Lovelace");
  // /t/<code>/<token>: the browser holds another invitation, or none but a session of its own (joined by a code)
  for (const ck of [`nr_inv=${A}; __Host-andbot_session=abc`, "__Host-andbot_session=abc"]) {
    const r = await get(`/t/testcode9/${B}?m=sim`, e, ck);
    assert.equal(r.status, 200); assert.ok(clears(r), ck);
    assert.ok(cookies(r).some((x) => x.startsWith(`nr_inv=${B};`)) && cookies(r).some((x) => /^nr_env=test;/.test(x)));
    const page = await r.text();
    assert.match(page, /localStorage\.removeItem/); assert.match(page, /location\.replace\("\/\?m=sim"\)/);
  }
  // the same invitation again, or a first visit with nothing held: as before, no second trip
  const same = await get(`/t/testcode9/${B}`, e, `nr_inv=${B}; __Host-andbot_session=abc`);
  assert.equal(same.status, 302); assert.ok(!clears(same));
  assert.equal((await get(`/t/testcode9/${B}`, e)).status, 302);
  // /i/<token>, the invitation people are mailed: the same, and it comes back to the same link, which then opens
  const i1 = await get(`/i/${B}`, e, `nr_inv=${A}; __Host-andbot_session=abc`);
  assert.equal(i1.status, 200); assert.ok(clears(i1));
  assert.ok(cookies(i1).some((x) => x.startsWith(`nr_inv=${B};`)) && !cookies(i1).some((x) => /^nr_env=/.test(x)), "never switches the environment");
  assert.match(await i1.text(), new RegExp(`location\\.replace\\("/i/${B.replace(/\./g, "\\.")}"\\)`));
  const i2 = await get(`/i/${B}`, e, `nr_inv=${B}`);
  assert.equal(i2.status, 200); assert.match(await i2.text(), /<html data-inv="1">/); assert.ok(!clears(i2));
  const first = await get(`/i/${B}`, e);
  assert.match(await first.text(), /<html data-inv="1">/, "a first visit gets the page at once");
  // a bad link never clears anything
  const bad = await get("/i/p7.AAAAAAAAAAAAAAAA", e, `nr_inv=${A}; __Host-andbot_session=abc`);
  assert.equal(bad.status, 302); assert.equal(bad.headers.get("set-cookie"), null);
});

test("a production invitation (/i/<token>, 11-30) opened is recorded like a /t/ one: the hash and handle, once; a bad one nothing", async () => {
  const runs = [], waits = [];
  const OPENS = { prepare(sql) { const st = { bind: (...a) => (st.a = a, st), run: async () => { runs.push({ sql, a: st.a }); return {}; } }; return st; } };
  const ctx = { waitUntil(p) { waits.push(p); } };
  const e = env({ INVITE_KEY: KEY, OPENS });
  const tok = token("hyusen");
  await worker.fetch(new Request(`https://yusen.neu.rip/i/${tok}`, { headers: { "user-agent": "Mozilla/5.0 (Macintosh) Chrome/130", "accept-language": "en" } }), e, ctx);
  await Promise.all(waits);
  const { createHash } = await import("node:crypto");
  assert.equal(runs.length, 1);
  assert.equal(runs[0].a[0], createHash("sha256").update(tok).digest("hex").slice(0, 16));
  assert.equal(runs[0].a[1], "yusen"); assert.ok(!JSON.stringify(runs[0].a).includes(tok));
  await worker.fetch(new Request("https://yusen.neu.rip/i/hyusen.AAAAAAAAAAAAAAAA", { headers: { "user-agent": "Mozilla/5.0", "accept-language": "en" } }), e, ctx);
  await Promise.all(waits); assert.equal(runs.length, 1);
});

test("the owner on their own address gets the agent page; visitors keep their own page (12-01)", async () => {
  const asked = [];
  const e = env({ INVITE_KEY: KEY, SCENE_PAGES: "on", ASSETS: { fetch: async (r) => { asked.push(new URL(r.url).pathname); return new Response("<html><head></head><body>app</body></html>", { headers: { "content-type": "text/html" } }); } } });
  const realFetch = globalThis.fetch; const own = [];
  globalThis.fetch = async (r) => { own.push(String(r.url || r)); return new Response("i.and.bot", { headers: { "content-type": "text/html" } }); };
  try {
    const visitor = await worker.fetch(new Request("https://peng.insta.gent/"), e, { waitUntil() {} });
    assert.equal(await visitor.text(), "i.and.bot");
    const owner = await worker.fetch(new Request("https://peng.insta.gent/", { headers: { cookie: `nr_inv=${token("hpeng")}` } }), e, { waitUntil() {} });
    const t = await owner.text();
    assert.match(t, /data-inv="1"/, "the agent page, as theirs"); assert.ok(!asked.some((x) => /scenes/.test(x)), "not the scene page");
    assert.notEqual(t, "i.and.bot");
    const someone = await worker.fetch(new Request("https://peng.insta.gent/", { headers: { cookie: `nr_inv=${token("hyusen")}` } }), e, { waitUntil() {} });
    assert.equal(await someone.text(), "i.and.bot", "another person's invitation is a visitor here");
    const link = await worker.fetch(new Request(`https://peng.insta.gent/i/${token("hpeng")}`), e, { waitUntil() {} });
    assert.notEqual(await link.text(), "i.and.bot", "their own link is the site's");
  } finally { globalThis.fetch = realFetch; }
});

// 12-01: a production invitation opened in a browser still switched to the test relay (nr_env=test) went by the test
// relay's records to another address, then to www, and ended at /?invite=bad. /i/ is production: the switch is not read
// for it, and the page it opens takes the switch off
test("a production invitation ignores and ends the test switch", async () => {
  const asked = [];
  const relay = (name, has) => ({ fetch: async (r) => {
    const p = new URL(r.url).pathname; asked.push(`${name}${p}`);
    if (has && p === "/a/adatest/profile") return Response.json({ name: "Ada Test" });
    return new Response("not found", { status: 404 });
  } });
  const e = env({ INVITE_KEY: KEY, TESTENV_CODE: "CODE", RELAY: relay("prod", true), STAGING: relay("test", false) });
  const open = (cookie) => worker.fetch(new Request(`https://adatest.neu.rip/i/${token("hadatest")}`, { headers: { cookie } }), e, { waitUntil() {} });
  const r = await open("nr_env=test");
  assert.equal(r.status, 200, "opens on the person's own address, not sent on to www");
  const set = r.headers.getSetCookie();
  assert.ok(set.some((c) => c.startsWith("nr_inv=hadatest.")), "holds the invitation");
  assert.ok(set.includes("nr_env=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax"), "the test switch is taken off");
  assert.ok(!asked.some((a) => a.startsWith("test/a/adatest/")), "the test relay's records are not read for it");
  // a browser that held someone else starts fresh, on production too
  const f = await open(`nr_env=test; nr_inv=${token("p7")}`);
  assert.ok(f.headers.getSetCookie().includes("nr_env=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax"));
  // a browser that was never switched gets no extra cookie
  assert.ok(!(await open("")).headers.getSetCookie().some((c) => c.startsWith("nr_env=")));
});

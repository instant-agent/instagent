import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../relink-onepager/neurips-site/worker.js";
import { PAGES, RULES, checkRules } from "../../relink-onepager/neurips-site/site/ui-map.js";
import { parseBatch, readReport, rollupAndPrune, serializedProps, writeRows } from "../../relink-onepager/neurips-site/ui-events.js";

const schema = readFileSync(new URL("../../relink-onepager/neurips-site/migrations/ui-events/0001_init.sql", import.meta.url), "utf8");
const opensSchema = `CREATE TABLE invite_opens (
  tok TEXT PRIMARY KEY, handle TEXT, first_open TEXT, last_open TEXT, opens INTEGER,
  scans INTEGER, first_scan TEXT, kind TEXT, first_chat TEXT, confirmed TEXT
)`;
const day = 86_400_000;
const now = Date.parse("2026-12-03T03:17:00Z");
const yesterday = Date.parse("2026-12-02T00:00:00Z");
const www = "https://www.neu.rip";
const opsKey = "fixture-ops-key";
const browserHeaders = { "user-agent": "Mozilla/5.0", "accept-language": "en", "cf-connecting-ip": "192.0.2.8" };
const meta = { env: "prod", inv: "0123456789abcdef", host: "fixture-person", dev: "desktop", cc: "AU", now };

function d1(t, init = schema) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  sqlite.exec(init);
  const statements = [];
  const statement = (sql, values = []) => {
    const run = (method) => {
      statements.push(sql);
      // SQLite exposes indexed parameters as named bindings. D1's bind() takes positional values for both forms.
      const args = /\?[1-9]\d*/.test(sql) ? [Object.fromEntries(values.map((value, i) => [i + 1, value]))] : values;
      return sqlite.prepare(sql)[method](...args);
    };
    return {
      bind: (...args) => statement(sql, args),
      all: async () => ({ success: true, results: run("all").map((row) => ({ ...row })) }),
      first: async () => run("get") ?? null,
      run: async () => ({ success: true, meta: run("run") }),
    };
  };
  const db = { prepare: (sql) => statement(sql) };
  return { db, sqlite, statements, select: (sql, ...args) => sqlite.prepare(sql).all(...args).map((row) => ({ ...row })) };
}

function event(overrides = {}) {
  return { e: "nav.tab_message_click", k: "click", t: now, s: 0, ...overrides };
}

function batch(ev = [event()], overrides = {}) {
  return { v: 1, page: "home", vid: "web-fixture123", sid: "sid-fixture123", lang: "en", ver: "ab12cd34", ev, ...overrides };
}

function row(overrides = {}) {
  return { ...parseBatch(batch(), meta)[0], ...overrides };
}

function beacon({ base = www, headers = {}, body = batch([event({ t: Date.now() })]), method = "POST" } = {}) {
  return new Request(`${base}/api/ui`, {
    method,
    headers: { ...browserHeaders, origin: base, "content-type": "text/plain", ...headers },
    body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
}

function fixture(t, extra = {}) {
  const store = d1(t);
  const relayCalls = [];
  const env = {
    UI: store.db,
    OPS_KEY: opsKey,
    RELAY: { async fetch(req) { relayCalls.push(req.url); return new Response("{}"); } },
    ...extra,
  };
  t.after(() => assert.deepEqual(relayCalls, [], "this route must not call Relay"));
  async function fetch(req, vars = {}) {
    const waits = [];
    const response = await worker.fetch(req, { ...env, ...vars }, { waitUntil: (promise) => waits.push(promise) });
    await Promise.all(waits);
    return response;
  }
  return { ...store, env, fetch };
}

test("the registry validates and keeps only approved sources", () => {
  assert.deepEqual(PAGES, ["home", "context", "visit", "official"]);
  assert.deepEqual(checkRules(RULES), []);
  const privateSources = new Set(["data-say", "data-want", "data-name", "data-facet-text", "data-lspot", "data-copy", "data-copyurl"]);
  const approved = new Set(["checked", "open", "aria-expanded", "len", "host", "index", "via"]);
  for (const { sel, ev, keep, tgt } of RULES) {
    for (const source of Object.values(keep ?? {})) {
      assert.ok(approved.has(source) || /^data-[a-z0-9-]+$/.test(source) || (source === "value" && /input\[type=["']?range/.test(sel)), `${ev}: ${source}`);
      assert.ok(!privateSources.has(source), `${ev}: ${source}`);
    }
    if (tgt) {
      assert.ok(/^data-[a-z0-9-]+$/.test(tgt[0]) && !privateSources.has(tgt[0]), `${ev}: ${tgt[0]}`);
      assert.ok(tgt[1] instanceof RegExp, ev);
    }
  }
  const valid = { sel: "button", ev: "fixture.sample" };
  const manual = { ev: "fixture.manual", manual: true, kind: "swipe" };
  assert.deepEqual(checkRules([manual, { ...valid, manual: true }]), []);
  for (const rules of [
    [valid, valid],
    [manual, manual],
    [{ ...manual, manual: false }],
    [{ ...valid, manual: "true" }],
    [{ ...valid, ev: "fixture.invalid.name" }],
    [{ ...valid, keep: { sample: "textContent" } }],
    [{ ...valid, keep: { sample: "data-copy" } }],
    [{ ...valid, keep: { sample: "value" } }],
    [{ ...valid, tgt: ["data-name", /^\w+$/] }],
    [{ ...valid, tgt: ["data-key", "^\\w+$"] }],
    [{ ...valid, patterns: { sample: /^\w+$/ } }],
    [{ ...valid, keep: { sample: "data-key" }, patterns: { sample: "^\\w+$" } }],
    [{ ...valid, keep: { sample: "data-key" }, patterns: { sample: /^\w+$/g } }],
  ]) assert.ok(checkRules(rules).length, JSON.stringify(rules));
});

test("parseBatch constructs the row from a valid beacon and server metadata", () => {
  const input = batch([event({ e: "agenda.venue_tab", t: now - 5, s: 3, p: { venue: "Sydney" } })], {
    env: "wrong", inv: "wrong", host: "wrong", dev: "wrong", cc: "wrong", rts: 0, site: "wrong",
  });
  assert.deepEqual(parseBatch(input, meta), [{
    rts: now, cts: now - 5, site: "neurip", env: "prod", page: "home",
    ev: "agenda.venue_tab", kind: "click", tgt: null, props: '{"venue":"Sydney"}',
    vid: input.vid, sid: input.sid, seq: 3, inv: meta.inv, host: meta.host, dev: meta.dev, cc: meta.cc, lang: "en", ver: input.ver,
  }]);
});

test("parseBatch rejects invalid envelopes and drops only invalid event entries", () => {
  for (const bad of [null, [], batch([], { v: 2 }), batch([], { page: "join" }), batch([], { vid: "too!" }), batch([], { sid: "UPPERCASE" }), batch("events")]) {
    assert.deepEqual(parseBatch(bad, meta), []);
  }
  for (const fields of [{ v: "1" }, { page: "/context" }, { vid: "too!" }, { sid: "abc" }]) {
    assert.deepEqual(parseBatch(batch([event()], fields), meta), []);
  }

  const rows = parseBatch(batch([
    event({ e: "extra.unregistered", s: 1 }),
    event({ e: ["nav.tab_message_click"], s: 2 }),
    event({ k: "submit", s: 3 }),
    event({ t: now - day, s: 4 }),
    event({ t: now + day, s: 5 }),
    event({ t: String(now), s: 6 }),
    event({ s: -7 }),
    event({ s: 8.5 }),
    event({ s: "9" }),
    event({ t: now - day + 1, s: 10 }),
    event({ t: now + day - 1, s: 11 }),
  ]), meta);
  assert.deepEqual(rows.map(({ seq }) => seq), [10, 11]);
});

test("parseBatch discards undeclared, oversized, and unsupported property values", () => {
  const venue = (s, p) => event({ e: "agenda.venue_tab", s, p });
  const rows = parseBatch(batch([
    venue(1, { venue: "Sydney", input: "private fixture", url: "https://example.test/" }),
    venue(2, { venue: "x".repeat(65) }),
    venue(3, { venue: { text: "private fixture" } }),
    venue(4, { venue: ["Sydney"] }),
    venue(5, { venue: null }),
    venue(6, { venue: "x".repeat(64) }),
    event({ s: 7, tg: "undeclared-target", p: { input: "private fixture" } }),
    event({ e: "agenda.slot_click", s: 8, tg: "session-123" }),
    event({ e: "agenda.slot_click", s: 9, tg: "https://example.test/" }),
  ]), meta);

  assert.deepEqual(rows.map(({ seq, props, tgt }) => [seq, JSON.parse(props), tgt]), [
    [1, { venue: "Sydney" }, null],
    [2, null, null],
    [3, null, null],
    [4, null, null],
    [5, null, null],
    [6, { venue: "x".repeat(64) }, null],
    [7, null, null],
    [8, null, "session-123"],
    [9, null, null],
  ]);
});

test("parseBatch keeps ASCII tokens and drops natural language and URL queries field by field", () => {
  const option = (s, p) => event({ e: "mode.option_click", s, p });
  const rows = parseBatch(batch([
    option(0, { pref: "p:abc", value: "two words" }),
    option(1, { pref: "中文", value: "sydney" }),
    option(2, { pref: "https://example.test/path?x=y", value: "google" }),
    option(3, { pref: "", value: "sydney\n" }),
    event({ e: "lora.tag_toggle", s: 4, p: { f: "tools:2" } }),
    event({ e: "lora.tag_toggle", s: 5, p: { f: "tools:private" } }),
  ]), meta);
  assert.deepEqual(rows.map(({ seq, props }) => [seq, JSON.parse(props)]), [
    [0, { pref: "p:abc" }],
    [1, { value: "sydney" }],
    [2, { value: "google" }],
    [3, null],
    [4, { f: "tools:2" }],
    [5, null],
  ]);
});

test("props JSON is retained at exactly 512 bytes and dropped at 513", () => {
  const props = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`k0${i}`, "x".repeat(64)]));
  const overLimit = { ...props, k00: undefined, key0: props.k00 };
  const json = JSON.stringify(props);
  assert.equal(Buffer.byteLength(json), 512);
  assert.equal(Buffer.byteLength(JSON.stringify(overLimit)), 513);
  assert.equal(serializedProps(props), json);
  assert.equal(serializedProps(overLimit), null);
});

test("parseBatch limits each beacon to its first 40 event entries", () => {
  const rows = parseBatch(batch(Array.from({ length: 45 }, (_, s) => event({ s }))), meta);
  assert.equal(rows.length, 40);
  assert.equal(rows.at(-1).seq, 39);
});

test("ui.unmapped keeps only structural data with validated attribute names and region", () => {
  const unmapped = (s, p) => event({ e: "ui.unmapped", k: "unmapped", s, p, tg: "private-fixture" });
  const attrs = "data-test,role,type";
  const rows = parseBatch(batch([
    unmapped(1, { tag: "button", attrs, region: "panel_1", href: "https://example.test/", text: "private fixture" }),
    unmapped(2, { tag: "button", attrs: "data-test=private,href,role", region: "bad/region" }),
    unmapped(3, { tag: "button", attrs: `data-${"x".repeat(196)}`, region: "x".repeat(41) }),
    unmapped(4, { tag: "button", attrs: `data-${"x".repeat(195)}`, region: "x".repeat(40) }),
  ]), meta);
  assert.equal(rows.length, 4);
  assert.ok(rows.every(({ kind, tgt }) => kind === "unmapped" && tgt === null));
  assert.deepEqual(rows.map(({ props }) => JSON.parse(props)), [
    { tag: "button", attrs, region: "panel_1" },
    { tag: "button", attrs: "role" },
    { tag: "button" },
    { tag: "button", attrs: `data-${"x".repeat(195)}`, region: "x".repeat(40) },
  ]);
});

test("a forty-row beacon is written together and repeated session sequences are ignored", async (t) => {
  const { db, select, statements } = d1(t);
  const rows = parseBatch(batch(Array.from({ length: 40 }, (_, s) => event({ s }))), meta);
  await writeRows(db, rows);
  assert.equal(statements.length, 1);
  await writeRows(db, [{ ...rows[0], cts: now - 10 }, { ...rows[0], sid: "sid-second" }]);
  assert.deepEqual(select("SELECT sid, COUNT(*) AS n, MIN(cts) AS first_event FROM ui_events GROUP BY sid ORDER BY sid"), [
    { sid: "sid-fixture123", n: 40, first_event: now },
    { sid: "sid-second", n: 1, first_event: now },
  ]);
});

test("POST /api/ui honors the collection switch and labels each row from the cookie", async (t) => {
  const { fetch, select } = fixture(t);
  const cases = [
    { mode: undefined, cookie: "nr_env=test" },
    { mode: "off", cookie: "nr_env=test" },
    { mode: "test", cookie: "" },
    { mode: "test", cookie: "nr_env=testing" },
    { mode: "test", cookie: "fixture=1; nr_env=test", saved: "test" },
    { mode: "on", cookie: "", saved: "prod" },
    { mode: "on", cookie: "nr_env=test", saved: "test" },
    { mode: "on", cookie: "", binding: null },
  ];
  const expected = [];
  for (const [s, { mode, cookie, saved, binding }] of cases.entries()) {
    const req = beacon({ headers: { cookie }, body: batch([event({ t: Date.now(), s })]) });
    const vars = binding === null ? { UI: undefined } : {};
    const response = await fetch(req, { ...vars, UI_EVENTS: mode, NR_DEFAULT_ENV: "test" });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("x-ui"), saved ? null : "off");
    assert.equal(response.headers.get("cache-control"), "no-store");
    if (saved) expected.push({ seq: s, env: saved });
    assert.deepEqual(select("SELECT seq, env FROM ui_events ORDER BY seq"), expected);
  }
});

test("POST /api/ui returns before the D1 write finishes and keeps it alive with waitUntil", { timeout: 2_000 }, async (t) => {
  const { db, select } = d1(t);
  const { promise: writeGate, resolve: releaseWrite } = Promise.withResolvers();
  const UI = {
    prepare: (sql) => ({
      bind: (...params) => ({ run: () => writeGate.then(() => db.prepare(sql).bind(...params).run()) }),
    }),
  };
  const waits = [];
  try {
    const response = await worker.fetch(beacon(), { UI_EVENTS: "on", UI }, { waitUntil: (promise) => waits.push(promise) });
    assert.equal(response.status, 204);
    assert.equal(waits.length, 1);
    assert.deepEqual(select("SELECT seq FROM ui_events"), []);
  } finally {
    releaseWrite();
  }
  await Promise.all(waits);
  assert.deepEqual(select("SELECT seq FROM ui_events"), [{ seq: 0 }]);
});

test("POST /api/ui drops scanner traffic and rejects wrong origins, methods, and oversized bodies", async (t) => {
  const { fetch, select } = fixture(t, { UI_EVENTS: "on" });
  const cases = [
    [beacon({ headers: { "user-agent": "Mozilla/5.0 (Proofpoint scanner)" } }), 204],
    [beacon({ headers: { "accept-language": "" } }), 204],
    [beacon({ headers: { origin: "" } }), 403],
    [beacon({ headers: { origin: "https://www.neu.rip.example.test" } }), 403],
    [beacon({ headers: { origin: "https://other.example.test" } }), 403],
    [beacon({ headers: { origin: "http://www.neu.rip" } }), 403],
    [beacon({ method: "GET" }), 405],
    [beacon({ headers: { "content-length": String(16 * 1024 + 1) } }), 413],
    [beacon({ body: JSON.stringify({ fixture: "标".repeat(5_500) }) }), 413],
    [beacon({ headers: { "content-length": "10" }, body: "x".repeat(16 * 1024 + 1) }), 413],
  ];
  for (const [req, status] of cases) {
    const response = await fetch(req);
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  assert.deepEqual(select("SELECT seq FROM ui_events"), []);
});

test("POST /api/ui accepts supported handle origins and stores server-side metadata", async (t) => {
  const { fetch, select } = fixture(t, { UI_EVENTS: "on" });
  const domains = ["neu.rip", "insta.gent", "neurips.bio", "instagt.me"];
  const before = Date.now();
  for (const [s, domain] of domains.entries()) {
    const body = batch([event({ e: "visit.stage_tap", t: before, s })], { page: "visit", host: "forged", cc: "XX", dev: "desktop" });
    const req = beacon({ base: `https://fixture-person.${domain}`, headers: { "user-agent": "Mozilla/5.0 (iPhone)" }, body });
    Object.defineProperty(req, "cf", { value: { country: "AU" } });
    assert.equal((await fetch(req)).status, 204);
  }
  const rows = select("SELECT host, cc, dev, rts, cts FROM ui_events ORDER BY seq");
  assert.equal(rows.length, domains.length);
  for (const { rts, ...fields } of rows) {
    assert.ok(rts >= before && rts <= Date.now());
    assert.deepEqual(fields, { host: "fixture-person", cc: "AU", dev: "mobile", cts: before });
  }
});

test("UI routes preserve bare-domain redirects, reserved subdomains, and own-page proxying", async (t) => {
  const { fetch, select } = fixture(t, { UI_EVENTS: "on" });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (req) => {
    calls.push(req.url);
    return new Response("original route", { status: 202 });
  });

  for (const path of ["/api/ui", "/admin/ui-events"]) {
    const response = await fetch(new Request(`https://neu.rip${path}`));
    assert.equal(response.status, 301);
    assert.equal(response.headers.get("location"), www + path);
  }
  assert.equal((await fetch(beacon({ base: "https://img.neu.rip" }))).status, 202);
  for (const base of ["https://img.neu.rip", "https://peng.insta.gent"]) {
    const response = await fetch(new Request(`${base}/admin/ui-events`, { headers: { "x-ops-key": opsKey } }));
    assert.equal(response.status, 202);
  }
  assert.equal((await fetch(beacon({ base: "https://peng.insta.gent", method: "GET" }))).status, 202);
  assert.deepEqual(calls, [
    "https://img.neu.rip/api/ui",
    "https://img.neu.rip/admin/ui-events",
    "https://i.and.bot/admin/ui-events",
    "https://i.and.bot/api/ui",
  ]);
  assert.deepEqual(select("SELECT seq FROM ui_events"), []);
});

test("POST /api/ui caps the number of stored events per IP per minute", async (t) => {
  const { fetch, select } = fixture(t, { UI_EVENTS: "on" });
  let time = now;
  t.mock.method(Date, "now", () => time);
  const send = (first, count, ip = "192.0.2.42") => fetch(beacon({
    headers: { "cf-connecting-ip": ip },
    body: batch(Array.from({ length: count }, (_, offset) => event({ t: time, s: first + offset }))),
  }));
  const count = () => select("SELECT COUNT(*) AS n FROM ui_events")[0].n;
  for (let first = 0; first < 600; first += 40) assert.equal((await send(first, 40)).status, 204);
  assert.equal(count(), 600);
  assert.equal((await send(600, 1)).status, 204);
  assert.equal(count(), 600);
  assert.equal((await send(601, 1, "192.0.2.43")).status, 204);
  assert.equal(count(), 601);
  time += 60_000;
  assert.equal((await send(602, 1)).status, 204);
  assert.equal(count(), 602);
});

test("a click joins the invite-open row using the same hashed token", async (t) => {
  const opens = d1(t, opensSchema);
  const inviteKey = "fixture-invite-key";
  const who = `g${Buffer.from("Fixture Guest").toString("base64url")}`;
  const sig = createHmac("sha256", inviteKey).update(`nr-invite-v1:${who}`).digest().subarray(0, 12).toString("base64url");
  const tok = `${who}.${sig}`;
  const expected = createHash("sha256").update(tok).digest("hex").slice(0, 16);
  const { fetch, select } = fixture(t, {
    UI_EVENTS: "on", OPENS: opens.db, INVITE_KEY: inviteKey,
    ASSETS: { fetch: async () => new Response(readFileSync(new URL("../../relink-onepager/neurips-site/site/index.html", import.meta.url))) },
  });

  const invited = await fetch(new Request(`${www}/i/${tok}`, { headers: browserHeaders }));
  assert.equal(invited.status, 200);
  const html = await invited.text();
  assert.match(html, /<html data-inv="1"[^>]*data-ui-page="home"/);
  assert.ok(html.includes('<script type="module" src="/ui.js"></script>'));
  assert.equal((await fetch(beacon({ headers: { cookie: `nr_inv=${tok}` } }))).status, 204);
  assert.deepEqual(opens.select("SELECT tok FROM invite_opens"), [{ tok: expected }]);
  assert.deepEqual(select("SELECT inv FROM ui_events"), [{ inv: expected }]);
});

test("the cron export rolls up only the previous UTC day and prunes rows strictly older than 45 days", async (t) => {
  const { db, select } = d1(t);
  const cutoff = now - 45 * day;
  await writeRows(db, [
    row({ seq: 0, rts: yesterday, cts: yesterday - 1 }),
    row({ seq: 1, rts: yesterday + 1 }),
    row({ seq: 2, rts: yesterday + day - 1, vid: "web-other123", inv: null }),
    row({ seq: 3, rts: yesterday + 1, env: "test", inv: "deadbeef01234567" }),
    row({ seq: 4, rts: yesterday + day }),
    row({ seq: 5, rts: yesterday - 1 }),
    row({ seq: 6, rts: cutoff }),
    row({ seq: 7, rts: cutoff - 1 }),
  ]);
  const waits = [];
  await worker.scheduled({ scheduledTime: now, cron: "17 3 * * *" }, { UI: db }, { waitUntil: (promise) => waits.push(promise) });
  await Promise.all(waits);

  const counts = () => select("SELECT day, site, env, page, ev, n, users, invs FROM ui_daily ORDER BY env");
  const group = { day: "2026-12-02", site: "neurip", page: "home", ev: "nav.tab_message_click" };
  assert.deepEqual(counts(), [
    { ...group, env: "prod", n: 3, users: 2, invs: 1 },
    { ...group, env: "test", n: 1, users: 1, invs: 1 },
  ]);
  assert.deepEqual(select("SELECT seq FROM ui_events ORDER BY seq").map(({ seq }) => seq), [0, 1, 2, 3, 4, 5, 6]);

  await writeRows(db, [row({ seq: 8, rts: yesterday + 2 })]);
  await rollupAndPrune(db, now);
  assert.deepEqual(counts(), [
    { ...group, env: "prod", n: 4, users: 2, invs: 1 },
    { ...group, env: "test", n: 1, users: 1, invs: 1 },
  ]);
});

test("the cron export returns without registering work if UI is unbound", async () => {
  const ctx = { waitUntil() { assert.fail("no storage work without the UI binding"); } };
  await worker.scheduled({ scheduledTime: now, cron: "17 3 * * *" }, {}, ctx);
});

test("a failed daily aggregation keeps expired detail rows eligible for another run", async (t) => {
  const { db, sqlite, select } = d1(t);
  await writeRows(db, [row({ rts: now - 46 * day }), row({ rts: yesterday, seq: 1 })]);
  sqlite.exec("DROP TABLE ui_daily");
  await assert.rejects(rollupAndPrune(db, now), /ui_daily/);
  assert.deepEqual(select("SELECT seq FROM ui_events ORDER BY seq"), [{ seq: 0 }, { seq: 1 }]);
});

test("one rollup prunes at most fifty batches of 10,000 expired rows", async (t) => {
  const { db, sqlite, select, statements } = d1(t);
  const expired = now - 45 * day - 1;
  sqlite.prepare(`
    WITH RECURSIVE seq(n) AS (VALUES (0) UNION ALL SELECT n + 1 FROM seq WHERE n < 500000)
    INSERT INTO ui_events (rts, cts, site, env, page, ev, kind, vid, sid, seq)
    SELECT ?, ?, 'neurip', 'prod', 'home', 'nav.tab_message_click', 'click', 'web-old', 'sid-old', n FROM seq
  `).run(expired, expired);

  await rollupAndPrune(db, now);
  assert.equal(statements.filter((sql) => sql.includes("DELETE FROM ui_events")).length, 50);
  assert.deepEqual(select("SELECT COUNT(*) AS n FROM ui_events"), [{ n: 1 }]);
  await rollupAndPrune(db, now);
  assert.deepEqual(select("SELECT COUNT(*) AS n FROM ui_events"), [{ n: 0 }]);
});

test("GET /admin/ui-events hides the report without the exact ops key", async (t) => {
  const { fetch } = fixture(t);
  const admin = (key, method = "GET") => new Request(`${www}/admin/ui-events?view=daily`, {
    method, headers: key ? { "x-ops-key": key } : {},
  });
  for (const [key, method] of [[undefined], ["fixture-ops-kez"], [`${opsKey}2`], [opsKey, "POST"]]) {
    assert.equal((await fetch(admin(key, method))).status, 404);
  }
  const response = await fetch(admin(opsKey));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { rows: [] });
});

test("reports aggregate stored data and join the invite funnel across separate databases", async (t) => {
  const { db } = d1(t);
  const opens = d1(t, opensSchema);
  t.mock.method(Date, "now", () => now);
  const recent = now - 5_000;
  const token1 = "0000000000000001", token2 = "0000000000000002", token3 = "0000000000000003";
  await writeRows(db, [
    row({ inv: token1, seq: 0, ev: "agenda.venue_tab", rts: recent, cts: recent - 1 }),
    row({ inv: token1, seq: 1, rts: recent, cts: recent }),
    row({ inv: token2, seq: 2, ev: "ui.unmapped", kind: "unmapped", props: '{"tag":"button","attrs":"data-test","region":"tools"}', rts: recent, cts: recent }),
    row({ inv: token2, seq: 3, ev: "ui.unmapped", kind: "unmapped", props: '{"tag":"button","attrs":"data-test","region":"tools"}', rts: recent, cts: recent }),
    row({ inv: token3, seq: 4, ev: "agenda.venue_tab", rts: recent, cts: recent }),
    row({ inv: token1, seq: 5, ev: "agenda.venue_tab", rts: yesterday, cts: yesterday }),
  ]);
  const addOpen = opens.sqlite.prepare("INSERT INTO invite_opens (tok, first_open, first_chat, confirmed) VALUES (?, ?, ?, ?)");
  addOpen.run(token1, "2026-12-01T00:00:00Z", "2026-12-01T05:00:00Z", null);
  addOpen.run(token2, "2026-12-01T00:00:00Z", "2026-12-01T07:00:00Z", "2026-12-01T12:00:00Z");
  addOpen.run(token3, "2026-11-30T00:00:00Z", null, null);
  addOpen.run("0000000000000004", "2026-12-01T00:00:00Z", null, null);
  addOpen.run("0000000000000005", null, null, null);

  const report = (query) => readReport(db, opens.db, new URLSearchParams(query));
  assert.deepEqual(await report("view=funnel&since=2026-12-01"), { opened: 3, clicked: 2, agenda: 1, chatted: 2, confirmed: 1 });
  assert.deepEqual(await report(`view=session&inv=${token1}`), { rows: [
    { ev: "agenda.venue_tab", cts: yesterday },
    { ev: "agenda.venue_tab", cts: recent - 1 },
    { ev: "nav.tab_message_click", cts: recent },
  ] });
  assert.deepEqual(await report("view=unmapped&days=7"), { rows: [
    { tag: "button", attrs: "data-test", region: "tools", n: 2 },
  ] });

  await rollupAndPrune(db, now);
  assert.deepEqual(await report("view=daily&since=2026-12-02"), { rows: [
    { day: "2026-12-02", site: "neurip", env: "prod", page: "home", ev: "agenda.venue_tab", n: 1, users: 1, invs: 1 },
  ] });
});

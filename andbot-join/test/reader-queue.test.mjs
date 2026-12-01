import test from "node:test";
import assert from "node:assert/strict";
import { enqueueJob, leaseJob, giveUpJobs, completeReaderJob, cloudReadReady, reserveCloudRead, LOCAL_WAIT, READER_LEASE_MS } from "../reader-queue.js";
import { SITE_GAP_MS, READ_TRIES, liWho, liVerdict } from "../sites.js";

function memoryStorage(rows) {
  return {
    get: async (key) => structuredClone(rows.get(key)),
    put: async (key, value) => rows.set(key, structuredClone(value)),
    delete: async (key) => rows.delete(key),
    transaction(fn) { return fn(this); },
  };
}

// the reader queue alone: storage in memory, each draft says whether its item can start
function queue(starts) {
  const m = new Map();
  const storage = memoryStorage(m);
  const env = { DRAFT: { idFromName: (n) => n, get: (n) => ({ startReader: async () => starts[n] || { ok: true } }) } };
  const all = async () => (await storage.get("q")) || [];
  const q = {
    enqueue: (job) => enqueueJob(storage, job),
    lease: (o) => leaseJob(storage, env, o, async (d, i) => storage.put("q", (await all()).filter((x) => !(x.draft === d && x.iid === i)))),
    giveUp: (sites) => giveUpJobs(storage, sites),
    pause: (site, ms) => storage.put("pause:" + site, Date.now() + ms),
  };
  return { q, m };
}

test("busy polls preserve the old retry count until the draft actually starts", async () => {
  const starts = { a: { busy: true } }, { q, m } = queue(starts);
  m.set("q", [{ draft: "a", iid: "1", site: "x", tries: READ_TRIES - 1 }]);
  for (let i = 0; i < READ_TRIES + 1; i++) {
    assert.equal((await q.lease({ local: true })).job, null);
    assert.equal(m.get("q")[0].tries, READ_TRIES - 1);
    assert.deepEqual(await q.giveUp([]), []);
  }
  starts.a = { ok: true };
  assert.equal((await q.lease({ local: true })).job.tries, READ_TRIES);
  assert.equal(m.get("q")[0].tries, READ_TRIES);
  m.get("q")[0].lease -= 11 * 60e3;
  assert.deepEqual(await q.giveUp([]), [], "the draft still owns its 15-minute browser lease");
  m.get("q")[0].lease -= READER_LEASE_MS - 11 * 60e3;
  assert.deepEqual((await q.giveUp([])).map(job => job.iid), ["1"]);
});

test("full queues keep existing jobs, accept duplicates and only replace with newer versions", async () => {
  const { q, m } = queue({});
  const old = Array.from({ length: 3000 }, (_, i) => ({ draft: "old", iid: String(i), tries: 1 }));
  m.set("q", old);
  assert.equal((await q.enqueue(old[0])).ok, true);
  assert.deepEqual(await q.enqueue({ draft: "new", iid: "1" }), { ok: false, error: "queue_full", retryable: true });
  assert.deepEqual(m.get("q"), old);
  assert.equal((await q.enqueue({ ...old[0], version: 2 })).ok, true);
  assert.equal((await q.enqueue(old[0])).error, "stale_version");
  assert.equal(m.get("q")[0].version, 2);
});

test("bulk work leaves capacity and the next eligible lease for a direct submission", async () => {
  for (const opts of [{ sites: ["x"] }, { local: true }, { local: true, sites: ["x"] }]) {
    const { q, m } = queue({});
    m.set("q", Array.from({ length: 2960 }, (_, i) => ({ draft: "prep", iid: String(i), site: "x", prio: 2, depth: 1 })));
    assert.equal((await q.enqueue({ draft: "backfill", iid: "1", bulk: true })).error, "queue_full");
    assert.equal((await q.enqueue({ draft: "person", iid: "1", site: "x" })).ok, true);
    assert.equal((await q.lease(opts)).job.draft, "person");
    assert.equal(m.get("q").length, 2961);
  }
});

test("crawl consumes LinkedIn’s shared gap and daily cap on each line", async () => {
  const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
  const { q, m } = queue({});
  const storage = memoryStorage(m);
  const env = { READER_PACE: JSON.stringify({ linkedin: { jitter: 0 } }) };
  m.set(`cnt:linkedin:${day}`, 149);
  assert.deepEqual(await reserveCloudRead(storage, env, 'linkedin', 'a', now), { ok: true, next: now + 75000 });
  assert.equal(m.get(`cnt:linkedin:${day}`), 150);
  assert.equal((await reserveCloudRead(storage, env, 'linkedin', 'a', now + 90000)).ok, false);
  assert.equal((await reserveCloudRead(storage, env, 'linkedin', 'b', now)).ok, true);
  assert.equal((await reserveCloudRead(storage, env, 'linkedin', 'b', now + 74999)).ok, false);
  assert.equal((await reserveCloudRead(storage, env, 'linkedin', 'b', now + 75000)).ok, true);
  await q.enqueue({ draft: 'join', iid: 'fixture', site: 'linkedin' });
  assert.equal((await q.lease({ sites: ['linkedin'], line: 'a' })).job, null);
});

test('crawl defers to same-site Join work including work leased this round, while local-only work does not block it', async () => {
  const now = Date.parse('2026-11-29T12:00:00Z');
  const rows = new Map([['q', [{ site: 'linkedin' }, { site: 'x', local: true }]]]);
  const storage = memoryStorage(rows);
  assert.equal(await cloudReadReady(storage, {}, 'linkedin', 'b', now), false);
  assert.deepEqual(await reserveCloudRead(storage, {}, 'linkedin', 'a', now), { ok: false });
  rows.get('q')[0].lease = now;
  assert.equal(await cloudReadReady(storage, {}, 'linkedin', 'b', now), false);
  assert.equal(await cloudReadReady(storage, {}, 'x', 'b', now), true);
  assert.equal(rows.size, 1);
});

test('crawl defaults to half the daily limit, with an independent per-line override that preserves Join capacity', async () => {
  const now = Date.parse('2026-11-29T12:00:00Z'), day = '2026-11-29';
  const { q, m } = queue({});
  const storage = memoryStorage(m);
  m.set(`crawl:cnt:linkedin:${day}`, 74);
  const env = { READER_PACE: '{"linkedin":{"jitter":0}}' };
  assert.equal((await reserveCloudRead(storage, env, 'linkedin', 'a', now)).ok, true);
  assert.equal(m.get(`crawl:cnt:linkedin:${day}`), 75);
  assert.equal(await cloudReadReady(storage, env, 'linkedin', 'a', now + 75000), false);
  assert.equal(await cloudReadReady(storage, env, 'linkedin', 'b', now + 75000), true);
  env.READER_PACE = '{"linkedin":{"crawlDaily":76,"jitter":0}}';
  assert.equal((await reserveCloudRead(storage, env, 'linkedin', 'a', now + 75000)).ok, true);
  assert.equal(await cloudReadReady(storage, env, 'linkedin', 'a', now + 150000), false);
  m.delete('last:linkedin');
  await q.enqueue({ draft: 'join', iid: 'fixture', site: 'linkedin' });
  assert.equal((await q.lease({ sites: ['linkedin'], line: 'a' })).job.draft, 'join');
  const joinedAt = m.get('join:last:linkedin');
  assert.ok(joinedAt);
  m.delete('q');
  assert.equal(await cloudReadReady(storage, env, 'linkedin', 'b', joinedAt + 90000, joinedAt), false);
  assert.equal(await cloudReadReady(storage, env, 'linkedin', 'b', joinedAt + 90000, joinedAt + 1), true);
});

test('first-day override enforces 20 navigations per site across both lines and resets at UTC midnight', async () => {
  const now = Date.parse('2026-11-29T17:00:00Z');
  const rows = new Map(), storage = memoryStorage(rows);
  const env = { CRAWL_DAILY_OVERRIDE: '{"linkedin":20,"x":20}', READER_PACE: '{"linkedin":{"gap":0,"jitter":0},"x":{"gap":0}}' };
  for (const site of ['linkedin', 'x']) {
    for (let i = 0; i < 20; i++) assert.equal((await reserveCloudRead(storage, env, site, i % 2 ? 'a' : 'b', now)).ok, true);
    assert.equal(await cloudReadReady(storage, env, site, 'a', now), false);
    assert.equal((await reserveCloudRead(storage, env, site, 'b', now)).ok, false);
    assert.equal((await reserveCloudRead(storage, env, site, 'a', Date.parse('2026-11-30T00:00:00Z'))).ok, true);
  }
  delete env.CRAWL_DAILY_OVERRIDE;
  assert.equal((await reserveCloudRead(storage, env, 'x', 'b', now)).ok, true);
});

test("a draft reply cannot charge a replacement version or undo a concurrent enqueue", async () => {
  const records = new Map(), storage = memoryStorage(records);
  const old = { draft: "a", iid: "1", site: "linkedin", url: "https://linkedin.com/posts/name_activity-7/" };
  await enqueueJob(storage, old);
  const env = { DRAFT: { idFromName: d => d, get: () => ({
    liVerdict: async () => { await enqueueJob(storage, { draft: "b", iid: "1", site: "x" }); return "read"; },
    startReader: async () => { await enqueueJob(storage, { ...old, version: 2 }); return { ok: true }; },
  }) } };
  assert.equal((await leaseJob(storage, env, { sites: ["linkedin"] })).job, null);
  assert.deepEqual(records.get("q").map(j => [j.draft, j.version, j.tries]), [["a", 2, undefined], ["b", undefined, undefined]]);
});

test("a busy draft is skipped and the next job leased; a site waits 20 seconds between pages", async () => {
  const { q, m } = queue({ a: { busy: true } });
  await q.enqueue({ draft: "a", iid: "1", site: "weibo" });
  await q.enqueue({ draft: "b", iid: "1", site: "weibo" });
  await q.enqueue({ draft: "c", iid: "1", site: "weibo" });
  const first = await q.lease({ sites: ["weibo"] });
  assert.equal(first.job.draft, "b");
  assert.equal((await q.lease({ sites: ["weibo"] })).job, null, "same site within the gap");
  m.set("last:weibo", Date.now() - SITE_GAP_MS - 1);
  assert.equal((await q.lease({ sites: ["weibo"] })).job.draft, "c");
  assert.equal(m.get("q").find((x) => x.draft === "a").lease, undefined, "the busy draft's reservation is released");
});

test("jobs tried twice or handed to the local reader come back as not read; a resting site's jobs wait for it", async () => {
  const { q, m } = queue({});
  await q.enqueue({ draft: "a", iid: "1", site: "weibo" });
  await q.enqueue({ draft: "b", iid: "1", site: "douyin" });
  await q.enqueue({ draft: "c", iid: "1", site: "x" });
  await q.enqueue({ draft: "d", iid: "1", site: "x" });
  const list = m.get("q");
  await q.enqueue({ draft: "e", iid: "1", site: "zhihu" });
  // handed to the Mac (11-06): it waits LOCAL_WAIT for it, then comes back as not read
  list[0].tries = READ_TRIES; list[1].local = true; list[1].deferredAt = Date.now() - LOCAL_WAIT - 1; m.set("q", [...list, { ...m.get("q")[4], local: true, deferredAt: Date.now() }]);
  await q.pause("x", 3600e3);
  const out = await q.giveUp(["weibo", "douyin", "zhihu"]);
  assert.deepEqual(out.map((x) => [x.draft, x.why]), [["a", "tried"], ["b", "tried"]]);
  assert.deepEqual(await q.giveUp(["x"]), [], "a resting site's pages stay queued");
  assert.equal(m.get("q").length, 5, "given-up jobs stay queued (leased) until the draft takes their result");
  assert.deepEqual(await q.giveUp(["weibo", "douyin", "zhihu"]), [], "and are not given up twice while their result is on the way");
  assert.equal((await q.lease({ sites: ["x"] })).job, null, "and are not read while it rests");
});

test("the event's first hour: speakers first, then whoever has had fewest pages read, then the oldest", async () => {
  const { q, m } = queue({});
  await q.enqueue({ draft: "a", iid: "1", site: "weibo", at: 1 });
  await q.enqueue({ draft: "a", iid: "2", site: "x" });
  await q.enqueue({ draft: "b", iid: "1", site: "zhihu" });
  await q.enqueue({ draft: "s", iid: "1", site: "douban", prio: 1 });
  const order = [];
  for (const site of ["weibo", "x", "zhihu", "douban"]) m.set("last:" + site, 0);
  order.push((await q.lease({ sites: ["weibo", "x", "zhihu", "douban"] })).job.draft);
  order.push((await q.lease({ sites: ["weibo", "x", "zhihu", "douban"] })).job.draft);
  order.push((await q.lease({ sites: ["weibo", "x", "zhihu", "douban"] })).job.draft);
  assert.deepEqual(order, ["s", "a", "b"], "the speaker, then a's first page, then b before a's second");
});

test("a site keeps to its hourly and daily number; soon says whether anything is left for this run", async () => {
  const { q, m } = queue({});
  const hour = new Date().toISOString().slice(0, 13), day = hour.slice(0, 10);
  await q.enqueue({ draft: "a", iid: "1", site: "linkedin" });
  m.set(`hr:linkedin:${hour}`, 30);
  let r = await q.lease({ sites: ["linkedin"] });
  assert.equal(r.job, null);
  assert.equal(r.soon, 0, "nothing this run: the lanes stop");
  m.set(`hr:linkedin:${hour}`, 0); m.set(`cnt:linkedin:${day}`, 150);
  assert.equal((await q.lease({ sites: ["linkedin"] })).job, null, "the day's number");
  m.set(`cnt:linkedin:${day}`, 0); m.set("last:linkedin", Date.now());
  r = await q.lease({ sites: ["linkedin"] });
  assert.equal(r.job, null);
  assert.equal(r.soon, 1, "within its 20 seconds: a lane looks again");
});

test("a LinkedIn company page, or a post by someone else, in the queue is taken out unopened; their own post stays (11-04)", async () => {
  const m = new Map(), told = [], started = [];
  const storage = memoryStorage(m);
  // each draft says whose LinkedIn it is (Draft.liVerdict); draft "e" is Sim Person, vanity sim-person
  const who = { e: liWho(["https://www.linkedin.com/in/sim-person/"], ["Sim Person"]) };
  const env = { DRAFT: { idFromName: (n) => n, get: (n) => ({ startReader: async (iid) => { started.push(`${n}:${iid}`); return { ok: true }; }, readerResult: async (iid, b) => { told.push([n, iid, b]); return { ok: true }; }, liVerdict: async (u) => liVerdict(u, who[n] || {}) }) } };
  m.set("q", [
    { draft: "a", iid: "1", site: "linkedin", url: "https://www.linkedin.com/company/sim-labs/", page: true, version: 2, at: 1 },
    { draft: "b", iid: "4", site: "linkedin", url: "https://www.linkedin.com/pulse/why-agents-fail-other-one/", page: true, lease: Date.now(), at: 2 },
    { draft: "e", iid: "3", site: "linkedin", url: "https://www.linkedin.com/posts/sim-person_agents-activity-7/", page: true, at: 3 },
    { draft: "c", iid: "2", site: "linkedin", url: "https://www.linkedin.com/in/sim-person/", at: 4 },
  ]);
  const r = await leaseJob(storage, env, { sites: ["linkedin"] }, async () => {});
  assert.equal(r.job.draft, "e", "their own post is read");
  assert.deepEqual(started, ["e:3"], "no company page or someone else's post was started");
  assert.deepEqual(m.get("q").map((x) => [x.draft, x.li || null]), [["e", "read"], ["c", null]], "queued and leased ones not theirs are gone; the kept post is marked");
  assert.deepEqual(told.map(([d, i, b]) => [d, i, b.skip, b.version]), [["a", "1", "公司页不读 / company pages are not read", 2], ["b", "4", "不是本人写的 / not written by them", 1]]);
  // asked once: a marked job is not asked again
  m.set("last:linkedin", 0); told.length = 0;
  await leaseJob(storage, env, { sites: ["linkedin"] }, async () => {});
  assert.equal(told.length, 0);
  // the local reader's lease clears them too
  m.set("q", [{ draft: "d", iid: "1", site: "linkedin", url: "https://linkedin.com/company/x", at: 1 }]);
  assert.equal((await leaseJob(storage, env, { local: true }, async () => {})).job, null);
  assert.deepEqual(m.get("q"), []);
});

test("an ownership outage or unacknowledged skip keeps the same LinkedIn job available", async () => {
  const job = { draft: "fixture", iid: "link", version: 2, site: "linkedin", url: "https://www.linkedin.com/pulse/fixture-paper-arden/" };
  const rows = new Map([["q", [job]]]);
  const storage = { get: async key => structuredClone(rows.get(key)), put: async (key, value) => rows.set(key, structuredClone(value)) };
  const calls = [], saves = [];
  let verdict, receipt;
  const draft = {
    async liVerdict() { calls.push("lookup"); if (!verdict) throw Error("draft unavailable"); return verdict; },
    async readerResult(iid, result) { saves.push([iid, result.version]); return receipt; },
  };
  const env = { DRAFT: { idFromName: name => name, get: () => draft } };
  const poll = sites => leaseJob(storage, env, { sites }, () => assert.fail("unexpected finish"));
  await poll(["weibo"]);
  assert.deepEqual(calls, [], "a reader for another site does not need this lookup");
  await poll(["linkedin"]);
  assert.deepEqual(saves, [], "a failed ownership lookup is inconclusive");
  assert.deepEqual(rows.get("q"), [job]);
  verdict = "notTheirs"; receipt = { error: "unavailable" };
  await poll(["linkedin"]);
  assert.deepEqual(rows.get("q"), [job], "retry after the draft rejected the write");
  receipt = { ok: true };
  await poll(["linkedin"]);
  assert.deepEqual(rows.get("q"), []);
  assert.deepEqual(saves, [["link", 2], ["link", 2]]);
});

// 11-06: the Mac's Tabbit takes LinkedIn and what the cloud handed it, nothing else; the cloud never takes LinkedIn
test("the local reader with sites takes its own sites' pages and the handed-over ones, the cloud's others stay", async () => {
  const { q, m } = queue({});
  await q.enqueue({ draft: "a", iid: "1", site: "x" });
  await q.enqueue({ draft: "b", iid: "1", site: "linkedin" });
  await q.enqueue({ draft: "c", iid: "1", site: "weibo" });
  const list = m.get("q"); list[2].local = true; list[2].deferredAt = Date.now(); m.set("q", list);
  const got = [];
  for (let i = 0; i < 3; i++) { const r = await q.lease({ local: true, sites: ["linkedin"] }); if (r.job) got.push(r.job.draft); }
  assert.deepEqual(got.sort(), ["b", "c"]);
  assert.equal((await q.lease({ sites: ["x"] })).job.draft, "a");
});

test("a backlog of failed verdicts leaves later jobs reachable on the next poll", async () => {
  const jobs = Array.from({ length: 13 }, (_, i) => ({ draft: 'fixture-' + i, iid: 'link', site: 'linkedin', url: 'https://linkedin.com/company/fixture/' }));
  const records = new Map([['q', jobs]]), asked = [];
  const storage = { get: async key => structuredClone(records.get(key)), put: async (key, value) => records.set(key, structuredClone(value)) };
  const env = { DRAFT: { idFromName: name => name, get: name => ({
    async liVerdict() { asked.push(name); if (name !== 'fixture-12') throw Error('unavailable'); return 'company'; },
    async readerResult() { return { stale: true }; },
  }) } };
  const poll = () => leaseJob(storage, env, { sites: ['linkedin'] }, () => assert.fail("unexpected finish"));
  await poll();
  assert.equal(asked.length, 12);
  await poll();
  assert.equal(asked[12], 'fixture-12');
  assert.equal(records.get('q').length, 12);
});

test("expired jobs can only be finalized and one poll reserves a bounded batch", async () => {
  const { q, m } = queue({});
  m.set('q', Array.from({ length: 35 }, (_, i) => ({ draft: 'fixture-' + i, iid: 'link', site: 'x', tries: READ_TRIES })));
  assert.equal((await q.lease({ local: true })).job, null);
  const first = await q.giveUp([]), second = await q.giveUp([]);
  assert.deepEqual([first.length, second.length], [32, 3]);
  assert.equal(new Set([...first, ...second].map(job => job.draft)).size, 35);
});

// 11-26 (found in PR #69): the queue used to finish a job before the draft had its result, so a failed write lost the read
test("a read leaves the queue only after the draft has taken it; a write that keeps failing is tried a few times and the job stays", async () => {
  const job = { draft: "d", iid: "a", version: 3 }, finished = [], calls = [];
  const answers = [];
  const queue = { async finish(...a) { finished.push(a); } };
  const env = { DRAFT: { idFromName: (n) => n, get: () => ({ async readerResult(iid, r) { calls.push([iid, r]); const next = answers.shift(); if (next instanceof Error) throw next; return next; } }) } };
  // a throw, then an error answer, then accepted: tried three times, finished once, after the write
  answers.push(new Error("storage down"), { error: "draft_busy" }, { ok: true, status: "done" });
  assert.deepEqual(await completeReaderJob(env, queue, job, { text: "page" }, { waitMs: 0 }), { ok: true, status: "done" });
  assert.equal(calls.length, 3);
  assert.ok(calls.every(([iid, r]) => iid === "a" && r.text === "page" && r.version === 3));
  assert.deepEqual(finished, [["d", "a", 3]]);
  // never taken: not finished, and the cap holds
  calls.length = 0; finished.length = 0;
  answers.push(new Error("down"), new Error("down"), new Error("still down"), { ok: true });
  const failed = await completeReaderJob(env, queue, job, { giveUp: "tried" }, { waitMs: 0 });
  assert.equal(failed.notSaved, true);
  assert.match(failed.error, /still down/);
  assert.equal(calls.length, 3);
  assert.deepEqual(finished, []);
  // a draft that no longer wants it (stale, deleted) lets the job go
  answers.length = 0; answers.push({ stale: true }, { error: "draft_deleted" });
  await completeReaderJob(env, queue, job, { text: "page" }, { waitMs: 0 });
  await completeReaderJob(env, queue, job, { text: "page" }, { waitMs: 0 });
  assert.deepEqual(finished, [["d", "a", 3], ["d", "a", 3]]);
});

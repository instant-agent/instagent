import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { saveCrawlResult } from '../crawl.js';
import { crawlCandidates, decideCrawlCandidate, mergeCrawl } from '../crawl-merge.js';

const input = { handle: 'fixture-bot', personId: 'p17' };
const before = '2026-11-27T00:00:00.000Z', latest = '2026-11-28T00:00:00.000Z';
const accepted = '2026-11-29T00:00:00.000Z', later = '2026-11-30T00:00:00.000Z';
const hash = (data) => createHash('sha256').update(data).digest('hex');
const jpeg = (mark) => new Uint8Array([255, 216, ...new Uint8Array(2200).fill(mark)]);

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(new URL('../crawl-schema.sql', import.meta.url), 'utf8'));
  db.exec('CREATE TABLE invitee (invitee_id TEXT PRIMARY KEY, accepted_at TEXT, handle TEXT)');
  const objects = new Map(), state = new Map(), posts = [], unavailable = new Set();
  const env = {
    OPS_KEY: 'fixture',
    PRIV: { prepare: (query) => ({ bind: (...args) => {
      // node:sqlite expects SQLite's named parameters for ?NNN placeholders.
      const queryArgs = query.includes('?1') ? [{ 1: args[0], 2: args[1] }] : args;
      const run = () => ({ meta: db.prepare(query).run(...queryArgs) });
      const all = () => ({ results: db.prepare(query).all(...queryArgs) });
      return { runUnlessRead: () => /^SELECT/i.test(query) ? all() : run(), first: async () => db.prepare(query).get(...queryArgs), run };
    } }), batch: async (queries) => Promise.all(queries.map((q) => q.runUnlessRead())) },
    CRAWL: { async get(key) { const bytes = objects.get(key); return bytes && { arrayBuffer: async () => bytes.slice().buffer }; },
      async head(key) { return objects.has(key); }, async put(key, bytes) { objects.set(key, bytes); } },
    RELAY: { async fetch(req) {
      assert.equal(req.headers.get('x-relay-key'), 'fixture');
      const path = new URL(req.url).pathname;
      if (req.method === 'GET') return Response.json({ crawl_merge: 1 });
      const body = req.headers.get('content-type') === 'application/json' ? await req.json() : new Uint8Array(await req.arrayBuffer());
      posts.push({ path, body, headers: req.headers });
      if (unavailable.has(path)) return Response.json({ error: 'fixture_unavailable' }, { status: 503 });
      if (path.includes('/sources/')) return Response.json({ added: body.sources[0].url.endsWith('/owner') && !body.confirmed ? 0 : 1 });
      return Response.json({ added: true });
    } },
  };
  const storage = {
    get: async (key) => structuredClone(state.get(key)),
    put: async (key, value) => state.set(key, structuredClone(value)),
    delete: async (key) => state.delete(key),
    list: async ({ prefix }) => new Map([...state].filter(([key]) => key.startsWith(prefix))),
  };
  const status = (run, at) => db.prepare('INSERT INTO person_social_status (person_id, platform, state, run_id, at) VALUES (?, ?, ?, ?, ?)').run(input.personId, 'homepage', 'ok', run, at);
  const text = (id, run, at, full, path = id) => {
    const key = `text/${run}/${input.personId}/${id}.txt`, bytes = new TextEncoder().encode(full);
    objects.set(key, bytes);
    db.prepare('INSERT OR REPLACE INTO person_social_text (source_id, person_id, platform, kind, url, text, text_ref, sha256, fetched_at, run_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, input.personId, 'homepage', 'page', `https://example.test/${path}`, 'fixture preview', key, hash(bytes), at, run);
  };
  const image = (bytes, run, at, primary, w, h) => {
    const sha = hash(bytes), key = `img/${input.personId}/${sha}.jpg`;
    objects.set(key, bytes);
    db.prepare('INSERT INTO person_social_image (person_id, sha256, platform, kind, r2_key, mime, w, h, is_primary, fetched_at, run_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(input.personId, sha, 'homepage', primary ? 'avatar' : 'photo', key, 'image/jpeg', w, h, primary, at, run);
  };
  const resize = [];
  const shrink = async (_env, jobs) => jobs.map((job) => {
    resize.push(job.side);
    return { jpg: Buffer.from(jpeg(3)).toString('base64'), w: job.side, h: job.side };
  });
  return { db, env, objects, state, posts, status, text, image, resize, unavailable,
    merge: (overrides = {}) => mergeCrawl(env, storage, { ...input, ...overrides }, shrink),
    candidates: () => crawlCandidates(env, storage),
    decide: (row, decision) => decideCrawlCandidate(env, storage, input.handle, { id: row.id, sha256: row.sha256, decision }, shrink),
  };
}

test('imports only the latest accepted run, preserves full text, and fits a primary image for each relay slot', async (t) => {
  const f = fixture(t);
  for (const [run, at] of [['z-old', before], ['a-new', latest], ['later', later]]) f.status(run, at);
  const full = '\ufeff# Heading\r\n\r\n' + '材料。 '.repeat(1200) + '\r\n';
  f.text('1111111111111111', 'z-old', before, 'older');
  f.text('2222222222222222', 'a-new', latest, full);
  f.text('3333333333333333', 'a-new', latest, 'conflicts with owner', 'owner');
  f.text('4444444444444444', 'later', later, 'later candidate');
  f.image(jpeg(1), 'a-new', latest, 1, 1800, 1400);
  f.image(jpeg(2), 'a-new', latest, 0, 500, 500);
  assert.deepEqual(await f.merge(), { skipped: 'not_accepted' });
  f.db.prepare('INSERT INTO invitee (invitee_id, accepted_at) VALUES (?, ?)').run(input.personId, accepted);
  const first = await f.merge();
  assert.deepEqual(first, { ok: true, pending: 0, text: { added: 1, skipped: 1, rejected: 0 }, avatar: { added: 1, skipped: 0, rejected: 0 }, photo: { added: 1, skipped: 0, rejected: 0 }, fig: { added: 2, skipped: 0, rejected: 0 } });
  assert.deepEqual(f.posts.filter(({ path }) => path.includes('/sources/')).map(({ body }) => body.sources[0].id), ['2222222222222222', '3333333333333333']);
  const [source] = f.posts[0].body.sources;
  assert.equal(source.origin, 'prebuilt');
  assert.equal(source.text, full);
  assert.equal(source.sha256, hash(full));
  assert.deepEqual(f.resize, [400, 1200]);
  for (const post of f.posts.filter(({ path }) => /\/(?:avatar|photo)\//.test(path))) {
    assert.equal(post.headers.get('x-if-absent'), '1');
    assert.equal(post.headers.get('x-crawl-sha256'), hash(jpeg(1)));
    assert.deepEqual(post.body, jpeg(3));
  }
  assert.deepEqual(await f.merge({ manual: true }), first);
  assert.equal(f.posts.length, 6);
  assert.deepEqual(await f.merge({ personId: 'p18', manual: true }), { error: 'person_conflict' });
});

test('an empty run without ok stays retryable and finished slots survive a partial retry', async (t) => {
  const empty = fixture(t);
  empty.db.prepare('INSERT INTO invitee (invitee_id, accepted_at) VALUES (?, ?)').run(input.personId, accepted);
  assert.deepEqual(await empty.merge(), { skipped: 'no_material', pending: 1 });
  assert.equal(empty.state.has('crawlMergeManifest'), false);
  empty.status('later', later);
  empty.text('4444444444444444', 'later', later, 'later candidate');
  assert.deepEqual(await empty.merge({ manual: true }), { skipped: 'no_material', pending: 1 });
  assert.equal((await empty.candidates()).length, 1);
  empty.status('backfilled', before);
  empty.text('1111111111111111', 'backfilled', before, 'Eligible material');
  assert.equal((await empty.merge()).text.added, 1);
  assert.equal(empty.posts.length, 1);

  const f = fixture(t);
  f.db.prepare('INSERT INTO invitee (invitee_id, accepted_at) VALUES (?, ?)').run(input.personId, accepted);
  f.status('one', latest);
  f.image(jpeg(1), 'one', latest, 1, 300, 300);
  f.unavailable.add(`/admin/photo/${input.handle}`);
  assert.equal((await f.merge({ manual: true })).pending, 2);
  f.unavailable.clear();
  assert.equal((await f.merge({ manual: true })).ok, true);
  assert.deepEqual(f.posts.map(({ path }) => path.split('/')[2]), ['avatar', 'photo', 'photo', 'figlib']);
});

test('discovers newer text and images on review, imports only approved rows, and remembers rejections across crawls', async (t) => {
  const f = fixture(t);
  f.db.prepare('INSERT INTO invitee (invitee_id, accepted_at) VALUES (?, ?)').run(input.personId, accepted);
  f.status('first', latest);
  f.text('1111111111111111', 'first', latest, 'Initial material', 'owner');
  assert.equal((await f.merge()).text.skipped, 1);
  assert.deepEqual(await f.candidates(), []);

  f.status('later', later);
  f.text('1111111111111111', 'later', later, 'New version at the same URL', 'owner');
  f.text('2222222222222222', 'later', later, 'Unwanted material');
  f.image(jpeg(4), 'later', later, 0, 300, 300);
  f.image(jpeg(5), 'later', later, 0, 300, 300);
  const rows = await f.candidates();
  const add = rows.find(row => row.id === 'text:1111111111111111');
  const reject = rows.find(row => row.id === 'text:2222222222222222');
  const photo = rows.find(row => row.id === `image:${hash(jpeg(4))}`);
  const unwantedPhoto = rows.find(row => row.id === `image:${hash(jpeg(5))}`);
  assert.equal(rows.length, 4);
  assert.equal(add.preview, 'fixture preview');
  const stored = f.state.get(`crawlCandidate:${add.id}:${add.sha256}`);
  assert.equal(stored.discovered_at, later);
  assert.match(stored.text_ref, /^text\/later\//);
  assert.equal(f.posts.length, 1);
  assert.deepEqual(await f.decide(reject, 'reject'), { ok: true });
  assert.deepEqual(await f.decide(unwantedPhoto, 'reject'), { ok: true });
  assert.deepEqual(await f.decide(add, 'add'), { ok: true });
  assert.deepEqual(await f.decide(add, 'add'), { ok: true });
  assert.equal(f.posts[1].body.confirmed, true);
  assert.equal(f.posts[1].body.sources[0].origin, 'prebuilt');
  assert.equal(f.posts[1].body.sources[0].text, 'New version at the same URL');
  assert.deepEqual(await f.decide(photo, 'add'), { ok: true });
  assert.equal(f.posts[2].body.crawl_sha256, photo.sha256);
  assert.equal(f.posts.length, 3);
  assert.equal(f.state.get(`crawlCandidate:${reject.id}:${reject.sha256}`).decision, 'rejected');

  f.text('2222222222222222', 'next', later, 'Same rejected ID, new text');
  assert.deepEqual(await f.candidates(), []);
  assert.deepEqual(await f.decide(reject, 'add'), { error: 'candidate_conflict' });
});

test('a second crawl keeps the first run complete for someone who accepted between runs', async (t) => {
  const f = fixture(t);
  const url = 'https://example.test/project';
  const job = { person_id: input.personId, platform: 'homepage', url };
  const avatar = { bytes: jpeg(1), mime: 'image/jpeg', ext: 'jpg', w: 300, h: 300, avatar: true, how: 'name' };
  await saveCrawlResult(f.env, { ...job, run_id: 'first' }, {
    records: [{ kind: 'page', text: 'Old project', url }, { kind: 'page', text: 'Old paper', url: url + '/paper' }],
    images: [avatar],
  }, Date.parse(latest));
  await saveCrawlResult(f.env, { ...job, run_id: 'second' }, {
    records: [{ kind: 'page', text: 'Updated project', url }], images: [{ ...avatar, avatar: false }],
  }, Date.parse(later));
  f.db.prepare('INSERT INTO invitee (invitee_id, accepted_at) VALUES (?, ?)').run(input.personId, accepted);
  const result = await f.merge();
  assert.equal(result.text.added, 2);
  assert.equal(result.fig.added, 1);
  assert.equal(result.avatar.added, 1);
  assert.deepEqual(f.posts.filter(({ body }) => body.sources).map(({ body }) => body.sources[0].text).sort(), ['Old paper', 'Old project']);
  assert.equal(f.posts.find(({ body }) => body.sources?.[0].url === url).body.sources[0].label, 'homepage page · project');
  assert.equal((await f.candidates()).length, 1);
  assert.equal((await f.merge({ manual: true, resetProgress: true })).text.added, 2);
  assert.equal(f.posts.filter(({ body }) => body.sources).length, 4);
});

test('a failed candidate can be rejected and an added source can have another version', async (t) => {
  const f = fixture(t);
  f.db.prepare('INSERT INTO invitee (invitee_id, accepted_at) VALUES (?, ?)').run(input.personId, accepted);
  await f.merge();
  const first = '1111111111111111', second = '2222222222222222';
  f.text(first, 'later', later, 'Try to reject after a failed add');
  f.text(second, 'later', later, 'Version one');
  const [reject, add] = await f.candidates();
  f.unavailable.add('/admin/sources/' + input.handle);
  assert.deepEqual(await f.decide(reject, 'add'), { error: 'candidate_unavailable' });
  assert.equal((await f.candidates()).find((row) => row.id === reject.id).adding, undefined);
  assert.deepEqual(await f.decide(reject, 'reject'), { ok: true });
  f.unavailable.clear();
  assert.deepEqual(await f.decide(add, 'add'), { ok: true });
  f.text(second, 'next', '2026-12-01T00:00:00.000Z', 'Version two');
  const [updated] = await f.candidates();
  assert.equal(updated.id, add.id);
  assert.equal(updated.sha256, hash('Version two'));
  assert.deepEqual(await f.decide(add, 'add'), { ok: true });
  assert.deepEqual(await f.decide(updated, 'add'), { ok: true });
  assert.deepEqual(await f.candidates(), []);
});

test('missing, changed and invalid material in the fixed manifest is terminal', async (t) => {
  const f = fixture(t);
  f.db.prepare('INSERT INTO invitee (invitee_id, accepted_at) VALUES (?, ?)').run(input.personId, accepted);
  f.status('first', latest);
  const missing = '1111111111111111', changed = '2222222222222222', invalid = '3333333333333333';
  for (const id of [missing, changed, invalid]) f.text(id, 'first', latest, 'Fixture');
  const key = (id) => 'text/first/' + input.personId + '/' + id + '.txt';
  f.objects.delete(key(missing));
  f.objects.set(key(changed), new Uint8Array([1, 2, 3]));
  f.objects.set(key(invalid), new Uint8Array([255]));
  f.db.prepare('UPDATE person_social_text SET sha256 = ? WHERE source_id = ?').run(hash(new Uint8Array([255])), invalid);
  const first = await f.merge();
  assert.equal(first.text.failed, 3);
  assert.equal(first.pending, 0);
  f.objects.set(key(missing), new TextEncoder().encode('Fixture'));
  assert.deepEqual(await f.merge(), first);
  assert.equal(f.posts.length, 0);
});

test('an operator-only manifest stays private until the accepted invitation is linked', async (t) => {
  const f = fixture(t);
  f.db.prepare('INSERT INTO invitee (invitee_id, accepted_at) VALUES (?, ?)').run(input.personId, accepted);
  await f.merge({ manual: true });
  f.text('1111111111111111', 'later', later, 'After acceptance');
  assert.deepEqual(await f.candidates(), []);
  await f.merge();
  assert.equal((await f.candidates()).length, 1);
  assert.equal(f.posts.length, 0);
});

test('platforms read in separate runs are all merged, with one preferred avatar by platform order', async (t) => {
  const f = fixture(t);
  const home = 'https://example.test/home', x = 'https://x.com/fixture';
  const face = (mark) => ({ bytes: jpeg(mark), mime: 'image/jpeg', ext: 'jpg', w: 300, h: 300, avatar: true, how: 'name' });
  await saveCrawlResult(f.env, { person_id: input.personId, platform: 'homepage', url: home, run_id: 'pages-run' }, {
    records: [{ kind: 'page', text: 'Homepage text', url: home }], images: [face(1)],
  }, Date.parse(before));
  await saveCrawlResult(f.env, { person_id: input.personId, platform: 'x', url: x, run_id: 'x-run' }, {
    records: [{ kind: 'post', text: 'An X post', url: `${x}/status/1`, posted_at: before }], images: [{ ...face(2), how: 'api' }],
  }, Date.parse(latest));
  // a later failed homepage read keeps the earlier one
  await saveCrawlResult(f.env, { person_id: input.personId, platform: 'homepage', url: home, run_id: 'retry-run' }, { reason: 'rate_limited' }, Date.parse(latest));
  f.db.prepare('INSERT INTO invitee (invitee_id, accepted_at) VALUES (?, ?)').run(input.personId, accepted);
  const result = await f.merge();
  assert.equal(result.text.added, 2);
  assert.deepEqual(f.posts.filter(({ body }) => body.sources).map(({ body }) => body.sources[0].text).sort(), ['An X post', 'Homepage text']);
  const avatars = f.posts.filter(({ path }) => /\/avatar\//.test(path));
  assert.equal(avatars.length, 1);
  assert.equal(avatars[0].headers.get('x-crawl-sha256'), hash(jpeg(1)));
});

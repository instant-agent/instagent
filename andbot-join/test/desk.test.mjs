// The cloud desktop (11-01): TikTok jobs go to the Desk container instead of the headless browser; a desk that does not
// start puts the job back, and its sites are read in the headless browser for the rest of the run (11-02).
import test from 'node:test';
import assert from 'node:assert/strict';
import { runReader, deskDiag, DESK_SITES, readerSites, fakeRead } from '../reader-cf.js';

const cookies = JSON.stringify({ tiktok: [{ name: 'sessionid', value: 'fixture', domain: '.tiktok.com' }], x: [{ name: 'auth_token', value: 'fixture' }] });

function fakeDesk({ wake = async () => ({ ok: true }), answer = { text: 'name: someone', title: 'someone | TikTok', works: [] } } = {}) {
  const calls = [];
  return {
    calls,
    getByName: (name) => ({
      wake: async () => { calls.push(['wake', name]); return wake(); },
      fetch: async (request) => { calls.push(['fetch', request.url, await request.json()]); return new Response(JSON.stringify(answer), { status: 200, headers: { 'content-type': 'application/json' } }); },
    }),
  };
}

test('TikTok is read on the desk', () => {
  assert.deepEqual(DESK_SITES, ['tiktok']);
});

test('a desk that does not start puts the job back and is not waited for again this run; the queue goes on', async () => {
  const job = { draft: 'd1', iid: 'i1', version: 1, site: 'tiktok', url: 'https://www.tiktok.com/@someone' };
  const queue = { leased: 0, unleased: [], async giveUp() { return []; }, async lease() { return this.leased++ ? { job: null } : { job }; }, async unlease(...a) { this.unleased.push(a); } };
  const DESK = fakeDesk({ wake: async () => { throw new Error('no instance'); } });
  const env = { READER_COOKIES: cookies, DESK, DRAFT: { idFromName: (n) => n, get: () => queue }, BROWSER: null };
  const out = await runReader(env, { lanes: 1, idleMs: 0 });
  assert.deepEqual(queue.unleased, [['d1', 'i1', 1]]);
  // the next lease (here: nothing left) is still asked for, and the desk is not started twice
  assert.equal(queue.leased, 2);
  assert.match(out.log[0].error, /^desk: no instance/);
  assert.deepEqual(DESK.calls.map((c) => c[0]), ['wake']);
});

test('the desk check reads one page with that site\'s cookies and reports chars, works and a preview', async () => {
  const now = Math.floor(Date.now() / 1000);
  const DESK = fakeDesk({ answer: { text: 'name: someone', title: 'someone | TikTok', works: [{ url: 'https://www.tiktok.com/@someone/video/7400000000000000001', date: now - 86400, text: 'a recent video' }] } });
  const r = await deskDiag({ READER_COOKIES: cookies, DESK }, 'https://www.tiktok.com/@someone', 'tiktok');
  assert.equal(r.works, 1);
  assert.ok(r.chars > 'name: someone'.length, 'the works are folded into the text');
  assert.match(r.preview, /a recent video/);
  const [, url, body] = DESK.calls.find((c) => c[0] === 'fetch');
  assert.equal(url, 'http://desk/read');
  assert.equal(body.site, 'tiktok');
  assert.deepEqual(body.cookies.map((c) => c.name), ['sessionid']);
});

test('a wall on the desk comes back as a challenge, and no desk binding is said plainly', async () => {
  const r = await deskDiag({ READER_COOKIES: cookies, DESK: fakeDesk({ answer: { challenge: true } }) }, 'https://www.tiktok.com/@someone', 'tiktok');
  assert.equal(r.challenge, true);
  assert.deepEqual(await deskDiag({}, 'https://www.tiktok.com/@someone', 'tiktok'), { error: 'no_desk' });
});

test('a second try goes the other road: the desk for a headless site, the headless browser for TikTok; a first try stays', async () => {
  const run = async (job) => {
    const queue = { leased: 0, finished: [], results: [], async giveUp() { return []; }, async lease() { return this.leased++ ? { job: null } : { job }; },
      async finish(...a) { this.finished.push(a); }, async unlease() {}, async pause() {}, async readerResult(iid, r) { this.results.push(r); return { ok: true }; } };
    const DESK = fakeDesk({ answer: { text: 'X profile of someone, '.repeat(20), title: 'someone / X', works: [] } });
    const env = { READER_COOKIES: cookies, DESK, DRAFT: { idFromName: (n) => n, get: () => queue }, BROWSER: null };
    return { out: await runReader(env, { lanes: 1, idleMs: 0 }), DESK };
  };
  const x2 = await run({ draft: 'd1', iid: 'i1', version: 1, site: 'x', url: 'https://x.com/someone', tries: 2 });
  assert.equal(x2.out.log[0].desk, true);
  assert.equal(x2.out.log[0].second, true);
  assert.deepEqual(x2.DESK.calls.find((c) => c[0] === 'fetch')[2].cookies.map((c) => c.name), ['auth_token']);
  // a first try of X and a second try of TikTok want the headless browser (none here, so the job is put back)
  for (const job of [{ site: 'x', url: 'https://x.com/someone', tries: 1 }, { site: 'tiktok', url: 'https://www.tiktok.com/@someone', tries: 2 }]) {
    const r = await run({ draft: 'd1', iid: 'i1', version: 1, ...job });
    assert.equal(r.DESK.calls.length, 0);
    assert.match(r.out.log[0].error, /^browser:/);
  }
});

test('lanes read different sites at the same time; one site waits its turn', async () => {
  const jobs = [{ draft: 'a', iid: '1', site: 'tiktok' }, { draft: 'b', iid: '1', site: 'tiktok' }, { draft: 'c', iid: '1', site: 'xiaoyuzhou' }];
  let open = 0, most = 0;
  const queue = { leased: [], async giveUp() { return []; }, async finish() {}, async unlease() {}, async pause() {}, async readerResult() { return { ok: true }; },
    async lease() { const taken = new Set(this.leased.map((j) => j.site)); const job = jobs.find((j) => !this.leased.includes(j) && !taken.has(j.site)); if (job) this.leased.push(job); return { job: job || null, soon: jobs.length - this.leased.length }; } };
  const DESK = { getByName: () => ({ wake: async () => ({}), fetch: async () => { open++; most = Math.max(most, open); await new Promise((r) => setTimeout(r, 30)); open--; return new Response(JSON.stringify({ text: 'a profile, '.repeat(30), title: 't', works: [] })); } }) };
  const env = { READER_COOKIES: cookies, DESK, DRAFT: { idFromName: (n) => n, get: () => queue }, BROWSER: null };
  const out = await runReader(env, { lanes: 3, idleMs: 5, runMs: 2000 });
  assert.equal(most, 1, 'only tiktok goes to the desk here; xiaoyuzhou wants the headless browser (none in this test)');
  assert.equal(out.log.filter((l) => l.desk && l.ok).length, 1, 'the second tiktok waited: the queue never hands out one site twice at once');
});

test('the load test reader opens nothing and sends no cookie: every site, made-up pages, failures now and then', async () => {
  const env = { READER_FAKE: '1', READER_COOKIES: cookies };
  assert.ok(readerSites(env).includes('linkedin') && readerSites(env).includes('xiaohongshu'));
  let opened = 0;
  const queue = { leased: 0, results: [], async giveUp() { return []; }, async lease() { return this.leased++ ? { job: null } : { job: { draft: 'a', iid: '1', site: 'x', url: 'https://x.com/lt' } }; },
    async finish() {}, async unlease() {}, async pause() {}, async readerResult(iid, r) { this.results.push(r); return { ok: true }; } };
  const DESK = { getByName: () => { opened++; return {}; } };
  const out = await runReader({ ...env, DESK, BROWSER: { launch() { opened++; } }, DRAFT: { idFromName: (n) => n, get: () => queue } }, { lanes: 1, idleMs: 0 });
  assert.equal(opened, 0, 'no desk, no browser');
  assert.equal(out.log.length, 1);
  const seq = [0.5, 0.05], rnd = () => seq.shift() ?? 0.5;
  assert.equal((await fakeRead({ site: 'weibo', url: 'u' }, () => 0)).challenge, true);
  assert.match((await fakeRead({ site: 'weibo', url: 'u' }, rnd)).error || '', /load test/);
});

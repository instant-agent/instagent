// 11-26 (found in PR #69): a read is finished in the queue only after the draft has its result, and a browser or page
// that comes back after its step timed out is closed instead of left open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { within } from '../reader-timeout.js';
import { runReader } from '../reader-cf.js';

const cookies = JSON.stringify({ tiktok: [{ name: 'sessionid', value: 'fixture', domain: '.tiktok.com' }] });
const desk = { getByName: () => ({ wake: async () => ({ ok: true }), fetch: async () => new Response(JSON.stringify({ text: 'a profile, '.repeat(30), title: 't', works: [] })) }) };

test('a read whose draft write fails stays in the queue; one that is saved is finished after the write', async () => {
  for (const failing of [true, false]) {
    const order = [];
    const queue = { leased: 0, async giveUp() { return []; }, async lease() { return this.leased++ ? { job: null } : { job: { draft: 'd', iid: '1', version: 1, site: 'tiktok', url: 'https://www.tiktok.com/@one' } }; },
      async finish(...a) { order.push(['finish', ...a]); }, async unlease() {}, async pause() {},
      async readerResult(iid, r) { order.push(['result', iid, !!r.text]); if (failing) throw new Error('write failed'); return { ok: true }; } };
    const out = await runReader({ READER_COOKIES: cookies, DESK: desk, DRAFT: { idFromName: (n) => n, get: () => queue }, BROWSER: null }, { lanes: 1, idleMs: 0 });
    if (failing) {
      assert.deepEqual(order.map((x) => x[0]), ['result', 'result', 'result'], 'tried a few times, never finished');
      assert.match(out.log.map((x) => x.error || '').join(' '), /result not saved: write failed/);
    } else assert.deepEqual(order, [['result', '1', true], ['finish', 'd', '1', 1]]);
  }
});

test('a given-up job is finished only once its draft has the result', async () => {
  const finished = [];
  const queue = { async giveUp() { return [{ draft: 'd', iid: '2', version: 1, site: 'x', why: 'tried' }]; }, async finish(...a) { finished.push(a); },
    async readerResult() { throw new Error('draft unavailable'); } };
  const out = await runReader({ DRAFT: { idFromName: (n) => n, get: () => queue } }, { lines: [] });
  assert.deepEqual(finished, []);
  assert.ok(out.log.every((x) => /result not saved/.test(x.error)));
});

// the timeout helper and the browser check, run against a stand-in for puppeteer
const reader = readFileSync(new URL('../reader-cf.js', import.meta.url), 'utf8');
const resourceCode = reader.slice(reader.indexOf('const close ='), reader.indexOf('// operator probe'));
const diagnostic = (puppeteer, timeoutMs) => vm.runInNewContext(`${resourceCode.replace('export ', '')}\n({ browserDiag, close })`, {
  puppeteer, within: (ms, ...args) => within(timeoutMs ?? ms, ...args),
});

test('finishing a read releases its deadline timer even when it fails', async (t) => {
  const active = new Set();
  t.mock.method(globalThis, 'setTimeout', () => { const handle = {}; active.add(handle); return handle; });
  t.mock.method(globalThis, 'clearTimeout', handle => active.delete(handle));
  for (let i = 0; i < 20; i++) await within(110000, Promise.resolve('done'), 'read');
  await assert.rejects(within(110000, Promise.reject(new Error('read failed')), 'read'), /read failed/);
  assert.equal(active.size, 0);
});

test('the browser check closes its browser when a later step fails', async () => {
  let closed = 0;
  const { browserDiag } = diagnostic({ launch: async () => ({ newPage: async () => ({ goto: async () => { throw new Error('navigation failed'); } }), close: async () => { closed++; } }), limits: async () => ({}) });
  assert.equal((await browserDiag({})).ok, false);
  assert.equal(closed, 1);
});

test('a browser that comes back after the launch timed out is closed', async () => {
  let launched, closed;
  const done = new Promise((r) => { closed = r; });
  const { browserDiag } = diagnostic({ launch: () => new Promise((r) => { launched = r; }), limits: async () => ({}) }, 0);
  assert.match((await browserDiag({})).error, /launch timed out/);
  launched({ close: async () => closed(true) });
  assert.equal(await done, true);
});

test('a page that comes back after newPage timed out is closed; one in time is kept open', async () => {
  const { close } = diagnostic({});
  let late, lateClosed = false, inTimeClosed = false;
  await assert.rejects(within(5, new Promise((r) => { late = r; }), 'newPage', close), /newPage timed out/);
  late({ close: async () => { lateClosed = true; } });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(lateClosed, true);
  const page = await within(5, Promise.resolve({ close: async () => { inTimeClosed = true; } }), 'newPage', close);
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(page && !inTimeClosed);
});

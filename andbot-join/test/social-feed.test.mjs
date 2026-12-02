import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main } from '../../relink-relay/pool/social/run.mjs';
import { feed } from '../../relink-relay/pool/social/feed.mjs';

const ids = Array.from({ length: 45 }, (_, i) => `p${900000 + i}`);
function rosterFile() {
  const dir = mkdtempSync(join(tmpdir(), 'roster-'));
  const file = join(dir, 'roster.json');
  writeFileSync(file, JSON.stringify(ids));
  return { dir, file };
}

test('enqueue --roster takes another list in its order, and still checks every id', async (t) => {
  const { dir, file } = rosterFile();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const sent = [];
  await main(['enqueue', '--run', 'fixture-run', '--roster', file, '--apply'], {
    env: { READER_KEY: 'fixture-key' },
    fetcher: async (url, init) => { const body = JSON.parse(init.body); sent.push(body.person_ids); return Response.json({ queued: body.person_ids.length, pending: 1 }); },
    log: () => {},
  });
  assert.deepEqual(sent.map((b) => b.length), [20, 20, 5]);
  assert.equal(sent[0][0], ids[0]);
  writeFileSync(file, JSON.stringify(['p1', 'not-an-id']));
  await assert.rejects(main(['enqueue', '--run', 'fixture-run', '--roster', file]), /有效且唯一/);
});

test('feed enqueues while the run stays under the cap, keeps where it got to, and starts rounds', async (t) => {
  const { dir, file } = rosterFile();
  const run = `fixture-feed-${process.pid}`;
  const state = new URL(`../../relink-relay/pool/social/out/feed-${run}.json`, import.meta.url);
  t.after(() => { rmSync(dir, { recursive: true, force: true }); if (existsSync(state)) rmSync(state); });
  let pending = 0;
  const calls = [];
  const fetcher = async (url, init) => {
    const path = new URL(url).pathname;
    calls.push(path);
    if (path.endsWith('/status')) return Response.json({ run_id: run, pending, results: [] });
    if (path.endsWith('/enqueue')) { const n = JSON.parse(init.body).person_ids.length * 4; pending += n; return Response.json({ queued: n, pending }); }
    if (path.endsWith('/run')) { const done = Math.min(pending, 40); pending -= done; return Response.json({ processed: done, failed: 0, pending }); }
    throw new Error(path);
  };
  const log = [], waits = [];
  // a cap of 100 jobs holds one batch of 20 people (80 jobs) at a time
  await feed({ run, roster: file, maxPending: 100, apply: true }, { env: { READER_KEY: 'k' }, fetcher, log: (l) => log.push(l), wait: async (ms) => waits.push(ms), rounds: 2 });
  assert.equal(JSON.parse(readFileSync(state, 'utf8')).next, 1);
  assert.deepEqual(calls.slice(0, 3), ['/join/api/crawl/status', '/join/api/crawl/enqueue', '/join/api/crawl/run']);
  const failed = { [run]: [{ person_id: ids[1], platform: 'homepage', reason: 'rate_limited' }, { person_id: ids[2], platform: 'homepage', reason: 'not_personal' }],
    [`${run}-r1`]: [{ person_id: ids[1], platform: 'homepage', reason: 'rate_limited' }] };
  const d1 = ([sql]) => [failed[/run_id='([^']+)'/.exec(sql)[1]] || []];
  const enqueued = [];
  const watch = async (url, init) => { if (new URL(url).pathname.endsWith('/enqueue')) enqueued.push(JSON.parse(init.body)); return fetcher(url, init); };
  const done = await feed({ run, roster: file, maxPending: 100, retry: true, apply: true }, { env: { READER_KEY: 'k' }, fetcher: watch, d1, log: (l) => log.push(l), wait: async (ms) => waits.push(ms) });
  assert.ok(log.some((l) => /全部 3 批入队并抓完/.test(l)));
  // only the failure that may pass is crawled again, once, as <run>-r1
  assert.deepEqual(enqueued.filter((b) => b.run_id === `${run}-r1`).map((b) => b.person_ids), [[ids[1]]]);
  assert.deepEqual([done.run, done.phase], [`${run}-r1`, 'done']);
  const out = new URL(`../../relink-relay/pool/social/out/`, import.meta.url);
  assert.equal(JSON.parse(readFileSync(new URL(`failed-${run}.json`, out), 'utf8')).length, 2);
  for (const f of [`failed-${run}.json`, `failed-${run}-r1.json`, `roster-${run}-r1.json`]) if (existsSync(new URL(f, out))) rmSync(new URL(f, out));
});

test('on production the feed only enqueues and checks back, the cron and the daily cap pace the reads', async (t) => {
  const { dir, file } = rosterFile();
  const run = `fixture-prod-${process.pid}`;
  const state = new URL(`../../relink-relay/pool/social/out/feed-${run}.json`, import.meta.url);
  t.after(() => { rmSync(dir, { recursive: true, force: true }); if (existsSync(state)) rmSync(state); });
  const paths = [];
  // production requests go through ego-browser nodejs; the stand-in answers its marker line
  const spawn = (_cmd, _args, { input }) => {
    const url = /fetch\((".*?")/.exec(input)[1], path = new URL(JSON.parse(url)).pathname;
    paths.push(path);
    const body = path.endsWith('/status') ? { pending: 0 } : { queued: 20, pending: 20 };
    return { status: 0, stdout: `JOIN_CRAWL_RESPONSE ${JSON.stringify({ status: 200, body: JSON.stringify(body) })}\n`, stderr: '' };
  };
  const waits = [];
  await feed({ run, roster: file, target: 'prod', maxPending: 40, apply: true }, { env: { READER_KEY: 'k' }, spawn, log: () => {}, wait: async (ms) => waits.push(ms), rounds: 1 });
  assert.deepEqual(paths, ['/join/api/crawl/status', '/join/api/crawl/enqueue', '/join/api/crawl/enqueue']);
  assert.deepEqual(waits, [600000]);
});

// Keeps a long crawl going (11-30, the invitees after the first 500): enqueue the roster in batches of 20 while the
// run's queue stays under --max-pending jobs. On staging it starts the next crawl round as soon as one ends instead of
// waiting for the 5-minute cron; on production the cron and the daily cap pace it, and the feed only checks every 10
// minutes. Where it got to is kept in out/feed-<run>.json, so a stopped feed picks up from there.
//
// --retry (11-30, Qi: "对于读取失败的，也记录一下，在整体任务完成后复跑一遍，看看是否可以补齐"): once the run is done, its
// failures are written to out/failed-<run>.json, and the people whose failure may pass (rate limit, login wall, empty
// page, link not opening, other) are crawled once more as run <run>-r1. A platform's latest ok run is what a merge
// takes (crawl-merge.js), so a retry that fails again never hides an earlier read.
//
//   node feed.mjs --run invitees-pub-1130 --roster out/roster-invitees-public-1130.json [--env staging|prod] [--max-pending 2400] [--retry] [--apply]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import { egoFetch, loadRoster, readerKey, request, stagingOrigin, TARGETS } from './run.mjs';
import { remote } from './report.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const BATCH = 20;
// failures a second read may fix; account_missing, not_personal, private, not_html, unrecognized stay as they are
export const RETRY_REASONS = ['other', 'rate_limited', 'empty', 'login_required', 'dead_link'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toISOString().slice(5, 19).replace('T', ' ');

export async function feed({ run, roster: file, target = 'staging', maxPending = 2400, retry = false, apply = false }, { env = process.env, fetcher = globalThis.fetch, spawn = spawnSync, d1 = remote, log = console.log, wait = sleep, rounds = Infinity } = {}) {
  if (!/^[a-z\d][a-z\d_-]{0,60}$/i.test(run || '')) throw new Error('需要有效的 --run');
  if (!Object.hasOwn(TARGETS, target)) throw new Error('--env 必须是 prod 或 staging');
  const perPerson = TARGETS[target].platforms.length;
  const origin = target === 'prod' ? TARGETS.prod.origin : stagingOrigin(env.JOIN_STAGING_ORIGIN || TARGETS.staging.origin);
  const stateFile = join(HERE, 'out', `feed-${run}.json`);
  let state = { next: 0, phase: 'main', run, roster: file };
  try { state = { ...state, ...JSON.parse(readFileSync(stateFile, 'utf8')) }; } catch { /* first start */ }
  let ids = loadRoster(state.roster).ids;
  const save = () => writeFileSync(stateFile, JSON.stringify(state), { mode: 0o600 });
  if (!apply) { log(`[dry-run] ${state.run}（${target}）: ${ids.length} 人，${Math.ceil(ids.length / BATCH)} 批，从第 ${state.next + 1} 批开始，队列上限 ${maxPending} 个任务${retry ? '，跑完后复跑可重试的失败' : ''}`); return state; }
  mkdirSync(join(HERE, 'out'), { recursive: true });
  const key = readerKey(env, target);
  const send = target === 'prod' ? (url, options) => egoFetch(spawn, url, options) : fetcher;
  const call = (path, method, body) => request(send, `${origin}${path}`, method, body, key, target);
  let failures = 0;
  for (let round = 0; round < rounds; round++) {
    try {
      const total = Math.ceil(ids.length / BATCH);
      const status = await call(`/join/api/crawl/status?run_id=${state.run}`, 'GET');
      let pending = status.pending;
      while (state.next < total && pending + BATCH * perPerson <= maxPending) {
        const person_ids = ids.slice(state.next * BATCH, (state.next + 1) * BATCH);
        const r = await call('/join/api/crawl/enqueue', 'POST', { run_id: state.run, person_ids });
        state.next++;
        save();
        pending += r.queued;
      }
      if (state.next >= total && pending === 0) {
        log(`${stamp()} ${state.run}: 全部 ${total} 批入队并抓完`);
        const failed = failedOf(d1, state.run);
        writeFileSync(join(HERE, 'out', `failed-${state.run}.json`), JSON.stringify(failed, null, 1), { mode: 0o600 });
        const again = [...new Set(failed.filter((f) => RETRY_REASONS.includes(f.reason)).map((f) => f.person_id))];
        log(`${stamp()} ${state.run}: 失败 ${failed.length} 项（${new Set(failed.map((f) => f.person_id)).size} 人），可复跑 ${again.length} 人，名单在 out/failed-${state.run}.json`);
        if (!retry || state.phase === 'retry' || !again.length) { state.phase = 'done'; save(); return state; }
        const rosterFile = join(HERE, 'out', `roster-${run}-r1.json`);
        writeFileSync(rosterFile, JSON.stringify(again), { mode: 0o600 });
        state = { next: 0, phase: 'retry', run: `${run}-r1`, roster: rosterFile };
        save();
        ids = again;
        log(`${stamp()} 开始复跑：run ${state.run}，${again.length} 人`);
        continue;
      }
      if (target === 'prod') {
        log(`${stamp()} ${state.run}：已入队 ${state.next}/${total} 批，待处理 ${pending}`);
        failures = 0;
        await wait(600_000);
        continue;
      }
      const r = await call('/join/api/crawl/run', 'POST');
      log(`${stamp()} ${state.run} 批次 ${state.next}/${total}，待处理 ${pending}，本轮 ${r.busy ? '与 cron 撞上，稍后再试' : `处理 ${r.processed} 失败 ${r.failed}`}`);
      failures = 0;
      // every site keeps its own pace (20 s a page per host, GitHub and Bluesky included), so a round that read nothing
      // waits for the next page to come due instead of asking again at once
      if (r.busy || r.paused) await wait(r.paused ? 600_000 : 30_000);
      else if (!r.processed) await wait(20_000);
    } catch (error) {
      failures++;
      log(`${stamp()} 出错（第 ${failures} 次）：${error.message}`);
      if (failures >= 10) throw new Error('连续 10 次出错，已停止；先用 run.mjs status 核对进度再重启');
      await wait(60_000);
    }
  }
  return state;
}

// a run's failed reads, from the private D1 (read only; no URLs, no text)
export function failedOf(d1, run) {
  if (!/^[a-z\d][a-z\d_-]{0,63}$/i.test(run)) throw new Error('bad run');
  return d1([`SELECT person_id, platform, reason FROM person_social_status WHERE run_id='${run}' AND state='failed' ORDER BY person_id, platform`])[0];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { values } = parseArgs({ options: { run: { type: 'string' }, roster: { type: 'string' }, env: { type: 'string' }, 'max-pending': { type: 'string' }, retry: { type: 'boolean' }, apply: { type: 'boolean' } } });
  feed({ run: values.run, roster: values.roster, target: values.env || 'staging', maxPending: Number(values['max-pending']) || 2400, retry: !!values.retry, apply: !!values.apply })
    .catch((error) => { console.error(error.message); process.exitCode = 1; });
}

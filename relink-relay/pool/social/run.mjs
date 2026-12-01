import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export const TARGETS = {
  staging: { origin: 'https://andbot-join-staging.luckily-app.workers.dev', platforms: ['homepage', 'github', 'bluesky', 'huggingface'] },
  prod: { origin: 'https://api.and.bot', platforms: ['x'] },
};
const BATCH_MAX = 20;
const REQUEST_TIMEOUT = 210_000;
const RUN = /^[a-z\d][a-z\d_-]{0,63}$/i;
const PERSON = /^(?:p\d{1,24}|a[a-f\d]{1,24})$/;
const ROSTER = new URL('./first500.json', import.meta.url);
const USAGE = `用法：
  node run.mjs enqueue --run ID [--roster FILE] [--batch 20] [--ids a,b|@file] [--platforms LIST] [--from-batch N] [--batches N] [--env prod|staging] [--apply]
  node run.mjs status --run ID [--env prod|staging] [--apply]
  node run.mjs kick [--env prod|staging] [--apply]`;

function positiveInteger(value, flag, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1 || number > max) {
    throw new Error(`${flag} 必须是 1–${max} 的整数`);
  }
  return number;
}

export function stagingOrigin(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('JOIN_STAGING_ORIGIN 必须是有效的 HTTPS origin'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('JOIN_STAGING_ORIGIN 只接受 HTTPS origin');
  }
  if (['api.and.bot', 'aie.and.bot', 'lab.and.bot'].includes(url.hostname.replace(/\.$/, ''))) {
    throw new Error('JOIN_STAGING_ORIGIN 指向生产 Join，请设置 staging 入口');
  }
  return url.origin;
}

export function readerKey(env, target) {
  let key;
  try { key = (env.READER_KEY || readFileSync(env.READER_KEY_FILE || join(homedir(), `.config/relink/join_reader_key_${target}`), 'utf8')).trim(); }
  catch { throw new Error(`无法读取 ${target} reader key，请检查 READER_KEY_FILE 或默认文件的路径和权限`); }
  if (!key || !/^[\x21-\x7e]+$/.test(key)) throw new Error(`请提供有效的 ${target} READER_KEY 或 READER_KEY_FILE`);
  return key;
}

export function egoFetch(spawn, url, { method, body, headers }) {
  const dir = mkdtempSync(join(tmpdir(), 'join-reader-'));
  try {
    const keyFile = join(dir, 'key');
    writeFileSync(keyFile, headers['x-reader-key'], { mode: 0o600 });
    const script = `
      (async () => {
        const key = require('node:fs').readFileSync(${JSON.stringify(keyFile)}, 'utf8');
        const options = ${JSON.stringify({ method, body, redirect: 'manual' })};
        options.headers = { 'x-reader-key': key };
        if (options.body) options.headers['content-type'] = 'application/json';
        options.signal = AbortSignal.timeout(${REQUEST_TIMEOUT});
        const response = await fetch(${JSON.stringify(url)}, options);
        console.log('JOIN_CRAWL_RESPONSE ' + JSON.stringify({ status: response.status, body: response.ok ? await response.text() : null }));
      })().catch(() => { process.exitCode = 1; });
    `;
    const result = spawn('ego-browser', ['nodejs'], {
      input: script, encoding: 'utf8', timeout: REQUEST_TIMEOUT + 10_000,
    });
    if (result.status !== 0) throw new Error('ego-browser nodejs failed');
    const marker = 'JOIN_CRAWL_RESPONSE ';
    const line = `${result.stdout}\n${result.stderr}`.split('\n').find((entry) => entry.startsWith(marker));
    if (!line) throw new Error('ego-browser nodejs returned no response');
    const response = JSON.parse(line.slice(marker.length));
    return new Response(response.body, { status: response.status });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function request(fetcher, url, method, body, key, target) {
  const headers = { 'x-reader-key': key };
  if (body) headers['content-type'] = 'application/json';
  let response;
  try {
    response = await fetcher(url, {
      method, headers, redirect: 'manual', signal: AbortSignal.timeout(REQUEST_TIMEOUT),
      ...(body && { body: JSON.stringify(body) }),
    });
  } catch (error) {
    const code = error?.cause?.code;
    const detail = typeof code === 'string' && /^[A-Z_0-9]+$/.test(code) ? `（${code}）` : '';
    throw new Error(`无法访问 ${target}${detail}，${target === 'prod' ? '请确认 ego-browser nodejs 已安装并可运行。' : ''}，请检查公司网络、DNS、TLS 或代理。请求可能已到达，先查 status 再决定是否重试`);
  }
  if (!response.ok) {
    let hint = `请检查 ${target} Worker 和网络`;
    if (response.status >= 300 && response.status < 400) hint = `入口要求重定向，请核对 ${target} 入口或公司代理`;
    if ([401, 403].includes(response.status)) hint = `请核对 ${target} READER_KEY、入口和公司网络拦截页`;
    if (response.status === 404) hint = `请核对 ${target} 路由、部署版本和 CRAWL / PRIV 绑定`;
    if (response.status === 409) hint = '队列可能已满，请用 status 检查进度';
    throw new Error(`HTTP ${response.status}，${hint}`);
  }
  try { return await response.json(); }
  catch { throw new Error(`${target} 返回了非 JSON 响应或响应中断，请检查公司代理和入口，并先核对 status`); }
}

export function loadRoster(file) {
  const raw = JSON.parse(readFileSync(file ? new URL(file, pathToFileURL(`${process.cwd()}/`)) : ROSTER, 'utf8'));
  if (!Array.isArray(raw)) throw new Error(`${file || 'first500.json'} 必须是 JSON 数组`);
  return { name: file || 'first500.json', ids: raw.map((entry) => typeof entry === 'string' ? entry : entry?.person_id) };
}

export async function main([command, ...args], { env = process.env, fetcher = globalThis.fetch, spawn = spawnSync, log = console.log } = {}) {
  if (command === '--help' || args.includes('--help')) return log(USAGE);
  const options = { apply: { type: 'boolean' }, env: { type: 'string' } };
  if (command === 'enqueue' || command === 'status') options.run = { type: 'string' };
  else if (command !== 'kick') throw new Error(USAGE);
  if (command === 'enqueue') {
    for (const name of ['batch', 'platforms', 'from-batch', 'batches', 'ids', 'roster']) options[name] = { type: 'string' };
  }
  let values;
  try { ({ values } = parseArgs({ args, options })); }
  catch { throw new Error(USAGE); }
  if (options.run && !RUN.test(values.run ?? '')) throw new Error('需要有效的 --run');

  const target = values.env ?? 'staging';
  if (!Object.hasOwn(TARGETS, target)) throw new Error('--env 必须是 prod 或 staging');
  const { origin: defaultOrigin, platforms: allowed } = TARGETS[target];
  let plans = [{ path: '/join/api/crawl/run', method: 'POST' }];
  if (command === 'status') plans = [{ path: `/join/api/crawl/status?run_id=${values.run}`, method: 'GET' }];
  if (command === 'enqueue') {
    const platforms = (values.platforms ?? allowed.join(',')).split(',');
    if (platforms.length !== allowed.length || !allowed.every((platform) => platforms.includes(platform))) {
      throw new Error(`${target} Worker 配置抓取 ${allowed.join(',')}，入队接口不支持覆盖平台`);
    }
    const size = positiveInteger(values.batch ?? String(BATCH_MAX), '--batch', BATCH_MAX);
    // --roster FILE (11-30, the invitees after the first 500): a JSON array of person_ids or of {person_id}, in the order
    // to crawl; without it the first 500 as before
    const roster = loadRoster(values.roster);
    const all = roster.ids;
    if (!all.length || all.some((id) => typeof id !== 'string' || !PERSON.test(id)) || new Set(all).size !== all.length
      || (!values.roster && all.length !== 500)) {
      throw new Error(`${roster.name} 必须包含${values.roster ? '' : ' 500 个'}有效且唯一的 person_id`);
    }
    // --ids a,b,c or --ids @file (JSON array or one id per line): only these people, kept in roster order; each must be
    // on the roster, so the run never reaches beyond the 500 (11-30: X first on the 31 with a verified X link)
    let ids = all;
    if (values.ids !== undefined) {
      const raw = values.ids.startsWith('@') ? readFileSync(values.ids.slice(1), 'utf8') : values.ids;
      const trimmed = raw.trim();
      const picked = trimmed.startsWith('[') ? JSON.parse(trimmed) : trimmed.split(/[\s,]+/).filter(Boolean);
      const wanted = new Set(picked);
      const unknown = [...wanted].filter((id) => !all.includes(id));
      if (!wanted.size || unknown.length) throw new Error(`--ids 必须是名单内的 person_id${unknown.length ? `，不在名单：${unknown.slice(0, 5).join(',')}` : ''}`);
      ids = all.filter((id) => wanted.has(id));
    }
    const total = Math.ceil(ids.length / size);
    const first = positiveInteger(values['from-batch'] ?? '1', '--from-batch', total);
    const count = positiveInteger(values.batches ?? String(total - first + 1), '--batches', total - first + 1);
    plans = Array.from({ length: count }, (_, index) => {
      const batch = first + index;
      const person_ids = ids.slice((batch - 1) * size, batch * size);
      return { path: '/join/api/crawl/enqueue', method: 'POST', body: { run_id: values.run, person_ids }, label: `批次 ${batch}/${total}（${person_ids.length} 人，run=${values.run}）` };
    });
  }

  const origin = target === 'prod' ? defaultOrigin : stagingOrigin(env.JOIN_STAGING_ORIGIN || defaultOrigin);
  if (!values.apply) {
    for (const { method, path, label } of plans) log(`[dry-run] ${method} ${origin}${path}${label ? ` ${label}` : ''}`);
    return;
  }

  const key = readerKey(env, target);
  const send = target === 'prod' ? (url, options) => egoFetch(spawn, url, options) : fetcher;
  for (const { method, path, body, label } of plans) {
    try {
      const result = await request(send, `${origin}${path}`, method, body, key, target);
      if (label && (!Number.isInteger(result?.queued) || !Number.isInteger(result?.pending))) {
        throw new Error('入队回执格式异常，请先核对 status');
      }
      log(label ? `${label} queued=${result.queued} pending=${result.pending}` : JSON.stringify(result, null, 2).replaceAll(key, '[redacted]'));
    } catch (error) {
      throw new Error(`${label ? `${label}：` : ''}${error.message}`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

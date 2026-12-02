import * as logging from '../../relink-relay/live/observability.js';
import test from 'node:test';
import { loadJoinWorker } from './support/worker-vm.mjs';
import { LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity } from '../sites.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { sayAims, aimsText, MAX_AIMS } from '../aims.js';
import { draftIdentityProof, handleIdentityProof, persistOwnerBinding, completedBuildProof, persistOwnerStateIndex, safeOwnerState, handleOwnerState } from '../identity-proof.js';
import { webcrypto } from 'node:crypto';

// a person's own service (checkAgent) and their <handle>.and.bot address (attachDomain), against a fake network
const stateSource = await readFile(new URL('../draft-state.js', import.meta.url), 'utf8');
let net = async () => new Response('', { status: 404 });
const calls = [];
const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger("fixture", "vm"), LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity,
  sayAims, aimsText, MAX_AIMS, draftIdentityProof, handleIdentityProof, persistOwnerBinding, completedBuildProof, persistOwnerStateIndex, safeOwnerState, handleOwnerState, crypto: webcrypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Blob, AbortSignal, console, setTimeout, clearTimeout,
  DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, Container: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
  profileOf: () => null, feishuToken: () => null, SITES: {}, strFromU8: bytes => new TextDecoder().decode(bytes),
  fetch: async (url, init = {}) => { calls.push([init.method || 'GET', String(url), init.body]); return net(String(url), init); },
});
context.ReliableDraft = vm.runInContext(`(() => { ${stateSource.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
const { checkAgent, attachDomain } = loadJoinWorker(context, '{ checkAgent, attachDomain }');

// the join API checks the address, then the relay (which signs every call) sends the one-time code
const CARD = 'https://agent.example/.well-known/agent-card.json';
const relayCalls = [];
const relay = (answer) => ({ RELAY: { fetch: async (req) => { relayCalls.push([req.method, new URL(req.url).pathname, await req.json()]); return new Response(JSON.stringify(answer)); } }, OPS_KEY: 'k' });

test('an A2A card goes to the relay to be checked, and its answer comes back', async () => {
  relayCalls.length = 0;
  const r = await checkAgent(relay({ ok: true, url: 'https://agent.example/a2a', protocol: 'a2a', name: 'Agent' }), { card_url: CARD }, 'someone');
  assert.equal(r.ok, true); assert.equal(r.protocol, 'a2a');
  assert.deepEqual(relayCalls[0], ['POST', '/admin/endpoint-check', { card_url: CARD, handle: 'someone' }]);
});

test('any protocol the relay speaks is checked by URL and protocol', async () => {
  relayCalls.length = 0;
  for (const protocol of ['openai-chat', 'sse-text', 'andbot/0']) await checkAgent(relay({ ok: true }), { url: 'https://api.example/chat', protocol }, '');
  assert.deepEqual(relayCalls.map(([, , b]) => b.protocol), ['openai-chat', 'sse-text', 'andbot/0']);
});

test('a refusal from the relay is passed on as it is', async () => {
  assert.equal((await checkAgent(relay({ error: 'code_not_returned', said: 'hi' }), { card_url: CARD }, '')).error, 'code_not_returned');
});

test('plain http, and.bot hosts and empty input never reach the relay', async () => {
  relayCalls.length = 0;
  const env = relay({ ok: true });
  assert.equal((await checkAgent(env, { card_url: 'http://agent.example/card.json' }, '')).error, 'bad_url');
  assert.equal((await checkAgent(env, { card_url: 'https://someone.and.bot/.well-known/agent-card.json' }, '')).error, 'bad_url');
  assert.equal((await checkAgent(env, { url: 'not a url', protocol: 'sse-text' }, '')).error, 'bad_url');
  assert.equal((await checkAgent(env, {}, '')).error, 'bad_url');
  assert.equal(relayCalls.length, 0);
});

const ENV = { CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'acc', CF_ZONE_ID: 'zone' };
const ok = (result) => new Response(JSON.stringify({ success: true, result }));

test('a free handle gets its address on the relay', async () => {
  calls.length = 0;
  net = async (url, init) => init.method === 'PUT' ? ok({}) : ok([]);
  assert.match(await attachDomain(ENV, 'zhou-ke'), /接上了 zhou-ke\.and\.bot/);
  const put = calls.find(([m]) => m === 'PUT');
  assert.deepEqual(JSON.parse(put[2]), { hostname: 'zhou-ke.and.bot', service: 'relink-relay', zone_id: 'zone', environment: 'production' });
});

test('a host held by another Worker, a host with its own DNS record, or a reserved name is never touched', async () => {
  calls.length = 0;
  net = async (url) => url.includes('workers/domains') ? ok([{ hostname: 'zhou-ke.and.bot', service: 'tabbit-gateway' }]) : ok([]);
  assert.match(await attachDomain(ENV, 'zhou-ke'), /别的服务占用/);
  net = async (url) => url.includes('dns_records') ? ok([{ type: 'CNAME' }]) : ok([]);
  assert.match(await attachDomain(ENV, 'zhou-ke'), /已有记录/);
  for (const h of ['tabbit', 'saas-fallback', 'relay-cn', 'lab', 'login']) assert.match(await attachDomain(ENV, h), /不能做地址/);
  assert.equal(calls.filter(([m]) => m === 'PUT').length, 0);
  assert.match(await attachDomain({}, 'zhou-ke'), /未配置/);
});

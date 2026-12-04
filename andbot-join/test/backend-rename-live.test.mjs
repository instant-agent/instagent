import * as logging from '../../relink-relay/live/observability.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { handleDomain } from "../hosts.js";
import { shownAlias } from '../../relink-relay/live/handles.js';

// A live bot's new handle, said in the chat: andbot-join asks the relay (/admin/rename, the bot's id and the
// contact asking; only the map of shown names changes there), then attaches the new domain. A name any bot goes or
// went by is never free for a new build; the review page shows a live bot by the name it goes by now.
const source = await readFile(new URL('../worker.js', import.meta.url), 'utf8');
const context = vm.createContext({ handleDomain, ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger("fixture", "vm"), crypto: webcrypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Headers, console, JSON });
const cut = (from, to) => { const a = source.indexOf(from), b = source.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return source.slice(a, b); };
const part = [cut('const HANDLE = /^[a-z]', '\n'), cut('async function handleFree(env, h) {', 'const CODE_CHARS'), cut('async function attachDomain(env, h) {', '// this contact\'s own draft')].join('\n');
const { handleFree, renameLive, shownOf } = vm.runInContext(`(() => { ${part}; return { handleFree, renameLive, shownOf }; })()`, context);

function env({ map = null, relay = { ok: true, id: 'tester', from: 'tester', handle: 'mingke' } } = {}) {
  const kv = new Map([['dir', [{ handle: 'tester' }, { handle: 'example-person' }]], ...map ? [['handles', map]] : []]), calls = [];
  return { calls, RL: { get: async (k) => kv.get(k) ?? null }, OPS_KEY: 'k',
    RELAY: { fetch: async (req) => { calls.push({ url: req.url, body: await req.json() }); return new Response(JSON.stringify(typeof relay === 'function' ? relay() : relay)); } } };
}

test('a name a bot goes or went by is not free for a new build; nobody renamed: as before', async () => {
  const e = env({ map: { shown: { tester: 'mingke' }, byShown: { mingke: 'tester', mkl: 'tester' } } });
  assert.equal(await handleFree(e, 'mingke'), false);
  assert.equal(await handleFree(e, 'mkl'), false);
  assert.equal(await handleFree(e, 'tester'), false);
  assert.equal(await handleFree(e, 'fresh'), true);
  assert.equal(await handleFree(env(), 'fresh'), true);
  assert.equal(await handleFree(env(), 'example-person'), false);
  assert.equal(await handleFree(env(), 'qa-sim-0001'), false, 'the test accounts\' prefix is never free for a real build');
  assert.equal(await shownOf(e, 'tester'), 'mingke');
  assert.equal(await shownOf(e, 'example-person'), 'example-person');
  assert.equal(await shownOf(env(), 'tester'), 'tester');
});

test('renameLive asks the relay with the id and the contact, then the address; refusals come back as they are', async () => {
  const e = env();
  e.SITE_DOMAIN = 'agents.example';
  const r = await renameLive(e, { id: 'tester', to: 'Mingke.agents.example', contact: 'web-lf6e296104ea269' });
  assert.deepEqual(e.calls, [{ url: 'https://relay/admin/rename', body: { id: 'tester', to: 'mingke', contact: 'web-lf6e296104ea269' } }]);
  assert.equal(r.ok, true);
  assert.equal(r.renamed, true);
  assert.equal(r.handle, 'mingke');
  assert.equal(r.id, 'tester');
  // no Cloudflare token in the test: the address step says so and the rename stands
  assert.match(r.domain, /CF_API_TOKEN/);
  for (const error of ['handle_taken', 'not_owner', 'not_found']) assert.equal((await renameLive(env({ relay: { error } }), { id: 'tester', to: 'mingke', contact: 'c' })).error, error);
  assert.equal((await renameLive(env({ relay: { error: 'boom' } }), { id: 'tester', to: 'mingke', contact: 'c' })).error, 'rename_failed');
  const bad = env();
  assert.equal((await renameLive(bad, { id: 'tester', to: 'x', contact: 'c' })).error, 'bad_handle');
  assert.equal(bad.calls.length, 0);
  // the same name again: nothing new, no address
  const same = await renameLive(env({ relay: { ok: true, id: 'tester', from: 'mingke', handle: 'mingke', same: true } }), { id: 'tester', to: 'mingke', contact: 'c' });
  assert.equal(same.renamed, false);
});

test('im/handle: a live bot (current, or the draft saying live) is renamed; the review page shows the name it goes by', () => {
  assert.match(source, /if \(current\) return json\(await renameLive\(env, \{ id: current, to: handle, contact \}\)\);/);
  assert.match(source, /if \(r\.error === "live"\) return json\(\{ draft: id, \.\.\.\(await renameLive\(env, \{ id: r\.handle, to: handle, contact \}\)\) \}\);/);
  assert.match(source, /return \{ handle: await shownOf\(this\.env, meta\.build\.handle\), free: false, fixed: true \};/);
  // the draft that built it is not touched: no renamed, no build.handle written here
  assert.doesNotMatch(source, /meta\.build\.handle = to/);
});

test('a bot folded into another (the relay\'s /admin/fold): its handle is never free for a new build, out of the directory too', async () => {
  // @presetbot folded into @ownbot; the directory no longer lists @presetbot, the name map keeps it as @ownbot's
  const { map } = shownAlias({ shown: {}, byShown: {} }, 'presetbot', 'ownbot');
  const kv = new Map([['dir', [{ handle: 'ownbot' }]], ['handles', map]]), e = { RL: { get: async (k) => kv.get(k) ?? null } };
  assert.equal(await handleFree(e, 'presetbot'), false);
  assert.equal(await handleFree(e, 'ownbot'), false);
  assert.equal(await shownOf(e, 'ownbot'), 'ownbot', 'the bot it folded into keeps its own name');
  assert.equal(await handleFree({ RL: { get: async (k) => k === 'dir' ? [{ handle: 'ownbot' }] : null } }, 'presetbot'), true, 'without the map the name would be free');
});

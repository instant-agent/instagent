import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const relay = fileURLToPath(new URL('../../relink-relay/live/', import.meta.url));
const keys = ['mk_' + '1'.repeat(24), 'mk_' + '2'.repeat(24)];

async function fixture(t, peer, mode = 'on') {
  const directory = await mkdtemp(join(tmpdir(), 'a2a-conversation-'));
  const options = {
    modules: true, modulesRoot: relay, scriptPath: relay + 'index.js',
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }], compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
    durableObjects: { CONTACT: { className: 'ContactThread', useSQLite: true }, PERSON: { className: 'PersonAgent', useSQLite: true } },
    kvNamespaces: ['RL'],
    bindings: { A2A_CONTEXT: mode, OPS_KEY: 'fixture-ops' },
    outboundService: async (req) => {
      assert.equal(new URL(req.url).hostname, 'peer.test');
      const { id, params } = await req.json();
      return Response.json({ jsonrpc: '2.0', id, result: {
        kind: 'message', role: 'agent', ...await peer(params, new URL(req.url).pathname),
      } });
    },
  };
  const start = () => new Miniflare({
    kvPersist: join(directory, 'kv'), durableObjectsPersist: join(directory, 'do'),
    workers: [
      { ...options, serviceBindings: { BIO_LLM: 'model' } },
      { name: 'model', compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11', modules: true, script: `
        import { WorkerEntrypoint } from 'cloudflare:workers';
        export default class extends WorkerEntrypoint {
          chat() { return { ok: true, text: 'fixture' }; }
          chatStream() { return new Response('Snapshot answer.\\0END:stop').body; }
        }` },
    ],
  });
  let runtime = start();
  t.after(async () => { await runtime.dispose(); await rm(directory, { recursive: true, force: true }); });
  const kv = await runtime.getKVNamespace('RL');
  const people = await runtime.getDurableObjectNamespace('PERSON');
  const profile = { handle: 'rowan', name: 'Rowan', sourceIndex: [] };
  await people.get(people.idFromName('rowan')).patchProfile(profile);
  await kv.put('dir', JSON.stringify([profile]));
  await kv.put('policies', JSON.stringify({ rowan: { rules: [{ to: '*', open: 'all' }] } }));
  for (const [i, key] of keys.entries()) await kv.put('mcpkey:' + key, JSON.stringify({ contact: 'web-s' + String(i + 1).repeat(12) }));
  async function endpoint(path) {
    const db = await runtime.getKVNamespace('RL');
    await db.put('endpoint:rowan', JSON.stringify({ protocol: 'a2a', url: 'https://peer.test' + path }));
  }
  await endpoint('/first');
  async function ask(text, contextId, key = keys[0], messageId = crypto.randomUUID(), status = 200) {
    const response = await runtime.dispatchFetch('https://relay.and.bot/a2a/rowan', {
      method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: messageId, method: 'message/send',
        params: { message: { role: 'user', messageId, contextId, parts: [{ kind: 'text', text }] } } }),
    });
    assert.equal(response.status, status);
    return response.json();
  }
  async function policy(open) {
    const response = await runtime.dispatchFetch('https://relay.and.bot/admin/policy/rowan', {
      method: 'PUT', headers: { 'x-relay-key': 'fixture-ops', 'content-type': 'application/json' },
      body: JSON.stringify({ rules: [{ to: '*', open }] }),
    });
    assert.equal(response.status, 200);
  }
  async function reset() {
    const ns = await runtime.getDurableObjectNamespace('CONTACT');
    await ns.get(ns.idFromName('web-s111111111111|enam')).reset(true);
  }
  async function restart() {
    await runtime.dispose();
    runtime = start();
    await runtime.ready;
  }
  async function inviteOnlyTarget() {
    const db = await runtime.getKVNamespace('RL');
    await db.put('nodes', JSON.stringify(['neurips-2026']));
    await db.put('node:neurips-2026:members', JSON.stringify([{ handle: 'rowan' }]));
    await restart();
  }
  return { ask, endpoint, policy, reset, restart, inviteOnlyTarget };
}

const parts = (text) => [{ kind: 'text', text }];
const histories = (params) => params.metadata['https://and.bot/ext/v0'].ext['https://and.bot/ext/v0'].history;

test('a peer-issued context continues across HTTP calls and stays scoped to caller, thread and endpoint', async (t) => {
  const received = [];
  const { ask, endpoint, restart } = await fixture(t, (p) => {
    received.push(p);
    return { contextId: p.message.contextId || 'peer-' + received.length, parts: parts('peer answer') };
  });
  const first = await ask('first', undefined, keys[0], 'first-message');
  const id = first.result?.contextId;
  assert.ok(id, 'Relay returns a public conversation ID on the first turn');
  await restart();
  assert.equal((await ask('first', undefined, keys[0], 'first-message')).result?.contextId, id);
  assert.equal((await ask('follow-up', id)).result?.contextId, id);
  await ask('another caller', id, keys[1]);
  await ask('another thread', 'other');
  await endpoint('/replacement');
  await ask('replacement peer', id);
  assert.deepEqual(received.map((p) => p.message.contextId), [undefined, 'peer-1', undefined, undefined, undefined]);
  assert.ok(received.every((p) => histories(p).length === 0));
});

test('overlapping turns, permission changes and a reset cannot mix conversations', { timeout: 15000 }, async (t) => {
  const started = Promise.withResolvers(), release = Promise.withResolvers();
  const received = [];
  const { ask, policy, reset } = await fixture(t, async (p) => {
    received.push(p);
    if (received.length === 1) { started.resolve(); await release.promise; }
    return { parts: parts('private fixture answer') };
  });
  const first = ask('waiting', 'thread');
  try {
    await started.promise;
    assert.match((await ask('overlap', 'thread')).error?.message || '', /in progress/);
    assert.equal(received.length, 1);
    await reset();
  } finally { release.resolve(); }
  await first;
  await ask('after reset', 'thread');
  await policy('summary');
  await ask('after scope changed', 'thread');
  assert.deepEqual(received.map(histories), [[], [], []]);
  const envelope = received.at(-1).metadata['https://and.bot/ext/v0'];
  assert.equal(envelope.ext['https://and.bot/ext/v0'].grant.level, 'summary');
});

test('a personal key outside the invite-only event cannot resume a previous conversation', async (t) => {
  let deliveries = 0;
  const { ask, inviteOnlyTarget } = await fixture(t, () => { deliveries++; return { parts: parts('open answer') }; });
  await ask('hello', 'known-thread');
  await inviteOnlyTarget();
  const denied = await ask('follow-up', 'known-thread', keys[0], 'after-change', 403);
  assert.equal(denied.error.code, -32003);
  assert.equal(deliveries, 1);
});

test('a peer without context IDs receives prior turns and a repeated message is answered once', async (t) => {
  const received = [];
  const { ask } = await fixture(t, (p) => {
    received.push(p);
    return { parts: parts(received.length === 1 ? 'blue room' : 'continued') };
  });
  await ask('Meet at poster 47', 'client-thread', keys[0], 'm1');
  const again = await ask('Meet at poster 47', 'client-thread', keys[0], 'm1');
  assert.equal(again.result?.parts[0].text, 'blue room');
  await ask('Which room?', 'client-thread');
  assert.equal(received.length, 2);
  assert.deepEqual(histories(received[1]), [
    { role: 'user', text: 'Meet at poster 47' }, { role: 'assistant', text: 'blue room' },
  ]);
  assert.ok(received[1].message.parts[0].text.includes('blue room'));
  await ask('new caller', 'client-thread', keys[1]);
  assert.deepEqual(histories(received[2]), []);
});

test('switching off A2A continuity keeps one-shot forwarding', async (t) => {
  const received = [];
  const { ask } = await fixture(t, (p) => { received.push(p); return { contextId: 'peer-1', parts: parts('ok') }; }, 'off');
  await ask('first', 'old-client');
  await ask('second', 'old-client');
  assert.deepEqual(received.map((p) => [p.message.contextId, histories(p)]), [[undefined, []], [undefined, []]]);
});

test('a reset starts fresh at a deduplicating peer, including after a Worker restart', async (t) => {
  const answers = new Map(), deliveries = [];
  const { ask, reset, restart } = await fixture(t, ({ message }) => {
    deliveries.push(message.messageId);
    if (!answers.has(message.messageId)) answers.set(message.messageId, 'reply to ' + message.parts[0].text);
    return { parts: parts(answers.get(message.messageId)) };
  });
  const askFirst = (question) => ask(question, 'same-thread', keys[0], 'first');
  assert.equal((await askFirst('old')).result?.parts[0].text, 'reply to old');
  await reset();
  await restart();
  const fresh = await askFirst('fresh');
  assert.equal(fresh.result?.parts[0].text, 'reply to fresh');
  assert.equal(new Set(deliveries).size, 2);
  await restart();
  assert.deepEqual((await askFirst('fresh')).result, fresh.result);
  assert.equal(deliveries.length, 2);
});

test('a delayed retry after another turn replays the first answer without contacting the peer again', async (t) => {
  const received = [];
  const { ask, restart } = await fixture(t, (p) => {
    received.push(p);
    return { parts: parts('answer ' + received.length) };
  });
  const first = await ask('First?', 'thread', keys[0], 'm1');
  await ask('Second?', 'thread', keys[0], 'm2');
  await restart();
  const retry = await ask('First?', 'thread', keys[0], 'm1');
  assert.equal(retry.result?.parts[0].text, 'answer 1');
  assert.equal(retry.result.messageId, first.result.messageId);
  assert.match((await ask('Different?', 'thread', keys[0], 'm1')).error?.message || '', /already used/);
  assert.equal(received.length, 2);
  await ask('Third?', 'thread', keys[0], 'm3');
  assert.deepEqual(histories(received[2]).map((m) => m.text), ['First?', 'answer 1', 'Second?', 'answer 2']);
});

test('a snapshot answer survives peer recovery and restart with the same public receipt', async (t) => {
  const received = [];
  const { ask, restart } = await fixture(t, (p) => {
    received.push(p);
    return { parts: parts(received.length === 2 ? '' : 'Peer answer.') };
  });
  const first = await ask('First peer turn', undefined, keys[0], 'm1');
  const id = first.result.contextId;
  const snapshot = await ask('Fallback turn', id, keys[0], 'm2');
  assert.equal(snapshot.error, undefined);
  assert.equal(snapshot.result?.parts[0].text, 'Snapshot answer.');
  assert.equal(snapshot.result.parts[1].data.answered_by, 'snapshot');
  await restart();
  assert.deepEqual((await ask('Fallback turn', id, keys[0], 'm2')).result, snapshot.result);
  const fresh = await ask('Another peer turn', id, keys[0], 'm3');
  assert.equal(fresh.result?.parts[1].data.answered_by, 'endpoint');
  assert.equal(received.length, 3);
  assert.deepEqual(histories(received[2]).map((m) => m.text), ['First peer turn', 'Peer answer.']);
});

test('the four-message replay window keeps delivery receipts when large replies exhaust its byte budget', async (t) => {
  let deliveries = 0;
  const { ask } = await fixture(t, () => {
    deliveries++;
    return { parts: parts('字'.repeat(7000)) };
  });
  for (const id of ['one', 'two', 'three', 'four']) await ask(id, 'large', keys[0], id);
  assert.match((await ask('one', 'large', keys[0], 'one')).error?.message || '', /delivered/);
  assert.equal((await ask('four', 'large', keys[0], 'four')).result?.parts[0].text, '字'.repeat(7000));
  assert.equal(deliveries, 4);
});

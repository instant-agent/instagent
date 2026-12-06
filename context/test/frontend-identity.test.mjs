import test from 'node:test';
import assert from 'node:assert/strict';
import { createIdentityRestorer } from '../site/join/identity.mjs';

const draft = { id: '1234567890abcdef', token: '1'.repeat(32) };
const meta = { build: { state: 'done', handle: 'alice' } };
function fixture(fetchImpl, storage = new Map()) {
  const messages = [], calls = [], successes = [], failures = [];
  const restorer = createIdentityRestorer({
    storage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    onStatus: message => messages.push(message),
    onSuccess: proof => successes.push(proof), onFailure: error => failures.push(error),
    fetchImpl(url, options) { calls.push({ url, options }); return fetchImpl(url, options); },
  });
  return { restorer, messages, calls, successes, failures };
}

test('completed draft restoration is single flight and reports real progress and success', async () => {
  let resolve;
  const h = fixture(url => url.endsWith('/session')
    ? new Promise(done => { resolve = done; })
    : Response.json({ ok: true, principal: { handle: 'alice' } }));
  await h.restorer.restore(draft, { build: { state: 'running' } });
  assert.equal(h.calls.length, 0);
  const pending = h.restorer.restore(draft, meta);
  await h.restorer.restore(draft, meta);
  assert.equal(h.calls.length, 1);
  assert.match(h.messages.at(-1), /正在核验/);
  resolve(Response.json({ ok: true, principal: { handle: null } }));
  await pending;
  assert.equal(h.calls.length, 2);
  assert.deepEqual(JSON.parse(h.calls[1].options.body), { draftId: draft.id, token: draft.token });
  assert.match(h.messages.at(-1), /@alice/);
});

test('identity success is structured, matches the bot and cannot redeem again through an explicit retry', async () => {
  const h = fixture(() => Response.json({ ok: true, principal: { handle: 'alice' } }));
  await h.restorer.restore(draft, meta, 7);
  assert.deepEqual(h.successes, [{ draftId: draft.id, handle: 'alice', context: 7 }]);
  await h.restorer.retry(draft, meta, 7);
  assert.equal(h.calls.length, 1); assert.equal(h.successes.length, 1);
});

test('a mismatched restored bot never emits identity success', async () => {
  const h = fixture(url => Response.json({ ok: true, principal: { handle: url.endsWith('/session') ? null : 'another-bot' } }));
  await h.restorer.restore(draft, meta);
  assert.equal(h.successes.length, 0); assert.equal(h.failures.length, 1);
  assert.match(h.messages.at(-1), /尚未核验/);
});

test('a late proof-exchange response cannot signal success after disposal or a draft change', async () => {
  for (const dispose of [false, true]) {
    let release;
    const h = fixture(url => url.endsWith('/session') ? Response.json({ ok: true, principal: { handle: null } }) : new Promise(resolve => { release = resolve; }));
    const pending = h.restorer.restore(draft, meta);
    for (let i = 0; i < 20; i++) await Promise.resolve();
    assert.equal(typeof release, 'function');
    if (dispose) h.restorer.destroy(); else await h.restorer.restore(null, null);
    release(Response.json({ ok: true, principal: { handle: 'alice' } })); await pending;
    assert.equal(h.successes.length, 0); assert.equal(h.failures.length, 0);
    if (dispose) { await h.restorer.restore(draft, meta); assert.equal(h.calls.length, 2); }
  }
});

test('an already bound browser does not redeem a proof again or overwrite another bot', async () => {
  for (const handle of ['alice', 'other']) {
    const h = fixture(() => Response.json({ ok: true, principal: { handle } }));
    await h.restorer.restore(draft, meta);
    assert.equal(h.calls.length, 1);
    assert.match(h.messages.at(-1), handle === 'alice' ? /@alice/ : /其他 bot/);
  }
});

test('failed identity request keeps the completed bot state and does not retry on every poll', async () => {
  const h = fixture(() => Response.json({ error: 'temporarily_unavailable' }, { status: 503 }));
  await h.restorer.restore(draft, meta);
  await h.restorer.restore(draft, meta);
  assert.equal(h.calls.length, 1);
  assert.match(h.messages.at(-1), /bot 已创建.*尚未核验/);
  assert.equal(meta.build.state, 'done');
});

test('late session responses cannot restore or update a draft after disconnect or disposal', async () => {
  for (const dispose of [false, true]) {
    let resolve;
    const h = fixture(() => new Promise(done => { resolve = done; }));
    const pending = h.restorer.restore(draft, meta);
    if (dispose) h.restorer.destroy(); else await h.restorer.restore(null, null);
    resolve(Response.json({ ok: true, principal: { handle: null } }));
    await pending;
    assert.equal(h.calls.length, 1);
    assert.equal(h.messages.length, 1);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simEnabled } from '../../relink-relay/live/network/sim-clock.js';
import * as connection from '../../relink-relay/live/network/connection.js';

// Two web reads share a log. Insert a new knock just after the first read of it.
const source = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const handler = source.slice(source.indexOf('async function publicConn('), source.indexOf('__name(publicConn,'));
function fixture(receipt = {}, lines = [], { opened = 0, legacy = false } = {}) {
  let seq = 1, skip = [], reads = 0, directoryReads = 0, onPoll, pending = 0, peak = 0;
  const rows = Array.from({ length: opened }, (_, i) => ({ id: 'alice|peer' + i, seq, state: 'open', dir: 'in' }));
  const lineReads = [];
  const log = { async cevRead() { reads++; return { seeded: true, seq, items: [...rows], skip: [...skip] }; } };
  const thread = { async connWebAct() { return receipt; }, async connPollMark() { onPoll?.(); onPoll = null; } };
  const deps = {
    CHAT_CORS: {}, validIdentityWrite: () => true, webPrincipal: async () => ({ contact: 'web-abcdef' }),
    handlesLoad: async () => {}, vouchBind: async () => {}, connWho: async () => ({ pk: 'alice' }),
    connContactOf: async () => 'web-abcdef', connThread: () => thread,
    doStub: (_binding, name) => name.startsWith('conn|') ? {
      connLines: async since => lines.filter(l => l.id > since),
      async connLineState(by, detail) {
        lineReads.push({ name, by, detail });
        peak = Math.max(peak, ++pending);
        await Promise.resolve();
        pending--;
        return legacy ? { unread: 0 } : { unread: 1, latest: 2, read: 1 };
      },
    } : log,
    pageHandles: x => x, simEnabled,
    cevItem: async (_env, item) => item, ...connection,
  };
  const route = new Function(...Object.keys(deps), handler + '\nreturn publicConn;')(...Object.values(deps));
  const env = { CONN_SYNC: 'on', RL: { async get() { directoryReads++; return []; } } };
  return {
    say: async () => (await route(new Request('https://fixture.invalid/conn/act', {
      method: 'POST', body: JSON.stringify({ act: 'say', handle: 'bob', text: 'First' }),
    }), env, '/act')).json(),
    read: async (since, withUnread = false) => (await route(new Request('https://fixture.invalid/conn?since=' + since + (withUnread ? '&unread=1' : '')), env, '')).json(),
    insertDuringRead() { onPoll = () => { rows.push({ id: 'alice|b', seq: ++seq, state: 'wait', dir: 'in' }); }; },
    setSkip(list) { skip = list; seq++; },
    get calls() { return { reads, directoryReads }; },
    get projections() { return { lineReads, peak }; },
  };
}

test('a knock arriving during a poll comes back on the next cursor', async () => {
  const f = fixture();
  f.insertDuringRead();
  const first = await f.read(1), next = await f.read(first.cursor);
  assert.deepEqual(first.items, []);
  assert.equal(first.badge, 0);
  assert.deepEqual(next.items.map(x => x.id), ['alice|b']);
  assert.equal(next.badge, 1);
  assert.equal(next.cursor, '2');
});

test('unchanged polls use one log snapshot and no directory lookup', async () => {
  const f = fixture();
  for (let i = 0; i < 20; i++) assert.deepEqual((await f.read(1)).items, []);
  assert.deepEqual(f.calls, { reads: 20, directoryReads: 0 });
});

test('opt-in polls read each single pair once with bounded concurrency and ask for previews only for changed rows', async () => {
  const f = fixture({}, [], { opened: 13 });
  const first = await f.read(0, true), next = await f.read(first.cursor, true);
  assert.equal(Object.keys(first.unread).length, 13);
  assert.deepEqual(next.items, []);
  assert.deepEqual(next.unread, first.unread);
  assert.deepEqual(f.calls, { reads: 2, directoryReads: 1 });
  const { lineReads, peak } = f.projections;
  assert.equal(peak, 6);
  for (const [detail, reads] of [['full', lineReads.slice(0, 13)], ['summary', lineReads.slice(13)]]) {
    assert.equal(reads.length, 13);
    assert.equal(new Set(reads.map(x => x.name)).size, 13);
    assert.ok(reads.every(x => x.by === 'alice' && x.detail === detail));
  }
  const previousObject = fixture({}, [], { opened: 1, legacy: true });
  assert.deepEqual((await previousObject.read(0, true)).unread, {}, 'an unversioned object cannot confirm a zero');
});

test('a second device receives Later and Undo on the next changed cursor', async () => {
  const f = fixture(), first = await f.read(0);
  f.setSkip(['b']);
  const later = await f.read(first.cursor);
  assert.deepEqual(later.skip, ['b']);
  f.setSkip([]);
  assert.deepEqual((await f.read(later.cursor)).skip, []);
});

test('a private message receipt belongs to this write even after another device writes to the pair', async () => {
  const lines = [{ id: 7, at: 100, by: 'alice', text: 'First' }, { id: 8, at: 101, by: 'alice', text: 'Second' }];
  const receipt = { pair: 'alice|bob', kind: 'sent' };
  const own = await fixture({ ...receipt, lineId: 7 }, lines).say();
  assert.deepEqual(own.msg, { id: 7, at: 100, by: 'me', text: 'First' });
  for (const lineId of [undefined, 6]) {
    const missing = await fixture({ ...receipt, lineId }, lines).say();
    assert.equal(missing.kind, 'sent');
    assert.equal(missing.msg, undefined);
  }
});

test('the pair history and the sender receive the same outcome for queued, held, or immediate delivery', async () => {
  const methods = source.slice(source.indexOf('  async connTell('), source.indexOf('  async connShare('));
  for (const [via, expected] of [['queued', 'held'], ['held_no_test', 'held'], ['held', 'held'], ['live', 'sent'], ['imessage', 'sent'], ['quiet', null]]) {
    const history = [], pair = {
      connGet: async () => ({ state: 'open' }), connSaid: async () => {},
      async connLine(by, text, kind) { history.push({ by, text, kind }); return history.length; },
    };
    const deps = { connPair: () => 'alice|bob', doStub: () => pair, connSafety: async () => ({ abuse: 0 }),
      connZh: async () => false, connVia: async () => 'test', connPush: async () => via };
    const thread = new Function(...Object.keys(deps), 'return ({' + methods + '});')(...Object.values(deps));
    Object.assign(thread, { env: { RL: { get: async () => [] } }, ctx: { storage: { get: async () => null, put: async () => {} } }, keepSaid: async () => {} });
    let receipt;
    const spoken = [];
    await thread.connTell({ pk: 'alice', handle: 'alice' }, 'bob', 'First', false, word => spoken.push(word), r => { receipt = r; });
    if (expected === null) {
      assert.equal(receipt, undefined);
      assert.deepEqual(history, []);
      assert.deepEqual(spoken, ['Not sent.']);
      continue;
    }
    assert.deepEqual(history, [{ by: 'alice', text: 'First', kind: expected }], via);
    assert.equal(receipt.kind, expected, via);
    assert.equal(receipt.lineId, 1, via);
    await thread.connTell({ pk: 'alice', handle: 'alice' }, 'bob', 'Second', false, word => spoken.push(word));
    assert.match(spoken[0], expected === 'held' ? /next time/ : /^Sent to/, via);
  }
});

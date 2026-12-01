import test from 'node:test';
import assert from 'node:assert/strict';
import { ConnectionPair } from '../../relink-relay/live/network/connection.js';

function fixture() {
  const data = new Map(), events = [];
  const storage = {
    get: async key => structuredClone(data.get(key)),
    put: async (key, value) => data.set(key, structuredClone(value)),
    getAlarm: async () => null, setAlarm: async () => {},
  };
  return { pair: new ConnectionPair(storage, async event => events.push(event)), events };
}

test('accepting a withdrawn old card leaves the pair closed', async () => {
  const { pair, events } = fixture();
  await pair.knock('alice', 'bob', 'fixture', {});
  await pair.respond('alice', 'withdraw');
  const result = await pair.respond('bob', 'accept');
  assert.equal(result.unchanged, true);
  assert.equal((await pair.get()).state, 'closed');
  assert.equal(events.filter(x => x.what === 'open').length, 0);
});

test('accepting an expired card must not create a connection', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { pair, events } = fixture();
  await pair.knock('alice', 'bob', 'fixture', {}, null, 1000);
  now += 1001;
  const result = await pair.respond('bob', 'accept');
  assert.equal(result.expired, true);
  assert.equal((await pair.get()).state, 'knock');
  assert.equal(events.filter(x => x.what === 'open').length, 0);
});

test('repeated accept changes the pair and records connection only once', async () => {
  const { pair, events } = fixture();
  await pair.knock('alice', 'bob', 'fixture', {});
  await pair.respond('bob', 'accept');
  const again = await pair.respond('bob', 'accept');
  assert.equal(again.unchanged, true);
  assert.equal((await pair.get()).state, 'open');
  assert.equal(events.filter(x => x.what === 'open').length, 1);
});

test('the expiry boundary rejects acceptance but legacy records without expires remain compatible', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { pair } = fixture();
  await pair.knock('alice', 'bob', 'fixture', {}, null, 1000);
  now += 1000;
  assert.equal((await pair.respond('bob', 'accept')).expired, true);
  const legacy = await pair.get();
  delete legacy.expires;
  await pair.storage.put('c', legacy);
  assert.equal((await pair.respond('bob', 'accept')).c.state, 'open');
});

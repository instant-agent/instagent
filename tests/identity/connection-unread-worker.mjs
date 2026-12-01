// Local-only workerd entrypoint. It runs the real Relay and SQLite DOs with fixture KV and no outbound access.
import assert from 'node:assert/strict';
import worker, { ContactThread, IdentityRegistry, PersonAgent } from './runtime-worker.mjs';
export { ContactThread, IdentityRegistry, PersonAgent };

const origin = 'https://lab.and.bot';
const values = new Map();
export const fixtureKv = {
  async fetch(request) {
    const key = decodeURIComponent(new URL(request.url).pathname.slice(1));
    if (request.method === 'PUT') {
      values.set(key, await request.text());
      return new Response(null);
    }
    return values.has(key) ? new Response(values.get(key)) : new Response(null, { status: 404 });
  },
};

export const blockedOutbound = {
  fetch() { throw new Error('The Mutual fixture blocks outbound access'); },
};

async function run(env) {
  const f = {
    putKV: (key, value) => env.RL.put(key, value),
    thread(name, op, ...args) {
      const object = env.CONTACT_REAL.get(env.CONTACT_REAL.idFromName(name));
      return object[op](...args);
    },
    http(path, { method = 'GET', cookie, body, headers = {} } = {}) {
      return worker.fetch(new Request(origin + path, {
        method,
        headers: {
          ...(method !== 'GET' ? { origin, 'content-type': 'application/json', 'x-andbot-request': '1' } : {}),
          ...(cookie ? { cookie } : {}),
          ...headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }), env);
    },
  };
  const alice = 'fixture-alice', bob = 'fixture-bob', outsider = 'fixture-outsider';
  const id = [alice, bob].sort().join('|'), pair = 'conn|' + id;
  const headers = { 'x-test-real-contact': '1', origin, 'x-andbot-request': '1' };
  async function session(handle, device = 1) {
    const reply = await f.http('/identity/session', { method: 'POST', body: {} });
    assert.equal(reply.status, 200);
    const { principal } = await reply.json();
    await f.putKV('owner:' + principal.contact, handle);
    if (device === 1) await f.putKV('ownerc:' + handle, principal.contact);
    return reply.headers.get('set-cookie').split(';', 1)[0];
  }
  const aliceCookie = await session(alice), bobCookie = await session(bob);
  const aliceOtherDevice = await session(alice, 2), outsiderCookie = await session(outsider);
  const get = (path, cookie, auth = headers) => f.http('/__test/relay' + path, { cookie, headers: auth });
  async function body(response, status = 200) {
    assert.equal(response.status, status, await response.clone().text());
    return response.json();
  }
  const poll = (since = '', cookie = aliceCookie) => get('/conn?unread=1&since=' + since, cookie).then(body);
  const thread = (cookie = aliceCookie) => get('/conn/thread?unread=1&handle=' + bob, cookie).then(body);
  async function say(text) {
    return body(await f.http('/__test/relay/conn/act', {
      method: 'POST', cookie: bobCookie, headers, body: { act: 'say', handle: alice, text },
    }));
  }

  await f.putKV('dir', JSON.stringify([{ handle: alice, name: 'Alice Fixture' }, { handle: bob, name: 'Bob Fixture' }]));
  await f.thread(pair, 'connKnock', bob, alice, 'Fixture knock', { handle: bob, name: 'Bob Fixture' });
  await f.thread(pair, 'connSet', alice, 'accept');
  assert.equal((await say('Schedule question')).msg.id, 1);
  const initial = await poll();
  assert.equal(initial.badge, 0);
  assert.equal(initial.items.find(item => item.id === id).unread, 1);
  assert.deepEqual(initial.unread, { [id]: { count: 1, latest: 1, read: 0 } });

  assert.equal((await get('/conn?unread=1', aliceCookie, {})).status, 403);
  assert.equal((await get('/conn?unread=1')).status, 401);
  assert.equal((await get('/conn/thread?unread=1&handle=' + bob)).status, 401);
  const unrelated = await thread(outsiderCookie);
  assert.deepEqual(unrelated.items, []);
  assert.equal(unrelated.unread, undefined);
  assert.deepEqual((await poll('', outsiderCookie)).unread, {});
  assert.equal((await poll(initial.cursor)).unread[id].count, 1, 'background poll and rejected reads do not mark the message');

  assert.equal((await say('Poster question')).msg.id, 2);
  const delta = await poll(initial.cursor);
  assert.equal(delta.cursor, initial.cursor);
  assert.deepEqual(delta.items, []);
  assert.deepEqual(delta.unread[id], { count: 2, latest: 2, read: 0 });
  await f.thread(pair, 'failNextConnectionLineState');
  assert.deepEqual((await poll(initial.cursor)).unread, {}, 'projection failure omits the pair');
  assert.deepEqual((await poll(initial.cursor)).unread[id], delta.unread[id]);
  await f.thread(pair, 'failNextConnectionLineState');
  const failedFull = await poll();
  assert.deepEqual(failedFull.unread, {});
  assert.equal(failedFull.items.find(item => item.id === id).unread, undefined);

  const legacyPoll = await body(await get('/conn', aliceCookie));
  assert.equal(legacyPoll.unread, undefined);
  assert.equal(legacyPoll.items.find(item => item.id === id).unread, 2);
  await f.thread('conn|' + [alice, outsider].sort().join('|'), 'connKnock', outsider, alice, 'Separate knock', { handle: outsider });
  const beforeRead = await poll(initial.cursor);
  assert.equal(beforeRead.badge, 1);
  assert.deepEqual(Object.keys(beforeRead.unread), [id]);
  const read = await thread(aliceOtherDevice);
  assert.deepEqual(read.items.map(item => item.id), ['note', 1, 2]);
  assert.deepEqual(read.unread, { id, count: 0, latest: 2, read: 2 });
  const afterRead = await poll(beforeRead.cursor);
  assert.equal(afterRead.cursor, beforeRead.cursor);
  assert.equal(afterRead.badge, 1);
  assert.deepEqual(afterRead.unread[id], { count: 0, latest: 2, read: 2 });

  assert.equal((await say('One more line')).msg.id, 3);
  const oldReader = await body(await get('/conn/thread?handle=' + bob, aliceCookie));
  assert.equal(oldReader.unread, undefined);
  assert.equal(oldReader.items.at(-1).id, 3);
  assert.deepEqual((await poll(beforeRead.cursor)).unread[id], { count: 0, latest: 3, read: 3 });
}

export default { test: (_controller, env) => run(env) };

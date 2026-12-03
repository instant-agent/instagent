// A web turn still being answered, and where its reply waits when the page went away (11-28: a refresh during an answer
// showed "没连上" and the answer came a minute later, or never on another browser of the same person)
import test from 'node:test';
import assert from 'node:assert/strict';
import { webTurnBegin, webTurnEnd, webTurnBusy, webBusy, WEB_TURN_KEY, WEB_TURN_MS } from '../../relink-relay/live/instant/web-turn.js';
import { streamWebChat } from '../../relink-relay/live/instant/web-chat-stream.js';

function storage() {
  const m = new Map();
  return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } };
}

test('a turn is busy from its begin to its own end; a later turn on the same chat is not ended by the earlier one', async () => {
  const st = storage();
  assert.equal(await webTurnBusy(st, 1000), false);
  await webTurnBegin(st, 'a', 1000);
  assert.equal(await webTurnBusy(st, 2000), true);
  await webTurnBegin(st, 'b', 1500);
  await webTurnEnd(st, 'a');
  assert.equal(await webTurnBusy(st, 2000), true, 'the second turn still runs');
  await webTurnEnd(st, 'b');
  assert.equal(await webTurnBusy(st, 2000), false);
  assert.equal(st.m.has(WEB_TURN_KEY), false);
});

test('a note older than the limit (a Worker cut off before it ended the turn) is not busy', async () => {
  const st = storage();
  await webTurnBegin(st, 'a', 0);
  assert.equal(await webTurnBusy(st, WEB_TURN_MS - 1), true);
  assert.equal(await webTurnBusy(st, WEB_TURN_MS), false);
});

test('busy is read on this chat, then on the web chat the same person last wrote from', async () => {
  const running = new Set();
  const deps = (over = {}) => ({
    busyOn: async (c) => running.has(c),
    personOf: async (c) => (c.startsWith('web-sfix') ? 'fixture-person' : null),
    lastContactOf: async () => 'web-sfixa',
    ...over,
  });
  assert.equal(await webBusy(deps(), 'web-sfixb'), false);
  running.add('web-sfixa');
  assert.equal(await webBusy(deps(), 'web-sfixa'), true, 'its own turn');
  assert.equal(await webBusy(deps(), 'web-sfixb'), true, 'another browser of the same person');
  assert.equal(await webBusy(deps(), 'web-gvisitor'), false, 'a visitor is not anyone else');
  assert.equal(await webBusy(deps({ lastContactOf: async () => 'wxkf:fixture' }), 'web-sfixb'), false, 'a chat app is not asked');
  assert.equal(await webBusy(deps({ personOf: async () => { throw new Error('kv down'); } }), 'web-sfixb'), false);
  assert.equal(await webBusy(deps({ busyOn: async () => { throw new Error('object reset'); } }), 'web-sfixa'), false);
});

test('the turn ends only after its missed reply is kept', async (t) => {
  t.mock.method(console, 'error', () => {});
  const order = [];
  let work;
  const { promise: left, resolve: leave } = Promise.withResolvers();
  const response = streamWebChat({ waitUntil(p) { work = p; } }, {
    text: 'Example question', staging: false, headers: {},
    run: async () => { await left; return { reply: 'The full answer' }; },
    onMissedReply: async (reply) => { await new Promise((r) => setTimeout(r, 5)); order.push(['kept', reply]); },
    onError: async () => {},
    onDone: async () => { order.push(['done']); },
  });
  const reader = response.body.getReader();
  await reader.read();
  await reader.cancel();
  leave();
  await work;
  assert.deepEqual(order, [['kept', 'The full answer'], ['done']]);
});

test('a page that stayed sees the reply and the turn still ends; a failing end does not break the stream', async (t) => {
  t.mock.method(console, 'error', () => {});
  let work, ended = 0;
  const response = streamWebChat({ waitUntil(p) { work = p; } }, {
    text: 'Example question', staging: false, headers: {},
    run: async () => ({ reply: 'Answer' }),
    onMissedReply: async () => assert.fail('the page stayed'),
    onError: async () => {},
    onDone: async () => { ended++; throw new Error('object reset'); },
  });
  const lines = (await response.text()).trimEnd().split('\n').map((l) => JSON.parse(l));
  await work;
  assert.deepEqual(lines, [{ type: 'ack' }, { type: 'reply', reply: 'Answer', parts: 0 }]);
  assert.equal(ended, 1);
});

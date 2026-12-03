import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onLoopSent, sendLoopBinding } from '../../relink-relay/live/identity-im.js';

// 11-10, the user: "需要加失败的回调和补发". Loop took a message with four person cards, never fetched its pictures and
// 18 min later sent message_failed with only the message id; the relay dropped it, nothing was resent.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const fn = (name) => {
  const a = src.indexOf(`async function ${name}(`), b = src.indexOf(`__name(${name},`, a);
  return src.slice(a, b);
};

function kv(init = {}) {
  const m = new Map(Object.entries(init)), puts = [];
  return { m, puts, get: async (k, t) => { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { puts.push(k); m.set(k, v); } };
}
function harness({ store = {}, sendOk = true, duringDelay = () => {}, coordinated = true } = {}) {
  const RL = kv(store), sent = [], notes = [], acks = [];
  const claims = new Set();
  const rateHit = async (_env, key) => {
    if (!coordinated) return null;
    if (claims.has(key)) return false;
    claims.add(key);
    return true;
  };
  const delay = (resolve) => {
    duringDelay(RL, claims);
    resolve();
  };
  const fetch = async (url, o) => {
    if (String(url).includes('/status/')) return { ok: true, json: async () => ({ contact: '+15550001111' }) };
    sent.push(JSON.parse(o.body));
    return { ok: sendOk, status: sendOk ? 200 : 400, json: async () => (sendOk ? { message_id: `m${sent.length}` } : {}) };
  };
  const doStub = () => ({ ack: async (id) => acks.push(id), loopFailNote: async (f) => notes.push(f) });
  const env = { RL, LOOP_API_KEY: 'k', CONTACT: {} };
  const make = new Function('fetch', 'doStub', 'LOOP_SEND', '__name', 'onLoopSent', 'rateHit', 'setTimeout', `${fn('loopKeep')}\n${fn('loopFailed')}\nreturn { loopKeep, loopFailed };`);
  return { env, RL, sent, notes, acks, ...make(fetch, doStub, 'https://loop/send', () => {}, () => {}, rateHit, delay) };
}

test('every Loop send is kept by its message id', () => {
  assert.match(src, /messageId = j\.message_id \|\| messageId;\n\s+if \(j\.message_id\) await loopKeep\(this\.env, j\.message_id, body\);/);
  // iMessage's rich-text send keeps its id too: tests/deployment/loop-outbox.test.mjs (instant/loop.js, format.keep)
  assert.match(src, /const loopFormat = \{[^}]*keep: loopKeep \};/);
  assert.match(src, /onLoopSent\(loopKeep\);/);
  assert.match(src, /if \(ev\?\.event === "message_failed" && ev\.message_id\) ctx\.waitUntil\(loopFailed\(env, String\(ev\.message_id\), ev\.error_code\)/);
});

test('Loop binding retains confirmed media receipts and reports unconfirmed sends', async (t) => {
  const aliases = { shown: { 'fixture-old': 'fixture-new' }, byShown: { 'fixture-new': 'fixture-old' } };
  const env = { LOOP_API_KEY: 'fixture', RL: kv({ handles: JSON.stringify(aliases) }) }, receipts = [];
  const contact = '+15550001111', media = ['https://example.test/fixture.png'];
  const body = { contact, text: 'Ask @fixture-new', attachments: media };
  onLoopSent(async (receivedEnv, id, payload) => {
    assert.equal(receivedEnv, env);
    receipts.push({ id, payload });
  });
  t.after(() => onLoopSent(null));
  const provider = t.mock.method(globalThis, 'fetch', async (_url, request) => {
    assert.deepEqual(JSON.parse(request.body), body);
    return Response.json({ message_id: 'fixture-message' });
  });
  assert.equal(await sendLoopBinding(env, contact, 'Ask @fixture-old', null, media), 'fixture-message');
  provider.mock.mockImplementation(async () => new Response('fixture response'));
  assert.equal(await sendLoopBinding(env, contact, '', null, media), null);
  provider.mock.mockImplementation(async () => new Response('', { status: 429 }));
  await assert.rejects(sendLoopBinding(env, contact, '', null, media), /binding delivery status 429/);
  assert.deepEqual(receipts, [{ id: 'fixture-message', payload: body }]);
});

test('a failed message with pictures is sent again once, and the thread is told', async () => {
  const h = harness();
  const body = { contact: '+15550001111', text: '这几位的自我介绍（左右滑）', attachments: ['a.jpg', 'b.jpg'] };
  await h.loopKeep(h.env, 'x1', body);
  await h.loopFailed(h.env, 'x1');
  assert.equal(h.sent.length, 1);
  assert.deepEqual(h.sent[0], body);
  assert.deepEqual(h.acks, ['x1']);
  assert.equal(h.notes[0].resent, true);
  assert.equal(h.notes[0].pics, 2);
  // the resend failing too is not sent a third time
  await h.loopFailed(h.env, 'm1');
  assert.equal(h.sent.length, 1);
  assert.equal(h.notes[1].resent, false);
  assert.match(h.notes[1].why, /already sent again/);
});

test('not sent again when newer pictures went out, or when too old', async () => {
  const h = harness();
  const body = { contact: '+15550001111', text: 'cards', attachments: ['a.jpg'] };
  await h.loopKeep(h.env, 'x1', body);
  await new Promise((r) => setTimeout(r, 5));
  await h.loopKeep(h.env, 'x2', { ...body, attachments: ['c.jpg'] });
  await h.loopFailed(h.env, 'x1');
  assert.equal(h.sent.length, 0);
  assert.match(h.notes[0].why, /newer pictures/);

  const old = harness({ store: { 'loopsent:y': JSON.stringify({ at: Date.now() - 31 * 60e3, tries: 0, body }) } });
  await old.loopFailed(old.env, 'y');
  assert.equal(old.sent.length, 0);
  assert.match(old.notes[0].why, /too old/);
});

test('a text message is held back once anything newer went out', async () => {
  const h = harness();
  await h.loopKeep(h.env, 't1', { contact: '+15550001111', text: 'one' });
  await new Promise((r) => setTimeout(r, 5));
  await h.loopKeep(h.env, 't2', { contact: '+15550001111', text: 'two' });
  await h.loopFailed(h.env, 't2');
  assert.equal(h.sent.length, 1);
  await h.loopFailed(h.env, 't1');
  assert.equal(h.sent.length, 1);
  assert.match(h.notes[1].why, /newer messages/);
});

test('a failure not kept here finds its contact from Loop', async () => {
  const h = harness();
  await h.loopFailed(h.env, 'unknown');
  assert.deepEqual(h.acks, ['unknown']);
  assert.equal(h.sent.length, 0);
  assert.match(h.notes[0].why, /not kept/);
});

test('Loop does not resend an explicitly terminal failure', async () => {
  const h = harness();
  const body = { contact: '+15550001111', channel: 'whatsapp', text: 'Fixture message' };
  await h.loopKeep(h.env, 'failure', body);
  await h.loopFailed(h.env, 'failure', '500');
  assert.deepEqual(h.sent, []);
  assert.deepEqual(h.acks, ['failure']);
  assert.equal(h.notes[0].why, 'terminal Loop code 500');
});

test('Loop checks for a newer message after the pause and claims one resend per receipt', async () => {
  const body = { contact: '+15550001111', channel: 'whatsapp', text: 'Fixture message' };
  const latestKey = `loopout:${body.contact}`;
  const newer = harness({ duringDelay: (RL) => RL.m.set(latestKey, String(Number(RL.m.get(latestKey)) + 1)) });
  await newer.loopKeep(newer.env, 'failure', body);
  await newer.loopFailed(newer.env, 'failure');
  assert.deepEqual(newer.sent, []);
  assert.equal(newer.notes[0].why, 'newer messages went out');

  const missing = harness();
  await missing.loopKeep(missing.env, 'failure', body);
  missing.RL.m.delete(latestKey);
  await missing.loopFailed(missing.env, 'failure');
  assert.deepEqual(missing.sent, []);
  assert.equal(missing.notes[0].why, 'latest send unavailable');

  const delivered = harness({ duringDelay: (_rl, claims) => claims.add('loopretry:failure') });
  await delivered.loopKeep(delivered.env, 'failure', body);
  await delivered.loopFailed(delivered.env, 'failure');
  assert.deepEqual(delivered.sent, []);

  const replay = harness({ sendOk: false });
  await replay.loopKeep(replay.env, 'failure', body);
  await Promise.all([replay.loopFailed(replay.env, 'failure'), replay.loopFailed(replay.env, 'failure')]);
  assert.deepEqual(replay.sent, [body]);

  const unavailable = harness({ coordinated: false });
  await unavailable.loopKeep(unavailable.env, 'failure', body);
  await unavailable.loopFailed(unavailable.env, 'failure');
  assert.deepEqual(unavailable.sent, []);
  assert.equal(unavailable.notes[0].why, 'retry coordination unavailable');
});

test('an invalid inbound Loop contact cannot enter staging or register a visitor code', async () => {
  const make = new Function('secretEqual', '__name', `${fn('loopWebhook')}\nreturn loopWebhook;`);
  const webhook = make(async () => true, () => {});
  const req = new Request('http://localhost/loop', {
    method: 'POST',
    body: JSON.stringify({ event: 'message_inbound', contact: '+0', text: 'fixture #abcd' }),
  });
  const unavailable = new Proxy({}, { get() { assert.fail('invalid contact reached storage'); } });
  assert.equal((await webhook(req, { STAGING: true, RL: unavailable }, {})).status, 200);
});

test('the note tells the model it did not arrive', () => {
  const a = src.indexOf('  loopFailNote(f) {'), b = src.indexOf('  ack(id) {', a);
  const body = src.slice(a, b).replace('  loopFailNote(f) {', 'return (function (f) {').replace(/\}\s*$/, '});');
  const note = new Function(body)();
  const recs = [];
  note.call({ rec: (...x) => recs.push(x) }, { pics: 4, text: 'cards', resent: false, why: 'newer pictures went out' });
  assert.match(recs[0][2], /4 picture\(s\).*not sent again.*did not get it.*do not guess/);
});

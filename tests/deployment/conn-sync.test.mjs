// 11-24, the user's Mutual design (through main): Mutual and Message show one state of a person's connections, changed
// anywhere (web, IM, chat), read by cursor (/conn), acted on in place (/conn/act), seen once for both (/conn/seen)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ConnectionPair, ConnectionLog, connectionView as cevView, emitConnectionChange } from '../../relink-relay/live/network/connection.js';
import { streamWebChat } from '../../relink-relay/live/instant/web-chat-stream.js';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const stg = readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8');
const prod = readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8');
const who = { a: { name: 'Ann', handle: 'a', aff: 'MIT (CSAIL)' }, b: { name: 'Bo', handle: 'b', aff: 'CMU' } };

const mem = () => {
  const m = new Map();
  return { m, transaction: async (f) => f({ get: k => m.get(k), put: (k, v) => m.set(k, v) }), get: async (k) => Array.isArray(k) ? new Map(k.filter(x => m.has(x)).map(x => [x, m.get(x)])) : m.get(k), put: async (k, v) => { if (typeof k === 'object') for (const [x, y] of Object.entries(k)) m.set(x, y); else m.set(k, v); },
    list: async ({ prefix }) => new Map([...m].filter(([k]) => k.startsWith(prefix))), delete: async (k) => m.delete(k), getAlarm: async () => null, setAlarm: async () => {} };
};

test('a knock: waiting for both, the note only for the one it is to; later only on their side', () => {
  const c = { state: 'knock', from: 'a', to: 'b', note: 'hi, my email is a@x.org', who, at: 1, expires: 9e15 };
  assert.deepEqual([cevView(c, 'a').dir, cevView(c, 'a').state, cevView(c, 'a').note], ['out', 'wait', '']);
  assert.deepEqual([cevView(c, 'b').dir, cevView(c, 'b').state, cevView(c, 'b').note, cevView(c, 'b').name], ['in', 'wait', 'hi, my email is a@x.org', 'Ann']);
  assert.equal(cevView({ ...c, later: 5 }, 'b').state, 'later');
  assert.equal(cevView({ ...c, later: 5 }, 'a').state, 'wait');
  assert.equal(cevView({ ...c, match: 'm1' }, 'b').how, 'card');
  assert.equal(cevView(c, 'z'), null);
});

test('a no is never told to the asker; a withdrawal or a block leaves the list', () => {
  const base = { from: 'a', to: 'b', who, at: 1 };
  const dec = { ...base, state: 'closed', by: 'b', how: 'decline' };
  assert.equal(cevView(dec, 'b').state, 'declined');
  assert.equal(cevView(dec, 'a'), null);
  assert.equal(cevView({ ...base, state: 'closed', by: 'a', withdrawn: true }, 'b').gone, true);
  assert.equal(cevView({ ...base, state: 'blocked', by: 'b' }, 'b').gone, true);
  assert.equal(cevView({ ...base, state: 'blocked', by: 'b' }, 'a'), null);
  assert.equal(cevView({ ...base, state: 'open' }, 'a').state, 'open');
});

test('every change of a pair reaches both logs: knock, note, mutual, respond, share; the asker never hears the no', async () => {
  const logs = { a: new ConnectionLog(mem()), b: new ConnectionLog(mem()) };
  const stub = (pk) => ({ cevPut: (pair, v) => logs[pk].put(pair, v) });
  const env = { CONN_SYNC: 'on' };
  const mk = () => new ConnectionPair(mem(), async () => {}, (c, by) => emitConnectionChange(env, c, stub, by));
  let pair = mk();
  await pair.knock('a', 'b', '', who.a);
  assert.equal((await logs.b.read()).items[0].state, 'wait');
  // the asker's own knock is seen on their side; the other's is new
  assert.equal((await logs.a.read()).items[0].seen, true);
  assert.equal((await logs.b.read()).items[0].seen, false);
  await pair.knock('a', 'b', 'one line', who.a);
  assert.equal((await logs.b.read()).items[0].note, 'one line');
  const s0 = await logs.a.seq();
  await pair.respond('b', 'decline');
  assert.equal((await logs.b.read()).items[0].state, 'declined');
  assert.equal(await logs.a.seq(), s0, 'the asker\'s log does not move on a no');
  pair = mk();
  await pair.knock('b', 'a', '', who.b);
  await pair.knock('a', 'b', '', who.a);
  assert.equal((await logs.a.read()).items[0].state, 'open');
  const s1 = await logs.b.seq();
  await pair.share('a', 'email');
  assert.equal(await logs.b.seq(), s1, 'an unchanged view writes nothing');
  // off: nothing written
  const quiet = new ConnectionLog(mem());
  await new ConnectionPair(mem(), async () => {}, (c) => emitConnectionChange({}, c, () => ({ cevPut: (p, v) => quiet.put(p, v) }))).knock('a', 'b', '', who.a);
  assert.equal(await quiet.seq(), 0);
});

test('seen and notified move the cursor once; a new state resets them', async () => {
  const log = new ConnectionLog(mem());
  await log.put('a|b', cevView({ state: 'knock', from: 'a', to: 'b', who, at: 1 }, 'b'));
  assert.equal(await log.mark(['a|b'], 'seen'), 1);
  assert.equal(await log.mark(['a|b'], 'seen'), 0);
  assert.equal((await log.read()).items[0].seen, true);
  await log.put('a|b', cevView({ state: 'open', from: 'a', to: 'b', who, at: 1 }, 'b'));
  assert.equal((await log.read()).items[0].seen, false);
  assert.deepEqual(await log.skip('zed'), ['zed']);
});

test('the chat stream sends the cards before the reply and says the connections changed', async () => {
  let work;
  const res = streamWebChat({ waitUntil(p) { work = p; } }, {
    text: 'hi', staging: false, headers: {}, onMissedReply: async () => {}, onError: async () => {},
    run: async (onPart) => { await onPart('ok'); return { reply: 'ok', conn: true }; },
    beforeReply: async (r, send) => { if (r.conn) await send({ type: 'part', text: '', people: [{ id: 'a|b' }] }); },
  });
  const lines = (await res.text()).trim().split('\n').map((x) => JSON.parse(x)).filter((x) => x.type !== 'ping');
  await work;
  const i = lines.findIndex((x) => x.people), j = lines.findIndex((x) => x.type === 'reply');
  assert.ok(i > 0 && i < j);
  assert.equal(lines[j].conn, true);
});

test('the page reads, acts and marks seen; /held carries people; a want goes the chat\'s own way', () => {
  // Actual dispatch arguments and forwarding gates are covered by relay-instant-routing*.test.mjs.
  const pc = src.slice(src.indexOf('async function publicConn('), src.indexOf('__name(publicConn, '));
  assert.match(pc, /if \(env\.CONN_SYNC !== "on"\) return out\(\{ error: "off" \}, 404\)/);
  // the note goes on whole (11-29: no cut at 400 characters)
  assert.match(pc, /thread\.connWebAct\(session, act, arg, act === "want" \? String\(b\.note \|\| ""\) : ""\)/);
  assert.doesNotMatch(pc, /email|phone|contact:/);
  assert.match(src, /new ConnectionPair\(ctx\.storage, \(event\) => pulse\(env, event\), \(c, by\) => emitConnectionChange\(env, c, /);
  assert.match(src, /\.\.\.r\.conn \? \{ conn: true \} : \{\}/);
  assert.match(src, /await log\.cevMark\(fresh\.map\(\(x\) => x\.id\), "notified"\)/);
  assert.match(src, /const people = await cevFresh\(env, contact\);/);
  assert.match(src, /run: runMarked, /);
  assert.match(src, /await this\.connKnockSend\(me, to, own \|\| ctx, zh, say, false, \{ sink:/);
});

test('a wiped pair leaves both logs as a change; an unknown name falls to the directory', async () => {
  const log = new ConnectionLog(mem());
  await log.put('a|b', cevView({ state: 'open', from: 'a', to: 'b', who: { a: { name: 'Ann' } }, at: 1 }, 'a'));
  assert.equal((await log.read()).items[0].name, '');
  const s0 = await log.seq();
  assert.equal(await log.drop('a|b'), true);
  assert.equal((await log.read()).items[0].gone, true);
  assert.equal(await log.seq(), s0 + 1);
  assert.equal(await log.drop('a|b'), false);
});

test('a session claimed a moment ago reads its own log: ownerOf itself answers from the chat just bound', () => {
  // (networking's connWhoWeb, 859912c: the three call sites went back to connWho when the fallback moved into ownerOf)
  assert.ok(!src.includes('connWhoWeb'));
  assert.match(src, /const h = known === void 0 \? await ownerOf\(env, contact\)/);
  assert.match(src, /const handle = await legacyOwner\(env, contact\) \|\| await justBound\(env, contact\);/);
});

test('on in staging and production (11-30: production takes the features staging proved)', () => {
  assert.match(stg, /\nCONN_SYNC = "on"\n/);
  assert.match(prod, /\nCONN_SYNC = "on"\n/);
});

// 11-27, the user (Mutual review): accepting lets them write to the person directly, from the person sheet; the chat said
// "复制这句发给我". /conn/act {act: "say"} passes the words as "@x …" in the chat does and says what became of them.
test('words from the person sheet go the chat\'s own way and come back sent, held or not sent', async () => {
  const pc = src.slice(src.indexOf('async function publicConn('), src.indexOf('__name(publicConn, '));
  assert.match(pc, /\["accept", "decline", "later", "want", "say"\]/);
  assert.match(pc, /thread\.connWebAct\(session, "say", to, text\)/);
  assert.match(pc, /if \(!text\) return out\(\{ error: "text" \}, 400\);/);
  const body = src.slice(src.indexOf('  async connWebAct(session, act, arg, text = "") {'), src.indexOf('  // a test pair gone for good'));
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const run = (tell) => {
    const t = { env: {}, connTell: tell };
    const f = new AsyncFunction('connWho', 'connZh', 'connPair', 'doStub', 'session', 'act', 'arg', 'text', body.replace(/^  async connWebAct\(session, act, arg, text = ""\) \{/, '').replace(/\}\s*$/, ''));
    return f.bind(t, async () => ({ pk: 'yusen' }), async () => true, (a, b) => [a, b].sort().join('|'), () => ({}));
  };
  const told = [];
  assert.deepEqual(await run(async (me, to, text, zh, say, sink) => { told.push([to, text]); sink({ kind: 'held', to }); })('web-s1', 'say', 'simmira', '12/8 poster 见'), { pk: 'yusen', pair: 'simmira|yusen', kind: 'held' });
  assert.deepEqual(told, [['simmira', '12/8 poster 见']]);
  assert.deepEqual(await run(async (me, to, text, zh, say) => { say('你们还没接通。'); })('web-s1', 'say', 'kai', 'hi'), { pk: 'yusen', pair: 'kai|yusen', error: 'not_sent', line: '你们还没接通。' });
});

test('the pair keeps what passed between the two: lines both ways, read marks per side, the last line and unread', async () => {
  const st = mem(), P = new ConnectionPair(st, async () => {});
  assert.deepEqual(await P.lineState('a'), { last: null, unread: 0 });
  await P.addLine('a', 'hi Bo', 'sent');
  await P.addLine('b', 'hi Ann, 12/8 poster?', 'held');
  assert.deepEqual((await P.lines()).map((x) => [x.id, x.by, x.kind]), [[1, 'a', 'sent'], [2, 'b', 'held']]);
  assert.deepEqual((await P.lines(1)).map((x) => x.id), [2]);
  assert.equal((await P.lineState('a')).unread, 1);
  assert.equal((await P.lineState('a')).last.text, 'hi Ann, 12/8 poster?');
  await P.readMark('a');
  assert.equal((await P.lineState('a')).unread, 0);
  assert.equal((await P.lineState('b')).unread, 1);
  // every pass-on is kept on the pair, wherever it was typed; the thread is read from it, the note first
  const pc = src.slice(src.indexOf('async function publicConn('), src.indexOf('__name(publicConn, '));
  assert.match(pc, /if \(sub === "\/thread" && req\.method === "GET"\)/);
  assert.match(pc, /const note = !since && c\.note \? \[\{ id: "note", by: by\(c\.from\)/);
});

test('reading a thread marks only the rows returned and unchanged polls do not rewrite the marker', async () => {
  const st = mem(), pair = new ConnectionPair(st, async () => {});
  let updates = 0;
  const transaction = st.transaction;
  st.transaction = async (f) => { updates++; return transaction(f); };
  await pair.addLine('b', 'First');
  assert.deepEqual((await pair.lines(0, 'a')).map(line => line.id), [1]);
  await pair.addLine('b', 'Second');
  assert.equal((await pair.lineState('a')).unread, 1);
  assert.deepEqual((await pair.lines(1, 'a')).map(line => line.id), [2]);
  assert.equal(await pair.readMark('a', 1), 2);
  for (let i = 0; i < 20; i++) await pair.lines(0, 'a');
  assert.equal(updates, 2);
  assert.equal((await pair.lineState('a')).unread, 0);
});

test('a failed read-marker write leaves the conversation readable and retries on the next poll', async () => {
  const st = mem(), pair = new ConnectionPair(st, async () => {});
  await pair.addLine('b', 'First');
  const transaction = st.transaction;
  st.transaction = async () => { throw new Error('temporary mark failure'); };
  const failed = await pair.lines(0, 'a', true);
  assert.deepEqual(failed.lines.map(row => row.text), ['First']);
  assert.equal(failed.state, undefined);
  assert.deepEqual(await pair.lineState('a', 'summary'), { unread: 1, latest: 1, read: 0 });
  st.transaction = transaction;
  const retried = await pair.lines(0, 'a', true);
  assert.deepEqual(retried.lines.map(row => row.text), ['First']);
  assert.deepEqual(retried.state, { unread: 0, latest: 1, read: 1 });
});

test('a request from the person sheet carries their own line; without one, what they set up goes as context', async () => {
  const body = src.slice(src.indexOf('  async connWebAct(session, act, arg, text = "") {'), src.indexOf('  // a test pair gone for good'));
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const sent = [];
  const t = { env: {}, connContext: async () => 'agent memory for office work', connKnockSend: async (me, to, note, zh, say, asked, opt) => { sent.push([to, note, !!opt.ctx]); opt.sink({ kind: 'sent', to }); } };
  const f = new AsyncFunction('connWho', 'connZh', 'connPair', 'doStub', 'session', 'act', 'arg', 'text', body.replace(/^  async connWebAct\(session, act, arg, text = ""\) \{/, '').replace(/\}\s*$/, '')).bind(t, async () => ({ pk: 'yusen' }), async () => true, (a, b) => [a, b].sort().join('|'), () => ({}));
  await f('web-s1', 'want', 'kai', 'I build enterprise agents and would like to swap notes.');
  await f('web-s1', 'want', 'mira', '');
  assert.deepEqual(sent, [['kai', 'I build enterprise agents and would like to swap notes.', false], ['mira', 'agent memory for office work', true]]);
});

test('a connection item carries the person\'s draft id, for the card they were recommended with', () => {
  const f = src.slice(src.indexOf('async function cevItem('), src.indexOf('__name(cevItem'));
  assert.match(f, /const pid = it\.handle \? await graphPidOf\(env, pcOf\(env, env\.IM_NODE \|\| IM_NODE\) \|\| pcOf\(env, NODE_DEFAULT\), it\.handle\)/);
  assert.match(f, /\/\^\(\\d\{1,9\}\|att:\[0-9a-f\]\{12\}\)\$\/\.test\(String\(pid\)\) \? \{ id: String\(pid\) \}/);
});

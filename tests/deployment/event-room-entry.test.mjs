import test from 'node:test';
import { EventRoomScheduler } from '../../relink-relay/live/network/event-room.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eroomTurn, eroomQueue, chatProfileOf, roomLine, passLines, EROOM } from '../../relink-relay/live/event-room.js';
import { deliver, selfPairs, selfIn, stateOf, finalDedup, dropMember } from '../../relink-relay/live/match.js';

// 11-05, the user ("赶紧修复"), after the room's first try for heya, austin and alexchang read nothing the second their bot
// was built ("到了 → 没有合适的组合"), and austin and alexchang were suggested to their own chat copies ("Austin（聊天）"):
// (1) any material runs the room at once, none still tries once from who they are, then again with backoff and on every
// update, and the feed says the material is not readable yet; (2) a person is never suggested to themselves; (3) one
// person is one person in the room
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const PHONE = '+8613800005678';
const VIEW = { draft: '0a1b2c3d4e5f6099', name: 'Austin', current_role: 'AI builder', node: 'aie', aims: [{ k: 'intent', t: 'meet other AI builders working on agent memory' }], said: ['I build agent memory tools.'], links: [] };

function world(extra = {}) {
  const kv = new Map(), match = new Map(), room = new Map(), sent = [], calls = [];
  const dir = [
    { handle: 'ann', name: '安一', affiliation: '某 AI 公司', blurb: '做 agent 长期记忆的检索层' },
    { handle: 'bo', name: 'Bo Lee', affiliation: 'Lab X', blurb: 'Builds memory compression for long-context agents' },
  ];
  kv.set('dir:full', JSON.stringify(dir));
  kv.set('prefs:ann', JSON.stringify({ reach: 'active', aims: [{ k: 'intent', t: '想认识做 agent 记忆压缩的人' }] }));
  kv.set('prefs:bo', JSON.stringify({ reach: 'active', aims: [{ k: 'intent', t: 'meet people building retrieval for agent memory' }] }));
  kv.set('ownerc:ann', 'web-sann0000000'); kv.set('ownerc:bo', 'web-sbo00000000');
  const roster = new Map([['ann', { status: 'claimed' }], ['bo', { status: 'claimed' }], ...extra.roster || []]);
  const env = { RL: { get: async (k, t) => { const v = kv.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); }, list: async () => ({ keys: [], list_complete: true }) }, MATCH_EXPOSE: '4' };
  const st = { get: async (k) => Array.isArray(k) ? new Map(k.filter((x) => room.has(x)).map((x) => [x, room.get(x)])) : room.get(k), put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) room.set(a, b); else room.set(k, v); }, delete: async (k) => room.delete(k) };
  const state = { stGet: async (keys) => Object.fromEntries(keys.filter((k) => match.has(k)).map((k) => [k, match.get(k)])), stPut: async (o) => { for (const [a, b] of Object.entries(o)) match.set(a, b); }, stBump: async (keys) => { for (const k of keys) match.set(k, (+match.get(k) || 0) + 1); }, stList: async (prefix) => Object.fromEntries([...match].filter(([k]) => k.startsWith(prefix))) };
  const deps = (script = []) => ({
    members: async () => roster,
    embed: async (texts) => texts.map((t) => [/记忆|memory/i.test(t) ? 1 : 0, /检索|retriev/i.test(t) ? 1 : 0, /压缩|compress/i.test(t) ? 1 : 0, 0.1]),
    room: async (msgs) => { calls.push(msgs[1].content); return JSON.stringify(script.shift() || { proposals: [], handled: {} }); },
    state,
    chatZh: async (c) => /sann/.test(c),
    owner: async () => null,
    deliver: async (c, text, pend) => { sent.push({ c, text, pend }); return 'sent'; },
  });
  return { env, st, kv, match, room, sent, calls, deps, roster, state };
}

test('a bot with some material runs at once, from what the build carried, before the directory shows it', async () => {
  const w = world();
  const rec = await eroomTurn(w.env, w.deps([{ proposals: [{ members: ['heya', 'bo'], topic: 'agent memory', cards: { heya: 'Bo Lee builds memory compression for long-context agents, the part you work next to.', bo: 'Heya builds a voice agent with long-term memory, which is where your compression goes.' } }], handled: { heya: 'paired' } }]), w.st, 'aie',
    [{ kind: 'arrive', h: 'heya', entry: { handle: 'heya', name: 'Heya', affiliation: 'Live Studio', blurb: 'Builds a voice agent with long-term memory for live rooms' } }]);
  assert.equal(rec.err, null, JSON.stringify(rec));
  assert.equal(rec.calls, 1);
  assert.deepEqual(rec.unread, []);
  assert.deepEqual(rec.proposed.map((p) => p.members), [['heya', 'bo']]);
  assert.ok(w.calls[0].includes('voice agent'));
  assert.ok(w.room.get('erfp:heya'), 'read: the room keeps what it saw');
  // the build sends who they are with the arrival
});

test('no material: tried once from who they are, again with backoff (no model while still nothing), and on the next update', async () => {
  const w = world({ roster: [['heya', { status: 'built' }]] });
  const ev = { kind: 'arrive', h: 'heya', entry: { handle: 'heya', name: 'Heya', affiliation: 'Live Studio' } };
  const r1 = await eroomTurn(w.env, w.deps([{ proposals: [], handled: { heya: 'nothing yet' } }]), w.st, 'aie', [ev]);
  assert.equal(r1.calls, 1, 'once from the simplest facts');
  assert.deepEqual(r1.unread, ['heya']);
  assert.match(w.calls[0], /Heya/);
  assert.match(roomLine({ ...r1, retryIn: EROOM.RETRY_MS[0] }), /heya 资料还没读到，稍后再碰（1 分钟后）/);
  assert.doesNotMatch(roomLine(r1), /没有合适的组合/);
  assert.equal(w.room.get('erfp:heya'), undefined, 'not read: the next update is not "nothing new"');
  // a try again with still nothing calls no model
  const r2 = await eroomTurn(w.env, w.deps([]), w.st, 'aie', [{ ...ev, late: 1 }]);
  assert.equal(r2.calls, 0);
  assert.deepEqual(r2.unread, ['heya']);
  assert.match(roomLine(r2), /资料还没读到/);
  // backoff 1, 2, 4, 10 minutes, in the relay's tick, and the owners pass only once they could be read
  assert.deepEqual(EROOM.RETRY_MS, [6e4, 12e4, 24e4, 6e5]);
  const scheduler = new EventRoomScheduler(w.st, w.env, { matching: w.deps, presets: async () => ({}), record: async () => {} });
  assert.deepEqual(await scheduler.enqueueOwnerPass('aie', { auto: true, only: ['heya'] }), { skipped: 'not readable yet' });
  assert.equal(w.room.get('erownat:heya'), undefined);
  // the update once their material is there runs the room again
  w.kv.set('dir:full', JSON.stringify([...JSON.parse(w.kv.get('dir:full')), { handle: 'heya', name: 'Heya', affiliation: 'Live Studio', blurb: 'Builds a voice agent with long-term memory' }]));
  const q = await eroomQueue(w.env, w.st, 'aie', { kind: 'update', h: 'heya' });
  assert.equal(q.queued, 1);
  const r3 = await eroomTurn(w.env, w.deps([{ proposals: [], handled: {} }]), w.st, 'aie', [{ kind: 'update', h: 'heya' }]);
  assert.equal(r3.calls, 1);
  assert.deepEqual(r3.unread, []);
});

test('the chat copy is merged into the bot built from its draft: off the room, its asks the bot\'s, never proposed with it', async () => {
  const w = world({ roster: [['austin', { status: 'built' }]] });
  const pr = chatProfileOf({ contact: PHONE, node: 'aie', view: VIEW, said: ['I build agent memory tools.'] }), k = pr.key;
  await eroomQueue(w.env, w.st, 'aie', { kind: 'update', h: k, chat: pr, ask: 'other AI builders' });
  assert.deepEqual(w.room.get('erchatix:aie'), [k]);
  // what the copy was shown is shown to the bot too
  w.match.set(`shownp2:aie:${k}`, { hs: ['bo'], cards: [{ id: 'old', who: ['Bo Lee'], topic: 'memory', at: 1 }] });
  w.kv.set('dir:full', JSON.stringify([...JSON.parse(w.kv.get('dir:full')), { handle: 'austin', name: 'Austin', affiliation: 'Indie', blurb: 'Builds agent memory tools' }]));
  w.kv.set('ownerc:austin', PHONE);
  const rec = await eroomTurn(w.env, w.deps([
    { proposals: [{ members: ['austin', k], topic: 'x', cards: { austin: 'Austin builds agent memory tools.', [k]: 'Austin builds agent memory tools.' } }, { members: ['austin', 'ann'], topic: 'memory', cards: { austin: 'An builds the retrieval layer for agent memory.', ann: 'Austin 在做 agent 记忆工具，和你的检索层正好接上。' } }], handled: { austin: 'x' } },
    { proposals: [] },
  ]), w.st, 'aie', [{ kind: 'arrive', h: 'austin' }]);
  assert.equal(rec.err, null, JSON.stringify(rec));
  assert.equal(w.room.get(`ermerge:${k}`), 'austin');
  assert.deepEqual(w.room.get('erchatix:aie'), []);
  assert.ok(w.room.get('erask:austin').some((a) => a.t === 'other AI builders'), 'the copy\'s asks are the bot\'s');
  assert.equal(w.match.get(`alias:${k}`), 'austin');
  assert.ok(w.match.get('shownp2:aie:austin').hs.includes('bo'));
  assert.ok(!w.calls[0].includes(`@${k}`), 'the copy is not a candidate');
  assert.deepEqual(rec.proposed.map((p) => p.members), [['austin', 'ann']]);
  assert.equal(rec.repaired, 1);
  assert.match(w.calls[1].split('These could not be sent as written:')[1], new RegExp(`not in the event: ${k}`));
  // a later chat event of the copy is the bot's
  w.room.set('erq', []);
  const q = await eroomQueue(w.env, w.st, 'aie', { kind: 'update', h: k, chat: pr, ask: 'founders building agents' });
  assert.ok(q.queued || q.skipped, JSON.stringify(q));
  assert.ok((w.room.get('erq') || []).every((e) => e.h !== k));
  assert.ok(w.room.get('erask:austin').some((a) => a.t === 'founders building agents'));
});

test('one person once in the room: chat copy and bot in one batch, two bots of one owner, the same arrival twice', async () => {
  const w = world({ roster: [['austin', { status: 'built' }], ['austin2', { status: 'claimed' }]] });
  const pr = chatProfileOf({ contact: PHONE, node: 'aie', view: VIEW, said: ['I build agent memory tools.'] }), k = pr.key;
  // the copy's record is there, the contact index not (kept before it existed): built from the chat list once
  w.room.set(`erchat:${k}`, pr); w.room.set('erchatix:aie', [k]);
  w.kv.set('dir:full', JSON.stringify([...JSON.parse(w.kv.get('dir:full')), { handle: 'austin', name: 'Austin', blurb: 'Builds agent memory tools' }, { handle: 'austin2', name: 'Austin', blurb: 'Builds agent memory tools, v2' }]));
  w.kv.set('ownerc:austin', PHONE); w.kv.set('ownerc:austin2', PHONE);
  const rec = await eroomTurn(w.env, w.deps([{ proposals: [{ members: ['austin2', 'austin'], cards: { austin: 'a', austin2: 'b' } }], handled: {} }, { proposals: [] }]), w.st, 'aie', [{ kind: 'update', h: k }, { kind: 'arrive', h: 'austin2' }]);
  assert.equal(rec.err, null, JSON.stringify(rec));
  assert.equal(rec.proposed.length, 0);
  const prompt = w.calls[0] || '';
  assert.ok(!prompt.includes(`@${k}`) && !prompt.includes('@austin ·'), 'neither the copy nor the second bot of the same owner is in the room');
  assert.ok(prompt.includes('@austin2'), 'the confirmed one stays');
  assert.ok(!rec.unread.includes(k), 'a merged copy is not tried again');
  // two arrivals of the same person: one queued event
  const w2 = world();
  w2.kv.set('dir:full', JSON.stringify([...JSON.parse(w2.kv.get('dir:full')), { handle: 'cy', name: 'Cy', blurb: 'x' }]));
  await eroomQueue(w2.env, w2.st, 'aie', { kind: 'arrive', h: 'cy' });
  const again = await eroomQueue(w2.env, w2.st, 'aie', { kind: 'arrive', h: 'cy', entry: { name: 'Cy' } });
  assert.ok(again.skipped || again.merged, JSON.stringify(again));
  assert.equal((w2.room.get('erq') || []).filter((e) => e.h === 'cy').length, 1);
});

test('deliver() never sends a card with someone and themselves; the final dedup reads a merged copy as the bot', async () => {
  const w = world(), k = 'c_0a1b2c3d4e5f6099', deps = w.deps();
  w.kv.set(`roomc:${k}`, PHONE); w.kv.set('ownerc:austin', PHONE);
  const S = stateOf(w.env, deps);
  const p = { id: 'e1', node: 'aie', kind: 'pair', members: ['austin', k], names: { austin: 'Austin', [k]: 'Austin' }, texts: { austin: 'x', [k]: 'y' } };
  assert.equal(await deliver(w.env, deps, S, p, 'austin', PHONE, 'x', false, {}), 'self');
  assert.equal(await deliver(w.env, deps, S, p, k, PHONE, 'y', false, {}), 'self');
  assert.equal(w.sent.length, 0);
  assert.deepEqual(await selfIn(w.env, S, { members: ['ann', 'bo'] }, 'ann', 'web-sann0000000'), null);
  // the reader was shown the chat copy: the bot is not new to them
  w.match.set('alias:' + k, 'austin'); w.match.set('aliases:austin', [k]);
  w.match.set('shownp2:aie:ann', { hs: [k], cards: [] });
  const dd = await finalDedup(w.env, {}, S, { id: 'e2', node: 'aie', members: ['ann', 'austin'] }, 'ann', true);
  assert.equal(dd.drop, 'shown');
});

test('the self-suggestions already sent: listed dry by default, withdrawn quietly (dropped, off the wait, open and x: lists)', async () => {
  const w = world(), k = 'c_0a1b2c3d4e5f6099', deps = w.deps();
  w.kv.set(`roomc:${k}`, PHONE); w.kv.set('ownerc:austin', PHONE);
  w.match.set('p:e1', { id: 'e1', node: 'aie', kind: 'pair', members: ['austin', k], names: { austin: 'Austin', [k]: 'Austin' }, status: { austin: 'sent', [k]: 'wait' }, at: 1 });
  w.match.set('p:e2', { id: 'e2', node: 'aie', kind: 'pair', members: ['austin', 'ann'], status: { austin: 'sent', ann: 'sent' }, at: 2 });
  w.match.set('wait:aie', [{ id: 'e1', h: k, at: 1 }, { id: 'e2', h: 'ann', at: 2 }]);
  w.match.set('x:aie:austin', [{ id: 'e1', w: [k] }, { id: 'e2', w: ['ann'] }]);
  w.match.set(`x:aie:${k}`, [{ id: 'e1', w: ['austin'] }]);
  const dry = await selfPairs(w.env, deps, 'aie');
  assert.equal(dry.dry, true);
  assert.deepEqual(dry.found.map((x) => x.id), ['e1']);
  assert.equal(w.match.get('p:e1').status.austin, 'sent', 'dry changes nothing');
  const r = await selfPairs(w.env, deps, 'aie', { dry: false });
  assert.equal(r.found.length, 1);
  assert.deepEqual(w.match.get('p:e1').status, { austin: 'dropped', [k]: 'dropped' });
  assert.deepEqual(w.match.get('wait:aie').map((x) => x.id), ['e2']);
  assert.deepEqual(w.match.get('x:aie:austin').map((x) => x.id), ['e2']);
  assert.deepEqual(w.match.get(`x:aie:${k}`), []);
  assert.equal(w.sent.length, 0, 'nobody told');
  assert.equal((await selfPairs(w.env, deps, 'aie')).found.length, 0, 'once');
});

test('the owners pass: one line per person at the end, never a line per slice', async () => {
  assert.deepEqual(passLines({ order: ['heya', 'max'], got: { heya: 7 }, slices: { heya: 6, max: 2 } }), ['heya 全量碰撞：7 条提议（6 片）', 'max 全量碰撞：0 条提议（2 片）']);
  assert.deepEqual(passLines({ order: [], unread: ['amy'] }), ['amy 全量碰撞：资料还没读到，稍后再碰']);
  const w = world(), feed = [];
  const storage = { ...w.st, getAlarm: async () => null, setAlarm: async () => {}, deleteAlarm: async () => {} };
  const scheduler = new EventRoomScheduler(storage, w.env, { matching: w.deps, presets: async () => ({}), record: async (event) => feed.push(event.text) });
  const run = await scheduler.enqueueOwnerPass('aie', { only: ['ann'], auto: true, dry: true });
  assert.deepEqual(feed, []);
  assert.deepEqual(await scheduler.enqueueOwnerPass('aie', { only: ['ann'], auto: true, dry: true }), { skipped: 'ran just now' });
  await scheduler.runOwnerPass();
  const done = await scheduler.getOwnerPass(run.id);
  assert.equal(done.state, 'done');
  assert.ok(!done.err, done.err);
  assert.deepEqual(done.order, ['ann']);
  assert.deepEqual(feed.filter((line) => line.startsWith('ann 全量碰撞')), passLines(done));
  assert.deepEqual(await scheduler.getOwnerPass(), { queue: [] });
});

// 11-05, production: /admin/eroom/selfpairs found alexchang's and amayii's self-pairs but not austin's, the room having
// paired him with "Austin（聊天）": his chat copy's contact and ownerc:austin (the contact he last wrote from) were not the
// same string. The same person is also the bot its contact is bound to (the identity store) and the bot built from its
// draft (the build's arrival names the draft; andbot-join roomview live)
test('the same person by the draft that built the bot and by bound contacts, not only the raw contact string', async () => {
  const OTHER = 'web-s0123456789ab';
  // (a) the build names its draft: the copy c_<draft> is merged though its contact is not ownerc:austin
  const w = world({ roster: [['austin', { status: 'built' }]] });
  const pr = chatProfileOf({ contact: PHONE, node: 'aie', view: VIEW, said: ['I build agent memory tools.'] }), k = pr.key;
  await eroomQueue(w.env, w.st, 'aie', { kind: 'update', h: k, chat: pr, ask: 'other AI builders' });
  w.kv.set('dir:full', JSON.stringify([...JSON.parse(w.kv.get('dir:full')), { handle: 'austin', name: 'Austin', blurb: 'Builds agent memory tools' }]));
  w.kv.set('ownerc:austin', OTHER);
  w.room.set('erq', []);
  await eroomQueue(w.env, w.st, 'aie', { kind: 'arrive', h: 'austin', draft: VIEW.draft });
  assert.equal(w.room.get('erdraft:austin'), VIEW.draft);
  assert.equal(w.room.get('erq')[0].draft, VIEW.draft);
  const rec = await eroomTurn(w.env, w.deps([{ proposals: [{ members: ['austin', k], cards: { austin: 'a', [k]: 'b' } }], handled: {} }, { proposals: [] }]), w.st, 'aie', w.room.get('erq'));
  assert.equal(rec.err, null, JSON.stringify(rec));
  assert.equal(w.room.get(`ermerge:${k}`), 'austin');
  assert.equal(w.match.get(`alias:${k}`), 'austin');
  assert.equal(rec.proposed.length, 0);
  // (b) no draft named: the copy's contact is bound to austin in the identity store (deps.owner), so it is his
  const w2 = world({ roster: [['austin', { status: 'built' }]] });
  await eroomQueue(w2.env, w2.st, 'aie', { kind: 'update', h: k, chat: pr });
  w2.kv.set('dir:full', w.kv.get('dir:full')); w2.kv.set('ownerc:austin', OTHER);
  const d2 = w2.deps([{ proposals: [{ members: ['austin', k], cards: { austin: 'a', [k]: 'b' } }], handled: {} }, { proposals: [] }]);
  d2.owner = async (c) => c === PHONE ? 'austin' : null;
  const rec2 = await eroomTurn(w2.env, d2, w2.st, 'aie', [{ kind: 'arrive', h: 'austin' }]);
  assert.equal(rec2.err, null, JSON.stringify(rec2));
  assert.ok(!(w2.calls[0] || '').includes(`@${k}`), 'the copy is not a candidate');
  assert.equal(w2.room.get(`ermerge:${k}`), 'austin');
  assert.equal(rec2.proposed.length, 0);
  // (c) deliver and selfPairs: by the binding, and by the draft's build alone
  const w3 = world(), deps3 = w3.deps(), S = stateOf(w3.env, deps3);
  w3.kv.set(`roomc:${k}`, PHONE); w3.kv.set('ownerc:austin', OTHER);
  const p = { id: 'e9', node: 'aie', kind: 'pair', members: ['austin', k], names: { austin: 'Austin', [k]: 'Austin' }, status: { austin: 'sent', [k]: 'sent' }, at: 1 };
  assert.equal(await selfIn(w3.env, S, p, null, null, deps3), null, 'the contact strings alone miss him');
  deps3.owner = async (c) => c === PHONE ? 'austin' : null;
  assert.equal(await deliver(w3.env, deps3, S, p, 'austin', OTHER, 'x', false, {}), 'self');
  delete deps3.owner; deps3.built = async (x) => x === k ? 'austin' : null;
  assert.deepEqual(await selfIn(w3.env, S, p, null, null, deps3), ['austin', k]);
  w3.match.set('p:e9', p);
  assert.deepEqual((await selfPairs(w3.env, deps3, 'aie')).found.map((x) => x.id), ['e9']);
  assert.equal(w3.sent.length, 0);
  // the relay: the build's draft on the arrival, the draft's own build as deps.built
  assert.ok(src.includes('built: (k) => draftBuilt(env, k),') && src.includes('`c_${v.draft}` === k && v.live'));
  const join = readFileSync(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');
  assert.ok(join.includes('return { handle: meta.build.handle, draft: meta.id,'));
});

// 11-05, the user: "只去掉聊天那份就行": only the chat copy leaves; a pair left with one is withdrawn, a table goes on
test('the self-suggestions, only the copy: a pair left with one person is withdrawn whole, a table keeps the others', async () => {
  const w = world(), k = 'c_0a1b2c3d4e5f6099', m = 'c_0a1b2c3d4e5f6088', deps = w.deps();
  w.kv.set(`roomc:${k}`, PHONE); w.kv.set('ownerc:austin', PHONE);
  w.kv.set(`roomc:${m}`, 'web-smay0000000'); w.kv.set('ownerc:may', 'web-smay0000000');
  w.match.set('p:e1', { id: 'e1', node: 'aie', kind: 'pair', members: ['austin', k], status: { austin: 'quiet', [k]: 'wait' }, at: 1 });
  w.match.set('p:t1', { id: 't1', node: 'aie', kind: 'table', members: [m, 'bo', 'ann', 'may'], status: { [m]: 'sent', bo: 'wait', ann: 'dup', may: 'sent' }, at: 2 });
  w.match.set('wait:aie', [{ id: 'e1', h: k, at: 1 }, { id: 't1', h: 'bo', at: 2 }, { id: 't1', h: m, at: 2 }]);
  w.match.set('open:aie', ['e1', 't1']);
  w.match.set(`x:aie:${m}`, [{ id: 't1', w: ['bo'] }]); w.match.set('x:aie:bo', [{ id: 't1', w: [m] }]);
  const r = await selfPairs(w.env, deps, 'aie', { dry: false, only: 'copy' });
  assert.equal(r.only, 'copy');
  assert.deepEqual(r.found.map((x) => x.id).sort(), ['e1', 't1']);
  assert.ok(w.match.get('p:e1').dropped, 'the pair goes whole');
  const t = w.match.get('p:t1');
  assert.deepEqual(t.members, ['bo', 'ann', 'may']);
  assert.equal(t.status[m], 'dropped'); assert.equal(t.status.bo, 'wait'); assert.ok(!t.dropped);
  assert.deepEqual(w.match.get('wait:aie'), [{ id: 't1', h: 'bo', at: 2 }]);
  assert.deepEqual(w.match.get('open:aie'), ['t1']);
  assert.deepEqual(w.match.get(`x:aie:${m}`), []);
  assert.equal(w.match.get('x:aie:bo').length, 1, 'the others keep it');
  assert.equal(w.sent.length, 0, 'nobody told');
  assert.equal((await selfPairs(w.env, deps, 'aie')).found.length, 0, 'once');
});

// 11-06, the user: "今天来的人，专门就和昨天的所有 bot 在一个池子里配就完了呀"; "来了的人就先配…只要有上下文了你就去配"
test('the full passes are for every real person: own bot (built or confirmed) and chat copies, never presets or empty ones', async () => {
  const { realOf } = await import('../../relink-relay/live/event-room.js');
  assert.equal(realOf({ owner: true }), true);
  assert.equal(realOf({ chat: true }), true);
  assert.equal(realOf({ chat: true, thin: true }), false);
  assert.equal(realOf({ preset: true }), false);
  assert.equal(realOf({}), false);
  const fs = await import('node:fs');
  const er = fs.readFileSync(new URL('../../relink-relay/live/event-room.js', import.meta.url), 'utf8');
  assert.equal(er.split('.filter(realOf)').length - 1, 2);
  assert.ok(er.includes('const fin = new Set(Object.entries(V).filter(([, f]) => f === "high").map(([k]) => k));'));
});

test('the detailed round writes one card per fit pair unless EROOM_FINAL=groups', () => {
  const er = readFileSync(new URL('../../relink-relay/live/event-room.js', import.meta.url), 'utf8');
  assert.ok(er.includes('env?.EROOM_FINAL === "groups" ? clustersOf(M, w, { cap, must, allow, max: gmax }) : [...fin].map((k) => k.split("|")'));
});

// 11-06, the user: "先推给现在收得到的人"
test('who can get a message now comes first: candidates, queued cards, and the pass', async () => {
  const { freshOrder, waitOrder, reachNowOf, FRESH } = await import('../../relink-relay/live/match.js');
  const reach = await reachNowOf({ canGet: async (h) => h === 'b' }, ['a', 'b']);
  assert.deepEqual([...reach], [['a', false], ['b', true]]);
  const xs = [{ h: 'a', s: 0.6 }, { h: 'b', s: 0.6 - FRESH.REACH / 2 }];
  assert.deepEqual(freshOrder(xs, 2, () => false, new Map(), Date.now(), reach).map((x) => x.h), ['b', 'a']);
  assert.deepEqual(freshOrder(xs, 2, () => false, new Map(), Date.now()).map((x) => x.h), ['a', 'b']);
  const w = waitOrder([{ p: { members: ['me', 'a'] }, at: 1 }, { p: { members: ['me', 'b'] }, at: 2 }], 'me', new Map(), Date.now(), reach);
  assert.deepEqual(w.map((x) => x.p.members[1]), ['b', 'a']);
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes('now: ch !== "wxkf" || !!me?.chat && await wxkfLeft(this.env, me.chat) >= 1'));
});

// 11-06, the user: "别再给发出很多请求的人更多推荐，先等回复"
test('someone waiting on 5 or more answers to their own requests is in no new card until some come', async () => {
  const { waitingOf, WAIT_REPLIES } = await import('../../relink-relay/live/match.js');
  const { realOf } = await import('../../relink-relay/live/event-room.js');
  assert.equal(WAIT_REPLIES, 5);
  const w = await waitingOf({ waitingOn: async (h) => (h === 'busy' ? 7 : 1) }, ['busy', 'calm']);
  assert.deepEqual([...w], [['busy', 7], ['calm', 1]]);
  assert.equal(realOf({ owner: true, waiting: 7 }), false);
  const er = readFileSync(new URL('../../relink-relay/live/event-room.js', import.meta.url), 'utf8');
  assert.ok(er.includes('!mm.has(p.handle) && !p.waiting)'));
  assert.ok(er.includes("people.has(h) && !people.get(h).waiting"));
  assert.ok(src.includes('const ok = `connout:${me.pk}`'));
  assert.ok(src.includes('c?.state === "knock" && c.from === pk && c.expires > now'));
});

// 11-06: sophiax and sophiaxhu, two bots of what reads as one person on two contacts, were judged a pair
test('the judge calls two entries of one person low', async () => {
  const { JUDGE_SYS } = await import('../../relink-relay/live/event-room.js');
  assert.match(JUDGE_SYS, /or the two are one person/);
});

// 11-06, the user: "不用加上限…我们不要定每人每次最多，关键是把真的活跃的推给他"
test('no cap on how many new cards a person gets in a pass; those talking now go first', () => {
  const er = readFileSync(new URL('../../relink-relay/live/event-room.js', import.meta.url), 'utf8');
  assert.ok(!/PER_PASS|finalCap|opts\.cap/.test(er));
  assert.ok(er.includes('const order = (gs) => gs.sort((a, b) => (+b.members.some((h) => active.has(h)) - +a.members.some((h) => active.has(h))) || b.avg - a.avg);'));
});

test('nobody is looked for on behalf of someone quiet; they stay a candidate for others', async () => {
  const { realOf } = await import('../../relink-relay/live/event-room.js');
  assert.equal(realOf({ owner: true, mode: 'quiet' }), false);
  assert.equal(realOf({ owner: true, mode: 'active' }), true);
  const er = readFileSync(new URL('../../relink-relay/live/event-room.js', import.meta.url), 'utf8');
  assert.ok(er.includes('!(people.get(h).mode === "quiet" && !opts.group && !opts.cands)'));
  assert.ok(er.includes('const others = [...people.values()].filter((p) => !ownSet.has(p.handle) && !p.waiting)'));
});

// 11-09, the ops feed "eloise 到了 → 没有合适的组合 · 13 秒" a day with nobody else writing, the user: "如果没有当日活跃，
// 也可以匹配此前的活跃人物"; "这个pool其实你就是写个打分排序": everyone is in the pool, being here today only ranks
test('an arrival on a quiet day: nobody else here today, and those active before are still candidates', async () => {
  const w = world();
  const deps = { ...w.deps([{ proposals: [{ members: ['heya', 'bo'], topic: 'agent memory', cards: { heya: 'Bo Lee builds memory compression for long-context agents, the part you work next to.', bo: 'Heya builds a voice agent with long-term memory, which is where your compression goes.' } }], handled: { heya: 'paired' } }]), lastSaid: async (h) => h === 'heya' ? Date.now() - 6e4 : Date.now() - 30 * 36e5 };
  const rec = await eroomTurn(w.env, deps, w.st, 'aie', [{ kind: 'arrive', h: 'heya', entry: { handle: 'heya', name: 'Heya', affiliation: 'Live Studio', blurb: 'Builds a voice agent with long-term memory for live rooms' } }]);
  assert.equal(rec.err, null, JSON.stringify(rec));
  assert.ok(w.calls[0].includes('Bo Lee'), w.calls[0]);
  assert.deepEqual(rec.proposed.map((p) => p.members), [['heya', 'bo']]);
});

test('recency is a score, not a cut: whole just now, half a day later, nothing for someone who never wrote', async () => {
  const { recentOf, freshOrder, RECENT_HALF } = await import('../../relink-relay/live/match.js');
  const now = Date.now();
  assert.equal(recentOf(now, now), 1); assert.ok(Math.abs(recentOf(now - RECENT_HALF, now) - 0.5) < 1e-9); assert.equal(recentOf(0, now), 0);
  // the same fit: who wrote an hour ago before who wrote two days ago, before who never wrote
  const alive = new Map([['hour', now - 36e5], ['twodays', now - 2 * RECENT_HALF]]);
  const got = freshOrder([{ h: 'never', s: 0.5 }, { h: 'twodays', s: 0.5 }, { h: 'hour', s: 0.5 }], 1, () => false, alive, now).map((x) => x.h);
  assert.deepEqual(got, ['hour', 'twodays', 'never']);
});

// 11-16: quanquan2, a bot built by mistake on a cut contact, was put on two tables and a group before anyone saw them
test('one handle off every card it is on: a pair withdrawn whole, a table goes on without it, nobody told', async () => {
  const w = world(), deps = w.deps();
  w.match.set('p:t1', { id: 't1', node: 'aie', kind: 'table', members: ['dup', 'ann', 'bo'], status: { dup: 'held', ann: 'wait', bo: 'wait' }, at: 1 });
  w.match.set('p:p1', { id: 'p1', node: 'aie', kind: 'pair', members: ['dup', 'ann'], status: { dup: 'held', ann: 'wait' }, at: 2 });
  w.match.set('p:p2', { id: 'p2', node: 'aie', kind: 'pair', members: ['ann', 'bo'], status: { ann: 'sent', bo: 'sent' }, at: 3 });
  w.match.set('wait:aie', [{ id: 't1', h: 'ann' }, { id: 't1', h: 'dup' }, { id: 'p1', h: 'ann' }, { id: 'p2', h: 'bo' }]);
  w.match.set('open:aie', ['t1', 'p1', 'p2']);
  w.match.set('x:aie:ann', [{ id: 't1' }, { id: 'p1' }, { id: 'p2' }]);
  w.match.set('x:aie:dup', [{ id: 't1' }, { id: 'p1' }]);
  const dry = await dropMember(w.env, deps, 'aie', 'dup');
  assert.deepEqual(dry.found.map((x) => x.id).sort(), ['p1', 't1']);
  assert.equal(w.match.get('p:t1').members.length, 3, 'dry changes nothing');
  await dropMember(w.env, deps, 'aie', 'dup', { dry: false });
  assert.deepEqual(w.match.get('p:t1').members, ['ann', 'bo']);
  assert.equal(w.match.get('p:t1').status.dup, 'dropped');
  assert.ok(!w.match.get('p:t1').dropped);
  assert.ok(w.match.get('p:p1').dropped);
  assert.deepEqual(w.match.get('wait:aie').map((x) => `${x.id}:${x.h}`), ['t1:ann', 'p2:bo']);
  assert.deepEqual(w.match.get('open:aie'), ['t1', 'p2']);
  assert.deepEqual(w.match.get('x:aie:ann').map((x) => x.id), ['t1', 'p2']);
  assert.deepEqual(w.match.get('x:aie:dup'), []);
  assert.equal(w.sent.length, 0, 'nobody told');
  assert.equal((await dropMember(w.env, deps, 'aie', 'dup')).found.length, 0, 'once');
  // a table written with them in it: withdrawn whole when asked
  w.match.set('p:t2', { id: 't2', node: 'aie', kind: 'table', members: ['dup2', 'ann', 'bo'], status: { dup2: 'held', ann: 'wait', bo: 'wait' }, at: 4 });
  const r2 = await dropMember(w.env, deps, 'aie', 'dup2', { dry: false, whole: ['t2'] });
  assert.equal(r2.found[0].whole, true);
  assert.ok(w.match.get('p:t2').dropped);
  assert.deepEqual(w.match.get('p:t2').status, { dup2: 'dropped', ann: 'dropped', bo: 'dropped' });
});

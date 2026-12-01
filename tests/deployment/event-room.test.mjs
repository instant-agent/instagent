import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eroomTurn, roomLine, batchesOf } from '../../relink-relay/live/event-room.js';
import { EventRoomScheduler } from '../../relink-relay/live/network/event-room.js';

// the event room (11-04): a first table or pair at once for someone who arrived, changed their profile or said no,
// written into the matching job's own state and sent through its deliver
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

function world() {
  const kv = new Map(), match = new Map(), room = new Map(), sent = [];
  const dir = [
    { handle: 'ann', name: '安一', affiliation: '某 AI 公司', blurb: '做 agent 长期记忆的检索层' },
    { handle: 'bo', name: 'Bo Lee', affiliation: 'Lab X', blurb: 'Builds memory compression for long-context agents' },
    { handle: 'cy', name: '陈三', affiliation: '某基金', blurb: '投早期 AI 基础设施' },
    { handle: 'dq', name: 'Dee Quiet', affiliation: 'Q', blurb: 'agent memory evals' },
  ];
  kv.set('dir:full', JSON.stringify(dir));
  kv.set('prefs:ann', JSON.stringify({ reach: 'active', aims: [{ k: 'intent', t: '想认识做 agent 记忆压缩的人' }] }));
  kv.set('prefs:bo', JSON.stringify({ reach: 'active', aims: [{ k: 'intent', t: 'meet people building retrieval for agent memory' }] }));
  kv.set('prefs:cy', JSON.stringify({ reach: 'active', aims: [{ k: 'intent', t: '看早期团队' }] }));
  kv.set('prefs:dq', JSON.stringify({ reach: 'quiet', aims: [{ k: 'intent', t: 'agent memory' }] }));
  for (const h of ['ann', 'bo', 'cy']) kv.set(`ownerc:${h}`, `web-s${h}0000000`);
  const env = { RL: { get: async (k, t) => { const v = kv.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); }, list: async () => ({ keys: [], list_complete: true }) }, MATCH_EXPOSE: '4' };
  const store = (m) => ({ get: async (k) => Array.isArray(k) ? new Map(k.filter((x) => m.has(x)).map((x) => [x, m.get(x)])) : m.get(k), put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) m.set(a, b); else m.set(k, v); } });
  const st = store(room);
  const vec = (t) => { const v = new Array(8).fill(0); if (/memory|记忆/i.test(t)) v[0] = 1; if (/retriev|检索/i.test(t)) v[1] = 1; if (/compress|压缩/i.test(t)) v[2] = 1; if (/投|invest/i.test(t)) v[3] = 1; v[7] = 0.1; return v; };
  const w = { calls: [] };
  return Object.assign(w, { env, st, kv, match, sent, deps: (script) => {
    let step = 0; const calls = w.calls;
    return {
      members: async () => new Map(dir.map((e) => [e.handle, {}])),
      embed: async (texts) => texts.map(vec),
      room: async (msgs) => { calls.push(msgs[1].content); return JSON.stringify(script[Math.min(step++, script.length - 1)]); },
      state: { stGet: async (keys) => Object.fromEntries(keys.filter((k) => match.has(k)).map((k) => [k, match.get(k)])), stPut: async (o) => { for (const [a, b] of Object.entries(o)) match.set(a, b); }, stBump: async (keys) => { for (const k of keys) match.set(k, (+match.get(k) || 0) + 1); } },
      chatZh: async (c) => /sann|scy/.test(c),
      deliver: async (c, text) => { sent.push({ c, text }); return 'sent'; },
    };
  } });
}

test('an arrival gets a pair in one call: the job\'s records, exposure, dedupe key, the cards through deliver, the day count', async () => {
  const w = world();
  const rec = await eroomTurn(w.env, w.deps([
    { proposals: [{ members: ['ann', 'bo'], topic: 'agent memory', cards: { ann: 'Bo Lee 在做长上下文 agent 的记忆压缩，正是你想认识的方向。', bo: '安一 builds the retrieval layer for agent memory, the part you want to meet people on.' } }], handled: { ann: 'paired with bo' } },
  ]), w.st, 'aie-shanghai-2026', [{ kind: 'arrive', h: 'ann' }]);
  assert.equal(rec.finished, true, JSON.stringify(rec));
  assert.equal(rec.calls, 1);
  assert.equal(rec.proposed.length, 1);
  const id = rec.proposed[0].id, p = w.match.get(`p:${id}`);
  assert.deepEqual(p.members, ['ann', 'bo']);
  assert.equal(p.by, 'eroom');
  assert.equal(w.match.get('pk:ann|bo'), id);
  assert.equal(w.match.get('x:aie-shanghai-2026:ann')[0].id, id);
  assert.equal(w.sent.length, 2);
  assert.ok(w.sent.some((x) => x.c === 'web-sann0000000' && x.text.includes('记忆压缩')));
  assert.equal(w.match.get(`day:ann:${new Date().toISOString().slice(0, 10)}`), 1);
  assert.ok(rec.firstCard != null);
  assert.match(roomLine(rec), /ann 到了 → 提议 ann, bo/);
  // the one prompt holds the person whole and their candidates, without anyone the rules leave out
  assert.match(w.calls[0], /== ann: just arrived/);
  assert.match(w.calls[0], /Candidates for @ann/);
  // someone who said no to ann is not among her candidates
});

test('what fails the checks goes back once, naming only those items; what the repair leaves out is dropped', async () => {
  const w = world();
  w.match.set('off:ann', { cy: { act: 'no', at: Date.now(), id: 'old' } });
  const rec = await eroomTurn(w.env, w.deps([
    { proposals: [
      { members: ['ann', 'bo'], cards: { ann: 'Bo works on memory compression.', bo: 'Ann builds retrieval.' } },
      { members: ['ann', 'cy'], cards: { ann: '陈三投早期 AI 基础设施。', cy: '安一在做 agent 记忆检索。' } },
    ], handled: { ann: 'x' } },
    { proposals: [{ members: ['ann', 'bo'], cards: { ann: 'Bo Lee 在做记忆压缩，和你要找的方向一致。', bo: 'Ann builds retrieval for agent memory.' } }] },
  ]), w.st, 'aie-shanghai-2026', [{ kind: 'arrive', h: 'ann' }]);
  assert.equal(rec.calls, 2);
  assert.match(w.calls[1], /not in their language/);
  assert.match(w.calls[1].split('These could not be sent as written:')[1], /said no/, 'a no goes back too, to put someone else in');
  assert.equal(rec.repaired, 2);
  assert.equal(rec.proposed.length, 1);
  assert.deepEqual(rec.proposed[0].members, ['ann', 'bo']);
  assert.ok(!rec.proposed.some((p) => p.members.includes('cy')), 'the repair left the pair with a no out');
});

test('batches have nobody in common and at most five people; people in a running turn wait', () => {
  const q = [{ node: 'n', kind: 'arrive', h: 'a' }, { node: 'n', kind: 'arrive', h: 'b' }, { node: 'n', kind: 'decline', h: 'c', others: ['a'], pairOther: 'a' }, ...'defghij'.split('').map((h) => ({ node: 'n', kind: 'arrive', h }))];
  const bs = batchesOf(q, 3);
  const people = bs.map((b) => new Set(b.flatMap((e) => [e.h, e.pairOther].filter(Boolean))));
  for (const s of people) assert.ok(s.size <= 5);
  for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) assert.ok(![...people[i]].some((h) => people[j].has(h)));
  assert.equal(bs.flat().length, q.length);
  assert.ok(!batchesOf(q, 3, new Set(['a'])).flat().some((e) => e.h === 'a' || e.pairOther === 'a'));
});

test('the relay queues the events, gated by EVENT_ROOM, retries a turn that did not finish once, and the job keeps what the room wrote', () => {
  assert.match(src, /env\?\.EVENT_ROOM !== "on"/);
  for (const k of ['onDecline: (node, h, others, id) => eroomEvent']) assert.ok(src.includes(k), k);
  const m = readFileSync(new URL('../../relink-relay/live/match.js', import.meta.url), 'utf8');
  assert.match(m, /if \(deps\.onDecline && p\.node\) await deps\.onDecline/);
  assert.match(m, /put\[`day:\$\{h\}:\$\{day\}`\] = \+\(cnow\.get/);
  assert.match(m, /waitNow\.filter\(\(w\) => !waitRead\.has/);
  for (const f of ['wrangler.toml', 'wrangler.staging.toml']) assert.match(readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8'), /"event-room\.js"/, f);
  // on in production since 11-04 (the user: "赶紧把这放上去啊")
  assert.match(readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8'), /EVENT_ROOM = "on"/, 'on in production');
});

// 11-05, the user: "他们进了房间，卡片可以发给别人…只有他自己有了这个 bot 之后才能确认，双方才能联系上"; "在同意之前展示给别人看
// 没有问题": a bot built but not yet confirmed is a member as "built" and in the room from its unlisted:<h> record
test('a bot built before its owner confirms is in the room and can be paired', async () => {
  const w = world();
  w.kv.set('unlisted:mg', JSON.stringify({ entry: { handle: 'mg', name: 'Maggie', affiliation: 'Studio M', blurb: '做 agent 记忆的产品设计' }, node: 'aie', role: 'attendee' }));
  w.kv.set('prefs:mg', JSON.stringify({ aims: [{ k: 'intent', t: '想认识做 agent 记忆检索的人' }] }));
  w.kv.set('ownerc:mg', 'web-kmg00000000');
  const base = w.deps([{ proposals: [{ members: ['mg', 'ann'], topic: 'agent memory', cards: { mg: '安一在做 agent 长期记忆的检索层，正好是你想认识的方向。', ann: 'Maggie 在做 agent 记忆的产品设计，和你的检索层正好接上。' } }], handled: { mg: 'paired with ann' } }]);
  const deps = { ...base, chatZh: async (c) => /sann|scy|kmg/.test(c), members: async () => new Map([...(await base.members()), ['mg', { status: 'built' }]]) };
  const rec = await eroomTurn(w.env, deps, w.st, 'aie', [{ kind: 'arrive', h: 'mg' }]);
  assert.equal(rec.err, null);
  assert.deepEqual(rec.proposed.map((p) => p.members), [['mg', 'ann']]);
  assert.ok(w.calls[0].includes('Maggie'));
});

// 11-05: jade and maggie "到了 → 没有合适的组合 · 1 秒" right after they were listed, the directory read elsewhere not yet
// showing them; then heya, austin, alexchang the same the second their bot was built. Their arrival is tried again 1, 2,
// 4 and 10 minutes later (EROOM.RETRY_MS), and the feed says the material is not readable yet
test('overlapping ticks reserve the arrival once, tell the feed and leave one retry after its backoff', async () => {
  const w = world();
  const store = roomStore(), feed = [];
  const claimed = Promise.withResolvers(), release = Promise.withResolvers();
  let alarm;
  const scheduler = new EventRoomScheduler({
    ...store,
    list: async ({ prefix }) => new Map([...store.m].filter(([key]) => key.startsWith(prefix))),
    getAlarm: async () => alarm,
    setAlarm: async (at) => { alarm = at; },
    deleteAlarm: async () => { alarm = null; },
    async put(key, value) {
      if (key === 'erq' && !value.length) {
        claimed.resolve();
        await release.promise;
      }
      return store.put(key, value);
    },
  }, w.env, { matching: () => w.deps([]), presets: async () => ({}), record: async (event) => feed.push(event) });
  const start = Date.now();
  assert.equal((await scheduler.enqueue('aie', { kind: 'arrive', h: 'newbie' })).queued, 1);
  const first = scheduler.runEvents();
  await claimed.promise;
  try { await scheduler.runEvents(); } finally { release.resolve(); }
  await first;
  await scheduler.runEvents();
  const { queue, log } = await scheduler.snapshot();
  assert.equal(log.length, 1);
  const [rec] = log;
  assert.deepEqual(rec.seen, []);
  assert.deepEqual(rec.unread, ['newbie']);
  assert.match(rec.note, /material not readable yet/);
  assert.equal(feed.length, 1);
  assert.match(feed[0].text, /newbie 资料还没读到，稍后再碰（1 分钟后）/);
  assert.deepEqual(queue.map(({ h, late }) => [h, late]), [['newbie', 1]]);
  assert.ok(queue[0].after >= start + EROOM.RETRY_MS[0]);
  assert.equal(alarm, queue[0].after);
});

// 11-05, the user: "“主动”或“安静”都会被放进桌子里啊，只是区别在于：是别人要找他、他才会收到，还是说他会主动去找别人？
// 安静模式和有没有组合根本没关系啊": two quiet people can sit together, a prepared bot with no contact is never at a cap,
// and someone who never chose is active
// 11-06, the user: "quiet不是不推，是只推别人明确要找他的信息。不为他再去找新的人": a quiet arrival gets no turn of its own;
// as someone else's candidate their card waits (status quiet) until that person says yes
test('nobody is looked for for someone quiet; a quiet reader card waits; no settings is active', async () => {
  const w = world();
  w.kv.set('prefs:dq', JSON.stringify({ reach: 'quiet', aims: [{ k: 'intent', t: 'agent memory evals' }] }));
  w.kv.set('prefs:bo', JSON.stringify({ reach: 'quiet', aims: [{ k: 'intent', t: 'meet people building retrieval for agent memory' }] }));
  const rec0 = await eroomTurn(w.env, w.deps([]), w.st, 'aie', [{ kind: 'arrive', h: 'dq' }]);
  assert.deepEqual(rec0.proposed, []);
  assert.equal(w.calls.length, 0);
  const rec = await eroomTurn(w.env, w.deps([{ proposals: [{ members: ['dq', 'bo'], topic: 'agent memory evals', cards: { dq: 'Bo Lee builds memory compression for long-context agents, which your evals measure.', bo: 'Dee Quiet works on agent memory evals, a way to test your compression.' } }] }]), w.st, 'aie', [{ kind: 'group', h: 'dq', members: ['dq', 'bo'] }], { group: { members: ['dq', 'bo'], owners: ['dq', 'bo'] } });
  assert.deepEqual(rec.proposed.map((p) => p.members), [['dq', 'bo']]);
  assert.equal(rec.proposed[0].status.dq, 'quiet');
  assert.equal(rec.proposed[0].status.bo, 'quiet');
  const src2 = readFileSync(new URL('../../relink-relay/live/event-room.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src2, /quiet people only/);
  assert.doesNotMatch(src2, /p\.mode === "quiet" && m\.mode === "quiet"/);
  assert.match(src2, /load\(h\) >= expose && await contactOf\(h\)/);
  assert.match(src2, /mode: pf\.reach === "quiet" \? "quiet" : "active"/);
});

// 11-05, the user: "很多用户都提到找 agent 或者相关的人。你看一下我们的 room 有没有把这个 chat context 及时抽取，然后去给他们做
// 相互的配对推荐": whom someone with a bot wants to meet, as the harness model's call reads it, goes to the room as an update
// carrying their words; someone without a bot keeps the gate, their ask kept as a goal of their setup
import { askOf, roomAsk, eroomQueue, keepAsk, EROOM } from '../../relink-relay/live/event-room.js';
const roomStore = () => { const m = new Map(); return { m, get: async (k) => Array.isArray(k) ? new Map(k.filter((x) => m.has(x)).map((x) => [x, m.get(x)])) : m.get(k), put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) m.set(a, b); else m.set(k, v); }, delete: async (k) => m.delete(k) }; };

test('what the ask is comes from the harness call: find_people need, a knock, setup_add goals; nothing else', () => {
  assert.equal(askOf('find_people', { need: '  谁在做 agent  ' }), '谁在做 agent');
  assert.equal(askOf('knock', { to: '@heygenjoe', note: '想聊出海视频 agent' }), '想聊出海视频 agent (asked to meet @heygenjoe)');
  assert.equal(askOf('knock', { to: 'heygenjoe' }), 'asked to meet @heygenjoe');
  assert.equal(askOf('setup_add', { about: '我做出海', goals: '想认识出海AI公司的海外运营' }), '想认识出海AI公司的海外运营');
  assert.equal(askOf('setup_add', { about: '我做出海' }), '');
  assert.equal(askOf('ask_person', { handle: 'ann', question: 'x' }), '');
  assert.ok(askOf('find_people', { need: 'x'.repeat(900) }).length <= EROOM.ASK_LEN);
});

test('an ask from a bot owner: kept on their draft, one update with the ask; asks within a few minutes merge into it', async () => {
  const w = world(), st = roomStore(), node = 'aie', says = [], now = Date.now();
  const d = (me) => ({ me, review: async () => null, say: async (text, existing) => { says.push({ text, existing }); return { draft: 'd1', changed: [{}] }; }, push: (h, ask) => eroomQueue(w.env, st, node, { kind: 'update', h, ask }, now), started: async () => { throw new Error('not asked'); }, keep: async () => { throw new Error('not kept'); } });
  const r = await roomAsk('find_people', { need: '我想找 heygen 的 CTO' }, d('ann'));
  assert.equal(r.own, true);
  assert.deepEqual(says, [{ text: '我想找 heygen 的 CTO', existing: true }]);
  let q = st.m.get('erq');
  assert.equal(q.length, 1);
  assert.deepEqual({ kind: q[0].kind, h: q[0].h, ask: q[0].ask }, { kind: 'update', h: 'ann', ask: '我想找 heygen 的 CTO' });
  assert.equal(st.m.get('erask:ann').length, 1);
  // a second ask before the turn: the same event, the asks merged; the same words again: nothing new
  await roomAsk('knock', { to: 'bo', note: '聊 agent 记忆' }, d('ann'));
  await roomAsk('find_people', { need: '我想找 heygen 的 CTO' }, d('ann'));
  q = st.m.get('erq');
  assert.equal(q.length, 1, 'one update per person');
  assert.match(q[0].ask, /heygen 的 CTO · 聊 agent 记忆 \(asked to meet @bo\)/);
  assert.equal(st.m.get('erask:ann').length, 2);
  // the turn took it; a new ask within UPDATE_GAP waits for the gap, then one turn
  st.m.set('erq', []);
  await eroomQueue(w.env, st, node, { kind: 'update', h: 'ann', ask: '出海AI公司的海外运营' }, now + 6e4);
  await eroomQueue(w.env, st, node, { kind: 'update', h: 'ann', ask: '做 agent 的人' }, now + 7e4);
  q = st.m.get('erq');
  assert.equal(q.length, 1);
  assert.equal(q[0].after, now + EROOM.UPDATE_GAP);
  assert.match(q[0].ask, /海外运营 · 做 agent 的人/);
  // the same ask with nothing else new once the room saw it: nothing queued
  st.m.set('erq', []); st.m.set('erup:ann', 0);
  const { roomFp } = await import('../../relink-relay/live/event-room.js');
  st.m.set('erfp:ann', roomFp(JSON.parse(w.kv.get('prefs:ann')), JSON.parse(w.kv.get('dir:full'))[0], st.m.get('erask:ann'), now + 8e4));
  assert.deepEqual(await eroomQueue(w.env, st, node, { kind: 'update', h: 'ann', ask: '做 agent 的人' }, now + 8e4), { skipped: 'nothing new' });
  assert.equal(st.m.get('erq').length, 0);
});

test('the room prompt carries the ask as their intent now, and the embedding seeks it', async () => {
  const w = world();
  w.st.put('erask:ann', [{ t: '我想找 heygen 的 CTO', at: Date.now() - 6e4 }, { t: '想认识出海AI公司的海外运营', at: Date.now() }]);
  w.st.put('erask:cy', [{ t: 'old ask', at: Date.now() - EROOM.ASK_TTL - 1 }]);
  const texts = [];
  const base = w.deps([{ proposals: [], handled: { ann: 'nothing fits' } }]);
  const rec = await eroomTurn(w.env, { ...base, embed: async (t) => { texts.push(...t); return base.embed(t); } }, w.st, 'aie', [{ kind: 'update', h: 'ann', ask: '想认识出海AI公司的海外运营' }]);
  assert.equal(rec.err, null);
  assert.match(w.calls[0], /== ann: said in the chat whom they are looking for: "想认识出海AI公司的海外运营"/);
  assert.match(w.calls[0], /looking for now \(said in the chat, their current intent\): 想认识出海AI公司的海外运营 · 我想找 heygen 的 CTO/);
  assert.doesNotMatch(w.calls[0], /old ask/, 'an ask past ASK_TTL is gone');
  assert.match(EROOM_SYS_TEXT(), /their current intent, and comes before their older aims/);
  assert.ok(texts.some((t) => t.startsWith('Seeks: 想认识出海AI公司的海外运营')));
  assert.match(roomLine(rec), /^ann 在找：想认识出海AI公司的海外运营 →/);
  assert.equal(rec.events[0].ask, '想认识出海AI公司的海外运营');
});
const EROOM_SYS_TEXT = () => readFileSync(new URL('../../relink-relay/live/event-room.js', import.meta.url), 'utf8');

test('no bot: no room event; the ask is a goal of their setup (kept before it starts, said once started); a confirmed one being built: kept on the draft and for its arrival', async () => {
  const pushes = [], says = [], kept = [];
  const d = (o) => ({ me: '', review: async () => o.rv || null, say: async (text, existing) => { says.push({ text, existing }); return {}; }, push: async (h, ask) => { pushes.push({ h, ask }); return { queued: 1 }; }, started: async () => !!o.started, keep: async (ask) => kept.push(ask) });
  let r = await roomAsk('find_people', { need: '谁在做 agent' }, d({}));
  assert.equal(r.kept, true);
  assert.deepEqual(kept, ['谁在做 agent']);
  r = await roomAsk('knock', { to: 'bo', note: 'hi' }, d({ started: true }));
  assert.deepEqual(says, [{ text: 'hi (asked to meet @bo)', existing: false }]);
  assert.equal(await roomAsk('setup_add', { goals: '找投资人' }, d({ started: true })).then((x) => x.said), undefined, 'setup_add goes to setup through hSetup');
  assert.equal(pushes.length, 0, 'no room event without a bot');
  // confirmed, the bot being built under a handle: on the draft and as an update the room keeps for the arrival
  says.length = 0;
  await roomAsk('find_people', { need: '出海运营' }, d({ rv: { handle: 'newh' } }));
  assert.deepEqual(says, [{ text: '出海运营', existing: true }]);
  assert.deepEqual(pushes, [{ h: 'newh', ask: '出海运营' }]);
  // the room's queue for a bot not in the room yet: kept, then carried on its arrival
  const w = world(), st = roomStore();
  assert.deepEqual(await eroomQueue(w.env, st, 'aie', { kind: 'update', h: 'newh', ask: '出海运营' }), { skipped: 'not listed', kept: '出海运营' });
  w.kv.set('unlisted:newh', JSON.stringify({ entry: { handle: 'newh', name: 'N', blurb: '做出海' } }));
  await eroomQueue(w.env, st, 'aie', { kind: 'arrive', h: 'newh' });
  assert.deepEqual(st.m.get('erq').map((e) => [e.kind, e.h, e.ask]), [['arrive', 'newh', '出海运营']]);
  // the relay: the harness hands each call to roomAsk; setup flushes what was kept at its start; join takes existing
  assert.match(src, /if \(askOf\(c\.tool, args\)\) this\.roomAsk\(c\.tool, args, C\)\.catch/);
  assert.match(src, /const asks = await st\.get\("ob:asks"\) \|\| \[\];\n      if \(asks\.length\) \{ await st\.delete\("ob:asks"\); for \(const x of asks\) await call\("im\/say", \{ text: x \}\); \}/);
  assert.match(src, /push: \(h, ask\) => eroomEvent\(env, node, \{ kind: "update", h, ask \}\)/);
  // join's im/say with existing makes no draft for a contact with none in use: tested on the route itself in
  // andbot-join/test/backend.test.mjs ('im/say for a contact without a draft in use makes none')
});

test('an arrival already handled is not run again unless something changed', async () => {
  const w = world(), st = roomStore(), now = Date.now();
  assert.equal((await eroomQueue(w.env, st, 'aie', { kind: 'arrive', h: 'bo' }, now)).queued, 1);
  // pushed again a minute later with nothing changed (a build step tried again, a second listing): not queued
  st.m.set('erq', []);
  assert.deepEqual(await eroomQueue(w.env, st, 'aie', { kind: 'arrive', h: 'bo' }, now + 6e4), { skipped: 'arrived just now' });
  // the room read them in a turn: the same arrival later is nothing new
  const rec = await eroomTurn(w.env, w.deps([{ proposals: [], handled: { bo: 'nothing' } }]), st, 'aie', [{ kind: 'arrive', h: 'bo' }]);
  assert.ok(rec.finished);
  assert.deepEqual(await eroomQueue(w.env, st, 'aie', { kind: 'arrive', h: 'bo' }, now + EROOM.ARRIVE_GAP + 1), { skipped: 'already in the room' });
  // something changed (their aims): they are taken again
  w.kv.set('prefs:bo', JSON.stringify({ reach: 'active', aims: [{ k: 'intent', t: 'meet investors in agent infra' }] }));
  assert.equal((await eroomQueue(w.env, st, 'aie', { kind: 'arrive', h: 'bo' }, now + EROOM.ARRIVE_GAP + 2)).queued, 1);
  // one the room could not read: pushed again within the gap is not queued; the room's own once-more stays
  assert.equal((await eroomQueue(w.env, st, 'aie', { kind: 'arrive', h: 'ghost' }, now)).queued, 2);
  assert.deepEqual(await eroomQueue(w.env, st, 'aie', { kind: 'arrive', h: 'ghost' }, now + 6e4), { skipped: 'arrived just now' });
});

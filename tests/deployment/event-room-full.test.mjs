import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shownKey, waitOrder, aliveToday, ALIVE_MS } from '../../relink-relay/live/match.js';
import { eroomTurn, ownerPass, ownersOf, wholeText, wholeForget, wl, FULL, ACTIVE_MS, callW, roomLine, simMatrix, clustersOf, pairScore, JUDGE_SYS, ROUND_GROUP } from '../../relink-relay/live/event-room.js';

// 11-05, the user: "一个用户的 bot 创建后…要拿它的全部上下文，去和各个桌的全部上下文做匹配"; "我们优先把自己已经创建了 bot、
// 现在已经在对话的这些用户，一定要专门拿房间去碰撞": the owners pass, everyone read whole
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

function world(o = {}) {
  const kv = new Map(), match = new Map(), room = new Map(), sent = [], calls = [];
  const dir = [
    { handle: 'ann', name: 'Ann One', affiliation: 'Acme AI', blurb: 'Builds the retrieval layer of agent memory' },
    { handle: 'bo', name: 'Bo Lee', affiliation: 'Lab X', blurb: 'Builds memory compression for long-context agents' },
    { handle: 'cy', name: 'Cy Chen', affiliation: 'Fund C', blurb: 'Invests in early AI infrastructure' },
    { handle: 'sp', name: 'Speaker Prep', affiliation: 'BigCo', blurb: 'Talk on agent memory (prepared by the organizers)' },
    { handle: 'old', name: 'Old Sim', affiliation: 'Q', blurb: 'agent memory evals' },
  ];
  kv.set('dir:full', JSON.stringify(dir));
  for (const e of dir) { kv.set(`prefs:${e.handle}`, JSON.stringify({ reach: 'active', aims: [{ k: 'intent', t: `meet people near ${e.blurb}` }] })); kv.set(`ownerc:${e.handle}`, `web-s${e.handle}0000000`); }
  const roster = new Map([['ann', { status: 'claimed' }], ['bo', { status: 'built' }], ['cy', { status: 'claimed' }], ['sp', { status: 'claimed' }], ['old', { status: 'simulated' }]]);
  const env = { RL: { get: async (k, t) => { const v = kv.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); }, list: async () => ({ keys: [], list_complete: true }) }, MATCH_EXPOSE: '4' };
  const st = { get: async (k) => Array.isArray(k) ? new Map(k.filter((x) => room.has(x)).map((x) => [x, room.get(x)])) : room.get(k), put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) room.set(a, b); else room.set(k, v); } };
  const vec = (t) => { const v = new Array(8).fill(0.1); if (/memory/i.test(t)) v[0] = 1; if (/retriev/i.test(t)) v[1] = 1; if (/compress/i.test(t)) v[2] = 1; if (/invest/i.test(t)) v[3] = 1; return v; };
  // each person's sources: long, so a clip would show
  const sources = { ann: [{ label: 'ann notes', text: 'ANN-WHOLE ' + 'retrieval detail. '.repeat(400) + 'ANN-END' }], bo: [{ label: 'bo paper', text: 'BO-WHOLE ' + 'compression detail. '.repeat(300) + 'BO-END' }], cy: [{ label: 'cy thesis', text: 'CY-WHOLE invest thesis CY-END' }] };
  const said = { ann: ['I want to meet people who compress agent memory', 'also investors'], bo: ['hello, looking for retrieval folks'], cy: [] };
  const last = { ann: Date.now() - 10 * 6e4, bo: Date.now() - 5 * 36e5, cy: Date.now() - 6e4 };
  // the model: for the person of the turn, a pair with the first candidate listed
  const room0 = async (msgs) => {
    const body = msgs[1].content; calls.push(body);
    const h = (body.match(/^== (\w+):/m) || [])[1], c = (body.match(new RegExp(`Candidates for @${h}, best first:\\n@(\\w+)`)) || [])[1];
    if (!h || !c) return JSON.stringify({ proposals: [], handled: {} });
    return JSON.stringify({ proposals: [{ members: [h, c], topic: 'agent memory', cards: { [h]: `They work on something close to what you build, worth a talk.`, [c]: `They build something close to your work, worth a talk.` } }], handled: { [h]: 'paired' } });
  };
  const deps = {
    members: async () => roster,
    presets: async () => ({ sp: { node: 'aie', name: 'Speaker Prep' } }),
    embed: async (texts) => texts.map(vec),
    room: o.room || room0,
    whole: async (h) => sources[h] || [],
    said: async (h) => said[h] || [],
    lastSaid: async (h) => last[h] || 0,
    evidence: async () => [{ text: 'a passage' }],
    state: { stGet: async (keys) => Object.fromEntries(keys.filter((k) => match.has(k)).map((k) => [k, match.get(k)])), stPut: async (x) => { for (const [a, b] of Object.entries(x)) match.set(a, b); }, stBump: async (keys) => { for (const k of keys) match.set(k, (+match.get(k) || 0) + 1); } },
    chatZh: async () => false,
    deliver: async (c, text) => { sent.push({ c, text }); return 'sent'; },
  };
  return { env, st, kv, match, room, sent, calls, deps, roster, sources };
}

test('a person whole: their chat words and every source, unclipped under the cap; past it, cut with a mark', () => {
  const t = wholeText({ role: 'Acme', ask: 'find X', seeks: 'intent: Y', offers: 'digest Z' }, [{ label: 's1', text: 'A'.repeat(20000) + 'TAIL' }], ['my own words, whole']);
  assert.ok(t.includes('A'.repeat(20000) + 'TAIL'));
  assert.match(t, /their own words in the chat, whole, oldest first:\n- my own words, whole/);
  assert.match(t, /looking for now \(said in the chat, their current intent\): find X/);
  const big = wholeText({}, [{ label: 's', text: '记'.repeat(FULL.PERSON_W) }], []);
  assert.ok(wl(big) <= FULL.PERSON_W + 20 && /… \[cut\]$/.test(big));
  assert.equal(wl('ab记'), 4);
  assert.equal(callW({}), FULL.CALL_W);
  assert.equal(callW({ EROOM_CTX_W: '300000' }), 300000);
});

test('the owners pool: built or claimed by themselves, never a preset, a simulation or a chat person', () => {
  const roster = new Map([['a', { status: 'claimed' }], ['b', { status: 'built' }], ['p', { status: 'claimed' }], ['s', { status: 'simulated' }], ['sima01', { status: 'claimed' }], ['c_0123456789abcdef', { status: 'built' }]]);
  assert.deepEqual(ownersOf(roster, { p: {} }), ['a', 'b']);
});

test('owners pass, dry: those talking now first, each owner read whole against the owners, at least one result each, nothing written or sent', async () => {
  const w = world();
  const run = await ownerPass(w.env, w.deps, w.st, { id: 'r1', node: 'aie', dry: true, mode: 'each' });
  assert.equal(run.state, 'done');
  // ann and cy wrote within ACTIVE_MS, bo 5 hours ago; the preset speaker and the simulation are not owners
  assert.deepEqual(run.active, ['cy', 'ann']);
  assert.deepEqual(run.order, ['cy', 'ann', 'bo']);
  assert.ok(ACTIVE_MS >= 36e5);
  for (const h of ['ann', 'bo', 'cy']) assert.ok(run.got[h] >= 1, `${h} has a result`);
  assert.ok(run.proposals.every((p) => p.dry && Object.values(p.status).every((s) => s === 'dry')));
  assert.equal(w.sent.length, 0, 'nothing sent');
  assert.ok(![...w.match.keys()].some((k) => /^(p|pk|x):/.test(k)), 'nothing written');
  // no pair twice in one dry pass
  const keys = run.proposals.map((p) => [...p.members].sort().join('|'));
  assert.equal(new Set(keys).size, keys.length, JSON.stringify(run.proposals.map((p) => [p.for, p.phase, p.members])));
  // the whole source and their own words reached the prompt, unclipped; the owners phase lists owners only
  const annTurn = w.calls.find((c) => /^== ann: built their own agent/m.test(c));
  assert.ok(annTurn.includes(w.sources.ann[0].text), 'ann whole');
  assert.ok(annTurn.includes('- I want to meet people who compress agent memory'));
  assert.match(annTurn, /others who built their own agent/);
  const ownersPart = annTurn.split('Candidates for @ann')[1];
  assert.ok(ownersPart.includes('BO-END') && !/@sp ·/.test(ownersPart.split('The people of this event')[0]), 'owners first, the preset speaker not among them');
  // then the rest: the prepared speaker is not among them (11-06, the user: "那些预置的主要是响应用户的查询，以及可以把留言留着回头推过去")
  const rest = w.calls.find((c) => /^== ann: .*the event's other members/m.test(c));
  assert.ok(!rest || !/@sp · Speaker Prep/.test(rest));
  assert.ok(run.w > 0 && run.w <= callW(w.env));
});

test('owners pass, real: cards go out, a no is never put together again, and the room logs the turns', async () => {
  const w = world();
  w.match.set('off:ann', { bo: { act: 'no', at: Date.now(), id: 'old' } });
  const run = await ownerPass(w.env, w.deps, w.st, { id: 'r2', node: 'aie', only: ['ann'] });
  assert.deepEqual(run.order, ['ann']);
  assert.ok(run.proposals.length >= 1);
  assert.ok(!run.proposals.some((p) => p.members.includes('ann') && p.members.includes('bo')), 'a no stays a no');
  assert.ok(w.sent.length >= 2);
  assert.ok([...w.match.keys()].some((k) => k.startsWith('pk:')));
  assert.match(roomLine(w.room.get('erlog').at(-1)), /ann 全量碰撞/);
});

test('a candidate list bigger than the window goes in over several calls', async () => {
  const w = world();
  w.env.EROOM_CTX_W = '30000';
  w.sources.cy = [{ label: 'cy', text: 'CY-WHOLE ' + 'invest. '.repeat(1500) }];
  wholeForget('cy');
  const run = await ownerPass(w.env, w.deps, w.st, { id: 'r3', node: 'aie', dry: true, only: ['ann'] });
  const ownerTurns = w.calls.filter((c) => /^== ann: built their own agent.*others who built/m.test(c));
  assert.ok(ownerTurns.length >= 2, `owners in ${ownerTurns.length} calls ${JSON.stringify(w.calls.map((c) => [c.slice(0, 120), c.length]))}`);
  assert.ok(run.turns >= 2);
});

test('the relay: an owner pass is scheduled by the alarm and by chat activity', () => {
  for (const k of ['return this.eroomOwnerTick();', 'if (me && S.node) ownerChatPass(env, S.node, me);', 'whole: async (h) => isChatKey(h) ? [] : doStub(env.PERSON, h).sourcesWhole({ others: true })', 'roomSaid() {']) assert.ok(src.includes(k), k);
});

// 11-05, the user: "不就是所有人一起建好协方差矩阵，然后把相关性高的分成几组分别跑吗？"; "做多组不同组合的 diff…把高的和低的踢出去再去做
// 组合…所有的两两组合你都穷尽之后，再去细跑"; "等人数多了之后，你就可以四个四个、八个八个地分"
test('the matrix is symmetric; the groups cover every must within the weight cap and size, at most two groups each', () => {
  const rnd = (k) => Array.from({ length: 6 }, (_, i) => Math.sin(k * 7.3 + i * 1.7));
  const ps = Array.from({ length: 30 }, (_, k) => ({ handle: `h${k}`, sv: rnd(k), ov: rnd(k + 0.5) }));
  const M = simMatrix(ps);
  for (let i = 0; i < 30; i++) { assert.equal(M[i][i], 0); for (let j = 0; j < 30; j++) assert.equal(M[i][j], M[j][i]); }
  assert.equal(pairScore(ps[1], ps[2]), pairScore(ps[2], ps[1]));
  const w = ps.map((_, k) => 1000 + (k % 5) * 3000), cap = 20000, must = new Set(ps.map((_, i) => i));
  const gs = clustersOf(M, w, { cap, must, max: ROUND_GROUP.MAX });
  const n = new Map();
  for (const g of gs) {
    assert.ok(g.m.length >= 2 && g.m.length <= ROUND_GROUP.MAX, `size ${g.m.length}`);
    assert.ok(g.m.reduce((a, i) => a + w[i], 0) <= cap, 'weight cap');
    for (const i of g.m) n.set(i, (n.get(i) || 0) + 1);
  }
  for (const i of must) assert.ok(n.get(i) >= 1, `${i} in a group`);
  assert.ok([...n.values()].every((x) => x <= 2), 'at most two groups each');
  // only owner–other pairs: no group without both kinds
  const own = ps.map((_, i) => i < 10);
  for (const g of clustersOf(M, w, { cap, must: new Set([0, 1, 2]), allow: (i, j) => own[i] !== own[j] })) assert.ok(g.m.some((i) => own[i]) && g.m.some((i) => !own[i]));
});

// the model for the groups pass: judging (high/low/unsure by a table, unsure turning on a second look) and the detailed
// round (a pair for each strong fit listed)
function groupsModel(w, o = {}) {
  const seen = new Map(), live = { n: 0, max: 0 };
  const verdict = (a, b) => {
    const k = [a, b].sort().join('|');
    const t = { 'ann|bo': 'high', 'ann|cy': 'unsure', 'ann|sp': 'unsure', 'bo|cy': 'low' }[k] || 'low';
    if (t !== 'unsure') return t;
    seen.set(k, (seen.get(k) || 0) + 1);
    return seen.get(k) > 2 ? (k === 'ann|sp' ? 'high' : 'low') : 'unsure';
  };
  const fn = async (msgs) => {
    live.n++; live.max = Math.max(live.max, live.n);
    await new Promise((r) => setTimeout(r, o.delay || 20));
    live.n--;
    const body = msgs[1].content; w.calls.push(body);
    if (msgs[0].content === JUDGE_SYS) {
      const pairs = [...body.matchAll(/^- @(\S+) and @(\S+)$/gm)].map((m) => [m[1], m[2]]);
      w.judged.push(...pairs.map(([a, b]) => [a, b].sort().join('|')));
      return JSON.stringify({ pairs: pairs.map(([a, b]) => ({ a, b, fit: verdict(a, b) })) });
    }
    const strong = (body.match(/propose among these[^:]*: (.*)\.$/m) || [])[1] || '';
    const props = strong.split('; ').map((x) => x.match(/@(\S+) and @(\S+)/)).filter(Boolean).map((m) => ({ members: [m[1], m[2]], topic: 'agent memory', cards: { [m[1]]: 'They work on something close to what you build, worth a talk.', [m[2]]: 'They build something close to your work, worth a talk.' } }));
    return JSON.stringify({ proposals: props, handled: {} });
  };
  return { fn, live };
}

test('groups pass, dry: everyone judged in parallel groups, the unsure regrouped, low never asked again, the high written up once, nothing sent', async () => {
  const w = world(); w.judged = [];
  const m = groupsModel(w); w.deps.room = m.fn;
  const lines = [];
  const byRound = [];
  const run = await ownerPass(w.env, w.deps, w.st, { id: 'g1', node: 'aie', dry: true }, { onLine: (t) => lines.push(t), onTurn: (r) => { if (r.judge) byRound.push(...Object.keys(r.verdicts).map((k) => [r.round, k])); } });
  assert.equal(run.mode, 'groups');
  assert.equal(run.state, 'done');
  assert.deepEqual(run.order, ['cy', 'ann', 'bo']);
  assert.ok(run.rounds.length >= 2, JSON.stringify(run.rounds));
  assert.equal(run.verdicts['ann|bo'], 'high');
  assert.equal(run.verdicts['ann|sp'], 'high', 'an unsure pair settled in a later round');
  assert.equal(run.verdicts['bo|cy'], 'low');
  // a pair judged low in a round is never judged in a later one
  const r1 = byRound.filter(([r]) => r === 1).map(([, k]) => k);
  const later = byRound.filter(([r, k]) => r > 1 && r1.includes(k)).map(([, k]) => k);
  assert.ok(r1.length && !later.includes('bo|cy') && !later.includes('ann|bo'), JSON.stringify(later));
  // the detailed round: each high pair proposed once, dry
  const keys = run.proposals.map((p) => [...p.members].sort().join('|'));
  // ann|sp is high too, but ann has bo, who built a bot: the preset speaker is left out for her (presetsLast, 11-05)
  assert.ok(keys.includes('ann|bo') && !keys.includes('ann|sp'), JSON.stringify(keys));
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(run.proposals.every((p) => p.dry));
  assert.equal(w.sent.length, 0);
  assert.ok(![...w.match.keys()].some((k) => /^(p|pk|x):/.test(k)), 'nothing written');
  assert.ok(run.groups.every((g) => g.members.length <= ROUND_GROUP.MAX && g.w <= callW(w.env) && !g.judge && !g.verdicts));
  assert.ok(lines.some((t) => /^全量碰撞第 1 轮：\d+ 组并行判断/.test(t)) && lines.some((t) => /^全量碰撞细跑：\d+ 组并行写卡/.test(t)), lines.join('\n'));
  // judged whole: the sources reached the judging calls
  assert.ok(w.calls.some((c) => c.includes('ANN-END') && c.includes('BO-END')));
});

test('groups pass, real: groups run at once, each proposal written and sent once', async () => {
  const w = world(); w.judged = [];
  const m = groupsModel(w, { delay: 60 }); w.deps.room = m.fn;
  // more people than a group holds: several groups (here, groups of three)
  w.env.EROOM_GROUP_MAX = '3';
  const run = await ownerPass(w.env, w.deps, w.st, { id: 'g2', node: 'aie' });
  assert.equal(run.state, 'done');
  assert.ok(run.groups.filter((g) => g.round === 1).length >= 2);
  assert.ok(m.live.max >= 2, `in flight at once: ${m.live.max}`);
  const keys = run.proposals.map((p) => [...p.members].sort().join('|'));
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.includes('ann|bo'), JSON.stringify({ keys, refused: run.refused, groups: run.groups.map((g) => [g.round, g.kind, g.members, g.state, g.err, g.verdicts]) }));
  assert.ok([...w.match.keys()].filter((k) => k.startsWith('pk:')).length === keys.length);
  assert.ok(w.sent.length >= 2);
  assert.match(roomLine(w.room.get('erlog').at(-1)), /全量碰撞一组/);
});

test('a single owner\'s pass still goes each: that owner against everyone', async () => {
  const w = world();
  const run = await ownerPass(w.env, w.deps, w.st, { id: 'g3', node: 'aie', dry: true, only: ['ann'] });
  assert.equal(run.mode, 'each');
  assert.ok(w.calls.some((c) => /^== ann: built their own agent/m.test(c)));
  assert.ok(run.proposals.length >= 1);
});

test('no cap (11-06): 8 shown already and the cards still go, to someone here today and to someone not', async () => {
  // 11-06, the user: "你赶紧把这个取消掉，不设任何上限，全部打开 然后该补发的给他们补发"
  for (const last of [Date.now() - 6e4, Date.now() - 30 * 36e5]) {
    const w = world();
    w.env.MATCH_POOL = 'all';
    w.deps.lastSaid = async () => last;
    w.match.set(shownKey('ann'), 8);
    const run = await ownerPass(w.env, w.deps, w.st, { id: 'm1', node: 'aie', only: ['ann'] });
    const mine = run.proposals.filter((p) => p.members.includes('ann'));
    assert.ok(mine.length >= 1 && mine.every((p) => p.status.ann !== 'wait'), JSON.stringify(mine.map((p) => p.status)));
    assert.ok(!(w.match.get('wait:aie') || []).some((x) => x.h === 'ann'));
  }
});

test('final dedup in the room: two shown to each other long ago (past OPEN_DAYS, unanswered) are not proposed again', async () => {
  const w = world();
  const old = Date.now() - 40 * 864e5;
  w.match.set('p:o1', { id: 'o1', node: 'aie', kind: 'pair', members: ['ann', 'bo'], at: old, names: { ann: 'Ann One', bo: 'Bo Lee' }, status: { ann: 'feishu', bo: 'feishu' } });
  w.match.set('x:aie:ann', [{ id: 'o1', at: old, w: ['bo'] }]); w.match.set('x:aie:bo', [{ id: 'o1', at: old, w: ['ann'] }]);
  const run = await ownerPass(w.env, w.deps, w.st, { id: 'd1', node: 'aie', only: ['ann'] });
  assert.ok(!run.proposals.some((p) => p.members.includes('ann') && p.members.includes('bo')), JSON.stringify(run.proposals.map((p) => p.members)));
  assert.ok(run.refused.some((r) => /already shown to each other/.test(r)), JSON.stringify(run.refused));
  assert.ok(!w.sent.some((x) => /Bo Lee/.test(x.text) && x.c === 'web-sann0000000'));
});

// 11-06, the user: "尽量推今天早上活跃的用户，而不是昨天活跃的用户，因为很多人今天没有再参会了"
test('waiting cards go out yes first, then those whose others are here today, then the oldest', () => {
  const now = Date.now(), alive = new Map([['b', now - 6e4], ['c', now - 11 * 36e5], ['d', now - 2 * 36e5]]);
  assert.ok(aliveToday(now - 6e4, now) && !aliveToday(now - ALIVE_MS - 1, now) && !aliveToday(0, now));
  const P = (id, ...o) => ({ id, members: ['a', ...o] });
  const xs = [
    { p: P('old-gone', 'c'), at: 1 }, { p: P('here', 'b'), at: 3 }, { p: P('half', 'b', 'c'), at: 2 },
    { p: P('yes-gone', 'c'), at: 4, yes: true }, { p: P('here-old', 'd'), at: 0 },
  ];
  assert.deepEqual(waitOrder(xs, 'a', alive, now).map((x) => x.p.id), ['yes-gone', 'here-old', 'here', 'half', 'old-gone']);
});

// 11-06, the user: "优先推今天进来的人和活跃的人，哪怕契合度相对低一点。还是要看这两个的综合打分，今天进来的人占比会更高"
test('the combined score: joined today weighs more than wrote today, both over a little more fit, only among the best by fit', async () => {
  const { freshOrder, FRESH } = await import('../../relink-relay/live/match.js');
  const now = Date.now(), alive = new Map([['act', now - 6e4]]);
  const xs = [{ h: 'fit', s: 0.70 }, { h: 'act', s: 0.66 }, { h: 'new', s: 0.60 }, { h: 'far', s: 0.20 }];
  const got = freshOrder(xs, 1, (h) => h === 'new' || h === 'far', alive, now).map((x) => x.h);
  assert.deepEqual(got, ['new', 'act', 'fit', 'far']);
  assert.ok(FRESH.JOIN > FRESH.ACTIVE);
});

// 11-06 ~14:20, the user: "已经不活跃的，昨天的都先拿掉，从这个推荐池子里…或者你就新建一个池子，专门推这个，昨天那个大池子先暂停"
test("today's pool: someone who has not written within ALIVE_MS (and did not join today) is nobody's candidate; MATCH_POOL all brings them back", async () => {
  const run1 = async (pool) => {
    const w = world();
    if (pool) w.env.MATCH_POOL = pool;
    w.deps.lastSaid = async (h) => h === 'bo' ? Date.now() - 30 * 36e5 : Date.now() - 6e4;
    const run = await ownerPass(w.env, w.deps, w.st, { id: 'tp' + (pool || ''), node: 'aie', only: ['ann'], dry: true, mode: 'each' });
    return run.proposals.filter((p) => p.members.includes('ann')).flatMap((p) => p.members);
  };
  assert.ok(!(await run1()).includes('bo'));
  const { todayPool } = await import('../../relink-relay/live/match.js');
  assert.equal(todayPool({}), true); assert.equal(todayPool({ MATCH_POOL: 'all' }), false);
});

// 11-06 ~14:20, the user: "当前活跃的、对方已经同意的，赶紧推"
test("today's pool in the job: only those here today, and the yes cards of each one here sent again once", () => {
  const job = readFileSync(new URL('../../relink-relay/live/match.js', import.meta.url), 'utf8');
  assert.match(job, /const here = !simRun && todayPool\(env\) && deps\.lastSaid \? await hereOf\(deps, \[\.\.\.roster\.keys\(\)\], \(h\) => roster\.get\(h\)\?\.since, now\) : null;/);
  assert.match(job, /\(!here \|\| here\.has\(e\.handle\)\)/);
  assert.match(job, /rep\.yesFirst = await yesFirst\(env, deps, S, node, \[\.\.\.here\], C\)/);
  assert.match(job, /const r = await rebundle\(env, deps, node, h, c, zh, prefs, room, true, \{ strong: true \}\)/);
  assert.match(job, /`yesp:\$\{id\}:\$\{h\}`, Date\.now\(\)/);
});

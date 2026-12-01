import test from 'node:test';
import assert from 'node:assert/strict';
import { contactKind, runMatch, matchAnswer, matchReply, matchTellAll, matchAct, matchHeld, matchInbox, matchDecorate, matchHint, parseAnswers, LOOSE_YES, zhSaid, lastJSON, zhPunct, wrongLang, matchQueue, matchRunGet, matchRunQueued, matchRetext, cardIn, askFallback, matchAsked, mixedUp } from '../../relink-relay/live/match.js';
import {
  pool
} from '../../relink-relay/live/network/presence.js';
import {
  mergeTables, limitsOf, wantsGroup, groupSize, isSim, fingerprint, q8, u8, queueCmp, spread,
  rediscover, openOf, partnersOf, thinOf, rankCandidates, extendOpen, apartOut, offBy, MATCH
} from '../../relink-relay/live/network/ranking.js';
import { matchAck, tellReceipt, matchCard, decorate, taEn, INBOX_CAP } from '../../relink-relay/live/match.js';
// relay code cut from index.js runs without its imports: the quiet check it calls (instant/flags.js)
import { isQuiet as __isQuiet } from '../../relink-relay/live/instant/flags.js';
globalThis.isQuiet = __isQuiet;

// the matching job (relink-relay/live/match.js, 11-02): who wants whom in both directions, circles of three judged
// before anything is written, tables merged, suggestions only to active web members within their cap, answers through
// the usual knock, by number or in words

const kv = () => {
  const m = new Map();
  return {
    m,
    get: async (k, t) => { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; },
    // as KV: a TTL is whole seconds, at least 60, and fits in 32 bits
    put: async (k, v, o) => { if (o?.expirationTtl != null && !(Number.isInteger(o.expirationTtl) && o.expirationTtl >= 60 && o.expirationTtl < 2 ** 31)) throw new Error(`bad ttl ${o.expirationTtl} for ${k}`); m.set(k, String(v)); },
    delete: async (k) => { m.delete(k); },
    list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
  };
};
// the job's Durable Object: values come back as they were put, at once
const doState = () => { const m = new Map(); return { m, stGet: async (keys) => Object.fromEntries(keys.filter((k) => m.has(k)).map((k) => [k, structuredClone(m.get(k))])), stPut: async (o) => { for (const [k, v] of Object.entries(o)) m.set(k, structuredClone(v)); } }; };
// a topic vector
const TOPICS = [/语音|voice|ASR|barge|打断|whisper/i, /具身|机器人|robot|遥操|数据采集|lerobot/i, /评测|eval|benchmark/i, /投资|invest|angel|天使/i, /饭局|dinner/i, /美食|food/i, /游戏|game/i, /音乐|music/i];
const vec = (t) => TOPICS.map((r) => (r.test(t) ? 1 : 0.02));
const store = () => { const m = new Map(); return { m, get: async (k) => Array.isArray(k) ? new Map(k.map((x) => [x, m.get(x)])) : m.get(k), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { for (const x of [].concat(k)) m.delete(x); } }; };

// the knock as the relay keeps it (ContactThread.connKnock): crossing knocks open the pair
function pairs() {
  const all = new Map();
  const pair = (a, b) => {
    const key = [a, b].sort().join('|');
    return {
      connGet: async () => all.get(key) || null,
      connKnock: async (from, to, note, who, match = null) => {
        const c = all.get(key) || { state: 'none' };
        if (c.state === 'open') return { already: 'open' };
        if (c.state === 'knock' && c.from === from) return { already: 'knock' };
        if (c.state === 'knock' && c.from === to) { Object.assign(c, { state: 'open', mutual: true }); return { mutual: true, c }; }
        if (c.state === 'closed' && c.by === to) return { blocked: true };
        const n = { state: 'knock', from, to, note, ...match ? { match } : {} };
        all.set(key, n);
        return { knocked: true, c: n };
      },
      connSet: async (by, act) => { const c = all.get(key); if (act === 'decline' && c?.state === 'knock') Object.assign(c, { state: 'closed', by, how: 'decline' }); return { c }; },
    };
  };
  return { all, pair };
}

function world(people, { judge, write, ask } = {}) {
  // the caps these tests were written for (since 11-05 production makes every suggestion, EXPOSE 30, and shows SHOW at a time)
  const env = { RL: kv(), RELAY_ENV: 'staging', MATCH_EXPOSE: '4', MATCH_DAY_CAP: '3', MATCH_SHOW: '99' };
  const P = pairs(), delivered = [], calls = [];
  const full = [], members = new Map(), wantsOf = {}, selfOf = {}, fail = { want: 0 };
  for (const x of people) {
    full.push({ handle: x.h, name: x.name || x.h, affiliation: x.aff || '', blurb: x.blurb || x.aims.join(' '), vec: vec(x.blurb || x.aims.join(' ')) });
    if (!x.outside) members.set(x.h, { handle: x.h, role: 'attendee' });
    if (x.aims.length || x.reach) env.RL.m.set(`prefs:${x.h}`, JSON.stringify({ reach: x.reach || 'quiet', notify: 'digest', aims: x.aims.map((t, i) => ({ id: `a${i}`, k: 'intent', t, q: t })) }));
    if (typeof x.web === 'string') env.RL.m.set(`ownerc:${x.h}`, x.web);
    else if (x.web !== false) env.RL.m.set(`owner:web-s${x.h}`, x.h);
    wantsOf[x.h] = x.wants || [];
    if (x.self) selfOf[x.h] = x.self;
  }
  env.RL.m.set('dir:full', JSON.stringify(full));
  const threads = new Map();
  const deps = {
    state: doState(),
    members: async () => members,
    embed: async (texts) => texts.map(vec),
    fast: async (messages) => {
      const sys = messages[0].content, user = messages[1].content;
      if (sys.startsWith('People at a tech event')) { calls.push('want'); if (fail.want-- > 0) return '{"oops'; return JSON.stringify(Object.fromEntries([...user.matchAll(/^@([\w-]+) \|/gm)].map((m) => [m[1], selfOf[m[1]] ? { self: selfOf[m[1]], want: wantsOf[m[1]] || [] } : wantsOf[m[1]] || []]))); }
      if (sys.startsWith('A networking service')) { calls.push('ask'); return JSON.stringify(Object.fromEntries([...user.matchAll(/^@([\w-]+) \|/gm)].map((m) => [m[1], ask ? ask(m[1], user) : '']))); }
      calls.push('read');
      return JSON.stringify({ answers: [] });
    },
    llm: async (messages) => {
      const sys = messages[0].content, user = messages[1].content;
      calls.push(sys.startsWith('You judge') ? 'judge' : 'write');
      if (sys.startsWith('You judge')) {
        const hs = [...user.matchAll(/^@([\w-]+) \|/gm)].map((m) => m[1]);
        return JSON.stringify(judge(hs, user));
      }
      const props = JSON.parse(user.slice(user.indexOf('[')));
      // one card per reader: the reasons for that reader and the others' own entries
      const card = (p, c) => write ? write(p, c) : c.write_in === 'English' ? `With ${c.others.map((y) => y.name).join(', ')}: ${c.why_it_fits_the_reader}` : `和${c.others.map((y) => y.name).join('、')}：${c.why_it_fits_the_reader}`;
      // a text written again (wrong language, mixed up): from its card
      if (props[0]?.problem) { const o = {}; for (const x of props) (o[x.id] ||= {})[x.handle] = card({ id: x.id, again: x.problem }, x.card); return JSON.stringify(o); }
      return JSON.stringify(Object.fromEntries(props.map((p) => [p.id, Object.fromEntries(p.cards.map((c) => [c.for, card(p, c)]))])));
    },
    parse: (raw) => JSON.parse(raw),
    evidence: async () => [],
    deliver: async (contact, text, pend) => {
      delivered.push({ contact, text, pend });
      const st = threads.get(contact) || store();
      threads.set(contact, st);
      // as connDeliver: a question is held in the inbox only, never a card to answer with 1-3
      if (pend.kind === 'ask') { const b = (await st.get('conn:inbox')) || []; b.push({ text, ask: { for: pend.for, node: pend.node } }); await st.put('conn:inbox', b); return 'held'; }
      // and news on a card (someone on it said yes): held for the next message, the card shown again with it
      if (pend.kind === 'news') { const b = (await st.get('conn:inbox')) || []; b.push({ text, match: pend.match, for: pend.for, news: true }); await st.put('conn:inbox', b); return 'held'; }
      await matchHeld(st, pend, text);
      return 'held';
    },
    pair: P.pair,
  };
  return { env, deps, P, delivered, calls, threads, wantsOf, selfOf, fail };
}

// a thread as connTurn hands it to the job's answer: its storage and the usual knock / tell
function thread(w, contact) {
  const st = w.threads.get(contact) || store();
  w.threads.set(contact, st);
  const knocks = [], told = [];
  return {
    knocks, told,
    ctx: { storage: st },
    // as ContactThread.connKnockSend: a card answer hands it a sink (one reply for the whole answer) and the card's id
    connKnockSend: async (me, to, note, zh, say, asked, opt = {}) => { const r = await w.P.pair(me.pk, to).connKnock(me.pk, to, note, me); knocks.push({ to, note, r, opt }); const kind = r.already === 'open' ? 'open' : r.mutual ? 'connected' : 'sent'; if (opt.sink) opt.sink({ kind, to, name: to }); else say(r.mutual ? `connected with ${to}` : `sent to ${to}`); },
    connTell: async (me, to, text, zh, say, sink) => { told.push({ to, text }); if (sink) sink({ kind: 'held', to, name: to }); else say(`told ${to}`); },
  };
}
const me = (h) => ({ pk: h, handle: h, name: h, aff: '', contact: `web-s${h}` });
const NODE = 'aie-shanghai-2026';

test('a roster scan bounds concurrent KV reads and preserves every contact and preference', async (t) => {
  const people = Array.from({ length: 96 }, (_, i) => ({ h: 'member-' + i, aims: [] }));
  const { env, deps } = world(people);
  const originalGet = env.RL.get;
  const stats = new Map();
  env.RL.get = async (key, type) => {
    const prefix = /^(prefs:|ownerc:|owner:web-)/.exec(key)?.[1];
    if (!prefix) return originalGet(key, type);
    if (!stats.has(prefix)) stats.set(prefix, { count: 0, active: 0, peak: 0 });
    const s = stats.get(prefix);
    s.count++;
    s.peak = Math.max(s.peak, ++s.active);
    try {
      await new Promise((resolve) => setImmediate(resolve));
      return await originalGet(key, type);
    } finally { s.active--; }
  };
  const report = await runMatch(env, NODE, deps, { dry: true, batch: 2 });
  t.diagnostic(JSON.stringify(Object.fromEntries(stats)));
  for (const prefix of ['prefs:', 'ownerc:', 'owner:web-']) {
    const { count, peak } = stats.get(prefix);
    assert.equal(count, people.length, prefix);
    assert.ok(peak > 1 && peak <= 16, prefix + ' peak ' + peak);
  }
  const contacts = JSON.parse(env.RL.m.get('match:webmap')).map;
  for (const { h } of people) assert.equal(contacts[h], 'web-s' + h);
  assert.deepEqual(report.changed, []);
});

test('a preference read error stops matching before recording a default preference', async () => {
  const { env, deps, delivered, calls } = world([{ h: 'member-a', aims: ['evaluation'] }]);
  const originalGet = env.RL.get;
  env.RL.get = async (key, type) => {
    if (key === 'prefs:member-a') throw new Error('preferences unavailable');
    return originalGet(key, type);
  };
  await assert.rejects(runMatch(env, NODE, deps), /preferences unavailable/);
  assert.equal(deps.state.m.size, 0);
  assert.deepEqual(delivered, []);
  assert.deepEqual(calls, []);
});

const voice = [
  { h: 'linzhou', name: '林舟', reach: 'active', aims: ['中文流式 ASR 语种误判，找被坑过的人'] },
  { h: 'gao-yu', name: '高屿', reach: 'active', aims: ['招实时语音工程师，也想认识做打断 barge-in 的'] },
  { h: 'dana-whitfield', name: 'Dana Whitfield', reach: 'active', aims: ['people doing turn-taking / barge-in in voice agents'] },
  { h: 'xuhe', name: '许禾', reach: 'active', aims: ['找需要真机数据的机器人团队，遥操数据采集'] },
];
const VOICE = ['linzhou', 'gao-yu', 'dana-whitfield'];
const circleJudge = (hs) => {
  const v = hs.every((h) => VOICE.includes(h));
  const pairs = [];
  for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) pairs.push({ a: hs[i], b: hs[j], value: v ? 0.8 : 0.2, kind: 'shared_problem', for_a: `${hs[j]} fights the same streaming ASR problem`, for_b: `${hs[i]} fights the same streaming ASR problem` });
  return { pairs, circle: { value: v ? 0.8 : 0.1, topic: 'streaming ASR and barge-in' } };
};

test('three people with one hard problem are judged as a circle and each gets one card naming the other two', async () => {
  const w = world(voice, { judge: circleJudge });
  const rep = await runMatch(w.env, NODE, w.deps, { now: Date.parse('2026-11-02T10:00:00Z') });
  assert.deepEqual(rep.changed.sort(), ['dana-whitfield', 'gao-yu', 'linzhou', 'xuhe']);
  const circle = rep.proposals.find((p) => p.kind === 'circle');
  assert.ok(circle, JSON.stringify(rep.proposals));
  assert.deepEqual(circle.members.slice().sort(), ['dana-whitfield', 'gao-yu', 'linzhou']);
  assert.deepEqual(w.delivered.map((d) => d.pend.for).sort(), ['dana-whitfield', 'gao-yu', 'linzhou']);
  const lz = w.delivered.find((d) => d.pend.for === 'linzhou');
  assert.match(lz.text, /^你们三位可以一起聊：(高屿（@gao-yu）、Dana Whitfield（@dana-whitfield）|Dana Whitfield（@dana-whitfield）、高屿（@gao-yu）)\n/);
  assert.match(lz.text, /想认识他们的话跟我说一声；不感兴趣也行（对方不会知道），或者以后再说。$/);
  assert.equal(lz.pend.hold, true);
  assert.match(w.delivered.find((d) => d.pend.for === 'dana-whitfield').text, /^The three of you could talk: /);
  // the robot-data person shares nothing with them: never judged with them
  assert.ok(!rep.judged.some((j) => j.members.includes('xuhe')), JSON.stringify(rep.judged));
  // nothing changed: the next run, at once, judges nothing and writes nothing (state read back from the object)
  const n = w.calls.length;
  const again = await runMatch(w.env, NODE, w.deps, { now: Date.parse('2026-11-02T10:00:01Z') });
  assert.deepEqual(again.changed, []);
  assert.equal(w.calls.length, n);
  // a new aim for one of them: only that one is worked on again, and the same people are not suggested twice
  const p = JSON.parse(w.env.RL.m.get('prefs:linzhou'));
  p.aims.push({ id: 'a9', k: 'intent', t: '也想聊 whisper 微调', q: '' });
  w.env.RL.m.set('prefs:linzhou', JSON.stringify(p));
  const third = await runMatch(w.env, NODE, w.deps, { now: Date.parse('2026-11-02T10:20:00Z') });
  assert.deepEqual(third.changed, ['linzhou']);
  assert.equal(w.delivered.length, 3);
  // forced again and again: no second card for anyone
  await runMatch(w.env, NODE, w.deps, { force: true });
  await runMatch(w.env, NODE, w.deps, { force: true });
  assert.equal(w.delivered.length, 3);
});

test('who wants whom, both ways: an investor finds the founders of their thesis, a buyer finds the vendor', async () => {
  const people = [
    { h: 'linjian', name: '林间', reach: 'active', blurb: 'angel investor', aims: ['投资具身智能'], wants: ['Founder of a robot data collection startup'] },
    { h: 'shen-zhiqiu', name: '沈知秋', reach: 'active', blurb: 'angel investor in agent eval infrastructure', aims: ['天使投资 agent 评测'], wants: ['Founder of an agent eval platform'] },
    { h: 'laura', name: 'Laura', reach: 'active', blurb: 'seed investor', aims: ['invest'], wants: [] },
    { h: 'xuhe', name: '许禾', reach: 'active', blurb: 'robot data collection founder', aims: ['找需要真机数据的机器人团队'], wants: ['Robot team that needs real data'] },
    { h: 'ge-changqing', name: '葛长青', reach: 'active', blurb: 'traditional manufacturing company AI lead', aims: ['客服 agent 上线前需要找人做评测，预算有限'], wants: ['Provider of agent eval services for enterprises'] },
    { h: 'bai-yan', name: '白砚', reach: 'active', blurb: 'enterprise agent eval platform founder', aims: ['找企业客户和天使投资'], wants: ['Enterprise that needs agent eval before launch', 'Angel investor in agent infrastructure'] },
  ];
  const w = world(people, { judge: (hs) => ({ pairs: hs.flatMap((a, i) => hs.slice(i + 1).map((b) => ({ a, b, value: 0.3, kind: 'other', for_a: 'x', for_b: 'y' }))), circle: { value: 0 } }) });
  const rep = await runMatch(w.env, NODE, w.deps);
  const c = (m) => rep.candidates[m].filter((x) => !x.below).map((x) => x.handle);
  assert.ok(c('linjian').includes('xuhe'), JSON.stringify(rep.candidates.linjian));
  assert.ok(c('ge-changqing').includes('bai-yan'), JSON.stringify(rep.candidates['ge-changqing']));
  assert.ok(c('bai-yan').includes('ge-changqing'));
  const lx = rep.candidates.linjian.find((x) => x.handle === 'xuhe');
  assert.ok(lx.want > lx.work, 'found by what they want, not by similar work');
  assert.ok(rep.judged.some((j) => j.members.includes('linjian') && j.members.includes('xuhe')));
  // what each wants was read once and is kept: a second forced run reads none again
  const reads = w.calls.filter((x) => x === 'want').length;
  await runMatch(w.env, NODE, w.deps, { force: true, dry: true });
  assert.equal(w.calls.filter((x) => x === 'want').length, reads);
});

// 11-03, the user: a member with no chat contact (a speaker's bot, someone not yet on any channel) is still met through
// the network; only the reader of a card needs a contact
test('someone with no chat contact is still a candidate; they are never sent the card themselves', async () => {
  const people = [
    { h: 'linzhou', name: '一鹏', reach: 'active', blurb: 'AI creator tool builder', aims: ['认识熟悉美国创作者生态的人'], wants: ['US creator partnerships advisor'] },
    { h: 'maya', name: 'Maya', reach: 'active', web: false, blurb: 'US creator partnerships advisor', aims: ['meet AI teams going to the US'], wants: ['AI creator tool builder'] },
  ];
  const w = world(people, { judge: (hs) => ({ pairs: hs.flatMap((a, i) => hs.slice(i + 1).map((b) => ({ a, b, value: 0.8, kind: 'collab', for_a: 'x', for_b: 'y' }))), circle: { value: 0 } }) });
  const rep = await runMatch(w.env, NODE, w.deps);
  assert.ok(rep.candidates.linzhou.some((x) => x.handle === 'maya'), JSON.stringify(rep.candidates));
  const p = rep.proposals.find((x) => x.members.includes('maya'));
  assert.ok(p, 'proposed');
  // 11-05, the user: "对，得存着呀，得存着": her card is written and held, and goes to her once she has a chat
  assert.equal(p.status.maya, 'hold');
  assert.ok(p.texts.maya, 'her card is written');
  assert.ok(!w.delivered.some((d) => d.contact === 'web-smaya'));
  w.env.RL.m.set('ownerc:maya', 'web-smaya'); // as a link code sent from a chat sets it
  const rep2 = await runMatch(w.env, NODE, w.deps);
  assert.ok(w.delivered.some((d) => d.contact === 'web-smaya' && d.pend?.match === p.id), JSON.stringify(rep2.waits));
  assert.equal(rep2.waits.find((x) => x.h === 'maya')?.status, 'held');
});

// 11-05: @yipeng is left out of suggestions (MATCH_EXCLUDE), and the 14 cards the event room held for him were never sent
test('a member left out of this run still gets the cards held for them', async () => {
  const people = [
    { h: 'linzhou', name: '一鹏', reach: 'active', blurb: 'AI creator tool builder', aims: ['认识熟悉美国创作者生态的人'], wants: ['US creator partnerships advisor'] },
    { h: 'maya', name: 'Maya', reach: 'active', web: false, blurb: 'US creator partnerships advisor', aims: ['meet AI teams going to the US'], wants: ['AI creator tool builder'] },
  ];
  const w = world(people, { judge: (hs) => ({ pairs: hs.flatMap((a, i) => hs.slice(i + 1).map((b) => ({ a, b, value: 0.8, kind: 'collab', for_a: 'x', for_b: 'y' }))), circle: { value: 0 } }) });
  const rep = await runMatch(w.env, NODE, w.deps);
  const p = rep.proposals.find((x) => x.members.includes('maya'));
  assert.equal(p.status.maya, 'hold');
  w.env.RL.m.set('ownerc:maya', 'web-smaya');
  w.env.MATCH_EXCLUDE = 'maya';
  const rep2 = await runMatch(w.env, NODE, w.deps);
  assert.equal(rep2.waits.find((x) => x.h === 'maya')?.status, 'held', JSON.stringify(rep2.waits));
  assert.ok(w.delivered.some((d) => d.contact === 'web-smaya' && d.pend?.match === p.id));
});

test('people with nothing in common are never judged: the floor decides before any model', async () => {
  const people = [
    { h: 'fuqiang', name: '富强', reach: 'active', blurb: 'food blogger', aims: ['美食'] },
    { h: 'milele', name: '米乐', reach: 'active', blurb: 'game designer', aims: ['游戏'] },
    { h: 'yinyue', name: '音乐', reach: 'active', blurb: 'music producer', aims: ['音乐'] },
  ];
  const w = world(people, { judge: () => { throw new Error('judged'); } });
  const rep = await runMatch(w.env, NODE, w.deps);
  assert.equal(rep.calls.judge, 0);
  assert.equal(rep.judged.length, 0);
  assert.ok(rep.calls.gated >= 3);
});

test('a forced run sweeps everyone a batch at a time, never the same batch twice in a row', async () => {
  const people = Array.from({ length: 5 }, (_, i) => ({ h: `p${i}`, name: `P${i}`, reach: 'active', blurb: 'voice ASR', aims: ['voice ASR'] }));
  const w = world(people, { judge: (hs) => ({ pairs: [], circle: { value: 0 } }) });
  w.deps.limits = { MAX_CHANGED: 2 };
  const a = await runMatch(w.env, NODE, w.deps, { force: true });
  const b = await runMatch(w.env, NODE, w.deps, { force: true });
  const c = await runMatch(w.env, NODE, w.deps, { force: true });
  assert.deepEqual([...a.changed, ...b.changed, ...c.changed].sort(), ['p0', 'p1', 'p2', 'p3', 'p4']);
  assert.equal(c.changed.length, 1);
  const d = await runMatch(w.env, NODE, w.deps, { force: true });
  assert.deepEqual(d.changed, a.changed);
});

test('circles that share two people become one table, up to the size asked for; a later run adds a newcomer to it', async () => {
  const m = mergeTables([
    { id: 'g', kind: 'group', members: ['fang-ji-bai', 'xuhe', 'tomas'], why: { xuhe: 'a' }, host: 'fang-ji-bai', value: 0.7 },
    { id: 'c1', kind: 'circle', members: ['xuhe', 'ningyuan', 'fang-ji-bai'], why: { xuhe: 'b' }, value: 0.6 },
    { id: 'c2', kind: 'circle', members: ['tomas', 'ningyuan', 'fang-ji-bai'], why: {}, value: 0.6 },
    { id: 'p', kind: 'pair', members: ['xuhe', 'ningyuan'], why: {}, value: 0.8 },
    { id: 'q', kind: 'pair', members: ['xuhe', 'laura'], why: {}, value: 0.8 },
  ], () => 5);
  assert.equal(m.filter((x) => x.kind !== 'pair').length, 1);
  assert.deepEqual(m[0].members.slice().sort(), ['fang-ji-bai', 'ningyuan', 'tomas', 'xuhe']);
  assert.equal(m[0].kind, 'group');
  assert.equal(m[0].why.xuhe, 'a b');
  assert.deepEqual(m.filter((x) => x.kind === 'pair').map((x) => x.id), ['q']);

  const people = [
    { h: 'fang-ji-bai', name: '方既白', reach: 'active', blurb: 'robot data lerobot', aims: ['会后组4到5人小饭局，聊具身数据采集和清洗'] },
    { h: 'xuhe', name: '许禾', reach: 'active', blurb: 'robot data collection', aims: ['机器人遥操数据采集'] },
    { h: 'tomas', name: 'Tomas Lindqvist', reach: 'active', blurb: 'robot sim-to-real', aims: ['robot sim-to-real data'] },
  ];
  const table = (hs, user) => /wants a small group/.test(user) ? { pairs: [], circle: { value: 0 }, group: { members: hs.filter((h) => h !== 'laura'), value: 0.8, topic: '具身数据', for: Object.fromEntries(hs.map((h) => [h, `table for ${h}`])) } } : { pairs: hs.flatMap((a, i) => hs.slice(i + 1).map((b) => ({ a, b, value: 0.7, kind: 'data', for_a: 'x', for_b: 'y' }))), circle: { value: 0.7, topic: '具身数据' } };
  const w = world(people, { judge: table });
  const r1 = await runMatch(w.env, NODE, w.deps);
  const g = r1.proposals.find((p) => p.kind === 'group');
  assert.ok(g, JSON.stringify(r1));
  assert.equal(r1.proposals.filter((p) => p.kind !== 'pair').length, 1);
  assert.equal(w.delivered.length, 3);
  // a newcomer who fits: joins the open table; only the newcomer gets a card, naming all three
  const dir = JSON.parse(w.env.RL.m.get('dir:full'));
  dir.push({ handle: 'ningyuan', name: '宁远', blurb: 'robot data cleaning', vec: vec('robot data') });
  w.env.RL.m.set('dir:full', JSON.stringify(dir));
  w.env.RL.m.set('prefs:ningyuan', JSON.stringify({ reach: 'active', aims: [{ k: 'intent', t: '具身机器人数据清洗' }] }));
  w.env.RL.m.set('owner:web-sningyuan', 'ningyuan');
  (await w.deps.members()).set('ningyuan', { handle: 'ningyuan' });
  // a minute later: the newcomer's binding is looked up again because the run works on them
  const wm = JSON.parse(w.env.RL.m.get('match:webmap')); wm.at -= 61e3; w.env.RL.m.set('match:webmap', JSON.stringify(wm));
  const r2 = await runMatch(w.env, NODE, w.deps);
  const ext = r2.proposals.find((p) => p.extended);
  assert.ok(ext, JSON.stringify(r2.proposals));
  assert.equal(ext.id, g.id);
  assert.deepEqual(ext.newcomers, ['ningyuan']);
  assert.equal(w.delivered.length, 4);
  const nc = w.delivered[3];
  assert.equal(nc.pend.for, 'ningyuan');
  assert.match(nc.text, /^可以凑一桌聊：.*@fang-ji-bai.*@xuhe.*@tomas/);
  // the others' waiting cards now say who joined
  const x = (await w.threads.get('web-sxuhe').get('match:pending'))[0];
  const dec = await matchDecorate(w.env, w.deps, [{ ...x, match: x.id }], true);
  assert.match(dec.get(x.id), /又加入了：宁远（@ningyuan）/);
});

test('yes, yes and no: the two who said yes are connected, the no is silent and closes the knocks it got', async () => {
  const w = world(voice, { judge: circleJudge });
  await runMatch(w.env, NODE, w.deps);
  const T = Object.fromEntries(VOICE.map((h) => [h, thread(w, `web-s${h}`)]));
  const idOf = async (h) => (await T[h].ctx.storage.get('match:pending'))[0].id;
  const said = { linzhou: [], 'gao-yu': [], 'dana-whitfield': [] };
  await matchAnswer(w.env, w.deps, T.linzhou, me('linzhou'), await idOf('linzhou'), 'yes', true, (m) => said.linzhou.push(m));
  assert.equal(T.linzhou.knocks.length, 0);
  assert.equal((await w.P.pair('linzhou', 'gao-yu').connGet()).state, 'knock');
  assert.match(said.linzhou.join('\n'), /记下了/);
  // 高屿's card, when it goes out, says 林舟 already said yes
  const gx = (await T['gao-yu'].ctx.storage.get('match:pending'))[0];
  assert.match((await matchDecorate(w.env, w.deps, [{ ...gx, match: gx.id }], true)).get(gx.id), /林舟 已经说想认识你，你也想的话跟我说一声就接通。/);
  await matchAnswer(w.env, w.deps, T['gao-yu'], me('gao-yu'), await idOf('gao-yu'), 'yes', true, (m) => said['gao-yu'].push(m));
  assert.equal((await w.P.pair('linzhou', 'gao-yu').connGet()).state, 'open');
  assert.equal((await w.P.pair('gao-yu', 'dana-whitfield').connGet()).state, 'knock');
  await matchAnswer(w.env, w.deps, T['dana-whitfield'], me('dana-whitfield'), await idOf('dana-whitfield'), 'no', false, (m) => said['dana-whitfield'].push(m));
  assert.equal((await w.P.pair('linzhou', 'dana-whitfield').connGet()).state, 'closed');
  assert.equal((await w.P.pair('gao-yu', 'dana-whitfield').connGet()).state, 'closed');
  assert.match(said['dana-whitfield'][0], /they won't be told/);
  assert.equal((await T['dana-whitfield'].ctx.storage.get('match:pending')).length, 0);
  await matchTellAll(w.env, w.deps, T.linzhou, me('linzhou'), '今晚六点二楼见', true, () => {});
  assert.deepEqual(T.linzhou.told.map((x) => x.to), ['gao-yu']);
});

test('several cards at once: a bare number answers the newest and says so; words answer several, person by person', async () => {
  const people = [
    { h: 'linzhou', name: '林舟', reach: 'active', blurb: 'voice ASR', aims: ['voice ASR'] },
    { h: 'surui', name: '苏芮', reach: 'active', blurb: 'voice ASR research', aims: ['voice ASR'] },
    { h: 'gao-yu', name: '高屿', reach: 'active', blurb: 'voice barge-in', aims: ['voice'] },
    { h: 'jichun', name: '季春', reach: 'active', blurb: 'voice tutor', aims: ['voice'] },
  ];
  // pairs only: four cards for 林舟 across runs
  const w = world(people, { judge: (hs) => ({ pairs: hs.flatMap((a, i) => hs.slice(i + 1).map((b) => ({ a, b, value: 0.8, kind: 'shared_problem', for_a: `${b} helps`, for_b: `${a} helps` }))), circle: { value: 0.2 } }) });
  await runMatch(w.env, NODE, w.deps, { only: ['linzhou', 'surui'] });
  await runMatch(w.env, NODE, w.deps, { only: ['linzhou', 'gao-yu'] });
  await runMatch(w.env, NODE, w.deps, { only: ['linzhou', 'jichun'] });
  const T = thread(w, 'web-slinzhou'), st = T.ctx.storage;
  assert.equal((await st.get('match:pending')).length, 3);
  assert.match(await matchHint(w.env, w.deps, st, true), /^有 3 条推荐在等你回。可以一句话回几条，说清是哪位、想不想认识就行。$/);
  // "1" after the newest was shown: 季春 only, and no card is shown again, only what is left
  const out = [];
  const last = { kind: 'match', match: (await st.get('match:pending'))[2].id, for: 'linzhou', at: Date.now() };
  assert.equal(await matchReply(w.env, w.deps, T, me('linzhou'), '1', last, new Set(), true, (m) => out.push(m)), true);
  assert.equal(T.knocks.length + [...w.P.all.keys()].length >= 1, true);
  assert.ok(await w.P.pair('linzhou', 'jichun').connGet());
  assert.ok(!(await w.P.pair('linzhou', 'surui').connGet()));
  assert.ok(!out.some((m) => /可能值得认识/.test(m)), out.join('\n'));
  assert.match(out[out.length - 1], /^还有 2 条推荐在等你回：苏芮；高屿。说清是哪位就行。$/);
  // in words, several at once
  const out2 = [];
  assert.equal(await matchReply(w.env, w.deps, T, me('linzhou'), '苏芮想认识，高屿那个先不了', null, new Set(), true, (m) => out2.push(m)), true);
  assert.equal((await w.P.pair('linzhou', 'surui').connGet()).state, 'knock');
  assert.ok(!(await w.P.pair('linzhou', 'gao-yu').connGet()));
  assert.equal((await st.get('match:pending')).length, 0);
  // a message that names nobody on a card is not an answer; a question about someone goes to the reader, not the rules
  assert.equal(await matchReply(w.env, w.deps, thread(w, 'web-sgao-yu'), me('gao-yu'), '有莫有做voice的', null, new Set(), true, () => {}), false);
  assert.equal(await matchReply(w.env, w.deps, thread(w, 'web-sgao-yu'), me('gao-yu'), '林舟是做什么的？可以介绍下吗', null, new Set(), true, () => {}), false);
  assert.ok(w.calls.includes('read'));
});

test('answers in words, read by rule', () => {
  const cards = [
    { id: 'c1', people: [{ h: 'linzhou', name: '林舟' }] },
    { id: 'c2', people: [{ h: 'jichun', name: '季春' }] },
    { id: 'c3', people: [{ h: 'dana-whitfield', name: 'Dana Whitfield' }] },
    { id: 'c4', people: [{ h: 'ayou', name: '阿柚' }, { h: 'gao-yu', name: '高屿' }] },
  ];
  const acts = (s) => { const r = parseAnswers(s, cards); return r?.answers ? Object.fromEntries(r.answers.map((a) => [a.h, a.act])) : r; };
  assert.deepEqual(acts('林舟想认识，季春也可以'), { linzhou: 'yes', jichun: 'yes' });
  assert.deepEqual(acts('dana 想认识，林舟也行，阿柚以后再说'), { 'dana-whitfield': 'yes', linzhou: 'yes', ayou: 'later' });
  assert.deepEqual(acts('高屿那个先不了'), { 'gao-yu': 'no' });
  assert.deepEqual(acts('林舟，季春，都想认识'), { linzhou: 'yes', jichun: 'yes' });
  assert.equal(acts('有莫有做voice的'), null);
  assert.deepEqual(acts('林舟是做什么的？'), { ambiguous: true });
  assert.deepEqual(acts('林舟'), { ambiguous: true });
});

test('a quiet member is sent nothing until wanted: suggested to an active one, whose yes sends them the card (11-06)', async () => {
  const people = [
    { h: 'shen-zhiqiu', name: '沈知秋', reach: 'active', blurb: 'angel investor agent eval', aims: ['天使投资 agent 评测基础设施，只见 3 个团队'], wants: ['agent eval founder'] },
    { h: 'bai-yan', name: '白砚', reach: 'quiet', blurb: 'agent eval platform founder', aims: ['做企业 agent 评测平台，找天使投资'], wants: ['angel investor'] },
  ];
  const w = world(people, { judge: (hs) => ({ pairs: [{ a: hs[0], b: hs[1], value: 0.85, kind: 'invest', for_a: 'x', for_b: 'y' }], circle: { value: 0 } }) });
  const rep = await runMatch(w.env, NODE, w.deps);
  const p = rep.proposals.find((x) => x.members.includes('bai-yan') && x.members.includes('shen-zhiqiu'));
  assert.ok(p, JSON.stringify(rep));
  assert.equal(p.status['bai-yan'], 'quiet');
  assert.ok(!w.delivered.some((d) => d.pend.for === 'bai-yan'));
  const sz = w.delivered.find((d) => d.pend.for === 'shen-zhiqiu');
  const T = thread(w, 'web-sshen-zhiqiu');
  await matchAnswer(w.env, w.deps, T, me('shen-zhiqiu'), sz.pend.match, 'yes', true, () => {});
  // 11-06, the user: "他如果是 quiet，人家找了，也给他推": the yes is kept as a knock and their own card goes to them now
  const got = w.delivered.filter((d) => d.pend.for === 'bai-yan');
  assert.equal(got.length, 1, JSON.stringify(w.delivered.map((d) => d.pend)));
  assert.equal(got[0].pend.match, sz.pend.match);
});

test('a daily cap holds the rest back until the next day; the limit someone stated is read from their words', async () => {
  assert.deepEqual(limitsOf({ aims: [{ t: '每天引荐人数控制在两三个' }] }), { day: 3, total: null });
  assert.deepEqual(limitsOf({ aims: [{ t: '每次会只见 3 个团队' }] }), { day: null, total: 3 });
  assert.equal(limitsOf({ aims: [{ t: 'at most 2 people a day' }] }).day, 2);
  const people = [
    { h: 'qianwang', name: '钱望', reach: 'active', blurb: 'voice investor', aims: ['看 voice AI 早期投资，一天一个就够'], wants: ['voice startup founder'] },
    ...['a1', 'a2', 'a3', 'a4'].map((h) => ({ h, name: h, reach: 'quiet', blurb: 'voice startup', aims: ['语音 voice agent 创业公司，有收入，找投资'] })),
  ];
  const w = world(people, { judge: (hs) => ({ pairs: hs.flatMap((a, i) => hs.slice(i + 1).map((b) => ({ a, b, value: a === 'qianwang' || b === 'qianwang' ? 0.8 : 0.3, kind: 'invest', for_a: `about ${b}`, for_b: `about ${a}` }))), circle: { value: 0.2 } }) });
  const day1 = Date.parse('2026-11-02T10:00:00Z');
  const rep = await runMatch(w.env, NODE, w.deps, { now: day1 });
  const mine = rep.proposals.filter((p) => p.members.includes('qianwang'));
  assert.ok(mine.length >= 2, JSON.stringify(rep.proposals));
  assert.equal(mine.filter((p) => p.status.qianwang === 'held').length, 1);
  assert.ok(mine.filter((p) => p.status.qianwang === 'wait').length >= 1);
  assert.equal(w.delivered.length, 1);
  await runMatch(w.env, NODE, w.deps, { now: day1 + 36e5 });
  assert.equal(w.delivered.length, 1);
  const r2 = await runMatch(w.env, NODE, w.deps, { now: day1 + 864e5 });
  assert.equal(w.delivered.length, 2);
  assert.equal(r2.waits.length, 1);
});

test('never oneself, a second bot of the same person, a simulation bot, a test account or someone outside the event', async () => {
  assert.ok(isSim('sima01') && isSim('simtess') && isSim('x', '林夏 (SIM)') && isSim('archive-aie-shanghai-2026'));
  assert.ok(!isSim('simon') && !isSim('linzhou', '林舟'));
  const people = [
    ...voice.slice(0, 3),
    { h: 'linzhou2', name: '林舟', reach: 'active', aims: ['中文流式 ASR 语种误判'], web: 'web-slinzhou' },
    { h: 'sima22', name: 'Yuki Tanaka (SIM)', reach: 'active', aims: ['中文流式 ASR 语音'] },
    { h: 'simb01', name: '沈知远', reach: 'active', aims: ['语音 ASR'] },
    { h: 'yipeng', name: 'Yi Peng（Tabbit）', reach: 'active', aims: ['voice ASR'] },
    { h: 'outsider', name: 'Out', reach: 'active', aims: ['中文流式 ASR'], outside: true },
    { h: 'feishu-only', name: 'F', reach: 'active', aims: ['中文流式 ASR'], web: false },
  ];
  const w = world(people, { judge: (hs) => ({ pairs: [{ a: hs[0], b: 'sima22', value: 0.9, kind: 'shared_problem', for_a: 'x', for_b: 'y' }, ...circleJudge(hs).pairs], circle: circleJudge(hs).circle }) });
  w.env.RL.m.set('ownerc:feishu-only', 'ou_123');
  // a test account is one MATCH_EXCLUDE names (nobody by default since 11-06)
  w.env.MATCH_EXCLUDE = 'yipeng';
  const rep = await runMatch(w.env, NODE, w.deps);
  const named = new Set([...Object.values(rep.candidates).flat().map((c) => c.handle), ...rep.proposals.flatMap((p) => p.members)]);
  for (const bad of ['sima22', 'simb01', 'yipeng', 'outsider']) assert.ok(!named.has(bad), bad);
  // someone on an IM takes part like everyone else (6b., 11-02: the job was web only)
  assert.ok(named.has('feishu-only'));
  assert.ok(!rep.candidates.linzhou.some((c) => c.handle === 'linzhou' || c.handle === 'linzhou2'));
  for (const d of w.delivered) assert.ok(!d.text.includes(`@${d.pend.for}`), 'nobody is shown themselves');
});

test('a card is in the language its reader chats in, with Chinese punctuation in Chinese', async () => {
  const people = [
    { h: 'fang-ji-bai', name: '方既白', reach: 'active', blurb: 'robot data', aims: ['具身数据采集'] },
    { h: 'xuhe', name: '许禾', reach: 'active', blurb: 'robot data', aims: ['机器人数据采集'] },
    { h: 'tomas', name: 'Tomas Lindqvist', reach: 'active', blurb: 'robot sim-to-real', aims: ['机器人 sim-to-real 数据'] },
  ];
  // the writer gets it wrong for Tomas the first time, and uses half-width commas in Chinese
  let first = true;
  const w = world(people, { judge: circleJudge.length && ((hs) => ({ pairs: hs.flatMap((a, i) => hs.slice(i + 1).map((b) => ({ a, b, value: 0.8, kind: 'data', for_a: 'x', for_b: 'y' }))), circle: { value: 0.8, topic: 'data' } })) });
  const llm = w.deps.llm;
  w.deps.llm = async (messages, n) => {
    if (messages[0].content.startsWith('You write') && /wrong language/.test(messages[1].content)) return JSON.stringify(Object.fromEntries(JSON.parse(messages[1].content.slice(messages[1].content.indexOf('['))).map((x) => [x.id, { [x.handle]: 'You could compare real and simulated data with them.' }])));
    if (messages[0].content.startsWith('You write') && first) { first = false; const props = JSON.parse(messages[1].content.slice(messages[1].content.indexOf('['))); return JSON.stringify(Object.fromEntries(props.map((p) => [p.id, Object.fromEntries(p.cards.map((c) => [c.for, '你可以和他们对比真机数据,也聊清洗(以及验证)']))]))); }
    return llm(messages, n);
  };
  w.deps.chatZh = async (c) => c !== 'web-stomas';
  const rep = await runMatch(w.env, NODE, w.deps);
  assert.equal(rep.langs.tomas, 'en(chat)');
  assert.match(w.delivered.find((d) => d.pend.for === 'tomas').text, /^The three of you could talk: .*\nYou could compare real and simulated data with them\./);
  assert.match(w.delivered.find((d) => d.pend.for === 'xuhe').text, /你可以和他们对比真机数据，也聊清洗（以及验证）/);
  assert.equal(zhPunct('好的,明天见(下午)'), '好的，明天见（下午）');
  assert.equal(zhPunct('see https://x.y/a,b'), 'see https://x.y/a,b');
  assert.ok(wrongLang('你会和许禾一起聊', false, ['许禾']));
  assert.ok(!wrongLang('You will meet 方既白 and 许禾', false, ['方既白', '许禾']));
});

test('small pieces: reading replies, stated table sizes, kept vectors', () => {
  assert.equal(matchAct('1'), 'yes');
  assert.equal(matchAct('2'), 'no');
  assert.equal(matchAct('3'), 'later');
  assert.equal(matchAct('1', false), null);
  assert.ok(wantsGroup({ aims: [{ t: '会后组4到5人小饭局，聊具身数据采集和清洗' }] }));
  assert.equal(groupSize({ aims: [{ t: '会后组4到5人小饭局' }] }), 5);
  assert.equal(groupSize({ aims: [{ t: '想认识人' }] }), 5);
  assert.deepEqual(lastJSON('{"a":{"x":"中文 {括号} \\"q\\""}}\n\nWait— x should be English.\n{"a":{"x":"English"}}'), { a: { x: 'English' } });
  assert.equal(lastJSON('no json here'), null);
  const v = [0.1, -0.5, 0.25, 0];
  const back = Array.from(u8(q8(v)));
  assert.deepEqual(back, [25, -127, 64, 0]);
  assert.notEqual(fingerprint({ reach: 'quiet' }, {}), fingerprint({ reach: 'active' }, {}));
});

test('"有人找我吗" shows the cards still open, each once, under one line; a bare number answers the last one shown', async () => {
  const w = world(voice, { judge: circleJudge });
  await runMatch(w.env, NODE, w.deps);
  const st = w.threads.get('web-slinzhou'), id = (await st.get('match:pending'))[0].id;
  const out = [];
  const r = await matchInbox(w.env, w.deps, st, [], true, (m) => out.push(m), { all: true });
  assert.deepEqual([...r.shown], [id]);
  assert.equal(out.length, 1);
  assert.match(out[0], /^你们三位可以一起聊/);
  assert.equal((await st.get('conn:last')).match, id);
  // a plain message after that: nothing to show again, nothing said
  const out2 = [];
  assert.equal((await matchInbox(w.env, w.deps, st, [], true, (m) => out2.push(m))).shown.size, 0);
  assert.deepEqual(out2, []);
});

// 11-25 (the user: "agent 碰过的就可以算 viewed"): a card counts as shown in its receiver's own person log only when it is in
// front of them: pushed and gone out, or a held one matchInbox shows; a card only held is not; the log written is the
// receiver's, with the others on the card, never the receiver
test('person log: a match card is marked shown for its receiver when it reaches them, never while only held', async () => {
  const plog = (w) => { const calls = []; Object.assign(w.env, { PERSON_LOG: 'on', CONTACT: { idFromName: (n) => n, get: (id) => ({ plogAppend: async (rows, o) => { calls.push({ id, o, who: rows[0].data.who, kind: rows[0].kind }); return 1; } }) } }); return calls; };
  const w = world(voice, { judge: circleJudge }), calls = plog(w);
  await runMatch(w.env, NODE, w.deps);
  assert.deepEqual(calls, [], 'held on a web chat: not shown yet');
  const st = w.threads.get('web-slinzhou'), [c] = await st.get('match:pending');
  await matchInbox(w.env, w.deps, st, [], true, () => {}, { all: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].id, 'self|linzhou');
  assert.equal(calls[0].kind, 'shown');
  assert.ok(calls[0].who.length >= 1 && !calls[0].who.includes('linzhou'));
  // pushed on an IM and gone out: shown at once, one row per receiver, each in their own log
  const w2 = world(voice, { judge: circleJudge }), calls2 = plog(w2), send = w2.deps.deliver;
  w2.deps.reach = async () => ({ push: true, ch: 'imessage' });
  w2.deps.deliver = async (c, t, pend) => (await send(c, t, pend), pend.kind === 'match' ? 'imessage' : 'held');
  await runMatch(w2.env, NODE, w2.deps);
  assert.ok(calls2.length >= 2);
  for (const x of calls2) assert.ok(!x.who.includes(x.o) && x.id === `self|${x.o}`, 'own log, never themselves');
  // flag off: nothing written
  const w3 = world(voice, { judge: circleJudge }), calls3 = plog(w3); w3.env.PERSON_LOG = undefined;
  await runMatch(w3.env, NODE, w3.deps);
  await matchInbox(w3.env, w3.deps, w3.threads.get('web-slinzhou'), [], true, () => {}, { all: true });
  assert.deepEqual(calls3, []);
});

// round 5 (11-02, staging): A003 was told "有 2 条推荐在等你回" under Oliver's card alone (the other, a table, had gone out
// once, hours before, above a long people list, and had grown since); A094 got that line twice in one reply, and "the
// last one" it named was the card shown first; A064 put 何俊杰 off and was told at once that 何俊杰 still waits
test('held cards: new ones, a table that grew and the rest by name, under one line naming the card a bare number answers', async () => {
  const people = [
    { h: 'linzhou', name: '林舟', reach: 'active', blurb: 'voice ASR', aims: ['voice ASR'] },
    { h: 'surui', name: '苏芮', reach: 'active', blurb: 'voice ASR research', aims: ['voice ASR'] },
    { h: 'gao-yu', name: '高屿', reach: 'active', blurb: 'voice barge-in', aims: ['voice'] },
    { h: 'jichun', name: '季春', reach: 'active', blurb: 'voice tutor', aims: ['voice'] },
  ];
  const w = world(people, { judge: (hs) => ({ pairs: hs.flatMap((a, i) => hs.slice(i + 1).map((b) => ({ a, b, value: 0.8, kind: 'shared_problem', for_a: `${b} helps`, for_b: `${a} helps` }))), circle: { value: 0.2 } }) });
  await runMatch(w.env, NODE, w.deps, { only: ['linzhou', 'surui'] });
  await runMatch(w.env, NODE, w.deps, { only: ['linzhou', 'gao-yu'] });
  const st = w.threads.get('web-slinzhou'), [c1, c2] = await st.get('match:pending');
  // both shown with their first message: one line, naming the last one shown
  const out = [];
  assert.deepEqual([...(await matchInbox(w.env, w.deps, st, [{ match: c1.id }, { match: c2.id }], true, (m) => out.push(m))).first], [c1.id, c2.id]);
  assert.equal(out.length, 3);
  assert.equal(out.filter((m) => /条推荐在等你回/.test(m)).length, 1);
  assert.match(out[2], /^有 2 条推荐在等你回。可以一句话回几条，说清是哪位、想不想认识就行。$/);
  // a third card later: shown alone, and the line names the two not shown again
  await runMatch(w.env, NODE, w.deps, { only: ['linzhou', 'jichun'] });
  const c3 = (await st.get('match:pending'))[2], out2 = [];
  await matchInbox(w.env, w.deps, st, [{ match: c3.id }], true, (m) => out2.push(m));
  assert.equal(out2.length, 2);
  assert.match(out2[0], /季春/);
  assert.match(out2[1], /^有 3 条推荐在等你回，上面没再列的：苏芮；高屿。可以一句话回几条，说清是哪位、想不想认识就行。$/);
  assert.equal((await st.get('conn:last')).match, c3.id);
  // the line can be handed back instead of said (connTurn: it gives way when the message answers cards)
  const own = [];
  const ro = await matchInbox(w.env, w.deps, st, [{ match: c3.id }], true, (m) => own.push(m), { ownHint: true });
  assert.equal(own.length, 1);
  assert.equal(ro.hint, out2[1]);
  // 苏芮's card grows into a table (a later run adds 高屿): shown again, with who joined, on any message
  const p1 = w.deps.state.m.get(`p:${c1.id}`);
  w.deps.state.m.set(`p:${c1.id}`, { ...p1, kind: 'group', members: [...p1.members, 'gao-yu'], names: { ...p1.names, 'gao-yu': '高屿' } });
  const out3 = [], r3 = await matchInbox(w.env, w.deps, st, [], true, (m) => out3.push(m));
  assert.deepEqual([...r3.shown], [c1.id]);
  // seen before: the message it goes out with may be answering it ("那桌我也去"), unlike a card shown for the first time
  assert.deepEqual([...r3.first], []);
  assert.deepEqual([...(await matchInbox(w.env, w.deps, store(), [], true, () => {})).first], []);
  assert.match(out3[0], /又加入了：高屿（@gao-yu）/);
  // and only once
  const out4 = [];
  await matchInbox(w.env, w.deps, st, [], true, (m) => out4.push(m));
  assert.deepEqual(out4, []);
  // "later" on the newest: not listed as waiting in the same reply, not counted under the next card, shown when asked
  const T = thread(w, 'web-slinzhou'), said = [];
  assert.equal(await matchReply(w.env, w.deps, T, me('linzhou'), '3', { kind: 'match', match: c3.id, at: Date.now() }, new Set(), true, (m) => said.push(m)), true);
  assert.match(said[0], /^好，季春 先放着/);
  assert.deepEqual(said.slice(1), ['还有 2 条推荐在等你回：苏芮、高屿；高屿。说清是哪位就行。']);
  assert.match(await matchHint(w.env, w.deps, st, true), /^有 2 条推荐/);
  const out5 = [];
  await matchInbox(w.env, w.deps, st, [], true, (m) => out5.push(m), { all: true });
  assert.equal(out5.length, 4);
  assert.match(out5[3], /^有 3 条推荐在等你回。/);
  assert.ok(!(await st.get('match:pending')).some((x) => x.later));
});

// round 5: 鲁凯 said yes to 傅小满 and to Declan Shaw, who had seen their cards; neither heard of it
test('a yes on a card the other already saw is held for them: their card comes back saying so, and their 1 connects', async () => {
  const w = world(voice, { judge: circleJudge });
  await runMatch(w.env, NODE, w.deps);
  const G = w.threads.get('web-sgao-yu'), id = (await G.get('match:pending'))[0].id;
  // 高屿 saw the card with an earlier message
  await matchInbox(w.env, w.deps, G, [{ match: id }], true, () => {});
  assert.equal(await G.get('conn:inbox'), undefined);
  const T = thread(w, 'web-slinzhou');
  await matchAnswer(w.env, w.deps, T, me('linzhou'), id, 'yes', true, () => {});
  const held = await G.get('conn:inbox');
  assert.deepEqual(held.map((x) => [x.match, x.news]), [[id, true]]);
  // their next message: the card again, with the news, and 1 answers it
  const out = [];
  const r = await matchInbox(w.env, w.deps, G, held, true, (m) => out.push(m));
  assert.match(out[0], /林舟 已经说想认识你，你也想的话跟我说一声就接通。/);
  // with other cards shown too, the one with the yes goes last, so a bare 1 answers it
  await matchHeld(G, { match: 'po', for: 'gao-yu' }, 'other');
  w.deps.state.m.set('p:po', { id: 'po', kind: 'pair', members: ['gao-yu', 'jichun'], names: { 'gao-yu': '高屿', jichun: '季春' } });
  const outA = [], rA = await matchInbox(w.env, w.deps, G, [], true, (m) => outA.push(m), { all: true });
  assert.deepEqual([...rA.shown], ['po', id]);
  assert.match(outA[1], /林舟 已经说想认识你/);
  assert.ok(outA.length >= 3);
  assert.equal(rA.last.match, id);
  const said = [];
  assert.equal(await matchReply(w.env, w.deps, thread(w, 'web-sgao-yu'), me('gao-yu'), '1', r.last, new Set(), true, (m) => said.push(m)), true);
  assert.equal((await w.P.pair('linzhou', 'gao-yu').connGet()).state, 'open');
  // Dana had not seen hers: with her next message it goes out once, carrying both yeses
  const D = w.threads.get('web-sdana-whitfield'), dn = await D.get('conn:inbox'), out2 = [];
  assert.equal(dn.length, 2);
  await matchInbox(w.env, w.deps, D, [{ match: id }, ...dn], false, (m) => out2.push(m));
  assert.equal(out2.length, 1);
  assert.match(out2[0], /\n(林舟, 高屿|高屿, 林舟) already said yes to you: tell me if you'd like to as well and you're connected\./);
});

// round 5: "好啊" with one card open went to people search; "meet 龙一帆 and 钟立诚, skip 邱景行" recorded 钟立诚 as a no;
// "happy to join the table, and Clemens too. 沈知秋 maybe later" put Clemens off and left the table unanswered
test('answers in words: a short yes to the one card open, an act said first, "the table", "too"', async () => {
  const cards = [
    { id: 'c1', people: [{ h: 'longyifan', name: '龙一帆' }] },
    { id: 'c2', people: [{ h: 'zhonglicheng', name: '钟立诚' }] },
    { id: 'c3', people: [{ h: 'qiujinghang', name: '邱景行' }] },
    { id: 't1', group: true, people: [{ h: 'fiona-calderwood', name: 'Fiona Calderwood' }, { h: 'qin-lang', name: '秦朗' }] },
    { id: 'c4', people: [{ h: 'clemens-rawert', name: 'Clemens Rawert' }] },
    { id: 'c5', people: [{ h: 'shen-zhiqiu', name: '沈知秋' }] },
  ];
  const acts = (s, cs = cards) => { const r = parseAnswers(s, cs); return r?.answers ? Object.fromEntries(r.answers.map((a) => [a.h, a.act])) : r; };
  assert.deepEqual(acts('meet 龙一帆 and 钟立诚, skip 邱景行'), { longyifan: 'yes', zhonglicheng: 'yes', qiujinghang: 'no' });
  assert.deepEqual(acts('happy to join the table, and Clemens too. 沈知秋 maybe later'), { 'fiona-calderwood': 'yes', 'qin-lang': 'yes', 'clemens-rawert': 'yes', 'shen-zhiqiu': 'later' });
  assert.deepEqual(acts('那桌我去，邱景行不了'), { 'fiona-calderwood': 'yes', 'qin-lang': 'yes', qiujinghang: 'no' });
  assert.deepEqual(acts('skip 龙一帆, 钟立诚 too'), { longyifan: 'no', zhonglicheng: 'no' });
  // staging, after the fix above: "那桌我加入，其他几位先以后再说" put the table off
  assert.deepEqual(acts('那桌我加入，其他几位先以后再说'), { 'fiona-calderwood': 'yes', 'qin-lang': 'yes', longyifan: 'later', zhonglicheng: 'later', qiujinghang: 'later', 'clemens-rawert': 'later', 'shen-zhiqiu': 'later' });
  assert.deepEqual(acts('meet 龙一帆, the rest no'), { longyifan: 'yes', zhonglicheng: 'no', qiujinghang: 'no', 'fiona-calderwood': 'no', 'qin-lang': 'no', 'clemens-rawert': 'no', 'shen-zhiqiu': 'no' });
  assert.deepEqual(acts('龙一帆想认识，先以后再说吧'), { ambiguous: true });
  // as before: names first, then what to do with them
  assert.deepEqual(acts('龙一帆，钟立诚，都想认识'), { longyifan: 'yes', zhonglicheng: 'yes' });
  assert.deepEqual(acts('龙一帆想认识，钟立诚'), { ambiguous: true });
  // two tables and "the table": the model's
  assert.deepEqual(acts('join the table', [...cards, { id: 't2', group: true, people: [{ h: 'x', name: 'Xu' }] }]), { ambiguous: true });
  for (const t of ['好啊', '好', '可以啊', '行', 'sure', 'ok!', 'sounds good', 'yes']) assert.ok(LOOSE_YES.test(t), t);
  for (const t of ['好的我再看看', '有人吗', 'ok but who is 林舟', '不好']) assert.ok(!LOOSE_YES.test(t), t);
});

test('a short yes answers the one card open, just shown; with several it asks which; once the talk moved on it is not an answer', async () => {
  const w = world(voice, { judge: circleJudge });
  await runMatch(w.env, NODE, w.deps);
  const T = thread(w, 'web-slinzhou'), st = T.ctx.storage, id = (await st.get('match:pending'))[0].id;
  const last = { kind: 'match', match: id, for: 'linzhou', at: Date.now() };
  assert.equal(await matchReply(w.env, w.deps, T, me('linzhou'), '好啊', { ...last, stale: true }, new Set(), true, () => {}), false);
  assert.equal(await matchReply(w.env, w.deps, T, me('linzhou'), '好啊', last, new Set([id]), true, () => {}), false);
  const said = [];
  assert.equal(await matchReply(w.env, w.deps, T, me('linzhou'), '好啊', last, new Set(), true, (m) => said.push(m)), true);
  assert.match(said.join('\n'), /记下了/);
  assert.equal((await st.get('match:pending')).length, 0);
  // two open: which one
  await matchHeld(st, { match: 'pa', for: 'linzhou' }, 'a');
  await matchHeld(st, { match: 'pb', for: 'linzhou' }, 'b');
  for (const k of ['pa', 'pb']) w.deps.state.m.set(`p:${k}`, { id: k, kind: 'pair', members: ['linzhou', k === 'pa' ? 'surui' : 'jichun'], names: { linzhou: '林舟', surui: '苏芮', jichun: '季春' } });
  const said2 = [];
  assert.equal(await matchReply(w.env, w.deps, T, me('linzhou'), 'sure', { kind: 'match', match: 'pb', at: Date.now() }, new Set(), false, (m) => said2.push(m)), true);
  assert.match(said2[0], /^Which one do you mean\? The last one is 季春\.$/);
  // an English footer names people the English way
  assert.match(await matchHint(w.env, w.deps, st, false), /^2 suggestions are waiting\./);
  w.deps.state.m.set('p:pb', { ...w.deps.state.m.get('p:pb'), kind: 'group', members: ['linzhou', 'jichun', 'surui'] });
  assert.match(await matchHint(w.env, w.deps, st, false), /\(季春, 苏芮\)\.$/);
  assert.equal((await st.get('match:pending')).length, 2);
});

// round 5: Maya and Sebastian chat in English and were answered "好，记下了…" because the names on their cards are Chinese
test('the language of what someone wrote, not of the names in it', () => {
  for (const t of ['meet 龙一帆 and 钟立诚, skip 邱景行', 'happy to join the table, and Clemens too. 沈知秋 maybe later', 'tell @lukai: see you at 3', 'any intros for 陈嘉树?'])
    assert.equal(zhSaid(t), false, t);
  for (const t of ['Oliver 可以聊', '傅小满和Declan都想认识', '好啊', '邱景行', '罗绮想认识，Clemens 就不了', '跟 @lukai 说：三点见'])
    assert.equal(zhSaid(t), true, t);
});

// the object's storage as Durable Objects have it: get/put of one key or many, delete of many
const objStore = () => { const m = new Map(); return { m, get: async (k) => Array.isArray(k) ? new Map(k.filter((x) => m.has(x)).map((x) => [x, m.get(x)])) : m.get(k), put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) m.set(a, structuredClone(b)); else m.set(k, structuredClone(v)); }, delete: async (k) => { for (const x of [].concat(k)) m.delete(x); } }; };

test('a run is queued and returns its id at once; the alarm runs the queue and keeps each report', async () => {
  const st = objStore();
  const a = await matchQueue(st, { node: NODE, batch: 24 });
  const b = await matchQueue(st, { node: NODE, dry: true });
  assert.ok(a.run && b.run && a.run !== b.run);
  assert.equal((await matchRunGet(st, a.run)).state, 'queued');
  // the cron never piles a second run on one already waiting
  assert.equal((await matchQueue(st, { node: NODE, cron: true })).run, null);
  const seen = [];
  await matchRunQueued(st, async (j) => { seen.push(j); if (j.dry) throw new Error('boom'); return { changed: ['x'], batch: j.batch }; });
  assert.deepEqual(seen.map((j) => j.id), [a.run, b.run]);
  assert.equal(seen[0].batch, 24);
  const ra = await matchRunGet(st, a.run);
  assert.equal(ra.state, 'done');
  assert.deepEqual(ra.report.changed, ['x']);
  assert.equal((await matchRunGet(st, b.run)).state, 'failed');
  assert.equal((await matchRunGet(st, null, NODE)).id, a.run);
  assert.deepEqual(await st.get('mq'), []);
  // a run the object lost mid-way twice is given up instead of tried forever
  const c = await matchQueue(st, { node: NODE });
  await st.put(`mrun:${c.run}`, { ...await matchRunGet(st, c.run), state: 'running', tries: 2 });
  await matchRunQueued(st, async () => { throw new Error('should not run'); });
  assert.equal((await matchRunGet(st, c.run)).state, 'failed');
});

// someone arriving at the event between runs (their web binding is looked up again: the map is a minute old)
function arrive(w, h, name, blurb, aim) {
  const dir = JSON.parse(w.env.RL.m.get('dir:full'));
  dir.push({ handle: h, name, blurb, vec: vec(blurb) });
  w.env.RL.m.set('dir:full', JSON.stringify(dir));
  w.env.RL.m.set(`prefs:${h}`, JSON.stringify({ reach: 'active', aims: [{ k: 'intent', t: aim }] }));
  w.env.RL.m.set(`owner:web-s${h}`, h);
  w.deps.members().then((m) => m.set(h, { handle: h }));
  const wm = JSON.parse(w.env.RL.m.get('match:webmap') || 'null');
  if (wm) { wm.at -= 61e3; w.env.RL.m.set('match:webmap', JSON.stringify(wm)); }
}

test('newcomers close to what an earlier member wants are counted; at three that member looks again, a bounded number a run', async () => {
  const people = [
    { h: 'linjian', name: '林间', reach: 'active', blurb: 'angel investor', aims: ['投资具身智能'], wants: ['Founder of a robot data collection startup'] },
    { h: 'laura', name: 'Laura', reach: 'active', blurb: 'seed investor', aims: ['seed investing in robots'], wants: ['robot startup founder'] },
    { h: 'kenji', name: 'Kenji', reach: 'active', blurb: 'game designer', aims: ['游戏'], wants: ['game studio'] },
  ];
  const w = world(people, { judge: () => ({ pairs: [], circle: { value: 0 } }) });
  w.env.MATCH_REDO_RUN = '1';
  await runMatch(w.env, NODE, w.deps);
  assert.deepEqual((await runMatch(w.env, NODE, w.deps)).changed, []);
  // one robot-data founder: counted for both investors, nobody looks again yet (the old trigger re-marked them at once)
  arrive(w, 'xuhe', '许禾', 'robot data collection founder', '找需要真机数据的机器人团队');
  const r1 = await runMatch(w.env, NODE, w.deps);
  assert.deepEqual(r1.changed, ['xuhe']);
  assert.deepEqual(r1.rediscover, {});
  assert.deepEqual(w.deps.state.m.get(`rd:${NODE}`), { linjian: ['xuhe'], laura: ['xuhe'] });
  assert.deepEqual((await runMatch(w.env, NODE, w.deps)).changed, []);
  arrive(w, 'r2', 'R2', 'robot teleoperation data', 'robot data');
  await runMatch(w.env, NODE, w.deps);
  arrive(w, 'r3', 'R3', 'robot lerobot datasets', 'robot datasets');
  const r3 = await runMatch(w.env, NODE, w.deps);
  // three close newcomers: one of them looks again (MATCH_REDO_RUN=1), the other keeps the count for the next run
  assert.equal(Object.keys(r3.rediscover).length, 1);
  const first = Object.keys(r3.rediscover)[0];
  assert.deepEqual(r3.rediscover[first], ['xuhe', 'r2', 'r3']);
  const r4 = await runMatch(w.env, NODE, w.deps);
  assert.deepEqual(r4.changed, [first]);
  assert.ok(r4.candidates[first].some((c) => c.handle === 'r3' && !c.below));
  const second = Object.keys(r4.rediscover)[0];
  assert.deepEqual([first, second].sort(), ['laura', 'linjian']);
  // their turn resets their count; the game designer never counted any of them
  const rd = w.deps.state.m.get(`rd:${NODE}`);
  assert.ok(!rd[first] && !rd.kenji, JSON.stringify(rd));
  assert.deepEqual((await runMatch(w.env, NODE, w.deps)).changed, [second]);
  assert.deepEqual((await runMatch(w.env, NODE, w.deps)).changed, []);
  assert.deepEqual(rediscover({}, 'n', ['a', 'b'], (c) => (c === 'a' ? 0.9 : 0.1), 0.55, 1), ['a']);
  // someone at the exposure cap keeps the count instead of looking again
  w.deps.state.m.set(`rd:${NODE}`, { kenji: ['a', 'b', 'c'] });
  w.deps.state.m.set(`x:${NODE}:kenji`, [1, 2, 3, 4].map((i) => ({ id: `k${i}`, at: Date.now(), w: [`z${i}`] })));
  arrive(w, 'r4', 'R4', 'food blogger', '美食');
  const r5 = await runMatch(w.env, NODE, w.deps);
  assert.deepEqual(r5.rediscover, {});
  assert.deepEqual(w.deps.state.m.get(`rd:${NODE}`).kenji, ['a', 'b', 'c']);
});

test('fair exposure: a hub is in at most EXPOSE open proposals, its slots go first to those with fewest partners; a no frees one', async () => {
  const day = Date.parse('2026-11-02T10:00:00Z');
  const seekers = ['food', 'game', 'music', 'voice', 'robot', 'invest'].map((t, i) => ({ h: `s${i}`, name: `S${i}`, reach: 'active', blurb: t, aims: [`${t}: need an eval benchmark for our agent`], wants: ['agent eval benchmark platform'] }));
  const people = [{ h: 'hub', name: 'Hub', reach: 'active', blurb: 'eval benchmark platform', aims: ['eval benchmark 平台，找客户'], wants: ['team that needs eval'] }, ...seekers];
  const w = world(people, { judge: (hs) => ({ pairs: hs.filter((h) => h !== 'hub').map((h) => ({ a: 'hub', b: h, value: 0.8, kind: 'customer', for_a: `${h} needs eval`, for_b: 'hub runs eval' })), circle: { value: 0 } }) });
  // s0 and s1 already have two partners each from an earlier run
  for (const h of ['s0', 's1']) w.deps.state.m.set(`x:${NODE}:${h}`, [{ id: `old${h}a`, at: day - 36e5, w: ['zz1'] }, { id: `old${h}b`, at: day - 36e5, w: ['zz2'] }]);
  const rep = await runMatch(w.env, NODE, w.deps, { now: day });
  // the ones with nobody yet were worked on first
  assert.deepEqual(rep.changed.slice(-2).sort(), ['s0', 's1']);
  const withHub = rep.proposals.filter((p) => p.members.includes('hub'));
  assert.equal(withHub.length, 4, JSON.stringify(rep.proposals));
  assert.deepEqual(withHub.flatMap((p) => p.members).filter((h) => h !== 'hub').sort(), ['s2', 's3', 's4', 's5']);
  assert.deepEqual(rep.fair.dropped.map((d) => d.members.find((h) => h !== 'hub')).sort(), ['s0', 's1']);
  assert.equal(w.deps.state.m.get(`x:${NODE}:hub`).length, 4);
  assert.equal(rep.spread.before.zero, 5);
  // s0 and s1 had partners already; the hub and the four with nobody now all have one
  assert.equal(rep.spread.after.zero, 0);
  assert.equal(rep.spread.reached, 5);
  assert.equal(rep.spread.after.maxProposals, 4);
  // the daily cap on the cards the hub itself gets still holds
  assert.equal(withHub.filter((p) => p.status.hub === 'held').length, 3);
  // a newcomer who wants the same: the hub is at the cap, so no candidate, and nothing is judged with it
  arrive(w, 's6', 'S6', 'music', 'music: need an eval benchmark');
  w.wantsOf.s6 = ['agent eval benchmark platform'];
  w.env.RL.m.set('prefs:s6', JSON.stringify({ reach: 'active', aims: [{ k: 'intent', t: 'music: need an eval benchmark for our agent' }] }));
  const r2 = await runMatch(w.env, NODE, w.deps, { now: day + 6e4 });
  assert.deepEqual(r2.changed, ['s6']);
  assert.ok(!r2.candidates.s6.some((c) => c.handle === 'hub'), JSON.stringify(r2.candidates.s6));
  assert.ok(r2.fair.skipped >= 1);
  assert.ok(!r2.judged.some((j) => j.members.includes('hub')));
  // the hub declines one card: that slot is free again, and the next newcomer meets the hub
  const card = w.delivered.find((d) => d.pend.for === 'hub');
  await matchAnswer(w.env, w.deps, thread(w, 'web-shub'), me('hub'), card.pend.match, 'no', true, () => {});
  assert.equal(w.deps.state.m.get(`x:${NODE}:hub`).length, 3);
  arrive(w, 's7', 'S7', 'game', 'game: need an eval benchmark');
  w.wantsOf.s7 = ['agent eval benchmark platform'];
  w.env.RL.m.set('prefs:s7', JSON.stringify({ reach: 'active', aims: [{ k: 'intent', t: 'game: need an eval benchmark for our agent' }] }));
  const r3 = await runMatch(w.env, NODE, w.deps, { now: day + 12e4 });
  assert.ok(r3.proposals.some((p) => p.members.includes("hub") && p.members.includes("s7")), JSON.stringify(r3.proposals));
  assert.equal(w.deps.state.m.get(`x:${NODE}:hub`).length, 4);
});

test('the queue: nobody-yet first, then the longest waiting, then fresh context; someone at the cap waits', async () => {
  const o = { partners: (h) => ({ a: 2 })[h] || 0, since: (h) => ({ b: 5, c: 1, d: 9 })[h] ?? 9, dirty: (h) => h === 'd', fresh: () => true, intent: () => false };
  assert.deepEqual(['a', 'b', 'c', 'd', 'e'].sort(queueCmp(o)), ['c', 'b', 'd', 'e', 'a']);
  assert.deepEqual(spread([0, 0, 0, 4]), { members: 4, zero: 3, max: 4, mean: 1, gini: 0.75 });
  assert.equal(spread([2, 2, 2]).gini, 0);
  assert.deepEqual(openOf([{ id: 'x', at: 0 }, { id: 'y', at: 9e8 }, null], 1e9, 7).map((x) => x.id), ['y']);
  assert.equal(partnersOf([{ w: ['a', 'b'] }, { w: ['b', 'c'] }]), 3);

  const people = ['p0', 'p1', 'p2', 'p3', 'p4'].map((h, i) => ({ h, name: h.toUpperCase(), reach: 'active', blurb: ['food', 'game', 'music', 'voice', 'robot'][i], aims: [['美食', '游戏', '音乐', 'voice', 'robot'][i]] }));
  const w = world(people, { judge: () => { throw new Error('judged'); } });
  const now = Date.parse('2026-11-02T12:00:00Z');
  w.deps.state.m.set(`x:${NODE}:p0`, [{ id: 'old', at: now - 6e4, w: ['zz'] }]);
  w.deps.state.m.set(`x:${NODE}:p4`, [1, 2, 3, 4].map((i) => ({ id: `o${i}`, at: now - 6e4, w: [`z${i}`] })));
  w.deps.state.m.set(`qat:${NODE}`, { p3: now - 36e5 });
  const r1 = await runMatch(w.env, NODE, w.deps, { now, batch: 2 });
  assert.deepEqual(r1.changed, ['p3', 'p1']);
  assert.deepEqual(r1.deferred, ['p2', 'p0']);
  assert.deepEqual(r1.capped, ['p4']);
  const q = w.deps.state.m.get(`qat:${NODE}`);
  assert.ok(!('p3' in q) && q.p2 === now && q.p0 === now && q.p4 === now, JSON.stringify(q));
  const r2 = await runMatch(w.env, NODE, w.deps, { now: now + 6e4, batch: 1 });
  assert.deepEqual(r2.changed, ['p2']);
  assert.deepEqual((await runMatch(w.env, NODE, w.deps, { now: now + 12e4, batch: 1 })).changed, ['p0']);
  // the one at the cap is never worked on (nor marked done) until a proposal of theirs is gone
  assert.deepEqual((await runMatch(w.env, NODE, w.deps, { now: now + 18e4 })).changed, []);
  w.deps.state.m.set(`x:${NODE}:p4`, []);
  assert.deepEqual((await runMatch(w.env, NODE, w.deps, { now: now + 24e4 })).changed, ['p4']);
});

test('the batch is a parameter; judgements run a few at a time; the report says how long each member took', async () => {
  const people = Array.from({ length: 6 }, (_, i) => ({ h: `v${i}`, name: `V${i}`, reach: 'active', blurb: 'voice ASR', aims: ['voice ASR'] }));
  const w = world(people, { judge: () => ({ pairs: [], circle: { value: 0 } }) });
  let now = 0, top = 0;
  const judge = w.deps.llm;
  w.deps.llm = async (m, n) => { now++; top = Math.max(top, now); await new Promise((r) => setTimeout(r, 5)); try { return await judge(m, n); } finally { now--; } };
  w.env.MATCH_PARALLEL = '2';
  const rep = await runMatch(w.env, NODE, w.deps, { batch: 4 });
  assert.equal(rep.batch, 4);
  assert.equal(rep.changed.length, 4);
  assert.equal(rep.deferred.length, 2);
  assert.ok(top <= 2, `at most 2 at once, saw ${top}`);
  assert.equal(typeof rep.perMember, 'number');
  for (const k of ['load', 'wants', 'candidates', 'judge', 'write', 'deliver']) assert.equal(typeof rep.timing[k], 'number', k);
  const order = [];
  await pool([30, 10, 5], 2, async (x, i) => { await new Promise((r) => setTimeout(r, x)); order.push(i); });
  assert.deepEqual(order, [1, 2, 0]);
});

// thin profiles (match.js 10., 11-02: thin 13/29 with nobody, rich 0/12): found nobody once, they get one question and
// wait for their answer instead of being judged again and again
const lanes = (...kinds) => kinds.map((kind, i) => ({ id: String(i), kind, lane: 'ask' }));
test('a thin profile is one with no link or file, a few words of aims and a short digest; unknown without a material list', () => {
  const short = { reach: 'active', lanes: lanes('text', 'contact'), aims: [{ k: 'intent', t: '招人', q: '招人' }] };
  assert.equal(thinOf(short, { blurb: '在招人的创业者' }), true);
  // no material list (older prefs): never called thin
  assert.equal(thinOf({ ...short, lanes: undefined }, { blurb: '在招人的创业者' }), false);
  // a link of their own, a long digest, or aims that say enough: not thin
  assert.equal(thinOf({ ...short, lanes: lanes('text', 'link', 'contact') }, { blurb: '在招人的创业者' }), false);
  assert.equal(thinOf(short, { blurb: '做企业知识库问答的创业公司 CTO，在做向量库选型和召回评测，产品已经在三家银行上线，团队十二人，正在招检索方向的算法工程师和做评测的实习生。'.repeat(2) }), false);
  assert.equal(thinOf({ ...short, aims: [{ k: 'intent', t: '招推理工程师：内部调度、端侧量化、CUDA 算子优化，base 上海' }, { k: 'intent', t: '寻找愿意合作的 GPU 云厂商' }] }, { blurb: '招人' }), false);
  // a Chinese character weighs two: "找语音方向的实习" is short, a paragraph is not
  assert.equal(thinOf({ ...short, aims: [{ k: 'intent', t: '找语音方向的实习' }] }, { blurb: 'speech student' }), true);
  assert.match(askFallback(short, true), /^你说「招人」：.*？$/);
  assert.match(askFallback({ aims: [] }, false), /^What do you most want from this event, and whom exactly would you like to meet\?$/);
});

test('a thin member found nobody gets one question held on their thread, is not judged again, and comes back after answering', async () => {
  const day = Date.parse('2026-11-02T10:00:00Z');
  const people = [
    ...voice,
    { h: 'ayou', name: '阿柚', reach: 'active', blurb: '研一 语音', aims: ['想找语音实习'] },
    { h: 'fuqiang', name: '付强', reach: 'active', blurb: '招人', aims: ['招人'] },
    { h: 'zhouyou', name: '周游', reach: 'quiet', blurb: '随便看看 语音', aims: ['随便看看'] },
    { h: 'kai', name: 'Kai', reach: 'active', blurb: 'voice infra', aims: ['voice'] },
  ];
  const asked = [];
  const w = world(people, {
    // the three voice people value each other; nobody values the thin ones
    judge: (hs) => { const r = circleJudge(hs.filter((h) => VOICE.includes(h))); return { pairs: r.pairs, circle: hs.every((h) => VOICE.includes(h)) ? r.circle : { value: 0 } }; },
    // one good question; two questions in one for fuqiang, which the rule replaces
    ask: (h) => { asked.push(h); return h === 'ayou' ? '你想找语音哪个方向的实习，想进什么样的团队？' : '你招什么人？要做什么？'; },
  });
  // what the review page writes: their material list; kai sent a link, so kai is not thin
  for (const x of people.filter((p) => !VOICE.includes(p.h) && p.h !== 'xuhe')) w.env.RL.m.set(`prefs:${x.h}`, JSON.stringify({ reach: x.reach, lanes: x.h === 'kai' ? lanes('text', 'link', 'contact') : lanes('text', 'contact'), aims: x.aims.map((t, i) => ({ id: `a${i}`, k: 'intent', t, q: t })) }));
  const dry = await runMatch(w.env, NODE, w.deps, { now: day, dry: true });
  assert.deepEqual(dry.thin.nobody, { ayou: 'would-ask', fuqiang: 'would-ask', zhouyou: 'quiet' });
  assert.equal(dry.thin.questions.ayou, '你想找语音哪个方向的实习，想进什么样的团队？');
  assert.equal(w.delivered.length, 0);
  assert.equal(w.deps.state.m.get(`thin:${NODE}`), undefined);

  const r1 = await runMatch(w.env, NODE, w.deps, { now: day });
  assert.deepEqual(r1.thin.nobody, { ayou: 'held', fuqiang: 'held', zhouyou: 'quiet' });
  assert.equal(r1.calls.ask, 1);
  assert.deepEqual(r1.thin.asked.sort(), ['ayou', 'fuqiang']);
  assert.deepEqual(r1.thin.counts, { thinNobody: 3, asked: 2, wouldAsk: 0, skipped: 0, reentered: 0, answered: 0 });
  const qs = w.delivered.filter((d) => d.pend.kind === 'ask');
  assert.deepEqual(qs.map((d) => d.pend.for).sort(), ['ayou', 'fuqiang']);
  assert.ok(qs.every((d) => d.pend.hold === true && d.pend.node === NODE));
  // the model's double question is replaced by the rule, from their own words
  assert.match(qs.find((d) => d.pend.for === 'fuqiang').text, /^你说「招人」：.*？$/);
  // held on their thread like a card, but never something 1-3 answers; the quiet one is never asked
  const th = w.threads.get('web-sayou');
  assert.equal((await th.get('conn:inbox'))[0].ask.for, 'ayou');
  assert.equal(await th.get('match:pending'), undefined);
  assert.ok(!w.delivered.some((d) => d.pend.for === 'zhouyou'));
  // a question counts as one of the day's messages
  assert.equal(w.deps.state.m.get(`day:ayou:2026-11-02`), 1);

  // sent back by rediscovery, or a forced sweep: they wait for their answer, nothing is judged for them
  w.deps.state.m.set(`redo:${NODE}`, ['ayou', 'fuqiang', 'zhouyou']);
  const n0 = w.calls.filter((c) => c === 'judge').length;
  const r2 = await runMatch(w.env, NODE, w.deps, { now: day + 6e4 });
  assert.deepEqual(r2.changed, []);
  assert.deepEqual(r2.thin.skipped.sort(), ['ayou', 'fuqiang', 'zhouyou']);
  assert.equal(w.calls.filter((c) => c === 'judge').length, n0);
  assert.deepEqual(w.deps.state.m.get(`redo:${NODE}`), []);
  const r3 = await runMatch(w.env, NODE, w.deps, { now: day + 12e4, force: true });
  assert.ok(!r3.changed.some((h) => ['ayou', 'fuqiang', 'zhouyou'].includes(h)), JSON.stringify(r3.changed));
  assert.ok(['ayou', 'fuqiang', 'zhouyou'].every((h) => w.deps.state.m.get(`sweep:${NODE}`).includes(h)));
  // rebuilt with the same context (dirty): worked on once more, but not asked twice for the same context
  w.deps.state.m.set(`dirty:${NODE}`, ['fuqiang']);
  const r4 = await runMatch(w.env, NODE, w.deps, { now: day + 18e4 });
  assert.deepEqual(r4.changed, ['fuqiang']);
  assert.equal(r4.thin.nobody.fuqiang, 'asked');
  assert.equal(w.delivered.filter((d) => d.pend.kind === 'ask' && d.pend.for === 'fuqiang').length, 1);

  // ayou answers: the setup chat's reading changes their aims (their fingerprint), their thread says it was an answer
  await matchAsked(w.env, NODE, 'ayou', w.deps, { changed: 1 });
  w.env.RL.m.set('prefs:ayou', JSON.stringify({ reach: 'active', lanes: lanes('text', 'contact'), aims: [{ id: 'a0', k: 'intent', t: '想找语音实习' }, { id: 'a1', k: 'intent', t: '想认识做流式 ASR 和打断检测的团队，找语音识别方向的实习' }] }));
  const r5 = await runMatch(w.env, NODE, w.deps, { now: day + 24e4 });
  assert.deepEqual(r5.changed, ['ayou']);
  assert.deepEqual(r5.thin.reentered, ['ayou']);
  assert.deepEqual(r5.thin.answered, ['ayou']);
  assert.ok(r5.judged.some((j) => j.members[0] === 'ayou'), JSON.stringify(r5.judged));
  // no longer thin: their record is gone, whatever this run found
  assert.ok(!w.deps.state.m.get(`thin:${NODE}`).ayou);
});

test('a question the day cap holds back goes the next day, while their context is unchanged; quiet and capped members never get one', async () => {
  const day = Date.parse('2026-11-02T10:00:00Z');
  const people = [{ h: 'fuqiang', name: '付强', reach: 'active', blurb: '招人', aims: ['招人'] }, { h: 'kenji', name: 'Kenji', reach: 'active', blurb: 'game designer', aims: ['游戏'] }];
  const w = world(people, { judge: () => ({ pairs: [], circle: { value: 0 } }), ask: () => '你在招什么岗位的人？' });
  w.env.RL.m.set('prefs:fuqiang', JSON.stringify({ reach: 'active', lanes: lanes('text', 'contact'), aims: [{ k: 'intent', t: '招人' }] }));
  w.deps.state.m.set('day:fuqiang:2026-11-02', 3);
  const r1 = await runMatch(w.env, NODE, w.deps, { now: day });
  assert.equal(r1.thin.nobody.fuqiang, 'wait');
  assert.equal(w.delivered.length, 0);
  const r2 = await runMatch(w.env, NODE, w.deps, { now: day + 864e5 });
  assert.deepEqual(r2.changed, []);
  assert.deepEqual(r2.thin.asked, ['fuqiang']);
  assert.equal(w.delivered[0].text, '你在招什么岗位的人？');
  assert.equal(w.deps.state.m.get(`thin:${NODE}`).fuqiang.ask, 'held');
  // not again on the run after
  await runMatch(w.env, NODE, w.deps, { now: day + 864e5 + 6e4 });
  assert.equal(w.delivered.length, 1);
});

// 11-02 staging, p-1bf32b (a job seeker: "推理优化或者模型部署方向的ML工程师岗位，base上海"): their rows as the run computed
// them; the hiring lead qijianguo was fifth by what p-1bf32b wants and its five partners put it out of the top three
const SEEKER = [
  { handle: 'chenwang', want: 0.674, need: 0, work: 0.399, partners: 1 },
  { handle: 'leoniemonigatti', want: 0.601, need: 0, work: 0.378, partners: 1 },
  { handle: 'kenji-arai', want: 0.6, need: 0.395, work: 0.403, partners: 3 },
  { handle: 'milele', want: 0.442, need: 0, work: 0.58, partners: 0 },
  { handle: 'yule', want: 0.396, need: 0, work: 0.557, partners: 0 },
  { handle: 'jiamingxuan', want: 0.384, need: 0.45, work: 0.535, partners: 0 },
  { handle: 'lucas-heng', want: 0.489, need: 0.453, work: 0.383, partners: 0 },
  { handle: 'arjun-mehta', want: 0.488, need: 0.456, work: 0.404, partners: 0 },
  { handle: 'qijianguo', want: 0.613, need: 0.464, work: 0.411, partners: 5 },
];
const seekerRows = () => SEEKER.map((r) => ({ ...r, pen: MATCH.FAIR * r.partners }));

test('two-way candidates: the hiring lead the job seeker wants, who wants them too, is a candidate though five partners rank it lower', () => {
  // as before: one direction at a time, the penalty first; the hiring lead never reaches the judge
  const old = rankCandidates(seekerRows(), { ...MATCH, BY_TWO: 0, TWO_W: 0 });
  assert.ok(!old.cands.some((r) => r.handle === 'qijianguo'), JSON.stringify(old.cands.map((r) => r.handle)));
  // both directions hold: a candidate with the highest score (in the first circle; its partners still count in the order)
  const { pick, cands } = rankCandidates(seekerRows());
  const qi = cands.find((r) => r.handle === 'qijianguo');
  assert.ok(qi && cands.indexOf(qi) < 2, JSON.stringify(cands.map((r) => [r.handle, r.score])));
  assert.ok(qi.two > 0 && qi.score > 0.7 && cands.every((r) => r.score <= qi.score));
  assert.ok(pick.length <= MATCH.BY_TWO + MATCH.BY_WANT + MATCH.BY_NEED + MATCH.BY_WORK && cands.length <= MATCH.CANDIDATES);
  // one direction alone gets no bonus: those who only resemble the member keep their score
  const chen = cands.find((r) => r.handle === 'chenwang');
  assert.equal(chen.two, 0);
  assert.equal(chen.score, 0.674);
  // the two-way places are not taken by a fit that holds one way only, however strong
  const one = rankCandidates([{ handle: 'x', want: 0.9, need: 0.1, work: 0.3, pen: 0 }, { handle: 'y', want: 0.58, need: 0.5, work: 0.3, pen: 0.2 }]);
  assert.equal(one.cands[0].handle, 'x');
  assert.ok(one.cands.some((r) => r.handle === 'y'));
});

test('a run for one member works on them against everyone and reports their top rows (only= narrows the whole run)', async () => {
  const w = world(voice, { judge: circleJudge });
  const rep = await runMatch(w.env, NODE, w.deps, { dry: true, force: true, for: ['linzhou'] });
  assert.deepEqual(rep.changed, ['linzhou']);
  assert.deepEqual(rep.candidates.linzhou.filter((x) => !x.below).map((x) => x.handle).sort(), ['dana-whitfield', 'gao-yu']);
  assert.ok(rep.rows.linzhou.length >= 3 && 'pen' in rep.rows.linzhou[0]);
  const narrow = await runMatch(w.env, NODE, w.deps, { dry: true, force: true, only: ['linzhou'] });
  assert.equal((narrow.candidates.linzhou || []).length, 0);
});

// the job seeker of 11-02 in small: a digest that says nothing of what they are looking for, and the self line that does
const seeking = (self) => [
  { h: 'youting', name: '尤婷', reach: 'active', blurb: 'machine learning engineer, NeurIPS paper', aims: ['想找语音方向的工程师岗位，base上海'], wants: ['voice team lead hiring ASR engineers'], ...self ? { self: 'engineer looking for a job in voice ASR' } : {} },
  { h: 'gao-yu', name: '高屿', reach: 'active', blurb: 'leads a voice ASR team', aims: ['招实时语音工程师'], wants: ['voice ASR engineer'], ...self ? { self: 'leads a voice ASR team, hiring engineers' } : {} },
  { h: 'xuhe', name: '许禾', reach: 'active', blurb: 'robot data collection founder', aims: ['找需要真机数据的机器人团队'], wants: ['robot team that needs real data'] },
];
const hireJudge = (hs) => ({ pairs: hs.flatMap((a, i) => hs.slice(i + 1).map((b) => ({ a, b, value: [a, b].includes('xuhe') ? 0.1 : 0.85, kind: 'hire', for_a: 'x', for_b: 'y' }))), circle: { value: 0 } });

test('self lines: someone is as close to a want as the nearer of their digest and their self line (less SELF_OFF), so the hiring lead finds the seeker', async () => {
  const bare = world(seeking(false), { judge: hireJudge });
  const r0 = await runMatch(bare.env, NODE, bare.deps, { dry: true });
  const g0 = r0.candidates['gao-yu'].find((x) => x.handle === 'youting');
  assert.ok(g0.want < 0.45, JSON.stringify(g0));
  const w = world(seeking(true), { judge: hireJudge });
  const rep = await runMatch(w.env, NODE, w.deps, { dry: true });
  const g = rep.candidates['gao-yu'].find((x) => x.handle === 'youting');
  // gao-yu wants a voice ASR engineer: the self line says youting is one; the digest does not
  assert.ok(Math.abs(g.want - (1 - MATCH.SELF_OFF)) < 0.01 && g.two > 0, JSON.stringify(g));
  const y = rep.candidates.youting.find((x) => x.handle === 'gao-yu');
  assert.ok(y.need > 0.8 && y.two > 0, JSON.stringify(y));
  // kept with the wants, read once: the self line text and its vector
  const kept = w.deps.state.m.get('w:youting');
  assert.equal(kept.self, 'engineer looking for a job in voice ASR');
  assert.ok(kept.s && kept.ver >= 4);
  assert.ok(rep.proposals.some((p) => p.members.includes('youting') && p.members.includes('gao-yu')));
  // nobody gets a self line for a digest alone: xuhe's own closeness is the digest's
  assert.ok(!w.deps.state.m.get('w:xuhe').self);
});

test('a want call that answers nothing usable is asked again at once; twice, it is not kept: those people are read again next run', async () => {
  // once: the call is asked again with what was wrong (llm-json.js), and the run goes on
  const w0 = world(seeking(true), { judge: hireJudge });
  w0.fail.want = 1;
  const r0 = await runMatch(w0.env, NODE, w0.deps, { dry: true });
  assert.ok(!r0.notes.some((n) => n.startsWith('wants: nothing')), JSON.stringify(r0.notes));
  assert.equal(w0.deps.state.m.get('w:gao-yu').self, 'leads a voice ASR team, hiring engineers');
  const w = world(seeking(true), { judge: hireJudge });
  w.fail.want = 2;
  const r1 = await runMatch(w.env, NODE, w.deps, { dry: true });
  assert.ok(r1.notes.some((n) => n.startsWith('wants: nothing for 3')), JSON.stringify(r1.notes));
  assert.ok(!w.deps.state.m.has('w:youting'));
  const r2 = await runMatch(w.env, NODE, w.deps, { dry: true });
  assert.equal(r2.wantsRead, 3);
  assert.equal(w.deps.state.m.get('w:gao-yu').self, 'leads a voice ASR team, hiring engineers');
  // an entry with aims but neither wants nor a self line (kept by an earlier version) is read again too
  w.deps.state.m.set('w:youting', { ...w.deps.state.m.get('w:youting'), wants: [], v: [], self: undefined, s: undefined, got: undefined });
  assert.equal((await runMatch(w.env, NODE, w.deps, { dry: true })).wantsRead, 1);
});

test('the cap lets a strong two-way fit through once (EXPOSE + 1), never a one-way fit, never twice', async () => {
  const day = Date.parse('2026-11-02T10:00:00Z');
  const people = [...seeking(true),
    { h: 'dana', name: 'Dana', reach: 'active', blurb: 'robot startup founder', aims: ['want to hire'], wants: ['voice ASR engineer'] },
    { h: 'linzhou', name: '林舟', reach: 'active', blurb: 'streaming ASR builder', aims: ['找语音工作'], wants: ['voice team lead hiring ASR engineers'], self: 'engineer looking for a job in voice ASR' },
  ];
  const w = world(people, { judge: hireJudge });
  // gao-yu, the hiring lead, is in EXPOSE open proposals already
  w.deps.state.m.set(`x:${NODE}`, { at: day, built: 0 });
  w.deps.state.m.set(`x:${NODE}:gao-yu`, [1, 2, 3, 4].map((i) => ({ id: `o${i}`, at: day - 6e4, w: [`z${i}`] })));
  const rep = await runMatch(w.env, NODE, w.deps, { now: day, batch: 1, only: ['youting', 'gao-yu', 'xuhe'], for: ['youting'] });
  assert.ok(rep.candidates.youting.some((x) => x.handle === 'gao-yu'), JSON.stringify(rep.candidates.youting));
  assert.deepEqual(rep.fair.over.map((o) => [o.member, o.at]), [['youting', 'gao-yu']]);
  assert.ok(rep.proposals.some((p) => p.members.includes('youting') && p.members.includes('gao-yu')), JSON.stringify(rep));
  assert.equal(w.deps.state.m.get(`x:${NODE}:gao-yu`).length, 4 + 1);
  // at EXPOSE + 1 nobody gets through, however strong: linzhou fits gao-yu as well as youting did
  const r2 = await runMatch(w.env, NODE, w.deps, { now: day + 6e4, for: ['linzhou'], dry: true });
  assert.ok(!r2.candidates.linzhou.some((x) => x.handle === 'gao-yu'), JSON.stringify(r2.candidates.linzhou));
  // a one-way fit at the cap stays out: dana wants a voice engineer, nobody here wants dana
  w.deps.state.m.set(`x:${NODE}:gao-yu`, [1, 2, 3, 4].map((i) => ({ id: `o${i}`, at: day - 6e4, w: [`z${i}`] })));
  const r3 = await runMatch(w.env, NODE, w.deps, { now: day + 12e4, for: ['dana'], dry: true });
  assert.ok(!r3.fair.over.length && !(r3.candidates.dana || []).some((x) => x.handle === 'gao-yu'), JSON.stringify(r3.candidates.dana));
});

// ---------- the write step: one reader per card (11-02 staging) ----------

const sdk = [
  { h: 'lumingwei', name: '路明薇', reach: 'active', aff: 'Vercel', blurb: 'PM who owns the AI app SDK and templates; agent eval and observability integrations', aims: ['想认识做 agent eval 和可观测性的人'] },
  { h: 'clemensrawert', name: 'Clemens Rawert', reach: 'active', aff: 'Langfuse', blurb: 'Co-founder of Langfuse, open source LLM observability: tracing and eval for agents', aims: ['meet teams building agent eval into their SDKs'] },
];
const FOR = {
  lumingwei: 'The Langfuse co-founder can explain how teams instrument agents with tracing and evals, and how the SDK should integrate with Langfuse.',
  clemensrawert: 'A PM who owns an AI application SDK and templates can share what developers need from SDK-level observability integrations.',
};
const sdkJudge = (hs) => ({ pairs: [{ a: hs[0], b: hs[1], value: 0.72, kind: 'tool', for_a: FOR[hs[0]], for_b: FOR[hs[1]] }], circle: { value: 0 } });
// what the writer got wrong on staging: each reader's card written from the other's reasons
const SWAPPED = {
  lumingwei: 'Clemens Rawert 是负责 AI 应用 SDK 和模板的 PM，可以讲讲开发者对 SDK 层面可观测性集成有什么需求。',
  clemensrawert: '路明薇 is a co-founder of Langfuse and can talk through how the team uses tracing and evals to instrument agents.',
};
const RIGHT = {
  lumingwei: 'Clemens Rawert 是 Langfuse 的联合创始人，可以聊团队怎样用 tracing 和 eval 观测 agent，以及你的 SDK 怎样接入 Langfuse。',
  clemensrawert: '路明薇 owns the AI app SDK and templates as PM and can tell you what developers need from observability integrations.',
};

test('each card is briefed for its one reader: the reasons for that reader and the others\' own entries, never what the others get', async () => {
  const briefs = [];
  const w = world(sdk, { judge: sdkJudge, write: (p, c) => { if (!p.again) briefs.push(c); return RIGHT[c.for]; } });
  const rep = await runMatch(w.env, NODE, w.deps);
  assert.equal(rep.proposals.length, 1, JSON.stringify(rep));
  const lu = briefs.find((c) => c.for === 'lumingwei'), cl = briefs.find((c) => c.for === 'clemensrawert');
  assert.equal(lu.why_it_fits_the_reader, FOR.lumingwei);
  assert.deepEqual(lu.others.map((o) => [o.name, o.affiliation]), [['Clemens Rawert', 'Langfuse']]);
  assert.match(lu.others[0].who, /Co-founder of Langfuse/);
  // the other side's reasons (which describe this reader) are not in this reader's card
  assert.ok(!JSON.stringify(lu).includes(FOR.clemensrawert), JSON.stringify(lu));
  assert.ok(!JSON.stringify(cl).includes(FOR.lumingwei), JSON.stringify(cl));
  assert.ok(!JSON.stringify(lu).includes('路明薇'), 'the reader is not among the others');
  assert.equal(rep.write.mixed.length, 0);
  assert.equal(w.delivered.length, 2);
});

test('a card that gives its reader\'s own role to the other person is written again once; still wrong, it is not sent', async () => {
  // the swapped cards of 11-02, then right on the second try
  const w = world(sdk, { judge: sdkJudge, write: (p, c) => (p.again ? RIGHT : SWAPPED)[c.for] });
  const rep = await runMatch(w.env, NODE, w.deps);
  assert.deepEqual(rep.write.mixed.map((x) => x.for).sort(), ['clemensrawert', 'lumingwei']);
  assert.match(rep.write.mixed.find((x) => x.for === 'lumingwei').why.join(), /PM is the reader's own/);
  assert.match(rep.write.mixed.find((x) => x.for === 'clemensrawert').why.join(), /founder is the reader's own/);
  assert.equal(rep.write.fixed, 2);
  assert.equal(rep.calls.write, 2);
  const lu = w.delivered.find((d) => d.pend.for === 'lumingwei').text;
  assert.match(lu, /Langfuse 的联合创始人/);
  assert.doesNotMatch(lu, /PM/);
  // the writer keeps swapping them: no card at all rather than a wrong one
  const w2 = world(sdk, { judge: sdkJudge, write: (p, c) => SWAPPED[c.for] });
  const rep2 = await runMatch(w2.env, NODE, w2.deps);
  assert.deepEqual(rep2.write.dropped.map((x) => x.for).sort(), ['clemensrawert', 'lumingwei']);
  assert.equal(w2.delivered.length, 0);
});

test('mixed up, by rule: the reader\'s own paper or role said of someone else, or the reader named; what speaks to "you" is the reader\'s', () => {
  const student = { name: '蒋雨涵', own: 'PhD student, second year; published a KV cache compression paper; writes CUDA; looking for an inference framework internship 找推理框架实习' };
  const chen = { own: 'Chen Wang\nHead of partner engineering at an inference provider: CUDA kernels, quantization and caching in production inference\nA head of partner engineering at an inference provider who works on CUDA kernels, quantization and caching, and can speak to internship openings and what production inference teams look for.' };
  // the card of 11-02: Chen Wang given her paper
  const bad = 'Chen Wang 写过一篇关于 KV cache 压缩的论文，也有 CUDA 能力，和你们在生产推理中做的量化与缓存工作相衔接。你可以和TA聊聊实习机会，以及你们团队看重什么样的背景。';
  assert.deepEqual(mixedUp(bad, student, chen), ["paper is the reader's own, not the others'"]);
  const good = 'Chen Wang 负责一家推理服务商的合作伙伴工程，做 CUDA kernel、量化和缓存；你可以聊聊你的 KV cache 压缩论文，问问实习机会和生产推理团队看重的背景。';
  assert.deepEqual(mixedUp(good, student, chen), []);
  assert.deepEqual(mixedUp('With 蒋雨涵 you could compare notes.', student, chen), ['names its reader 蒋雨涵']);
  // a role the other person really has is fine, even when the reader has it too
  assert.deepEqual(mixedUp('Dana is a PhD student on turn-taking.', { name: 'Kai', own: 'PhD student on ASR' }, { own: 'Dana, PhD student, turn-taking' }), []);
  // the investor looking for founders, told to a founder (staging 11-02: "founders" did not count as founder)
  assert.deepEqual(mixedUp('Laura Becker 是企业基金的 seed 阶段机器人投资人，正在寻找具身 AI 创始人。你正在融资。', { name: 'Marcus Teo', own: 'robotics startup founder, fundraising' }, { own: 'Laura Becker\nseed-stage robotics investor at a corporate fund, looking for embodied AI founders' }), []);
});

// ---------- proposals nobody is told about, and repeats (11-02 sweep) ----------

test('nobody quiet meets anybody quiet: a quiet member\'s candidates are active ones, no job is all quiet, and an all-quiet pair is not proposed', async () => {
  const people = [
    { h: 'joeywang', name: 'Joey Wang', reach: 'quiet', blurb: 'agent eval harness', aims: ['agent eval'] },
    { h: 'ailingteng', name: 'Ailing Teng', reach: 'quiet', blurb: 'agent eval benchmark', aims: ['eval benchmark'] },
    { h: 'clemensrawert', name: 'Clemens Rawert', reach: 'quiet', blurb: 'eval and tracing', aims: ['eval tracing'] },
  ];
  const all = (hs) => ({ pairs: hs.flatMap((a, i) => hs.slice(i + 1).map((b) => ({ a, b, value: 0.8, kind: 'shared_problem', for_a: 'x', for_b: 'y' }))), circle: { value: 0.8, topic: 'eval' } });
  const w = world(people, { judge: all });
  const rep = await runMatch(w.env, NODE, w.deps);
  // three quiet people: nothing judged, nothing proposed (in the sweep this was a circle and two pairs told to nobody)
  assert.equal(rep.calls.judge, 0);
  assert.equal(rep.proposals.length, 0);
  assert.deepEqual(rep.quiet.members.sort(), ['ailingteng', 'clemensrawert', 'joeywang']);
  // one active member among them: the quiet ones meet that one, never each other
  const w2 = world([...people, { h: 'lumingwei', name: '路明薇', reach: 'active', blurb: 'agent eval SDK', aims: ['agent eval'] }], { judge: all });
  const rep2 = await runMatch(w2.env, NODE, w2.deps);
  const canGet = (h) => h === 'lumingwei';
  assert.ok(rep2.judged.length > 0);
  for (const j of rep2.judged) assert.ok(j.members.some(canGet), JSON.stringify(j.members));
  assert.ok(rep2.proposals.length > 0);
  for (const p of rep2.proposals) assert.ok(p.members.some(canGet), JSON.stringify(p.members));
  assert.ok(w2.delivered.every((d) => d.pend.for === 'lumingwei'));
});

test('two tables found for one open table in the same run extend it once, with both newcomers; a later run does not add them again', () => {
  const g = { id: 'cb576fa2e4', kind: 'group', members: ['p-920073', 'qijianguo', 'cheng-suan', 'hanchengze'], why: { 'p-920073': 'a' }, host: 'p-920073', cap: 6, status: {} };
  const capOf = () => 6;
  // elena's table and lauren's table share two people with the open table, but only one with each other
  const props = [
    { id: 'e', kind: 'circle', members: ['elena-voss', 'p-920073', 'cheng-suan'], why: { 'elena-voss': 'kv cache', 'p-920073': 'b' }, value: 0.7 },
    { id: 'l', kind: 'circle', members: ['lauren-pierce', 'qijianguo', 'hanchengze'], why: { 'lauren-pierce': 'gpu credits' }, value: 0.7 },
    { id: 'q', kind: 'pair', members: ['qijianguo', 'p-920073'], why: {}, value: 0.8 },
    { id: 'z', kind: 'pair', members: ['qijianguo', 'zoe'], why: {}, value: 0.8 },
  ];
  const ext = extendOpen(props, [g], capOf, 5);
  assert.equal(ext.length, 1);
  assert.equal(ext[0].id, 'cb576fa2e4');
  assert.deepEqual(ext[0].newcomers, ['elena-voss', 'lauren-pierce']);
  assert.deepEqual(ext[0].members, ['p-920073', 'qijianguo', 'cheng-suan', 'hanchengze', 'elena-voss', 'lauren-pierce']);
  assert.equal(ext[0].why['p-920073'], 'a b');
  assert.equal(ext[0].why['lauren-pierce'], 'gpu credits');
  // the pair already at the table is gone, the other stays
  assert.deepEqual(props.map((p) => p.id), ['z']);
  // the next run: the stored table has both, so the same tables add nobody
  const { newcomers: _n, ...stored } = ext[0];
  const again = extendOpen([{ ...props[0], id: 'e2', members: ['elena-voss', 'p-920073', 'cheng-suan'] }, { id: 'l2', kind: 'circle', members: ['lauren-pierce', 'qijianguo', 'hanchengze'], why: {}, value: 0.7 }], [stored], capOf, 5);
  assert.equal(again.length, 0);
});

test('write calls take at most WRITE_CARDS cards; a reply cut off mid-JSON is asked once more and its cards still go out', async () => {
  const T = ['voice ASR', 'robot lerobot', 'eval benchmark', 'invest angel', 'dinner', 'food'];
  const people = T.flatMap((t, i) => [{ h: `a${i}x`, name: `A${i}`, reach: 'active', blurb: t, aims: [t] }, { h: `b${i}x`, name: `B${i}`, reach: 'active', blurb: t, aims: [t] }]);
  const sizes = [];
  let cut = true;
  const w = world(people, { judge: (hs) => ({ pairs: [{ a: hs[0], b: hs[1], value: 0.8, kind: 'collab', for_a: 'x', for_b: 'y' }], circle: { value: 0 } }) });
  const llm = w.deps.llm;
  let again = 0;
  w.deps.llm = async (messages, n) => {
    if (messages.some((m) => /could not be used/.test(m.content))) again++;
    if (messages[0].content.startsWith('You write') && !/writing again/.test(messages[1].content)) {
      const props = JSON.parse(messages[1].content.slice(messages[1].content.indexOf('[')));
      sizes.push(props.reduce((t, p) => t + p.cards.length, 0));
      if (cut) { cut = false; return '{"' + props[0].id + '":{"' + props[0].cards[0].for + '":"With B0: the same'; }
    }
    return llm(messages, n);
  };
  const rep = await runMatch(w.env, NODE, w.deps);
  assert.equal(rep.proposals.length, 6, JSON.stringify(rep.proposals.map((p) => p.members)));
  assert.ok(sizes.every((k) => k <= MATCH.WRITE_CARDS), JSON.stringify(sizes));
  // the cut reply is asked again at once, told what was wrong (llm-json.js)
  assert.equal(again, 1);
  assert.equal(w.delivered.length, 12);
});

// 11. apart (staging 11-02): open proposals as an earlier run left them (p:, pk:, open:, x: for each member)
function seedOpen(w, now, props) {
  const S = w.deps.state.m, ids = [...S.get(`open:${NODE}`) || []];
  for (const p of props) {
    S.set(`p:${p.id}`, { node: NODE, why: {}, value: 0.8, topic: '', at: now - 36e5, texts: {}, status: {}, names: Object.fromEntries(p.members.map((h) => [h, h])), ...p });
    S.set(`pk:${[...p.members].sort().join('|')}`, p.id);
    if (p.kind !== 'pair') ids.push(p.id);
    for (const h of p.members) S.set(`x:${NODE}:${h}`, [...S.get(`x:${NODE}:${h}`) || [], { id: p.id, at: now - 36e5, w: p.members.filter((o) => o !== h) }]);
  }
  S.set(`open:${NODE}`, ids);
}
const allFit = (hs) => ({ pairs: hs.flatMap((a, i) => hs.slice(i + 1).map((b) => ({ a, b, value: 0.8, kind: 'shared_problem', for_a: `${b} works on it`, for_b: `${a} works on it` }))), circle: { value: 0.8, topic: 'robot data' } });
const robots = (hs) => hs.map((h) => ({ h, name: h, reach: 'active', blurb: `robot data ${h}`, aims: [`robot data ${h}`] }));
// everyone on the same work is a candidate, however many partners they have already (the hubs here are the point)
const wide = (w) => { w.deps.limits = { BY_WANT: 6, BY_NEED: 6, BY_WORK: 6 }; return w; };
const together = (rep, a, b) => rep.proposals.filter((p) => p.members.includes(a) && p.members.includes(b));

test('apart, by rule: a table loses whoever is apart from the most others (never its host) until nobody in it is apart', () => {
  const ap = (pairs) => (a, b) => pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  assert.deepEqual(apartOut(['a', 'b', 'c', 'd'], ap([['b', 'c']])), { members: ['a', 'b', 'd'], out: ['c'] });
  assert.deepEqual(apartOut(['a', 'b', 'c', 'd'], ap([['a', 'c'], ['b', 'c']])), { members: ['a', 'b', 'd'], out: ['c'] });
  // the host stays: the other one goes
  assert.deepEqual(apartOut(['h', 'b', 'c'], ap([['h', 'c']]), 'h'), { members: ['h', 'b'], out: ['c'] });
  assert.deepEqual(apartOut(['a', 'b'], ap([])), { members: ['a', 'b'], out: [] });
  // a no holds for good, a later for LATER_DAYS
  const now = Date.parse('2026-11-02T20:00:00Z'), offs = new Map([['x', { y: { act: 'no', at: 0 }, z: { act: 'later', at: now - 36e5 } }]]);
  assert.ok(offBy(offs, now)('x', 'y'));
  assert.ok(offBy(offs, now)('x', 'z'));
  assert.ok(!offBy(offs, now + MATCH.LATER_DAYS * 864e5)('x', 'z'));
  assert.ok(!offBy(offs, now)('y', 'x'));
});

test('two people are in one open proposal at most: a newcomer already on an open pair with someone at the table is not added', async () => {
  // staging 11-02: Elena Voss was added to p-920073's table (cb576fa2e4) while their pair card (8917345ff2) was open
  const now = Date.now();
  const w = wide(world(robots(['zoe', 'qijianguo', 'cheng-suan', 'p-920073', 'elena-voss']), { judge: allFit }));
  seedOpen(w, now, [
    { id: 'cb576fa2e4', kind: 'circle', members: ['p-920073', 'qijianguo', 'cheng-suan'] },
    { id: '8917345ff2', kind: 'pair', members: ['p-920073', 'elena-voss'] },
  ]);
  const rep = await runMatch(w.env, NODE, w.deps, { now, for: ['elena-voss'] });
  assert.deepEqual(rep.apart.newcomers, [{ id: 'cb576fa2e4', out: ['elena-voss'], with: [['p-920073']] }], JSON.stringify(rep.proposals));
  assert.equal(together(rep, 'elena-voss', 'p-920073').length, 0);
  assert.deepEqual(w.deps.state.m.get('p:cb576fa2e4').members, ['p-920073', 'qijianguo', 'cheng-suan']);
  // what does not overlap is still proposed: elena's circle with zoe and qijianguo
  assert.ok(rep.proposals.some((p) => p.kind === 'circle' && p.members.includes('elena-voss') && p.members.includes('zoe')), JSON.stringify(rep.proposals));
  assert.ok(!w.delivered.some((d) => d.pend.for === 'elena-voss' && /p-920073/.test(d.text)));
  // a pair already open is not made again by a later run either, nor a table with both of them in it
  const r2 = await runMatch(w.env, NODE, w.deps, { now: now + 6e4, for: ['p-920073'] });
  assert.equal(together(r2, 'elena-voss', 'p-920073').length, 0, JSON.stringify(r2.proposals));
});

test('a no keeps two people apart on every later table and circle; a later for LATER_DAYS; the first run builds it from earlier answers', async () => {
  // staging 11-02: daijingran answered 2 on the circle with 宁远 (786ec36f76); three hours later a run added 宁远 to his other table
  const now = Date.now();
  const make = () => {
    const w = wide(world(robots(['xuhe', 'fang-ji-bai', 'tomas-lindqvist', 'daijingran', 'ningyuan']), { judge: allFit }));
    seedOpen(w, now, [
      { id: '786ec36f76', kind: 'circle', members: ['daijingran', 'ningyuan', 'tomas-lindqvist'] },
      { id: 'bffc92846b', kind: 'circle', members: ['daijingran', 'xuhe', 'fang-ji-bai'] },
    ]);
    return w;
  };
  const w = make(), said = [];
  await matchAnswer(w.env, w.deps, thread(w, 'web-sdaijingran'), me('daijingran'), '786ec36f76', 'no', true, (m) => said.push(m));
  assert.equal(w.deps.state.m.get('off:daijingran').ningyuan.act, 'no');
  assert.equal(w.deps.state.m.get('off:daijingran')['tomas-lindqvist'].act, 'no');
  const rep = await runMatch(w.env, NODE, w.deps, { now, for: ['ningyuan'] });
  // no candidate, and the table that would have taken 宁远 does not
  assert.ok(!rep.candidates.ningyuan.some((c) => c.handle === 'daijingran'), JSON.stringify(rep.candidates.ningyuan));
  assert.ok(rep.apart.cut >= 1);
  assert.deepEqual(rep.apart.newcomers.map((x) => [x.id, x.out]), [['bffc92846b', ['ningyuan']]], JSON.stringify(rep.apart));
  assert.equal(together(rep, 'daijingran', 'ningyuan').length, 0);
  assert.deepEqual(w.deps.state.m.get('p:bffc92846b').members, ['daijingran', 'xuhe', 'fang-ji-bai']);
  // a table that grew with 宁远 before this: daijingran's yes to it knocks the others, never 宁远
  w.deps.state.m.set('p:bffc92846b', { ...w.deps.state.m.get('p:bffc92846b'), members: ['daijingran', 'xuhe', 'fang-ji-bai', 'ningyuan'] });
  const T = thread(w, 'web-sdaijingran');
  await matchAnswer(w.env, w.deps, T, me('daijingran'), 'bffc92846b', 'yes', true, () => {});
  assert.deepEqual(T.knocks.map((k) => k.to).sort(), ['fang-ji-bai', 'xuhe']);
  // nor is 宁远 announced to him as having joined that table
  const shown = await matchDecorate(w.env, w.deps, [{ match: 'bffc92846b', for: 'daijingran', text: '你们三位可以一起聊：xuhe（@xuhe）、fang-ji-bai（@fang-ji-bai）\n…' }], true);
  assert.doesNotMatch(shown.get('bffc92846b'), /ningyuan/);

  // later: apart for LATER_DAYS, then a candidate again
  const w2 = make();
  await matchAnswer(w2.env, w2.deps, thread(w2, 'web-sdaijingran'), me('daijingran'), '786ec36f76', 'later', true, () => {});
  assert.equal(w2.deps.state.m.get('off:daijingran').ningyuan.act, 'later');
  const l1 = await runMatch(w2.env, NODE, w2.deps, { now, for: ['ningyuan'], dry: true });
  assert.ok(!l1.candidates.ningyuan.some((c) => c.handle === 'daijingran'));
  const l2 = await runMatch(w2.env, NODE, w2.deps, { now: now + (MATCH.LATER_DAYS + 1) * 864e5, for: ['ningyuan'], dry: true });
  assert.ok(l2.candidates.ningyuan.some((c) => c.handle === 'daijingran'), JSON.stringify(l2.candidates.ningyuan));
  // a later never softens a no
  await matchAnswer(w.env, w.deps, thread(w, 'web-sdaijingran'), me('daijingran'), '786ec36f76', 'later', true, () => {});
  assert.equal(w.deps.state.m.get('off:daijingran').ningyuan.act, 'no');

  // the no as staging holds it now: only in the card's answers (a:<id>:<h>:<o>), built once into off: by a run over everyone
  const w3 = make();
  w3.deps.state.stList = async (prefix) => Object.fromEntries([...w3.deps.state.m].filter(([k]) => k.startsWith(prefix)));
  w3.deps.state.m.set('a:786ec36f76:daijingran:ningyuan', 'no');
  w3.deps.state.m.set('a:786ec36f76:daijingran', 'no');
  const b = await runMatch(w3.env, NODE, w3.deps, { now, for: ['ningyuan'] });
  assert.ok(!b.candidates.ningyuan.some((c) => c.handle === 'daijingran'));
  assert.equal(together(b, 'daijingran', 'ningyuan').length, 0);
  assert.equal(w3.deps.state.m.get('off:daijingran').ningyuan.act, 'no');
  assert.ok(w3.deps.state.m.get('off:built'));
});

test('a card held back by the day cap does not go out once its reader said no to someone on it', async () => {
  const now = Date.now();
  const w = world(robots(['xuhe', 'fang-ji-bai', 'daijingran', 'ningyuan']), { judge: allFit });
  seedOpen(w, now, [{ id: 'w1', kind: 'pair', members: ['daijingran', 'ningyuan'], texts: { daijingran: '和ningyuan：robot data' }, status: { daijingran: 'wait' } }, { id: 'n1', kind: 'pair', members: ['daijingran', 'xuhe'] }]);
  w.deps.state.m.set(`wait:${NODE}`, [{ id: 'w1', h: 'daijingran', at: now - 6e4 }]);
  await matchAnswer(w.env, w.deps, thread(w, 'web-sdaijingran'), me('daijingran'), 'n1', 'no', true, () => {});
  w.deps.state.m.set('off:daijingran', { ...w.deps.state.m.get('off:daijingran'), ningyuan: { act: 'no', at: now, id: 'x' } });
  const rep = await runMatch(w.env, NODE, w.deps, { now });
  assert.deepEqual(rep.apart.waits, [{ id: 'w1', h: 'daijingran' }]);
  assert.ok(!w.delivered.some((d) => d.pend.match === 'w1'));
});

test('a knock note from a suggestion starts in the language of the one it goes to, not of the one who said yes', async () => {
  const w = world(voice, { judge: circleJudge });
  const S = w.deps.state.m;
  S.set('p:pp1', { id: 'pp1', node: NODE, kind: 'pair', members: ['linzhou', 'dana-whitfield'], names: { linzhou: '林舟', 'dana-whitfield': 'Dana Whitfield' }, texts: { linzhou: '和Dana Whitfield：都在做打断检测。', 'dana-whitfield': '林舟 fights the same barge-in problem in streaming ASR.' }, why: {}, status: {} });
  const T1 = thread(w, 'web-slinzhou');
  await matchAnswer(w.env, w.deps, T1, me('linzhou'), 'pp1', 'yes', true, () => {});
  assert.equal(T1.knocks[0].note, 'Suggested by the network: 林舟 fights the same barge-in problem in streaming ASR.');
  S.set('p:pp2', { id: 'pp2', node: NODE, kind: 'pair', members: ['dana-whitfield', 'gao-yu'], names: { 'dana-whitfield': 'Dana Whitfield', 'gao-yu': '高屿' }, texts: { 'gao-yu': '和Dana Whitfield：都在做打断检测。' }, why: {}, status: {} });
  const T2 = thread(w, 'web-sdana-whitfield');
  await matchAnswer(w.env, w.deps, T2, me('dana-whitfield'), 'pp2', 'yes', false, () => {});
  assert.equal(T2.knocks[0].note, '网络推荐：和Dana Whitfield：都在做打断检测。');
  // no card text for them (quiet): the reason, under a prefix in the language their thread is in
  S.set('p:pp3', { id: 'pp3', node: NODE, kind: 'pair', members: ['dana-whitfield', 'xuhe'], names: {}, texts: {}, why: { xuhe: 'Dana builds turn-taking for voice agents.' }, status: {} });
  w.deps.zhOf = async (h) => h === 'xuhe';
  const T3 = thread(w, 'web-sdana-whitfield');
  await matchAnswer(w.env, w.deps, T3, me('dana-whitfield'), 'pp3', 'yes', false, () => {});
  assert.equal(T3.knocks[0].note, '网络推荐：Dana builds turn-taking for voice agents.');
});

// ---------- cards in the reader's language; cards written before one reader per card (11-02 staging) ----------

// Elena Voss chats in English; a card kept in Chinese (the job had taken the page's setting for hers) is shown in English:
// the frame by rule, the text by one fast call, kept as shown so it is paid once
test('a held card in the other language is shown in the reader\'s: the frame by rule, the text by one fast call, once', async () => {
  const S = doState(), st = store(), fast = [];
  const p = { id: 'fe6df67725', node: NODE, kind: 'pair', members: ['elena-voss', 'p-920073'], names: { 'elena-voss': 'Elena Voss', 'p-920073': '蒋雨涵' }, affs: {}, at: Date.now() };
  S.m.set('p:fe6df67725', p);
  S.m.set('a:fe6df67725:p-920073:elena-voss', 'yes');
  const zhCard = '可能值得认识：蒋雨涵（@p-920073）\n蒋雨涵 已经说想认识你，回 1 就接通。\n蒋雨涵 是做 KV cache 压缩的博士生，你们可以交流各自的压缩方法。\n\n回 1 想认识 · 2 不了（对方不会知道）· 3 以后再说';
  await st.put('match:pending', [{ id: 'fe6df67725', for: 'elena-voss', text: zhCard, at: Date.now() }]);
  const deps = { state: S, fast: async (m) => { fast.push(m[1].content); return '蒋雨涵 is a PhD student working on KV cache compression; you could compare your compression approaches.'; } };
  const said = [];
  await matchInbox({ RL: kv() }, deps, st, [], false, (m) => said.push(m), { all: true });
  assert.equal(fast.length, 1);
  // the baked-in news line is not translated: decorate says it again, in her language
  assert.doesNotMatch(fast[0], /已经说想认识你/);
  assert.equal(said[0], 'Someone worth meeting: 蒋雨涵 (@p-920073)\n蒋雨涵 already said yes to you: tell me if you\'d like to as well and you\'re connected.\n蒋雨涵 is a PhD student working on KV cache compression; you could compare your compression approaches.\n\nTell me if you\'d like to meet them; no is fine too (they won\'t be told), or later.');
  assert.doesNotMatch(said.join('\n'), /[的了你是]/);
  // kept as shown: the next time costs nothing
  assert.match((await st.get('match:pending'))[0].text, /^Someone worth meeting: 蒋雨涵 \(@p-920073\)\n蒋雨涵 is a PhD/);
  await matchInbox({ RL: kv() }, deps, st, [], false, () => {}, { all: true });
  assert.equal(fast.length, 1);
  // in the reader's language already: untouched; a text already in theirs needs no call either
  assert.equal(await cardIn(deps, p, { for: 'elena-voss', text: said[0] }, false), null);
  const mixed = await cardIn(deps, p, { for: 'elena-voss', text: '可能值得认识：蒋雨涵（@p-920073）\nShe works on KV cache compression.\n\n回 1 想认识 · 2 不了（对方不会知道）· 3 以后再说' }, false);
  assert.match(mixed, /^Someone worth meeting: 蒋雨涵 \(@p-920073\)\nShe works on KV cache compression\.\n\nTell me if/);
  assert.equal(fast.length, 1);
  // a translation that comes back in the wrong language is not shown: the card goes out as it was
  const bad = { ...deps, fast: async () => '她做 KV cache 压缩。' };
  assert.equal(await cardIn(bad, p, { for: 'elena-voss', text: zhCard }, false), null);
});

test('a card written again on its reader\'s thread keeps its frame; one that could not be put right is taken off', async () => {
  const st = store();
  const card = 'Someone worth meeting: Chen Wang (@chenwang)\nnews line\nold text\n\nReply 1 to meet them · 2 no thanks (they won\'t be told) · 3 later';
  await st.put('match:pending', [{ id: 'a1', for: 'p-920073', text: card, at: Date.now() }, { id: 'b2', for: 'p-920073', text: 'x', at: Date.now() }]);
  assert.equal(await matchRetext(st, 'a1', 'new text'), true);
  assert.equal((await st.get('match:pending'))[0].text, 'Someone worth meeting: Chen Wang (@chenwang)\nnew text\n\nReply 1 to meet them · 2 no thanks (they won\'t be told) · 3 later');
  await st.put('conn:inbox', [{ text: card, match: 'a1', for: 'p-920073' }, { text: 'other', pair: 'x|y' }]);
  await st.put('conn:last', { kind: 'match', match: 'a1', at: Date.now() });
  assert.equal(await matchRetext(st, 'a1', null), true);
  assert.deepEqual((await st.get('match:pending')).map((x) => x.id), ['b2']);
  assert.deepEqual((await st.get('conn:inbox')).map((x) => x.text), ['other']);
  assert.equal(await st.get('conn:last'), undefined);
  assert.equal(await matchRetext(st, 'gone', 'x'), false);
});

// p-920073's card from before adf96b4 still gave Chen Wang her own KV cache paper: a run checks the open cards once
test('cards written before one reader per card are checked once by the mixed-up rule: rewritten on the same path, or taken off', async () => {
  for (const keepsSwapping of [false, true]) {
    let writes = 0;
    const w = world(sdk, { judge: sdkJudge, write: (p, c) => { writes++; return p.again && !keepsSwapping ? RIGHT[c.for] : (p.again ? SWAPPED : RIGHT)[c.for]; } });
    await runMatch(w.env, NODE, w.deps);
    assert.equal(w.delivered.length, 2);
    // as a card of before: the swapped text kept on the proposal and on both threads
    const id = w.delivered[0].pend.match, rec = w.deps.state.m.get(`p:${id}`);
    rec.texts = { ...SWAPPED };
    w.deps.state.m.set(`p:${id}`, rec);
    for (const [c, st] of w.threads) { const l = await st.get('match:pending'); const h = l[0].for; await st.put('match:pending', l.map((x) => ({ ...x, text: x.text.replace(RIGHT[h], SWAPPED[h]) }))); }
    // someone who answered already is not written to again
    w.deps.state.m.set(`a:${id}:clemensrawert`, 'later');
    w.deps.state.stList = async (prefix) => Object.fromEntries([...w.deps.state.m].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, structuredClone(v)]));
    w.deps.retext = async (c, pid, body) => matchRetext(w.threads.get(c), pid, body);
    writes = 0;
    const rep = await runMatch(w.env, NODE, w.deps);
    assert.equal(rep.recheck.checked, 1);
    const lu = (await w.threads.get('web-slumingwei').get('match:pending'));
    if (!keepsSwapping) {
      assert.deepEqual(rep.recheck.rewritten.map((x) => [x.for, x.on]), [['lumingwei', true]]);
      assert.equal(lu[0].text.split('\n')[1], RIGHT.lumingwei);
      assert.equal(w.deps.state.m.get(`p:${id}`).texts.lumingwei, RIGHT.lumingwei);
    } else {
      assert.deepEqual(rep.recheck.dropped.map((x) => [x.for, x.on]), [['lumingwei', true]]);
      assert.equal(lu.length, 0);
      assert.equal(w.deps.state.m.get(`p:${id}`).texts.lumingwei, undefined);
    }
    assert.equal(writes, 1);
    assert.deepEqual([rep.recheck.failed, rep.recheck.left], [1, 0]);
    // once: the next run leaves the cards alone unless asked (recheck)
    const rep2 = await runMatch(w.env, NODE, w.deps);
    assert.equal(rep2.recheck, undefined);
    const rep3 = await runMatch(w.env, NODE, w.deps, { recheck: true });
    assert.equal(rep3.recheck.checked, keepsSwapping ? 0 : 1);
    assert.equal(rep3.recheck.rewritten.length + rep3.recheck.dropped.length, 0);
  }
});

test('the recheck looks at every open card; at most RECHECK that fail are written again in a run, the rest in the next', async () => {
  const w = world(sdk, { judge: sdkJudge, write: (p, c) => RIGHT[c.for] });
  await runMatch(w.env, NODE, w.deps);
  const id = w.delivered[0].pend.match, rec = w.deps.state.m.get(`p:${id}`);
  rec.texts = { ...SWAPPED };
  w.deps.state.m.set(`p:${id}`, rec);
  w.deps.state.stList = async (prefix) => Object.fromEntries([...w.deps.state.m].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, structuredClone(v)]));
  w.deps.retext = async (c, pid, body) => matchRetext(w.threads.get(c), pid, body);
  w.deps.limits = { RECHECK: 1 };
  const rep = await runMatch(w.env, NODE, w.deps);
  assert.deepEqual([rep.recheck.checked, rep.recheck.failed, rep.recheck.rewritten.length, rep.recheck.left], [2, 2, 1, 1]);
  assert.equal(w.deps.state.m.get(`recheck:${NODE}`), undefined);
  const rep2 = await runMatch(w.env, NODE, w.deps);
  assert.deepEqual([rep2.recheck.checked, rep2.recheck.failed, rep2.recheck.rewritten.length, rep2.recheck.left], [2, 1, 1, 0]);
  assert.equal(w.deps.state.m.get(`recheck:${NODE}`).rewritten, 1);
  assert.equal((await runMatch(w.env, NODE, w.deps)).recheck, undefined);
});

// 6b. (11-02, the user: "我们本来就是说所有的人都能参与"): members on any channel are worked on; a card is pushed on an
// IM, held on a web chat, and on the test environment held for an IM contact production does not hand it (held_no_test)
const channelWorld = () => {
  const people = voice.slice(0, 3).map((x, i) => ({ ...x, web: ['web-f0123456789abcd', 'web-s0123456789ab', 'web-l0123456789abcd'][i] }));
  const w = world(people, { judge: circleJudge });
  // linzhou on Feishu (a test contact), gao-yu on the web chat, dana on iMessage (not handed to staging)
  const how = { 'web-f0123456789abcd': { ch: 'feishu', push: true, why: 'push' }, 'web-s0123456789ab': { ch: 'web', push: false, why: 'web' }, 'web-l0123456789abcd': { ch: 'imessage', push: false, why: 'no_test' } };
  w.deps.reach = async (c) => how[c];
  const plain = w.deps.deliver;
  w.deps.deliver = async (c, text, pend) => { const r = await plain(c, text, pend); return pend.hold ? r : how[c].ch; };
  return w;
};

test('contact kinds: IM entries, phone numbers, web sessions, email and agent tools', () => {
  assert.equal(contactKind('web-f0123456789abcd'), 'im');
  assert.equal(contactKind('web-l0123456789abcd'), 'im');
  assert.equal(contactKind('web-k0123456789abcd'), 'im');
  assert.equal(contactKind('web-d0123456789abcd'), 'im');
  assert.equal(contactKind('+8613800000000'), 'im');
  assert.equal(contactKind('web-s0123456789ab'), 'web');
  assert.equal(contactKind('web-b0123456789abcd'), 'web');
  assert.equal(contactKind('web-e01234'), 'email');
  assert.equal(contactKind('web-m01234'), 'agent');
  assert.equal(contactKind(null), 'none');
});

test('everyone takes part whatever their channel: pushed on an IM, held on the web, held_no_test where staging may not push', async () => {
  const w = channelWorld();
  const rep = await runMatch(w.env, NODE, w.deps, { now: Date.parse('2026-11-02T10:00:00Z') });
  assert.deepEqual(rep.changed.sort(), ['dana-whitfield', 'gao-yu', 'linzhou']);
  assert.deepEqual(rep.channels.members, { im: 2, web: 1 });
  assert.deepEqual(rep.channels.worked, { im: 2, web: 1 });
  const by = Object.fromEntries(w.delivered.filter((d) => d.pend.kind === 'match').map((d) => [d.pend.for, d.pend.hold]));
  assert.deepEqual(by, { linzhou: false, 'gao-yu': true, 'dana-whitfield': true });
  const st = Object.assign({}, ...rep.proposals.map((p) => p.status));
  assert.equal(st.linzhou, 'feishu');
  assert.equal(st['gao-yu'], 'held');
  assert.equal(st['dana-whitfield'], 'held_no_test');
  assert.deepEqual(rep.delivery, { 'push:feishu': 1, held: 1, held_no_test: 1 });
  // the card pushed on Feishu is answered by number there as on the web: it is on that thread's pending list
  const T = thread(w, 'web-f0123456789abcd');
  assert.equal((await T.ctx.storage.get('match:pending')).length, 1);
});

test('a dry run shows how each card would go', async () => {
  const w = channelWorld();
  const rep = await runMatch(w.env, NODE, w.deps, { now: Date.parse('2026-11-02T10:00:00Z'), dry: true });
  assert.equal(w.delivered.length, 0);
  const via = Object.assign({}, ...rep.proposals.map((p) => p.via || {}));
  assert.deepEqual(via, { linzhou: 'push:feishu', 'gao-yu': 'held', 'dana-whitfield': 'held_no_test' });
  assert.deepEqual(rep.delivery, { 'push:feishu': 1, held: 1, held_no_test: 1 });
});

test('news on a card and the question to a thin member are pushed on an IM, held on the web', async () => {
  const w = channelWorld();
  await runMatch(w.env, NODE, w.deps, { now: Date.parse('2026-11-02T10:00:00Z') });
  const card = w.delivered.find((d) => d.pend.kind === 'match' && d.pend.for === 'gao-yu');
  // gao-yu (web) says yes: linzhou on Feishu gets the news pushed
  const T = thread(w, 'web-s0123456789ab');
  await matchAnswer(w.env, w.deps, T, me('gao-yu'), card.pend.match, 'yes', false, () => {});
  const news = w.delivered.filter((d) => d.pend.kind === 'news');
  assert.ok(news.length >= 1);
  for (const n of news) assert.equal(n.pend.hold, n.contact !== 'web-f0123456789abcd', n.contact);
});

test('cards as a harness (hx event, 11-03): one reader a call, passages loaded on request, sources checked, a wrong source written again', async () => {
  const w = world(voice, { judge: circleJudge });
  const seen = { loads: 0, retries: 0, decided: [] };
  const base = w.deps.llm;
  w.deps.cardsV2 = () => true;
  w.deps.evidence = async (h) => [{ text: `${h} 的项目 README：流式中文 ASR` }];
  w.deps.decide = async (state) => { seen.decided.push(state); return { answers: { fits: { noul: /PM/.test(state.sentence) ? 0.1 : 0.9 } } }; };
  w.deps.llm = async (messages, n) => {
    if (!messages[0].content.startsWith('You write one short suggestion card')) return base(messages, n);
    w.calls.push('write');
    const card = JSON.parse(messages[1].content), last = messages[messages.length - 1].content, other = card.others[0];
    // first: ask for a passage; then a sentence that takes the reader's fact for the other one; asked again, a right one
    if (messages.length === 2) { seen.loads++; return JSON.stringify({ load: [{ handle: other.handle, about: '他们在做什么' }] }); }
    if (/^PASSAGES/.test(last)) return JSON.stringify({ sentences: [{ about: other.handle, text: `${other.name} 是负责 SDK 的 PM。`, from: ['you'] }] });
    seen.retries++;
    assert.match(last, /takes facts from you|does not say/);
    // the English reader's card in English (a Chinese one would be dropped as the wrong language)
    if (card.write_in === 'English') return JSON.stringify({ sentences: [{ about: other.handle, text: `${other.name} works on streaming Chinese ASR.`, from: [other.handle] }, { about: 'together', text: 'You could talk about barge-in detection.', from: ['why'] }] });
    return JSON.stringify({ sentences: [{ about: other.handle, text: `${other.name} 在做流式中文 ASR。`, from: [other.handle] }, { about: 'together', text: '你们可以一起聊打断检测。', from: ['why'] }] });
  };
  const rep = await runMatch(w.env, NODE, w.deps, { now: Date.parse('2026-11-02T10:00:00Z') });
  assert.equal(rep.write.v2.cards, 3, JSON.stringify(rep.write));
  assert.equal(seen.loads, 3);
  assert.equal(seen.retries, 3);
  assert.ok(seen.decided.some((s) => s.their_passages.length), 'Jev reads what was loaded for that person');
  const lz = w.delivered.find((d) => d.pend.for === 'linzhou');
  assert.match(lz.text, /在做流式中文 ASR。你们可以一起聊打断检测。/);
  assert.doesNotMatch(lz.text, /PM/);
});

// ---------- round 6, the real end-to-end test on Feishu and WhatsApp (reports/sim30/round6-e2e.md, 11-03) ----------

test('round 6: one answer on a table is one short reply; a yes on a card both have opens the chat without quoting it', async () => {
  const w = world(voice, { judge: circleJudge });
  await runMatch(w.env, NODE, w.deps);
  const T = Object.fromEntries(VOICE.map((h) => [h, thread(w, `web-s${h}`)]));
  const idOf = async (h) => (await T[h].ctx.storage.get('match:pending'))[0].id;
  await matchAnswer(w.env, w.deps, T['gao-yu'], me('gao-yu'), await idOf('gao-yu'), 'yes', true, () => {});
  const id = await idOf('linzhou'), said = [];
  await matchAnswer(w.env, w.deps, T.linzhou, me('linzhou'), id, 'yes', true, (m) => said.push(m));
  assert.equal(said.length, 1, said.join('\n'));
  assert.match(said[0], /^好，记下了：和 gao-yu 接通了；Dana Whitfield 也说想认识时就接通。想跟谁说话，直接说「@handle ……」或叫 TA 的名字，你说的话 TA 本人就能收到；TA 回你的话会以 @handle 开头。想一次说给所有人，直接跟我说。$/);
  // the knock that opened it says which card it came from: the relay's line to 高屿 names it, never quotes it
  assert.equal(T.linzhou.knocks[0].opt.match, id);
  assert.equal(typeof T.linzhou.knocks[0].opt.sink, 'function');
  // in English, the same in one line
  assert.equal(matchAck([{ kind: 'sent', name: 'Charles Xie' }, { kind: 'later', name: 'Siwei Gu' }], ['田昊然', '韦舟'], 'group', false),
    'OK: sent to Charles Xie, Siwei Gu; I\'ll tell you when they accept; you\'re connected once 田昊然, 韦舟 say yes too.');
  assert.equal(matchAck([{ kind: 'connected', name: '林舟' }], [], 'pair', true, 'linzhou'), '好，记下了：和 林舟 接通了。想跟 TA 说话，直接说「@linzhou ……」，你说的话 TA 本人就能收到；TA 回你的话会以 @linzhou 开头。');
});

test('round 6: "跟大家说" reaches each person once, and one receipt names them by name', async () => {
  const w = world(voice, { judge: circleJudge });
  await runMatch(w.env, NODE, w.deps);
  const T = Object.fromEntries(VOICE.map((h) => [h, thread(w, `web-s${h}`)]));
  const id = (await T.linzhou.ctx.storage.get('match:pending'))[0].id;
  await matchAnswer(w.env, w.deps, T['gao-yu'], me('gao-yu'), id, 'yes', true, () => {});
  await matchAnswer(w.env, w.deps, T.linzhou, me('linzhou'), id, 'yes', true, () => {});
  // the circle lists 高屿 twice (a pair and the table, as weizhou was): one message, one name
  const p = w.deps.state.m.get(`p:${id}`);
  w.deps.state.m.set(`p:${id}`, { ...p, members: [...p.members, 'gao-yu'] });
  const said = [];
  await matchTellAll(w.env, w.deps, T.linzhou, me('linzhou'), '今晚六点二楼见', true, (m) => said.push(m));
  assert.deepEqual(T.linzhou.told.map((x) => x.to), ['gao-yu']);
  assert.deepEqual(said, ['已转达，gao-yu 下次来的时候会看到。']);
  assert.equal(tellReceipt([{ kind: 'held', name: '韦舟' }, { kind: 'held', name: '韦舟' }, { kind: 'sent', name: '田昊然' }], true), '已转给 田昊然；韦舟 下次来的时候会看到。');
  assert.equal(tellReceipt([{ kind: 'sent', name: 'Wei Zhou' }, { kind: 'sent', name: 'Wei Zhou' }], false), 'Sent to Wei Zhou.');
});

test('round 6: at most three cards go out with one message, the strongest and newest; the line under them names the rest; asked, all', async () => {
  const w = world(voice, { judge: circleJudge });
  const st = store(), now = Date.now(), list = [];
  for (let i = 0; i < 5; i++) {
    const o = `p${i}`, p = { id: `c${i}`, node: NODE, kind: 'pair', members: ['linzhou', o], names: { linzhou: '林舟', [o]: `人${i}` }, texts: {}, why: {}, status: {} };
    w.deps.state.m.set(`p:c${i}`, p);
    list.push({ id: `c${i}`, for: 'linzhou', text: matchCard(p, 'linzhou', `人${i} 做语音。`, true), at: now - (5 - i) * 6e4 });
  }
  // someone on the oldest already said yes: it is among the three
  w.deps.state.m.set('a:c0:p0:linzhou', 'yes');
  await st.put('match:pending', list);
  const held = list.map((x) => ({ match: x.id })), out = [];
  const r = await matchInbox(w.env, w.deps, st, held, true, (m) => out.push(m));
  assert.equal(INBOX_CAP, 3);
  assert.deepEqual([...r.shown].sort(), ['c0', 'c3', 'c4']);
  assert.equal(out.length, 4);
  assert.match(out[3], /^有 5 条推荐在等你回，上面没再列的：人1；人2。可以一句话回几条，说清是哪位、想不想认识就行。想全部看一遍，随时问我。$/);
  // the card someone said yes to goes last: a bare number answers it
  assert.equal((await st.get('conn:last')).match, 'c0');
  const all = [];
  assert.equal((await matchInbox(w.env, w.deps, st, [], true, (m) => all.push(m), { all: true })).shown.size, 5);
});

test('round 6: a table of five is not "你们三位"; a card kept from three is framed again when shown; no TA in English', async () => {
  const p3 = { id: 't', kind: 'circle', members: ['a', 'b', 'c'], names: { a: 'A', b: 'B', c: 'C' } };
  assert.match(matchCard(p3, 'a', '一起聊记忆。', true), /^你们三位可以一起聊：/);
  const p5 = { ...p3, members: ['a', 'b', 'c', 'd', 'e'], names: { ...p3.names, d: 'D', e: 'E' } };
  assert.match(matchCard(p5, 'a', '一起聊记忆。', true), /^可以凑一桌聊：/);
  assert.match(matchCard(p5, 'a', 'memory.', false), /^A small table to join: /);
  const S = { get: async () => null };
  const kept = matchCard(p3, 'a', '一起聊记忆。', true);
  const shown = await decorate(S, p5, 'a', kept, true, []);
  assert.match(shown, /^可以凑一桌聊：/);
  assert.match(shown, /又加入了：D（@d）、E（@e）/);
  assert.ok(taEn('which aligns exactly with what TA focuses on', false));
  assert.ok(!taEn('TA 在做记忆层', true));
  assert.ok(!taEn('a TAM of 3B', false));
  // a card put into English is asked again when it says TA
  const p = { id: 'x', kind: 'pair', members: ['a', 'b'], names: { a: 'A', b: '韦舟' } };
  const x = { id: 'x', for: 'a', text: matchCard(p, 'a', '韦舟 做企业记忆层，正好是 TA 关注的。', true) };
  const seen = [];
  const deps = { fast: async (m) => { seen.push(m[0].content); return seen.length === 1 ? '韦舟 builds an enterprise memory layer, which is what TA focuses on.' : '韦舟 builds an enterprise memory layer, which is what they focus on.'; } };
  const en = await cardIn(deps, p, x, false);
  assert.equal(seen.length, 2);
  assert.match(seen[0], /never TA/);
  assert.match(en, /what they focus on/);
  assert.doesNotMatch(en, /\bTA\b/);
});

test('round 6: a card is written without anyone\'s settings, and none in what comes back', async () => {
  const people = voice.map((x) => x.h === 'gao-yu' ? { ...x, blurb: '招实时语音工程师，也想认识做打断 barge-in 的。只用邮件联系' } : x);
  const seen = [];
  const w = world(people, { judge: circleJudge, write: (p, c) => `和${c.others.map((y) => y.name).join('、')}：${c.why_it_fits_the_reader}。只用邮件联系` });
  const llm = w.deps.llm;
  w.deps.llm = async (m, n) => { if (!m[0].content.startsWith('You judge')) seen.push(m[1].content); return llm(m, n); };
  // the relay hands settingsOut; a stand-in that drops the clause naming it
  w.deps.clean = (t) => String(t).split(/(?<=[。，])/).filter((x) => !/只用邮件/.test(x)).join('').replace(/[，。]$/, (m) => m === '，' ? '' : m);
  await runMatch(w.env, NODE, w.deps);
  assert.ok(seen.length > 0);
  for (const u of seen) assert.doesNotMatch(u, /只用邮件/);
  const texts = Object.values(Object.fromEntries([...w.deps.state.m].filter(([k]) => k.startsWith('p:')))).flatMap((p) => Object.values(p.texts || {}));
  assert.ok(texts.length > 0);
  for (const t of texts) assert.doesNotMatch(t, /只用邮件/);
});

// a yes on a card with someone preset (11-05, 11:37: "想认识" on a card with @ailingteng got where to find her): a request is
// held for them with the card's words, and the reply says it was passed on and waits for their yes, with their talk
test('a yes on a card with someone preset holds a request for them and says it waits for their yes', async () => {
  const now = Date.now(), w = world(robots(['visitor', 'ailingteng']), { judge: allFit });
  // shown to her (so with no one preset this would wait for her own answer, not knock)
  seedOpen(w, now, [{ id: 'pre1', kind: 'pair', members: ['visitor', 'ailingteng'], names: { visitor: 'visitor', ailingteng: 'Ailing Teng' }, texts: { ailingteng: '你们都在做 agent 评测。' }, status: { ailingteng: 'sent' } }]);
  w.deps.preset = async (h) => h === 'ailingteng';
  const knocks = [], said = [];
  const T = { ctx: { storage: store() }, connKnockSend: async (me, to, note, zh, say, asked, opt = {}) => { knocks.push({ to, note, opt }); opt.sink({ kind: 'held', to, name: 'Ailing Teng', again: false, talk: ['11/5 13:45 主会场: Agents in production'], links: [] }); } };
  await matchAnswer(w.env, w.deps, T, me('visitor'), 'pre1', 'yes', true, (m) => said.push(m));
  assert.equal(knocks.length, 1);
  assert.equal(knocks[0].to, 'ailingteng');
  assert.match(knocks[0].note, /你们都在做 agent 评测。/);
  assert.equal(knocks[0].opt.match, 'pre1');
  const out = said.join('\n\n');
  assert.match(out, /^等 Ailing Teng 收到并同意后，你们就可以直接对话，TA 同意了我会告诉你。/);
  assert.doesNotMatch(out, /转给|转达|已送达|已发给|记下了/);
  assert.match(out, /Ailing Teng 的分享：\n11\/5 13:45 主会场/);
  assert.doesNotMatch(out, /没法|无法|联系不上|没加入/);
  // in English
  assert.match(matchAck([{ kind: 'held', name: 'Ailing Teng', talk: ['11/5 13:45 Main Stage: Agents'] }], [], 'pair', false, 'ailingteng'), /^Once Ailing Teng receives it and agrees, you can talk directly; I'll tell you when they do\.\n\nAiling Teng's talk:\n11\/5 13:45 Main Stage/);
});

// 11-05, the user on one-sided yeses: "有人对你说了「同意」，这张卡要插队": the other one's card still waiting behind the
// ones shown goes out now, carrying the yes, instead of a news line for a card they have not seen
test('a yes sends the other one\'s waiting card at once, out of the wait list', async () => {
  const { stateOf } = await import('../../relink-relay/live/match.js');
  const w = channelWorld();
  // every card waits behind the ones shown (SHOW 0), so none has been seen yet
  w.env.MATCH_SHOW = '0';
  const rep = await runMatch(w.env, NODE, w.deps, { now: Date.parse('2026-11-02T10:00:00Z') });
  const S = stateOf(w.env, w.deps);
  const id = rep.proposals.find((x) => x.members.includes('gao-yu') && x.members.includes('linzhou')).id;
  assert.equal((await S.get(`p:${id}`)).status.linzhou, 'wait');
  w.delivered.length = 0;
  const T = thread(w, 'web-s0123456789ab');
  await matchAnswer(w.env, w.deps, T, me('gao-yu'), id, 'yes', false, () => {});
  // linzhou (Feishu) gets the card itself, carrying the yes, not a news line for a card never seen
  assert.ok(w.delivered.some((d) => d.pend.kind === 'match' && d.pend.for === 'linzhou'), JSON.stringify(w.delivered.map((d) => d.pend)));
  assert.ok(!w.delivered.some((d) => d.pend.kind === 'news' && d.pend.for === 'linzhou'));
  assert.deepEqual((await S.get(`wait:${NODE}`) || []).filter((x) => x.id === id && x.h === 'linzhou'), []);
  assert.notEqual((await S.get(`p:${id}`)).status.linzhou, 'wait');
});

// 11-30, the user's rule through testing: people already in someone's Mutual (network/mutual-state.js)
const mutualDeps = (states) => async (h, o = {}) => new Map(Object.entries(states[h] || {}).filter(([, s]) => o.own || s !== 'viewed'));
test('Mutual: a pair connected, waiting either way or with a no is never suggested again; others still are', async () => {
  for (const state of ['connected', 'waiting', 'asked', 'declined']) {
    const w = wide(world(robots(['ann', 'bob']), { judge: allFit }));
    w.deps.mutualOf = mutualDeps({ ann: { bob: state } });
    const rep = await runMatch(w.env, NODE, w.deps, { now: Date.now() });
    assert.equal(together(rep, 'ann', 'bob').length, 0, `${state}: ${JSON.stringify(rep.proposals)}`);
    assert.deepEqual(rep.mutual.dropped.map((d) => [d.members.slice().sort(), d.state]), [[['ann', 'bob'], state]]);
    assert.equal(w.delivered.length, 0);
  }
  // seen only from the other side: the same
  const w = wide(world(robots(['ann', 'bob']), { judge: allFit }));
  w.deps.mutualOf = mutualDeps({ bob: { ann: 'connected' } });
  assert.equal(together(await runMatch(w.env, NODE, w.deps, { now: Date.now() }), 'ann', 'bob').length, 0);
  // nothing between them: proposed as before
  const w2 = wide(world(robots(['ann', 'bob']), { judge: allFit }));
  w2.deps.mutualOf = mutualDeps({});
  assert.equal(together(await runMatch(w2.env, NODE, w2.deps, { now: Date.now() }), 'ann', 'bob').length, 1);
});

test('Mutual: someone the receiver opened and did nothing with is not pushed to them as a pair; the other side is not touched by it', async () => {
  const w = wide(world(robots(['ann', 'bob']), { judge: allFit }));
  // ann opened bob (ann's own log, read only for ann's own card)
  w.deps.mutualOf = mutualDeps({ ann: { bob: 'viewed' } });
  const rep = await runMatch(w.env, NODE, w.deps, { now: Date.now() });
  assert.equal(together(rep, 'ann', 'bob').length, 1, 'viewed is not a pair state: the proposal stands');
  assert.ok(!w.delivered.some((d) => d.pend.for === 'ann'), 'not sent to ann, who opened bob');
  assert.ok(w.delivered.some((d) => d.pend.for === 'bob'), 'bob\'s card is not shaped by what ann opened');
});

test('Mutual: a no keeps them off the same table; a connected pair may sit at a new table with other people', async () => {
  const w = wide(world(robots(['ann', 'bob', 'cy', 'dee']), { judge: allFit }));
  w.deps.mutualOf = mutualDeps({ ann: { bob: 'declined' }, cy: { dee: 'connected' } });
  const rep = await runMatch(w.env, NODE, w.deps, { now: Date.now() });
  assert.ok(!rep.proposals.some((p) => p.kind !== 'pair' && p.members.includes('ann') && p.members.includes('bob')), JSON.stringify(rep.proposals));
  assert.ok(!rep.proposals.some((p) => p.kind === 'pair' && p.members.includes('cy') && p.members.includes('dee')), JSON.stringify(rep.proposals));
});

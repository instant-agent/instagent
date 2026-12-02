import './log-test-context.mjs';
import { discoveryFixture } from './support/discovery.mjs';
import { findHidden, whoParen } from '../../relink-relay/live/network/discovery.js';
import { NODE_PLUGINS } from '../../relink-relay/live/node-config.js';
import { materialEvidence, retrieveMaterial, settingsOut } from '../../relink-relay/live/context/retrieval.js';
import test from 'node:test';
import { live } from './support/live-modules.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// relay code cut from index.js runs without its imports: the quiet check it calls (instant/flags.js)
import { isQuiet as __isQuiet } from '../../relink-relay/live/instant/flags.js';
globalThis.isQuiet = __isQuiet;

// what the 30-user test's first rounds found in the relay (reports/sim30/round1.md, 11-02), each read out of the bundle
// (relink-relay/live/index.js) and run with stand-ins for KV, the join worker and the models.
// event names come from node-config.js: the snippets below are evaluated on their own, so its data is written in
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8').replaceAll('NODE_PLUGINS', `(${JSON.stringify(NODE_PLUGINS)})`);
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} .. ${to}`); return src.slice(a, b); };
const __name = (f) => f;

// the setup's words and lines, its guide (renamed, so a test can put its own in place) and the hello check
const obPart = cut('var OB_NUDGE = ', 'async function wxkfJoinTurn(').replace('async function obGuide(', 'async function obGuideReal(').replace('__name(obGuide, "obGuide")', '');
const helloPart = cut('function isHello(text)', '__name(isHello, "isHello")');
const connPart = cut('var connDesc = ', '// "@ivan", "ivanburazin"');
const waitPart = cut("// One key per sender (connwait:", "// what the matching job (match.js)");
const whoPart = cut('async function connWho(', '__name(connWho, "connWho")');
const labelPart = cut('async function talkLabel(', 'function talkWhen(');
const ownerPart = cut('async function ownerOf(env, contact) {', '__name(ownerOf, "ownerOf")');
const method = (name, next) => cut(`  async ${name}(`, `  ${next}`).replace(new RegExp(`^  async ${name}\\(`), 'async function (');

const W = new Function('__name', 'llm', `${helloPart}\n${obPart}\nreturn { OB, OB_DONE, OB_JOIN, OB_GO, STATUS_Q, OB_STOP, OB_ASK, OB_WHAT, OB_POSTERS, OB_NUDGE, obStatus, netName, isHello, obGuideReal };`)(__name, null);

test('people search never offers a simulated bot or the operator, and says nothing it does not know', () => {
  for (const e of [{ handle: 'sima22', name: 'Yuki Tanaka (SIM)' }, { handle: 'simtess', name: 'Tess Mao (SIM)' }, { handle: 'simguan', name: '顾安(SIM)' }, { handle: 'simd02', name: 'Rachel Tan' }, { handle: 'simlinxia', name: '林夏 (SIM)' }, { handle: 'x', name: 'X', test: true }])
    assert.ok(findHidden(e, {}), e.handle);
  // the operator is a person in the network like anyone else (11-06)
  for (const e of [{ handle: 'yipeng', name: 'Yi Peng' }, { handle: 'simon', name: 'Simon Wu' }, { handle: 'gao-yu', name: '高屿' }, { handle: 'kenji-arai', name: 'Kenji Arai' }])
    assert.ok(!findHidden(e, {}), e.handle);
  // the operator's list can be changed without a deploy of code
  assert.ok(!findHidden({ handle: 'yipeng', name: 'Yi Peng' }, { FIND_HIDE: '' }));
  assert.ok(findHidden({ handle: 'staff1', name: 'S' }, { FIND_HIDE: 'staff1, staff2' }));
  assert.equal(whoParen(undefined, undefined), '');
  assert.equal(whoParen('', '?'), '');
  assert.equal(whoParen('Fish Audio', ''), '（Fish Audio）');
  assert.equal(whoParen('Tabbit', 'Shanghai'), '（Tabbit，Shanghai）');
  assert.doesNotMatch(src, /\|\| "\?"\}\\uFF0C\$\{e\.city \|\| "\?"\}/);
});

test('find leaves out the asker by handle, the hidden, and whoever is out of reach, before anything is ranked', async () => {
  const dir = ['me', 'gao-yu', 'sima22', 'yipeng', 'far'].map((handle) => ({ handle, name: handle }));
  const reach = {
    asker: { self: 'me', events: ['aie'] }, names: ['AIE'], pool: dir.filter((e) => e.handle !== 'far'),
    grants: Object.fromEntries(dir.map((e) => [e.handle, { level: 'summary', shared: ['aie'] }])),
  };
  const { search, retrieved } = discoveryFixture(dir);
  const result = await search({ query: 'voice', flags: { reach } });
  assert.deepEqual(result.shortlist.map((e) => e.handle), ['gao-yu', 'yipeng']);
  assert.deepEqual(retrieved.map(({ h, grant }) => [h, grant.level]), [['gao-yu', 'summary'], ['yipeng', 'summary']]);
});

test('the router counts people, not archives, and gives the number only when asked', () => {
  const r = cut('You route one iMessage thread in', 'Output ONLY');
  assert.doesNotMatch(r, /\(\$\{pool\.length\} people within reach\)/);
  assert.match(r, /pool\.filter\(\(a\) => a\.kind !== "archive"\)\.length\} people within reach; say that number only when asked how many/);
});

test('"that\'s all" in the ways people said it, alone or ending a sentence; not when it is part of something else', () => {
  for (const t of ['就这些了', '就这些', '好了', '完成', 'done', "that's all", "that's it", '差不多了', '好了先这样', '就这样', '就这样吧', '那就这样吧', 'OK 了', 'OK了', '暂时就这些', '资料就不发了，就这些', "that's it for now", "that's all for now", 'I think I sent everything, that\'s all for now', '好，就这些'])
    assert.ok(W.OB_DONE.test(t), t);
  for (const t of ['我们刚完成了 A 轮', '模型训练得差不多了', 'the project is done', '我已经把链接发好了', '好的', 'ok', '就这些人吗？'])
    assert.ok(!W.OB_DONE.test(t), t);
});

test('"开始吧" and its kin start; a bare 1, a start word or an emoji goes on with setup', () => {
  for (const t of ['开始', '开始吧', '那开始吧', '好，开始吧', '【开始】', 'start', "let's start", "ok let's do it", 'Join', '加入网络'])
    assert.ok(W.OB_JOIN.test(t), t);
  for (const t of ['开始做语音之前我在做推荐', 'start-up founder here', '开始了吗'])
    assert.ok(!W.OB_JOIN.test(t), t);
  for (const t of ['1', '1。', '开始吧', '👍', '👍🏻', '🙏 ']) assert.ok(W.OB_GO(t), t);
  for (const t of ['12', '1 个问题', 'ok', '好的']) assert.ok(!W.OB_GO(t), t);
});

test('status checks are status checks, never people searches', () => {
  for (const t of ['ready?', 'Ready yet?', '建好了吗', '好了没', '好了吗', 'is mine live?', 'Is my agent ready?', 'is it ready', '我的 agent 建好了吗', '我的bot好了吗', '准备好了吗', 'am I live?', '进度？'])
    assert.ok(W.STATUS_Q.test(t), t);
  for (const t of ['ready', '好了', '有做语音的吗', 'who is ready to ship voice agents?', '谁的产品已经上线了吗', 'is there anyone doing evals?'])
    assert.ok(!W.STATUS_Q.test(t), t);
  assert.match(W.obStatus(true, 'AIE Shanghai', 'qianwang'), /建好了：@qianwang/);
  assert.doesNotMatch(W.obStatus(true, 'AIE Shanghai', 'qianwang'), /确认/);
  assert.match(W.obStatus(false, 'AIE Shanghai', null, 'kenji-arai'), /being built.*kenji-arai|kenji-arai.*being built/);
});

test('the guide can say "that\'s all" in any words; a cut-off answer keeps it', async () => {
  const G = (raw) => new Function('__name', 'llm', `${obPart}\nreturn obGuideReal;`)(__name, async () => raw);
  const g = await G('{"ask":false,"about":false,"done":true,"reply":"","nudge":""}')({}, { net: 'AIE Shanghai', ch: 'web', zh: true, text: '资料就不发了' });
  assert.equal(g.done, true);
  const cutOff = await G('{"ask":false,"about":true,"done":true,"reply":"好')({}, { net: 'AIE Shanghai', ch: 'web', zh: true, text: 'x' });
  assert.equal(cutOff.done, true);
  assert.match(cut('async function obGuide(', '__name(obGuide'), /"done":true\|false/);
});

// onboard() and statusReply(), run on a stand-in contact thread
const onboardSrc = method('onboard', 'async readerOf(');
const statusSrc = method('statusReply', '// One way in for everyone');
function thread({ owned = null, reviewed = null, ob = null, guide = null, review = {}, draft = {}, log = [] } = {}) {
  const store = new Map([['route', { log: [] }], ...(ob ? [['ob', ob]] : [])]);
  const calls = [], guided = [], parts = [];
  const deps = {
    ownerOf: async () => owned,
    wxkfJoinCall: async (_env, path, body) => { calls.push({ path, body }); return path === 'im/review' ? review : path === 'im/text' ? { ok: true } : {}; },
    roleOnboard: async () => null,
    roleGuide: () => '',
    obGuide: async (_env, o) => { guided.push(o); if (!guide) throw new Error('the guide was not expected here'); return guide(o); },
    doStub: () => ({}), llm: async () => '', FINDER: 'find', NODE_DEFAULT: 'neurips-2026'
  };
  const mk = (code) => new Function('__name', 'deps', `const { ownerOf, wxkfJoinCall, roleOnboard, roleGuide, obGuide, doStub, llm, FINDER, NODE_DEFAULT } = deps;\n${helloPart}\n${obPart}\nreturn ${code};`)(__name, deps);
  const self = {
    ctx: { storage: { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); } } },
    env: { RL: { get: async (k) => (k.startsWith('review:') ? reviewed : null), put: async () => {}, delete: async () => {} }, JOIN: { fetch: async () => new Response(JSON.stringify(draft)) }, JOIN_CLAIM_KEY: 'k' },
    obChannel: async () => 'web', zhOf: (t) => /[㐀-鿿]/.test(t), out: (m) => m, send: async () => null, welcomeFor: () => ''
  };
  self.onboard = mk(onboardSrc);
  self.statusReply = mk(statusSrc);
  const say = async (t) => { parts.length = 0; const r = await self.onboard('web-s0001', t, [], async (p) => { parts.push(p); }); return { r, text: parts.join('\n\n') }; };
  return { say, calls, guided, store, log };
}
const started = (o = {}) => ({ at: Date.now(), asked: true, n: 2, mat: 1, said: 1, zh: true, started: Date.now() - 6e4, ...o });

test('开始吧 before the start starts it (V6 said it twice and was told 回 1)', async () => {
  const t = thread();
  const { r, text } = await t.say('开始吧');
  assert.equal(r.layer, 'onboard-start');
  // the first ask is a short self-introduction (11-03), not the name and not a set phrase
  assert.match(text, /介绍一下你自己/);
  assert.doesNotMatch(text, /回 1/);
});

test('a 1 or an emoji while setting up goes on, without the guide and without "我没看懂这个 1"', async () => {
  const a = thread({ ob: started() });
  const r1 = await a.say('1');
  assert.equal(r1.r.layer, 'onboard-continue');
  assert.equal(r1.text, W.OB.more(true));
  assert.equal(a.guided.length, 0);
  // X3's 👍 with nothing being read: no "趁我在读"
  const b = thread({ ob: started({ said: 0, mat: 1 }), draft: { items_done: 1, items_pending: 0 } });
  const r2 = await b.say('👍');
  assert.equal(r2.r.layer, 'onboard-continue');
  assert.doesNotMatch(r2.text, /趁我在读|While I read/);
  const c = thread({ ob: started({ said: 0, mat: 1 }), draft: { items_done: 0, items_pending: 1 } });
  assert.match((await c.say('1')).text, /趁我在读/);
});

test('"趁我在读" in the guide\'s fallback only while something is being read', async () => {
  const t = thread({ ob: started({ said: 0 }), guide: () => ({ ask: false, about: false, done: false, reply: '', nudge: '' }), draft: { items_done: 2, items_pending: 0 } });
  assert.doesNotMatch((await t.say('嗯嗯 好')).text, /趁我在读/);
});

test('a link inside a sentence reaches the guide where it was said', async () => {
  const t = thread({ ob: started({ zh: false }), guide: () => ({ ask: false, about: true, done: false, reply: 'ok', nudge: '' }) });
  await t.say('I build a podcast transcription tool on my own, mostly on https://github.com/pipecat-ai/pipecat');
  assert.match(t.guided[0].text, /mostly on https:\/\/github\.com\/pipecat-ai\/pipecat$/);
  assert.deepEqual(t.guided[0].took.links, ['https://github.com/pipecat-ai/pipecat']);
});

test('"that\'s all" ending a sentence, or in words only the guide knows, gets the review link', async () => {
  const review = { items_done: 2, items_pending: 0, noticed: 0, url: 'https://aie.and.bot/review#x' };
  const a = thread({ ob: started(), review });
  const r1 = await a.say('资料就不发了，就这些');
  assert.equal(r1.r.layer, 'onboard-review');
  assert.match(r1.text, /review#x/);
  const b = thread({ ob: started({ zh: false }), review, guide: () => ({ ask: false, about: false, done: true, reply: '', nudge: '' }) });
  const r2 = await b.say('I think that covers everything I have');
  assert.equal(r2.r.layer, 'onboard-review');
  assert.match(r2.text, /review#x/);
});

test('E2: "完成" with one link not tied to them and a goal said in words sends those words in, once', async () => {
  const review = { items_done: 0, items_pending: 0, noticed: 0, url: 'https://aie.and.bot/review#e2', items_missed: [{ name: 'https://owasp.org/x', why: 'not_yours' }] };
  const t = thread({ ob: started({ words: ['我是做安全的，想找愿意让我们免费做红队测试的 agent 团队'] }), review });
  const r1 = await t.say('完成');
  assert.equal(r1.r.layer, 'onboard-review-words');
  assert.match(r1.text, /owasp/);
  assert.match(r1.text, /读好了把确认链接发给你/);
  assert.deepEqual(t.calls.filter((c) => c.path === 'im/text').map((c) => c.body.text), ['我是做安全的，想找愿意让我们免费做红队测试的 agent 团队']);
  const r2 = await t.say('完成');
  assert.notEqual(r2.r.layer, 'onboard-review-words');
  assert.equal(t.calls.filter((c) => c.path === 'im/text').length, 1);
});

test('E2 with goals taken from the chat: the review link itself, nothing sent again', async () => {
  const review = { items_done: 0, items_pending: 0, aims: 2, noticed: 0, url: 'https://aie.and.bot/review#e2b', items_missed: [{ name: 'https://owasp.org/x', why: 'not_yours' }] };
  const t = thread({ ob: started({ words: ['我是做安全的'] }), review });
  const r = await t.say('完成');
  assert.equal(r.r.layer, 'onboard-review');
  assert.match(r.text, /review#e2b/);
  assert.equal(t.calls.filter((c) => c.path === 'im/text').length, 0);
});

test('what they say about themselves is kept for that, and words beside a link too', async () => {
  const t = thread({ ob: started({ said: 0, words: undefined }), guide: () => ({ ask: false, about: true, done: false, reply: 'ok', nudge: '' }) });
  await t.say('我是做安全的，想找愿意让我们免费做红队测试的 agent 团队');
  await t.say('https://owasp.org/www-project-top-10 我主要研究里面的 prompt injection');
  assert.deepEqual(t.store.get('ob').words, ['我是做安全的，想找愿意让我们免费做红队测试的 agent 团队', '我主要研究里面的 prompt injection']);
});

test('建好了吗: built says so; confirmed says it is building; in setup it is the review; before the start, not yet', async () => {
  const built = thread({ owned: 'qianwang' });
  const b = await built.say('我的 agent 建好了吗');
  assert.equal(b.r.layer, 'status-built');
  assert.match(b.text, /@qianwang/);
  assert.doesNotMatch(b.text, /确认/);
  const en = await thread({ owned: 'kenji-arai' }).say('ready?');
  assert.match(en.text, /built and live: @kenji-arai/);
  const conf = await thread({ reviewed: JSON.stringify({ handle: 'gao-yu', at: 1 }) }).say('好了没');
  assert.equal(conf.r.layer, 'status-building');
  assert.match(conf.text, /正在建.*gao-yu/);
  // anything else from a built person is not setup's
  assert.equal((await built.say('有做语音的吗')).r, null);
  const setup = thread({ ob: started(), review: { items_done: 1, items_pending: 0, noticed: 0, url: 'https://aie.and.bot/review#s' } });
  assert.match((await setup.say('好了没')).text, /review#s/);
  const before = await thread({ ob: { at: Date.now(), asked: false, n: 0, mat: 0, zh: true, started: false } }).say('建好了吗');
  assert.equal(before.r.layer, 'onboard-status-before');
  assert.match(before.text, /还没开始建/);
});

test('four knocks at once all wait; a list written before this is kept', async () => {
  const kv = new Map();
  const RL = { get: async (k, t) => { const v = kv.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { await new Promise((r) => setTimeout(r, Math.random() * 5)); kv.set(k, v); }, delete: async (k) => { kv.delete(k); }, list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) };
  const K = new Function('__name', `${waitPart}\nreturn { connWait, connWaiting, connWaitClear };`)(__name);
  const env = { RL };
  await Promise.all(['v4en', 'x3', 'v6', 'c:web-s1'].map((from) => K.connWait(env, 'gao-yu', from)));
  assert.deepEqual((await K.connWaiting(env, 'gao-yu')).sort(), ['c:web-s1', 'v4en', 'v6', 'x3']);
  await K.connWaitClear(env, 'gao-yu', await K.connWaiting(env, 'gao-yu'));
  assert.deepEqual(await K.connWaiting(env, 'gao-yu'), []);
  kv.set('connwait:linzhou', JSON.stringify(['old1']));
  assert.deepEqual(await K.connWaiting(env, 'linzhou'), ['old1']);
  await K.connWait(env, 'linzhou', 'new1');
  assert.deepEqual((await K.connWaiting(env, 'linzhou')).sort(), ['new1', 'old1']);
});

test('several knocks are listed, numbered, each answerable by its number', () => {
  const C = new Function(`${connPart}\nreturn { connList, CONN_PICK, connDesc };`)();
  const items = [{ who: { name: 'Dana', handle: 'v4en' }, note: 'compare notes on barge-in' }, { who: { name: '小蔡', handle: 'x3' }, note: '想找实习' }, { who: { name: '钱望', handle: 'qianwang' }, note: '' }, { who: null, note: 'hi' }];
  const zh = C.connList(items, true);
  for (const n of [1, 2, 3, 4]) assert.match(zh, new RegExp(`^${n}\\. `, 'm'));
  assert.match(zh, /有 4 位想认识你/);
  assert.match(zh, /小蔡（@x3）\n「想找实习」/);
  assert.doesNotMatch(zh, /回「|数字换成/);
  assert.match(C.connList(items, false), /^4\. An attendee/m);
  for (const t of ['接收 2', '不了 3', '以后 1', '联系方式 4', 'accept 2', 'decline 10']) assert.ok(C.CONN_PICK.test(t), t);
  for (const t of ['接收 @gao-yu', '接收 9d5b', '2', '接收']) assert.ok(!C.CONN_PICK.test(t), t);
});

test('a knock from a web user who built a bot carries their name (f3f2537), a revoked session stays an attendee', async () => {
  const dir = [{ handle: 'qianwang', name: '钱望', affiliation: 'Voice Fund（早期）' }];
  const mk = (who) => {
    const registry = () => ({ call: async (m) => (m === 'ownerByContact' ? { ok: true, ...who } : { ok: true, retired: false }) });
    const legacyOwner = async (_env, c) => (c === 'web-sd1d8661275e4' ? 'qianwang' : null);
    const connThread = () => ({ connOwnName: async () => who.own || '' });
    return new Function('__name', 'registry', 'legacyOwner', 'connThread', `${ownerPart}\n${labelPart}\n${whoPart}\n${connPart}\nreturn { connWho, connDesc };`)(__name, registry, legacyOwner, connThread);
  };
  const env = { IDENTITY: {}, RL: { get: async (k) => (k === 'dir' ? dir : null) } };
  const ok = mk({ known: true, valid: true, handle: null });
  const w = await ok.connWho(env, 'web-sd1d8661275e4');
  assert.equal(w.handle, 'qianwang');
  assert.equal(ok.connDesc(w, true), '钱望（@qianwang · Voice Fund）');
  const gone = mk({ known: true, valid: false, handle: null });
  const g = await gone.connWho(env, 'web-sd1d8661275e4');
  assert.equal(g.handle, null);
  // shown as what they said they are, never the code label (round 6, 11-03: "参会者 3287（还没建自己的 bot）")
  assert.equal(gone.connDesc(g, true), '一位参会者（还没有自己的 bot）');
  assert.match(g.name, /^参会者 [0-9a-f]{4}$/);
  const named = mk({ known: true, valid: false, handle: null, own: '周凡' });
  const n = await named.connWho(env, 'web-sd1d8661275e4');
  assert.equal(named.connDesc(n, true), '周凡（还没有自己的 bot）');
  assert.equal(named.connDesc(n, false), '周凡 (no bot of their own yet)');
});

test('"就酱" or "bye now" after saying who they are, never having said 1: their words go in and the review link comes at once (100-arrival run)', async () => {
  for (const [end, zh] of [['就酱', true], ['bye now', false], ['cheers, done here', false]]) {
    const t = thread({ ob: { at: Date.now(), n: 0, zh, pre: [zh ? '做 RAG 的工程师，想认识做检索评测的人' : 'I run a small voice startup and want to meet investors'] },
      review: { url: 'https://aie.and.bot/review?env=test#abc.def', items_done: 0, aims: 1, items_pending: 0, noticed: 0 } });
    const { text } = await t.say(end);
    assert.ok(t.calls.some((c) => c.path === 'im/say'), end);
    assert.ok(t.calls.some((c) => c.path === 'im/review'), end);
    assert.match(text, /review\?env=test#abc\.def/, end);
    assert.doesNotMatch(text, /先让它了解你|First let it get to know you/, end);
  }
});

test('finished in words the pattern does not know, before ever starting: the guide\'s done gives the review link', async () => {
  const t = thread({ ob: { at: Date.now(), n: 0, zh: true, pre: ['做 TTS 的，主要是情感和多说话人'] },
    guide: () => ({ ask: false, about: false, done: true, reply: '嗯，好的', nudge: '' }),
    review: { url: 'https://aie.and.bot/review?env=test#abc.def', items_done: 0, aims: 1, items_pending: 0, noticed: 0 } });
  const { text } = await t.say('那今天先到这里吧');
  assert.match(text, /review\?env=test#abc\.def/);
  assert.ok(t.calls.some((c) => c.path === 'im/say'));
});

// the matching job's question to a thin member (match.js 10.): held in the inbox, never what 1-3 answers; the next
// message that says something goes to the setup chat's reading (join im/say) with the question as what was asked
test('a question to a thin member is held, shown with their next message, and what they say next is read as its answer', async () => {
  const deliverSrc = method('connSend', "// The answer to the matching job's question");
  const askSrc = method('askTurn', '// A message on a contact');
  const store = new Map(), calls = [], answered = [], kv = new Map([['imdraft:web-s0001', 'd1']]);
  const deps = {
    matchHeld: async () => { throw new Error('a question is not a card'); },
    wxkfJoinCall: async (_env, path, body) => { calls.push({ path, body }); return { changed: [{ id: 'a2' }] }; },
    matchAsked: async (_env, node, h, _deps, info) => { answered.push({ node, h, ...info }); },
    matchDeps: () => ({}),
  };
  const mk = (code) => new Function('__name', 'deps', `const { matchHeld, wxkfJoinCall, matchAsked, matchDeps } = deps;\n${helloPart}\n${obPart}\nreturn ${code};`)(__name, deps);
  const self = {
    ctx: { storage: { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { for (const x of [].concat(k)) store.delete(x); } } },
    env: { RL: { get: async (k) => kv.get(k) ?? null }, JOIN: {}, JOIN_CLAIM_KEY: 'k' },
  };
  self.connDeliver = mk(deliverSrc);
  self.askTurn = mk(askSrc);
  const q = '你想找语音哪个方向的实习，想进什么样的团队？';
  assert.equal(await self.connDeliver('web-s0001', q, { kind: 'ask', for: 'ayou', node: 'aie-shanghai-2026', hold: true }), 'held');
  assert.deepEqual(store.get('conn:inbox').map((x) => x.ask), [{ for: 'ayou', node: 'aie-shanghai-2026' }]);
  assert.equal(store.get('conn:last'), undefined);
  // connTurn shows it with their next message and keeps it as the open question (that message is not the answer)
  assert.match(cut('  async connTurn(', '  // held lines go out ahead'), /const askm = inbox\.filter\(\(x\) => x\.ask\)\.pop\(\);\s*if \(askm\) \{ await st\.put\("match:ask", \{ \.\.\.askm\.ask, q: askm\.text, at: Date\.now\(\) \}\); this\._askShown = true; \}/);
  assert.match(cut('  async inbound(', '// a confirmation code from lab.and.bot/join'), /this\._askShown = false;[\s\S]*if \(cr\) return cr;\s*await this\.askTurn\(contact, text\)/);
  store.set('match:ask', { for: 'ayou', node: 'aie-shanghai-2026', q, at: Date.now() });
  self._askShown = true;
  await self.askTurn('web-s0001', '想认识做流式 ASR 的团队');
  assert.equal(calls.length, 0);
  self._askShown = false;
  // an "ok", a number or a hello is not an answer yet
  for (const t of ['好的', 'ok', '1', 'hi', '嗯嗯']) await self.askTurn('web-s0001', t);
  assert.equal(calls.length, 0);
  assert.ok(store.get('match:ask'));
  await self.askTurn('web-s0001', '想认识做流式 ASR 和打断检测的团队，找语音识别方向的实习');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls, [{ path: 'im/say', body: { contact: 'web-s0001', text: '想认识做流式 ASR 和打断检测的团队，找语音识别方向的实习', asked: q, node: 'aie-shanghai-2026' } }]);
  assert.deepEqual(answered, [{ node: 'aie-shanghai-2026', h: 'ayou', changed: 1 }]);
  assert.equal(store.get('match:ask'), undefined);
  // only once; and never for a contact join has no draft for (it would start a new one)
  await self.askTurn('web-s0001', '还想认识做 TTS 的人');
  store.set('match:ask', { for: 'x', node: 'aie-shanghai-2026', q, at: Date.now() });
  await self.askTurn('web-s0002', '想认识做流式 ASR 的团队');
  assert.equal(calls.length, 1);
});

// 100-arrival run, 11-02: about one build in ten ended "cards: error". The generic card's model wrote its JSON (four
// points), then "Wait — the output must have exactly 3 points. Corrected:" and a second JSON; reading from the first
// "{" to the last "}" threw "Unexpected non-whitespace character after JSON", and /admin/generic answered 500.
test('a model reply with a JSON, a second thought and a corrected JSON is read as the corrected one', async () => {
  const { lastJSON } = await import('../../relink-relay/live/match.js');
  const part = cut('function looseJSON(raw) {', '// "what do you look like');
  const L = new Function('__name', 'lastJSON', `${part}\nreturn { looseJSON, repairJSON };`)(__name, lastJSON);
  const first = '{"why":"把门诊问诊语音变成结构化病历，数据不出院","points":["主线：用医院本地数据","作品：门诊语音病历系统","观点：老年患者的方言语音","在找：医疗 AI agent 评测团队"],"person":"偏爱每天一次的匹配摘要"}';
  const fixed = '{"why":"把门诊问诊语音变成结构化病历，数据不出院","points":["主线：用医院本地数据","作品：门诊语音病历系统","观点：老年患者的方言语音"],"person":"偏爱每天一次的匹配摘要"}';
  assert.throws(() => JSON.parse(`${first}\n\nWait — the output must contain exactly 3 points. Corrected:\n\n${fixed}`.slice(0)));
  assert.deepEqual(L.looseJSON(`${first}\n\nWait — the output must contain exactly 3 points. Corrected:\n\n${fixed}`), JSON.parse(fixed));
  // what it read before still reads the same: one object, fenced, or with a bare quote inside a string
  assert.deepEqual(L.looseJSON('```json\n{"points":["a","b","c"]}\n```'), { points: ['a', 'b', 'c'] });
  assert.deepEqual(L.looseJSON('{"why":"works with "Peng" on agents","points":[]}'), { why: 'works with "Peng" on agents', points: [] });
  assert.deepEqual(L.looseJSON('{"a":1}\n\nNote: {not json}'), { a: 1 });
  // a corrected object cut off by the token limit leaves the first whole one
  assert.deepEqual(L.looseJSON('{"a":1}\n\nWait, corrected:\n{"a":2, "b":'), { a: 1 });
  assert.throws(() => L.looseJSON('no json here'));
});

test('a generic card whose reply has no readable points is asked once more, and the error says what came back', async () => {
  const { lastJSON } = await import('../../relink-relay/live/match.js');
  const { askJSON, shape } = await import('../../relink-relay/live/llm-json.js');
  // the entry's own bioJSON (cut from index.js, its helpers given as stand-ins) given to the real person cards module, as
  // the entry gives it (context/person-cards.js since 11-29)
  const part = cut('function looseJSON(raw) {', '// "what do you look like') + cut('function bioJSON(env, req, o = {}) {', '__name(bioJSON');
  const bioJSON = new Function('__name', 'lastJSON', 'askJSON', 'shape', 'withTimeout', 'textModel', 'wellFormed', 'handlesLoad', 'resolveText', `${part}\nreturn bioJSON;`)(__name, lastJSON, askJSON, shape, (p) => p, () => 'm', (x) => x, async () => ({}), (t) => t);
  const { createPersonCards } = await live('context/person-cards.js');
  const G = createPersonCards({ bioJSON, llmJSON: async () => { throw new Error('no llmJSON here'); }, netName: () => '', pickFigures: async () => [], makeCards: async () => [] }).makeGeneric;
  const kv = new Map([['pchar:p', JSON.stringify({ text: 'character' })]]);
  const sent = [];
  const env = (replies) => ({ RL: { get: async (k, t) => (t === 'json' ? JSON.parse(kv.get(k) || 'null') : kv.get(k)), put: async (k, v) => kv.set(k, v) },
    BIO_LLM: { chat: async (req) => { sent.push(req); return replies.shift(); } } });
  // cut off before the first object closed, then a good one
  const ok = await G(env([{ ok: true, text: '{"why":"x","points":["a","b' }, { ok: true, text: '{"why":"x","points":["a","b","c","d"]}' }]), 'p');
  assert.deepEqual(ok.points, ['a', 'b', 'c']);
  assert.deepEqual(JSON.parse(kv.get('pchar:p')).generic_zh, ['a', 'b', 'c']);
  // the shape went with the call, and the second try was told what was wrong with the first
  assert.equal(sent[0].response_format.json_schema.schema.required.join(), 'why,points,person,written');
  assert.match(sent[1].messages.at(-1).content, /could not be used: not JSON/);
  await assert.rejects(G(env([{ ok: true, text: '' }, { ok: false, status: 502, text: '' }]), 'p'), /no points \(generic: call: model 502/);
  await assert.rejects(G(env([{ ok: true, text: '' }, { ok: true, text: 'Sorry, I cannot' }]), 'p'), /no points \(.*Sorry, I cannot\)/);
});

// round 5 (11-02, staging): "有人想认识我吗", "did anyone ask to meet me?", "any intros waiting for me" went to people search,
// which cannot see requests and said so; "有合适的人了吗" / "看下消息" did the same with cards waiting
test('asking what waits for them is the inbox question; asking how it goes is too while something waits', () => {
  const C = new Function(`${connPart}\nreturn { CONN_INBOX_Q, CONN_NEWS_Q };`)();
  for (const t of ['有人找我吗', '有人想认识我吗', '有没有人想认识我', '谁想认识我？', 'did anyone ask to meet me?', 'anyone want to meet me', 'any intros waiting for me', 'any introductions?', 'has anybody asked to meet me', 'who wants to meet me', '刚开完一个会，回来看看有没有新消息', 'any updates?'])
    assert.ok(C.CONN_INBOX_Q.test(t), t);
  for (const t of ['有合适的人了吗？', '看下消息', '看看', '我回来了，看一下', '有没有推荐给我的人', '上次说的那些，有结果了吗', '现在什么情况', 'back from the keynote, anything for me?', 'hi again, did the network find anyone?', '帮我留意的人有了吗'])
    assert.ok(C.CONN_NEWS_Q.test(t), t);
  for (const t of ['谁在做语音 agent', '有人做具身数据吗', 'who works on evals?', '在吗，帮我看看今天有没有潜在客户', '想认识 @lukai 聊聊'])
    assert.ok(!C.CONN_INBOX_Q.test(t) && !C.CONN_NEWS_Q.test(t), t);
  // the news question counts only while a card, a knock or a waiting knock is there
  assert.match(cut('  async connTurn(', '  // held lines go out ahead'), /const inboxQ = s\.length \+ \(s\.match\(\/\[\\u3400-\\u9fff\]\/g\) \|\| \[\]\)\.length <= 80 && \(CONN_INBOX_Q\.test\(s\) \|\| CONN_NEWS_Q\.test\(s\) && \(\(got\.get\("match:pending"\) \|\| \[\]\)\.some\(/);
  // the cards go out through matchInbox once per message, every open one when asked; no second list in the inbox branch
  const turn = cut('  async connTurn(', '  // the card a person gets for a knock');
  // (on WeChat the held ones go through wxHeldOut, which sends them again as pictures; 11-05)
  assert.match(turn, /await matchInbox\(env, matchDeps\(env\), st, (?:await this\.wxHeldOut\(contact, h, zh, )?inbox\.filter\(\(x\) => x\.match\)\)?, zh, say, \{ all: inboxQ, keepLast:/);
  assert.doesNotMatch(turn, /matchShow|matchHint/);
  assert.match(turn, /const justMatch = mi\?\.first \|\| new Set\(\);/);
  // one line under cards a reply: the one under the cards shown gives way when the same message answers some (A076)
  assert.match(turn, /ownHint: true \}\)[\s\S]*if \(mi\?\.hint\) say\(mi\.hint\);/);
  assert.match(turn, /\{ if \(mi\?\.hint && out\.includes\(mi\.hint\)\) out\.splice\(out\.indexOf\(mi\.hint\), 1\); return done\("match-answer"\); \}/);
  // the language of their words, not of the names on the cards
  assert.match(turn, /const zh = await this\.talkZh\(contact\) \|\| zhSaid\(s\);/);
});

// staging 11-02: daijingran asked "我这边还有哪些推荐没回的？列一下"; his card showed, and the message went on to people
// search, which said it cannot see the suggestions he got. Asking which cards wait is the inbox question outright (and the
// inbox branch answers it alone); asking how it goes still counts only while something waits.
test('asking which suggestions are still unanswered is the inbox question, in either language; a people search is not', () => {
  const C = new Function(`${connPart}\nreturn { CONN_INBOX_Q, CONN_NEWS_Q };`)();
  for (const t of ['我这边还有哪些推荐没回的？列一下', '还有啥推荐我没回的？列出来我看下', '还有几条推荐没回', '哪些推荐我还没有回？', '列一下我的推荐', '把推荐列表发我', '没回的推荐有哪些', '我收到了哪些推荐', '还有谁在等我回', 'which suggestions haven\'t I answered yet?', 'intros I still need to reply to?', 'show me my pending suggestions', 'list my open intros', 'any unanswered matches?', "what's still waiting for me?", 'which cards did I not answer'])
    assert.ok(C.CONN_INBOX_Q.test(t), t);
  for (const t of ['推荐几个做 RAG 的人', '帮我推荐一下做语音的人', '看看推荐的那位在做什么', 'list suggestions for RAG talks', 'show me people working on evals', 'which talks should I not miss?', '有人做推荐系统吗'])
    assert.ok(!C.CONN_INBOX_Q.test(t), t);
  // and asked in a long English sentence it is still short enough (a Chinese character counts two)
  const q = 'which suggestions haven\'t I answered yet?';
  assert.ok(q.length > 40 && q.length + (q.match(/[\u3400-\u9fff]/g) || []).length <= 80);
  // the inbox branch answers it and returns: the message does not go on to a search
  assert.match(cut('  async connTurn(', '  let tm = s.match('), /if \(inboxQ\) \{[\s\S]*if \(!live\.length\) \{ if \(!out\.length\) say\([^)]*\)\); return done\("conn-inbox"\); \}/);
});

// staging 11-02: Elena Voss writes English on a page set to 简体 (every web message sends the page's setting as "lang"),
// and "any news for me?" got "蒋雨涵 已经说想认识你" and "有 2 条推荐…" under her English cards
test('a web contact is written to in the language of their own words, before the page\'s setting', async () => {
  const talkZh = new Function(`return ${method('talkZh', '// a reply during a talk')}`)();
  const T = (kv) => ({ ctx: { storage: { get: async (k) => kv[k] } } });
  assert.equal(await talkZh.call(T({ lang: 'zh-Hans', 'conn:zh': false }), 'web-se27736542edd'), false);
  assert.equal(await talkZh.call(T({ lang: 'en', 'conn:zh': true }), 'web-s9a906a875274'), true);
  // nothing said yet in words: the page's setting, then the number's region
  assert.equal(await talkZh.call(T({ lang: 'zh-Hans' }), 'web-s1'), true);
  assert.equal(await talkZh.call(T({}), 'web-s1'), false);
  // a number keeps its own setting (conn:zh is a web contact's)
  assert.equal(await talkZh.call(T({ lang: 'en', 'conn:zh': true }), '+8613800000000'), false);
  assert.equal(await talkZh.call(T({}), '+8613800000000'), true);
});

test('news on a card (someone on it said yes) is held for the next message and is not what a bare number answers', async () => {
  const deliverSrc = method('connSend', "// The answer to the matching job's question");
  const store = new Map();
  const deps = { matchHeld: async () => { throw new Error('news is not a new card'); } };
  const self = { ctx: { storage: { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); } } }, env: {} };
  self.connDeliver = new Function('__name', 'deps', `const { matchHeld } = deps;\nreturn ${deliverSrc};`)(__name, deps);
  assert.equal(await self.connDeliver('web-s0001', '@lukai', { kind: 'news', match: 'f3bc2eeb7f', for: 'fuxiaoman', hold: true }), 'held');
  assert.deepEqual(store.get('conn:inbox').map(({ at, ...x }) => x), [{ text: '@lukai', pair: null, match: 'f3bc2eeb7f', for: 'fuxiaoman', news: true }]);
  assert.equal(store.get('conn:last'), undefined);
});

// round 5: a people search for 陈嘉树 said "下面这些适合陈嘉树认识" to 陈嘉树
test('a people search speaks to the one who asked as you', async () => {
  const reach = { asker: { self: 'me', events: ['aie'] }, names: ['AIE'], pool: [], grants: {} };
  const { search, prompts } = discoveryFixture([{ handle: 'me', name: 'Asker' }]);
  await search({ query: 'voice', flags: { reach } });
  assert.match(prompts[0][0].content, /the person who asked: they are 你 \/ you, never their name/);
  assert.match(prompts[0][1].content, /The person asking.*Asker \(@me\)/);
  assert.match(cut('You route one iMessage thread in', 'Newest message'), /spell that organisation out, and say I \/ \\u6211 for them, never their name/);
});

// staging 11-02: 方知远 said "别主动给我推人，有合适的我自己来问" in the setup chat (his material), and people search told
// askers "方知远 asked not to be pushed introductions" and "希望自己主动来问，不要被推荐". A setting decides only whether and how
// someone is shown (quiet: never pushed, still found), and the words never reach a model writing for someone else.
test('what someone said of their own settings leaves every returned passage; they are still found', async () => {
  const out = settingsOut;
  assert.equal(out('在一家做企业agent平台的公司写后端，主要负责任务编排，工具调用的重试和幂等这块。想认识也在踩长任务状态持久化坑的人。别主动给我推人，有合适的我自己来问。'), '在一家做企业agent平台的公司写后端，主要负责任务编排，工具调用的重试和幂等这块。想认识也在踩长任务状态持久化坑的人。');
  assert.equal(out('做推理加速，不要主动推荐我，联系我请发邮件。'), '做推理加速');
  assert.equal(out('微信先不给，想认识做 KV cache 的人'), '想认识做 KV cache 的人');
  assert.equal(out('希望自己主动来问，不要被推荐'), '');
  assert.equal(out("Backend engineer on agent orchestration. Please don't recommend me proactively; I'll reach out myself if I see someone."), 'Backend engineer on agent orchestration.');
  assert.equal(out('Peers who solved long-running agent state persistence; wants no proactive pushes'), 'Peers who solved long-running agent state persistence');
  assert.equal(out('Contact me only by email. I build eval tools.'), 'I build eval tools.');
  // work that only shares the words stays
  for (const t of ['我们不用推荐算法，做推理框架，也做推理优化。', '我们不用主动学习去找难例，靠合成数据。', 'I recommend people try vLLM. We push the frontier of inference.', '我自己去找合作方，也在招人'])
    assert.equal(out(t), t);
  // quiet people are not hidden from search: only simulations, tests and the operator are
  assert.ok(!findHidden({ handle: 'fangjiyuan', name: '方知远', reach: 'quiet' }, {}));
  // both readers of a person's chunks take the settings out, and the search prompt says so for what a rule misses
  const text = 'I build eval tools. Contact me only by email.';
  const rows = [{ id: 1, source_id: 'S1', url: '', project: 'Tools', text, vec: '[1]', role: 'self' }];
  const storage = { sql: { exec: () => ({ toArray: () => rows }) } };
  const ai = { run: async () => ({ data: [[1]] }) };
  const evidence = await materialEvidence(storage, [1], 4, { level: 'all', self: true });
  const retrieved = await retrieveMaterial({ AI: ai }, storage, 'eval', 'Test', 8, '', { level: 'all', self: true });
  assert.equal(evidence[0].text, 'I build eval tools.');
  assert.equal(retrieved.hits[0].text, 'I build eval tools.');
  const { search, prompts } = discoveryFixture([]);
  await search({ query: 'eval' });
  assert.match(prompts[0][0].content, /is their own setting with the network, which already decided that they are in this roster: never repeat, mention or hint at it/);
});

test('the reranker only receives granted material, including when approved and pending rows share a source ID', async () => {
  const items = [
    { source_id: 'S1', url: 'first', kind: 'work' },
    { source_id: 'S1', url: 'pending', kind: 'work', check: true },
    { source_id: 'S2', url: 'second', kind: 'work' },
    { source_id: 'S3', url: 'private', kind: 'notes' },
  ];
  const rows = items.map((item, id) => ({ ...item, id, text: item.url, role: 'self', vec: '[1]' }));
  const storage = { get: async () => ({ items }), sql: { exec: () => ({ toArray: () => rows }) } };
  const ranked = [];
  const env = { AI: { run: async (_model, input) => {
    if (input.contexts) {
      ranked.push(...input.contexts.map(c => c.text));
      return { response: [{ id: 0, score: 0.1 }, { id: 1, score: 0.9 }] };
    }
    if (input.queries) return { data: input.queries.map(() => [1]) };
    return { response: { english_query: 'work', keywords: [] } };
  } } };
  const result = await retrieveMaterial(env, storage, 'work', 'Test', 8, '', { level: 'some', kinds: ['work'] });
  assert.deepEqual(ranked, ['first', 'second']);
  assert.deepEqual(result.hits.map(row => row.text), ['second', 'first']);
  assert.equal(result.debug.reranked, true);
});

test('the matching job knows the language each person is written to in (a knock note starts in the recipient\'s)', () => {
  assert.match(cut('function matchDeps(env, own = null) {', '__name(matchDeps, "matchDeps")'), /zhOf: \(h\) => connZh\(env, h\)/);
});

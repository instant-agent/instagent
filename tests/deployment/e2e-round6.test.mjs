import './log-test-context.mjs';
import test from 'node:test';
import { connOpenSay } from '../../relink-relay/live/network/connection.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// relay code cut from index.js runs without its imports: the quiet check it calls (instant/flags.js)
import { isQuiet as __isQuiet } from '../../relink-relay/live/instant/flags.js';
globalThis.isQuiet = __isQuiet;

// what the real end-to-end test on Feishu and WhatsApp found in the relay (reports/sim30/round6-e2e.md, 11-03), each read
// out of the bundle (relink-relay/live/index.js) and run with stand-ins
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} .. ${to}`); return src.slice(a, b); };
const __name = (f) => f;
const method = (name, next) => `(() => { const connHi = async () => ({});\nreturn ${cut(`  async ${name}(`, `  ${next}`).replace(new RegExp(`^  async ${name}\\(`), 'async function (')}; })()`;

// imParas and imLeft live in instant/text.js since 11-27
const { imParas, imLeft } = await import('../../relink-relay/live/instant/text.js');

test('an IM turn sends what the reply has that its parts did not carry: connTurn\'s lines once, an answer after the welcome', () => {
  // Feishu, a "1" on a table: connTurn sends its four lines as one part, and the reply is the same four lines
  const lines = ['已送达给 Charles Xie。TA 接收之后我会告诉你。', '已送达给 Siwei Gu。TA 接收之后我会告诉你。', '好，记下了。田昊然、韦舟 也说想认识时，你们就接通。', '接通之后，说"跟大家说：……"能一次发给这里所有接通的人。'];
  const one = lines.join('\n\n');
  assert.deepEqual(imLeft(imParas(one), imParas(one)), []);
  // the old count (one part, so the reply's paragraphs after the first) sent three of them again
  assert.equal(imParas(one).slice(1).length, 3);
  // WhatsApp, the first message: the welcome went out as parts, the answer and the setup line only in the reply
  const welcome = ['👋 Welcome to AI Engineer Shanghai! Ask me about the event or the people around you.', '📅 Programme: who speaks when', '📶 WiFi & venue'];
  const reply = "hey, I'm and.bot, the network itself. you're at AIE Shanghai.\n\nWant it to start meeting people for you? Tap Start, or reply 1.";
  assert.deepEqual(imLeft(imParas(reply), welcome), imParas(reply));
  // a streamed answer: each paragraph a part; only what the stream did not cover goes after it
  assert.deepEqual(imLeft(['first part here, long enough', 'second part here, long enough', 'the more hint at the end'], ['first part here, long enough', 'second part here, long enough']), ['the more hint at the end']);
  // a person's answer whose reply carries its "@handle" line: the part without it is the same paragraph
  assert.deepEqual(imLeft(['@gao-yu\n我在做实时语音的打断检测。'], ['我在做实时语音的打断检测。']), []);
  // a short paragraph is not taken as said because a long part happens to contain it
  assert.deepEqual(imLeft(['好。'], ['好的，我们开始。好。今天的安排如下']), ['好。']);
  assert.match(src, /const paras = imLeft\(imParas\(this\.out\(String\(r\?\.reply \|\| ""\)\)\), said\);/);
});

test('a contact on an IM channel in no event joins the channel\'s event, else the default event; one from before nodes keeps its own', async () => {
  // else the default event, never AIE Shanghai (11-30, the user on the Loop line: a "test:" reset greeted as AIE Shanghai)
  const ensureNode = new Function('__name', 'NODE_DEFAULT', 'IM_NODE', 'IM_APPS_AIE', `return ${method('ensureNode', 'async follow(')}`)(__name, 'neurips-2026', 'aie-shanghai-2026', ['feishu', 'wxkf', 'dingtalk']);
  const mk = (stored, cfg = {}) => {
    const m = new Map(Object.entries(stored)), joined = [];
    const storage = { get: async (keys) => Array.isArray(keys) ? new Map([...m].filter(([k]) => keys.includes(k))) : m.get(keys) };
    return { joined, ctx: { storage }, env: { RL: { get: async (k) => cfg[k] ?? null } }, joinNode: async (n, via) => { joined.push([n, via]); return { node: n }; } };
  };
  // WhatsApp typed to without an opt-in link (round 6: the router said "you're at NeurIPS 2026")
  const wa = mk({});
  await ensureNode.call(wa, 'whatsapp');
  assert.deepEqual(wa.joined, [['neurips-2026', 'whatsapp']]);
  // an app with its own setup (instagent's WeChat 客服 account) goes by it, not by the channel's (AIE Shanghai's)
  const kf = mk({}, { 'imcfg:wxkf': { node: 'aie-shanghai-2026' }, 'imcfg:wxkf:kfInstagent': { node: 'neurips-2026' } });
  await ensureNode.call(kf, 'wxkf', 'kfInstagent');
  assert.deepEqual(kf.joined, [['neurips-2026', 'wxkf']]);
  const kfAie = mk({}, { 'imcfg:wxkf': { node: 'aie-shanghai-2026' } });
  await ensureNode.call(kfAie, 'wxkf', 'kfAie');
  assert.deepEqual(kfAie.joined, [['aie-shanghai-2026', 'wxkf']]);
  // AIE Shanghai's own apps with no event set (DingTalk has no imcfg) stay in its event
  const dt = mk({});
  await ensureNode.call(dt, 'dingtalk');
  assert.deepEqual(dt.joined, [['aie-shanghai-2026', 'dingtalk']]);
  // a channel with its own event
  const fs = mk({}, { 'imcfg:feishu': { node: 'other-event' } });
  await ensureNode.call(fs, 'feishu');
  assert.deepEqual(fs.joined, [['other-event', 'feishu']]);
  // already in an event, or from before nodes: nothing changes
  const inOne = mk({ nodes: ['neurips-2026'] });
  await ensureNode.call(inOne, 'whatsapp');
  assert.deepEqual(inOne.joined, []);
  const legacy = mk({ since: 'legacy' });
  await ensureNode.call(legacy, 'imessage');
  assert.deepEqual(legacy.joined, []);
  const waiting = mk({ 'node:asked': 'neurips-2026' }, { 'imcfg:imessage': { node: 'other-event' } });
  await ensureNode.call(waiting, 'imessage');
  assert.deepEqual(waiting.joined, []);
  // imEnqueue calls it whenever the message did not name an event itself
  assert.match(src, /if \(!im\.node\) await thread\.ensureNode\(kind, im\.app \|\| ""\)/);
});

test('a yes on a card both have: the line to the other does not quote the card; the answer goes to the sink, not a line each', async () => {
  const connPart = cut('var connDesc = ', '// "@ivan", "ivanburazin"');
  const C = new Function('__name', `${connPart}\nreturn { connDesc, connName };`)(__name);
  const pushed = [], said = [], got = [];
  const run = async (r, opt, note = '网络推荐：这组人都在做 agent 记忆。（整张卡片）', me = { pk: 'tianhoran', handle: 'tianhoran', name: '田昊然', aff: '' }) => {
    pushed.length = 0; said.length = 0; got.length = 0;
    const pair = { connKnock: async () => r, connSet: async () => ({}) };
    const fn = new Function('connOpenSay', '__name', 'connPair', 'doStub', 'connMode', 'connZh', 'connDesc', 'connPush', 'connWait', `const presetOf = async () => null;\nreturn ${method('connKnockSend', 'async connAnswer(')}`)(
      connOpenSay, __name, (a, b) => [a, b].sort().join('|'), () => pair, async () => 'ask', async () => true, C.connDesc, async (env, to, line) => { pushed.push(line); return 'pushed'; }, async () => {});
    const self = { env: { CONTACT: {}, RL: { get: async (k) => k === 'dir' ? [{ handle: 'pengyi-fs', name: 'Yi Peng' }] : null, put: async () => {} } }, connCard: (w, n) => `card ${n}` };
    await fn.call(self, me, 'pengyi-fs', note, true, (m) => said.push(m), false, opt);
  };
  // round 6: "田昊然（@tianhoran）也想认识你，你们接通了：「网络推荐：<the whole card>」"
  await run({ mutual: true }, { sink: (x) => got.push(x), match: 'p1' });
  assert.equal(pushed.length, 1);
  assert.doesNotMatch(pushed[0], /网络推荐：|整张卡片/);
  assert.match(pushed[0], /^田昊然（@tianhoran） 也想认识你，你们接通了（同一张推荐上）。/);
  assert.deepEqual(said, []);
  assert.deepEqual(got, [{ kind: 'connected', to: 'pengyi-fs', name: 'Yi Peng' }]);
  // a knock the other never saw (not from a card both have) still carries its words
  await run({ mutual: true }, {}, '想聊聊记忆层');
  assert.match(pushed[0], /「想聊聊记忆层」/);
  assert.match(said[0], /^Yi Peng 也想认识你，你们接通了/);
  // a knock card to someone who has not answered: sent, reported once
  await run({ knocked: true }, { sink: (x) => got.push(x), match: 'p1' });
  assert.deepEqual(got.map((x) => x.kind), ['sent']);
  assert.match(pushed[0], /^card 网络推荐：/);
  // someone without a bot who says nothing about themselves: nothing goes
  await run({ knocked: true }, {}, '', { pk: 'c:web-x', handle: null, name: '参会者 3287', aff: '' });
  assert.deepEqual(pushed, []);
  assert.match(said[0], /先说一句你是谁/);
});

test('people are named by name in a receipt, and the card writer gets settingsOut', () => {
  assert.match(cut('  async connTell(', '  async connShare('), /find\(\(e\) => e\.handle === to\)\?\.name/);
  assert.match(cut('function matchDeps(env, own = null) {', '__name(matchDeps, "matchDeps")'), /clean: settingsOut,/);
});

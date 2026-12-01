import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pulseWho, pulseText, PULSE_PAGE, SEND_PAGE } from '../../relink-relay/live/pulse.js';
import { opsToken as linkToken } from '../../scripts/ops-links.mjs';

// the live feed (11-04): what happens on the network, one row each, nothing that reaches a person
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
// the entry greeting's pulse is the entry module's (instant/entry-welcome.js, 11-29)
const entrySrc = readFileSync(new URL('../../relink-relay/live/instant/entry-welcome.js', import.meta.url), 'utf8');

test('the feed never holds a number, an address or an IM id', () => {
  assert.equal(pulseText('加我 +86 138 0013 8000，或 me@x.com'), '加我 [number]，或 [email]');
  assert.match(pulseWho('+8613800138000'), /^c-[0-9a-z]+$/);
  assert.match(pulseWho('feishu:ou_08bef3f5aaaa'), /^c-/);
  assert.equal(pulseWho('web-abc123def'), 'web-abc123de');
});

test('messages, taps, joins, tools, bots, matching, cards and errors are recorded where they happen', () => {
  for (const k of ['"msg"', '"tool"', '"join"', '"tap"', '"entry"', '"bot"', '"match"', '"card"', '"reply"', '"err"'])
    assert.ok(src.includes(`kind: ${k}`) || entrySrc.includes(`kind: ${k}`), k);
  // the pages hold no data and no key; each reads its own /ops/api/ route with its own token
  for (const pg of [PULSE_PAGE, SEND_PAGE]) assert.ok(!pg.includes('x-relay-key'));
  assert.match(PULSE_PAGE, /\/ops\/api\/pulse\?limit='\+SIZE\+'&offset='/);
  assert.ok(!PULSE_PAGE.includes('/ops/api/broadcast'), 'the feed page cannot send');
  assert.match(SEND_PAGE, /\/ops\/api\/broadcast'/);
});

test('each ops page opens with its own token, the same one scripts/ops-links.mjs prints', async () => {
  const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, from); return src.slice(a, b); };
  const opsToken = new Function('__name', `${cut('async function opsToken(env, scope) {', '__name(opsToken')}\nreturn opsToken;`)((f) => f);
  const env = { OPS_KEY: 'k-test-only' };
  const [v, s] = [await opsToken(env, 'view'), await opsToken(env, 'send')];
  assert.notEqual(v, s);
  assert.equal(v, await linkToken('k-test-only', 'view'));
  assert.equal(s, await linkToken('k-test-only', 'send'));
  assert.equal(await opsToken({}, 'view'), null);
  // the feed's token reads only the feed; everything else under /ops/api/ needs the send token
  // (the 建联 tab's /ops/api/links reads with the view token too, 11-05)
  // (the speakers' links and messages, /ops/api/wanted, have a token of their own, 11-05)
  // (everyone's context, /ops/api/context, has a token of its own too, 11-09)
  // the 组合 tab reads the matching job's own groups, with each member's card, delivery and answer
  assert.match(src, /async matchGroups\(node, days = 7, limit = 80\)/);
  assert.match(PULSE_PAGE, /\/ops\/api\/groups/);
});

test('the bundle carries pulse.js in production and the test environment', () => {
  for (const f of ['wrangler.toml', 'wrangler.staging.toml'])
    assert.match(readFileSync(new URL(`../../relink-relay/live/${f}`, import.meta.url), 'utf8'), /"pulse\.js"/, f);
});

test('what people wrote can be searched, and one person read whole', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const P = await import('../../relink-relay/live/pulse.js');
  const db = new DatabaseSync(':memory:');
  const sql = { exec(q, ...a) { const st = db.prepare(q); if (/^\s*SELECT/i.test(q)) { const r = st.all(...a); return { toArray: () => r }; } st.run(...a); return { toArray: () => [] }; } };
  P.pulseAdd(sql, { kind: 'msg', who: 'c-1', text: '有没有做 agent 记忆的人' });
  P.pulseAdd(sql, { kind: 'msg', who: 'c-2', text: 'WiFi 100%_密码' });
  P.pulseAdd(sql, { kind: 'tool', who: 'c-1', tools: ['find_people'] });
  const t = (o) => P.pulseRead(sql, o).rows.map((r) => `${r.who}:${r.kind}`);
  assert.deepEqual(t({ q: 'agent 记忆' }), ['c-1:msg']);
  assert.deepEqual(t({ q: '%' }), ['c-2:msg'], 'a % is a character, not a wildcard');
  assert.deepEqual(t({ who: 'c-1' }), ['c-1:tool', 'c-1:msg']);
  assert.deepEqual(t({ q: '记忆', who: 'c-2' }), []);
});

test('the board starts at PULSE_START (11-05): the morning tests before it are neither shown nor counted', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const P = await import('../../relink-relay/live/pulse.js');
  const db = new DatabaseSync(':memory:');
  const sql = { exec(q, ...a) { const st = db.prepare(q); if (/^\s*SELECT/i.test(q)) { const r = st.all(...a); return { toArray: () => r }; } st.run(...a); return { toArray: () => [] }; } };
  assert.equal(new Date(P.PULSE_START).toISOString(), '2026-11-04T23:40:00.000Z', '07:40 Shanghai on 11-05');
  const S = P.PULSE_START;
  P.pulseAdd(sql, { at: S - 6e4, kind: 'msg', ch: 'web', who: 'test', text: '早上的测试', first: true });
  P.pulseAdd(sql, { at: S - 6e4, kind: 'join', ch: 'web', who: 'test' });
  P.pulseAdd(sql, { at: S + 6e4, kind: 'msg', ch: 'feishu', who: 'c-1', text: '真的人', first: true });
  const d = P.pulseRead(sql, { start: S });
  assert.deepEqual(d.rows.map((r) => r.who), ['c-1']);
  assert.deepEqual(d.kinds, { msg: 1 });
  assert.deepEqual(d.chans, { feishu: { active: 1, msgs: 1, new_all: 1 } });
  assert.equal(d.start, S);
  assert.ok(!/HOURS|小时）/.test(P.PULSE_PAGE), 'no 24-hour window left on the page');
});

test('what went back to them is on the feed too (11-05): one "out" row after each turn, pictures as 🖼', async () => {
  const P = await import('../../relink-relay/live/pulse.js');
  assert.match(src, /async inbound\(contact, text, threadRef, onPart, att = \[\], sender = null, onStatus, remoteLogContext = undefined\) \{[\s\S]*?this\._uid = 0; this\._pch = undefined;\n(?:    this\._tr = .*\n)?    const r = await this\.inboundTurn\(/);
  assert.match(src, /kind: "out", ch: this\._pch \|\| "", who: pulseWho\(contact\), text: pulseText\(said\.join\(" ¶ "\), 600\)/);
  assert.match(P.PULSE_PAGE, /\['out','网络回复',\['out'\]\]/);
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const sql = { exec(q, ...a) { const st = db.prepare(q); if (/^\s*SELECT/i.test(q)) { const r = st.all(...a); return { toArray: () => r }; } st.run(...a); return { toArray: () => [] }; } };
  assert.ok(P.pulseAdd(sql, { kind: 'out', who: 'c-1', text: '可以，改 handle 在 review 页面' }));
});

// 11-05, the user: "用户进了各个 IM 之后在发的消息，我们现在这个数据里面是不是就没有进这个数据图啊": IM contacts are "web-" ones
// too, and the board filed WeChat 客服, Feishu and DingTalk people under web
test('an IM person is on the board under their app, new rows and the ones written before', async () => {
  const cut = src.slice(src.indexOf('  async pulseCh(contact) {'), src.indexOf('  // the language a web contact last wrote in'));
  const pulseCh = new Function(`return (async function ${cut.trim().replace(/^async pulseCh/, '')});`)();
  const as = (stored) => ({ ctx: { storage: { get: async (k) => stored[k] } } });
  assert.equal(await pulseCh.call(as({}), 'web-k20d4aa3b1c'), 'wxkf');
  assert.equal(await pulseCh.call(as({}), 'web-fae408d0aa1'), 'feishu');
  assert.equal(await pulseCh.call(as({}), 'web-d0123456789'), 'dingtalk');
  assert.equal(await pulseCh.call(as({ channel: 'whatsapp' }), 'web-l0123456789abcd'), 'whatsapp');
  assert.equal(await pulseCh.call(as({ 't:me': { ch: 'feishu', chat: 'oc_1' } }), 'web-s0c652f2aa11'), 'feishu');
  assert.equal(await pulseCh.call(as({}), 'web-s0c652f2aa11'), 'web');
  assert.equal(await pulseCh.call(as({}), 'web-e0123456789'), 'email');
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const sql = { exec(q, ...a) { const st = db.prepare(q); if (/^\s*SELECT/i.test(q)) { const r = st.all(...a); return { toArray: () => r }; } st.run(...a); return { toArray: () => [] }; } };
  const { pulseAdd, pulseRead } = await import('../../relink-relay/live/pulse.js');
  const at = Date.now();
  pulseAdd(sql, { at, kind: 'msg', ch: 'web', who: 'web-k20d4aa3', text: 'WiFi' });
  pulseAdd(sql, { at, kind: 'msg', ch: 'web', who: 'web-fae408d0', text: 'hi' });
  pulseAdd(sql, { at, kind: 'msg', ch: 'web', who: 'web-s0c652f2', text: 'hello' });
  const r = pulseRead(sql, { start: at - 1 });
  assert.deepEqual(r.rows.map((x) => x.ch).sort(), ['feishu', 'web', 'wxkf']);
  assert.deepEqual(Object.keys(r.chans).sort(), ['feishu', 'web', 'wxkf']);
  assert.equal(r.chans.wxkf.msgs, 1);
});

// 11-05, the user: "iMessage，进入节点 5 个人，在说话只有 1 个人，我感觉这数字不太对啊": Loop's opt-in joined a second thread
// (the raw number's, no app, so iMessage); one join per person, under the app it came from
test('a join is counted once, under the app it came from', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const sql = { exec(q, ...a) { const st = db.prepare(q); if (/^\s*SELECT/i.test(q)) { const r = st.all(...a); return { toArray: () => r }; } st.run(...a); return { toArray: () => [] }; } };
  const { pulseAdd, pulseRead } = await import('../../relink-relay/live/pulse.js');
  const at = Date.now();
  pulseAdd(sql, { at, kind: 'join', ch: 'imessage', who: 'c-abc', node: 'aie', via: 'optin' });
  pulseAdd(sql, { at, kind: 'join', ch: 'whatsapp', who: 'web-l0123456', node: 'aie', via: 'whatsapp' });
  const r = pulseRead(sql, { start: at - 1 });
  assert.equal(r.chans.imessage?.joined_all, undefined);
  assert.equal(r.chans.whatsapp.joined_all, 1);
  assert.match(src, /if \(!cur\.includes\(node\) && via !== "optin"\) \{ const c = String\(this\.ctx\.id\.name \|\| ""\)\.split\("\|"\)\[0\]; await pulse\(this\.env, \{ kind: "join", ch: PULSE_CHS\.includes\(via\) \? via :/);
});

// 11-05, the user: "组合的和实时的都加一下分页吧，可以选每页展示的条数，比如 50 条、100 条、300 条，其他就翻页"
test('the log comes a page at a time: offset, a total, a page held still and what came in since', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const sql = { exec(q, ...a) { const st = db.prepare(q); if (/^\s*SELECT/i.test(q)) { const r = st.all(...a); return { toArray: () => r }; } st.run(...a); return { toArray: () => [] }; } };
  const { pulseAdd, pulseRead } = await import('../../relink-relay/live/pulse.js');
  const at = Date.now();
  for (let i = 1; i <= 7; i++) pulseAdd(sql, { at, kind: 'msg', who: 'c-' + i, text: 'm' + i });
  pulseAdd(sql, { at, kind: 'reply', who: 'c-1', ms: 900 });
  const o = { start: at - 1, limit: 3, only: ['msg'] }, w = (d) => d.rows.map((r) => r.who);
  const p1 = pulseRead(sql, o);
  assert.deepEqual(w(p1), ['c-7', 'c-6', 'c-5']);
  assert.equal(p1.total, 7);
  assert.equal(pulseRead(sql, { ...o, offset: 6 }).rows.length, 1);
  // page 2 held at the newest id it saw; two more arrive: the page does not move, and says 2 came in
  const held = { ...o, offset: 3, before: p1.top };
  pulseAdd(sql, { at, kind: 'msg', who: 'c-8', text: 'm8' });
  pulseAdd(sql, { at, kind: 'msg', who: 'c-9', text: 'm9' });
  const p2 = pulseRead(sql, held);
  assert.deepEqual(w(p2), ['c-4', 'c-3', 'c-2']);
  assert.equal(p2.total, 7);
  assert.equal(p2.newer, 2);
  assert.equal(pulseRead(sql, o).total, 9);
  // the page asks per filter, and the ops route passes offset, before and only on
  assert.match(PULSE_PAGE, /\[50,100,300\]/);
  assert.match(PULSE_PAGE, /\/ops\/api\/groups\?limit=2000/);
});

// 11-05, the user (yipeng, bound to no chat): "你给我token我自己绑" — an operator can hand a bot's owner the link code

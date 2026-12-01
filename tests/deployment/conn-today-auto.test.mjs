import './log-test-context.mjs';
// 11-27, the user: "双向感兴趣就接通啊". A request connects at once only when both have shown interest in each other
// (the pair: the receiver had asked to meet the sender, and this request makes it mutual), or when the receiver set
// "take requests directly" themselves; someone quiet never. Replaces 11-06's "a 默认直接接收" (here today = connected).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (a, b) => { const i = src.indexOf(a); return src.slice(i, src.indexOf(b, i)); };
const make = (draft = null) => new Function('wxkfJoinCall', `${cut('async function connMode(env, h) {', '__name(connMode')}\nreturn connMode;`)(async () => (draft ? { prefs: draft } : { error: 'no_draft' }));
const env = (grant, prefs = null) => ({ RL: { get: async (k) => (k.startsWith('prefs:') ? prefs : grant) } });

test('nothing set: the receiver decides, however recently they wrote; their own setting still counts', async () => {
  const m = make();
  assert.equal(await m(env(null), 'kay'), 'ask');
  assert.equal(await m(env({ preset: 'quiet' }), 'kay'), 'ask');
  assert.equal(await m(env({ preset: 'open' }), 'kay'), 'agent');
  assert.equal(await m(env({ rules: [{ what: 'msg', mode: 'auto' }] }), 'kay'), 'agent');
  assert.equal(await m(env({ rules: [{ what: 'msg', mode: 'agent' }] }), 'kay'), 'agent');
  assert.equal(await m(env({ rules: [{ what: 'msg', mode: 'ask' }] }), 'kay'), 'ask');
  assert.ok(!src.includes('return "today"'), 'no "here today" connection any more');
});

// 11-27, the user: "静默模式，但设了直接接受被敲门直接接通，不是对的吗？"
test('quiet with their own setting to take requests: connected directly; quiet alone: asked', async () => {
  const m = make();
  assert.equal(await m(env({ preset: 'open' }, { reach: 'quiet' }), 'zhazha'), 'agent');
  assert.equal(await m(env({ rules: [{ what: 'msg', mode: 'agent' }] }, { reach: 'quiet' }), 'zhazha'), 'agent');
  assert.equal(await m(env(null, { reach: 'quiet' }), 'zhazha'), 'ask');
});

test('both interested: the pair makes it mutual and it connects at once, both told so', () => {
  assert.ok(src.includes('if (r.mutual || took?.take || mode === "today") {'));
  const conn = readFileSync(new URL('../../relink-relay/live/network/connection.js', import.meta.url), 'utf8');
  assert.match(conn, /Object\.assign\(c, \{ state: "open", opened: now, mutual: true/);
});

// 11-27, testing: "设成安静" was said as done while nothing was written for a bot without a draft
test('set_reach writes prefs:<handle> for someone with a bot of their own and no draft', () => {
  const f = src.slice(src.indexOf('case "set_reach": {'), src.indexOf('case "want": {'));
  assert.match(f, /if \(r\.error === "no_draft" && own\) \{/);
  assert.match(f, /await env\.RL\.put\(`prefs:\$\{own\}`, JSON\.stringify\(\{ \.\.\.cur, reach, at: Date\.now\(\) \}\)\);/);
});

test('the closed test nodes take neu.rip\'s page parts, nothing of its library', async () => {
  const { NODE_PLUGINS } = await import('../../relink-relay/live/node-config.js');
  for (const id of ['sim-lab', 'conn-test']) {
    assert.equal(NODE_PLUGINS[id].pageGuides, true);
    assert.equal(NODE_PLUGINS[id].join, undefined);
    assert.equal(NODE_PLUGINS[id].library, undefined);
    assert.equal(NODE_PLUGINS[id].presetAgents, undefined);
  }
});

// 11-27, the user: "第二个 accept 应该是一种由 Agent 自己去考虑的 accept": the receiver's agent weighs each knock
const judge = (reply, fail = false) => {
  const seen = [];
  const f = new Function('connSideOf', 'bioJSON', 'textModel', 'shape', 'projectLog', `${cut('async function knockJudge(env, from, to) {', '__name(knockJudge')}\nreturn knockJudge;`)(
    async (_e, p) => ({ ...p, about: p.pk === 'kay' ? 'builds RL environments for agents' : 'works on agent evals', aims: p.pk === 'kay' ? 'meet people doing agent evals' : '', zh: p.pk === 'kay' }),
    async (_e, req) => { seen.push(req); if (fail) throw new Error('down'); return reply; }, () => 'm', (x) => x, { error: () => {} });
  return { seen, run: () => f({ RL: { get: async () => 'RL infra lead' } }, { pk: 'ann', name: 'Ann', note: 'saw your env work' }, { pk: 'kay', handle: 'kay', name: 'Kay' }) };
};
test('agent decides: taken with a reason in the owner\'s language; left, unsure or failed waits for the owner', async () => {
  const a = judge({ take: true, why: '对方做 agent 评测，正是你想认识的' });
  assert.deepEqual(await a.run(), { take: true, why: '对方做 agent 评测，正是你想认识的' });
  const sys = a.seen[0].messages[0].content, user = a.seen[0].messages[1].content;
  assert.match(sys, /Simplified Chinese/); assert.match(sys, /never from a name, gender, origin or looks/);
  assert.match(user, /Their own line: RL infra lead/); assert.match(user, /Here for: meet people doing agent evals/); assert.match(user, /"saw your env work"/);
  assert.deepEqual(await judge({ take: false, why: 'x' }).run(), { take: false, why: '' });
  assert.deepEqual(await judge({}).run(), { take: false, why: '' });
  assert.deepEqual(await judge(null, true).run(), { take: false, why: '' });
  // asked only when they let their agent decide and the request is not already mutual; a quiet sender never gets that far
  const k = src.indexOf('const took = !r.mutual && mode === "agent" ? await knockJudge(');
  assert.ok(k > src.indexOf('if (!r.mutual && isQuiet(env, me.pk) && !isQuiet(env, to)) { tell("sent", sent); return; }'));
});

test('the closed test nodes take neu.rip\'s page parts, nothing of its library', async () => {
  const { NODE_PLUGINS } = await import('../../relink-relay/live/node-config.js');
  for (const id of ['sim-lab', 'conn-test']) {
    assert.equal(NODE_PLUGINS[id].pageGuides, true);
    assert.equal(NODE_PLUGINS[id].join, undefined);
    assert.equal(NODE_PLUGINS[id].library, undefined);
    assert.equal(NODE_PLUGINS[id].presetAgents, undefined);
  }
});

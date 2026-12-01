import { discoveryFixture } from './support/discovery.mjs';
// 11-23 (testing, for the user: a simulated week knocking on the 500 NeurIPS researcher bots in the test environment, whose
// real owners claim them there): a quiet test persona's requests and words never reach anyone outside the personas
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { isQuiet } from '../../relink-relay/live/instant/flags.js';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const quietTo = (env, from, to) => isQuiet(env, from) && !isQuiet(env, to);
test('who is quiet: the test environment list or prefix only, to anyone outside it', () => {
  const env = { QUIET_SENDERS: 'simmira, SimDaniel' };
  assert.equal(quietTo(env, 'simmira', 'yusen'), true);
  assert.equal(quietTo(env, 'simmira', 'simdaniel'), false);           // personas still reach each other
  assert.equal(quietTo(env, 'yusen', 'simmira'), false);
  assert.equal(quietTo({}, 'simmira', 'yusen'), false);                  // production: no list, nobody quiet
  assert.equal(quietTo(env, undefined, 'yusen'), false);
  // 11-26 (testing, sims at scale): any handle with the prefix, however many
  const pre = { ...env, QUIET_PREFIX: 'qa-sim-' };
  assert.equal(quietTo(pre, 'qa-sim-0137', 'yusen'), true);
  assert.equal(quietTo(pre, 'qa-sim-0137', 'qa-sim-0002'), false);
  assert.equal(quietTo(pre, 'qa-sim-0137', 'simmira'), false);
  assert.equal(isQuiet(pre, 'simon-a12345'), false, 'a real name never matches');
  assert.equal(isQuiet({ QUIET_PREFIX: 'qa' }, 'qatar-x'), false, 'a prefix under 4 characters is ignored');
});

test('nothing is pushed, held for a claim, or opened as a chat', () => {
  assert.ok(src.includes('async function connWait(env, to, from, ttl = 0) {\n  if (isQuiet(env, from) && !isQuiet(env, to)) return;'));
  assert.ok(src.includes('if (!r.mutual && isQuiet(env, me.pk) && !isQuiet(env, to)) { tell("sent", sent); return; }\n    const took = !r.mutual && mode === "agent" ? await knockJudge('));
  assert.ok(src.includes('  if ((opt?.sim === true || simParty(env, sf)) && !simParty(env, pk) && !await simOk()) return "quiet";'));
  const stg = readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8');
  const prd = readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8');
  assert.match(stg, /QUIET_SENDERS = "simmira,simdaniel,simsuyan,simkai,simconna,simconnb"/);
  assert.match(stg, /QUIET_PREFIX = "qa-sim-"/);
  assert.doesNotMatch(prd, /QUIET_SENDERS|QUIET_PREFIX/);
});

test('nobody real can take a test account\'s prefix: the join build and a rename both refuse it', async () => {
  const join = readFileSync(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');
  assert.ok(join.includes('if (!HANDLE.test(h) || RESERVED.test(h) || /^qa-sim-/.test(h)) return false;'));
  const { renameShown, SIM_PREFIX } = await import('../../relink-relay/live/handles.js');
  assert.ok(SIM_PREFIX.test('qa-sim-0001') && !SIM_PREFIX.test('qasim') && !SIM_PREFIX.test('simon'));
  const d = { current: async () => ({}), reserved: () => false, ownerOf: () => 'mina' };
  assert.deepEqual(await renameShown({ RL: { get: async () => null } }, { id: 'mina', to: 'qa-sim-x', contact: 'web-s1' }, d), { error: 'bad_handle', handle: 'qa-sim-x' });
});

test('the quiet personas are not in a real person\'s search or match cards', async () => {
  const people = ['ordinary', 'quiet'].map((handle) => ({ handle }));
  const { search } = discoveryFixture(people, { bindings: { QUIET_SENDERS: 'quiet' } });
  assert.deepEqual((await search({ query: 'voice' })).shortlist.map(({ handle }) => handle), ['ordinary']);
  const match = readFileSync(new URL('../../relink-relay/live/match.js', import.meta.url), 'utf8');
  assert.match(match, /\.\.\.String\(env\.QUIET_SENDERS \|\| ""\)\.split\(","\)\]/);
});

test('a message with no language of its own keeps the one they last wrote in', async () => {
  const { keptTurnLang } = await import('../../relink-relay/live/instant/turn-lang.js');
  const langOf = (t) => /[一-鿿]/.test(t) ? 'zh' : /\b(knock|who|the)\b/i.test(t) && t.split(' ').length > 2 ? 'en' : null;
  assert.equal(keptTurnLang('Knock', [{ from: 'user', text: 'who is the speaker' }], true, langOf), 'en');
  assert.equal(keptTurnLang('1', [{ from: 'user', text: '谁在讲' }], false, langOf), 'zh');
  assert.match(src, /const keepLang = keptTurnLang\(text, route\?\.log, z0, /);
});

// 11-29: a sim's gathering reached a real phone over Loop. gatherTell gave the owner as {pk, name}, which the guard read
// as no one; a chat ended, a share answered and talk notes gave no sender at all. Run the guard itself
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
const { isSim } = await import('../../relink-relay/live/match.js');
function pushRig(env, inSim = []) {
  const sent = [], box = [];
  // simOwnRun: the receiver in simulation mode, the sender an account their run plays and not in simulation mode itself
  const simOwnRun = async (env, a, b) => inSim.includes(b) && !inSim.includes(a);
  const body = [cut('function simParty(env, who) {', '__name(simParty'), cut('async function connPush(', '__name(connPush'), cut('async function gatherTell(', '__name(gatherTell')].join('\n');
  const make = new Function('isQuiet', 'isSim', 'presetOf', 'agentNote', 'connContactOf', 'digestCadence', 'connThread', 'connZh', 'projectLog', 'simOwnRun',
    `${body}; return { simParty, connPush, gatherTell };`);
  const f = make(isQuiet, isSim, async () => null, async (e, pk) => { box.push(pk); }, async (e, pk) => `loop:${pk}`, () => null,
    () => ({ connDeliver: async (c, text) => (sent.push([c, text]), 'sent') }), async () => true, { error() {} }, simOwnRun);
  return { ...f, sent, box };
}
test('from a test account nothing reaches a real person on any channel: gatherings, members, ended chats', async () => {
  const env = { QUIET_SENDERS: 'simkai,simconna', QUIET_PREFIX: 'qa-sim-', KNOCK_MERGE: 'off', RL: { get: async () => null } };
  const { connPush, gatherTell, simParty, sent, box } = pushRig(env);
  assert.equal(simParty(env, { pk: 'simkai', name: 'Kai' }), true);
  assert.equal(simParty(env, { pk: 'mina', name: '周凯 Kai Zhou (sim)' }), true, 'a (sim) name');
  assert.equal(simParty(env, 'simzhou'), true, 'a sim handle');
  assert.equal(simParty(env, 'yusen'), false);
  const g = { id: 'g1', title: '徒步', owner: { pk: 'simkai', name: 'Kai' } };
  assert.equal(await gatherTell(env, g, 'yusen', 'zh', 'en'), 'quiet', 'the case seen: the owner as an object');
  assert.equal(await gatherTell(env, g, 'simconna', 'zh', 'en'), 'box', 'a test account has it in its box, never on a channel');
  const realG = { id: 'g2', title: 'x', owner: { pk: 'yusen', name: 'Yusen' } };
  assert.equal(await gatherTell(env, realG, 'mina', 'zh', 'en', { pk: 'simkai', name: 'Kai' }), 'quiet', 'a sim joining a real gathering');
  assert.equal(await gatherTell(env, { ...realG, sim: true }, 'mina', 'zh', 'en'), 'quiet', 'a sim run made it');
  assert.equal(await gatherTell(env, { ...realG, simFor: 'director' }, 'mina', 'zh', 'en'), 'quiet');
  assert.equal(await gatherTell(env, realG, 'mina', 'zh', 'en'), 'sent', 'real to real as before');
  assert.equal(await connPush(env, 'yusen', 'ended', null, { from: { pk: 'simkai', name: 'Kai' } }), 'quiet');
  assert.equal(await connPush(env, 'yusen', 'hi', { other: 'simkai', kind: 'chat' }), 'quiet');
  assert.equal(await connPush(env, 'yusen', 'notice', null), 'sent', 'no sender: a system line');
  assert.deepEqual(sent.map(([c]) => c), ['loop:mina', 'loop:yusen'], 'only real lines went over a channel');
  assert.deepEqual(box, ['simconna', 'mina', 'yusen']);
  assert.equal(await connPush(env, 'qa-sim-yusen', 'hi', { other: 'simkai', kind: 'chat' }), 'sent', 'a chat between test accounts is untouched');
  for (const [a, b] of [['await connPush(env, pk, L(`${connDesc(me, true)} 结束了这次对话。`', 'null, { from: me });'],
    ['await connPush(env, tgt.other, L(`${connDesc(me, true)} 结束了这次对话。`', 'null, { from: me }); }'],
    ['await connPush(env, t.handle, L(`${connDesc(me, true)} 结束了这次对话。`', 'null, { from: me }); }'],
    ['await connPush(env, r.asker, text, null', ', { from: h })']]) assert.ok(src.slice(src.indexOf(a), src.indexOf(a) + 220).includes(b), a);
  for (const t of ['is coming to "${T}".`, me)', 'joined "${T}".`, me)', 'left "${T}".`, me)', '${me.name}: ${text}`, me)']) assert.ok(src.includes(t), t);
  assert.ok(src.includes('const real = take && (simParty(env, p.handle) ? take : take.filter((x) => !simParty(env, x.from)));'), 'talk notes');
  assert.ok(src.includes('It went first to ${n === 1 ? "the 1 person" : `the ${n} people`} you\'re connected with;'));
});

test('a person who turned simulation mode on gets their own run over their channel (11-30 walk, @peng)', async () => {
  const env = { QUIET_SENDERS: 'simkai,simconna', QUIET_PREFIX: 'qa-sim-', KNOCK_MERGE: 'off', RL: { get: async () => null } };
  const { connPush, gatherTell, sent } = pushRig(env, ['peng']);
  assert.equal(await connPush(env, 'peng', 'knock', { other: 'simkai', kind: 'knock' }), 'sent');
  assert.equal(await gatherTell(env, { id: 'g', title: 't', owner: { pk: 'simkai', name: 'Kai' } }, 'peng', 'zh', 'en'), 'sent', 'not only the box');
  // someone not in simulation mode still gets nothing from a sim
  assert.equal(await connPush(env, 'yusen', 'knock', { other: 'simkai', kind: 'knock' }), 'quiet');
  assert.deepEqual(sent.map(([c]) => c), ['loop:peng', 'loop:peng']);
});

test('two accounts both in simulation mode never open a channel (the 11-29 leak: simkai → qa-sim-yusen, bound to a real phone)', async () => {
  const env = { QUIET_SENDERS: 'simkai,simconna', QUIET_PREFIX: 'qa-sim-', KNOCK_MERGE: 'off', RL: { get: async () => null } };
  const { connPush, gatherTell, sent } = pushRig(env, ['simkai', 'qa-sim-yusen', 'peng']);
  assert.equal(await gatherTell(env, { id: 'g', title: 't', owner: { pk: 'simkai', name: 'Kai' } }, 'qa-sim-yusen', 'zh', 'en'), 'box');
  assert.equal(await gatherTell(env, { id: 'g', title: 't', owner: { pk: 'simkai', name: 'Kai' } }, 'peng', 'zh', 'en'), 'quiet', 'simkai is in its own run, not peng\'s');
  assert.equal(await connPush(env, 'peng', 'k', { other: 'simkai', kind: 'knock' }), 'quiet');
  assert.deepEqual(sent, []);
  const own = src.slice(src.indexOf('async function simOwnRun('), src.indexOf('__name(simOwnRun'));
  assert.match(own, /if \(!await inSim\(receiver\) \|\| await inSim\(sender\)\) return false;/);
  assert.match(own, /mayAct\(sender, SIM_SOURCE_NODE\)/);
});

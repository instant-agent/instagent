import './log-test-context.mjs';
import { discoveryFixture } from './support/discovery.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Another profile of the asker is never "another person" to ask (relink-relay/live/index.js sameAsMe, 11-22: as Yusen,
// "what did I say I want this time?" went to @chenyusen, an older pool bot of the same person).
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('function nameWords('), src.indexOf('// Does the newest message go on with the recent conversation'));
const make = (answer) => { const calls = []; const f = new Function('withTimeout', `${body}\nreturn sameAsMe;`)((p) => p);
  const env = { BIO_LLM: { decide: async (q) => { calls.push(q); return answer; } } }; const m = new Map();
  return { f, env, calls, st: { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); } } }; };
const pool = [{ handle: 'yusen', name: 'Yusen Chen', affiliation: 'Alibaba Group' }, { handle: 'chenyusen', name: 'Chen Yusen (陈宇森)', affiliation: 'Alibaba' }, { handle: 'ann', name: 'Ann Lee', affiliation: 'A Lab' }, { handle: 'chen2', name: 'Chen Wei', affiliation: 'B Lab' }];

test('a profile with the same name, judged the same person, is the asker; asked once', async () => {
  const x = make({ ok: true, answers: { same: { noul: 0.95 } } });
  assert.equal(await x.f(x.env, x.st, 'yusen', pool[1], pool), true);
  assert.equal(await x.f(x.env, x.st, 'yusen', pool[1], pool), true);
  assert.equal(x.calls.length, 1);
  assert.equal(x.calls[0].state.profile_b.name, 'Chen Yusen (陈宇森)');
});

test('no shared name word: not asked at all; a shared family name judged different stays another person', async () => {
  const x = make({ ok: true, answers: { same: { noul: 0.05 } } });
  assert.equal(await x.f(x.env, x.st, 'yusen', pool[2], pool), false);
  assert.equal(x.calls.length, 0);
  assert.equal(await x.f(x.env, x.st, 'yusen', pool[3], pool), false);
  assert.equal(x.calls.length, 1);
});

test('when the judgement cannot be had, nobody is taken for the asker, and nothing is kept', async () => {
  const x = make({ ok: false });
  assert.equal(await x.f(x.env, x.st, 'yusen', pool[1], pool), false);
  assert.equal(await x.st.get('twin:chenyusen'), undefined);
});

test('ask_person and ask_people use it', () => {
  assert.match(src, /if \(C\.me && p\.handle !== C\.me && await sameAsMe\(this\.env, this\.ctx\.storage, C\.me, p, pool\)\) p = self;/);
  assert.match(src, /if \(h === C\.me \|\| !await sameAsMe\(/);
});

test('their own agent is asked even when it is held unlisted (not in reach): both checks let it through', () => {
  assert.match(src, /let p = isMe\(a\.handle\) \? self : inPool\(a\.handle\);/);
  assert.match(src, /if \(p\.handle !== C\.me && !reachable\(p\.handle\)\) return/);
  assert.match(src, /if \(d\.action === "agent" && this\.reach && !this\.reach\.grants\[d\.handle\] && d\.handle !== me\) \{/);
});

test('who the asker is comes from their held entry while their bot is unlisted', async () => {
  const body2 = src.slice(src.indexOf('async function selfEntry('), src.indexOf('// Is this other profile the asker themself?'));
  const selfEntry = new Function(`${body2}\nreturn selfEntry;`)();
  const kv = { get: async (k) => (k === 'unlisted:yusen' ? { entry: { handle: 'yusen', name: '陈宇森 Chen Yusen', affiliation: 'QwenWork' } } : null) };
  assert.equal((await selfEntry({ RL: kv }, 'yusen', []))?.name, '陈宇森 Chen Yusen');
  assert.equal((await selfEntry({ RL: kv }, 'ann', [{ handle: 'ann', name: 'Ann' }]))?.name, 'Ann');
  assert.equal(await selfEntry({ RL: kv }, 'bo', []), null);
  const reach = { names: [], grants: {}, pool: [], asker: { self: 'yusen', events: [] } };
  // The held profile is absent from the directory; only the asker's own entry supplies this name.
  const held = discoveryFixture([], { values: { 'unlisted:yusen': { entry: { name: 'Held Name' } } }, selfEntry });
  await held.search({ query: 'memory', flags: { reach } });
  assert.match(held.prompts[0][1].content, /Held Name/);
});

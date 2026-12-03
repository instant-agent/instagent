// context/ask-person.js (11-30, moved out of index.js): who answers when someone is asked, and what their bot is given
// about the others in the thread. Run against the real module with fake bindings; the channel part comes in as askEndpoint.
import test from 'node:test';
import assert from 'node:assert/strict';
import { live } from './support/live-modules.mjs';

const { createAskPerson } = await live('context/ask-person.js');

function kv(init = {}) {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    m,
    async get(k, t) { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); },
  };
}

// one PersonAgent per handle; ask records what it was given
function persons(people) {
  const asked = [];
  return {
    asked,
    idFromName: (h) => h,
    get: (h) => ({
      profile: async () => people[h]?.profile || {},
      digest: async () => people[h]?.digest || {},
      sourceList: async () => ({ name: people[h]?.profile?.name || h, links: { site: `https://example.test/${h}` }, sources: [] }),
      ask: async (question, history, askerRole, onPara, opts) => {
        asked.push({ h, question, askerRole, opts });
        return { handle: h, answer: `hosted answer for ${h}`, ...(people[h]?.shareNeed ? { share_need: people[h].shareNeed } : {}) };
      },
    }),
  };
}

function setup({ endpoint = null, people = {}, presets = {}, presetAnswer, model } = {}) {
  const calls = { endpoint: [], share: [] };
  const env = { RL: kv({ presets }), PERSON: persons(people) };
  const { askPerson, crossContext } = createAskPerson({
    askEndpoint: async (...a) => { calls.endpoint.push(a); return typeof endpoint === 'function' ? endpoint(...a) : endpoint; },
    chatShape: (t) => `shaped:${String(t).trim()}`,
    shareRequest: async (...a) => { calls.share.push(a); return 1; },
    finder: 'find',
    ...presetAnswer ? { presetAnswer } : {}, ...model ? { model } : {},
  });
  return { env, calls, askPerson, crossContext };
}

test('no service of their own: the hosted bot answers, and its share requests go to the owner', async () => {
  const { env, calls, askPerson } = setup({ people: { alice: { shareNeed: ['k1'] } } });
  const r = await askPerson(env, 'alice', 'What do you work on?', [], 'a member', null, { grant: { asker: 'bob' } });
  assert.equal(r.answered_by, 'hosted');
  assert.equal(r.answer, 'hosted answer for alice');
  assert.equal(calls.endpoint.length, 1, 'the service is asked first');
  assert.deepEqual(calls.share, [[env, 'alice', 'bob', 'What do you work on?', ['k1']]]);
  assert.ok('logContext' in env.PERSON.asked[0].opts, 'the trace goes with the question');
});

test('their own service answers: that reply comes back and the hosted bot is not asked', async () => {
  const reply = { handle: 'alice', answer: 'from her service', answered_by: 'endpoint' };
  const { env, askPerson } = setup({ endpoint: { reply } });
  const r = await askPerson(env, 'alice', 'Hi', [], undefined, null, {});
  assert.equal(r, reply);
  assert.equal(env.PERSON.asked.length, 0);
});

test('their service fails: the snapshot answers with the options filled in for the service', async () => {
  const filled = { others: [{ handle: 'carol', passages: ['p1'] }] };
  const { env, askPerson } = setup({ endpoint: (_e, _h, _q, _hi, _r, _p, opts) => ({ failed: true, opts: { ...opts, ...filled } }) });
  const r = await askPerson(env, 'alice', 'Hi', [], undefined, null, { others: [{ handle: 'carol' }] });
  assert.equal(r.answered_by, 'snapshot');
  assert.deepEqual(env.PERSON.asked[0].opts.others, filled.others);
});

test('hosted only, or a picture asked for: the service is never asked', async () => {
  for (const opts of [{ hostedOnly: true }, { photo: null }]) {
    const { env, calls, askPerson } = setup({ endpoint: { reply: { answer: 'no' } } });
    const r = await askPerson(env, 'alice', 'Hi', [], undefined, null, opts);
    assert.equal(calls.endpoint.length, 0);
    assert.equal(r.answered_by, 'hosted');
  }
});

test('crossContext: the thread since the last break, the people asked about, never the bot itself', async () => {
  const pool = [{ handle: 'alice', name: 'Alice' }, { handle: 'bob', name: 'Bob' }, { handle: 'carol', name: 'Carol' }];
  const people = { carol: { profile: { name: 'Carol C', affiliation: 'Lab' }, digest: { blurb: 'works on robots' } } };
  const { env, crossContext } = setup({ people });
  env.RL.m.set('dir', '[]');
  const route = { log: [
    { from: 'user', text: 'old question' },
    { from: 'note', text: 'new conversation' },
    { from: 'user', text: 'who knows robots?' },
    { from: 'find', text: 'Carol might' },
    { from: 'alice', text: 'I do a bit' },
  ] };
  const cx = await crossContext(env, route, pool, ['@Carol', 'alice', 'nobody'], 'who knows robots?', 'alice');
  assert.deepEqual(cx.turns.map((t) => t.speaker), ['asker', 'assistant', 'you']);
  assert.ok(!cx.thread.some((l) => l.includes('old question')), 'nothing from before the break');
  assert.match(cx.thread[2], /Alice \(@alice\) — that was you: I do a bit/);
  assert.deepEqual(cx.others.map((o) => [o.handle, o.name, o.affiliation, o.summary]), [['carol', 'Carol C', 'Lab', 'works on robots']]);
});

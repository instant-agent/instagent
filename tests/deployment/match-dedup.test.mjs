import test from 'node:test';
import assert from 'node:assert/strict';
import { deliver, shownOf, stateOf, DEDUP } from '../../relink-relay/live/match.js';

// 11-05, the user: "虽然重新跑，但是之前给人推过、人家没有反馈的人，不要重复推…之前没推过的、新发起的再推"; "jev最终去重"
function world(o = {}) {
  const m = new Map(), sent = [], lines = [];
  const state = { stGet: async (keys) => Object.fromEntries(keys.filter((k) => m.has(k)).map((k) => [k, m.get(k)])), stPut: async (x) => { for (const [a, b] of Object.entries(x)) m.set(a, b); } };
  const env = { RL: { get: async () => null }, ...o.env || {} };
  const deps = { state, deliver: async (c, text, pend) => { sent.push({ c, text, pend }); return 'held'; }, pulse: (e) => lines.push(e.text), ...o.decide ? { decide: o.decide } : {} };
  const names = { ann: 'Ann', bo: 'Bo', cy: 'Cy', dee: 'Dee' };
  const card = (id, members, topic = 'agent memory') => ({ id, node: 'aie', kind: members.length === 2 ? 'pair' : 'group', members, host: members[0], at: Date.now(), topic, names: Object.fromEntries(members.map((h) => [h, names[h]])), affs: {}, texts: { ann: `You could talk with ${members.slice(1).map((h) => names[h]).join(', ')} about ${topic}.` }, why: {}, status: {} });
  return { m, sent, lines, env, deps, S: stateOf(env, deps), card };
}
// an earlier card shown to ann (held, never answered)
const earlier = (w, id, w2, st = 'held', at = Date.now() - 2 * 864e5) => {
  const x = w.m.get('x:aie:ann') || [];
  x.push({ id, at, w: w2 });
  w.m.set('x:aie:ann', x);
  w.m.set(`p:${id}`, { ...w.card(id, ['ann', ...w2]), at, status: { ann: st } });
};

test('an earlier card nobody answered blocks the same person on a rerun; the drop is in the pulse', async () => {
  const w = world();
  earlier(w, 'e1', ['bo']);
  const st = await deliver(w.env, w.deps, w.S, w.card('e2', ['ann', 'bo']), 'ann', 'web-sann', 'You could talk with Bo.', false, {});
  assert.equal(st, 'dup');
  assert.equal(w.sent.length, 0);
  assert.deepEqual(w.lines, ['去重：没发给 Ann（之前推过 Bo）']);
  // nor once it went out itself: a card sent now is in the record for the next one
  const w2 = world();
  assert.equal(await deliver(w2.env, w2.deps, w2.S, w2.card('n1', ['ann', 'cy']), 'ann', 'web-sann', 'Cy.', false, {}), 'held');
  assert.equal(await deliver(w2.env, w2.deps, w2.S, w2.card('n2', ['ann', 'cy']), 'ann', 'web-sann', 'Cy again.', false, {}), 'dup');
  assert.equal(w2.sent.length, 1);
});

test('two cards for one reader side by side: only one of them gets the same new person', async () => {
  const w = world();
  const got = await Promise.all([deliver(w.env, w.deps, w.S, w.card('s1', ['ann', 'dee']), 'ann', 'web-sann', 'Dee.', false, {}), deliver(w.env, w.deps, w.S, w.card('s2', ['ann', 'dee', 'cy']), 'ann', 'web-sann', 'Dee and Cy.', false, {})]);
  assert.deepEqual(got, ['held', 'held']);
  assert.match(w.sent[1].text, /^New for you: Cy \(you were already introduced to Dee\):/);
});

test('a table that adds someone new goes, about the new one', async () => {
  const w = world();
  earlier(w, 'e1', ['bo']);
  const st = await deliver(w.env, w.deps, w.S, w.card('e3', ['ann', 'bo', 'cy']), 'ann', 'web-sann', 'A table with Bo and Cy.', true, {});
  assert.equal(st, 'held');
  assert.match(w.sent[0].text, /^新认识的是 Cy（Bo 之前给你推荐过）：/);
  assert.ok(w.m.get('shownp2:aie:ann').hs.includes('cy'));
});

test('Jev last: a semantic repeat is dropped; no answer in time, the hard rule stands', async () => {
  const asked = [];
  const w = world({ decide: async (state, q) => { asked.push({ state, q }); return { answers: { repeat: { noul: 0.86 } } }; } });
  earlier(w, 'e1', ['bo']);
  assert.equal(await deliver(w.env, w.deps, w.S, w.card('e4', ['ann', 'dee'], 'agent memory'), 'ann', 'web-sann', 'Dee, also on agent memory.', false, {}), 'dup');
  assert.equal(w.sent.length, 0);
  assert.ok(asked[0].q.repeat && asked[0].state.earlier_cards[0].people.includes('Bo'));
  assert.match(w.lines[0], /^去重：没发给 Ann（之前推过 Bo）/);
  // a no from Jev
  const w1 = world({ decide: async () => ({ answers: { repeat: { noul: 0.2 } } }) });
  earlier(w1, 'e1', ['bo']);
  assert.equal(await deliver(w1.env, w1.deps, w1.S, w1.card('e5', ['ann', 'dee']), 'ann', 'web-sann', 'Dee.', false, {}), 'held');
  // Jev never answers: after DEDUP_MS the card goes as the hard rule says
  const w2 = world({ env: { DEDUP_MS: '40' }, decide: () => new Promise(() => {}) });
  earlier(w2, 'e1', ['bo']);
  const t0 = Date.now();
  assert.equal(await deliver(w2.env, w2.deps, w2.S, w2.card('e6', ['ann', 'dee']), 'ann', 'web-sann', 'Dee.', false, {}), 'held');
  assert.ok(Date.now() - t0 < 1000);
  assert.ok(DEDUP.P === 0.7 && DEDUP.MS >= 4000 && DEDUP.MS <= 6000);
});

test('the record is built from what reached them: x entries of any age whose card went out; a held card only on a web chat (11-06)', async () => {
  const w = world();
  earlier(w, 'old', ['bo'], 'feishu', Date.now() - 40 * 864e5);
  earlier(w, 'waiting', ['cy'], 'wait');
  earlier(w, 'answered', ['dee'], 'wait');
  w.m.set('a:answered:ann', 'later');
  earlier(w, 'kept', ['eve'], 'held');
  w.m.set('seen:ann', ['zed']);
  // seen:<h> held what was only kept: not read; a held card counts on a web chat, not on an IM
  assert.deepEqual([...(await shownOf(w.S, 'aie', 'ann', null, false)).hs].sort(), ['bo', 'dee']);
  const r = await shownOf(w.S, 'aie', 'ann', null, true, true);
  assert.deepEqual([...r.hs].sort(), ['bo', 'dee', 'eve']);
  assert.ok(r.backfill && r.cards.some((c) => c.who.includes('Bo')));
  assert.deepEqual(w.m.get('shownp2:aie:ann').hs.sort(), ['bo', 'dee', 'eve']);
});

test('a card an IM thread only kept (the WeChat quota) is not counted as shown: the same person can come again', async () => {
  const w = world();
  w.deps.reach = async () => ({ push: true, ch: 'wxkf' });
  w.deps.deliver = async (c, text, pend) => { w.sent.push({ c, text, pend }); return 'held'; };
  assert.equal(await deliver(w.env, w.deps, w.S, w.card('k1', ['ann', 'cy']), 'ann', 'web-kann', 'Cy.', false, {}), 'held');
  assert.ok(!(w.m.get('shownp2:aie:ann')?.hs || []).includes('cy') && !(w.m.get('seen:ann') || []).includes('cy'));
  w.deps.deliver = async (c, text, pend) => { w.sent.push({ c, text, pend }); return 'wxkf'; };
  assert.equal(await deliver(w.env, w.deps, w.S, w.card('k2', ['ann', 'cy']), 'ann', 'web-kann', 'Cy again.', false, {}), 'wxkf');
  assert.ok(w.m.get('shownp2:aie:ann').hs.includes('cy'));
  assert.equal(await deliver(w.env, w.deps, w.S, w.card('k3', ['ann', 'cy']), 'ann', 'web-kann', 'Cy a third time.', false, {}), 'dup');
});

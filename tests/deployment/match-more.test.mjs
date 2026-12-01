import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MATCH, releaseMore, moreHint, moreLine, shownKey } from '../../relink-relay/live/match.js';

// 11-05, the user: "可以8 啊 你反正有多少你就推多少，但一次展示 8 个。然后如果他点击'看更多'，就把剩余的也放出来"
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const room = readFileSync(new URL('../../relink-relay/live/event-room.js', import.meta.url), 'utf8');

function world(ch = 'wxkf', n = 11) {
  const m = new Map(), sent = [];
  const state = { stGet: async (keys) => Object.fromEntries(keys.filter((k) => m.has(k)).map((k) => [k, m.get(k)])), stPut: async (x) => { for (const [a, b] of Object.entries(x)) m.set(a, b); } };
  const env = { RL: { get: async () => null } };
  const deps = { state, reach: async () => ({ push: true, ch }), deliver: async (c, text, pend) => { sent.push({ c, text, pend }); return ch; } };
  const wait = [];
  for (let i = 0; i < n; i++) {
    const id = `e${i}`, o = `p${i}`;
    m.set(`p:${id}`, { id, node: 'aie', kind: 'pair', members: ['ann', o], host: 'ann', at: Date.now(), names: { ann: 'Ann', [o]: `Person ${i}` }, affs: { [o]: `Org ${i}` }, texts: { ann: `Person ${i} builds thing ${i}, worth a talk.` }, why: {}, status: { ann: 'wait' } });
    wait.push({ id, h: 'ann', at: Date.now() - (n - i) * 1000 });
  }
  m.set('wait:aie', wait); m.set(shownKey('ann'), 8);
  return { m, sent, env, deps };
}

test('every good suggestion is made (EXPOSE 30), SHOW 8 at a time', () => {
  assert.equal(MATCH.EXPOSE, 30);
  assert.equal(MATCH.SHOW, 8);
  assert.match(moreLine(3, true), /还有 3 条推荐，回「看更多」就发给你/);
  assert.match(moreLine(1, false), /1 more suggestion: reply "more"/);
});

test('看更多 on WeChat customer service: the next 8 in one message, ending with how many still wait; shown starts again', async () => {
  const w = world('wxkf', 11);
  const r = await releaseMore(w.env, w.deps, 'aie', 'ann', 'web-sann', true, {});
  assert.deepEqual(r, { sent: 8, left: 3 });
  assert.equal(w.sent.length, 1, 'one message');
  const [one] = w.sent;
  for (let i = 0; i < 8; i++) assert.ok(one.text.includes(`Person ${i}`), `card ${i}`);
  assert.ok(!one.text.includes('Person 8'));
  assert.match(one.text, /还有 3 条推荐，回「看更多」就发给你。$/);
  assert.equal(one.pend.kind, 'match');
  assert.equal(one.pend.bundle.length, 8);
  assert.equal(one.pend.more, 3);
  assert.equal(w.m.get(shownKey('ann')), 8);
  assert.deepEqual(w.m.get('wait:aie').map((x) => x.id), ['e8', 'e9', 'e10']);
  assert.equal(w.m.get('p:e0').status.ann, 'wxkf');
  // the rest on the next 看更多, nothing left to say after
  const r2 = await releaseMore(w.env, w.deps, 'aie', 'ann', 'web-sann', true, {});
  assert.deepEqual(r2, { sent: 3, left: 0 });
  assert.ok(!/还有/.test(w.sent[1].text) && !w.sent[1].pend.more);
  assert.deepEqual(w.m.get('wait:aie'), []);
});

test('看更多 elsewhere: each card as usual, then the line with its button', async () => {
  const w = world('feishu', 10);
  const r = await releaseMore(w.env, w.deps, 'aie', 'ann', 'web-sann', false, {});
  assert.deepEqual(r, { sent: 8, left: 2 });
  assert.equal(w.sent.filter((x) => x.pend.kind === 'match').length, 8);
  const last = w.sent.at(-1);
  assert.equal(last.pend.kind, 'more');
  assert.equal(last.pend.n, 2);
  assert.match(last.text, /2 more suggestions: reply "more"/);
});

// (11-25, from PR #76) the cards of the one WeChat message were marked seen and shown and taken off the wait list
// before the message was sent, and what the send said was not read
test('the one WeChat message: its cards are seen, shown and off the wait list only once it went', async () => {
  const w = world('wxkf', 9);
  let during = null;
  w.deps.deliver = async (c, text, pend) => { during = { seen: w.m.get('seen:ann'), shown: w.m.get('shownp2:aie:ann'), wait: w.m.get('wait:aie').length, st: w.m.get('p:e0').status.ann }; w.sent.push({ c, text, pend }); return 'wxkf'; };
  assert.deepEqual(await releaseMore(w.env, w.deps, 'aie', 'ann', 'web-sann', true, {}), { sent: 8, left: 1 });
  // nothing recorded while the message was on its way
  assert.equal(during.seen, undefined);
  assert.ok(!during.shown?.hs?.length && !during.shown?.cards?.length);
  assert.equal(during.wait, 9);
  assert.equal(during.st, 'wait');
  // all of it once it went
  assert.deepEqual(w.m.get('seen:ann'), ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']);
  assert.deepEqual(w.m.get('shownp2:aie:ann').hs, ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']);
  assert.deepEqual(w.m.get('shownp2:aie:ann').cards.map((c) => c.id), ['e0', 'e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7']);
  assert.deepEqual(w.m.get('wait:aie').map((x) => x.id), ['e8']);
  assert.equal(w.m.get('p:e7').status.ann, 'wxkf');
});

test('the one WeChat message fails: every card of it still waits, nobody is seen or shown, and the next 看更多 sends them', async () => {
  for (const fail of [async () => { throw new Error('lost acknowledgement'); }, async () => 'failed', async () => undefined]) {
    const w = world('wxkf', 9), send = w.deps.deliver;
    let threw = false;
    w.deps.deliver = async (...a) => { try { return await fail(...a); } catch (e) { threw = true; throw e; } };
    const r = await releaseMore(w.env, w.deps, 'aie', 'ann', 'web-sann', true, {}).catch((e) => ({ error: String(e.message) }));
    if (threw) assert.deepEqual(r, { error: 'lost acknowledgement' }); else assert.deepEqual(r, { sent: 0, left: 9 });
    assert.equal(w.m.get('wait:aie').length, 9);
    assert.equal(w.m.get('seen:ann'), undefined);
    assert.ok(!w.m.get('shownp2:aie:ann')?.hs?.length && !w.m.get('shownp2:aie:ann')?.cards?.length);
    for (let i = 0; i < 9; i++) assert.equal(w.m.get(`p:e${i}`).status.ann, 'wait');
    assert.ok(w.m.get(`p:e0`).texts.ann);
    assert.equal(w.m.get(shownKey('ann')), 0);
    // the same eight again, and this time they are recorded
    w.deps.deliver = send;
    assert.deepEqual(await releaseMore(w.env, w.deps, 'aie', 'ann', 'web-sann', true, {}), { sent: 8, left: 1 });
    assert.deepEqual(w.sent[0].pend.bundle.map((b) => b.match), ['e0', 'e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7']);
    assert.deepEqual(w.m.get('wait:aie').map((x) => x.id), ['e8']);
    assert.equal(w.m.get('seen:ann').length, 8);
    assert.equal(w.m.get('p:e0').status.ann, 'wxkf');
  }
});

test('the one WeChat message kept by their thread (the quota, a closed window): theirs to see later, not shown, not sent twice', async () => {
  const w = world('wxkf', 9);
  w.deps.deliver = async (c, text, pend) => { w.sent.push({ c, text, pend }); return 'held'; };
  assert.deepEqual(await releaseMore(w.env, w.deps, 'aie', 'ann', 'web-sann', true, {}), { sent: 8, left: 1 });
  assert.equal(w.m.get('seen:ann'), undefined);
  assert.ok(!w.m.get('shownp2:aie:ann')?.hs?.length);
  assert.equal(w.m.get('p:e0').status.ann, 'held');
  assert.deepEqual(w.m.get('wait:aie').map((x) => x.id), ['e8']);
  await releaseMore(w.env, w.deps, 'aie', 'ann', 'web-sann', true, {});
  assert.deepEqual(w.sent[1].pend.bundle.map((b) => b.match), ['e8']);
});

test('the one WeChat message: two waiting cards about the same person still go as one card', async () => {
  const w = world('wxkf', 3);
  const p1 = w.m.get('p:e1');
  w.m.set('p:e1', { ...p1, members: ['ann', 'p0'], names: { ann: 'Ann', p0: 'Person 0' }, affs: { p0: 'Org 0' } });
  assert.deepEqual(await releaseMore(w.env, w.deps, 'aie', 'ann', 'web-sann', true, {}), { sent: 2, left: 0 });
  assert.deepEqual(w.sent[0].pend.bundle.map((b) => b.match), ['e0', 'e2']);
  assert.equal(w.m.get('p:e1').status.ann, 'dup');
  assert.deepEqual(w.m.get('wait:aie'), []);
});

test('the hint: once, only for whoever SHOW held back, until they ask for more', async () => {
  const w = world('feishu', 3);
  const zh = async () => true, c = async () => 'web-sann';
  assert.deepEqual(await moreHint(w.deps, { get: async (k) => w.m.get(k), put: async (o) => { for (const [a, b] of Object.entries(o)) w.m.set(a, b); } }, 'aie', ['ann', 'ann'], c, zh, 8), ['ann']);
  assert.equal(w.sent.length, 1);
  assert.equal(w.sent[0].pend.kind, 'more');
  assert.match(w.sent[0].text, /还有 3 条推荐/);
  const S = { get: async (k) => w.m.get(k), put: async (o) => { for (const [a, b] of Object.entries(o)) w.m.set(a, b); } };
  assert.deepEqual(await moreHint(w.deps, S, 'aie', ['ann'], c, zh, 8), [], 'told once');
  // held back by their own day limit, not SHOW: no hint
  w.m.set('morehint:ann', 0); w.m.set(shownKey('ann'), 2);
  assert.deepEqual(await moreHint(w.deps, S, 'aie', ['ann'], c, zh, 8), []);
});

test('the relay and the room: show_more tool, the 看更多 button and menu item, the room counts shown and hints', () => {
  for (const k of ['|show_waiting|show_more|knock|', '- show_more {ids?}', 'if (tool === "show_more") {', 'releaseMore(env, deps, node, h, contact, zh,', '[["m|more", moreLabel]]', 'value: { k: "ag", a: moreLabel }', 'pend.bundle?.length) for (const b of pend.bundle) await matchHeld(', 'pend.kind !== "more" && !(pend.kind === "match" && pend.hold)']) assert.ok(src.includes(k), k);
  for (const k of ['[shownKey(h, now)]: +(g.get(shownKey(h, now)) || 0) + 1', 'if (cap.show != null && +(g.get(shownKey(h, now)) || 0) >= cap.show) return "wait";', 'moreHint(deps, S, node, waited']) assert.ok(room.includes(k), k);
});

// 11-05: @yipeng bound a chat, asked what he had missed, and 看更多 took his 14 held cards off the list unsent
test('看更多 sends a card held while they had no chat, as one waiting for room', async () => {
  const w = world('feishu', 3);
  for (const id of ['e0', 'e1']) { const p = w.m.get(`p:${id}`); p.status = { ...p.status, ann: 'hold' }; w.m.set(`p:${id}`, p); }
  const r = await releaseMore(w.env, w.deps, 'aie', 'ann', 'web-sann', false, {});
  assert.equal(r.sent, 3);
  for (const i of [0, 1, 2]) assert.ok(w.sent.some((x) => x.text.includes(`Person ${i}`)), `card ${i}`);
  assert.equal(w.m.get('p:e0').status.ann, 'feishu');
});

test('held cards taken off the list before are put back once (holdfix2)', () => {
  const m = readFileSync(new URL('../../relink-relay/live/match.js', import.meta.url), 'utf8');
  assert.match(m, /!await S\.get\(`holdfix2:\$\{node\}`\)/);
  assert.match(m, /if \(!\["no-contact", "hold"\]\.includes\(p\.status\[h\]\) \|\| !p\.texts\[h\] \|\| onList\.has/);
});

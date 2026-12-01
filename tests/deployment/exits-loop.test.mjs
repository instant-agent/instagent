import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The execution segment of inbound (relink-relay/live/index.js), cut out of the bundle and RUN with stand-ins: a turn
// whose decision holds two exits (a question for the agenda agent, then a people search) goes through both, in order,
// and the user's line is recorded once (11-23, asked by the release owner: a whole turn, not only text checks).
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const a = src.indexOf('    const exitsQ = [d, '), b = src.indexOf('    return outT;\n  }', a);
assert.ok(a > 0 && b > a);
const seg = src.slice(a, b) + '    return outT;';

// anything the segment names that the test does not give: a stand-in that can be called, read and awaited
const blank = () => { const f = function () {}; return new Proxy(f, { get: (_, k) => k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'length' ? 0 : blank(), apply: () => blank(), construct: () => ({}) }); };
const GLOBALS = new Set(['Date', 'JSON', 'Promise', 'String', 'Math', 'Set', 'Array', 'Object', 'RegExp', 'console', 'Number', 'Map', 'Symbol', 'undefined', 'Error', 'Boolean', 'parseInt', 'isNaN']);

async function turn(d, o = {}) {
  const sent = [], log = [], hist = [], turns = [], order = [], searches = [];
  const vars = {
    d, text: 'what is on Thursday, and find me RL people', contact: 'web-s1', now: 1, me: 'simmira', meName: 'Mira', HON: true, FINDER: 'finder', onPart: null,
    route: { log: [], recent: [], seg: 1, finder: null }, pool: [{ handle: 'neurips-agenda', name: 'Agenda', kind: 'person' }, { handle: 'ann', name: 'Ann', affiliation: 'MIT' }],
    partsSent: 0, lastId: null, sentBodies: [],
    push: async (body, to) => { vars.partsSent++; vars.sentBodies.push(String(body).trim()); sent.push([to, String(body)]); },
    status: () => {}, gateLine: (_, n) => `${n} fit`,
    llm: async (_e, msgs) => { order.push('line'); return msgs[1].content.includes('Ann Lee') ? 'Ann Lee co-wrote a paper with you and with Bo this year; you could ask her for an introduction.' : ''; },
    referralLine: (r, nm) => r?.via?.length ? `Another way in: ${r.via[0].via} co-wrote with the asker and with ${nm}` : '', textModel: () => 'm',
    find: async (_e, request) => { searches.push(request); order.push(`find:${request.query}`); return { answer: 'Two fit.\n\n1. Ann', intro: 'Two fit.', matches: [{ handle: 'ann' }], rest: [], restHandles: [], material: [] }; },
    askPerson: async (_e, to, q, _h, _w, _s, opts) => { order.push(`ask:${to}${opts?.early ? ':early' : ''}`); if (o.empty && opts?.early) return { unanswered: true, answer: '', outcome: { unanswered: true, reason: 'no attendee lists' } }; return { answer: 'Thursday: 1. Poster Session 3\n2. Robot Learning Oral', answered_by: 'preset', lookup: {}, outcome: { kind: 'agenda', items: [{ id: 's-77', kind: 'session', title: 'Robot Learning Oral', attrs: { room: 'Hall C' } }, { id: 's-12', kind: 'session', title: 'Poster Session 3', attrs: {} }, { id: 'ann', kind: 'person', title: 'Ann' }] } }; },
    presetAgentFor: (h) => h === 'neurips-agenda' ? { handle: h, mode: 'agenda' } : null, presetsAll: async () => {}, hCross: async () => ({}),
    plain: (t) => String(t), whoLine: (h) => `@${h}`, splitParas: (t) => String(t).split(/\n{2,}/), moreHint: () => '', endpointOf: async () => null, nodeState: async () => null,
    ctxAfter: (p, ev) => ({ ...p || {}, last: { kind: ev.action, n: ev.shown.length, items: ev.items }, judge: ev.judge }), programShots: () => [], PHOTO_RE: /^$/
  };
  const self = new Proxy({
    env: { RL: { get: async () => null }, EXITS_LOOP: o.flag === false ? '' : 'on' }, reach: o.reach || null, _bgNext: o.background, _unans: null, hDecide: async () => { order.push('decide-again'); return o.again || null; }, _judge: { action: 'agenda' }, _knocked: [], _tr: { steps: [], held: [] },
    ctx: { storage: { sql: { exec: (q, ...xs) => hist.push(xs) }, put: async (k, v) => log.push([k, JSON.parse(JSON.stringify(v))]), get: async () => null } },
    zhOf: () => false, out: (x) => String(x), send: async () => 'm1', addTurns: (xs) => turns.push(...xs), grantOpts: () => ({}), ownHistory: () => [], fullTurns: () => [], hCompact: async () => {}, pageGuides: async () => null
  }, { get: (t, k) => k in t ? t[k] : blank(), set: (t, k, v) => (t[k] = v, true) });
  const scope = new Proxy(vars, { has: (_, k) => typeof k === 'string' && !GLOBALS.has(k), get: (t, k) => k in t ? t[k] : k === Symbol.unscopables ? undefined : blank(), set: (t, k, v) => (t[k] = v, true) });
  const run = new Function('scope', `with (scope) { return (async function () {\n${seg}\n}); }`)(scope);
  const out = await run.call(self);
  return { out, sent, turns, order, searches, route: vars.route, tr: self._tr };
}

test('a turn with two exits runs both in order; the user line is recorded once; the trace lists each', async () => {
  const r = await turn({ action: 'agent', handle: 'neurips-agenda', question: 'what is on Thursday', layer: 'harness', then: [{ action: 'find', query: 'RL people' }] });
  assert.deepEqual(r.order, ['ask:neurips-agenda:early', 'find:RL people']);
  assert.ok(r.out.reply.includes('Poster Session 3') && r.out.reply.includes('Two fit.'), 'both answers are in the turn');
  assert.equal(r.turns.filter((t) => t.speaker === 'user').length, 1);
  assert.equal(r.route.log.filter((l) => l.from === 'user').length, 1);
  assert.equal(r.route.log.length, 3, 'the user line and one line per exit');
  assert.deepEqual(r.tr.exits.map((x) => x.exit), ['agent', 'find']);
  assert.equal(r.route.ctx.last.kind, 'find', 'the list shown last is the last exit\'s');
  assert.equal(r.out.also.length, 1);
});

test('a turn with one exit runs once, as before', async () => {
  const r = await turn({ action: 'find', query: 'RL people', layer: 'harness' });
  assert.deepEqual(r.order, ['find:RL people']);
  assert.equal(r.route.log.length, 2);
  assert.equal(r.out.also, undefined);
  assert.equal(r.out.to, 'finder');
});

test('gated searches use the full event pool but only return the count; background belongs to its own message', async () => {
  const findReach = { pool: [{ handle: 'ann' }] };
  const options = { reach: { gated: true, findReach, pool: [], grants: {} }, background: { text: 'what is on Thursday, and find me RL people', bg: 'my systems work' } };
  const decision = { action: 'find', query: 'RL people', layer: 'harness' };
  const r = await turn({ ...decision }, options);
  assert.equal(r.searches.length, 1);
  const [request] = r.searches;
  assert.equal(request.flags.reach, findReach);
  assert.equal(request.flags.background, 'my systems work');
  assert.equal(request.quiet, true);
  assert.equal(request.deep, undefined);
  assert.equal(request.onMatch, undefined);
  await request.onPart('private name');
  request.onStatus('private status');
  assert.equal(r.out.reply.trim(), '1 fit');
  assert.equal(r.out.gated_count, 1);
  assert.equal(r.route.finder, null);
  assert.ok(!r.sent.some(([, text]) => /private|Ann/.test(text)));
  const other = await turn({ ...decision }, { ...options, background: { text: 'older turn', bg: 'expired' } });
  assert.equal(other.searches[0].flags.background, undefined);
});

test('an agent that has nothing sends the turn back once; the main loop takes another way', async () => {
  const d = { action: 'agent', handle: 'neurips-agenda', question: 'who in the network is likely to be there?', layer: 'harness' };
  const r = await turn(d, { empty: true, again: { action: 'find', query: 'people for that session', layer: 'harness' } });
  assert.deepEqual(r.order, ['ask:neurips-agenda:early', 'decide-again', 'find:people for that session']);
  assert.equal(r.route.log.filter((l) => l.from === 'user').length, 1);
  assert.ok(!r.out.reply.includes('Poster'), 'nothing of the empty answer went out');
  // nothing else fits: the same agent is asked again and answers in its own words
  const r2 = await turn(d, { empty: true, again: null });
  assert.deepEqual(r2.order, ['ask:neurips-agenda:early', 'decide-again', 'ask:neurips-agenda']);
  assert.ok(r2.out.reply.includes('Poster Session 3'));
  // off: asked once, as before
  const r3 = await turn(d, { empty: true, flag: false });
  assert.deepEqual(r3.order, ['ask:neurips-agenda']);
});

test('what an exit returned reaches the screen state as items', async () => {
  const r = await turn({ action: 'agent', handle: 'neurips-agenda', question: 'Thursday?', layer: 'harness' });
  assert.deepEqual(r.route.ctx.last.items.map((i) => i.id), ['s-77', 's-12', 'ann']);
});

test('someone of their own circle could introduce them: the network adds one line after the person\'s answer', async () => {
  const r = await turn({ action: 'agent', handle: 'ann', question: 'what does she work on', layer: 'harness', referral: { direct: null, via: [{ via: 'Ann Lee', via_handle: null, mine: 'coauthor', theirs: 'coauthor', w: 2 }] } });
  assert.deepEqual(r.order, ['ask:ann', 'line']);
  assert.ok(r.out.reply.includes('you could ask her for an introduction'));
  assert.deepEqual(r.sent.at(-1), ['finder', 'Ann Lee co-wrote a paper with you and with Bo this year; you could ask her for an introduction.'], 'said by the network, not by the person\'s agent');
  // no tie: nothing is added, no model is called
  const r0 = await turn({ action: 'agent', handle: 'ann', question: 'what does she work on', layer: 'harness' });
  assert.deepEqual(r0.order, ['ask:ann']);
});

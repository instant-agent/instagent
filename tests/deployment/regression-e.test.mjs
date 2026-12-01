import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../../relink-relay/live/ctx-judge.js';

// 11-25, testing's regression set on Sonnet (49 turns): a card edit answered with the welcome, and a follow-up after a
// comparison answered for the other paper.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('seeing or changing what their card says goes to their own page; the chat never says it changed something', () => {
  assert.ok(/const TOOLS = \/\^\([^)]*\|my_page\|/.test(src), 'the tool is one the harness may call');
  assert.ok(src.includes('- my_page {} (once their agent is built: where they see, change or take out what the network holds and says about them.'));
  const a = src.indexOf('case "my_page": {'), part = src.slice(a, src.indexOf('case "status": {', a));
  assert.ok(part.includes('if (!C.me) return { info: "their agent is not built yet: setup_finish gives the review link'));
  assert.ok(part.includes('Nothing was changed here.') && part.includes('their settings on ${site}, signed in as themselves'));
  assert.ok(!part.includes('show:'), 'the line is the model\'s to write, from the result');
  // a claimed member on neu.rip: the settings page on their own host (interface, 11-25)
  assert.ok(part.includes('nc.own_page.replace("{handle}", C.me)'));
  const nc = readFileSync(new URL('../../relink-relay/live/node-config.js', import.meta.url), 'utf8');
  assert.ok(nc.includes('own_page: "https://{handle}.neu.rip/context"') && nc.includes('own_page: over("own_page")'));
});

test('a comparison keeps its subject in focus', () => {
  const papers = { items: [{ label: 'P1' }, { label: 'P2' }, { label: 'P3' }], at: 1 };
  const prev = { last: { kind: 'paper', ...papers }, paper: papers, focus: { list: 'paper', pick: [3] }, filters: {} };
  const ev = { action: 'agent', to: 'neurips-papers', now: 2, turn: 5 };
  const held = C.ctxAfter(prev, { ...ev, judge: { refers_to: 'last_paper', action: 'papers', pick: [3, 1] } });
  assert.deepEqual(held.focus, { list: 'paper', pick: [3] }, 'it, set beside the first, is still what they are on');
  const moved = C.ctxAfter(prev, { ...ev, judge: { refers_to: 'last_paper', action: 'papers', pick: [1] } });
  assert.deepEqual(moved.focus, { list: 'paper', pick: [1] }, 'a plain pick of another one moves it');
  const both = C.ctxAfter({ ...prev, focus: null }, { ...ev, judge: { refers_to: 'last_paper', action: 'papers', pick: [1, 3] } });
  assert.deepEqual(both.focus, { list: 'paper', pick: [1, 3] }, 'two picked with nothing in focus: both');
  // the judgment says what "it" is held against in a field of its own; the pick is put together here, subject first
  const state = { last: { kind: 'paper', ...papers }, paper: papers, focus: { list: 'paper', pick: [3] }, filters: {} };
  for (const raw of [{ pick: [1], against: [1] }, { pick: [3], against: [1] }, { pick: null, against: [1] }, { pick: [3, 1], against: [1] }]) assert.deepEqual(C.parseJudge({ refers_to: 'last_paper', action: 'papers', ...raw }, state).pick, [3, 1], JSON.stringify(raw));
  assert.deepEqual(C.parseJudge({ refers_to: 'last_paper', action: 'papers', pick: [1] }, state).pick, [1], 'no comparison: a plain pick');
  assert.deepEqual(C.parseJudge({ refers_to: 'last_paper', action: 'papers', pick: [2], against: [2] }, { ...state, focus: null }).pick, [2], 'nothing in focus: left as given');
  assert.ok(C.judgeMessages({}, 'x')[0].content.includes('"against" holds the number(s) it is compared with'));
});

// The card about the other person only (11-27, the user's feedback on a staging card) waits for the user's eval:
// /admin/card-eval puts it beside the AIE points and the current card; the live path still writes the current card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { otherProblems, CARD_OTHER_SYS } from '../../relink-relay/live/instant/card-data.js';
import { invoke } from './remaining-route-fixture.mjs';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
test('the eval is test-environment only; the live card is the one about the other person (the user said go, 11-27)', async () => {
  assert.equal((await invoke('/admin/card-eval', 'POST', 'unread')).status, 403);
  assert.equal((await invoke('/admin/card-eval', 'POST', {}, { env: { RELAY_ENV: 'staging' } })).status, 400);
  const response = await invoke('/admin/card-eval', 'POST', { query: 'Fixture search' }, {
    env: { RELAY_ENV: 'staging' }, find: async (_, args) => { assert.equal(args.query, 'Fixture search'); return { material: [] }; },
    DECK_SYS: () => '', DECK_OTHER_SYS: () => '',
  });
  assert.deepEqual((await response.json()).people, []);
  const live = src.slice(src.indexOf('  async cardsData(contact, query, ms, zh) {'), src.indexOf('  async youUnsupported('));
  assert.ok(live.includes('CARD_OTHER_SYS(kind, zh, !!viewer)') && !live.includes('CARD_DATA_SYS('));
  assert.ok(live.includes('content: DECK_OTHER_SYS(zh)') && !live.includes('content: DECK_SYS(zh)'));
});
test('a card about the other person: words to the reader, a missing or long headline and long points are sent back', () => {
  assert.equal(otherProblems({ verdict: 'Replays 2026 news to test forecasting agents', points: ['FutureSim: replays 2026 news day by day for agents', 'Built a benchmark of 400 dated questions', 'Scores forecasting agents against what really happened', 'Runs most mornings before work'] }, false).length, 0);
  const p = otherProblems({ verdict: 'Your agents, replayed against real 2026.', points: ['Your enterprise agents have to keep up with context that changes daily and FutureSim replays the news so they can be tested against it every single day', 'b', 'c', 'd'] }, false);
  assert.equal(p.length, 2);
  assert.match(otherProblems({ verdict: '', points: ['a', 'b', 'c'] }, true)[0], /verdict is missing/);
  assert.match(otherProblems({ verdict: '回放真实 2026', points: ['你的 agent 要跟上每天变化的上下文', 'b', 'c'] }, true)[0], /reader/);
  assert.ok(CARD_OTHER_SYS('work', true, true).includes('Nothing about the viewer anywhere on the card'));
});
test('a headline over the card is sent back with its length and the limit', () => {
  const p = otherProblems({ verdict: 'Trains agents to rewrite their own memory offline with RL', points: ['a', 'b', 'c'] }, false);
  assert.match(p[0], /has 57 characters and the card holds 44: write a shorter one, at most 40/);
});

// 11-27, the user on the eval page: "新版本虽然变短了，但完全没有体现出人物兴趣的点呀，被过度压缩了。最后这个点…还是得要有吧"
test('the card about the other person always has its person point, and room for it', () => {
  assert.ok(CARD_OTHER_SYS('work', true, true).includes('The fourth is REQUIRED and never empty'));
  assert.ok(CARD_OTHER_SYS('work', true, true).includes('exactly 4 points'));
  assert.ok(CARD_OTHER_SYS('work', true, true).includes('16 to 26 Chinese characters or 10 to 15 English words'));
  // a point of three lines cut the fourth off on the opened card at 390×844 (interface, 11-27): sent back with its length
  assert.match(otherProblems({ verdict: 'Agent evals at scale', points: ['Built an eval harness that replays real customer traces against every new agent build every night before release goes out', 'b c', 'd e', 'f g'] }, false).join(' '), /run past two lines on the card, cut each to 10-15 words: .*\(20 words\)/);
  assert.match(otherProblems({ verdict: '回到网页旧版本测 web agent', points: ['TimeWarp：回访网页历史版本，测 web agent', 'TimeTraj：用计划蒸馏做标注'] }, true).join(' '), /2 points: write 4, the last one who this person is/);
  assert.equal(otherProblems({ verdict: '回到网页旧版本测 web agent', points: ['TimeWarp：回访网页旧版本测 web agent', 'TimeTraj：用计划蒸馏做标注', '视觉语言模型鲁棒性研究', '爱发帖调侃 LaTeX 页数限制'] }, true).length, 0);
});

// 11-30: the eval searched every event (no reach) and 3 of 10 NeurIPS subjects were AIE Shanghai people and sims
test('the eval searches the people the viewer would reach, in their event (or the one named), as a live search does', async () => {
  const adm = readFileSync(new URL('../../relink-relay/live/admin-tools-http-routes.js', import.meta.url), 'utf8');
  const r = adm.slice(adm.indexOf("id: 'admin.card-eval.post'"), adm.indexOf("const ms = (f.material"));
  assert.match(r, /const ns = await nodeState\(env\), evs = b\.node \? \[String\(b\.node\)\] : me \? eventsOf\(ns, me\) : \[\];/);
  assert.match(r, /\.\.\.reach \? \{ flags: \{ reach: reach\.findReach \|\| reach \} \} : \{\}/);
  assert.match(adm, /import \{ reachFor, nodeState, eventsOf, NODE_DEFAULT \} from '\.\/network\/scope\.js';/);
});

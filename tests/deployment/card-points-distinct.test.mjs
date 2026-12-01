import './log-test-context.mjs';
// 11-28, the user on the point-4 report: "有人的信息就写人，没有就写工作，没啥问题，但四个点尽量不要重复。对技术的描述要具体".
// The rule is v2 of the card prompt (the eval's fix column until the user's go); a model reads the points for repeats and
// unspecific work, and one repair is asked with what it found.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARD_OTHER_SYS, POINTS_RULE, POINTS_CHECK_SYS, pointsProblem } from '../../relink-relay/live/instant/card-data.js';

test('v2 adds the rule; the live prompt does not have it yet', () => {
  for (const zh of [true, false]) {
    assert.ok(CARD_OTHER_SYS('work', zh, true, true).includes(POINTS_RULE));
    assert.ok(!CARD_OTHER_SYS('work', zh, true).includes(POINTS_RULE));
  }
  assert.match(POINTS_RULE, /never repeat each other: each says a different thing/); assert.match(POINTS_RULE, /the headline may sum up the first point/);
  assert.match(POINTS_CHECK_SYS, /a first point on what the headline names is not a repeat/);
  assert.match(POINTS_RULE, /the system, method or dataset by its name, what it does, and a result or number with its condition/);
  assert.match(POINTS_RULE, /nothing about them outside work, not even how they talk, the fourth is one more work point/);
  assert.match(POINTS_CHECK_SYS, /repeats/); assert.match(POINTS_CHECK_SYS, /never vague here/);
});

test('the check names repeated and vague points by number and asks one repair; nothing found, nothing asked', async () => {
  const j = { verdict: 'Memory that routes by budget', points: ['BudgetMem: routes memory by budget', 'Routes agent memory under a budget', 'Works on LLM agents', 'Runs marathons'] };
  let seen = '';
  const r = await pointsProblem(async (u) => (seen = u, { repeats: [{ n: 2, why: 'same as 1' }, { n: 9, why: 'out of range' }], vague: [{ n: 3, why: 'no system named' }] }), j, false);
  assert.match(seen, /Headline: Memory that routes by budget/); assert.match(seen, /4\. Runs marathons/);
  assert.deepEqual(r.repeats.map((v) => v.n), [2]); assert.deepEqual(r.vague.map((v) => v.n), [3]);
  assert.match(r.fix, /these points repeat: 2 "Routes agent memory/);
  assert.match(r.fix, /fold what each adds into the earlier point it repeats/); assert.match(r.fix, /the first one above all/); assert.match(r.fix, /not specific: 3 "Works on LLM agents"/); assert.match(r.fix, /10-15 words/);
  assert.equal((await pointsProblem(async () => ({ repeats: [], vague: [] }), j, true)).fix, '');
  assert.equal((await pointsProblem(async () => { throw new Error('down'); }, j, true)).fix, '');
  let asked = 0;
  assert.equal((await pointsProblem(async () => (asked++, {}), { points: [] }, true)).fix, ''); assert.equal(asked, 0);
});

test('only the test-gated eval writes with v2 and reads the points; the live writer is unchanged', () => {
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  const adm = readFileSync(new URL('../../relink-relay/live/admin-tools-http-routes.js', import.meta.url), 'utf8');
  assert.ok(src.includes('{ role: "system", content: CARD_OTHER_SYS(kind, zh, !!viewer) }'));
  assert.ok(!/pointsProblem\(/.test(src));
  const gate = adm.indexOf('if (env.RELAY_ENV !== "staging") return json({ error: "test_only" }, 403);');
  assert.ok(gate > 0 && gate < adm.indexOf('CARD_OTHER_SYS("work", zh, !!viewer, true), user, "card-eval-fix"'));
  assert.ok(gate < adm.indexOf('pointsProblem(ask,'));
});

import './log-test-context.mjs';
// 11-28: the card's last point is the person (the user, 11-27: "最后这个点…还是得要有吧，毕竟是推荐一个人"); on 6 of 6 staging
// cards the writer put work there. Eval only for now: /admin/card-eval's "fix" column; the live card is unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARD_OTHER_SYS, lifeMaterial, personPointProblem } from '../../relink-relay/live/instant/card-data.js';

const ch = { text: 'WORK: memory systems\nBEYOND RESEARCH: Homepage motto "Done is better than perfect".\nAT THEIR EVENT: looking for collaborators\nVOICE: warm, upbeat\nPERSONAL_ZH: x', personal: { evidence: '' } };

test('their non-work material: the BEYOND RESEARCH and VOICE sections, nothing of the work', () => {
  const m = lifeMaterial(ch);
  assert.match(m, /Done is better than perfect/); assert.match(m, /warm, upbeat/);
  assert.doesNotMatch(m, /memory systems|collaborators/);
  assert.equal(lifeMaterial(null), '');
});

test('repaired only when the last point is work and their material says something about them; never padded', async () => {
  const pts = ['a', 'b', 'c', 'BudgetMem routing'];
  const p = await personPointProblem(async () => ({ about_person: false, detail: 'motto "Done is better than perfect"' }), pts, ch, false);
  assert.match(p, /is about their work, not the person/); assert.match(p, /Done is better than perfect/);
  assert.equal(await personPointProblem(async () => ({ about_person: true, detail: 'x' }), pts, ch, false), '');
  assert.equal(await personPointProblem(async () => ({ about_person: false, detail: '' }), pts, ch, false), '', 'nothing outside work: left as written');
  assert.equal(await personPointProblem(async () => { throw new Error('down'); }, pts, ch, false), '');
  let asked = 0;
  assert.equal(await personPointProblem(async () => (asked++, {}), pts, { text: 'WORK: only work' }, false), '');
  assert.equal(asked, 0, 'no material: not even asked');
});

test('no character file: the material the card was written from is checked instead', async () => {
  let seen = '';
  const p = await personPointProblem(async (u) => (seen = u, { about_person: false, detail: 'writes small data-analysis blog posts' }), ['a', 'b', 'c', 'OpenEuroLLM team lead'], null, true, 'From their own material:\nBlog: small data-analysis posts');
  assert.match(seen, /small data-analysis posts/); assert.match(p, /blog posts/); assert.match(p, /16-26 Chinese characters/);
  let asked = 0;
  assert.equal(await personPointProblem(async () => (asked++, {}), ['a', 'b', 'c', 'd'], null, true, '  '), '');
  assert.equal(asked, 0);
});

test('a person point may be what they state about where they come from; never a guess (11-28)', async () => {
  const { PERSON_CHECK_SYS } = await import('../../relink-relay/live/instant/card-data.js');
  assert.match(PERSON_CHECK_SYS, /grew up in/);
  assert.match(PERSON_CHECK_SYS, /Never guess or infer/);
});

test('the live card never calls the person check (dropped 11-28: no gain in three rounds)', () => {
  assert.match(CARD_OTHER_SYS('work', true, true), /exactly 4 points about this person/);
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  const adm = readFileSync(new URL('../../relink-relay/live/admin-tools-http-routes.js', import.meta.url), 'utf8');
  assert.ok(!/personPointProblem\(/.test(src) && !/personPointProblem\(/.test(adm));
});

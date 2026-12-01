import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractItems, srcKind, visibilityOf, materialBlock, DIMS, LORA_DIMS, QUERY_ONLY_DIMS, QUIET_DIMS, EXTRACT_SYS } from '../../relink-relay/live/context/person-items.js';

// 11-26, the user: "你每个人的每一类维度，都要能indexing到" — items per dimension, each quoted from its own source
const SRC = [
  { label: 'CV (portal)', url: '', text: 'Kai Yun. PhD student at MIT. Seeking internship summer 2027. kai@mit.edu' },
  { label: 'Personal homepage', url: 'https://kaiyun717.github.io', text: 'I work on safe control theory and performant robot learning. Outside of school, I do kendo, scuba diving, and rock climbing.' },
  { label: 'GitHub profile', url: 'https://github.com/kaiyun717', text: 'PS2-RL: safe RL for humanoids in Isaac Lab.' },
];
const fake = (items) => async () => ({ items });

test('an unreadable extraction cannot be forwarded as a successful empty profile', async () => {
  for (const response of [null, {}, { items: null }, { items: {} }, { error: 'model unavailable', items: [] }]) {
    await assert.rejects(extractItems({ handle: 'rowan' }, SRC, async () => response), /items/);
  }
  const empty = await extractItems({ handle: 'rowan' }, SRC, fake([]));
  assert.deepEqual(empty, { items: [], dropped: 0, used: SRC.length });
});

test('an extraction with only unverified items reports failure, while an excluded CV intent gives a valid empty result', async () => {
  const shared = 'I build robots. '.repeat(10);
  const person = { handle: 'rowan' }, source = [{ label: 'Homepage', text: shared + 'I design robot arms.' }];
  for (const candidate of [
    { dim: 'interest', text: {}, q: 'I build robots.', src: 1 },
    { dim: 'interest', text: 'hiking', q: 'I go hiking.', src: 1 },
    { dim: 'interest', text: 'hiking', q: shared + 'I go hiking.', src: 1 },
  ]) {
    await assert.rejects(extractItems(person, source, fake([candidate])), /items/);
  }
  const cv = await extractItems(person, SRC, fake([
    { dim: 'intent', text: 'Internship', q: 'Seeking internship summer 2027', src: 3 },
  ]));
  assert.deepEqual(cv, { items: [], dropped: 1, used: SRC.length });
});

test('items keep only quotes found in their source, with kind, visibility and a source hash', async () => {
  const r = await extractItems({ handle: 'kaiyun-a519306', name: 'Kai Yun' }, SRC, fake([
    { dim: 'taste', text: 'Rock climbing', q: 'I do kendo, scuba diving, and rock climbing', src: 'S1' },
    { dim: 'interest', text: 'Safe control theory', q: 'I work on safe control theory', src: 1 },
    { dim: 'taste', text: 'Surfing', q: 'I love surfing', src: 1 },                     // not in the source: dropped
    { dim: 'intent', text: 'Internship 2027', q: 'Seeking internship summer 2027', src: 3 }, // from the CV: never
    { dim: 'race', text: 'x', q: 'PhD student at MIT', src: 3 },                          // not a dimension
    { dim: 'project', text: 'PS2-RL', q: 'PS2-RL: safe RL for humanoids', src: 2 },
  ]));
  assert.deepEqual(r.items.map((i) => `${i.dim}:${i.src_kind}:${i.visibility}`), ['taste:homepage:public', 'interest:homepage:public', 'project:github:public']);
  assert.equal(r.dropped, 3);
  assert.match(r.items[0].src_hash, /^[0-9a-f]{12}$/);
});

test('own pages go before the CV; e-mails never reach the model; a CV is search-only', () => {
  const { text, used } = materialBlock(SRC);
  assert.deepEqual(used.map((s) => s.kind), ['homepage', 'github', 'cv']);
  assert.ok(!text.includes('kai@mit.edu') && text.includes('[CV]'));
  assert.equal(visibilityOf('cv'), 'search_only');
  assert.equal(srcKind({ url: 'https://x.com/kai' }), 'x');
  assert.equal(srcKind({ url: 'https://www.xiaohongshu.com/user/1' }), 'xhs');
  assert.ok(!('race' in DIMS));
  for (const d of LORA_DIMS) assert.ok(d in DIMS, `the LoRA card's ${d} is a dimension of its own`);
});

// 11-26, the user: "就用sonnet 这是关键。然后提取本身不能推断"
test('the extraction is Sonnet by default and forbids inference in its own words', async () => {
  const { EXTRACT_SYS } = await import('../../relink-relay/live/context/person-items.js');
  assert.ok(EXTRACT_SYS.includes('NO INFERENCE') && /no language from a name, a city or a country/.test(EXTRACT_SYS) && /without he, she, his or her/.test(EXTRACT_SYS));
});

test('an item keeps the date its source states, in YYYY[-MM[-DD]] only', async () => {
  const r = await extractItems({ handle: 'k' }, SRC, fake([
    { dim: 'project', text: 'PS2-RL', q: 'PS2-RL: safe RL for humanoids', src: 2, date: '2026-09' },
    { dim: 'interest', text: 'Safe control', q: 'I work on safe control theory', src: 1, date: 'last year' },
  ]));
  assert.deepEqual(r.items.map((i) => i.date), ['2026-09', null]);
});

// 11-26, the user: scores are certificates, kept for a query that asks, never a matching point
test('scores and certificates are a query-only credential dimension, split from the language they score', async () => {
  assert.ok('credential' in DIMS);
  assert.deepEqual(QUERY_ONLY_DIMS, ['credential']);
  for (const d of QUERY_ONLY_DIMS) assert.ok(!LORA_DIMS.includes(d));
  assert.ok(!/Never:[^\n]*(GPA|test scores)/.test(EXTRACT_SYS));
  const src = [{ label: 'Personal homepage', url: 'https://x.dev', text: 'I am fluent in English (TOEFL 112) and Mandarin.' }];
  const r = await extractItems({ handle: 'simkai', name: 'Sim Kai' }, src, fake([
    { dim: 'language', text: 'Fluent in English', q: 'fluent in English', src: 1 },
    { dim: 'credential', text: 'TOEFL 112', q: 'TOEFL 112', src: 1 },
  ]));
  const items = r.items || r;
  assert.deepEqual(items.map((i) => i.dim).sort(), ['credential', 'language']);
});

// 11-26, the user: red flags are added, quietly
test('what someone says they do not accept is a quiet avoid dimension, from an explicit no only', () => {
  assert.ok('avoid' in DIMS);
  assert.deepEqual(QUIET_DIMS, ['avoid']);
  for (const d of QUIET_DIMS) assert.ok(!LORA_DIMS.includes(d) && !QUERY_ONLY_DIMS.includes(d));
  assert.match(EXTRACT_SYS, /avoid only from their own explicit "no"/);
});

// 11-26, the user picked awards as matchable: degrees go to experience, awards to award, credential keeps scores only
test('awards are their own matchable dimension; degrees are experience; credential is scores and certificates only', () => {
  assert.ok('award' in DIMS);
  assert.ok(!QUERY_ONLY_DIMS.includes('award') && !QUIET_DIMS.includes('award'));
  assert.match(DIMS.experience, /degree/);
  assert.match(DIMS.credential, /never a degree/);
});

test('every extracted dimension is one the index writer keeps', async () => {
  const { DIMS: WRITER } = await import('../../relink-relay/live/network/people-index.js');
  for (const d of Object.keys(DIMS)) assert.ok(WRITER.includes(d), `the writer drops ${d}`);
});

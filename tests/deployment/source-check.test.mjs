import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { agent as harnessAgent } from './support/person-agent-harness.mjs';

// 11-26, found in PR #70 by tomqiaozc and PR #69 by sakuralFA: replaceSource and addSources wrote the source index without a source's
// "check" (a question for its owner, e.g. "is this LinkedIn yours?"). After a social refresh the next catalogue had no
// check on it, so material the person never confirmed was open to every "all" grant. The class runs from its own
// source over SQLite, as in material-ingest.test.mjs; the catalogue model is a stub.
const llmJSON = async (env, messages) => ({ items: [...messages[1].content.matchAll(/^(C\d+) \|/gm)].map((m) => ({ id: m[1], title: m[1], kind: 'page', keywords: [], takeaway: '' })) });
const agent = async (t) => { const { a, kv } = await harnessAgent(t, { deps: { llmJSON } }); return { a, kv }; };
const ASK = 'Is this LinkedIn yours?';
const src = (label, text, id, extra = {}) => ({ id, label, url: 'https://example.org/' + label, text, ...extra });
const open = async (a) => [...(await a.grantKeys({ level: 'all' })) || ['everything']].sort();

test('a social refresh keeps an unconfirmed source unconfirmed for "all" grants', async (t) => {
  const { a, kv } = await agent(t);
  await a.ingest({ name: 'Person', handle: 'person', event: 'Event', sources: [src('home', 'Own page.', 'S1'), src('linkedin', 'Posts.', 'S2', { check: ASK })] });
  await a.catalog(true);
  assert.deepEqual(await open(a), ['S1|https://example.org/home']);
  // the refresh sends the new snapshot without the question
  assert.equal((await a.replaceSource({ label: 'linkedin', url: 'https://example.org/linkedin', text: 'Newer posts.' })).replaced, true);
  assert.equal(kv.get('profile').sourceIndex.find((s) => s.id === 'S2').check, ASK);
  await a.catalog(true);
  assert.deepEqual(await open(a), ['S1|https://example.org/home']);
  // a refresh that brings its own question for a new source keeps that too
  await a.replaceSource({ label: 'x', url: 'https://example.org/x', text: 'X posts.', check: 'Is this X account yours?' });
  assert.equal(kv.get('profile').sourceIndex.find((s) => s.label === 'x').check, 'Is this X account yours?');
});

test('added sources keep their question; sources without one stay open', async (t) => {
  const { a } = await agent(t);
  await a.ingest({ name: 'Person', handle: 'person', event: 'Event', sources: [src('home', 'Own page.', 'S1')] });
  assert.deepEqual((await a.addSources([src('cv', 'CV text.'), src('slides', 'Maybe theirs.', undefined, { check: ASK })])).ids, ['S2', 'S3']);
  await a.catalog(true);
  assert.deepEqual(await open(a), ['S1|https://example.org/home', 'S2|https://example.org/cv']);
});

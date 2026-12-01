import test from 'node:test';
import assert from 'node:assert/strict';
import { embedDocs } from '../../relink-relay/live/embedding.js';
import { chunkSource } from '../../relink-relay/live/context/sources.js';

// 11-25, networking on staging: 19 bots could never be indexed whole; every rewrite came back short by the same pieces.
// Each such piece held half of a character pair (a lone surrogate): a long paragraph is cut every 1,050 characters, and
// a cut through an emoji or a maths letter leaves one half at the end of a piece or the start of the next. That is not
// valid text, and the embedding call failed for the piece every time.
const lone = (t) => (t.match(/[\uD800-\uDFFF]/gu) || []).length;

test('a piece cut through a character pair is embedded: the lone half never reaches the model', async () => {
  // a paragraph whose 1,200th character is the first half of 𝑥 (U+1D465)
  const para = 'a'.repeat(1199) + '\u{1D465}' + ' tail words '.repeat(40);
  const pieces = chunkSource({ id: 'S1', label: 'paper', url: 'https://example.org', text: para }, 'Person');
  assert.ok(pieces.some((p) => lone(p.text) > 0), 'the chunker does leave a lone half here');
  const seen = [];
  const env = { AI: { run: async (model, body) => { for (const t of body.documents) { if (lone(t)) throw new Error('invalid text'); seen.push(t); } return { data: body.documents.map(() => [0.1, 0.2]) }; } } };
  const vecs = await embedDocs(env, pieces.map((p) => p.text));
  assert.equal(vecs.length, pieces.length);
  assert.ok(vecs.every((v) => v.length === 2), 'every piece got its vector');
  assert.equal(seen.length, pieces.length);
  assert.ok(seen.every((t) => !lone(t) && !/[\u{10000}-\u{10FFFF}]/u.test(t)));
  // the words on both sides of the cut are still there
  assert.ok(seen[0].endsWith('a'.repeat(50)) && seen.some((t) => t.includes('tail words')));
});

test('whole pairs are taken out as before, plain text is untouched', async () => {
  const got = [];
  const env = { AI: { run: async (m, body) => { got.push(...body.documents); return { data: body.documents.map(() => [1]) }; } } };
  await embedDocs(env, ['plain 中文 text', 'emoji \u{1F600} gone', 'lone \uD83D half and \uDE00 half']);
  assert.deepEqual(got, ['plain 中文 text', 'emoji  gone', 'lone  half and  half']);
});

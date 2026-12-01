import test from 'node:test';
import assert from 'node:assert/strict';
import { generateAnswer } from '../../relink-relay/live/context/answer.js';

const profile = { handle: 'fixture', name: 'Fixture', sourceIndex: [{ id: 'S1', label: 'Paper' }] };

test('a streamed personal answer looks up once, starts a fresh paragraph pass and saves one document', async () => {
  const requests = [], lookups = [], sent = [], saved = new Map();
  const result = await generateAnswer({
    profile, files: { put(key, value, options) { saved.set(key, { ...JSON.parse(value), options }); } },
    question: 'What was written?', history: [{ role: 'user', content: 'About the paper.' }], markup: true,
    onPara: (part) => sent.push(part),
    systemPrompt: (_more, extras = '') => 'Fixture prompt.' + extras,
    lookup: async (target) => {
      lookups.push(target);
      return { label: 'Paper', text: 'A synthetic source paragraph.' };
    },
    complete: async (messages, emit) => {
      requests.push(messages);
      const reply = requests.length === 1 ? 'First line.\n\n[[LOOKUP: C1]]'
        : 'Answer [S1].\n\n[[MD: Notes]]Synthetic notes.[[/MD]]\n\n[[DRAW: fixture picture]]';
      await emit(reply, true);
      return reply;
    },
  });
  assert.deepEqual(lookups, ['C1']);
  assert.equal(requests.length, 2);
  assert.match(requests[1][0].content, /A synthetic source paragraph/);
  assert.deepEqual(requests[1].slice(1), [
    { role: 'user', content: 'About the paper.' }, { role: 'user', content: 'What was written?' },
  ]);
  assert.equal(sent[0], 'First line.');
  assert.equal(sent[1], 'Answer.');
  assert.equal(result.docs.length, 1);
  const doc = result.docs[0];
  assert.ok(sent[2].includes(doc.url));
  assert.equal(sent.length, 3);
  assert.equal(saved.size, 1);
  assert.equal(saved.get('doc:' + doc.id).md, 'Synthetic notes.');
  assert.equal(saved.get('doc:' + doc.id).handle, profile.handle);
  assert.deepEqual(result.lookup, [{ target: 'C1', found: true }]);
  assert.deepEqual(result.citations, profile.sourceIndex);
  assert.deepEqual(result.draws, ['fixture picture']);
  assert.ok(result.answer.includes(doc.url));
  assert.doesNotMatch(result.answer, /\[\[(?:MD|DRAW|LOOKUP)|Synthetic notes/);
});

test('an unavailable lookup is reported to the next model pass and its answer still returns without streaming', async () => {
  const prompts = [];
  const result = await generateAnswer({
    profile, question: 'A missing source?', history: [],
    systemPrompt: (_more, extras = '') => extras,
    lookup: async () => { throw new Error('fixture unavailable'); },
    complete: async (messages, emit) => {
      assert.equal(emit, null);
      prompts.push(messages[0].content);
      return prompts.length === 1 ? '[[LOOKUP: C2]]' : 'No matching source.';
    },
  });
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /found nothing/);
  assert.equal(result.answer, 'No matching source.');
  assert.deepEqual(result.lookup, [{ target: 'C2', found: false }]);
});

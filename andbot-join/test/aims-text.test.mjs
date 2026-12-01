import test from 'node:test';
import assert from 'node:assert/strict';
import { aimsText } from '../aims.js';

// the relay cuts a source at "#" headings and blank lines and drops a piece under 40 characters once the source has
// one (11-02: qinye's bot kept only the opening line of "## 兴趣\n- RAG 研究与应用"); the list is one paragraph
test('aims text is one paragraph that keeps every item', () => {
  const one = aimsText([{ id: 'a2', k: 'interest', t: 'RAG 研究与应用', q: 'RAG 研究与应用', note: '' }], true);
  assert.ok(!/^#/m.test(one), 'no heading');
  assert.ok(!/\n\s*\n/.test(one), 'no blank line');
  assert.match(one, /RAG 研究与应用/);
  assert.doesNotMatch(one, /这次想达成：/, 'an empty group is left out');
  assert.doesNotMatch(one, /限定/, 'no line about notes when there is none');
  assert.doesNotMatch(one, /原话/, 'their words are not repeated when they are the line');

  const many = aimsText([
    { k: 'intent', t: '找做评测的合作者', q: '想找人一起做 RAG 评测' },
    { k: 'taste', t: '咖啡', q: '咖啡', note: '有交集才说' },
  ], true);
  assert.match(many, /这次想达成：\n- 找做评测的合作者　原话：「想找人一起做 RAG 评测」/);
  assert.match(many, /- 咖啡（有交集才说）/);
  assert.match(many, /括号里是本人加的限定/);

  const en = aimsText([{ k: 'intent', t: 'meet eval people', q: 'I want to meet people doing evals' }], false);
  assert.match(en, /This time:\n- meet eval people \(their words: "I want to meet people doing evals"\)/);
  assert.equal(aimsText([], true), '');
});

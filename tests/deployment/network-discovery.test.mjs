import test from 'node:test';
import assert from 'node:assert/strict';
import { entryPacked } from '../../relink-relay/live/dir-store.js';
import { discoveryFixture } from './support/discovery.mjs';

const people = [
  { handle: 'ann', name: 'Ann', vec: [1, 0] },
  entryPacked({ handle: 'bo', name: 'Bo', vec: [0, 1] }),
];
const matches = people.map(({ handle }) => ({ handle, fit: 'strong', why: 'Shared work' }));

for (const [lang, pattern] of [['en', /English/], ['zh-Hant', /繁體中文/]]) {
  test(`streamed search in ${lang} emits the intro and ranked people once, even when the second pitch finishes first`, async () => {
    const pitches = [], parts = [], statuses = [];
    const secondFinished = Promise.withResolvers();
    const fixture = discoveryFixture(people, {
      embed: () => [0, 1],
      async stream(_, messages, n, onText) {
        assert.match(messages[1].content.split('Write intro and every "why" in ')[1], pattern);
        const fragments = [
          '{"specific":true,"intro":"Intro","matches":[' + JSON.stringify(matches[0]),
          ',' + JSON.stringify(matches[1]) + ']}',
        ];
        await onText(fragments[0]);
        await onText(fragments.join(''));
        return fragments.join('');
      },
    });
    const result = await fixture.search({
      query: 'systems', lang,
      onPart: async (line, handle) => parts.push([line, handle]),
      onStatus: (status) => statuses.push(status),
      deep: async (handle) => {
        if (handle === 'ann') await secondFinished.promise;
        else secondFinished.resolve();
        pitches.push(handle);
        return 'Pitch for ' + handle;
      },
    });
    assert.deepEqual(pitches, ['bo', 'ann']);
    assert.deepEqual(parts, [['Intro', undefined], ['1. Ann\nPitch for ann', 'ann'], ['2. Bo\nPitch for bo', 'bo']]);
    assert.deepEqual(result.matches.map(({ handle }) => handle), ['ann', 'bo']);
    assert.deepEqual(result.shortlist.map(({ handle }) => handle), ['bo', 'ann'], 'legacy and packed directory vectors are ranked together');
    assert.equal(statuses.length, 2);
    assert.match(statuses[0], lang === 'en' ? /Read 2 profiles/ : /读了 2 位/);
  });
}

test('quiet discovery starts one card per selected person and ignores duplicate streamed matches', async () => {
  const cards = [], parts = [];
  const raw = JSON.stringify({ specific: false, intro: 'Intro', matches: [matches[0], matches[0], matches[1]] });
  const { search } = discoveryFixture(people, { stream: async (_, messages, n, onText) => {
    await onText(raw); await onText(raw); return raw;
  } });
  const result = await search({ query: 'systems', quiet: true, onPart: (line) => parts.push(line), onMatch: (material, i) => cards.push([material.handle, i]) });
  assert.deepEqual(cards, [['ann', 0], ['bo', 1]]);
  assert.deepEqual(parts, ['Intro']);
  assert.deepEqual(result.material.map(({ handle }) => handle), ['ann', 'bo']);
});

import { discoveryFixture } from './support/discovery.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// NeurIPS is its own network (relink-relay/live/index.js, 11-03, the user: "这套东西要隔离掉。千万别混了"), and with cards the
// text above them is short ("few people 时候表达更简洁简短，长的内容留到真人卡片上详细看").
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8'), entrySrc = src;
const neurips = 'neurips-2026', aie = 'aie-shanghai-2026';

test('the picker receives NeurIPS information only when the asker shares it, and requests a short card intro', async () => {
  const person = { handle: 'guest', name: 'Guest', city: 'Paris' };
  const { search, prompts } = discoveryFixture([person], {
    values: { 'dir:extra': { guest: { seeks: [{ topic: 'private-topic' }] } } },
  });
  for (const event of [aie, neurips]) {
    const reach = {
      names: [event], asker: { events: [event] }, pool: [person],
      grants: { guest: { level: 'summary', shared: [event] } },
    };
    await search({ query: 'systems', quiet: true, flags: { reach } });
  }
  assert.doesNotMatch(prompts[0][1].content, /private-topic|conference city: Paris/);
  assert.doesNotMatch(prompts[0][0].content, /is the NeurIPS venue where they present/);
  assert.match(prompts[0][0].content, /intro is one short sentence/);
  assert.match(prompts[1][1].content, /conference city: Paris/);
  assert.match(prompts[1][1].content, /private-topic/);
  assert.match(prompts[1][0].content, /is the NeurIPS venue where they present/);
});

test('a person\'s own card material names their event, not NeurIPS', () => {
  // the card code lives in context/person-cards.js since 11-29, beside what stays in the entry
  const src = [entrySrc, readFileSync(new URL('../../relink-relay/live/context/person-cards.js', import.meta.url), 'utf8')].join('\n');
  assert.ok(!src.includes('AT NEURIPS:'));
  assert.ok(!src.includes('"Introduce this person to someone at NeurIPS."'));
  // their own event, from cardEvent (focusLabel), which also keeps NeurIPS's looking-for and venue city to NeurIPS people
  assert.match(src, /Introduce this person to someone at \$\{ev \|\| "the event"\}/);
  assert.match(src, /const ce = await cardEvent\(env, h, prof, extra\), ev = ce\.ev;/);
  assert.ok(!src.includes('`${answer}\\n\\nNeurIPS 2026: ${prof.focus}`'));
});

// neu.rip: a stranger on someone's address sees that person's LoRA as the film, not the badge grid (11-27, the user on
// yusen.neu.rip: "这里的 card 也应该是动画啊"); only their public facets (the worker gives no intent to visitors).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
test('the film reads the owner when the viewer is a visitor', () => {
  assert.match(page, /function lfWho\(\)\{ return ME\.visitor \? \{ f: ME\.ownerFacets/);
  assert.match(page, /var W0 = lfWho\(\), f = W0\.f,/);
});
test('the visitor welcome plays the film and names neu.rip', () => {
  const i = page.indexOf('function visitorWelcome('), f = page.slice(i, page.indexOf('\n  }\n', i));
  assert.match(f, /class="lfilm" data-lfilm/); assert.match(f, /lfStart\(\)/); assert.doesNotMatch(f, /NeurIPS 2026/);
});

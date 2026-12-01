// neu.rip for someone with a card (11-27, the user on yusen.neu.rip): the card, then joining from an IM; once an IM is
// picked, the next step is a card of their cluster and Knock; Vibe (and Knock until then) sit folded under How it works.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
test('the card, then the IM step, then the folded rows; no Cluster + Knock card of its own (11-27)', () => {
  assert.match(page, /add\(stepOne\(\), 'msg in quick'\);(?: lfStart\(\);)? if \(!imDone\(\)\) imOnce\(\); else if \(confirmed\(\) && !ME\.facets\) pushCards\(\); howOnce\(\);/);
  assert.match(page, /function nextOnce\(\)\{ var n = feed\.querySelector\('\.msg\.nextc'\); if \(n\) n\.remove\(\); return; \}/);
});
test('Vibe is off the card and folded in its own row', () => {
  const one = page.slice(page.indexOf('function stepOne()'), page.indexOf('function stepOne()') + 6000);
  assert.doesNotMatch(one, /h \+= evHtml\(\);/);
  const how = page.slice(page.indexOf('function howHtml()'), page.indexOf('function howOnce()'));
  assert.match(how, /<details class="hw3"/); assert.match(how, /evHtml\(\)/); assert.match(how, /knocks\(\)/);
});
test('the next card is their cluster, everyone suggested counted, and Knock', () => {
  const nx = page.slice(page.indexOf('function nextCard()'), page.indexOf('function knockChips('));
  assert.match(nx, /Cluster/); assert.match(nx, /data-to=/); assert.match(nx, /data-tab="todo"/); assert.match(nx, /Knock/);
});

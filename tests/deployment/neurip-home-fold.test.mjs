// neu.rip home for someone with a card (11-27, the user): three folded rows (Why you might like, How it works, Knock people),
// Knock out of the octopus menu (Context and Cluster only, Cluster with more room) and into the + under Mutual.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
const fn = (name) => { const i = page.indexOf('function ' + name + '('); return page.slice(i, page.indexOf('\n  }', i) + 4); };
test('folded rows, none open: Vibe, Knock someone, Connectors; no How it works (11-27)', () => {
  const h = fn('howHtml');
  for (const k of ["'vibe'", "'knock'"]) assert.ok(h.includes("row(" + k), k);
  assert.ok(!h.includes("row('how'"));
  assert.ok(h.includes('data-hwctx'));
  assert.doesNotMatch(h, /<details[^>]* open/);
});
test('the octopus menu has no Knock row and shows more people', () => {
  const st = fn('stackHtml');
  assert.match(st, /var kc = \[\];/); assert.match(st, /list\.slice\(0, 16\)/);
});
test('Knock sits in the + under Mutual, and its explanatory line is gone', () => {
  const ps = fn('plusSheet');
  assert.doesNotMatch(ps, /'<div class="hk">Knock<\/div>'/);   // 11-27: Summon a cluster says it
  assert.doesNotMatch(ps, /想发起点什么/);
});

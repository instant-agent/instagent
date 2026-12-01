import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');

// 11-25, the user picked "A · one filter row, All first": All, Knocks, Mutuals, Suggested | Events
test('Mutual has one chip row with All first and Events apart', () => {
  const land = html.slice(html.indexOf('  function landHtml(all){'), html.indexOf('    return h;\n  }\n', html.indexOf('  function landHtml(all){')));
  assert.match(land, /\['all', L\('全部', 'All'\)/);
  const cats = land.match(/var CATS = \[[^\n]+/)[0];
  assert.deepEqual([...cats.matchAll(/\['(\w+)', L\(/g)].map((m) => m[1]), ['all', 'wait', 'open', 'look', 'ev'], 'All first, Events last');
  assert.match(land, /c\[0\] === 'ev' \? '<i class="sep"><\/i>'/);
  // All shows people, then the events and tables
  assert.ok(land.indexOf("L('人', 'People')") < land.indexOf("L('Cluster', 'Clusters')) + ' <b>'"));
  assert.match(html, /if \(b\.dataset\.mcat\) \{ NETCAT = b\.dataset\.mcat === 'all' \? '' : b\.dataset\.mcat;/);
  assert.doesNotMatch(html, /class="mentry"/);
});

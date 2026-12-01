// neu.rip: an open person card has something to do under it (11-27, the user on the walk report: "卡片展开之后应该有一个操作
// 空间…点开完整卡片之后下面就是空的，在网页里没法交互"): Knock and Later, acting in place through the relay's own /conn/act.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
test('the open card carries an action area that follows the card in view', () => {
  assert.match(page, /<div class="pcact" id="pcact"><\/div>/);
  assert.match(page, /if \(PCNOW && PCNOW\.at !== n\) \{\s*(?:window\.nrUi\?\.\('pcviewer\.swipe',\s*\{[^}]*\}\);\s*)?PCNOW\.at = n;\s*pcActPaint\(\);\s*\}/);
});
test('Knock and Later are the relay\'s want and skip; Later can be undone', () => {
  assert.match(page, /connAct\(\{ handle: b\.dataset\.pcknock, act: 'want' \}\)\.then\(pcActPaint\)/);
  assert.match(page, /connAct\(\{ handle: b\.dataset\.pclater, act: 'skip' \}\)\.then\(pcActPaint\)/);
  assert.match(page, /connAct\(\{ handle: b\.dataset\.pcundo, act: 'skip', on: false \}\)/);
  assert.match(page, /b\.act === 'skip' && b\.on !== false && b\.handle/);
});
test('the area shows what already happened with that person', () => {
  const st = page.slice(page.indexOf('function pcState('), page.indexOf('function pcActPaint('));
  for (const k of ["'open'", "'in'", "'sent'", "'later'"]) assert.ok(st.includes(k), k);
});

// neu.rip: the welcome above a prepared card, in the user's own words (11-27), and the card's button "Review & Curate".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
test('a prepared card is welcomed in the user\'s words', () => {
  const one = page.slice(page.indexOf('function stepOne()'), page.indexOf('function stepOne()') + 5000);
  assert.match(one, /it\\u2019s lucky I know a little about you\./);
  assert.match(one, /Let\\u2019s review and build on that\. You always decide what stays between us and with other instagents\./);
  assert.doesNotMatch(one, /gotten to know a bit/);
  assert.match(one, /很幸运我已经对你有一点了解/);
});
test('the card\'s button reads Review & Curate', () => {
  assert.match(page, /esc\(L\('查看与整理', 'Review & Curate'\)\)/);
  assert.doesNotMatch(page, /'Curate context'\)\)/);
});

test('no prepared context: "it\u2019s lucky to be with you" (11-27)', () => {
  const one = page.slice(page.indexOf('function stepOne()'), page.indexOf('function stepOne()') + 6000);
  assert.match(one, /it\\u2019s lucky to be with you\./);
  assert.match(one, /: !hasCtx \? /);
});

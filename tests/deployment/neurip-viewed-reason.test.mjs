// neu.rip Viewed keeps the reason the relay sends (link {zh, en}, or last_source.why), and a suggestion without one does not
// wipe it (11-27, networking on testing's report: Junde Wu's Viewed row said "方向相近" though /api/viewed carried the reason).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
test('a viewed row carries its reason and keeps it when merged with a suggestion', () => {
  const i = page.indexOf('function viewedList('), src = page.slice(i, page.indexOf('\n  }', i) + 4);
  const f = new Function('VW', 'ME', src + ' return viewedList;');
  const VW = [{ handle: 'jdw', name: 'Junde Wu', level: 'shown', link: { zh: '同一个基准', en: 'Same benchmark' }, last_source: { kind: 'search', query: 'q' } },
    { handle: 'b', name: 'B', level: 'shown', last_source: { kind: 'search', query: 'q', why: 'Both free Dec 8' } }];
  const out = f(VW, {})([{ handle: 'jdw', name: 'Junde Wu' }], []);
  const rows = out.groups.flat();
  assert.deepEqual(rows.find((r) => r.handle === 'jdw').link, { zh: '同一个基准', en: 'Same benchmark' });
  assert.equal(rows.find((r) => r.handle === 'b').link.en, 'Both free Dec 8');
});

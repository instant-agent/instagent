// neu.rip: the reply after parts shows what the parts did not (11-27, the Yusen walk rerun: a line held for them went out
// first as a part, and the reply to what they said, "已转达…", was dropped by count as if it were that part)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
test('only paragraphs already shown as a part are left out of the reply', () => {
  const f = page.match(/function paras\(t, into\)\{ (.*?) \}\n/);
  assert.ok(f);
  const paras = new Function('t', 'into', f[1]);
  const restOf = (parts, reply) => { const seen = {}; for (const p of parts) paras(p, seen); return reply.split(/\n{2,}/).map((x) => x.trim()).filter((x) => x && !seen[x]); };
  // a held line, then the turn's own receipt
  assert.deepEqual(restOf(['@simkai\nHi Yusen\n\n(via a network)'], '已转达，Mira 下次来的时候会看到。'), ['已转达，Mira 下次来的时候会看到。']);
  // a search: its parts are the reply's own paragraphs, nothing twice
  assert.deepEqual(restOf(['NeurIPS 2026\n这几位直接在做。', '[[img:/api/d/70da0fd18e16/c0.jpg]]'], '这几位直接在做。\n\n[[img:/api/d/70da0fd18e16/c0.jpg]]\n\n还有 2 位也相关。'), ['还有 2 位也相关。']);
  assert.ok(page.includes("filter(function(x){ return x && !seen[x]; })"));
  assert.ok(!page.includes('.slice(shown)'));
  // every part that is shown, or stands as a grid picture, is marked seen
  assert.equal(page.split('paras(m.text, seen)').length - 1, 1);
});

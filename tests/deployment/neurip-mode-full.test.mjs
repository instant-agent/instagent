// 11-26, the user: "现在neu rip 的mode还是不完整啊，aie的时候mode选项没放全吧": /context's Mode has aie review's three
// groups (finding people, tone, notifications with digest conditions) and the same-institution switch, saved on POST /self
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
const chat = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');

test('Mode: finding people, tone, notifications and the digest conditions, as on aie review', () => {
  assert.match(page, /\['reach', 'active', [^\n]*\['reach', 'quiet', [\s\S]*?\['accept', 'ask', [^\n]*\['accept', 'agent', /);
  for (const [k, vs] of [['mode', ['intro', 'like']], ['notify', ['now', 'digest']]]) assert.match(page, new RegExp("opts\\('" + k + "', \\[\\['" + vs[0] + "'[^\\n]*\\['" + vs[1] + "'"));
  for (const w of ['hour', 'count', 'breaks']) assert.match(page, new RegExp("\\['" + w + "', '"));
  assert.match(page, /data-hideco/);
});

// The save and legacy take_direct response paths are exercised in tests/frontend/context-settings.test.mjs.
test('Mode and chat share the existing finding and institution visibility storage keys', () => {
  assert.match(page, /\breach:\s*'nr-mode'/);
  assert.match(page, /\bhide_co:\s*'nr-hideco'/);
  assert.match(chat, /localStorage\.getItem\('nr-mode'\)/);
  assert.match(chat, /localStorage\.getItem\('nr-hideco'\)/);
});

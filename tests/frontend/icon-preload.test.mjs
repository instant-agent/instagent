import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

// (11-04, the user: "每次加载…上面的图标时，都要闪现一下"): the logo is in the page itself, and the ways-in card waits
// for its icons, fetched and decoded soon after the page opens
const aiePage = new URL('../../relink-onepager/aie-site/site/index.html', import.meta.url);
const needsAieSite = { skip: !existsSync(aiePage) && 'Standalone excludes the AIE event site' };

test('the AIE logo in the header and the input box needs no request', needsAieSite, () => {
  const page = readFileSync(aiePage, 'utf8');
  const srcs = [...page.matchAll(/<img class="(?:logo|to)"[^>]*src="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(srcs.length, 2);
  for (const s of srcs) { assert.match(s, /^data:image\/svg\+xml,/); assert.doesNotMatch(s, /#/); }
});

test('the ways-in card shows once its icons are decoded, never longer than a short wait', needsAieSite, () => {
  const page = readFileSync(aiePage, 'utf8');
  assert.match(page, /function icons\(\)\{/);
  assert.match(page, /setTimeout\(icons, 600\)/);
  assert.match(page, /Promise\.race\(\[icons\(\), new Promise\(function\(r\)\{ setTimeout\(r, 400\); \}\)\]\)/);
  for (const n of ['imessage', 'feishu', 'whatsapp', 'wechat', 'dingtalk', 'claude', 'muse']) assert.ok(page.includes(`'${n}'`), n);
});

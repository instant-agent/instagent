import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');

// a visitor without an invitation keeps Schedule and Papers; Networking, or a chat answered invite_required, shows the
// invitation card in the chat instead of replacing the page (11-24)
test('no whole-page gate for a visitor: the welcome stays, the invitation card comes in the chat', () => {
  assert.match(page, /if \(ME\.gate && !ME\.invited\) \{ seg\.hidden = true; add\(welcomeCard\(\), 'msg in quick'\); if \(!replay\(\)\) feed\.scrollTop = 0; if \(ME\.bad\) gateHere\(true\);/);
  assert.doesNotMatch(page, /document\.getElementById\('form'\)\.hidden = true; seg\.hidden = true; add\(gateCard\(\), 'gate'\)/);
  assert.match(page, /if \(ME\.gate && !ME\.invited && \/\^\(start\|here\|agent\|imessage\|whatsapp\|feishu\|dingtalk\|wechat\)\$\/\.test\(k\)\) \{ if \(!feed\.querySelector\('\.gatein'\)\) gateHere\(\); return; \}/);
  assert.match(page, /if \(j\.error === 'invite_required'\) \{ if \(!ME\.invited\) ME\.gate = true; wait\.remove\(\); bot\('\[\[gate\]\]'\); return; \}/);
  assert.match(page, /\n    setTimeout\(pcLoad, 400\);/);
});

test('Enter reads its own card, and a wrong link is said in that card', () => {
  assert.match(page, /var gi = b\.closest\('\.gf'\)\.querySelector\('input'\)/);
  assert.match(page, /var gc = b\.closest\('\.gatein'\); if \(gc\)/);
});

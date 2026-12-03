import test from 'node:test';
import { personalPrompt } from '../../relink-relay/live/instant/personal-capabilities.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const relay = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('a 公众号 named in setup without a link is read: setup_add takes wechat_account and the relay searches it on Sogou', () => {
  assert.match(personalPrompt(), /- setup_add \{about\?, goals\?, settings\?, links\?: \[urls\], wechat_account\?: name\}/);
  const at = relay.indexOf('if (tool === "setup_add") {\n      // said before they start');
  assert.ok(at > 0);
  const body = relay.slice(at, at + 2000);
  assert.match(body, /a\.wechat_account/);
  assert.match(body, /links\.push\(`https:\/\/weixin\.sogou\.com\/weixin\?type=2&query=\$\{encodeURIComponent\(gzhName\)\}`\)/);
  // the link goes in before "not started and no links" decides to only keep the words
  assert.ok(body.indexOf('gzhName') < body.indexOf('if (!ob.started && !links.length)'));
});

// Feishu and DingTalk choose reply language from system language and message text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clientLang, feishuLang } from '../../relink-relay/live/instant/im-lang.js';

test('a client locale becomes the thread language: zh_CN simplified, zh_TW/HK traditional, anything else English', () => {
  assert.equal(clientLang('zh_CN'), 'zh-Hans-CN');
  assert.equal(clientLang('zh_TW'), 'zh-Hant-TW');
  assert.equal(clientLang('zh-HK'), 'zh-Hant-HK');
  assert.equal(clientLang('en_US'), 'en');
  assert.equal(clientLang('ja_JP'), 'en');
  assert.equal(clientLang(''), null);
});

test("Feishu: the message's user agent locale, or nothing (never the tenant's guess)", () => {
  assert.equal(feishuLang({ user_agent: 'Mozilla/5.0 (Macintosh) Lark/7.30.5 LarkLocale/en_US ttnet SDK-Version/7.30.5' }), 'en');
  assert.equal(feishuLang({ user_agent: 'Mozilla/5.0 Feishu/7.30.5 LarkLocale/zh_CN' }), 'zh-Hans-CN');
  assert.equal(feishuLang({}), null);
});

test('the Feishu inbound sets im.lang, which every channel turns into the thread lang in one place', () => {
  const f = readFileSync(new URL('../../relink-relay/live/instant/feishu-webhook.js', import.meta.url), 'utf8');
  assert.match(f, /const fl = feishuLang\(msg\);\n  if \(fl\) im\.lang = fl;/);
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(src, /if \(im\.lang\) await thread\.setLang\(im\.lang\);/);
  // their own words first: a hello is undecided, and the region (the thread lang) answers it
  assert.match(src, /if \(isHello\(text\)\) return \/\^zh\/\.test\(region \|\| ""\);/);
  assert.match(src, /const own = await this\.ctx\.storage\.get\("lang"\) \|\| null;\n    this\.region = own \|\|/);
});

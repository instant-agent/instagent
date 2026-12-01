// The welcome belongs to the event (11-28): on staging neu.rip's WeChat account greeted a NeurIPS contact with
// "欢迎来到 AI Engineer Shanghai" and AIE's menu, because every welcome path read the one built-in WELCOME.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nodeConf } from '../../relink-relay/live/node-config.js';

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const part = src.slice(src.indexOf('var WELCOME = {'), src.indexOf('var OB_POSTERS ='));
const W = new Function(`${part}\nreturn { WELCOME, welcomeOf, welcomeWx, welcomeWa, welcomeIm, welcomeText };`)();

test('AIE Shanghai keeps its built-in welcome; NeurIPS and the test nodes have none', () => {
  assert.equal(W.welcomeOf(nodeConf('aie-shanghai-2026')), W.WELCOME);
  for (const n of ['neurips-2026', 'sim-lab', 'conn-test', 'some-new-event']) assert.equal(W.welcomeOf(nodeConf(n)), null, n);
});

test('a stored record can give an event its own welcome, and each app renders that one', () => {
  const own = { zh: { head: '👋 这里是 X 大会！有事问我。', items: [['program', '日程', '今天有什么']], web: '打开网页', meetTitle: '认识人', meet: '找同行', start: '开始', reply: '跟我说', view: '查看', tail: '直接问。' }, url: 'https://x.example/' };
  const w = W.welcomeOf(nodeConf('some-new-event', { hello: own }));
  assert.equal(w.zh.head, own.zh.head);
  assert.equal(w.en.head, own.zh.head);
  for (const out of [W.welcomeWx(true, w).head, W.welcomeWa(true, w), W.welcomeIm(true, w), W.welcomeText(true, w)]) { assert.match(out, /X 大会/); assert.doesNotMatch(out, /AI Engineer Shanghai/); }
  assert.deepEqual(W.welcomeWx(true, w).items.at(-1), ['https://x.example/', '🌐 打开网页']);
  assert.ok(W.welcomeWa(true, w).includes('https://x.example/') && !W.welcomeWa(true, w).includes('aie.and.bot'));
  // the record's other "welcome" (example questions) is not the event's hello
  assert.equal(W.welcomeOf(nodeConf('aie-shanghai-2026', { welcome: { examples_zh: ['x'] } })), W.WELCOME);
});

test('every path that says the welcome reads it from the contact\'s event', () => {
  assert.match(src, /welcomeFor\(ch, zh, W\) \{\n    if \(!W\) return "";/);
  assert.match(src, /const hi = this\.welcomeFor\(ch, zh, await this\.nodeWelcome\(\)\);\n    if \(!hi\) return;/);
  assert.match(src, /async nodeWelcome\(\) \{ return nodeWelcome\(this\.env, await this\.ctx\.storage\.get\("node"\) \|\| await this\.ctx\.storage\.get\("node:asked"\)\); \}/);
  // WeChat: the enter_session welcome, the "菜单" tap and the waiting menu
  assert.match(src, /const W = cfg\?\.welcome\?\.head \? null : await nodeWelcome\(env, node\);/);
  assert.match(src, /if \(!m\) return null;\n  return wxkfMenu\(/);
  assert.match(src, /await nodeWelcome\(env, await st\.get\("node"\) \|\| c\?\.node\)/);
  assert.doesNotMatch(src, /welcomeWx\(true\)/);
  assert.doesNotMatch(src, /this\.welcomeFor\([^)]*zh\)/);
});

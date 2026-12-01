// Every first greeting is the node's own introduction (11-30, the user on "你好，我是 instagent，NeurIPS 2026 上的一个网络。
// 你可以问我…": "我们不是对打招呼有一个明确的、围绕 network 的说法吗？"): a greeting with nothing else, in an event with an
// intro, shows that line as written with the event's name; the model never words it, never names itself instagent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NODE_PLUGINS } from '../../relink-relay/live/node-config.js';

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('a greeting in an event with an intro is that intro, shown as written', () => {
  assert.match(src, /if \(k === "menu" && C\.S\?\.ch !== "web" && !welcomeOf\(vc\) && introGreeting\(vc\.name \|\| netName\(C\.S\?\.node\), zh\)\) return \{ show: introGreeting\(/);
  const fn = src.slice(src.indexOf('function introGreeting(net, zh) {'), src.indexOf('function introGreeting(net, zh) {') + 400);
  assert.match(fn, /`你好！\$\{i\.zh\}\\n你现在在 \$\{net\}。`/);
  assert.match(fn, /`Hi! \$\{i\.en\}\\nYou're at \$\{net\} here\.`/);
});

test('the model is told to say the intro word for word, and never to call itself instagent', () => {
  assert.match(src, /say exactly this line in their language, word for word/);
  assert.match(src, /never call yourself instagent/);
});

test('NeurIPS and its sim nodes all introduce themselves as a network', () => {
  for (const id of ['neurips-2026', 'sim-lab', 'conn-test']) {
    assert.equal(NODE_PLUGINS[id].self, 'a network', id);
    assert.match(NODE_PLUGINS[id].intro.zh, /^我是 a network，人和智能体同在的网络/, id);
  }
});

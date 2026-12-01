import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// a new session (11-04, the user: "上下文需要支持 new session…太长了之后可以自己去处理"): a command clears the
// conversation in the relay and, on the web page, the chat kept in the browser; profile, setup and bot stay
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const page = readFileSync(new URL('../../relink-onepager/aie-site/site/index.html', import.meta.url), 'utf8');

test('the command is the whole message, in English or Chinese', () => {
  const m = src.match(/var newSessionCommand = \(t\) => (\/.*\/i)\.test/);
  assert.ok(m);
  const re = eval(m[1]);
  for (const t of ['new session', 'New Session', '/new', '新会话', '新对话。', ' 开始新对话 ']) assert.ok(re.test(t), t);
  for (const t of ['a new session at 3pm', 'new', '我想开个新会话聊聊', 'session']) assert.ok(!re.test(t), t);
});

test('the relay resets the thread without setup, before anything is recorded', () => {
  const i = src.indexOf('if (newSessionCommand(text)) {'), r = src.indexOf('this.rec("user", "",');
  assert.ok(i > 0 && i < r);
  assert.match(src.slice(i, i + 200), /await this\.reset\(false\)/);
  assert.match(src.slice(i, i + 900), /\[\[new-session\]\]/);
  assert.match(src, /starts the conversation over and never reaches you/);
});

test('the page forgets the kept chat and draws the welcome again', () => {
  assert.match(page, /=== '\[\[new-session\]\]'\) \{ kept = \[\]; try \{ localStorage\.removeItem\(KEEP\); \} catch \(e\) \{ \/\* nothing kept \*\/ \} welcome\(\); return null; \}/);
});

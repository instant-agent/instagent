import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// setup's "how to add material" line never comes out empty (11-04, the user's DingTalk screenshot: "先让它了解你：。")
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const at = src.indexOf('  how: (zh, ch) => {'), body = src.slice(at, src.indexOf('\n  },', at) + 4);
const how = new Function(`return ({${body}}).how;`)();

test('every channel, a known one or not, says how', () => {
  for (const ch of ['imessage', 'whatsapp', 'feishu', 'wxkf', 'web', 'dingtalk', 'something-new']) {
    for (const zh of [true, false]) {
      const t = how(zh, ch);
      assert.doesNotMatch(t, zh ? /：。$/ : /: \.$/, `${ch} ${zh}`);
      assert.ok(t.length > (zh ? 10 : 25), `${ch} ${zh}: ${t}`);
    }
  }
  assert.equal(how(true, 'dingtalk'), '先让它了解你：发链接、文件或截图都行。');
});

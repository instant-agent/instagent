import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-06, web-k4da7ee0: "1 想认识 李子玄" went to 李子玄 with "4 想认识 顾陈荨", their message before; the user: "人家为啥发给一个、
// 送达一个人之后，你还要附上找其他人的信息？"
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('a request without words carries what they want here from setting up, never an earlier chat message', () => {
  const fn = src.slice(src.indexOf('  async connContext(me) {'), src.indexOf('  async connKnockAdmin('));
  assert.ok(fn.length > 0);
  assert.doesNotMatch(fn, /route\.log/);
  assert.match(fn, /pf\?\.aims/);
  assert.match(src, /const fromCtx = !note && !asked \? await this\.connContext\(me\) : "";/);
});

test('that note is not quoted back as words they said with it, and asking again sends no empty note', () => {
  assert.match(src, /const q = opt\.ctx \? "" : String\(note \|\| ""\)\.trim\(\)\.slice\(0, 120\);/);
  assert.match(src, /await this\.connKnockSend\(me, pk, note, zh, say, asked, \{ \.\.\.fromCtx \? \{ ctx: true \} : \{\}, \.\.\.tname\[pk\] \? \{ name: tname\[pk\] \} : \{\} \}\);/);
  assert.match(src, /if \(r\.followup && opt\.ctx\) \{ tell\("followup", L\(`已经向 \$\{name\} 发过请求了/);
});

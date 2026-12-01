import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// a note for a speaker (11-05, the user: "当用户的留言是发给嘉宾的时候，我们回答得肯定一点：如果是关于演讲这类的反馈，
// 肯定都会通过最后汇总的方式尽快让他知道"): every confirmation says it will reach them, and welcomes more ("不是大家…一定会做到")
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const un = (s) => s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
test('every note confirmation is definite: collected and sent to the speaker soon', () => {
  const s = un(src);
  assert.equal((s.match(/只有讲者能看到。你的留言我们一定会送到讲者那里，想说什么都可以多留。/g) || []).length, 5);
  assert.equal((s.match(/only (the speakers|they) see it\. We'll make sure it reaches them, so leave as many as you like\./g) || []).length, 5);
  assert.match(s, /留给讲者了，一定会送到 TA 那里/);
  assert.match(s, /say plainly that it will reach the speaker \(we deliver notes to them in every way we can\) and welcome more; never that they may not see it/);
});

// 11-30, #363: a gathering invitation carries " [[gather:<id>]]" for the page (which hides it); chat apps would show it
// as written, so every IM send takes it out, after the names (handles.js imHide), and the web never does
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { imHide } from '../../relink-relay/live/handles.js';

const live = (p) => readFileSync(new URL('../../relink-relay/live/' + p, import.meta.url), 'utf8');

test('imHide takes the gathering marker out of text and of any message body, and nothing else', () => {
  const t = 'Miguel A Batista 邀请你：「Lunch」（Wed 12/9 12:00 · Hall 1-4），3/6 人。去不去？ [[gather:0123456789]]';
  assert.equal(imHide(t), 'Miguel A Batista 邀请你：「Lunch」（Wed 12/9 12:00 · Hall 1-4），3/6 人。去不去？');
  assert.deepEqual(imHide({ text: { content: 'a [[gather:abcdef0123]]' }, list: ['b [[gather:abcdef0123]]', 1] }), { text: { content: 'a' }, list: ['b', 1] });
  assert.equal(imHide('[[img:/api/d/abc/c0.jpg]] keep'), '[[img:/api/d/abc/c0.jpg]] keep');
  assert.equal(imHide('plain'), 'plain');
});

test('every chat app send runs it; the web chat stream does not', () => {
  assert.match(live('identity-im.js'), /text = imHide\(showText\(text\)\);/);
  assert.match(live('instant/loop.js'), /imHide\(showText\(format\.urlSpace/);
  assert.match(live('instant/feishu.js'), /content: JSON\.stringify\(imHide\(showDeep\(content\)\)\)/);
  assert.match(live('instant/feishu-cards.js'), /JSON\.stringify\(imHide\(showDeep\(body\)\)\)/);
  assert.equal((live('instant/dingtalk.js').match(/= imHide\(showDeep\(/g) || []).length, 2);
  assert.match(live('instant/wxkf.js'), /body = imHide\(showDeep\(body\)\);/);
  const idx = live('index.js');
  assert.match(idx, /text: imHide\(showText\(urlSpace\(zhPunct\(text\)\)\)\)\.slice\(0, 3800\)/);
  assert.match(idx, /content = imHide\(showText\(String\(content\)\)\);/);
  assert.match(idx, /JSON\.stringify\(\{ content: imHide\(content\) \}\)/);
  assert.doesNotMatch(live('instant/web-chat-stream.js'), /imHide/);
});

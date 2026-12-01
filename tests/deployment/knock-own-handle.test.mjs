// 11-30, the user's iMessage (bound to @peng): "我想认识 @peng，跟 TA 说…" went to the tools as "yipeng" and was asked
// which of four Yi Pengs; "撤回刚才给 @peng 的请求" the same. The @handle they wrote is the person, and themselves is
// said plainly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const at = src.indexOf('let pk = await pkOf(a.to);');
const blk = src.slice(at, at + 2600);

test('the one @handle they wrote is the target of a request, a message, a contact, a withdrawal or a block', () => {
  assert.ok(at > 0);
  assert.match(blk, /const toWho = \["knock", "tell", "share_contact", "withdraw", "block"\]\.includes\(tool\);/);
  assert.match(blk, /if \(toWho && wrote\.length === 1 && pk !== wrote\[0\]\) \{\s*const w = await pkOf\(`@\$\{wrote\[0\]\}`\);/);
  assert.match(blk, /pk = w; ambig = null;/);
  // decided before the "which one of several with that name" question
  assert.ok(blk.indexOf('pk = w; ambig = null;') < blk.indexOf('if (!pk && ambig?.length)'));
});

test('a request to themselves is said plainly and nothing is sent', () => {
  assert.match(blk, /if \(toWho && pk && pk === me\.pk\) return \{ show: L\(`@\$\{pk\} 就是你自己/);
  assert.ok(blk.indexOf('pk === me.pk) return { show') < blk.indexOf('if (!pk && ambig?.length)'));
});

import { judgeBlocks } from '../../relink-relay/live/ctx-judge.js';

test('the judge: a typed @handle must be passed exactly; a name containing it does not pass', () => {
  const j = { names: ['@peng'], action: 'knock', subtasks: [] };
  const opts = { named: true, wrote: ['peng'], nameOf: (h) => (h === 'yipeng' ? 'Yi Peng' : '') };
  assert.match(String(judgeBlocks(j, 'knock', { to: 'yipeng', note: 'hi' }, opts)), /Pass the @handle exactly as they wrote it/);
  assert.match(String(judgeBlocks(j, 'withdraw', { to: 'yipeng' }, opts)), /not run/);
  assert.ok(!judgeBlocks(j, 'knock', { to: '@peng', note: 'hi' }, opts));
});

test('STATE says, before the turn is decided, who each typed @handle is and where they stand with them', () => {
  const ns = src.slice(src.indexOf('  async namedState(contact, me, text, pool) {'), src.indexOf('  async hAbout(text, pool) {'));
  assert.match(ns, /is themselves: this chat is @/);
  assert.match(ns, /is no one in this network: nothing goes to it/);
  assert.match(ns, /connected: words for them go with tell/);
  assert.match(ns, /no request either way yet/);
  assert.match(ns, /a question about them \(what they do, 问问 TA\) goes to their agent \(ask_person\)/);
  assert.match(src, /for \(const l of await this\.namedState\(contact, me, text, pool\)/);
  assert.match(src, /Every handle, to and from below is an @handle exactly as it appears in their message/);
});

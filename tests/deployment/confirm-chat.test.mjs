import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// the review page's confirm said in the chat (relink-relay/live/index.js, 11-03, the user: "可以是本人在里面点了 confirm，
// 也可以是在对话框里表述了，反正就会有一个状态的激活"): after the review link, Jev reads a go-ahead, and andbot-join's
// im/confirm confirms the page as it stands, which writes review:<contact> and opens the gate.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('  async chatConfirm(zh, call, ask = null, live = false) {'), src.indexOf('  // setup of their own agent: the same steps as onboard'));
// the method's body, run with a stand-in for andbot-join's answer
// (ask: the harness's, 11-05; the page-less onboard passes none)
const run = (zh, r, ask = null) => new Function('zh', 'call', 'ask', 'live', `return (async () => {${body.slice(body.indexOf('{', body.indexOf(')')) + 1, body.lastIndexOf('}'))}})();`)(zh, async () => r, ask);

test('what the chat says back after the confirm', async () => {
  assert.equal(await run(true, { ok: true }), '好，确认了，正在建你的 Bot，好了告诉你。');
  assert.equal(await run(true, { ok: true, reading: 2 }), '好，确认了。还有 2 样在读，读完就建好你的 Bot。');
  assert.equal(await run(false, { ok: true }), "Confirmed. Your bot is being built; I'll tell you when it's ready.");
  assert.equal(await run(true, { error: 'no_draft' }), null);
  assert.match(await run(true, { error: 'need_handle' }), /称号/);
  assert.match(await run(true, { error: 'unreachable' }), /确认页上点一下确认/);
});

test('setup reads a go-ahead after the review link, by Jev, before "that\'s all"', () => {
  const at = src.indexOf('// after the review link, their go-ahead in words is the page\'s confirm (11-03)');
  assert.ok(at > 0 && at < src.indexOf('if (OB_DONE.test(t) || STATUS_Q.test(t)) return review();'));
  const blk = src.slice(at, at + 700);
  assert.match(blk, /ob\.reviewAt \|\| \/\\\/review\\b\/\.test\(asked\)/);
  assert.match(blk, /jevConfirm\(this\.env, t, asked\)/);
  assert.match(blk, /go >= 0\.8/);
  assert.match(src, /await save\(\{ reviewAt: Date\.now\(\) \}\);\n      return reply\(\[OB\.review\(/);
});

test('the harness has the same step as a tool', () => {
  assert.match(src, /- setup_confirm \{\}/);
  assert.match(src, /\|setup_finish\|setup_confirm\|/);
  assert.match(src, /if \(tool === "setup_confirm"\) \{\n      const ask = \{\};\n      const m = await this\.chatConfirm\(zh, call, ask\);/);
  assert.match(src, /confirm: "After the review link was sent: approves it as it stands/);
});

// 11-05, the user: "它不需要用户真的非得点进去确认。你甚至可以在链接上面确定一下名字 handle 准不准确，其实就可以直接确认创建了。
// review 只是一个他想要确认得更清楚的步骤。而且你可以跟他说，可以加入自己的一些社交主页和文档作品"
test('the review link shows the name and handle, a reply confirms, and the page is for adding pages and works', () => {
  const fn = src.slice(src.indexOf('  review: (zh, n, url, pending, who = {}) =>'));
  const review = new Function(`return (${fn.slice(fn.indexOf('(zh, n, url, pending, who = {})'), fn.indexOf('\n'))
    .replace(/,\s*$/, '')});`)();
  const zh = review(true, 3, 'https://aie.and.bot/review#x', 0, { name: '吕峻', handle: 'junlv' });
  assert.match(zh, /上线后叫「吕峻」，handle @junlv。没问题就直接回我「确认」/);
  assert.match(zh, /社交主页、文档和作品/);
  assert.match(zh, /\nhttps:\/\/aie\.and\.bot\/review#x$/);
  // no handle chosen: none is made up here; the confirm asks for one (set_handle)
  const noh = review(true, 3, 'u', 0, { name: '吕峻' });
  assert.match(noh, /handle 想用什么也告诉我/);
  assert.doesNotMatch(noh, /@/);
  assert.match(review(true, 3, 'u', 0), /直接回我「确认」就上线/);
  const en = review(false, 1, 'u', 2, { name: 'Jun Lv', handle: 'junlv' });
  assert.match(en, /You'd go live as "Jun Lv", handle @junlv\. If that's right, just reply "confirm"/);
  assert.match(en, /social pages, documents and work/);
  assert.match(en, /2 more still reading/);
  assert.match(src, /OB\.review\(zh, r\.items_done \|\| r\.aims, r\.url, r\.items_pending, \{ name: r\.name, handle: r\.build\?\.handle \|\| r\.wanted \}\)/);
  assert.match(src, /setup_confirm when they approve going live in words .*whether or not they opened the review link/);
  assert.match(src, /people who may fit them are already here/);
  const join = readFileSync(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');
  assert.match(join, /wanted: state\.meta\?\.role\?\.handle \|\| state\.meta\?\.handleWish \|\| state\.meta\?\.buildWanted\?\.handle/);
});

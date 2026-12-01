import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// the handle in the chat (relink-relay/live/index.js, 11-05, the user, after a speaker who went live as a handle he
// never picked wrote "我想改handle": it can be done in the conversation): the harness's set_handle asks andbot-join
// (im/handle) and says back what happened; a live bot's handle is not changed, and they are told so plainly; a confirm
// said in the chat with no handle chosen asks for one, the one made from their name shown to take or change.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const at = src.indexOf('      case "set_handle": {');
const block = src.slice(src.indexOf('{', at), src.indexOf('      // their mode, changed in the chat as on the review page'));
const H = await import('../../relink-relay/live/handles.js');
const run = async (a, { me = null, answer = { ok: true }, zh = true } = {}) => {
  const sent = [], rows = [];
  const fn = new Function('env', 'a', 'C', 'L', 'wxkfJoinCall', 'pulse', 'pulseWho', 'resolveHandle', 'shownHandle', `return (async () => ${block})();`);
  const r = await fn.call({ _pch: 'imessage' }, {}, a, { contact: 'web-lf6e296104ea269', me }, (x, y) => zh ? x : y,
    async (env, path, body) => { sent.push({ path, body }); return typeof answer === 'function' ? answer(body) : answer; },
    async (env, e) => { rows.push(e); }, (c) => c.slice(0, 8), (h) => H.resolveHandle(h), (h) => H.shownHandle(h));
  return { r, sent, rows };
};

test('before the build: the handle they name is set and said back', async () => {
  const { r, sent } = await run({ handle: '@Mingke.and.bot' }, { answer: (b) => ({ ok: true, handle: b.handle }) });
  assert.deepEqual(sent, [{ path: 'im/handle', body: { contact: 'web-lf6e296104ea269', handle: 'mingke' } }]);
  assert.equal(r.show, '好，handle 定为 @mingke。');
  const en = await run({ handle: 'mingke' }, { zh: false, answer: { ok: true, handle: 'mingke' } });
  assert.match(en.r.show, /^Done: your handle is @mingke/);
});

test('taken and not valid are said plainly, so they pick another', async () => {
  const taken = await run({ handle: 'yipeng' }, { answer: { error: 'handle_taken', handle: 'yipeng' } });
  assert.equal(taken.r.show, '@yipeng 已经有人用了，换一个吧。');
  const bad = await run({ handle: 'x' }, { answer: { error: 'bad_handle', handle: 'x' } });
  assert.match(bad.r.show, /3 到 24 个字符/);
  assert.match(bad.r.info, /^not valid/);
});

test('a live bot is renamed: andbot-join is asked with its id, the reply says the new handle only, the ops board gets a row', async () => {
  const { r, sent, rows } = await run({ handle: '@mingke' }, { me: 'tester', answer: (b) => ({ ok: true, renamed: true, id: 'tester', from: 'tester', handle: b.handle }) });
  assert.deepEqual(sent, [{ path: 'im/handle', body: { contact: 'web-lf6e296104ea269', handle: 'mingke', current: 'tester' } }]);
  assert.equal(r.show, '好，handle 改成 @mingke 了。');
  assert.doesNotMatch(r.show, /and\.bot/);
  assert.equal(rows[0].kind, 'bot');
  assert.equal(rows[0].what, 'renamed');
  assert.equal(rows[0].handle, 'tester');
  const en = await run({ handle: 'mingke' }, { me: 'tester', zh: false, answer: { ok: true, renamed: true, id: 'tester', from: 'tester', handle: 'mingke' } });
  assert.equal(en.r.show, 'Done: your handle is now @mingke.');
});

test('a live bot: taken, not theirs, not done, being built, a prepared speaker\'s are said plainly', async () => {
  const taken = await run({ handle: 'yipeng' }, { me: 'tester', answer: { error: 'handle_taken', handle: 'yipeng' } });
  assert.equal(taken.r.show, '@yipeng 已经有人用了，换一个吧。');
  const not = await run({ handle: 'mingke' }, { me: 'tester', answer: { error: 'not_owner' } });
  assert.match(not.r.info, /not the one that owns @tester/);
  const failed = await run({ handle: 'mingke' }, { me: 'tester', answer: { error: 'rename_failed', handle: 'tester' } });
  assert.match(failed.r.info, /^not changed: renaming their bot from @tester did not go through/);
  assert.match(failed.r.info, /never say it was changed/);
  assert.equal(failed.rows[0].kind, 'err');
  assert.match(failed.rows[0].text, /@tester -> @mingke \(live; not renamed: rename_failed\)/);
  const b = await run({ handle: 'mingke' }, { answer: { error: 'building', handle: 'tester' } });
  assert.match(b.r.info, /being built as @tester/);
  const c = await run({ handle: 'mingke' }, { answer: { error: 'claimed', handle: 'mingkeluo' } });
  assert.match(c.r.info, /prepared for them, @mingkeluo/);
});

test('the handle it already goes by is said back, nothing asked', async () => {
  H.handlesSet({ shown: { tester: 'mingke' }, byShown: { mingke: 'tester' } });
  try {
    const { r, sent } = await run({ handle: 'mingke' }, { me: 'tester' });
    assert.equal(sent.length, 0);
    // the id in the reply is shown as the name on every app's way out (showText)
    assert.equal(H.showText(r.show), '你的 handle 已经是 @mingke 了。');
    // back to the handle it was built with is a rename like any other
    const back = await run({ handle: 'tester' }, { me: 'tester', answer: { ok: true, renamed: true, id: 'tester', from: 'mingke', handle: 'tester' } });
    assert.equal(back.sent[0].body.current, 'tester');
  } finally { H.handlesSet(null); }
});

test('the tool is in the harness: the list, the prompt, Jev\'s reading', () => {
  assert.match(src, /\|setup_relate\|my_page\|set_handle\|role_find\|/);
  assert.match(src, /^- set_handle \{handle\} /m);
  assert.match(src, /whenever they name one or want to change it, in any words, set_handle with it/);
  assert.match(src, /handle: "Asks to pick, set or change their handle/);
  // no word list decides it: the handle tool is reached only through the model's calls
  assert.doesNotMatch(src, /\/[^/\n]*改\s*handle[^/\n]*\/[gimsuy]*\.test/);
});

test('a confirm with no handle chosen asks for one in the chat (and no longer says it is fixed once live)', async () => {
  const body = src.slice(src.indexOf('  async chatConfirm(zh, call, ask = null, live = false) {'), src.indexOf('  // setup of their own agent: the same steps as onboard'));
  const confirm = (zh, r, ask) => new Function('zh', 'call', 'ask', 'live', `return (async () => {${body.slice(body.indexOf('{', body.indexOf(')')) + 1, body.lastIndexOf('}'))}})();`)(zh, async () => r, ask);
  const ask = {};
  const line = await confirm(true, { error: 'need_handle', suggested: 'mingkeluo' }, ask);
  assert.equal(ask.handle, 'mingkeluo');
  assert.match(line, /用 @mingkeluo 可以吗？想用别的，直接告诉我。$/);
  const none = {};
  assert.match(await confirm(false, { error: 'need_handle' }, none), /What would you like\?$/);
  assert.equal(none.handle, '');
  // the harness says what their yes is
  assert.match(src, /their yes is set_handle \{handle: "\$\{ask\.handle\}"\} and then setup_confirm/);
});

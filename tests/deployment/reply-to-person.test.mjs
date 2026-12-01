import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// a reply on the network's message about one person is meant for that person (11-05, the user: "回复带 @ 的消息就等于发给他…
// 包括个人图片也是"); whether they want more about them or their words sent to them is Jev's reading ("如果回复一个跟图片的话，
// 这个东西也可以判断一下，到底是想让机器人给更多上下文，还是发过去。我觉得还是加一个判断吧"; "jev判断"); a weak reading is a
// hint and the model decides from the words, never asking first (11-08: "调整一下吧，上下文里llm其实也可以判断了")
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const un = (s) => s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const top = src.slice(src.indexOf('var ABOUT_DECK = '), src.indexOf('__name(replyAboutLine, "replyAboutLine");'));
const withTimeout = (p) => p;
const F = new Function('withTimeout', '__name', `${top}\nreturn { aboutWho, jevReplyTo, replyAboutLine, ABOUT_DECK, ABOUT_PHOTO };`)(withTimeout, () => {});
const methods = src.slice(src.indexOf('  async aboutParts(parts) {'), src.indexOf('  async hState(contact, route, pool, me, onPart) {'));
const T = new Function('aboutWho', 'jevReplyTo', 'replyAboutLine', 'ABOUT_DECK', 'ABOUT_PHOTO', 'FINDER', `return class T {\n${methods}\n};`)(F.aboutWho, F.jevReplyTo, F.replyAboutLine, F.ABOUT_DECK, F.ABOUT_PHOTO, '_finder');

const pool = [{ handle: 'alice', name: 'Alice Wang' }, { handle: 'bob', name: 'Bob Li' }, { handle: 'carol', name: 'Carol' }];
const DECK = 'abcdef123456';
// a thread with its about table in memory, deck:<id> in KV, and Jev answering as told (or not at all)
function thread(jev) {
  const rows = new Map(), calls = [];
  const sql = { exec(q, ...a) {
    if (/^INSERT OR REPLACE INTO about \(/.test(q)) rows.set(a[0], { who: a[1], said: a[2], at: a[3] });
    else if (/^SELECT who, said FROM about/.test(q)) return { toArray: () => rows.has(a[0]) ? [rows.get(a[0])] : [] };
    return { toArray: () => [] };
  } };
  const env = {
    RL: { get: async (k) => k === `deck:${DECK}` ? { handle: '', cards: [{ handle: 'alice' }, { handle: 'bob' }] } : null },
    BIO_LLM: { decide: async (b) => { calls.push(b); if (jev instanceof Error) throw jev; return { ok: true, answers: { reading: { probabilities: jev } } }; } }
  };
  const t = new T();
  Object.assign(t, { env, ctx: { storage: { sql } }, _known: new Set(pool.map((a) => a.handle)) });
  // what inboundTurn and hDecide do with the id of the message replied to
  t.reply = async (threadRef, text, opts = {}) => {
    t._ref = opts.ref || null; t._aboutRow = threadRef ? sql.exec('SELECT who, said FROM about WHERE message_id = ?', threadRef).toArray()[0] || null : null;
    t._aboutQ = opts.quote || null; t._about = t.aboutReply(pool);
    return t.hAbout(text, pool);
  };
  return { t, calls };
}

test('a reply on a person card picture names the person that picture shows', async () => {
  const { t, calls } = thread({ send: 0.86, more_context: 0.1, unclear: 0.04 });
  await t.aboutMark('m-pic', [`[[img:/api/d/${DECK}/c1.jpg]]`]);
  const line = await t.reply('m-pic', '想认识一下');
  assert.match(line, /reply, in their app, to the network's message about @bob \(Bob Li\) \(a picture of their card\)/);
  assert.match(line, /use @bob in your tools/);
  assert.match(line, /Jev's reading: \(b\) send it to them \(0\.86\)/);
  assert.equal(calls.length, 1);
  assert.match(calls[0].state.replied_to, /@bob \(Bob Li\)/);
  assert.equal(calls[0].state.their_reply, '想认识一下');
  assert.deepEqual(Object.keys(calls[0].questions.reading.criteria), ['more_context', 'send']);
  // iMessage's attachment address, as loopOutbox sends it
  await t.aboutMark('m-url', [`https://aie.and.bot/d/${DECK}/${DECK}-c0.jpg`]);
  assert.match(await t.reply('m-url', 'hi'), /about @alice \(Alice Wang\)/);
});

test('words naming one @handle: that person; the two readings are offered; Jev picks more about them', async () => {
  const { t } = thread({ more_context: 0.8, send: 0.12, unclear: 0.08 });
  await t.aboutMark('m-text', ['可以认识一下 @alice ，她在做 RAG 评测']);
  const line = await t.reply('m-text', '她具体做什么的？');
  assert.match(line, /about @alice \(Alice Wang\): "可以认识一下 @alice ，她在做 RAG 评测"/);
  assert.match(line, /Two readings: \(a\) they want more about @alice from the network .*ask_person @alice.*\(b\) they want their words to reach @alice \(knock to meet them/);
  assert.match(line, /Jev's reading: \(a\) more about them \(0\.8\)/);
});

test('several people named: none is forced, the list goes to the model, Jev is not asked', async () => {
  const { t, calls } = thread({ send: 0.9 });
  await t.aboutMark('m-list', ['1. @alice Alice Wang\n2. @bob Bob Li\n3. @carol Carol']);
  const line = await t.reply('m-list', '第二个');
  assert.match(line, /about several people: @alice \(Alice Wang\), @bob \(Bob Li\), @carol \(Carol\)/);
  assert.match(line, /take the one their words point at .* if you can't tell which, ask which they mean/);
  assert.doesNotMatch(line, /use @\w+ in your tools/);
  assert.equal(calls.length, 0);
});

test('no message replied to, or one passed on from a person: nothing changes', async () => {
  const { t, calls } = thread({ send: 0.9 });
  await t.aboutMark('m-text', ['@alice']);
  assert.equal(await t.reply(null, '你好'), null);
  assert.equal(await t.reply('unknown-id', '你好'), null);
  assert.equal(await t.reply('m-text', 'ok', { ref: 'conn|p1|bob' }), null);
  assert.equal(await t.reply('m-text', 'ok', { ref: 'bob' }), null);
  assert.equal(calls.length, 0);
  // a message about no one in reach (an email, an unknown handle) is not kept
  await t.aboutMark('m-none', ['write to a@b.com or @nobody']);
  assert.equal(await t.reply('m-none', 'ok'), null);
});

test('a weak reading, or Jev not answering: the model decides from the words, no question first', async () => {
  for (const jev of [{ send: 0.5, more_context: 0.42 }, { more_context: 0.55, send: 0.45 }, new Error('timeout')]) {
    const { t } = thread(jev);
    await t.aboutMark('m', [`[[img:/api/d/${DECK}/c0.jpg]]`]);
    const line = un(await t.reply('m', '这个'));
    assert.match(line, /about @alice/);
    assert.match(line, /Decide from their words, without asking first/);
    assert.doesNotMatch(line, /要我多讲讲 TA，还是把这句转给 TA？|don't act on either/);
    if (!(jev instanceof Error)) assert.match(line, /Jev leans \((a|b)\) .*not sure/);
  }
  assert.match(src, /when Jev is not sure, decide from their words without asking first/);
  assert.doesNotMatch(src, /ask back in one short line which they mean/);
});

test('DingTalk (no message ids): the network\'s quoted words name the person', async () => {
  const { t } = thread({ send: 0.9, more_context: 0.05, unclear: 0.05 });
  assert.match(await t.reply(null, '帮我约一下', { quote: { mine: true, said: '推荐你认识 @carol' } }), /about @carol \(Carol\)/);
  assert.equal(await t.reply(null, '帮我约一下', { quote: { mine: false, said: '推荐你认识 @carol' } }), null);
  assert.match(src, /this\._quote = m\.im\.quote \|\| null;/);
});

test('the wiring: ids of what goes out are kept, the reading goes into STATE', () => {
  assert.match(src, /CREATE TABLE IF NOT EXISTS about \(message_id TEXT PRIMARY KEY, who TEXT, said TEXT, at TEXT\);/);
  // Feishu (the streamed card, the outbox, pushed pictures), iMessage (loopRich gives its id), WhatsApp (each picture)
  assert.match(src, /if \(card\) \{ await card\.close\(\); if \(card\.id\(\)\) await mk\(card\.id\(\), parts\); \}/);
  // (that loopRich returns the id and keeps it: tests/deployment/loop-outbox.test.mjs, from the sender's own module)
  assert.match(src, /loopOutbox\(this\.env, m\.im, mk, \{ photos, speaker: this\.imWho\(\) \}\)/);
  assert.match(src, /whatsappOutbox\(this\.env, m\.im, mk, \{ photos, landed: /);
  assert.match(src, /sendLoopBinding\(this\.env, m\.im\.chat, cap, null, \[url\]\)\.then\(\(id\) => mk\(id, \[t\]\)/);
  assert.match(src, /feishuMedia\(this\.env, im, media, markPics\)/);
  assert.match(src, /if \(handle === FINDER && !opts\?\.ref\) await this\.aboutMark\(messageId, \[text, \.\.\.media \|\| \[\]\]\)/);
  // the harness turn: resolved before STATE, Jev's line added after the intent reading
  assert.match(src, /this\._about = this\.aboutReply\(pool\);\n    const S = await this\.hState\(contact, route, pool, me, onPart\);/);
  assert.match(src, /const AL = await this\.hAbout\(text, pool\)[^\n]*\n    if \(AL\) S\.lines\.push\(AL\);/);
  assert.match(src, /this\._aboutRow = threadRef \? this\.ctx\.storage\.sql\.exec\("SELECT who, said FROM about WHERE message_id = \?"/);
  assert.match(src, /A reply, in their app, to the network's message about one person \(their card picture, or words naming one @handle; STATE says so\)/);
});

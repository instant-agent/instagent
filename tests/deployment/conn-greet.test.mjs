import './log-test-context.mjs';
import test from 'node:test';
import { ConnectionPair, connOpenSay, connGreetLine, deliverConnectionGreetings } from '../../relink-relay/live/network/connection.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-06, the user: of 20 connections, half had nobody say a word, each waiting for the other. The connected line says they
// can talk now with nothing more to confirm and carries a first message to copy; five minutes on with still no word, each
// is asked once whether to send it. And a bot built before its owner confirmed it is confirmed by an OK in the chat.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const join = readFileSync(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return src.slice(a, b); };
test('the connected line: talk now, nothing to confirm, and a first message that goes to them as it is', () => {
  const zh = connOpenSay('edward', 'Edward', '你好，我是小王，在做 agent 评测，想听听你们的 eval 怎么做的？', true);
  assert.match(zh, /^现在就可以直接说话。打个招呼？我写好了：\n\n@edward 你好，我是小王/);
  // a yes sends it (11-27: no more "copy this and send it to me"); the hello is offered on each side's thread (conn:greet)
  assert.match(zh, /回复「是」就发给 TA，或者直接说你想说的。$/);
  assert.doesNotMatch(zh, /复制/);
  assert.match(src, /connThread\(env, x\.contact\)\.connGreetOffer\(\{ pair: pairKey, other: y\.pk, text: hi\[x\.pk\], at: Date\.now\(\) \}\)/);
  // nobody with a handle: by name, as words for them are recognised
  assert.equal(connGreetLine('', '小王', '你好', true), '小王，你好');
  assert.match(connOpenSay('edward', 'Edward', 'Hi, I build eval tools.', false), /I've written one:\n\n@edward Hi, I build eval tools\.\n\nReply "yes" to send it/);
  // the model failed: still told they can talk now, and how
  assert.match(connOpenSay('edward', 'Edward', '', true), /^现在就可以直接说话，不用再确认。想跟 TA 说话，直接说「@edward ……」/);
});

test('every way two people get connected carries the first message', () => {
  const ks = cut('  async connKnockSend(', '  async connAnswer(');
  assert.match(ks, /const hi = await connHi\(env, \{ pk: me\.pk[\s\S]*connPair\(me\.pk, to\)\);/);
  assert.match(ks, /connOpenSay\(me\.handle \|\| "", me\.name, hi\[to\], true\)/);
  const an = cut('  async connAnswer(', '  async connNext(');
  assert.match(an, /const hi = await connHi\(env, [\s\S]*last\.pair\);/);
  assert.match(an, /connOpenSay\(me\.handle \|\| "", me\.name, hi\[other\], true\)/);
  assert.match(cut('async function wantedAnswer(', '__name(wantedAnswer'), /connOpenSay\(w\.sp, spName, hi\[s\.key\], true\)/);
  // one model call for both, kept on the pair for the reminder
  const hi = cut('async function connHi(', '__name(connHi');
  assert.match(hi, /bioJSON\(env, \{ model: textModel\(env\)/);
  assert.match(hi, /connHiSet\(hi\)/);
});

// the pair's object, its storage a Map
const pairObj = (c, extra = {}) => {
  const m = new Map([['c', c]]), alarms = [];
  const storage = {
    get: async (key) => m.get(key), put: async (key, value) => m.set(key, value), delete: async (key) => m.delete(key),
    getAlarm: async () => alarms.at(-1) || null, setAlarm: async (at) => alarms.push(at),
  };
  const pair = new ConnectionPair(storage, async () => {});
  const tick = () => pair.greetIfDue((record) => deliverConnectionGreetings(record, {
    suggest: async () => ({}), contactFor: async (pk) => pk.startsWith('c:') ? pk.slice(2) : `+86${pk.length}`,
    presetFor: async () => null, languageFor: async () => true, threadFor: extra.connThread,
  }));
  return { tick, m, alarms, pair };
};

test('five minutes on with no word: each is offered the message written for them, once', async () => {
  const sent = [], offers = [];
  const thread = (contact) => ({ connGreetOffer: async (x) => offers.push({ contact, ...x }), connDeliver: async (c, text) => { sent.push({ c, text }); return 'imessage'; } });
  const c = { state: 'open', from: 'alice', to: 'edward', who: { alice: { name: 'Alice' }, edward: { name: 'Edward' } }, hi: { alice: '你好，我做语音。', edward: 'Hi Alice, I build agents.' } };
  const { tick, m, alarms, pair } = pairObj(c, { connThread: thread });
  await pair.armGreeting();
  assert.equal(alarms.length, 1);
  assert.ok(m.get('cgreet').due > Date.now() + 4 * 6e4);
  // not due yet: armed again, nothing sent
  assert.equal(await tick(), 'armed');
  assert.equal(sent.length, 0);
  m.set('cgreet', { due: Date.now() - 1 });
  assert.equal(await tick(), 'sent');
  assert.equal(sent.length, 2);
  assert.match(sent[0].text, /^要不要跟 Edward 说一句话？我已经写好打招呼的内容了：\n\n@edward 你好，我做语音。\n\n回复「是」就发送，或者发你自己想的。$/);
  assert.match(sent[1].text, /@alice Hi Alice, I build agents\./);
  assert.deepEqual(offers.map((x) => [x.other, x.text]), [['edward', '你好，我做语音。'], ['alice', 'Hi Alice, I build agents.']]);
  // once: the reminder is gone
  assert.equal(m.has('cgreet'), false);
  assert.equal(await tick(), 'skip');
  assert.equal(sent.length, 2);
});

test('someone already said something: no reminder', async () => {
  const sent = [];
  const thread = () => ({ connGreetOffer: async () => {}, connDeliver: async (c, text) => { sent.push(text); return 'x'; } });
  const { tick, m, pair } = pairObj({ state: 'open', from: 'alice', to: 'edward', who: {}, hi: { alice: 'a', edward: 'b' } }, { connThread: thread });
  await pair.markSpoken('alice');
  assert.equal(m.get('c').saidBy, 'alice');
  m.set('cgreet', { due: Date.now() - 1 });
  assert.equal(await tick(), 'skip');
  assert.deepEqual(sent, []);
});

test('armed whenever a pair opens; words passed on mark it said and answer the offer', async () => {
  for (const mutual of [true, false]) {
    const { pair, m } = pairObj(null);
    await pair.knock('alice', 'edward', '', {});
    if (mutual) await pair.knock('edward', 'alice', '', {});
    else await pair.respond('edward', 'accept');
    assert.equal((await pair.get()).state, 'open');
    assert.ok(m.get('cgreet').due > Date.now());
    assert.ok((await pair.share('edward', 'email')).said);
  }
  const tell = cut('  async connTell(', '  async connShare(');
  assert.match(tell, /connSaid\(me\.pk\)/);
  assert.match(tell, /\(await this\.ctx\.storage\.get\("conn:greet"\)\)\?\.other === to\) await this\.ctx\.storage\.delete\("conn:greet"\)/);
  assert.match(cut('  async alarm(remoteLogContext = undefined) {', 'return this.matchTick()'), /if \(await this\.ctx\.storage\.get\("cgreet"\)\) return this\.connGreetTick\(\);/);
  // the model reads the offer: their yes sends it with tell
  assert.match(cut('  async hState(', '  async hReview('), /The network asked them \(\$\{ago\(greet\.at\)\}\) whether to send[\s\S]{0,300}is tell \{to: "\$\{greet\.other\}", text: that message exactly\}/);
});

test('no confirming: a bot is on and listed as soon as it is built, and they are told so', async () => {
  assert.match(join, /const hidden = false;/);
  assert.match(join, /"你的 bot 已经开启，开始帮你找人了，遇到合适的会来告诉你。/);
  assert.match(join, /if \(meta\.autoConfirm \|\| !meta\.reviewed\) \{ const t = await this\.reviewToken\(\);/);
  assert.doesNotMatch(join, /回复「OK」就算确认|两分钟确认一下，看看网络怎么理解你，提交后别人才能找到你/);
  // one built unlisted before this, said OK in the chat: confirmed (listed) there too
  const setup = cut('  async hSetup(', '    if (C.me || reviewed) return');
  assert.match(setup, /if \(C\.me && tool === "setup_confirm" && await env\.RL\.get\(`unlisted:\$\{C\.me\}`\)\) \{/);
  const body = src.slice(src.indexOf('  async chatConfirm(zh, call, ask = null, live = false) {'), src.indexOf('  // setup of their own agent: the same steps as onboard'));
  const run = (zh, r) => new Function('zh', 'call', 'ask', 'live', `return (async () => {${body.slice(body.indexOf('{', body.indexOf(')')) + 1, body.lastIndexOf('}'))}})();`)(zh, async () => r, null, true);
  assert.equal(await run(true, { ok: true, handle: 'roy' }), '好，确认了。现在别人也能找到你了。');
});

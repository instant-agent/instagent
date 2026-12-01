import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from '../../relink-relay/live/digest.js';

// the review page's Notification setting in the relay (11-03): relink-relay/live/digest.js, and the ContactThread
// methods that use it (read out of the bundle, as the other relay tests do)
const T = (s) => Date.parse(s);
const talks = [
  { kind: 'talk', start: '2026-11-05T10:00:00+08:00', end: '2026-11-05T10:45:00+08:00' },
  { kind: 'break', start: '2026-11-05T10:45:00+08:00', end: '2026-11-05T10:50:00+08:00' },
  { kind: 'lunch', start: '2026-11-05T11:45:00+08:00', end: '2026-11-05T13:00:00+08:00' },
  { kind: 'break', start: '2026-11-05T15:00:00+08:00', end: '2026-11-05T15:05:00+08:00', status: 'cancelled' },
];
const breaks = D.digestBreaks(talks);

test('cadence: only an explicit digest waits; its conditions default to 5 waiting and the breaks', () => {
  assert.equal(D.digestCadence(null), null);
  assert.equal(D.digestCadence({ notify: 'now', when: ['hour'] }), null);
  assert.deepEqual(D.digestCadence({ notify: 'digest', when: ['hour', 'bogus', 'hour'] }), { when: ['hour'] });
  assert.deepEqual(D.digestCadence({ notify: 'digest' }), { when: ['count', 'breaks'] });
});

test('breaks and meals from the programme; cancelled ones and talks are not breaks', () => {
  assert.deepEqual(breaks.map((b) => b.s), [T('2026-11-05T10:45:00+08:00'), T('2026-11-05T11:45:00+08:00')]);
});

test('count: the fifth line sends them all at once', () => {
  const now = T('2026-11-05T10:00:00+08:00'), items = Array.from({ length: 4 }, () => ({ at: now }));
  assert.notEqual(D.digestDue(items, ['count'], now), now);
  assert.equal(D.digestDue([...items, { at: now }], ['count'], now), now);
});

test('hour: an hour after the oldest line', () => {
  const at = T('2026-11-05T09:10:00+08:00');
  assert.equal(D.digestDue([{ at }, { at: at + 6e5 }], ['hour'], at + 6e5), at + 36e5);
});

test('breaks: the start of the next break that day, now when one is on, else the 3-hour slots', () => {
  assert.equal(D.digestDue([{ at: 0 }].map(() => ({ at: T('2026-11-05T10:05:00+08:00') })), ['breaks'], T('2026-11-05T10:05:00+08:00'), breaks), T('2026-11-05T10:45:00+08:00'));
  const inBreak = T('2026-11-05T10:47:00+08:00');
  assert.equal(D.digestDue([{ at: inBreak }], ['breaks'], inBreak, breaks), inBreak);
  assert.equal(D.digestDue([{ at: T('2026-11-05T11:00:00+08:00') }], ['breaks'], T('2026-11-05T11:00:00+08:00'), breaks), T('2026-11-05T11:45:00+08:00'));
  // after the day's last break, and on a day without the event: 09 / 12 / 15 / 18 / 21 in Shanghai
  assert.equal(D.digestDue([{ at: T('2026-11-05T13:30:00+08:00') }], ['breaks'], T('2026-11-05T13:30:00+08:00'), breaks), T('2026-11-05T15:00:00+08:00'));
  assert.equal(D.digestDue([{ at: T('2026-11-03T21:30:00+08:00') }], ['breaks'], T('2026-11-03T21:30:00+08:00'), []), T('2026-11-04T09:00:00+08:00'));
  assert.equal(D.digestSlot(T('2026-11-03T07:00:00+08:00')), T('2026-11-03T09:00:00+08:00'));
  assert.equal(D.digestSlot(T('2026-11-03T12:00:00+08:00')), T('2026-11-03T12:00:00+08:00'));
});

test('any condition: the soonest; only the chosen conditions send it', () => {
  const at = T('2026-11-05T10:05:00+08:00');
  assert.equal(D.digestDue([{ at }], ['hour', 'breaks'], at, breaks), T('2026-11-05T10:45:00+08:00'));
  // fewer than 5 with only "5 waiting" chosen: it waits, a list they can ask for any time
  assert.equal(D.digestDue([{ at }], ['count'], at), null);
  assert.equal(D.digestDue([], ['count'], at), null);
});

test('one line per item, and the digest in their language', () => {
  const knock = '有人想认识你：Ann（@ann · Acme）\n「聊聊评测」\n\n回 1 接收 TA 的消息 · 2 把你的联系方式发给 TA · 3 以后再说 · 4 不了（TA 不会知道）';
  const said = 'Ann（@ann）说：\n第一行\n第二行\n\n（回"回：……"直接回 TA）';
  assert.equal(D.digestLine(knock), '有人想认识你：Ann（@ann · Acme） 「聊聊评测」');
  assert.equal(D.digestLine(said), 'Ann（@ann）说： 第一行 第二行');
  const zh = D.digestText([{ text: knock, kind: 'knock', pair: 'a|b' }, { text: said, kind: 'chat', pair: 'a|b' }], true);
  assert.match(zh, /^这段时间攒下 2 条/);
  assert.match(zh, /\n1\. 有人想认识你：Ann/);
  assert.match(zh, /\n2\. Ann（@ann）说： 第一行 第二行/);
  assert.match(zh, /有人找我吗/);
  assert.match(zh, /回：……/);
  const en = D.digestText([{ text: 'Bob sent you their email: b@x.io', kind: 'chat', pair: 'a|c' }], false);
  assert.match(en, /^1 saved up for you:\n\n1\. Bob sent you their email: b@x\.io/);
  assert.doesNotMatch(en, /anyone looking for me/);
});

// ---- the ContactThread side, with a fake storage
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const methods = src.slice(src.indexOf('  async connDeliver('), src.indexOf('  async connSend('));
const pushSrc = src.slice(src.indexOf('async function connPush('), src.indexOf('__name(connPush, "connPush");'));
assert.ok(methods.length > 500 && pushSrc.length > 100);
function thread({ inAt = 0, pairs = {}, prefs = null, talks: tk = [] } = {}) {
  const Thread = new Function('D', 'doStub', 'PROGRAM', `const { digestBreaks, digestDue, digestLine, digestText } = D; const clockNow = (_r, t = Date.now()) => t, clockReal = (_r, t) => t; return class { async simClock() { return null; } async vnow() { return Date.now(); } ${methods} };`)(D, (_ns, name) => ({ connGet: async () => pairs[name.slice(5)] || null }), { node: 'aie-shanghai-2026' });
  const t = new Thread(), m = new Map([['t:inAt', inAt]]);
  let alarm = null;
  t.ctx = { storage: { get: async (k) => m.get(k), put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) m.set(a, b); else m.set(k, v); }, delete: async (k) => m.delete(k), getAlarm: async () => alarm, setAlarm: async (x) => { alarm = x; } } };
  // a transaction as the object's storage gives it: one at a time, all of it or none (PR #70's fake)
  let tail = Promise.resolve();
  t.ctx.storage.transaction = (fn) => {
    const run = tail.then(async () => {
      const draft = structuredClone(m);
      let nextAlarm = alarm;
      const result = await fn({
        get: async (key) => structuredClone(draft.get(key)),
        put: async (key, value) => draft.set(key, structuredClone(value)),
        delete: async (key) => draft.delete(key),
        getAlarm: async () => nextAlarm,
        setAlarm: async (due) => { nextAlarm = due; },
      });
      m.clear();
      for (const [key, value] of draft) m.set(key, value);
      alarm = nextAlarm;
      return result;
    });
    tail = run.catch(() => {});
    return run;
  };
  t.env = { RL: { get: async (k) => (k === 'talks:aie-shanghai-2026' ? tk : k.startsWith('prefs:') ? prefs : null) }, CONTACT: {} };
  t.sent = []; t.connSend = async (c, text, pend) => { t.sent.push({ c, text, pend }); return 'sent'; };
  t.talkZh = async () => true;
  return { t, m, alarm: () => alarm };
}
const knock = (n) => ({ pair: `ann|p${n}`, other: `p${n}`, kind: 'knock' });

// ---- the digest leaves only once it was sent (11-25, from PR #70: it was deleted before connSend, so a send that
// failed lost every line in it)
const texts = (m) => (m.get('conn:digest')?.items || []).map((x) => x.text);
const card = (id) => ({ kind: 'match', match: id, for: 'ann', people: [{ handle: id }] });

test('a send that throws keeps the digest; the next flush sends it, once', async () => {
  const { t, m, alarm } = thread();
  await t.connDeliver('reader', 'line a', null, { when: ['count'] });
  await t.connDeliver('reader', 'line b', null, { when: ['count'] });
  const send = t.connSend;
  t.connSend = async () => { throw new Error('channel down'); };
  assert.equal(await t.digestFlush(), null);
  assert.deepEqual(texts(m), ['line a', 'line b']);
  // free again, and tried in a minute without anything else happening
  assert.ok(m.get('conn:digest').items.every((x) => !x.claim && x.tries === 1 && x.retryAt > Date.now()));
  assert.ok(alarm() > Date.now() && alarm() <= Date.now() + 6e4);
  assert.equal(await t.digestDueAt(), m.get('conn:digest').items[0].retryAt);
  t.connSend = send;
  assert.equal(await t.digestFlush(), 'sent');
  assert.equal(t.sent.length, 1);
  assert.match(t.sent[0].text, /1\. line a\n2\. line b/);
  assert.equal(m.get('conn:digest'), undefined);
  await t.digestFlush();
  assert.equal(t.sent.length, 1);
});

test('a send that reports nothing is a failed one too; "held" (kept in their inbox) is not', async () => {
  const { t, m } = thread();
  await t.connDeliver('reader', 'line a', null, { when: ['count'] });
  t.connSend = async () => undefined;
  assert.equal(await t.digestFlush(), null);
  assert.deepEqual(texts(m), ['line a']);
  t.connSend = async () => 'held';
  assert.equal(await t.digestFlush(), 'held');
  assert.equal(m.get('conn:digest'), undefined);
});

test('two flushes at once send each line once', async () => {
  const { t, m } = thread();
  for (let i = 0; i < 12; i++) await t.connDeliver('reader', 'line ' + i, null, { when: ['hour'] });
  assert.equal(m.get('conn:digest').items.length, 12);
  assert.equal(new Set(m.get('conn:digest').items.map((x) => x.id)).size, 12);
  await Promise.all([t.digestFlush(), t.digestFlush(), t.digestFlush()]);
  assert.equal(t.sent.length, 1);
  assert.match(t.sent[0].text, /12\. line 11/);
  assert.equal(m.get('conn:digest'), undefined);
});

test('a flush that starts while another is sending sends nothing, and a line saved meanwhile stays for the next', async () => {
  const { t, m } = thread();
  await t.connDeliver('reader', 'line a', null, { when: ['count'] });
  let release;
  const gate = new Promise((r) => { release = r; });
  t.connSend = async (c, text, pend) => { await gate; t.sent.push({ c, text, pend }); return 'sent'; };
  const first = t.digestFlush();
  while (!m.get('conn:digest').items[0].claim) await new Promise((r) => setTimeout(r, 1));
  // held, with the alarm for the end of the hold (this object stopping mid-send)
  assert.ok(m.get('conn:digest').items[0].claim > Date.now() + 17e4);
  assert.equal(await t.digestFlush(), null);
  await t.connDeliver('reader', 'line b', null, { when: ['count'] });
  release();
  assert.equal(await first, 'sent');
  assert.equal(t.sent.length, 1);
  assert.doesNotMatch(t.sent[0].text, /line b/);
  assert.deepEqual(texts(m), ['line b']);
  assert.equal(await t.digestFlush(), 'sent');
  assert.equal(t.sent.length, 2);
  assert.equal(m.get('conn:digest'), undefined);
});

test('this object stopped mid-send: the lines stay held for three minutes, then go again', async () => {
  const { t, m } = thread();
  await t.connDeliver('reader', 'line a', null, { when: ['count'] });
  const d = m.get('conn:digest');
  m.set('conn:digest', { ...d, items: d.items.map((x) => ({ ...x, claim: Date.now() + 9e4, tries: 1 })) });
  assert.equal(await t.digestFlush(), null);
  assert.equal(t.sent.length, 0);
  assert.equal(await t.digestDueAt(), m.get('conn:digest').items[0].claim);
  m.set('conn:digest', { ...d, items: d.items.map((x) => ({ ...x, claim: Date.now() - 1, tries: 1 })) });
  assert.ok(await t.digestDueAt() <= Date.now());
  assert.equal(await t.digestFlush(), 'sent');
  assert.equal(t.sent.length, 1);
  assert.equal(m.get('conn:digest'), undefined);
});

test('saved cards: the one that failed stays, the others go; rows saved before ids are handled the same', async () => {
  const { t, m } = thread();
  // rows as they were saved before 11-25: no id
  m.set('conn:digest', { when: ['count'], contact: 'reader', items: ['a', 'b', 'c'].map((id) => ({ text: id + ' card', kind: 'match', pend: card(id), at: Date.now() })) });
  const tried = [];
  t.connSend = async (c, text, pend) => { tried.push(text); if (text === 'b card') throw new Error('timeout'); t.sent.push({ c, text, pend }); return 'feishu'; };
  await t.digestFlush();
  assert.deepEqual(tried, ['a card', 'b card', 'c card']);
  assert.deepEqual(texts(m), ['b card']);
  await t.digestFlush();
  assert.deepEqual(tried, ['a card', 'b card', 'c card', 'b card']);
  assert.deepEqual(texts(m), ['b card']);
  t.connSend = async (c, text, pend) => { t.sent.push({ c, text, pend }); return 'feishu'; };
  await t.digestFlush();
  assert.deepEqual(t.sent.map((x) => x.text), ['a card', 'c card', 'b card']);
  assert.deepEqual(t.sent[2].pend, card('b'));
  assert.equal(m.get('conn:digest'), undefined);
});

test('a contact that never takes it: five tries by alarm (1, 2, 4, 8 minutes apart), then it waits with the rest', async () => {
  const { t, m, alarm } = thread();
  await t.connDeliver('reader', 'line a', null, { when: ['count'] });
  t.connSend = async () => { throw new Error('channel down'); };
  const waits = [];
  for (let i = 1; i <= 4; i++) {
    await t.digestFlush();
    const x = m.get('conn:digest').items[0];
    assert.equal(x.tries, i);
    waits.push(Math.round((x.retryAt - Date.now()) / 6e4));
    assert.equal(await t.digestDueAt(), x.retryAt);
  }
  assert.deepEqual(waits, [1, 2, 4, 8]);
  const before = alarm();
  await t.digestFlush();
  assert.equal(m.get('conn:digest').items[0].tries, 5);
  // no time of its own any more: "5 waiting" alone, and one line, sets nothing
  assert.equal(await t.digestDueAt(), null);
  assert.equal(alarm(), before);
  assert.deepEqual(texts(m), ['line a']);
});

test('a request answered meanwhile leaves the digest for good, a live one that could not be sent stays', async () => {
  const now = Date.now();
  const { t, m } = thread({ pairs: { 'ann|p1': { state: 'closed', from: 'p1' }, 'ann|p2': { state: 'knock', from: 'p2', expires: now + 1e6 } } });
  await t.connDeliver('+1555', 'Someone would like to meet you: P1\n\nReply 1', knock(1), { when: ['hour'] });
  await t.connDeliver('+1555', 'Someone would like to meet you: P2\n\nReply 1', knock(2), { when: ['hour'] });
  t.connSend = async () => { throw new Error('channel down'); };
  await t.digestFlush();
  assert.deepEqual(m.get('conn:digest').items.map((x) => x.pair), ['ann|p2']);
});

test('now (no cadence): straight out, as before', async () => {
  const { t } = thread();
  assert.equal(await t.connDeliver('+8613800000000', 'hi', knock(1), null), 'sent');
  assert.equal(t.sent.length, 1);
});

test('digest: with only "5 waiting" lines wait without an alarm, and the fifth sends one combined message', async () => {
  const now = Date.now(), pairs = {};
  for (let i = 1; i <= 5; i++) pairs[`ann|p${i}`] = { state: 'knock', from: `p${i}`, expires: now + 864e5 };
  const { t, m, alarm } = thread({ pairs });
  for (let i = 1; i <= 4; i++) assert.equal(await t.connDeliver('+8613800000000', `有人想认识你：P${i}\n\n回 1 接收`, knock(i), { when: ['count'] }), 'queued');
  assert.equal(t.sent.length, 0);
  // nothing but the fifth sends it (11-03: no one-day cap; what waits is a list they can ask for)
  assert.ok(!alarm());
  assert.equal(m.get('conn:pending').length, 4);
  await t.connDeliver('+8613800000000', '有人想认识你：P5\n\n回 1 接收', knock(5), { when: ['count'] });
  assert.equal(t.sent.length, 1);
  assert.match(t.sent[0].text, /^有 5 个人想认识你/);
  assert.match(t.sent[0].text, /5\. P5/);
  assert.doesNotMatch(t.sent[0].text, /\d\. 有人想认识你/);   // the heading says it once
  assert.equal(m.get('conn:digest'), undefined);
});

test('a request answered meanwhile is left out of the digest', async () => {
  const now = Date.now();
  const { t } = thread({ pairs: { 'ann|p1': { state: 'closed', from: 'p1' }, 'ann|p2': { state: 'knock', from: 'p2', expires: now + 1e6 } } });
  await t.connDeliver('+1555', 'Someone would like to meet you: P1\n\nReply 1', knock(1), { when: ['hour'] });
  await t.connDeliver('+1555', 'Someone would like to meet you: P2\n\nReply 1', knock(2), { when: ['hour'] });
  await t.digestFlush();
  assert.equal(t.sent.length, 1);
  assert.match(t.sent[0].text, /^有 1 个人想认识你/);
  assert.match(t.sent[0].text, /P2/);
});

test('never saved up: they wrote here just now, or the line is in the conversation they are in', async () => {
  const a = thread({ inAt: Date.now() - 6e4 });
  assert.equal(await a.t.connDeliver('+1555', 'x', knock(1), { when: ['hour'] }), 'sent');
  const b = thread();
  await b.m.set('conn:chat', { pair: 'ann|p1', other: 'p1', at: Date.now() - 5 * 6e4 });
  assert.equal(await b.t.connDeliver('+1555', 'P1 says: hi', { pair: 'ann|p1', other: 'p1', kind: 'chat' }, { when: ['hour'] }), 'sent');
  assert.equal(await b.t.connDeliver('+1555', 'P2 says: hi', { pair: 'ann|p2', other: 'p2', kind: 'chat' }, { when: ['hour'] }), 'queued');
});

test('after the digest, "reply: …" goes to the last line passed on; switching to now sends what waited first', async () => {
  const { t, m } = thread();
  await t.connDeliver('+1555', 'P2 says:\nhi\n\n(Reply "reply: …")', { pair: 'ann|p2', other: 'p2', kind: 'chat' }, { when: ['hour'] });
  await t.connDeliver('+1555', 'P1 accepted.', { pair: 'ann|p1', other: 'p1', kind: 'chat' }, null);
  assert.equal(t.sent.length, 2);
  assert.match(t.sent[0].text, /1\. P2 says: hi/);
  assert.equal(t.sent[1].text, 'P1 accepted.');
  assert.equal(m.get('conn:chat').pair, 'ann|p2');
});

test('the alarm side: due at the next break start, sent when it comes', async () => {
  const soon = Date.now() + 20 * 6e4;
  const { t, alarm } = thread({ talks: [{ kind: 'break', start: new Date(soon).toISOString(), end: new Date(soon + 3e5).toISOString() }] });
  await t.connDeliver('+1555', 'P1 says: hi', { pair: 'ann|p1', other: 'p1', kind: 'chat' }, { when: ['breaks'] });
  const due = await t.digestDueAt();
  // the next break today, or (near midnight in Shanghai) the next slot; either way not now
  assert.ok(due > Date.now());
  // the break is today's when it starts before midnight in Shanghai; past it (a run at 23:40+) the next slot may be later
  const day = (ms) => new Date(ms + 8 * 36e5).toISOString().slice(0, 10);
  if (day(soon) === day(Date.now())) assert.ok(due <= soon);
  assert.equal(alarm(), due);
});

test('connPush reads prefs:<handle> only for lines that may wait, and never for attendees without a bot', () => {
  assert.match(pushSrc, /opt\?\.digest && !pk\.startsWith\("c:"\) \? digestCadence\(await env\.RL\.get\(`prefs:\$\{pk\}`/);
  assert.match(pushSrc, /connDeliver\(c, text, pend \|\| null, cad \|\| merge\)/);
  // the six kinds that may wait: a knock card, a note left with it (11-05), connected by their own setting, a line
  // passed on, a contact sent, a gathering's line (gatherTell, 11-27)
  assert.equal((src.match(/\{ digest: true \}\)/g) || []).length, 5);
  assert.ok(src.includes('{ digest: true, from: from || g.owner, sim, ...sim && !own ? { boxOnly: true } : {} })'), 'a gathering\'s line (11-29: with who it is from)');
  // and the alarm comes back to the digest after each turn
  assert.match(src, /if \(!await this\.ctx\.storage\.get\("inflight"\)\) await this\.digestArm\(\)/);
  // "有人找我吗" takes only the lines no flush is sending, and removes exactly those (11-25): a flush mid-send keeps its own
  assert.match(src, /const dg = await this\.digestOpen\(\);\n      if \(dg\?\.items\?\.length\) \{\n        await this\.digestDone\(dg\.items\);/);
  assert.equal((src.match(/\.delete\("conn:digest"\)/g) || []).length, 1);
});

// What a NeurIPS 2026 contact gets is NeurIPS's, not AIE Shanghai's (11-29, the user: "开始修复…之前探查所有写死的地方"):
// the entry welcome, the model's clock, a fresh chat a pasted hand opens, the DingTalk menu title and Feishu's link
// preview. The modules' own behaviour, and the relay bundle's methods run with stand-ins.
import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { entryWelcome } from '../../relink-relay/live/instant/entry-welcome.js';
import { eventDayLine, eventClock } from '../../relink-relay/live/network/event-clock.js';
import { dingtalkWelcomeCard } from '../../relink-relay/live/instant/dingtalk.js';
import { NODE_PLUGINS, nodeConf } from '../../relink-relay/live/node-config.js';
import { eventDayLine as OLD_DAY_LINE } from './fixtures/event-day-line-1126.mjs';

const kv = () => { const m = new Map(); return { m, get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } }; };
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (s, from, to) => { const a = s.indexOf(from), b = s.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} .. ${to}`); return s.slice(a, b); };

test('entry welcome: the contact\'s event\'s own, once; an event without one sends nothing and is not marked', async () => {
  const AIE = { zh: { head: '欢迎来到 AI Engineer Shanghai' } };
  const run = async (W) => {
    const env = { RL: kv() }, sent = [];
    const deps = { pulse: async () => {}, pulseWho: (x) => x, imContact: async () => ({ contact: 'feishu:ou_test1' }), welcomeFor: async () => W };
    const r1 = await entryWelcome(env, 'feishu', 'ou_test1', {}, async (w) => { sent.push(w); }, deps);
    const r2 = await entryWelcome(env, 'feishu', 'ou_test1', {}, async (w) => { sent.push(w); }, deps);
    return { r1, r2, sent, marked: env.RL.m.has('welcomed:feishu:ou_test1') };
  };
  const aie = await run(AIE);
  assert.deepEqual(aie, { r1: true, r2: false, sent: [AIE], marked: true });
  const neurips = await run(null);
  assert.deepEqual(neurips, { r1: false, r2: false, sent: [], marked: false }, 'NeurIPS has no fixed welcome: the first message is answered as any other');
  // a lookup that fails sends no welcome, rather than AIE's
  const env = { RL: kv() }, sent = [];
  assert.equal(await entryWelcome(env, 'dingtalk', 'u1', {}, async (w) => sent.push(w), { pulse: async () => {}, pulseWho: (x) => x, imContact: async () => ({ contact: 'dingtalk:u1' }), welcomeFor: async () => { throw new Error('down'); } }), false);
  assert.deepEqual(sent, []);
});

test('every entry greeting goes through the event\'s welcome: Feishu, DingTalk and WeCom no longer pass the built-in one', () => {
  assert.doesNotMatch(src, /welcomeHead: WELCOME\.zh\.head/);
  assert.doesNotMatch(src, /content: WELCOME\.zh\.head \} \}, \.\.\.welcomeCard\(true\)\]/);
  assert.ok(src.includes('welcomeFor: async (contact) => await doStub(env.CONTACT, contact + "|enam").nodeWelcome() || (o.intro ? { intro: { zh: introGreeting(netName(NODE_DEFAULT), true), en: introGreeting(netName(NODE_DEFAULT), false) } } : null)'));
  assert.match(src, /template_card: wecomWelcomeCard\(W\)/);
  const ding = readFileSync(new URL('../../relink-relay/live/instant/dingtalk-webhook.js', import.meta.url), 'utf8');
  assert.match(ding, /entryWelcome\(env, "dingtalk", uid, im, async \(W\) => \{\n\s+if \(W\?\.intro\) \{ const zh = await dingtalkUserZh\(env, uid\);[^\n]*\n\s+await dingtalkApi\(env, im, "sampleText", \{ content: welcomeHead\(W\) \}\);\n\s+await dingtalkMsg\(env, im, "actionCard", welcomeCard\(true, W\)\);/);
  const fs = readFileSync(new URL('../../relink-relay/live/instant/feishu-webhook.js', import.meta.url), 'utf8');
  assert.match(fs, /entryWelcome\(env, "feishu", who, im, \(W\) => feishuMsg\([^]*?elements: welcomeElements\(W\)/);
});

test('the model\'s clock is the event\'s: AIE Shanghai word for word as before, NeurIPS in UTC with each venue, another in UTC', () => {
  // the old line, from the commit before this change, for the same moments and talks
  const oldLine = OLD_DAY_LINE;
  const talks = [{ start: '2026-11-05T01:00:00Z' }, { start: '2026-11-06T02:00:00Z' }];
  const aie = nodeConf('aie-shanghai-2026');
  for (const at of ['2026-11-04T10:00:00Z', '2026-11-05T03:30:00Z', '2026-11-06T09:05:00Z', '2026-11-08T00:00:00Z']) {
    assert.equal(eventDayLine(talks, aie, Date.parse(at)), oldLine(talks, 'aie-shanghai-2026', Date.parse(at)), at);
  }
  assert.deepEqual(eventClock(aie), [8, 'Shanghai time (UTC+8)']);
  const nr = eventDayLine(null, nodeConf('neurips-2026'), Date.parse('2026-12-08T05:42:00Z'));
  assert.equal(nr, 'NOW: Tue 12/8 05:42 UTC; Sydney time (AEDT) Tue 12/8 16:42, Atlanta time (EST) Tue 12/8 00:42, Paris time (CET) Tue 12/8 06:42.');
  assert.doesNotMatch(nr, /Shanghai/);
  assert.equal(eventDayLine(null, nodeConf('some-event'), Date.parse('2026-12-08T05:42:00Z')), 'NOW: Tue 12/8 05:42 UTC.');
  // the relay keeps AIE's clock for its test variants
  const wrap = cut(src, '// on the event\'s own clock (network/event-clock.js)', '// what is on now and next in each room');
  const relayLine = new Function('nodeConf', 'NODE_PLUGINS', 'eventDayLineOf', `${wrap}\nreturn eventDayLine;`)(nodeConf, NODE_PLUGINS, eventDayLine);
  assert.match(relayLine(talks, 'aie-shanghai-2026-hx', Date.parse('2026-11-05T03:30:00Z')), /Shanghai time \(UTC\+8\)\. Today is DAY ONE/);
  assert.match(relayLine(null, 'neurips-2026', Date.parse('2026-12-08T05:42:00Z')), /^NOW: Tue 12\/8 05:42 UTC; Sydney/);
});

test('a fresh chat a pasted hand opens is in the visit\'s event only (HAND_EVENT_ONLY), else as before', async () => {
  const body = cut(src, '  async handOver(contact, h) {', '  // WeChat sends a forwarded article');
  const handOver = new Function('doStub', 'projectLog', `return (async function ${body.trim().replace(/^async handOver/, 'handOver')});`)(() => ({ nodesOf: async () => ['neurips-2026'], handOut: async () => null }), { error() {} });
  const thread = (on, log = []) => {
    const m = new Map([['nodes', ['aie-shanghai-2026']], ['route', { log }]]);
    return { m, env: { HAND_EVENT_ONLY: on ? 'on' : undefined, RL: kv() }, ctx: { storage: { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } } },
      joinNode: async (node) => { const next = [...new Set([...(m.get('nodes') || []), node])]; m.set('nodes', next); m.set('node', node); return { nodes: next, node }; },
      wantedClaim: async () => null };
  };
  const h = { node: 'neurips-2026', web: 'web-s0123456789ab', lang: 'en' };
  const on = thread(true); await handOver.call(on, 'feishu:ou_test1', h);
  assert.deepEqual(on.m.get('nodes'), ['neurips-2026']);
  assert.equal(on.m.get('node'), 'neurips-2026');
  const off = thread(false); await handOver.call(off, 'feishu:ou_test1', h);
  assert.deepEqual(off.m.get('nodes'), ['aie-shanghai-2026', 'neurips-2026'], 'production keeps the channel event beside it');
  const talked = thread(true, [{ from: 'user', text: 'hi' }]); await handOver.call(talked, 'feishu:ou_test1', h);
  assert.deepEqual(talked.m.get('nodes'), ['aie-shanghai-2026', 'neurips-2026'], 'a chat already used keeps what it was in');
  assert.match(readFileSync(new URL('../../relink-relay/live/wrangler.staging.toml', import.meta.url), 'utf8'), /^HAND_EVENT_ONLY = "on"$/m);
  assert.match(readFileSync(new URL('../../relink-relay/live/wrangler.toml', import.meta.url), 'utf8'), /^HAND_EVENT_ONLY = "on"$/m);
});

test('DingTalk menu and message titles: the event\'s own, else no event\'s name', () => {
  const w = { items: [], meetTitle: 'm', meet: 'x', reply: 'r', tail: '' };
  assert.equal(dingtalkWelcomeCard(true, { ...w, title: 'NeurIPS 2026 菜单' }, 'q', 'https://www.neu.rip/').title, 'NeurIPS 2026 菜单');
  assert.equal(dingtalkWelcomeCard(true, w, 'q', 'https://aie.and.bot/').title, 'AIE Shanghai 菜单');
  const ding = readFileSync(new URL('../../relink-relay/live/instant/dingtalk.js', import.meta.url), 'utf8');
  assert.doesNotMatch(ding, /\|\| "AIE Shanghai"/);
});

test('texts that named AIE Shanghai for every event now name the event', () => {
  assert.doesNotMatch(src, /people"\} at AIE Shanghai left/);
  assert.match(src, /people"\} at \$\{netName\(w\.node\)\} left you a note/);
  assert.match(src, /content: `Two attendees at \$\{evName\} have just agreed/);
  assert.match(src, /Tap the button on \$\{spentSite\} again/);
  assert.match(src, /talks:\$\{C\.S\?\.node \|\| PROGRAM\.node\}/);
  assert.match(src, /paceArm\(contact, me\.handle, await st\.get\("node"\) \|\| env\.IM_NODE \|\| IM_NODE\)/);
  assert.match(src, /pcOf\(env, env\.IM_NODE \|\| IM_NODE\) \|\| pcOf\(env, NODE_DEFAULT\)/);
  const fs = readFileSync(new URL('../../relink-relay/live/instant/feishu-webhook.js', import.meta.url), 'utf8');
  assert.match(fs, /nr \? \["NeurIPS 2026 网络", "NeurIPS 2026 network"/);
});

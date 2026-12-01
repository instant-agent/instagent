import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchCard } from '../../relink-relay/live/match.js';

// (11-04, the user: "他进桌只是影响消息推送的时间，但是他在 table 里是及时的就好了", and "handle 后面要带一个很简短的介绍，
// 然后出人物卡片"): a table or pair waits for the reader's digest when they chose one; each name gets a few words
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const msrc = readFileSync(new URL('../../relink-relay/live/match.js', import.meta.url), 'utf8');

test('match cards go through the reader\'s Notification setting; the saved ones go out as the same cards', async () => {
  assert.match(src, /deliver: async \(c, text, pend\) => connThread\(env, c\)\.connDeliver\(c, text, pend, pend\?\.kind === "match" && !pend\.hold && pend\.for \? digestCadence\(await env\.RL\.get\(`prefs:\$\{pend\.for\}`, "json"\)/);
  assert.match(src, /\.\.\.pend\?\.kind === "match" \? \{ pend \} : \{\}/);
  // (11-25, PR #70: the source line this pinned is gone, each saved card is now held, sent, then removed; so the flush
  // itself is run) each card goes to connSend with its own text and pend, and leaves the digest after its send
  const flush = src.slice(src.indexOf('  async digestFlush()'), src.indexOf('  // both said yes:', src.indexOf('  async digestFlush()')));
  const thread = new Function(`return new class { ${flush} }`)();
  const items = ['first', 'second'].map((id) => ({ id, kind: 'match', text: id + ' card', pend: { kind: 'match', match: id, people: [id] } }));
  const calls = [];
  thread.ctx = { storage: {} };
  thread.digestOpen = async () => ({ contact: 'reader', items });
  thread.digestClaim = async (rows) => rows;
  thread.connSend = async (...args) => { calls.push(args); return 'held'; };
  thread.digestDone = async (rows) => { if (rows.length) calls.push([rows[0].id, 'done']); };
  thread.digestBack = async (rows) => calls.push([rows[0].id, 'back']);
  await thread.digestFlush();
  assert.deepEqual(calls, items.flatMap((x) => [['reader', x.text, x.pend], [x.id, 'done']]));
});

test('a pushed card names each one with a few words, pictures or not', () => {
  assert.match(msrc, /const roles = how\?\.push && deps\.role \?/);
  assert.match(src, /role: async \(h, aff, zh\) => isChatKey\(h\) \? "" : whoFew\(env, h, aff, zh\)/);
  const p = { kind: 'pair', members: ['a', 'b'], names: { b: 'Bo Li' }, affs: { b: 'Moonshot AI (Kimi) — inference team, previously at a long list of places' } };
  assert.match(matchCard(p, 'a', 'why', false, ['b'], { b: 'LLM inference engineer at Moonshot' }), /Bo Li \(@b\): LLM inference engineer at Moonshot/);
  assert.match(matchCard(p, 'a', 'why', false, null, { b: 'LLM inference engineer at Moonshot' }), /Bo Li \(@b · LLM inference engineer at Moonshot\)/);
  assert.match(matchCard(p, 'a', 'why', false), /@b · Moonshot AI/);
});

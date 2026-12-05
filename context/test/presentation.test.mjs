import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { linkedAccountsOf, readingMessageOf } from '../site/join/presentation.mjs';

const link = (url, extra = {}) => ({ iid: url, kind: 'link', status: 'done', role: 'self', url, version: 1, ...extra });
const completed = items => ({ phase: 'completed', meta: { build: { state: 'done', steps: { ingest: 'done' } } }, items });

test('only imported own profiles are shown as linked, with local icons', () => {
  const state = completed([
    link('https://github.com/ming'), link('https://www.xiaohongshu.com/user/profile/12345?source=share'),
    link('https://github.com/ming/repository'), link('https://github.com/login'),
    link('https://github.com/failed', { status: 'error' }), link('https://github.com/waiting', { status: 'waiting' }),
    link('https://github.com/aboutme', { role: 'about' }), link('https://github.com/removed', { removed: true }),
  ]);
  const accounts = linkedAccountsOf(state);
  assert.deepEqual(accounts.map(account => account.id), ['github', 'xiaohongshu']);
  assert.equal(accounts[1].url, 'https://www.xiaohongshu.com/user/profile/12345');
  for (const account of accounts) assert.ok(existsSync(new URL(`../site/join/icons/${account.id}.svg`, import.meta.url)));
});

test('lookalike domains, credentials and unsafe protocols never create social checks', () => {
  assert.deepEqual(linkedAccountsOf(completed([
    link('https://github.com.attacker.test/ming'), link('https://github.com@attacker.test/ming'),
    link('https://attacker@github.com/ming'), link('javascript:alert(1)'), link('not a URL'),
  ])), []);
});

test('only the exact material versions captured in the completed build are linked', () => {
  const state = completed([link('https://github.com/included'), link('https://github.com/new'), link('https://github.com/changed', { version: 2 })]);
  state.meta.build.sourceItems = [{ iid: state.items[0].iid, version: 1 }, { iid: state.items[2].iid, version: 1 }];
  assert.deepEqual(linkedAccountsOf(state).map(account => account.url), ['https://github.com/included']);
  assert.deepEqual(linkedAccountsOf({ ...state, phase: 'building' }), []);
  state.phase = 'completed_with_warnings'; state.meta.build.steps.ingest = 'failed';
  assert.deepEqual(linkedAccountsOf(state), []);
});

test('multiple posts do not become profiles and repeated profile URLs are deduplicated', () => {
  const accounts = linkedAccountsOf(completed([
    link('https://x.com/ming/status/123'), link('https://instagram.com/p/post'),
    link('https://github.com/ming'), link('https://www.github.com/ming/?tab=repositories'),
    link('https://linkedin.com/in/ming'), link('https://youtube.com/@ming'), link('https://douyin.com/user/ming'),
  ]));
  assert.deepEqual(accounts.map(account => account.id), ['github', 'linkedin', 'youtube', 'douyin']);
  for (const account of accounts) assert.ok(existsSync(new URL(`../site/join/icons/${account.id}.svg`, import.meta.url)));
});

test('task messages remain persistent for queued, waiting and failed tasks', () => {
  const waiting = { phase: 'processing', meta: { id: 'one' }, items: [{ status: 'waiting' }] };
  const message = readingMessageOf(waiting);
  assert.equal(message.persistent, true); assert.match(message.text, /等待补读 1/);
  assert.equal(readingMessageOf({ ...waiting, stateSeq: 123 }).key, message.key, 'poll sequence alone must not reopen a dismissed message');
  const failed = readingMessageOf({ phase: 'collecting', items: [{ status: 'error' }] });
  assert.equal(failed.persistent, true); assert.equal(failed.tone, 'error'); assert.match(failed.text, /重试/);
  const done = readingMessageOf({ phase: 'ready', items: [{ status: 'done' }] });
  assert.equal(done.persistent, false); assert.equal(done.tone, 'success');
  assert.equal(readingMessageOf(completed([{ status: 'done' }])), null);
});

test('reserved uploads and processing states cannot report false completion', () => {
  const reserved = readingMessageOf({ phase: 'processing', items: [{ status: 'reserved' }] });
  assert.equal(reserved.tone, 'processing'); assert.equal(reserved.persistent, true); assert.match(reserved.text, /排队 1/);
  const authoritative = readingMessageOf({ phase: 'processing', items: [{ status: 'reserved' }], activity: { queued: 1 } });
  assert.match(authoritative.text, /排队 1/);
  assert.equal(readingMessageOf({ phase: 'processing', items: [{ status: 'unknown' }] }).persistent, true);
  assert.equal(readingMessageOf({ phase: 'collecting', items: [{ status: 'cancelled' }] }), null);
});

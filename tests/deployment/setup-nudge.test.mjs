import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NUDGE_MS, nudgeArmed, nudgeFire, nudgeState, nudgeText } from '../../relink-relay/live/nudge.js';

// the nudge after setup went quiet (11-05, the user: "针对 Bot 建了但没有 confirm 的这种情况，我们可以在等 5 分钟之后给他发一条
// 总结，包含他前面已经输入内容的简要总结，并给他生成一个 handle 让他确认。确认了就可以建")
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const join = readFileSync(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');
const ob = { started: 1, mat: 1 };
const T0 = 1_000_000_000;
const draft = { summary: '你在微软做 RAG 工程。\n这次想认识做 agent 评测的人。', handle: 'mingluo', chosen: false, pending: 0 };
const fire = (o = {}) => {
  const sent = [];
  return nudgeFire({ ob, nz: o.nz, now: o.now ?? T0 + NUDGE_MS, lastIn: o.lastIn || 0, zh: o.zh ?? true,
    built: async () => !!o.built, draft: async () => o.draft || draft, deliver: async (t) => { sent.push(t); return 'feishu'; } }).then((r) => ({ ...r, sent }));
};

test('setup activity arms the nudge five minutes out, and again from each new activity', () => {
  const a = nudgeArmed(ob, null, 'web-s123', T0);
  assert.equal(a.due, T0 + NUDGE_MS);
  assert.equal(a.contact, 'web-s123');
  const b = nudgeArmed(ob, a, 'web-s123', T0 + 120e3);
  assert.equal(b.due, T0 + 120e3 + NUDGE_MS);
  // not after setup_skip, a confirm, before setup started, or once sent
  assert.equal(nudgeArmed({ ...ob, skip: 1 }, null, 'c', T0), null);
  assert.equal(nudgeArmed({ ...ob, confirmedAt: 1 }, null, 'c', T0), null);
  assert.equal(nudgeArmed({ started: false }, null, 'c', T0), null);
  assert.equal(nudgeArmed(ob, { sent: { at: 1 } }, 'c', T0), null);
  assert.equal(nudgeArmed(ob, { off: 'confirmed' }, 'c', T0), null);
});

test('one nudge after five quiet minutes, with the summary and the handle', async () => {
  const nz = nudgeArmed(ob, null, 'web-s123', T0);
  const r = await fire({ nz });
  assert.equal(r.out, 'sent');
  assert.equal(r.sent.length, 1);
  assert.match(r.sent[0], /你在微软做 RAG 工程。\n这次想认识做 agent 评测的人。/);
  assert.match(r.sent[0], /@mingluo，想用别的直接告诉我/);
  assert.match(r.sent[0], /回我「确认」，马上上线/);
  assert.deepEqual({ ...r.nz.sent, at: 0 }, { at: 0, handle: 'mingluo', chosen: false, via: 'feishu' });
  // no second one
  const again = await fire({ nz: r.nz, now: T0 + 10 * NUDGE_MS });
  assert.equal(again.out, 'off');
  assert.equal(again.sent.length, 0);
  assert.equal(nudgeArmed(ob, r.nz, 'web-s123', T0), null);
});

test('a later message postpones it; no nudge after a confirm, a skip or without material', async () => {
  const nz = nudgeArmed(ob, null, 'c', T0);
  const w = await fire({ nz, lastIn: T0 + 60e3 });
  assert.equal(w.out, 'wait');
  assert.equal(w.rearm, T0 + 60e3 + NUDGE_MS);
  assert.equal((await fire({ nz, built: true })).out, 'confirmed');
  assert.equal((await fire({ nz, draft: { error: 'confirmed' } })).out, 'confirmed');
  const none = await fire({ nz, draft: { error: 'nothing_read' } });
  assert.equal(none.out, 'nothing');
  assert.equal(none.sent.length, 0);
  assert.equal((await nudgeFire({ ob: { ...ob, skip: 1 }, nz, now: T0 + NUDGE_MS })).out, 'off');
  assert.equal((await nudgeFire({ ob: { ...ob, confirmedAt: 1 }, nz, now: T0 + NUDGE_MS })).out, 'off');
  // the summary failing: once more later, then let go
  const f1 = await fire({ nz, draft: { ...draft, summary: '' } });
  assert.equal(f1.out, 'retry');
  assert.equal((await fire({ nz: f1.nz, now: f1.rearm, draft: { ...draft, summary: '' } })).out, 'failed');
});

test('the text: their own handle, none, English', () => {
  assert.match(nudgeText(true, { ...draft, handle: 'ming', chosen: true }), /handle 用你定的 @ming。/);
  assert.match(nudgeText(true, { ...draft, handle: '' }), /还差一个 handle，想用什么告诉我/);
  const en = nudgeText(false, { summary: "You build RAG at Microsoft.", handle: 'mingluo', pending: 2 });
  assert.match(en, /Your handle would be @mingluo; if you'd like another, just tell me\. If that's right, reply "confirm"/);
  assert.match(en, /2 more still reading/);
});

test('STATE says it was sent and which handle, so their yes is set_handle then setup_confirm', () => {
  const s = nudgeState({ sent: { at: T0, handle: 'mingluo' } }, T0 + 6e4 * 3);
  assert.match(s, /3 min ago/);
  assert.match(s, /set_handle \{handle: "mingluo"\} and then setup_confirm/);
  assert.match(nudgeState({ sent: { at: T0, handle: 'ming', chosen: true } }, T0), /is setup_confirm;/);
  assert.equal(nudgeState({ sent: { at: T0, handle: 'x' } }, T0 + 3 * 864e5), '');
  assert.equal(nudgeState(null, T0), '');
});

test('the relay wires it: armed by setup tools and notices, fired by the alarm, in STATE', () => {
  assert.match(src, /if \(tool !== "setup_confirm" && tool !== "setup_skip"\) await this\.nudgeArm\(C\.contact\)/);
  assert.match(src, /await this\.nudgeTick\(\)\.catch/);
  assert.match(src, /const nl = nudgeState\(await this\.ctx\.storage\.get\("ob:nudge"\), vnow\);/);
  assert.match(src, /draft: \(\) => wxkfJoinCall\(this\.env, "im\/nudge"/);
  assert.match(src, /deliver: \(text\) => this\.connDeliver\(contact, text, null, null\)/);
  assert.match(src, /tools: \["nudge"\]/);
  assert.match(join, /p === "\/join\/api\/im\/nudge"/);
  assert.match(join, /async imNudge\(zhIn = null\)/);
  assert.match(join, /if \(meta\.build \|\| meta\.reviewed\) return \{ error: "confirmed" \};/);
});

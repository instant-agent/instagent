import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROGRAM } from '../../relink-relay/live/program.js';

// notes for a talk's speakers and the programme as pictures (relink-relay/live/index.js, 11-04, the user: "留言汇总给讲者，
// 无论是否有bot……如果有bot了就直接每5条合并下推给他"; "其他人看不到"; "讲者全天都可以"; "一次可以先只发不超过8张（不要硬凑）")
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
const fns = cut('var NOTE_BATCH = 5, SHOTS_MAX = 8;', '// one note: kept');
const N = new Function('PROGRAM', '__name', 'doStub', `var netName = (node) => ({ "neurips-2026": "NeurIPS 2026" })[node] || "AIE Shanghai";\nvar agendaPick = (x, zh) => x && typeof x === "object" ? (zh ? x.cn || x.en : x.en || x.cn) || "" : String(x || "");\n${fns}\nreturn { talkOfShot, shotOfTalk, speakerTalk, speakerCands, noteDigest, NOTE_BATCH, SHOTS_MAX };`)(PROGRAM, (f) => f, () => ({}));

const talks = [
  { id: 'aiesh26-joey-wang', code: 't12', kind: 'talk', title: 'Harvey内部的上万次Agent PR', start: '2026-11-05T14:05:00+08:00', end: '2026-11-05T14:20:00+08:00', speakers: [{ handle: 'joeywang', name: { en: 'Joey Wang', cn: 'Joey Wang' } }] },
  { id: 'aiesh26-community-panel', code: 't08', kind: 'panel', title: 'AI时代的社区', start: '2026-11-05T13:00:00+08:00', end: '2026-11-05T13:40:00+08:00', speakers: [{ handle: 'koji', name: { en: 'Koji', cn: '杨远骋（Koji）' } }, { handle: 'kaiqu', name: { en: 'Kai Qu', cn: '曲凯' } }] }
];

test('a programme picture and its talk find each other, also when the ids differ (a panel)', () => {
  assert.equal(N.talkOfShot(talks, 'joey-wang').id, 'aiesh26-joey-wang');
  const panel = PROGRAM.sessions.find((s) => s.names.includes('曲凯') || s.names.includes('Kai Qu'));
  if (panel) assert.equal(N.talkOfShot(talks, panel.id)?.id, 'aiesh26-community-panel');
  assert.equal(N.shotOfTalk(talks[0]).id, 'joey-wang');
});

test('"@speaker" names them by handle or by either name, brackets left out', () => {
  assert.equal(N.speakerTalk(talks, '@曲凯').sp.handle, 'kaiqu');
  assert.equal(N.speakerTalk(talks, 'kaiqu').t.id, 'aiesh26-community-panel');
  assert.equal(N.speakerTalk(talks, '杨远骋').sp.handle, 'koji');
  assert.equal(N.speakerTalk(talks, 'joeywang').sp.handle, 'joeywang');
  assert.equal(N.speakerTalk(talks, '@nobody'), null);
});

test('a speaker is found by handle, name or part of a name, with or without @ (11-04)', () => {
  const k = (t) => N.speakerCands(talks, t).map((c) => c.key);
  assert.deepEqual(k('@曲凯讲得太好了'), ['kaiqu']);
  assert.deepEqual(k('@kaiqu 讲得好'), ['kaiqu']);
  assert.deepEqual(k('@joey great talk'), ['joeywang']);
  assert.deepEqual(k('@Joey Wang 讲得好'), ['joeywang']);
  assert.deepEqual(k('@远骋 社区那段很好'), ['koji']);
  assert.deepEqual(k('@koji'), ['koji']);
  assert.deepEqual(N.speakerCands([...talks, { id: 'x', speakers: [{ handle: 'aj', name: { en: 'AJ', cn: 'AJ' } }], start: '2026-11-05T13:00:00+08:00' }], '@AJ 讲得好').map((c) => c.key), ['aj']);
  assert.deepEqual(k('@kaiquan hi'), []);
  assert.deepEqual(k('@曲 好'), []);
  assert.deepEqual(k('@jo hi'), []);
  assert.deepEqual(k('@nobody hi'), []);
  // no @ needed (11-04, the user: "不要定有@ 这个符号哦"): a name anywhere, Latin ones as words
  assert.deepEqual(k('曲凯那场讲得太好了'), ['kaiqu']);
  assert.deepEqual(k('想跟 joey 说一下 PR 那段很有用'), ['joeywang']);
  assert.deepEqual(k('Joey Wang great talk'), ['joeywang']);
  assert.deepEqual(k('the kaiquan thing'), []);
  assert.deepEqual(k('议程里有哪些讲评测的'), []);
  assert.deepEqual(k('Koji 那段社区冷启动很有意思'), ['koji']);
});

test('a speaker with a bot gets five at a time, merged; nothing is shown to other attendees', () => {
  assert.equal(N.NOTE_BATCH, 5);
  assert.equal(N.SHOTS_MAX, 8);
  assert.match(N.noteDigest(talks[0], [{ text: 'a' }, { text: 'b' }], true), /^AIE Shanghai 上有人给你留言（《Harvey内部的上万次Agent PR》，2 条）：\n• a\n• b$/);
  const take = cut('  async noteTake(h, k) {', '  async noteList()');
  assert.match(take, /if \(pend\.length < k\) return null;/);
  assert.match(cut('async function talkNote(', '__name(talkNote'), /presetOf\(env, p\.handle\) \|\| !await connContactOf\(env, p\.handle\)\) continue;[\s\S]*connPush\(env, p\.handle, noteDigest/);
  // comments in a talk, its card and the harness's tool are notes now; no one reads others'
  assert.ok(!src.includes('大家都能看到'));
  assert.ok(!/room\.talkComment\(/.test(src));
  assert.match(src, /msg = await this\.noteMine\(t, contact, zh\);/);
  assert.match(src, /if \(tool === "talk_comments"\) return \{ show: await this\.noteMine\(t, C\.contact, zh\) \};/);
});

test('notes are read ahead of both modes: a reply on a picture; "@speaker …" only when Jev reads it as words for them', () => {
  const at = src.indexOf('const nt = vis ? null : await this.noteTurn(contact, text, threadRef, onPart, HON)');
  assert.ok(at > 0 && at < src.indexOf('    } else if (HON) {\n      // the harness: what waits'));
  const nt = cut('  async noteTurn(contact, text, threadRef, onPart, harness = false) {', '  async noteMine(');
  assert.match(nt, /\/\^prog:\(\[a-z0-9-\]\+\)\$\//);
  assert.match(nt, /note:await/);
  // the @ token only finds the speaker; whether it is a note is Jev's (meeting them or asking stays with the router)
  assert.match(nt, /const at = ask \|\| !harness, wait/);
  assert.match(nt, /const j = await jevNote\(this\.env, s, cands\)/);
  assert.match(nt, /if \(j\?\.pick && j\.note >= 0\.75\)/);
  assert.match(src, /async function jevNote\(env, text, cands\)[\s\S]*typesafe\/jev-1\.13[\s\S]*who: \{ type: "choice"[\s\S]*wanting to meet or be introduced/);
  // the harness decides with a tool of its own
  assert.match(src, /- speaker_note \{speaker: /);
  assert.match(src, /\|talk_results\|speaker_note\|follow\|about_service\|transcript\|programme\)\$\//);
  assert.match(src, /case "speaker_note": \{/);
});

test('the archive\'s pictures: up to eight, each with its message id; more are offered; the shape is a line each', () => {
  const blk = cut('    // the archive\'s answer (11-04', '      } catch (e) { console.error("program shots"');
  assert.match(blk, /show = shots\.slice\(0, SHOTS_MAX\)/);
  assert.match(blk, /await push\("", to, \[s\.img\], \{ ref: `prog:\$\{s\.id\}` \}\)/);
  assert.ok(!/filter\(\(s, i, a\) => a\.length === 1\)/.test(src));
  assert.match(src, /lastId = await this\.sendOrdered\(contact, body, to, media, opts\);/);
});

test('the agenda tapped on iMessage, WeChat and DingTalk is the pictures of now and next; Feishu\'s row says 看这场', () => {
  const ag = cut('async function agendaSend(env, im, ask, o = {}) {', '\n}\n');
  assert.match(ag, /const hot = v\.groups\.flatMap[\s\S]*slice\(0, 4\)/);
  assert.match(ag, /\[\[img:\/program\/\$\{v\.zh \? "zh" : "en"\}\/\$\{x\.s\.id\}\.jpg\]\]/);
  assert.ok(!src.includes('content: v.zh ? "问问" : "Ask"'));
});

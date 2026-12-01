import './log-test-context.mjs';
import { NODE_PLUGINS } from '../../relink-relay/live/node-config.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { PROGRAM } from '../../relink-relay/live/program.js';

// the official programme's session pictures (relink-relay/live/program.js, 11-02): which talks an archive answer is
// about, and the archive speaking as the event's own name. The relay is one bundle, so these lines are read out of it.
// event names come from node-config.js: the snippets below are evaluated on their own, so its data is written in
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8').replaceAll('NODE_PLUGINS', `(${JSON.stringify(NODE_PLUGINS)})`);
const part = src.slice(src.indexOf('// who an answer is from'), src.indexOf('function turnText('));
const names = src.match(/^var NET_NAMES = .*$/m)[0];
const P = new Function('PROGRAM', '__name', `${names}\nconst presetNow = () => null;\nfunction netName(node) { return NET_NAMES[node] || NET_NAMES["aie-shanghai-2026"]; }\n${part}\nreturn { whoLine, programShots, PROG_IMG, progUrl };`)(PROGRAM, (f) => f);

test('every session has its two pictures on aie.and.bot, and its anchor on the official page', () => {
  // 51 since the site's Nov 4 update (Utsav Singhal's talk gone)
  assert.equal(PROGRAM.sessions.length, 51);
  for (const s of PROGRAM.sessions) for (const l of ['en', 'zh']) assert.ok(existsSync(new URL(`../../relink-onepager/aie-site/site/program/${l}/${s.id}.jpg`, import.meta.url)), `${l}/${s.id}`);
});

test('an answer gets a picture for every session it names, in the order it names them (11-04: up to 8 are sent)', () => {
  const one = P.programShots('Ryo Lu 的分享是《当我们什么都能做，还知道自己想做什么吗？》，10:25 在主会场。', true);
  assert.deepEqual(one.map((s) => s.id), ['ryo-lu']);
  assert.equal(one[0].img, 'https://aie.and.bot/program/zh/ryo-lu.jpg');
  assert.match(one[0].cap, /ai\.engineer\/shanghai\/2026\/program#session-ryo-lu/);
  const two = P.programShots('Chen Wang (Baseten) talks inference; later Ryo Lu on what we want.', false);
  assert.deepEqual(two.map((s) => s.id), ['chen-wang', 'ryo-lu']);
  // a shared talk is one session, whichever of its speakers is named
  assert.deepEqual(P.programShots('David Li on post-training for search', false).map((s) => s.id), ['david-li-alex-triplett']);
  const many = P.programShots('Ryo Lu, Chen Wang, Marco Casalaina and Clemens Rawert all speak in the morning.', false);
  assert.deepEqual(many.map((s) => s.id), ['ryo-lu', 'chen-wang', 'marco-casalaina', 'clemens-rawert']);
  assert.deepEqual(P.programShots('Nothing about any talk here.', false), []);
});

test('the archive speaks as AIE Shanghai; a person as their @handle; the picture marker points at aie.and.bot', () => {
  assert.equal(P.whoLine('archive-aie-shanghai-2026'), 'AIE Shanghai');
  assert.equal(P.whoLine('ryolu'), '@ryolu');
  const m = '[[img:/program/zh/ryo-lu.jpg]] 官方议程：https://x'.match(P.PROG_IMG);
  assert.equal(P.progUrl(m), 'https://aie.and.bot/program/zh/ryo-lu.jpg');
  assert.equal(m[3], '官方议程：https://x');
});

import './log-test-context.mjs';
// 2.4 (11-29 recheck): a summon turn took about 60 s ("Still answering…" at 46 s). The gathering is made and answered at
// once; what it is for matching (a model call), the log rows and the line to each one invited run after the answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const route = src.slice(src.indexOf('async function gatherRoute('), src.indexOf('__name(gatherRoute, "gatherRoute");'));

test('the chat\'s summon answers once the gathering exists; the rest runs after, the invitations all at once', () => {
  assert.match(route, /async function gatherRoute\(req, env, sub, me, log, dirP, out, bg = null\)/);
  const after = route.slice(route.indexOf('const after = async () => {'), route.indexOf('if (bg) bg('));
  for (const step of ['gatherParts(env, title)', 'gatherSync(env, r.g)', 'await Promise.all(r.g.invited.map((x) => gatherTell(']) assert.ok(after.includes(step), step);
  assert.match(route, /if \(bg\) bg\(after\(\)\.catch\(\(e\) => projectLog\.error\("gather after", 0, e\)\)\);\n\s+else await after\(\);/);
  assert.match(src, /Promise\.resolve\(dir\), simOut, \(p\) => this\.ctx\.waitUntil\(p\)\);/);
});

test('want beside it runs after the answer, and a turn whose calls showed the answer ends there', () => {
  const want = src.slice(src.indexOf('      case "want": {'), src.indexOf('      case "prep_link": {'));
  assert.match(want, /this\.ctx\.waitUntil\(this\.wantSay\(/);
  const summon = src.slice(src.indexOf('    if (tool === "summon") {'), src.indexOf('    // an @handle, a name as STATE writes it'));
  assert.doesNotMatch(summon, /info: `gid/, 'nothing left for the model: the turn can end at its first step');
});

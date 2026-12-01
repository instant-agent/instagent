import './log-test-context.mjs';
// 11-28, the user's walk on peng.neu.rip: "有人一起饭么" had no tool that starts a get-together (only gather_answer, to
// answer one), so it became a search that found nobody; "get cluster get search 这些不都应该是最基础的意图和触发点么".
// The chat agent starts one with summon, through the same route the page uses; the model tells it from a search by meaning.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('summon is a chat tool, described against find_people, and only described in a test view', () => {
  assert.match(src, /- summon \{line: their own words for it, as they said them, when\?, where\?, size\?: only a number they give, mutuals_first\?/);
  assert.match(src, /Wanting company for something they will do \(有人一起吃饭么, anyone up for dinner\?, 找几个人一起去\) is a summon; asking who works on something, or whom to meet, is find_people/);
  assert.match(src, /\|gather_answer\|summon\|tell\|tell_table\|/, 'in the tool list');
  assert.match(src, /var AS_DRY = \/\^\(knock\|knock_answer\|gather_answer\|summon\|/, 'a test view never starts one');
});

test('it goes through the page\'s own route as the person, Mutuals first unless they say not', () => {
  const body = src.slice(src.indexOf('    if (tool === "summon") {'), src.indexOf('    // an @handle, a name as STATE writes it'));
  assert.match(body, /if \(env\.CONN_SYNC !== "on"\) return/);
  assert.match(body, /if \(!me\?\.pk\) return \{ info: "they have no agent of their own here/);
  assert.match(body, /gatherRoute\(simReq\("\/conn\/gather", b\), env, "\/gather", me, doStub\(env\.CONTACT, `cev\|\$\{me\.pk\}`\), Promise\.resolve\(dir\), simOut, \(p\) => this\.ctx\.waitUntil\(p\)\)/);
  assert.match(body, /mutuals_first: a\.mutuals_first !== false/);
  assert.match(body, /size >= 2 \? \{ size \} : \{\}/, 'a size only when they gave one');
});

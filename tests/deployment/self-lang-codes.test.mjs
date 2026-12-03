// 11-30, testing's walk of #361 on the web sims: a self-withdraw asked "which person", a bare "@simconna" in Chinese got
// English, and the reply quoted the node code "CONNATEST" from the record
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
const __name = (f) => f;
const { langOfText, hideCodes } = new Function('__name', 'isHello', 'EN_WORDS', `${cut('function hideCodes(', '__name(hideCodes')}\n${cut('function langOfText(', '__name(langOfText')}\nreturn { langOfText, hideCodes };`)(__name, (t) => /^\s*(hi|hello|你好)\s*$/i.test(t), new RegExp(src.match(/var EN_WORDS = \/(.*)\/([a-z]*);/)[1], src.match(/var EN_WORDS = \/(.*)\/([a-z]*);/)[2]));

test('an @handle, a link or a code alone has no language: the conversation keeps its own', () => {
  assert.equal(langOfText('@simconna'), null);
  assert.equal(langOfText('@simconna https://www.neu.rip/x'), null);
  assert.equal(langOfText('test:CONNATEST'), null);
  assert.equal(langOfText('撤回刚才给 @simconna 的请求'), 'zh');
  assert.equal(langOfText('what does @simconna work on'), 'en');
});

test('codes and tokens never reach the model as written', () => {
  assert.equal(hideCodes('CONNATEST', true), '[a code they sent]');
  assert.equal(hideCodes('HUBFCWPE', true), '[a code they sent]');
  assert.equal(hideCodes('YES', true), 'YES');
  assert.equal(hideCodes('THANKS', true), 'THANKS');
  assert.equal(hideCodes('用 test:CONNATEST 进来的', false), '用 test:[code] 进来的');
  assert.equal(hideCodes('https://aie.and.bot/join/review#0123456789abcdef.0123456789abcdef0123456789abcdef', false), 'https://aie.and.bot/join/review#[token]');
  assert.equal(hideCodes('https://peng.neu.rip/o/t0123456789abcdef01234567', false), 'https://peng.neu.rip/o/[one-time link]');
});

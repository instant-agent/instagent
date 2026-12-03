import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 11-14, quanquan on WeChat: "Founder" as her answer turned the chat to English, and her 公众号 got no word back
const relay = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('a word or term answering a question is not a language switch', () => {
  assert.match(relay, /zh: zhSaid\(text\) \? true : langOfText\(text\) === "en" \? false :/);
  assert.match(readFileSync(new URL("../../relink-relay/live/instant/personal-capabilities.js", import.meta.url), "utf8"), /a word or term answering your question, like Founder, RAG or PM/);
  const src = relay.slice(relay.indexOf('var EN_WORDS'), relay.indexOf('__name(langOfText'));
  const isHello = (t) => /^(hi|hello|hey)$/i.test(t);
  const langOfText = new Function('isHello', `${src.replace(/^var /, 'const ')}; return langOfText;`)(isHello);
  assert.equal(langOfText('Founder'), null);
  assert.equal(langOfText('RAG'), null);
  assert.equal(langOfText('I am a founder looking for investors'), 'en');
  assert.equal(langOfText('圈圈，ai初创storyteller'), 'zh');
});

test('after setup_add the model must say something of its own', () => {
  assert.match(relay, /const told = calls\.some\(\(c\) => c\.tool === "setup_add"\)/);
  assert.match(relay, /never empty here: they told you about themselves/);
});

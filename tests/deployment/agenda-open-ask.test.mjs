// An open question to the agenda agent (11-30, the user on "The library has no page or link for a visitor's first step…
// so the neurips.cc programme pages are the likeliest place to begin": "你也掌握内容啊，为什么不是问对方感兴趣什么"): it answers
// from what it holds and asks what they are interested in, never sends them elsewhere to start.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../relink-relay/live/preset-agents.js', import.meta.url), 'utf8');

test('the agenda agent answers an open question itself and asks what they are interested in', () => {
  const rule = src.slice(src.indexOf('- An open question with no subject, day or venue in it'), src.indexOf('- Name every session, event or paper that fits'));
  assert.match(rule, /you hold the programme, so answer it yourself/);
  assert.match(rule, /end by asking what they are interested in/);
  assert.match(rule, /Never send them to another site or page to start, never say there is no page for it/);
  // the papers agent keeps its own rules
  assert.match(src, /\$\{o\.mode === "papers" \? "" : `- An open question/);
});

import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// what someone with their own agent says they want, in the chat, goes to the event room (11-05, the user: "聊天用户就是
// 要不断从他的聊天和自己表达的内容里，转换到我们的这个 knock。这个非常重要，要不断把这些东西往房间里面放"): the harness's
// want tool and every find_people send their words to andbot-join im/say (its model reads them as aims, writes
// prefs:<h> and sends the room an update)
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('the harness has want, says when to call it, and judges it by the model', () => {
  assert.match(src, /\n- want \{text\} \(someone with their own agent said whom they want to meet/);
  assert.match(src, /const TOOLS = \/\^\(ask_person\|ask_people\|find_people\|want\|/);
  assert.match(src, /whenever they say whom they want to meet, what they are looking for, working on or want to talk about at this event, in any words/);
  // (2.4) want alone never ends the turn at its first step; beside a call that showed the answer it does not hold it up
  assert.match(src, /results\.filter\(\(x\) => x\.tool !== "want"\)\.length > 0 && results\.filter\(\(x\) => x\.tool !== "want"\)\.every\(\(x\) => x\.shown_to_them && !x\.result\)/);
});

test('want and a search go through im/say for someone with their own agent only', async () => {
  assert.match(src, /case "want": \{\n        if \(!C\.me\) return \{ info: "they have no agent of their own yet/);
  // find_people's need reaches the room through roomAsk (q/room-asks), not a second time through wantSay
  assert.doesNotMatch(src, /case "find_people": \{[^}]*?this\.wantSay/);
  assert.match(src, /if \(askOf\(c\.tool, args\)\) this\.roomAsk\(/);
  const at = src.indexOf('  async wantSay(contact, text, asked = "") {');
  const body = src.slice(at, src.indexOf('  async askTurn(contact, text) {', at));
  const calls = [];
  const self = { env: { JOIN: {}, JOIN_CLAIM_KEY: 'k', RL: { get: async (k) => (k === 'imdraft:web-k1' ? 'd1' : null) } } };
  const wantSay = new Function('wxkfJoinCall', `return async function ${body.trim().replace(/^async wantSay/, '')};`)(async (env, path, b) => { calls.push([path, b]); return { changed: [{ id: 'a9' }] }; });
  assert.deepEqual(await wantSay.call(self, 'web-k1', ' 想认识做 agent 支付的人 '), { changed: [{ id: 'a9' }] });
  assert.deepEqual(calls[0], ['im/say', { contact: 'web-k1', text: '想认识做 agent 支付的人' }]);
  assert.deepEqual(await wantSay.call(self, 'web-k2', 'x'), { error: 'no_draft' });
  assert.equal(calls.length, 1);
});

// 11-05, a Microsoft engineer on iMessage: "not being intensively compressed or summarized, that losing my original
// nuance"; the user: "确认页里，我们是有给他整理一个 MD 文件的…这样你就清楚是拿什么样的上下文去和别人碰撞": their own message is
// the material, the rule points to edit.md, and POST /admin/rekeep keeps earlier messages again as written
test('their own words are the material, word for word; edit.md is named; earlier ones can be kept again', () => {
  assert.match(src, /const raw = String\(C\.text \|\| ""\)\.trim\(\), own = wlen\(raw\) > 12 && this\._ownKept !== raw \? raw : "";/);
  assert.match(src, /const about = own \|\| String\(a\.about \|\| ""\)\.trim\(\);/);
  assert.match(src, /if \(asMat\) await asText\(own \|\| String\(a\.about\)\);/);
  assert.match(src, /pre: \[\.\.\.ob\.pre \|\| \[\], \(own \|\| words\.join\("\\n"\)\)\.slice\(0, 1500\)\]/);
  assert.match(src, /their own messages are kept word for word as their material[^\n]*the review page's edit\.md, at its top, shows everything the network reads about them[^\n]*never say it was condensed/);
  assert.match(src, /async rekeepOwn\(contact\) \{/);
});

// 11-05, the user: "你应该直接把 review 页面给他，告诉他里面有一个 edit md，他自己可以修改…直接把这个链接给他"
test('the link is given, not offered; /admin/notify can put it under a message', () => {
  assert.match(src, /give them the review link in the same turn \(setup_finish\), telling them the page shows how they are introduced and edit\.md, at its top, is where they can see and change all of it; never only offer it/);
  // 11-06: never the network's own parts or steps; a search that finds nobody is tried again
  assert.match(src, /Never name the network's own parts or steps to them/);
  assert.match(src, /A search that finds nobody fitting is tried again in the same turn/);
});

// 11-05: ming's rekeep kept 0 of 7 (his draft frozen since the build): a built bot gets their words as one source of its own
test('rekeep puts a built bot owner\'s words onto the bot, digested again', () => {
  assert.match(src, /else if \(r\.error === "draft_frozen"\) frozen\.push\(t\);/);
  assert.match(src, /const r = await this\.keepOnBot\(h, frozen\.join\("\\n\\n"\)/);
  assert.match(src, /const r = await stub\.replaceSource\(\{ label: had \|\| \(zh \? KEEP_LABELS\[0\] : KEEP_LABELS\[1\]\), text \}\);/);
  assert.match(src, /const prof = await stub\.profile\(\), d = await stub\.digest\(true\);\n    await upsertListed\(env/);
});

test('POST /admin/rewant reads what they said earlier for what they want', () => {
  assert.match(src, /async rewantOwn\(contact\) \{[\s\S]{0,600}const r = await this\.wantSay\(contact, own\.join\("\\n\\n"\)\.slice\(-1500\)\);/);
});

test('POST /admin/rewant reads what they said earlier for what they want', () => {
  assert.match(src, /async rewantOwn\(contact\) \{[\s\S]{0,600}const r = await this\.wantSay\(contact, own\.join\("\\n\\n"\)\.slice\(-1500\)\);/);
});

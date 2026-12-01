import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// a speaker who came in on the shared code and built their own bot is offered the organizers' material (11-05, the user:
// "把上下文以推送消息的方式（就说“我主动帮你发现了更多上下文，你要不要关联进去”），推给他现在自己真正进来的这个账号";
// "Rubberpad 那个，我们是不是可以先把第一点做了？反正先推给他")
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('POST /admin/prep-offer keeps the offer on their thread and sends the text', () => {
  assert.match(src, /async prepOfferSet\(o\) \{ await this\.ctx\.storage\.put\("prep:offer", o\); \}/);
});

test('STATE tells the model; prep_link adds what their bot lacks, digests it and tells the room', () => {
  assert.match(src, /"match:ask", "prep:offer", "t:on"/);
  assert.match(src, /their yes in any words is prep_link \{\}; a no is prep_link \{no: true\}/);
  assert.match(src, /\|want\|prep_link\|/);
  const at = src.indexOf('async function prepLinkInto('), body = src.slice(at, src.indexOf('async function wantedOf(', at));
  const cs = src.slice(src.indexOf('      case "prep_link": {'), src.indexOf('      case "answer_network": {'));
  // a link that failed puts the offer back (11-18): a second yes used to get "no offer is open"
  assert.match(cs, /const n = await prepLinkInto\(env, C\.me, o\.prep, zh\)\.catch\(async \(e\) => \{ await st\.put\("prep:offer", o\); throw e; \}\);/);
  assert.match(body, /if \(!String\(x\.text \|\| ""\)\.trim\(\) \|\| have\.has\(String\(x\.text\)\.trim\(\)\)\) continue;/);
  assert.match(body, /await mine\.replaceSource\(\{ label: `\$\{zh \? "找到的" : "Found by the network"\} · /);
  // the offer and what is added are what the network found (11-05, the user: "你不要说主办方准备资料，你就说我主动找到了更多")
  assert.match(src, /Call it what the network found, never the organizers' material/);
  assert.match(body, /await eroomEvent\(env, env\.IM_NODE \|\| IM_NODE, \{ kind: "update", h: me \}\);/);
  assert.match(cs, /await st\.delete\("prep:offer"\);\n        if \(a\.no === true\)/);
});

// 11-05, the user: "数据图只记今天 07:40 以后的，你可以从log里取的啊": /admin/pulse takes start and who

// 11-05, the user: "除了加人，资料也应该已经预置进去了": folding a speaker's bot into their own brings its sources too
test('wantedMerge adds the speaker bot\'s sources to their own bot before it leaves matching', () => {
  const m = src.slice(src.indexOf('async wantedMerge('), src.indexOf('async handOver('));
  assert.match(m, /const linked = await prepLinkInto\(env, own, w\.sp, zh\)/);
  assert.ok(m.indexOf('prepLinkInto(') < m.indexOf('nodeMembersEdit('));
  assert.match(m, /现场准备的 \$\{linked\} 份关于你的资料也加进去了/);
});

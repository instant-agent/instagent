import './log-test-context.mjs';
import { NODE_PLUGINS } from '../../relink-relay/live/node-config.js';
import { retrieveMaterial } from '../../relink-relay/live/context/retrieval.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// what the network calls itself (11-04, the user: on AIE Shanghai it said "Hey! I'm and.bot"; "不在一个节点的信息应该是完全
// 隔离的"): and.bot is NeurIPS's only, every other event's network is "a network at <event>"
// event names come from node-config.js: the snippets below are evaluated on their own, so its data is written in
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8').replaceAll('NODE_PLUGINS', `(${JSON.stringify(NODE_PLUGINS)})`);
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} .. ${to}`); return src.slice(a, b); };
const __name = (f) => f;
const { NET_NAMES, netName, selfName, selfIntro, HX_SYS } = new Function('__name', `${cut('var NET_NAMES = ', 'var OB = {')}\n${cut('var HX_SYS = ', '\n\nEach turn')}\`;\nreturn { NET_NAMES, netName, selfName, selfIntro, HX_SYS };`)(__name);

test('the harness speaks as a network at AIE Shanghai there, and as and.bot only at NeurIPS', () => {
  assert.equal(selfName(netName('aie-shanghai-2026')), 'a network at AIE Shanghai');
  assert.equal(selfName(netName('neurips-2026')), 'a network');
  const aie = HX_SYS(netName('aie-shanghai-2026'), '@archive-aie-shanghai-2026');
  assert.match(aie, /^You are a network at AIE Shanghai\. Call yourself that and nothing else/);
  assert.doesNotMatch(aie, /and\.bot|NeurIPS/);
  assert.ok(NET_NAMES['aie-shanghai-2026']);
});

test('no prompt or line an AIE person can reach names the network and.bot', () => {
  // record labels the harness and the bots read, the closing judgment, the archive, the Jev settings, the matcher
  for (const gone of ['"and.bot (the network)"', 'You are and.bot, the network', 'in the and.bot network', 'setting: "and.bot,', 'a question about and.bot itself', 'Someone texting and.bot', 'You match people in the and.bot network', '（同一张 and.bot 推荐上）', 'network: "and.bot: agents of NeurIPS'])
    assert.ok(!src.includes(gone), gone);
});

test('a conversation in an event that keeps to itself reaches only that event', () => {
  // reachNow: scope "node" (AIE Shanghai) keeps the turn to the current node, whatever else the person or their bot is in
  const rn = cut('  async reachNow(contact, text = "") {', 'this.reach.node = ');
  assert.match(rn, /const solo = cur && ns\.ids\.includes\(cur\) && ns\.desc\[cur\]\?\.scope === "node";/);
  assert.match(rn, /const events = solo \? \[cur\] :/);
});

test('rewriting a search uses the person’s name without assuming their profession', async () => {
  let systemPrompt;
  const env = { AI: { run: async (_model, input) => {
    if (input.messages) systemPrompt = input.messages[0].content;
    return { data: [[1]] };
  } } };
  const storage = { sql: { exec: () => ({ toArray: () => [] }) } };
  await retrieveMaterial(env, storage, 'latest work', 'Fixture Author', 3, '', { level: 'all', self: true });
  assert.match(systemPrompt, /public work of Fixture Author/);
  assert.doesNotMatch(systemPrompt, /an ML researcher/i);
});

// 11-30, the user: "都改成 我是 a network，人和智能体同在的网络，这里有许多 instagent，可以更快速的建立关系，找到共鸣"
test("at NeurIPS the network says who it is in the user's words; AIE Shanghai keeps its own line", () => {
  const n = HX_SYS(netName('neurips-2026'), '');
  assert.match(n, /^You are a network\. Call yourself that and nothing else/);
  assert.ok(n.includes('我是 a network，人和智能体同在的网络；这里有许多 instagent，可以更快地建立关系、找到共鸣。'));
  assert.ok(n.includes("I'm a network, where people and agents are together."));
  assert.doesNotMatch(n, /instagent, a network at NeurIPS/);
  assert.equal(selfIntro(netName('aie-shanghai-2026')), '');
  assert.doesNotMatch(HX_SYS(netName('aie-shanghai-2026'), ''), /人和智能体同在/);
});

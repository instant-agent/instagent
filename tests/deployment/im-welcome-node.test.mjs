// 11-30, the user on the Loop line (WhatsApp, iMessage): "这些欢迎语全是不对的，在 WhatsApp 和 iMessage 里面还有两个网络的干扰".
// A contact in no event, or in an event with no entry, speaks as the default event, never AIE Shanghai; a greeting says
// nothing about on-site facts the event lacks; an event code says what it did (bound to whom, or why not).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NODE_DEFAULT } from '../../relink-relay/live/network/scope.js';

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');

test('a contact in no event joins the default event, not AIE Shanghai', () => {
  assert.equal(NODE_DEFAULT, 'neurips-2026');
  const en = src.slice(src.indexOf('  async ensureNode(kind, app = "") {'), src.indexOf('  async follow(h, on = true) {'));
  // (11-30: another Feishu or DingTalk app than AIE Shanghai's, instagent's, goes to the default event too)
  assert.match(en, /const other = \(kind === "feishu" \|\| kind === "dingtalk"\) && !!app;/);
  assert.match(en, /return this\.joinNode\(cfg\?\.node \|\| \(IM_APPS_AIE\.includes\(kind\) && !other \? this\.env\.IM_NODE \|\| IM_NODE : NODE_DEFAULT\), kind, null, "", true\);/);
  // AIE Shanghai's own apps stay in its event; the Loop line does not
  assert.match(src, /var IM_APPS_AIE = \["feishu", "wxkf", "dingtalk"\];/);
  assert.match(src, /function netName\(node\) \{ return NET_NAMES\[node\] \|\| NET_NAMES\[NODE_DEFAULT\]; \}/);
  assert.match(src, /async function nodeWelcome\(env, node\) \{ const n = node \|\| NODE_DEFAULT;/);
  // no turn-side fallback names AIE Shanghai for a contact with no event
  assert.doesNotMatch(src, /\|\| "aie-shanghai-2026"/);
});

test('a greeting with no menu of the event says nothing of the facts it lacks', async () => {
  const w = src.slice(src.indexOf('case "welcome": {'), src.indexOf('case "transcript": {'));
  const greet = w.indexOf('info: welcomeLineInfo('), facts = w.indexOf("'s own on-site facts"), none = w.indexOf('No on-site facts for');
  assert.ok(greet > 0 && greet < facts && greet < none, 'the greeting answer comes before any facts or lack of them');
  const { welcomeLineInfo } = await import('../../relink-relay/live/instant/entry-welcome.js');
  assert.match(welcomeLineInfo('NeurIPS 2026', 'a network', '', true), /has no menu of its own here[\s\S]*Say nothing about on-site facts/);
});

test('an event code says what it did', () => {
  const b = src.slice(src.indexOf('const wcl = await this.wantedClaim(contact, cm[1].toUpperCase())'), src.indexOf('text = "hi"; this._viaCode = true;'));
  assert.match(b, /codeBindLine\(this\.env, wcl,/);
  assert.match(b, /layer: wcl\.sp \? "wanted" : "wanted-conflict"/);
  assert.match(src, /if \(!n\) return \{ conflict: cur, want: w\.sp \};/);
  assert.match(src, /return \{ sp: w\.sp, name: String\(w\.rec\.name \|\| ""\), open: open\.length, line: await wantedSummary\(/);
});

test('codeBindLine names the bot, or says why the code was not used', async () => {
  const start = src.indexOf('async function codeBindLine('), end = src.indexOf('__name(codeBindLine');
  const codeBindLine = new Function(`return (${src.slice(start, end).trim()})`)();
  const bound = await codeBindLine({}, { sp: 'pairtest-b', name: 'Pair B', line: '' }, false);
  assert.match(bound, /now connected to @pairtest-b \(Pair B\)/);
  const zh = await codeBindLine({}, { sp: 'pairtest-b', name: 'Pair B', line: '已经接通：@x。' }, true);
  assert.match(zh, /接上了 @pairtest-b（Pair B）/); assert.match(zh, /已经接通/);
  const clash = await codeBindLine({}, { conflict: 'qa-sim-yusen', want: 'pairtest-a' }, false);
  assert.match(clash, /already belongs to @qa-sim-yusen, so the code was not used/);
  assert.match(clash, /@pairtest-a/);
  assert.equal(await codeBindLine({}, { conflict: 'x', line: 'ask to merge' }, true), 'ask to merge');
  // the same code again on the chat it already bound: said as it is, not as a fresh bind (11-30 walk)
  const again = await codeBindLine({}, { sp: 'qa-sim-npa', name: 'Test NeurIPS A', already: true, line: '' }, true);
  assert.match(again, /已经接着 @qa-sim-npa（Test NeurIPS A）了，没有变化/); assert.doesNotMatch(again, /现在接上了/);
  assert.match(src, /if \(cur && cur === w\.sp\) return \{ sp: w\.sp, name: String\(w\.rec\.name \|\| ""\), already: true,/);
});

test('a web hand that binds their bot says the bind, and does not run the code again (11-30 walk)', () => {
  const b = src.slice(src.indexOf('const ho = await this.handOver(contact, hand.h);'), src.indexOf('text = ho.role || "hi";'));
  assert.match(b, /if \(ho\.claim\?\.sp \|\| ho\.claim\?\.conflict \|\| ho\.claim\?\.retired\) \{/);
  assert.match(b, /codeBindLine\(this\.env, ho\.claim, ho\.zh\)/);
  assert.equal((src.match(/wanted, claim: wcl \}/g) || []).length, 2);
});

test('a person in simulation mode gets their own simulation over their channel; nobody else does (11-30 walk)', () => {
  const c = src.slice(src.indexOf('async function connPush('), src.indexOf('__name(connPush'));
  assert.match(c, /simOwnRun\(env, sfh, pk\)/);
  assert.match(c, /!simParty\(env, pk\) && !await simOk\(\)\) return "quiet";/);
  const g = src.slice(src.indexOf('async function gatherTell('), src.indexOf('__name(gatherTell'));
  assert.match(g, /simOwnRun\(env, g\.owner\.pk, to\)/);
});

// 11-30, the user: "只要开始对话就可以公开了", "不强制确认不拦人": a prepared bot is listed when they take it up in a chat
test('a prepared bot is listed the moment it is claimed in a chat, not only after the review page', () => {
  const l = src.slice(src.indexOf('async function listOnClaim('), src.indexOf('__name(listOnClaim'));
  assert.match(l, /const u = await env\.RL\.get\(`unlisted:\$\{h\}`, "json"\)/);
  assert.match(l, /await upsertDirectory\(env, u\.entry, u\.summary\);/);
  assert.match(l, /status: "claimed"/);
  assert.match(l, /await env\.RL\.delete\(`unlisted:\$\{h\}`\);/);
  const b = src.slice(src.indexOf('async function ownerBind('), src.indexOf('async function ownerBind(') + 400);
  assert.match(b, /if \(!o\.visit\) await listOnClaim\(env, h\)/, 'a visit only (someone opening their page) never lists it');
  assert.equal((src.match(/await listOnClaim\(env, h\)/g) || []).length, 2, 'ownerBind and the IM link');
});

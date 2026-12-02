import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Events by invitation (relink-relay/live/index.js, 11-21). The user, on a review that found anyone could name NeurIPS
// and be in it, and that the outside agent door answered every key in full: "早期是我们的邀请制。观察一段后可以裂变邀请，但没有邀请
// 无法开放随时加入"; "任何人进入，如果没有从特邀token进入，就必须去进行相关的注册"; "只是在测试调试环境下我可以随便进入".
import { NODE_PLUGINS } from '../../relink-relay/live/node-config.js';
import { inviteOnly } from '../../relink-relay/live/network/scope.js';
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));

test('which events are by invitation', () => {
  assert.equal(inviteOnly({}, 'neurips-2026'), true);
  assert.equal(inviteOnly({}, 'aie-shanghai-2026'), false);
  assert.equal(inviteOnly({ INVITE_NODES: 'neurips-2026, some-other' }, 'some-other'), true);
  assert.equal(inviteOnly({ INVITE_NODES: '' }, 'neurips-2026'), false);
  // the test environment stays open
  assert.equal(inviteOnly({ RELAY_ENV: 'staging' }, 'neurips-2026'), false);
});

const body = cut('  async joinNode(node, via = "", code = null, tok = "", invited = false) {', '  // A contact in no event yet');
const joinNode = new Function('inviteOnly', 'roleFromCode', 'pulse', 'PULSE_CHS', 'pulseWho', 'NODE_DEFAULT', `return ({ ${body.trim().replace(/^async joinNode/, 'async joinNode')} }).joinNode;`)(inviteOnly, async () => {}, async () => {}, [], () => '', 'neurips-2026');
const thread = (nodes, env = {}) => {
  const st = new Map(nodes ? [['nodes', nodes]] : []);
  return { env, st, noteSince: async () => {}, talkRegister: async () => {}, pulseCh: async () => '', ctx: { id: { name: 'web-abc|enam' }, storage: { get: async (k) => st.get(k), put: async (k, v) => { st.set(k, v); }, delete: async (k) => { st.delete(k); } } } };
};

test('a bare event name does not join an event by invitation', async () => {
  const t = thread(null);
  const r = await joinNode.call(t, 'neurips-2026', 'web');
  assert.equal(r.refused, true);
  assert.equal(t.st.get('nodes'), undefined);
  assert.equal(t.st.get('node'), undefined);
  // nor does an AIE member get in by naming it
  const a = thread(['aie-shanghai-2026']);
  assert.equal((await joinNode.call(a, 'neurips-2026', 'chatgpt')).refused, true);
  assert.deepEqual(a.st.get('nodes'), ['aie-shanghai-2026']);
});

test('a refused contact keeps which event it came for, in no event, until it is let in', async () => {
  const t = thread(null);
  await joinNode.call(t, 'neurips-2026', 'imessage');
  assert.equal(t.st.get('node:asked'), 'neurips-2026');
  assert.equal(t.st.get('nodes'), undefined);
  // the code in the same message (or the page's handoff) then joins it, and the note goes
  await joinNode.call(t, 'neurips-2026', 'optin-code', null, '', true);
  assert.deepEqual(t.st.get('nodes'), ['neurips-2026']);
  assert.equal(t.st.get('node:asked'), undefined);
  // setup and the welcome speak of the event they came for, not of the IM default
  // (and with no event at all, of the default event, never AIE Shanghai: 11-30)
  assert.equal((src.match(/get\("node"\) \|\| await (?:st|this\.ctx\.storage)\.get\("node:asked"\) \|\| NODE_DEFAULT/g) || []).length, 4);
});

test('an invitation, the event\'s code, or being in it already joins; open events are as before', async () => {
  const t = thread(null);
  assert.deepEqual((await joinNode.call(t, 'neurips-2026', 'optin', null, '', true)).nodes, ['neurips-2026']);
  const c = thread(null);
  assert.deepEqual((await joinNode.call(c, 'neurips-2026', 'optin', { node: 'neurips-2026' }, 'ABCD')).nodes, ['neurips-2026']);
  const m = thread(['neurips-2026']);
  assert.equal((await joinNode.call(m, 'neurips-2026', 'optin')).refused, undefined);
  const o = thread(null);
  assert.deepEqual((await joinNode.call(o, 'aie-shanghai-2026', 'optin')).nodes, ['aie-shanghai-2026']);
  const s = thread(null, { RELAY_ENV: 'staging' });
  assert.deepEqual((await joinNode.call(s, 'neurips-2026', 'optin')).nodes, ['neurips-2026']);
});

test('who may vouch: codes, admin-set channels, a handoff from a member, our own page with the key', () => {
  assert.match(src, /joinNode\(code\.node, "code", null, "", true\)/);
  assert.match(src, /joinNode\(c\.node, "optin-code", null, "", true\)/);
  assert.match(src, /joinNode\(cfg\.node, kind, null, "", true\)/);
  assert.match(src, /joinNode\(cfg\.node, "wxkf", null, "", true\)/);
  assert.match(src, /joinNode\(h\.node, "handoff", null, "", !!\(h\.web && h\.web !== contact && \(await doStub\(this\.env\.CONTACT, h\.web \+ "\|enam"\)\.nodesOf\(\)/);
  assert.match(src, /const invitedTo = await secretEqual\(req\.headers\.get\("x-invite-key"\), env\.BRIDGE_KEY\) \? String\(req\.headers\.get\("x-invite-node"\) \|\| ""\) : "";/);
  assert.match(src, /joinNode\(b\.node, "web", null, "", invitedTo === b\.node\)/);
  // a connector's ?node=, an opt-in link's node and an app's start parameter vouch for nothing; a connector is vouched only
  // when our own page made it with the key for a person whose agent exists (vouchBind, 11-23)
  assert.match(src, /const whose = await vouchBind\(req, env, contact\);/);
  assert.match(src, /joinNode\(node, "chatgpt", null, "", !!whose\);/);
  assert.match(src, /return await secretEqual\(req\.headers\.get\("x-agent-key"\), env\.AGENT_VOUCH_KEY\) \? h : "";/);
  assert.match(src, /joinNode\(pnode, "optin"\)\.catch/);
  // a message naming an event by invitation is never put into the IM default event instead (11-28)
  assert.match(src, /if \(!im\.node\) await thread\.ensureNode\(kind, im\.app \|\| ""\)[^\n]*\n  else await thread\.joinNode\(im\.node, kind\)\.catch/);
  assert.doesNotMatch(src, /\.refused\) await thread\.ensureNode/);
});

test('the A2A handler forwards the authorized grant to personal retrieval', () => {
  // Gate behavior is tested directly in relay-routing.test.mjs.
  const handler = cut('async function a2a(env', '__name(a2a,');
  assert.match(handler, /askPerson\(env, handle, text,[^\n]+\{ scene: "a2a", \.\.\.reader, \.\.\.grant \? \{ grant \} : \{\} \}/);
});

test('someone from before nodes is in the default event and stays in', async () => {
  const t = thread(null); t.st.set('since', 'legacy');
  const r = await joinNode.call(t, 'neurips-2026', 'optin');
  assert.equal(r.refused, undefined);
  assert.deepEqual(r.nodes, ['neurips-2026']);
});

test('a thread in no event is not read as being in an event by invitation', () => {
  assert.match(src, /const none = await this\.ctx\.storage\.get\("since"\) === "legacy" \|\| \(await this\.ctx\.storage\.get\("demo"\)\) === true \|\| !inviteOnly\(this\.env, NODE_DEFAULT\) \? \[NODE_DEFAULT\] : \[\];/);
  assert.match(src, /const mine = await this\.ctx\.storage\.get\("nodes"\) \|\| none,/);
  assert.match(src, /reachFor\(this\.env, \{ self, events: events\.length \? events : none, follows \}\)/);
  assert.ok(!/get\("nodes"\) \|\| \[NODE_DEFAULT\], cur/.test(src));
});

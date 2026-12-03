import { personalTone } from '../../relink-relay/live/context/personal-tone.js';
import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agent as harnessAgent } from './support/person-agent-harness.mjs';
import { writeFace } from '../../relink-relay/live/context/person-face.js';
import { live } from './support/live-modules.mjs';
const { selfMaterialAsked } = await live('context/self-material.js');
// the owner's switch for their page (context/scene-page.js, 11-30)
const { sceneSelfAsked, sceneSelfBad, sceneSelfShown, sceneGapBad, sceneGapsShown } = await live('context/scene-page.js');
const { gapKeep, gapsShown, gapDrop } = await live('context/scene-gaps.js');

const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const fnSrc = src.slice(src.indexOf('async function publicSelf('), src.indexOf('__name(publicSelf, "publicSelf");'));
const helpers = src.match(/var SELF_VENUES = .*?;/)[0];
const DEFAULTS = { intents: [], name: '', institution: '', venue: '', city: '', photo: null, mode: 'like' };
const mk = (owner, { join = null } = {}) => {
  const kv = new Map(), joins = [], faceState = new Map();
  const env = { RL: { get: async (k, t) => { const v = kv.get(k) ?? null; return t === 'json' && v ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } } };
  const wxkfJoinCall = async (_env, path, body) => { joins.push({ path, body }); return join ? join(body) : { error: 'no_draft' }; };
  // their bot's profile and the directory's rows, as the person agent and the registry keep them
  const profile = {};
  const doStub = () => ({ profile: async () => ({ ...profile }), patchProfile: async (f) => Object.assign(profile, f),
      // what visitors asked that their material did not answer (context/scene-gaps.js), as their PersonAgent keeps it
      visitGaps: async () => gapsShown(profile.__gaps), visitGapDrop: async (gid) => { profile.__gaps = gapDrop(profile.__gaps, gid); return gapsShown(profile.__gaps); },
      setFace: (handle, input) => writeFace({ get: (key) => faceState.get(key), put: (key, value) => faceState.set(key, value) }, env.RL, handle, input) });
  const f = new Function('personalTone', 'CHAT_CORS', 'validIdentityWrite', 'webPrincipal', 'ownerOf', 'wxkfJoinCall', 'doStub', 'photoUrl', 'projectLog', 'selfMaterialAsked', 'selfMaterial', 'sceneSelfAsked', 'sceneSelfBad', 'sceneSelfShown', 'sceneGapBad', 'sceneGapsShown', `${helpers}; return (${fnSrc.replace('async function publicSelf', 'async function')})`)(personalTone, {}, () => true, async (req) => ({ contact: req.headers.get('x-c') || '' }), async () => owner, wxkfJoinCall, doStub, (_env, t) => `https://img.test/p/${t}.jpg`, { error() {} }, selfMaterialAsked, async () => ({ status: 200, body: { material: true } }), sceneSelfAsked, sceneSelfBad, sceneSelfShown, sceneGapBad, sceneGapsShown);
  const call = (body, c = 'web-abc123') => f(new Request('https://r.test/self', { method: 'POST', headers: { 'x-c': c }, body: JSON.stringify(body) }), env).then(async (r) => [r.status, await r.json()]);
  return { kv, joins, call, profile, env };
};

test('POST /self: read, set (trimmed, ≤60), clear; only the signed-in member, for their own handle', async () => {
  const { kv, call } = mk('ann');
  assert.deepEqual(await call({}), [200, { role: '', ...DEFAULTS }]);
  assert.deepEqual(await call({ role: '  Head of Product,\n looking for agent infra people ' }), [200, { role: 'Head of Product, looking for agent infra people', ...DEFAULTS }]);
  assert.equal(kv.get('selfrole:ann'), 'Head of Product, looking for agent infra people');
  assert.equal((await call({}))[1].role, 'Head of Product, looking for agent infra people');
  assert.equal((await call({ role: 'x'.repeat(61) }))[0], 400);
  assert.equal([...'产品负责人'.repeat(12)].length, 60); assert.equal((await call({ role: '产品负责人'.repeat(12) }))[0], 200, '60 characters, not bytes');
  assert.equal((await call({ role: '' }))[1].role, ''); assert.ok(!kv.has('selfrole:ann'));
  assert.equal((await call({}, ''))[0], 401);
  assert.equal((await mk(null).call({ role: 'x' }))[0], 403, 'a session without a bot sets nothing');
});

test('the personal voice setting is validated and remembered', async () => {
  const { call, kv } = mk('ann');
  assert.equal((await call({ mode: 'intro' }))[1].mode, 'intro');
  assert.equal((await call({}))[1].mode, 'intro');
  assert.equal(kv.get('tone:ann'), 'intro');
  assert.deepEqual(await call({ role: 'PM', mode: 'unknown' }), [400, { error: 'bad_value', field: 'mode' }]);
  assert.equal(kv.has('selfrole:ann'), false);
});

test('their bot speaks from it as their own words', async (t) => {
  const { a, kv } = await harnessAgent(t, { env: { RL: { get: async (k) => (k === 'selfrole:ann' ? 'Staff PM at Example Lab' : null) } } });
  kv.put('profile', { handle: 'ann', name: 'Ann Example', sourceIndex: [] });
  kv.put('style:v5', 'Fixture voice'); kv.put('persona:v2', {}); kv.put('digest:v2', { summary: 'Fixture.' });
  const { text } = await a.selfPrompt(true);
  assert.match(text, /in your own words: Staff PM at Example Lab/);
});

test('4.2: name and institution are theirs to change; saved on their bot, read back', async () => {
  const { kv, call, profile } = mk('ann');
  const [st, r] = await call({ name: '  Ann\n Lee ', institution: ' Tsinghua University ' });
  assert.equal(st, 200);
  assert.equal(r.name, 'Ann Lee'); assert.equal(r.institution, 'Tsinghua University');
  assert.deepEqual(profile, { name: 'Ann Lee', affiliation: 'Tsinghua University' });
  assert.equal((await call({ institution: '' }))[1].institution, '', 'an institution can be cleared');
  assert.deepEqual(await call({ name: '  ' }), [400, { error: 'bad_value', field: 'name' }], 'never an empty name');
  assert.equal((await call({ name: 'x'.repeat(81) }))[0], 400);
  assert.equal((await call({ institution: '学'.repeat(121) }))[0], 400);
  // checked before anything is written: a bad name writes no role either
  assert.equal((await call({ role: 'PM', name: '' }))[0], 400); assert.ok(!kv.has('selfrole:ann'));
});

test('4.4: their own photo: a JPEG crop of 2-200 KB, stored where cards read it, its URL read back, cleared with null', async () => {
  const { kv, call } = mk('ann');
  const jpg = new Uint8Array(5000); jpg[0] = 255; jpg[1] = 216;
  const url = 'data:image/jpeg;base64,' + Buffer.from(jpg).toString('base64');
  const [st, r] = await call({ photo: url });
  assert.equal(st, 200);
  const meta = JSON.parse(kv.get('photo:meta:ann'));
  assert.equal(meta.kind, 'own'); assert.equal(meta.bytes, 5000);
  assert.equal(kv.get(`photo:tok:${meta.token}`), 'ann'); assert.equal(kv.get('photo:ann').length, 5000);
  assert.equal(r.photo, `https://img.test/p/${meta.token}.jpg`);
  assert.equal((await call({ photo: 'data:image/png;base64,AAAA' }))[0], 400);
  assert.equal((await call({ photo: 'data:image/jpeg;base64,' + Buffer.from(new Uint8Array(500)).toString('base64') }))[0], 400, 'too small or not a JPEG');
  const [, cleared] = await call({ photo: null });
  assert.equal(cleared.photo, null); assert.ok(!kv.has('photo:ann') && !kv.has('photo:meta:ann') && !kv.has(`photo:tok:${meta.token}`));
});

test('4.1: a line of what they look for, added or taken out at once; on the draft when there is one, else prefs:<h>', async () => {
  // no draft: prefs:<h> itself, every other key kept
  const a = mk('ann');
  a.kv.set('prefs:ann', JSON.stringify({ reach: 'quiet', aims: [{ id: 'a1', k: 'intent', t: 'agents', src: 'chat' }] }));
  const [st, r] = await a.call({ intent_add: '  Looking for collaborators on\n Social network dynamics ' });
  assert.equal(st, 200);
  assert.deepEqual(r.intents.map((x) => [x.t, x.from]), [['agents', 'chat'], ['Looking for collaborators on Social network dynamics', 'page']]);
  assert.equal(JSON.parse(a.kv.get('prefs:ann')).reach, 'quiet');
  assert.equal((await a.call({ intent_add: 'AGENTS' }))[1].intents.length, 2, 'the same line once');
  assert.deepEqual((await a.call({ intent_drop: 'a1' }))[1].intents.map((x) => x.t), ['Looking for collaborators on Social network dynamics']);
  assert.equal((await a.call({ intent_add: ' ' }))[0], 400);
  assert.equal((await a.call({ intent_add: 'x'.repeat(81) }))[0], 400);
  // with a draft: through andbot-join's im/aims, its list read back
  const b = mk('bo', { join: (body) => body.add ? { aims: [{ id: 'a2', k: 'intent', t: body.add, src: 'page' }] } : { error: 'no_draft' } });
  const [, r2] = await b.call({ intent_add: 'robot hands' });
  assert.deepEqual(b.joins.find((j) => j.path === 'im/aims').body, { handle: 'bo', contact: 'web-abc123', add: 'robot hands' });
  assert.deepEqual(r2.intents, [{ id: 'a2', t: 'robot hands', k: 'intent', from: 'page' }]);
  const c = mk('cy', { join: () => ({ error: 'status 500' }) });
  assert.equal((await c.call({ intent_add: 'x' }))[0], 502, 'not saved is said, never shown as kept');
});

// 11-30: links, a source taken out or brought back are context/self-material.js's (self-material.test.mjs), answered
// before any other field is read or written
test('material fields go to self-material, nothing else is written', async () => {
  const { kv, joins, call } = mk('ann');
  assert.deepEqual(await call({ links_add: ['https://ann.example/cv'], role: 'ignored' }), [200, { material: true }]);
  assert.deepEqual(await call({ source_drop: 'https://ann.example/post' }), [200, { material: true }]);
  assert.equal(kv.size, 0);
  assert.equal(joins.length, 0);
  assert.equal((await call({ links_add: ['https://ann.example/cv'] }, 'not-a-web-contact'))[0], 401, 'the session is checked first');
});

// 11-30, the user: "owner决定，默认公开，但也可以不启用": their page for visitors, on unless they turn it off; shown and written
// while SCENE_PAGES is on (context/scene-page.js)
test('scene_page: a boolean on their profile, read back while the flag is on; anything else refused, nothing written', async () => {
  const { call, profile, env } = mk('ann');
  assert.equal('scene_page' in (await call({}))[1], false, 'nothing while the flag is off');
  env.SCENE_PAGES = 'on';
  assert.equal((await call({}))[1].scene_page, true, 'on by default');
  assert.deepEqual(await call({ scene_page: 'off' }), [400, { error: 'bad_value', field: 'scene_page' }]);
  assert.equal(profile.scene_page, undefined);
  assert.equal((await call({ scene_page: false }))[1].scene_page, false);
  assert.equal(profile.scene_page, false);
  assert.equal((await call({ scene_page: true }))[1].scene_page, true);
});

// 11-30, the user: "这种上下文都还没有的，是不是应该要提示本人加入更多上下文而不是乱答": what visitors asked that their material did not
// answer comes to them here, on their own /self only, and they can take one away
test('visit_gaps: the owner reads what visitors asked and drops one; only while the flag is on; a bad id refused', async () => {
  const { call, profile, env } = mk('ann');
  profile.__gaps = gapKeep(gapKeep([], 'What is your favourite dataset?'), 'what is your favourite dataset');
  assert.equal('visit_gaps' in (await call({}))[1], false);
  env.SCENE_PAGES = 'on';
  const [, r] = await call({});
  assert.deepEqual(r.visit_gaps.map((g) => [g.q, g.n]), [['What is your favourite dataset?', 2]]);
  assert.equal((await call({ gap_drop: '../x' }))[0], 400);
  assert.deepEqual((await call({ gap_drop: r.visit_gaps[0].id }))[1].visit_gaps, []);
});

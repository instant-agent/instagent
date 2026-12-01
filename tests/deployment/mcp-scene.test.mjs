import assert from 'node:assert/strict';
import test from 'node:test';
import { live } from './support/live-modules.mjs';
import { agent as harnessAgent } from './support/person-agent-harness.mjs';
const { updateScene, sceneVersion, draftScene } = await live('context/mcp-scene.js');
const visual = { template: 'orbit', palette: ['#70bfff', '#daa766', '#ffffff'], bg: '#050709', props: ['brain'], words: [], seed: 42 };
const owner = { handle: 'alice', contact: 'web-malice', t: 1 };
const env = { RELAY_ENV: 'staging', SCENE_PAGES: 'on', RL: { get: async () => owner } };
const value = r => JSON.parse(r.content[0].text);
async function agent(t, generate = async () => visual) {
  const { a, storage } = await harnessAgent(t, { env: { SCENE_PAGES: 'on' }, deps: { llmJSON: generate } });
  await a.patchProfile({ name: 'Alice', handle: 'alice', bio: 'kept', scene_page: true });
  return { a, storage };
}

test('owner preferences save one shared look, preserve profile/switch and protect it from auto generation', async t => {
  const { a } = await agent(t);
  const r = await updateScene(env, 'fixture', owner, { prompt: 'Blue orbit, no text' }, { stub: h => { assert.equal(h, 'alice'); return a; }, hourly: async () => true });
  assert.equal(value(r).ok, true);
  assert.deepEqual(value(r).updated, ['opening_animation', 'visitor_scene']);
  assert.equal(value(r).preview, 'https://alice.neu.rip/?view=visitor');
  const p = await a.profile();
  assert.equal(p.bio, 'kept'); assert.equal(p.look.template, 'orbit'); assert.equal(p.look_auto, false);
  assert.deepEqual(await a.sceneSpecWrite(), { kept: 'hand' });
  await a.patchProfile({ scene_page: false });
  const d = await a.sceneOwnerDraft('Blue');
  assert.equal((await a.sceneOwnerCommit(d.expected, d.look)).enabled, false);
  assert.equal((await a.profile()).scene_page, false);
});

test('flag, unowned connector, foreign handle and bad arguments reject before model or write', async () => {
  const deps = { stub: () => { throw new Error('must not read a person'); }, hourly: async () => true };
  for (const [e, k, args, error] of [
    [{ ...env, SCENE_PAGES: 'off' }, owner, { prompt: 'blue' }, 'not_enabled'],
    [env, {}, { prompt: 'blue' }, 'own_connector_required'],
    [env, owner, { prompt: 'blue', handle: 'bob' }, 'invalid_arguments'],
    [env, owner, { prompt: 'x'.repeat(4001) }, 'invalid_arguments'],
    [env, owner, { prompt: ' ' }, 'invalid_arguments'],
    [{ ...env, RL: { get: async () => ({ ...owner, handle: 'bob' }) } }, owner, { prompt: 'blue' }, 'connector_changed'],
    [{ ...env, RL: { get: async () => ({ ...owner, t: undefined }) } }, owner, { prompt: 'blue' }, 'connector_changed'],
  ]) assert.equal(value(await updateScene(e, 'fixture', k, args, deps)).error, error);
});

test('revocation while generating and failed key read leave the old scene intact', async t => {
  let current = owner;
  const { a } = await agent(t, async () => { current = null; return visual; });
  const e = { ...env, RL: { get: async () => current } };
  const r = await updateScene(e, 'fixture', owner, { prompt: 'blue' }, { stub: () => a, hourly: async () => true });
  assert.equal(value(r).error, 'connector_changed'); assert.equal((await a.profile()).look, undefined);
  e.RL.get = async () => { throw new Error('PRIVATE credential diagnostic'); };
  const fail = await updateScene(e, 'fixture', owner, { prompt: 'blue' }, { stub: () => a, hourly: async () => true });
  assert.equal(fail.isError, true); assert.doesNotMatch(JSON.stringify(fail), /PRIVATE/);
});

test('two drafts, a changed switch, and failed generation never overwrite newer state', async t => {
  const { a } = await agent(t);
  const first = await a.sceneOwnerDraft('blue'), second = await a.sceneOwnerDraft('blue');
  assert.equal((await a.sceneOwnerCommit(second.expected, { ...second.look, bg: '#112233' })).ok, true);
  assert.equal((await a.sceneOwnerCommit(first.expected, first.look)).error, 'scene_changed');
  assert.equal((await a.profile()).look.bg, '#112233');
  const third = await a.sceneOwnerDraft('blue');
  await a.patchProfile({ scene_page: false });
  assert.equal((await a.sceneOwnerCommit(third.expected, third.look)).error, 'scene_changed');
  const before = await a.profile();
  assert.equal((await a.sceneOwnerCommit(sceneVersion(before), { ...visual, template: '<script>' })).error, 'invalid_scene');
  assert.deepEqual(await a.profile(), before);
});

test('late translation and automatic draft cannot undo an owner edit', async t => {
  let release, started;
  const start = new Promise(r => { started = r; });
  const wait = new Promise(r => { release = r; });
  const { a } = await agent(t, async () => { started(); return wait; });
  await a.patchProfile({ look: { ...visual, handle: 'alice', words: [{ text: 'Blue', quote: 'Blue' }] }, look_auto: true });
  const translating = a.sceneLang('zh'); await start;
  const p = await a.profile();
  await a.sceneOwnerCommit(sceneVersion(p), { ...visual, bg: '#334455' });
  release({ words: ['蓝'], tags: [], asks: [], line: '', affiliation: null });
  await translating;
  assert.equal((await a.profile()).look.bg, '#334455');
  a.sceneSpecDraft = async () => {
    await a.sceneOwnerCommit(sceneVersion(await a.profile()), { ...visual, bg: '#556677' });
    return { look: visual };
  };
  assert.deepEqual(await a.sceneSpecWrite(true), { kept: 'changed' });
  assert.equal((await a.profile()).look.bg, '#556677');
});

test('model output cannot change identity, inject a fact, or attach a URL; owner text is allowed', async () => {
  const p = { handle: 'alice', name: 'Alice' };
  assert.equal((await draftScene(p, 'blue', async () => ({ ...visual, words: [{ text: 'Professor', quote: 'Professor' }] }))).error, 'invalid_scene_text');
  const d = await draftScene(p, '写上 星空', async () => ({ ...visual, handle: 'bob', name: 'Bob', words: [{ text: '星空', quote: '写上 星空' }] }));
  assert.equal(d.look.handle, 'alice'); assert.equal(d.look.name, undefined); assert.equal(d.look.words[0].text, '星空');
});

test('model or storage failure preserves the previous scene and permits retry', async t => {
  let broken = true;
  const { a, storage } = await agent(t, async () => { if (broken) throw new Error('model unavailable'); return visual; });
  await a.patchProfile({ look: { ...visual, bg: '#112233' } });
  const old = (await a.profile()).look;
  const deps = { stub: () => a, hourly: async () => true };
  assert.equal((await updateScene(env, 'fixture', owner, { prompt: 'blue' }, deps)).isError, true);
  assert.deepEqual((await a.profile()).look, old);
  broken = false;
  const put = storage.put;
  storage.put = (k, v) => { if (k === 'profile') throw new Error('write unavailable'); return put(k, v); };
  assert.equal((await updateScene(env, 'fixture', owner, { prompt: 'blue' }, deps)).isError, true);
  assert.deepEqual((await a.profile()).look, old);
  storage.put = put;
  assert.equal(value(await updateScene(env, 'fixture', owner, { prompt: 'blue' }, deps)).ok, true);
  assert.equal((await a.profile()).look.bg, '#050709');
});

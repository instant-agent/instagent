import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
// These unit tests exercise the picker state machine; the real SQLite/alarm path
// is covered separately in tests/identity/runtime.test.mjs.
const hooks = registerHooks({ resolve(specifier, context, next) {
  return specifier === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject {}', shortCircuit: true } : next(specifier, context);
} });
const { pickOptions, pickStart, pickRun, pickStatus, pickUse, pickTemplates, scenePickRequest, PICK_HOUR, PICK_ATTEMPTS } = await import('../../relink-relay/live/context/scene-pick.js');
const { specMessages, personalPickMessages, personalPickCheck } = await import('../../relink-relay/live/context/scene-spec.js');
import { TEMPLATES } from '../../relink-relay/live/context/scene-manifest.js';
const { SCENE_TEMPLATES } = await import('../../relink-relay/live/context/scene-page.js');
hooks.deregister();
import { readFileSync } from 'node:fs';

const look = template => ({ template, palette: ['#14122b', '#00bbf9', '#fee440'], props: ['atom', 'brain'], words: [], seed: 7 });
function agent() {
  let data = new Map([['profile', { handle: 'example', name: 'Example', look: look('orbit') }]]), serial = Promise.resolve(), alarm;
  const st = {
    get: async key => structuredClone(data.get(key)),
    put: async (key, value) => { for (const [k, v] of typeof key === 'object' ? Object.entries(key) : [[key, value]]) data.set(k, structuredClone(v)); },
    getAlarm: async () => alarm, setAlarm: async value => { alarm = value; },
    transactionSync(fn) { const before = structuredClone(data); try { return fn(); } catch (e) { data = before; throw e; } },
    kv: { get: key => structuredClone(data.get(key)), put: (key, value) => data.set(key, structuredClone(value)), delete: key => data.delete(key) },
  };
  const a = { env: { SCENE_PAGES: 'on' }, ctx: { storage: st, blockConcurrencyWhile(fn) { const result = serial.then(fn); serial = result.catch(() => {}); return result; } }, sceneSpecDraft: async ({ template }) => ({ look: look(template) }) };
  a.sceneMaterialVersion = async () => 'public-material-v1';
  return a;
}

test('picker templates agree with the engine manifest and forced life styles are offered to the chunk writer', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../relink-onepager/neurips-site/site/scenes/manifest.json', import.meta.url)));
  assert.deepEqual(new Set(TEMPLATES.map(t => t.id)), new Set(manifest.templates.map(t => t.id)));
  assert.deepEqual(new Set(SCENE_TEMPLATES), new Set(TEMPLATES.map(t => t.id)));
  for (const id of ['arcs', 'grid', 'reach', 'prism', 'surface', 'traces', 'align', 'cells', 'skyline']) assert.ok(pickTemplates().includes(id));
  for (const id of ['planet', 'press', 'photo', 'fiesta']) assert.equal(pickTemplates().includes(id), false);
  const prompt = specMessages({ name: 'Example', template: 'skyline' }, 'Public material')[0].content;
  assert.match(prompt, /owner chose skyline/); assert.match(prompt, /never invent a hobby/);
});

test('only Use commits a ready draft; failed writes roll back and can retry', async () => {
  const a = agent(), started = await pickStart(a, 'tide'); await pickRun(a);
  assert.equal((await a.ctx.storage.get('profile')).look.template, 'orbit');
  assert.equal((await pickStatus(a, 'tide', started.id)).state, 'ready');
  const del = a.ctx.storage.kv.delete;
  a.ctx.storage.kv.delete = () => { throw Error('storage unavailable'); };
  await assert.rejects(pickUse(a, 'tide', started.id));
  assert.equal((await a.ctx.storage.get('profile')).look.template, 'orbit');
  assert.ok((await pickOptions(a)).pending);
  a.ctx.storage.kv.delete = del;
  assert.equal((await pickUse(a, 'tide', started.id)).ok, true);
  assert.equal((await a.ctx.storage.get('profile')).look.template, 'tide');
  assert.equal((await pickOptions(a)).pending, null);
});

test('background changes isolate optional text failures while retaining grounded existing page text', () => {
  const quote = 'I build open tools for reliable graph analysis.', corpus = quote.toLowerCase();
  const old = { ...look('orbit'), affiliation: { institution: 'Invented Institute', quote: 'Not in the public material' },
    tags: [{ dim: 'skills', text: 'graph analysis', quote }, { dim: 'skills', text: 'withdrawn', quote: 'Withdrawn source' }],
    asks: [{ label: 'Open tools', q: 'What tools do you build?', quote },
      { label: 'A grounded but excessively long question label', q: 'What do you build?', quote },
      { label: '中文', q: 'What do you build?', quote },
      { label: 'Withdrawn', q: 'What do you build?', quote: 'Withdrawn source' }], line: 'Withdrawn line' };
  const raw = { ...look('grid'), words: [{ text: 'open tools', quote }, { text: '中文', quote }, { text: 'invented', quote: 'Invented biography' }],
    asks: [{ label: 'an unnecessarily long question label that is not about the background', quote: 'PRIVATE_FILE_CONTENT' }],
    tags: [{ dim: 'skills', text: 'invented', quote: 'invented' }], affiliation: { institution: 'invented' } };
  const checked = personalPickCheck(old, 'grid', raw, 'example', corpus);
  assert.ok(checked.look, JSON.stringify(checked.errs));
  assert.deepEqual(checked.look.words.map(w => w.text), ['open tools']);
  assert.deepEqual(checked.look.tags.map(t => t.text), ['graph analysis']);
  assert.equal(checked.look.asks[0].label, 'Open tools');
  assert.equal(checked.look.asks.length, 1, 'invalid old text is omitted without blocking the drawing');
  assert.equal(checked.look.affiliation, undefined); assert.equal(checked.look.line, undefined);
  assert.equal(checked.omitted, 2);
  assert.doesNotMatch(JSON.stringify(checked.look), /PRIVATE_FILE|invented|Withdrawn|中文/);
  assert.equal(old.tags.length, 2, 'validation does not mutate the saved scene');
  const prompts = personalPickMessages({ name: 'Example', template: 'grid' }, quote);
  assert.match(prompts[0].content, /Do not write affiliation, tags, asks/);
});

test('every offered template can render without unverifiable text; invalid drawing fields still fail', () => {
  for (const template of pickTemplates()) {
    const t = TEMPLATES.find(t => t.id === template);
    const raw = { ...look(template), props: Array(Math.max(1, t.props?.min || 0)).fill('graph'),
      words: [{ text: 'fabricated', quote: 'This is not in the material.' }] };
    const r = personalPickCheck(null, template, raw, 'example', 'Public source says something else.');
    assert.ok(r.look, template + ': ' + JSON.stringify(r.errs));
    assert.deepEqual(r.look.words, []); assert.equal(r.omitted, 1);
  }
  assert.ok(personalPickCheck(null, 'grid', { ...look('grid'), props: ['unknown-prop'] }, 'example', '').errs);
  assert.ok(personalPickCheck(null, 'grid', { ...look('grid'), palette: ['red'] }, 'example', '').errs);
});

test('a newer same-template pick cannot be committed by an older preview; stale model results are discarded', async () => {
  const a = agent(); let resolve, entered;
  const ready = new Promise(r => { entered = r; });
  a.sceneSpecDraft = async ({ template }) => { entered(); return new Promise(r => { resolve = () => r({ look: look(template) }); }); };
  const first = await pickStart(a, 'tide'), run = pickRun(a); await ready;
  const second = await pickStart(a, 'tide'); a.sceneSpecDraft = async ({ template }) => ({ look: look(template) }); resolve(); await run;
  assert.equal((await pickUse(a, 'tide', first.id)).error, 'not_pending');
  assert.equal((await pickStatus(a, 'tide', second.id)).state, 'ready');
  const p = await a.ctx.storage.get('profile'); await a.ctx.storage.put('profile', { ...p, look: look('bloom') });
  assert.equal((await pickUse(a, 'tide', second.id)).error, 'scene_changed');
  assert.equal((await a.ctx.storage.get('profile')).look.template, 'bloom');
  assert.equal((await pickOptions(a)).pending.id, second.id);
});

test('generation failures and a disabled feature retain the live scene; simultaneous starts obey the cap', async () => {
  const a = agent(); a.sceneSpecDraft = async () => { throw Error('model unavailable'); };
  const first = await pickStart(a, 'tide'); await pickRun(a);
  assert.equal((await pickStatus(a, 'tide', first.id)).state, 'failed');
  assert.equal((await a.ctx.storage.get('profile')).look.template, 'orbit');
  const starts = await Promise.all(Array.from({ length: PICK_ATTEMPTS + 3 }, () => pickStart(a, 'tide')));
  assert.equal(starts.filter(x => x.state === 'working').length, PICK_ATTEMPTS - 1);
  assert.ok(starts.filter(x => x.error).every(x => x.limit === 'attempts'));
  a.env.SCENE_PAGES = 'off';
  assert.equal((await pickUse(a, 'tide', first.id)).error, 'not_enabled');
});

test('legacy failed attempts do not exhaust the successful-preview quota; ready previews count only once', async () => {
  const a = agent();
  await a.ctx.storage.put('scenePick:starts', Array(PICK_HOUR).fill(Date.now()));
  a.sceneSpecDraft = async () => { throw Error('generation failed'); };
  assert.equal((await pickStart(a, 'grid')).state, 'working'); await pickRun(a);
  assert.equal(await a.ctx.storage.get('scenePick:ready'), undefined);
  a.sceneSpecDraft = async ({ template }) => ({ look: look(template) });
  for (let i = 0; i < PICK_HOUR; i++) {
    assert.equal((await pickStart(a, 'grid')).state, 'working'); await pickRun(a); await pickRun(a);
  }
  assert.equal((await a.ctx.storage.get('scenePick:ready')).length, PICK_HOUR);
  assert.equal((await pickStart(a, 'grid')).limit, 'previews');
});

test('material withdrawn while a preview is generating cannot be published', async () => {
  const a = agent(), draft = await pickStart(a, 'tide'); await pickRun(a);
  a.sceneMaterialVersion = async () => 'material-withdrawn';
  assert.equal((await pickUse(a, 'tide', draft.id)).error, 'scene_changed');
  assert.equal((await a.ctx.storage.get('profile')).look.template, 'orbit');
  assert.equal((await pickOptions(a)).pending.id, draft.id);
});

test('picker HTTP authorizes only the browser owner, rejects forged targets and treats auth outages as unknown', async () => {
  let target;
  const d = { validIdentityWrite: () => true, webPrincipal: async () => ({ contact: 'web-abcdef12' }), ownerOf: async () => 'owner',
    doStub: (_, handle) => { target = handle; return { scenePickStart: async () => ({ state: 'working' }) }; } };
  const req = () => new Request('https://local/scene-pick', { method: 'POST', body: JSON.stringify({ template: 'tide', handle: 'victim' }) });
  const env = { SCENE_PAGES: 'on' };
  assert.equal((await scenePickRequest(req(), env, d)).status, 200); assert.equal(target, 'owner');
  target = null; d.ownerOf = async () => { throw Error('outage'); };
  assert.equal((await scenePickRequest(req(), env, d)).status, 503); assert.equal(target, null);
  d.webPrincipal = async () => null;
  assert.equal((await scenePickRequest(req(), env, d)).status, 401);
  d.validIdentityWrite = () => false;
  assert.equal((await scenePickRequest(req(), env, d)).status, 403);
});

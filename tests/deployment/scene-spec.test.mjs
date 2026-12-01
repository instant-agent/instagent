import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { live } from './support/live-modules.mjs';
import { agent as harnessAgent } from './support/person-agent-harness.mjs';

// A person's scene written by the model from their own public pages (11-30, the pipeline the user approved), checked as the
// first 500 were (first500/validate.py): every quote theirs and whole-worded, the template's limits, then cleanLook.
const S = await live('context/scene-spec.js');
const M = await live('context/scene-manifest.js');
const TEXT = 'I am a PhD student at MIT working on optimal transport and diffusion models. Our method beats baselines by 12%.';

test('the manifest the writer reads is the site\'s', () => {
  const site = JSON.parse(fs.readFileSync(new URL('../../relink-onepager/neurips-site/site/scenes/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(M.TEMPLATES.map((t) => t.id), site.templates.map((t) => t.id));
  assert.deepEqual(M.PROPS.map((p) => p.id), site.props.map((p) => p.id));
});

test('material: only their public pages, never an upload, a note, or an item kept for their yes', () => {
  const idx = [{ id: '1', url: 'https://ana.org' }, { id: '2', url: 'file:cv.pdf' }, { id: '3', from: 'inviter' }, { id: '4', url: 'https://ana.org/private' }];
  const rows = [{ source_id: '1', text: TEXT }, { source_id: '2', text: 'CV SECRET' }, { source_id: '3', text: 'NOTE SECRET' }, { source_id: '4', text: 'HELD SECRET' }];
  const m = S.specMaterial(rows, idx, new Set(['4']));
  assert.match(m.text, /\[S1\] https:\/\/ana\.org/);
  assert.doesNotMatch(m.text, /SECRET/);
});

test('a quote must be theirs and start and end on whole words', () => {
  const c = S.specMaterial([{ source_id: '1', text: TEXT }], [{ id: '1', url: 'https://ana.org' }]).corpus;
  assert.equal(S.quoteOk('optimal transport', c), true);
  assert.equal(S.quoteOk('ptimal transport', c), false);
  assert.equal(S.quoteOk('optimal transpor', c), false);
  assert.equal(S.quoteOk('beats baselines by 12%.', c), true);
  assert.equal(S.quoteOk('quantum gravity', c), false);
});

test('the check: a good spec passes cleanLook; a lost letter, an unknown template or a wrong count fails', () => {
  const c = S.specMaterial([{ source_id: '1', text: TEXT }], [{ id: '1', url: 'https://ana.org' }]).corpus;
  const good = { template: 'orbit', palette: ['#111111', '#ee4266', '#3bceac'], props: ['atom'], words: [{ text: 'optimal transport', quote: 'working on optimal transport and diffusion models', url: 'https://ana.org' }, { text: 'diffusion models', quote: 'working on optimal transport and diffusion models', url: 'https://ana.org' }], affiliation: { institution: 'MIT', role: 'PhD student', quote: 'I am a PhD student at MIT working on optimal transport and diffusion models.' }, asks: [{ label: 'Beating baselines', q: 'How does your method beat baselines by 12%?', quote: 'Our method beats baselines by 12%.' }] };
  const ok = S.specCheck(good, 'ana', c);
  assert.ok(ok.look, JSON.stringify(ok.errs));
  assert.equal(ok.look.handle, 'ana');
  assert.ok(S.specCheck({ ...good, words: [{ text: 'ptimal transport', quote: 'ptimal transport' }, good.words[1]] }, 'ana', c).errs);
  assert.ok(S.specCheck({ ...good, template: 'nope' }, 'ana', c).errs);
  assert.ok(S.specCheck({ ...good, palette: ['#111111', '#111111', '#3bceac'] }, 'ana', c).errs);
  assert.ok(S.specCheck({ ...good, daily: { date: '2026-12-01', elements: [] } }, 'ana', c).errs);
  assert.ok(S.specCheck({ ...good, affiliation: { ...good.affiliation, quote: 'Skip to main content Menu MIT' } }, 'ana', c).errs);
});

test('the agent writes from its own person only, retries once with what failed, and never replaces a look put by hand', async (t) => {
  const seen = [];
  let n = 0;
  const llmJSON = async (env, msgs) => { seen.push(msgs.map((m) => m.content).join('\n')); n++;
    return n === 1 ? { template: 'orbit', palette: ['#111111', '#ee4266', '#3bceac'], props: ['atom'], words: [{ text: 'ptimal transport', quote: 'ptimal transport' }] }
      : { template: 'orbit', palette: ['#111111', '#ee4266', '#3bceac'], props: ['atom'], words: [{ text: 'optimal transport', quote: 'working on optimal transport and diffusion models' }, { text: 'diffusion models', quote: 'working on optimal transport and diffusion models' }] }; };
  const { a } = await harnessAgent(t, { deps: { llmJSON } });
  await a.ingest({ name: 'Ana', handle: 'ana', event: 'Event', sources: [{ id: 'S1', label: 'home', url: 'https://ana.org', text: TEXT }, { id: 'S2', label: 'cv', url: 'file:cv.pdf', text: 'UPLOAD ONLY' }] });
  n = 0; seen.length = 0;
  const d = await a.sceneSpecDraft();
  assert.ok(d.look, JSON.stringify(d));
  assert.equal(d.tries, 2);
  assert.ok(seen.every((x) => !x.includes('UPLOAD ONLY')));
  await a.patchProfile({ look: { ...d.look, template: 'line' }, look_auto: false });
  assert.deepEqual(await a.sceneSpecWrite(), { kept: 'hand' });
});

test('a phrase too long for the template: left out when enough remain (not where words pair with props), else named with its limit', () => {
  const c = S.specMaterial([{ source_id: '1', text: TEXT }], [{ id: '1', url: 'https://ana.org' }]).corpus;
  const q = 'I am a PhD student at MIT working on optimal transport and diffusion models.';
  const base = { template: 'orbit', palette: ['#111111', '#ee4266', '#3bceac'], props: ['atom'] };
  const w = (text) => ({ text, quote: q });
  const ok = S.specCheck({ ...base, words: [w('optimal transport'), w('diffusion models'), w('PhD student at MIT working on optimal transport and diffusion models')] }, 'ana', c);
  assert.equal(ok.look.words.length, 2);
  const bad = S.specCheck({ ...base, template: 'stars', props: ['atom', 'graph'], words: [w('optimal transport'), w('PhD student at MIT working on optimal transport and diffusion models')] }, 'ana', c);
  assert.match(bad.errs.join(' '), /is \d+ chars; stars takes at most 40/);
});

test('an affiliation part they do not state is left out; a word outside its quote is named', () => {
  const c = S.specMaterial([{ source_id: '1', text: TEXT }], [{ id: '1', url: 'https://ana.org' }]).corpus;
  const q = 'I am a PhD student at MIT working on optimal transport and diffusion models.';
  const base = { template: 'orbit', palette: ['#111111', '#ee4266', '#3bceac'], props: ['atom'], words: [{ text: 'optimal transport', quote: q }, { text: 'diffusion models', quote: q }] };
  const r = S.specCheck({ ...base, affiliation: { institution: 'MIT', role: 'Professor', quote: q } }, 'ana', c);
  assert.equal(r.look.affiliation.institution, 'MIT'); assert.equal(r.look.affiliation.role, '');
  assert.match(S.specCheck({ ...base, words: [{ text: 'quantum', quote: q }, base.words[1]] }, 'ana', c).errs.join(' '), /neither it nor its t original/);
});

test('English by default: a Chinese phrase becomes English text with its original under t.zh; English strings never carry Chinese', () => {
  const zh = '我在做企业级Agent和上下文工程。我们的系统已上线。';
  const c = S.specMaterial([{ source_id: '1', text: zh }], [{ id: '1', url: 'https://yu.cn' }]).corpus;
  const q = '我在做企业级Agent和上下文工程。';
  const base = { template: 'orbit', palette: ['#111111', '#ee4266', '#3bceac'], props: ['atom'] };
  const ok = S.specCheck({ ...base, words: [{ text: 'enterprise agents', t: { zh: '企业级Agent' }, quote: q }, { text: 'context engineering', t: { zh: '上下文工程' }, quote: q }], name_t: { zh: '宇森' } }, 'yu', c);
  assert.ok(ok.look, JSON.stringify(ok.errs));
  assert.equal(ok.look.words[0].t.zh, '企业级Agent');
  assert.equal(ok.look.name_t.zh, '宇森');
  assert.match(S.specCheck({ ...base, words: [{ text: '上下文工程', quote: q }, { text: 'enterprise agents', t: { zh: '企业级Agent' }, quote: q }] }, 'yu', c).errs.join(' '), /English strings carry Chinese/);
  assert.match(S.specCheck({ ...base, words: [{ text: 'enterprise agents', t: { zh: '多智能体' }, quote: q }, { text: 'context engineering', t: { zh: '上下文工程' }, quote: q }] }, 'yu', c).errs.join(' '), /neither it nor its t original/);
});

test('a viewer\'s language: made once by the person\'s own agent and kept; only text changes; their name is never translated; their own original stays', async (t) => {
  const P = await live('context/scene-page.js');
  let calls = 0;
  const llmJSON = async (env, msgs, o) => { calls++; assert.equal(o.model, 'anthropic/claude-haiku-5.5'); const src = JSON.parse(msgs[1].content);
    return { words: src.words.map((w) => `译:${w}`), tags: [], asks: src.asks.map((a) => ({ label: `问:${a.label}`, q: `问:${a.q}` })), affiliation: { institution: '麻省理工', role: '博士生' }, line: '' }; };
  const { a } = await harnessAgent(t, { deps: { llmJSON } });
  await a.ingest({ name: 'Ana', handle: 'ana', event: 'Event', sources: [{ id: 'S1', label: 'home', url: 'https://ana.org', text: TEXT }] });
  const q = 'I am a PhD student at MIT working on optimal transport and diffusion models.';
  const look = P.cleanLook({ template: 'orbit', palette: ['#111111', '#ee4266', '#3bceac'], props: ['atom'], words: [{ text: 'optimal transport', quote: q }, { text: 'diffusion models', quote: q, t: { zh: '扩散模型' } }], affiliation: { institution: 'MIT', role: 'PhD student', quote: q }, asks: [{ label: 'Why OT?', q: 'Why optimal transport?', quote: q }] }, 'ana').look;
  assert.equal(look.words[1].t.zh, '扩散模型');
  await a.patchProfile({ look });
  assert.equal(S.lookHasLang(look, 'zh'), false);
  const zh = await a.sceneLang('zh');
  assert.equal(S.lookHasLang(zh, 'zh'), true);
  assert.equal(zh.words[0].t.zh, '译:optimal transport');
  assert.equal(zh.words[1].t.zh, '扩散模型');
  assert.deepEqual(zh.asks[0].t.zh, { label: '问:Why OT?', q: '问:Why optimal transport?' });
  assert.equal(zh.template, look.template); assert.deepEqual(zh.palette, look.palette); assert.equal(zh.name_t, undefined);
  await a.sceneLang('zh');
  assert.equal(calls, 1);
  assert.equal((await a.sceneLang('xx'))?.words[0].t.xx, undefined);
});

test('the routes and pages: scene-lang behind the visit guard; pages swap text only when the language is there throughout', () => {
  const r = (f) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
  assert.match(r('relink-relay/live/agent-http-routes.js'), /path: '\/a\/:handle\/scene-lang', methods: \['POST'\], auth: 'scene-visit'/);
  assert.match(r('relink-onepager/neurips-site/worker.js'), /u\.pathname === "\/api\/scene-lang"\) return sceneApi/);
  assert.match(r('relink-onepager/neurips-site/site/scenes/visit.html'), /function sceneLocal\(look, lang, name\)/);
  assert.match(r('relink-onepager/neurips-site/site/scenes/intro.js'), /window\.nrSceneLocal = sceneLocal;/);
});

test('a quote with line breaks or double spaces still holds its word', () => {
  const c = S.specMaterial([{ source_id: '1', text: TEXT }], [{ id: '1', url: 'https://ana.org' }]).corpus;
  const r = S.specCheck({ template: 'orbit', palette: ['#111111', '#ee4266', '#3bceac'], props: ['atom'], words: [{ text: 'optimal transport', quote: 'working on optimal\n transport and diffusion models' }, { text: 'diffusion  models', quote: 'working on optimal transport and diffusion models' }] }, 'ana', c);
  assert.ok(r.look, JSON.stringify(r.errs));
});

test('a question\'s capsule is at most 24 characters', () => {
  const c = S.specMaterial([{ source_id: '1', text: TEXT }], [{ id: '1', url: 'https://ana.org' }]).corpus;
  const q = 'I am a PhD student at MIT working on optimal transport and diffusion models.';
  const base = { template: 'orbit', palette: ['#111111', '#ee4266', '#3bceac'], props: ['atom'], words: [{ text: 'optimal transport', quote: q }, { text: 'diffusion models', quote: q }] };
  assert.ok(S.specCheck({ ...base, asks: [{ label: 'Why optimal transport?', q: 'Why optimal transport?', quote: q }] }, 'ana', c).look);
  assert.match(S.specCheck({ ...base, asks: [{ label: 'Why optimal transport for diffusion models?', q: 'Why?', quote: q }] }, 'ana', c).errs.join(' '), /at most 24/);
});

// 12-01, one pipeline: the scene from their people-index items (pick by Sonnet over every template, write by Opus)
test('items: public quotes only for words; avoid, credential and held sources never read; fiesta never picked', () => {
  const rows = [
    { dim: 'taste', text: 'surfing', quote: 'I surf at Bondi every weekend', url: 'https://ana.org', visibility: 'public' },
    { dim: 'skills', text: 'OT', quote: 'working on optimal transport', url: 'https://ana.org', visibility: 'public' },
    { dim: 'interest', text: 'CV ONLY', quote: 'CV SECRET', url: 'file:cv.pdf', visibility: 'search_only' },
    { dim: 'avoid', text: 'AVOID', quote: 'AVOID SECRET', url: 'https://ana.org', visibility: 'public' },
    { dim: 'credential', text: 'CRED', quote: 'CRED SECRET', url: 'https://ana.org', visibility: 'public' },
    { dim: 'taste', text: 'HELD', quote: 'HELD SECRET', url: 'https://ana.org/private', visibility: 'public' }];
  const it = S.specItems(rows, new Set(['https://ana.org/private']));
  assert.deepEqual(it.pub.map((x) => x.text), ['surfing', 'OT']);
  assert.deepEqual(it.brief.map((x) => x.text), ['surfing', 'OT', 'CV ONLY']);
  assert.doesNotMatch(it.corpus, /SECRET/);
  const pick = JSON.parse(S.pickMessages('Ana', it.brief, { water: 7 })[1].content);
  assert.ok(pick.templates.some((t) => t.id === 'water' && t.life && t.use === 7));
  assert.ok(pick.templates.some((t) => t.id === 'orbit' && !t.life));
  assert.equal(S.pickable('fiesta'), false); assert.equal(S.pickable('roots'), true); assert.equal(S.pickable('arcs'), false);
  assert.equal(S.groundOf('alex'), 'white'); // gen_scene.py's ground for the same handle
});

test('items: the written picture replaces only the visual fields; their page text stays; a life scene passes the check', () => {
  const corpus = S.specItems([{ dim: 'taste', text: 'surfing', quote: 'I surf at Bondi every weekend', url: 'https://ana.org', visibility: 'public' }]).corpus;
  const old = { template: 'orbit', palette: ['#000000', '#111111', '#222222'], words: [{ text: 'x', quote: 'x' }], tags: [{ dim: 'taste', text: 'surfing', quote: 'I surf at Bondi every weekend', url: '' }], name: 'Ana C', bg: '#ffffff' };
  const w = { words: [{ text: 'Bondi', quote: 'I surf at Bondi every weekend', url: 'https://ana.org' }], props: ['surf'], palette: ['#0a3d62', '#f6b93b', '#e55039'], seed: 42, tags: [{ dim: 'taste', text: 'NOT TAKEN', quote: 'x' }] };
  const sp = S.itemSpec(old, 'water', w, false);
  assert.equal(sp.template, 'water'); assert.equal(sp.bg, undefined); assert.equal(sp.name, 'Ana C'); assert.equal(sp.tags[0].text, 'surfing'); assert.equal(sp.seed, 42);
  const c = S.specCheck(sp, 'ana', corpus);
  assert.ok(c.look, JSON.stringify(c.errs)); assert.equal(c.look.template, 'water'); assert.equal(c.look.words[0].text, 'Bondi');
});

test('the agent: with enough public items it picks then writes from them (Opus), else the chunk path as before', async (t) => {
  const calls = [];
  const llmJSON = async (env, msgs, o) => { calls.push({ tag: o?.tag, model: o?.model, text: msgs.map((m) => m.content).join('\n') });
    if (o?.tag === 'scene pick') return { template: 'water' };
    return { words: [{ text: 'Bondi', quote: 'I surf at Bondi every weekend', url: 'https://ana.org' }], props: ['surf'], palette: ['#0a3d62', '#f6b93b', '#e55039'], seed: 7,
      asks: [{ label: 'Surfing', q: 'Where do you surf?', quote: 'I surf at Bondi every weekend', url: 'https://ana.org' }] }; };
  const items = [['taste', 'surfing', 'I surf at Bondi every weekend'], ['skills', 'optimal transport', 'working on optimal transport'], ['interest', 'diffusion', 'diffusion models'], ['avoid', 'AVOID', 'AVOID SECRET']]
    .map(([dim, text, quote]) => ({ dim, text, quote, url: 'https://ana.org', visibility: 'public' }));
  let asked = null;
  const PEOPLE_DB = { prepare: (sql) => ({ bind: (h) => ({ all: async () => { asked = h; return { results: items }; } }) }) };
  const { a } = await harnessAgent(t, { deps: { llmJSON }, env: { PEOPLE_DB } });
  await a.ingest({ name: 'Ana', handle: 'ana', event: 'Event', sources: [{ id: 'S1', label: 'home', url: 'https://ana.org', text: TEXT }] });
  calls.length = 0;
  const d = await a.sceneSpecDraft({ use: { water: 3 } });
  assert.ok(d.look, JSON.stringify(d));
  assert.equal(asked, 'ana'); assert.equal(d.via, 'items'); assert.equal(d.look.template, 'water');
  assert.deepEqual(calls.map((c) => c.tag), ['scene pick', 'scene write']);
  assert.equal(calls[1].model, 'anthropic/claude-opus-5.5');
  assert.match(calls[0].text, /"id":"water","life":true,"suits":[^}]*"use":3/);
  assert.ok(calls.every((c) => !c.text.includes('AVOID SECRET')));
  assert.equal(d.look.asks[0].label, 'Surfing');
  items.length = 2; calls.length = 0;
  const e = await a.sceneSpecDraft();
  assert.notEqual(e.via, 'items'); assert.ok(!calls.some((c) => c.tag === 'scene pick'));
});

import * as logging from '../../relink-relay/live/observability.js';
// Reading quality (11-01): browser error pages, own words beside links, stale material, identity and role checks,
// list pages and recent posts, JSON-LD without contact details, the body of table-layout pages, reposts, link batches.
import test, { after, before, mock } from 'node:test';
import { relayWithOwners } from './support/relay-owner.mjs';
import { loadJoinWorker } from './support/worker-vm.mjs';
import * as reader from '../material-reader.js';
import { LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity } from '../sites.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto, randomUUID } from 'node:crypto';
import * as quality from '../quality.js';
import { sayAims, aimsText, MAX_AIMS } from '../aims.js';
import * as identity from '../identity-proof.js';
import { PER_DOC, PER_PERSON } from '../vision.js';

const { browserError, unreadable, cleanSaid, splitSaid, chatSaid, staleNote, xPostDates, pathYear, LIST_PATH, identityMarks, hasMark, checkReading, jsonLd, scrubContacts, sameAsLinks, mainHtml, dropReposts } = quality;

/* ---------- the worker, loaded like backend.test.mjs does, with a fetch the tests answer ---------- */
const clone = value => value === undefined ? undefined : structuredClone(value);
class MemoryStorage {
  records = new Map(); alarm = null; tail = Promise.resolve();
  async get(key) { return Array.isArray(key) ? new Map(key.filter(k => this.records.has(k)).map(k => [k, clone(this.records.get(k))])) : clone(this.records.get(key)); }
  async put(key, value) { if (typeof key === 'object') { for (const [k, v] of Object.entries(key)) this.records.set(k, clone(v)); } else this.records.set(key, clone(value)); }
  async delete(key) { if (Array.isArray(key)) { for (const item of key) this.records.delete(item); return key.length; } return this.records.delete(key); }
  async list({ prefix = '', limit = Infinity } = {}) { return new Map([...this.records].filter(([key]) => key.startsWith(prefix)).slice(0, limit).map(([key, value]) => [key, clone(value)])); }
  async setAlarm(time) { this.alarm = time; }
  async deleteAlarm() { this.alarm = null; }
  async getAlarm() { return this.alarm; }
  async transaction(fn) { const run = this.tail.then(() => fn(this)); this.tail = run.catch(() => {}); return run; }
}
class Files {
  records = new Map();
  async put(key, value) { this.records.set(key, String(value)); }
  async get(key) { const body = this.records.get(key); return body === undefined ? null : { text: async () => body, arrayBuffer: async () => new TextEncoder().encode(body).buffer }; }
  async delete(key) { for (const entry of Array.isArray(key) ? key : [key]) this.records.delete(entry); }
}
let routes = new Map();
let renderedPages = new Map();
const fetchMock = async (url) => {
  const href = String(url && url.url || url);
  const hit = routes.get(href) ?? [...routes].find(([k]) => k.endsWith('*') && href.startsWith(k.slice(0, -1)))?.[1];
  if (hit === undefined) return new Response('not found', { status: 404 });
  if (typeof hit === 'function') return hit();
  const [body, type] = typeof hit === 'string' ? [hit, 'text/html; charset=utf-8'] : [JSON.stringify(hit), 'application/json'];
  return new Response(body, { status: 200, headers: { 'content-type': type } });
};
const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger("fixture", "vm"), LI_NOT_READ, LI_NOT_THEIRS, liWho, liVerdict, liSkip, liByThem, liPostVanity,
  ...quality, sayAims, aimsText, MAX_AIMS, ...identity, PER_DOC, PER_PERSON, crypto: webcrypto, TextEncoder, TextDecoder, structuredClone, URL, Request, Response, Blob, AbortSignal, console, clearTimeout,
  setTimeout: (fn, ms) => setTimeout(fn, ms === 300 ? 0 : ms), fetch: (...a) => fetchMock(...a),
  DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, Container: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
  profileOf: () => null, feishuToken: value => String(value || '').match(/\/(?:wiki|docx)\/(\w+)/)?.[1], SITES: {}, SHORT: /^$/, strFromU8: bytes => new TextDecoder().decode(bytes),
  readPublicPage: async (_env, url) => {
    const html = renderedPages.get(url);
    if (!html || html instanceof Error) throw html || new Error('browser unavailable');
    return { html, url };
  },
  htmlImages: () => [], readSource: async () => null, siteOfHost: () => null,
});
const stateSource = await readFile(new URL('../draft-state.js', import.meta.url), 'utf8');
context.ReliableDraft = vm.runInContext(`(() => { ${stateSource.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')}; return ReliableDraft; })()`, context);
// All direct reader requests are synthetic, including subrequests made by a source adapter.
before(() => mock.method(globalThis, 'fetch', fetchMock));
after(() => mock.restoreAll());
context.readLink = (env, url, ctx) => reader.readLink(env, url, ctx, context.readPublicPage);
const W = {
  ...reader,
  ...loadJoinWorker(context, '{ Draft, worker }'),
  readLink: context.readLink,
  readSite: (env, url, ctx) => reader.readSite(env, url, ctx, context.readPublicPage),
};

const strip = (h) => String(h).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
// toMarkdown stands in as plain text; the model answers from a function of the prompt
function makeEnv(model) {
  const kv = new Map();
  return {
    FILES: new Files(), CONFIRM_LIVE: '1',
    RL: { get: async (k) => kv.get(k), put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) },
    AI: { toMarkdown: async ({ blob }) => ({ format: 'markdown', data: strip(await blob.text()) }) },
    BIO_LLM: { chat: async ({ messages }) => ({ ok: true, text: JSON.stringify(model(messages[0].content)) }) },
    DRAFT: { idFromName: x => x, get: () => ({ missAdd: async () => ({}) }) },
    // the relay's GET /admin/owner: nobody here owns a bot (contact-owner.js)
    RELAY: relayWithOwners(async () => Response.json({})),
  };
}
async function draftWith(env, meta = {}) {
  const draft = new W.Draft({ storage: new MemoryStorage() }, env);
  await draft.init({ id: '0123456789abcdef', name: 'Morgan Example', lang: 'zh', ...meta }, 'hash');
  return draft;
}
const op = () => ({ operationId: randomUUID() });

/* ---------- 1. browser error pages ---------- */
const CHROME = "This page isn’t working\nwww.linkedin.com redirected you too many times.\nTry deleting your cookies.\nERR_TOO_MANY_REDIRECTS";
test('Chrome error pages and near-empty reads are not content', () => {
  assert.match(browserError(CHROME), /重定向次数过多.*ERR_TOO_MANY_REDIRECTS/);
  assert.ok(browserError("This site can’t be reached\nexample.dev’s server IP address could not be found.\nDNS_PROBE_FINISHED_NXDOMAIN"));
  assert.match(unreadable(CHROME), /打不开/);
  assert.match(unreadable('Jun Lv'), /只读到几个字/);
  // a real article that mentions a redirect error is content
  assert.equal(unreadable('I debugged ERR_TOO_MANY_REDIRECTS for a week. '.repeat(60)), '');
  assert.equal(unreadable('Example Vector Lab 的工程师，做开源数据基础设施，维护 OpenDAL 和 lance，写 Rust，住在上海。'), '');
});

test('reader/done marks a browser error page unreachable and does not count it as read', async () => {
  const env = makeEnv(() => ({}));
  const draft = await draftWith(env, { contact: 'web-tester01' });
  await draft.addLinks(['https://www.linkedin.com/in/exampletrailwriter/']);
  draft.read = async () => ({ wait: { site: 'linkedin' } }); await draft.alarm();
  const iid = (await draft.state()).items[0].iid;
  await draft.readerResult(iid, { version: 1, text: CHROME, title: 'LinkedIn' });
  const item = (await draft.state()).items[0];
  assert.equal(item.status, 'error');
  assert.match(item.note, /打不开/);
  const st = await draft.imStatus();
  assert.equal(st.items_done, 0);
  assert.equal(st.items_missed[0].why, 'unreachable');
});

test('a LinkedIn company page the reader will not open ends skipped, built draft or not (11-04)', async () => {
  for (const built of [false, true]) {
    const env = makeEnv(() => ({}));
    const draft = await draftWith(env, { contact: 'web-tester02' });
    await draft.addLinks(['https://www.linkedin.com/company/sim-labs/']);
    draft.read = async () => ({ wait: { site: 'linkedin' } }); await draft.alarm();
    const iid = (await draft.state()).items[0].iid;
    if (built) { const meta = await draft.ctx.storage.get('meta'); meta.build = { handle: 'simbuilt' }; await draft.ctx.storage.put('meta', meta); }
    await draft.readerResult(iid, { version: 1, skip: '公司页不读 / company pages are not read' });
    const item = (await draft.ctx.storage.get('items'))[0];
    assert.equal(item.status, 'skipped', built ? 'built' : 'not built');
    assert.equal(item.note, '公司页不读 / company pages are not read');
  }
});

test('a LinkedIn feed update is kept only when its page names them; otherwise it ends skipped (11-04)', async () => {
  for (const [title, kept] of [['Sim Person on LinkedIn: agents in production', true], ['Other One on LinkedIn: agents in production', false]]) {
    const env = makeEnv(() => ({}));
    const draft = await draftWith(env, { contact: 'web-tester03' });
    const meta = await draft.ctx.storage.get('meta'); meta.name = 'Sim Person'; await draft.ctx.storage.put('meta', meta);
    await draft.addLinks(['https://www.linkedin.com/feed/update/urn:li:activity:7000000000000000001/']);
    draft.read = async () => ({ wait: { site: 'linkedin' } }); await draft.alarm();
    const items = await draft.ctx.storage.get('items'); items[0].site = 'linkedin'; await draft.ctx.storage.put('items', items);
    await draft.readerResult(items[0].iid, { version: 1, title, text: 'Agents in production: what broke and what held. '.repeat(20) });
    const item = (await draft.ctx.storage.get('items'))[0];
    if (kept) assert.equal(item.status, 'done');
    else { assert.equal(item.status, 'skipped'); assert.equal(item.note, '不是本人写的 / not written by them'); }
  }
});

test('a Chinese-only name with no /in/ link: their post is kept by its title author and leaves their profile found; another\'s or a company\'s post is skipped (11-04)', async () => {
  const cases = [
    ['https://www.linkedin.com/posts/zhangsan-ai_agents-activity-7000000000000000003-AbCd', '张三 on LinkedIn: 智能体在生产里的三个坑', 'done', ['https://www.linkedin.com/in/zhangsan-ai/']],
    ['https://www.linkedin.com/posts/lisi-ml_agents-activity-7000000000000000004-EfGh', '李四 on LinkedIn: 和张三聊智能体', 'skipped', undefined],
    ['https://www.linkedin.com/posts/simulated-labs_launch-activity-7000000000000000005-IjKl', 'Simulated Labs on LinkedIn: 张三 joins us', 'skipped', undefined],
  ];
  for (const [url, title, status, found] of cases) {
    const env = makeEnv(() => ({}));
    const draft = await draftWith(env, { contact: 'web-tester04' });
    const meta = await draft.ctx.storage.get('meta'); meta.name = '张三'; await draft.ctx.storage.put('meta', meta);
    await draft.addLinks([url], { by: 'organizers' });
    draft.read = async () => ({ wait: { site: 'linkedin' } }); await draft.alarm();
    const items = await draft.ctx.storage.get('items'); items[0].site = 'linkedin'; await draft.ctx.storage.put('items', items);
    assert.equal(await draft.liVerdict(url), 'check');
    await draft.readerResult(items[0].iid, { version: 1, title, text: '智能体在生产里：哪里坏了，哪里撑住了。'.repeat(30) });
    const item = (await draft.ctx.storage.get('items'))[0];
    assert.equal(item.status, status, title);
    if (status === 'skipped') assert.equal(item.note, '不是本人写的 / not written by them');
    assert.deepEqual((await draft.ctx.storage.get('meta')).liFound, found);
    // the found profile: their next post matches by vanity, without a read
    if (found) assert.equal(await draft.liVerdict('https://www.linkedin.com/posts/zhangsan-ai_next-activity-7000000000000000009-ZzZz'), 'read');
    if (found) assert.deepEqual((await draft.prepTexts()).found, found);
  }
});

test('a failed browser read keeps the bio read before it', async () => {
  const env = makeEnv(() => ({}));
  const draft = await draftWith(env);
  await draft.addLinks(['https://x.com/JunLv98']);
  draft.read = async () => ({ wait: { site: 'x' }, text: 'X: @JunLv98 (Jun Lv)\nCS PhD student at SJTU, hand reconstruction', title: 'X · @JunLv98' }); await draft.alarm();
  const iid = (await draft.state()).items[0].iid;
  await draft.readerResult(iid, { version: 1, text: 'ERR_CONNECTION_RESET' });
  const item = (await draft.state()).items[0];
  assert.equal(item.status, 'done');
  const stored = (await draft.ctx.storage.get('items'))[0];
  assert.match(await (await env.FILES.get(stored.textKey)).text(), /CS PhD student/);
});

test('reader/done folds works handed as data into the text, and the browser\'s works replace the public ones', async () => {
  const env = makeEnv(() => ({}));
  const draft = await draftWith(env);
  await draft.addLinks(['https://x.com/ann']);
  const day = (n) => new Date(Date.now() - n * 86400e3).toISOString();
  draft.read = async () => ({ wait: { site: 'x' }, text: 'X: @ann (Ann)\nbuilds search engines for a living\n\n## 最近的作品（近 6 个月）\n- 2026-10-01 · public post · https://x.com/ann/status/1', title: 'X · @ann' }); await draft.alarm();
  const iid = (await draft.state()).items[0].iid;
  await draft.readerResult(iid, { version: 1, text: 'Builds search engines; ex-Bing, now on her own.', works: [
    { url: 'https://x.com/ann/status/2', date: day(1), text: 'Logged-in post, the newest one' },
    { url: 'https://x.com/bob/status/3', date: day(2), text: 'Bob says hi', repost: true }] });
  const stored = (await draft.ctx.storage.get('items'))[0];
  const text = await (await env.FILES.get(stored.textKey)).text();
  assert.match(text, /builds search engines for a living/);
  assert.doesNotMatch(text, /public post|Bob says hi/);
  assert.match(text, /## 最近的作品（近 6 个月）\n- \d{4}-\d{2}-\d{2} · Logged-in post, the newest one · https:\/\/x\.com\/ann\/status\/2/);
  assert.equal((text.match(/## 最近的作品/g) || []).length, 1);
});

/* ---------- 2. own words beside links ---------- */
test('stripping links leaves no label fragments', () => {
  assert.equal(cleanSaid('Example Vector Lab 的工程师，网名 ExampleTrailWriter，做开源数据基础设施。博客 ，GitHub ，LinkedIn'), 'Example Vector Lab 的工程师，网名 ExampleTrailWriter，做开源数据基础设施。');
  assert.equal(cleanSaid('AI engineer at AICET, NUS. Site: https://www.satviksinha.dev/ and my paper: https://arxiv.org/abs/1706.03762'), 'AI engineer at AICET, NUS.');
  assert.equal(cleanSaid('穹彻智能做模型。https://github.com/LyuJ1998 https://twitter.com/JunLv98'), '穹彻智能做模型。');
  assert.equal(cleanSaid('林示例，做 SketchNest https://sketchnest.example/ ，量子位写过我们 https://www.qbitai.com/2024/06/159195.html 。这次想认识做 AI 创作工具的人'), '林示例，做 SketchNest，量子位写过我们。这次想认识做 AI 创作工具的人');
  const s = splitSaid('博客 https://exampletrailwriter.io ，GitHub https://github.com/ExampleTrailWriter');
  assert.deepEqual(s.links, ['https://exampletrailwriter.io', 'https://github.com/ExampleTrailWriter']);
  assert.equal(s.words, '');
  assert.equal(chatSaid('From the chat', 'x'), true);
  assert.equal(chatSaid('我的简历.docx', 'x'.repeat(5000)), false);
});

test('im/text keeps the words said beside links as their own text item', async () => {
  const env = makeEnv(() => ({}));
  const draft = await draftWith(env, { contact: 'web-tester02' });
  env.CLAIM_KEY = 'claim'; env.DRAFT.get = () => draft;
  await env.RL.put('imdraft:web-tester02', '0123456789abcdef');
  const res = await W.worker.fetch(new Request('https://join/join/api/im/text', { method: 'POST', headers: { 'x-claim-key': 'claim', 'content-type': 'application/json' },
    body: JSON.stringify({ contact: 'web-tester02', label: '聊天里说的', text: '穹彻智能做模型。https://github.com/LyuJ1998 https://twitter.com/JunLv98', links: ['https://github.com/LyuJ1998'] }) }), env);
  const body = await res.json();
  assert.equal(body.added.length, 2);
  assert.ok(body.text && body.text.iid);
  const items = (await draft.state()).items;
  assert.deepEqual(items.filter(x => x.kind === 'link').map(x => x.url), ['https://github.com/LyuJ1998', 'https://twitter.com/JunLv98']);
  const text = items.find(x => x.kind === 'text');
  assert.equal(await (await env.FILES.get(`drafts/0123456789abcdef/source/${text.iid}-v1.txt`)).text(), '穹彻智能做模型。');
  // a document's text is kept as it is
  const doc = await W.worker.fetch(new Request('https://join/join/api/im/text', { method: 'POST', headers: { 'x-claim-key': 'claim', 'content-type': 'application/json' },
    body: JSON.stringify({ contact: 'web-tester02', label: '我的飞书文档', text: '博客 https://a.example ，GitHub\n' + '正文'.repeat(900) }) }), env);
  assert.ok((await doc.json()).iid);
  assert.equal((await draft.state()).items.filter(x => x.kind === 'link').length, 2);
});

test('im/prepared brings a prepared bot in whole: every source read, the organizers\' mark, no reread, no duplicate link', async () => {
  // 11-04, the user: a speaker's prepared links all on the review page, already read, each one theirs to take out or correct
  const env = makeEnv(() => ({}));
  const draft = await draftWith(env, { contact: 'web-tester03' });
  env.CLAIM_KEY = 'claim'; env.DRAFT.get = () => draft;
  await env.RL.put('imdraft:web-tester03', '0123456789abcdef');
  const post = (path, body) => W.worker.fetch(new Request('https://join/join/api/' + path, { method: 'POST', headers: { 'x-claim-key': 'claim', 'content-type': 'application/json' }, body: JSON.stringify({ contact: 'web-tester03', ...body }) }), env).then(r => r.json());
  await post('im/text', { links: ['https://github.com/simspeaker'], text: '', label: 'x' });
  const items = [1, 2, 3, 4, 5, 6, 7].map(i => ({ label: 'page ' + i, url: 'https://example.org/p' + i, text: 'text of page ' + i }));
  const r = await post('im/prepared', { items: [...items, { label: 'GitHub', url: 'https://github.com/SimSpeaker/', text: 'repos' }, { label: 'Paper: Sim Agents', url: '', text: '## Abstract\nWe study sims.' }, { label: 'empty', url: 'https://example.org/e', text: '  ' }] });
  assert.equal(r.added.length, 8, 'seven pages and the paper; the GitHub link already there and the empty one are left out');
  const all = await draft.ctx.storage.get('items'), prep = all.filter(x => x.by === 'organizers');
  assert.equal(prep.length, 8);
  assert.ok(prep.every(x => x.status === 'done' && x.textKey), 'read at once, nothing for the reader');
  const paper = prep.find(x => x.kind === 'text');
  assert.equal(paper.title, 'Paper: Sim Agents');
  assert.equal(await (await env.FILES.get(paper.textKey)).text(), '## Abstract\nWe study sims.');
  assert.equal(all.filter(x => x.url && /github\.com\/simspeaker/i.test(x.url)).length, 1);
  // the organizers' links that need reading come all of them, not five
  const many = Array.from({ length: 9 }, (_, i) => 'https://example.net/q' + i);
  await post('im/text', { links: many, text: '', label: '活动方准备的', by: 'organizers' });
  assert.equal((await draft.state()).items.filter(x => x.kind === 'link' && /example\.net/.test(x.url)).length, 9);
});

test('prep/read reads a standby record\'s links in a draft of its own, with no contact; prep/texts gives back what was read', async () => {
  const env = makeEnv(() => ({}));
  const draft = new W.Draft({ storage: new MemoryStorage() }, env);
  env.CLAIM_KEY = 'claim'; env.DRAFT.get = () => draft;
  const post = (path, body) => W.worker.fetch(new Request('https://join/join/api/' + path, { method: 'POST', headers: { 'x-claim-key': 'claim', 'content-type': 'application/json' }, body: JSON.stringify(body) }), env);
  assert.equal((await post('prep/texts', { key: 'simprep2' })).status, 404, 'nothing read yet');
  const r = await (await post('prep/read', { key: 'simprep2', name: 'SIM Prep Two', links: ['https://github.com/simprep2', 'https://x.com/simprep2'] })).json();
  assert.equal(r.added.length, 2);
  const meta = await draft.ctx.storage.get('meta');
  assert.equal(meta.contact, '', 'nothing is ever sent from it');
  assert.equal(await env.RL.get('prepdraft:simprep2'), r.draft);
  const items = await draft.ctx.storage.get('items');
  assert.ok(items.every((x) => x.by === 'organizers' && x.kind === 'link'));
  // one read, one still being read
  items[0].status = 'done'; items[0].textKey = 'drafts/x/text/1.md'; items[0].title = 'GitHub · simprep2';
  await draft.ctx.storage.put('items', items); await env.FILES.put('drafts/x/text/1.md', 'repos sim-agents');
  const t = await (await post('prep/texts', { key: 'simprep2' })).json();
  assert.equal(t.pending, 1);
  assert.deepEqual(t.items[0], { url: 'https://github.com/simprep2', label: 'GitHub · simprep2', status: 'done', text: 'repos sim-agents' });
  // a link that ended missed is read again on the next prep/read
  const it2 = await draft.ctx.storage.get('items'); it2[1].status = 'skipped'; it2[1].note = '没看到你的名字'; await draft.ctx.storage.put('items', it2);
  const again = await (await post('prep/read', { key: 'simprep2', name: 'SIM Prep Two', links: [] })).json();
  assert.equal(again.again, 1);
  const it3 = (await draft.ctx.storage.get('items'))[1];
  assert.equal(it3.status, 'queued'); assert.equal(it3.version, 2);
  assert.equal((await post('prep/read', { key: 'bad key!' })).status, 400);
});

test('an organizer can vouch for a project, but not for a repost or the links found on that project', async () => {
  const url = 'https://project.example/projects/material';
  const body = 'A synthetic project description for this material reader test.';
  routes = new Map([[url, '<article>' + body + '</article>']]);
  let relation = 'unclear';
  const env = makeEnv(() => ({ pages: [{ n: 1, what: 'A project', relation }] }));
  const draft = await draftWith(env, { lang: 'en' });
  const item = { kind: 'link', iid: 'released', url, by: 'organizers' };
  const read = async (it) => W.readLink(env, url, await draft.identityCtx(it));
  const prepared = await read(item);
  assert.match(prepared.text, /prepared by the organizers as their project/);
  assert.ok(prepared.text.includes(body));
  const outer = await read({ ...item, depth: 1 });
  assert.ok(outer.skip);
  assert.equal(outer.text, undefined);
  relation = 'repost';
  const repost = await read(item);
  assert.ok(repost.skip);
  assert.equal(repost.text, undefined);
});

test('the logged-in reader opens a Zhihu article or answer the organizers prepared, and on LinkedIn only what the person wrote', async () => {
  const { preparedPage, profileOf, liWho, liVerdict, liByThem, liPostVanity, SITE_GAP, SITE_JITTER, SITE_HOURLY, SITE_DAILY } = await import('../sites.js');
  // 11-04, the user: a profile is read; a post or article only when theirs; a company page never
  const who = liWho(['https://www.linkedin.com/in/sim-person-1a2b/', 'https://github.com/simp'], ['Sim Person']);
  assert.deepEqual(who, { vanity: ['sim-person-1a2b'], names: [['sim', 'person']] });
  assert.equal(preparedPage('https://www.linkedin.com/company/cookiy/about/', who), null);
  assert.equal(liVerdict('https://www.linkedin.com/company/cookiy/', who), 'company');
  assert.equal(liVerdict('https://www.linkedin.com/in/someone/', who), null, 'a profile goes the usual way');
  assert.equal(liVerdict('https://example.org/company/x', who), null);
  // posts: under their vanity, or clearly their name
  assert.deepEqual(preparedPage('linkedin.com/posts/sim-person-1a2b_agents-activity-123-abcd', who), { site: 'linkedin', url: 'https://www.linkedin.com/posts/sim-person-1a2b_agents-activity-123-abcd/', page: true, li: 'read' });
  assert.equal(liVerdict('https://www.linkedin.com/posts/simperson_x-activity-1', who), 'read');
  assert.equal(liVerdict('https://www.linkedin.com/posts/person-sim_x-activity-1', who), 'read');
  // a vanity that matches nothing of theirs (someone else, a company, a name only in Chinese): read once, author checked
  assert.equal(liVerdict('https://cn.linkedin.com/posts/other-one_x-activity-1', who), 'check');
  assert.deepEqual(preparedPage('https://www.linkedin.com/posts/other-one_x-activity-1', who), { site: 'linkedin', url: 'https://www.linkedin.com/posts/other-one_x-activity-1/', page: true, li: 'check' });
  assert.equal(liVerdict('https://www.linkedin.com/posts/sim-person_x-activity-1', {}), 'check');
  // articles: LinkedIn appends the author to the slug
  assert.equal(liVerdict('https://www.linkedin.com/pulse/why-agents-fail-sim-person', who), 'read');
  assert.equal(liVerdict('https://www.linkedin.com/pulse/why-agents-fail-sim-person-1a2b', who), 'read');
  assert.equal(liVerdict('https://www.linkedin.com/pulse/why-agents-fail-sim-person-x9k2c', who), 'read');
  assert.equal(liVerdict('https://www.linkedin.com/pulse/why-agents-fail-other-one', who), 'notTheirs');
  // a feed update has no author in it: read, then checked on the page
  assert.deepEqual(preparedPage('https://www.linkedin.com/feed/update/urn:li:activity:7000000000000000001/', who), { site: 'linkedin', url: 'https://www.linkedin.com/feed/update/urn:li:activity:7000000000000000001/', page: true, li: 'check' });
  // the author as LinkedIn titles the page
  assert.equal(liByThem('Sim Person on LinkedIn: agents in production', '', ['Sim Person']), true);
  assert.equal(liByThem('Other One on LinkedIn: Sim Person and I on agents', '', ['Sim Person']), false, 'named in the post is not the author');
  assert.equal(liByThem('张三的动态 | 领英', '', ['张三', '']), true);
  assert.equal(liByThem('张三 on LinkedIn: 智能体落地', '', ['张三']), true);
  assert.equal(liByThem('李四 on LinkedIn: 和张三聊智能体', '', ['张三']), false);
  assert.equal(liByThem('Agents in production | LinkedIn', 'Sim Person on LinkedIn: x', ['Sim Person']), true, 'the first line when the title is not of that form');
  assert.equal(liByThem('Agents in production', 'no author here', ['Sim Person']), false);
  assert.deepEqual(preparedPage('https://zhuanlan.zhihu.com/p/123456789?utm=x'), { site: 'zhihu', url: 'https://zhuanlan.zhihu.com/p/123456789', page: true });
  assert.deepEqual(preparedPage('https://www.zhihu.com/question/12345/answer/67890'), { site: 'zhihu', url: 'https://www.zhihu.com/question/12345/answer/67890', page: true });
  assert.equal(preparedPage('https://www.linkedin.com/in/someone/'), null, 'a profile goes the usual way');
  assert.equal(preparedPage('https://example.org/company/x'), null);
  assert.equal(profileOf('https://zhuanlan.zhihu.com/p/123456789'), null, 'not a profile: only the organizers\' items open it');
  assert.equal(profileOf('https://www.linkedin.com/company/cookiy/'), null);
  // LinkedIn's pace, per line: 75 s + up to 15 s, 30 an hour, 150 a day
  assert.deepEqual([SITE_GAP.linkedin, SITE_JITTER.linkedin, SITE_HOURLY.linkedin, SITE_DAILY.linkedin], [75000, 15000, 30, 150]);
  const src = await readFile(new URL('../worker.js', import.meta.url), 'utf8');
  assert.ok(src.includes('const ls = loginSite(url) || (who ? preparedPage(url, who) : null);'));
  assert.ok(src.includes('if (liNo) return { skip: liNo };'), 'a company page or someone else\'s post is skipped before anything opens it');
  assert.ok(src.includes('...ls.li ? { li: ls.li } : {}'));
  assert.match(src, /\.\.\.ls\.page \? \{ page: true \} : \{\}/);
  const rp = await readFile(new URL('../read-page.js', import.meta.url), 'utf8');
  assert.match(rp, /let first = job\.page \? await page\.evaluate\(GENERIC, \{\}\)/);
  // the wall check still comes first: a login wall or verification stops the read as before
  assert.ok(rp.indexOf('if (await walled(page, job.site)) return { challenge: true };') < rp.indexOf('let first = job.page'));
});

/* ---------- 3. stale material ---------- */
test('material whose newest date is over a year old says so', () => {
  const now = Date.UTC(2026, 10, 1);
  assert.equal(staleNote(['2022-06-01T00:00:00Z', '2023-03-02T00:00:00Z'], { now }), '（这些内容最新是 2023 年的，可能已经过时）');
  assert.equal(staleNote(['2026-09-01'], { now }), '');
  assert.equal(staleNote([], { now }), '');
  assert.match(staleNote(['2021-01-01'], { now, zh: false }), /from 2021/);
  const posts = '## 帖子 Posts\n- Jun Lv @JunLv98 · Mar 5, 2023 Our paper on hand reconstruction\n- Jun Lv @JunLv98 · Nov 2, 2022 New repo';
  assert.match(staleNote(xPostDates(posts, now), { now }), /2023 年/);
  assert.equal(staleNote(xPostDates('- Jun Lv @JunLv98 · Oct 12 shipped it', now), { now }), '');
  assert.equal(staleNote(xPostDates('- Jun Lv @JunLv98 · 3h shipped it', now), { now }), '');
});

/* ---------- 4 and 5. identity and roles ---------- */
test('a page that never names the person is not said to be theirs, and an unnamed role is not guessed', () => {
  const marks = identityMarks({ name: 'Morgan Example', said: ['林示例，做 SketchNest'], urls: ['https://sketchnest.example/'], except: 'https://sketchnest.example/' });
  assert.deepEqual(marks, ['Morgan Example']);
  const pages = [{ path: '/', text: 'SketchNest. Learn deeper. Create bolder. Your AI studio for turning inspiration into your own work.' }];
  const u = checkReading({ who: 'Morgan Example 是 SketchNest 的创始人。', pages: [{ n: 1, what: 'SketchNest 的产品官网', role: '创始人或产品负责人', relation: 'self', evidence: 'Your AI studio for turning inspiration' }] }, pages, { marks, name: 'Morgan Example' });
  assert.equal(u.pages[0].relation, 'unclear');
  assert.equal(u.pages[0].unverified, true);
  assert.equal(u.pages[0].role, '看不出');
  assert.doesNotMatch(u.who, /Morgan Example/);
  // a named role with the person in the quote stays
  const ok = checkReading({ who: 'TA 是 SketchNest 的创始人', pages: [{ n: 1, what: '报道', role: '创始人', relation: 'about', evidence: 'SketchNest 创始人林示例（王保平）' }] }, [{ text: '量子位报道：SketchNest 创始人林示例（王保平）此前在阿里做语雀。' }], { marks: ['林示例'], name: '' });
  assert.equal(ok.pages[0].relation, 'about');
  assert.equal(ok.pages[0].role, '创始人');
  // a quote that is not on the page does not support anything
  const made = checkReading({ pages: [{ n: 1, what: '博客', role: '作者', relation: 'self', evidence: '作者 ExampleTrailWriter 写于上海' }] }, [{ text: 'ExampleTrailWriter 的博客：Rust 和数据。' }], { marks: ['ExampleTrailWriter'] });
  assert.equal(made.pages[0].evidence, '');
  assert.equal(made.pages[0].role, '看不出');
  assert.equal(made.pages[0].relation, 'self');
});

test('handles from their other links and names they gave count as theirs', () => {
  const marks = identityMarks({ name: 'Morgan Example', said: ['Example Vector Lab 的工程师，网名 ExampleTrailWriter', "Hi, I'm Avery Example"], urls: ['https://exampletrailwriter.io', 'https://github.com/ExampleTrailWriter', 'https://www.linkedin.com/in/exampletrailwriter/', 'https://sampleextraauthor.github.io'], except: 'https://exampletrailwriter.io' });
  assert.ok(marks.includes('ExampleTrailWriter') && marks.includes('Avery Example') && marks.includes('sampleextraauthor'));
  assert.ok(hasMark('Posted by AveryExample', ['Avery Example']));
  assert.equal(hasMark('SketchNest product page', ['Morgan Example']), false);
});

test('a generic page without their name is skipped with a clear note', async () => {
  routes = new Map([['https://sketchnest.example/pricing', '<html><head><title>SketchNest</title></head><body><main><p>' + 'Your AI studio for turning inspiration into your own work. '.repeat(10) + '</p></main></body></html>']]);
  const env = makeEnv(() => ({ who: 'Morgan Example 是 SketchNest 的创始人', pages: [{ n: 1, what: 'SketchNest 的定价页', role: '创始人', relation: 'self', evidence: 'Your AI studio' }] }));
  const r = await W.readLink(env, 'https://sketchnest.example/pricing', { name: 'Morgan Example', lang: 'zh', marks: ['Morgan Example'] });
  assert.match(r.skip, /没看到你的名字或账号/);
  // a question that asks them how it relates, not a verdict (11-02)
  assert.match(r.skip, /还没理解它和你的关系[\s\S]*讲讲它和你有什么关联/);
  assert.doesNotMatch(r.skip, /没用/);
});

/* GitHub Pages: account association, discovery, upgrades and rendered bodies. */
const GH_PROFILE = 'https://github.com/ExampleFieldNotebook?tab=repositories';
const GH_HOME = 'https://examplefieldnotebook.github.io/';
const RESUME = '<html><head><title>林示例</title><meta name="author" content="林示例"></head><body><main><h1>林示例</h1><p>' + '前端工程师，开发 AI 应用和复杂业务平台。'.repeat(15) + '</p></main></body></html>';
const SHELL = '<html><head><title>林示例</title><script type="module" src="/app.js"></script></head><body><div id="root"></div></body></html>';
function githubRoutes(type = 'User', home = RESUME) {
  routes = new Map([
    ['https://api.github.com/users/ExampleFieldNotebook', { login: 'ExampleFieldNotebook', type, name: '林示例' }],
    ['https://api.github.com/users/ExampleFieldNotebook/repos?per_page=100&sort=pushed', []],
    ['https://api.github.com/users/ExampleFieldNotebook/events/public?per_page=100', []],
    [GH_HOME, home],
  ]);
}
function resumeEnv(onPrompt = () => {}) {
  return makeEnv(prompt => { onPrompt(prompt); return { who: '林示例是前端工程师', pages: [{ n: 1, what: '个人简历', relation: 'self', role: '工程师', evidence: '前端工程师' }] }; });
}
test('a personal GitHub profile discovers its same-account Pages and accepts its Chinese byline', async () => {
  githubRoutes(); let prompt = '';
  const draft = await draftWith(resumeEnv(p => { prompt = p; }), { name: 'examplefieldnotebook' });
  await draft.addLinks([GH_PROFILE]); await draft.alarm();
  let state = await draft.state();
  const page = state.items.find(x => x.url === GH_HOME);
  assert.equal(page.status, 'queued'); assert.equal(page.githubDerived, true);
  assert.equal(page.githubVia, state.items[0].iid);
  await draft.alarm(); state = await draft.state();
  assert.equal(state.items.find(x => x.url === GH_HOME).status, 'done', state.items.find(x => x.url === GH_HOME).note);
  assert.match(prompt, /GitHub 个人账号 examplefieldnotebook 的同名 GitHub Pages/);
  assert.doesNotMatch(prompt, /不能断定这是 TA 的，写 unclear|注意：这些页面上都没有出现/);
  const text = await draft.env.FILES.get(state.items.find(x => x.url === GH_HOME).textKey || `drafts/0123456789abcdef/text/${page.iid}-v1.md`);
  assert.match(await text.text(), /开发 AI 应用和复杂业务平台/);
});
test('a previously skipped, explicitly supplied Pages is associated and re-read once GitHub arrives', async () => {
  githubRoutes(); const draft = await draftWith(resumeEnv(), { name: 'examplefieldnotebook' });
  await draft.addLinks([GH_HOME]); await draft.alarm();
  const before = (await draft.state()).items[0]; assert.equal(before.status, 'skipped');
  await draft.addLinks([GH_PROFILE]); await draft.alarm();
  let page = (await draft.state()).items.find(x => x.url === GH_HOME);
  assert.equal(page.iid, before.iid); assert.equal(page.version, 2); assert.equal(page.status, 'queued');
  await draft.alarm(); page = (await draft.state()).items.find(x => x.url === GH_HOME);
  assert.equal(page.status, 'done', page.note); assert.equal((await draft.state()).items.length, 2);
});
test('resubmitting an older GitHub profile upgrades its metadata and reopens the existing skipped Pages', async () => {
  githubRoutes(); const draft = await draftWith(resumeEnv(), { name: 'examplefieldnotebook' });
  await draft.addLinks([GH_PROFILE, GH_HOME]);
  const items = await draft.ctx.storage.get('items');
  items[0].status = 'done'; items[1].status = 'skipped'; items[1].note = '看不出和你的关系';
  await draft.ctx.storage.put('items', items);
  await draft.addLinks([GH_PROFILE]);
  assert.equal((await draft.state()).items[0].status, 'queued');
  await draft.alarm(); await draft.alarm();
  const state = await draft.state(); assert.equal(state.items.length, 2); assert.equal(state.items[1].status, 'done', state.items[1].note);
  await draft.addLinks([GH_PROFILE]); assert.equal((await draft.state()).items[0].status, 'done');
});
test('missing automatically discovered Pages does not fail the draft, and organizations are not personal profiles', async () => {
  githubRoutes(); routes.delete(GH_HOME);
  const draft = await draftWith(resumeEnv()); await draft.addLinks([GH_PROFILE]);
  await draft.alarm(); await draft.alarm();
  const state = await draft.state(); assert.equal(state.items[0].status, 'done'); assert.equal(state.items[1].status, 'skipped');
  assert.equal(state.activity.failed, 0); assert.equal(state.allowedActions.confirm, true);
  githubRoutes('Organization');
  const org = await draftWith(resumeEnv()); await org.addLinks([GH_PROFILE]); await org.alarm();
  assert.equal((await org.state()).items.length, 1);
  await org.addLinks([GH_PROFILE]); assert.equal((await org.state()).items[0].status, 'done');
});
test('Pages associations reject another account, stale parent reads and removed derived material', async () => {
  githubRoutes(); const draft = await draftWith(resumeEnv()); await draft.addLinks([GH_PROFILE, 'https://someone.github.io/']);
  let items = await draft.ctx.storage.get('items'); items[0].status = 'reading'; await draft.ctx.storage.put('items', items);
  assert.equal((await draft.addGitHubPages({ ...items[0], version: 2 }, 'examplefieldnotebook')).stale, true);
  await draft.addGitHubPages(items[0], 'examplefieldnotebook');
  items = await draft.ctx.storage.get('items');
  assert.equal(items[1].githubVia, undefined);
  const derived = items.find(x => x.url === GH_HOME); derived.removed = true; derived.status = 'cancelled';
  await draft.ctx.storage.put('items', items); await draft.addGitHubPages(items[0], 'examplefieldnotebook');
  assert.equal((await draft.ctx.storage.get('items')).filter(x => x.url === GH_HOME).length, 1);
  items[0].removed = true; await draft.ctx.storage.put('items', items);
  assert.equal((await draft.identityCtx(derived)).githubAccount, undefined);
});
test('a script-rendered resume is converted from rendered HTML, and browser failure never saves just the title', async () => {
  githubRoutes('User', SHELL); renderedPages = new Map([[GH_HOME, RESUME]]);
  const env = resumeEnv(); env.BROWSER = {};
  const result = await W.readSite(env, new URL(GH_HOME), { name: '林示例', marks: ['林示例'] });
  assert.match(result.text, /开发 AI 应用和复杂业务平台/); assert.match(result.note, /执行 JavaScript/);
  renderedPages.set(GH_HOME, new Error('browser timed out'));
  await assert.rejects(W.readSite(env, new URL(GH_HOME), { name: '林示例', marks: ['林示例'] }), /浏览器未能完成读取/);
  routes.set(GH_HOME, SHELL.replace('<div id="root"></div>', '<div id="root">正在加载...</div>'));
  delete env.BROWSER;
  await assert.rejects(W.readSite(env, new URL(GH_HOME), { name: 'examplefieldnotebook', githubAccount: 'examplefieldnotebook' }), /浏览器未能完成读取/);
  renderedPages.clear();
});
test('a retried GitHub parent updates the derived Pages parent version and respects link limits and freezing', async () => {
  githubRoutes(); const draft = await draftWith(resumeEnv()); await draft.addLinks([GH_PROFILE]);
  await draft.alarm();
  let items = await draft.ctx.storage.get('items'); items[0].version = 2; items[0].status = 'reading';
  await draft.ctx.storage.put('items', items); await draft.addGitHubPages(items[0], 'examplefieldnotebook');
  items = await draft.ctx.storage.get('items'); assert.equal(items[1].parentVersion, 2); assert.equal(items[1].githubVersion, 2);
  const meta = await draft.ctx.storage.get('meta'); meta.confirm = { until: new Date(Date.now() + 60000).toISOString() };
  await draft.ctx.storage.put('meta', meta);
  assert.equal((await draft.addGitHubPages(items[0], 'examplefieldnotebook')).error, 'confirmation_pending');
  const full = await draftWith(resumeEnv()); await full.addLinks([GH_PROFILE, ...Array.from({ length: 39 }, (_, i) => `https://site${i}.example/`)]);
  const parents = await full.ctx.storage.get('items'); parents[0].status = 'reading'; await full.ctx.storage.put('items', parents);
  assert.equal((await full.addGitHubPages(parents[0], 'examplefieldnotebook')).added, false);
  assert.equal((await full.state()).items.length, 40);
  const available = await full.ctx.storage.get('items'); available[0].status = 'done';
  for (const item of available.slice(1)) { item.status = 'cancelled'; item.removed = true; }
  await full.ctx.storage.put('items', available);
  await full.addLinks([GH_HOME]);
  const explicit = (await full.state()).items.find(x => x.url === GH_HOME);
  assert.equal(explicit.githubVia, available[0].iid);
});
test('a GitHub Pages redirect does not transfer account association to a different host', async () => {
  githubRoutes();
  routes.set(GH_HOME, () => new Response(null, { status: 302, headers: { location: 'https://someone.example/' } }));
  routes.set('https://someone.example/', RESUME);
  const result = await W.readSite(resumeEnv(), new URL(GH_HOME), { name: 'examplefieldnotebook', marks: ['examplefieldnotebook'], githubAccount: 'examplefieldnotebook' });
  assert.match(result.skip, /没理解它和你的关系/);
});

/* ---------- arXiv (11-02): the record, then the text; someone else's paper is asked about ---------- */
const ATOM = (authors) => `<feed><entry><title>Agents that Read</title><published>2025-03-04T00:00:00Z</published><summary>We study agents that read papers.</summary>${authors.map((a) => `<author><name>${a}</name></author>`).join('')}</entry></feed>`;
test('an arXiv paper: title, authors and abstract even when the full text cannot be had', async () => {
  routes = new Map([['https://export.arxiv.org/api/query?id_list=2503.01234', ATOM(['Jun Lv', 'Ada Chen'])]]);
  const r = await W.readLink(makeEnv(() => ({})), 'https://arxiv.org/abs/2503.01234v2', { name: 'Jun Lv', lang: 'zh', marks: ['Jun Lv'] });
  assert.match(r.text, /Agents that Read[\s\S]*作者：Jun Lv, Ada Chen[\s\S]*发表：2025-03-04[\s\S]*摘要：We study agents/);
  assert.match(r.note, /标题、作者和摘要/);
});
test('an arXiv paper with its HTML version is read in full', async () => {
  routes = new Map([['https://export.arxiv.org/api/query?id_list=2503.01234', ATOM(['Jun Lv'])], ['https://arxiv.org/html/2503.01234', '<html><body><main><p>Section 1. We build a reader for agents.</p></main></body></html>']]);
  const r = await W.readLink(makeEnv(() => ({})), 'https://arxiv.org/pdf/2503.01234.pdf', { name: 'Jun Lv', lang: 'zh', marks: ['Jun Lv'] });
  assert.match(r.text, /## 全文[\s\S]*We build a reader for agents/);
  assert.equal(r.note, undefined);
});
const BIG_PDF = () => new Response('%PDF-', { status: 200, headers: { 'content-type': 'application/pdf', 'content-length': String(30 * 1024 * 1024) } });
const deskWith = (answer) => { const calls = []; return { calls, getByName: () => ({ wake: async () => calls.push('wake'), fetch: async (request) => { calls.push((await request.json()).url); return new Response(JSON.stringify(answer)); } }) }; };
test('an arXiv PDF over 8 MB is turned into text on the cloud desktop', async () => {
  routes = new Map([['https://export.arxiv.org/api/query?id_list=2308.04079', ATOM(['Jun Lv'])], ['https://arxiv.org/pdf/2308.04079', BIG_PDF]]);
  const DESK = deskWith({ text: 'Gaussian splatting, section 1', pages: 14, bytes: 30 * 1024 * 1024 });
  const r = await W.readLink({ ...makeEnv(() => ({})), DESK }, 'https://arxiv.org/abs/2308.04079', { name: 'Jun Lv', lang: 'zh', marks: ['Jun Lv'] });
  assert.match(r.text, /## 全文[\s\S]*Gaussian splatting/);
  assert.match(r.note, /30 MB，读了文字（14 页）/);
  assert.deepEqual(DESK.calls, ['wake', 'https://arxiv.org/pdf/2308.04079']);
  // without the desk the abstract stays
  const bare = await W.readLink(makeEnv(() => ({})), 'https://arxiv.org/abs/2308.04079', { name: 'Jun Lv', lang: 'zh', marks: ['Jun Lv'] });
  assert.match(bare.text, /摘要：We study agents/);
  assert.match(bare.note, /PDF 太大/);
});
test('any PDF link over 8 MB goes to the cloud desktop', async () => {
  routes = new Map([['https://lab.example/cv.pdf', BIG_PDF]]);
  const DESK = deskWith({ text: 'Jun Lv, curriculum vitae. Robotics data.', pages: 3, bytes: 30 * 1024 * 1024 });
  const env = { ...makeEnv(() => ({ who: '', pages: [{ n: 1, what: '简历', role: '本人', relation: 'self', evidence: 'Jun Lv, curriculum vitae' }] })), DESK };
  const r = await W.readLink(env, 'https://lab.example/cv.pdf', { name: 'Jun Lv', lang: 'zh', marks: ['Jun Lv'] });
  assert.match(r.text, /curriculum vitae/);
  assert.deepEqual(DESK.calls, ['wake', 'https://lab.example/cv.pdf']);
});
test('someone else\'s paper is asked about, and taken once they say how it is theirs', async () => {
  routes = new Map([['https://export.arxiv.org/api/query?id_list=1706.03762', ATOM(['Ashish Vaswani', 'Noam Shazeer'])]]);
  const r = await W.readLink(makeEnv(() => ({})), 'https://arxiv.org/abs/1706.03762', { name: 'Avery Example', lang: 'zh', marks: ['Avery Example'] });
  assert.match(r.skip, /作者里没看到你的名字[\s\S]*讲讲它和你有什么关联/);
  const again = await W.readLink(makeEnv(() => ({})), 'https://arxiv.org/abs/1706.03762', { name: 'Avery Example', lang: 'zh', marks: ['Avery Example'], said: '我复现过这篇，写了中文笔记' });
  assert.match(again.text, /Agents that Read/);
});

test('the relation prompt separates reposts, and a repost is not kept', async () => {
  let prompt = '';
  routes = new Map([['https://blog.example/share/1', '<html><body><article><p>' + '转载自别处的一篇长文，作者是另一位研究者，讲 agent 评测。'.repeat(12) + '</p></article></body></html>']]);
  const env = makeEnv((p) => { prompt = p; return { who: '', pages: [{ n: 1, what: '转载的文章', role: '看不出', relation: 'repost', evidence: '' }] }; });
  const r = await W.readLink(env, 'https://blog.example/share/1', { name: '', lang: 'zh', marks: [] });
  assert.match(prompt, /repost（TA 转发、转载/);
  assert.match(r.skip, /转发或转载别人的内容/);
});

/* ---------- reposts in post lists ---------- */
test('reposts are dropped from post lists and quotes are marked', () => {
  const t = ['bio', '## 帖子 Posts', '- Jun Lv reposted Someone @someone · Mar 1 their launch', '- RT @other: big news', '- Jun Lv @JunLv98 · Mar 2 our own work', '- Jun Lv @JunLv98 · Mar 3 nice! Quote Other @other · Mar 1 their thing', '- 今天发布了新模型//@别人:转发的内容', '- 转发微博'].join('\n');
  const r = dropReposts(t);
  assert.equal(r.dropped, 3);
  assert.equal(r.quoted, 1);
  assert.doesNotMatch(r.text, /their launch|big news|转发的内容/);
  assert.match(r.text, /our own work/);
  assert.match(r.text, /今天发布了新模型/);
  assert.match(r.text, /引用了别人的帖子/);
  assert.match(r.text, /另有 3 条是转发别人的/);
});

/* ---------- 6. which pages of a site, and GitHub ---------- */
test('site pages skip list pages and feed posts, and prefer newer posts', () => {
  assert.ok(['/archives/', '/categories/', '/tags/rust/', '/blogroll/', '/links/', '/page/2/', '/2023/', '/category/life/'].every(p => LIST_PATH.test(p)));
  assert.ok(!['/about', '/sketches/', '/links/2025/07/rbir/', '/2025/04-hello-lancedb/'].some(p => LIST_PATH.test(p)));
  assert.equal(pathYear('/reports/2023-35/'), 2023);
  const home = new URL('https://exampletrailwriter.io/');
  const html = '<nav><a href="/">Home</a><a href="/about">About</a><a href="/archives/">Archives</a><a href="/categories/">Cat</a><a href="/tags/">Tags</a><a href="/sketches/">Sketches</a><a href="/blogroll/">Blogroll</a></nav>'
    + '<a href="/reports/2023-35/">r</a><a href="/2023/02-how-opendal-read-data/">o</a><a href="/2025/04-thank-you-databend-hello-lancedb/">h</a><a href="/2026/01-gpui-ghostty/">g</a><a href="/page/2/">more</a>';
  const got = [...W.siteLinks(html, home, null, { feed: new Set(['/2026/01-gpui-ghostty']), minYear: 2025 })].map(u => u.pathname);
  assert.deepEqual(got, ['/about', '/sketches/', '/2025/04-thank-you-databend-hello-lancedb/']);
});

test('GitHub reads pinned and recently active org repos, ranks own repos by recent work, and dates old material', async () => {
  const now = Date.now(), old = '2022-05-01T00:00:00Z', fresh = new Date(now - 30 * 86400e3).toISOString();
  routes = new Map([
    ['https://api.github.com/users/ExampleTrailWriter', { login: 'ExampleTrailWriter', name: 'ExampleTrailWriter', bio: 'Data', public_repos: 3, followers: 9 }],
    ['https://api.github.com/users/ExampleTrailWriter/repos?per_page=100&sort=pushed', [
      { name: 'old-star', full_name: 'ExampleTrailWriter/old-star', description: 'popular long ago', stargazers_count: 5000, pushed_at: old },
      { name: 'backon', full_name: 'ExampleTrailWriter/backon', description: 'retry', stargazers_count: 900, pushed_at: fresh }]],
    ['https://api.github.com/users/ExampleTrailWriter/events/public?per_page=100', [
      { type: 'PushEvent', repo: { name: 'lance-format/lance' }, created_at: fresh }, { type: 'PullRequestEvent', repo: { name: 'lance-format/lance' }, created_at: fresh },
      { type: 'PushEvent', repo: { name: 'apache/opendal' }, created_at: fresh }]],
    ['https://api.github.com/repos/lance-format/lance', { description: 'Modern columnar data format for ML', stargazers_count: 5000, language: 'Rust', pushed_at: fresh }],
    ['https://github.com/ExampleTrailWriter', '<li class="pinned-item-list-item js-pinned-item-list-item"><a href="/apache/opendal"><span class="repo">opendal</span></a><p class="pinned-item-desc color-fg-muted">One layer, all storage.</p><span itemprop="programmingLanguage">Rust</span><a href="/apache/opendal/stargazers" class="pinned-item-meta">4,000</a></li>'],
  ]);
  const r = await W.readGitHub({}, ['ExampleTrailWriter'], { lang: 'zh' });
  assert.match(r.text, /Pinned on the profile:\n- apache\/opendal: One layer, all storage\./);
  assert.match(r.text, /Recently active in[^\n]*\n- lance-format\/lance: Modern columnar data format for ML/);
  assert.ok(r.text.indexOf('- backon') < r.text.indexOf('- old-star'));
  assert.doesNotMatch(r.text, /可能已经过时/);
  routes.set('https://api.github.com/users/ExampleTrailWriter/events/public?per_page=100', []);
  routes.set('https://api.github.com/users/ExampleTrailWriter/repos?per_page=100&sort=pushed', [{ name: 'hand', full_name: 'ExampleTrailWriter/hand', stargazers_count: 3, pushed_at: old }]);
  routes.delete('https://github.com/ExampleTrailWriter');
  assert.match((await W.readGitHub({}, ['ExampleTrailWriter'], { lang: 'zh' })).text, /^（这些内容最新是 2022 年的，可能已经过时）/);
});

test('GitHub lists recent releases, new repos and pushed repos as works with links and dates', async () => {
  const d = (n) => new Date(Date.now() - n * 86400e3).toISOString();
  routes = new Map([
    ['https://api.github.com/users/ann', { login: 'ann', name: 'Ann', public_repos: 2, followers: 1 }],
    ['https://api.github.com/users/ann/repos?per_page=100&sort=pushed', [
      { name: 'tool', full_name: 'ann/tool', html_url: 'https://github.com/ann/tool', description: 'a tool', stargazers_count: 3, pushed_at: d(4) },
      { name: 'fork', full_name: 'ann/fork', fork: true, pushed_at: d(1) },
      { name: 'ancient', full_name: 'ann/ancient', stargazers_count: 1, pushed_at: d(900) }]],
    ['https://api.github.com/users/ann/events/public?per_page=100', [
      { type: 'ReleaseEvent', repo: { name: 'ann/tool' }, created_at: d(4), payload: { release: { name: 'v1.0', html_url: 'https://github.com/ann/tool/releases/tag/v1.0', published_at: d(4), body: 'First stable release with the new parser.' } } },
      { type: 'CreateEvent', repo: { name: 'ann/new' }, created_at: d(10), payload: { ref_type: 'repository', description: 'fresh idea' } }]],
  ]);
  const r = await W.readGitHub({}, ['ann'], { lang: 'zh' });
  assert.match(r.text, /## 最近的作品（近 6 个月）\n- \d{4}-\d{2}-\d{2} · ann\/tool v1\.0 发布 · https:\/\/github\.com\/ann\/tool\/releases\/tag\/v1\.0\n- \d{4}-\d{2}-\d{2} · ann\/tool: a tool（更新） · https:\/\/github\.com\/ann\/tool\n- \d{4}-\d{2}-\d{2} · 新建 ann\/new: fresh idea · https:\/\/github\.com\/ann\/new\n（6 个月以前的 1 条没列）/);
  assert.match(r.text, /### ann\/tool v1\.0 发布 \(\d{4}-\d{2}-\d{2}\) https:\/\/github\.com\/ann\/tool\/releases\/tag\/v1\.0\n\nFirst stable release/);
  assert.doesNotMatch(r.text.split('## 最近的作品')[1], /ann\/fork/);
});

test('X without a login: the bio and the person\'s own posts with links and dates, reposts left out', async () => {
  const ts = (n) => Math.floor((Date.now() - n * 86400e3) / 1000);
  routes = new Map([
    ['https://api.fxtwitter.com/ann', { user: { screen_name: 'Ann', name: 'Ann Lee', description: 'builds search', followers: 10 } }],
    ['https://api.fxtwitter.com/2/profile/Ann/statuses', { results: [
      { type: 'status', url: 'https://x.com/ann/status/111', text: 'Shipped the new ranking model today.', created_timestamp: ts(2), author: { screen_name: 'ann' }, reposted_by: null },
      { type: 'status', url: 'https://x.com/bob/status/222', text: 'Bob wrote this', created_timestamp: ts(3), author: { screen_name: 'bob' }, reposted_by: { screen_name: 'ann' } },
      { type: 'status', url: 'https://x.com/ann/status/333', text: 'Old thought', created_timestamp: ts(300), author: { screen_name: 'ann' }, reposted_by: null }] }],
  ]);
  assert.deepEqual(W.xStatuses([{ type: 'status', url: 'u', text: 't', created_timestamp: 5, author: { screen_name: 'Bob' } }], 'bob').map(x => x.repost), [false]);
  const r = await W.readLink({}, 'https://x.com/ann');
  assert.match(r.text, /^X: @Ann \(Ann Lee\)\nbuilds search/);
  assert.match(r.text, /## 最近的作品（近 6 个月）\n- \d{4}-\d{2}-\d{2} · Shipped the new ranking model today\. · https:\/\/x\.com\/ann\/status\/111\n（6 个月以前的 1 条没列）\n（另有 1 条是转发别人的，没算进来）/);
  assert.doesNotMatch(r.text, /Bob wrote this/);
  assert.equal(r.note, '简介和最近 1 条帖子');
});

/* ---------- 7 and 8. JSON-LD and the body of a page ---------- */
const LD = `<script type="application/ld+json">{"@context":"https://schema.org","@type":"Person","name":"Avery Example","jobTitle":"Software Engineer","worksFor":{"@type":"Organization","name":"AI Centre for Educational Technologies"},"email":"satvik@example.com","telephone":"+65 8274 6863","sameAs":["https://linkedin.com/in/satviksinha02","https://github.com/satviksinha","https://stackoverflow.com/users/satvik"]}</script>`;
test('JSON-LD gives who and their profiles, never their email or phone', () => {
  const ld = jsonLd(`<head>${LD}</head>`);
  assert.ok(ld.lines.includes('Name: Avery Example') && ld.lines.includes('Works for: AI Centre for Educational Technologies'));
  assert.ok(!ld.lines.join('\n').includes('satvik@example.com'));
  assert.deepEqual(sameAsLinks(ld.sameAs), ['https://linkedin.com/in/satviksinha02', 'https://github.com/satviksinha']);
  assert.equal(scrubContacts('mail satvik@example.com or +6582746863', ld.secrets), 'mail  or ');
});

test('a script-drawn site keeps JSON-LD facts, drops contact details and follows its profiles', async () => {
  routes = new Map([['https://www.satviksinha.dev/', `<html><head><title>Avery Example</title><meta name="contact" content="satvik@example.com"><meta name="description" content="Software engineer in Singapore">${LD}</head><body><div id="root"></div></body></html>`]]);
  const env = makeEnv(() => ({ who: 'Avery Example is a software engineer.', pages: [{ n: 1, what: 'personal site', role: 'Software Engineer', relation: 'self', evidence: 'Job title: Software Engineer' }] }));
  const r = await W.readSite(env, new URL('https://www.satviksinha.dev/'), { name: 'Satvik', lang: 'en', marks: ['Avery Example'] });
  assert.match(r.text, /Works for: AI Centre for Educational Technologies/);
  assert.doesNotMatch(r.text, /satvik@example\.com|8274|6863/);
  assert.deepEqual(r.outer, ['https://linkedin.com/in/satviksinha02', 'https://github.com/satviksinha']);
});

test('a table-layout WordPress post keeps its body and drops header, sidebar and comments', () => {
  const html = `<html><body><table><tr><td style="background-image:url(headerBg.png)"><div class="titles">某岛 Back Ground</div><div class="navigation"><a href="/">首页</a> <a href="/about">关于</a></div></td></tr>
<tr><td valign="top" style="width:100%;"><div class="post_the_title">AI Game Jam</div><div class="entry"><p>${'这周末参加了上海的 AI Game Jam，和 Tony 老师一起用 Kimi 做了一个关卡编辑器。'.repeat(6)}</p><div class="share">分享到微博</div></div><div class="comments-template">评论 12 条</div></td>
<td valign="top" style="width:350px;"><div class="sidebar"><ul><li><a href="/a">归档</a></li><li><a href="/b">友情链接</a></li></ul></div></td></tr></table></body></html>`;
  const m = mainHtml(html);
  assert.equal(m.found, true);
  const text = strip(m.html);
  assert.match(text, /AI Game Jam，和 Tony 老师/);
  assert.doesNotMatch(text, /某岛 Back Ground|首页|归档|友情链接|评论 12 条|分享到微博/);
  // a listing with many articles is left whole
  assert.equal(mainHtml('<body>' + '<article><p>' + 'post '.repeat(60) + '</p></article>'.repeat(1) + '<article>a</article><article>b</article></body>').found, false);
});

test('old feed posts are listed newest first with links, not read in full, and old writing is dated', async () => {
  const item = (t, d, l) => `<item><title>${t}</title><link>${l}</link><pubDate>${d}</pubDate><description>summary</description></item>`;
  routes = new Map([
    ['https://old.example/', '<html><head><title>Old blog</title><link rel="alternate" type="application/rss+xml" href="/index.xml"></head><body><p>Old Writer writes about databases and storage systems here.</p><a href="/archives/">Archives</a><a href="/tags/">Tags</a></body></html>'],
    ['https://old.example/index.xml', `<rss><channel>${item('First', 'Mon, 02 Jan 2023 00:00:00 +0000', 'https://old.example/2023/first/')}${item('Second', 'Tue, 05 Sep 2023 00:00:00 +0000', 'https://old.example/2023/second/')}</channel></rss>`],
    ['https://old.example/2023/second/', '<html><body><article><p>' + 'The full second post about storage engines. '.repeat(10) + '</p></article></body></html>'],
    ['https://old.example/archives/', '<html><body>' + 'archive list '.repeat(50) + '</body></html>'],
  ]);
  const env = makeEnv(() => ({ who: 'Old Writer 写数据库', pages: [{ n: 1, what: '博客首页', role: '作者', relation: 'self', evidence: 'Old Writer writes about databases' }], posts: { relation: 'self', role: '作者' } }));
  const r = await W.readSite(env, new URL('https://old.example/'), { name: 'Old Writer', lang: 'zh', marks: ['Old Writer'] });
  assert.match(r.text, /^（这些内容最新是 2023 年的，可能已经过时）/);
  assert.match(r.text, /## 较早的作品（近 6 个月没有新作品）\n- 2023-09-05 · Second · https:\/\/old\.example\/2023\/second\/\n- 2023-01-02 · First · https:\/\/old\.example\/2023\/first\//);
  assert.doesNotMatch(r.text, /The full second post about storage engines|## 近两个月的全文/);
  assert.doesNotMatch(r.text, /archive list/);
});

test('a feed date keeps its zone whatever its length: milliseconds with an offset, and RFC 822 with one', async () => {
  const item = (t, d, l) => `<item><title>${t}</title><link>${l}</link><pubDate>${d}</pubDate><description>summary</description></item>`;
  routes = new Map([
    ['https://old.example/', '<html><head><title>Old blog</title><link rel="alternate" type="application/rss+xml" href="/index.xml"></head><body><p>Old Writer writes about databases and storage systems here.</p></body></html>'],
    ['https://old.example/index.xml', `<rss><channel>${item('First', '2023-01-02T00:30:00.000-08:00', 'https://old.example/2023/first/')}${item('Second', 'Tue, 05 Sep 2023 23:30:00 +0800', 'https://old.example/2023/second/')}</channel></rss>`],
  ]);
  const env = makeEnv(() => ({ who: 'Old Writer 写数据库', pages: [{ n: 1, what: '博客首页', role: '作者', relation: 'self', evidence: 'Old Writer writes about databases' }], posts: { relation: 'self', role: '作者' } }));
  const r = await W.readSite(env, new URL('https://old.example/'), { name: 'Old Writer', lang: 'zh', marks: ['Old Writer'] });
  assert.match(r.text, /- 2023-09-05 · Second · https:\/\/old\.example\/2023\/second\/\n- 2023-01-02 · First · https:\/\/old\.example\/2023\/first\//);
});

test('feed posts of the last 60 days are read in full, links go back about 6 months', async () => {
  const day = (n) => new Date(Date.now() - n * 86400e3).toUTCString();
  const item = (t, d, l) => `<item><title>${t}</title><link>${l}</link><pubDate>${d}</pubDate><description>summary</description></item>`;
  routes = new Map([
    ['https://new.example/', '<html><head><title>New blog</title><link rel="alternate" type="application/rss+xml" href="/feed.xml"></head><body><p>New Writer writes about search engines and ranking here.</p></body></html>'],
    ['https://new.example/feed.xml', `<rss><channel>${item('Recent', day(10), 'https://new.example/recent/')}${item('Spring', day(120), 'https://new.example/spring/')}${item('Ancient', day(400), 'https://new.example/ancient/')}</channel></rss>`],
    ['https://new.example/recent/', '<html><body><article><p>' + 'The full recent post about ranking. '.repeat(10) + '</p></article></body></html>'],
    ['https://new.example/spring/', '<html><body><article><p>' + 'The spring post body. '.repeat(10) + '</p></article></body></html>'],
  ]);
  const env = makeEnv(() => ({ who: 'New Writer 写搜索', pages: [{ n: 1, what: '博客首页', role: '作者', relation: 'self', evidence: 'New Writer writes about search engines' }], posts: { relation: 'self', role: '作者' } }));
  const r = await W.readSite(env, new URL('https://new.example/'), { name: 'New Writer', lang: 'zh', marks: ['New Writer'] });
  assert.match(r.text, /## 最近的作品（近 6 个月）\n- \d{4}-\d{2}-\d{2} · Recent · https:\/\/new\.example\/recent\/\n- \d{4}-\d{2}-\d{2} · Spring · https:\/\/new\.example\/spring\/\n（6 个月以前的 1 条没列）/);
  assert.match(r.text, /## 近两个月的全文\n\n### Recent \(\d{4}-\d{2}-\d{2}\) https:\/\/new\.example\/recent\/\n\nThe full recent post about ranking/);
  assert.doesNotMatch(r.text, /The spring post body|Ancient/);
});

test('a Substack names its author only in its head; guest posts are left out, its archive reaches back 6 months', async () => {
  const day = (n) => new Date(Date.now() - n * 86400e3).toUTCString(), iso = (n) => new Date(Date.now() - n * 86400e3).toISOString();
  const item = (t, d, l, by) => `<item><title><![CDATA[${t}]]></title><link>${l}</link><dc:creator><![CDATA[${by}]]></dc:creator><pubDate>${d}</pubDate><description><![CDATA[summary]]></description></item>`;
  routes = new Map([
    ['https://sub.example/', '<html><head><title>Sub&#x27;s Newsletter | Substack</title><meta name="author" content="Sub Writer" /><link rel="alternate" type="application/rss+xml" href="/feed"/><script src="https://substackcdn.com/x.js"></script></head><body><p>' + 'Deeply researched product advice. '.repeat(12) + '</p></body></html>'],
    ['https://sub.example/feed', `<rss><channel>${item('Own &#8217;recent&#8217;', day(5), 'https://sub.example/p/own-recent', 'Sub Writer')}${item('Guest post', day(6), 'https://sub.example/p/guest', 'Someone Else')}</channel></rss>`],
    ['https://sub.example/p/own-recent', '<html><body><article><p>' + 'The own recent post. '.repeat(20) + '</p></article></body></html>'],
    ['https://sub.example/api/v1/archive?sort=new&offset=0&limit=25', [
      { title: 'Own recent', canonical_url: 'https://sub.example/p/own-recent', post_date: iso(5), publishedBylines: [{ name: 'Sub Writer' }] },
      { title: 'Paid, older', subtitle: 'What the paid post covers', canonical_url: 'https://sub.example/p/paid-older', post_date: iso(100), audience: 'only_paid', hidden: true, publishedBylines: [{ name: 'Sub Writer' }, { name: 'A Coauthor' }] },
      { title: 'Archived guest', canonical_url: 'https://sub.example/p/archived-guest', post_date: iso(90), publishedBylines: [{ name: 'Another Guest' }] },
      { title: 'Ancient', canonical_url: 'https://sub.example/p/ancient', post_date: iso(400), publishedBylines: [{ name: 'Sub Writer' }] },
    ]],
  ]);
  let prompt = '';
  const env = makeEnv((p) => { prompt = p; return { who: 'Sub Writer 写产品', pages: [{ n: 1, what: '通讯首页', role: '作者', relation: 'self', evidence: 'Author: Sub Writer' }], posts: { relation: 'self', role: '作者' } }; });
  const r = await W.readSite(env, new URL('https://sub.example/'), { name: 'Sub Writer', lang: 'zh', marks: ['Sub Writer'] });
  assert.match(prompt, /Author: Sub Writer/);
  assert.match(prompt, /作者：Sub Writer/);
  assert.match(r.title, /Sub's Newsletter/);
  assert.match(r.text, /## 最近的作品（近 6 个月）\n- \d{4}-\d{2}-\d{2} · Own ’recent’ · https:\/\/sub\.example\/p\/own-recent\n- \d{4}-\d{2}-\d{2} · Paid, older · https:\/\/sub\.example\/p\/paid-older\n（6 个月以前的 1 条没列）/);
  assert.match(r.text, /### Own ’recent’ \(\d{4}-\d{2}-\d{2}\) https:\/\/sub\.example\/p\/own-recent\n\nThe own recent post/);
  assert.doesNotMatch(r.text, /Guest post|Archived guest/);
});

/* ---------- following links, in batches ---------- */
test('links from a profile are followed 8 at a time, up to 24, the next batch after the last is read', async () => {
  const env = makeEnv(() => ({}));
  const draft = await draftWith(env);
  await draft.addLinks(['https://bonjour.bio/someone']);
  const urls = Array.from({ length: 30 }, (_, i) => `https://site${i}.example/`);
  let parentDone = false;
  draft.read = async (it) => { if (!it.depth && !parentDone) { parentDone = true; await draft.addOuter(urls, it.url, { parentIid: it.iid, parentVersion: it.version || 1 }); return { text: 'card' }; } return { text: 'page ' + it.url }; };
  const depth = async () => (await draft.state()).items.filter(x => x.depth).length;
  await draft.alarm();
  assert.equal(await depth(), 8);
  for (let i = 0; i < 8; i++) await draft.alarm();
  assert.equal(await depth(), 16);
  for (let i = 0; i < 20; i++) await draft.alarm();
  assert.equal(await depth(), 24);
  assert.deepEqual((await draft.state()).items.filter(x => x.depth).map(x => x.url), urls.slice(0, 24));
});

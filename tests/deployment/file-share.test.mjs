import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as F from '../../relink-relay/live/context/file-share.js';
import { generateAnswer } from '../../relink-relay/live/context/answer.js';
import { agent as harnessAgent } from './support/person-agent-harness.mjs';
import { live } from './support/live-modules.mjs';

// A file someone uploaded is handed whole to a person their agent gives it to (11-30, the user: "如果用户上传了pdf paper啥的，
// agent要能知道把文件发送给想看的人"; who: "取决于owner本身的设置啊。哪些上下文是直接给的，哪些要问他本人"): it follows its item's own
// setting, goes as a private link sealed for that one person, and the link checks the setting again when opened.
const ENV = { OPS_KEY: 'test-ops-key' };
const KEY = 'a1b2c3d4e5f60718:x9k2';
const ALL = { level: 'all' };

test('only Join uploads (file:<path>) are files that can be sent; Join finds one by its key, else by its path', () => {
  assert.equal(F.isFileSource({ url: 'file:papers/attn.pdf', source_key: KEY }), true);
  assert.equal(F.isFileSource({ url: 'https://arxiv.org/abs/1', source_key: KEY }), false);
  assert.equal(F.isFileSource({ url: 'file:x.pdf' }), true);
  assert.equal(F.fileRef({ url: 'file:x.pdf', source_key: KEY }), KEY);
  assert.equal(F.fileRef({ url: 'file:dir/x.pdf' }), 'path:dir/x.pdf');
  assert.deepEqual(F.joinFileBody('ana', KEY), { handle: 'ana', source_key: KEY });
  assert.deepEqual(F.joinFileBody('ana', 'path:dir/x.pdf'), { handle: 'ana', path: 'dir/x.pdf' });
  assert.equal(F.fileName({ url: 'file:papers/attn.pdf' }), 'attn.pdf');
});

test('a link opens for the token it was sealed as, never edited, never after 14 days, never without a key', async () => {
  const t = await F.fileSeal(ENV, { handle: 'ana', source_key: KEY, asker: 'bob' });
  assert.deepEqual(await F.fileOpen(ENV, t), { handle: 'ana', source_key: KEY, asker: 'bob' });
  const bad = t.slice(0, -3) + (t.slice(-3) === 'AAA' ? 'BBB' : 'AAA');
  assert.equal(await F.fileOpen(ENV, bad), null);
  assert.equal(await F.fileOpen({ OPS_KEY: 'other' }, t), null);
  assert.equal(await F.fileOpen(ENV, t, Date.now() + F.FILE_LINK_TTL + 1e3), null);
  assert.equal(await F.fileSeal({}, { handle: 'ana', source_key: KEY }), null);
  assert.match(await F.fileUrl(ENV, { handle: 'ana', source_key: KEY }), /^https:\/\/www\.neu\.rip\/f\/[\w-]{40,}$/);
  assert.match(await F.fileUrl({ ...ENV, RELAY_ENV: 'staging' }, { handle: 'ana', source_key: KEY }), /^https:\/\/www\.neu\.rip\/fs\/[\w-]{40,}$/);
});

test('what is offered leaves held items out; the prompt line names them by id', () => {
  const idx = [{ id: 'S1', url: 'file:a.pdf', source_key: KEY }, { id: 'S2', url: 'file:b.pdf', source_key: 'a1b2c3d4e5f60718:y1' }, { id: 'S3', url: 'https://x.org' }];
  const got = F.filesOffered(idx, new Set(['S2']));
  assert.deepEqual(got.map((x) => x.cid), ['S1']);
  assert.match(F.filesLine(got), /\[S1\] a\.pdf/);
  assert.match(F.filesLine(got), /\[\[FILE: S1\]\]/);
  assert.equal(F.filesLine([]), '');
});

test('[[FILE: S1]] in an answer becomes the name and its link, streamed and final alike; an id not offered is dropped', async () => {
  const paras = [];
  const r = await generateAnswer({
    profile: { handle: 'ana', name: 'Ana', sourceIndex: [] }, files: { put: async () => {} }, question: 'Can I read the paper?', history: [],
    onPara: async (t) => { paras.push(t); }, systemPrompt: () => 'sys', lookup: async () => null,
    complete: async (m, emit) => { const t = 'Sure, here it is.\n\n[[FILE: S1]]\n\nAnd [[FILE: S9]] too.'; if (emit) await emit(t, true); return t; },
    fileLink: async (cid) => cid === 'S1' ? { cid, name: 'attn.pdf', url: 'https://www.neu.rip/f/tok' } : null,
  });
  assert.match(r.answer, /\u{1F4CE} attn\.pdf\nhttps:\/\/www\.neu\.rip\/f\/tok/u);
  assert.doesNotMatch(r.answer, /\[\[FILE/);
  assert.deepEqual(r.files, [{ cid: 'S1', name: 'attn.pdf', url: 'https://www.neu.rip/f/tok' }]);
  assert.ok(paras.some((p) => p.includes('https://www.neu.rip/f/tok')), paras.join(' | '));
  assert.ok(!paras.join('\n').includes('[[FILE'));
});

test('opening a link reads the item setting again: "agent" opens, "ask" only for those the owner said yes to', async (t) => {
  const { a } = await harnessAgent(t, { deps: { llmJSON: async () => ({ items: [] }) } });
  await a.ingest({ name: 'Ana', handle: 'ana', event: 'Event', sources: [{ id: 'S1', label: 'attn.pdf', url: 'file:papers/attn.pdf', source_key: KEY, text: 'Attention paper.' }, { id: 'S2', label: 'home', url: 'https://example.org/home', text: 'Home.' }] });
  assert.equal((await a.fileAllowed(KEY, 'bob')).ok, false);
  assert.equal((await a.fileAllowed(KEY, 'bob', ALL)).ok, true);
  assert.equal((await a.fileAllowed(KEY, 'bob', ALL)).name, 'attn.pdf');
  assert.equal((await a.fileAllowed('ffffffffffffffff:zz', 'bob', ALL)).ok, false);
  await a.setShare({ 'file:papers/attn.pdf': 'ask' });
  assert.deepEqual(await a.fileAllowed(KEY, 'bob', ALL), { ok: false, held: true });
  assert.equal((await a.fileAllowed(KEY, 'ana')).ok, true);
  a.shareAsk('bob', 'Bob', 'Can I read the paper?', ['file:papers/attn.pdf']);
  await a.shareAnswer((await a.shareList()).requests[0].id, true);
  assert.equal((await a.fileAllowed(KEY, 'bob', ALL)).ok, true);
  assert.equal((await a.fileAllowed(KEY, 'eve', ALL)).ok, false);
  // a bot built before the key was sent: the file is found by its path
  await a.ingest({ name: 'Ana', handle: 'ana', event: 'Event', sources: [{ id: 'S1', label: 'old.pdf', url: 'file:old.pdf', text: 'Old paper.' }] });
  assert.equal((await a.fileAllowed('path:old.pdf', 'bob', ALL)).ok, true);
  assert.equal((await a.fileAllowed(KEY, 'bob', ALL)).ok, false);
});

test('a personal download checks the current signed-in reader, scope, direct grants and file confirmation', async t => {
  const { a, kv } = await harnessAgent(t, { env: { INTERCONTEXT_NETWORK: 'off' } });
  const url = 'file:paper.pdf', pendingKey = 'a1b2c3d4e5f60718:s2';
  await a.ingest({ name: 'Ana', handle: 'ana', sources: [
    { id: 'S1', label: 'Paper', url, source_key: KEY, text: 'Paper text.' },
    { id: 'S2', label: 'Pending', url: 'file:pending.pdf', source_key: pendingKey, text: 'Pending text.', check: 'Confirm' },
  ] });
  kv.put('catalog:v2', { items: [{ id: 'C1', source_id: 'S1', kind: 'paper', url }] });
  const { routes } = await live('public-http-routes.js');
  const route = routes.find(r => r.id === 'file.get');
  const delivered = [];
  let grant = { level: 'some', items: ['C1'] }, reader = 'bob';
  const env = { ...ENV, INTERCONTEXT_NETWORK: 'off', JOIN_CLAIM_KEY: 'fictional-claim', JOIN: { fetch: async req => {
    delivered.push(await req.json());
    return new Response('Fictional file.', { headers: { 'content-type': 'text/plain' } });
  } } };
  const dependencies = { env, doStub: () => a, fileReader: async () => reader, fileGrantOf: async () => grant };
  const read = token => route.handle({ request: new Request('http://localhost/f/' + token), params: { fm: [null, token] }, dependencies });
  const token = await F.fileSeal(env, { handle: 'ana', source_key: KEY, asker: reader });
  const pending = await F.fileSeal(env, { handle: 'ana', source_key: pendingKey, asker: reader });
  assert.equal((await read(token)).status, 200);
  reader = 'eve';
  assert.equal((await read(token)).status, 403);
  reader = 'bob';
  grant = { level: 'none' };
  assert.equal((await read(token)).status, 403);
  assert.equal(a.setPersonalMaterialGrant('S1', reader, true).ok, true);
  assert.equal((await read(token)).status, 200);
  assert.equal(a.setPersonalMaterialGrant('S1', reader, false).ok, true);
  assert.equal((await read(token)).status, 403);
  grant = ALL;
  assert.equal((await read(pending)).status, 403);
  assert.deepEqual(delivered, [{ handle: 'ana', source_key: KEY }, { handle: 'ana', source_key: KEY }]);
});

test('the routes: the relay serves /f/<token>, neu.rip passes /f/ to production and /fs/ to the test relay, Join gives the bytes of a file of that handle', () => {
  const pub = fs.readFileSync(new URL('../../relink-relay/live/public-http-routes.js', import.meta.url), 'utf8');
  assert.match(pub, /id: 'file\.get', path: '\/f\/:token'/);
  assert.match(pub, /fileAllowed\(t\.source_key, t\.asker, grant\)/);
  const nr = fs.readFileSync(new URL('../../relink-onepager/neurips-site/worker.js', import.meta.url), 'utf8');
  assert.match(nr, /\(st \? env\.STAGING : env\.RELAY\)\.fetch\(new Request\(`https:\/\/\$\{st \? STAGING_HOST : RELAY_HOST\}\/f\/\$\{fl\[2\]\}`/);
  const join = fs.readFileSync(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');
  assert.match(join, /p === "\/join\/api\/im\/file" && req\.method === "POST"/);
  assert.match(join, /if \(!\[meta\.build\?\.handle, meta\.handle\]\.includes\(handle\)\) return \{ error: "forbidden" \};/);
  // the build sends each file's key, so a file is found again exactly
  assert.match(join, /\.\.\.it\.kind === "file" && meta\.id && it\.iid \? \{ source_key: `\$\{meta\.id\}:\$\{it\.iid\}` \} : \{\}/);
  assert.match(join, /\(\(await this\.ctx\.storage\.get\("lanes"\)\) \|\| \{\}\)\[it\.iid\] === "off"/);
  const idx = fs.readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(idx, /const fs0 = \(op\?\.sourceIndex \|\| \[\]\)\.find\(\(s\) => isFileSource\(s\) && shareKeyOf\(s\) === r\.key\);/);
  assert.match(idx, /fileUrl\(env, \{ handle: h, source_key: fileRef\(fs0\), asker: r\.asker \}\)/);
});

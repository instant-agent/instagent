import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { paperPdf, downloadsOf, VISIT_ASKER } from '../../relink-relay/live/context/visit-downloads.js';
import { agent as harnessAgent } from './support/person-agent-harness.mjs';

// The octopus on someone's own page opens what they let visitors take away whole (11-30, the user: "有完整简历、完整论文这类明确
// 字段的东西，可以点击那个章鱼，然后出那个标准弹框来下载"): their uploaded files and their papers' public PDFs, only what their rule
// for everyone opens and no item kept for their yes.
const KEY = 'a1b2c3d4e5f60718:cv01';

test('a paper is its public PDF on arXiv or OpenReview, nothing else; files by their key; each once', () => {
  assert.equal(paperPdf('https://arxiv.org/abs/2401.01234v2'), 'https://arxiv.org/pdf/2401.01234v2');
  assert.equal(paperPdf('https://arxiv.org/pdf/2401.01234.pdf'), 'https://arxiv.org/pdf/2401.01234');
  assert.equal(paperPdf('https://openreview.net/forum?id=AbC_12-x'), 'https://openreview.net/pdf?id=AbC_12-x');
  assert.equal(paperPdf('https://example.org/paper.pdf'), null);
  assert.equal(paperPdf('https://github.com/x/y'), null);
  const d = downloadsOf([{ id: 'S1', url: 'file:cv/CV.pdf', source_key: KEY }, { id: 'S2', url: 'https://arxiv.org/abs/2401.01234', label: 'A Paper' }, { id: 'S3', url: 'https://arxiv.org/pdf/2401.01234' }, { id: 'S4', url: 'https://example.org' }]);
  assert.deepEqual(d, [{ kind: 'file', name: 'CV.pdf', ref: KEY }, { kind: 'paper', name: 'A Paper', url: 'https://arxiv.org/pdf/2401.01234' }]);
});

test('a visitor gets only what the rule for everyone opens, never an item kept for the owner\'s yes; the link checks again when opened', async (t) => {
  const { a } = await harnessAgent(t, { deps: { llmJSON: async () => ({ items: [] }) } });
  await a.ingest({ name: 'Ana', handle: 'ana', event: 'Event', sources: [
    { id: 'S1', label: 'CV.pdf', url: 'file:cv/CV.pdf', source_key: KEY, text: 'Ana CV.' },
    { id: 'S2', label: 'Attention paper', url: 'https://arxiv.org/abs/2401.01234', text: 'Attention.' },
    { id: 'S3', label: 'home', url: 'https://example.org/home', text: 'Home.' }] });
  const all = { level: 'all', kinds: [], items: [] }, summary = { level: 'summary', kinds: [], items: [] };
  assert.deepEqual((await a.visitDownloads(all)).map((x) => x.kind), ['file', 'paper']);
  assert.deepEqual(await a.visitDownloads(summary), []);
  assert.deepEqual(await a.visitDownloads(null), []);
  assert.equal((await a.fileAllowed(KEY, VISIT_ASKER, all)).ok, true);
  assert.equal((await a.fileAllowed(KEY, VISIT_ASKER, summary)).ok, false);
  assert.equal((await a.fileAllowed(KEY, VISIT_ASKER, null)).ok, false);
  // kept for their yes: gone from the sheet, and a link already handed out stops opening
  await a.setShare({ 'file:cv/CV.pdf': 'ask' });
  assert.deepEqual((await a.visitDownloads(all)).map((x) => x.kind), ['paper']);
  assert.equal((await a.fileAllowed(KEY, VISIT_ASKER, all)).ok, false);
});

test('A\'s file is never reachable through B: B\'s agent knows no such file', async (t) => {
  const { a: b } = await harnessAgent(t, { deps: { llmJSON: async () => ({ items: [] }) } });
  await b.ingest({ name: 'Bo', handle: 'bo', event: 'Event', sources: [{ id: 'S1', label: 'mine.pdf', url: 'file:mine.pdf', source_key: 'ffffffffffffffff:b1', text: 'Bo.' }] });
  assert.equal((await b.fileAllowed(KEY, VISIT_ASKER, { level: 'all', kinds: [], items: [] })).ok, false);
});

test('the routes: the relay\'s downloads behind the visit guard, the link re-checked with the visitor grant, neu.rip passing only this address\'s person, the octopus opening the sheet', () => {
  const r = (f) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
  assert.match(r('relink-relay/live/agent-http-routes.js'), /path: '\/a\/:handle\/downloads', methods: \['GET'\], auth: 'scene-visit'/);
  assert.match(r('relink-relay/live/public-http-routes.js'), /if \(t\.asker === VISIT_ASKER && !vg\) return gone\(404\);/);
  assert.match(r('relink-relay/live/context/scene-page.js'), /if \(!await ownOnly\(env, h, prof\)\) return json\(\{ items: \[\] \}\);/);
  assert.match(r('relink-onepager/neurips-site/worker.js'), /\/a\/\$\{h\}\/downloads`, \{ headers: hd \}/);
  const v = r('relink-onepager/neurips-site/site/scenes/visit.html');
  assert.match(v, /m\.addEventListener\("click", dlOpen\)/);
  assert.match(v, /if \(!m \|\| !DL\.length\) return;/);
});

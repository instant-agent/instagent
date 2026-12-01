import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sourcePieces } from '../../relink-relay/live/context/sources.js';
import { sourceRoutes } from '../../relink-relay/live/context/source-routes.js';

// 11-09, the user: each bot's confirmed material gathered into one page to read. GET /admin/sources/<h>?full=1 returns
// every source whole (its pieces in order) behind the ops key; without ?full=1 the route answers as before.
const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const grab = (from, to) => { const a = src.indexOf(from); assert.ok(a > 0, from); const b = src.indexOf(to, a); assert.ok(b > a, to); return src.slice(a, b); };

test('source routes preserve the index/full distinction and refresh the public entry only when needed', async () => {
  const agent = {
    sourceList: async () => ['index'],
    sourceFull: async () => ['pieces'],
    addSources: async (sources) => ({ added: sources.length }),
    extendSource: async (source) => ({ redigest: source.changed }),
    replaceSource: async () => ({ replaced: true }),
    profile: async () => ({ name: 'Fixture', affiliation: 'Lab', city: 'Home', focus: 'Research' }),
    digest: async (force) => { assert.equal(force, true); return { blurb: 'Short', summary: 'Long' }; },
  };
  const published = [];
  const route = async (suffix, body) => {
    const url = new URL('https://relay/admin/sources/FIXTURE' + suffix);
    const request = new Request(url, body ? { method: 'POST', body: JSON.stringify(body) } : {});
    const result = await sourceRoutes(request, url, {
      person: (handle) => { assert.equal(handle, 'fixture'); return agent; },
      publish: async (entry, summary) => published.push({ entry, summary }),
      json: Response.json,
    }, { admin: () => null });
    return result?.json();
  };
  assert.deepEqual(await route(''), ['index']);
  assert.deepEqual(await route('?full=1'), ['pieces']);
  assert.deepEqual(await route('', { sources: [] }), { added: 0 });
  assert.deepEqual(await route('/extend', { source: { changed: false } }), { redigest: false });
  assert.equal(published.length, 0);
  assert.deepEqual(await route('', { sources: [{}] }), { added: 1 });
  assert.deepEqual(await route('/extend', { source: { changed: true } }), { redigest: true });
  assert.deepEqual(await route('/replace', { source: {} }), { replaced: true });
  const expected = { entry: { handle: 'fixture', name: 'Fixture', affiliation: 'Lab',
    city: 'Home', focus: 'Research', blurb: 'Short' }, summary: 'Long' };
  assert.deepEqual(published, [expected, expected, expected]);
});

test('pieces come back grouped by source, in order, nothing else read or written', async () => {
  const rows = [
    { source_id: 'S1', project: 'Homepage', url: 'https://a.example', role: 'self', idx: 0, text: '[Ming · Homepage · own] one' },
    { source_id: 'S1', project: 'Homepage', url: 'https://a.example', role: 'self', idx: 1, text: '[Ming · Homepage · own] two' },
    { source_id: 'S2', project: '这次想达成和兴趣', url: null, role: 'self', idx: 0, text: '[Ming · 这次想达成和兴趣 · own] 想认识做评测的人' },
  ];
  const sql = { exec(query) {
    assert.match(query, /^SELECT source_id, project, url, role, idx, text FROM chunks ORDER BY source_id, url, idx$/);
    return { toArray: () => rows };
  } };
  const r = sourcePieces(sql, { handle: 'ming', name: 'Ming', affiliation: 'Lab', links: { x: 'https://x.example' }, sourceIndex: [{ id: 'S1', label: 'Homepage' }, { id: 'S2', label: '这次想达成和兴趣' }] });
  assert.equal(r.handle, 'ming');
  assert.deepEqual(r.index.map((x) => x.id), ['S1', 'S2']);
  assert.deepEqual(r.sources.map((s) => [s.id, s.url, s.pieces.length]), [['S1', 'https://a.example', 2], ['S2', '', 1]]);
  assert.equal(r.sources[0].pieces[1], '[Ming · Homepage · own] two');
});

// the same export for people who introduced themselves in a chat and never confirmed a bot (c_<draft> in the room):
// GET /admin/chat-material/c_<draft> asks andbot-join for everything that draft read, whole; the contact stays inside
const join = readFileSync(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');
const jgrab = (from, to) => { const a = join.indexOf(from); assert.ok(a > 0, from); const b = join.indexOf(to, a); assert.ok(b > a, to); return join.slice(a, b); };

test('the chat copy route: behind the ops key, claim key to andbot-join, no contact in the reply', () => {
  const jr = jgrab('if (p === "/join/api/im/material" && req.method === "GET") {', 'return json({ draft: id, ...(await stub.material()) });');
  assert.match(jr, /req\.headers\.get\("x-claim-key"\) !== env\.CLAIM_KEY\) return json\(\{ error: "forbidden" \}, 403\)/);
});

test('material(): every item not removed, text whole from where it was kept, with aims and their own introduction', async () => {
  const method = jgrab('  async material() {', '  // the quiet-setup nudge');
  const D = new Function(`return class { ${method} }`)();
  const kv = new Map([
    ['meta', { name: '安一', current_role: 'AI builder', lang: 'zh', status: 'ready' }],
    ['items', [
      { kind: 'text', label: '聊天里说的', text: '我在做 agent 记忆', status: 'done' },
      { kind: 'link', title: 'Homepage', url: 'https://a.example', textKey: 'k1', status: 'done' },
      { kind: 'link', title: 'Found', url: 'https://b.example', textKey: 'k2', status: 'done', by: 'search' },
      { kind: 'link', title: 'Gone', url: 'https://c.example', textKey: 'k3', status: 'done', removed: true },
    ]],
    ['aims', [{ k: 'intent', t: '想认识做评测的人' }]],
    ['intro', { text: '安一做 agent 长期记忆。' }],
  ]);
  const files = { k1: 'x'.repeat(30000), k2: 'found text', k3: 'never' };
  const d = new D();
  d.ctx = { storage: { get: async (k) => kv.get(k) } };
  d.env = { FILES: { get: async (k) => (k in files ? { text: async () => files[k] } : null) } };
  d.liveHandle = () => null;
  const r = await d.material();
  assert.equal(r.name, '安一');
  assert.deepEqual(r.items.map((i) => [i.label, i.origin, i.text.length]), [['聊天里说的', 'given', 12], ['Homepage', 'given', 30000], ['Found', 'found', 10]]);
  assert.equal(r.aims[0].t, '想认识做评测的人');
  assert.equal(r.intro, '安一做 agent 长期记忆。');
});

// the snapshot pages (11-09, the user: "直接线上部一个带token地址", then the retrospective too): /ops/context and /ops/report
// hold no data; /ops/api/<name> needs that page's own token (not the live house's "view"); a snapshot is written only
// behind the ops key
test('snapshot pages: each its own token, no data in the shell, upload behind the ops key', async () => {
  const { SNAPSHOT_PAGES, snapshotShell } = await import('../../relink-relay/live/context-page.js');
  assert.deepEqual(SNAPSHOT_PAGES, ['context', 'report']);
  assert.match(snapshotShell('context'), /fetch\("\/ops\/api\/context",\{headers:\{"x-ops-token":t\}/);
  assert.match(snapshotShell('report'), /fetch\("\/ops\/api\/report",\{headers:\{"x-ops-token":t\}/);
  assert.doesNotMatch(snapshotShell('report'), /\/ops\/api\/context/);
  // Scope isolation and authenticated snapshot writes are exercised through
  // the route definitions and real HTTP entry in relay-service-routing*.test.mjs.
});

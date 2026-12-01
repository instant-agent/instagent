import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../project-hub-mcp/worker.js';

// 11-25, Peng: finding a document gives a link a member opens, not the whole text read into the chat
const kv = (m) => ({ get: async (k, t) => { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, v); }, list: async () => ({ keys: [], list_complete: true }) });
const store = new Map([
  ['docs:index', JSON.stringify([{ name: '测试复验（持续更新）', kind: '测试', about: '复验记录' }, { name: '对话测试三轮归因 1123', kind: '测试', about: '30 组对话的失分归因' }, { name: '安全审计处理结论 1124', kind: '安全', about: '审计' }])],
  ['doc:测试复验（持续更新）', '# 测试复验\n\n第一轮 <b>都过了</b>'], ['doc:安全审计处理结论 1124', '# secret'],
]);
const env = { HUB: kv(store), HUB_KEY: 'k', DOC_LINK_KEY: 'doc-link-secret' };
const call = async (e, args) => { const r = await worker.fetch(new Request('https://hub.test/mcp', { method: 'POST', headers: { authorization: 'Bearer k', 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'hub_docs', arguments: args } }) }), e, { waitUntil() {} }); const t = (await r.json()).result.content.map((c) => c.text).join('\n'); return JSON.parse(t.slice(t.indexOf('{'))); };
const get = (u) => worker.fetch(new Request(u.replace('https://hub.and.bot', 'https://hub.test')), env, { waitUntil() {} });

test('hub_docs: a link per document, a filter, and none for the team-only one', async () => {
  const all = await call(env, {});
  const [a, b, sec] = all.docs;
  assert.match(a.url, /^https:\/\/hub\.and\.bot\/doc\/[a-f0-9]{12}\?t=\d{10}\.[A-Za-z0-9_-]{24}$/);
  assert.ok(Date.parse(a.expires) - Date.now() > 29 * 864e5);
  assert.notEqual(a.url.split('?')[0], b.url.split('?')[0]);
  assert.deepEqual([sec.team_only, 'url' in sec], [true, false]);
  assert.ok(!JSON.stringify(all).includes('doc-link-secret') && !JSON.stringify(all).includes('# 测试复验'), 'no key, no text');
  const q = await call(env, { query: '对话 归因' });
  assert.deepEqual([q.docs.map((d) => d.name), q.matched, q.of], [['对话测试三轮归因 1123'], 1, 3]);
  const none = await call({ ...env, DOC_LINK_KEY: undefined }, {});
  assert.ok(none.docs.every((d) => !d.url) && /not set up/.test(none.note));
});

test('the link opens that one document, read-only, and nothing else', async () => {
  const { docs } = await call(env, {});
  const r = await get(docs[0].url), html = await r.text();
  assert.equal(r.status, 200);
  assert.match(r.headers.get('cache-control'), /no-store/);
  assert.ok(html.includes('测试复验') && html.includes('&lt;b&gt;都过了&lt;/b&gt;') && !html.includes('<b>都过了</b>'), 'the text, escaped');
  // the second document's slug with the first one's token: refused
  const [, tok] = docs[0].url.split('?t='), slugB = docs[1].url.split('/doc/')[1].split('?')[0];
  assert.equal((await get(`https://hub.and.bot/doc/${slugB}?t=${tok}`)).status, 403);
  // a changed signature, no token, an expired one
  assert.equal((await get(docs[0].url.slice(0, -1) + (docs[0].url.endsWith('A') ? 'B' : 'A'))).status, 403);
  assert.equal((await get(docs[0].url.split('?')[0])).status, 403);
  // the key changed: every link stops
  const r2 = await worker.fetch(new Request(docs[0].url.replace('https://hub.and.bot', 'https://hub.test')), { ...env, DOC_LINK_KEY: 'rotated' }, { waitUntil() {} });
  assert.equal(r2.status, 403);
});

test('a link ends after 30 days with its own message', async () => {
  const real = Date.now;
  Date.now = () => real() - 31 * 864e5;
  let old;
  try { old = (await call(env, {})).docs[0].url; } finally { Date.now = real; }
  const r = await get(old);
  assert.equal(r.status, 410);
  assert.match(await r.text(), /已过期/);
});

// Peng, 11-25: "确定分享出来群成员都能读，或者就丢md文件也别链接"
test('member_readable says a link opens with no sign-in; raw_url gives the whole .md to a key holder', async () => {
  const { docs, note } = await call(env, {});
  const [a, , sec] = docs;
  assert.deepEqual([a.member_readable, sec.member_readable, sec.team_only], [true, false, true]);
  assert.match(note, /member_readable: true = url opens that one document in any browser with no sign-in/);
  // the .md link: same token, a file
  const md = await get(a.md_url);
  assert.equal(md.status, 200);
  assert.match(md.headers.get('content-type'), /^text\/markdown/);
  assert.match(md.headers.get('content-disposition'), /^attachment; filename\*=UTF-8''/);
  assert.equal(await md.text(), '# 测试复验\n\n第一轮 <b>都过了</b>');
  // raw_url with the hub key: any document, the team-only one too (as hub_read_doc); without a key: refused
  const raw = (u, key) => worker.fetch(new Request(u.replace('https://hub.and.bot', 'https://hub.test'), { headers: key ? { authorization: 'Bearer ' + key } : {} }), env, { waitUntil() {} });
  assert.equal(await (await raw(sec.raw_url, 'k')).text(), '# secret');
  assert.equal((await raw(sec.raw_url)).status, 403);
  assert.equal((await raw(sec.raw_url, 'wrong')).status, 403);
  // without the link key: no links, and every entry says it cannot be shared, with raw_url still there
  const none = await call({ ...env, DOC_LINK_KEY: undefined }, {});
  assert.ok(none.docs.every((d) => d.member_readable === false && d.raw_url && !d.url));
});

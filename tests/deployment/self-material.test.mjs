// context/self-material.js (11-30, neu.rip /context, the user: 修复直接开): the owner's links, files and removals from
// their settings page reach their bot. Join and the person's agent are stand-ins; fictional handles only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { live } from './support/live-modules.mjs';

const { selfMaterial, selfMaterialAsked, selfFile, SELF_LINKS_MAX, SELF_STATUS_MAX } = await live('context/self-material.js');

function envOf({ join = (path, body) => ({ added: body.links.map((url) => ({ url, status: 'done' })) }), drop } = {}) {
  const calls = [], dropped = [];
  const JOIN = { async fetch(req) {
    const u = new URL(req.url), raw = req.method === 'POST' && /context|items/.test(u.pathname) ? await req.json() : null;
    const bytes = /file/.test(u.pathname) ? new Uint8Array(await req.arrayBuffer()) : null;
    calls.push({ path: u.pathname, q: Object.fromEntries(u.searchParams), key: req.headers.get('x-claim-key'), body: raw, bytes, type: req.headers.get('content-type') });
    const out = join(u.pathname, raw, bytes);
    return out instanceof Response ? out : Response.json(out);
  } };
  const PERSON = { idFromName: (h) => h, get: (h) => ({ sourceDrop: async (url, lang) => {
    dropped.push([h, url, lang]);
    if (drop) return drop(url);
    return { id: 'S1', removed: true };
  } }) };
  return { calls, dropped, env: { JOIN, JOIN_CLAIM_KEY: 'claim', PERSON } };
}

test('only its own fields are answered here', () => {
  assert.equal(selfMaterialAsked({ links_add: [] }), true);
  assert.equal(selfMaterialAsked({ source_drop: 'x' }), true);
  assert.equal(selfMaterialAsked({ source_back: 'x' }), true);
  assert.equal(selfMaterialAsked({ items_status: [] }), true);
  assert.equal(selfMaterialAsked({ name: 'x', photo: null }), false);
});

test('links go to Join as the owner\'s own (own=1), with the relay\'s key, and each says what came of it', async () => {
  const { env, calls } = envOf({ join: (_p, b) => ({ added: [{ url: b.links[0], status: 'done' }, { url: b.links[1], error: 'bad_link' }] }) });
  const r = await selfMaterial(env, 'ada-example', { links_add: ['https://ada.example/cv', ' not a link ', 'https://ada.example/cv'], lang: 'en' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.links.map((x) => x.status), ['done', 'error']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/join/api/mcp/context');
  assert.deepEqual([calls[0].q.handle, calls[0].q.own, calls[0].q.lang, calls[0].key], ['ada-example', '1', 'en', 'claim']);
  assert.deepEqual(calls[0].body.links, ['https://ada.example/cv', 'not a link'], 'trimmed and once each');
});

test('bad input is refused before Join is asked', async () => {
  const { env, calls } = envOf();
  for (const b of [{ links_add: [] }, { links_add: 'https://x.example' }, { links_add: Array.from({ length: SELF_LINKS_MAX + 1 }, (_, i) => `https://x.example/${i}`) },
    { links_add: ['https://x.example/' + 'a'.repeat(600)] }, { source_drop: '' }, { source_back: 'x'.repeat(600) }]) {
    assert.equal((await selfMaterial(env, 'ada-example', b)).status, 400, JSON.stringify(b).slice(0, 60));
  }
  assert.equal(calls.length, 0);
  const off = await selfMaterial({ PERSON: env.PERSON }, 'ada-example', { links_add: ['https://x.example'] });
  assert.equal(off.status, 503, 'no Join binding here: nothing is pretended');
});

test('Join refusing is said, not hidden', async () => {
  const { env } = envOf({ join: () => new Response(JSON.stringify({ error: 'not_live' }), { status: 409 }) });
  const r = await selfMaterial(env, 'ada-example', { links_add: ['https://x.example'] });
  assert.deepEqual([r.status, r.body.error], [409, 'not_live']);
});

test('a source taken out goes to their agent; brought back, its address is read again', async () => {
  const { env, calls, dropped } = envOf();
  const out = await selfMaterial(env, 'ada-example', { source_drop: 'https://ada.example/post', lang: 'zh' });
  assert.equal(out.status, 200);
  assert.deepEqual(dropped, [['ada-example', 'https://ada.example/post', 'zh']]);
  assert.equal(out.body.source.removed, true);
  const back = await selfMaterial(env, 'ada-example', { source_back: 'https://ada.example/post' });
  assert.equal(back.status, 200);
  assert.deepEqual(calls.at(-1).body.links, ['https://ada.example/post']);
  assert.equal(calls.at(-1).q.own, '1');
  const { env: e2 } = envOf({ drop: () => { throw new Error('no such source'); } });
  assert.equal((await selfMaterial(e2, 'ada-example', { source_drop: 'https://elsewhere.example' })).status, 404);
});

test('a file goes to Join with its name, type and bytes, under the size limit', async () => {
  const { env, calls } = envOf({ join: () => ({ added: [{ label: 'cv.pdf', status: 'done' }] }) });
  const bytes = new TextEncoder().encode('%PDF fictional');
  const req = new Request('https://relay.and.bot/self/file?name=..%2Fcv.pdf&lang=en', { method: 'POST', headers: { 'content-type': 'application/pdf', 'content-length': String(bytes.length) }, body: bytes, duplex: 'half' });
  const r = await selfFile(req, env, 'ada-example');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.files.map((x) => [x.name, x.status]), [['cv.pdf', 'done']]);
  assert.deepEqual([calls[0].path, calls[0].q.name, calls[0].q.own, calls[0].type], ['/join/api/mcp/file', 'cv.pdf', '1', 'application/pdf']);
  assert.deepEqual([...calls[0].bytes], [...bytes]);
  const big = new Request('https://relay.and.bot/self/file?name=big.pdf', { method: 'POST', headers: { 'content-length': String(26 * 1024 * 1024) }, body: 'x', duplex: 'half' });
  assert.equal((await selfFile(big, env, 'ada-example')).status, 413);
  const unnamed = new Request('https://relay.and.bot/self/file', { method: 'POST', headers: { 'content-length': '1' }, body: 'x', duplex: 'half' });
  assert.equal((await selfFile(unnamed, env, 'ada-example')).status, 400);
  assert.equal(calls.length, 1, 'nothing over the limit or unnamed went on');
});

// 11-30: a link Join answered "waiting" (read, still being handed to the bot) is asked about later by its id
test('each link keeps Join\'s item id, so the page can ask what came of it', async () => {
  const { env } = envOf({ join: (_p, b) => ({ added: [{ id: 'labc1234ff', status: 'waiting' }, { id: 'not an id', url: b.links[1], status: 'done' }] }) });
  const r = await selfMaterial(env, 'ada-example', { links_add: ['https://ada.example/a', 'https://ada.example/b'] });
  assert.deepEqual(r.body.links.map((x) => [x.id, x.status]), [['labc1234ff', 'waiting'], [undefined, 'done']]);
});

test('items_status asks Join (claim key, the owner\'s handle) and passes on only what was asked', async () => {
  const { env, calls } = envOf({ join: (_p, b) => ({ items: [...b.ids.map((id) => ({ id, status: 'error', note: 'Could not add this to your bot; please add it again.', extra: 1 })), { id: 'lzzzz9999', status: 'done' }] }) });
  const r = await selfMaterial(env, 'ada-example', { items_status: ['labc1234ff', ' labc1234ff '], lang: 'en' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.items, [{ id: 'labc1234ff', status: 'error', note: 'Could not add this to your bot; please add it again.' }]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/join/api/mcp/items');
  assert.deepEqual([calls[0].q.handle, calls[0].q.lang, calls[0].q.own, calls[0].key], ['ada-example', 'en', undefined, 'claim']);
  assert.deepEqual(calls[0].body, { ids: ['labc1234ff'] });
});

test('items_status: bad ids are refused before Join is asked; Join refusing is said', async () => {
  const { env, calls } = envOf();
  for (const b of [{ items_status: [] }, { items_status: 'labc1234ff' }, { items_status: ['../x'] }, { items_status: Array.from({ length: SELF_STATUS_MAX + 1 }, (_, i) => `labc${i}ff`) }]) {
    assert.equal((await selfMaterial(env, 'ada-example', b)).status, 400, JSON.stringify(b).slice(0, 60));
  }
  assert.equal(calls.length, 0);
  const { env: e2 } = envOf({ join: () => new Response(JSON.stringify({ error: 'no_draft' }), { status: 404 }) });
  assert.deepEqual(Object.values(await selfMaterial(e2, 'ada-example', { items_status: ['labc1234ff'] })).map((x) => x.error ?? x), [404, 'no_draft']);
});

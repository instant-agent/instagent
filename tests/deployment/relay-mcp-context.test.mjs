import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { MESSAGE_MAX, CONTEXT_TEXT_MAX, sendable, MESSAGE_TOOL, CONTEXT_TOOL, mcpUpload, notesInEnglish, addContext, callLang } from '../../relink-relay/live/mcp-context.js';

// 11-26, the user: the MCP connector says its limits up front and never cuts. A message is at most 4,000 characters;
// a longer one is refused whole with its length, and nothing is sent. A person's own material goes through
// and_bot_add_context into their draft on andbot-join (JOIN, held until they confirm on their page); files go through a
// one-time upload URL the tool gives, for an agent with a shell (curl -F file=@path). Only a connector made from the
// person's own page (key record with a handle) may add.
const { Miniflare } = createRequire(new URL('../../bio/worker/package.json', import.meta.url))('miniflare');
const root = fileURLToPath(new URL('../../', import.meta.url));
const OWN = 'mk_' + 'b'.repeat(24), OTHER = 'mk_' + 'c'.repeat(24);

test('the limits are stated in the tools, and the module is uploaded', () => {
  assert.equal(MESSAGE_MAX, 4000);
  assert.equal(MESSAGE_TOOL.inputSchema.properties.message.maxLength, 4000);
  assert.match(MESSAGE_TOOL.description, /at most 4,000 characters/);
  assert.match(MESSAGE_TOOL.description, /and_bot_add_context/);
  for (const s of ['50,000 characters', '64 KB', '25 MB each', '300 files and 300 MB', '1.8 MB', '16 MB', 'curl -F file=@<path> <url>', '15 minutes']) assert.ok(CONTEXT_TOOL.description.includes(s), s);
  assert.equal(CONTEXT_TOOL.inputSchema.properties.text.maxLength, CONTEXT_TEXT_MAX);
  assert.equal(CONTEXT_TOOL.inputSchema.properties.links.maxItems, 40);
  assert.ok(!/truncat/i.test(MESSAGE_TOOL.description + CONTEXT_TOOL.description));
  // never cut: 4,000 passes whole, 4,001 is refused with its length
  assert.equal(sendable('and_bot_message', { message: 'é'.repeat(4000) }).text.length, 4000);
  const over = sendable('and_bot_message', { message: '字'.repeat(4001) }).error;
  assert.equal(over.isError, true);
  assert.match(over.content[0].text, /4,001 characters/); assert.match(over.content[0].text, /at most 4,000/); assert.match(over.content[0].text, /and_bot_add_context/);
  assert.ok(!/truncat/i.test(over.content[0].text));
  assert.equal(sendable('and_bot_join_event', { code: 'AIE26' }).text, 'AIE26');
  assert.equal(sendable('and_bot_join_event', { code: 'X'.repeat(41) }).error.isError, true);
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  const handler = src.slice(src.indexOf('async function mcpHandle('), src.indexOf('__name(mcpHandle,'));
  assert.ok(handler.length > 100 && !/slice\(0, 500\)/.test(handler), 'no silent cut of MCP messages');
  for (const f of ['wrangler.toml', 'wrangler.staging.toml', 'wrangler.harness.toml', 'wrangler.test.toml']) assert.ok(readFileSync(new URL('../../relink-relay/live/' + f, import.meta.url), 'utf8').includes('"mcp-context.js"'), f);
});

test('an upload over 25 MB is refused by its length before anything is sent on', async () => {
  const kv = new Map([['mcpup:mu_x', JSON.stringify({ key: OWN, handle: 'own-person', n: 1, until: Date.now() + 60e3 })], [`mcpkey:${OWN}`, JSON.stringify({ handle: 'own-person' })]]);
  let sentOn = 0;
  const env = { JOIN_CLAIM_KEY: 'claim', JOIN: { fetch: async () => { sentOn++; return Response.json({}); } }, RL: { get: async (k, type) => type === 'json' ? JSON.parse(kv.get(k) ?? 'null') : kv.get(k), put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) } };
  const req = { method: 'POST', url: 'https://relay.test/mcp-upload/mu_x', headers: new Headers({ 'content-type': 'application/pdf', 'content-length': String(27 * 1024 * 1024) }), body: null };
  const r = await mcpUpload(req, env, 'mu_x');
  assert.equal(r.status, 413); assert.match((await r.json()).message, /at most 25 MB; this upload is 27\.0 MB/);
  const noLength = await mcpUpload({ ...req, headers: new Headers({ 'content-type': 'application/pdf' }) }, env, 'mu_x');
  assert.equal(noLength.status, 411);
  assert.equal(sentOn, 0); assert.equal(JSON.parse(kv.get('mcpup:mu_x')).n, 1, 'nothing counted');
  // a key that is no longer the person's: the URL stops working
  kv.set(`mcpkey:${OWN}`, JSON.stringify({ handle: 'someone-else' }));
  assert.equal((await mcpUpload({ ...req, headers: new Headers({ 'content-length': '10' }) }, env, 'mu_x')).status, 403);
  // staging: an unmarked key does nothing there (t:1)
  kv.set(`mcpkey:${OWN}`, JSON.stringify({ handle: 'own-person' }));
  assert.equal((await mcpUpload({ ...req, headers: new Headers({ 'content-length': '10' }) }, { ...env, RELAY_ENV: 'staging' }, 'mu_x')).status, 403);
});

test('/mcp/<key> in the worker: message limit, add_context only for a person, files through a one-time upload URL', async (t) => {
  const joined = [];
  const runtime = new Miniflare({
    modules: true, modulesRoot: root, scriptPath: root + 'relink-relay/live/index.js',
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    compatibilityFlags: ['nodejs_als'], compatibilityDate: '2026-06-11',
    kvNamespaces: ['RL'],
    bindings: { JOIN_CLAIM_KEY: 'claim' },
    durableObjects: {
      CONTACT: { className: 'ContactThread', useSQLite: true }, PERSON: { className: 'PersonAgent', useSQLite: true },
      IDENTITY: { className: 'IdentityRegistry', useSQLite: true }, RATE: { className: 'RateCount', useSQLite: true },
    },
    serviceBindings: {
      // andbot-join, as far as these routes go: what it was sent, and what it answers
      JOIN: async (request) => {
        const u = new URL(request.url), body = request.method === 'POST' ? new Uint8Array(await request.arrayBuffer()) : null;
        joined.push({ path: u.pathname, query: Object.fromEntries(u.searchParams), key: request.headers.get('x-claim-key'), type: request.headers.get('content-type'), body });
        const review = 'https://aie.and.bot/review#0123456789abcdef.' + 'f'.repeat(32);
        if (u.pathname === '/join/api/mcp/context') {
          const b = JSON.parse(new TextDecoder().decode(body));
          const added = [...b.text ? [{ ok: true, id: 'l1', kind: 'text', label: b.label || 'notes', status: 'held', chars: b.text.length }] : [], ...b.links.map((url, i) => ({ ok: true, id: 'k' + i, kind: 'link', label: url, status: 'held', chars: 100 }))];
          return Response.json({ draft: '0123456789abcdef', added, held: added.length, review });
        }
        if (u.pathname === '/join/api/mcp/file') {
          if (new TextDecoder().decode(body).includes('too big inside')) return Response.json({ error: 'file_too_large', limit: 25 * 1024 * 1024, size: 26 * 1024 * 1024, name: 'big.pdf' }, { status: 413 });
          return Response.json({ draft: '0123456789abcdef', added: [{ ok: true, id: 'f1', kind: 'file', label: 'cv.pdf', status: 'held', chars: 9000 }], held: 1, review });
        }
        return Response.json({ error: 'not_found' }, { status: 404 });
      },
    },
    outboundService: async () => new Response(null, { status: 503 }),
  });
  t.after(() => runtime.dispose());
  const kv = await runtime.getKVNamespace('RL');
  await kv.put(`mcpkey:${OWN}`, JSON.stringify({ contact: 'web-mown', node: 'neurips-2026', handle: 'own-person' }));
  await kv.put(`mcpkey:${OTHER}`, JSON.stringify({ contact: 'web-mother', node: null }));
  const call = async (key, name, args, id = 1) => {
    const r = await runtime.dispatchFetch(`https://relay.test/mcp/${key}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }) });
    return (await r.json()).result;
  };

  const list = await (await runtime.dispatchFetch(`https://relay.test/mcp/${OWN}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })).json();
  assert.deepEqual(list.result.tools.slice(0, 3).map((x) => x.name), ['and_bot_message', 'and_bot_join_event', 'and_bot_add_context']);
  assert.ok(list.result.tools.some((x) => x.name === 'and_bot_my_agenda'), 'the box tools are still there');
  const init = await (await runtime.dispatchFetch(`https://relay.test/mcp/${OWN}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) })).json();
  assert.match(init.result.instructions, /4,000 characters/);

  // over the message limit: refused whole, nothing sent
  const over = await call(OTHER, 'and_bot_message', { message: 'x'.repeat(4001) });
  assert.equal(over.isError, true); assert.match(over.content[0].text, /4,001 characters/);
  assert.equal((await call(OTHER, 'and_bot_message', { message: '' })).isError, true);

  // a connector that is not a person's own adds nothing
  const notOwn = await call(OTHER, 'and_bot_add_context', { text: 'my CV' });
  assert.equal(notOwn.isError, true); assert.match(notOwn.content[0].text, /own page/);
  assert.equal(joined.length, 0);

  // text over its limit: refused, andbot-join not asked
  const long = await call(OWN, 'and_bot_add_context', { text: 'y'.repeat(CONTEXT_TEXT_MAX + 1) });
  assert.equal(long.isError, true); assert.match(long.content[0].text, /50,001 characters/); assert.match(long.content[0].text, /at most 50,000/);
  assert.equal(joined.length, 0);

  // text and links: to the person's draft, held until they confirm, with their page
  const added = await call(OWN, 'and_bot_add_context', { text: 'Ten years of agent evals', label: 'CV', links: ['https://example.com/me'] });
  assert.ok(!added.isError, added.content[0].text);
  const sent = joined.at(-1);
  assert.deepEqual([sent.path, sent.key, sent.query.handle, sent.query.node], ['/join/api/mcp/context', 'claim', 'own-person', 'neurips-2026']);
  assert.match(added.content[0].text, /Received 2 items/);
  assert.match(added.content[0].text, /waiting for confirmation/);
  assert.match(added.content[0].text, /https:\/\/aie\.and\.bot\/review#/);

  // files: an upload URL for two, each one request; a third is refused
  const files = await call(OWN, 'and_bot_add_context', { files: 2 });
  const url = files.content[0].text.match(/https:\/\/relay\.and\.bot\/mcp-upload\/(mu_[a-f0-9]{32})/);
  assert.ok(url, files.content[0].text);
  assert.match(files.content[0].text, /curl -F file=@<path> /);
  const up = `https://relay.test/mcp-upload/${url[1]}`;
  const form = (text) => { const f = new FormData(); f.append('file', new File([text], 'cv.pdf', { type: 'application/pdf' })); return f; };
  const send = async (text) => { const req = new Request(up, { method: 'POST', body: form(text) }); const body = await req.arrayBuffer(); return runtime.dispatchFetch(up, { method: 'POST', headers: { 'content-type': req.headers.get('content-type'), 'content-length': String(body.byteLength) }, body }); };
  assert.equal((await runtime.dispatchFetch(up, { method: 'GET' })).status, 405);
  // refused by andbot-join: the slot is given back
  const refused = await send('too big inside');
  assert.equal(refused.status, 413);
  const first = await send('%PDF one');
  const fb = await first.json();
  assert.equal(first.status, 200, JSON.stringify(fb));
  assert.deepEqual([fb.ok, fb.files_left], [true, 1]);
  assert.match(fb.message, /confirms it on their page/);
  const toJoin = joined.at(-1);
  assert.deepEqual([toJoin.path, toJoin.query.handle, toJoin.key], ['/join/api/mcp/file', 'own-person', 'claim']);
  assert.match(toJoin.type, /^multipart\/form-data/);
  assert.ok(new TextDecoder().decode(toJoin.body).includes('%PDF one'), 'the file goes on as it came');
  assert.equal((await send('%PDF two')).status, 200);
  assert.equal((await send('%PDF three')).status, 410);
  assert.equal((await runtime.dispatchFetch('https://relay.test/mcp-upload/mu_' + '0'.repeat(32), { method: 'POST', body: 'x' })).status, 410);
});

test('MCP replies are English: a reader note in another script is put into English, or left to their page', async () => {
  const items = [
    { kind: 'link', url: 'https://example.com/', status: 'skipped', note: '\u8fd9\u4e2a\u7f51\u7ad9\u6211\u8fd8\u6ca1\u7406\u89e3\u5b83\u548c\u4f60\u7684\u5173\u7cfb' },
    { kind: 'link', url: 'https://a.example/', status: 'error', note: 'timed out' },
    { kind: 'text', status: 'held', chars: 10 },
  ];
  let asked = null;
  const ok = await notesInEnglish({ BIO_LLM: { chat: async (b) => { asked = JSON.parse(b.messages[1].content); return { ok: true, text: '["I do not yet see how this site relates to you"]' }; } } }, items);
  assert.deepEqual(asked, [items[0].note]);
  assert.equal(ok[0].note, 'I do not yet see how this site relates to you');
  assert.equal(ok[1].note, 'timed out');
  assert.equal(ok[2].note, undefined);
  assert.equal(items[0].note.length > 0 && /[\u4e00-\u9fff]/.test(items[0].note), true);
  const down = await notesInEnglish({ BIO_LLM: { chat: async () => { throw new Error('down'); } } }, items);
  assert.equal(down[0].note, 'the reason is shown on their page');
  const still = await notesInEnglish({ BIO_LLM: { chat: async () => ({ ok: true, text: '["\u8fd8\u662f\u4e2d\u6587"]' }) } }, items);
  assert.equal(still[0].note, 'the reason is shown on their page');
  assert.equal((await notesInEnglish({}, items))[0].note, 'the reason is shown on their page');
  let called = false;
  await notesInEnglish({ BIO_LLM: { chat: async () => { called = true; return { ok: true, text: '[]' }; } } }, [items[1], items[2]]);
  assert.equal(called, false);
});

// 11-27, the user (Chinese or English by the person's system language and what they typed, English first): andbot-join
// keeps each reader note in both languages and answers in the one the relay asks for (?lang=): English, unless the call's
// own text or label is Chinese. The model's translation stays only for a note that still comes back in another script
test('add_context asks andbot-join for the notes in the call\'s language: English unless its own words are Chinese', async () => {
  assert.equal(callLang({ text: 'My CV: ten years of agent evals' }), 'en');
  assert.equal(callLang({ links: ['https://example.com'] }), 'en');
  assert.equal(callLang({ text: '我的简历：做了十年 agent 评测' }), 'zh');
  assert.equal(callLang({ label: '简历', text: '' }), 'zh');
  assert.equal(callLang({ text: 'Notes from my talk with 张伟 about evals and agents' }), 'en', 'a name in Han characters does not make it Chinese');
  const asked = [];
  const env = (note) => ({ JOIN_CLAIM_KEY: 'claim', RL: { put: async () => {} },
    JOIN: { fetch: async (req) => { asked.push(new URL(req.url).searchParams.get('lang')); return Response.json({ added: [{ kind: 'link', url: 'https://www.linkedin.com/in/x', status: 'skipped', note }], held: 0 }); } },
    BIO_LLM: { chat: async () => { throw new Error('the model is not asked for a note already in English'); } } });
  const en = await addContext(env('LinkedIn needs a login to see.'), { handle: 'own-person' }, OWN, { links: ['https://www.linkedin.com/in/x'] });
  assert.equal(asked.at(-1), 'en');
  assert.match(en.content[0].text, /kept, but could not be read \(LinkedIn needs a login to see\.\)/);
  const zh = await addContext(env('LinkedIn 要登录才看得到。'), { handle: 'own-person' }, OWN, { text: '这是我的领英主页', links: ['https://www.linkedin.com/in/x'] });
  assert.equal(asked.at(-1), 'zh');
  assert.match(zh.content[0].text, /LinkedIn 要登录才看得到/, 'a Chinese call keeps the Chinese note');
  // an English call that still gets a Chinese note (an item read before 11-27) falls back to the model
  let translated = 0;
  const old = await addContext({ ...env('这个网站不让程序读取'), BIO_LLM: { chat: async () => { translated++; return { ok: true, text: '["This site does not let programs read it"]' }; } } }, { handle: 'own-person' }, OWN, { links: ['https://example.org'] });
  assert.equal(translated, 1);
  assert.match(old.content[0].text, /This site does not let programs read it/);
});

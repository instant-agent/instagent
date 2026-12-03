import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as share from '../../relink-relay/live/context/share.js';
import { agent as harnessAgent } from './support/person-agent-harness.mjs';
import { setLogSink } from '../../relink-relay/live/observability.js';

// Who decides on each item (11-29, context/share.js): an item its owner set to "ask" stays out of everything another
// person can be given until the owner says yes to that person; contact details in passages never go to anyone else.
// The real class runs over SQLite (support/person-agent-harness.mjs); the catalogue model is a stub.
const llmJSON = async (env, messages) => ({ items: [...messages[1].content.matchAll(/^(C\d+) \|/gm)].map((m) => ({ id: m[1], title: m[1], kind: 'page', keywords: [], takeaway: '' })) });
const agent = async (t) => { const { a, kv } = await harnessAgent(t, { deps: { llmJSON } }); return { a, kv }; };

const src = (label, text, id) => ({ id, label, url: 'https://example.org/' + label, text });
const keys = async (a, g) => [...(await a.grantKeys(g)) || ['everything']].sort();
const ME = { level: 'all', self: true }, BOB = { level: 'all', asker: 'bob' }, EVE = { level: 'all', asker: 'eve' };

test('an item set to "ask" is held from others until its owner says yes to that one person', async (t) => {
  const { a } = await agent(t);
  await a.ingest({ name: 'Person', handle: 'person', event: 'Event', sources: [src('home', 'Own page.', 'S1'), src('cv', 'CV text.', 'S2')] });
  await a.catalog(true);
  assert.deepEqual(await keys(a, BOB), ['S1|https://example.org/home', 'S2|https://example.org/cv']);
  const list = await a.setShare({ 'https://example.org/cv': 'ask' });
  assert.equal(list.items.find((x) => x.key === 'https://example.org/cv').mode, 'ask');
  assert.equal(list.items.find((x) => x.key === 'https://example.org/home').mode, 'agent');
  assert.deepEqual(await keys(a, ME), ['everything']);
  assert.deepEqual(await keys(a, BOB), ['S1|https://example.org/home']);
  assert.deepEqual(await keys(a, null), []);
  // bob's question needed it: one request, asked once
  assert.equal(a.shareAsk('bob', 'Bob', 'Can I see the CV?', ['https://example.org/cv']).length, 1);
  assert.equal(a.shareAsk('bob', 'Bob', 'Again?', ['https://example.org/cv']).length, 0);
  const req = (await a.shareList()).requests[0];
  assert.equal(req.asker, 'bob');
  await a.shareAnswer(req.id, true);
  assert.deepEqual(await keys(a, BOB), ['S1|https://example.org/home', 'S2|https://example.org/cv']);
  assert.deepEqual(await keys(a, EVE), ['S1|https://example.org/home']);
  assert.equal((await a.shareList()).requests.length, 0);
  // back to the agent: open to everyone the grant allows
  await a.setShare({ 'https://example.org/cv': 'agent' });
  assert.deepEqual(await keys(a, EVE), ['S1|https://example.org/home', 'S2|https://example.org/cv']);
});

test('the setting survives a rebuild that numbers the sources again, and an address they do not hold is refused', async (t) => {
  const { a } = await agent(t);
  await a.ingest({ name: 'Person', handle: 'person', event: 'Event', sources: [src('home', 'Own page.', 'S1'), src('cv', 'CV text.', 'S2')] });
  await a.setShare({ 'https://example.org/cv': 'ask' });
  await a.ingest({ name: 'Person', handle: 'person', event: 'Event', sources: [src('cv', 'CV text again.', 'S1'), src('home', 'Own page.', 'S2')] });
  assert.deepEqual(await keys(a, BOB), ['S2|https://example.org/home']);
  await assert.rejects(a.setShare({ 'https://example.org/nope': 'ask' }), /bad share/);
  await assert.rejects(a.setShare({ 'https://example.org/cv': 'public' }), /bad share/);
});

test('a failed profile read rolls back material and sharing changes and keeps held text out of public sources', async (t) => {
  const { a, kv, storage } = await harnessAgent(t);
  const initial = { name: 'Initial', handle: 'fixture', sources: [src('home', 'Public text.', 'S1'), src('cv', 'Held text.', 'S2')] };
  await a.ingest(initial);
  await a.setShare({ 'https://example.org/cv': 'ask' });
  kv.put('digest:v2', { summary: 'Existing public summary' });
  const read = kv.get;
  const fail = new Error('injected profile storage failure');
  const visible = () => storage.sql.exec('SELECT DISTINCT source_id FROM chunks WHERE source_id NOT IN (SELECT source_id FROM held_src) ORDER BY source_id').toArray().map(r => r.source_id);
  const held = () => storage.sql.exec('SELECT source_id FROM held_src ORDER BY source_id').toArray().map(r => r.source_id);

  let profileReads = 0;
  kv.get = (key) => {
    if (key === 'profile' && ++profileReads === 2) throw fail;
    return read(key);
  };
  await assert.rejects(a.setShare({ 'https://example.org/cv': 'agent' }), error => error === fail);
  assert.equal(a.shareModes().get('https://example.org/cv'), 'ask');
  assert.deepEqual(visible(), ['S1']);
  assert.deepEqual(held(), ['S2']);
  assert.equal(kv.get('digest:v2').summary, 'Existing public summary');

  const rebuilt = { ...initial, name: 'Rebuilt', sources: [src('cv', 'Held text.', 'S1'), src('home', 'Public text.', 'S2')] };
  kv.get = (key) => {
    const value = read(key);
    if (key === 'profile' && value?.name === rebuilt.name) throw fail;
    return value;
  };
  await assert.rejects(a.ingest(rebuilt), error => error === fail);
  assert.equal((await a.profile()).name, 'Initial');
  assert.deepEqual(visible(), ['S1']);
  assert.deepEqual(held(), ['S2']);
  assert.equal(kv.get('digest:v2').summary, 'Existing public summary');

  kv.get = read;
  await a.ingest(rebuilt);
  assert.deepEqual(visible(), ['S2']);
  assert.deepEqual(held(), ['S1']);
  assert.deepEqual((await a.sourcesWhole({ others: true })).map(s => s.id), ['S2']);
});

test('profile logs count storage errors while a confirmed missing profile keeps its 404 contract', async (t) => {
  const { a, storage } = await harnessAgent(t);
  const records = [];
  setLogSink(record => records.push(record));
  t.after(() => setLogSink(record => console[record.level === 'error' ? 'error' : 'log'](record)));
  await assert.rejects(a.profile(), { status: 404 });
  assert.deepEqual(records.map(r => [r.event, r.level]), [
    ['rpc.profile.started', 'info'], ['rpc.profile.completed', 'info'],
  ]);
  records.length = 0;
  const failure = new Error('fixture read failure');
  storage.get = async () => { throw failure; };
  await assert.rejects(a.profile(), error => error === failure);
  assert.deepEqual(records.map(r => [r.event, r.level]), [
    ['rpc.profile.started', 'info'], ['rpc.profile.failed', 'error'],
  ]);
});

test('lists and whole sources for others leave held items out; a contact is an item, held until its owner opens it', async (t) => {
  const { a } = await agent(t);
  await a.ingest({ name: 'Person', handle: 'person', event: 'Event', sources: [src('home', 'Write to me at jo@example.com or +1 415 555 0134. 微信: jo_wx88', 'S1'), src('cv', 'CV text.', 'S2')] });
  await a.setShare({ 'https://example.org/cv': 'ask' });
  assert.deepEqual((await a.sourceList({ others: true })).sources.map((x) => x.id), ['S1']);
  assert.deepEqual((await a.sourceList()).sources.map((x) => x.id), ['S1', 'S2']);
  // 11-29, the user: "个人联系方式都默认 问我" — every found contact is its own item and waits for its owner's yes until
  // they set it otherwise
  const list = await a.shareList(), cs = list.items.filter((x) => x.kind === 'contact');
  assert.deepEqual(cs.map((x) => [x.contact, x.mode]).sort(), [['email', 'ask'], ['phone', 'ask'], ['wechat', 'ask']]);
  const w0 = (await a.sourcesWhole({ others: true }))[0].text;
  assert.doesNotMatch(w0, /jo@example\.com|415 555 0134|jo_wx88/);
  assert.equal(w0.match(/\(withheld\)/g).length, 3);
  // what everyone may read for summaries, voice and cards leaves them out too; opening one writes those again
  const pub = async () => a.pubRows(await a.contactHeld(null), 'SELECT text FROM (SELECT * FROM chunks WHERE source_id NOT IN (SELECT source_id FROM held_src))').map((r) => r.text).join(' ');
  assert.doesNotMatch(await pub(), /jo@example\.com|415 555 0134|jo_wx88/);
  a.ctx.storage.put('digest:v2', { summary: 'cached' });
  await a.setShare({ [cs.find((x) => x.contact === 'wechat').key]: 'agent' });
  assert.match(await pub(), /jo_wx88/);
  assert.doesNotMatch(await pub(), /jo@example\.com/);
  assert.equal(a.ctx.storage.get('digest:v2'), undefined, 'the summary is written again');
  const email = cs.find((x) => x.contact === 'email').key;
  await a.setShare(Object.fromEntries(cs.filter((x) => x.key !== email).map((x) => [x.key, 'agent'])));
  const w = await a.sourcesWhole({ others: true });
  assert.deepEqual(w.map((x) => x.id), ['S1']);
  assert.doesNotMatch(w[0].text, /jo@example\.com/);
  assert.match(w[0].text, /\(withheld\)/); assert.match(w[0].text, /415 555 0134/); assert.match(w[0].text, /jo_wx88/);
  assert.match((await a.sourcesWhole())[0].text, /jo@example\.com/, 'the owner always sees their own');
  // their yes to one person opens it to that person only
  assert.equal(a.shareAsk('bob', 'Bob', 'How do I write to you?', [email]).length, 1);
  await a.shareAnswer((await a.shareList()).requests[0].id, true);
  assert.equal((await a.contactHeld(BOB)).size, 0);
  assert.deepEqual([...await a.contactHeld(EVE)], [email]);
  // a mail sent by name (agenda.js): bob, said yes to, may have the address; eve is not, so the owner is asked once
  assert.deepEqual((await a.contactsFor('bob')).given.filter((c) => c.kind === 'email'), [{ kind: 'email', value: 'jo@example.com' }]);
  const first = await a.contactsFor('eve', 'Eve', 'an e-mail to Person');
  assert.deepEqual([first.given.some((c) => c.kind === 'email'), first.asked, first.held], [false, 1, 1]);
  assert.equal((await a.contactsFor('eve', 'Eve', 'again')).asked, 0, 'one open request per person');
  assert.deepEqual(await a.contactsFor(''), { given: [], asked: 0, held: 0 }, 'nobody signed in gets nothing');
});

test('contacts are found by format: emails, phones and messenger ids; papers, years and ids are not contacts', () => {
  const t = 'Email: a.b@uni.edu; Tel: +86 138 0013 8000; WeChat: abc_123. See doi 10.1145/3292500.3330701, arXiv 2401.12345, 2023-2024, 1,200 GPUs.';
  const f = share.findContacts(t);
  assert.deepEqual(f.map((x) => x.key).sort(), ['contact:email:a.b@uni.edu', 'contact:phone:+8613800138000', 'contact:wechat:abc_123']);
  const w = share.withheldContacts(t, new Set(['contact:phone:+8613800138000']));
  assert.doesNotMatch(w, /138 0013 8000/); assert.match(w, /a\.b@uni\.edu/); assert.match(w, /abc_123/);
  for (const k of ['10.1145/3292500.3330701', '2401.12345', '2023-2024', '1,200 GPUs']) assert.ok(w.includes(k), k);
  assert.equal(share.withheldContacts(t, new Set()), t);
});

test('every contact waits for its owner by default; seeds are checked and keyed', async () => {
  const { contactDefault, seedRows, heldContactKeys, contactKey } = await import('../../relink-relay/live/context/share.js');
  for (const c of [{ key: 'k' }, { key: 'k', material: true }, { key: 'k', seed: { status: 'confirmed' } }]) assert.equal(contactDefault(c), 'ask');
  const rows = seedRows([{ kind: 'email', value: ' Ann@X.example ', origin: 'invite', status: 'confirmed', primary: true }, { kind: 'phone', value: '12' },
    { kind: 'email', value: 'no-at' }, { kind: 'fax', value: '+1 555 000 0000' }, { kind: 'email', value: 'ann@x.example', origin: 'nowhere' }]);
  assert.deepEqual(rows, [{ key: contactKey('email', 'ann@x.example'), kind: 'email', value: 'ann@x.example', origin: 'crawl', status: 'candidate', primary: 0 }]);
  const seed = { key: 'contact:email:s@x.example', seed: { status: 'confirmed' } }, mat = { key: 'contact:email:m@x.example', material: true };
  assert.deepEqual([...heldContactKeys([seed, mat], new Map(), new Map(), 'web-a')], [seed.key, mat.key]);
  assert.deepEqual([...heldContactKeys([seed, mat], new Map([[seed.key, 'agent']]), new Map(), 'web-a')], [mat.key]);
  assert.deepEqual([...heldContactKeys([seed], new Map(), new Map([[seed.key, new Set(['web-a'])]]), 'web-a')], []);
});

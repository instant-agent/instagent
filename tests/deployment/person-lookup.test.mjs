import './log-test-context.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { agent } from './support/person-agent-harness.mjs';
import { contactKey } from '../../relink-relay/live/context/share.js';

test('live pages retain public text and apply current contact permissions', async (t) => {
  const { a, kv } = await agent(t);
  const url = 'https://example.org/profile';
  const approved = 'approved@example.org';
  const open = 'open@example.org';
  const fresh = 'fresh@example.org';
  const approvedKey = contactKey('email', approved);
  const openKey = contactKey('email', open);
  const introduction = 'I study reliable sensors.';
  await a.ingest({ handle: 'fixture', name: 'Fixture', sources: [
    { id: 'S1', label: 'Profile', url, text: `${introduction} ${approved} ${open}` },
  ] });
  await a.setShare({ [openKey]: 'agent' });
  const [request] = a.shareAsk('reader', 'Reader', 'Contact request', [approvedKey]);
  await a.shareAnswer(request.id, true);

  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(
    `<p>${introduction}</p><p>${approved}, ${open}, ${fresh}</p>`,
    { headers: { 'content-type': 'text/html' } },
  ));
  kv.put('catalog:v2', { items: [{ id: 'C1', source_id: 'S1', title: 'Profile', read: 'web', url }] });
  const read = async (gate) => (await a.lookup(url, null, gate)).text.replace(/\n +/g, '\n');
  const allow = [`S1|${url}`];
  assert.equal(await read({ self: true, allow: null }), `${introduction}\n${approved}, ${open}, ${fresh}`);
  assert.equal(await read({ allow, asker: 'reader' }), `${introduction}\n${approved}, ${open}, (withheld)`);
  assert.equal(await read({ allow, asker: 'another' }), `${introduction}\n(withheld), ${open}, (withheld)`);
  assert.equal(await read({ allow, asker: 'reader', contacts: [openKey] }), `${introduction}\n${approved}, (withheld), (withheld)`);
  assert.equal(await read({ allow, solo: true }), `${introduction}\n(withheld), (withheld), (withheld)`);
  assert.equal(await a.lookup(url, null, { allow: [] }), null);
  assert.equal(fetch.mock.callCount(), 5);

  const item = await a.lookup('item:C1', null, { allow, asker: 'reader' });
  assert.equal(item.text.replace(/\n +/g, '\n'), `${introduction}\n${approved}, ${open}, (withheld)`);
  assert.equal(fetch.mock.callCount(), 6);
});

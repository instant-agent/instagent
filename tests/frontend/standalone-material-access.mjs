// Run with the two fictional accounts from standalone-onboarding.mjs. No emails or IMs are sent.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const origin = new URL(process.env.STANDALONE_ORIGIN || 'http://localhost:8884');
assert.ok(['localhost', '127.0.0.1'].includes(origin.hostname));
const load = async name => JSON.parse(await readFile('.artifacts/standalone/test-' + name + '.json', 'utf8'));
const owner = await load('owner'), reader = await load('reader');
assert.notEqual(owner.handle, reader.handle);
const headers = user => ({ cookie: user.cookie, origin: origin.origin, 'x-andbot-request': '1', 'content-type': 'application/json' });
const self = async body => {
  const r = await fetch(new URL('/api/self', origin), { method: 'POST', headers: headers(owner), body: JSON.stringify(body) });
  assert.equal(r.status, 200);
  return r.json();
};
const text = 'Fictional grant verification. The orchard beacon codeword is MARIGOLD-47.';
const file = 'orchid-grant-test.txt';
let source = (await self({ share_list: true })).share.items.find(s => s.url === 'file:' + file);
if (!source) {
  const r = await fetch(new URL('/api/self/file?name=' + file, origin), { method: 'POST', headers: { ...headers(owner), 'content-type': 'text/plain' }, body: text });
  assert.equal(r.status, 200);
  source = (await self({ share_list: true })).share.items.find(s => s.url === 'file:' + file);
}
assert.ok(source?.source_id);
const grant = allow => self({ material_grant: { source_id: source.source_id, handle: reader.handle, allow } });
const minted = await fetch(new URL('/api/mcp-key', origin), { headers: headers(reader) });
assert.equal(minted.status, 200);
const key = new URL((await minted.json()).url).pathname.split('/').at(-1);
const ask = () => fetch(new URL('/a2a/' + owner.handle, origin), { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { parts: [{ kind: 'text', text: 'What is the exact orchard beacon codeword from the grant verification file?' }] } } }) });
await grant(false);
assert.equal((await ask()).status, 403);
try {
  const { url } = await grant(true);
  assert.equal(new URL(url).origin, origin.origin);
  assert.equal((await fetch(url)).status, 403);
  const download = await fetch(url, { headers: headers(reader) });
  assert.equal(download.status, 200);
  assert.match(await download.text(), /MARIGOLD-47/);
  const r = await ask();
  assert.equal(r.status, 200);
  const answer = await r.json();
  assert.ok(answer.result?.parts?.some(part => part.text?.includes('MARIGOLD-47')), 'shared file evidence is available to the named agent');
  await grant(false);
  assert.equal((await ask()).status, 403);
  assert.equal((await fetch(url, { headers: headers(reader) })).status, 403);
  console.log('Two local browser accounts: denied before sharing, named reader downloaded exact bytes and answered via A2A, both routes denied after revoke.');
} finally {
  await grant(false);
}

import test from 'node:test';
import assert from 'node:assert/strict';
import site from '../../relink-onepager/neurips-site/worker.js';

// 11-25: Mutual never loaded in a real browser: a same-origin GET carries no Origin header, and the relay's /conn checks it
const run = async (headers) => {
  let seen = null;
  const env = { RELAY: { fetch: (r) => { seen = r; return new Response('{}', { headers: { 'content-type': 'application/json' } }); } }, ASSETS: { fetch: () => new Response('') } };
  const ctx = { waitUntil() {} };
  await site.fetch(new Request('https://www.neu.rip/api/conn', { headers: { 'x-andbot-request': '1', ...headers } }), env, ctx);
  return seen;
};

test('a same-origin GET to /api goes on with the page origin', async () => {
  const r = await run({ 'sec-fetch-site': 'same-origin' });
  assert.ok(r, 'forwarded');
  assert.equal(r.headers.get('origin'), 'https://www.neu.rip');
});

test('nothing is added when the browser does not say same-origin, and a sent Origin is kept', async () => {
  assert.equal((await run({ 'sec-fetch-site': 'cross-site' })).headers.get('origin'), null);
  assert.equal((await run({})).headers.get('origin'), null);
  assert.equal((await run({ 'sec-fetch-site': 'same-origin', origin: 'https://evil.example' })).headers.get('origin'), 'https://evil.example');
});

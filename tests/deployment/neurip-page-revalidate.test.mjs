// An unchanged page returns 304 to a conditional request.
import test from 'node:test';
import assert from 'node:assert/strict';
import site from '../../relink-onepager/neurips-site/worker.js';

const ctx = { waitUntil() {} };
const envOf = (etag, seen = []) => ({
  ASSETS: { fetch: (r) => { seen.push(r); return new Response('<html><head></head><body>page</body></html>', { headers: { etag } }); } },
});
const get = (env, url, headers = {}) => site.fetch(new Request(url, { headers }), env, ctx);

test('the page comes with a tag and is checked on every visit', async () => {
  const r = await get(envOf('"aaa111"'), 'http://localhost/?app=1');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'private, no-cache');
  assert.match(r.headers.get('etag'), /^W\/"aaa111\.personal\.[0-9a-z]+\.www\.neu\.rip"$/);
  assert.match(await r.text(), /page/);
});

test('the same tag back is a 304 with no body', async () => {
  const env = envOf('"aaa111"');
  const tag = (await get(env, 'http://localhost/?app=1')).headers.get('etag');
  const r = await get(env, 'http://localhost/?app=1', { 'if-none-match': tag });
  assert.equal(r.status, 304);
  assert.equal(await r.text(), '');
  assert.equal(r.headers.get('etag'), tag);
});

test('a release (another asset tag) or another address is the whole page again', async () => {
  const tag = (await get(envOf('"aaa111"'), 'http://localhost/?app=1')).headers.get('etag');
  assert.equal((await get(envOf('"bbb222"'), 'http://localhost/?app=1', { 'if-none-match': tag })).status, 200);
});

test("the browser's conditional headers are not passed to the assets, whose 304 would be an empty page", async () => {
  const seen = [];
  const r = await get(envOf('"aaa111"', seen), 'http://localhost/?app=1', { 'if-none-match': '"aaa111"', 'if-modified-since': 'Fri, 27 Nov 2026 00:00:00 GMT' });
  assert.equal(r.status, 200);
  assert.equal(seen[0].headers.get('if-none-match'), null);
  assert.equal(seen[0].headers.get('if-modified-since'), null);
});

test('with no asset tag the page is not kept, as before', async () => {
  const r = await get({ ASSETS: { fetch: () => new Response('<html><head></head></html>') } }, 'http://localhost/?app=1');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.headers.get('etag'), null);
});

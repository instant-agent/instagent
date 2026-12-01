import test from 'node:test';
import assert from 'node:assert/strict';
import { wxkfImage, wxkfMedia } from '../../relink-relay/live/instant/wxkf.js';
import { localWxkf } from './support/wxkf.mjs';

test('an expired upload token is refreshed once, and subsequent sends reuse the accepted image ID', async (t) => {
  const bytes = Uint8Array.from([255, 216, 255, 217]);
  const { env, data, calls, writes } = await localWxkf(t, ({ path, query }) => {
    if (path === 'gettoken') return { access_token: 'replacement', expires_in: 3600 };
    assert.equal(path, 'media/upload');
    assert.equal(query.get('type'), 'image');
    return query.get('access_token') === 'replacement' ? { media_id: 'fixture-image' } : { errcode: 42001 };
  });
  data.set('fixture-photo', bytes.buffer);
  assert.equal(await wxkfImage(env, 'fixture-photo'), 'fixture-image');
  assert.equal(await wxkfImage(env, 'fixture-photo'), 'fixture-image');
  assert.deepEqual(calls.map(({ path }) => path), ['media/upload', 'gettoken', 'media/upload']);
  const { body, headers } = calls[2];
  const boundary = headers['Content-Type'].match(/^multipart\/form-data; boundary=(\S+)$/)[1];
  const encoded = Buffer.from(body).toString('latin1');
  assert.ok(encoded.startsWith(`--${boundary}\r\n`));
  assert.ok(encoded.includes('filename="card.jpg"; filelength=4\r\nContent-Type: image/jpeg\r\n\r\n' + Buffer.from(bytes).toString('latin1')));
  assert.ok(encoded.endsWith(`\r\n--${boundary}--\r\n`));
  assert.deepEqual(writes.map(({ key, options }) => [key, options.expirationTtl]), [
    ['wxkf:at', 3300], ['wxkf:media:fixture-photo', 2 * 86400],
  ]);
});

test('incoming images keep their original bytes and typed KV metadata under the existing attachment reference', async (t) => {
  const bytes = Uint8Array.from([255, 216, 255, 217]);
  const { env, data, calls, writes } = await localWxkf(t, ({ path, query }) => {
    if (path === 'gettoken') return { access_token: 'replacement', expires_in: 3600 };
    assert.equal(path, 'media/get');
    assert.equal(query.get('media_id'), 'fixture/id');
    return query.get('access_token') === 'replacement'
      ? new Response(bytes, { headers: { 'content-type': 'image/jpeg; charset=binary' } })
      : Response.json({ errcode: 40014 });
  });
  assert.equal(await wxkfMedia(env, 'fixture/id', 'fixture!msg'), 'kv:wxkfimg:fixturemsg');
  assert.deepEqual(calls.map(({ path }) => path), ['media/get', 'gettoken', 'media/get']);
  assert.deepEqual(new Uint8Array(data.get('wxkfimg:fixturemsg')), bytes);
  assert.deepEqual(writes.at(-1), { key: 'wxkfimg:fixturemsg', options: { expirationTtl: 86400, metadata: { type: 'image/jpeg' } } });
});

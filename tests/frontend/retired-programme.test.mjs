import assert from 'node:assert/strict';
import test from 'node:test';
import site from '../../relink-onepager/neurips-site/worker.js';

test('the personal site does not consult an old public programme binding', async () => {
  let reads = 0;
  const env = { INTERCONTEXT_NETWORK: 'off', PC: { prepare() { reads++; } } };
  for (const path of ['/pc/sessions', '/pc/topics', '/pc/papers', '/pc/paper/1']) {
    const response = await site.fetch(new Request(`http://localhost:8884${path}`), env, {});
    assert.equal(response.status, 404);
  }
  assert.equal(reads, 0);
});

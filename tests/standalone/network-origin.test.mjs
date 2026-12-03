import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { bindNetworkOrigin } from '../../scripts/standalone/network-origin.mjs';

test('an existing access token cannot change origin after restarting the launcher', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'standalone-network-origin-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const secret = 'fictional-local-installation-secret';
  const token = 'fictional-token-one';
  const first = 'https://network.example';
  const second = 'https://other.example';
  assert.equal(bindNetworkOrigin(directory, secret, first, ''), null);
  assert.equal(bindNetworkOrigin(directory, secret, `${first}/not-an-origin`, token), null);
  assert.deepEqual(await readdir(directory), []);
  assert.deepEqual(bindNetworkOrigin(directory, secret, first, token), { origin: first, token });
  assert.equal(bindNetworkOrigin(directory, secret, second, token), null);
  assert.deepEqual(bindNetworkOrigin(directory, secret, `${first}/`, token), { origin: first, token });
  const [filename] = await readdir(directory);
  const stored = await readFile(join(directory, filename));
  assert.match(filename, /^[0-9a-f]{64}$/);
  assert.equal(stored.length, 32);
  assert.ok(!stored.includes(token));
  assert.deepEqual(bindNetworkOrigin(directory, secret, second, 'fictional-token-two'), {
    origin: second, token: 'fictional-token-two',
  });
});

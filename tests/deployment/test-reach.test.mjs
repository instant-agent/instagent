import test from 'node:test';
import assert from 'node:assert/strict';
import { invoke } from './remaining-route-fixture.mjs';
test('local operator notice uses the personal sender; staging sends nothing', async () => {
  const contact = '+15550100001', text = 'Fixture notice';
  for (const environment of ['local', 'staging']) {
    const calls = [];
    const response = await invoke('/admin/notify', 'POST', { contact, text }, {
      env: { RELAY_ENV: environment, PROD: { fetch: () => assert.fail('legacy outbound') } },
      FINDER: 'fixture-finder',
      doStub: (_, name) => ({ nudgeArm: async () => {}, send: async (...args) => {
        assert.equal(name, contact);
        calls.push(args);
        return 'fixture-message';
      } }),
    });
    assert.equal(response.status, environment === 'local' ? 200 : 409);
    assert.deepEqual(calls, environment === 'local' ? [[contact, text, 'fixture-finder']] : []);
  }
});

test('local web notices use the personal notice entrypoint', async () => {
  const contact = 'web-fixture', text = 'Fixture notice';
  const run = stub => invoke('/admin/notify', 'POST', { contact, text }, {
    env: { RELAY_ENV: 'local' },
    doStub: (_, name) => { assert.equal(name, contact + '|enam'); return { nudgeArm: async () => {}, ...stub }; },
  });
  const sent = await run({ operatorNotice: async (...args) => {
    assert.deepEqual(args, [contact, text]);
    return 'feishu';
  } });
  assert.deepEqual(await sent.json(), { ok: true, via: 'feishu' });
  const unavailable = await run({ operatorPrivateNotice: () => assert.fail('unexpected staging entrypoint') });
  assert.equal(unavailable.status, 503);
});

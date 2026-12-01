import test from 'node:test';
import assert from 'node:assert/strict';
import { invoke } from './remaining-route-fixture.mjs';
import { NOT_IN_TEST, operatorLoopAllowed, operatorWebNoticeAllowed } from '../../relink-relay/live/instant/test-reach.js';

const contact = '+15550100001', media = ['https://fixture.example/photo.jpg'];
function staging(answer, record = () => {}) {
  return { RELAY_ENV: 'staging', TESTENV_KEY: 'fixture-key', PROD: { async fetch(request) {
    record(await request.json());
    if (answer instanceof Error) throw answer;
    return Response.json({ bound: answer });
  } } };
}

test('operator sends require an explicit production answer for the actual recipient on staging', async () => {
  assert.equal(await operatorLoopAllowed({ RELAY_ENV: 'production' }, contact), true);
  const checks = [];
  assert.equal(await operatorLoopAllowed(staging(true, x => checks.push(x)), contact), true);
  const formatted = '+1 (555) 010-0001';
  assert.equal(await operatorLoopAllowed(staging(true, x => checks.push(x)), formatted), true);
  assert.deepEqual(checks, [{ kind: 'loop', who: contact }, { kind: 'loop', who: formatted }]);
  for (const answer of [false, 'true', undefined, new Error('production unreachable')]) {
    assert.equal(await operatorLoopAllowed(staging(answer), contact), false);
  }
  assert.equal(await operatorLoopAllowed(staging(true, () => assert.fail('not a private recipient')), 'fixture-group'), false);
});

test('staging raw sends check production instead of using an older object authorization method', async () => {
  const text = 'Fixture notice';
  const cases = [
    ['/admin/notify', { contact, text }, [contact, text, 'fixture-finder']],
    ['/admin/sendtest', { contact, text, media }, [contact, text, 'fixture-finder', media]],
  ];
  for (const [path, body, args] of cases) {
    for (const bound of [false, true]) {
      const calls = [];
      const response = await invoke(path, 'POST', body, {
        env: staging(bound, request => calls.push(['check', request])), FINDER: 'fixture-finder',
        connThread: () => assert.fail('raw check cannot use legacy testBound'),
        doStub: (_, name) => ({ send: async (...sent) => { assert.equal(name, contact); calls.push(['send', ...sent]); return 'fixture-message'; } }),
      });
      assert.equal(response.status, bound ? 200 : 409, path);
      assert.deepEqual(calls, [['check', { kind: 'loop', who: contact }], ...(bound ? [['send', ...args]] : [])]);
      if (!bound) assert.deepEqual(await response.json(), NOT_IN_TEST);
    }
  }
});

test('staging match pictures require the new RPC before rendering and use its checked send RPC', async () => {
  const path = '/admin/matchpics/' + encodeURIComponent(contact), env = staging(true), calls = [];
  const legacy = {
    testBound: () => assert.fail('legacy testBound is permissive'),
    loopMedia: () => assert.fail('legacy loopMedia can send without checking'),
    matchPics: () => assert.fail('deny before rendering'),
  };
  const denied = await invoke(path, 'POST', { send: true }, { env, connThread: () => legacy });
  assert.equal(denied.status, 409);
  assert.deepEqual(await denied.json(), NOT_IN_TEST);
  const current = { ...legacy,
    operatorLoopMediaAllowed: async () => { calls.push('check'); return true; },
    matchPics: async (c, _, send) => { assert.equal(c, contact); calls.push('render'); return send(media); },
    operatorLoopMedia: async files => { assert.deepEqual(files, media); calls.push('send'); return { ok: true }; },
  };
  assert.deepEqual(await (await invoke(path, 'POST', { send: true }, { env, connThread: () => current })).json(), { ok: true });
  assert.deepEqual(calls, ['check', 'render', 'send']);
});

test('staging web notices verify the actual WeChat recipient and decline group or unknown destinations', async () => {
  const checks = [], env = staging(true, request => checks.push(request)), who = { kind: 'wxkf', id: 'member' };
  for (const me of [null, { ch: 'feishu', chat: 'group' }, { ch: 'dingtalk', chat: 'group' }, { ch: 'wxkf', chat: 'account|other' }]) {
    assert.equal(await operatorWebNoticeAllowed(env, me, who), false);
  }
  assert.deepEqual(checks, []);
  assert.equal(await operatorWebNoticeAllowed(env, { ch: 'wxkf', chat: 'account|member' }, who), true);
  assert.equal(await operatorWebNoticeAllowed(env, { ch: 'feishu', chat: 'private', privateUser: 'member' }, { kind: 'feishu', id: 'member' }), true);
  assert.equal(await operatorWebNoticeAllowed(env, { ch: 'dingtalk', chat: 'group' }, { kind: 'dingtalk', id: 'member' }, { p2p: false, staff: 'member' }), false);
  assert.equal(await operatorWebNoticeAllowed(env, { ch: 'dingtalk', chat: 'private' }, { kind: 'dingtalk', id: 'member' }, { p2p: true, staff: 'member' }), true);
  assert.deepEqual(checks, [{ kind: 'wxkf', who: 'member' }, { kind: 'feishu', who: 'member' }, { kind: 'dingtalk', who: 'member' }]);
  const web = 'web-fixture', text = 'Fixture notice';
  const denied = await invoke('/admin/notify', 'POST', { contact: web, text }, {
    env,
    doStub: (_, name) => {
      assert.equal(name, web + '|enam');
      return { operatorPrivateNotice: async (...args) => {
        assert.deepEqual(args, [web, text]);
        return 'not_in_test';
      } };
    },
  });
  assert.equal(denied.status, 409);
  for (const stub of [{ operatorNotice: () => assert.fail('unsafe legacy fallback') }, { operatorPrivateNotice: async () => 'not_sent' }]) {
    const res = await invoke('/admin/notify', 'POST', { contact: web, text }, { env, doStub: () => stub });
    assert.equal(res.status, 503);
  }
});

test('staging allows inspecting or rendering match pictures without sending', async () => {
  const env = staging(false), path = '/admin/matchpics/fixture';
  const deps = { env, connThread: () => ({
    matchPics: async (_, options, render) => ({ ...options, media: await render(media) }),
    matchPicsLog: async () => ({ media }),
  }) };
  assert.deepEqual(await (await invoke(path, 'GET', undefined, deps)).json(), { media });
  assert.deepEqual(await (await invoke(path, 'POST', { people: ['fixture'] }, deps)).json(), { people: ['fixture'], media });
});

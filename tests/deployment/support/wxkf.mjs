import assert from 'node:assert/strict';
import { handlesLoad } from '../../../relink-relay/live/handles.js';

export async function localWxkf(t, reply = () => ({})) {
  const data = new Map([['wxkf:at', 'fixture-token'], ['handles', JSON.stringify({ shown: { tester: 'display-name' } })]]);
  const calls = [];
  const writes = [];
  const env = {
    WXKF_API_BASE: 'https://wxkf.fixture.test', WXKF_PROXY_KEY: 'fixture-proxy',
    WXKF_CORPID: 'fixture-corp', WXKF_SECRET: 'fixture-secret',
    RL: {
      get: async (key, type) => {
        const value = data.get(key);
        return value == null ? null : type === 'json' ? JSON.parse(value) : value;
      },
      put: async (key, value, options) => { data.set(key, value); writes.push({ key, options }); },
      delete: async (key) => data.delete(key),
    },
  };
  t.mock.method(globalThis, 'fetch', async (address, options) => {
    const url = new URL(address);
    assert.equal(url.origin, env.WXKF_API_BASE);
    assert.equal(options.headers['x-proxy-key'], 'fixture-proxy');
    const call = { path: url.pathname.slice('/cgi-bin/'.length), query: url.searchParams,
      body: typeof options.body === 'string' ? JSON.parse(options.body) : options.body, headers: options.headers };
    calls.push(call);
    const result = await reply(call);
    return result instanceof Response ? result : Response.json(result);
  });
  await handlesLoad(env, true);
  return { env, data, calls, writes, chat: 'fixture-kf|fixture-user', who: 'fixture-user' };
}

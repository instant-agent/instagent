import assert from 'node:assert/strict';

export function webReplyScenario() {
  let owner, visitor;

  async function post(runtime, path, cookie, body = {}) {
    const headers = { origin: 'https://lab.and.bot', 'x-andbot-request': '1', 'content-type': 'application/json' };
    if (cookie) headers.cookie = cookie;
    const response = await runtime.dispatchFetch('https://relay.and.bot' + path, {
      method: 'POST', headers, body: JSON.stringify(body),
    });
    assert.equal(response.status, 200, path);
    return response;
  }

  async function browserSession(runtime) {
    const response = await post(runtime, '/identity/session');
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    return cookie;
  }

  async function disconnect(runtime, question) {
    const response = await post(runtime, '/chat', owner, { text: question, stream: true });
    assert.deepEqual(await response.json(), { type: 'ack' });
  }

  async function recover(runtime, expected) {
    const read = async cookie => (await post(runtime, '/held', cookie)).json();
    assert.deepEqual(await read(visitor), {});
    assert.deepEqual(await read(owner), { text: expected });
    assert.deepEqual(await read(owner), {});
  }

  return {
    async baseline(runtime) {
      owner = await browserSession(runtime);
      visitor = await browserSession(runtime);
      assert.notEqual(owner, visitor);
      await disconnect(runtime, 'first question');
    },
    async upgrade(runtime) {
      await recover(runtime, 'Fixture answer to first question');
      await disconnect(runtime, 'second question');
    },
    async rollback(runtime) {
      await recover(runtime, 'Fixture answer to second question');
    },
  };
}

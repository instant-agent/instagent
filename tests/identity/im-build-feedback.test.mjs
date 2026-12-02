import * as logging from '../../relink-relay/live/observability.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// Exercise the actual bundled handler, isolating only transport and storage.
const source = await readFile(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
const start = source.indexOf('async function wxkfJoinTurn(');
const end = source.indexOf('__name(wxkfJoinTurn', start);
assert.ok(start >= 0 && end > start);
async function run(result) {
  const values = new Map([['node', 'event'], ['wxkf:join', { step: 'about', name: 'Alice', n: 1 }]]);
  const replies = [];
  const context = vm.createContext({ ...logging, boundarySpan: logging.logSpan, projectLog: logging.createLogger("fixture", "vm"),
    Date, console: { error() {} },
    wxkfJoinCall: async () => result,
    wxkfSend: async (_env, _chat, text) => replies.push(text),
    wxkfMenu: async (_env, _chat, text) => replies.push(text),
  });
  vm.runInContext(source.slice(start, end), context);
  await context.wxkfJoinTurn({}, {
    get: async key => values.get(key), put: async (key, value) => values.set(key, value), delete: async key => values.delete(key),
  }, { contact: 'web-test123', im: { chat: {} } }, 'jdone');
  return { values, replies };
}

test('IM material/build failures preserve the flow and report failure instead of promising completion', async () => {
  for (const error of ['materials_failed', 'build_failed']) {
    const { values, replies } = await run({ error });
    assert.ok(values.has('wxkf:join'));
    assert.match(replies[0], /失败|未完成/);
    assert.match(replies[0], /资料已保留/);
    assert.doesNotMatch(replies[0], /会尽快建好|正在.*建/);
  }
});

test('IM uncertain responses retain the flow and offer an idempotent status check', async () => {
  const { values, replies } = await run({ error: 'service_unavailable' });
  assert.ok(values.has('wxkf:join'));
  assert.match(replies[0], /未能确认结果.*核对状态/);
});

test('IM completed-with-warnings responds as created and retains the warning feedback', async () => {
  const { values, replies } = await run({ ok: true, already: true, handle: 'alice', state: 'warnings' });
  assert.equal(values.has('wxkf:join'), false);
  assert.match(replies[0], /已经建好了.*@alice/);
  assert.match(replies[0], /非关键步骤未完成/);
});

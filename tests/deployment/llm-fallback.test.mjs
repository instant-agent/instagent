import test from 'node:test';
import assert from 'node:assert/strict';
import { llm, llmStream } from '../../relink-relay/live/model-client.js';
import { setImmediate as nextTurn } from 'node:timers/promises';

function env({ sonnet, glm, ai = 'llama says' }) {
  const calls = [];
  return {
    calls,
    SONNET_VIA: 'bedrock',
    BIO_LLM: { chat: async (req) => { calls.push(req.model); return req.model === 'z-ai/glm-5.3' ? glm : sonnet; } },
    AI: { run: async () => { calls.push('llama'); return { response: ai }; } }
  };
}
const msgs = [{ role: 'user', content: 'hi' }];
const refused = { ok: false, status: 403, error: 'provider Terms Of Service', text: '' };

test('a failed Sonnet call is answered by GLM 5.3, not Llama', async () => {
  const e = env({ sonnet: refused, glm: { ok: true, status: 200, text: 'glm says' } });
  assert.equal(await llm(e, msgs, 700), 'glm says');
  assert.deepEqual(e.calls, ['anthropic/claude-sonnet-5.5', 'z-ai/glm-5.3']);
});

test('GLM gets room for its reasoning on top of the caller budget', async () => {
  const sent = [];
  const e = env({ sonnet: refused, glm: { ok: true, status: 200, text: 'ok' } });
  const chat = e.BIO_LLM.chat;
  e.BIO_LLM.chat = async (req) => { sent.push(req); return chat(req); };
  await llm(e, msgs, 700);
  assert.equal(sent[1].max_tokens, 2700);
});

test('Llama stays the last resort when GLM fails too', async () => {
  const e = env({ sonnet: refused, glm: { ok: false, status: 502, text: '' } });
  assert.equal(await llm(e, msgs, 700), 'llama says');
  assert.deepEqual(e.calls, ['anthropic/claude-sonnet-5.5', 'z-ai/glm-5.3', 'llama']);
});

test('answers about a person still fail rather than fall back', async () => {
  const e = env({ sonnet: refused, glm: { ok: true, status: 200, text: 'glm says' } });
  await assert.rejects(llm(e, msgs, 700, true), /strict/);
  assert.deepEqual(e.calls, ['anthropic/claude-sonnet-5.5']);
});

test('without the Bio binding a strict Bio model never sends the prompt to a direct provider', async (t) => {
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    requests++;
    return Response.json({ choices: [{ message: { content: 'wrong route' } }] });
  });
  const e = { OPENROUTER_API_KEY: 'fixture', AI: { run: () => assert.fail('unexpected fallback') } };
  await assert.rejects(llmStream(e, msgs, 700, undefined, true, 'anthropic/claude-haiku-5.5'), /strict/);
  assert.equal(requests, 0);
});

test('a model comparison (exact) never answers with another model', async () => {
  const e = env({ sonnet: refused, glm: { ok: true, status: 200, text: 'glm says' } });
  await assert.rejects(llm(e, msgs, 700, false, 'anthropic/claude-sonnet-5.5', true), /llm unavailable/);
  assert.deepEqual(e.calls, ['anthropic/claude-sonnet-5.5']);
});

test('GLM itself failing does not fall back to GLM again', async () => {
  const e = env({ sonnet: refused, glm: { ok: false, status: 400, text: '' } });
  assert.equal(await llm(e, msgs, 700, false, 'z-ai/glm-5.3'), 'llama says');
  assert.deepEqual(e.calls, ['z-ai/glm-5.3', 'llama']);
});

test('an empty model reply followed by a silent stream releases the reader and reaches the fallback', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  const e = env({ sonnet: { ok: true, text: '' }, glm: { ok: true, text: 'recovered' } });
  let controller, cancelled = 0;
  e.BIO_LLM.chatStream = async () => new ReadableStream({
    start(c) { controller = c; },
    cancel() { cancelled++; },
  });
  const reply = llm(e, msgs);
  await nextTurn();
  t.mock.timers.tick(40000);
  await nextTurn();
  try {
    assert.equal(cancelled, 1);
    assert.equal(await reply, 'recovered');
    assert.deepEqual(e.calls, ['anthropic/claude-sonnet-5.5', 'z-ai/glm-5.3']);
  } finally {
    if (!cancelled) controller.close();
    await reply;
  }
});

test('a stream that keeps producing chunks still stops at the total read deadline', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  const e = env({ sonnet: { ok: true, text: '<END>' } });
  const bytes = new TextEncoder().encode('word ');
  let controller, cancelled = 0;
  e.BIO_LLM.chatStream = async () => new ReadableStream({
    start(c) { controller = c; c.enqueue(bytes); },
    cancel() { cancelled++; },
  });
  const reply = llmStream(e, msgs, 700);
  await nextTurn();
  for (const interval of [20000, 20000, 20000, 20000, 20000, 19900, 100]) {
    t.mock.timers.tick(interval);
    await nextTurn();
    if (cancelled) break;
    controller.enqueue(bytes);
    await nextTurn();
  }
  try {
    assert.equal(cancelled, 1);
    assert.match(await reply, /^word/);
    assert.equal(e.calls.length, 1, 'one continuation of the partial answer');
  } finally {
    if (!cancelled) controller.close();
    await reply;
  }
});

test('a failed stream keeps the selected person model when retrying in strict mode', async () => {
  const model = 'anthropic/claude-haiku-5.5';
  const e = env({ sonnet: { ok: true, text: 'answer' } });
  e.BIO_LLM.chatStream = async () => { throw new Error('stream unavailable'); };
  assert.equal(await llmStream(e, msgs, 700, undefined, true, model), 'answer');
  assert.deepEqual(e.calls, [model]);
});

test('a stream received after opening timed out is cancelled without interrupting the same-model reply', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  const e = env({ sonnet: { ok: true, text: 'complete' } });
  const opening = Promise.withResolvers();
  let cancelled = 0;
  e.BIO_LLM.chatStream = () => opening.promise;
  const result = llmStream(e, msgs, 700, undefined, true);
  await nextTurn();
  t.mock.timers.tick(30000);
  assert.equal(await result, 'complete');
  opening.resolve(new ReadableStream({ cancel() { cancelled++; } }));
  await nextTurn();
  assert.equal(cancelled, 1);
});

test('normal streaming preserves split UTF-8 characters and hides the finish marker', async () => {
  const e = env({}), updates = [], bytes = new TextEncoder().encode('你好。\0END:stop');
  e.BIO_LLM.chatStream = async () => new ReadableStream({ start(c) {
    for (const byte of bytes) c.enqueue(Uint8Array.of(byte));
    c.close();
  } });
  assert.equal(await llmStream(e, msgs, 700, (s, done) => updates.push([s, done])), '你好。');
  assert.ok(updates.every(([s]) => !s.includes('\0') && !s.includes('�')));
  assert.deepEqual(updates.at(-1), ['你好。', true]);
  assert.deepEqual(e.calls, []);
});

test('Qwen4 retained by the Bio gateway still uses its streaming route', async () => {
  const model = 'qwen/qwen4-max', e = env({});
  e.BIO_LLM.chatStream = async request => {
    assert.equal(request.model, model);
    return new Response('ok.\0END:stop').body;
  };
  assert.equal(await llmStream(e, msgs, 700, undefined, true, model), 'ok.');
  assert.deepEqual(e.calls, []);
});

test('a direct model request aborts even when headers arrived and the response body stalls', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  const body = Promise.withResolvers(), arrived = Promise.withResolvers();
  let signal;
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    signal = init.signal;
    signal?.addEventListener('abort', () => body.reject(signal.reason), { once: true });
    return { ok: true, json() { arrived.resolve(); return body.promise; } };
  });
  const outcome = llm({ OPENROUTER_API_KEY: 'fixture' }, msgs, 700, true, 'fixture/selected').catch(error => error);
  await arrived.promise;
  t.mock.timers.tick(90000);
  try {
    assert.equal(signal?.aborted, true);
    assert.match((await outcome).message, /timed out/i);
  } finally {
    body.resolve({ choices: [{ message: { content: 'fixture' } }] });
    await outcome;
  }
});

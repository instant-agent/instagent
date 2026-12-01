import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handlesNow, handlesSet } from '../../relink-relay/live/handles.js';
import { streamWebChat } from '../../relink-relay/live/instant/web-chat-stream.js';

function stream(options) {
  let work;
  const missed = [], errors = [];
  const response = streamWebChat({ waitUntil(promise) { work = promise; } }, {
    text: 'Example question', staging: false, headers: { 'access-control-allow-origin': '*' },
    onMissedReply: async reply => { missed.push(reply); },
    onError: async error => { errors.push(error); },
    ...options,
  });
  return { response, work, missed, errors };
}

async function frames({ response, work }) {
  const body = await response.text();
  await work;
  assert.ok(body.endsWith('\n'));
  return body.trimEnd().split('\n').map(line => JSON.parse(line));
}

test('the page sees display names, ordered paragraphs, the final reply, and its staging trace', async (t) => {
  const previous = handlesNow();
  t.after(() => handlesSet(previous));
  handlesSet({ shown: { oldname: 'newname' }, byShown: { newname: 'oldname' } });
  t.mock.method(Date, 'now', () => 1020);
  const turn = stream({ staging: true, run: async (part, status) => {
    await status('Looking for @oldname');
    await part('Found @oldname');
    await part('Second paragraph');
    return {
      reply: 'Ask @oldname', to: 'oldname', message_id: 'fixture', parts: 2, apps: true,
      about: { handle: 'oldname', name: 'A'.repeat(81) },
      layer: 'model', decision: { action: 'find' },
      trace: { at: 'fixture-time', said: 'Find a speaker', as: 'guest', t0: 1000, steps: ['find'] },
    };
  } });
  assert.equal(turn.response.headers.get('content-type'), 'application/x-ndjson; charset=utf-8');
  assert.equal(turn.response.headers.get('cache-control'), 'no-cache, no-transform');
  assert.equal(turn.response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(turn.response.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(await frames(turn), [
    { type: 'ack' }, { type: 'status', text: 'Looking for @newname' },
    { type: 'part', text: 'Found @newname' }, { type: 'part', text: 'Second paragraph' },
    { type: 'reply', reply: 'Ask @newname', to: 'newname', message_id: 'fixture', parts: 2, apps: true,
      about: { handle: 'newname', name: 'A'.repeat(80) } },
    { type: 'trace', at: 'fixture-time', said: 'Find a speaker', as: 'guest',
      exit: { layer: 'model', action: 'find', to: 'newname' }, parts: 2, total_ms: 20,
      steps: ['find'], held: [], judge: null, jev: null, find: null },
  ]);
  assert.deepEqual(turn.missed, []);
  assert.deepEqual(turn.errors, []);
});

test('a person with missing display fields keeps the public reply shape', async () => {
  const turn = stream({ run: async () => ({ reply: 'Answer', about: {} }) });
  assert.deepEqual(await frames(turn), [
    { type: 'ack' }, { type: 'reply', reply: 'Answer', parts: 0, about: { handle: null, name: '' } },
  ]);
});

test('a failure after status alone retries once and production omits the trace', async (t) => {
  t.mock.method(console, 'error', () => {});
  let attempts = 0;
  const turn = stream({ run: async (part, status) => {
    if (++attempts === 1) { await status('Searching'); throw new Error('fixture unavailable'); }
    return { reply: 'Found it', trace: { said: 'not public' } };
  } });
  assert.deepEqual(await frames(turn), [
    { type: 'ack' }, { type: 'status', text: 'Searching' }, { type: 'reply', reply: 'Found it', parts: 0 },
  ]);
  assert.equal(attempts, 2);
  assert.deepEqual(turn.errors, []);
});

test('a turn failing after a paragraph keeps it once; two failures before any paragraph also close the stream', async (t) => {
  t.mock.method(console, 'error', () => {});
  const failure = new Error('internal fixture error');
  for (const partial of [true, false]) {
    let attempts = 0;
    const turn = stream({ text: '找人', run: async part => {
      attempts++;
      if (partial) await part('第一段');
      throw failure;
    } });
    assert.deepEqual(await frames(turn), [
      { type: 'ack' }, ...(partial ? [{ type: 'part', text: '第一段' }] : []),
      { type: 'part', text: '这次没答上来，稍后再问一次就好。' }, { type: 'error', error: 'turn_failed' },
    ]);
    assert.equal(attempts, partial ? 1 : 2);
    assert.deepEqual(turn.errors, [failure]);
  }
});

test('an empty turn supplies one actionable paragraph in the language of the question', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const [text, fallback] of [
    ['Any news?', "I didn't get an answer for that one; please ask again."], ['有什么新消息？', '这次没拿到回答，再问一次就好。'],
  ]) {
    assert.deepEqual(await frames(stream({ text, run: async () => ({ reply: '' }) })), [
      { type: 'ack' }, { type: 'part', text: fallback }, { type: 'reply', reply: '', parts: 0 },
    ]);
  }
});

test('a waiting page gets a heartbeat; leaving it lets the turn finish and saves the missed reply once', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  t.mock.method(Date, 'now', () => 4000);
  const resume = Promise.withResolvers();
  const turn = stream({ run: async part => {
    await resume.promise;
    await part('First paragraph');
    await part('Second paragraph');
    return { reply: 'The full answer' };
  } });
  assert.ok(turn.work instanceof Promise, 'the worker keeps processing after the HTTP response');
  const reader = turn.response.body.getReader();
  const read = async () => JSON.parse(new TextDecoder().decode((await reader.read()).value));
  assert.deepEqual(await read(), { type: 'ack' });
  t.mock.timers.tick(4000);
  assert.deepEqual(await read(), { type: 'ping', t: 4000 });
  await reader.cancel();
  resume.resolve();
  await turn.work;
  assert.deepEqual(turn.missed, ['The full answer']);
  assert.deepEqual(turn.errors, []);
});

test('the existing feed and inbox expose the missed reply on return', () => {
  const pulse = readFileSync(new URL('../../relink-relay/live/pulse.js', import.meta.url), 'utf8');
  const src = readFileSync(new URL('../../relink-relay/live/index.js', import.meta.url), 'utf8');
  assert.match(pulse, /if\(r\.kind==='out'&&r\.gone\)return esc\('↳ 没等到回复就离开了/);
  assert.match(src, /for \(const m of inbox\) \{ if \(m\.match\) continue;/);
});

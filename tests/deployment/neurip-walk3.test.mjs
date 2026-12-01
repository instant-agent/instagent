// neu.rip, testing's walk on 193a11f7 (11-27): an open thread follows replies, a message sent during a turn goes after it, 
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
test('only an open single conversation on a visible page polls its thread', () => {
  const start = page.indexOf('  // an open thread follows');
  const calls = [];
  let tick;
  const context = {
    PERSON: null,
    document: { visibilityState: 'visible' },
    thrLoad: handle => calls.push(handle),
    setInterval(callback, delay) { tick = callback; assert.equal(delay, 4000); },
  };
  vm.runInNewContext(page.slice(start, page.indexOf('  function thrHtml(', start)), context);
  tick();
  const thread = { dataset: { thr: 'fixture-peer' } };
  context.PERSON = { sheet: { querySelector: selector => selector === '[data-thr]' ? thread : null } };
  context.document.visibilityState = 'hidden';
  tick();
  context.document.visibilityState = 'visible';
  context.PERSON.sheet.inert = true;
  tick();
  context.PERSON.sheet.inert = false;
  tick();
  context.PERSON = null;
  tick();
  assert.deepEqual(calls, ['fixture-peer']);
});
test('the first send shows immediately and a second send waits through account preparation', async () => {
  const claim = Promise.withResolvers();
  const intro = Promise.withResolvers();
  const sent = [], bubbles = [], replies = [], timers = [];
  let confirmed = false, preparing = false, pending = false;
  const q = { value: 'First message', focus() {} };
  const send = {};
  const from = page.indexOf("  var busy = false, PENDQ = '';");
  const to = page.indexOf('  // the paragraphs of a part already on screen', from);
  assert.ok(from >= 0 && to > from);
  const ask = vm.runInNewContext(page.slice(from, to) + '\nask', {
    q, send, MAXQ: 0, TAB: 'chat', TO: null, KF: null, ME: { person: true },
    fit() {}, down() {}, keep() {}, esc: (text) => text,
    add(text, kind) {
      bubbles.push({ text, kind });
      return { remove() {} };
    },
    bot: (text) => replies.push(text),
    claimWait: () => claim.promise,
    confirmed: () => confirmed,
    confirmCard() {
      confirmed = true;
      preparing = true;
      return intro.promise;
    },
    pendSet() { pending = true; return 'one'; },
    pendClear() { pending = false; },
    session: async () => ({ principal: { contact: 'fixture' } }),
    API: '/api', NODE: 'neurips-2026', lang: 'en', TextDecoder,
    fetch(_url, options) {
      const { text } = JSON.parse(options.body);
      sent.push(text);
      return new Response(JSON.stringify({ type: 'reply', reply: 'Reply to ' + text }) + '\n');
    },
    setTimeout: (run) => timers.push(run),
  });

  const first = ask(q.value);
  assert.equal(q.value, '');
  assert.equal(send.disabled, true);
  assert.deepEqual(bubbles.map((bubble) => bubble.kind), ['msg out', 'msg in typing']);
  assert.equal(bubbles[0].text, 'First message');
  assert.equal(pending, false);
  claim.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(preparing, true);
  q.value = 'Second message';
  await ask(q.value);
  assert.deepEqual(sent, []);
  assert.equal(bubbles.length, 2);

  intro.resolve();
  await first;
  assert.deepEqual(sent, ['First message']);
  assert.equal(timers.length, 1);
  timers.shift()();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(sent, ['First message', 'Second message']);
  assert.deepEqual(replies, ['Reply to First message', 'Reply to Second message']);
  assert.equal(pending, false);
});

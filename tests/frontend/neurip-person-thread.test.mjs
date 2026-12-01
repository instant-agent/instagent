import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
const source = html.slice(html.indexOf('  var THR ='), html.indexOf('  /* the card as it was recommended'))
  + html.slice(html.indexOf('  function gLoad('), html.indexOf('  /* whom to invite'));
function fixture(reply, history = [], group = false) {
  let posts = 0;
  const input = { value: '', classList: { add() {} } };
  const ui = vm.createContext({
    API: '/api', session: async () => ({}), connH: () => ({}), CLOG: null, GTHR: {},
    document: { querySelector: s => s.includes('input') ? input : null }, setInterval() {}, AbortController, setTimeout, clearTimeout,
    fetch: async (_url, options) => {
      if (options.method !== 'POST') return typeof history === 'function' ? history(options) : Response.json({ items: history });
      posts++; return reply();
    },
    esc: String, L: (_zh, en) => en, noteOf: () => '', locBtn: () => '',
  });
  vm.runInContext(source, ui);
  return {
    input, ui, get posts() { return posts; },
    send() { return group ? ui.gSay('abc', 'Meet after lunch?') : ui.thrSay('peer', 'Meet after lunch?'); },
    refresh() { return group ? ui.gLoad('abc') : ui.thrLoad('peer'); },
    view() { return group ? ui.gThr('abc') : ui.thrHtml({ handle: 'peer', name: 'Peer' }); },
  };
}
test('the first paint distinguishes held, delivered, and a refusal with no explanation', async () => {
  for (const [body, status, label] of [
    [{ kind: 'held', delivered: true }, 200, 'Sent'],
    [{ kind: 'sent', delivered: true }, 200, 'Delivered'],
    [{ error: 'not_sent' }, 409, 'Not sent'],
  ]) {
    const f = fixture(() => Response.json(body, { status }));
    await f.send();
    assert.ok(f.view().includes(label), label);
    if (status === 409) { assert.match(f.view(), /Retry/); assert.equal(f.input.value, 'Meet after lunch?'); }
  }
});
test('an unreadable or lost acknowledgement never claims delivery or resends', async () => {
  for (const reply of [() => { throw new Error('connection lost'); }, () => new Response('<html>'), () => Response.json({}, { status: 503 })]) {
    const f = fixture(reply);
    f.input.value = 'New draft';
    await f.send();
    assert.match(f.view(), /unconfirmed/i);
    assert.doesNotMatch(f.view(), /Delivered|Retry/);
    assert.equal(f.input.value, 'New draft');
    assert.equal(f.posts, 1);
  }
});
test('distinct conversation lines with a common prefix both appear on the card', () => {
  const f = fixture();
  f.ui.THR.peer = [{ id: 1, by: 'them', text: 'At the poster' }, { id: 2, by: 'them', text: 'At the poster tomorrow' }];
  assert.match(f.view(), /At the poster tomorrow/);
});

for (const group of [false, true]) {
  test((group ? 'group' : 'person') + ' polls share an in-flight read, then accept an authoritative empty history', async () => {
    const started = Promise.withResolvers(), slow = Promise.withResolvers();
    let reads = 0;
    const f = fixture(null, () => {
      if (++reads === 1) { started.resolve(); return slow.promise; }
      return Response.json({ items: [] });
    }, group);
    const first = f.refresh();
    await started.promise;
    const second = f.refresh();
    slow.resolve(Response.json({ items: [{ id: 1, by: 'me', text: 'History from server' }] }));
    await Promise.all([first, second]);
    assert.equal(reads, 1);
    assert.match(f.view(), /History from server/);
    await f.refresh();
    assert.doesNotMatch(f.view(), /History from server/);
  });

  test((group ? 'group' : 'person') + ' thread keeps a confirmed send when an older history read finishes last', async () => {
    const msg = { id: 3, by: 'me', text: 'Meet after lunch?' };
    const started = Promise.withResolvers(), slow = Promise.withResolvers();
    let reads = 0;
    const f = fixture(() => Response.json({ kind: 'sent', msg }), () => {
      reads++;
      if (reads === 1) { started.resolve(); return slow.promise; }
      return Response.json({ items: [msg] });
    }, group);
    const old = f.refresh();
    await started.promise;
    await f.send();
    assert.match(f.view(), /Meet after lunch/);
    slow.resolve(Response.json({ items: [] }));
    await old;
    assert.match(f.view(), /Meet after lunch/);
    await f.refresh();
    assert.equal((f.view().match(/Meet after lunch/g) || []).length, 1);
    assert.equal(f.posts, 1);
  });

  test((group ? 'group' : 'person') + ' thread keeps explicit refusals and unknown attempts across polling', async () => {
    const old = { id: 2, by: 'me', text: 'Meet after lunch?' };
    for (const [status, error, label] of [[409, 'not_sent', 'Not sent'], [503, 'offline', 'unconfirmed']]) {
      const f = fixture(() => Response.json({ error }, { status }), [old], group);
      await f.refresh();
      await f.send();
      await f.refresh();
      await f.refresh();
      assert.ok(f.view().includes(label));
      assert.equal(f.posts, 1);
      assert.equal(f.input.value, status === 409 ? old.text : '');
      assert.equal((f.view().match(/Meet after lunch/g) || []).length, 2);
    }
  });
}
test('a stalled history read releases the next poll without clearing the previous messages', async () => {
  let reads = 0, expire;
  const started = Promise.withResolvers();
  const f = fixture(null, ({ signal }) => {
    if (++reads !== 2) return Response.json({ items: [{ id: reads, by: 'them', text: 'History ' + reads }] });
    started.resolve();
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  });
  f.ui.setTimeout = fn => { expire = fn; return 1; };
  f.ui.clearTimeout = () => { expire = null; };
  await f.refresh();
  const slow = f.refresh();
  await started.promise;
  expire();
  await slow;
  assert.equal(expire, null);
  assert.match(f.view(), /History 1/);
  await f.refresh();
  assert.match(f.view(), /History 3/);
  assert.equal(expire, null);
});

test('group message with a storage receipt appears once after the next thread poll', async () => {
  const msg = { id: 3, by: 'me', text: 'Meet after lunch?' };
  const f = fixture(() => Response.json({ msg }), [msg], true);
  await f.send();
  await f.refresh();
  assert.equal((f.view().match(/Meet after lunch/g) || []).length, 1);
  assert.doesNotMatch(f.view(), /Sending|Not sent|unconfirmed/);
});

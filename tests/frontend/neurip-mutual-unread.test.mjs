import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
const section = (start, end) => html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)));
const source = [
  section('  function connLoad()', '  /* Viewed'),
  section('  function connApply(', '  function syncOpenGather('),
  section('  var PEOPLE =', '  function hapSheet('),
  section('  function loadThread(', '  // Refresh an open thread'),
  section('  function paintBadge()', '  function tab('),
].join('\n');

const id = 'fixture|peer';
const peer = { id, state: 'open', dir: 'in', seen: true, person: { handle: 'peer', name: 'Example Peer' } };
const state = (count, latest, read) => ({ count, latest, read });
function fixture() {
  const badge = () => {
    const number = { textContent: '' }, label = { textContent: '' };
    return { hidden: true, number, label, querySelector: s => s === '.visually-hidden' ? label : number };
  };
  const top = badge(), knock = badge(), card = { ...badge(), dataset: { lineUnread: id } };
  const calls = [], responses = [];
  const ui = vm.createContext({
    API: '/api', ME: { invited: true, person: {} }, TAB: 'todo', CONN_OFF: false, CLOG: null, CACTN: 0, cWait: null,
    THR: {}, DRAWN: [], threadReads: new WeakMap(), AbortController, setTimeout, clearTimeout,
    session: async () => ({}), connH: () => ({}),
    fetch: async path => { calls.push(new URL(path, 'http://localhost')); return await responses.shift(); },
    todo: { querySelector: () => null, querySelectorAll: () => [card] },
    document: { getElementById: el => el === 'todo-n' ? knock : top },
    connUntemp() {}, connMigrate() {}, connSync() {}, connPaint() { ui.paintBadge(); },
    pending: () => [], thrPaint() {}, threadHistory: items => items,
    L: (_zh, en) => en, esc: String, idOf: r => r.id, face: () => '', pcH: h => h, rowLine: () => '', tagsHtml: () => '',
    connNew: () => false, connKind: () => 'Mutual', noteOf: () => '',
  });
  vm.runInContext(source, ui);
  function poll(data, options) {
    responses.push(data instanceof Promise ? data : Response.json(data, options));
    return ui.connLoad();
  }
  function thread(data, options) {
    responses.push(Response.json(data, options));
    return ui.thrLoad('peer');
  }
  function counts(unread, pending) {
    assert.equal(+top.number.textContent, unread);
    assert.equal(+card.number.textContent, unread);
    assert.equal(+knock.number.textContent, pending);
    assert.equal(top.hidden, !unread);
    assert.equal(card.hidden, !unread);
    assert.equal(knock.hidden, !pending);
  }
  return { ui, calls, poll, thread, counts, top };
}

const first = unread => ({ full: true, items: [peer], cursor: '4', badge: 0, unread });
const delta = (unread, badge = 1) => ({ items: [], cursor: '4', badge, unread });

test('the first unread count appears in All, Mutuals and the top independently of pending Knocks', async () => {
  const f = fixture();
  await f.poll(first({ [id]: state(1, 1, 0) }));
  f.counts(1, 0);
  assert.equal(f.top.label.textContent, '1 unread message');
  const q = { who: 'open', r: { ...peer.person, conn: peer } };
  for (const render of [f.ui.personMc, f.ui.mutualRow]) {
    assert.match(render(q), /^<button[^>]*data-person-key="peer"/);
    assert.match(render(q), /<span aria-hidden="true">1<\/span><span class="visually-hidden">1 unread message<\/span>/);
  }
  await f.poll(delta({ [id]: state(2, 2, 0) }));
  f.counts(2, 1);
  assert.equal(f.calls.at(-1).searchParams.get('since'), '4');
  assert.equal(f.calls.at(-1).searchParams.get('unread'), '1');
  assert.ok(f.calls.every(url => url.pathname === '/api/conn'));
});

test('failed, incomplete and old Relay snapshots preserve unread until a successful read', async () => {
  const f = fixture();
  await f.poll({ ...first(), items: [{ ...peer, unread: 1 }] });
  f.counts(1, 0);
  await f.poll({ ...delta(), items: [peer] });
  f.counts(1, 1);
  await f.poll({ ...delta(), items: [{ ...peer, unread: 0 }] });
  f.counts(0, 1);
  await f.poll(delta({ [id]: state(2, 2, 0) }));
  await f.poll(delta({}), { status: 503 });
  await f.poll(delta({}));
  await f.poll(delta());
  await f.thread({ error: 'unavailable' }, { status: 503 });
  await f.thread({ items: [] });
  f.counts(2, 1);
  await f.poll(delta({ [id]: state(0, 2, 2) }));
  f.counts(0, 1);
  await f.poll(delta({ [id]: state(1, 3, 2) }));
  f.counts(1, 1);
});

test('a successful thread receipt clears unread and a late poll cannot restore it', async () => {
  const f = fixture();
  await f.poll(first({ [id]: state(2, 2, 0) }));
  const old = Promise.withResolvers(), stale = f.poll(old.promise);
  await f.thread({ items: [{ id: 2, by: 'them', text: 'See you after lunch' }], unread: { id, ...state(0, 2, 2) } });
  assert.equal(f.calls.at(-1).searchParams.get('unread'), '1');
  assert.equal(f.ui.THR.peer.at(-1).id, 2);
  f.counts(0, 0);
  old.resolve(Response.json(delta({ [id]: state(2, 2, 0) })));
  await stale;
  f.counts(0, 1);
  await f.poll(delta({ [id]: state(1, 3, 2) }));
  await f.thread({ items: [], unread: { id, ...state(0, 2, 2) } });
  f.counts(1, 1);
});

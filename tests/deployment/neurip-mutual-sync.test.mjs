import './log-test-context.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
const block = page.match(/  var CACTN = 0, CLOG = null, CONN_OFF = false[\s\S]*?\n  function connSync\(\)[^\n]*\n/)[0];
const gatherApply = page.slice(page.indexOf('  function gApply('), page.indexOf('  function gPost('));

// the page's connection log (11-24, main's design with the user; networking's /conn): one source for Mutual and chat cards
function make({ routes = {}, recs = [], wants = [], tab = 'chat', bridge = false } = {}) {
  const calls = [], ls = {}, paints = [], flashes = [];
  const fetch = async (url, o = {}) => {
    calls.push({ url, body: o.body ? JSON.parse(o.body) : null });
    const path = url.replace(/^\/api/, '').replace(/\?.*$/, '');
    const h = routes[path]; if (!h) return { status: 404, ok: false, json: async () => ({ error: 'off' }) };
    const [status, body] = h(url, o.body ? JSON.parse(o.body) : null);
    return { status, ok: status < 300, json: async () => body };
  };
  const todo = { hidden: tab !== 'todo', querySelector: () => null };
  const document = { visibilityState: 'visible', addEventListener() {}, querySelectorAll: () => [] };
  const env = new Function('fetch', 'document', 'todo', 'ls', 'paints', 'recsList', 'wantsList', 'TABV', 'BRIDGE', 'flashes', `
    var API = '/api', WEB = 'web-x', ME = { invited: true, person: { handle: 'me' }, near: [{ handle: 'demo1', name: 'Demo One' }, { handle: 'demo2', name: 'Demo Two' }, { handle: 'demo3', name: 'Demo Three' }] }, TAB = TABV;
    var session = function(){ return Promise.resolve(BRIDGE ? { bridge: true } : { ok: true, principal: { contact: 'x' } }); };
    var lsGet = function(k, d){ return k in ls ? ls[k] : d; }, lsSet = function(k, v){ ls[k] = v; };
    var recs = function(){ return recsList; }, idOf = function(r){ return 'p:' + r.id; }, wants = function(){ return wantsList; }, skips = function(){ return []; };
    var pending = function(){ return recsList.filter(function(r){ return !(CLOG && CLOG.skip.indexOf(r.handle) >= 0); }); };
    var MYCITY = function(){ return ''; }, L = function(z, e){ return e; }, esc = function(t){ return String(t); };
    var KINDN = function(w){ return w === 'wait' ? 'Knock' : w === 'open' ? 'Mutual' : 'Suggested'; };
    var face = function(){ return ''; }, faces = function(){ return ''; }, tagsHtml = function(){ return ''; };
    var paintTodo = function(){ paints.push('todo'); }, paintBadge = function(){ paints.push('badge'); };
    var gOpen = function(id){ todo.open(id); };
    var flash = function(text, kind){ flashes.push({ text: text, kind: kind }); };
    ${block}
    ${gatherApply}
    return { viewed: viewedLoad, paint: connPaint, load: connLoad, act: connAct, gApply, seen: connSeen, groups: connGroups, connKind: connKind, get CLOG(){ return CLOG; }, get OFF(){ return CONN_OFF; }, setTab: function(t){ TAB = t; } };
  `)(fetch, document, todo, ls, paints, recs, wants, tab, bridge, flashes);
  return { env, calls, ls, paints, todo, flashes };
}
const item = (id, dir, state, extra = {}) => ({ id, dir, state, at: extra.at || '2026-11-24T10:00:00Z', person: { handle: id.split('|')[1], name: id.split('|')[1].toUpperCase() }, ...extra });

test('with no /conn, a 401, or an anonymous visit, the page stays as before', async () => {
  let m = make(); await m.env.load();
  assert.equal(m.env.OFF, true); assert.equal(m.env.CLOG, null);
  m = make({ routes: { '/conn': () => [401, { error: 'session_required' }] } }); await m.env.load();
  assert.equal(m.env.OFF, true); assert.equal(m.env.CLOG, null);
  m = make({ bridge: true, routes: { '/conn': () => [200, { full: true, items: [] }] } }); await m.env.load();
  assert.equal(m.env.OFF, true); assert.equal(m.calls.length, 0, 'not even asked');
});

test('a full answer fills the groups newest first; the examples leave with the first real item; badge is the relay\'s', async () => {
  let items = [];
  const { env } = make({ routes: { '/conn': () => [200, { full: true, cursor: 'c1', badge: items.filter((x) => x.dir === 'in' && x.state === 'wait').length, items, skip: [] }] } });
  await env.load();
  let g = env.groups([]);
  assert.equal(g.demo, true); assert.deepEqual(g.wait.map((r) => r.handle), ['demo1', 'demo2']);
  items = [item('me|ann', 'in', 'wait', { at: '2026-11-24T09:00:00Z' }), item('me|bob', 'out', 'wait', { at: '2026-11-24T11:00:00Z' }), item('me|cat', 'in', 'open')];
  env.CLOG.cursor = ''; await env.load();
  g = env.groups([]);
  assert.equal(g.demo, false);
  assert.deepEqual(g.wait.map((r) => r.handle), ['bob', 'ann']);
  assert.deepEqual(g.open.map((r) => r.handle), ['cat']);
  assert.equal(env.CLOG.badge, 1);
  assert.equal(env.connKind({ r: g.wait[0], who: 'wait' }), 'Requested');
  assert.equal(env.connKind({ r: g.wait[1], who: 'wait' }), 'Knock');
});

test('changes come with the cursor; a state changes in place while Mutual is on screen; gone items leave', async () => {
  let ans = { full: true, cursor: 'c1', badge: 1, items: [item('me|ann', 'in', 'wait')] };
  const { env, calls } = make({ tab: 'todo', routes: { '/conn': () => [200, ans] } });
  await env.load();
  assert.equal(env.groups([]).wait.length, 1);
  ans = { full: false, cursor: 'c2', badge: 0, items: [item('me|ann', 'in', 'open')] };
  await env.load();
  const query = new URL(calls.at(-1).url, 'http://localhost').searchParams;
  assert.equal(query.get('since'), 'c1');
  assert.equal(query.get('unread'), '1');
  const g = env.groups([]);
  assert.deepEqual(g.wait.map((r) => r.handle), ['ann'], 'kept where it was drawn');
  assert.equal(env.connKind({ r: g.wait[0], who: 'wait' }), 'Connected');
  ans = { full: false, cursor: 'c3', badge: 0, items: [], gone: ['me|ann'] };
  await env.load();
  const g2 = env.groups([]);
  assert.equal(g2.wait.some((r) => r.handle === 'ann'), false);
  assert.equal(g2.demo, true, 'nothing real left: the examples again');
});

test('accept shows at once and the badge drops; a refusal puts it back', async () => {
  let reply = [200, { item: item('me|ann', 'in', 'open'), badge: 0 }];
  const { env, calls, flashes } = make({ routes: { '/conn': () => [200, { full: true, cursor: 'c1', badge: 1, items: [item('me|ann', 'in', 'wait')] }], '/conn/act': () => reply } });
  await env.load();
  const p = env.act({ id: 'me|ann', act: 'accept' });
  assert.equal(env.CLOG.items['me|ann'].state, 'open'); assert.equal(env.CLOG.badge, 0);
  assert.equal(await p, true);
  assert.deepEqual(calls.find((c) => c.url === '/api/conn/act').body, { id: 'me|ann', act: 'accept' });
  env.CLOG.items['me|ann'].state = 'wait'; env.CLOG.badge = 1;
  reply = [409, { error: 'blocked' }];
  assert.deepEqual(flashes, []);
  assert.equal(await env.act({ id: 'me|ann', act: 'decline' }), false);
  assert.equal(env.CLOG.items['me|ann'].state, 'wait');
  assert.deepEqual(flashes, [{ text: 'That didn\u2019t go through. Try again shortly', kind: 'bad' }], 'the refusal is said, not only undone');
});

test('want shows as requested at once; local wants and skips go to the server once', async () => {
  const recs = [{ id: 7, handle: 'dan', name: 'Dan' }, { id: 8, handle: 'eve', name: 'Eve' }];
  const { env, calls, ls } = make({ recs, wants: ['p:7'], routes: { '/conn': () => [200, { full: true, cursor: 'c1', badge: 0, items: [] }], '/conn/act': (u, b) => [200, { item: item('me|' + b.handle, 'out', 'wait'), badge: 0 }] } });
  await env.load();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(ls['nr-cmig'], true);
  assert.deepEqual(calls.filter((c) => c.url === '/api/conn/act').map((c) => c.body), [{ handle: 'dan', act: 'want' }]);
  const p = env.act({ handle: 'eve', act: 'want' });
  assert.equal(env.connKind({ r: env.groups(recs).wait[0], who: 'wait' }), 'Requested');
  await p;
  assert.deepEqual(env.CLOG.order.filter((x) => x.startsWith('tmp:')), []);
  assert.ok(env.CLOG.items['me|eve']);
});

test('seen goes to the server and takes the badge it answers', async () => {
  const { env, calls } = make({ routes: { '/conn': () => [200, { full: true, cursor: 'c1', badge: 2, items: [item('me|ann', 'in', 'wait'), item('me|bob', 'in', 'wait', { seen: true })] }], '/conn/seen': () => [200, { badge: 1 }] } });
  await env.load();
  env.seen(['me|ann', 'me|bob']);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(calls.find((c) => c.url === '/api/conn/seen').body, { ids: ['me|ann'] });
  assert.equal(env.CLOG.badge, 1);
});

test('the page asks on load, on Mutual, on the poll, and when a reply says the log changed; pushes carry person cards', () => {
  assert.match(page, /if \(ME\.invited && ME\.person\) \{ connLoad\(\); viewedLoad\(\); hfPush\(\); \}/);
  assert.match(page, /if \(moved && t === 'todo'\) \{ connLoad\(\); viewedLoad\(\); \}/);
  assert.match(page, /var poll = function\(\)\{ if \(document\.visibilityState === 'visible'\) \{ connLoad\(\);/);
  assert.match(page, /if \(m\.conn\) connLoad\(\);/);
  assert.match(page, /Array\.isArray\(m\.people\) && m\.people\.length\) \{ if \(pn\.querySelector\('\.ginvb'\)\) add\(ccardHtml\(m\.people\), 'msg in ccmsg'\); else pn\.insertAdjacentHTML\('beforeend', ccardHtml\(m\.people\)\); \}/, 'people come in the bubble of their line, except an invitation, which keeps to itself (11-29)');
  assert.match(page, /else if \(m\.type === 'part' && Array\.isArray\(m\.people\) && m\.people\.length\) \{ wait\.remove\(\); add\(ccardHtml\(m\.people\), 'msg in ccmsg'\);/);
  assert.match(page, /function paintBadge\(\)\{ var n = CLOG \? CLOG\.badge :/);
});

// 11-25, the round trip on staging: Accept went through, then a read already in flight put the card back to Knock
test('a read that set out before my own act is dropped and asked again; my own act is marked seen', async () => {
  let state = 'wait', release = null;
  const snap = () => ({ full: true, cursor: 'c' + state, badge: state === 'wait' ? 1 : 0, items: [item('ann|me', 'in', state)], skip: [] });
  const routes = {
    // the read takes its snapshot when it sets out; held ones answer only when released
    '/conn': () => { const d = snap(); if (!release) return [200, d]; return [200, new Promise((r) => { const f = release; release = () => { r(d); }; f.wait = true; })]; },
    '/conn/act': () => { state = 'open'; return [200, { item: item('ann|me', 'in', 'open', { seen: false }), badge: 0 }]; },
    '/conn/seen': () => [200, { badge: 0 }],
  };
  const m = make({ routes });
  await m.env.load();
  assert.equal(m.env.CLOG.items['ann|me'].state, 'wait');
  release = () => {};
  m.env.CLOG.cursor = '';
  const stale = m.env.load();
  await new Promise((r) => setTimeout(r, 0)); // the read has set out with state wait
  const held = release; release = null;
  await m.env.act({ id: 'ann|me', act: 'accept' });
  held();
  await stale; await new Promise((r) => setTimeout(r, 0));
  assert.equal(m.env.CLOG.items['ann|me'].state, 'open', 'the stale read did not win');
  assert.equal(m.env.CLOG.badge, 0);
  assert.ok(m.calls.some((c) => c.url === '/api/conn/seen' && c.body.ids.includes('ann|me')), 'my own accept is marked seen');
});

// 11-26 Viewed (Suggested folded in; "agent 碰过的就可以算viewed"): POST /viewed read with the log; 404 leaves the suggestions
test('Mutual Viewed: read from POST /viewed, people in Knocks or Mutuals not repeated, shown ones grouped by source', () => {
  assert.match(page, /fetch\(API \+ '\/viewed', \{ method: 'POST'/);
  assert.match(page, /r\.status === 404 \|\| r\.status === 405\) \{ VW = false;/);
  assert.match(page, /taken\.indexOf\(v\.handle\) >= 0/);
  assert.match(page, /\['look', L\('看过', 'Viewed'\), VL\.n\]/);
  assert.match(page, /data-vfold=/);
  assert.doesNotMatch(page, /'Suggested'/);
});

test('a viewed refresh leaves an open conversation intact, then repaints when closed', async () => {
  const m = make({ tab: 'todo', routes: { '/viewed': () => [200, { viewed: [] }] } });
  m.todo.querySelector = () => ({});
  await m.env.viewed();
  assert.deepEqual(m.paints, ['badge']);
  m.todo.querySelector = () => null;
  m.env.paint();
  assert.deepEqual(m.paints, ['badge', 'todo']);
});

test('a background refresh leaves a gathering composer open until the user closes it', async () => {
  const m = make({ tab: 'todo', routes: { '/viewed': () => [200, { viewed: [] }] } });
  m.todo.querySelector = selector => selector.includes('[data-gsheet]') ? {} : null;
  await m.env.viewed();
  assert.deepEqual(m.paints, ['badge']);
  m.todo.querySelector = () => null;
  m.env.paint();
  assert.deepEqual(m.paints, ['badge', 'todo']);
});

test('the open gathering follows remote membership changes, preserves a member draft, and closes on cancellation', async () => {
  const g = { id: 'abc', mine: 'member', count: 2, status: 'open' };
  const row = g => ({ id: 'g:abc', kind: 'gather', state: 'open', g });
  let increment = 0, next = row(g);
  const m = make({ tab: 'todo', routes: { '/conn': () => [200, { full: !increment, cursor: String(++increment), items: [next] }] } });
  await m.env.load();
  let sheet, openings = 0;
  m.todo.open = () => {
    const form = next.g.mine === 'member' ? '[data-gsay]' : '[data-gask]';
    const input = { value: '' };
    sheet = { dataset: { gsheet: 'abc' }, querySelector: s => s.startsWith(form) ? input : null, remove() { sheet = null; } };
    openings++;
  };
  m.todo.querySelector = selector => selector.includes('[data-gsheet') ? sheet : null;
  m.todo.open();
  sheet.querySelector('[data-gsay] input').value = 'Draft in progress';
  next = row({ ...g, count: 3 });
  await m.env.load();
  assert.equal(openings, 2);
  assert.equal(sheet.querySelector('[data-gsay] input').value, 'Draft in progress');
  next = row({ ...g, mine: null });
  await m.env.load();
  assert.equal(sheet.querySelector('[data-gsay] input'), null);
  assert.equal(sheet.querySelector('[data-gask] input').value, '');
  next = row({ ...g, status: 'cancelled' });
  await m.env.load();
  assert.equal(sheet, null);
});

test('a poll started before a successful Go cannot put the person back on the invitation', async () => {
  const invited = { id: 'abc', mine: 'invited', status: 'open' };
  const member = { ...invited, mine: 'member' };
  const snapshot = (cursor, g) => ({ full: true, cursor, items: [{ id: 'g:abc', kind: 'gather', g }] });
  const started = Promise.withResolvers(), slow = Promise.withResolvers();
  let reads = 0;
  const m = make({ routes: { '/conn': () => {
    if (++reads === 2) { started.resolve(); return [200, slow.promise]; }
    return [200, reads === 1 ? snapshot('1', invited) : snapshot('2', member)];
  } } });
  await m.env.load();
  const stale = m.env.load();
  await started.promise;
  m.env.gApply(member);
  slow.resolve(snapshot('1', invited));
  await stale;
  assert.equal(m.env.CLOG.items['g:abc'].g.mine, 'member');
  assert.equal(reads, 3);
});

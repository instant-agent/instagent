// neu.rip: an answer the page did not see to the end (11-28, the user: refreshed before the agent answered, the page said
// "没连上，请重发" while the agent was still on it, and the answer came with the next minute's /held or a second refresh).
// The page's own held / catchUp code runs here against a stand-in /held.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const page = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
const from = page.indexOf('  // what waited on them while they were away');
const to = page.indexOf('  /* ---------- the welcome ---------- */');
assert.ok(from > 0 && to > from, 'the held block is where it was');
const block = page.slice(from, to);

// answers: what each /held returns, in order (the last one repeats); bridge: a visitor without a session
function pageWith({ answers = [{}], bridge = false, pend = null, kept = [], local, tab, now = 100000 } = {}) {
  const store = local || new Map(pend ? [['nr-pend', JSON.stringify(pend)]] : []);
  const feed = [], asked = [], timers = [];
  let clock = now;
  const node = (cls, html) => ({ cls, html, textContent: '', nodeType: 1, remove() { const i = feed.indexOf(this); if (i >= 0) feed.splice(i, 1); }, insertAdjacentHTML(_where, more) { this.html += more; } });
  const sandbox = {
    API: '/api', busy: false, kept, paras(t, seen) { for (const s of t.split(/\n{2,}/)) seen[s.trim()] = true; },
    Date: { now: () => clock },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    window: { addEventListener() {}, sessionStorage: tab && { getItem: k => tab.get(k), setItem: (k, v) => tab.set(k, v), removeItem: k => tab.delete(k) } },
    setTimeout: (fn) => { timers.push(fn); },
    session: () => Promise.resolve(bridge ? { bridge: true } : { principal: { contact: 'web-sfixture' } }),
    fetch: (url, o) => { asked.push(JSON.parse(o.body)); const a = answers[Math.min(asked.length - 1, answers.length - 1)]; return Promise.resolve({ ok: true, json: () => Promise.resolve(a) }); },
    L: (zh) => zh, esc: (s) => s, down() {}, ccardHtml: (people) => people.map(p => '[' + p.id + ']').join(''),
    add: (html, cls) => { const d = node(cls, html); feed.push(d); return d; },
    bot: (t) => { const d = node('msg in', t); feed.push(d); return d; },
  };
  sandbox.feed = { appendChild: (d) => { const i = feed.indexOf(d); if (i >= 0) feed.splice(i, 1); feed.push(d); } };
  vm.createContext(sandbox);
  vm.runInContext(block + '\nthis.api = { held, heldOnce, catchUp, pendGet, pendSet, pendClear };', sandbox);
  const settle = () => new Promise((r) => setImmediate(r));
  // run the polls one by one, each 4 s after the last, until none is waiting
  const drain = async (max = 60) => { await settle(); for (let i = 0; i < max && timers.length; i++) { clock += 4000; timers.shift()(); await settle(); } };
  const shown = () => feed.map((d) => d.textContent || d.html);
  const step = async () => { clock += 4000; timers.shift()(); await settle(); };
  return { api: sandbox.api, feed, shown, asked, store, drain, step, settle, setBusy: (v) => { sandbox.busy = v; }, tick: (ms) => { clock += ms; } };
}

test('held cards appear with or without accompanying chat text', async () => {
  const people = [{ id: 'fixture-peer' }];
  const p = pageWith({ answers: [{ people }, { text: 'A knock', people }, {}] });
  await p.api.heldOnce(false);
  await p.api.heldOnce(false);
  await p.api.heldOnce(false);
  assert.deepEqual(p.shown(), ['[fixture-peer]', 'A knock[fixture-peer]']);
});

test('a page reloaded mid-answer shows it is still answering and takes the answer within seconds', async () => {
  const p = pageWith({ pend: { id: 'p1', at: 99000 }, answers: [{ busy: true }, { busy: true }, { text: 'The answer' }] });
  p.api.catchUp(p.api.pendGet().id);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(p.shown(), ['上一条还在回答…']);
  await p.drain();
  assert.deepEqual(p.shown(), ['The answer']);
  assert.equal(p.asked.length, 3);
  assert.ok(p.asked.every((b) => !b.peek), 'it takes what is held');
  assert.equal(p.store.has('nr-pend'), false);
});

test('a turn that ended with nothing held says once that the answer did not arrive, unkept', async () => {
  const p = pageWith({ pend: { id: 'p1', at: 99000 }, answers: [{}] });
  p.api.catchUp('p1');
  await p.drain();
  assert.deepEqual(p.shown(), ['刚才那条没收到回答，再发一次试试。']);
  assert.equal(p.asked.length, 2, 'two "not busy" in a row');
  assert.equal(p.store.has('nr-pend'), false);
});

test('a held line that comes while the answer is still written does not end the wait', async () => {
  const p = pageWith({ pend: { id: 'p1', at: 99000 }, answers: [{ text: 'A knock', busy: true }, { busy: true }, { text: 'The answer' }] });
  p.api.catchUp('p1');
  await p.drain();
  assert.deepEqual(p.shown(), ['A knock', 'The answer']);
});

test('a visitor without a session has no /held: told at once to send it again', async () => {
  const p = pageWith({ bridge: true, pend: { id: 'p1', at: 99000 } });
  p.api.catchUp('p1');
  await p.drain();
  assert.deepEqual(p.shown(), ['刚才那条没收到回答，再发一次试试。']);
  assert.equal(p.asked.length, 0);
});

test('busy for two and a half minutes stops the quick asking, without saying it failed', async () => {
  const p = pageWith({ pend: { id: 'p1', at: 99000 }, answers: [{ busy: true }] });
  p.api.catchUp('p1');
  await p.drain(100);
  assert.deepEqual(p.shown(), []);
  assert.ok(p.asked.length >= 37 && p.asked.length <= 39, String(p.asked.length));
});

test('the minute /held that hears busy starts the quick asking; without a note of its own nothing is said on the end', async () => {
  const p = pageWith({ answers: [{ busy: true }, {}, {}] });
  p.api.held();
  await p.drain();
  assert.deepEqual(p.shown(), []);
  assert.equal(p.asked.length, 3);
});

test('while this page\'s own message is answered, /held is not asked and no second set of dots shows', async () => {
  const p = pageWith({ answers: [{ busy: true }, {}, {}] });
  p.setBusy(true);
  p.api.held();
  await p.settle();
  assert.equal(p.asked.length, 1, 'the minute /held itself');
  await p.step(); await p.step();
  assert.equal(p.asked.length, 1, 'no quick asking during its own turn');
  assert.deepEqual(p.shown(), []);
  p.setBusy(false);
  await p.drain();
  assert.equal(p.asked.length, 3);
  assert.deepEqual(p.shown(), [], 'its own turn is over: never shown as still answering');
});

test('without a note of its own, the dots show only once /held says a turn runs', async () => {
  const p = pageWith({ answers: [{}, { busy: true }, { busy: true }, { text: 'From the other browser' }] });
  p.api.catchUp(null);
  await p.settle();
  assert.deepEqual(p.shown(), []);
  await p.step();
  assert.deepEqual(p.shown(), ['上一条还在回答…']);
  await p.drain();
  assert.deepEqual(p.shown(), ['From the other browser']);
});

test('a /held that fails (refused, down, offline) is asked again, never read as "not busy"', async () => {
  const p = pageWith({ pend: { id: 'p1', at: 99000 }, answers: [{ failed: true }, { failed: true }, { failed: true }, { text: 'The answer' }] });
  p.api.catchUp('p1');
  await p.drain();
  assert.deepEqual(p.shown(), ['The answer']);
  assert.equal(p.asked.length, 4);
});

test('the relay not answering at all: the round ends quietly and the note stays for the next one', async () => {
  const p = pageWith({ pend: { id: 'p1', at: 99000 }, answers: [{ failed: true }] });
  p.api.catchUp('p1');
  await p.drain(100);
  assert.deepEqual(p.shown(), []);
  assert.equal(p.api.pendGet().id, 'p1');
});

test('a turn still busy after the round keeps its note; once it is over with nothing held, the minute /held says so', async () => {
  const p = pageWith({ pend: { id: 'p1', at: 99000 }, answers: [{ busy: true }] });
  p.api.catchUp('p1');
  await p.drain(100);
  assert.deepEqual(p.shown(), []);
  assert.equal(p.api.pendGet().id, 'p1', 'kept');
  // the turn's Worker was cut off: its note on the relay ran out, nothing was kept
  const q = pageWith({ pend: { id: 'p1', at: 99000 }, answers: [{}] });
  q.api.held();
  await q.drain();
  assert.deepEqual(q.shown(), ['刚才那条没收到回答，再发一次试试。']);
  assert.equal(q.api.pendGet(), null);
});

test('the minute /held that brings the answer drops the note', async () => {
  const p = pageWith({ pend: { id: 'p1', at: 99000 }, answers: [{ text: 'The answer' }] });
  p.api.held();
  await p.drain();
  assert.deepEqual(p.shown(), ['The answer']);
  assert.equal(p.api.pendGet(), null);
  assert.equal(p.asked.length, 1);
});

test('a note answered on this page\'s own stream meanwhile ends the round without "did not arrive"', async () => {
  const p = pageWith({ pend: { id: 'p1', at: 99000 }, answers: [{ busy: true }, {}, {}] });
  p.api.catchUp('p1');
  await p.settle();
  p.api.pendClear('p1');
  await p.drain();
  assert.deepEqual(p.shown(), []);
});

test('a peek asks only whether a turn runs', async () => {
  const p = pageWith({ answers: [{ busy: true }] });
  const o = await p.api.heldOnce(true);
  assert.deepEqual(p.asked, [{ peek: true }]);
  assert.equal(o.busy, true);
});

test('the note is its own message: an older round does not clear a newer one; a stale one is not read', async () => {
  const p = pageWith();
  const a = p.api.pendSet();
  p.tick(1);
  const b = p.api.pendSet();
  p.api.pendClear(a);
  assert.equal(p.api.pendGet().id, b);
  p.tick(5 * 60e3);
  assert.equal(p.api.pendGet(), null);
});

test('leaving the page or a broken line after the relay took it is not reported as a failed send', () => {
  const ask = page.slice(page.indexOf('  async function ask(text, quiet, intro, stay){'), page.indexOf('  // the paragraphs of a part already on screen'));
  const caught = ask.slice(ask.indexOf('} catch (e) {'));
  const before = (s) => { const i = caught.indexOf(s); return i >= 0 && i < caught.indexOf("L('没连上，再发一次试试。'"); };
  assert.ok(before('if (LEAVING) { later = true; return; }'));
  // only a read that failed is the line breaking; an error while drawing what came still says so as before
  assert.ok(before('if (streamed && e && e.net) { later = true; return; }'));
  assert.ok(ask.includes('try { c = await reader.read(); } catch (x) { throw { net: true'));
  assert.ok(ask.indexOf('var pid = lay ? null : pendSet()') >= 0 && ask.indexOf('var pid = lay ? null : pendSet()') < ask.indexOf("fetch(API + (intro ? '/intro' : '/chat')"), 'noted before it goes');
  assert.match(page, /if \(pendGet\(\)\) catchUp\(pendGet\(\)\.id\);\n\s+else if \(ME\.invited && confirmed\(\)\) held\(\);/);
});

test('a buffered reply recovers only the missing paragraphs of the pending turn', async () => {
  const id = '8ea942e9-3373-40ea-8349-b0c205cd81fb';
  const p = pageWith({
    pend: { id, at: 99000 },
    kept: [{ k: 'in', t: 'First', replyId: id }, { k: 'in', t: 'Second', replyId: 'older' }],
    answers: [{ text: 'Unrelated knock', recovery: {} }, { recovery: {} }, { recovery: { text: 'First\n\nSecond' } }],
  });
  p.api.catchUp(id);
  await p.drain();
  assert.deepEqual(p.shown(), ['Unrelated knock', 'Second']);
  assert.ok(p.asked.every(body => body.reply_id === id));
  assert.equal(p.api.pendGet(), null);
});

test('two tabs that sent concurrently retain their respective turns across independent reloads', async () => {
  const local = new Map(), firstTab = new Map(), secondTab = new Map();
  const first = pageWith({ local, tab: firstTab }).api.pendSet();
  const second = pageWith({ local, tab: secondTab, now: 100001 }).api.pendSet();
  const reload = (tab, text) => pageWith({ local, tab, answers: [{ recovery: { text } }] });
  const a = reload(firstTab, 'First reply'), b = reload(secondTab, 'Second reply');
  a.api.catchUp(a.api.pendGet().id);
  await a.drain();
  assert.deepEqual(a.shown(), ['First reply']);
  assert.deepEqual(a.asked, [{ reply_id: first }]);
  assert.equal(a.api.pendGet(), null, 'a settled tab does not take the second tab’s pending turn');
  b.api.catchUp(b.api.pendGet().id);
  await b.drain();
  assert.deepEqual(b.shown(), ['Second reply']);
  assert.deepEqual(b.asked, [{ reply_id: second }]);
});

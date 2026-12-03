import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
function section(start, end) {
  const from = html.indexOf(start), to = html.indexOf(end, from);
  assert.ok(from >= 0 && to > from, start);
  return html.slice(from, to);
}
const tick = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise(resolve => setImmediate(resolve)); };
// loading at the top (12-01, the user: "第 5 项读取中的提示也改了吧"): timers are driven by hand
function loader() {
  const timers = new Map(), flashes = [];
  let id = 0;
  const element = () => {
    const el = {
      className: '', innerHTML: '', dataset: {}, removed: false, isConnected: true, attrs: {},
      setAttribute(k, v) { el.attrs[k] = v; }, removeAttribute(k) { delete el.attrs[k]; },
      remove() { el.removed = true; el.isConnected = false; },
      classList: {
        add(c) { if (c === 'on' && el.className.startsWith('flash')) { el.on = true; flashes.push({ kind: el.className.split(' ')[1], text: el.innerHTML.replace(/<i[^>]*>[\s\S]*?<\/i>|<[^>]+>/g, '') }); } },
        remove(c) { if (c === 'on') el.on = false; },
      },
    };
    return el;
  };
  const context = vm.createContext({
    L: (_zh, en) => en, esc: String,
    document: { createElement: element, body: { appendChild(el) { context.shown = el; } } },
    setTimeout: (fn, delay) => { timers.set(++id, { fn, delay }); return id; },
    clearTimeout: t => timers.delete(t),
    opened() {}, paperCache: {},
  });
  vm.runInContext([section('  var FLASH', '  var BYOSTATE'), section('  function openPaper(', '  /* ---------- this visit')].join('\n'), context);
  const fire = delay => { for (const [k, t] of [...timers]) if (t.delay === delay) { timers.delete(k); t.fn(); } };
  return { context, timers, flashes, fire, element, get flash() { return flashes.at(-1); } };
}

test('loading shows at the top only past 300 ms and goes when the read ends', () => {
  const p = loader();
  let stop = p.context.flashWait('Loading the paper…');
  stop();
  p.fire(300);
  assert.equal(p.flash, undefined, 'a quick read says nothing');
  stop = p.context.flashWait('Loading the paper…');
  p.fire(300);
  assert.deepEqual(p.flash, { kind: 'wait', text: 'Loading the paper…' });
  assert.equal(p.context.shown.on, true);
  assert.equal(p.context.shown.attrs['aria-hidden'], undefined);
  stop();
  assert.equal(p.context.shown.on, false);
  assert.equal(p.context.shown.attrs['aria-hidden'], 'true');
});

test('ending a read does not take away a message that came after it', () => {
  const p = loader();
  const stop = p.context.flashWait('Loading the paper…');
  p.fire(300);
  p.context.flash('Copied', 'ok');
  stop();
  assert.equal(p.context.shown.on, true);
  assert.equal(p.flash.text, 'Copied');
  assert.equal(p.context.shown.attrs['aria-hidden'], undefined);
  p.fire(2400);
  assert.equal(p.context.shown.attrs['aria-hidden'], 'true');
});

test('closing a pending detail silences its loading announcement immediately', () => {
  const p = loader();
  const detail = p.element();
  detail.querySelectorAll = () => [];
  p.context.flashWait('Loading the paper…', detail);
  p.fire(300);
  assert.equal(p.context.shown.attrs['aria-hidden'], undefined);
  p.context.stopDetailLoads(detail);
  detail.remove();
  assert.equal(p.context.shown.attrs['aria-hidden'], 'true');
});

test('a paper that could not be read closes its place and says so at the top', async () => {
  const p = loader();
  p.context.getJ = () => Promise.reject(new Error('offline'));
  let box;
  const b = { dataset: { paper: '42' }, nextElementSibling: null, attrs: {},
    setAttribute(k, v) { b.attrs[k] = v; }, removeAttribute(k) { delete b.attrs[k]; }, after(el) { box = el; } };
  p.context.openPaper(b);
  assert.equal(box.innerHTML, '', 'no Loading… line in the card');
  assert.equal(b.attrs['aria-expanded'], 'true');
  p.fire(300);
  assert.equal(p.flash.kind, 'wait');
  await tick();
  assert.equal(box.removed, true);
  assert.equal(b.attrs['aria-expanded'], undefined);
  assert.deepEqual(p.flash, { kind: 'bad', text: 'Couldn’t load this paper. Tap again shortly' });
});

test('a failed answer is not kept, so tapping again asks again', async () => {
  const getJ = vm.runInNewContext(`(function(){ ${section('  var getJ =', '  function openPaper(')}; return getJ; })()`, {
    fetch: async () => (calls++ ? Response.json({ paper: { id: 42 } }) : new Response('{}', { status: 500 })),
  });
  let calls = 0;
  const cache = {};
  await assert.rejects(getJ(cache, '/pc/paper/42'));
  assert.deepEqual(Object.keys(cache), []);
  assert.equal((await getJ(cache, '/pc/paper/42')).paper.id, 42);
  assert.equal(calls, 2);
});

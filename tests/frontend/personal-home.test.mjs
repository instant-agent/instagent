import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { installInputBehavior } from '../../relink-onepager/neurips-site/site/input-behavior.js';

test('dragging outside the focused field dismisses the mobile keyboard, but scrolling inside does not', () => {
  const listeners = {}, field = { matches: () => true, contains: target => target === field, blur() { doc.activeElement = null; } };
  const doc = { activeElement: field, addEventListener: (event, fn) => { listeners[event] = fn; } };
  installInputBehavior(doc);
  const event = (target, x, y) => ({ target, touches: [{ clientX: x, clientY: y }] });
  listeners.touchstart(event(field, 0, 0)); listeners.touchmove(event(field, 0, 50));
  assert.equal(doc.activeElement, field);
  listeners.touchstart(event({}, 0, 0)); listeners.touchmove(event({}, 0, 8));
  assert.equal(doc.activeElement, field);
  listeners.touchmove(event({}, 0, 20)); assert.equal(doc.activeElement, null);
  doc.activeElement = field;
  listeners.touchstart(event({}, 0, 0)); listeners.touchcancel(); listeners.touchmove(event({}, 0, 50));
  assert.equal(doc.activeElement, field);
});

// The personal home page's chat-app rows, BYO Agents, the copy buttons and the channel handoff, lifted out of the page.
const html = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
function section(start, end) {
  const from = html.indexOf(start), to = html.indexOf(end, from);
  assert.ok(from >= 0 && to > from, start);
  return html.slice(from, to);
}
const source = [
  section('  function apps()', '  function kitHtml('),
  section('  var FLASH', '  // how to bring one'),
  section("  document.addEventListener('click', function(e){\n    var km", '  function paint(){'),
].join('\n');
const handoffSource = section('  function toApp(', '  function choose(');
const tick = () => new Promise(resolve => setImmediate(resolve));
const connectorUrl = 'https://connector.example.invalid/mcp';

test('a temporary preview read failure polls the same draft without generating again', async () => {
  const timers = [], urls = [], statuses = [], use = { disabled: true };
  const context = vm.createContext({
    BG: { request: 1 }, L: (_zh, en) => en,
    bgFetch: async url => { urls.push(url); if (urls.length === 1) throw new TypeError('offline'); return { state: 'ready', look: { template: 'grid' }, notice: 'unverified_text_omitted' }; },
    bgStatus: (text, retry) => statuses.push({ text, retry }), bgMinis() {}, bgTry: template => ({ template }), bgError: () => 'Failed',
    bgSheet: () => ({ querySelector: () => use }), setTimeout: fn => { timers.push(fn); return timers.length; },
  });
  vm.runInContext(section('  function bgPoll(', '  var bgStarts'), context);
  context.bgPoll('grid', 'same-preview', 1, Date.now()); await tick();
  assert.equal(timers.length, 1); assert.equal(use.disabled, true);
  timers.shift()(); await tick();
  assert.equal(urls.length, 2); assert.equal(urls[0], urls[1]); assert.match(urls[0], /id=same-preview/);
  assert.equal(use.disabled, false); assert.equal(context.BG.draft.template, 'grid');
  assert.match(statuses.at(-1).text, /unverified phrases were omitted/);
});

test('personal welcome groups the owner card, review and configured connections without networking', () => {
  const context = vm.createContext({
    ME: { person: { name: '<Ada> Example' }, facets: {} },
    L: (_zh, en) => en, esc: value => String(value).replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    ownerCard: () => '<div class="ncard">Owner card</div>', glyph: () => '<svg></svg>',
    apps: () => [{ k: 'agent' }], row: () => '<button data-go="agent">BYO Agents</button>',
  });
  vm.runInContext(section('  function personalWelcome(){', '  // the turns kept'), context);
  const welcome = context.personalWelcome();
  assert.match(welcome, /<details class="home-card"><summary>Hi &lt;Ada&gt;/);
  assert.match(welcome, /href="\/join\/review"[^>]*>.*Review & Curate/);
  assert.match(welcome, /<details class="home-connectors">.*BYO Agents/);
  assert.match(welcome, /href="\/context"/);
  assert.doesNotMatch(welcome, /Mutual|institution|NeurIPS|\/api\/conn|\/api\/hf|\/api\/gathers/);
  context.ME = {};
  assert.match(context.personalLinks(), /href="\/join\/".*href="\/bind\/"/);
});

test('the saved background covers the viewport, omits personal text and falls back cleanly', async () => {
  const attrs = new Map(), renders = [], box = { style: {}, innerHTML: '', appendChild() {}, getBoundingClientRect: () => ({ width: 0, height: 0 }) };
  let stops = 0, fail = false;
  const context = vm.createContext({
    innerWidth: 390, innerHeight: 844,
    document: {
      querySelector: () => box,
      createElementNS: () => ({ setAttribute(key, value) { attrs.set(key, value); } }),
      documentElement: { setAttribute: (key, value) => attrs.set(key, value), removeAttribute: key => attrs.delete(key), style: { setProperty: (key, value) => attrs.set(key, value) } },
    },
    setInterval: () => 1, clearInterval() {}, setTimeout() {}, clearTimeout() {}, addEventListener() {},
    matchMedia: () => ({ matches: true }),
    Scenes: {
      themeOf: spec => ({ bg: spec.bg }),
      renderScene(_svg, spec, options) { if (fail) throw new Error('broken scene'); renders.push({ spec, options }); return { stop() { stops++; } }; },
    },
  });
  context.window = context;
  vm.runInContext(section('  var BG =', '  var MARK ='), context);
  const look = { template: 'orbit', bg: '#14122b', words: [{ text: 'private words' }], name: 'Owner', tags: ['tag'], asks: ['ask'], line: 'line', props: [{ kind: 'atom' }] };
  context.bgSet(look); await tick();
  assert.equal(attrs.get('data-bgui'), 'dark');
  assert.match(attrs.get('viewBox'), /^0 -232\.8 400 865\.6$/);
  assert.equal(renders[0].options.still, true);
  assert.deepEqual(Array.from(renders[0].spec.words), []);
  assert.equal(renders[0].spec.name, '');
  assert.equal(renders[0].spec.tags, undefined);
  assert.equal(renders[0].spec.asks, undefined);
  assert.equal(renders[0].spec.line, undefined);
  assert.equal(renders[0].spec.props, look.props);
  assert.equal(look.name, 'Owner', 'the saved scene is not changed');

  context.innerWidth = 1440; context.innerHeight = 900;
  context.bgSet({ ...look, bg: '#fafaf7' }); await tick();
  assert.equal(attrs.get('data-bgui'), 'light');
  assert.equal(attrs.get('viewBox'), '-120.0 0 640.0 400');
  box.getBoundingClientRect = () => ({ width: 880, height: 850 });
  context.bgPaint();
  assert.equal(attrs.get('viewBox'), '-7.1 0 414.1 400', 'the background uses the home frame, not the browser width');
  assert.equal(stops, 2);
  context.bgSet({ ...look, default: true }); await tick();
  assert.equal(attrs.has('data-bgui'), false);
  assert.equal(stops, 3);
  fail = true;
  context.bgSet(look); await tick();
  assert.equal(attrs.has('data-bgui'), false);
  fail = false;
  context.bgSet(look); context.bgSet(null); await tick();
  assert.equal(attrs.has('data-bgui'), false, 'a late engine load cannot restore a cleared scene');
});

function attributes(tag) {
  const attrs = new Map([...tag.matchAll(/ ([\w-]+)(?:="([^"]*)")?/g)].map(([, key, value = '']) => [key, value]));
  return {
    hasAttribute: key => attrs.has(key),
    getAttribute: key => attrs.get(key) ?? null,
    setAttribute: (key, value) => attrs.set(key, value),
    removeAttribute: key => attrs.delete(key),
  };
}

function button(markup, attr, value) {
  const element = [...markup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].find(([, tag]) => {
    const attrs = attributes(tag);
    return value === undefined ? attrs.hasAttribute(attr) : attrs.getAttribute(attr) === value;
  });
  assert.ok(element, `rendered button with ${attr}`);
  const attrs = attributes(element[1]);
  const go = { outerHTML: element[2].match(/<span class="go(?: said)?"[\s\S]*$/)?.[0] };
  const b = {
    ...attrs, dataset: { go: attrs.getAttribute('data-go') },
    matches: () => false,
    closest: selector => selector === 'button' || selector === `[${attr}]` ? b : null,
    querySelector: selector => selector === '.go' ? go : null,
  };
  return b;
}

function page({ clipboard = {}, respond, channels = {} } = {}) {
  const timers = new Map(), listeners = {}, requests = [], agents = [];
  const statuses = { byo: { textContent: '' } }, flashes = [];
  const flashEl = {
    className: '', innerHTML: '', setAttribute() {}, removeAttribute() {},
    classList: { add(c) { if (c === 'on') flashes.push({ kind: flashEl.className.split(' ')[1], text: flashEl.innerHTML.replace(/<[^>]+>/g, '').slice(1) }); }, remove() {} },
  };
  let timerId = 0;
  const addListener = (name, fn) => (listeners[name] ??= []).push(fn);
  const context = vm.createContext({
    ME: { person: { name: 'Example Person', handle: 'example' }, channels },
    API: '/api', lang: 'en', phone: false, ios: false,
    location: { hostname: 'example.example.invalid', origin: 'https://example.example.invalid' }, navigator: { userAgent: 'Safari', clipboard },
    document: {
      addEventListener: addListener,
      createElement: () => flashEl, body: { appendChild() {} },
      getElementById: id => ({ 'byo-status': statuses.byo, kitmenu: { hidden: true } })[id],
      querySelector: () => null,
      querySelectorAll: selector => selector === '[data-go="agent"]' ? agents : [],
    },
    L: (_zh, en) => en, esc: String,
    fetch: (url, { method, body, signal } = {}) => {
      const reply = Promise.withResolvers();
      const request = { url, method, signal, ...JSON.parse(body || '{}'), ...reply };
      requests.push(request);
      if (respond) reply.resolve(respond(request));
      return reply.promise;
    },
    addEventListener: addListener,
    setTimeout: (fn, delay) => { timers.set(++timerId, { fn, delay }); return timerId; },
    clearTimeout: id => timers.delete(id),
    Blob, AbortController,
    ClipboardItem: class { constructor(items) { this.text = items['text/plain']; } },
  });
  context.window = context;
  vm.runInContext(source, context);
  const dispatch = (name, target) => listeners[name].map(fn => fn({ target, preventDefault() {} })).at(-1);
  return {
    requests, timers, statuses, flashes, context, dispatch,
    get flash() { return flashes.at(-1); },
    renderAgent() {
      const b = button(context.apps().filter(x => x.k === 'agent').map(context.row).join(''), 'data-go', 'agent');
      agents.splice(0, agents.length, b);
      return b;
    },
    expireTimer(delay) {
      const timer = [...timers].find(([, entry]) => entry.delay === delay);
      assert.ok(timer, `scheduled timeout of ${delay}ms`);
      timers.delete(timer[0]);
      timer[1].fn();
    },
  };
}

test('the owner sees supported messengers and can open only configured channels', () => {
  const { context } = page();
  const messengers = () => [...context.apps()].filter(x => x.icon);
  assert.deepEqual(messengers().map(x => x.k), ['imessage', 'whatsapp', 'feishu', 'dingtalk', 'wechat']);
  for (const app of messengers()) {
    const markup = context.row(app);
    assert.match(markup, /Not connected/);
    assert.equal(button(markup, 'disabled').hasAttribute('data-go'), false);
  }
  context.ME.channels = { loop: true, feishu: 'https://feishu.example.invalid/' };
  const enabled = messengers().filter(app => !app.disabled);
  assert.deepEqual(enabled.map(x => x.k), ['imessage', 'whatsapp', 'feishu']);
  for (const app of enabled) {
    assert.equal(button(context.row(app), 'data-go', app.k).hasAttribute('disabled'), false);
  }
  context.phone = true;
  assert.equal(messengers().some(x => x.k === 'imessage'), false);
  context.ios = true;
  assert.equal(messengers().some(x => x.k === 'imessage'), true);
});

test('a channel handoff shows the configured URL only with a link code', async () => {
  const handoff = ({ channels = {}, code = 'K7Q2' } = {}) => {
    const flashes = [], said = [];
    const context = vm.createContext({
      L: (_zh, en) => en, esc: String, ME: { channels },
      handReady: async () => code, add: text => said.push(text),
      flash: (text, kind) => flashes.push({ kind, text }),
    });
    vm.runInContext(handoffSource, context);
    return { context, said, get flash() { return flashes.at(-1); } };
  };
  const channels = { feishu: 'https://feishu.example.invalid/' };
  const connected = handoff({ channels });
  await connected.context.toApp('feishu', 'Feishu');
  assert.match(connected.said[0], /<code>K7Q2<\/code>.*href="https:\/\/feishu\.example\.invalid\/"/);
  assert.equal(connected.flash, undefined);

  const unavailable = handoff({ channels, code: null });
  await unavailable.context.toApp('feishu', 'Feishu');
  assert.equal(unavailable.said.length, 0);
  assert.deepEqual(unavailable.flash, { kind: 'bad', text: 'Could not get a link code. Try again.' });

  const unconfigured = handoff();
  await unconfigured.context.toApp('feishu', 'Feishu');
  assert.equal(unconfigured.said.length, 0);
  assert.deepEqual(unconfigured.flash, { kind: 'bad', text: 'This channel is not configured' });
});

test('BYO Agents blocks duplicate signing through the real button until the clipboard settles', async () => {
  let item;
  const copied = Promise.withResolvers();
  const p = page({ clipboard: {
    write(items) { [item] = items; return copied.promise; },
    writeText() { assert.fail('expected ClipboardItem'); },
  } });
  let b = p.renderAgent();
  const pending = p.dispatch('click', b);
  assert.ok(item, 'ClipboardItem is handed to write during the click');
  assert.match(b.querySelector('.go').outerHTML, /action-spinner/);
  assert.equal(b.getAttribute('aria-disabled'), 'true');
  assert.match(p.statuses.byo.textContent, /Preparing and copying/);
  p.dispatch('click', b);
  b = p.renderAgent();
  p.dispatch('click', b);
  assert.match(b.querySelector('.go').outerHTML, /action-spinner/);
  assert.equal(b.getAttribute('aria-disabled'), 'true');
  assert.equal(p.requests.length, 1);
  assert.equal(p.requests[0].url, '/api/mcp-key');
  assert.equal(p.requests[0].method, 'POST');
  p.requests[0].resolve(Response.json({ url: connectorUrl }));
  assert.ok((await (await item.text).text()).endsWith(connectorUrl));
  assert.match(b.querySelector('.go').outerHTML, /action-spinner/);
  copied.resolve();
  await pending;
  assert.match(b.querySelector('.go').outerHTML, />›</);
  assert.equal(b.getAttribute('aria-disabled'), null);
  assert.deepEqual(p.flash, { kind: 'ok', text: 'Copied your MCP address and how to add it. Paste it into your agent' });
  assert.equal(p.flashes.length, 1);
  assert.equal(p.statuses.byo.textContent, '');
});

test('BYO Agents copies nothing without a connector address and says so', async () => {
  const writes = [];
  const p = page({ clipboard: {
    write: () => Promise.reject(new Error('ClipboardItem rejected')),
    writeText(text) { writes.push(text); return Promise.resolve(); },
  } });
  const b = p.renderAgent();
  const first = p.dispatch('click', b);
  p.requests[0].reject(new Error('Offline'));
  await first;
  assert.deepEqual(writes, []);
  assert.deepEqual(p.flash, { kind: 'bad', text: 'Couldn’t copy. Tap again to retry' });
  assert.match(b.querySelector('.go').outerHTML, />›</);
  assert.equal(b.getAttribute('aria-disabled'), null);

  const retry = p.dispatch('click', b);
  assert.ok([...p.timers.values()].some(timer => timer.delay === 15000));
  p.requests[1].resolve(Response.json({ url: connectorUrl }));
  await retry;
  assert.ok(writes[0].endsWith(connectorUrl));
  assert.equal(p.flash.kind, 'ok');
});

test('a hung BYO request times out without copying, and a retry copies its own address', async () => {
  const items = [], writes = [];
  const p = page({ clipboard: {
    write([item]) {
      items.push(item);
      return item.text.then(blob => blob.text()).then(text => { writes.push(text); });
    },
    writeText(text) { writes.push(text); return Promise.resolve(); },
  } });
  const b = p.renderAgent();
  const first = p.dispatch('click', b);
  const hung = p.requests[0];
  assert.equal(items.length, 1, 'the first click synchronously hands off a ClipboardItem');
  p.expireTimer(15000);
  await first;
  assert.equal(hung.signal.aborted, true);
  assert.deepEqual(writes, []);
  assert.deepEqual(p.flash, { kind: 'bad', text: 'Couldn’t copy. Tap again to retry' });

  const retry = p.dispatch('click', b);
  hung.resolve(Response.json({ url: 'https://late.example.invalid/mcp' }));
  await tick();
  assert.deepEqual(writes, [], 'the expired request cannot copy');
  p.requests[1].resolve(Response.json({ url: connectorUrl }));
  await retry;
  assert.ok(writes[0].endsWith(connectorUrl));
  assert.equal(p.flash.text, 'Copied your MCP address and how to add it. Paste it into your agent');
});

// a plain button the delegated click handler reads: data-* attributes and a label
function plainButton(attrs, label = '') {
  const map = new Map(Object.entries(attrs));
  const b = {
    textContent: label, disabled: false, dataset: {},
    parentNode: { set outerHTML(markup) { b.replacedWith = markup; } },
    hasAttribute: key => map.has(key), getAttribute: key => map.get(key) ?? null,
    setAttribute: (key, value) => map.set(key, value), removeAttribute: key => map.delete(key),
    matches: () => false, closest: selector => selector === 'button' ? b : null,
    querySelector: () => null,
  };
  for (const [key, value] of map) if (key.startsWith('data-')) b.dataset[key.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = value;
  return b;
}

test('a copy button says copied at the top, and says so when the clipboard refuses', async () => {
  const writes = [];
  let refuse = false;
  const p = page({ clipboard: { writeText(text) { writes.push(text); return refuse ? Promise.reject(new Error('denied')) : Promise.resolve(); } } });
  const b = plainButton({ 'data-copy': 'line to copy' }, 'Copy');
  p.dispatch('click', b);
  await tick();
  assert.deepEqual(writes, ['line to copy']);
  assert.deepEqual(p.flash, { kind: 'ok', text: 'Copied' });
  assert.equal(b.textContent, 'Copy', 'the button keeps its own label');
  refuse = true;
  p.dispatch('click', b);
  await tick();
  assert.deepEqual(p.flash, { kind: 'bad', text: 'Couldn’t copy. Please copy it by hand' });
});

test('the connector address button gives its label back and says it missed, also when no url came', async () => {
  for (const reply of [() => Response.json({}), () => Response.json({ error: 'x' }, { status: 500 }), () => Promise.reject(new Error('offline'))]) {
    const p = page({ respond: reply });
    const b = plainButton({ 'data-mcp': '' }, 'Get my connector address');
    p.dispatch('click', b);
    assert.equal(b.textContent, 'Getting it…');
    assert.equal(b.disabled, true);
    for (let i = 0; i < 5; i++) await tick();
    assert.equal(b.textContent, 'Get my connector address');
    assert.equal(b.disabled, false);
    assert.deepEqual(p.flash, { kind: 'bad', text: 'Couldn’t get your connector address. Tap to try again' });
  }
  const p = page({ respond: () => Response.json({ url: connectorUrl }) });
  const b = plainButton({ 'data-mcp': '' }, 'Get my connector address');
  p.dispatch('click', b);
  for (let i = 0; i < 5; i++) await tick();
  assert.match(b.replacedWith, /connector\.example\.invalid/);
  assert.equal(p.flash, undefined);
});


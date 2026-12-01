import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../relink-onepager/neurips-site/site/index.html', import.meta.url), 'utf8');
function section(start, end) {
  const from = html.indexOf(start), to = html.indexOf(end, from);
  assert.ok(from >= 0 && to > from);
  return html.slice(from, to);
}
const source = [
  section('  var IMS =', '  function imOnce('),
  section('  function howHtml(', '  function howOnce('),
  section('  var CONN =', '  // the one picked, small inside the box'),
  section('  function apps(', '  // the whole profile page'),
  section('  var FLASH', '  // how to bring one\'s own agent'),
  section("  document.addEventListener('click', function(e){\n    if (e.target.closest('[data-hclose2]')", '  var langBtn ='),
].join('\n');
const tick = () => new Promise(resolve => setImmediate(resolve));
const connectorUrl = 'https://connector.example.invalid/mcp';
const loginUrl = 'https://login.example.invalid/connect';

function attributes(tag) {
  const attrs = new Map([...tag.matchAll(/ ([\w-]+)(?:="([^"]*)")?/g)].map(([, key, value = '']) => [key, value]));
  return {
    hasAttribute: key => attrs.has(key),
    getAttribute: key => attrs.get(key) ?? null,
    setAttribute: (key, value) => attrs.set(key, value),
    removeAttribute: key => attrs.delete(key),
  };
}

// Model just the nodes the delegated handlers touch, using the page's generated markup.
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

function page({ cached = {}, clipboard = {}, popup = null, respond } = {}) {
  const timers = new Map(), listeners = {}, requests = [], agents = [];
  const statuses = { byo: { textContent: '' } }, flashes = [];
  const flashEl = {
    className: '', innerHTML: '', setAttribute() {}, removeAttribute() {},
    classList: { add(c) { if (c === 'on') flashes.push({ kind: flashEl.className.split(' ')[1], text: flashEl.innerHTML.replace(/<[^>]+>/g, '').slice(1) }); }, remove() {} },
  };
  let drawer, panel, timerId = 0, opened = 0;
  const addListener = (name, fn) => (listeners[name] ??= []).push(fn);
  function detach() {
    if (panel) panel.isConnected = false;
    panel = null;
  }
  const field = {
    insertAdjacentHTML() {
      drawer = {
        id: 'tostack', closest: () => null, matches: () => false,
        querySelector: () => ({ set innerHTML(markup) {
          detach();
          if (!markup.includes('data-conn-panel')) return;
          const status = {
            ...attributes(markup.match(/<span[^>]+data-conn-status[^>]*>/)[0]),
            innerHTML: '', set textContent(value) { this.innerHTML = value; },
          };
          const switches = Object.fromEntries([...markup.matchAll(/<input[^>]+data-connk="([^"]+)"[^>]*>/g)].map(([tag, key]) => {
            const attrs = attributes(tag), classes = new Set();
            const lab = { classList: classes };
            classes.remove = classes.delete.bind(classes);
            return [key, { ...attrs, checked: attrs.hasAttribute('checked'), dataset: { connk: key }, closest: () => lab, lab }];
          }));
          panel = {
            status, switches, isConnected: true,
            querySelector: selector => selector === '[data-conn-status]' ? status : null,
            querySelectorAll: selector => selector === '[data-connk]' ? Object.values(switches) : [],
          };
        } }),
        remove() { detach(); drawer = null; },
      };
    },
  };
  const context = vm.createContext({
    ME: { person: { name: 'Example Person' }, invited: true, facets: {} },
    API: '/api', NODE: 'neurips-2026', lang: 'en', phone: false, ios: false, SHEETQ: null,
    location: { hostname: 'person.example.invalid' }, navigator: { userAgent: 'Safari', clipboard },
    document: {
      addEventListener: addListener,
      createElement: () => flashEl, body: { appendChild() {} },
      getElementById: id => ({ tostack: drawer, 'byo-status': statuses.byo, kitmenu: { hidden: true } })[id],
      querySelector: selector => ({ '#form .field': field, '[data-conn-panel]': panel })[selector] ?? null,
      querySelectorAll: selector => selector === '[data-go="agent"]' ? agents : panel?.querySelectorAll(selector) ?? [],
    },
    localStorage: { getItem: () => '' },
    stackHtml: () => '<div id="tostack"><div class="spanel"></div></div>',
    L: (_zh, en) => en, esc: String, SVG: () => '<svg></svg>',
    evHtml: () => '', knocks: () => [], vibePools: () => ({ h: [] }),
    lsGet: () => cached, lsSet: (_key, value) => { cached = value; },
    session: async () => ({}),
    fetch: (url, { method, body, signal }) => {
      const reply = Promise.withResolvers();
      const request = { url, method, signal, ...JSON.parse(body || '{}'), ...reply };
      requests.push(request);
      if (respond) reply.resolve(respond(request));
      return reply.promise;
    },
    addEventListener: addListener,
    open: () => { opened++; return popup; },
    setTimeout: (fn, delay) => { timers.set(++timerId, { fn, delay }); return timerId; },
    clearTimeout: id => timers.delete(id),
    setInterval() {},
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
      const b = button(context.imStep(), 'data-go', 'agent');
      agents.splice(0, agents.length, b);
      return b;
    },
    connectors: button(context.howHtml(), 'data-hwctx'),
    get panel() { return panel; },
    get drawer() { return drawer; },
    get opened() { return opened; },
    expireTimer(delay) {
      const timer = [...timers].find(([, entry]) => entry.delay === delay);
      assert.ok(timer, `scheduled timeout of ${delay}ms`);
      timers.delete(timer[0]);
      timer[1].fn();
    },
  };
}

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
  assert.equal(p.requests[0].url, '/api/mcp-key?node=neurips-2026');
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

test('a hung BYO request times out to the join instruction and a retry copies its own address', async () => {
  const items = [], writes = [];
  const p = page({ clipboard: {
    write([item]) {
      items.push(item);
      return item.text.then(blob => blob.text()).then(text => { writes.push(text); });
    },
  } });
  const b = p.renderAgent();
  const first = p.dispatch('click', b);
  const hung = p.requests[0];
  assert.equal(items.length, 1, 'the first click synchronously hands off a ClipboardItem');
  p.dispatch('click', b);
  assert.equal(p.requests.length, 1);
  await tick();
  assert.deepEqual(writes, []);
  assert.equal(b.getAttribute('aria-disabled'), 'true');

  p.expireTimer(15000);
  await first;
  assert.equal(hung.signal.aborted, true);
  assert.match(writes[0], /agent\.md.*get me into a network/);
  assert.deepEqual(p.flash, { kind: 'ok', text: 'Copied the join instruction. Send it to your agent' });
  assert.equal(b.getAttribute('aria-disabled'), null);

  const retry = p.dispatch('click', b);
  assert.equal(items.length, 2);
  hung.resolve(Response.json({ url: 'https://late.example.invalid/mcp' }));
  await tick();
  assert.equal(writes.length, 1, 'the expired request cannot copy again');
  assert.equal(b.getAttribute('aria-disabled'), 'true');
  p.requests[1].resolve(Response.json({ url: connectorUrl }));
  await retry;
  assert.equal(writes.length, 2);
  assert.ok(writes[1].endsWith(connectorUrl));
  assert.equal(p.flash.text, 'Copied your MCP address and how to add it. Paste it into your agent');
  assert.deepEqual([...p.timers.values()].map(timer => timer.delay), [2400], 'the new message takes the place of the last and fades by itself');
});

test('BYO Agents retries clipboard writes with the join instruction and replaces prior feedback safely', async () => {
  const plain = Promise.withResolvers(), writes = [];
  const p = page({ clipboard: {
    write: () => Promise.reject(new Error('ClipboardItem rejected')),
    writeText(text) { writes.push(text); return writes.length === 1 ? Promise.resolve() : plain.promise; },
  } });
  const b = p.renderAgent();
  const first = p.dispatch('click', b);
  p.requests[0].reject(new Error('Offline'));
  await first;
  assert.match(writes[0], /agent\.md.*get me into a network/);
  assert.equal(p.flash.kind, 'ok');

  const retry = p.dispatch('click', b);
  assert.ok([...p.timers.values()].some(timer => timer.delay === 15000));
  p.requests[1].resolve(Response.json({}, { status: 503 }));
  await tick();
  assert.equal(writes[1], writes[0]);
  assert.match(b.querySelector('.go').outerHTML, /action-spinner/);
  plain.reject(new Error('Clipboard access denied'));
  await retry;
  assert.deepEqual(p.flash, { kind: 'bad', text: 'Couldn’t copy. Tap again to retry' });
  assert.match(b.querySelector('.go').outerHTML, />›</);
  assert.equal(b.getAttribute('aria-disabled'), null);
});

test('Connectors opens with its cache and waits for overlapping foreground status reads', async () => {
  const p = page({ cached: { outlook: 1 } });
  const opened = p.dispatch('click', p.connectors);
  const { status, switches } = p.panel;
  assert.equal(switches.outlook.checked, true);
  assert.equal(status.getAttribute('role'), 'status');
  assert.match(status.innerHTML, /action-spinner.*Loading connector status/);
  const focused = p.dispatch('focus');
  const poll = p.context.connRead();
  await tick();
  assert.equal(p.requests.length, 3);
  assert.ok(p.requests.every(r => r.url === '/api/connect' && r.op === 'status'));
  p.requests[2].resolve(Response.json({ connections: [] }));
  await poll;
  assert.equal(switches.luma.checked, false);
  assert.equal(p.context.lsGet('nr-conn').luma, 0);
  assert.match(status.innerHTML, /action-spinner/);
  p.requests[0].resolve(Response.json({ connections: [{ provider: 'luma', ok: true }] }));
  await opened;
  assert.equal(switches.luma.checked, true, 'the earlier request arrives with the completed authorization');
  assert.equal(p.context.lsGet('nr-conn').luma, 1);
  assert.match(status.innerHTML, /action-spinner/);
  p.requests[1].reject(new Error('Offline'));
  await focused;
  assert.equal(status.innerHTML, '');
});

test('a late success refreshes reopened Connectors while its own status request is pending', async () => {
  const p = page({ cached: { outlook: 1 } });
  const old = p.dispatch('click', p.connectors);
  const oldPanel = p.panel;
  p.dispatch('click', p.drawer);
  assert.equal(p.panel, null);
  const reopened = p.dispatch('click', p.connectors);
  assert.equal(p.panel.switches.outlook.checked, true, 'the reopened panel starts with cached values');
  await tick();
  p.requests[0].resolve(Response.json({ connections: [] }));
  await old;
  assert.equal(oldPanel.status.innerHTML, '');
  assert.match(p.panel.status.innerHTML, /action-spinner/);
  assert.equal(p.panel.switches.outlook.checked, false, 'the old success refreshes the current panel');
  p.requests[1].resolve(Response.json({}, { status: 503 }));
  await reopened;
  assert.equal(p.panel.status.innerHTML, '');
  assert.equal(p.context.lsGet('nr-conn').outlook, 0);
  assert.equal(p.panel.switches.outlook.checked, !!p.context.lsGet('nr-conn').outlook);
});

test('a fast status response clears the indicator and replaces cached switch values', async () => {
  const p = page({
    cached: { outlook: 1 },
    respond: () => Response.json({ connections: [{ provider: 'luma', ok: true }] }),
  });
  const opened = p.dispatch('click', p.connectors);
  assert.match(p.panel.status.innerHTML, /action-spinner/);
  await opened;
  assert.equal(p.panel.status.innerHTML, '');
  assert.equal(p.panel.switches.outlook.checked, false);
  assert.equal(p.panel.switches.luma.checked, true);
});

test('connector authorization keeps the switch waiting until status confirms the connection', async () => {
  const popup = { document: { body: { style: {} } }, location: {}, close() { this.closed = true; } };
  const p = page({ popup });
  const opened = p.dispatch('click', p.connectors);
  const { luma } = p.panel.switches;
  luma.checked = true;
  p.dispatch('change', luma);
  assert.equal(p.opened, 1, 'the authorization window opens during the change event');
  assert.equal(luma.lab.classList.has('busy'), true);
  await tick();
  assert.deepEqual(p.requests.map(r => r.op), ['status', 'link']);
  p.requests[0].resolve(Response.json({ connections: [] }));
  await opened;
  p.requests[1].resolve(Response.json({ url: loginUrl }));
  await tick();
  assert.equal(popup.location.href, loginUrl);
  assert.equal(luma.lab.classList.has('busy'), true);
  assert.equal(luma.checked, true);
  assert.equal(p.context.lsGet('nr-conn').luma, 0);
  assert.equal(p.panel.status.innerHTML, '');

  const confirmation = p.context.connRead();
  await tick();
  p.requests[2].resolve(Response.json({ connections: [{ provider: 'luma', ok: true }] }));
  await confirmation;
  assert.equal(luma.lab.classList.has('busy'), false);
  assert.equal(luma.checked, true);
  assert.equal(p.context.lsGet('nr-conn').luma, 1);
});

test('a failed disconnect and status recheck leave the switch waiting and retain cached state', async () => {
  const p = page({ cached: { outlook: 1 } });
  const opened = p.dispatch('click', p.connectors);
  const { outlook } = p.panel.switches;
  await tick();
  p.requests[0].resolve(Response.json({ connections: [{ provider: 'outlook', ok: true }] }));
  await opened;
  outlook.checked = false;
  p.dispatch('change', outlook);
  await tick();
  assert.equal(p.requests[1].op, 'off');
  p.requests[1].reject(new Error('Offline'));
  await tick();
  assert.equal(p.requests[2].op, 'status');
  assert.equal(p.panel.status.innerHTML, '');
  p.requests[2].reject(new Error('Offline'));
  await tick();
  assert.equal(outlook.lab.classList.has('busy'), true);
  assert.equal(p.panel.status.innerHTML, '');
  assert.equal(p.context.lsGet('nr-conn').outlook, 1);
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

test('a mode that could not be saved is a message at the top, not a line in the chat', async () => {
  const said = [];
  const p = page({ respond: request => request.url === '/api/self' ? new Response('', { status: 500 }) : Response.json({}) });
  Object.assign(p.context, { paintTodo() {}, add: (markup, cls) => said.push([markup, cls]), pendAdd() {} });
  await p.dispatch('click', plainButton({ 'data-mode': 'active' }));
  assert.deepEqual(said, []);
  assert.deepEqual(p.flash, { kind: 'bad', text: 'Couldn’t save that. Try again shortly' });
});

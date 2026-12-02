import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../../relink-onepager/chat-site/site/index.html', import.meta.url), 'utf8');
// Run the actual rendering/send/error functions, replacing only browser surfaces and transport.
const source = html.slice(html.indexOf('  async function showReply('), html.indexOf("  form.addEventListener('submit'"));
const flush = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); await new Promise(setImmediate); };
const reference = '12345678-1234-4234-8234-123456789abc';
class Element {
  constructor(tag = 'div') { this.tagName = tag; this.children = []; this.listeners = new Map(); this.value = ''; this.className = ''; this.disabled = false; this.isConnected = true; this.attributes = {}; this._text = ''; this.classList = { toggle() {} }; }
  set textContent(value) { this._text = String(value); this.children = []; }
  get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
  appendChild(child) { child.parent = this; this.children.push(child); return child; }
  setAttribute(key, value) { this.attributes[key] = value; }
  addEventListener(type, callback) { this.listeners.set(type, callback); }
  remove() { this.isConnected = false; if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); }
  after(child) { this.parent?.appendChild(child); }
  focus() { this.focused = true; }
  async click() { await this.listeners.get('click')?.(); }
}
function fixture({ zh = true, respond } = {}) {
  const log = new Element(), q = new Element('input'), send = new Element('button'), field = new Element();
  const listeners = new Map(), timers = new Map(), requests = [], copied = [];
  let timerId = 0, clock = 0;
  const bubble = (cls, text) => { const element = new Element(); element.className = 'msg ' + cls; element.textContent = text; log.appendChild(element); return element; };
  const session = () => Response.json({ ok: true, principal: { contact: 'web-test123' } });
  const sandbox = vm.createContext({
    zh, log, q, send, field, RELAY: '/api', lang: zh ? 'zh-Hans-CN' : 'en',
    L: { sent: zh ? '已送达' : 'Delivered', busy: zh ? '正在问网络里的 bot…' : 'Asking the bots…', fast: zh ? '问得有点快，歇一会儿再来。' : 'Too many messages. Try again later.' },
    document: { createElement: tag => new Element(tag) }, window: { addEventListener: (type, fn) => listeners.set(type, fn) },
    navigator: { clipboard: { async writeText(value) { copied.push(value); } } },
    fetch: async (url, options) => { requests.push({ url, options }); return respond ? respond(url, options, { session, q, sandbox }) : url.endsWith('/session') ? session() : Response.json({ reply: 'answer' }); },
    AbortController, TextDecoder, Promise, console, bubble, dots: () => bubble('in typing', ''), down() {}, say: (element, text) => { element.textContent = text; },
    IMG: /^never-match-images-in-text-fixture$/, decks: {}, sleep: async () => {},
    setTimeout(fn, ms) { const id = ++timerId; timers.set(id, { fn, ms, at: clock + ms }); return id; },
    clearTimeout(id) { timers.delete(id); }, setInterval() { return ++timerId; }, clearInterval() {},
  });
  vm.runInContext(source, sandbox);
  sandbox.cur = { node: 'event' };
  const h = {
    sandbox, log, q, send, requests, copied, timers,
    ask: text => { q.value = text; return sandbox.ask(text); },
    errors: () => log.children.filter(element => element.attributes.role === 'alert'),
    answers: () => log.children.filter(element => element.className === 'msg in'),
    actions: () => h.errors().at(-1)?.children.filter(element => element.tagName === 'button') || [],
    async emit(type) { listeners.get(type)?.(); await flush(); },
    async runTimers(ms) { for (const [id, timer] of [...timers]) if (timer.ms === ms) { timers.delete(id); timer.fn(); } await flush(); },
    async advance(ms) {
      const target = clock + ms;
      while (true) {
        const next = [...timers].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        clock = next[1].at; timers.delete(next[0]); next[1].fn(); await flush();
      }
      clock = target; await flush();
    },
  };
  return h;
}
function ndjson(lines, { newline = true, open = false } = {}) {
  let controller;
  const stream = new ReadableStream({ start(value) { controller = value; for (const line of lines) value.enqueue(new TextEncoder().encode(JSON.stringify(line) + '\n')); if (!open) value.close(); } });
  if (!newline) return new Response(lines.map(line => JSON.stringify(line)).join('\n'), { headers: { 'content-type': 'application/x-ndjson' } });
  return { response: new Response(stream, { headers: { 'content-type': 'application/x-ndjson' } }), controller };
}
const noRaw = h => assert.doesNotMatch(h.log.textContent, /private-stack|secret-token|<script>|Error: database/);

test('identity failures show a safe actionable message, preserve new input, and never send chat', async () => {
  const h = fixture({ respond: (url, _options, { q }) => { q.value = 'new unsent question'; return Response.json({ error: 'Error: database private-stack', request_id: reference }, { status: 503 }); } });
  await h.ask('original question');
  assert.equal(h.requests.length, 1);
  assert.equal(h.errors().length, 1);
  assert.match(h.errors()[0].textContent, /确认聊天身份/);
  assert.match(h.errors()[0].textContent, new RegExp(reference));
  assert.equal(h.q.value, 'new unsent question');
  await h.actions()[0].click();
  assert.equal(h.q.value, 'new unsent question');
  assert.match(h.actions()[0].textContent, /有新内容/);
  await h.actions()[1].click();
  assert.deepEqual(h.copied, [reference]);
  assert.equal(h.sandbox.busy, false); noRaw(h);
});

test('identity exceptions, malformed JSON and empty contacts fail safely in both locales', async () => {
  for (const zh of [true, false]) for (const mode of ['network', 'json', 'contact']) {
    const h = fixture({ zh, respond: () => {
      if (mode === 'network') throw new Error('private-stack secret-token');
      if (mode === 'json') return new Response('Error: database private-stack', { status: 500 });
      return Response.json({ ok: true, principal: { contact: '' } });
    } });
    await h.ask('question');
    assert.equal(h.errors().length, 1);
    assert.match(h.errors()[0].textContent, zh ? /身份|连接/ : /identity|connection/i);
    assert.equal(h.requests.length, 1); assert.equal(h.send.disabled, false); noRaw(h);
  }
});

test('non-2xx HTTP errors map status to friendly copy and restore text without resending', async () => {
  for (const status of [400, 401, 403, 429, 500, 503]) {
    const h = fixture({ respond: (url, _options, { session }) => url.endsWith('/session') ? session() : Response.json({ error: '<script>secret-token</script>', request_id: reference }, { status }) });
    await h.ask('original question');
    assert.equal(h.errors().length, 1);
    assert.match(h.errors()[0].textContent, new RegExp(reference));
    await h.actions()[0].click();
    assert.equal(h.q.value, 'original question');
    assert.equal(h.requests.filter(request => request.url === '/api/chat').length, 1);
    assert.equal(h.sandbox.busy, false); noRaw(h);
  }
});

test('invalid references and raw error strings are never rendered', async () => {
  const h = fixture({ zh: false, respond: (url, _options, { session }) => url.endsWith('/session') ? session() : Response.json({ error: 'private-stack', request_id: '<script>secret-token</script>' }, { status: 500, headers: { 'x-request-id': 'invalid/private-stack' } }) });
  await h.ask('question');
  assert.equal(h.errors().length, 1); assert.equal(h.actions().length, 1);
  assert.match(h.errors()[0].textContent, /could not be completed/); noRaw(h);
});

test('stream error remains visible after partial output and takes priority over an existing reply', async () => {
  const { response } = ndjson([{ type: 'part', text: 'kept answer' }, { type: 'reply', reply: 'kept answer' }, { type: 'error', error: 'Error: database private-stack', request_id: reference }, { type: 'part', text: 'ignored after terminal error' }]);
  const h = fixture({ respond: (url, _options, { session }) => url.endsWith('/session') ? session() : response });
  await h.ask('question');
  assert.deepEqual(h.answers().map(element => element.textContent), ['kept answer']);
  assert.equal(h.errors().length, 1);
  assert.match(h.errors()[0].textContent, new RegExp(reference)); noRaw(h);
});

test('an explicit stream error ends waiting even when the transport remains open', async () => {
  const { response } = ndjson([{ type: 'error', error: 'private-stack', request_id: reference }], { open: true });
  const h = fixture({ respond: (url, _options, { session }) => url.endsWith('/session') ? session() : response });
  await h.ask('question');
  assert.equal(h.errors().length, 1); assert.equal(h.sandbox.busy, false); noRaw(h);
});

test('EOF without a reply and abrupt reader failure preserve parts and show an error', async () => {
  for (const abrupt of [false, true]) {
    let response;
    if (abrupt) {
      let sent = false;
      response = new Response(new ReadableStream({ pull(controller) { if (!sent) { sent = true; controller.enqueue(new TextEncoder().encode('{"type":"part","text":"kept answer"}\n')); } else controller.error(new Error('private-stack')); } }), { headers: { 'content-type': 'application/x-ndjson' } });
    } else response = ndjson([{ type: 'part', text: 'kept answer' }]).response;
    const h = fixture({ respond: (url, _options, { session }) => url.endsWith('/session') ? session() : response });
    await h.ask('question');
    assert.equal(h.errors().length, 1);
    assert.deepEqual(h.answers().map(element => element.textContent), ['kept answer']);
    assert.equal(h.send.disabled, false); noRaw(h);
  }
});

test('UTF-8 split chunks and a final reply without newline finish normally', async () => {
  const bytes = new TextEncoder().encode('{"type":"reply","reply":"正常回答"}');
  const response = new Response(new ReadableStream({ start(controller) { for (const byte of bytes) controller.enqueue(Uint8Array.of(byte)); controller.close(); } }), { headers: { 'content-type': 'application/x-ndjson' } });
  const h = fixture({ respond: (url, _options, { session }) => url.endsWith('/session') ? session() : response });
  await h.ask('question');
  assert.deepEqual(h.answers().map(element => element.textContent), ['正常回答']); assert.equal(h.errors().length, 0);
});

test('malformed tail, malformed JSON response and JSON error with reply are actionable failures', async () => {
  for (const response of [new Response('{"type":"part","text":"kept answer"}\n{invalid', { headers: { 'content-type': 'application/x-ndjson' } }), new Response('private-stack', { headers: { 'content-type': 'application/json' } }), Response.json({ reply: 'must not render on failure', error: 'private-stack', request_id: reference })]) {
    const h = fixture({ respond: (url, _options, { session }) => url.endsWith('/session') ? session() : response });
    await h.ask('question'); assert.equal(h.errors().length, 1); assert.doesNotMatch(h.log.textContent, /must not render/); noRaw(h);
  }
});

test('identity and chat header timeouts unlock sending; a manual later send can succeed', async () => {
  for (const phase of ['identity', 'chat']) {
    let fail = true;
    const h = fixture({ respond: (url, _options, { session }) => {
      if (fail && (phase === 'identity' ? url.endsWith('/session') : url.endsWith('/chat'))) return new Promise(() => {});
      return url.endsWith('/session') ? session() : Response.json({ reply: 'recovered answer' });
    } });
    const pending = h.ask('first question'); await flush();
    h.q.value = 'new input'; await h.runTimers(phase === 'identity' ? 15000 : 60000); await pending;
    assert.equal(h.errors().length, 1); assert.equal(h.q.value, 'new input'); assert.equal(h.sandbox.busy, false);
    fail = false; await h.ask('later manual question');
    assert.match(h.log.textContent, /recovered answer/); assert.equal(h.errors().length, 1);
  }
});

test('idle stream timeout shows failure after parts; ping activity refreshes the idle deadline', async () => {
  const { response, controller } = ndjson([{ type: 'part', text: 'kept answer' }], { open: true });
  const h = fixture({ respond: (url, _options, { session }) => url.endsWith('/session') ? session() : response });
  const pending = h.ask('question'); await flush();
  const first = [...h.timers].filter(([, timer]) => timer.ms === 45000).map(([id]) => id);
  controller.enqueue(new TextEncoder().encode('{"type":"ping","t":1}\n')); await flush();
  assert.equal(h.errors().length, 0);
  assert.ok(first.every(id => !h.timers.has(id)), 'successful read replaces its idle timeout');
  await h.runTimers(45000); await pending;
  assert.deepEqual(h.answers().map(element => element.textContent), ['kept answer']); assert.equal(h.errors().length, 1);
  assert.match(h.errors()[0].textContent, /超时/);
});

test('normal multi-part answer with pings is not mistaken for a failed stream', async () => {
  const { response } = ndjson([{ type: 'ack' }, { type: 'ping' }, { type: 'part', text: 'first answer' }, { type: 'status', text: 'private-stack' }, { type: 'ping' }, { type: 'part', text: 'second answer' }, { type: 'reply', reply: 'first answer\n\nsecond answer' }]);
  const h = fixture({ respond: (url, _options, { session }) => url.endsWith('/session') ? session() : response });
  await h.ask('question');
  assert.deepEqual(h.answers().map(element => element.textContent), ['first answer', 'second answer']);
  assert.equal(h.errors().length, 0); noRaw(h);
});

test('page lifecycle cancels silently and a late old response cannot affect a new send', async () => {
  let release, count = 0;
  const h = fixture({ respond: (url, _options, { session }) => {
    if (url.endsWith('/session')) return session();
    return ++count === 1 ? new Promise(resolve => { release = resolve; }) : Response.json({ reply: 'new answer' });
  } });
  const old = h.ask('old question'); await flush();
  h.q.value = 'new unsent input'; await h.emit('pagehide'); await old;
  assert.equal(h.errors().length, 0); assert.equal(h.q.value, 'new unsent input');
  await h.emit('pageshow'); await h.ask('new question');
  release(Response.json({ error: 'private-stack', request_id: reference }, { status: 500 })); await flush();
  assert.equal(h.errors().length, 0); assert.deepEqual(h.answers().map(element => element.textContent), ['new answer']);
  assert.equal(h.sandbox.busy, false); assert.equal(h.send.disabled, false);
});

test('parallel submits cannot duplicate a pending chat write', async () => {
  let release;
  const h = fixture({ respond: (url, _options, { session }) => url.endsWith('/session') ? session() : new Promise(resolve => { release = resolve; }) });
  const first = h.ask('first'); await flush();
  await h.sandbox.ask('second');
  assert.equal(h.requests.filter(request => request.url === '/api/chat').length, 1);
  release(Response.json({ reply: 'answer' })); await first;
});

test('leaving while answer animation waits prevents old paragraphs entering the restored page', async () => {
  const h = fixture({ respond: (url, _options, { session }) => url.endsWith('/session') ? session() : Response.json({ reply: 'old first\n\nold late' }) });
  let finishPause;
  h.sandbox.sleep = () => new Promise(resolve => { finishPause = resolve; });
  const pending = h.ask('question'); await flush();
  assert.match(h.log.textContent, /old first/);
  await h.emit('pagehide'); await h.emit('pageshow');
  finishPause(); await pending;
  assert.doesNotMatch(h.log.textContent, /old late/);
  assert.equal(h.errors().length, 0);
  assert.equal(h.sandbox.busy, false);
});


test('heartbeat-only streams cannot extend the five-minute turn deadline', async () => {
  const { response, controller } = ndjson([{ type: 'ack', request_id: reference }], { open: true });
  const h = fixture({ respond: (url, _options, { session }) => url.endsWith('/session') ? session() : response });
  const pending = h.ask('question'); await flush();
  const max = [...h.timers].find(([, timer]) => timer.ms === 300000);
  assert.ok(max);
  h.q.value = 'new unsent input';
  for (let i = 0; i < 9; i++) {
    await h.advance(30000);
    controller.enqueue(new TextEncoder().encode('{"type":"ping"}\n')); await flush();
    assert.equal(h.errors().length, 0);
    assert.equal(h.timers.get(max[0]).at, 300000);
  }
  await h.advance(30000); await pending;
  assert.equal(h.errors().length, 1); assert.match(h.errors()[0].textContent, /超时/);
  assert.match(h.errors()[0].textContent, new RegExp(reference));
  assert.equal(h.sandbox.busy, false); assert.equal(h.send.disabled, false);
  assert.equal(h.q.value, 'new unsent input');
  assert.equal(h.requests.filter(request => request.url === '/api/chat').length, 1);
  assert.equal([...h.timers.values()].some(timer => timer.ms === 300000), false);
});

test('a normally progressing long answer completes before the cap and clears its deadline', async () => {
  const { response, controller } = ndjson([{ type: 'ack' }], { open: true });
  const h = fixture({ respond: (url, _options, { session }) => url.endsWith('/session') ? session() : response });
  const pending = h.ask('question'); await flush();
  for (let i = 0; i < 8; i++) {
    await h.advance(30000);
    controller.enqueue(new TextEncoder().encode(JSON.stringify(i === 3 ? { type: 'part', text: 'kept long answer' } : { type: 'ping' }) + '\n')); await flush();
    assert.equal(h.errors().length, 0);
  }
  controller.enqueue(new TextEncoder().encode('{"type":"reply","reply":"kept long answer"}\n')); controller.close(); await pending;
  assert.equal(h.errors().length, 0); assert.deepEqual(h.answers().map(element => element.textContent), ['kept long answer']);
  assert.equal([...h.timers.values()].some(timer => timer.ms === 300000), false);
  await h.advance(300000); assert.equal(h.errors().length, 0);
});

test('success, failure and page lifecycle all clear the overall turn timer', async () => {
  for (const failure of [false, true]) {
    const h = fixture({ respond: (url, _options, { session }) => url.endsWith('/session') ? session() : Response.json(failure ? { error: 'unavailable' } : { reply: 'answer' }, { status: failure ? 503 : 200 }) });
    await h.ask('question');
    assert.equal([...h.timers.values()].some(timer => timer.ms === 300000), false);
  }
  const h = fixture({ respond: () => new Promise(() => {}) });
  const pending = h.ask('question'); await flush();
  await h.emit('pagehide'); await pending; await h.emit('pageshow');
  assert.equal([...h.timers.values()].some(timer => timer.ms === 300000), false);
  await h.advance(300000); assert.equal(h.errors().length, 0);
});

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

// Opt in with NEURIP_BROWSER=1. On Linux, set CHROME to the local Chromium executable.
const site = fileURLToPath(new URL('../../relink-onepager/neurips-site/site', import.meta.url));
const chromePath = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const localOnly = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; form-action 'self'; object-src 'none'; base-uri 'none'";
const mediaTypes = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json' };
const person = { id: 'p-fixture', handle: 'fixture', name: 'Fixture Owner', institution: 'Example Lab' };
const pair = { id: 'pair-fixture', state: 'open', dir: 'in', seen: true, person: { handle: 'peer', name: 'Fixture Peer', institution: 'Example Lab' } };
const settings = { name: person.name, institution: person.institution, role: 'Researcher', venue: 'Sydney', reach: 'quiet', mode: 'like', notify: 'now', when: ['count'], hide_co: false, accept: 'ask' };
const agendaSession = { id: 'fixture-session', venue: 'Sydney', kind: 'Oral Session', title: 'Fixture session',
  people: person.name, room: person.institution, start_utc: '2026-12-03T00:00:00Z', end_utc: '2026-12-03T01:00:00Z' };
const paper = { id: 'fixture-paper', venue: 'Sydney', eventtype: 'Oral', title: 'Fixture paper', authors: [person] };
const keys = { Enter: ['Enter', 13, '\r'], ' ': ['Space', 32, ' '], Tab: ['Tab', 9, ''], Escape: ['Escape', 27, ''] };

async function fixture(t, { analytics = false, uiOff = false, standalone = false, paperControl = false, buffered = false } = {}) {
  const state = { profile: { ...settings }, nextWrite: 200, writes: [], unread: { count: 1, latest: 1, read: 0 }, knock: 0, cursor: 1, delta: [], failConn: false, failThread: true, polls: 0, threads: 0 };
  state.uiBatches = [];
  state.messages = [];
  state.connections = ['gmail', 'google'];
  state.paperRequests = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const json = (data, status = 200) => res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(data));
    try {
      switch (url.pathname) {
        case '/me': return json({ invited: true, person, sources: {}, events: [], near: [], ...(analytics ? { facets: {} } : {}) });
        case '/pc/sessions': return json({ sessions: [agendaSession] });
        case '/pc/session/fixture-session': return json({ session: agendaSession, items: [] });
        case '/pc/topics': return json({ topics: [], total: 1 });
        case '/pc/papers':
          if (paperControl) { state.paperRequests.push({ url, reply: json }); return; }
          return json({ papers: [paper], total: 1 });
        case '/pc/paper/fixture-paper':
          if (paperControl) { state.paperRequests.push({ url, reply: json }); return; }
          return json({ paper, authors: [person] });
        case '/api/identity/session': return json({ ok: true, principal: { id: person.id, handle: person.handle } });
        case '/api/ui': {
          if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const raw = Buffer.concat(chunks).toString('utf8');
          state.uiBatches.push({ raw, batch: JSON.parse(raw) });
          return res.writeHead(204, { 'cache-control': 'no-store', ...(uiOff ? { 'x-ui': 'off' } : {}) }).end();
        }
        case '/api/connect': {
          if (!analytics) return json({});
          let raw = '';
          for await (const chunk of req) raw += chunk;
          const body = JSON.parse(raw || '{}');
          if (body.op === 'off') state.connections = state.connections.filter(provider => provider !== body.what);
          return json({ connections: state.connections.map(provider => ({ provider, ok: true })) });
        }
        case '/api/held': {
          let raw = '';
          for await (const chunk of req) raw += chunk;
          const id = JSON.parse(raw || '{}').reply_id;
          return json(buffered && id && id === state.replyId ? { recovery: { text: 'First paragraph\n\nLast paragraph' } } : {});
        }
        case '/api/chat': {
          if (buffered) {
            let raw = '';
            for await (const chunk of req) raw += chunk;
            const body = JSON.parse(raw);
            state.messages.push(body.text);
            state.replyId = body.reply_id;
            res.writeHead(200, { 'content-type': 'application/x-ndjson' });
            res.write(JSON.stringify({ type: 'part', text: 'First paragraph' }) + '\n');
            return; // The browser refreshes after this part, before any terminal frame.
          }
          if (!analytics) return json({});
          let raw = '';
          for await (const chunk of req) raw += chunk;
          state.messages.push(JSON.parse(raw).text);
          return res.writeHead(200, { 'content-type': 'application/x-ndjson' })
            .end(JSON.stringify({ type: 'reply', reply: 'Fixture reply' }) + '\n');
        }
        case '/api/self': {
          let raw = '';
          for await (const chunk of req) raw += chunk;
          const body = JSON.parse(raw || '{}');
          if (!Object.keys(body).length) return json(state.profile);
          const status = state.nextWrite;
          state.writes.push({ body, status });
          state.nextWrite = 200;
          if (status === 503) return json({ error: 'unavailable' }, status);
          if (status === 'unconfirmed') return json(state.profile);
          Object.assign(state.profile, body);
          return json(state.profile);
        }
        case '/api/conn': {
          state.polls++;
          if (state.failConn) return json({ error: 'unavailable' }, 503);
          const initial = !url.searchParams.has('since');
          const items = initial ? [pair] : state.delta.splice(0);
          if (!initial && items.length) state.cursor++;
          return json({ full: initial, items, cursor: String(state.cursor), badge: state.knock,
            ...(url.searchParams.get('unread') === '1' ? { unread: { [pair.id]: state.unread } } : {}) });
        }
        case '/api/conn/thread':
          state.threads++;
          if (state.failThread) return json({ error: 'unavailable' }, 503);
          state.unread = { ...state.unread, count: 0, read: state.unread.latest };
          return json({ items: [{ id: state.unread.latest, at: '2026-11-30T00:00:00.000Z', by: 'them', text: 'See you at the poster' }],
            ...(url.searchParams.get('unread') === '1' ? { unread: { id: pair.id, ...state.unread } } : {}) });
        case '/api/viewed': return json({ viewed: [] });
      }
      if (url.pathname.startsWith('/api/') || url.pathname === '/peer') return json({});
      const pathname = url.pathname === '/' ? '/index.html' : url.pathname === '/context' ? '/context.html' : decodeURIComponent(url.pathname);
      const file = resolve(site, '.' + pathname);
      if (file.startsWith(site + sep)) {
        const contents = await readFile(file);
        const html = standalone && pathname === '/index.html' ? contents.toString().replace('<html', '<html data-network="off" data-program="on"') : contents;
        const page = pathname === '/index.html' ? html.toString().replace('<head>', `<head><script>
          (${observeKeyboard.toString()})(); (${observeConnectionPolls.toString()})();
          ${analytics ? `(${observeUiRequests.toString()})();` : ''}
        </script>`) : contents;
        res.writeHead(200, { 'content-type': mediaTypes[extname(file)] || 'application/octet-stream',
          'content-security-policy': localOnly, 'cache-control': 'no-store' });
        if (pathname === '/index.html' && state.deferComposer) {
          const script = page.lastIndexOf('\n<script>');
          assert.ok(script > 0);
          res.write(page.slice(0, script));
          state.finishComposer = () => res.end(page.slice(script));
          return;
        }
        return res.end(page);
      }
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'EISDIR') return json({ error: 'fixture' }, 500);
    }
    return json({ error: 'not_found' }, 404);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return { state, base: `http://127.0.0.1:${server.address().port}` };
}

function observeKeyboard() {
  const describe = el => ({
    tag: el?.localName,
    id: el?.id || undefined,
    person: el?.dataset?.personKey,
    close: el?.hasAttribute?.('data-hclose2'),
  });
  const events = [];
  let before;
  for (const type of ['keydown', 'keypress', 'keyup', 'click']) {
    window.addEventListener(type, event => {
      events.push({ event, target: describe(event.target) });
      if (events.length > 12) events.shift();
    }, true);
  }
  window.fixtureKeyboard = {
    reset() { events.length = 0; before = describe(document.activeElement); },
    snapshot() {
      const dialog = document.querySelector('[data-hsheet2] [role="dialog"]');
      return {
        before, active: describe(document.activeElement),
        dialog: dialog ? { label: dialog.getAttribute('aria-label'), focused: dialog.contains(document.activeElement) } : null,
        events: events.map(({ event, target }) => ({
          type: event.type, key: event.key, shift: event.shiftKey, trusted: event.isTrusted,
          prevented: event.defaultPrevented, detail: event.type === 'click' ? event.detail : undefined, target,
        })),
      };
    },
  };
}

function observeConnectionPolls() {
  const fetch = window.fetch.bind(window);
  const polls = window.fixtureConnPolls = [];
  window.fetch = (input, init) => {
    const request = fetch(input, init);
    if (typeof input !== 'string' || !/^\/api\/conn(?:\?|$)/.test(input)) return request;
    const poll = { sequence: polls.length + 1 };
    polls.push(poll);
    request.then(response => {
      // Publish on the next task so the app's 503 handling has run before the assertion.
      setTimeout(() => { poll.status = response.status; }, 0);
    }, error => { poll.error = error.name; });
    return request;
  };
}

function observeUiRequests() {
  const requests = window.fixtureUiRequests = [];
  const fetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const request = fetch(input, init);
    if (input !== '/api/ui') return request;
    const record = { method: 'fetch', keepalive: init?.keepalive };
    requests.push(record);
    request.then(response => {
      // The collector's response handler runs before this task publishes the header.
      setTimeout(() => { record.off = response.headers.get('x-ui'); }, 0);
    }, error => { record.error = error.name; });
    return request;
  };
  const sendBeacon = navigator.sendBeacon.bind(navigator);
  navigator.sendBeacon = (url, body) => {
    if (url === '/api/ui') requests.push({ method: 'beacon', type: body?.type });
    return sendBeacon(url, body);
  };
}

async function browser(t, base, width, mobile) {
  const profile = await mkdtemp(join(tmpdir(), 'neurip-browser-'));
  const chrome = spawn(chromePath, [
    '--headless', '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--disable-background-networking',
    '--disable-component-update', '--disable-sync', '--no-first-run', '--no-default-browser-check',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--proxy-server=http://127.0.0.1:1',
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const pending = new Map();
  let id = 0, buffer = '', stopped;
  const stop = error => {
    stopped = error;
    for (const resolve of pending.values()) resolve({ error: { message: error.message } });
    pending.clear();
  };
  chrome.on('error', stop);
  chrome.on('exit', (code, signal) => stop(new Error(`Chrome exited (${signal || code})`)));
  const [input, output] = chrome.stdio.slice(3);
  input.on('error', stop);
  output.on('error', stop);
  output.setEncoding('utf8');
  output.on('data', chunk => {
    buffer += chunk;
    const frames = buffer.split('\0');
    buffer = frames.pop();
    for (const frame of frames) {
      const response = JSON.parse(frame);
      const resolve = pending.get(response.id);
      if (resolve) { pending.delete(response.id); resolve(response); }
    }
  });
  t.after(async () => {
    if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
      const exited = once(chrome, 'exit');
      chrome.kill('SIGKILL');
      await exited;
    }
    await rm(profile, { recursive: true, force: true });
  });
  async function send(method, params = {}, sessionId) {
    if (stopped) throw stopped;
    const command = { id: ++id, method, params, sessionId };
    const { promise, resolve } = Promise.withResolvers();
    pending.set(command.id, resolve);
    const timer = setTimeout(() => resolve({ error: { message: 'Timed out' } }), 5000);
    try {
      input.write(JSON.stringify(command) + '\0');
      const result = await promise;
      if (result.error) throw new Error(`${method}: ${result.error.message}`);
      return result.result;
    } finally {
      clearTimeout(timer);
      pending.delete(command.id);
    }
  }
  let target;
  await waitFor('Chrome startup', async () => {
    const { targetInfos } = await send('Target.getTargets');
    target = targetInfos.find(info => info.type === 'page');
    return !!target;
  });
  const { sessionId } = await send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  const page = (method, params) => send(method, params, sessionId);
  await page('Emulation.setDeviceMetricsOverride', { width, height: 850, deviceScaleFactor: 1, mobile });
  await page('Page.addScriptToEvaluateOnNewDocument', { source: `
    if (location.origin === ${JSON.stringify(base)}) localStorage.setItem('nr-lang', 'en');
  ` });
  async function evaluate(expression) {
    const response = await page('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw new Error(response.result.description || response.exceptionDetails.text);
    return response.result.value;
  }
  return {
    page, evaluate,
    async mouse(selector) {
      const point = await evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el || !el.getClientRects().length) throw new Error('Missing mouse target');
        el.scrollIntoView({ block: 'center' });
        const rect = el.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      })()`);
      await page('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', button: 'left', clickCount: 1 });
      await page('Input.dispatchMouseEvent', { ...point, type: 'mouseReleased', button: 'left', clickCount: 1 });
    },
    async goto(path) {
      const result = await page('Page.navigate', { url: base + path });
      assert.equal(result.errorText, undefined);
      await waitFor('navigation', () => evaluate(`location.href === ${JSON.stringify(base + path)} && document.readyState === 'complete'`));
      assert.equal(await evaluate('window.innerWidth'), width);
    },
    async key(key, shift = false) {
      const [code, windowsVirtualKeyCode, text] = keys[key];
      const attrs = { key, code, windowsVirtualKeyCode, modifiers: shift ? 8 : 0 };
      await evaluate('fixtureKeyboard.reset()');
      // Chromium generates the keypress used by native button activation from the keyDown text.
      await page('Input.dispatchKeyEvent', text
        ? { type: 'keyDown', ...attrs, text, unmodifiedText: text }
        : { type: 'rawKeyDown', ...attrs });
      await page('Input.dispatchKeyEvent', { type: 'keyUp', ...attrs });
      const report = await evaluate('fixtureKeyboard.snapshot()');
      const trusted = type => report.events.find(event => event.type === type && event.key === key && event.trusted && event.shift === shift);
      const down = trusted('keydown');
      assert.ok(down && trusted('keyup'), `CDP keyboard delivery failed for ${JSON.stringify(key)}: ${JSON.stringify(report)}`);
      if (text && !down.prevented) {
        assert.ok(trusted('keypress'), `Chromium did not deliver a trusted keypress for ${JSON.stringify(key)}: ${JSON.stringify(report)}`);
      }
      return report;
    },
  };
}

async function waitFor(label, check, diagnostics) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await sleep(25);
  }
  const details = diagnostics ? `\n${await diagnostics()}` : '';
  assert.fail(`Timed out waiting for ${label}${details}`);
}

async function click(evaluate, selector, doc = 'document') {
  const clicked = await evaluate(`(() => {
    const target = (${doc})?.querySelector(${JSON.stringify(selector)});
    if (!target) return false;
    target.click();
    return true;
  })()`);
  assert.ok(clicked, `Missing fixture control ${selector}`);
}
const option = value => `[data-pref="reach"][data-v="${value}"]`;
const peer = '[data-mperson][data-person-key="peer"]';
const unread = '[data-line-unread="pair-fixture"]';
const knock = '#todo-n [aria-hidden="true"]';
const top = '#todo-unread [data-unread-count]';
const dialog = '[data-hsheet2] [role="dialog"]';

for (const width of [1200, 375]) {
  test(`neu.rip at ${width}px in Chromium`, { skip: process.env.NEURIP_BROWSER !== '1', timeout: 45000 }, async t => {
    const { state, base } = await fixture(t);
    const { page, evaluate, goto, key } = await browser(t, base, width, width === 375);
    const diagnostics = async () => JSON.stringify({
      ...await evaluate(`({
        path: location.pathname, keyboard: window.fixtureKeyboard?.snapshot(),
        connectionPolls: window.fixtureConnPolls?.slice(-4),
        settings: (document.querySelector('[data-settings-status]')
          || document.querySelector('.setsheet.on iframe')?.contentDocument?.querySelector('[data-settings-status]'))?.textContent,
        name: document.querySelector('.setsheet.on iframe')?.contentDocument?.querySelector('#c-name')?.value,
      })`).catch(error => ({ diagnosticError: error.message })),
      polls: state.polls, threads: state.threads, writes: state.writes,
    });
    const wait = (label, expr) => waitFor(label, () => evaluate(expr), diagnostics);
    const clickHere = selector => click(evaluate, selector);
    const visibleCount = (selector, n) => `(() => { const el = document.querySelector(${JSON.stringify(selector)}); return !!el && el.getClientRects().length > 0 && el.textContent.trim() === '${n}'; })()`;
    const cardCount = n => visibleCount(unread + ' [aria-hidden="true"]', n);
    const poll = async (expectedStatus = 200) => {
      const sequence = await evaluate('window.fixtureConnPolls.length + 1');
      let observed;
      await waitFor(`connection poll ${sequence} to settle`, async () => {
        observed = await evaluate(`(() => {
          const request = window.fixtureConnPolls[${sequence - 1}];
          if (!request) document.dispatchEvent(new Event('visibilitychange'));
          return request;
        })()`);
        return observed?.status !== undefined || !!observed?.error;
      }, diagnostics);
      assert.equal(observed.status, expectedStatus, `Unexpected connection poll result: ${JSON.stringify(observed)}`);
    };

    await goto('/#todo');
    await wait('initial unread on the All card and top', visibleCount(top, 1) + ' && ' + cardCount(1));
    assert.equal(await evaluate("document.querySelector('#todo-n').hidden"), true);
    assert.equal(state.threads, 0, 'the unopened conversation was not marked read');
    await page('Accessibility.enable');
    const ax = await page('Accessibility.getFullAXTree');
    assert.ok(ax.nodes.some(node => !node.ignored && /unread message/i.test(node.name?.value || '')), 'unread is exposed to accessibility');

    state.unread = { count: 2, latest: 2, read: 0 };
    state.knock = 1;
    await poll();
    await wait('updated unread from a relation delta without items', visibleCount(top, 2) + ' && ' + cardCount(2));
    assert.ok(await evaluate(visibleCount(knock, 1)));
    const bounds = await evaluate(`document.querySelector('#todo-unread').getBoundingClientRect().toJSON()`);
    assert.ok(bounds.left >= 0 && bounds.right <= width && bounds.width > 0 && bounds.height > 0);
    await clickHere('[data-mcat="open"]');
    await wait('the same unread count on the Mutuals row', cardCount(2));
    state.failConn = true;
    await poll(503);
    assert.ok(await evaluate(visibleCount(top, 2) + ' && ' + cardCount(2) + ' && ' + visibleCount(knock, 1)), '503 preserves both unread counts and the Knock badge');
    state.failConn = false;
    await clickHere('[data-mcat="all"]');

    await evaluate("document.querySelector('[data-mcat=\"ev\"]').focus()");
    const tab = await key('Tab');
    assert.equal(tab.active.person, 'peer', `Tab should focus the All card: ${JSON.stringify(tab)}`);
    await key('Enter');
    await wait('named dialog with initial focus', `(() => { const el = document.querySelector(${JSON.stringify(dialog)}); return el?.contains(document.activeElement) && document.activeElement.matches('[data-hclose2]') && !!(el.getAttribute('aria-label') || document.getElementById(el.getAttribute('aria-labelledby'))?.textContent); })()`);
    for (const reverse of [false, true]) {
      for (let i = 0; i < 5; i++) {
        const input = await key('Tab', reverse);
        assert.ok(input.dialog?.focused, `Focus left the dialog after ${reverse ? 'Shift+Tab' : 'Tab'}: ${JSON.stringify(input)}`);
      }
    }
    const composer = '[data-tsay] input';
    await evaluate(`{ const input = document.querySelector(${JSON.stringify(composer)}); input.focus(); input.value = 'Unsent draft'; window.fixtureCard = document.querySelector(${JSON.stringify(peer)}); }`);
    state.delta.push({ ...pair, why: 'A new note on the profile' });
    state.knock = 2;
    await poll();
    await wait('relation delta applied while the dialog is open', visibleCount(knock, 2));
    assert.ok(await evaluate(`document.activeElement.matches(${JSON.stringify(composer)}) && document.activeElement.value === 'Unsent draft'`));
    await key('Escape');
    await wait('focus restored to the same person after the redraw', `!document.querySelector('[data-hsheet2]') && document.activeElement.matches(${JSON.stringify(peer)}) && !window.fixtureCard.isConnected`);

    assert.ok(await evaluate(visibleCount(top, 2)));
    state.failThread = false;
    await key(' ');
    await wait('successful thread read shows history and clears unread', `document.querySelector('[data-thr]')?.textContent.includes('See you at the poster') && document.querySelector('#todo-unread').hidden`);
    assert.ok(await evaluate("document.activeElement.matches('[data-hclose2]')"), 'Space opens the dialog with the close button focused');
    await key('Enter');
    await wait('close button restores focus and retains the Knock count', `document.activeElement.matches(${JSON.stringify(peer)}) && ${visibleCount(knock, 2)}`);
    state.failThread = true;
    await key('Enter');
    await wait('the conversation is open again', `!!document.querySelector(${JSON.stringify(dialog)})`);
    await clickHere('[data-hsheet2]');
    await wait('backdrop dismissal restores focus', `!document.querySelector('[data-hsheet2]') && document.activeElement.matches(${JSON.stringify(peer)})`);

    state.unread = { count: 1, latest: 3, read: 2 };
    await poll();
    await wait('a later message creates unread again', visibleCount(top, 1));
    state.unread = { count: 0, latest: 3, read: 3 };
    await poll();
    await wait('an external device read is visible', "document.querySelector('#todo-unread').hidden");

    await goto('/context');
    const settingsLoaded = "document.querySelector('#c-role')?.value === 'Researcher' && document.querySelector('#c-name')?.value === 'Fixture Owner'";
    await wait('server settings loaded', settingsLoaded);
    await clickHere('[data-step="3"]');
    await wait('initial mode confirmed', `document.querySelector('${option('quiet')}')?.getAttribute('aria-pressed') === 'true' && !document.querySelector('[data-next]').disabled`);
    state.nextWrite = 503;
    await clickHere(option('active'));
    await wait('mode failure with blocked confirmation', `document.querySelector('[data-settings-retry]')?.hidden === false && document.querySelector('[data-settings-status][role="status"]')?.textContent.includes('Save not confirmed') && document.querySelector('[data-next]')?.disabled && document.querySelector('${option('active')}')?.getAttribute('aria-pressed') === 'true'`);
    assert.equal(state.profile.reach, 'quiet');
    await clickHere('[data-next]');
    assert.equal(await evaluate('location.pathname'), '/context');
    await clickHere('[data-settings-retry]');
    await wait('confirmation after explicit retry', "document.querySelector('[data-next]')?.disabled === false");
    assert.equal(state.profile.reach, 'active');
    await evaluate("localStorage.setItem('nr-mode', 'quiet')");
    await page('Page.reload', { ignoreCache: true });
    await wait('server settings reloaded', `${settingsLoaded} && document.querySelector('[data-step="0"]')?.getAttribute('aria-current') === 'step'`);
    await clickHere('[data-step="3"]');
    await wait('the confirmed setting after reload', `document.querySelector('${option('active')}')?.getAttribute('aria-pressed') === 'true'`);

    await goto('/');
    await wait('the settings entry', "!document.querySelector('#seg').hidden");
    await clickHere('#kit');
    await clickHere('#kitmenu a[href="/context"]');
    const frame = "document.querySelector('.setsheet.on:not([hidden]) iframe')?.contentDocument";
    await wait('server settings loaded in the actual settings iframe', `
      ${frame}?.querySelector('#c-role')?.value === 'Researcher'
      && ${frame}?.querySelector('#c-name')?.value === 'Fixture Owner'
    `);
    await click(evaluate, '[data-step="0"]', frame);
    await wait('the editable name field is visible in the iframe', `${frame}?.querySelector('#c-name')?.getClientRects().length > 0`);
    state.nextWrite = 'unconfirmed';
    assert.ok(await evaluate(`(() => {
      const doc = ${frame}, input = doc.querySelector('#c-name');
      input.focus();
      input.select();
      return doc.activeElement === input;
    })()`), 'the iframe name edit starts with actual input focus');
    await page('Input.insertText', { text: 'Fixture New Name' });
    await evaluate(`${frame}.querySelector('#c-name').blur()`);
    await wait('name draft survives unconfirmed response in iframe', `${frame}?.querySelector('[data-settings-retry]')?.hidden === false && ${frame}?.querySelector('#c-name')?.value === 'Fixture New Name'`);
    assert.equal(state.profile.name, person.name);
    await click(evaluate, '[data-settings-retry]', frame);
    await waitFor('iframe retry persisted', () => state.profile.name === 'Fixture New Name', diagnostics);
    await wait('iframe shows the confirmed name', `
      ${frame}?.querySelector('[data-settings-retry]')?.hidden === true
      && ${frame}?.querySelector('[data-settings-status]')?.textContent === ''
      && ${frame}?.querySelector('#c-name')?.value === 'Fixture New Name'
    `);
  });
}

test('paper list keeps loading, empty and retry states distinct and ignores stale results', { skip: process.env.NEURIP_BROWSER !== '1', timeout: 45000 }, async t => {
  const { state, base } = await fixture(t, { paperControl: true, standalone: true });
  const { evaluate, goto, mouse, key, page } = await browser(t, base, 1200, false);
  const wait = (label, expression) => waitFor(label, () => evaluate(expression));
  const request = async index => {
    await waitFor('paper request ' + index, () => state.paperRequests[index]);
    return state.paperRequests[index];
  };
  const row = '[data-paper="fixture-paper"]';
  const papers = '.papers.full';
  const response = { papers: [paper], total: 1 };

  await goto('/');
  await wait('personal home', "!!document.querySelector('[data-personal-nav]')");
  await mouse('#kit');
  const preview = new URL('/?view=visitor', base);
  preview.hostname = 'fixture.localhost';
  assert.equal(await evaluate("document.querySelector('#kitmenu [data-kdom]')?.href"), preview.href);
  await mouse('#kitmenu [data-quick=papers]');
  const first = await request(0);
  await wait('initial list loading', "document.querySelector('.papers .slots [role=status]')?.textContent === 'Loading papers…'");
  assert.equal(await evaluate("document.querySelector('.papers .slots').textContent.includes('No papers match')"), false);

  await mouse(`${papers} [data-pv=follow]`);
  await wait('empty Following', "document.querySelector('.papers .sub')?.textContent === 'Nothing followed yet.'");
  first.reply(response);
  await mouse(`${papers} [data-pv=all]`);
  const second = await request(1);
  second.reply({ error: 'offline' }, 503);
  await wait('retry button', "!!document.querySelector('[data-pretry]')");
  assert.equal(await evaluate(`!!document.querySelector('${row}')`), false);
  await mouse('[data-pretry]');
  const retry = await request(2);
  await mouse('.papers .aq textarea');
  await page('Input.insertText', { text: 'Unsent paper question' });
  retry.reply(response);
  await wait('fresh result', `!!document.querySelector('${row}')`);
  assert.equal(await evaluate("document.activeElement === document.querySelector('.papers .aq textarea')"), true);
  assert.equal(await evaluate("document.activeElement.value"), 'Unsent paper question');

  await mouse(row);
  const detail = await request(3);
  await wait('details loading', "document.querySelector('.flash.on')?.textContent.includes('Loading the paper…')");
  const status = async () => (await page('Accessibility.getFullAXTree')).nodes.some(node =>
    !node.ignored && (node.name?.value === 'Loading the paper…' || node.value?.value === 'Loading the paper…'));
  assert.equal(await status(), true);
  detail.reply({ paper, authors: [person] });
  await wait('paper details read', "!!document.querySelector('[data-askpaper]')");
  assert.equal(await status(), false);
  assert.equal(await evaluate("!!document.querySelector('.papers .open [data-meet],.papers .open [data-person]')"), false);
  assert.match(await evaluate("document.querySelector('.papers .open .aus').innerText"), /Fixture Owner/);

  await mouse(`${papers} [data-pvenue=Paris]`);
  const paris = await request(4);
  assert.equal(paris.url.searchParams.get('venue'), 'Paris');
  assert.equal(await evaluate(`!!document.querySelector('${row}')`), false);
  assert.equal(await evaluate("document.activeElement.dataset.pvenue"), 'Paris');
  await mouse(`${papers} [data-pv=follow]`);
  await wait('empty Following again', "document.querySelector('.papers .sub')?.textContent === 'Nothing followed yet.'");
  paris.reply(response);
  await sleep(100);
  assert.equal(await evaluate(`!!document.querySelector('${row}')`), false);
  assert.equal(state.paperRequests.length, 5, 'empty Following does not query the catalogue');
  await key('Escape');
  await wait('focus returns to tools', "document.activeElement.id === 'kit'");
});

test('public Agenda and Papers keep mouse and keyboard focus inside and restore it on exit', { skip: process.env.NEURIP_BROWSER !== '1', timeout: 45000 }, async t => {
  const { base } = await fixture(t, { standalone: true });
  const { evaluate, goto, mouse, key } = await browser(t, base, 1200, false);
  const wait = (label, expression) => waitFor(label, () => evaluate(expression));
  await goto('/');
  await wait('personal home', "!!document.querySelector('[data-personal-nav]')");
  for (const [panel, label] of [['program', 'Agenda'], ['papers', 'Papers & posters']]) {
    const opener = `#kitmenu [data-quick=${panel}]`;
    if (panel === 'program') {
      await mouse('#kit');
      await mouse(opener);
    } else {
      await key('Enter');
      await evaluate(`document.querySelector('${opener}').focus()`);
      await key('Enter');
    }
    await wait('dialog opens with close focused', `
      document.querySelector('.agenda.full[aria-modal=true]')?.getAttribute('aria-label') === ${JSON.stringify(label)}
      && document.activeElement.hasAttribute('data-unfull')
    `);
    assert.equal(await evaluate("!!document.querySelector('[data-personal-nav]').closest('[inert]')"), true);
    for (const shift of [false, true, true, true, false]) {
      await key('Tab', shift);
      assert.equal(await evaluate("document.activeElement.closest('[aria-modal=true]')?.classList.contains('agenda')"), true);
    }
    if (panel === 'program') {
      await mouse('.agenda.full [data-slot=fixture-session]');
      await wait('public speaker credit', "document.querySelector('.agenda.full .open .aus')?.innerText.includes('Fixture Owner')");
      assert.equal(await evaluate("!!document.querySelector('.agenda.full .open [data-spk]')"), false);
      await mouse('.agenda.full [data-unfull]');
    } else await key('Escape');
    await wait('dialog closes and returns to Tools', "!document.querySelector('.agenda.full') && document.activeElement.id === 'kit'");
    assert.equal(await evaluate("!!document.querySelector('[data-personal-nav]').closest('[inert]')"), false);
  }
});

test('a draft entered before Message initializes can be sent without another edit', { skip: process.env.NEURIP_BROWSER !== '1', timeout: 45000 }, async t => {
  const { state, base } = await fixture(t, { analytics: true, standalone: true });
  state.deferComposer = true;
  const { page, evaluate } = await browser(t, base, 1200, false);
  const draft = 'Unsent QA composer draft';
  await page('Page.navigate', { url: base + '/' });
  await waitFor('the composer rendered before the end of the document', () =>
    evaluate('document.readyState === "loading" && !!document.querySelector("#q")'));
  await evaluate('document.querySelector("#q").focus()');
  await page('Input.insertText', { text: draft });
  assert.equal(await evaluate('document.querySelector("#q").value'), draft);
  assert.equal(await evaluate('document.querySelector("#send").disabled'), true);

  state.finishComposer();
  await waitFor('the page finished initializing', () => evaluate('document.readyState === "complete"'));
  assert.equal(await evaluate('document.querySelector("#q").value'), draft);
  assert.equal(await evaluate('document.querySelector("#send").disabled'), false);
  assert.deepEqual(state.messages, []);
  await click(evaluate, '#send');
  await waitFor('the fixture received the draft', () => state.messages.length === 1);
  assert.deepEqual(state.messages, [draft]);
});

test('neu.rip reports rendered controls and strips private values', { skip: process.env.NEURIP_BROWSER !== '1', timeout: 45000 }, async t => {
  const { state, base } = await fixture(t, { analytics: true });
  const { page, evaluate, goto } = await browser(t, base, 1200, false);
  const wait = (label, expression) => waitFor(label, () => evaluate(expression));
  const clickHere = selector => click(evaluate, selector);
  const events = () => state.uiBatches.filter(({ batch }) => batch.page === 'home').flatMap(({ batch }) => batch.ev);
  const flush = () => evaluate("window.dispatchEvent(new Event('pagehide'))");
  const sendText = 'Please keep this fixture sentence private.';

  await goto('/');
  await wait('invited home and collector', "typeof window.nrUi === 'function' && !document.querySelector('#seg').hidden");
  await clickHere('#kit');
  await clickHere('#tostack [data-quick="program"]');
  const sessionRow = '[data-slot="fixture-session"]';
  await wait('agenda session row', `!!document.querySelector('${sessionRow}')`);
  await clickHere(sessionRow);
  await wait('session details', `!!document.querySelector('[data-askslot="fixture-session"]')`);
  await clickHere('.agenda.full [data-unfull]');

  await clickHere('#kit');
  await clickHere('#tostack [data-quick="papers"]');
  const paperRow = '[data-paper="fixture-paper"]';
  await wait('paper row', `!!document.querySelector('${paperRow}')`);
  await clickHere(paperRow);
  await wait('paper details', `!!document.querySelector('[data-askpaper="fixture-paper"]')`);
  await clickHere('.papers.full [data-unfull]');

  await clickHere('#seg [data-tab="todo"]');
  await clickHere('#todo .mchips [data-mcat="open"]');
  await clickHere('#t-chat');
  await clickHere('#kit');
  await clickHere('#tostack [data-conn]');
  const google = 'input[data-connk="google"]';
  await wait('fixture Google connector is on', `document.querySelector('${google}')?.checked === true`);
  await clickHere(google);
  await waitFor('the fixture disconnected both Google providers', () => state.connections.length === 0);
  await wait('Google connector is off after repaint', `document.querySelector('${google}')?.checked === false`);
  await clickHere('#tostack');

  await evaluate("document.querySelector('#q').focus()");
  await page('Input.insertText', { text: sendText });
  await wait('message is ready to submit', "!document.querySelector('#send').disabled");
  await clickHere('#send');
  await waitFor('the fixture received the actual chat message', () => state.messages.includes(sendText));
  await flush();
  await waitFor('the first analytics response and all registered events', async () =>
    ['agenda.slot_click', 'papers.row_click', 'mutual.filter_chip', 'connectors.toggle', 'chat.send_click']
      .every(name => events().some(event => event.e === name))
    && await evaluate('window.fixtureUiRequests[0]?.off === null'));
  assert.deepEqual(await evaluate('window.fixtureUiRequests[0]'), { method: 'fetch', keepalive: true, off: null });

  await evaluate(`document.body.insertAdjacentHTML('beforeend',
    '<div id="fixture-region"><button type="button" data-fixture-unmapped="${person.institution}">${person.name}</button></div>')`);
  await clickHere('[data-fixture-unmapped]');
  await flush();
  const unmapped = () => events().find(event => event.e === 'ui.unmapped' && event.p?.region === 'fixture-region');
  await waitFor('the unmapped button in the beacon', unmapped);
  assert.ok(await evaluate("window.fixtureUiRequests.some(request => request.method === 'beacon' && request.type === 'text/plain')"));

  const byName = name => events().find(event => event.e === name);
  assert.equal(byName('agenda.slot_click').tg, agendaSession.id);
  assert.equal(byName('papers.row_click').tg, paper.id);
  assert.equal(byName('mutual.filter_chip').p.cat, 'open');
  assert.deepEqual(byName('connectors.toggle').p, { provider: 'google', on: false });
  assert.equal(byName('chat.send_click').p?.len, '21-100');
  assert.equal(unmapped().p.tag, 'button');
  assert.deepEqual(unmapped().p.attrs.split(',').sort(), ['data-fixture-unmapped', 'type']);
  assert.ok(state.uiBatches.every(({ batch }) => batch.ev.length <= 40));
  for (const privateValue of [sendText, person.name, person.institution]) {
    assert.ok(state.uiBatches.every(({ raw }) => !raw.includes(privateValue)), 'the analytics payload excludes private fixture text');
  }
});

test('neu.rip stops sending analytics after an off response', { skip: process.env.NEURIP_BROWSER !== '1', timeout: 45000 }, async t => {
  const { state, base } = await fixture(t, { analytics: true, uiOff: true });
  const { evaluate, goto } = await browser(t, base, 1200, false);
  const batches = () => state.uiBatches.filter(({ batch }) => batch.page === 'home');
  await goto('/');
  await waitFor('invited home and collector', () => evaluate("typeof window.nrUi === 'function' && !document.querySelector('#seg').hidden"));
  await click(evaluate, '#kit');
  await evaluate("window.dispatchEvent(new Event('pagehide'))");
  await waitFor('the off header reached the collector', () => evaluate("window.fixtureUiRequests[0]?.off === 'off'"));
  assert.equal(batches().length, 1);
  assert.deepEqual(await evaluate('window.fixtureUiRequests'), [{ method: 'fetch', keepalive: true, off: 'off' }]);

  await evaluate(`(async () => {
    const button = document.querySelector('#kit');
    for (let i = 0; i < 25; i++) button.click();
    window.dispatchEvent(new Event('pagehide'));
    await new Promise(resolve => setTimeout(resolve, 0));
  })()`);
  assert.equal(await evaluate('window.fixtureUiRequests.length'), 1);
  assert.equal(batches().length, 1);
});

test('refresh after a streamed paragraph retrieves the rest without resending the message', { skip: process.env.NEURIP_BROWSER !== '1' }, async t => {
  const { state, base } = await fixture(t, { standalone: true, buffered: true });
  const { goto, evaluate, page } = await browser(t, base, 1200, false);
  await goto('/');
  await waitFor('composer', () => evaluate("!!document.querySelector('#q') && !document.querySelector('#q').disabled"));
  await evaluate("document.querySelector('#q').focus()");
  await page('Input.insertText', { text: 'Fixture refresh question' });
  await waitFor('send enabled', () => evaluate("!document.querySelector('#send').disabled"));
  await click(evaluate, '#send');
  await waitFor('streamed paragraph', () => evaluate("document.querySelector('#feed').innerText.includes('First paragraph')"));
  await page('Page.reload', {});
  await waitFor('restored answer', () => evaluate("document.querySelector('#feed')?.innerText.includes('Last paragraph')"));
  const history = await evaluate("document.querySelector('#feed').innerText");
  for (const text of ['First paragraph', 'Last paragraph', 'Fixture refresh question']) {
    assert.equal(history.split(text).length - 1, 1, text);
  }
  assert.deepEqual(state.messages, ['Fixture refresh question']);
  assert.ok(state.replyId);
});

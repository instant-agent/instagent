import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chatSaid, createReviewController, mountReview, reviewLinks, reviewHome, reviewMove, reviewError, reviewMarkdown, parseReviewMarkdown, pageLanguage, wordmark, readerNote } from '../../andbot-join/site/join/review.mjs';

const draft = { id: '1234567890abcdef', token: 'a'.repeat(32) };
const hash = '#' + draft.id + '.' + draft.token;
const fresh = () => ({ name: 'Alice', lang: 'zh', aims: [{ id: 'a1', k: 'intent', t: 'Meet hardware builders', q: 'I want to meet hardware builders' }], tiles: [{ id: 'i1', kind: 'text', label: 'My introduction', lane: 'ask' }, { id: 'contact', kind: 'contact', lane: 'ask' }], prefs: { reach: 'quiet', notify: 'digest', every: 'night', mode: 'intro' }, items_done: 1, items_pending: 0, reviewed: 123, build: { handle: 'alice', state: 'done' }, intro: 'Alice builds tools.' });
const flush = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
const deferred = () => { let resolve; return { promise: new Promise(done => { resolve = done; }), resolve: value => resolve(value) }; };
function setup({ fragment = hash, saved, session, respond, data = fresh(), timeout, language = 'zh' } = {}) {
  const calls = [], views = [], navigation = [], values = new Map(saved ? [['andbot-join', JSON.stringify(saved)]] : []);
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    if (respond) { const result = await respond(url, options); if (result !== undefined) return result; }
    if (url === '/api/identity/session') return session ? Response.json(session) : Response.json({ error: 'session_required' }, { status: 401 });
    if (url === '/api/identity/review') return Response.json({ ok: true, url: '/join/review' + hash });
    if (url === '/join/api/draft/' + draft.id) return Response.json({ meta: { id: draft.id } });
    if (url.endsWith('/taste')) return Response.json({ aims: null });
    if (url.endsWith('/intro')) return Response.json({ intro: 'Current introduction.' });
    if (url.endsWith('/aims')) return Response.json({ aims: JSON.parse(options.body).aims });
    if (url.endsWith('/say')) return Response.json({ aims: [{ id: 'a2', k: 'interest', t: 'Cycling', q: 'I enjoy cycling' }] });
    if (url.endsWith('/review') && options.method === 'POST') return Response.json({ ok: true, handle: 'alice', building: false });
    if (url.endsWith('/review')) return Response.json(data);
    throw new Error('Unexpected URL ' + url);
  };
  const controller = createReviewController({ fetchImpl, storage: { getItem: key => values.get(key) || null },
    location: { hash: fragment, origin: 'https://lab.and.bot', search: '?c=AIESH26' }, history: { replaceState: (_state, _title, url) => navigation.push(url) },
    timeout, language, onChange: value => views.push(value) });
  return { controller, calls, views, values, navigation, fetchImpl };
}

test('bare review gives new users entry/binding guidance without minting a session', async () => {
  const h = setup({ fragment: '' }); await h.controller.load();
  assert.equal(h.controller.getState().phase, 'entry');
  assert.deepEqual(h.calls.map(call => call.url), ['/api/identity/session']);
  assert.deepEqual(reviewLinks('?c=AIESH26'), { home: '/?c=AIESH26', join: '/join/?c=AIESH26', bind: '/bind/?c=AIESH26', review: '/join/review?c=AIESH26', terms: '/join/terms', domain: 'and.bot' });
  assert.equal(reviewLinks('?c=%3Cscript%3E').join, '/join/');
});

test('a NeurIPS review opened on www.neu.rip stays there: its way back to the chat is neu.rip\'s, and it is never moved to aie.and.bot (11-29)', () => {
  const links = reviewLinks('', 'www.neu.rip');
  assert.equal(links.home, '/', 'back to the chat on the same site');
  assert.equal(links.review, '/join/review');
  assert.equal(links.terms, '/terms', "neu.rip's own terms, not AIE Shanghai's");
  assert.equal(links.domain, 'neu.rip', 'a bot there is <handle>.neu.rip');
  assert.equal(reviewLinks('', 'sample-owner.neu.rip').domain, 'neu.rip');
  assert.equal(reviewLinks('', 'aie.and.bot').terms, '/join/terms');
  assert.equal(reviewLinks('', 'evil-neu.rip').domain, 'and.bot');
  const hash = '#0123456789abcdef.0123456789abcdef0123456789abcdef';
  for (const node of ['neurips-2026', 'aie-shanghai-2026', '']) assert.equal(reviewMove({ hostname: 'www.neu.rip', search: '', hash }, node), '', `no move for ${node || 'no event'}`);
  // the two and.bot sites still move a link to the draft's own
  assert.equal(reviewMove({ hostname: 'aie.and.bot', search: '', hash }, 'neurips-2026'), 'https://lab.and.bot/join/review' + hash);
});

test('review failures preserve references, use safe copy, and clear stale references after recovery', async () => {
  const requestId = 'a429f615-de1c-4233-8846-2275cb5b59bd';
  let fail = true;
  const h = setup({ respond: url => fail && url.endsWith('/review') ? Response.json({ error: 'constructor', message: 'secret upstream stack', request_id: '<script>bad</script>' }, { status: 503, headers: { 'x-request-id': requestId } }) : undefined });
  await h.controller.load();
  let state = h.controller.getState();
  assert.equal(state.errorRequestId, requestId); assert.equal(state.errorStatus, 503);
  const message = reviewError(state.error, true, state.errorRequestId, state.errorStatus);
  assert.match(message, /服务暂时不可用/); assert.match(message, new RegExp(requestId));
  assert.doesNotMatch(message, /private-stack|secret|script/);
  fail = false; await h.controller.load(); state = h.controller.getState();
  assert.equal(state.phase, 'ready'); assert.equal(state.errorRequestId, '');
  assert.equal(reviewError('server', true, '<script>bad</script>').includes('script'), false);
  h.controller.destroy();
});

test('background introduction failures have their own reference and retry without losing profile edits', async () => {
  const requestId = 'a429f615-de1c-4233-8846-2275cb5b59bd';
  let fail = true;
  const h = setup({ respond: url => url.endsWith('/intro') && fail ? Response.json({ error: 'model_unreachable', request_id: requestId }, { status: 503 }) : undefined });
  await h.controller.load(); await flush();
  let state = h.controller.getState();
  assert.equal(state.introRequestId, requestId); assert.equal(state.phase, 'ready');
  h.controller.setSay('Keep these edits'); fail = false; await h.controller.loadIntro(); state = h.controller.getState();
  assert.equal(state.introRequestId, ''); assert.equal(state.say, 'Keep these edits');
  assert.match(reviewError('http_429', true), /请求过于频繁/);
  h.controller.destroy();
});

test('malformed successful review responses retain references at each validated request boundary', async () => {
  const requestId = 'a429f615-de1c-4233-8846-2275cb5b59bd';
  for (const stage of ['session', 'link', 'load', 'aims', 'say', 'confirm']) {
    const writing = ['aims', 'say', 'confirm'].includes(stage);
    let fail = !writing;
    const h = setup({ fragment: ['session', 'link'].includes(stage) ? '' : hash,
      session: { ok: true, principal: { handle: 'alice' } }, respond: (url, options) => {
        const matches = stage === 'session' ? url === '/api/identity/session'
          : stage === 'link' ? url === '/api/identity/review'
            : stage === 'load' ? url.endsWith('/review') && options.method === 'GET'
              : stage === 'confirm' ? url.endsWith('/review') && options.method === 'POST' : url.endsWith('/' + stage);
        if (fail && matches) return Response.json({}, { headers: { 'x-request-id': requestId } });
      } });
    await h.controller.load(); await flush();
    if (writing) {
      fail = true;
      if (stage === 'aims') { h.controller.setAim(0, 'Keep this edit'); await h.controller.saveAims(); }
      if (stage === 'say') { h.controller.setSay('Keep this input'); await h.controller.say(); }
      if (stage === 'confirm') await h.controller.confirm();
    }
    const state = h.controller.getState();
    assert.equal(state.error, 'invalid_response', stage);
    assert.equal(state.errorRequestId, requestId, stage);
    assert.equal(state.errorStatus, 200, stage);
    if (writing) {
      assert.equal(state.phase, 'ready', stage);
      assert.equal(state.uncertain, true, stage);
      const count = h.calls.length;
      assert.equal(await h.controller.confirm(), false, 'uncertain writes must not submit again');
      assert.equal(h.calls.length, count);
      if (stage === 'say') assert.equal(state.say, 'Keep this input');
      if (stage === 'aims') assert.equal(state.aims[0].t, 'Keep this edit');
    } else {
      fail = false; await h.controller.load();
      assert.equal(h.controller.getState().phase, 'ready', stage);
      assert.equal(h.controller.getState().errorRequestId, '', stage);
    }
    h.controller.destroy();
  }
});

test('review body-read timeout keeps the already received response reference', async () => {
  const requestId = 'a429f615-de1c-4233-8846-2275cb5b59bd';
  const h = setup({ timeout: 5, respond: (_url, options) => ({ status: 200, ok: true, headers: new Headers({ 'x-request-id': requestId }), json: () => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))) }) });
  await h.controller.load();
  const state = h.controller.getState();
  assert.equal(state.error, 'timeout'); assert.equal(state.errorRequestId, requestId);
  assert.match(reviewError(state.error, true, state.errorRequestId), /请求超时/);
  h.controller.destroy();
});

test('bound review resolves server-selected credentials and keeps an unrelated local draft unchanged', async () => {
  const other = { id: 'b'.repeat(16), token: 'c'.repeat(32) };
  const h = setup({ fragment: '', saved: other, session: { ok: true, principal: { handle: 'alice' } } });
  await h.controller.load(); await flush();
  assert.equal(h.controller.getState().phase, 'ready');
  assert.equal(h.calls[1].url, '/api/identity/review');
  assert.equal(h.calls[1].options.method, 'POST');
  assert.equal(h.calls[1].options.headers['x-andbot-request'], '1');
  assert.equal(h.calls[1].options.body, '{}');
  assert.equal(h.navigation[0], '/join/review?c=AIESH26' + hash);
  assert.deepEqual(JSON.parse(h.values.get('andbot-join')), other);
  assert.equal(h.calls.some(call => call.url.includes(other.id)), false);
});

test('invalid link and cross-origin review responses never fall back to another draft', async () => {
  for (const fragment of ['#broken', '']) {
    const h = setup({ fragment, saved: draft, session: { ok: true, principal: { handle: 'alice' } },
      respond: url => url === '/api/identity/review' ? Response.json({ ok: true, url: 'https://untrusted.example/join/review' + hash }) : undefined });
    await h.controller.load();
    assert.equal(h.controller.getState().phase, 'error');
    assert.equal(h.calls.some(call => call.url.includes('/draft/')), false);
  }
});

test('local entry validates retained credentials; unfinished local drafts direct users to identity confirmation', async () => {
  const data = fresh(); data.build = null; data.reviewed = null; data.handle = 'alice';
  const h = setup({ fragment: '', saved: draft, data });
  await h.controller.load(); await flush();
  assert.equal(h.controller.getState().source, 'local');
  assert.equal(h.calls[1].url, '/join/api/draft/' + draft.id);
  assert.equal(h.calls[1].options.headers['x-join-token'], draft.token);
  assert.equal(await h.controller.confirm(), false);
  assert.equal(h.controller.getState().error, 'no_contact');
  assert.equal(h.calls.some(call => call.url.endsWith('/review') && call.options.method === 'POST'), false);
});

test('uncertain identity does not silently use retained credentials from a different owner', async () => {
  const h = setup({ fragment: '', saved: draft, respond: url => url === '/api/identity/session' ? Response.json({ error: 'unavailable' }, { status: 503 }) : undefined });
  await h.controller.load();
  assert.equal(h.controller.getState().phase, 'error'); assert.equal(h.calls.length, 1);
});

test('first goal can edit, change category and delete; mutations persist the actual first item', async () => {
  const h = setup(); await h.controller.load(); await flush();
  assert.equal(h.controller.setAim(0, 'Meet AI builders'), true);
  await h.controller.saveAims(); await flush();
  assert.equal(JSON.parse(h.calls.find(call => call.url.endsWith('/aims')).options.body).aims[0].t, 'Meet AI builders');
  await h.controller.changeAim(0, 'kind'); await flush();
  assert.equal(h.controller.getState().aims[0].k, 'interest');
  await h.controller.changeAim(0, 'remove'); await flush();
  assert.equal(h.controller.getState().aims.length, 0);
});

test('in-flight AI writes lock other mutations and duplicate clicks send exactly one request', async () => {
  const waiting = deferred();
  const h = setup({ respond: url => url.endsWith('/say') ? waiting.promise : undefined });
  await h.controller.load(); await flush(); h.controller.setSay('I enjoy cycling');
  const first = h.controller.say(); await flush();
  assert.equal(h.controller.getState().busy, 'say');
  assert.equal(await h.controller.say(), false);
  assert.equal(await h.controller.confirm(), false);
  assert.equal(await h.controller.changeAim(0, 'remove'), false);
  assert.equal(h.controller.setAim(0, 'Lost edit'), false);
  assert.equal(h.controller.setPreference('mode', 'like'), false);
  waiting.resolve(Response.json({ aims: fresh().aims })); await first;
  assert.equal(h.calls.filter(call => call.url.endsWith('/say')).length, 1);
  // nothing came of it: their words stay in the field, and the page says so (11-30)
  assert.equal(h.controller.getState().say, 'I enjoy cycling');
  assert.equal(h.controller.getState().message, 'say_none');
});

// 11-30, the user: "「再说一句」输入后点击+号按钮会有 loading，但是loading 结束后没有任何反应"
test('a sentence said on Knock says what came of it: tags added light up, a setting reaches the page, the field clears', async () => {
  const h = setup({ respond: url => url.endsWith('/say') ? Response.json({ aims: [...fresh().aims, { id: 'a2', k: 'interest', t: 'Cycling', q: 'I enjoy cycling' }], changed: [{ op: 'add', id: 'a2' }], settings: { notify: 'digest', when: ['breaks'], contact: 'email' } }) : undefined });
  await h.controller.load(); await flush(); h.controller.setSay('I enjoy cycling, tell me in the breaks');
  assert.equal(await h.controller.say(), true);
  const state = h.controller.getState();
  assert.equal(state.message, 'say_added'); assert.equal(state.messageN, 1); assert.deepEqual(state.fresh, ['a2']);
  assert.equal(state.say, '');
  assert.equal(state.prefs.notify, 'digest'); assert.deepEqual(state.prefs.when, ['breaks']);
  assert.equal(state.settingsDirty, false, 'the server saved it; nothing waits on this page');
  h.controller.clearNote();
  assert.deepEqual(h.controller.getState().fresh, []);
  h.controller.destroy();
});

// 11-30, the user: an upload on Knock spun and then nothing
test('a file uploaded on Knock is followed until read, then its tags (or none) are said', async () => {
  let reading = true, building = true;
  const data = () => ({ ...fresh(), build: { state: building ? 'running' : 'done', handle: 'alice' }, docs: [{ id: 'f1', kind: 'file', label: 'IMG_1.jpeg', status: reading ? 'reading' : 'done', image: true }] });
  const h = setup({ respond: (url, options) => {
    // a live bot takes it as a late file (its id); a draft before the build answers with the item (iid)
    if (url.includes('/late-file?path=')) return Response.json({ ok: true, id: 'f1', status: 'waiting' });
    if (url.endsWith('/review') && options.method !== 'POST') return Response.json(data());
    if (url.endsWith('/taste')) return Response.json(reading ? { aims: null } : { aims: [...fresh().aims, { id: 't1', k: 'taste', t: 'Coffee', q: 'coffee' }] });
  } });
  await h.controller.load(); await flush();
  building = false; await h.controller.load({ say: false }); await flush();
  assert.equal(await h.controller.uploadFile({ name: 'IMG_1.jpeg', type: 'image/jpeg' }, { forTags: true }), true); await flush();
  assert.deepEqual(h.controller.getState().tagReads, ['IMG_1.jpeg']);
  reading = false; await h.controller.load({ say: false }); await flush();
  const state = h.controller.getState();
  assert.deepEqual(state.tagReads, []);
  assert.equal(state.message, 'tag_added'); assert.equal(state.messageN, 1); assert.equal(state.messageName, 'IMG_1.jpeg');
  assert.ok(state.aims.some(aim => aim.id === 't1'));
  h.controller.destroy();
});

test('timeout preserves input, blocks repeat writes, and ignores a late server response', async () => {
  const waiting = deferred();
  const h = setup({ timeout: 5, respond: url => url.endsWith('/say') ? waiting.promise : undefined });
  await h.controller.load(); await flush(); h.controller.setSay('Keep these words');
  await h.controller.say();
  assert.equal(h.controller.getState().error, 'timeout');
  assert.equal(h.controller.getState().uncertain, true);
  assert.equal(h.controller.getState().say, 'Keep these words');
  assert.equal(await h.controller.say(), false);
  waiting.resolve(Response.json({ aims: [{ id: 'late', t: 'Late result' }] })); await flush();
  assert.equal(h.controller.getState().aims[0].id, 'a1');
  await h.controller.load(); await flush();
  assert.equal(h.controller.getState().uncertain, false);
  assert.equal(h.controller.getState().say, 'Keep these words');
  assert.equal(h.calls.filter(call => call.url.endsWith('/say')).length, 1);
});

test('failed goal save retains goal edits and unsaved preferences through status reconciliation', async () => {
  let fail = true;
  const h = setup({ respond: url => fail && url.endsWith('/aims') ? Response.json({ error: 'unavailable' }, { status: 503 }) : undefined });
  await h.controller.load(); await flush();
  h.controller.setAim(0, 'Keep my edited goal'); h.controller.setPreference('reach', 'active'); h.controller.setSay('Keep this supplement');
  await h.controller.saveAims();
  assert.equal(h.controller.getState().uncertain, true);
  await h.controller.load(); await flush();
  assert.equal(h.controller.getState().aims[0].t, 'Keep my edited goal');
  assert.equal(h.controller.getState().prefs.reach, 'active');
  assert.equal(h.controller.getState().say, 'Keep this supplement');
  assert.equal(h.controller.getState().message, 'local_preserved');
  fail = false; await h.controller.saveAims();
  assert.equal(h.controller.getState().dirty, false);
});

test('stale introductions cannot replace the result generated after a goal edit', async () => {
  const old = deferred(); let count = 0;
  const h = setup({ respond: url => url.endsWith('/intro') ? ++count === 1 ? old.promise : Response.json({ intro: 'New introduction' }) : undefined });
  await h.controller.load(); await flush();
  h.controller.setAim(0, 'New goal'); await h.controller.saveAims(); await flush();
  assert.equal(h.controller.getState().intro, 'New introduction');
  old.resolve(Response.json({ intro: 'Stale introduction' })); await flush();
  assert.equal(h.controller.getState().intro, 'New introduction');
});

test('review confirmation serializes submissions and sends every chosen setting', async () => {
  const waiting = deferred();
  const h = setup({ respond: (url, options) => url.endsWith('/review') && options.method === 'POST' ? waiting.promise : undefined });
  await h.controller.load(); await flush();
  h.controller.setPreference('mode', 'like'); h.controller.toggleLane('i1');
  const first = h.controller.confirm(); await flush();
  assert.equal(await h.controller.confirm(), false);
  waiting.resolve(Response.json({ ok: true, handle: 'alice', building: false })); await first;
  const calls = h.calls.filter(call => call.url.endsWith('/review') && call.options.method === 'POST');
  assert.equal(calls.length, 1);
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.mode, 'like'); assert.equal(body.lanes.i1, 'all'); assert.equal(body.aims[0].id, 'a1');
  assert.equal(h.controller.getState().phase, 'success');
  assert.equal(await h.controller.confirm(), false);
});

test('building state is visible and read-only until status refresh confirms completion', async () => {
  const data = fresh(); data.build.state = 'running';
  const h = setup({ data }); await h.controller.load(); await flush();
  assert.equal(h.controller.setAim(0, 'blocked'), false);
  assert.equal(h.controller.setPreference('mode', 'like'), false);
  assert.equal(await h.controller.confirm(), false);
  assert.equal(h.calls.some(call => ['PUT', 'POST'].includes(call.options.method)), false);
});

test('invalidated credentials remove private material and disposed pages ignore late results', async () => {
  const h = setup({ respond: url => url.endsWith('/say') ? Response.json({ error: 'forbidden' }, { status: 403 }) : undefined });
  await h.controller.load(); await flush(); h.controller.setSay('test'); await h.controller.say();
  assert.equal(h.controller.getState().phase, 'error');
  assert.equal(h.controller.getState().data, null); assert.equal(h.controller.getState().aims.length, 0);
  const waiting = deferred(); const other = setup({ respond: url => url.endsWith('/review') ? waiting.promise : undefined });
  const pending = other.controller.load(); await flush(); const views = other.views.length;
  other.controller.destroy(); waiting.resolve(Response.json(fresh())); await pending;
  assert.equal(other.views.length, views);
});

test('mount survives restricted storage, escapes profile content and keeps language during async updates', async () => {
  const data = fresh(); data.aims[0].t = '<img src=x onerror=alert(1)>';
  const h = setup({ data });
  const events = new Map(), app = { innerHTML: '', setAttribute() {}, addEventListener: (name, handler) => events.set(name, handler) };
  const doc = { getElementById: () => app, activeElement: null, documentElement: {} };
  const win = { location: { hash, search: '', origin: 'https://lab.and.bot', reload() {} }, fetch: h.fetchImpl, history: {}, navigator: { languages: ['zh-CN'] }, addEventListener() {}, get localStorage() { throw new Error('SecurityError'); } };
  const controller = mountReview({ document: doc, window: win }); await flush();
  assert.match(app.innerHTML, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(app.innerHTML, /别人能找到你，你不主动建联/);
  // the Notification setting is honoured by the relay (11-03, digest.js): no "not connected yet" line any more
  assert.doesNotMatch(app.innerHTML, /通知节奏还在接入中|not connected yet/);
  assert.doesNotMatch(app.innerHTML, /value="<img/);
  controller.setLanguage('en'); await controller.loadIntro();
  assert.equal(doc.documentElement.lang, 'en');
  assert.match(app.innerHTML, /<h1 class="step-title">Knock<\/h1>/);
  controller.destroy();
});

test('a completed Web review provides a same-origin browser binding entry', async () => {
  const data = { ...fresh(), channel: 'web', node: 'neurips-2026' };
  const h = setup({ data });
  const app = { innerHTML: '', setAttribute() {}, addEventListener() {} };
  const doc = { getElementById: () => app, activeElement: null, documentElement: {} };
  const win = { location: { hash, search: '?c=Neurips26', hostname: 'www.neu.rip', origin: 'https://www.neu.rip' },
    fetch: h.fetchImpl, history: {}, navigator: { languages: ['en-US'] }, localStorage: {}, addEventListener() {} };
  const controller = mountReview({ document: doc, window: win }); await flush();
  assert.doesNotMatch(app.innerHTML, /Manage browser binding/);
  assert.equal(await controller.confirm(), true);
  assert.match(app.innerHTML, /href="\/bind\/\?c=Neurips26"[^>]*>.*Manage browser binding/);
  controller.destroy();
});

// 11-02, the user: the handle is needed, the name is not (they are called by their handle without one)
test('a missing name does not hold the confirmation; a missing handle does, until one is typed', async () => {
  const data = fresh(); data.name = ''; data.build = null;
  const h = setup({ data }); const events = new Map();
  const app = { innerHTML: '', setAttribute() {}, addEventListener: (name, handler) => events.set(name, handler) };
  const doc = { getElementById: () => app, activeElement: null, documentElement: {} };
  const win = { location: { hash, search: '', origin: 'https://lab.and.bot' }, fetch: h.fetchImpl, history: {}, navigator: { languages: ['zh-CN'] }, localStorage: {}, addEventListener() {} };
  const controller = mountReview({ document: doc, window: win }); await flush();
  // the first step's confirm waits for a handle (11-03: four steps, each button confirms its step)
  assert.match(app.innerHTML, /data-next disabled/);
  assert.match(app.innerHTML, /<input id="review-handle" class="handle-input"[^>]* required/);
  assert.match(app.innerHTML, /名字 <span class="opt-tag">可以不填<\/span>/);
  events.get('input')({ target: { id: 'review-name', value: 'New name', dataset: {} } });
  assert.match(app.innerHTML, /data-next disabled/);
  assert.match(app.innerHTML, /value="New name"/);
  // a word still being composed (pinyin) is left alone, so the page is not redrawn under it; it is read once done
  const before = app.innerHTML;
  events.get('input')({ isComposing: true, target: { id: 'review-current', value: 'a li', dataset: {} } });
  assert.equal(app.innerHTML, before);
  events.get('compositionend')({ target: { id: 'review-current', value: '阿里巴巴', dataset: {} } });
  assert.match(app.innerHTML, /value="阿里巴巴"/);
  events.get('input')({ target: { id: 'review-handle', value: 'newname', dataset: {} } });
  assert.doesNotMatch(app.innerHTML, /data-next disabled/);
  // the role is a link, not three buttons: it comes from the link they joined by
  assert.match(app.innerHTML, /<a class="role-link" href="[^"]*"[^>]*>参会者<\/a>/);
  assert.doesNotMatch(app.innerHTML, /data-set="role:/); controller.destroy();
});

test('a revoked background introduction clears the old private profile immediately', async () => {
  const waiting = deferred();
  const h = setup({ respond: url => url.endsWith('/intro') ? waiting.promise : undefined });
  await h.controller.load(); await flush();
  assert.equal(h.controller.getState().phase, 'ready');
  assert.equal(h.controller.getState().name, 'Alice');
  waiting.resolve(Response.json({ error: 'session_required' }, { status: 401 })); await flush();
  const state = h.controller.getState();
  assert.equal(state.phase, 'error'); assert.equal(state.data, null); assert.deepEqual(state.aims, []);
  assert.equal(state.name, ''); assert.equal(state.intro, ''); assert.deepEqual(state.lanes, {});
});

test('malformed successful identity responses do not use an unrelated local draft', async () => {
  const h = setup({ fragment: '', saved: draft, respond: url => url === '/api/identity/session' ? Response.json({}) : undefined });
  await h.controller.load(); assert.equal(h.controller.getState().phase, 'error');
  assert.equal(h.controller.getState().error, 'invalid_response'); assert.equal(h.calls.length, 1);
});

test('same-document credential changes clear the prior view and reload the review', async () => {
  const h = setup({ fragment: '' }); const listeners = new Map(); let reloads = 0;
  const app = { innerHTML: '', setAttribute() {}, addEventListener() {} };
  const doc = { getElementById: () => app, activeElement: null, documentElement: {} };
  const location = { hash: '', search: '', origin: 'https://lab.and.bot', reload() { reloads++; } };
  const win = { location, fetch: h.fetchImpl, history: {}, navigator: { languages: ['zh-CN'] }, localStorage: {}, addEventListener: (name, callback) => listeners.set(name, callback) };
  const controller = mountReview({ document: doc, window: win }); await flush();
  assert.match(app.innerHTML, /先添加你的资料/);
  location.hash = hash; listeners.get('hashchange')();
  assert.equal(reloads, 1);
  assert.doesNotMatch(app.innerHTML, /先添加你的资料/);
  assert.match(app.innerHTML, /正在核对身份/);
  assert.equal(h.calls.some(call => call.options.method === 'POST'), false);
  assert.equal(controller.setAim(0, 'stale edit'), false);
});

test('review page uses app-native Beautiful UI tokens, local assets and responsive accessible controls', async () => {
  const html = await readFile(new URL('../../andbot-join/site/join/review.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../../andbot-join/site/join/review.css', import.meta.url), 'utf8');
  assert.match(html, /src="\/join\/review.mjs"/); assert.match(html, /href="\/join\/review.css"/);
  assert.doesNotMatch(html, /fonts.googleapis|fonts.gstatic|<style>|<script>/);
  assert.match(css, /max-width:720px/); assert.match(css, /border-radius:10px/); assert.doesNotMatch(css, /#2767d9/i);
  assert.match(css, /prefers-color-scheme:dark/); assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /@media\(max-width:560px\)/); assert.match(css, /:focus-visible/);
});

test('each event has its own review site (11-03): AIE drafts on aie.and.bot, NeurIPS on lab.and.bot, with their own links and marks', async () => {
  assert.deepEqual(reviewLinks('?c=AIESH26', 'aie.and.bot'), { home: '/?c=AIESH26', join: '/join/?c=AIESH26', bind: '/bind/?c=AIESH26', review: '/review?c=AIESH26', terms: '/join/terms', domain: 'and.bot' });
  for (const node of ['aie-shanghai-2026', '', undefined]) assert.equal(reviewHome(node), 'https://aie.and.bot/review', 'no event is built into AIE Shanghai');
  assert.equal(reviewHome('neurips-2026'), 'https://lab.and.bot/join/review');
  const at = (hostname, search = '') => ({ hostname, search, hash });
  assert.equal(reviewMove(at('lab.and.bot', '?c=AIESH26'), 'aie-shanghai-2026'), 'https://aie.and.bot/review?c=AIESH26' + hash);
  assert.equal(reviewMove(at('aie.and.bot'), 'neurips-2026'), 'https://lab.and.bot/join/review' + hash);
  assert.equal(reviewMove(at('aie.and.bot'), 'aie-shanghai-2026'), '');
  assert.equal(reviewMove(at('lab.and.bot'), ''), 'https://aie.and.bot/review' + hash);
  assert.equal(reviewMove(at('lab.and.bot'), 'neurips-2026'), '');
  assert.equal(reviewMove(at('aie.and.bot', '?env=test'), 'neurips-2026'), '', 'the test environment keeps its review on aie.and.bot');
  assert.equal(reviewMove(at('127.0.0.1'), 'aie-shanghai-2026'), '');
  assert.equal(reviewMove({ hostname: 'lab.and.bot', search: '', hash: '' }, 'aie-shanghai-2026'), '', 'no credential, nothing to carry over');
  // mounted: the page moves once the draft says where it belongs; lab.and.bot shows and.bot's own mark and title
  const mount = async (hostname, node) => {
    const h = setup({ data: { ...fresh(), node } }); let moved = '';
    const app = { innerHTML: '', setAttribute() {}, addEventListener() {} }, doc = { getElementById: () => app, documentElement: {}, activeElement: null, title: 'a network@aie.sh', querySelector: () => null };
    const win = { location: { hostname, hash, search: '', origin: 'https://' + hostname, replace: url => { moved = url; } }, fetch: h.fetchImpl, history: {}, navigator: { languages: ['zh-CN'] }, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} } };
    mountReview({ document: doc, window: win }); await flush();
    return { moved, html: app.innerHTML, title: doc.title };
  };
  const lab = await mount('lab.and.bot', 'neurips-2026');
  assert.equal(lab.moved, ''); assert.equal(lab.title, 'and.bot');
  assert.match(lab.html, /class="wordtext">and\.bot</); assert.doesNotMatch(lab.html, /a-network-black|a network@aie\.sh/);
  assert.equal((await mount('lab.and.bot', 'aie-shanghai-2026')).moved, 'https://aie.and.bot/review' + hash);
  const aie = await mount('aie.and.bot', 'aie-shanghai-2026');
  assert.equal(aie.moved, ''); assert.equal(aie.title, 'a network@aie.sh'); assert.match(aie.html, /a-network-black\.svg/);
  assert.equal((await mount('aie.and.bot', 'neurips-2026')).moved, 'https://lab.and.bot/join/review' + hash);
  const h = setup({ fragment: '', session: { ok: true, principal: { handle: 'alice' } }, respond: url => url === '/api/identity/review' ? Response.json({ ok: true, url: '/review' + hash }) : undefined });
  h.controller; await h.controller.load();
  assert.equal(h.controller.getState().phase, 'ready');
});

test('edit.md holds everything: tags with conditions, Touch Mode, contacts, every document with its full text; edits come back', async () => {
  const data = fresh(); data.build = null; data.reviewed = null; data.handle = '';
  data.aims.push({ id: 'a2', k: 'taste', t: 'Pour-over coffee', q: 'likes pour-over coffee', src: 'docs', note: 'only if asked' });
  data.docs = [{ id: 'i1', kind: 'link', url: 'https://github.com/alice', label: 'GitHub · alice', status: 'done' }, { id: 'i2', kind: 'link', url: 'https://x.com/alice', label: 'x.com/alice', status: 'missed', why: 'unreachable' }, { id: 'i3', kind: 'file', label: 'cv.pdf', status: 'reading' }];
  data.tiles = [{ id: 'i1', kind: 'link', label: 'GitHub · alice', lane: 'ask' }, { id: 'contact', kind: 'contact', lane: 'ask' }];
  data.contacts = [{ id: 'cabc123', kind: 'email', value: 'alice@x.dev', from: 'GitHub · alice', lane: 'ask' }];
  data.prefs = { reach: 'quiet', notify: 'digest', when: ['count'], mode: 'intro' };
  data.context = { handle: 'alice', digest: { oneliner: 'Builds eval tools', themes: ['evals'], projects: [], views: [], looking_for: '', life: '' }, index: [{ label: 'GitHub · alice', chunks: 3, chars: 4200 }] };
  const readme = '# alice\n## Projects\n~~~~\nnot a fence of ours\n~~~~\n- evalkit\n- wrong line';
  const h = setup({ data, respond: (url, options) => url.endsWith('/docs') ? Response.json({ docs: [{ id: 'i1', text: readme }] }) : /\/doc\//.test(url) ? Response.json({ ok: true }) : undefined });
  h.controller.setHandle('alice'); await h.controller.load(); await flush(); await h.controller.loadDocs();
  const state = h.controller.getState(), md = reviewMarkdown(state, state.docTexts);
  assert.match(md, /^# @（你的 handle）（Alice）/);
  assert.match(md, /- \[意向\] Meet hardware builders <!-- 原话：I want to meet hardware builders -->/);
  assert.match(md, /- \[口味\] Pour-over coffee ※ only if asked <!-- 资料原文：likes pour-over coffee -->/);
  assert.match(md, /## Touch Mode\n\n- 身份：参会者[^\n]*\n- 找人：安静[^\n]*\n- 通知：汇总[^\n]*\n- 汇总条件：满 5 条/);
  assert.match(md, /- \[经我同意\] 邮箱 alice@x.dev（来自 GitHub · alice） <!-- #cabc123 -->/);
  assert.match(md, /### \[经我同意\] GitHub · alice — https:\/\/github.com\/alice <!-- #i1 -->\n\n~~~~~\n# alice/);
  assert.match(md, /### ✗ x.com\/alice[^\n]*没读到：打不开[^\n]*<!-- #i2 -->/); assert.match(md, /### … cv.pdf ?（正在读） <!-- #i3 -->/);
  assert.match(md, /主题：evals/); assert.match(md, /4.2k 字/);
  const edited = md.replace('# @（你的 handle）（Alice）', '# @alice-lin（Alice L）').replace('[意向] Meet hardware builders', '[兴趣] Meet hardware makers ※ 有交集才说')
    .replace('- [经我同意] 邮箱', '- [自动] 邮箱').replace('### [经我同意] GitHub', '### [auto] GitHub').replace('- wrong line\n', '')
    .replace('- 汇总条件：满 5 条', '- 汇总条件：每小时、间隙').replace(/### ✗ x.com[^\n]*\n/, '').replace('- 找人：安静', '- 找人：随便');
  const parsed = parseReviewMarkdown(edited, state);
  assert.equal(parsed.handle, 'alice-lin'); assert.equal(parsed.name, 'Alice L');
  assert.deepEqual(parsed.aims.map(a => [a.id, a.k, a.t, a.note]), [['a1', 'interest', 'Meet hardware makers', '有交集才说'], ['a2', 'taste', 'Pour-over coffee', 'only if asked']]);
  // the chat contact is not a document any more, so edit.md has no line for it (11-03)
  assert.deepEqual(parsed.lanes, { cabc123: 'all', i1: 'all' });
  assert.doesNotMatch(md, /你的聊天联系方式/);
  // the role line is shown, never read back: it comes from the link they joined by
  assert.deepEqual(parsed.prefs, { notify: 'digest', when: ['hour', 'breaks'], mode: 'intro' });
  assert.equal(parsed.docs.i1, '# alice\n## Projects\n~~~~\nnot a fence of ours\n~~~~\n- evalkit');
  assert.deepEqual(parsed.removed, ['i2']); assert.equal(parsed.problems.length, 1);
  const result = await h.controller.saveMarkdown(parsed);
  assert.equal(result.ok, true);
  assert.deepEqual([...new Set(result.changed)].sort(), ['aims', 'doc', 'handle', 'lane', 'name', 'removed', 'when']);
  assert.equal(JSON.parse(h.calls.find(c => c.url.endsWith('/doc/i1') && c.options.method === 'PUT').options.body).text, parsed.docs.i1);
  assert.ok(h.calls.some(c => c.url.endsWith('/doc/i2') && c.options.method === 'DELETE'));
  const after = h.controller.getState();
  assert.equal(after.handle, 'alice-lin'); assert.equal(after.lanes.cabc123, 'all'); assert.deepEqual(after.prefs.when, ['hour', 'breaks']);
  assert.equal(h.controller.setLane('cabc123', 'off'), true); assert.equal(h.controller.getState().lanes.cabc123, 'off');
  assert.equal(h.controller.restoreLane('cabc123'), true); assert.equal(h.controller.getState().lanes.cabc123, 'all');
  assert.match(reviewMarkdown({ ...h.controller.getState(), lanes: { ...h.controller.getState().lanes, i1: 'off' } }, {}), /### \[不用\] GitHub/);
  assert.equal(parseReviewMarkdown(md.replace(/## 意向[\s\S]*?(?=\n## )/, ''), state).aims, null);
  assert.match(wordmark(), /aria-label="a network@aie.sh"/);
});


test('name, handle and introduction are edited in place: the handle only before the build, the introduction kept as written', async () => {
  const data = fresh(); data.build = null; data.reviewed = null; data.handle = '';
  const h = setup({ data, respond: (url, options) => url.endsWith('/intro') && options.method === 'PUT' ? Response.json({ intro: JSON.parse(options.body).text, manual: true }) : url.includes('/intro?fresh=1') ? Response.json({ intro: 'Fresh one.' }) : undefined });
  await h.controller.load(); await flush();
  h.controller.setHandle('@Alice_Lin!'); assert.equal(h.controller.getState().handle, 'alicelin');
  h.controller.setIntroText('Alice, in her own words.');
  assert.equal(await h.controller.confirm(), true);
  const put = h.calls.find(call => call.url.endsWith('/intro') && call.options.method === 'PUT');
  assert.equal(JSON.parse(put.options.body).text, 'Alice, in her own words.');
  const review = h.calls.find(call => call.url.endsWith('/review') && call.options.method === 'POST');
  assert.equal(JSON.parse(review.options.body).handle, 'alicelin');
  const live = setup({ data: { ...fresh(), handle: 'alice' } }); await live.controller.load(); await flush();
  live.controller.setHandle('other'); assert.equal(live.controller.getState().handle, 'alice');
  live.controller.setName('Alice L.'); assert.equal(await live.controller.confirm(), true);
  const body = JSON.parse(live.calls.find(call => call.url.endsWith('/review') && call.options.method === 'POST').options.body);
  assert.equal(body.name, 'Alice L.'); assert.equal('handle' in body, false);
  const bad = setup({ data: { ...fresh(), build: null } }); await bad.controller.load(); await flush();
  bad.controller.setHandle('9x'); assert.equal(await bad.controller.confirm(), false); assert.equal(bad.controller.getState().error, 'bad_handle');
  const redo = setup({ respond: url => url.includes('/intro?fresh=1') ? Response.json({ intro: 'Fresh one.' }) : url.endsWith('/intro') ? Response.json({ intro: 'Mine.', manual: true }) : undefined });
  await redo.controller.load(); await flush(); assert.equal(redo.controller.getState().introManual, true);
  await redo.controller.loadIntro(true); assert.equal(redo.controller.getState().intro, 'Fresh one.'); assert.equal(redo.controller.getState().introManual, false);
});

test('the page speaks the system language unless they picked one here or on the aie.and.bot chat', () => {
  const store = value => ({ getItem: () => value });
  assert.equal(pageLanguage({ navigator: { languages: ['en-US', 'zh-CN'] } }, store(null)), 'en');
  assert.equal(pageLanguage({ navigator: { languages: ['zh-TW'] } }, store(null)), 'zh');
  assert.equal(pageLanguage({ navigator: { language: 'fr-FR' } }, store(null)), 'en');
  assert.equal(pageLanguage({ navigator: { languages: ['en-US'] } }, store('zh')), 'zh');
  assert.equal(pageLanguage({ navigator: { languages: ['zh-CN'] } }, { getItem() { throw new Error('blocked'); } }), 'zh');
  // nothing said by the system: English (11-27, the user: English first)
  assert.equal(pageLanguage({}, null), 'en');
});

test('what they said in the chat and their chat contact are not documents (11-03); notification starts at Immediate', async () => {
  const data = fresh(); data.build = null; data.reviewed = null; delete data.prefs;
  data.docs = [{ id: 'i1', kind: 'link', url: 'https://github.com/alice', label: 'GitHub · alice', status: 'done' }, { id: 'i2', kind: 'text', label: '聊天里说的', status: 'done', chat: true }, { id: 'i3', kind: 'text', label: 'From the chat', status: 'done' }];
  data.tiles = [{ id: 'i1', kind: 'link', label: 'GitHub · alice', lane: 'all' }, { id: 'i2', kind: 'text', label: '聊天里说的', lane: 'ask', chat: true }, { id: 'contact', kind: 'contact', lane: 'ask' }];
  assert.equal(chatSaid(data.docs[1]), true); assert.equal(chatSaid(data.docs[2]), true); assert.equal(chatSaid(data.docs[0]), false);
  const h = setup({ data, respond: url => url.endsWith('/docs') ? Response.json({ docs: [] }) : undefined }); await h.controller.load(); await flush();
  const state = h.controller.getState();
  assert.equal(state.prefs.notify, 'now');
  const md = reviewMarkdown(state, {});
  assert.match(md, /GitHub · alice/); assert.doesNotMatch(md, /聊天里说的|From the chat|你的聊天联系方式/);
  // saving edit.md without them does not drop them
  assert.deepEqual(parseReviewMarkdown(md, state).removed, []);
});

// 11-03, the user: the language is a globe with a short menu, as on the aie.and.bot chat, not 中 / EN in the header
test('the language is a globe that opens a menu; picking one switches and closes it', async () => {
  const h = setup({ data: fresh() });
  const events = new Map(), app = { innerHTML: '', setAttribute() {}, addEventListener: (name, handler) => events.set(name, handler) };
  const doc = { getElementById: () => app, activeElement: null, documentElement: {} };
  const win = { location: { hash, search: '', origin: 'https://aie.and.bot', reload() {} }, fetch: h.fetchImpl, history: {}, navigator: { languages: ['zh-CN'] }, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} } };
  const controller = mountReview({ document: doc, window: win }); await flush();
  assert.doesNotMatch(app.innerHTML, />中<\/button>/);
  assert.match(app.innerHTML, /data-langmenu aria-haspopup="true" aria-expanded="false"/);
  assert.match(app.innerHTML, /<div class="langmenu" role="menu" hidden>/);
  const click = (dataset, inMenu = false) => events.get('click')({ target: { closest: s => s === 'button' ? { dataset, disabled: false } : inMenu ? {} : null } });
  click({ langmenu: '' }, true);
  assert.match(app.innerHTML, /aria-expanded="true"/);
  assert.match(app.innerHTML, /<div class="langmenu" role="menu">/);
  click({ lang: 'en' }, true); await flush();
  assert.equal(doc.documentElement.lang, 'en');
  assert.match(app.innerHTML, /data-lang="en" aria-label="English" aria-checked="true"/);
  assert.match(app.innerHTML, /<div class="langmenu" role="menu" hidden>/);
  controller.destroy();
});

// 11-03, the user: a site's address shown, only the ID typed after it; a whole link pasted keeps what it carries
test('context rows take an ID after the site address, or the whole link, and order the sites by the page language', async () => {
  const { PROFILES, profileLink, profileOrder } = await import('../../andbot-join/site/join/review.mjs');
  const p = k => PROFILES.find(x => x.k === k);
  assert.equal(profileLink(p('linkedin'), 'alice-lin'), 'https://linkedin.com/in/alice-lin');
  assert.equal(profileLink(p('linkedin'), 'https://www.linkedin.com/in/alice-lin/'), 'https://www.linkedin.com/in/alice-lin/');
  assert.equal(profileLink(p('x'), '@alice'), 'https://x.com/alice');
  assert.equal(profileLink(p('xiaohongshu'), 'https://www.xiaohongshu.com/user/profile/5f0a?xsec_token=AB'), 'https://www.xiaohongshu.com/user/profile/5f0a?xsec_token=AB');
  assert.equal(profileLink(p('feishu'), 'abc.feishu.cn/docx/XYZ1234567'), 'https://abc.feishu.cn/docx/XYZ1234567');
  assert.equal(profileLink(p('github'), '   '), '');
  assert.equal(profileOrder('zh')[0].k, 'xiaohongshu'); assert.equal(profileOrder('en')[0].k, 'linkedin');
  // (11-04) Bonjour, RedNote and a 公众号 by name; in English every site outside China comes first
  assert.equal(profileLink(p('bonjour'), 'alice'), 'https://bonjour.bio/alice');
  assert.equal(profileLink(p('rednote'), '5f0a1b2c3d4e'), 'https://rednote.com/user/profile/5f0a1b2c3d4e');
  assert.equal(profileLink(p('weixin'), '机器之心'), 'https://weixin.sogou.com/weixin?type=2&query=' + encodeURIComponent('机器之心'));
  const en = profileOrder('en').map(x => x.k);
  assert.ok(en.indexOf('tiktok') < en.indexOf('jike') && en.indexOf('instagram') < en.indexOf('xiaohongshu'));
  const zh = profileOrder('zh').map(x => x.k);
  assert.ok(zh.indexOf('bonjour') < zh.indexOf('linkedin') && zh.indexOf('weixin') < zh.indexOf('linkedin'));
});

// 11-03, the user (through the people-search session): 现职 / Current role under the name, optional, carried to the bot
test('current role: shown under the name, optional, kept as typed and sent with the confirm', async () => {
  const data = fresh(); data.current_role = '投资人';
  const h = setup({ data }); await h.controller.load(); await flush();
  assert.equal(h.controller.getState().currentRole, '投资人');
  h.controller.setCurrentRole('后端工程师 @ 字节');
  assert.equal(await h.controller.confirm(), true);
  const body = JSON.parse(h.calls.find(call => call.url.endsWith('/review') && call.options.method === 'POST').options.body);
  assert.equal(body.current_role, '后端工程师 @ 字节');
  const events = new Map(), app = { innerHTML: '', setAttribute() {}, addEventListener: (name, handler) => events.set(name, handler) };
  const doc = { getElementById: () => app, activeElement: null, documentElement: {} };
  const m = setup({ data: { ...fresh(), current_role: '' } });
  const win = { location: { hash, search: '', origin: 'https://aie.and.bot', hostname: 'aie.and.bot', reload() {} }, fetch: m.fetchImpl, history: {}, navigator: { languages: ['zh-CN'] }, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} } };
  const controller = mountReview({ document: doc, window: win }); await flush();
  assert.match(app.innerHTML, /现职 <span class="opt-tag">可以不填<\/span><\/label><input id="review-current"/);
  assert.match(app.innerHTML, /placeholder="职务、机构或岗位类型，可不填"/);
  controller.destroy();
});

test('NeurIPS accepts at confirmation only, keeps navigation independent and remembers success', async () => {
  const data = { ...fresh(), node: 'neurips-2026' }, acceptance = deferred();
  const h = setup({ data, respond: (url) => url === '/api/invitee/accept' ? acceptance.promise : undefined });
  const kept = new Map(), events = new Map();
  const mount = () => {
    const app = { innerHTML: '', setAttribute() {}, addEventListener: (name, handler) => events.set(name, handler) };
    return mountReview({ document: { getElementById: () => app, activeElement: null, documentElement: {} }, window: {
      location: { hash, search: '', origin: 'https://www.neu.rip', hostname: 'www.neu.rip' }, fetch: h.fetchImpl, history: {},
      localStorage: { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) }, addEventListener() {}, scrollTo() {},
    } });
  };
  const click = (dataset) => events.get('click')({ target: { closest: sel => sel === 'button' ? { disabled: false, dataset } : null } });
  const accepts = () => h.calls.filter(call => call.url === '/api/invitee/accept');
  const page = mount();
  await flush();
  click({ next: '' });
  await flush();
  assert.equal(accepts().length, 0);
  click({ step: '3' });
  click({ confirm: '' });
  await flush();
  assert.equal(page.getState().phase, 'success');
  assert.equal(accepts().length, 1);
  assert.equal(accepts()[0].options.keepalive, true);
  acceptance.resolve(Response.json({ invitee: { accepted: true } }));
  await flush();
  assert.equal(kept.get('andbot-invite-accepted:' + draft.id), '1');
  page.destroy();
  const reopened = mount();
  await flush();
  click({ step: '3' });
  click({ confirm: '' });
  await flush();
  assert.equal(reopened.getState().phase, 'success');
  assert.equal(accepts().length, 1);
  reopened.destroy();
});

// 11-04, the user: a box for the terms of use before the first "confirm and create"; the terms on their own page.
// 11-05, the user: "默认选中用户的那个使用协议": it starts ticked; unticked, the confirm waits, and that is kept in this browser
test('the terms of use start ticked; unticked, the first confirm waits, and the choice is kept in this browser', async () => {
  const data = fresh(); data.build = null; data.reviewed = false; data.handle = 'alice';
  const h = setup({ data }); const events = new Map(), kept = new Map();
  const app = { innerHTML: '', setAttribute() {}, addEventListener: (name, handler) => events.set(name, handler) };
  const doc = { getElementById: () => app, activeElement: null, documentElement: {} };
  const storage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  const win = { location: { hash, search: '', origin: 'https://aie.and.bot' }, fetch: h.fetchImpl, history: {}, navigator: { languages: ['zh-CN'] }, localStorage: storage, addEventListener() {}, scrollTo() {} };
  const controller = mountReview({ document: doc, window: win }); await flush();
  events.get('click')({ target: { closest: sel => sel === 'button' ? { disabled: false, dataset: { step: '3' } } : null } });
  assert.match(app.innerHTML, /<input type="checkbox" id="review-terms" checked>/);
  assert.match(app.innerHTML, /href="\/join\/terms"[^>]*>《使用声明》<\/a>/);
  assert.doesNotMatch(app.innerHTML, /data-confirm disabled/);
  events.get('change')({ target: { id: 'review-terms', checked: false, dataset: {} } });
  assert.match(app.innerHTML, /data-confirm disabled/);
  assert.equal(kept.get('aie-terms'), '0');
  controller.destroy();
  // a page opened later in the same browser keeps it unticked
  const again = setup({ data }); const app2 = { innerHTML: '', setAttribute() {}, addEventListener: (name, handler) => events.set(name, handler) };
  const c2 = mountReview({ document: { getElementById: () => app2, activeElement: null, documentElement: {} }, window: { ...win, fetch: again.fetchImpl } }); await flush();
  events.get('click')({ target: { closest: sel => sel === 'button' ? { disabled: false, dataset: { step: '3' } } : null } });
  assert.match(app2.innerHTML, /<input type="checkbox" id="review-terms">/);
  c2.destroy();
});

test('typing redraws only the dock, a chip in focus only its words, and a step rises in only when entered', async () => {
  const src = await readFile(new URL('../../andbot-join/site/join/review.mjs', import.meta.url), 'utf8');
  const css = await readFile(new URL('../../andbot-join/site/join/review.css', import.meta.url), 'utf8');
  // 11-04, the user: the review page swayed while typing and changed shape when a field was left
  assert.match(src, /if \(oldDock\) \{ oldDock\.outerHTML = dock; return; \}/);
  assert.match(src, /quoteAt = Number\(aim\); showQuote\(\);/);
  assert.match(css, /\.screen\{[^}]*gap:12px\}\.screen\.enter\{animation:rise/);
  assert.doesNotMatch(css, /\.screen\{[^}]*animation/);
  assert.match(css, /\.notice\.feedback\{position:fixed/);
});

test('Context: a site keeps its row and its state there, refreshes leave the field in use alone, and reading is looked at until done', async () => {
  const src = await readFile(new URL('../../andbot-join/site/join/review.mjs', import.meta.url), 'utf8');
  // 11-04, the user: on a phone the Context step moved under the finger, wiped what was being typed, and a GitHub link
  // stayed on 读取中 for good
  assert.match(src, /const got = docs\.filter\(x => !onRow\.has\(x\.id\)\)/);
  assert.match(src, /<span class="st" data-st="\$\{p\.k\}">/);
  assert.match(src, /patchContext\(contextStep\(d, disabled\)\)/);
  assert.match(src, /pendingSites\[profile\.k\] = input\.value\.trim\(\)/);
  assert.match(src, /\(data\.docs \|\| \[\]\)\.some\(x => x\.status === 'reading'\)/);
  assert.match(src, /if \(state\.busy\) \{ poll = setTimeout\(look, 2000\)/);
  assert.match(src, /void load\(\{ say: false \}\)/);
});

test('a prepared speaker\'s draft shows the prepared bot\'s handle fixed and does not check or ask for another', async () => {
  const src = await readFile(new URL('../../andbot-join/site/join/review.mjs', import.meta.url), 'utf8');
  const w = await readFile(new URL('../../andbot-join/worker.js', import.meta.url), 'utf8');
  // 11-04, a fictional speaker on the test environment: the page asked for a handle, and the prepared one was "taken"
  assert.match(src, /built = !!d\.build && d\.build\.state !== 'failed' \|\| !!d\.claimed;/);
  assert.match(src, /&& !s\.data\?\.claimed\) \{/);
  assert.match(w, /handle: \(meta\.build\?\.handle && await shownOf\(this\.env, meta\.build\.handle\)\) \|\| meta\.role\?\.handle \|\| meta\.handleWish \|\| "", \.\.\.!meta\.build && meta\.role\?\.handle \? \{ claimed: meta\.role\.handle \} : \{\},/);
  assert.match(w, /&& !meta\.role\?\.handle \? String\(b\.handle/);
});

test('Context: what was entered says Get at once, and leaving Context while reading shows a passing toast, not a question', async () => {
  const src = await readFile(new URL('../../andbot-join/site/join/review.mjs', import.meta.url), 'utf8');
  const css = await readFile(new URL('../../andbot-join/site/join/review.css', import.meta.url), 'utf8');
  // 11-06, the user: "把 read 标签和 reading 标签都改成 get…点击下一步 confirm 的时候，你出一个非固定弹窗（Toast 提示）"
  assert.doesNotMatch(src, /t\('读取中', 'Reading'\)/);
  assert.doesNotMatch(src, /t\('已读', 'Read'\)/);
  assert.match(src, /const GOT = '<span class="pill ok">Get<\/span>';/);
  assert.match(src, /toast\(t\('这些会陆续去读取', 'These will be read in the background'\)\)/);
  assert.match(css, /\.toast\{position:fixed;[^}]*pointer-events:none/);
});

test('edit.md whose texts do not load tries again by itself and never says it failed', async () => {
  const src = await readFile(new URL('../../andbot-join/site/join/review.mjs', import.meta.url), 'utf8');
  // 11-06, the user, on "The documents did not load; the connection may have been slow.": "不要谈任何这种处理不了的东西"
  assert.doesNotMatch(src, /did not load|资料原文没取到|data-mdretry/);
  assert.match(src, /docsTimer = setTimeout\(\(\) => void loadDocs\(true\), Math\.min\(2000 \* 2 \*\* docsTry\+\+, 15000\)\)/);
  assert.match(src, /clearTimeout\(poll\); clearTimeout\(docsTimer\);/);
});

// 11-27, the user: "中英文版本根据用户系统语言和输入的语言，英文是主导": the reader's own words for a document it missed
// come in both languages (note, note_en) and the page shows the one in its own language; a document read before has only
// a Chinese note, shown on a Chinese page and left to the English reason on an English page
test('reader notes: an English page shows English, a Chinese page Chinese, and an old Chinese-only note still renders', async () => {
  const both = { id: 'i2', kind: 'link', url: 'https://alice.example.com/talks', label: 'alice.example.com/talks', status: 'missed', why: 'unreachable',
    note: 'LinkedIn 要登录才看得到。', note_en: 'LinkedIn needs a login to see.' };
  const old = { id: 'i3', kind: 'link', url: 'https://example.org/team', label: 'example.org/team', status: 'missed', why: 'not_yours', note: '这一页我还没理解它和你的关系（它是：团队介绍）。' };
  const plain = { id: 'i4', kind: 'link', url: 'https://example.org/x', label: 'example.org/x', status: 'missed', why: 'unreadable', note: 'HTTP 404' };
  assert.equal(readerNote(both, 'en'), 'LinkedIn needs a login to see.');
  assert.equal(readerNote(both, 'zh'), 'LinkedIn 要登录才看得到。');
  assert.equal(readerNote(old, 'zh'), old.note);
  assert.equal(readerNote(old, 'en'), '');
  assert.equal(readerNote(plain, 'en'), 'HTTP 404');
  assert.equal(readerNote({ note_en: 'Only English' }, 'zh'), 'Only English');
  for (const lang of ['en', 'zh']) {
    const data = fresh(); data.build = null; data.lang = 'zh'; data.docs = [both, old, plain];
    const h = setup({ data, language: lang }); await h.controller.load(); await flush();
    const md = reviewMarkdown(h.controller.getState(), {});
    if (lang === 'en') {
      assert.match(md, /### ✗ alice\.example\.com\/talks[^\n]*\(missed: could not open it[^\n]*<!-- #i2 -->\n<!-- LinkedIn needs a login to see\. -->/);
      assert.doesNotMatch(md, /要登录|还没理解/);
      assert.match(md, /### ✗ example\.org\/team[^\n]*\(missed: does not look like yours\)[^\n]*<!-- #i3 -->\n\n/);
    } else {
      assert.match(md, /<!-- #i2 -->\n<!-- LinkedIn 要登录才看得到。 -->/);
      assert.match(md, /<!-- #i3 -->\n<!-- 这一页我还没理解它和你的关系（它是：团队介绍）。 -->/);
    }
    // the note lines are comments: reading the page back changes nothing
    assert.deepEqual(parseReviewMarkdown(md, h.controller.getState()).removed, []);
    // and on the page, under the reason, as its title
    const events = new Map(), app = { innerHTML: '', setAttribute() {}, addEventListener: (name, handler) => events.set(name, handler) };
    const doc = { getElementById: () => app, activeElement: null, documentElement: {} };
    const win = { location: { hash, search: '', origin: 'https://lab.and.bot' }, fetch: h.fetchImpl, history: {}, navigator: { languages: [lang === 'en' ? 'en-US' : 'zh-CN'] }, localStorage: {}, addEventListener() {}, scrollTo() {} };
    const page = mountReview({ document: doc, window: win }); await flush();
    events.get('click')({ target: { closest: sel => sel === 'button' ? { disabled: false, dataset: { step: '2' } } : null } }); await flush();
    const html = app.innerHTML;
    if (lang === 'en') {
      assert.match(html, /<small title="LinkedIn needs a login to see\.">could not open it \(maybe behind a login\)<\/small>/);
      assert.match(html, /<small>does not look like yours<\/small>/);
      assert.doesNotMatch(html, /要登录才看得到|还没理解它和你的关系/);
    } else {
      assert.match(html, /<small title="LinkedIn 要登录才看得到。">打不开（可能要登录）<\/small>/);
      assert.match(html, /<small title="这一页我还没理解它和你的关系（它是：团队介绍）。">看起来不是你的页面<\/small>/);
    }
    page.destroy?.();
  }
});

// 11-30, the user: the notice that the bot is being built did nothing on 同步最新状态, and never went away
test('a bot being built is looked at until it is done; a refresh they ask for says what it found', async () => {
  let building = true;
  const h = setup({ respond: (url, options) => url.endsWith('/review') && options.method !== 'POST' ? Response.json({ ...fresh(), build: { state: building ? 'running' : 'done', handle: 'alice' } }) : undefined });
  await h.controller.load(); await flush();
  const refresh = h.controller.load({ say: true });
  assert.equal(h.controller.getState().refreshing, true, 'the button shows the refresh running');
  await refresh; await flush();
  assert.equal(h.controller.getState().refreshing, false);
  assert.equal(h.controller.getState().message, 'still_building');
  building = false; await h.controller.load({ say: false }); await flush();
  assert.equal(h.controller.getState().message, 'built');
  assert.equal(h.controller.getState().data.build.state, 'done');
  h.controller.destroy();
});

// 11-30, the user: "上下文节点，「已经读到的」模块中如果获取到的是图片，需要在后面加个预览"
test('a picture in what was read has a preview after its name, fetched with the review token', async () => {
  const data = { ...fresh(), docs: [{ id: 'f1', kind: 'file', label: 'IMG_1.jpeg', status: 'done', image: true }, { id: 'f2', kind: 'file', label: 'cv.pdf', status: 'done' }] };
  const h = setup({ data, respond: url => url.endsWith('/doc/f1/picture') ? new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } }) : undefined });
  const app = { innerHTML: '', setAttribute() {}, addEventListener() {} };
  const win = { location: { hash, search: '', origin: 'https://lab.and.bot' }, fetch: h.fetchImpl, history: {}, navigator: { languages: ['zh-CN'] }, localStorage: {}, addEventListener() {}, scrollTo() {} };
  const controller = mountReview({ document: { getElementById: () => app, activeElement: null, documentElement: {} }, window: win }); await flush();
  assert.match(app.innerHTML, /IMG_1\.jpeg<\/span><button type="button" class="thumb" data-preview="f1"/);
  assert.doesNotMatch(app.innerHTML, /data-preview="f2"/, 'a document that is not a picture has none');
  const url = await controller.picture('f1');
  assert.match(url, /^blob:/);
  const call = h.calls.find(c => c.url.endsWith('/doc/f1/picture'));
  assert.equal(call.options.headers['x-join-token'], draft.token);
  assert.equal(await controller.picture('../x'), '', 'only an item id is asked for');
  URL.revokeObjectURL(url); controller.destroy();
});

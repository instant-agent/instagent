// 11-30 (neu.rip /context, the user: 修复直接开): with their bot live, a link typed in Context goes to it at once
// (POST /api/self links_add) and the row says what came of it; without a bot it waits for the chat as before. Fictional
// person; the relay is a stand-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../../relink-onepager/neurips-site/site/context.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r)); };
class Store {
  data = new Map();
  getItem(k) { return this.data.has(k) ? this.data.get(k) : null; }
  setItem(k, v) { this.data.set(k, String(v)); }
  removeItem(k) { this.data.delete(k); }
}
const ME = { invited: true, sources: {}, person: { id: 'h:ada-example', handle: 'ada-example', name: 'Ada Example', institution: '' },
  facets: { intent: [], interest: [], taste: [], skills: [], tools: [] } };

// status: what the relay answers a POST /self items_status with (ids => items); rows: what this browser kept before;
// a minute's timer (the page asking again) is held in timers, run by tick()
async function page({ bot, result, zh = false, status, rows, materials = [], materialChange }) {
  const listeners = {}, posts = [], navigations = [], timers = [];
  let typing = false;
  const app = { innerHTML: '', addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); }, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [] };
  const location = { search: '', hash: '#context', origin: 'https://www.neu.rip', hostname: 'www.neu.rip', pathname: '/context', replace: url => navigations.push(url) };
  Object.defineProperty(location, 'href', { get: () => 'https://www.neu.rip/context', set: url => navigations.push(url) });
  const document = {
    documentElement: { lang: '', classList: { add() {} } }, getElementById: id => (id === 'app' ? app : null),
    querySelector: () => null, querySelectorAll: () => [], activeElement: { matches: () => typing },
    createElement: () => ({ getContext: () => null }), addEventListener() {},
  };
  const fetch = async (url, init = {}) => {
    const u = String(url), body = init.body && typeof init.body === 'string' ? JSON.parse(init.body) : null;
    if (u.startsWith('/me')) return { ok: true, status: 200, json: async () => ME };
    if (u === '/api/self') {
      posts.push(body);
      if (!bot) return { ok: false, status: 403, json: async () => ({ error: 'no_bot' }) };
      if (body?.share_list) return { ok: true, status: 200, json: async () => ({ share: { items: structuredClone(materials), requests: [] } }) };
      if (body?.source_drop || body?.source_back) return materialChange(body);
      // status answering undefined: an older relay, which answers items_status with its settings
      const items = body?.items_status ? (status ? status(body.items_status) : null) : undefined;
      if (body?.items_status && items !== undefined) return Array.isArray(items) ? { ok: true, status: 200, json: async () => ({ items }) } : { ok: false, status: items?.code || 503, json: async () => ({ error: 'unavailable' }) };
      if (body?.links_add) return { ok: true, status: 200, json: async () => ({ links: result === null ? [] : body.links_add.map((url) => ({ url, ...(result || { status: /bad/.test(url) ? 'error' : 'done', ...(/bad/.test(url) ? { note: 'login needed' } : {}) }) })) }) };
      return { ok: true, status: 200, json: async () => ({ reach: 'active', mode: 'like', notify: 'now' }) };
    }
    if (u.startsWith('/api/self/file?')) return { ok: true, status: 200, json: async () => ({ files: result === null ? [] : [result || { status: 'done' }] }) };
    return { ok: true, status: 200, json: async () => ({}) };
  };
  const localStorage = new Store(), sessionStorage = new Store();
  if (zh) localStorage.setItem('nr-lang', 'zh');
  if (rows) localStorage.setItem('nr-pendl', JSON.stringify(rows));
  const later = (fn, ms) => (ms === 5000 || ms === 60000 ? (timers.push(fn), timers.length) : setTimeout(fn, ms));
  const window = vm.createContext({
    document, location, sessionStorage, localStorage, fetch, AbortController,
    matchMedia: () => ({ matches: false }), navigator: { userAgent: 'Mozilla/5.0 (Macintosh)' },
    addEventListener() {}, scrollTo() {}, scrollY: 0, setTimeout: later, clearTimeout, console, URL, Image: class {}, FileReader: class {},
  });
  window.window = window;
  window.parent = window;
  for (const script of scripts) vm.runInContext(script, window);
  await settle();
  const fire = (type, e) => (listeners[type] || []).forEach((fn) => fn(e));
  return {
    app, posts, localStorage, sessionStorage,
    enterId: async (site, value) => { fire('keydown', { key: 'Enter', isComposing: false, metaKey: false, ctrlKey: false, target: { id: 'site-' + site, value, dataset: { site } }, preventDefault() {} }); await settle(); },
    upload: async (size) => { fire('change', { target: { id: 'c-file', value: '', files: [{ name: 'example.txt', type: 'text/plain', size }] } }); await settle(); },
    clickMaterial: async (dataset) => {
      const button = { dataset, hasAttribute: () => false };
      fire('click', { target: { hasAttribute: () => false, closest: (s) => s === 'button' ? button : null } });
      await settle();
    },
    pending: () => JSON.parse(localStorage.getItem('nr-pendl') || '[]'),
    timers,
    type: (on) => { typing = on; },
    tick: async () => { const due = timers.splice(0); due.forEach((fn) => fn()); await settle(); return due.length; },
  };
}

test('their bot live: a typed ID goes to it at once and the row says it was read', async () => {
  const p = await page({ bot: true });
  await p.enterId('github', 'ada-example');
  const sent = p.posts.filter((b) => b && b.links_add);
  assert.deepEqual(sent.map((b) => b.links_add), [['https://github.com/ada-example']]);
  const [row] = p.pending();
  assert.deepEqual([row.u, row.st, row.sent], ['https://github.com/ada-example', 'ok', 1]);
  assert.match(p.app.innerHTML, /Read and given to your agent/);
  assert.doesNotMatch(p.app.innerHTML, /may take a few minutes/);
});

test('a link that could not be read says so, with why', async () => {
  const p = await page({ bot: true });
  await p.enterId('linkedin', 'bad-one');
  const [row] = p.pending();
  assert.equal(row.st, 'error');
  assert.match(p.app.innerHTML, /Not read: login needed/);
});

test('no bot yet: nothing is sent, the row says it goes with the chat', async () => {
  const p = await page({ bot: false });
  await p.enterId('github', 'ada-example');
  assert.equal(p.posts.filter((b) => b && b.links_add).length, 0);
  const [row] = p.pending();
  assert.equal(row.st, undefined);
  assert.match(p.app.innerHTML, /Goes to your agent when you return to the chat/);
});

for (const kind of ['link', 'file']) {
  for (const zh of [false, true]) {
    test(`${kind}: skipped material shows its reason in ${zh ? 'Chinese' : 'English'}, including after repaint`, async () => {
      const note = zh ? '小红书只读你自己的主页，单篇笔记先不读。' : 'Only your own profile is read, not single posts.';
      const p = await page({ bot: true, zh, result: { status: 'skipped', note } });
      if (kind === 'link') await p.enterId('xiaohongshu', 'https://www.xiaohongshu.com/explore/example');
      else await p.upload();
      assert.equal(p.pending()[0].st, 'skipped');
      assert.equal(p.pending()[0].sent, 1);
      assert.ok(p.app.innerHTML.includes((zh ? '已跳过：' : 'Skipped: ') + note));
      assert.doesNotMatch(p.app.innerHTML, /Read and given to your agent|已读到，交给了你的 agent/);
      await p.enterId('github', 'another-example');
      assert.equal(p.pending()[0].st, 'skipped');
      assert.ok(p.app.innerHTML.includes(note));
    });
  }
  for (const result of [null, {}, { status: 'unexpected' }, { status: 'error', note: 'Cannot read this material' }]) {
    test(`${kind}: incomplete or unsuccessful result ${JSON.stringify(result)} never claims success`, async () => {
      const p = await page({ bot: true, result });
      if (kind === 'link') await p.enterId('github', 'ada-example');
      else await p.upload();
      assert.equal(p.pending()[0].st, 'error');
      assert.match(p.app.innerHTML, /Not read/);
      assert.doesNotMatch(p.app.innerHTML, /Read and given to your agent/);
      if (result?.note) assert.ok(p.app.innerHTML.includes(result.note));
    });
  }
  // Join reads a batch's links at once; one read while another is being handed to the bot (or whose hand-over is retried)
  // comes back waiting: it was read and goes in later, so it is neither "Not read" nor sent again with the chat
  for (const zh of [false, true]) {
    test(`${kind}: read but still being added to the bot shows that in ${zh ? 'Chinese' : 'English'}`, async () => {
      const p = await page({ bot: true, zh, result: { status: 'waiting', note: zh ? '资料已读取，正在重试加入 bot' : 'Read; retrying the update to your bot.' } });
      if (kind === 'link') await p.enterId('github', 'ada-example');
      else await p.upload();
      const [row] = p.pending();
      assert.deepEqual([row.st, row.sent], ['adding', 1]);
      assert.ok(p.app.innerHTML.includes(zh ? '已读到，正在交给你的 agent' : 'Read; being given to your agent'));
      assert.doesNotMatch(p.app.innerHTML, /Not read|没读到|Read and given to your agent|已读到，交给了你的 agent|retrying|正在重试/);
      assert.doesNotMatch(p.app.innerHTML, /pendt bad/);
    });
  }
}

test('a successfully read file still shows success', async () => {
  const p = await page({ bot: true });
  await p.upload();
  assert.equal(p.pending()[0].st, 'ok');
  assert.match(p.app.innerHTML, /Read and given to your agent/);
});

test('an empty file is stopped before upload even for a person without a bot', async () => {
  for (const bot of [true, false]) {
    const p = await page({ bot });
    await p.upload(0);
    assert.equal(p.pending()[0].st, 'error');
    assert.match(p.app.innerHTML, /This file is empty/);
  }
});

test('files and addressless materials use exact server IDs and a failed deletion leaves the source visible', async () => {
  const saved = [
    { key: 'file:example.txt', source_id: 'S1', url: 'file:example.txt', title: 'Uploaded file', removed: false },
    { key: 'label:Owner note', source_id: 'S2', url: '', title: 'Owner note', removed: false },
  ];
  let reject = true;
  const p = await page({ bot: true, materials: saved, materialChange(body) {
    assert.equal(body.source_drop, 'source:S1');
    if (reject) return { ok: false, status: 503 };
    saved[0].removed = true;
    return { ok: true, status: 200, json: async () => ({ source: { id: 'S1', removed: true } }) };
  } });
  assert.doesNotMatch(p.app.innerHTML, /href="file:/);
  assert.match(p.app.innerHTML, /data-srcx="source:S2"/);
  assert.match(p.app.innerHTML, /data-share="file:example\.txt"/);
  assert.match(p.app.innerHTML, /data-share="label:Owner note"/);
  await p.clickMaterial({ srcx: 'source:S1' });
  assert.match(p.app.innerHTML, /Could not save. Try again/);
  assert.match(p.app.innerHTML, /data-srcx="source:S1"/);
  reject = false;
  await p.clickMaterial({ srcx: 'source:S1' });
  for (const view of [p, await page({ bot: true, materials: saved })]) {
    assert.doesNotMatch(view.app.innerHTML, /data-srcx="source:S1"/);
    assert.match(view.app.innerHTML, /Removed: Uploaded file/);
    assert.match(view.app.innerHTML, /Add the material again to restore it/);
    assert.match(view.app.innerHTML, /data-srcx="source:S2"/);
  }
});

test('undo of a removed web source requires a successful read, not a successful HTTP response alone', async () => {
  const url = 'https://example.test/profile';
  const materials = [{ key: url, source_id: 'S9', url, title: 'Example profile', removed: true }];
  let result = 'skipped';
  const p = await page({ bot: true, materials, materialChange(body) {
    assert.equal(body.source_back, url);
    return { ok: true, status: 200, json: async () => ({ source: { status: result } }) };
  } });
  const undo = { srcback: 'source:S9' };
  await p.clickMaterial(undo);
  assert.match(p.app.innerHTML, /Removed: Example profile/);
  assert.match(p.app.innerHTML, /Could not save/);
  result = 'done';
  await p.clickMaterial(undo);
  assert.match(p.app.innerHTML, /data-srcx="source:S9"/);
  assert.doesNotMatch(p.app.innerHTML, /Removed: Example profile/);
});

// a row being given to the agent learns what came of it (11-30): Join retries for about an hour, then says done, or gives
// up with why; the page asks the relay (POST /self items_status) a minute later while open, and again on each visit
test('a row still being given to the agent turns into what came of it, asked again a minute later', async () => {
  const answers = [[{ id: 'labc1234ff', status: 'waiting', note: 'Read; retrying the update to your bot.' }], [{ id: 'labc1234ff', status: 'done' }]];
  const p = await page({ bot: true, result: { id: 'labc1234ff', status: 'waiting' }, status: () => answers.shift() });
  await p.enterId('github', 'ada-example');
  assert.deepEqual([p.pending()[0].st, p.pending()[0].id], ['adding', 'labc1234ff']);
  assert.equal(await p.tick(), 1, 'one ask, a minute later');
  assert.deepEqual(p.posts.filter((b) => b?.items_status).map((b) => b.items_status), [['labc1234ff']]);
  assert.equal(p.pending()[0].st, 'adding', 'still retrying: unchanged');
  assert.match(p.app.innerHTML, /Read; being given to your agent/);
  assert.equal(await p.tick(), 1, 'asked again while it is not settled');
  assert.equal(p.pending()[0].st, 'ok');
  assert.match(p.app.innerHTML, /Read and given to your agent/);
  assert.equal(await p.tick(), 0, 'nothing left to ask about');
});

for (const zh of [false, true]) {
  test(`Join giving up says the row was read but not given to the agent, with why, in ${zh ? 'Chinese' : 'English'}`, async () => {
    const note = zh ? '资料没能加入 bot，请重新提交' : 'Could not add this to your bot; please add it again.';
    const p = await page({ bot: true, zh, rows: [{ u: 'https://github.com/ada-example', at: Date.now(), st: 'adding', id: 'labc1234ff', sent: 1 }],
      status: (ids) => ids.map((id) => ({ id, status: 'error', note })) });
    // asked on the visit itself, with no minute's wait
    assert.deepEqual(p.posts.filter((b) => b?.items_status).map((b) => b.items_status), [['labc1234ff']]);
    assert.equal(p.pending()[0].st, 'failed');
    assert.ok(p.app.innerHTML.includes((zh ? '读到了，但没能交给你的 agent：' : 'Read, but not given to your agent: ') + note));
    assert.match(p.app.innerHTML, /pendt bad/);
    assert.doesNotMatch(p.app.innerHTML, /being given|正在交给/);
    assert.equal(p.timers.length, 0, 'settled: no more asking');
  });
}

test('the relay not answering, or Join not answering for the id, leaves the row as it is and asks again later', async () => {
  let n = 0;
  const p = await page({ bot: true, rows: [{ u: 'https://github.com/ada-example', at: Date.now(), st: 'adding', id: 'labc1234ff', sent: 1 }],
    status: () => (++n === 1 ? null : []) });
  assert.equal(p.pending()[0].st, 'adding');
  assert.equal(await p.tick(), 1);
  assert.deepEqual(p.pending().map((x) => x.st), ['adding'], 'an id Join does not answer for is not taken as gone');
  assert.equal(p.timers.length, 1, 'asked again a minute later');
});

for (const code of [401, 403, 404]) {
  test(`the relay refusing for good (${code}) stops the asking for this visit; the row stays`, async () => {
    const p = await page({ bot: true, rows: [{ u: 'https://github.com/ada-example', at: Date.now(), st: 'adding', id: 'labc1234ff', sent: 1 }], status: () => ({ code }) });
    assert.equal(p.posts.filter((b) => b?.items_status).length, 1);
    assert.equal(p.pending()[0].st, 'adding');
    assert.equal(p.timers.length, 0);
  });
}

test('a row three hours old is not asked about and says where to look; so does one with no id after an hour', async () => {
  const old = Date.now() - 4 * 3600e3;
  const p = await page({ bot: true, rows: [{ u: 'https://github.com/ada-example', at: old, st: 'adding', id: 'labc1234ff', sent: 1 },
    { u: 'https://ada.example/old', at: Date.now() - 2 * 3600e3, st: 'adding', sent: 1 }, { u: 'https://ada.example/new', at: Date.now(), st: 'adding', sent: 1 }], status: () => [] });
  assert.equal(p.posts.filter((b) => b?.items_status).length, 0);
  assert.equal((p.app.innerHTML.match(/if it is not among your sources yet, remove it and add it again/g) || []).length, 2);
  assert.equal((p.app.innerHTML.match(/Read; being given to your agent/g) || []).length, 1, 'a new row without an id still says it is being given');
});

test('a row that settles while they type is drawn once they stop, never under their typing; nothing changed, nothing drawn', async () => {
  const answers = [[{ id: 'labc1234ff', status: 'waiting' }], [{ id: 'labc1234ff', status: 'done' }]];
  const p = await page({ bot: true, result: { id: 'labc1234ff', status: 'waiting' }, status: () => answers.shift() });
  await p.enterId('github', 'ada-example');
  p.app.innerHTML = 'kept';
  p.type(true);
  assert.equal(await p.tick(), 1);
  assert.equal(p.app.innerHTML, 'kept', 'still waiting: no repaint');
  assert.equal(await p.tick(), 1);
  assert.equal(p.pending()[0].st, 'ok');
  assert.equal(p.app.innerHTML, 'kept', 'typing: not drawn yet');
  p.type(false);
  assert.equal(await p.tick(), 1, 'tried again a little later');
  assert.match(p.app.innerHTML, /Read and given to your agent/);
});

test('an item taken out since leaves the page; rows without an id or not being added are never asked about', async () => {
  const p = await page({ bot: true, rows: [
    { u: 'https://github.com/ada-example', at: Date.now(), st: 'adding', id: 'labc1234ff', sent: 1 },
    { u: 'https://ada.example/old', at: Date.now(), st: 'adding', sent: 1 },
    { u: 'https://ada.example/cv', at: Date.now(), st: 'ok', id: 'ldef5678aa', sent: 1 }],
    status: (ids) => ids.map((id) => ({ id, status: 'removed' })) });
  assert.deepEqual(p.posts.filter((b) => b?.items_status).map((b) => b.items_status), [['labc1234ff']]);
  assert.deepEqual(p.pending().map((x) => [x.u, x.st]), [['https://ada.example/old', 'adding'], ['https://ada.example/cv', 'ok']]);
});

test('no bot: rows are not asked about', async () => {
  const p = await page({ bot: false, rows: [{ u: 'https://github.com/ada-example', at: Date.now(), st: 'adding', id: 'labc1234ff', sent: 1 }], status: () => [] });
  assert.equal(p.posts.filter((b) => b?.items_status).length, 0);
});

test('a relay without items_status (rolled back) answers with its settings: the row stays and is not asked about again', async () => {
  const p = await page({ bot: true, rows: [{ u: 'https://github.com/ada-example', at: Date.now(), st: 'adding', id: 'labc1234ff', sent: 1 }], status: () => undefined });
  // undefined: the stand-in answers as an older relay does, its settings and no items
  assert.deepEqual(p.pending().map((x) => [x.st, x.id]), [['adding', 'labc1234ff']]);
  assert.equal(p.timers.length, 0);
});

test('sent again a day later, a row starts its time again: asked about and "being given", not taken as old', async () => {
  const day = Date.now() - 24 * 3600e3;
  const p = await page({ bot: true, result: { id: 'lnew1234aa', status: 'waiting' }, status: (ids) => ids.map((id) => ({ id, status: 'done' })),
    rows: [{ u: 'https://github.com/ada-example', at: day, st: 'failed', id: 'lold1234aa', note: 'Could not add this to your bot; please add it again.', sent: 1 }] });
  await p.enterId('github', 'ada-example');
  const [row] = p.pending();
  assert.deepEqual([row.st, row.id], ['adding', 'lnew1234aa']);
  assert.ok(Date.now() - row.at < 60e3);
  assert.match(p.app.innerHTML, /Read; being given to your agent/);
  assert.equal(await p.tick(), 1);
  assert.deepEqual(p.posts.filter((b) => b?.items_status).map((b) => b.items_status), [['lnew1234aa']]);
  assert.equal(p.pending()[0].st, 'ok');
});

for (const code of [429, 500, 503]) {
  test(`the relay busy or failing (${code}) is asked again a minute later`, async () => {
    const p = await page({ bot: true, rows: [{ u: 'https://github.com/ada-example', at: Date.now(), st: 'adding', id: 'labc1234ff', sent: 1 }], status: () => ({ code }) });
    assert.equal(p.posts.filter((b) => b?.items_status).length, 1);
    assert.equal(p.timers.length, 1);
  });
}

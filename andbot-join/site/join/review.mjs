import { ApiError, requestIdOf, errorReference } from './state.mjs';
import { pageBrand } from './brand.mjs';

const TOKEN = /^([a-f0-9]{16})\.([a-f0-9]{32})$/;
const HANDLE = /^[a-z][a-z0-9-]{2,23}$/;
const validDraft = value => value && /^[a-f0-9]{16}$/.test(value.id || '') && /^[a-f0-9]{32}$/.test(value.token || '');
const clone = value => JSON.parse(JSON.stringify(value));
// where a draft's review lives (11-03, the user: "lab.and 后面就放 neurips 那套，aie 的都在新的这个专门域名"): a draft of
// another event (neurips-2026) on lab.and.bot/join/review; an AIE draft, or one without an event (built into AIE
// Shanghai), on aie.and.bot/review; each site keeps its own links (bind is on both) and its own mark
export const reviewHome = node => !node || /^aie-/.test(node) ? 'https://aie.and.bot/review' : 'https://lab.and.bot/join/review';
// localhost is the page's local preview, shown as aie.and.bot
const onAie = host => host === 'aie.and.bot' || host === 'localhost';
const onNeurips = host => /(^|\.)neu\.rip$/.test(String(host || ''));
export function reviewLinks(search = '', host = '') {
  const event = new URLSearchParams(search).get('c') || '';
  const query = /^[a-zA-Z0-9_-]{2,40}$/.test(event) ? '?c=' + encodeURIComponent(event) : '';
  // on neu.rip (NeurIPS 2026) the terms are the site's own and a bot's address is <handle>.neu.rip (11-29: the page showed
  // AIE Shanghai's terms and a <handle>.and.bot address that is never made there)
  const nr = onNeurips(host);
  return { home: '/' + query, join: '/join/' + query, bind: '/bind/' + query, review: (onAie(host) ? '/review' : '/join/review') + query,
    terms: nr ? '/terms' : '/join/terms', domain: nr ? 'neu.rip' : 'and.bot' };
}
// a link opened on the other site (an old lab.and.bot link of an AIE draft, or the reverse) moves to the draft's own,
// once the draft says which event it is in; the test environment's review (?env=test) and other hosts stay
export function reviewMove(loc, node) {
  if (!['lab.and.bot', 'aie.and.bot'].includes(loc?.hostname) || /(?:^|[?&])env=test\b/.test(loc.search || '') || !TOKEN.test((loc.hash || '').slice(1))) return '';
  const home = reviewHome(node);
  return new URL(home).hostname === loc.hostname ? '' : home + (loc.search || '') + loc.hash;
}
// the tag kinds (11-01): what they want this time, what they are into, and what they like to eat, drink and play
export const KINDS = ['intent', 'interest', 'taste'];
// what they said in the chat, and the chat contact itself, are not documents (11-03, the user: "context 里面不应该有 your
// chat context，这个肯定绝对不会拿去公开……最多是 agent to agent 可以呼唤"): the Context card and edit.md leave them out, and
// their agent keeps using what they said when another agent asks
export const chatSaid = x => !!x && (x.chat === true || (x.kind === 'text' && /^(聊天里说的|From the chat|自我介绍（)/.test(String(x.label || ''))));
// Notification: immediate, or a digest sent when any chosen condition is met
export const WHEN = ['hour', 'count', 'breaks'];
// who they are at this event, as they say it (11-01): not checked, so it changes nothing the event decides
export const ROLES = ['speaker', 'organizer', 'participant'];

export function createReviewController({ fetchImpl = globalThis.fetch, storage = globalThis.localStorage, location = globalThis.location,
  history = globalThis.history, timeout = 20000, language = 'en', onChange = () => {} } = {}) {
  const state = { phase: 'loading', lang: language === 'zh' ? 'zh' : 'en', data: null, aims: [], lanes: {}, prefs: {}, name: '', handle: '', handleCheck: { handle: '', status: '' },
    intro: '', introManual: false, introEdited: false, introBusy: false, introError: '', introRequestId: '', introErrorStatus: 0, busy: '', error: '', errorRequestId: '', errorStatus: 0, errorHandle: '',
    currentRole: '', message: '', messageN: 0, messageName: '', fresh: [], tagReads: [], refreshing: false, dirty: false, settingsDirty: false, uncertain: false, say: '', source: '', done: null, docTexts: null };
  const controllers = new Set();
  // tasteAsked: the documents (read ones) the taste pass last looked at, so a document read later is looked at too
  // tagReads: files uploaded on Knock, followed until read, so the page can say what came of them (11-30, the user: the
  // upload there spun and then nothing happened)
  let credential, generation = 0, introGeneration = 0, destroyed = false, loadingTask, poll, tasteAsked = null, acceptingInvite = false, inviteAccepted = false, tagReads = [];
  const emit = () => { if (!destroyed) onChange(clone(state)); };
  async function request(url, options = {}, validate = () => true) {
    const controller = new AbortController(); controllers.add(controller);
    let timer, headerId = '';
    try {
      return await Promise.race([
        (async () => {
          const response = await fetchImpl(url, { credentials: 'same-origin', ...options, signal: controller.signal });
          headerId = requestIdOf(response.headers?.get('x-request-id'));
          let data;
          try { data = await response.json(); } catch (error) { throw new ApiError(controller.signal.aborted ? 'timeout' : error instanceof TypeError ? 'network' : 'invalid_response', '', { status: response.status, requestId: headerId }); }
          if (!response.ok || data?.error) throw new ApiError(data?.error || 'http_' + response.status, '', { status: response.status, requestId: requestIdOf(data?.request_id, headerId) });
          if (!validate(data)) throw new ApiError('invalid_response', '', { status: response.status, requestId: requestIdOf(data?.request_id, headerId) });
          return data;
        })(),
        new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new ApiError('timeout', '', { requestId: headerId })); }, timeout); }),
      ]);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(controller.signal.aborted ? 'timeout' : 'network');
    } finally { clearTimeout(timer); controllers.delete(controller); }
  }
  const api = (suffix, method = 'GET', body, validate) => request('/join/api/draft/' + credential.id + suffix, {
    method, headers: { 'x-join-token': credential.token, 'x-page-lang': state.lang, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }, validate);
  function apply(data) {
    state.data = data; state.name = data.name || ''; state.currentRole = data.current_role || '';
    state.aims = clone(data.aims);
    state.lanes = Object.fromEntries([...data.tiles, ...(data.contacts || [])].map(item => [item.id, item.lane || 'ask']));
    state.settingsDirty = false;
    // Notification starts at Immediate (11-03, the user: "notification 默认是选 immediate")
    const prefs = { reach: 'active', notify: 'now', when: ['count', 'breaks'], role: 'participant', ...data.prefs };
    if (!prefs.mode) prefs.mode = 'intro';
    if (prefs.role === 'guest') prefs.role = 'participant';
    // a speaker's or organizer's own link (11-01) marks them; that is where the choice starts until they pick another
    if (!data.prefs?.role && ROLES.includes(data.role?.role)) prefs.role = data.role.role;
    if (!Array.isArray(prefs.when)) prefs.when = ['count', 'breaks'];
    state.prefs = prefs;
    state.intro = data.intro || ''; state.introManual = !!data.intro_manual; state.introEdited = false; state.handle = data.handle || data.build?.handle || ''; state.dirty = false; state.uncertain = false; state.error = ''; state.errorRequestId = ''; state.errorStatus = 0; state.phase = 'ready';
  }
  async function resolve() {
    const hash = (location.hash || '').slice(1);
    if (hash) {
      const match = hash.match(TOKEN);
      if (!match) throw new ApiError('invalid_link');
      state.source = 'link'; return { id: match[1], token: match[2] };
    }
    let session;
    try { session = await request('/api/identity/session', {}, data => data?.ok === true && data.principal && typeof data.principal === 'object'); }
    catch (error) { if (error.status !== 401) throw error; }
    if (session?.principal?.handle) {
      const base = location.origin || 'http://localhost';
      let target;
      await request('/api/identity/review', { method: 'POST', headers: { 'content-type': 'application/json', 'x-andbot-request': '1' }, body: '{}' }, data => {
        try { target = new URL(data?.url, base); } catch { return false; }
        return target.origin === base && ['/join/review', '/review'].includes(target.pathname) && TOKEN.test(target.hash.slice(1));
      });
      const match = target.hash.slice(1).match(TOKEN);
      history?.replaceState?.(null, '', reviewLinks(location.search, location.hostname).review + target.hash);
      state.source = 'owner'; return { id: match[1], token: match[2] };
    }
    let saved;
    try { saved = JSON.parse(storage?.getItem('andbot-join') || 'null'); } catch { /* no usable local credential */ }
    if (!validDraft(saved)) return null;
    await request('/join/api/draft/' + saved.id, { headers: { 'x-join-token': saved.token } });
    state.source = 'local'; return { id: saved.id, token: saved.token };
  }
  // say: only a refresh they asked for tells them their unsaved changes were kept; the reads every few seconds say nothing
  async function load({ say = true } = {}) {
    if (destroyed || state.busy) return false;
    if (loadingTask) return loadingTask;
    clearTimeout(poll);
    const current = ++generation; ++introGeneration;
    const retained = state.data && (state.dirty || state.settingsDirty) ? { aims: clone(state.aims), dirty: state.dirty, name: state.name, currentRole: state.currentRole, handle: state.handle, prefs: clone(state.prefs), lanes: clone(state.lanes), settingsDirty: state.settingsDirty } : null;
    const quiet = state.phase === 'ready';
    const wasBuilding = quiet && state.data?.build?.state === 'running';
    if (!quiet) { state.phase = 'loading'; }
    // a refresh they asked for shows on its button while it runs, and says what it found (11-30, the user: "点击同步最新
    // 状态后无反应")
    state.refreshing = quiet && say;
    state.error = ''; state.errorRequestId = ''; state.errorStatus = 0; state.message = ''; emit();
    const task = (async () => {
      try {
        const found = credential || await resolve();
        if (destroyed || current !== generation) return false;
        if (!found) { state.phase = 'entry'; state.data = null; emit(); return false; }
        credential = found;
        const data = await api('/review', 'GET', undefined, data => data && Array.isArray(data.aims) && Array.isArray(data.tiles));
        if (destroyed || current !== generation) return false;
        apply(data);
        if (retained) {
          if (retained.dirty) { state.aims = retained.aims; state.dirty = true; }
          if (retained.settingsDirty) { state.name = retained.name; state.currentRole = retained.currentRole; state.handle = retained.handle; state.prefs = retained.prefs; state.lanes = { ...state.lanes, ...retained.lanes }; state.settingsDirty = true; }
          if (say) state.message = 'local_preserved';
        }
        const building = data.build?.state === 'running';
        if (!state.message && building && state.refreshing) state.message = 'still_building';
        else if (!state.message && wasBuilding && !building) state.message = data.build?.state === 'failed' ? '' : 'built';
        state.refreshing = false;
        const reads = settleTagReads();
        emit(); void loadIntro(); void afterRead(reads);
        // documents still being read: look again in a few seconds
        // (11-04, the user: a GitHub link stayed on 读取中 for good) a look that lands while something is being saved
        // waits two seconds and looks then, instead of never looking again; a live bot's late reads count too
        // a bot being built is looked at too, so the notice saying so goes once it is built (11-30, the user)
        if (building || data.items_pending || (data.docs || []).some(x => x.status === 'reading')) { const look = () => { if (destroyed) return; if (state.busy) { poll = setTimeout(look, 2000); poll?.unref?.(); return; } void load({ say: false }); }; poll = setTimeout(look, building ? 5000 : 4000); poll?.unref?.(); }
        return true;
      } catch (error) {
        if (destroyed || current !== generation) return false;
        const asked = state.refreshing; state.refreshing = false;
        clearUnauthorized(error);
        // a background look that failed once (a timeout, a moment offline) leaves the page and what is being edited
        // as they are, and looks again; only being signed out, or a first load, shows the error page; a refresh they
        // asked for says it did not get through
        if (quiet && state.data && error.status !== 401 && error.status !== 403) {
          if (asked) { state.error = error.code || 'network'; state.errorRequestId = error.requestId || ''; state.errorStatus = error.status || 0; }
          emit(); poll = setTimeout(() => { if (!destroyed) void load({ say: false }); }, 8000); poll?.unref?.(); return false;
        }
        state.phase = 'error'; state.error = error.code || 'network'; state.errorRequestId = error.requestId || ''; state.errorStatus = error.status || 0; state.data = null; emit(); return false;
      }
    })();
    loadingTask = task;
    try { return await task; } finally { if (loadingTask === task) loadingTask = null; }
  }
  // what came of the files uploaded on Knock: still being read stays on the list; read or missed comes off it, and is
  // said once the taste pass has looked at it
  function settleTagReads() {
    if (!tagReads.length) return null;
    const docs = state.data?.docs || [], read = [], missed = [];
    tagReads = tagReads.filter(r => {
      const doc = docs.find(x => x.id === r.id);
      // not in the list (removed, or a server that gave no id): nothing to follow
      if (!doc) return false;
      if (doc.status === 'reading') return true;
      (doc.status === 'missed' ? missed : read).push(r.name);
      return false;
    });
    state.tagReads = tagReads.map(r => r.name);
    return read.length || missed.length ? { read, missed } : null;
  }
  async function afterRead(reads) {
    const n = await loadTaste();
    if (!reads || destroyed || state.busy || state.error) return;
    // a file can be read and still give no tag: it is in Context, where what was read is listed
    state.message = reads.missed.length && !reads.read.length ? 'tag_missed' : n ? 'tag_added' : 'tag_none';
    state.messageN = n; state.messageName = (reads.read[0] || reads.missed[0] || ''); emit();
  }
  function clearUnauthorized(error) {
    if (![401, 403].includes(error.status) && !['forbidden', 'session_required', 'not_owner', 'revoked'].includes(error.code)) return false;
    state.phase = 'error'; state.error = error.code || 'session_required'; state.errorRequestId = error.requestId || ''; state.errorStatus = error.status || 0; state.data = null; state.aims = []; state.intro = ''; state.say = ''; state.name = ''; state.prefs = {}; state.lanes = {}; state.dirty = false; state.settingsDirty = false; state.introBusy = false; state.message = ''; state.docTexts = null;
    return true;
  }
  async function loadIntro(fresh = false) {
    if (destroyed || !credential || state.phase !== 'ready' || state.busy) return false;
    const current = ++introGeneration, owner = generation;
    state.introBusy = true; state.introError = ''; state.introRequestId = ''; state.introErrorStatus = 0; emit();
    try {
      const result = await api(fresh ? '/intro?fresh=1' : '/intro');
      if (destroyed || owner !== generation || current !== introGeneration) return false;
      if (state.introEdited && !fresh) return true;
      if (result.intro) { state.intro = result.intro; state.introManual = !!result.manual; state.introEdited = false; }
      else if (!state.intro) state.introError = 'intro_empty';
      return true;
    } catch (error) {
      if (destroyed || owner !== generation || current !== introGeneration) return false;
      if (clearUnauthorized(error)) { emit(); return false; }
      state.introError = error.code || 'network'; state.introRequestId = error.requestId || ''; state.introErrorStatus = error.status || 0; return false;
    } finally {
      if (!destroyed && owner === generation && current === introGeneration) { state.introBusy = false; emit(); }
    }
  }
  // taste tags from their documents, asked for once per set of read documents (a picture read after the page opened is
  // looked at too); the server does it once per set of documents. How many tags it added comes back
  async function loadTaste() {
    if (destroyed || !credential || state.phase !== 'ready' || state.data?.build?.state === 'running') return 0;
    const read = (state.data?.docs || []).filter(x => x.status === 'done').map(x => x.id).join(',');
    if (tasteAsked === read) return 0;
    tasteAsked = read;
    try {
      const result = await api('/taste', 'POST', {});
      if (!Array.isArray(result?.aims) || state.dirty || destroyed) return 0;
      const had = new Set(state.aims.map(aim => aim.id)), fresh = result.aims.filter(aim => !had.has(aim.id)).map(aim => aim.id);
      state.aims = result.aims; state.fresh = fresh; emit();
      return fresh.length;
    } catch { return 0; }
  }
  const editable = () => !destroyed && state.phase === 'ready' && !state.busy && !state.uncertain && state.data?.build?.state !== 'running';
  async function perform(kind, operation, success) {
    if (!editable()) return false;
    const current = generation;
    ++introGeneration; state.introBusy = false; state.busy = kind; state.error = ''; state.errorRequestId = ''; state.errorStatus = 0; state.message = ''; emit();
    try {
      const result = await operation();
      if (destroyed || current !== generation) return false;
      success(result); return true;
    } catch (error) {
      if (destroyed || current !== generation) return false;
      state.error = error.code || 'network'; state.errorRequestId = error.requestId || ''; state.errorStatus = error.status || 0; state.errorHandle = error.handle || '';
      clearUnauthorized(error);
      // the model not answering changed nothing on the server: the page stays editable (11-03, the user: nothing could be tapped)
      state.uncertain = !state.error.startsWith('model_') && (['timeout', 'network', 'invalid_response'].includes(state.error) || error.status >= 500);
      return false;
    } finally {
      if (!destroyed && current === generation) { state.busy = ''; emit(); }
    }
  }
  // a passing note (saved, refreshed, the model did not answer) goes away by itself (11-03, the user)
  function clearNote() { if (state.busy || !(state.message || state.error.startsWith('model_'))) return; state.message = ''; state.fresh = []; if (state.error.startsWith('model_')) { state.error = ''; state.errorRequestId = ''; state.errorStatus = 0; } emit(); }
  function setAim(index, text) {
    if (!editable() || !state.aims[index]) return false;
    state.aims[index].t = String(text).slice(0, 40); state.dirty = true; return true;
  }
  async function saveAims() {
    if (!state.dirty) return true;
    const result = await perform('aims', () => api('/aims', 'PUT', { aims: clone(state.aims) }, data => Array.isArray(data?.aims)), data => {
      state.aims = data.aims; state.dirty = false; state.message = 'saved';
    });
    if (result) void loadIntro();
    return result;
  }
  async function changeAim(index, action) {
    if (!editable() || !state.aims[index]) return false;
    if (action === 'remove') state.aims.splice(index, 1);
    else if (action === 'kind') state.aims[index].k = KINDS[(KINDS.indexOf(state.aims[index].k) + 1) % KINDS.length];
    else return false;
    state.dirty = true; return saveAims();
  }
  function setSay(text) { if (editable()) state.say = String(text).slice(0, 1500); }
  async function say() {
    if (!editable() || !state.say.trim()) return false;
    // Save direct edits first so the model sees their latest confirmed list.
    if (state.dirty && !(await saveAims())) return false;
    if (!editable()) return false;
    const text = state.say, had = new Set(state.aims.map(aim => aim.id));
    // what came of it is said (11-30, the user: "输入后点击+号按钮会有 loading，但是loading 结束后没有任何反应"): the tags it
    // added (and they light up), an edit, a setting; when nothing came of it their words stay in the field, to say again
    const result = await perform('say', () => api('/say', 'POST', { text }, data => Array.isArray(data?.aims)), data => {
      const fresh = data.aims.filter(aim => !had.has(aim.id)).map(aim => aim.id);
      const edited = Array.isArray(data.changed) ? data.changed.some(c => c?.op === 'edit' || c?.op === 'remove') : JSON.stringify(data.aims) !== JSON.stringify(state.aims);
      // a setting said here ("茶歇时汇总给我") is saved by the server; the page shows it, and its own confirm keeps it
      const set = data.settings && typeof data.settings === 'object' ? Object.entries(data.settings).filter(([k, v]) => k === 'when' ? Array.isArray(v) && v.length && v.every(x => WHEN.includes(x)) : CHOICES[k]?.includes(v)) : [];
      for (const [k, v] of set) state.prefs[k] = v;
      state.aims = data.aims; state.dirty = false; state.fresh = fresh; state.messageN = fresh.length;
      state.message = fresh.length ? 'say_added' : edited ? 'say_edited' : set.length ? 'say_set' : 'say_none';
      if (state.message !== 'say_none') state.say = '';
    });
    if (result) void loadIntro();
    return result;
  }
  function setName(name) { if (editable()) { state.name = String(name).slice(0, 80); state.settingsDirty = true; emit(); } }
  // 现职 / Current role (11-03): a title, an organisation or a kind of role; optional, the line under the name on cards
  function setCurrentRole(text) { if (editable()) { state.currentRole = String(text).slice(0, 80); state.settingsDirty = true; emit(); } }
  // the handle is the bot's address (<handle>.and.bot): theirs to pick until it is built, fixed after
  const handleOpen = () => !state.data?.build || state.data.build.state === 'failed';
  function setHandle(handle) {
    if (!editable() || !handleOpen()) return;
    state.handle = String(handle).toLowerCase().replace(/^@/, '').replace(/[^a-z0-9-]/g, '').slice(0, 24); state.settingsDirty = true;
    if (state.handleCheck.handle !== state.handle) state.handleCheck = { handle: '', status: '' };
    emit();
  }
  // Enter on the handle: is it well formed and free; a taken one says so, to pick another
  async function checkHandle() {
    if (destroyed || !credential || !handleOpen() || !state.handle) return '';
    const h = state.handle;
    if (!HANDLE.test(h)) { state.handleCheck = { handle: h, status: 'invalid' }; emit(); return 'invalid'; }
    state.handleCheck = { handle: h, status: 'checking' }; emit();
    try {
      const r = await api('/handle?h=' + encodeURIComponent(h), 'GET', undefined, data => typeof data?.free === 'boolean');
      if (state.handle === h) { state.handleCheck = { handle: h, status: r.free ? 'free' : r.valid === false ? 'invalid' : 'taken' }; emit(); }
      return state.handleCheck.status;
    } catch { if (state.handle === h) { state.handleCheck = { handle: h, status: '' }; emit(); } return ''; }
  }
  // the introduction in their own words: kept as written (the server stops rewriting it) and given to their bot
  function setIntroText(text) { if (editable()) { state.intro = String(text).slice(0, 1200); state.introEdited = true; } }
  async function saveIntro() {
    if (!state.introEdited) return true;
    return perform('intro', () => api('/intro', 'PUT', { text: state.intro }, data => typeof data?.intro === 'string'), data => {
      state.intro = data.intro; state.introManual = !!data.manual; state.introEdited = false; state.message = 'saved';
    });
  }
  const CHOICES = { reach: ['active', 'quiet'], notify: ['now', 'digest'], mode: ['intro', 'like'], role: ROLES };
  function setPreference(key, value) {
    if (!editable() || !CHOICES[key]?.includes(value)) return false;
    state.prefs[key] = value; state.settingsDirty = true; emit(); return true;
  }
  function toggleWhen(key) {
    if (!editable() || !WHEN.includes(key)) return false;
    const now = new Set(state.prefs.when || []);
    if (now.has(key)) { if (now.size === 1) return false; now.delete(key); } else now.add(key);
    state.prefs.when = WHEN.filter(k => now.has(k)); state.settingsDirty = true; emit(); return true;
  }
  const laneIds = () => [...(state.data?.tiles || []), ...(state.data?.contacts || []), ...(state.data?.docs || [])].map(item => item.id);
  // all: the agent shares it on its own; ask: after they accept; off: set aside (×), the bot does not use it
  const was = {};
  function setLane(id, lane) {
    if (!editable() || !laneIds().includes(id) || !['all', 'ask', 'off'].includes(lane)) return false;
    if (lane === 'off' && state.lanes[id] !== 'off') was[id] = state.lanes[id] || 'ask';
    state.lanes[id] = lane; state.settingsDirty = true; emit(); return true;
  }
  function restoreLane(id) { return setLane(id, was[id] || 'ask'); }
  function toggleLane(id) { return setLane(id, state.lanes[id] === 'all' ? 'ask' : 'all'); }
  // Context: add a link, upload a file, drop a document; the page reads the draft again after each
  // Context: add a link, upload a file, drop a document. Before the build they join the reading queue; a live bot
  // reads them at once and takes each as a new source. The page reads the draft again after each, and taste tags are
  // looked for again in what came in.
  const live = () => !!state.data?.build && ['done', 'warnings'].includes(state.data.build.state);
  // the load that follows asks the taste pass again once the set of read documents changed (loadTaste)
  async function added(ok) { if (ok) await load({ say: false }); return ok; }
  async function addLink(url) {
    url = String(url || '').trim();
    if (!url) return false;
    return added(await perform('links', () => live() ? api('/late', 'POST', { url }, data => !!data?.ok) : api('/links', 'POST', { links: [url], whileBusy: true }), () => {}));
  }
  // forTags: uploaded on Knock, to read tags from; followed until it is read (settleTagReads)
  async function uploadFile(file, { forTags = false } = {}) {
    if (!file) return false;
    const name = String(file.name || 'file');
    const ok = await perform('upload', () => request('/join/api/draft/' + credential.id + (live() ? '/late-file' : '/file') + '?path=' + encodeURIComponent(name), {
      method: 'PUT', headers: { 'x-join-token': credential.token, 'content-type': file.type || 'application/octet-stream' }, body: file }), result => {
      // the draft's upload answers with the item (iid), a live bot's with its id
      const id = result?.iid || result?.id || '';
      if (forTags && id) { tagReads.push({ id, name }); state.tagReads = tagReads.map(r => r.name); }
    });
    return added(ok);
  }
  // a picture they uploaded, for its preview: fetched with the review token (an <img> cannot send it), kept as an object
  // URL for the page's life; '' when it cannot be had
  const pictures = new Map();
  function picture(id) {
    if (!credential || !/^[a-z0-9]{1,12}$/.test(String(id))) return Promise.resolve('');
    if (!pictures.has(id)) pictures.set(id, (async () => {
      const controller = new AbortController(); controllers.add(controller);
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const response = await fetchImpl('/join/api/draft/' + credential.id + '/doc/' + encodeURIComponent(id) + '/picture', { credentials: 'same-origin', headers: { 'x-join-token': credential.token }, signal: controller.signal });
        const type = response.headers?.get('content-type') || '';
        if (!response.ok || !/^image\//.test(type)) throw new Error('no picture');
        return globalThis.URL?.createObjectURL ? URL.createObjectURL(await response.blob()) : '';
      } catch { return ''; }
      finally { clearTimeout(timer); controllers.delete(controller); }
    })());
    return pictures.get(id);
  }
  async function removeDoc(id) {
    const ok = await perform('remove', () => api('/doc/' + encodeURIComponent(id), 'DELETE', undefined, data => !!data?.ok), () => { state.docTexts = null; });
    if (ok) await load();
    return ok;
  }
  async function decideCrawl(candidate, decision) {
    const ok = await perform('crawl', () => api('/crawl-candidates', 'POST', {
      id: candidate.id, sha256: candidate.sha256, decision,
    }, data => !!data?.ok), () => {
      state.data.crawl_candidates = state.data.crawl_candidates.filter(row => row.id !== candidate.id);
    });
    if (ok) await load({ say: false });
    return ok;
  }
  // edit.md: every document's parsed text, to read and correct
  // (11-06, @maggie on WeChat: "为什么我点击这个edit.md显示不出来") a failed load is tried again by itself, a little later
  // each time, while the page keeps its loading line; it never tells them it failed (11-06, the user: "不要谈任何这种处理
  // 不了的东西")
  let docsTry = 0, docsTimer;
  async function loadDocs(again = false) {
    if (destroyed || !credential) return false;
    if (!again) { docsTry = 0; clearTimeout(docsTimer); }
    try {
      const r = await api('/docs', 'GET', undefined, data => Array.isArray(data?.docs));
      state.docTexts = Object.fromEntries(r.docs.map(x => [x.id, { text: x.text, cut: !!x.cut }])); state.docsError = ''; docsTry = 0; emit(); return true;
    } catch (error) {
      state.docsError = error?.code || 'network'; clearUnauthorized(error);
      if (!destroyed && credential && docsTry < 8) { docsTimer = setTimeout(() => void loadDocs(true), Math.min(2000 * 2 ** docsTry++, 15000)); docsTimer?.unref?.(); }
      return false;
    }
  }
  // edit.md saved: tags at once, document texts and removals at once (and on the live bot), name, handle, settings and
  // lanes wait for the confirm like the page's own controls
  async function saveMarkdown(parsed) {
    if (!editable() || !parsed) return { ok: false, changed: [] };
    const changed = [];
    if (parsed.name && parsed.name !== state.name) { state.name = parsed.name.slice(0, 80); state.settingsDirty = true; changed.push('name'); }
    if (parsed.handle && handleOpen() && parsed.handle !== state.handle) { setHandle(parsed.handle); changed.push('handle'); }
    for (const [key, value] of Object.entries(parsed.prefs || {})) {
      if (key === 'when' && Array.isArray(value) && value.length && JSON.stringify(value) !== JSON.stringify(state.prefs.when)) { state.prefs.when = value; state.settingsDirty = true; changed.push('when'); }
      else if (CHOICES[key]?.includes(value) && state.prefs[key] !== value) { state.prefs[key] = value; state.settingsDirty = true; changed.push(key); }
    }
    for (const [id, lane] of Object.entries(parsed.lanes || {})) if (['all', 'ask'].includes(lane) && Object.hasOwn(state.lanes, id) && state.lanes[id] !== lane) { state.lanes[id] = lane; state.settingsDirty = true; changed.push('lane'); }
    const shape = list => JSON.stringify(list.map(({ k, t, note }) => [KINDS.includes(k) ? k : 'intent', t, note || '']));
    let ok = true;
    if (Array.isArray(parsed.aims) && shape(parsed.aims) !== shape(state.aims)) {
      state.aims = parsed.aims.map(aim => ({ ...(state.aims.find(old => old.id === aim.id) || {}), ...aim }));
      state.dirty = true; changed.push('aims');
      ok = await saveAims();
    }
    const known = state.docTexts || {};
    for (const [id, text] of Object.entries(parsed.docs || {})) {
      if (!ok || !known[id] || known[id].cut || known[id].text === text) continue;
      ok = await perform('doc', () => api('/doc/' + encodeURIComponent(id), 'PUT', { text }, data => !!data?.ok), () => { known[id].text = text; });
      if (ok) changed.push('doc');
    }
    for (const id of parsed.removed || []) {
      if (!ok) break;
      ok = await perform('remove', () => api('/doc/' + encodeURIComponent(id), 'DELETE', undefined, data => !!data?.ok), () => {});
      if (ok) changed.push('removed');
    }
    if (changed.some(c => ['doc', 'removed'].includes(c))) { await load(); await loadDocs(); }
    emit();
    return { ok, changed };
  }
  async function confirm() {
    if (!editable()) return false;
    if (handleOpen() && !state.handle.trim()) { state.error = 'need_handle'; emit(); return false; }
    if (handleOpen() && state.handle) {
      const status = state.handleCheck.handle === state.handle ? state.handleCheck.status : await checkHandle();
      if (status === 'invalid') { state.error = 'bad_handle'; emit(); return false; }
      if (status === 'taken') { state.error = 'handle_taken'; emit(); return false; }
    }
    if (state.introEdited && !(await saveIntro())) return false;
    // still reading is fine: confirming is their consent, and the bot is built once the rest is read (11-03)
    if (state.source === 'local' && !state.data.build) { state.error = 'no_contact'; emit(); return false; }
    void acceptInvite();
    return perform('review', () => api('/review', 'POST', { name: state.name, current_role: state.currentRole.trim(), ...(handleOpen() && state.handle ? { handle: state.handle } : {}), aims: clone(state.aims), lanes: clone(state.lanes), ...state.prefs }, data => !!data?.ok), data => {
      state.done = data; state.dirty = false; state.settingsDirty = false; state.phase = 'success'; clearTimeout(poll);
    });
  }
  async function acceptInvite() {
    if (state.data?.network === false || acceptingInvite || inviteAccepted || !credential || !onNeurips(location.hostname) || state.data?.node !== 'neurips-2026') return;
    const key = `andbot-invite-accepted:${credential.id}`;
    try { if (storage?.getItem(key) === '1') return; } catch { /* Storage can be disabled. */ }
    acceptingInvite = true;
    try {
      const response = await fetchImpl('/api/invitee/accept', {
        method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json', 'x-andbot-request': '1', 'x-join-token': credential.token },
        body: JSON.stringify({ draft: credential.id }),
      });
      if (response.ok && (await response.json())?.invitee?.accepted) {
        inviteAccepted = true;
        storage?.setItem(key, '1');
      }
    } catch { /* The invitation may be unavailable for a regular Join draft. */ }
    finally { acceptingInvite = false; }
  }
  function destroy() { destroyed = true; clearTimeout(poll); clearTimeout(docsTimer); ++generation; ++introGeneration; for (const controller of controllers) controller.abort(); controllers.clear(); }
  // a new language: the server writes their introduction and tags in it, so the page loads them again (11-03)
  function setLanguage(lang) { if (destroyed) return; const was = state.lang; state.lang = lang === 'en' ? 'en' : 'zh'; emit(); if (was !== state.lang && credential && state.phase === 'ready' && !state.busy) load(); }
  return { clearNote, load, loadIntro, loadTaste, setLanguage, setAim, saveAims, changeAim, setSay, say, setName, setCurrentRole, setHandle, checkHandle, setIntroText, saveIntro, setPreference, toggleWhen,
    setLane, restoreLane, toggleLane, addLink, uploadFile, picture, removeDoc, decideCrawl, loadDocs, saveMarkdown, confirm, destroy, getState: () => clone(state) };
}

/* ---------- edit.md (11-01): everything the network holds about them, as one Markdown page to correct ---------- */
// One vocabulary per language for what can be edited; the parser takes either, whatever the page language.
const MD = {
  zh: { intent: '意向', interest: '兴趣', taste: '口味', all: '自动', ask: '经我同意', off: '不用', role: '身份', reach: '找人', notify: '通知', when: '汇总条件', mode: 'Bot 语气',
    v: { active: '主动', quiet: '安静', now: '马上', digest: '汇总', hour: '每小时', count: '满 5 条', breaks: '间隙', intro: '介绍我', like: '像我说', speaker: '讲者', organizer: '组织者', participant: '参会者' } },
  en: { intent: 'intent', interest: 'interest', taste: 'taste', all: 'auto', ask: 'on approval', off: 'off', role: 'Role', reach: 'Reaching out', notify: 'Notification', when: 'Digest when', mode: 'Bot tone',
    v: { active: 'active', quiet: 'quiet', now: 'immediate', digest: 'digest', hour: 'hourly', count: '5 waiting', breaks: 'breaks', intro: 'introduces me', like: 'speaks like me', speaker: 'speaker', organizer: 'organizer', participant: 'participant' } },
};
const WHY = { not_yours: ['看起来不是你的页面', 'does not look like yours'], unreachable: ['打不开（可能要登录）', 'could not open it (maybe behind a login)'], unreadable: ['读不出内容', 'nothing readable in it'] };
// the reader's own words for a document it missed (11-27), in the page's language: the server sends note (Chinese) and
// note_en; a document read before has only note, shown on a Chinese page, and on an English page only when it is not
// Chinese (the reason above says it in English)
export const readerNote = (x, lang) => {
  const zh = String(x?.note || ''), en = String(x?.note_en || '');
  return lang === 'zh' ? zh || en : en || (/\p{Script=Han}/u.test(zh) ? '' : zh);
};
const CONTACT = { email: ['邮箱', 'email'], phone: ['电话', 'phone'], wechat: ['微信', 'WeChat'] };
const one = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const fenceFor = text => { let f = '~~~~'; while (String(text).includes(f)) f += '~'; return f; };
export function reviewMarkdown(view, docTexts = {}) {
  const zh = view.lang !== 'en', w = zh ? MD.zh : MD.en, d = view.data || {}, ctx = d.context || null, dg = ctx?.digest, c = zh ? '：' : ': ';
  const docs = (Array.isArray(d.docs) ? d.docs : (d.tiles || []).filter(tile => tile.kind !== 'contact').map(tile => ({ ...tile, status: 'done' }))).filter(x => !chatSaid(x));
  const out = [`# ${view.handle ? '@' + view.handle : (zh ? '@（你的 handle）' : '@(your handle)')}${view.name ? (zh ? `（${one(view.name)}）` : ` (${one(view.name)})`) : ''}`, '',
    // what the page is (11-03, the user): their context's table of contents in the network, not "the page others read";
    // not every document is shown in full below, and they add what to stress and drop what to leave unsaid
    d.network === false ? (zh ? '<!-- 这是你的个人资料目录。可编辑介绍、资料和使用权限，然后保存。 -->' : '<!-- Your personal material. Edit your introduction, documents and access settings, then save. -->')
      : zh ? '<!-- 这是你在 network 里的上下文目录：有哪些东西大概都列在这里，下面的资料不一定每份都完整展开。\n想重点说的加上，不想说的删掉，改完点「保存」。标签、Touch Mode、[自动]/[经我同意]/[不用] 直接改；\n整份资料不要了，就连同它的 ### 那行一起删掉。Digest 和索引是 network 生成的，只读。 -->'
      : '<!-- This is the table of contents of your context in the network: roughly everything there is, listed; not every document below is shown in full.\nAdd what you want stressed, delete what you would rather leave unsaid, then Save. Edit tags, Touch Mode and [auto]/[accept]/[off] in place;\ndelete a whole document with its ### line to drop it. Digest and index are written by the network, read only. -->', ''];
  out.push(zh ? '## 介绍' : '## Introduction', '', ...(view.intro ? String(view.intro).split('\n').map(l => '> ' + l) : [zh ? '> （还没生成）' : '> (not written yet)']), '');
  out.push(zh ? `## 意向 · 兴趣 · 口味（${view.aims.length}）` : `## Intent · Interest · Taste (${view.aims.length})`, '');
  if (view.aims.length) for (const k of KINDS) for (const aim of view.aims.filter(a => (KINDS.includes(a.k) ? a.k : 'intent') === k)) out.push(`- [${w[k]}] ${one(aim.t)}${aim.note ? ' ※ ' + one(aim.note) : ''}${aim.q && aim.q !== aim.t ? ` <!-- ${aim.src === 'docs' ? (zh ? '资料原文：' : 'from your documents: ') : (zh ? '原话：' : 'your words: ')}${one(aim.q).replace(/--/g, '—')} -->` : ''}`);
  else out.push(zh ? `<!-- 还没有。加一行：- [${w.intent}] 这次想认识做硬件的人 -->` : `<!-- None yet. Add a line: - [${w.intent}] meet hardware builders -->`);
  out.push(zh ? '<!-- ※ 后面是条件，比如「有交集才说」：对方的意图和这条对上了才提 -->' : '<!-- after ※ is a condition, e.g. "only on overlap": said only when the other side\'s intent meets it -->');
  const p = view.prefs || {}, opts = keys => keys.map(key => w.v[key]).join(' | ');
  out.push('', '## Touch Mode', '',
    ...(d.network === false ? [] : [
      `- ${w.role}${c}${w.v[p.role] || w.v.participant} <!-- ${opts(ROLES)} -->`,
      `- ${w.reach}${c}${w.v[p.reach] || w.v.quiet} <!-- ${opts(['active', 'quiet'])} -->`]),
    `- ${w.notify}${c}${w.v[p.notify] || w.v.now} <!-- ${opts(['now', 'digest'])} -->`,
    `- ${w.when}${c}${(p.when || []).map(k => w.v[k]).join(zh ? '、' : ', ') || w.v.count} <!-- ${zh ? '可多选' : 'any of'}: ${opts(WHEN)} -->`,
    `- ${w.mode}${c}${w.v[p.mode] || w.v.intro} <!-- ${opts(['intro', 'like'])}${zh ? '：第三人称介绍你，或用第一人称像你在说' : ': introduces you in the third person, or speaks like you in the first'} -->`, '');
  const done = docs.filter(x => x.status === 'done'), reading = docs.filter(x => x.status === 'reading'), missed = docs.filter(x => x.status === 'missed');
  out.push(zh ? `## Context（${done.length} 份已解析${reading.length ? ` · ${reading.length} 份在读` : ''}${missed.length ? ` · ${missed.length} 份没读到` : ''}）` : `## Context (${done.length} parsed${reading.length ? ` · ${reading.length} reading` : ''}${missed.length ? ` · ${missed.length} missed` : ''})`, '');
  const lane = id => view.lanes[id] === 'all' ? w.all : view.lanes[id] === 'off' ? w.off : w.ask;
  if ((d.contacts || []).length) out.push(zh ? '### 联系方式' : '### Contact', '');
  for (const x of d.contacts || []) out.push(`- [${lane(x.id)}] ${(CONTACT[x.kind] || [x.kind, x.kind])[zh ? 0 : 1]} ${x.value}${x.from ? (zh ? `（来自 ${one(x.from)}）` : ` (from ${one(x.from)})`) : ''} <!-- #${x.id} -->`);
  out.push('');
  const where = x => x.url && !one(x.label).includes(x.url) ? ` — ${x.url}` : '';
  for (const x of done) {
    const t = docTexts[x.id];
    out.push(`### [${lane(x.id)}] ${one(x.label)}${where(x)} <!-- #${x.id} -->`, '');
    if (t?.cut) out.push(zh ? '<!-- 这份太长，只显示前面一部分；这里的改动不会保存。要改它，在聊天里重新发。 -->' : '<!-- Too long to show whole; edits here are not saved. Send it again in the chat to change it. -->');
    if (t) { const f = fenceFor(t.text); out.push(f, t.text, f, ''); } else out.push(zh ? '<!-- 原文还没取到 -->' : '<!-- text not loaded -->', '');
  }
  for (const x of reading) out.push(`### … ${one(x.label)}${where(x)} ${zh ? '（正在读）' : '(reading)'} <!-- #${x.id} -->`, '');
  for (const x of missed) {
    const said = readerNote(x, view.lang);
    out.push(`### ✗ ${one(x.label)}${where(x)} ${zh ? '（没读到：' : '(missed: '}${(WHY[x.why] || WHY.unreadable)[zh ? 0 : 1]}${zh ? '）' : ')'} <!-- #${x.id} -->`, ...said ? [`<!-- ${one(said).replace(/--/g, '—')} -->`] : [], '');
  }
  out.push(d.network === false ? '## Digest' : zh ? '## Digest（只读 · network 从上面生成，people-search 用它找到你）' : '## Digest (read only · written by the network from the above; people-search finds you by it)', '');
  if (dg) {
    if (dg.oneliner) out.push((zh ? '一句话' : 'In one line') + c + one(dg.oneliner), '');
    for (const [label, list] of [[zh ? '主题' : 'Themes', dg.themes], [zh ? '项目' : 'Projects', dg.projects], [zh ? '观点' : 'Views', dg.views]]) out.push(`- ${label}${c}${(list || []).length ? list.map(one).join(' · ') : (zh ? '（没解析出来）' : '(none found)')}`);
    out.push(`- ${zh ? '想认识' : 'Looking for'}${c}${one(dg.looking_for) || (zh ? '（没解析出来，可以加一个 [意向] 标签）' : '(none found; add an [intent] tag)')}`);
    if (dg.life) out.push(`- ${zh ? '工作之外' : 'Outside work'}${c}${one(dg.life)}`);
  } else out.push(zh ? '<!-- 上线后生成：一句话、主题、项目、观点、想认识谁。 -->' : '<!-- Written once you are live: one line, themes, projects, views, who you want to meet. -->');
  if (ctx?.index?.length) {
    out.push('', zh ? `## 索引（只读 · ${ctx.index.length} 份）` : `## Index (read only · ${ctx.index.length})`, '');
    for (const item of ctx.index) out.push(`- ${one(item.label) || item.url}${item.chunks ? ` · ${item.chunks} ${zh ? '段' : 'chunks'}` : ''}${item.chars ? ` · ${item.chars >= 1000 ? (item.chars / 1000).toFixed(1) + 'k' : item.chars} ${zh ? '字' : 'chars'}` : ''}`);
  }
  out.push('');
  return out.join('\n');
}
export function parseReviewMarkdown(text, view) {
  const norm = value => one(value).toLowerCase();
  const OLD = { 'bot 介绍': 'intro', 'bot intro': 'intro', '像我': 'like', 'like me': 'like', '会议间隙': 'breaks', 'breaks & meals': 'breaks', 'speaks as me': 'like', '观众': 'participant', guest: 'participant' };
  const word = (value, set) => { const v = norm(value); return set.find(key => norm(MD.zh.v[key]) === v || norm(MD.en.v[key]) === v) || (set.includes(OLD[v]) ? OLD[v] : undefined); };
  const keyOf = label => { const l = norm(label); return ['role', 'reach', 'notify', 'when', 'mode'].find(key => norm(MD.zh[key]) === l || norm(MD.en[key]) === l) || (/^(怎么出现|show up as|how you show up|语气|tone)$/.test(l) ? 'mode' : /^(push|push window)$/.test(l) ? 'notify' : ''); };
  const kindOf = tag => { const l = norm(tag); return /^(兴趣|interest)$/.test(l) ? 'interest' : /^(口味|taste)$/.test(l) ? 'taste' : /^(意向|目标|intent|goal)$/.test(l) ? 'intent' : ''; };
  const laneOf = tag => { const l = norm(tag); return /^(自动|auto|公开|public)$/.test(l) ? 'all' : /^(待同意|经我同意|on approval|approval|accept|问我|ask me|agent)/.test(l) ? 'ask' : /^(不用|off)$/.test(l) ? 'off' : ''; };
  const sets = { role: ROLES, reach: ['active', 'quiet'], notify: ['now', 'digest'], mode: ['intro', 'like'] };
  const result = { name: '', handle: '', aims: [], lanes: {}, prefs: {}, docs: {}, removed: [], problems: [] };
  let section = '', sawTags = false, sawDocs = false, fence = '', fenceId = '', buffer = [];
  const seen = new Set();
  for (const raw of String(text).split('\n')) {
    if (fence) {
      if (raw.trim() === fence) { if (fenceId) result.docs[fenceId] = buffer.join('\n'); fence = ''; fenceId = ''; buffer = []; }
      else buffer.push(raw);
      continue;
    }
    const id = (raw.match(/<!--\s*#([\w]+)\s*-->/) || [])[1], line = raw.replace(/<!--[\s\S]*?-->/g, '').trim();
    if (/^~{4,}$/.test(line)) { fence = line; continue; }
    if (!line) continue;
    if (/^#\s/.test(line)) {
      // the heading's stand-in for a handle not picked yet is no handle and no part of the name (11-05: saved back, it
      // read as the name "你的 handle）（Mingke Luo")
      const m = line.slice(2).trim().replace(/^@?[（(]\s*(你的 handle|your handle)\s*[)）]/i, '@').match(/^@?([a-z0-9-]*)\s*(?:[（(](.*)[)）])?$/i);
      if (m) { result.handle = /^[a-z]/i.test(m[1]) ? m[1].toLowerCase() : ''; result.name = one(m[2] || ''); }
      continue;
    }
    if (/^##\s/.test(line)) {
      section = /^##\s*(意向|intent|标签|tags)/i.test(line) ? 'tags' : /^##\s*(context|文档目录|documents)/i.test(line) ? 'docs' : /^##\s*(touch mode|设置|settings)/i.test(line) ? 'touch' : '';
      if (section === 'tags') sawTags = true; if (section === 'docs') sawDocs = true; continue;
    }
    const item = line.match(/^[-*]\s+(.*)$/);
    if (section === 'tags') {
      const tag = item && item[1].match(/^\[([^\]]+)\]\s*(.+)$/), kind = tag && kindOf(tag[1]);
      if (!kind) { result.problems.push(line); continue; }
      const [t, ...rest] = tag[2].split(/\s*※\s*|\s+[—–]\s+|\s+--\s+/);
      if (one(t)) result.aims.push({ k: kind, t: one(t).slice(0, 40), note: one(rest.join(' ')).slice(0, 30) });
    } else if (section === 'docs') {
      if (id) seen.add(id);
      const head = line.match(/^###\s+(.*)$/), body = head ? head[1] : item ? item[1] : '';
      const tag = body.match(/^\[([^\]]+)\]/), l = tag && laneOf(tag[1]);
      if (id && l) result.lanes[id] = l;
      if (head && id) fenceId = l ? id : '';
    } else if (section === 'touch' && item) {
      const pair = item[1].match(/^([^:：]+)[:：]\s*(.+)$/), key = pair && keyOf(pair[1]);
      if (key === 'when') { const v = pair[2].split(/\s*[、,，]\s*/).map(x => word(x, WHEN)).filter(Boolean); if (v.length) result.prefs.when = WHEN.filter(k => v.includes(k)); else result.problems.push(line); }
      else if (key) { const v = word(pair[2], sets[key]); if (v) result.prefs[key] = v; else result.problems.push(line); }
      else result.problems.push(line);
    }
  }
  // a document whose ### line is gone was deleted
  if (sawDocs) for (const x of view.data?.docs || []) if (!seen.has(x.id) && !chatSaid(x)) result.removed.push(x.id);
  // the tags keep their ids: the same text first, then the same place in the list, so an edited tag stays that tag
  if (!sawTags) result.aims = null;
  else {
    const old = view.aims || [], used = new Set();
    for (const aim of result.aims) { const same = old.find(o => !used.has(o.id) && o.t === aim.t); if (same) { aim.id = same.id; used.add(same.id); } }
    result.aims.forEach((aim, index) => { if (!aim.id && old[index] && !used.has(old[index].id)) { aim.id = old[index].id; used.add(aim.id); } });
  }
  // the role is shown, not set: it comes from the link they joined by
  delete result.prefs.role;
  return result;
}

const messages = {
  invalid_link: ['确认链接不完整。请从首页重新进入，或回到聊天里获取新链接。', 'This review link is incomplete. Open it from home or request a new link in the chat.'],
  forbidden: ['确认链接已失效，请从首页重新获取。', 'This review link has expired. Get a new link from home.'],
  session_required: ['当前身份已失效，请先绑定已有 bot。', 'Your session has expired. Bind your existing bot first.'],
  owner_required: ['请先完成录入或绑定已有 bot。', 'Complete onboarding or bind your existing bot first.'],
  owner_state_not_found: ['尚未找到可确认的资料，请先查看录入状态。', 'No reviewable profile was found. Check your onboarding status first.'],
  owner_state_unavailable: ['资料服务暂时不可用，请稍后重试。', 'The profile service is temporarily unavailable. Try again shortly.'],
  need_name: ['写一下别人怎么称呼你。', 'Add the name people call you.'],
  need_handle: ['先填一个 handle，它是你 bot 的地址。', 'Pick a handle first; it is your bot\'s address.'],
  still_reading: ['还有资料正在读取。请稍后同步最新状态再确认。', 'Some material is still being read. Refresh its status before confirming.'],
  nothing_read: ['还没有读取成功的资料，请先补充录入内容。', 'No material has been read yet. Add your information first.'],
  no_contact: ['这份草稿尚未完成身份确认，请返回录入页完成确认。', 'This draft still needs identity confirmation. Complete it on the onboarding page.'],
  handle_taken: ['这个 handle 已经有人用了，换一个。', 'This handle is taken. Pick another.'],
  // (11-30, B1) the chat account that opened this draft has a bot already: no second one is built from it
  contact_has_bot: handle => handle
    ? [`你已经有 @${handle} 了，这份草稿不会再建一个 bot。要看或改 @${handle}，在聊天里跟它说「我的个人页」。`, `You already have @${handle}; no second bot is built from this draft. To see or change @${handle}, ask for "my page" in your chat.`]
    : ['你已经有自己的 bot 了，这份草稿不会再建一个。要看或改它，在聊天里说「我的个人页」。', 'You already have a bot; no second one is built from this draft. To see or change it, ask for "my page" in your chat.'],
  identity_unavailable: ['暂时查不到你的账号归属，这次没有创建，稍后再点确认。', 'Your account could not be checked just now, so nothing was built. Confirm again shortly.'],
  bad_handle: ['handle 用 3 到 24 个小写字母、数字或 -，以字母开头。', 'A handle is 3 to 24 lowercase letters, digits or -, starting with a letter.'],
  building: ['后端正在创建 bot，请同步状态后查看。', 'The server is building your bot. Refresh to see its status.'],
  draft_busy: ['后端正在处理上一项操作，请稍后同步状态。', 'The server is processing the previous action. Refresh shortly.'],
  draft_frozen: ['资料正在确认或创建中，暂时无法修改。请查看录入状态。', 'This profile is being confirmed or built and cannot be changed yet. Check its onboarding status.'],
  revision_conflict: ['资料已在其他页面更新，请同步最新状态后再修改。', 'This profile changed in another tab. Refresh before editing.'],
  candidate_conflict: ['这条资料的状态已更新，请同步后查看。', 'This item has changed. Refresh to see its status.'],
  model_timeout: ['AI 处理超时，本次输入已保留。请同步状态后再试。', 'AI processing timed out. Your input is preserved. Refresh before trying again.'],
  model_unreachable: ['AI 服务暂时无法连接，本次输入已保留。', 'The AI service is unavailable. Your input is preserved.'],
  model_no_answer: ['AI 暂未返回可用结果，本次输入已保留，可以直接编辑条目。', 'AI returned no usable result. Your input is preserved; you can edit the items directly.'],
  upload_failed: ['上传没成功，再试一次。', 'The upload did not go through. Try again.'],
  bad_link: ['这不像一个链接，再看一下。', 'That does not look like a link.'],
  not_live: ['bot 还没上线，先确认创建。', 'Your bot is not live yet; confirm first.'],
  timeout: ['请求超时，请先同步状态核对结果，避免重复提交。当前输入已保留。', 'The request timed out. Refresh to check its result before submitting again. Your input is preserved.'],
  network: ['连接中断，请先同步状态核对结果。当前输入已保留。', 'The connection was interrupted. Refresh to check its result. Your input is preserved.'],
  invalid_response: ['暂时无法确认后端结果，请同步状态后重试。', 'The server result could not be verified. Refresh before retrying.'],
};
export function reviewError(code, zh = true, requestId = '', status = 0, handle = '') {
  status ||= Number(/^http_(\d{3})$/.exec(code || '')?.[1]) || 0;
  const fallback = status === 429 ? ['请求过于频繁，请稍后重试。', 'Too many requests. Please try again later.']
    : [401, 403].includes(status) ? ['当前凭据不可用，请从首页重新确认身份。', 'Your credentials are unavailable. Confirm your identity from the homepage.']
      : status >= 500 ? ['服务暂时不可用，请稍后同步状态后重试。当前输入已保留。', 'The service is unavailable. Your input is preserved; refresh its status before retrying.']
        : ['处理暂未完成，请同步状态后重试。', 'The action has not completed. Refresh before retrying.'];
  const known = Object.hasOwn(messages, code) ? messages[code] : fallback, pair = typeof known === 'function' ? known(handle) : known;
  return [pair[zh ? 0 : 1], errorReference({ requestId }, zh)].filter(Boolean).join(' ');
}
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

/* ---------- marks: line icons in currentColor, each site's own mark, the octopus and the wordmark ---------- */
const PATHS = {
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18"/>',
  auto: '<circle cx="12" cy="12" r="8.5"/><path d="M10 8.5v7l5.5-3.5z" fill="currentColor" stroke="none"/>',
  accept: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.4 4.6-4.8"/>',
  undo: '<path d="M9 7 5 11l4 4"/><path d="M5 11h9a4.5 4.5 0 0 1 0 9h-2"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
  cup: '<path d="M5 9.5h11v4.5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 11h1.5a2.5 2.5 0 0 1 0 5H16M8.5 3.5c-.8 1 .8 2 0 3M12 3.5c-.8 1 .8 2 0 3"/>',
  close: '<path d="M7 7l10 10M17 7 7 17"/>',
  refresh: '<path d="M19.5 12.5a7.5 7.5 0 1 1-2.2-5.8M19.5 4.5v4.5H15"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  out: '<path d="M7 17 17 7M9 7h8v8"/>',
  moon: '<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.3 6.3 0 0 0 10 10z"/>',
  bolt: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
  inbox: '<path d="M3.5 13.5h4.5l1.5 2.5h5l1.5-2.5h4.5M6 5h12l2.5 8.5V19h-17v-5.5z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  stack: '<path d="M4 8.5 12 4.5l8 4-8 4zM4 12.5l8 4 8-4M4 16.5l8 4 8-4"/>',
  coffee: '<path d="M5 9.5h11v4.5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 11h1.5a2.5 2.5 0 0 1 0 5H16"/>',
  bot: '<rect x="4.5" y="8" width="15" height="11" rx="3"/><path d="M12 4.5V8"/><circle cx="9.5" cy="13.5" r=".9" fill="currentColor"/><circle cx="14.5" cy="13.5" r=".9" fill="currentColor"/>',
  person: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  file: '<path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z"/><path d="M14 3.5V8h4.5"/>',
  text: '<path d="M5 6.5h14M5 12h14M5 17.5h9"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m20.5 16-5-5-9.5 8.5"/>',
  chat: '<path d="M4.5 5.5h15v10.5H10l-5.5 4z"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 17.5h2"/>',
  upload: '<path d="M12 16V5M7.5 9.5 12 5l4.5 4.5M5 15v3.5h14V15"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 7.5v6M12 16.8v.2"/><circle cx="12" cy="12" r="9"/>',
  back: '<path d="M14.5 6 8.5 12l6 6"/>',
  home: '<path d="M4 11 12 4.5l8 6.5M6.5 9.5V19.5h11V9.5"/>',
};
const icon = (name, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name] || ''}</svg>`;
const KIND_ICON = { intent: 'target', interest: 'heart', taste: 'cup' };
// the octopus (the a network mark, 11-03): a round head, two eyes, four arms, in currentColor lines; for a person
// without a picture of their own, and as lab.and.bot's mark
const OCTO_HEAD = 'M8 15c-1-1.1-2-2.4-2-4a6 6 0 0 1 12 0c0 1.6-1 2.9-2 4';
const OCTO_ARMS = 'M8 15c-1 2-3 3-4 3M10 16c0 2-1 4-2 5M14 16c0 2 1 4 2 5M16 15c1 2 3 3 4 3';
const octoLines = cls => `<svg class="${cls}" viewBox="3 3 18 19" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="${OCTO_HEAD}"/><path d="${OCTO_ARMS}"/></g><circle cx="10" cy="10" r=".75" fill="currentColor"/><circle cx="14" cy="10" r=".75" fill="currentColor"/></svg>`;
// "a network@aie.sh" in the official logo's monoline letters (aie-shanghai/a-network-logo): x-height 50, ascender 70,
// bowls as 20x25 ellipses, 11 between letters; @ i s h . drawn here in the same construction
const GLYPHS = {
  a: [40, ['M40 -25 A20 25 0 1 0 0 -25 A20 25 0 1 0 40 -25', 'M40 -50 L40 0']], n: [40, ['M0 0 L0 -50', 'M0 -25 A20 25 0 0 1 40 -25 L40 0']],
  e: [40, ['M1 -25 L39 -25 A20 25 0 1 0 36 -8']], t: [22, ['M8 -70 L8 -12 A12 12 0 0 0 20 0 L22 0', 'M0 -50 L20 -50']], w: [56, ['M0 -50 L13 0 L28 -44 L43 0 L56 -50']],
  o: [40, ['M0 -25 A20 25 0 1 0 40 -25 A20 25 0 1 0 0 -25']], r: [23, ['M0 0 L0 -50', 'M0 -24 C0 -40 9 -50 23 -50']], k: [32, ['M0 -70 L0 0', 'M31 -50 L0 -17', 'M10 -27 L32 0']],
  h: [40, ['M0 -70 L0 0', 'M0 -25 A20 25 0 0 1 40 -25 L40 0']], i: [0, ['M0 -50 L0 0', 'M0 -67 L0 -67']], '.': [0, ['M0 0 L0 0']],
  s: [32, ['M31 -43 C28 -48 23 -50 16 -50 C8 -50 2 -46 2 -38 C2 -22 32 -29 32 -12 C32 -4 26 0 16 0 C9 0 3 -2 0 -7']],
  '@': [62, ['M45 -25 A14 17 0 1 0 17 -25 A14 17 0 1 0 45 -25', 'M45 -42 L45 -17 C45 -10 49 -6 54 -6 C59 -6 62 -12 62 -25 A31 33 0 1 0 47 4']],
};
export function wordmark(text = 'a network@aie.sh', width = 7) {
  let x = 0; const parts = [];
  for (const ch of text) {
    if (ch === ' ') { x += 33; continue; }
    const [w, paths] = GLYPHS[ch] || [0, []]; parts.push(`<g transform="translate(${x} 0)">${paths.map(d => `<path d="${d}"/>`).join('')}</g>`); x += w + 11;
  }
  return `<svg class="wordmark" viewBox="${-width} ${-70 - width} ${x - 11 + width * 2} ${80 + width * 2}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${esc(text)}">${parts.join('')}</svg>`;
}
// each site's own mark: simple-icons' SVGs, and the site's own favicon where simple-icons has none (icons/README.md)
const SITES = [[/(^|\.)github\.com$/, 'github'], [/(^|\.)(x|twitter)\.com$/, 'x'], [/(^|\.)linkedin\.com$/, 'linkedin'], [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'], [/(^|\.)bilibili\.com$/, 'bilibili'], [/(^|\.)zhihu\.com$/, 'zhihu'], [/(^|\.)(xiaohongshu\.com|xhslink\.com|rednote\.com)$/, 'xiaohongshu'],
  [/(^|\.)weibo\.(com|cn)$/, 'weibo'], [/(^|\.)douban\.com$/, 'douban'], [/(^|\.)douyin\.com$/, 'douyin'], [/(^|\.)tiktok\.com$/, 'tiktok'], [/(^|\.)juejin\.cn$/, 'juejin'],
  [/(^|\.)okjike\.com$/, 'jike'], [/^scholar\.google\./, 'scholar'], [/(^|\.)sspai\.com$/, 'sspai'], [/(^|\.)xueqiu\.com$/, 'xueqiu'], [/(^|\.)xiaoyuzhoufm\.com$/, 'xiaoyuzhou'],
  [/(^|\.)(feishu\.cn|feishu\.net|larksuite\.com)$/, 'feishu'], [/(^|\.)bonjour\.bio$/, 'bonjour'], [/^(weixin\.sogou\.com|mp\.weixin\.qq\.com)$/, 'weixin']];
const MARK_FILE = { weibo: 'sinaweibo.svg', tiktok: 'douyin.svg', linkedin: 'linkedin.png', jike: 'jike.png', scholar: 'scholar.png', sspai: 'sspai.png', xueqiu: 'xueqiu.png', xiaoyuzhou: 'xiaoyuzhou.png', feishu: 'feishu.png', bonjour: 'bonjour.png', weixin: 'weixin.png', rednote: 'xiaohongshu.svg' };
const siteMark = site => `<img class="site" src="/join/icons/${MARK_FILE[site] || site + '.svg'}" alt="">`;
const hostOf = url => { try { return url ? new URL(/^https?:/i.test(url) ? url : 'https://' + url).hostname.toLowerCase() : ''; } catch { return ''; } };
const siteOf = doc => (SITES.find(([pattern]) => pattern.test(hostOf(doc.url))) || [])[1] || (SITES.find(([, name]) => name === doc.site) || [])[1] || '';
function docMark(doc) {
  if (doc.kind === 'contact') return icon('chat');
  const site = siteOf(doc);
  if (site) return siteMark(site);
  // and.bot's own pages (i.and.bot, a bot's <handle>.and.bot) carry the octopus
  if (/(^|\.)and\.bot$/.test(hostOf(doc.url))) return octoLines('octo');
  return icon(doc.image ? 'image' : doc.kind === 'file' ? 'file' : doc.kind === 'text' ? 'text' : /image|shot/.test(doc.kind || '') ? 'image' : 'link');
}
// the profile addresses the reader handles (andbot-join/sites.js, and GitHub), up to the ID exactly as its rule takes
// it: a person types only the ID (or pastes the whole link) after the address. On a Chinese page the sites in China
// come first, on an English one last; the rest are under "more"
const SHARE = ['贴分享链接', 'paste the share link'], NUM = ['数字 ID', 'numeric ID'];
export const PROFILES = [
  { k: 'xiaohongshu', n: ['小红书', 'Xiaohongshu'], pre: 'xiaohongshu.com/user/profile/', ph: SHARE, cn: 1, main: 1 },
  { k: 'jike', n: ['即刻', 'Jike'], pre: 'web.okjike.com/u/', cn: 1, main: 1 },
  // (11-04, the user: Bonjour, 小红书海外版 and 公众号 were missing) Bonjour's card, RedNote (the same accounts as
  // Xiaohongshu, so the reader takes it as one) and a 公众号 by its name (found through Sogou's WeChat search)
  { k: 'bonjour', n: ['Bonjour', 'Bonjour'], pre: 'bonjour.bio/', cn: 1, main: 1 },
  { k: 'weixin', n: ['公众号', 'WeChat Official Account'], pre: '', q: 'weixin.sogou.com/weixin?type=2&query=', ph: ['公众号名称', 'WeChat Official Account name'], cn: 1, main: 1 },
  { k: 'zhihu', n: ['知乎', 'Zhihu'], pre: 'zhihu.com/people/', cn: 1, main: 1 },
  { k: 'weibo', n: ['微博', 'Weibo'], pre: 'weibo.com/u/', ph: NUM, cn: 1, main: 1 },
  { k: 'bilibili', n: ['B站', 'Bilibili'], pre: 'space.bilibili.com/', ph: ['UID', 'UID'], cn: 1, main: 1 },
  { k: 'linkedin', n: ['LinkedIn', 'LinkedIn'], pre: 'linkedin.com/in/', main: 1 },
  { k: 'rednote', n: ['小红书海外版 RedNote', 'RedNote'], pre: 'rednote.com/user/profile/', ph: SHARE, main: 1 },
  { k: 'x', n: ['X', 'X'], pre: 'x.com/', main: 1 },
  { k: 'github', n: ['GitHub', 'GitHub'], pre: 'github.com/', main: 1 },
  { k: 'scholar', n: ['Google Scholar', 'Google Scholar'], pre: 'scholar.google.com/citations?user=', ph: ['12 位', '12 characters'], main: 1 },
  { k: 'douyin', n: ['抖音', 'Douyin'], pre: 'douyin.com/user/', ph: SHARE, cn: 1 },
  { k: 'douban', n: ['豆瓣', 'Douban'], pre: 'douban.com/people/', cn: 1 },
  { k: 'juejin', n: ['掘金', 'Juejin'], pre: 'juejin.cn/user/', ph: NUM, cn: 1 },
  { k: 'sspai', n: ['少数派', 'sspai'], pre: 'sspai.com/u/', cn: 1 },
  { k: 'xueqiu', n: ['雪球', 'Xueqiu'], pre: 'xueqiu.com/u/', ph: NUM, cn: 1 },
  { k: 'xiaoyuzhou', n: ['小宇宙', 'Xiaoyuzhou'], pre: 'xiaoyuzhoufm.com/podcast/', ph: ['节目 ID', 'show ID'], cn: 1 },
  { k: 'feishu', n: ['飞书文档', 'Feishu Docs'], pre: '', ph: ['公开文档，整条链接', 'public doc, the whole link'], cn: 1 },
  { k: 'instagram', n: ['Instagram', 'Instagram'], pre: 'instagram.com/' },
  { k: 'tiktok', n: ['TikTok', 'TikTok'], pre: 'tiktok.com/@' },
];
// (11-04, the user: "如果系统语言是英文，应该把英文的、链接去的那些站点排在更前面，什么极客啊什么的就应该往后面排了"):
// in English every site outside China comes before any in China; in Chinese the main ones of each first
// at NeurIPS (11-30, iPhone test O7: Scholar, GitHub and X sat under a screen of Chinese sites) the academic and
// international ones come first, in either language; AIE Shanghai's order is as above
const ACADEMIC_FIRST = ['scholar', 'github', 'x', 'linkedin'];
export const profileOrder = (lang, academic = false) => { if (academic) { const rest = profileOrder(lang); return [...ACADEMIC_FIRST.map(k => rest.find(p => p.k === k)), ...rest.filter(p => !ACADEMIC_FIRST.includes(p.k))]; } const pick = (cn, main) => PROFILES.filter(p => !!p.cn === cn && (main == null || !!p.main === main)); return lang === 'en' ? [...pick(false, true), ...pick(false, false), ...pick(true, true), ...pick(true, false)] : [...pick(true, true), ...pick(false, true), ...pick(true, false), ...pick(false, false)]; };
// what was typed after a site's address -> the link to add: the ID alone, or a whole link pasted in (its ID kept)
export function profileLink(profile, typed) {
  let v = String(typed || '').trim();
  if (!v) return '';
  // a 公众号 is its name, searched; a link pasted in is added as it is
  if (profile.q) return /^https?:\/\//i.test(v) ? v : 'https://' + profile.q + encodeURIComponent(v.replace(/\s+/g, ' '));
  if (!profile.pre) return /^https?:\/\//i.test(v) ? v : 'https://' + v;
  const rest = v.replace(/^https?:\/\//i, '').replace(/^(www\.|web\.|m\.)/i, ''), pre = profile.pre.replace(/^(www\.|web\.)/, '');
  // a whole link is added as it is (a Xiaohongshu share link keeps the token the site asks for); the reader makes it canonical
  if (rest.toLowerCase().startsWith(pre.toLowerCase()) || /^https?:\/\//i.test(v)) return /^https?:\/\//i.test(v) ? v : 'https://' + v;
  v = v.replace(/^@/, '').replace(/\s+/g, '');
  return v ? 'https://' + profile.pre + encodeURIComponent(v) : '';
}
// the page's language (11-01): what they picked here or on the aie.and.bot chat (the same key), else their system's
export function pageLanguage(win = globalThis.window, storage) {
  try { const saved = storage?.getItem('aie-lang'); if (saved === 'zh' || saved === 'en') return saved; } catch { /* no storage */ }
  const langs = [...(win?.navigator?.languages || []), win?.navigator?.language || ''].filter(Boolean);
  // English when the system says nothing (11-27, the user: English first)
  return langs.length && /^zh\b/i.test(langs[0]) ? 'zh' : 'en';
}
// four steps (11-03, the user): handle, knock, context, mode. Each step's button confirms that step; the last one
// confirms and builds (saying so in the chat does the same). One screen at a time, the buttons in a dock at the bottom
export const STEPS = ['handle', 'knock', 'context', 'mode'];
const GOT = '<span class="pill ok">Get</span>';
export function mountReview({ document: doc = globalThis.document, window: win = globalThis.window } = {}) {
  const host = doc.documentElement?.dataset?.personalBrand || win.location.hostname;
  const app = doc.getElementById('app'), links = reviewLinks(win.location.search, host), brand = pageBrand(host), aie = brand.key === 'aie';
  // lab.and.bot is and.bot's own (NeurIPS): its name and the octopus, not the AIE mark; neu.rip its own name and icon
  // (the worker sends the same title and icon in the HTML, for link previews)
  if (!aie) {
    try { doc.title = brand.title; const fav = doc.querySelector?.('link[rel="icon"]'); if (fav) fav.href = brand.icon; } catch { /* a document without them */ }
  }
  let moved = false, noteTimer;
  // edit.md is a page of its own (the same width), not a pop-up
  let view, controller, page = 'main', step = 0, mdText = '', mdBase = '', mdNote = '', fixedNote = false, linkOpen = false, langOpen = false, quoteAt = -1, typing = false, entered = '', siteOrder = null, siteLang = '';
  const pendingSites = {};
  // the previews' object URLs once fetched ('' when there is none), so a redraw shows them at once
  const pictureUrls = new Map();
  let storage;
  try { storage = win.localStorage; } catch { storage = null; }
  // the terms of use (11-04, the user): a box to tick before the first confirm, kept in this browser once ticked
  let agreed = false;
  // ticked from the start (11-05, the user: "默认选中用户的那个使用协议"); unticking it is kept in this browser
  agreed = true;
  try { agreed = storage?.getItem('aie-terms') !== '0'; } catch { /* not kept */ }
  const t = (zh, en) => view?.lang === 'en' ? en : zh;
  const tw = pair => pair[view?.lang === 'en' ? 1 : 0];
  const attr = value => esc(value);
  function actionLinks() { return `<div class="row"><a class="btn primary" href="${attr(links.join)}">${icon('plus')}${t('录入／查看资料', 'Add or view information')}</a><a class="btn" href="${attr(links.bind)}">${icon('link')}${t('绑定已有 bot', 'Bind an existing bot')}</a><a class="btn" href="${attr(links.home)}">${icon('home')}${t('返回首页', 'Back to home')}</a></div>`; }
  // a setting as cards: an icon, a word, the sentence under it
  function option(key, values, disabled) {
    return `<div class="opts" role="group">${values.map(([value, mark, title, description]) => `<button type="button" class="opt" data-set="${attr(key + ':' + value)}" aria-pressed="${view.prefs[key] === value}"${disabled}><span class="opt-ic">${icon(mark)}</span><b>${esc(title)}</b><small>${esc(description)}</small></button>`).join('')}</div>`;
  }
  // the top: the mark and the wordmark; edit.md; the language as a globe and a short menu, as on the aie.and.bot chat
  // (11-03, the user: "这个语言选择也换成那个国际化球 icon 吧")
  function header() {
    const pick = (lang, word, label) => `<button type="button" role="menuitemradio" data-lang="${lang}" aria-label="${label}" aria-checked="${(view.lang === 'en') === (lang === 'en')}">${word}</button>`;
    const lang = `<div class="langwrap"><button type="button" class="lang" data-langmenu aria-haspopup="true" aria-expanded="${langOpen}" aria-label="${t('语言', 'Language')}" title="${t('语言', 'Language')}">${icon('globe')}</button><div class="langmenu" role="menu"${langOpen ? '' : ' hidden'}>${pick('en', 'EN', 'English')}${pick('zh', '简', '简体中文')}</div></div>`;
    return `<header class="top"><a class="brand" href="${attr(links.home)}" title="${t('返回聊天', 'Back to chat')}">${aie ? `<img class="logo" src="/join/icons/a-network-black.svg" alt=""><span class="wordtext net">a network@aie.sh</span>` : brand.key === 'neurips' ? `<img class="logo" src="${attr(brand.icon)}" alt=""><span class="wordtext">${esc(brand.word)}</span>` : `<span class="logo tile" aria-hidden="true">${octoLines('octo')}</span><span class="wordtext">and.bot</span>`}</a><nav>${view.phase === 'ready' && page === 'main' ? `<button class="btn small mdbtn" type="button" data-md title="${view.data?.network === false ? t('编辑个人资料', 'Edit your material') : t('network 读到的全部内容，直接改', 'Everything the network reads about you, to edit')}">edit.md</button>` : ''}${lang}</nav></header>`;
  }
  // a passing note: what a sentence, an upload or a refresh came to (11-30, the user: each of them "没有任何反应")
  function note(message) {
    const n = view.messageN, name = view.messageName || t('文件', 'the file');
    return ({
      local_preserved: t('已同步后端状态，本页未保存的修改仍保留，请核对后保存。', 'Server status refreshed. Unsaved changes on this page are preserved; review and save them.'),
      say_added: t(`加上了 ${n} 条`, `Added ${n}`),
      say_edited: t('按你说的改好了', 'Changed as you said'),
      say_set: t('记下了，这个设置在「模式」里', 'Noted; that setting is on Mode'),
      say_none: t('这句没拆出新的触点，换个说法试试，或者直接改上面的标签', 'Nothing new came of that; say it another way, or edit the tags above'),
      tag_added: t(`从 ${name} 里加了 ${n} 条`, `Added ${n} from ${name}`),
      tag_none: t(`${name} 读完了，放在「上下文」里，没找到新的触点`, `${name} is read and kept in Context; no new tags in it`),
      tag_missed: t(`${name} 没读到，原因在「上下文」里`, `${name} could not be read; Context says why`),
      still_building: t('刚同步过：bot 还在创建，好了这条提示会自动消失', 'Refreshed: your bot is still being built; this notice goes once it is done'),
      built: t('bot 创建好了', 'Your bot is built'),
    })[message] || '';
  }
  function panel(mark, tone, title, body, extra = '') {
    return `<section class="panel ${tone}"><span class="badge-ic">${icon(mark)}</span><h1>${title}</h1><p class="lede" role="${tone === 'bad' ? 'alert' : 'status'}">${body}</p>${extra}</section>`;
  }
  function mdPage(disabled) {
    if (!view.docTexts) return `<section class="card loading" role="status">${t('正在取每份资料的原文…', 'Loading the text of each document…')}<div class="row"><button class="btn small" type="button" data-back>${icon('back')}${t('返回', 'Back')}</button></div></section>`;
    if (!mdText || (!mdNote && mdText === mdBase)) { mdBase = reviewMarkdown(view, view.docTexts); mdText = mdBase; }
    const changed = mdText !== mdBase;
    return `<section class="md"><div class="md-bar"><button class="btn small" type="button" data-back>${icon('back')}${t('返回', 'Back')}</button><span class="md-name">edit.md</span><span class="md-state">${mdNote ? esc(mdNote) : changed ? t('有改动，未保存', 'Unsaved changes') : view.data?.network === false ? t('你的个人资料目录', 'Your personal material') : t('你在 network 里的上下文目录', 'Your context in the network, as a table of contents')}</span><button class="btn small" type="button" data-md-reset${changed ? '' : ' disabled'}>${icon('refresh')}${t('还原', 'Reset')}</button><button class="btn small primary" type="button" data-md-save${disabled || !changed ? ' disabled' : ''}>${icon('check')}${t('保存', 'Save')}</button></div><label class="sr" for="review-md">edit.md</label><textarea id="review-md" spellcheck="false"${disabled}>${esc(mdText)}</textarea></section>`;
  }
  const stepNames = () => [t('称号', 'Handle'), t('触点', 'Knock'), t('上下文', 'Context'), t('模式', 'Mode')];
  function steps() {
    return `<nav class="steps" aria-label="${t('步骤', 'Steps')}">${stepNames().map((name, i) => `<button type="button" data-step="${i}"${i === step ? ' aria-current="step"' : ''}${i < step ? ' class="done"' : ''}><i></i><span>${esc(name)}</span></button>`).join('')}</nav>`;
  }
  // step 1: the handle (their address, theirs to pick until it is built), the name they are called by (optional), the role
  function handleStep(d, disabled, built) {
    const hc = view.handleCheck.handle === view.handle ? view.handleCheck.status : '';
    const handleNote = hc === 'checking' ? `<span class="hc">${t('在查…', 'Checking…')}</span>` : hc === 'free' ? `<span class="hc ok">${icon('check')}${t('可以用', 'Available')}</span>` : hc === 'taken' ? `<span class="hc bad">${t('已经有人用了，换一个', 'Taken; pick another')}</span>` : hc === 'invalid' ? `<span class="hc bad">${t('3–24 位小写字母、数字或 -，字母开头', '3–24 lowercase letters, digits or -, starting with a letter')}</span>` : '';
    const face = d.avatar ? `<img class="avatar" src="${attr(d.avatar)}" alt="">` : `<span class="avatar mono">${octoLines('octo')}</span>`;
    const suffix = d.network === false ? '' : '.' + esc(links.domain);
    const domain = `<span class="node">${view.handle ? `<b>${esc(view.handle)}</b>` : `<i>${t('称号', 'handle')}</i>`}${suffix}</span>`;
    const handle = built
      ? `<div class="field"><span class="field-label">${t('称号', 'Handle')}</span><button type="button" class="handle-fixed" data-handle-fixed>@${esc(view.handle)}</button>${fixedNote ? `<span class="hc">${esc(t('称号就是你的 bot 地址，上线后不能改。', "Your handle is your bot's address and is fixed once live."))}</span>` : ''}</div>`
      : `<div class="field"><label class="field-label" for="review-handle">${t('称号', 'Handle')} <span class="req">${t('必填', 'required')}</span></label><div class="handle-box"><span class="at" aria-hidden="true">@</span><input id="review-handle" class="handle-input" maxlength="24" value="${attr(view.handle)}" placeholder="${t('比如 alice', 'e.g. alice')}" required aria-required="true" autocapitalize="off" autocomplete="off" spellcheck="false" enterkeyhint="done"${disabled}><span class="sfx" aria-hidden="true">${suffix}</span></div>${handleNote}</div>`;
    const name = `<div class="field"><label class="field-label" for="review-name">${t('名字', 'Preferred Name')} <span class="opt-tag">${t('可以不填', 'optional')}</span></label><input id="review-name" class="name-input" maxlength="80" value="${attr(view.name)}" placeholder="${t('别人怎么称呼你，不填就用称号', 'What people call you; your handle if empty')}"${disabled}></div>`;
    const current = `<div class="field"><label class="field-label" for="review-current">${t('现职', 'Current role')} <span class="opt-tag">${t('可以不填', 'optional')}</span></label><input id="review-current" class="name-input" maxlength="80" value="${attr(view.currentRole)}" placeholder="${t('职务、机构或岗位类型，可不填', 'Title, organisation or kind of role (optional)')}"${disabled}></div>`;
    const role = `<div class="role"><span>${t('身份', 'Role')}</span><a class="role-link" href="${attr(links.home)}" title="${t('身份由你进入的入口决定；讲者、组织者请用收到的专属链接进入', 'Your role comes from the link you joined by; speakers and organizers use the link they were sent')}">${esc({ speaker: t('讲者', 'Speaker'), organizer: t('组织者', 'Organizer') }[view.prefs.role] || t('参会者', 'Participant'))}</a></div>`;
    return `<h1 class="step-title">${built ? t('你的称号', 'Your handle') : t('先定个称号', 'Pick your handle')}</h1><section class="card who"><div class="who-top">${face}${domain}</div>${handle}${name}${current}${d.network === false ? '' : role}</section>`;
  }
  // step 2, Knock: intent (target), interest (heart), taste (cup) in one flow of small chips; the mark changes the
  // kind, the words are the input, × drops it; the words they came from show under the chips while one is in focus
  function knockStep(disabled) {
    const kindName = k => ({ intent: t('意向', 'Intent'), interest: t('兴趣', 'Interest'), taste: t('口味', 'Taste') })[k];
    const fresh = new Set(view.fresh || []);
    const chips = view.aims.map((aim, index) => { const k = KINDS.includes(aim.k) ? aim.k : 'intent'; return `<span class="chip ${k}${index === quoteAt ? ' on' : ''}${fresh.has(aim.id) ? ' new' : ''}"><button type="button" class="kind" data-kind="${index}" title="${t('换类型：意向 → 兴趣 → 口味', 'Change kind: intent → interest → taste')}" aria-label="${kindName(k)}"${disabled}>${icon(KIND_ICON[k])}</button><label class="sr" for="aim-${index}">${kindName(k)}</label><input id="aim-${index}" data-aim="${index}" maxlength="40" size="${Math.max(3, Math.min(22, [...String(aim.t)].reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 2 : 1), 0)))}" value="${attr(aim.t)}"${disabled}>${aim.note ? `<sup class="fn">※ ${esc(aim.note)}</sup>` : ''}<button class="remove" type="button" data-remove="${index}" aria-label="${t('删除这一条', 'Remove this item')}"${disabled}>${icon('close')}</button></span>`; }).join('');
    const at = view.aims[quoteAt], quote = at?.q && at.q !== at.t ? `<p class="quote">${esc((at.src === 'docs' ? t('资料原文：', 'From your documents: ') : t('原话：', 'Your words: ')) + at.q)}</p>` : '';
    const legend = `<div class="legend">${KINDS.map(k => `<span class="${k}">${icon(KIND_ICON[k])}${kindName(k)}</span>`).join('')}</div>`;
    // what is under way shows among the chips: the words being split, a file going up, a file being read (11-30)
    const ghost = text => `<span class="chip ghost"><span class="spin" aria-hidden="true"></span>${esc(text)}</span>`;
    const pending = (view.busy === 'say' ? ghost(t('拆分中…', 'Splitting…')) : '') + (view.busy === 'upload' && STEPS[step] === 'knock' ? ghost(t('正在上传…', 'Uploading…')) : '')
      + (view.tagReads || []).map(name => ghost(t(`正在读 ${name}…`, `Reading ${name}…`))).join('');
    return `<h1 class="step-title">${t('触点', 'Knock')}</h1><section class="card drop-zone" data-zone="tags">${legend}<div class="chips">${chips || (pending ? '' : `<span class="empty">${t('还没有', 'Nothing yet')}</span>`)}${pending}</div>${quote}<div class="say"><label class="sr" for="review-say">${t('再说一句', 'Say one more thing')}</label><input id="review-say" maxlength="1500" value="${attr(view.say)}" placeholder="${t('再说一句，比如：想找做评测的人', 'Say one more thing, e.g. looking for people who do evals')}" enterkeyhint="send"${disabled}><label class="icon-btn upload${disabled ? ' off' : ''}" title="${t('传一张图或一个文件，从里面读', 'Upload a picture or a file to read from')}">${view.busy === 'upload' ? '<span class="spin" aria-hidden="true"></span>' : icon('image')}<span class="sr">${t('上传', 'Upload')}</span><input type="file" id="review-tag-file" hidden${disabled}></label><button class="icon-btn solid" type="button" data-say title="${t('加上', 'Add')}" aria-label="${t('加上', 'Add')}"${disabled}>${view.busy === 'say' ? '<span class="spin" aria-hidden="true"></span>' : icon('plus')}</button></div></section>`;
  }
  function crawlSection(candidates, disabled) {
    if (!candidates?.length) return '';
    const rows = candidates.map(candidate => {
      const profile = PROFILES.find(p => p.k === candidate.platform);
      const platform = profile ? tw(profile.n) : candidate.platform === 'homepage' ? t('个人网站', 'Personal website') : candidate.platform;
      const title = candidate.preview || (candidate.kind === 'avatar' ? t('头像', 'Profile picture') : candidate.kind === 'photo' ? t('照片', 'Photo') : t('资料', 'Material'));
      const source = /^https?:\/\//i.test(candidate.url) ? `<a class="back" href="${attr(candidate.url)}" target="_blank" rel="noopener noreferrer">${t('查看来源', 'View source')}</a>` : '';
      const action = (decision, label) => `<button type="button" class="btn small" data-candidate="${attr(candidate.id)}" data-decision="${decision}"${disabled}>${label}</button>`;
      return `<div class="doc"><span class="dic" aria-hidden="true">${siteMark(candidate.platform)}</span><span class="dl"><b>${esc(platform)}</b><small>${esc(title)}</small>${source}</span>${action('add', t('加入', 'Add'))}${action('reject', t('不要', 'Skip'))}</div>`;
    }).join('');
    return `<section class="card docs crawl-candidates"><h2>${t('新找到的资料', 'Newly found material')}</h2>${rows}</section>`;
  }
  // step 3, Context: what is read on top (a site's own mark, its state, × to set it aside); then each site the reader
  // handles as its mark and address, the ID typed right after it; a whole link or a local file at the bottom
  function contextStep(d, disabled) {
    // what they said in the chat and their chat contact are not documents (11-03): never listed here
    const docs = (Array.isArray(d.docs) ? d.docs : d.tiles.filter(tile => tile.kind !== 'contact').map(tile => ({ ...tile, status: 'done' }))).filter(x => !chatSaid(x));
    const drop = id => view.lanes[id] === 'off' ? `<button type="button" class="drop back" data-restore="${attr(id)}" title="${t('加回来', 'Bring it back')}" aria-label="${t('加回来', 'Bring it back')}"${disabled}>${icon('undo')}</button>` : `<button type="button" class="drop" data-lane="${attr(id)}:off" title="${t('先不用', 'Set aside')}" aria-label="${t('先不用', 'Set aside')}"${disabled}>${icon('close')}</button>`;
    // what they entered is got at once: reading and read are both Get, only a page that could not be read says so
    // (11-06, the user: "把 read 标签和 reading 标签都改成 get。只要用户输入了，你能取到数据，就直接 get")
    // added by their own agent (MCP add_context, 11-26): read, but held until this page is saved
    const state = x => x.status === 'missed' ? `<span class="pill bad" title="${attr(readerNote(x, view.lang) || tw(WHY[x.why] || WHY.unreadable))}">${t('没读到', 'Missed')}</span>` : x.held ? `<span class="pill wait held">${t('待确认', 'To confirm')}</span>` : GOT;
    // a site's link stays on that site's row with its state beside it, so nothing moves while they go down the list
    // filling in IDs (11-04, the user: "点到一个东西之后，肯定希望输入是非常稳定的…一个个往下输"); other links and files
    // are listed above
    const siteDocs = {};
    for (const x of docs) { const k = siteOf(x); if (k && PROFILES.some(p => p.k === k) && !siteDocs[k]) siteDocs[k] = x; }
    for (const k of Object.keys(pendingSites)) if (siteDocs[k]) delete pendingSites[k];
    const onRow = new Set(Object.values(siteDocs).map(x => x.id));
    // a picture they uploaded has a preview after its name, to tap for the whole picture (11-30, the user)
    const thumb = x => { const src = pictureUrls.get(x.id); return x.image ? `<button type="button" class="thumb" data-preview="${attr(x.id)}" title="${t('预览', 'Preview')}" aria-label="${attr(t('预览', 'Preview') + ' ' + x.label)}"${src === '' ? ' hidden' : ''}><img data-pic="${attr(x.id)}" alt=""${src ? ` src="${attr(src)}"` : ''}></button>` : ''; };
    const got = docs.filter(x => !onRow.has(x.id)).map(x => `<div class="doc${view.lanes[x.id] === 'off' ? ' aside' : ''}${x.status === 'missed' ? ' missed' : ''}"><span class="dic${/(^|\.)and\.bot$/.test(hostOf(x.url)) ? ' octo-mark' : ''}">${docMark(x)}</span><span class="dl" title="${attr(x.label)}">${esc(x.label)}${x.status === 'missed' ? `<small${readerNote(x, view.lang) ? ` title="${attr(readerNote(x, view.lang))}"` : ''}>${esc(tw(WHY[x.why] || WHY.unreadable))}</small>` : x.by === 'organizers' ? `<small class="by">${t('活动方准备的', 'Prepared by the organizers')}</small>` : ''}</span>${thumb(x)}${state(x)}${drop(x.id)}</div>`).join('');
    const have = new Set(docs.map(siteOf).filter(Boolean));
    const idOf = (x, p) => String(x.url || x.label || '').replace(/^https?:\/\//i, '').replace(/^(www\.|web\.|m\.)/i, '').replace(new RegExp('^' + String(p.pre || '').replace(/^(www\.|web\.)/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').replace(/\/$/, '');
    // the moment an ID is entered its row says Get, before the server has answered; 没读到 if it then could not be read
    const reading = GOT;
    const row = p => { const x = siteDocs[p.k], pend = !x && pendingSites[p.k], value = x ? idOf(x, p) : pend || '';
      return `<div class="srow${x && view.lanes[x.id] === 'off' ? ' aside' : ''}"><span class="dic" title="${attr(tw(p.n) + (x?.by === 'organizers' ? ' · ' + t('活动方准备的', 'prepared by the organizers') : ''))}">${siteMark(p.k)}</span><label class="addr" for="site-${p.k}"><span class="pf">${esc(p.pre)}</span><input id="site-${p.k}" data-site="${p.k}" autocapitalize="off" autocomplete="off" spellcheck="false" enterkeyhint="next" placeholder="${attr(p.ph ? tw(p.ph) : p.pre ? t('你的 ID', 'your ID') : t('整条链接', 'the whole link'))}" aria-label="${attr(tw(p.n))}"${x || pend ? ` value="${attr(value)}" readonly` : ''}${disabled}></label><span class="st" data-st="${p.k}">${x ? state(x) + drop(x.id) : pend ? reading : ''}</span></div>`; };
    // every site the reader handles, the common ones first, all in one list to scroll (11-03, the user: no "more")
    // the order is set when the step is first drawn (the sites they already have first) and then kept: a site filled in
    // now stays where it is
    if (!siteOrder || siteLang !== view.lang) { const all = profileOrder(view.lang, brand.key === 'neurips' || !!d.node && !/^aie-/.test(d.node)); siteOrder = [...all.filter(p => siteDocs[p.k]), ...all.filter(p => !siteDocs[p.k])].map(p => p.k); siteLang = view.lang; }
    const left = siteOrder.map(k => PROFILES.find(p => p.k === k)).filter(Boolean);
    // other link and upload sit by the title, in sight on a phone however far the list scrolls (11-03, the user: 更多 / 上传)
    const acts = `<div class="title-acts"><button type="button" class="btn small ghost" data-add-link${disabled}>${icon('link')}${t('更多', 'More')}</button><label class="btn small ghost upload${disabled ? ' off' : ''}">${icon('upload')}${t('上传', 'Upload')}<input type="file" id="review-file" multiple hidden${disabled}></label></div>`;
    const add = linkOpen ? `<div class="add"><label class="sr" for="review-link">${t('链接', 'Link')}</label><input id="review-link" placeholder="${t('粘贴链接，回车添加', 'Paste a link, press Enter')}" inputmode="url" autocomplete="off" enterkeyhint="go"${disabled}><button type="button" class="icon-btn" data-add-close aria-label="${t('收起', 'Close')}">${icon('close')}</button></div>` : '';
    return `<div class="title-row"><h1 class="step-title">${t('上下文', 'Context')}</h1>${acts}</div>${add}${got ? `<section class="card docs drop-zone" data-zone="context"><h2>${t('已经读到的', 'Already read')}</h2>${got}</section>` : ''}${crawlSection(d.crawl_candidates, disabled)}<section class="card sites drop-zone" data-zone="context">${left.map(row).join('')}</section>`;
  }
  // step 4, Mode: reaching out, the tone, Notification (immediate, or a digest on any of its conditions)
  function modeStep(disabled) {
    const when = new Set(view.prefs.when || []);
    const conds = view.prefs.notify === 'digest' ? `<div class="conds" role="group" aria-label="${t('汇总条件', 'Digest conditions')}">${[['hour', 'clock', t('每小时', 'Hourly')], ['count', 'stack', t('满 5 条', 'Every 5')], ['breaks', 'coffee', t('茶歇和午餐', 'Breaks and lunch')]].map(([k, mark, label]) => `<button type="button" class="cond" data-when="${k}" aria-pressed="${when.has(k)}"${disabled}>${icon(when.has(k) ? 'check' : mark)}${esc(label)}</button>`).join('')}</div>` : '';
    return `<h1 class="step-title">${t('模式', 'Mode')}</h1><section class="card prefs">`
      + (view.data?.network === false ? '' : `<div class="pref"><h3>${t('找人', 'Finding people')}</h3>${option('reach', [['active', 'out', t('主动', 'Active'), t('替你找合适的人，推荐给你', 'Finds the right people and suggests them to you')], ['quiet', 'moon', t('安静', 'Quiet'), t('别人能找到你，你不主动建联', 'People can find you; you don’t reach out')]], disabled)}</div>`)
      + `<div class="pref"><h3>${t('语气', 'Tone')}</h3>${option('mode', [['intro', 'bot', t('介绍我', 'Introduce me'), t('第三人称，像别人介绍你', 'Third person, as if someone introduces you')], ['like', 'person', t('像我说', 'Speak as me'), t('第一人称，像你自己在说', 'First person, as if you were speaking')]], disabled)}</div>`
      + `<div class="pref"><h3>${t('通知', 'Notifications')}</h3>${option('notify', [['now', 'bolt', t('马上', 'Right away'), t('有人找你就告诉你', 'Tell me as soon as someone reaches out')], ['digest', 'inbox', t('汇总', 'Digest'), t('攒着，满足任一条件一起发', 'Collected, sent together when any one is met')]], disabled)}${conds}</div></section>`
      + `<p class="node-line">${view.handle && view.data?.network !== false ? `${t('你的 bot 地址', "Your bot's address")} <b>${esc(view.handle)}.${esc(links.domain)}</b> · ${t('只有你能打开', 'only you can open it')}` : ''}</p>`;
  }
  function render(next) {
    view = next;
    if (moved) return;
    const move = next.data ? reviewMove(win.location, next.data.node) : '';
    if (move && win.location.replace) { moved = true; win.location.replace(move); return; }
    const active = doc.activeElement, focus = active?.id, start = active?.selectionStart, end = active?.selectionEnd, scroll = active?.scrollTop;
    doc.documentElement.lang = view.lang === 'en' ? 'en' : 'zh-CN';
    app.setAttribute('aria-busy', String(view.phase === 'loading' || !!view.busy));
    const top = header();
    if (view.phase === 'loading') { app.innerHTML = top + `<div class="card loading" role="status">${t('正在核对身份与读取资料…', 'Checking identity and loading your profile…')}</div>`; return; }
    if (view.phase === 'entry' || view.phase === 'error') {
      app.innerHTML = top + panel(view.phase === 'entry' ? 'plus' : 'alert', view.phase === 'entry' ? 'neutral' : 'bad', t(view.phase === 'entry' ? '先添加你的资料' : '暂时无法打开确认页', view.phase === 'entry' ? 'Start with your information' : 'The review is unavailable'),
        esc(view.error ? reviewError(view.error, view.lang !== 'en', view.errorRequestId, view.errorStatus, view.errorHandle) : t('完成录入或绑定已有 bot 后，即可在这里核对意向、兴趣和资料设置。', 'Complete onboarding or bind an existing bot to review your intent, interests and profile settings here.')),
        actionLinks() + (view.phase === 'error' ? `<div class="row"><button class="btn small" type="button" data-refresh>${icon('refresh')}${t('重试读取', 'Retry loading')}</button><a class="back" href="${attr(links.review)}">${t('重新获取确认链接', 'Get a new review link')}</a></div>` : ''));
      return;
    }
    if (view.phase === 'success') {
      const browserBinding = view.data?.channel === 'web' && !aie
        ? `<a class="btn" href="${attr(links.bind)}">${icon('link')}${t('管理浏览器绑定', 'Manage browser binding')}</a>` : '';
      app.innerHTML = top + panel('check', 'good', view.done.reading ? t('已确认，读完就创建', 'Confirmed; built once read') : t(view.done.building ? '设置已保存，bot 正在创建' : '设置已保存', view.done.building ? 'Settings saved; your bot is being built' : 'Settings saved'),
        esc((view.done.reading ? t(`还有 ${view.done.reading} 样资料在读，读完马上创建你的 bot。`, `${view.done.reading} more ${view.done.reading === 1 ? 'thing is' : 'things are'} still being read; your bot is built right after.`) : view.done.building ? t('bot 正在创建。', 'Your bot is being built.') : '') + backTo(view.data?.channel)),
        `<div class="row">${['', 'web'].includes(view.data?.channel || '') ? `<a class="btn primary" href="${attr(links.home)}">${icon('chat')}${t('返回聊天', 'Back to chat')}</a>` : ''}${browserBinding}<button class="btn" type="button" data-reopen>${icon('file')}${t('查看我的资料', 'View my information')}</button></div>`);
      return;
    }
    const d = view.data, building = d.build?.state === 'running', disabled = view.busy || view.uncertain || building ? ' disabled' : '';
    // a speaker's or organizer's draft builds onto the bot prepared for them (11-04): its handle is theirs already, shown fixed
    const needsIdentity = view.source === 'local' && !d.build, built = !!d.build && d.build.state !== 'failed' || !!d.claimed;
    const statusText = view.busy ? ({ aims: t('正在保存…', 'Saving…'), intro: t('正在保存介绍…', 'Saving the introduction…'), say: t('正在拆成触点…', 'Splitting it up…'), review: t('后端正在保存设置并核对创建状态…', 'The server is saving settings and checking the build status…'), links: t('正在加链接…', 'Adding the link…'), upload: t('正在上传…', 'Uploading…'), crawl: t('正在保存…', 'Saving…'), remove: t('正在删除…', 'Removing…'), doc: t('正在保存资料原文…', 'Saving the document text…') })[view.busy]
      : view.refreshing ? t('正在同步最新状态…', 'Refreshing…')
      : view.error ? reviewError(view.error, view.lang !== 'en', view.errorRequestId, view.errorStatus, view.errorHandle) : note(view.message) || (building ? t('后端正在创建 bot，当前修改已锁定。创建好后这条提示会自动消失。', 'The server is building your bot. Editing is locked; this notice goes by itself once it is built.') : d.build_wanted && !d.build ? (d.build_wanted.error === 'contact_has_bot' ? reviewError('contact_has_bot', view.lang !== 'en') : d.build_wanted.error ? t('已确认，但创建没成功，请再点一次确认。', 'Confirmed, but the build did not start; confirm again.') : t('已确认。剩下的资料读完就创建，好了在聊天里告诉你。', "Confirmed. Your bot is built once the rest is read; you'll hear in the chat.")) : '');
    const quietNote = ['say_none', 'tag_none', 'tag_missed'].includes(view.message) && !view.busy && !view.error;
    const status = statusText ? `<div class="notice feedback${view.error ? ' error' : ''}" role="${view.error ? 'alert' : 'status'}">${view.busy || view.refreshing ? '<span class="spin" aria-hidden="true"></span>' : icon(view.error || quietNote ? 'alert' : 'check')}<span>${esc(statusText)}</span>${!view.busy && !view.refreshing && (view.uncertain || building || view.error === 'candidate_conflict') ? `<button class="btn small" type="button" data-refresh>${icon('refresh')}${t('同步最新状态', 'Refresh status')}</button>` : ''}</div>` : '';
    const identity = needsIdentity ? `<div class="notice warning">${icon('alert')}<span>${t('这份草稿还需要完成身份确认，完成后才能提交创建。', 'This draft needs identity confirmation before it can create a bot.')} <a href="${attr(links.join)}">${t('返回录入页继续', 'Continue onboarding')}</a></span></div>` : '';
    if (page === 'md') { app.innerHTML = top + status + mdPage(disabled); restore(focus, start, end, scroll); return; }
    // the step on screen rises in only when it was just entered (11-04, the user: the page swayed while typing)
    const enter = entered !== `main:${step}`; entered = `main:${step}`;
    const body = [handleStep(d, disabled, built), knockStep(disabled), contextStep(d, disabled), modeStep(disabled)].map((html, i) => `<div class="screen${i === step && enter ? ' enter' : ''}" data-screen="${STEPS[i]}"${i === step ? '' : ' hidden'}>${html}</div>`).join('');
    // the dock: back, and the step's confirm; the handle step needs a handle, the last builds
    const last = step === STEPS.length - 1, noHandle = !built && !view.handle.trim(), needAgree = last && !(d.reviewed || d.build);
    const primary = last
      ? `<button class="btn primary go" type="button" data-confirm${disabled || noHandle || needsIdentity || (needAgree && !agreed) ? ' disabled' : ''}>${view.busy === 'review' ? '<span class="spin" aria-hidden="true"></span>' + t('正在保存…', 'Saving…') : d.reviewed || d.build ? t('保存', 'Save') : t('确认并创建 bot', 'Confirm and create bot')}</button>`
      : `<button class="btn primary go" type="button" data-next${step === 0 && noHandle ? ' disabled' : ''}>${t('确认', 'Confirm')}</button>`;
    const terms = needAgree ? `<div class="terms"><label><input type="checkbox" id="review-terms"${agreed ? ' checked' : ''}><span>${t('我已阅读并同意', 'I have read and agree to the')}</span></label><a href="${attr(links.terms)}${links.terms === '/join/terms' && view.lang === 'en' ? '?lang=en' : ''}" target="_blank" rel="noopener">${t('《使用声明》', 'Terms of Use')}</a></div>` : '';
    const dock = `<div class="dock">${terms}<div class="dock-in">${step ? `<button class="btn back-btn" type="button" data-prev aria-label="${t('上一步', 'Back')}">${icon('back')}</button>` : ''}${primary}</div></div>`;
    // a keystroke in a field changes nothing the person sees but the dock (whether the confirm can be pressed): only the
    // dock is redrawn, the field and everything around it stay as they are (11-04, the user: "输入东西的时候晃晃悠悠的…
    // 稍微切一个焦点整体就有点变形")
    const oldDock = typing && typeof app.querySelector === 'function' && app.querySelector('.dock');
    if (oldDock) { oldDock.outerHTML = dock; return; }
    // a refresh (the reading states every few seconds, a save) while they are in a field on the Context step changes
    // only the states and the list above: the field they are in, and what they typed in it, stay
    const act = doc.activeElement;
    if (!enter && STEPS[step] === 'context' && typeof app.querySelector === 'function' && act && app.contains?.(act) && /^(INPUT|TEXTAREA)$/.test(act.tagName) && patchContext(contextStep(d, disabled))) {
      const oldD = app.querySelector('.dock'); if (oldD) oldD.outerHTML = dock;
      const oldN = app.querySelector('.notice.feedback'); if (status) { if (oldN) oldN.outerHTML = status; else app.insertAdjacentHTML('afterbegin', status); } else oldN?.remove();
      noteLater(); fillPictures();
      return;
    }
    app.innerHTML = top + steps() + status + identity + body + dock;
    restore(focus, start, end, scroll);
    noteLater(); fillPictures();
  }
  // a passing note goes by itself; one saying nothing came of something stays a little longer, to be read
  function noteLater() { clearTimeout(noteTimer); if (!view.busy && (view.message || String(view.error || '').startsWith('model_'))) noteTimer = setTimeout(() => controller.clearNote(), view.error ? 6000 : /_none|_missed/.test(view.message) ? 5000 : 3000); }
  // the previews on the page get their pictures; one that cannot be had takes its button away
  function fillPictures() {
    if (typeof app.querySelectorAll !== 'function') return;
    for (const img of app.querySelectorAll('img[data-pic]:not([src])')) {
      const id = img.dataset.pic;
      void controller.picture(id).then(url => {
        pictureUrls.set(id, url);
        for (const el of app.querySelectorAll(`img[data-pic="${id}"]`)) { if (url) el.src = url; else el.closest('.thumb')?.setAttribute('hidden', ''); }
      });
    }
  }
  // the whole picture over the page, outside what the page redraws; a tap or Escape closes it
  function showPicture(id) {
    const url = pictureUrls.get(id); if (!url || !doc.body) return;
    doc.querySelector?.('.lightbox')?.remove();
    const box = doc.createElement('div'); box.className = 'lightbox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', t('预览', 'Preview'));
    const img = doc.createElement('img'); img.src = url; img.alt = '';
    const close = doc.createElement('button'); close.type = 'button'; close.className = 'lightbox-x'; close.setAttribute('aria-label', t('关闭', 'Close')); close.innerHTML = icon('close');
    box.append(img, close);
    const done = () => { box.remove(); doc.removeEventListener?.('keydown', onKey); };
    const onKey = event => { if (event.key === 'Escape') done(); };
    box.addEventListener('click', done); doc.addEventListener?.('keydown', onKey);
    doc.body.appendChild(box); close.focus?.({ preventScroll: true });
  }
  // the done page sends them back to the chat they came from (11-03, the user): named, since this page cannot open it
  function backTo(channel) {
    const name = { imessage: 'iMessage', sms: 'iMessage', whatsapp: 'WhatsApp', wxkf: t('微信', 'WeChat'), wechat: t('微信', 'WeChat'), feishu: t('飞书', 'Feishu'), lark: 'Lark', dingtalk: t('钉钉', 'DingTalk'), telegram: 'Telegram' }[String(channel || '').toLowerCase()];
    return name ? t(`回到 ${name} 里接着聊就行，之后的消息都会发到那里。`, `Go back to ${name} to keep chatting; everything from now on arrives there.`) : t('回到聊天里接着聊就行，之后的消息都会发到那里。', 'Go back to the chat to keep going; everything from now on arrives there.');
  }
  function restore(focus, start, end, scroll) {
    if (!focus) return;
    const node = doc.getElementById(focus);
    // put back without scrolling: a redraw (a look every few seconds) never moves the page under the keyboard (11-30)
    if (node && !node.disabled) { node.focus({ preventScroll: true }); if (typeof start === 'number' && node.setSelectionRange) node.setSelectionRange(start, end); if (typeof scroll === 'number') node.scrollTop = scroll; }
  }
  // the frame (11-30, the user: "点击输入框后，弹出的键盘会让页面上移，需要保持不变"): the page is fixed to the visible viewport
  // (visualViewport; iOS keeps the layout viewport when the keyboard opens and slides everything up instead), the
  // document itself never scrolls, and only the column scrolls inside it, as on neu.rip's chat (11-21). While a field
  // has the keyboard the dock steps aside (html.kb), so the room above the keyboard is the page's; the field in use is
  // kept in sight inside the column, nothing else moves
  function keepFrame() {
    const root = doc.documentElement, vv = win.visualViewport;
    const field = el => !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio|file|button|submit|range|color)$/i.test(el.type || '')));
    const touch = () => { try { return !!win.matchMedia?.('(pointer: coarse)').matches; } catch { return false; } };
    const inView = () => {
      const el = doc.activeElement;
      if (!field(el) || !app.contains?.(el) || typeof el.getBoundingClientRect !== 'function') return;
      const r = el.getBoundingClientRect(), box = app.getBoundingClientRect?.();
      if (box && (r.top < box.top || r.bottom > box.bottom)) el.scrollIntoView?.({ block: 'nearest' });
    };
    const fit = () => {
      if (!vv || !root?.style?.setProperty) return;
      root.style.setProperty('--vvh', Math.round(vv.height) + 'px'); root.style.setProperty('--vvt', Math.round(vv.offsetTop) + 'px');
      if (win.scrollY) win.scrollTo?.(0, 0);
      (win.requestAnimationFrame || (f => setTimeout(f, 0)))(inView);
    };
    if (vv?.addEventListener) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); fit(); }
    const kb = () => root?.classList?.toggle?.('kb', touch() && field(doc.activeElement) && !!app.contains?.(doc.activeElement));
    app.addEventListener('focusin', kb);
    // a redraw takes the field away and puts it back at once: look once it has settled
    app.addEventListener('focusout', () => setTimeout(kb, 0));
  }
  function toast(text) {
    doc.querySelector?.('.toast')?.remove();
    const el = doc.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = text;
    doc.body.appendChild(el); setTimeout(() => el.remove(), 2400);
  }
  function goTo(i) { step = Math.max(0, Math.min(STEPS.length - 1, i)); quoteAt = -1; linkOpen = false; again(); app.scrollTo?.(0, 0); }
  // the handle step's confirm checks the handle first (well formed and free) when it can still be picked
  async function next() {
    const s = controller.getState();
    if (step === 0 && !(s.data?.build && s.data.build.state !== 'failed') && !s.data?.claimed) {
      const status = await controller.checkHandle();
      if (status === 'invalid' || status === 'taken') return;
    }
    if (step === 1 && s.dirty) await controller.saveAims();
    // leaving Context while something is still being read: a toast that goes away by itself, never a question (11-06,
    // the user: "点击下一步 confirm 的时候，你出一个非固定弹窗（Toast 提示）…这些会陆续去读取")
    if (STEPS[step] === 'context' && (Object.keys(pendingSites).length || (s.data?.docs || []).some(x => x.status === 'reading'))) toast(t('这些会陆续去读取', 'These will be read in the background'));
    goTo(step + 1);
  }
  function addProfile(input) {
    const profile = PROFILES.find(p => p.k === input.dataset.site), link = profile && profileLink(profile, input.value);
    if (!link || input.readOnly) return;
    // Get on that row at once, without redrawing the page
    pendingSites[profile.k] = input.value.trim(); input.readOnly = true;
    const st = app.querySelector?.(`[data-st="${profile.k}"]`); if (st) st.innerHTML = GOT;
    void controller.addLink(link).then(ok => { if (!ok) { delete pendingSites[profile.k]; input.readOnly = false; again(); } });
  }
  keepFrame();
  controller = createReviewController({ fetchImpl: win.fetch.bind(win), storage, location: win.location, history: win.history, language: pageLanguage(win, storage), onChange: render });
  const again = () => render(controller.getState());
  // typing re-renders the page, which would break a word still being composed (pinyin on a Chinese keyboard): the field
  // is read once the word is done (11-03, the user: the handle field jumped while typing)
  app.addEventListener('input', event => { if (!event.isComposing) typed(event.target); });
  app.addEventListener('compositionend', event => typed(event.target));
  function typed(target) {
    typing = true;
    try { typedIn(target); } finally { typing = false; }
  }
  function typedIn(target) {
    if (Object.hasOwn(target.dataset || {}, 'aim')) controller.setAim(Number(target.dataset.aim), target.value);
    if (target.id === 'review-name') controller.setName(target.value);
    if (target.id === 'review-current') controller.setCurrentRole(target.value);
    if (target.id === 'review-handle') controller.setHandle(target.value);
    if (target.id === 'review-say') controller.setSay(target.value);
    if (target.id === 'review-md') { const was = mdText === mdBase; mdText = target.value; if (was !== (mdText === mdBase)) again(); }
  }
  // a chip in focus shows the words it came from
  app.addEventListener('focusin', event => {
    const aim = event.target?.dataset?.aim;
    // only the chip's mark and the words under the chips change; the page is not redrawn
    if (aim !== undefined && Number(aim) !== quoteAt) { quoteAt = Number(aim); showQuote(); }
  });
  function patchContext(html) {
    const scr = app.querySelector('.screen[data-screen="context"]');
    if (!scr) return false;
    const tpl = doc.createElement('template'); tpl.innerHTML = html;
    for (const st of tpl.content.querySelectorAll('[data-st]')) {
      const cur = scr.querySelector(`[data-st="${st.dataset.st}"]`);
      if (!cur) return false;
      if (cur.innerHTML !== st.innerHTML) cur.innerHTML = st.innerHTML;
      const ni = st.closest('.srow')?.querySelector('input'), ci = cur.closest('.srow')?.querySelector('input');
      if (ni && ci && ni.readOnly !== ci.readOnly) { ci.readOnly = ni.readOnly; if (ni.readOnly) ci.value = ni.value; }
      const nr = st.closest('.srow'), cr = cur.closest('.srow'); if (nr && cr) cr.classList.toggle('aside', nr.classList.contains('aside'));
    }
    for (const selector of ['.card.docs.drop-zone', '.crawl-candidates']) {
      const next = tpl.content.querySelector(selector), current = scr.querySelector(selector);
      if (next && current) { if (next.innerHTML !== current.innerHTML) current.replaceWith(next); }
      else if (next) scr.querySelector(selector === '.crawl-candidates' ? '.card.sites' : '.crawl-candidates, .card.sites')?.before(next);
      else current?.remove();
    }
    return true;
  }
  function showQuote() {
    const chips = typeof app.querySelector === 'function' && app.querySelector('.chips');
    if (!chips) return again();
    app.querySelectorAll('.chips .chip').forEach((c, i) => c.classList.toggle('on', i === quoteAt));
    const at = view.aims[quoteAt], words = at?.q && at.q !== at.t ? (at.src === 'docs' ? t('资料原文：', 'From your documents: ') : t('原话：', 'Your words: ')) + at.q : '';
    let q = chips.nextElementSibling?.classList.contains('quote') ? chips.nextElementSibling : null;
    if (!words) { q?.remove(); return; }
    if (!q) { q = doc.createElement('p'); q.className = 'quote'; chips.after(q); }
    q.textContent = words;
  }
  app.addEventListener('change', event => {
    const target = event.target;
    if (Object.hasOwn(target.dataset || {}, 'aim')) void controller.saveAims();
    if (Object.hasOwn(target.dataset || {}, 'site')) addProfile(target);
    if (['review-file', 'review-tag-file'].includes(target.id) && target.files?.length) { void uploadAll([...target.files], target.id === 'review-tag-file'); }
    if (target.id === 'review-terms') { agreed = !!target.checked; try { storage?.setItem('aie-terms', agreed ? '1' : '0'); } catch { /* not kept */ } again(); }
  });
  app.addEventListener('keydown', event => {
    const target = event.target, id = target.id;
    if (event.key === 'Escape' && langOpen) { langOpen = false; again(); return; }
    if (event.key !== 'Enter' || event.isComposing) return;
    if (id === 'review-say') { event.preventDefault(); void controller.say(); }
    if (id === 'review-handle') { event.preventDefault(); void next(); }
    if (id === 'review-link') { event.preventDefault(); const value = target.value; linkOpen = false; void controller.addLink(value); }
    if (Object.hasOwn(target.dataset || {}, 'site')) { event.preventDefault(); target.blur?.(); }
  });
  app.addEventListener('click', event => {
    if (langOpen && !event.target.closest('.langmenu, [data-langmenu]')) { langOpen = false; again(); }
    const button = event.target.closest('button'); if (!button || button.disabled) return;
    const data = button.dataset;
    if (Object.hasOwn(data, 'langmenu')) { langOpen = !langOpen; again(); return; }
    if (Object.hasOwn(data, 'lang')) { langOpen = false; try { storage?.setItem('aie-lang', data.lang); } catch { /* not kept */ } mdText = ''; controller.setLanguage(data.lang); return; }
    if (Object.hasOwn(data, 'md')) { page = 'md'; mdText = ''; mdNote = ''; app.scrollTo?.(0, 0); again(); void controller.loadDocs(); return; }
    if (Object.hasOwn(data, 'back')) { page = 'main'; mdText = ''; mdNote = ''; again(); return; }
    if (Object.hasOwn(data, 'mdReset')) { mdText = ''; mdNote = ''; again(); return; }
    if (Object.hasOwn(data, 'mdSave')) {
      const parsed = parseReviewMarkdown(mdText, controller.getState());
      void controller.saveMarkdown(parsed).then(result => {
        const zh = view.lang !== 'en', n = result.changed.length;
        mdText = ''; mdNote = [result.ok ? (n ? (zh ? `已保存 ${n} 处。名字、称号、设置和公开范围在最后一步确认后生效。` : `Saved ${n} change(s). Name, handle, settings and visibility take effect when you confirm the last step.`) : (zh ? '没有改动。' : 'No changes.')) : (zh ? '有改动没保存，见上方提示。' : 'Some changes were not saved; see the notice above.'),
          parsed.problems.length ? (zh ? `没看懂、没改：${parsed.problems.slice(0, 2).join(' / ')}` : `Not understood, left as was: ${parsed.problems.slice(0, 2).join(' / ')}`) : ''].filter(Boolean).join(' ');
        again();
      });
      return;
    }
    if (Object.hasOwn(data, 'preview')) { showPicture(data.preview); return; }
    if (Object.hasOwn(data, 'candidate')) {
      const candidate = view.data?.crawl_candidates?.find(row => row.id === data.candidate);
      if (candidate) void controller.decideCrawl(candidate, data.decision);
      return;
    }
    if (Object.hasOwn(data, 'step')) { goTo(Number(data.step)); return; }
    if (Object.hasOwn(data, 'next')) { void next(); return; }
    if (Object.hasOwn(data, 'prev')) { goTo(step - 1); return; }
    if (Object.hasOwn(data, 'addLink')) { linkOpen = true; again(); doc.getElementById('review-link')?.focus(); return; }
    if (Object.hasOwn(data, 'addClose')) { linkOpen = false; again(); return; }
    if (Object.hasOwn(data, 'handleFixed')) { fixedNote = !fixedNote; again(); return; }
    if (Object.hasOwn(data, 'refresh')) { void controller.load({ say: true }); return; }
    if (Object.hasOwn(data, 'reopen')) { step = 0; void controller.load(); return; }
    if (Object.hasOwn(data, 'kind')) { void controller.changeAim(Number(data.kind), 'kind'); return; }
    if (Object.hasOwn(data, 'remove')) { quoteAt = -1; void controller.changeAim(Number(data.remove), 'remove'); return; }
    if (Object.hasOwn(data, 'lane')) { const [id, lane] = data.lane.split(':'); controller.setLane(id, lane); return; }
    if (Object.hasOwn(data, 'restore')) { controller.restoreLane(data.restore); return; }
    if (Object.hasOwn(data, 'set')) { const [key, value] = data.set.split(':'); controller.setPreference(key, value); return; }
    if (Object.hasOwn(data, 'when')) { controller.toggleWhen(data.when); return; }
    if (Object.hasOwn(data, 'say')) { void controller.say(); return; }
    if (Object.hasOwn(data, 'confirm')) void controller.confirm();
  });
  // drag and drop: files dropped on Context become documents; on Knock they are read for it (the same upload, then
  // the taste pass); a dropped link is added as a link
  async function uploadAll(files, forTags = false) { for (const file of files.slice(0, 10)) if (!(await controller.uploadFile(file, { forTags }))) break; }
  const zoneOf = event => event.target.closest?.('.drop-zone');
  app.addEventListener('dragover', event => { const zone = zoneOf(event); if (!zone || view?.phase !== 'ready') return; event.preventDefault(); zone.classList.add('dragging'); });
  app.addEventListener('dragleave', event => { const zone = zoneOf(event); if (zone && !zone.contains(event.relatedTarget)) zone.classList.remove('dragging'); });
  app.addEventListener('drop', event => {
    const zone = zoneOf(event); if (!zone || view?.phase !== 'ready') return;
    event.preventDefault(); zone.classList.remove('dragging');
    const files = [...(event.dataTransfer?.files || [])];
    if (files.length) { void uploadAll(files, zone.dataset?.zone === 'tags'); return; }
    const link = (event.dataTransfer?.getData('text/uri-list') || event.dataTransfer?.getData('text/plain') || '').split('\n').find(line => /^https?:\/\//.test(line.trim()));
    if (link) void controller.addLink(link.trim());
  });
  const hide = () => { controller.destroy(); app.innerHTML = '<div class="card loading" role="status">' + t('正在核对身份…', 'Checking identity…') + '</div>'; };
  const reload = () => { hide(); win.location.reload(); };
  win.addEventListener('pagehide', hide);
  win.addEventListener('hashchange', reload);
  win.addEventListener('pageshow', event => { if (event.persisted) reload(); });
  void controller.load();
  return controller;
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') mountReview();

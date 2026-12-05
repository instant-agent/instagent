// Presentation only: these reads never mint identities, redeem proofs or create drafts.
function requestId(response, data) {
  const valid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  const header = response?.headers?.get('x-request-id');
  return valid(header) ? header : valid(data?.request_id) ? data.request_id : '';
}
function statusKind(status) {
  return status === 401 || status === 403 ? 'authorization'
    : status === 429 ? 'rate_limited' : status >= 500 ? 'service' : 'unavailable';
}
function readFailure(kind, id = '') {
  return Object.assign(new Error('Status check failed'), { kind, request_id: id, safeFeedback: true });
}
function failureText(view, zh) {
  const messages = {
    network: ['网络连接失败，请检查网络后点击“重新检查”。', 'The connection failed. Check your network and choose “Check again”.'],
    timeout: ['检查超时，请点击“重新检查”，或使用顶部入口查看资料与绑定。', 'The check timed out. Choose “Check again” or use the navigation to review your bot and bindings.'],
    invalid_response: ['服务返回的数据暂时无法读取，请点击“重新检查”。', 'The response could not be read. Choose “Check again”.'],
    authorization: ['暂时无法核验浏览器凭证。请重新检查，或从顶部入口查看资料与绑定。', 'Your browser credentials could not be verified. Check again or use the navigation to review your bot and bindings.'],
    rate_limited: ['检查过于频繁，请稍后点击“重新检查”。', 'Too many checks. Wait a moment, then choose “Check again”.'],
    service: ['服务暂时不可用，请稍后点击“重新检查”。', 'The service is temporarily unavailable. Wait a moment, then choose “Check again”.'],
    draft_unavailable: ['当前浏览器保存的资料凭证无法读取，请使用顶部入口查看资料或绑定。', 'The saved draft credentials could not be read. Use the navigation to review your information or bindings.'],
    unavailable: ['暂时无法确认你的录入状态。可以重新检查，或使用顶部入口查看资料与绑定。', 'Your information status could not be checked. Retry or use the navigation to review your bot and bindings.'],
  };
  const text = (Object.prototype.hasOwnProperty.call(messages, view.error_kind) ? messages[view.error_kind] : messages.unavailable)[zh ? 0 : 1];
  return text + (view.request_id ? (zh ? ' 错误编号：' : ' Error ID: ') + view.request_id : '');
}

export function createHomeGuidance({ fetchImpl, storage, onChange, timeout = 10000 }) {
  let flight = null, again = false, generation = 0, disposed = false, controller;
  const publish = (view, version) => { if (!disposed && version === generation) onChange(view); };
  async function read(url, options = {}) {
    controller = new AbortController();
    const activeController = controller;
    let timedOut = false, response, data;
    const timer = setTimeout(() => { timedOut = true; activeController.abort(); }, timeout);
    try {
      response = await fetchImpl(url, { credentials: 'same-origin', cache: 'no-store', ...options, signal: activeController.signal });
      try { data = await response.json(); } catch {
        throw readFailure(response.ok ? 'invalid_response' : statusKind(response.status), requestId(response));
      }
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw readFailure(response.ok ? 'invalid_response' : statusKind(response.status), requestId(response));
      return { response, data };
    } catch (error) {
      if (timedOut) throw readFailure('timeout', requestId(response, data));
      if (error?.safeFeedback === true) throw error;
      throw readFailure('network', requestId(response, data));
    } finally { clearTimeout(timer); }
  }
  async function inspect() {
    const session = await read('/api/identity/session');
    if (session.response.ok && session.data.ok && session.data.principal && typeof session.data.principal === 'object') {
      if (session.data.principal.handle) return { state: 'existing' };
    } else if (!(session.response.status === 401 && session.data.error === 'session_required')) {
      throw readFailure(session.response.ok ? 'invalid_response' : statusKind(session.response.status), requestId(session.response, session.data));
    }
    let raw, draft;
    try { raw = storage.getItem('andbot-join'); draft = raw ? JSON.parse(raw) : null; }
    catch { throw readFailure('draft_unavailable'); }
    if (!raw) return { state: 'new' };
    if (!/^[a-f0-9]{16}$/.test(draft?.id || '') || !/^[a-f0-9]{32}$/.test(draft?.token || '')) throw readFailure('draft_unavailable');
    const result = await read('/join/api/draft/' + draft.id, { headers: { 'x-join-token': draft.token } });
    if (!result.response.ok || result.data.error || !result.data.meta || typeof result.data.meta !== 'object' || !Array.isArray(result.data.items)) throw readFailure(result.response.ok ? 'invalid_response' : statusKind(result.response.status), requestId(result.response, result.data));
    const entered = result.data.items.some(item => item && !item.removed && !['cancelled', 'ignored'].includes(item.status)) || typeof result.data.meta.name === 'string' && !!result.data.meta.name.trim();
    const completed = ['completed', 'completed_with_warnings'].includes(result.data.phase) || ['done', 'warnings'].includes(result.data.meta.build?.state);
    return { state: entered || completed ? 'existing' : 'new' };
  }
  function refresh() {
    if (disposed) return Promise.resolve();
    if (flight) { again = true; generation++; return flight; }
    const version = ++generation;
    publish({ state: 'loading' }, version);
    flight = Promise.resolve().then(inspect).then(view => publish(view, version), error => publish({ state: 'error', error_kind: error.kind || 'unavailable', request_id: error.request_id || '' }, version)).finally(() => {
      flight = null;
      if (again && !disposed) { again = false; refresh(); }
    });
    return flight;
  }
  return { refresh, destroy() { disposed = true; generation++; again = false; controller?.abort(); } };
}

export function mountHomeGuidance({ document: doc, window: win, navigator: nav }) {
  const $ = id => doc.getElementById(id), card = $('home-guidance');
  const zh = /^zh/i.test(nav.languages?.[0] || nav.language || 'zh-CN');
  const t = (cn, en) => zh ? cn : en;
  $('guidance-title').textContent = t('让你的 bot 更了解你', 'Help your bot get to know you');
  $('guidance-description').textContent = t('添加你的介绍、文件或主页链接，创建自己的 bot；已经有 bot，可以直接绑定。', 'Add an introduction, files or profile links to create your bot, or connect one you already have.');
  $('guidance-join').textContent = t('录入信息，创建我的 bot', 'Add information and create my bot');
  $('guidance-bind').textContent = t('绑定已有 bot', 'Bind an existing bot');
  $('guidance-retry').textContent = t('重新检查', 'Check again');
  const code = new URLSearchParams(win.location.search).get('c') || '';
  if (/^[A-Z0-9-]{4,16}$/i.test(code)) {
    $('guidance-join').href = '/join/?c=' + encodeURIComponent(code);
    $('guidance-bind').href = '/bind/?c=' + encodeURIComponent(code);
    const reviewLink = $('review-profile-link');
    if (reviewLink) reviewLink.href = '/join/review?c=' + encodeURIComponent(code);
  }
  let storage;
  try { storage = win.localStorage; } catch { /* Show a recoverable state when browser storage is unavailable. */ }
  const guide = createHomeGuidance({
    fetchImpl: win.fetch.bind(win), storage,
    onChange(view) {
      card.hidden = view.state === 'existing';
      card.setAttribute('aria-busy', String(view.state === 'loading'));
      $('guidance-new').hidden = view.state !== 'new';
      $('guidance-retry').hidden = view.state !== 'error';
      $('guidance-retry').disabled = view.state === 'loading';
      $('guidance-status').textContent = view.state === 'loading' ? t('正在核对你的录入和绑定状态…', 'Checking your information and binding status…')
        : view.state === 'error' ? failureText(view, zh) : '';
    },
  });
  const refresh = () => guide.refresh();
  $('guidance-retry').addEventListener('click', refresh);
  const visible = () => { if (!doc.hidden) refresh(); };
  const restored = event => { if (event.persisted) visible(); };
  const stored = event => { if (event.key === 'andbot-join' || event.key === null) refresh(); };
  win.addEventListener('online', refresh); win.addEventListener('focus', visible);
  win.addEventListener('storage', stored); win.addEventListener('pageshow', restored); doc.addEventListener('visibilitychange', visible);
  const destroy = () => {
    guide.destroy(); win.removeEventListener('online', refresh); win.removeEventListener('focus', visible);
    win.removeEventListener('storage', stored); win.removeEventListener('pageshow', restored); doc.removeEventListener('visibilitychange', visible);
  };
  win.addEventListener('pagehide', event => { if (!event.persisted) destroy(); });
  refresh();
  return guide;
}

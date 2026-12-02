import { ApiError, requestJSON, errorReference, phaseOf, policyOf, activityOf, statusLabel, footerOf, singleFlight, createPoller, uploadCounts, runUploads, pendingStatuses } from './state.mjs';
import { readingMessageOf, linkedAccountsOf } from './presentation.mjs';
import { createIdentityRestorer } from './identity.mjs';

const SKIP_DIR = /(^|\/)(\.[^\/]*|node_modules|__MACOSX|\.git|dist|build|venv|\.venv|__pycache__)(\/|$)/;
const SKIP_EXT = /\.(png|jpe?g|gif|webp|heic|heif|svg|bmp|tiff?|ico|mp4|mov|m4v|avi|mkv|webm|mp3|m4a|wav|aac|flac|rar|7z|tar|gz|tgz|dmg|pkg|exe|app|iso|psd|ai|sketch|fig|key|db|sqlite|bin|dat|woff2?|ttf|otf)$/i;
const SHOT = /\.(png|jpe?g|webp|gif)$/i;
const XJS = /(^|\/)(tweets?(-part\d+)?|profile|account)\.js$/i;
const STEPS = { ingest: ['导入你的材料', 'Import material'], member: ['加入活动', 'Join event'], catalog: ['整理目录', 'Build catalogue'], style: ['学你的说话方式', 'Learn your style'], cards: ['写人物卡', 'Write profile cards'], avatar: ['头像', 'Avatar'], owner: ['绑定你的号码', 'Link your account'] };

export function filterFiles(list, pictureCount = 0) {
  const files = [], pictures = []; let skipped = 0;
  for (const entry of list) {
    const path = entry.path || entry.file.name, file = entry.file;
    const shot = !path.includes('/') && SHOT.test(path);
    const picture = !shot && SHOT.test(path) && !SKIP_DIR.test(path) && file.size >= 12288 && file.size <= 5 * 1024 * 1024;
    if (picture) {
      if (pictureCount++ < 100) pictures.push({ ...entry, path, shot: false }); else skipped++;
    } else if (SKIP_DIR.test(path) || /(^|\/)\.[^/]+$/.test(path) || (SKIP_EXT.test(path) && !shot) || (/\.js$/i.test(path) && !XJS.test(path)) || file.size > 25 * 1024 * 1024 || !file.size) skipped++;
    else files.push({ ...entry, path, shot });
  }
  return { files: files.concat(pictures), skipped };
}

export function createJoinApp({ document: doc, window: win, navigator: nav, storage = win.localStorage, fetchImpl = win.fetch.bind(win) }) {
  const $ = id => doc.getElementById(id);
  // English when the system says nothing (11-27, the user: English first)
  const language = nav.languages?.[0] || nav.language || 'en', zh = /^zh/i.test(language);
  const t = (cn, en) => zh ? cn : en;
  const personal = doc.documentElement?.dataset?.personal === 'true';
  // a reader note in the page's language: note is Chinese, note_en English (an item read before has only note)
  const noteOf = item => zh ? item.note || item.note_en || '' : item.note_en || item.note || '';
  const text = (id, value) => { $(id).textContent = value; };
  const identity = createIdentityRestorer({ storage, fetchImpl, zh, onStatus: message => text('identity-status', message),
    onSuccess: proof => {
      if (proof.context !== identityGeneration) { completionTarget = null; return; }
      verifiedIdentity = proof; maybeReturnHome();
    }, onFailure: identityRestoreFailed });
  const uid = () => win.crypto.randomUUID();
  function stored(key, value) {
    try {
      if (value === undefined) return JSON.parse(storage.getItem(key) || 'null');
      if (value === null) storage.removeItem(key); else storage.setItem(key, JSON.stringify(value));
    } catch { return null; }
  }
  let draft = stored('andbot-join'), server = null, loading = !!draft, eventLoading = false, eventBlocked = false;
  let ownerMode = false, identityLoading = true, identityError = null, identityRequest, identityGeneration = 0, ownerTimer;
  let observedDraft = '', observedCompleted = false, completionTarget = null, verifiedIdentity = null, returningHome = false;
  const ownerContents = new Map(), ownerContentOpen = new Set();
  let node = '', openConfirm = false, channelsCode = '', unavailableChannels = '', manualConfirmation = false, nameTimer, handleTimer, handleSequence = 0;
  let handleResult = { handle: '', free: false, checking: false }, savedName = '', nameDirty = false, restoredName = false;
  const confirmationKey = 'andbot-join-confirmation-view';
  function rememberConfirmation(open) {
    try {
      if (open && draft?.id) win.sessionStorage?.setItem(confirmationKey, JSON.stringify({ id: draft.id, handle: $('handle').value }));
      else win.sessionStorage?.removeItem(confirmationKey);
    } catch { /* confirmation remains usable without storage */ }
  }
  function restoreConfirmation() {
    try {
      const saved = JSON.parse(win.sessionStorage?.getItem(confirmationKey) || 'null');
      if (!draft?.id || saved?.id !== draft.id || typeof saved.handle !== 'string') return false;
      openConfirm = true;
      $('handle').value = saved.handle;
      return true;
    } catch { return false; }
  }
  // opened on neu.rip, a draft is NeurIPS 2026's (11-29: it started with no event, and a draft without one is built into AIE
  // Shanghai); an event code (?c=) still decides, below
  if (/(^|\.)neu\.rip$/.test(String(win.location?.hostname || ''))) node = 'neurips-2026';
  let uploadJobs = (stored('andbot-join-uploads') || []).map(job => ({ ...job, file: null, status: job.status === 'done' ? 'done' : 'needs_file' }));
  let skippedFiles = 0, uncertain = false, connectionError = null, destroyed = false;
  const operations = new Map(stored('andbot-join-operations') || []), replacements = new Map(), rowBusy = new Set();
  let retryAction = null, noticeKind = 'business';
  let activityKey = '', activityTimer, materialCompleted = false;
  let displayCompleted = null, displayDraft = '', entryHeading = '', entryDescription = '';
  const flights = singleFlight(() => { controls(); renderItems(); renderUploads(); });
  const base = () => '/join/api/draft/' + draft.id;
  const headers = () => ({ 'x-join-token': draft?.token || '' });
  const policy = () => ownerMode ? Object.fromEntries(Object.keys(policyOf(server)).map(key => [key, false])) : policyOf(server);
  const phase = () => phaseOf(server);
  function notice(message, { error = false, retry = null, kind = 'business' } = {}) {
    noticeKind = kind;
    $('feedback').hidden = !message;
    $('feedback').classList.toggle('error', error);
    $('feedback').setAttribute('role', error && kind !== 'connection' ? 'alert' : 'status');
    text('feedback-text', message);
    retryAction = retry;
    $('retry-action').hidden = !retry;
    $('retry-action').disabled = false;
  }
  function errorMessageBase(error) {
    if (error.status === 429 || ['too_many', 'too_many_requests', 'rate_limited'].includes(error.code)) return t('请求过于频繁，请稍后重试。', 'Too many requests. Please try again later.');
    const messages = {
      too_long: ['文字超过 20 万字，请分段后重试；原文已保留。', 'Text exceeds 200,000 characters. Split it and retry; your input is preserved.'],
      busy: ['后端正在处理当前任务，请等待或先取消该任务。', 'The server is processing the current task. Wait or cancel it first.'],
      draft_busy: ['后端正在处理当前任务，请等待。', 'The server is processing the current task. Please wait.'],
      not_ready: ['材料尚未读完，请等待或处理失败项。', 'Material is not ready. Wait or resolve failed items.'],
      pending_materials: ['还有材料等待处理，暂时不能确认。', 'Some material is still pending; confirmation is unavailable.'],
      handle_taken: ['用户名已被使用，请换一个。', 'That handle is taken. Choose another.'],
      need_name: ['请先填写名字。', 'Add your name first.'],
      nothing_read: ['至少需要一份读取成功的材料。', 'At least one successfully read item is required.'],
      conflict: ['状态已在其他标签页更新，正在同步最新状态。', 'Another tab changed this draft. Synchronizing its latest state.'],
      revision_conflict: ['状态已在其他标签页更新，请同步后重试。', 'This draft changed in another tab. Synchronize and retry.'],
      forbidden: ['草稿访问凭据已失效，请重新连接或明确清理本地记录。输入内容仍保留。', 'Access to this draft expired. Reconnect or explicitly clear the local record. Your input is preserved.'],
      not_found: ['没有找到这份草稿或操作，请重新连接检查。', 'This draft or operation was not found. Reconnect to check.'],
      deleted: ['草稿已删除。', 'This draft was deleted.'],
      file_too_large: ['文件超过 25 MB，请选择较小的文件。', 'The file exceeds 25 MB. Choose a smaller file.'],
      draft_full: ['材料总量超过 300 MB，请移除一些材料。', 'The draft exceeds 300 MB. Remove some material.'],
      too_many_files: ['文件数量超过上限，请减少文件数量。', 'Too many files. Select fewer files.'],
      server: ['服务暂时不可用，请稍后重试。当前输入和任务记录已保留。', 'The service is unavailable. Your input and task records are preserved; please retry shortly.'],
      service_unavailable: ['服务暂时不可用，请稍后重试。', 'The service is unavailable. Please retry shortly.'],
      model_unreachable: ['暂时无法连接生成服务，请稍后重试。', 'The generation service is unavailable. Please try again shortly.'],
      model_timeout: ['生成响应超时，请先同步状态后重试。', 'Generation timed out. Refresh its status before retrying.'],
      model_no_answer: ['生成结果暂时不可用，请稍后重试。', 'The generation result is unavailable. Please try again shortly.'],
      upload_failed: ['上传失败，文件已保留，请稍后重试。', 'Upload failed. Your file is preserved; please retry.'],
      timeout: ['请求超时，正在核对后端结果；不会重复提交。', 'The request timed out. Checking the server result without submitting again.'],
      network: ['连接中断，请检查网络；当前输入和任务记录已保留。', 'Connection interrupted. Your input and operation records are preserved.'],
      invalid_response: ['后端返回无法识别的数据，请重新连接。', 'The server returned an invalid response. Reconnect to retry.'],
      operation_pending: ['后端仍在处理这次请求，正在持续核对结果。', 'The server is still processing this request. Checking its result.'],
    };
    if (Object.hasOwn(messages, error.code)) return messages[error.code][zh ? 0 : 1];
    if ([401, 403].includes(error.status)) return t('当前凭据不可用，请重新连接或到绑定页确认身份。', 'Your credentials are unavailable. Reconnect or confirm your identity on the binding page.');
    if (error.status >= 500) return t('服务暂时不可用，请稍后重试。当前输入已保留。', 'The service is unavailable. Your input is preserved; please try again shortly.');
    return t('操作未完成，请同步最新状态后重试。当前输入已保留。', 'The action did not complete. Your input is preserved; refresh the latest state before retrying.');
  }
  function errorMessage(error) {
    return [errorMessageBase(error), errorReference(error, zh)].filter(Boolean).join('\n');
  }
  async function get(path = '', options = {}) {
    return requestJSON(base() + path, { headers: headers(), ...options }, { fetchImpl });
  }
  function persistOperations() { stored('andbot-join-operations', [...operations]); }
  function persistUploads() { stored('andbot-join-uploads', uploadJobs.map(({ file, ...job }) => job)); }
  function installBatch(batch) {
    uploadJobs = uploadJobs.map(job => {
      const record = batch.files?.find(file => file.clientId === job.clientId);
      if (!record?.uploadId) throw new ApiError('invalid_response');
      return { ...job, uploadId: record.uploadId, batchId: batch.batchId, status: job.file ? 'queued' : 'needs_file', error: '' };
    });
    renderUploads();
  }
  function operationKey(path, method, body) { return `${method}:${path}:${typeof body === 'string' ? body : ''}`; }
  // a batch the server never registered (the request was lost) or refused: its files have no upload id to check, so
  // they stayed on "checking" for good, every way to add was disabled, and only a reload helped (11-18)
  function batchLost(op) {
    if (op.path !== '/batch') return;
    for (const job of uploadJobs) if (!job.uploadId && job.status === 'checking') { job.status = job.file ? 'failed' : 'needs_file'; job.error = t('上传没有登记成功，请重试。', 'The upload was not registered. Please retry.'); }
    renderUploads();
  }
  async function reconcileOperations() {
    let pending = false;
    for (const [key, op] of operations) {
      if (!op.uncertain || !draft) continue;
      try {
        const result = await get('/operation/' + op.id);
        if (result.status === 'done' || result.status === 'failed') {
          if (result.status === 'done') {
            if (op.input && $(op.input.id).value === op.input.value) $(op.input.id).value = '';
            if (result.result?.state) applyState(result.result.state);
            if (op.path === '/batch') {
              installBatch(result.result);
              setTimeout(() => { if (!destroyed && !flights.has('files') && uploadJobs.some(job => job.status === 'queued')) perform('files', t('正在继续已登记的上传…', 'Resuming registered uploads…'), pumpUploads); }, 0);
            }
          }
          else batchLost(op);
          notice(result.status === 'done' ? t('已核对：先前的操作已完成。', 'Verified: the earlier operation completed.') : t('先前操作失败，请重试。', 'The earlier operation failed. Please retry.'), { error: result.status === 'failed' });
          operations.delete(key);
        }
        else pending = true;
      } catch (error) {
        if (error.status === 404) { op.uncertain = false; batchLost(op); }
        else pending = true;
      }
    }
    uncertain = pending; persistOperations();
  }
  async function reconcileUploads() {
    for (const job of uploadJobs) {
      if (!job.uploadId || job.status !== 'checking') continue;
      try {
        const result = await get('/operation/' + job.uploadId);
        if (result.status === 'done') { job.status = 'done'; job.error = ''; }
        else if (result.status === 'failed') { job.status = job.file ? 'failed' : 'needs_file'; job.error = result.error || t('上传失败，请重试。', 'Upload failed. Please retry.'); }
      } catch (error) { if (error.status === 404) job.status = job.file ? 'failed' : 'needs_file'; }
    }
    renderUploads();
  }
  async function write(path, { method = 'POST', body, operationId, revision = true, timeout = 30000, input } = {}) {
    if (returningHome || ownerMode || identityLoading || identityError) throw new ApiError('read_only', t('当前资料按绑定身份只读展示。', 'Material from your bound identity is read-only.'));
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const key = operationKey(path, method, payload);
    const op = operations.get(key) || { id: operationId || uid(), uncertain: false, path, input };
    operations.set(key, op); persistOperations();
    const hs = { ...headers(), 'x-operation-id': op.id };
    if (payload !== undefined) hs['content-type'] = 'application/json';
    if (revision && server?.revision !== undefined) hs['x-draft-revision'] = String(server.revision);
    try {
      const result = await requestJSON(base() + path, { method, headers: hs, body: payload }, { fetchImpl, timeout });
      operations.delete(key); persistOperations();
      if (result.state) applyState(result.state);
      return result;
    } catch (error) {
      if (error.state) applyState(error.state);
      if (!error.uncertain) { operations.delete(key); persistOperations(); throw error; }
      op.uncertain = true; uncertain = true; persistOperations(); controls();
      notice(errorMessage(error), { error: true });
      try {
        const found = await get('/operation/' + op.id);
        if (found.status === 'done') { operations.delete(key); uncertain = false; persistOperations(); return found.result; }
        if (found.status === 'failed') { operations.delete(key); uncertain = false; persistOperations(); throw new ApiError(found.error || 'operation_failed'); }
        throw new ApiError('operation_pending', undefined, { requestId: error.requestId });
      } catch (lookupError) {
        if (!lookupError.requestId) lookupError.requestId = error.requestId;
        if (lookupError.status === 404) { op.uncertain = false; uncertain = false; persistOperations(); }
        poller.refresh();
        throw lookupError.status === 404 ? error : lookupError;
      }
    }
  }
  async function ensure() {
    if (returningHome || ownerMode || identityLoading || identityError) throw new ApiError('read_only');
    if (draft) return draft;
    return flights.run('create', async () => {
      text('name-status', t('正在创建材料草稿…', 'Creating your draft…'));
      const creation = stored('andbot-join-create-request') || { id: stored('andbot-join-create-id') || uid(), body: { name: $('name').value.trim(), node, lang: language } };
      stored('andbot-join-create-id', creation.id); stored('andbot-join-create-request', creation);
      const result = await requestJSON('/join/api/draft', { method: 'POST', headers: { 'content-type': 'application/json', 'x-operation-id': creation.id }, body: JSON.stringify(creation.body) }, { fetchImpl, timeout: 30000 });
      if (!result.id || !result.token) throw new ApiError('invalid_response');
      draft = result; savedName = creation.body.name; stored('andbot-join', draft); stored('andbot-join-create-id', null); stored('andbot-join-create-request', null);
      text('name-status', t('草稿已创建', 'Draft created'));
      return draft;
    });
  }
  const hasLocalUpload = () => uploadJobs.some(job => ['registering', 'queued', 'uploading', 'checking', 'failed', 'needs_file'].includes(job.status));
  const blocked = () => returningHome || ownerMode || identityLoading || identityError || loading || eventLoading || eventBlocked || uncertain || connectionError || flights.size > 0;
  const canRecoverDuringUpload = () => !returningHome && !ownerMode && !identityLoading && !identityError && flights.has('files') && flights.size === 1 && !loading && !uncertain && !connectionError && policy().replace;
  function canSubmit() { return !blocked() && policy().submit && !hasLocalUpload(); }
  async function perform(key, label, task) {
    return flights.run(key, async () => {
      notice(label);
      try { return await task(); }
      catch (error) {
        notice(errorMessage(error), { error: true, retry: () => poller.refresh() });
        return undefined;
      } finally { if (draft) await poller.refresh(); }
    });
  }
  function button(id, label, disabled, busy = false, reason = '') {
    const el = $(id); el.textContent = label; el.disabled = !!disabled;
    el.classList.toggle('is-busy', busy); el.setAttribute('aria-busy', String(busy)); el.title = disabled ? reason : '';
  }
  function observeCompletion(data) {
    const id = data.meta?.id || draft?.id || '', completed = ['completed', 'completed_with_warnings'].includes(phaseOf(data));
    if (id !== observedDraft) { completionTarget = null; verifiedIdentity = null; }
    else if (completed && !observedCompleted && draft?.id && data.meta?.build?.handle) {
      completionTarget = { draftId: draft.id, stateId: id, handle: data.meta.build.handle, buildId: data.meta.build.id || data.meta.build.started || '' };
    } else if (!completed) { completionTarget = null; verifiedIdentity = null; }
    observedDraft = id; observedCompleted = completed;
  }
  function maybeReturnHome() {
    if (!completionTarget || returningHome || destroyed) return;
    if (draft?.id !== completionTarget.draftId || server?.meta?.build?.handle !== completionTarget.handle) {
      completionTarget = null; verifiedIdentity = null; return;
    }
    if (identityLoading || identityError || eventLoading || !['completed', 'completed_with_warnings'].includes(phase())) return;
    if (!ownerMode && ((server.meta.id || draft.id) !== completionTarget.stateId || (server.meta.build.id || server.meta.build.started || '') !== completionTarget.buildId)) return;
    if (verifiedIdentity?.draftId !== completionTarget.draftId || verifiedIdentity.handle !== completionTarget.handle) return;
    returningHome = true; poller.stop(); clearTimeout(ownerTimer); controls();
    notice(t('bot 已创建，身份已确认，正在返回首页…', 'Your bot is ready and your identity is confirmed. Returning to the homepage…'));
    const code = (new URLSearchParams(win.location.search).get('c') || '').toUpperCase();
    win.location.replace(!personal && /^[A-Z0-9-]{4,16}$/.test(code) && !eventBlocked ? '/?c=' + encodeURIComponent(code) : '/');
  }
  function identityRestoreFailed(error) {
    if (!completionTarget || returningHome || destroyed || error.context !== identityGeneration) return;
    verifiedIdentity = null;
    const retryable = !['proof_used', 'identity_conflict'].includes(error.code);
    const message = retryable
      ? t('bot 已创建，浏览器身份核验未完成。请重试核验，成功后将返回首页。', 'Your bot is ready, but browser identity verification is incomplete. Retry verification to return to the homepage.')
      : t('bot 已创建，请先在“绑定已有 bot”中确认当前浏览器身份。', 'Your bot is ready. Confirm this browser on “Bind an existing bot” first.');
    notice([message, errorReference(error, zh)].filter(Boolean).join('\n'),
    { error: true, kind: 'identity', retry: retryable ? () => completionTarget && identity.retry(draft, server?.meta, identityGeneration) : null });
  }
  function controls() {
    const p = policy(), busy = blocked(), localUploads = hasLocalUpload(), frozen = ownerMode || ['confirming', 'building', 'completed', 'completed_with_warnings', 'failed', 'deleted'].includes(phase());
    const footer = footerOf(server, zh);
    const reason = returningHome ? t('身份已确认，正在返回首页', 'Identity confirmed. Returning to the homepage')
      : identityLoading ? t('正在核对绑定身份并加载资料', 'Checking your identity and loading material')
      : identityError ? t('绑定资料尚未同步，请重新连接', 'Bound material is not synchronized. Reconnect first')
      : ownerMode ? t('已按绑定身份加载资料，当前只读展示', 'Material loaded for your bound identity; read-only')
      : loading ? t('正在恢复草稿', 'Restoring your draft')
      : eventLoading ? t('正在加载活动信息', 'Loading event information')
      : eventBlocked ? t('请重试加载活动，或选择不加入活动继续', 'Retry loading the event, or continue without an event')
      : uncertain ? t('正在核对后端结果，请勿重复提交', 'Checking the server result; do not submit again')
      : connectionError ? t('连接异常，请先重新连接', 'Connection interrupted. Reconnect first')
      : flights.has('files') ? t('当前上传批次尚未完成', 'The current upload batch is unfinished')
      : flights.has('scan') ? t('正在扫描文件夹', 'Scanning the folder')
      : flights.has('name') ? t('正在保存名字', 'Saving your name')
      : flights.has('channels') ? t('正在准备发送入口', 'Preparing the sending links')
      : flights.size ? t('当前操作尚未完成，请等待', 'The current operation is unfinished. Please wait')
      : localUploads ? t('请先完成、重试或取消尚未完成的上传', 'Complete, retry or cancel unfinished uploads first')
      : frozen ? t('当前阶段已锁定材料，请先处理确认或构建状态', 'Material is locked during this stage. Resolve confirmation or building first')
      : phase() === 'processing' ? footer.text : t('当前阶段不支持此操作', 'This action is unavailable in the current stage');
    button('add-text', flights.has('text') ? t('正在提交…', 'Submitting…') : t('放进去', 'Add'), busy || !p.submit || localUploads, flights.has('text'), reason);
    button('add-links', flights.has('links') ? t('正在提交…', 'Submitting…') : t('放进去', 'Add'), busy || !p.submit || localUploads, flights.has('links'), reason);
    for (const [id, label] of [['pick-dir', t('选择文件夹', 'Choose a folder')], ['pick-files', t('选择文件', 'Choose files')]]) button(id, label, busy || !p.submit || localUploads, false, reason);
    $('name').disabled = busy || !p.edit;
    $('name').title = $('name').disabled ? reason : '';
    $('text').disabled = returningHome || frozen; $('links').disabled = returningHome || frozen;
    $('handle').disabled = busy || phase() === 'confirming' || !!server?.meta?.build;
    const handle = $('handle').value.trim().toLowerCase();
    const confirmReason = busy || localUploads ? reason : !p.confirm ? footer.text
      : !handle ? t('请先填写用户名', 'Enter a handle first')
      : !/^[a-z][a-z0-9-]{2,23}$/.test(handle) ? t('用户名格式无效，请按提示修改', 'The handle format is invalid. Follow the instructions')
      : handleResult.checking ? t('正在检查用户名，请等待', 'Checking the handle. Please wait')
      : handleResult.failed ? t('用户名检查失败，请重新检查', 'The handle check failed. Check it again')
      : !handleResult.free ? t('用户名尚未通过可用性检查', 'This handle has not passed the availability check') : '';
    button('confirm-btn', flights.has('confirm') ? t('正在确认…', 'Confirming…') : server?.meta?.confirm?.ready === false ? t('重试确认', 'Retry confirmation') : server?.meta?.confirm && Date.parse(server.meta.confirm.until) <= Date.now() ? t('重新获取验证码', 'Get a new code') : t('确认', 'Confirm'), busy || !p.confirm || !handleResult.free || handleResult.checking || localUploads, flights.has('confirm'), confirmReason);
    button('wipe', flights.has('wipe') ? t('正在删除…', 'Deleting…') : t('删除我放进来的全部内容', 'Delete everything I put in'), busy || !draft || !p.clear, flights.has('wipe'), ownerMode ? reason : !draft ? t('还没有草稿', 'There is no draft yet') : reason);
    button('cancel-confirm', t('返回修改材料', 'Return to editing'), busy || !p.cancelConfirmation, flights.has('cancel-confirm'), reason);
    $('cancel-confirm').hidden = !p.cancelConfirmation;
    button('retry-build', t('重试失败步骤', 'Retry failed steps'), busy || !p.retryBuild, flights.has('retry-build'), reason);
    $('retry-build').hidden = !p.retryBuild;
    $('reset-local').hidden = ownerMode || identityLoading || !!identityError || !([401, 403, 404, 410].includes(connectionError?.status) || ['expired', 'deleted'].includes(phase()));
    button('retry-send', t('重试获取发送入口', 'Retry sending links'), flights.has('channels'), flights.has('channels'));
    $('next-btn').hidden = ownerMode || footer.hidden;
    $('join-content').hidden = identityLoading || !!identityError;
    if (identityLoading || identityError) { text('h1', entryHeading); text('lede', entryDescription); }
    button('next-btn', flights.has('next') ? t('正在保存…', 'Saving…') : t('下一步', 'Next'), busy || footer.disabled || localUploads, flights.has('next'), busy || localUploads ? reason : footer.text);
    text('next-msg', returningHome ? t('已完成，正在返回首页…', 'Complete. Returning to the homepage…') : identityLoading ? t('正在核对绑定身份并加载资料…', 'Checking your bound identity and loading material…') : identityError ? t('绑定资料同步失败，请重试；不会创建新的 bot。', 'Could not load your bound material. Retry; no new bot will be created.') : ownerMode ? t('已按绑定身份同步 · 只读展示', 'Synchronized from your bound identity · read-only') : uncertain ? t('正在核对后端结果，请勿重复提交', 'Checking the server result; do not submit again') : loading ? t('正在恢复材料…', 'Restoring your draft…') : eventLoading ? t('正在加载活动…', 'Loading the event…') : footer.text);
  }
  function create(tag, className, value) { const el = doc.createElement(tag); if (className) el.className = className; if (value !== undefined) el.textContent = value; return el; }
  function addAction(container, label, handler, disabled = false) {
    const el = create('button', 'btn ghost small', label); el.type = 'button'; el.disabled = disabled;
    el.addEventListener('click', handler); container.appendChild(el); return el;
  }
  function renderActivity() {
    const message = readingMessageOf(server, zh);
    if (!message) { $('activity-message').hidden = true; clearTimeout(activityTimer); return; }
    if (message.key === activityKey) return;
    activityKey = message.key; clearTimeout(activityTimer);
    text('activity', message.text); $('activity').hidden = false;
    $('activity-message').className = 'message ' + message.tone;
    $('activity-message').hidden = false;
    if (!message.persistent) activityTimer = setTimeout(() => { $('activity-message').hidden = true; }, 5000);
  }
  function renderItems() {
    const focused = doc.activeElement, focusId = focused?.id, selection = focused?.selectionStart;
    const box = $('items'); box.replaceChildren();
    const items = server?.items || [];
    if (!items.length) box.appendChild(create('div', 'empty', t('还没有材料。添加文字、文件或链接开始。', 'No material yet. Add text, files or links to begin.')));
    for (const item of [...items].reverse()) {
      const row = create('div', 'item'), icon = create('span', 'ic ' + item.kind, item.kind === 'text' ? 'T' : item.kind === 'link' ? '↗' : (item.path?.split('.').pop() || 'F').slice(0, 4).toUpperCase());
      const main = create('div', 'it-main'), actions = create('div', 'it-act');
      main.append(create('div', 'it-title', item.title || item.label || item.path || item.url || ''), create('div', 'it-sub', item.status === 'done' ? [noteOf(item), item.preview].filter(Boolean).join(' · ') : noteOf(item) || item.url || ''));
      const label = statusLabel(item.status, zh) + (item.status === 'done' ? t(` · ${item.chars || 0} 字`, ` · ${item.chars || 0} chars`) : '');
      main.appendChild(create('span', 'st ' + item.status, label));
      if (ownerMode && item.contentAvailable) renderOwnerContent(main, item);
      const busy = blocked() || rowBusy.has(item.iid), recoveryBusy = (blocked() && !canRecoverDuringUpload()) || rowBusy.has(item.iid), p = policy(), pending = pendingStatuses.has(item.status), failed = ['error', 'failed', 'upload_error'].includes(item.status);
      if (pending || failed) {
        if (p.replace) addAction(actions, t('取消此项', 'Cancel item'), () => itemAction(item, 'cancel'), recoveryBusy);
        if (failed && p.replace) {
          if (item.status !== 'upload_error') addAction(actions, t('重试', 'Retry'), () => itemAction(item, 'retry'), busy);
          addAction(actions, t('忽略', 'Ignore'), () => itemAction(item, 'ignore'), busy);
        }
        if (p.replace) {
          addAction(actions, t('换用文字', 'Replace with text'), () => { replacements.set(item.iid, replacements.get(item.iid) || ''); renderItems(); }, recoveryBusy);
          if (replacements.has(item.iid)) {
            const replacement = create('textarea'); replacement.id = 'replacement-' + item.iid; replacement.value = replacements.get(item.iid); replacement.placeholder = t('粘贴替代材料', 'Paste replacement material');
            replacement.addEventListener('input', () => replacements.set(item.iid, replacement.value)); main.appendChild(replacement);
            addAction(main, t('提交替代文字', 'Submit replacement'), () => itemAction(item, 'replace', { text: replacements.get(item.iid) }), recoveryBusy);
          }
        }
      }
      if (p.edit) {
        addAction(actions, t('移除', 'Remove'), () => itemAction(item, 'delete'), busy);
        if (item.kind !== 'text') addAction(actions, item.role === 'about' ? t('别人写我的', 'About me') : t('我写的', 'By me'), () => itemAction(item, 'role', { role: item.role === 'about' ? 'self' : 'about' }), busy);
      }
      row.setAttribute('aria-busy', String(rowBusy.has(item.iid))); row.append(icon, main, actions); box.appendChild(row);
    }
    if (focusId?.startsWith('replacement-') && $(focusId)) { $(focusId).focus(); $(focusId).setSelectionRange(selection, selection); }
    const activity = activityOf(server), chars = server?.sum?.chars || 0;
    text('sum', t(`读完 ${activity.done}/${activity.total} 项 · 共 ${chars} 字`, `${activity.done}/${activity.total} read · ${chars} chars`));
    const completed = ['completed', 'completed_with_warnings'].includes(phase());
    if (completed !== materialCompleted) $('materials').open = !completed;
    materialCompleted = completed;
    renderActivity();
  }
  function ownerContentKey(item) { return `${server?.meta?.id || ''}:${server?.meta?.build?.id || ''}:${server?.meta?.handle || server?.meta?.build?.handle || ''}:${item.iid}:${item.version || 1}`; }
  function renderOwnerContent(main, item) {
    const key = ownerContentKey(item), details = create('details', 'help material-content'), summary = create('summary', '', t('查看录入内容', 'View submitted content'));
    const content = create('pre', 'material-text'), status = create('div', 'hint'); status.setAttribute('role', 'status');
    details.append(summary, status, content); details.open = ownerContentOpen.has(key);
    async function load() {
      if (!ownerMode || identityLoading || identityError || ownerContentKey(item) !== key) return;
      const cached = ownerContents.get(key);
      if (cached?.state === 'done') { content.textContent = cached.content; status.textContent = ''; return; }
      if (cached?.state === 'loading') return;
      const generation = identityGeneration;
      ownerContents.set(key, { state: 'loading' });
      status.textContent = t('正在加载录入内容…', 'Loading submitted content…'); details.setAttribute('aria-busy', 'true');
      try {
        const result = await requestJSON('/api/identity/onboarding/content?iid=' + encodeURIComponent(item.iid), { credentials: 'same-origin', cache: 'no-store' }, { fetchImpl });
        if (destroyed || generation !== identityGeneration || !ownerMode) return;
        if (!result.ok || result.iid !== item.iid || typeof result.content !== 'string') throw new ApiError('invalid_response');
        ownerContents.set(key, { state: 'done', content: result.content }); content.textContent = result.content; status.textContent = '';
      } catch (error) {
        if (destroyed || generation !== identityGeneration || !ownerMode) return;
        ownerContents.delete(key);
        if ([401, 403].includes(error.status)) { await refreshView(); return; }
        status.textContent = t('内容加载失败，请重试。', 'Content failed to load. Retry.');
        addAction(status, t('重新加载内容', 'Reload content'), load);
      } finally { details.setAttribute('aria-busy', 'false'); }
    }
    details.addEventListener('toggle', () => {
      if (details.open) { ownerContentOpen.add(key); load(); } else ownerContentOpen.delete(key);
    });
    const cached = ownerContents.get(key);
    if (cached?.state === 'done') content.textContent = cached.content;
    else if (details.open) load();
    main.appendChild(details);
  }
  async function itemAction(item, action, body) {
    if ((blocked() && !(['cancel', 'replace'].includes(action) && canRecoverDuringUpload())) || rowBusy.has(item.iid)) return;
    if (action === 'replace' && !body.text?.trim()) return notice(t('请先填写替代文字。', 'Enter replacement text first.'), { error: true });
    rowBusy.add(item.iid); renderItems();
    await perform('item-' + item.iid, t('正在更新材料…', 'Updating material…'), async () => {
      const route = '/item/' + item.iid;
      await write(action === 'role' || action === 'delete' ? route : route + '/' + action, { method: action === 'delete' ? 'DELETE' : action === 'role' ? 'PATCH' : 'POST', body });
      replacements.delete(item.iid); notice(t('材料已更新', 'Material updated'));
    });
    rowBusy.delete(item.iid); renderItems();
  }
  function renderUploads() {
    if (ownerMode) { $('up-status').hidden = true; $('upload-list').replaceChildren(); controls(); return; }
    const counts = uploadCounts(uploadJobs), box = $('upload-list'); box.replaceChildren();
    $('up-status').hidden = !counts.total && !skippedFiles;
    const concurrency = Math.min(3, Number(server?.capabilities?.uploadConcurrency) || 3);
    text('up-status', t(`并行上传 ${counts.active}/${concurrency} · 排队 ${counts.queued} · 成功 ${counts.success} · 失败 ${counts.failed} · 取消 ${counts.cancelled} · 跳过 ${skippedFiles}`, `Parallel uploads ${counts.active}/${concurrency} · queued ${counts.queued} · succeeded ${counts.success} · failed ${counts.failed} · cancelled ${counts.cancelled} · skipped ${skippedFiles}`));
    for (const job of uploadJobs) {
      const item = server?.items?.find(item => item.uploadId === job.uploadId);
      const completedLabel = item?.status === 'done' ? t('上传并读取完成', 'Uploaded and read') : t('上传成功，等待读取结果', 'Uploaded; see reading result below');
      const row = create('div', 'upload-row'); row.append(create('span', '', job.path), create('span', 'hint', job.status === 'done' ? completedLabel : job.status === 'failed' ? t('上传失败', 'Upload failed') : statusLabel(job.status, zh)));
      if (job.error) row.appendChild(create('span', 'hint error-text', job.error));
      if (['failed', 'needs_file'].includes(job.status)) addAction(row, job.file ? t('重试上传', 'Retry upload') : t('重新选择文件', 'Choose file again'), () => job.file ? retryUpload(job) : $('in-files').click(), blocked());
      box.appendChild(row);
    }
    if (!identityLoading && !identityError) persistUploads(); controls();
  }
  function applyState(data, { owner = false } = {}) {
    if (ownerMode !== owner || destroyed) return;
    if (!data || !Array.isArray(data.items)) return;
    const sameDraft = !!server && (server.meta?.id || draft?.id) === (data.meta?.id || draft?.id);
    if (sameDraft && server.revision !== undefined && data.revision !== undefined && data.revision < server.revision) return;
    if (sameDraft && data.revision === server.revision && Number.isSafeInteger(server.stateSeq) && Number.isSafeInteger(data.stateSeq) && data.stateSeq < server.stateSeq) return;
    if (!owner) observeCompletion(data);
    server = data; loading = false; connectionError = null;
    const resumedConfirmation = !owner && !openConfirm && phase() === 'ready' && !data.meta?.confirm && restoreConfirmation();
    if (ownerMode) { $('name').value = data.meta?.name || ''; text('name-status', t('已从绑定的 bot 加载 · 只读', 'Loaded from your bound bot · read-only')); }
    else if (!restoredName) { if (!nameDirty && data.meta?.name) $('name').value = data.meta.name; savedName = data.meta?.name || ''; restoredName = true; }
    else if (!nameDirty && data.meta?.nameSource && data.meta.name !== savedName) { $('name').value = data.meta.name || ''; savedName = data.meta.name || ''; }
    if (!nameDirty && data.meta?.nameSource === 'suggested') text('name-status', t('AI 已根据材料选择名字', 'AI selected a name from your material'));
    else if (!nameDirty && data.meta?.nameSource === 'handle') text('name-status', t('材料中未找到明确名字，暂用你选择的用户名', 'No clear name was found; using your chosen handle'));
    for (const job of ownerMode ? [] : uploadJobs) {
      const item = data.items.find(item => item.uploadId && item.uploadId === job.uploadId);
      if (item) job.iid = item.iid;
      if (['deleted', 'expired'].includes(data.phase) || (!item && job.iid) || (item && ['cancelled', 'ignored', 'deleted'].includes(item.status))) { job.status = 'cancelled'; job.error = ''; }
      else if (item && (item.status === 'upload_error' || item.uploadState === 'failed')) { job.status = job.file ? 'failed' : 'needs_file'; job.error = noteOf(item) || t('上传失败，请重试。', 'Upload failed. Please retry.'); }
      else if (item && (item.uploadState === 'committed' || (!item.uploadState && ['queued', 'reading', 'waiting', 'done', 'error', 'skipped'].includes(item.status)))) { job.status = 'done'; job.error = ''; }
    }
    renderItems(); renderConfirmation(); renderUploads(); controls(); maybeReturnHome();
    if (resumedConfirmation) {
      checkHandle();
      $('confirm').scrollIntoView({ block: 'center' });
    }
  }
  const poller = createPoller({
    read: async () => {
      const generation = identityGeneration;
      const data = await get();
      return { data, generation };
    },
    onData: async ({ data, generation }) => {
      if (ownerMode || identityLoading || identityError || generation !== identityGeneration || destroyed) return;
      const hadConnectionError = !!connectionError;
      applyState(data); await reconcileOperations(); await reconcileUploads();
      if (connectionError) connectionError = null;
      if (hadConnectionError && noticeKind === 'connection') notice(t('连接已恢复，已同步最新状态。', 'Connection restored. The latest state is synchronized.'));
      controls();
    },
    onError: error => {
      if (ownerMode || identityLoading || identityError || destroyed) return;
      connectionError = error;
      notice(t('同步暂时失败，任务不会重复提交。', 'Synchronization failed; tasks will not be submitted again.') + ' ' + errorMessage(error), { error: true, kind: 'connection', retry: () => poller.refresh() }); controls();
    },
    active: () => !ownerMode && !identityLoading && !identityError && !!draft && (['processing', 'confirming', 'building'].includes(phase()) || uncertain || flights.size > 0 || hasLocalUpload()),
  });
  async function saveName() {
    clearTimeout(nameTimer);
    if (!draft || ownerMode || identityLoading || identityError) return;
    if ($('name').value.trim() === savedName) {
      nameDirty = false;
      text('name-status', savedName ? t('已保存', 'Saved') : t('已留空，将在确认时由 AI 选择名字', 'Left empty; AI will choose a name at confirmation'));
      return;
    }
    return flights.run('name', async () => {
      while ($('name').value.trim() !== savedName) {
        const value = $('name').value.trim(); text('name-status', t('保存中…', 'Saving…'));
        await write('', { method: 'PATCH', body: { name: value } }); savedName = value;
      }
      nameDirty = false; text('name-status', t('已保存', 'Saved'));
    });
  }
  async function submit(kind) {
    if (!canSubmit()) return;
    const input = $(kind), snapshot = input.value;
    const value = snapshot.trim(); if (!value) return notice(t('请先填写内容。', 'Enter some content first.'), { error: true });
    if (kind === 'text' && value.length > 200000) return notice(errorMessage(new ApiError('too_long')), { error: true });
    const links = kind === 'links' ? value.split(/[\s,，]+/).filter(Boolean) : null;
    if (links && links.some(link => { try { const u = new URL(/^https?:\/\//i.test(link) ? link : 'https://' + link); return !/^https?:$/.test(u.protocol) || !u.hostname.includes('.'); } catch { return true; } })) return notice(t('请填写有效的网址，一行一个。', 'Enter valid URLs, one per line.'), { error: true });
    await perform(kind, t('正在提交材料…', 'Submitting material…'), async () => {
      await ensure(); await saveName();
      await write('/' + kind, { body: kind === 'text' ? { text: value } : { links }, input: { id: kind, value: snapshot } });
      if (input.value === snapshot) input.value = '';
      notice(t('材料已提交，后端正在排队读取。', 'Material submitted. The server is reading it in order.'));
    });
  }
  async function uploadFile(job) {
    if (!job.file) throw new ApiError('needs_file', t('请重新选择这个文件。', 'Choose this file again.'));
    const url = base() + '/file?uploadId=' + encodeURIComponent(job.uploadId) + '&batchId=' + encodeURIComponent(job.batchId) + '&path=' + encodeURIComponent(job.path) + (job.shot ? '&shot=1' : '');
    try {
      await requestJSON(url, { method: 'PUT', headers: { ...headers(), 'x-operation-id': job.uploadId, 'content-type': job.type || 'application/octet-stream' }, body: job.file }, { fetchImpl, timeout: 120000 });
    } catch (error) {
      if (error.uncertain) {
        notice(errorMessage(error), { error: true });
        try {
          const found = await get('/operation/' + job.uploadId);
          if (found.status === 'done') return;
          if (found.status === 'pending') throw new ApiError('operation_pending', t('正在核对上传结果，请勿重复提交。', 'Checking the upload result. Do not submit again.'), { uncertain: true, requestId: error.requestId });
          error.uncertain = false;
        } catch (lookupError) {
          if (lookupError.status === 404) error.uncertain = false;
          else throw new ApiError('operation_pending', t('正在核对上传结果，请等待恢复连接。', 'Checking the upload result. Wait for the connection to recover.'), { uncertain: true, requestId: lookupError.requestId || error.requestId });
        }
      }
      throw new ApiError(error.code, errorMessage(error), { uncertain: !!error.uncertain, requestId: error.requestId });
    }
  }
  async function pumpUploads() {
    const concurrency = Math.min(3, Number(server?.capabilities?.uploadConcurrency) || 3);
    await runUploads(uploadJobs, concurrency, uploadFile, () => { renderUploads(); if (draft) poller.refresh(); });
  }
  async function retryUpload(job) {
    if (blocked() || !job.file) return;
    job.status = 'queued'; job.error = '';
    await perform('files', t('正在重试失败文件…', 'Retrying failed uploads…'), async () => { await ensureBatchRegistered(); await pumpUploads(); });
    renderUploads();
  }
  async function upload(list) {
    const missing = uploadJobs.filter(job => ['needs_file', 'failed'].includes(job.status) && !job.file);
    if (missing.length && !blocked()) {
      for (const entry of list) {
        const job = missing.find(job => job.path === (entry.path || entry.file.name) && job.size === entry.file.size);
        if (job) { job.file = entry.file; job.status = 'queued'; job.error = ''; }
      }
      await perform('files', t('正在恢复上传…', 'Resuming uploads…'), async () => { await ensureBatchRegistered(); await pumpUploads(); }); renderUploads(); return;
    }
    if (!canSubmit()) return;
    const filtered = filterFiles(list, (server?.items || []).filter(item => item.kind === 'file' && SHOT.test(item.path || '')).length);
    skippedFiles = filtered.skipped;
    if (!filtered.files.length) { renderUploads(); return notice(t('没有可上传的文件，已跳过空文件、过大或不支持的类型。', 'No uploadable files. Empty, oversized or unsupported files were skipped.'), { error: true }); }
    await perform('files', t('正在登记上传批次…', 'Registering this upload batch…'), async () => {
      await ensure(); await saveName();
      uploadJobs = filtered.files.map(entry => ({ ...entry, clientId: uid(), size: entry.file.size, type: entry.file.type, status: 'registering' }));
      renderUploads(); await ensureBatchRegistered();
      renderUploads(); await pumpUploads();
      const counts = uploadCounts(uploadJobs);
      notice(counts.failed ? t(`上传结束：成功 ${counts.success} 个，失败 ${counts.failed} 个。请重试失败项。`, `Uploads finished: ${counts.success} succeeded, ${counts.failed} failed. Retry the failed items.`) : t('文件上传完成，后端将按顺序读取。', 'Files uploaded. The server will read them in order.'), { error: !!counts.failed });
    });
    renderUploads();
  }
  async function ensureBatchRegistered() {
    if (!uploadJobs.some(job => !job.uploadId)) return;
    try {
      const batch = await write('/batch', { body: { files: uploadJobs.map(({ clientId, path, size, type, shot }) => ({ clientId, path, size, type, shot })) } });
      installBatch(batch);
    } catch (error) {
      for (const job of uploadJobs) if (!job.uploadId) { job.status = uncertain ? 'checking' : job.file ? 'failed' : 'needs_file'; job.error = errorMessage(error); }
      renderUploads(); throw error;
    }
  }
  async function walk(entry, prefix, out) {
    if (entry.isFile) return new Promise((resolve, reject) => entry.file(file => { out.push({ file, path: prefix + file.name }); resolve(); }, reject));
    if (!entry.isDirectory || SKIP_DIR.test(prefix + entry.name + '/')) return;
    const reader = entry.createReader();
    while (true) {
      const entries = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
      if (!entries.length) break;
      for (const child of entries) await walk(child, prefix + entry.name + '/', out);
    }
  }
  async function dropped(event) {
    if (!canSubmit()) return;
    const out = [];
    await perform('scan', t('正在扫描文件夹，请等待扫描完成…', 'Scanning the folder. Please wait…'), async () => {
      const items = [...event.dataTransfer.items || []];
      if (items[0]?.webkitGetAsEntry) for (const item of items) { const entry = item.webkitGetAsEntry(); if (entry) await walk(entry, '', out); }
      else for (const file of event.dataTransfer.files) out.push({ file, path: file.name });
    });
    if (out.length) await upload(out);
  }
  function suggestHandle() {
    for (const item of server?.items || []) {
      const match = String(item.url || '').match(/(?:github\.com\/|(?:x|twitter)\.com\/)([\w-]+)\/?$/i);
      if (match) return match[1].toLowerCase().slice(0, 24);
    }
    const result = $('name').value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '').slice(0, 24);
    return /^[a-z][a-z0-9-]{2,23}$/.test(result) ? result : '';
  }
  async function checkHandle() {
    clearTimeout(handleTimer); const sequence = ++handleSequence, handle = $('handle').value.trim().toLowerCase();
    handleResult = { handle, free: false, checking: false }; controls();
    if (!handle) { text('h-status', ''); return; }
    if (!/^[a-z][a-z0-9-]{2,23}$/.test(handle)) return text('h-status', t('用 3–24 个小写字母、数字或短横线，字母开头。', 'Use 3–24 lowercase letters, digits or dashes, starting with a letter.'));
    handleResult.checking = true; text('h-status', t('正在检查用户名…', 'Checking this handle…')); controls();
    handleTimer = setTimeout(async () => {
      try {
        const result = await requestJSON('/join/api/handle/' + handle, {}, { fetchImpl });
        if (sequence !== handleSequence || $('handle').value.trim().toLowerCase() !== handle) return;
        handleResult = { handle, free: !!result.free, checking: false };
        text('h-status', result.free ? t('@' + handle + ' 可以用', '@' + handle + ' is available') : t('这个用户名已被使用，请换一个。', 'This handle is taken. Choose another.'));
      } catch (error) {
        if (sequence !== handleSequence) return;
        handleResult = { handle, free: false, checking: false, failed: true }; text('h-status', t('检查失败，请重新输入或稍后重试。', 'Could not check this handle. Edit it or retry shortly.'));
      } finally { controls(); }
    }, 350);
  }
  async function loadChannels(code) {
    if (channelsCode === code && !flights.has('channels')) return;
    if (flights.has('channels')) return;
    channelsCode = code;
    await flights.run('channels', async () => {
      text('send-status', t('正在准备发送入口…', 'Preparing the sending links…'));
      const results = await Promise.allSettled(['sms', 'whatsapp'].map(async channel => {
        const result = await requestJSON('/api/optin?channel=' + channel + '&code=' + encodeURIComponent(code) + '&lang=' + encodeURIComponent(language), {}, { fetchImpl });
        if (!/^\+?\d{7,16}$/.test(result.phone || '')) throw new ApiError('invalid_response');
        if (server?.meta?.confirm?.code !== code || server.meta.confirm.ready === false) return;
        const el = $(channel === 'sms' ? 'c-sms' : 'c-wa'), body = result.body || "I'm in! " + code;
        el.href = channel === 'sms' ? 'sms:' + result.phone + (/iPhone|iPad|iPod/.test(nav.userAgent) ? '&' : '?') + 'body=' + encodeURIComponent(body) : 'https://wa.me/' + result.phone.replace(/\D/g, '') + '?text=' + encodeURIComponent(body);
        el.removeAttribute('aria-disabled');
      }));
      if (server?.meta?.confirm?.code !== code || server.meta.confirm.ready === false) return;
      if (server.meta.confirm.web && results.every(result => result.status === 'rejected' && result.reason?.code === 'channel_not_configured')) {
        unavailableChannels = code;
        $('reach').hidden = true;
        $('retry-send').hidden = true;
        text('send-status', '');
        return;
      }
      const failed = results.some(result => result.status === 'rejected');
      text('send-status', failed ? t('部分发送入口获取失败，可以单独重试。', 'Some sending links failed to load. Retry them below.') : t('用自己的手机发送消息后，页面会自动继续。', 'Send the message from your phone. This page will continue automatically.'));
      $('retry-send').hidden = !failed;
    });
  }
  function renderConfirmation() {
    const p = phase(), meta = server?.meta || {}, build = meta.build;
    if (completionTarget && draft?.id !== completionTarget.draftId) { completionTarget = null; verifiedIdentity = null; }
    if (!ownerMode && !identityLoading && !identityError) identity.restore(draft, meta, identityGeneration);
    const completed = ['completed', 'completed_with_warnings'].includes(p);
    const layout = $('join-content'), entry = $('entry'), result = $('confirm');
    const draftId = meta.id || draft?.id || '';
    const prioritizeResult = completed && (displayCompleted === false || displayDraft !== draftId);
    layout.setAttribute('data-phase', p);
    $('entry-summary').hidden = !completed;
    entry.classList.toggle('is-completed', completed);
    if (displayCompleted !== completed || displayDraft !== draftId) {
      entry.open = !completed;
      const first = completed ? result : entry;
      if (layout.firstElementChild !== first) layout.insertBefore(first, layout.firstElementChild);
      displayCompleted = completed; displayDraft = draftId;
    }
    const username = build?.handle || meta.handle || meta.name || '';
    text('h1', completed ? (username ? t('HI，', 'HI, ') + username : 'HI') : entryHeading);
    text('lede', completed ? personal ? t('打开聊天，或把 Agent 的链接分享给认识的人。你可以在设置里管理资料权限。', 'Open the chat or share your agent link with someone you know. Manage material access in Settings.') : t('绑定你常用的 IM 工具，在聊天中检索资料、向你的 bot 提问。', 'Connect your preferred IM app to search your material and ask your bot questions in chat.') : entryDescription);
    $('confirm').hidden = !(openConfirm || meta.confirm || ['confirming', 'building', 'completed', 'completed_with_warnings', 'failed'].includes(p));
    text('t-confirm', p === 'completed' ? t('你的 bot 已创建', 'Your bot is ready')
      : p === 'completed_with_warnings' ? t('创建结果与待处理项', 'Result and remaining items')
      : p === 'failed' ? t('创建未完成，请处理失败步骤', 'Resolve the failed build steps')
      : build ? t('正在创建你的 bot', 'Building your bot') : t('确认是你本人', 'Confirm it is you'));
    const accounts = linkedAccountsOf(server), accountList = $('linked-accounts-list');
    $('linked-accounts').hidden = !accounts.length;
    accountList.replaceChildren();
    for (const account of accounts) {
      const link = create('a', 'social-account'); link.href = account.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label', t('已关联 ', 'Linked ') + account.label + ' · ' + account.url);
      const icon = create('span', 'social-icon'), image = create('img');
      image.src = './icons/' + account.id + '.svg'; image.alt = ''; image.width = 24; image.height = 24;
      const check = create('span', 'social-check', '✓'); check.setAttribute('aria-hidden', 'true');
      icon.append(image, check);
      const label = create('span', 'social-label'); label.append(create('span', '', account.label), create('small', '', t('已关联', 'Linked')));
      link.append(icon, label); accountList.appendChild(link);
    }
    $('pick').hidden = p === 'confirming' || !!build || manualConfirmation;
    if (!$('pick').hidden && !$('handle').value && meta.handle) { $('handle').value = meta.handle; checkHandle(); }
    $('confirm-out').hidden = !!build || (!meta.confirm && !manualConfirmation);
    if (manualConfirmation) { text('confirm-message', t('用户名已保留，等待运营确认。你可以返回修改材料。', 'Your handle is held, awaiting team confirmation. You can return to edit your material.')); }
    if (meta.confirm && !build) {
      const expired = Date.parse(meta.confirm.until) <= Date.now(), ready = meta.confirm.ready !== false;
      $('confirm-web').hidden = !meta.confirm.web || !ready || expired;
      $('confirm-out').hidden = false;
      text('confirm-message', !ready ? t('确认信息未保存，请重试确认。', 'The confirmation details were not saved. Retry confirmation.') : expired ? t('验证码已过期，请重新确认生成新码。', 'This code expired. Confirm again to receive a new code.') : t('用自己的手机发送这条消息，验证码：', 'Send this from your phone. Verification code:'));
      text('confirm-code', ready ? meta.confirm.code || '' : '');
      text('confirm-until', ready && meta.confirm.until ? t('有效期至：', 'Valid until: ') + new Date(meta.confirm.until).toLocaleString(zh ? 'zh-CN' : 'en') : '');
      $('reach').hidden = !ready || expired || !!build || unavailableChannels === meta.confirm.code;
      if (meta.confirm.web && ready && !expired) text('confirm-message', t('用当前网页账号确认后，你就可以用它管理这个 bot。', 'Confirm with this browser account to manage your bot.'));
      if (!ready) {
        channelsCode = ''; text('send-status', ''); $('retry-send').hidden = true;
        for (const id of ['c-sms', 'c-wa']) { $(id).removeAttribute('href'); $(id).setAttribute('aria-disabled', 'true'); }
      }
      if (ready && !expired && !build && channelsCode !== meta.confirm.code) {
        for (const id of ['c-sms', 'c-wa']) { $(id).removeAttribute('href'); $(id).setAttribute('aria-disabled', 'true'); }
        loadChannels(meta.confirm.code).catch(error => notice(errorMessage(error), { error: true }));
      }
    }
    $('build').hidden = !build;
    if (build) {
      const box = $('build'); box.replaceChildren();
      const label = p === 'completed' ? t('建好了：@', 'Done: @') : p === 'completed_with_warnings' ? t('已完成，但有项目未完成：@', 'Completed with warnings: @') : p === 'failed' ? t('构建失败：@', 'Build failed: @') : t('已经确认，正在创建 @', 'Confirmed. Building @');
      box.appendChild(create('p', '', label + (build.handle || meta.handle || '')));
      const steps = create('div', 'steps');
      for (const [key, labels] of Object.entries(STEPS)) {
        if (build.steps?.[key] === 'skipped') continue;
        const status = build.steps?.[key] || 'pending', row = create('div', 'step ' + status);
        const label = key === 'owner' && build.channel === 'web' ? t('绑定网页账号', 'Link browser account') : labels[zh ? 0 : 1];
        const main = create('span'); main.append(create('span', '', label), create('small', '', build.notes?.[key] || ''));
        row.append(create('span', 'dot', status === 'done' ? '✓' : status === 'error' || status === 'failed' ? '!' : ''), main); steps.appendChild(row);
      }
      box.appendChild(steps);
    }
    if (prioritizeResult) result.scrollIntoView({ behavior: 'smooth', block: 'start' });
    controls();
  }
  function on(id, event, callback) { $(id).addEventListener(event, (...args) => Promise.resolve().then(() => callback(...args)).catch(error => notice(errorMessage(error), { error: true, retry: () => poller.refresh() }))); }
  function localize() {
    if (zh) return;
    doc.documentElement.lang = 'en'; doc.title = 'and.bot · Put yourself in';
    text('binding-link', 'Already have a bot? Bind it to this browser');
    $('dismiss-activity').setAttribute('aria-label', 'Dismiss task message');
    const labels = { h1: 'Put yourself into and.bot', lede: 'The text, folders and links you add become your bot’s material. Nothing appears in the network until you confirm it is you.', 'l-name': 'Your name', 't-text': 'Text', 's-text': 'about you', 't-files': 'A folder or files', 's-files': 'papers, CV, slides, writing', 'drop-t': 'Drop a folder or files here', 'h-files': 'PDF, Word, Markdown, spreadsheets, web files and exported archives are supported. Up to 25 MB per file. Hidden files, .git and node_modules are skipped.', 't-links': 'Your main links', 's-links': 'one per line', 'h-links': 'Add your own profile or public documents. If a site cannot be read, paste its text or replace it with a screenshot.', 't-list': 'Your material', 't-confirm': 'Confirm it is you', 'p-confirm': 'Choose a handle. Once your identity is confirmed, and.bot builds your bot from the material above.', 'retry-action': 'Reconnect / retry', 'retry-send': 'Retry sending links', 'continue-event': 'Continue without an event', 'reset-local': 'Reset the expired local connection' };
    for (const [id, label] of Object.entries(labels)) text(id, label);
    $('name').placeholder = 'Optional — AI will choose a name from your material'; $('text').placeholder = 'Introduce yourself or paste your writing…'; $('links').placeholder = 'Your homepage, GitHub, LinkedIn, blog…'; $('handle').placeholder = 'e.g. mingli';
    text('privacy-note', 'This is only used to build your bot, shown by your rules. Unconfirmed drafts are deleted after 7 days.');
  }
  function wire() {
    localize();
    if (personal) {
      text('h1', t('创建你的个人 Agent', 'Create your personal agent'));
      if (!zh) {
        text('lede', 'Upload material so your agent can answer questions according to your access settings.');
        text('p-confirm', 'Choose a handle. After confirming, you can chat with your agent and share its link with someone you know.');
      }
    }
    entryHeading = $('h1').textContent; entryDescription = $('lede').textContent;
    on('dismiss-activity', 'click', () => { $('activity-message').hidden = true; clearTimeout(activityTimer); });
    if (/iPhone|iPad|iPod/.test(nav.userAgent) || !('webkitdirectory' in doc.createElement('input'))) $('pick-dir').hidden = true;
    on('add-text', 'click', () => submit('text')); on('add-links', 'click', () => submit('links'));
    $('name').addEventListener('input', () => {
      nameDirty = true; clearTimeout(nameTimer); text('name-status', t('尚未保存', 'Not saved yet'));
      if (draft) nameTimer = setTimeout(() => saveName().catch(error => { text('name-status', t('保存失败', 'Save failed')); notice(errorMessage(error), { error: true, retry: saveName }); }), 600);
    });
    on('handle', 'input', () => {
      if (openConfirm && phase() === 'ready' && !server?.meta?.confirm) rememberConfirmation(true);
      return checkHandle();
    });
    on('next-btn', 'click', async () => {
      if (blocked() || !policy().confirm || hasLocalUpload()) return;
      await perform('next', t('正在保存资料…', 'Saving your information…'), async () => {
        await saveName(); openConfirm = true;
        if (!$('handle').value) $('handle').value = server?.meta?.handle || suggestHandle();
        rememberConfirmation(true);
        renderConfirmation(); checkHandle(); $('confirm').scrollIntoView({ behavior: 'smooth', block: 'center' }); notice('');
      });
    });
    on('confirm-btn', 'click', async () => {
      const handle = $('handle').value.trim().toLowerCase();
      if (blocked() || !policy().confirm || !handleResult.free || handleResult.handle !== handle || handleResult.checking) return;
      await perform('confirm', $('name').value.trim() ? t('正在确认用户名并生成验证码…', 'Confirming your handle and preparing verification…') : t('AI 正在汇总材料并选择名字，随后生成验证码…', 'AI is reviewing your material and choosing a name before verification…'), async () => {
        await saveName(); const result = await write('/confirm', { body: { handle } });
        rememberConfirmation(false); manualConfirmation = result.live === false; notice(t('确认请求已受理', 'Confirmation request accepted'));
      });
    });
    on('confirm-web', 'click', async () => {
      const code = server?.meta?.confirm?.code;
      if (blocked() || !server?.meta?.confirm?.web || !code) return;
      await perform('confirm-web', t('正在核对网页账号…', 'Checking your browser account…'), async () => {
        const session = await requestJSON('/api/identity/session', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-andbot-request': '1' }, body: '{}' }, { fetchImpl });
        if (!session.ok) throw new ApiError('session_required');
        await write('/confirm/web', { body: { code } });
      });
    });
    on('cancel-confirm', 'click', async () => {
      if (blocked() || !policy().cancelConfirmation) return;
      await perform('cancel-confirm', t('正在返回编辑状态…', 'Returning to editing…'), async () => { await write('/confirm/cancel'); manualConfirmation = false; channelsCode = ''; openConfirm = false; rememberConfirmation(false); notice(t('可以继续修改材料', 'You can edit your material again')); });
    });
    on('retry-build', 'click', async () => {
      if (blocked() || !policy().retryBuild) return;
      await perform('retry-build', t('正在恢复失败步骤…', 'Resuming failed steps…'), () => write('/build/retry'));
    });
    on('retry-send', 'click', () => { channelsCode = ''; return loadChannels(server?.meta?.confirm?.code); });
    on('retry-action', 'click', async () => { const retry = retryAction; if (!retry || $('retry-action').disabled) return; $('retry-action').disabled = true; try { await retry(); } finally { $('retry-action').disabled = false; } });
    on('continue-event', 'click', () => { eventBlocked = false; node = ''; $('continue-event').hidden = true; notice(t('将按无活动的个人草稿继续。', 'Continuing with a personal draft, without an event.')); controls(); });
    let resetArmed = false;
    on('reset-local', 'click', () => {
      if (!resetArmed) {
        resetArmed = true;
        notice(t('这只解除与旧草稿的本地关联，不会删除远端草稿。输入的文字和链接会保留。再次点击下方重置按钮继续。', 'This only disconnects the old draft locally; it does not delete the remote draft. Your text and links are preserved. Click reset again to continue.'), { error: true });
        return;
      }
      resetArmed = false; poller.stop(); draft = null; server = null; connectionError = null; uncertain = false; loading = false;
      operations.clear(); uploadJobs = []; openConfirm = false; manualConfirmation = false; channelsCode = ''; restoredName = false;
      rememberConfirmation(false);
      for (const key of ['andbot-join', 'andbot-join-uploads', 'andbot-join-operations', 'andbot-join-create-id', 'andbot-join-create-request']) stored(key, null);
      renderItems(); renderUploads(); renderConfirmation(); controls();
      notice(t('已解除旧草稿的本地关联。可以提交保留的输入创建新草稿。', 'The old local connection was reset. Submit your preserved input to create a new draft.'));
    });
    for (const [buttonId, inputId] of [['pick-dir', 'in-dir'], ['pick-files', 'in-files']]) on(buttonId, 'click', () => { if (canSubmit()) $(inputId).click(); });
    for (const id of ['in-dir', 'in-files']) on(id, 'change', async () => { const files = [...$(id).files].map(file => ({ file, path: file.webkitRelativePath || file.name })); $(id).value = ''; await upload(files); });
    for (const event of ['dragenter', 'dragover']) $('drop').addEventListener(event, ev => { ev.preventDefault(); if (canSubmit()) $('drop').classList.add('on'); });
    for (const event of ['dragleave', 'drop']) $('drop').addEventListener(event, ev => { ev.preventDefault(); $('drop').classList.remove('on'); });
    on('drop', 'drop', dropped);
    win.addEventListener('dragover', event => event.preventDefault()); win.addEventListener('drop', event => event.preventDefault());
    let wipeArmed = false, wipeTimer;
    on('wipe', 'click', async () => {
      if (blocked() || !draft || !policy().clear) return;
      if (!wipeArmed) { wipeArmed = true; text('wipe', t('再点一次，确认删除全部内容', 'Click again to delete everything')); wipeTimer = setTimeout(() => { wipeArmed = false; controls(); }, 4000); return; }
      clearTimeout(wipeTimer); wipeArmed = false;
      await perform('wipe', t('正在取消任务并删除材料…', 'Cancelling tasks and deleting material…'), async () => {
        await write('', { method: 'DELETE' });
        draft = null; server = null; uploadJobs = []; operations.clear(); poller.stop();
        stored('andbot-join', null); stored('andbot-join-uploads', null); stored('andbot-join-operations', null);
        rememberConfirmation(false);
        openConfirm = false; manualConfirmation = false; channelsCode = ''; text('name-status', ''); renderItems(); renderUploads(); renderConfirmation(); notice(t('材料已全部删除。', 'All material was deleted.'));
      });
    });
    win.addEventListener('online', () => { if (!destroyed) refreshView(); });
    win.addEventListener('storage', event => {
      if (event.key === 'andbot-join' && !destroyed) refreshView();
    });
    doc.addEventListener('visibilitychange', () => { if (!doc.hidden && !destroyed) refreshView(); });
  }
  async function loadEvent() {
    if (personal) return;
    const code = (new URLSearchParams(win.location.search).get('c') || '').toUpperCase();
    if (!/^[A-Z0-9-]{4,16}$/.test(code)) return;
    eventLoading = true; controls(); text('event', t('正在加载活动…', 'Loading event…'));
    try {
      const result = await requestJSON('/api/code/' + code, {}, { fetchImpl });
      if (!result.node) throw new ApiError('event_not_found', t('活动码无效。', 'The event code is invalid.'));
      node = result.node; eventBlocked = false; text('event', t('加入：', 'Joining: ') + (zh && result.name_cn ? result.name_cn : result.name));
      $('continue-event').hidden = true;
    } catch (error) { eventBlocked = true; notice(errorMessage(error), { error: true, retry: loadEvent }); $('continue-event').hidden = false; }
    finally { eventLoading = false; controls(); maybeReturnHome(); }
  }
  function clearOwnerDisplay() {
    ownerContents.clear(); ownerContentOpen.clear(); server = null; restoredName = false;
    $('name').value = ''; text('identity-status', '');
    renderItems(); renderUploads(); renderConfirmation(); controls();
  }
  async function loadBoundIdentity() {
    if (destroyed || returningHome) return;
    if (identityRequest) return identityRequest;
    identityLoading = true; identityError = null; clearTimeout(ownerTimer);
    for (const [key, value] of ownerContents) if (value.state === 'loading') ownerContents.delete(key);
    controls();
    const generation = ++identityGeneration;
    identityRequest = (async () => {
      try {
        const result = await requestJSON('/api/identity/onboarding', { credentials: 'same-origin', cache: 'no-store' }, { fetchImpl });
        if (destroyed || generation !== identityGeneration) return;
        if (!result.ok || !Array.isArray(result.state?.items) || !result.state.meta?.build) throw new ApiError('invalid_response');
        const changedOwner = !ownerMode || server?.meta?.id !== result.state.meta.id || server?.meta?.build?.id !== result.state.meta.build.id;
        ownerMode = true; identityLoading = false; loading = false; connectionError = null;
        if (completionTarget && result.state.meta.build.handle !== completionTarget.handle) { completionTarget = null; verifiedIdentity = null; }
        clearTimeout(nameTimer); clearTimeout(handleTimer); poller.stop();
        if (changedOwner) { ownerContents.clear(); ownerContentOpen.clear(); server = null; }
        applyState(result.state, { owner: true });
        text('identity-status', t('已按绑定身份加载 @', 'Loaded material for @') + (result.state.meta.build.handle || result.state.meta.handle || '') + t(' 的资料。', '.'));
        if (noticeKind === 'identity') notice('');
        ownerTimer = setTimeout(() => { if (!destroyed && !doc.hidden) refreshView(); }, 15000);
      } catch (error) {
        if (destroyed || generation !== identityGeneration) return;
        identityLoading = false;
        if (error.status === 401 && !ownerMode) { identityError = null; return; }
        identityError = error; completionTarget = null; verifiedIdentity = null;
        if (ownerMode) { clearOwnerDisplay(); poller.stop(); }
        const message = [401, 403].includes(error.status)
          ? t('绑定身份已失效，已隐藏原 bot 的资料。请到绑定页重新确认。', 'Your bound identity expired. Previous bot material is hidden. Reauthorize on the binding page.')
          : error.status === 404
          ? t('已绑定 bot，但暂未找到可恢复的录入资料。请重试或联系运营；不会创建新的 bot。', 'Your bot is bound, but its submitted material is unavailable. Retry or contact support; no new bot will be created.')
          : t('绑定资料加载失败，请检查网络并重新连接；不会创建新的 bot。', 'Bound material could not load. Check the connection and retry; no new bot will be created.');
        notice([message, errorReference(error, zh)].filter(Boolean).join('\n'), { error: true, kind: 'identity', retry: refreshView });
      } finally { identityRequest = null; if (!destroyed) controls(); }
    })();
    return identityRequest;
  }
  async function refreshView() {
    if (destroyed || returningHome) return;
    await loadBoundIdentity();
    if (!destroyed && !ownerMode && !identityError && draft) await poller.refresh();
    loading = false; controls();
  }
  async function start() {
    wire(); renderItems(); renderUploads(); renderConfirmation(); controls();
    await Promise.all([loadEvent(), refreshView()]);
    loading = false; controls();
    if (!ownerMode && uploadJobs.some(job => job.status === 'needs_file')) notice(t('有未完成的上传。请重新选择原文件，成功的文件不会重复上传。', 'Some uploads are unfinished. Choose the original files again; successful files will not be uploaded twice.'), { error: true });
  }
  return { start, destroy() { destroyed = true; identityGeneration++; clearTimeout(ownerTimer); identity.destroy(); poller.stop(); clearTimeout(nameTimer); clearTimeout(handleTimer); clearTimeout(activityTimer); }, submit, upload, checkHandle, refresh: refreshView, get state() { return server; }, get jobs() { return uploadJobs; } };
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  Promise.resolve().then(() => createJoinApp({ document, window, navigator }).start()).catch(error => {
    const feedback = document.getElementById('feedback'); feedback.hidden = false;
    const zh = /^zh/i.test(navigator.languages?.[0] || navigator.language || 'en');
    feedback.setAttribute('role', 'alert');
    document.getElementById('feedback-text').textContent = [zh ? '页面暂时无法加载，请重新加载后重试。' : 'The page could not load. Reload it to try again.', errorReference(error, zh)].filter(Boolean).join('\n');
    const retry = document.getElementById('retry-action');
    retry.hidden = false; retry.disabled = false; retry.textContent = zh ? '重新加载' : 'Reload'; retry.onclick = () => window.location.reload();
  });
}

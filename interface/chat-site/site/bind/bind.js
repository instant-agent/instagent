(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var principal = null, challenge = null, approval = null, timer = null, busy = false;
  var returning = false, disposed = false, generation = 0, pollPromise = null, returnTimer = null;
  var serverPendingUntil = 0, pollFailed = false;
  var requests = new Set();
  var errors = {
    session_required: '浏览器凭证已失效，请刷新页面取得新凭证，再从原入口绑定。',
    owner_required: '这个浏览器还没有绑定 bot，请先从原入口确认绑定。',
    not_owner: '这个浏览器还没有绑定 bot。',
    already_bound: '这个入口已经绑定 bot，无需重复绑定。',
    code_invalid: '绑定码不正确或已被替换，请在新入口重新生成。',
    bad_code: '请输入 B 开头的完整绑定码。',
    code_expired: '绑定码已过期，请在新入口重新生成。',
    expired: '绑定码已过期，请在新入口重新生成。',
    preview_required: '先查看绑定请求，再确认绑定。',
    approved_by_other: '这个请求已在其他入口核验，请重新生成绑定码。',
    binding_conflict: '新入口已绑定另一个 bot，不能覆盖。',
    identity_conflict: '入口身份存在冲突，不能覆盖已有绑定。',
    last_binding: '这是最后一个有效入口，请先绑定另一个入口再解除。',
    revoked: '这个旧凭证已被解除绑定，请通过原入口重新授权。',
    rate_limited: '操作次数已达上限，请稍后再试。',
    too_many_attempts: '尝试次数已达上限，请重新生成绑定码。',
    proof_not_ready: '原草稿凭证暂不能证明这个 bot 的归属。请完成创建，或回已绑定的聊天入口确认。',
    proof_used: '原网页凭证已使用，请回到其他已绑定入口确认新绑定。',
    restore_unavailable: '暂时不能核验原草稿，请从已绑定的聊天入口确认。',
    forbidden_origin: '请求来源未通过校验，请在当前站点直接打开绑定页面后重试。',
    not_configured: '绑定服务尚未就绪，请稍后再试。',
    temporarily_unavailable: '绑定服务暂时不可用，请稍后再试。',
  };
  function message(text, error) { $('message').textContent = text || ''; $('message').className = error ? 'error' : ''; }
  function requestId(response, data) {
    var valid = function (value) { return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); };
    var header = response && response.headers && response.headers.get('x-request-id');
    return valid(header) ? header : data && valid(data.request_id) ? data.request_id : '';
  }
  function statusKind(status) {
    return status === 401 || status === 403 ? 'authorization' : status === 429 ? 'rate_limited' : status >= 500 ? 'service' : 'operation';
  }
  function controlledFailure(text) {
    var error = new Error(text); error.safeFeedback = true;
    return error;
  }
  function failureMessage(error, fallback) {
    return error && error.safeFeedback === true && typeof error.message === 'string' ? error.message : fallback;
  }
  function apiFailure(kind, code, id) {
    var feedback = {
      network: '网络连接失败，请检查网络后重试；如已提交确认，请先核对绑定状态，不要重复确认。',
      timeout: '请求超时，请稍后核对绑定状态；不要重复确认同一请求。',
      invalid_response: '服务返回的数据暂时无法读取，请稍后核对绑定状态；如已提交确认，请勿重复操作。',
      authorization: '浏览器凭证暂时无法核验，请刷新页面后重试，或从已绑定入口确认。',
      rate_limited: errors.rate_limited,
      service: '绑定服务暂时不可用，请稍后重试；如已提交确认，请先核对绑定状态。',
      operation: '这次操作未完成，请稍后重试；如已提交确认，请先核对绑定状态。',
    };
    var text = typeof code === 'string' && Object.prototype.hasOwnProperty.call(errors, code) ? errors[code]
      : Object.prototype.hasOwnProperty.call(feedback, kind) ? feedback[kind] : feedback.operation;
    var error = controlledFailure(text + (id ? ' 错误编号：' + id : ''));
    error.code = code;
    return error;
  }
  function validSuccess(path, data, body) {
    var record = function (value) { return value && typeof value === 'object' && !Array.isArray(value); };
    if (path === 'session') return record(data.principal) && (data.principal.handle == null || typeof data.principal.handle === 'string');
    if (path === 'bindings') return Array.isArray(data.bindings) && data.bindings.every(function (entry) { return record(entry) && typeof entry.id === 'string' && typeof entry.label === 'string'; });
    if (path === 'begin') return typeof data.code === 'string' && Number.isFinite(data.expiresAt);
    if (path === 'preview') return record(data.target) && typeof data.target.label === 'string' && typeof data.handle === 'string' && Number.isFinite(data.expiresAt);
    if (path === 'restore-web') return body === undefined ? typeof data.eligible === 'boolean' : record(data.principal) && /^[a-z][a-z0-9-]{2,23}$/.test(data.principal.handle || '');
    return true;
  }
  function cancelled() { var error = new Error('请求已取消'); error.cancelled = true; return error; }
  function abortRequests() { requests.forEach(function (controller) { controller.abort(); }); }
  async function api(path, body) {
    if (disposed || returning) throw cancelled();
    var version = generation, controller = new AbortController(), timedOut = false, response, data, id = '';
    requests.add(controller);
    var deadline = setTimeout(function () { timedOut = true; controller.abort(); }, 10000);
    var options = { credentials: 'same-origin', headers: { 'accept': 'application/json' }, cache: 'no-store', signal: controller.signal };
    if (body !== undefined) { options.method = 'POST'; options.headers['content-type'] = 'application/json'; options.headers['x-andbot-request'] = '1'; options.body = JSON.stringify(body); }
    try {
      response = await fetch('/api/identity/' + path, options);
      id = requestId(response);
      try { data = await response.json(); } catch (_) {
        throw apiFailure(response.ok ? 'invalid_response' : statusKind(response.status), null, id);
      }
      if (disposed || returning || version !== generation) throw cancelled();
      id = requestId(response, data);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw apiFailure(response.ok ? 'invalid_response' : statusKind(response.status), null, id);
      if (!response.ok || !data.ok) throw apiFailure(statusKind(response.status), data.error, id);
      if (!validSuccess(path, data, body)) throw apiFailure('invalid_response', null, id);
      return data;
    } catch (error) {
      if (disposed || returning || version !== generation) throw cancelled();
      if (timedOut) throw apiFailure('timeout', null, id);
      if (error && (error.safeFeedback || error.cancelled)) throw error;
      throw apiFailure('network', null, id);
    } finally { clearTimeout(deadline); requests.delete(controller); }
  }
  function storedDraft() {
    try {
      var data = JSON.parse(localStorage.getItem('andbot-join') || 'null');
      return data && /^[a-f0-9]{16}$/.test(data.id || '') && /^[a-f0-9]{32}$/.test(data.token || '') ? data : null;
    } catch (_) { return null; }
  }
  function setBusy(value) {
    busy = value || returning || disposed;
    ['begin', 'preview', 'confirm', 'dismiss', 'restore', 'retry-status', 'verify-web'].forEach(function (id) { $(id).disabled = busy; });
    document.querySelectorAll('#bindings button').forEach(function (button) { button.disabled = busy; });
  }
  function resumePendingPolling() {
    clearTimeout(timer);
    timer = null;
    if (disposed || returning || busy || document.hidden || !principal || principal.handle) return;
    if ((challenge && challenge.expiresAt > Date.now()) || serverPendingUntil > Date.now()) timer = setTimeout(poll, 3000);
  }
  async function perform(fn) {
    if (busy || returning || disposed) return;
    generation++; clearTimeout(timer); abortRequests();
    setBusy(true); pollFailed = false; message('');
    try { await fn(); } catch (error) {
      if (!(error && error.cancelled) && !disposed && !returning) message(failureMessage(error, '页面暂时无法完成这次操作，请刷新页面后重试；如已提交确认，请先核对绑定状态。'), true);
    }
    finally { setBusy(false); resumePendingPolling(); }
  }
  function returnHome(handle) {
    if (returning || disposed) return;
    returning = true; generation++; clearTimeout(timer); abortRequests(); setBusy(true);
    message('绑定成功，当前浏览器已关联 @' + handle + '，正在返回首页…');
    var code = new URLSearchParams(window.location.search).get('c') || '';
    var home = /^[A-Z0-9-]{4,16}$/i.test(code) ? '/?c=' + encodeURIComponent(code) : '/';
    returnTimer = setTimeout(function () {
      if (disposed || !returning) return;
      try { window.location.replace(home); }
      catch (_) { returning = false; setBusy(false); message('绑定已成功，请使用顶部“返回聊天”入口返回首页。', true); }
    }, 250);
  }
  function hideApproval() { approval = null; $('approval').hidden = true; $('approval-detail').textContent = ''; }
  function updateExpiry() {
    if (!challenge) return;
    var seconds = Math.max(0, Math.ceil((challenge.expiresAt - Date.now()) / 1000));
    $('expires').textContent = seconds ? '剩余 ' + Math.ceil(seconds / 60) + ' 分钟。请回到已绑定入口确认。' : '绑定码已过期。';
    if (!seconds) { challenge = null; $('binding-code').textContent = ''; $('pending-status').textContent = '请重新生成绑定码。'; }
  }
  async function renderStatus(status, expectedHandle, fromPoll) {
    if (!status.principal) throw controlledFailure('暂时无法核对浏览器凭证，请稍后重试。');
    var wasUnbound = principal && !principal.handle;
    principal = status.principal;
    var bound = !!principal.handle;
    serverPendingUntil = !bound && status.pending && ['pending', 'awaiting_confirmation'].includes(status.pending.state) ? status.pending.expiresAt : 0;
    if (expectedHandle && principal.handle !== expectedHandle) throw controlledFailure('当前浏览器绑定状态尚未核对成功，请刷新页面确认。');
    $('identity').textContent = bound ? '已绑定 @' + principal.handle : '这个浏览器尚未绑定 bot。';
    $('new-entry').hidden = bound; $('old-entry').hidden = !bound; $('bound-entries').hidden = !bound;
    $('restore-section').hidden = bound || !storedDraft();
    if (bound) {
      $('web-enrollment').hidden = true;
      $('retry-status').hidden = true;
      if (expectedHandle || fromPoll && wasUnbound) { returnHome(principal.handle); return; }
      if (challenge) message('绑定成功：这个浏览器现在使用 @' + principal.handle + '。');
      challenge = null; $('binding-code').textContent = ''; $('challenge').hidden = true;
      await renderBindings();
    } else if (status.pending) {
      if (status.pending.state === 'expired' || status.pending.state === 'cancelled') { challenge = null; $('binding-code').textContent = ''; $('pending-status').textContent = '绑定码已失效，请重新生成。'; }
      else $('pending-status').textContent = status.pending.state === 'awaiting_confirmation' ? '原入口正在确认，请稍候。' : '等待原入口确认。';
    }
    updateExpiry();
    clearTimeout(timer);
    var waiting = status.pending && ['pending', 'awaiting_confirmation'].includes(status.pending.state) && status.pending.expiresAt > Date.now();
    if (!bound && waiting && !challenge) message('已有绑定请求正在等待原入口确认。丢失绑定码时可重新生成。');
    if (!bound && (challenge || waiting) && !document.hidden) timer = setTimeout(poll, 3000);
  }
  async function renderBindings() {
    var data = await api('bindings'), list = $('bindings'); list.replaceChildren();
    data.bindings.forEach(function (entry) {
      var row = document.createElement('li'), text = document.createElement('span'), button = document.createElement('button');
      text.textContent = entry.label + (entry.current ? '（当前入口）' : '');
      button.type = 'button'; button.className = 'secondary'; button.textContent = '解除绑定';
      button.disabled = busy || returning || disposed;
      button.addEventListener('click', function () {
        perform(async function () {
          if (!window.confirm('解除“' + entry.label + '”与 @' + principal.handle + ' 的绑定？解除后该入口将失去本人身份。')) return;
          await api('unlink', { id: entry.id }); hideApproval();
          await renderStatus(await api('session')); message('已解除该入口的绑定。');
        });
      });
      row.append(text, button); list.appendChild(row);
    });
  }
  async function loadStatus(initialize, fromPoll) {
    try {
      await renderStatus(await api('session', initialize && !principal ? {} : undefined), null, fromPoll);
      $('retry-status').hidden = !!principal.handle;
      if (principal && !principal.handle) {
        $('web-enrollment').hidden = true;
        void api('restore-web').then(function (status) {
          $('web-enrollment').hidden = !status.eligible || !!principal.handle;
        }).catch(function () { /* The other binding paths remain available. */ });
      }
    } catch (error) {
      if (!(error && error.cancelled) && !disposed && !returning) {
        if (!principal) $('identity').textContent = '暂时无法读取浏览器凭证，请重试。';
        $('retry-status').hidden = false;
      }
      throw error;
    }
  }
  $('retry-status').addEventListener('click', function () { perform(function () { return loadStatus(true); }); });
  async function poll() {
    if (disposed || returning) return;
    if (pollPromise) return pollPromise;
    if (busy || document.hidden) { clearTimeout(timer); timer = setTimeout(poll, 3000); return; }
    clearTimeout(timer);
    var version = generation;
    pollPromise = (async function () {
      try {
        await renderStatus(await api('session'), null, true);
        if (pollFailed && !returning) message('');
        pollFailed = false;
      }
      catch (error) {
        if (error && error.cancelled || disposed || returning || version !== generation) return;
        pollFailed = true; message(failureMessage(error, '暂时无法读取绑定状态，请稍后重试。'), true); timer = setTimeout(poll, 5000);
      } finally { pollPromise = null; if (version !== generation) resumePendingPolling(); }
    }());
    return pollPromise;
  }
  $('begin').addEventListener('click', function () {
    perform(async function () {
      var data = await api('begin', {}); challenge = data;
      $('challenge').hidden = false; $('binding-code').textContent = data.code;
      $('pending-status').textContent = '等待原入口确认。'; updateExpiry();
      clearTimeout(timer); timer = setTimeout(poll, 3000);
    });
  });
  $('preview-form').addEventListener('submit', function (event) {
    event.preventDefault();
    perform(async function () {
      hideApproval();
      var code = $('code-input').value.trim().toUpperCase();
      var data = await api('preview', { code: code }); approval = { code: code, expiresAt: data.expiresAt };
      $('approval-detail').textContent = '将“' + data.target.label + '”绑定到你的 @' + data.handle + '。';
      $('approval').hidden = false; $('confirm').focus();
    });
  });
  $('dismiss').addEventListener('click', hideApproval);
  $('code-input').addEventListener('input', hideApproval);
  $('confirm').addEventListener('click', function () {
    perform(async function () {
      if (!approval) return;
      if (Date.now() >= approval.expiresAt) { hideApproval(); throw controlledFailure(errors.code_expired); }
      var data = await api('confirm', { code: approval.code }); hideApproval(); $('code-input').value = '';
      if (!data.handle) throw controlledFailure('绑定请求已提交，请刷新页面核对结果。');
      message('绑定请求已确认，正在核对当前浏览器状态…');
      await renderStatus(await api('session'), data.handle);
    });
  });
  $('restore').addEventListener('click', function () {
    perform(async function () {
      var draft = storedDraft();
      if (!draft) throw controlledFailure('未找到有效的原草稿凭证，请从已绑定入口确认。');
      var data = await api('restore', { draftId: draft.id, token: draft.token });
      var handle = data.principal && data.principal.handle || data.handle;
      if (!handle) throw controlledFailure('草稿核验已提交，请刷新页面核对结果。');
      message('原草稿已核验，正在确认浏览器身份…');
      await renderStatus(await api('session'), handle);
    });
  });
  $('verify-web').addEventListener('click', function () {
    if ($('web-enrollment').hidden) return;
    perform(async function () {
      var data;
      try { data = await api('restore-web', {}); }
      catch (error) {
        if (['proof_not_ready', 'binding_conflict'].includes(error.code)) {
          $('web-enrollment').hidden = true;
          error.message = '这个浏览器无法完成首次核验。请从已绑定入口确认，或使用原草稿凭证。';
        } else if (error.code === 'restore_unavailable') error.message = '暂时无法核验当前浏览器，请稍后重试。';
        throw error;
      }
      var status = await api('session');
      if (status.principal.handle !== data.principal.handle) throw controlledFailure('当前浏览器绑定状态尚未核对成功，请刷新页面确认。');
      await renderStatus(status);
      message('当前浏览器已核验并绑定 @' + principal.handle + '。现在可以在本页为另一个入口确认绑定。');
      $('code-input').focus();
    });
  });
  document.addEventListener('visibilitychange', function () { if (!disposed && !returning && !document.hidden && principal && !principal.handle) poll(); else clearTimeout(timer); });
  window.addEventListener('pagehide', function () {
    disposed = true; generation++; clearTimeout(timer); clearTimeout(returnTimer); abortRequests(); setBusy(true);
  });
  window.addEventListener('pageshow', function (event) {
    if (!event.persisted) return;
    disposed = false; returning = false; setBusy(false); hideApproval();
    perform(async function () { await loadStatus(false, true); });
  });
  perform(async function () { await loadStatus(true); });
}());

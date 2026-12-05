export const pendingStatuses = new Set(['queued', 'reserved', 'uploading', 'reading', 'waiting']);

export class ApiError extends Error {
  constructor(code, message = code, options = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    Object.assign(this, options);
  }
}

export function requestIdOf(...values) {
  return values.find(value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) || '';
}

export function errorReference(error, zh = true) {
  const requestId = requestIdOf(error?.requestId, error?.request_id);
  return requestId ? `${zh ? '错误编号' : 'Error reference'}: ${requestId}` : '';
}

export function retryAfterSeconds(value, now = Date.now()) {
  if (value === null || value === undefined || value === '') return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, Math.ceil((date - now) / 1000)) : 0;
}

export async function requestJSON(url, options = {}, { fetchImpl = globalThis.fetch, timeout = 10000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetchImpl(url, { ...options, signal: controller.signal });
    const headerId = requestIdOf(response.headers?.get('x-request-id'));
    let data;
    try { data = await response.json(); }
    catch (error) {
      const code = controller.signal.aborted ? 'timeout' : error instanceof TypeError ? 'network' : 'invalid_response';
      throw new ApiError(code, 'Response unavailable', { status: response.status, requestId: headerId, uncertain: code !== 'invalid_response' || response.status >= 500 || !['GET', 'HEAD'].includes((options.method || 'GET').toUpperCase()) });
    }
    if (!response.ok || data?.error) {
      throw new ApiError(data?.error || `http_${response.status}`, data?.message || data?.error || String(response.status), {
        status: response.status, state: data?.state,
        // the bot a refusal names (contact_has_bot: the one this chat account already has)
        ...(typeof data?.handle === 'string' && /^[a-z][a-z0-9-]{1,40}$/.test(data.handle) ? { handle: data.handle } : {}),
        uncertain: response.status >= 500,
        retryAfter: retryAfterSeconds(response.headers?.get('retry-after')),
        requestId: requestIdOf(data?.request_id, headerId),
      });
    }
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(controller.signal.aborted ? 'timeout' : 'network', 'Connection unavailable', { uncertain: true });
  } finally { clearTimeout(timer); }
}

export function phaseOf(state) {
  if (state?.phase) return state.phase;
  const build = state?.meta?.build;
  if (build?.state === 'done') return 'completed';
  if (['warnings', 'completed_with_warnings'].includes(build?.state)) return 'completed_with_warnings';
  if (build?.state === 'failed') return 'failed';
  if (build) return 'building';
  if (state?.meta?.confirm && state.meta.confirm.ready !== false && Date.parse(state.meta.confirm.until) > Date.now()) return 'confirming';
  if ((state?.items || []).some(item => pendingStatuses.has(item.status))) return 'processing';
  return (state?.items || []).some(item => item.status === 'done') ? 'ready' : 'collecting';
}

export function activityOf(state) {
  const activity = { queued: 0, uploading: 0, reading: 0, waiting: 0, done: 0, failed: 0, total: 0 };
  for (const item of state?.items || []) {
    activity.total++;
    const status = ['error', 'upload_error'].includes(item.status) ? 'failed' : item.status;
    if (Object.hasOwn(activity, status)) activity[status]++;
  }
  return { ...activity, ...state?.activity };
}

export function policyOf(state) {
  const phase = phaseOf(state);
  const items = state?.items || [];
  const frozen = ['confirming', 'building', 'completed', 'completed_with_warnings', 'failed', 'deleted', 'expired'].includes(phase);
  const pending = items.some(item => pendingStatuses.has(item.status));
  const errors = items.some(item => ['error', 'failed', 'upload_error'].includes(item.status) && !item.ignored);
  const defaults = {
    submit: !frozen && !pending,
    edit: !frozen && !pending,
    confirm: !frozen && !pending && !errors && items.some(item => item.status === 'done'),
    clear: !['building', 'completed', 'completed_with_warnings', 'deleted'].includes(phase),
    cancelConfirmation: phase === 'confirming',
    retryBuild: phase === 'failed',
    replace: !frozen,
  };
  return { ...defaults, ...state?.allowedActions };
}

export function statusLabel(status, zh = true) {
  const labels = {
    queued: ['排队中', 'Queued'], reserved: ['等待上传', 'Waiting to upload'],
    uploading: ['正在上传', 'Uploading'], reading: ['正在读取', 'Reading'],
    waiting: ['等待补读', 'Waiting for reader'], done: ['读取完成', 'Read'],
    registering: ['正在登记批次', 'Registering batch'], checking: ['正在核对上传结果', 'Checking upload result'], upload_error: ['上传失败', 'Upload failed'],
    skipped: ['已跳过', 'Skipped'], error: ['读取失败', 'Read failed'],
    failed: ['读取失败', 'Read failed'], cancelled: ['已取消', 'Cancelled'],
    ignored: ['已忽略', 'Ignored'], needs_file: ['请重新选择文件', 'Choose the file again'],
  };
  return (labels[status] || ['正在同步状态', 'Synchronizing status'])[zh ? 0 : 1];
}

export function footerOf(state, zh = true) {
  const phase = phaseOf(state), activity = activityOf(state), policy = policyOf(state);
  const pick = (a, b) => zh ? a : b;
  if (['completed', 'completed_with_warnings'].includes(phase)) return { hidden: true, disabled: true, text: pick('已完成', 'Completed') };
  if (phase === 'failed') return { hidden: true, disabled: true, text: pick('构建失败，请查看原因并重试', 'Build failed. Review the error and retry.') };
  if (phase === 'building') return { hidden: true, disabled: true, text: pick('后端正在创建 bot，请等待步骤完成', 'The server is building your bot.') };
  if (phase === 'confirming') return { hidden: true, disabled: true, text: pick('等待你用手机发送确认消息', 'Waiting for the confirmation message from your phone.') };
  if (phase === 'processing') {
    return { hidden: false, disabled: true, text: pick(
      activity.waiting ? '部分材料等待补读，可在材料卡片中取消或替换' : '正在读取材料，处理进度见上方任务提示',
      activity.waiting ? 'Some material needs a reader. Cancel or replace it in the material card.' : 'Reading your material. See the task message above for progress.',
    ) };
  }
  return { hidden: false, disabled: !policy.confirm, text: policy.confirm
    ? pick('材料已读好，下一步确认是你本人', 'Material is ready. Next, confirm it is you.')
    : pick('添加材料；失败项请重试、移除或忽略', 'Add material; retry, remove or ignore failed items.') };
}

export function singleFlight(onChange = () => {}) {
  const active = new Map();
  return {
    has: key => active.has(key),
    get size() { return active.size; },
    run(key, task) {
      if (active.has(key)) return active.get(key);
      const promise = Promise.resolve().then(task).finally(() => { active.delete(key); onChange(); });
      active.set(key, promise);
      onChange();
      return promise;
    },
  };
}

export function createPoller({ read, onData, onError, active, schedule = setTimeout, cancel = clearTimeout, now = Date.now }) {
  let timer, running, failures = 0, stopped = false, retryNotBefore = 0;
  function clear() { if (timer !== undefined) cancel(timer); timer = undefined; }
  async function refresh() {
    clear();
    if (running) return running;
    if (retryNotBefore > now()) { timer = schedule(refresh, retryNotBefore - now()); return; }
    stopped = false;
    running = Promise.resolve().then(async () => {
      try { const data = await read(); failures = 0; retryNotBefore = 0; await onData(data); return data; }
      catch (error) {
        failures++;
        if (Number.isFinite(error.retryAfter) && error.retryAfter > 0) retryNotBefore = Math.max(retryNotBefore, now() + error.retryAfter * 1000);
        if ([401, 403, 404, 410].includes(error.status)) stopped = true;
        onError(error);
      } finally {
        running = null;
        if (!stopped && (failures || active())) {
          const backoff = failures ? Math.min(30000, 1000 * 2 ** Math.min(failures, 5)) : 1500;
          const delay = Math.max(backoff, retryNotBefore - now());
          timer = schedule(refresh, delay);
        }
      }
    });
    return running;
  }
  return { refresh, stop() { stopped = true; clear(); }, get running() { return !!running; } };
}

export function uploadCounts(jobs) {
  return jobs.reduce((counts, job) => {
    counts.total++;
    const group = { uploading: 'active', done: 'success', failed: 'failed', needs_file: 'failed', cancelled: 'cancelled' }[job.status] || 'queued';
    counts[group]++;
    return counts;
  }, { total: 0, active: 0, queued: 0, success: 0, failed: 0, cancelled: 0 });
}

export async function runUploads(jobs, concurrency, upload, onChange = () => {}) {
  const queue = jobs.filter(job => job.status === 'queued');
  async function worker() {
    while (queue.length) {
      const job = queue.shift();
      if (job.status !== 'queued') continue;
      job.status = 'uploading'; onChange(job);
      try { await upload(job); if (job.status !== 'cancelled') { job.status = 'done'; job.error = ''; } }
      catch (error) { if (job.status !== 'cancelled') { job.status = error.code === 'operation_pending' || error.uncertain ? 'checking' : 'failed'; job.error = error.message; } }
      onChange(job);
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), queue.length) }, worker));
}

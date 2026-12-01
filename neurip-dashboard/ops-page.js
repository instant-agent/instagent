import { HEAD, KEY_BOX, TOKEN_JS } from '../relink-relay/live/pulse.js';

export const MONITORING_PAGE = `${HEAD('接口监控 · neu.rip')}
<style>
nav{margin-bottom:16px}nav a{color:var(--fg);text-underline-offset:3px}
h1{font-size:30px;margin:8px 0 12px}h2{font-size:17px;margin:0 0 8px}h3{font-size:13px;font-weight:600;margin:12px 0 5px}
.controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:12px 0 5px}
.controls button{border:1px solid var(--ln);background:var(--card);color:var(--fg);border-radius:14px;padding:4px 12px;font:inherit;cursor:pointer}
.controls button[aria-pressed=true]{background:var(--fg);color:var(--bg)}
.groups{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:16px 0}
.panel{border:1px solid var(--ln);border-radius:10px;padding:14px;min-width:0}
.scroll{overflow-x:auto}
.panel th,.panel td{white-space:nowrap}.panel th:first-child,.panel td:first-child{text-align:left}
.panel th:not(:first-child),.panel td:not(:first-child){text-align:right}
.panel td.route{text-align:left;white-space:normal;overflow-wrap:anywhere}
.trend{height:50px;display:flex;gap:2px;align-items:stretch;border-bottom:1px solid var(--ln)}
.trend i{flex:1;min-width:1px;align-self:end;background:var(--mu);border-radius:2px 2px 0 0}
.trend i.bad{background:var(--ac)}.ends{display:flex;justify-content:space-between}
#key p{margin-bottom:9px}#key input{font:inherit;padding:6px 10px;border:1px solid var(--ln);border-radius:8px}
@media(max-width:780px){.groups{grid-template-columns:1fr}.panel{padding:11px}}
</style>
<nav aria-label="看板"><a href="/dashboard">← Livehouse</a></nav>
<h1>接口监控</h1>
${KEY_BOX}
<div id="app" hidden>
  <div class="controls" aria-label="时间范围">
    <button type="button" data-window="1h">1 小时</button>
    <button type="button" data-window="6h">6 小时</button>
    <button type="button" data-window="24h">24 小时</button>
    <button type="button" id="refresh">刷新</button>
  </div>
  <p id="status" class="sub" aria-live="polite"></p>
  <div class="groups" id="groups"></div>
  <p class="sub">部分 Cloudflare 指标按样本估算，低频事件可能未被采到。</p>
</div>
</main><script>
${TOKEN_JS('api-monitoring')}
const labels = { 'relink-relay': 'Relay 生产', 'andbot-join': 'Join 生产', 'relink-relay-staging': 'Relay 预发', 'andbot-join-staging': 'Join 预发' };
const statusLabel = { empty: '暂无数据', error: '查询失败', unconfigured: '数据源未配置' };
let selected = '24h';
let pending;
const statusLine = document.getElementById('status');
const groups = document.getElementById('groups');
const buttons = document.querySelectorAll('[data-window]');
const date = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const renderDate = time => date.format(new Date(time));
const fmt = value => value == null ? '—' : value.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
const rate = (errors, requests) => requests ? fmt(errors * 100 / requests) + '%' : '—';
const td = values => '<tr>' + values.map(value => '<td>' + esc(value) + '</td>').join('') + '</tr>';
const table = (headers, rows) => '<div class="scroll"><table><thead><tr>' + headers.map(h => '<th scope="col">' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
const notice = source => '<p class="sub">' + (statusLabel[source.status] || '') + '</p>';
function details(title, source, headers, renderRow, note) {
  return '<section class="panel"><h2>' + title + '</h2>' +
    (source.rows?.length ? table(headers, source.rows.map(renderRow).join('')) : notice(source)) +
    (note ? '<p class="sub">' + note + '</p>' : '') + '</section>';
}
function bioEvent(event) {
  if (event === 'model.retry') return ['Bedrock', '重试'];
  const [, operation, outcome] = event.split('.');
  const states = { started: '开始', completed: '完成', rejected: '拒绝', failed: '失败', cancelled: '取消' };
  return [operation === 'bedrockStream' ? 'Bedrock 流式' : 'Bedrock 普通', states[outcome]];
}
function sum(points) {
  return points.reduce((a, point) => ({
    requests: a.requests + point.requests,
    errors: a.errors + point.errors,
    timeouts: a.timeouts + (point.timeouts || 0),
  }), { requests: 0, errors: 0, timeouts: 0 });
}
function trend(points, data) {
  const buckets = new Map();
  for (const point of points) {
    const previous = buckets.get(point.at);
    buckets.set(point.at, sum(previous ? [previous, point] : [point]));
  }
  const peak = Math.max(1, ...[...buckets.values()].map(bucket => bucket.requests));
  const bars = [];
  for (let at = Math.floor(data.from / data.step) * data.step; at < data.to; at += data.step) {
    const bucket = buckets.get(at);
    const label = renderDate(at) + ' · ' + (bucket ? fmt(bucket.requests) + ' 次请求，' + fmt(bucket.errors) + ' 次 5xx' : '暂无数据');
    const height = bucket?.requests ? Math.max(3, bucket.requests * 100 / peak) : bucket?.errors ? 3 : 0;
    bars.push('<i title="' + esc(label) + '" class="' + (bucket?.errors ? 'bad' : '') + '" style="height:' + height + '%"></i>');
  }
  return '<h3>请求量趋势</h3><div class="trend" role="img" aria-label="按时段显示请求量，有 5xx 的时段标红">' + bars.join('') + '</div><div class="ends sub"><span>' + renderDate(data.from) + '</span><span>' + renderDate(data.to) + '</span></div>';
}
function render(data) {
  const { workers, edge, routes, queue, receipts, edgeCodes, receiptDetails, joinBuild, bio } = data.sources;
  const workerRows = data.workers.map(worker => {
    const points = (workers.rows || []).filter(point => point.worker === worker);
    const total = sum(points);
    const latency = data.sources['latency:' + worker];
    const delay = latency.rows?.[0];
    const delayCell = key => delay ? fmt(delay[key]) + ' ms' : (statusLabel[latency.status] || '暂无数据');
    const empty = statusLabel[workers.status] || '暂无数据';
    return td([labels[worker], total.requests ? fmt(total.requests) : empty,
      points.length ? fmt(total.errors) : empty, rate(total.errors, total.requests),
      delayCell('p50Ms'), delayCell('p95Ms'), delayCell('p99Ms')]);
  }).join('');
  const edgeRows = data.hosts.map(host => {
    const points = (edge.rows || []).filter(point => point.host === host);
    const total = sum(points);
    return points.length ? td([host, fmt(total.requests), fmt(total.errors), rate(total.errors, total.requests), fmt(total.timeouts)])
      : td([host, statusLabel[edge.status] || '暂无数据', '—', '—', '—']);
  }).join('');
  const routeRows = (routes.rows || []).map(row => '<tr><td>' + esc(labels[row.worker]) + '</td><td class="route">' + esc(row.route) + '</td><td>' + fmt(row.errors) + '</td></tr>').join('');
  const knownZeroErrors = workers.status === 'ok' && !workers.rows.some(point => point.errors);
  const signalRows = ['relink-relay', 'relink-relay-staging'].map(worker => {
    const active = workers.rows?.some(point => point.worker === worker && point.requests);
    const value = source => {
      if (!source.rows) return statusLabel[source.status];
      const points = source.rows.filter(row => row.worker === worker);
      if (!points.length && !active) return '暂无数据';
      return fmt(points.reduce((total, point) => total + point.count, 0));
    };
    return td([labels[worker], value(queue), value(receipts)]);
  }).join('');
  groups.innerHTML = '<section class="panel"><h2>Relay / Join</h2>' +
    table(['服务', '请求', '5xx', '5xx 比例', 'p50', 'p95', 'p99'], workerRows) +
    (workers.status === 'ok' ? trend(workers.rows, data) : '') +
    '<p class="sub">延迟为 Worker HTTP 调用的中位数、95% 和 99% 分位值。</p></section>' +
    '<section class="panel"><h2>Cloudflare 边缘</h2>' +
    table(['域名', '请求', '5xx', '5xx 比例', '522'], edgeRows) +
    (edge.status === 'ok' ? trend(edge.rows, data) : '') +
    '<p class="sub">api.and.bot 只统计 Relay 和 Join 路径。522 已计入边缘 5xx。</p></section>' +
    '<section class="panel"><h2>5xx 接口</h2>' + (routeRows ? table(['服务', '接口', '5xx'], routeRows) :
      routes.status === 'empty' && knownZeroErrors ? '<p class="sub">0 次 5xx</p>' : notice(routes)) +
    '</section><section class="panel"><h2>Relay 队列与回执</h2>' +
    table(['服务', '排队超过 5 秒', '异常回执'], signalRows) +
    '<p class="sub">异常回执包括拒绝、未知和延后。</p></section>' +
    details('边缘 4xx / 5xx 状态码', edgeCodes, ['域名', '状态码', '请求'],
      row => td([row.host, row.status, fmt(row.count)]), '按请求量显示前 20 组。') +
    details('Relay 渠道回执', receiptDetails, ['服务', '渠道', '结果', '次数'],
      row => td([labels[row.worker], row.channel, row.outcome, fmt(row.count)])) +
    details('Join 建造步骤', joinBuild, ['服务', '步骤', '结果', '次数'],
      row => td([labels[row.worker], row.step, row.outcome, fmt(row.count)]), '按步骤计数，最多 64 组。') +
    details('Bio / Bedrock', bio, ['调用方式', '事件', '次数'],
      row => td([...bioEvent(row.event), fmt(row.count)]), '开始、完成、重试等事件独立计数，可能受采样影响。');
}
async function start() {
  if (!TOK) return denied();
  document.getElementById('key').style.display = 'none';
  document.getElementById('app').hidden = false;
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.window === selected));
  pending?.abort();
  const request = new AbortController();
  pending = request;
  statusLine.textContent = '正在查询…';
  groups.replaceChildren();
  try {
    const response = await api('/dashboard/ops/api?window=' + selected, { signal: request.signal });
    if (response.status === 401) return;
    if (!response.ok) throw new Error('request failed');
    const data = await response.json();
    if (pending !== request) return;
    render(data);
    statusLine.textContent = renderDate(data.from) + ' – ' + renderDate(data.to) + '（北京时间）';
  } catch {
    if (pending === request && !request.signal.aborted) statusLine.textContent = '查询失败，请刷新重试。';
  }
}
for (const button of buttons) button.onclick = () => { selected = button.dataset.window; start(); };
document.getElementById('refresh').onclick = start;
start();
</script></body></html>`;

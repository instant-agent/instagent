const WORKERS = ['relink-relay', 'andbot-join', 'relink-relay-staging', 'andbot-join-staging'];
const HOSTS = ['relay.and.bot', 'relay.digiturbo.cn', 'api.and.bot'];
const REQUEST = 'worker.fetch.started';
const ERRORS = ['relay.http.5xx', 'join.http.5xx'];
const UNUSUAL_RECEIPTS = new Set(['rejected', 'unknown', 'deferred']);
const BIO_EVENTS = new Set([
  'model.retry',
  ...['rpc.bedrock', 'rpc.bedrockStream'].flatMap(operation =>
    ['started', 'completed', 'rejected', 'failed', 'cancelled'].map(outcome => `${operation}.${outcome}`)),
]);
const WINDOWS = new Map([
  ['1h', { minutes: 60, bucketMinutes: 5 }],
  ['6h', { minutes: 360, bucketMinutes: 15 }],
  ['24h', { minutes: 1440, bucketMinutes: 60 }],
]);
const MINUTE = 60000;
const TIME = 'timestamp >= $from AND timestamp < $to';
const WORKER_FILTER = `scriptName IN (${WORKERS.map(name => `'${name}'`).join(', ')})`;
const EDGE_FILTER = `clientRequestHttpHost IN ('relay.and.bot', 'relay.digiturbo.cn', 'api.and.bot')
  AND (clientRequestHttpHost != 'api.and.bot' OR clientRequestPath = '/relay'
    OR clientRequestPath LIKE '/relay/%' OR clientRequestPath LIKE '/join/api/%')`;
const events = names => names.map(name => `attributes['event'] = '${name}'`).join(' OR ');
const ERROR_FILTER = events(ERRORS);

export function monitoringQueries(window) {
  const { bucketMinutes } = WINDOWS.get(window);
  const bucket = `toStartOfInterval(timestamp, INTERVAL '${bucketMinutes}' MINUTE)`;
  return {
    workers: `SELECT scriptName AS worker, ${bucket} AS bucket, attributes['event'] AS event, COUNT(*) AS count
      FROM logs.workersLogs WHERE ${TIME} AND ${WORKER_FILTER} AND (${events([REQUEST, ...ERRORS])})
      GROUP BY scriptName, bucket, attributes['event'] ORDER BY bucket LIMIT 400`,
    routes: `SELECT scriptName AS worker, attributes['http_route'] AS route, COUNT(*) AS errors
      FROM logs.workersLogs WHERE ${TIME} AND ${WORKER_FILTER} AND (${ERROR_FILTER})
      GROUP BY scriptName, attributes['http_route'] ORDER BY errors DESC LIMIT 20`,
    ...Object.fromEntries(WORKERS.map(worker => [`latency:${worker}`, `SELECT scriptName AS worker,
      quantileWeighted(0.50, requestDurationUs, sampleInterval) AS p50_us,
      quantileWeighted(0.95, requestDurationUs, sampleInterval) AS p95_us,
      quantileWeighted(0.99, requestDurationUs, sampleInterval) AS p99_us
      FROM events.workersInvocations WHERE ${TIME} AND scriptName = '${worker}'
      AND invocationType = 'fetch' AND requestDurationUs > 0 GROUP BY scriptName LIMIT 1`])),
    edge: `SELECT clientRequestHttpHost AS host, ${bucket} AS bucket, COUNT(*) AS requests,
      countIf(edgeResponseStatus >= 500 AND edgeResponseStatus < 600) AS errors,
      countIf(edgeResponseStatus = 522) AS timeouts
      FROM events.httpRequests WHERE ${TIME} AND ${EDGE_FILTER}
      GROUP BY clientRequestHttpHost, bucket ORDER BY bucket LIMIT 90`,
    edgeCodes: `SELECT clientRequestHttpHost AS host, edgeResponseStatus AS status, COUNT(*) AS count
      FROM events.httpRequests WHERE ${TIME} AND ${EDGE_FILTER}
      AND edgeResponseStatus >= 400 AND edgeResponseStatus < 600
      GROUP BY clientRequestHttpHost, edgeResponseStatus ORDER BY count DESC LIMIT 20`,
    queue: `SELECT scriptName AS worker, COUNT(*) AS count
      FROM logs.workersLogs WHERE ${TIME} AND scriptName IN ('relink-relay', 'relink-relay-staging')
      AND attributes['event'] = 'queue.process.started' AND attributes['queue_ms'] > 5000
      GROUP BY scriptName LIMIT 2`,
    receiptDetails: `SELECT scriptName AS worker, attributes['channel'] AS channel, attributes['outcome'] AS outcome, COUNT(*) AS count
      FROM logs.workersLogs WHERE ${TIME} AND scriptName IN ('relink-relay', 'relink-relay-staging')
      AND attributes['event'] = 'channel.receipt'
      GROUP BY scriptName, attributes['channel'], attributes['outcome'] ORDER BY count DESC LIMIT 128`,
    joinBuild: `SELECT scriptName AS worker, attributes['step'] AS step, attributes['outcome'] AS outcome, COUNT(*) AS count
      FROM logs.workersLogs WHERE ${TIME} AND scriptName IN ('andbot-join', 'andbot-join-staging')
      AND attributes['event'] = 'build.step_result'
      GROUP BY scriptName, attributes['step'], attributes['outcome'] ORDER BY count DESC LIMIT 64`,
    bio: `SELECT attributes['event'] AS event, COUNT(*) AS count FROM logs.workersLogs
      WHERE ${TIME} AND scriptName = 'bio-proxy' GROUP BY attributes['event'] ORDER BY count DESC LIMIT 120`,
  };
}

function number(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error('invalid metric');
  return value;
}

function bucketTime(value) {
  if (typeof value !== 'string') throw new Error('invalid bucket');
  const time = Date.parse(value.replace(' ', 'T') + 'Z');
  if (!Number.isFinite(time)) throw new Error('invalid bucket');
  return time;
}

function workerTraffic(rows) {
  const buckets = new Map();
  for (const { worker, bucket, event, count } of rows) {
    if (!WORKERS.includes(worker) || (event !== REQUEST && !ERRORS.includes(event))) throw new Error('invalid worker event');
    const at = bucketTime(bucket);
    const key = `${worker}/${at}`;
    const point = buckets.get(key) || { worker, at, requests: 0, errors: 0 };
    point[event === REQUEST ? 'requests' : 'errors'] += number(count);
    buckets.set(key, point);
  }
  return [...buckets.values()];
}

const normalize = {
  workers: workerTraffic,
  edge: rows => rows.map(({ host, bucket, requests, errors, timeouts }) => {
    if (!HOSTS.includes(host)) throw new Error('invalid edge host');
    return { host, at: bucketTime(bucket), requests: number(requests), errors: number(errors), timeouts: number(timeouts) };
  }),
  routes: rows => rows.map(({ worker, route, errors }) => {
    if (!WORKERS.includes(worker)) throw new Error('invalid route worker');
    return { worker, route: typeof route === 'string' ? route : '未归类', errors: number(errors) };
  }),
  edgeCodes: rows => rows.map(({ host, status, count }) => {
    if (!HOSTS.includes(host) || !Number.isInteger(status) || status < 400 || status > 599) throw new Error('invalid status');
    return { host, status, count: number(count) };
  }),
  latency: rows => rows.map(({ worker, p50_us, p95_us, p99_us }) => {
    if (!WORKERS.includes(worker)) throw new Error('invalid latency worker');
    return { worker, p50Ms: number(p50_us) / 1000, p95Ms: number(p95_us) / 1000, p99Ms: number(p99_us) / 1000 };
  }),
  queue: rows => rows.map(({ worker, count }) => {
    if (!WORKERS.includes(worker)) throw new Error('invalid signal worker');
    return { worker, count: number(count) };
  }),
  receiptDetails: rows => {
    if (rows.length >= 128) throw new Error('receipt groups exceeded query limit');
    return rows.map(({ worker, channel, outcome, count }) => {
      if (!WORKERS.includes(worker)) throw new Error('invalid receipt worker');
      return { worker, channel: channel ?? '未归类', outcome: outcome ?? '未归类', count: number(count) };
    });
  },
  joinBuild: rows => rows.map(({ worker, step, outcome, count }) => {
    if (!WORKERS.includes(worker)) throw new Error('invalid build worker');
    return { worker, step: step ?? '未归类', outcome: outcome ?? '未归类', count: number(count) };
  }),
  bio: rows => {
    if (rows.length >= 120) throw new Error('Bio event groups exceeded query limit');
    return rows.filter(row => BIO_EVENTS.has(row.event)).map(({ event, count }) => ({ event, count: number(count) }));
  },
};

export async function readMonitoring(analytics, window, end = Date.now()) {
  const queries = monitoringQueries(window);
  const { minutes, bucketMinutes } = WINDOWS.get(window);
  const step = bucketMinutes * MINUTE;
  const from = end - minutes * MINUTE;
  const params = { from: new Date(from).toISOString(), to: new Date(end).toISOString() };
  const sources = await Promise.all(Object.entries(queries).map(async ([source, query]) => {
    if (!analytics) return [source, { status: 'unconfigured' }];
    try {
      const { data } = await analytics.query({ query, params });
      const rows = normalize[source.startsWith('latency:') ? 'latency' : source](data);
      return [source, { status: rows.length ? 'ok' : 'empty', rows }];
    } catch (error) {
      console.warn(JSON.stringify({ event: 'dashboard.monitor_query.failed', source, window, retryable: error?.retryable === true }));
      return [source, { status: 'error' }];
    }
  }));
  const result = Object.fromEntries(sources);
  const details = result.receiptDetails;
  if (details.rows) {
    const counts = new Map();
    for (const { worker, outcome, count } of details.rows) {
      if (UNUSUAL_RECEIPTS.has(outcome)) counts.set(worker, (counts.get(worker) || 0) + count);
    }
    const rows = [...counts].map(([worker, count]) => ({ worker, count }));
    result.receipts = { status: rows.length ? 'ok' : 'empty', rows };
  } else {
    result.receipts = { status: details.status };
  }
  return { from, to: end, step, workers: WORKERS, hosts: HOSTS, sources: result };
}

export function isMonitoringWindow(window) {
  return WINDOWS.has(window);
}

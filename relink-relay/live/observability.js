import { AsyncLocalStorage } from 'node:async_hooks';
import { rpcBindingArities } from './rpc-log-contracts.js';
import { withHttpRouting, httpRouteFields } from './http-routing.js';

const context = new AsyncLocalStorage();
let output = record => console[record.level === 'error' ? 'error' : record.level === 'warn' ? 'warn' : 'log'](record);
// Node containers use JSON lines on stdout; Workers retain native structured objects.
export function setLogSink(sink) { output = sink; }
const id = () => crypto.randomUUID();
const validId = (value) => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);

// Only operational metadata belongs here. Never pass prompts, tool arguments,
// URLs, contact identifiers, provider response bodies or arbitrary errors.
const allowed = new Set(['model', 'tool', 'stream', 'status', 'count', 'reason', 'channel', 'outcome', 'attempt', 'queue_ms', 'job_id', 'delivery_id', 'provider', 'code', 'flag', 'enabled', 'variant', 'receipt_id', 'step', 'linked_trace_id', 'http_method', 'http_route', 'http_route_source']);
export function logEvent(event, fields = {}, level = 'info') {
  const safe = {};
  try { for (const [key, value] of Object.entries(fields)) {
    if (allowed.has(key) && ['string', 'number', 'boolean'].includes(typeof value)) safe[key] = typeof value === 'string' ? value.slice(0, 120) : value;
  } } catch { /* Metadata extraction must not interrupt work. */ }
  const record = { schema_version: 1, timestamp: new Date().toISOString(), service: 'relink-relay', environment: 'unknown', trace_id: null, span_id: null, ...context.getStore(), ...httpRouteFields(), event, message: event, level, ...safe };
  try { output(record); } catch { /* Logging must not interrupt work. */ }
}

export function traceContext() {
  const current = context.getStore();
  return validId(current?.trace_id) && validId(current?.span_id) ? { trace_id: current.trace_id, span_id: current.span_id } : undefined;
}

// AsyncLocalStorage keeps simultaneous turns and parallel tool calls isolated.
// RPC callers explicitly pass traceContext(), since context stops at that boundary.
export async function logSpan(event, fields, operation, remote, service) {
  const local = context.getStore();
  const parent = validId(remote?.trace_id) && validId(remote?.span_id) ? remote : validId(local?.trace_id) ? local : undefined;
  const span = { service: service || local?.service || 'relink-relay', environment: local?.environment || 'unknown', trace_id: parent?.trace_id || id(), span_id: id(), ...(parent ? { parent_span_id: parent.span_id } : {}) };
  return context.run(span, async () => {
    const start = Date.now();
    let ended = false;
    logEvent(`${event}.started`, fields);
    try {
      const result = await operation();
      if (result instanceof ReadableStream) {
        const reader = result.getReader();
        return new ReadableStream({
          async pull(controller) {
            try {
              const next = await reader.read();
              if (next.done) { emitEnd('completed', 'info', {}); controller.close(); }
              else controller.enqueue(next.value);
            } catch (error) { emitEnd('failed', 'error', { reason: errorKind(error) }); controller.error(error); }
          },
          async cancel(reason) {
            try { await reader.cancel(reason); emitEnd('cancelled', 'info', {}); }
            catch (error) { emitEnd('failed', 'error', { reason: errorKind(error) }); throw error; }
          },
        }, { highWaterMark: 0 });
      }
      const failed = result instanceof Response ? result.status >= 400 : result?.ok === false || !!result?.error;
      emitEnd(failed ? 'rejected' : 'completed', failed ? 'warn' : 'info', typeof result?.status === 'number' ? { status: result.status } : {});
      return result;
    } catch (error) {
      emitEnd('failed', 'error', { reason: errorKind(error) });
      throw error;
    }
    function emitEnd(outcome, level, extra) {
      if (ended) return;
      ended = true;
      // Duration is computed internally, never accepted from caller payloads.
      context.run({ ...span, duration_ms: Date.now() - start }, () => logEvent(`${event}.${outcome}`, { ...fields, ...extra }, level));
    }
  });
}

function errorKind(error) {
  return ['TypeError', 'RangeError', 'SyntaxError', 'AbortError', 'TimeoutError'].includes(error?.name) ? error.name : 'Error';
}

// Callers supply fixed event and step names. Keep messages, identifiers, keys and payloads out of logs.
export async function failureStep(event, step, operation) {
  try {
    return await operation();
  } catch (error) {
    const fields = { step };
    try {
      fields.reason = errorKind(error);
      const kvStatus = typeof error?.message === 'string' && /^KV (?:GET|PUT|DELETE|LIST) failed: (\d{3})\b/.exec(error.message);
      const status = kvStatus ? Number(kvStatus[1]) : error?.status;
      if (Number.isInteger(status) && status >= 400 && status <= 599) fields.status = status;
      if (error?.overloaded === true) fields.reason = 'overloaded';
      else if (error?.disconnected === true) fields.reason = 'disconnected';
    } catch { /* Non-standard thrown values still retain their stage. */ }
    logEvent(event, fields, 'error');
    throw error;
  }
}

export function withService(service, env, operation) {
  return context.run({ ...context.getStore(), service, environment: env?.RELAY_ENV === 'staging' || env?.ENVIRONMENT === 'staging' ? 'staging' : env?.LOG_ENV || 'unknown' }, operation);
}

export function requestTrace(request) {
  const trace_id = request.headers.get('x-intercontext-trace');
  const span_id = request.headers.get('x-intercontext-span');
  return validId(trace_id) && validId(span_id) ? { trace_id, span_id } : undefined;
}

// Use only for first-party service bindings. Never forward these headers to a
// user-supplied URL or an external model provider.
export function serviceFetch(binding, input, init) {
  const request = new Request(input, init);
  const current = traceContext();
  if (current) {
    request.headers.set('x-intercontext-trace', current.trace_id);
    request.headers.set('x-intercontext-span', current.span_id);
  }
  return binding.fetch(request);
}

export function observeWorker(service, worker, requestRoute) {
  const wrapped = { ...worker };
  for (const name of ['fetch', 'scheduled', 'email', 'queue']) {
    if (!worker[name]) continue;
    wrapped[name] = function (input, env, ctx) {
      const parent = name === 'fetch' ? requestTrace(input) : undefined;
      const operation = () => withService(service, env, () => logSpan(`worker.${name}`, {}, async () => {
        const result = await worker[name].call(worker, input, observeEnv(env), ctx);
        if (name !== 'fetch' || !(result instanceof Response) || result.status < 200) return result;
        if (requestRoute && result.status >= 500 && result.status <= 599) {
          logEvent(service === 'andbot-join' ? 'join.http.5xx' : 'relay.http.5xx', {
            http_method: /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(input.method) ? input.method : 'OTHER',
            // Migrated routes report the handler actually selected, including
            // aliases and auth failures. Legacy classification is labelled below.
            http_route: httpRouteFields().http_route || requestRoute(input),
            http_route_source: httpRouteFields().http_route ? 'matched' : 'legacy-category',
            status: result.status,
          }, 'warn');
        }
        const response = new Response(result.body, result);
        response.headers.set('X-Trace-Id', traceContext().trace_id);
        return response;
      }, parent, service));
      return name === 'fetch' && service === 'relink-relay' ? withHttpRouting(operation) : operation();
    };
  }
  return wrapped;
}

const services = new Set(['BIO_LLM', 'CONNECT', 'RENDER', 'RELAY', 'RELAY_STAGING', 'JOIN', 'JOIN_STAGING', 'STAGING_JOIN', 'HOOK', 'HOOK_STAGING', 'PROD', 'STAGING', 'ONEPAGER', 'DECK', 'TIV', 'HELLO', 'NEWS', 'ORAL', 'DIAN']);
const namespaces = new Set(['CONTACT', 'PERSON', 'DRAFT', 'VAULT']);
export function observeStub(binding, kind) {
  const rpcArities = rpcBindingArities[kind] || {};
  return new Proxy(binding, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      if (typeof value !== 'function') return value;
      if (key === 'fetch') return (input, init) => serviceFetch(target, input, init);
      const arity = Object.hasOwn(rpcArities, key) ? rpcArities[key] : undefined;
      if (arity === undefined) return (...args) => Reflect.apply(value, target, args);
      return (...args) => {
        const remote = traceContext();
        if (remote && args.length <= arity) {
          while (args.length < arity) args.push(undefined);
          args.push(remote);
        }
        return Reflect.apply(value, target, args);
      };
    },
  });
}

export async function deliveryReceipt(channel, outcome, receipt) {
  const fields = { channel, outcome };
  try { if (receipt) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(receipt)));
    fields.receipt_id = Array.from(new Uint8Array(digest)).map((n) => n.toString(16).padStart(2, '0')).join('').slice(0, 24);
  } } catch { /* A receipt digest must not turn a successful delivery into a retry. */ }
  logEvent('channel.receipt', fields, outcome === 'rejected' || outcome === 'unknown' ? 'warn' : 'info');
}

export function observeDelivery(channel, operation, reportsReceipt = false) {
  return logSpan('channel.send', { channel, delivery_id: id() }, async () => {
    try {
      const result = await operation();
      if (!reportsReceipt) await deliveryReceipt(channel, 'accepted', result?.message_id || result?.processQueryKey || (typeof result === 'string' ? result : undefined));
      return result;
    } catch (error) {
      await deliveryReceipt(channel, 'unknown');
      throw error;
    }
  });
}

export async function linkQueuedTraces(rows) {
  const current = traceContext();
  if (!current) return;
  const seen = new Set([current.trace_id]);
  for (const row of rows) {
    const parent = row.logContext;
    if (!validId(parent?.trace_id) || seen.has(parent.trace_id)) continue;
    seen.add(parent.trace_id);
    await logSpan('queue.batch_link', { linked_trace_id: current.trace_id }, async () => {}, parent);
  }
}

export function observeEnv(env) {
  if (!env) return env;
  return new Proxy({}, {
    ownKeys: () => Reflect.ownKeys(env),
    getOwnPropertyDescriptor: (_target, key) => Object.hasOwn(env, key) ? { enumerable: true, configurable: true } : undefined,
    set: (_target, key, value) => Reflect.set(env, key, value),
    has: (_target, key) => key in env,
    get(_target, key) {
      const value = env[key];
      if (!value) return value;
      if (services.has(key)) return observeStub(value, key);
      if (namespaces.has(key)) return new Proxy(value, {
        get(namespace, method) {
          if (method === 'get') return (...args) => observeStub(namespace.get(...args), key);
          const member = Reflect.get(namespace, method, namespace);
          return typeof member === 'function' ? member.bind(namespace) : member;
        },
      });
      return value;
    },
  });
}

// Migrated logs retain their source event and safe numerical/status metadata.
// Free text and arbitrary objects can contain user content or credentials.
const numericKeys = new Set(['status', 'code', 'count', 'n', 'ms', 'in', 'out', 'cost', 'attempt', 'tries', 'tokens', 'input_tokens', 'output_tokens']);
export function createLogger(service, component) {
  const write = (level, event, location, values) => {
    const metadata = {};
    try { values.forEach((value, index) => {
      if (typeof value === 'number' && Number.isFinite(value) || typeof value === 'boolean') metadata[`value_${index}`] = value;
      if (typeof value === 'string' && value.startsWith('{') && value.length <= 8192) {
        try { value = JSON.parse(value); } catch { return; }
      }
      if (value && typeof value === 'object') {
        for (const key of numericKeys) if (typeof value[key] === 'number' && Number.isFinite(value[key])) metadata[key] = value[key];
        for (const key of ['model', 'via']) if (typeof value[key] === 'string' && /^[a-zA-Z0-9_./-]{1,100}$/.test(value[key])) metadata[key] = value[key];
        if (value instanceof Error) {
          metadata.error_type = errorKind(value);
          const stack = String(value.stack || '');
          const header = `${value.name}: ${value.message}`;
          const frames = stack.startsWith(header) ? stack.slice(header.length) : '';
          const site = frames.match(/^\s+at (?:[^\n]*[/( ])?([\w.-]+\.[cm]?[jt]s:\d+:\d+)\)?$/m);
          if (site) metadata.error_site = site[1];
        }
      }
    }); } catch { metadata.extraction_failed = true; }
    const record = { schema_version: 1, timestamp: new Date().toISOString(), environment: 'unknown', service, trace_id: null, span_id: null, ...context.getStore(), ...httpRouteFields(), component, event, message: event, level, location, metadata };
    try { output(record); } catch { /* Logging is best effort. */ }
  };
  return Object.fromEntries(['log', 'info', 'warn', 'error', 'debug'].map((level) => [level, (event, location, ...values) => write(level === 'log' ? 'info' : level, event, location, values)]));
}

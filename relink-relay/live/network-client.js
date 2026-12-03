import { fetchPublic, publicHttpUrl, readPublicText } from './public-fetch.js';

const HANDLE = /^[a-z][a-z0-9-]{1,47}$/;
const TOKEN = /^nja_([a-z][a-z0-9-]{1,47})\.([1-9][0-9]{0,14})\.[a-f0-9]{64}$/;
const errors = new Map([[401, 'invalid_token'], [403, 'target_not_shared'], [404, 'network_join_disabled'], [429, 'rate_limited'], [503, 'temporarily_unavailable']]);
const messages = {
  not_configured: 'Set a Network origin and access token.',
  owner_required: 'Network is only available to the verified owner of this access token.',
  origin_changed: 'Get a new access token for the configured Network origin.',
  configuration_changed: 'Network configuration changed. Try again with the current settings.',
  invalid_token: 'The Network access token is no longer valid.', network_join_disabled: 'The hosted Network is not enabled.',
  invalid_request: 'Use a valid target handle and a short text question.', invalid_response: 'The Network returned an unexpected response.',
  target_not_shared: 'This Agent does not share answers with you.', rate_limited: 'Too many Network questions. Try again later.',
  temporarily_unavailable: 'The Network could not be verified right now. Try again later.',
};
const fail = (error) => ({ ok: false, error, message: messages[error] });
const encoder = new TextEncoder();

function configuration(env) {
  const rawOrigin = env?.INTERCONTEXT_NETWORK_ORIGIN;
  const token = env?.INTERCONTEXT_NETWORK_ACCESS_TOKEN;
  if (typeof rawOrigin !== 'string' || !rawOrigin || typeof token !== 'string' || !token) return { error: 'not_configured' };
  const fields = TOKEN.exec(token);
  if (!fields) return { error: 'invalid_token' };
  try {
    const url = publicHttpUrl(rawOrigin, { httpsOnly: true, defaultPort: true });
    if (url.href !== `${url.origin}/` || ![url.origin, url.href].includes(rawOrigin)) return { error: 'not_configured' };
    return { origin: url.origin, token, handle: fields[1], generation: Number(fields[2]) };
  } catch {
    return { error: 'not_configured' };
  }
}

export function createNetworkClient({ fetcher } = {}) {
  const installations = new WeakMap();
  const origins = new Map();

  function snapshot(env) {
    const config = configuration(env);
    if (!env || typeof env !== 'object') return config;
    let state = installations.get(env);
    if (!state) {
      state = { revision: 0 };
      installations.set(env, state);
    }
    if (config.token) {
      const tokenId = `${config.handle}.${config.generation}.${config.token.slice(-24)}`;
      const firstOrigin = origins.get(tokenId);
      if (firstOrigin && firstOrigin !== config.origin) config.error = 'origin_changed';
      else origins.set(tokenId, config.origin);
    }
    if (config.origin !== state.origin || config.token !== state.token || config.error !== state.error) {
      Object.assign(state, { origin: config.origin, token: config.token, error: config.error, revision: state.revision + 1 });
    }
    return { ...config, revision: state.revision, transport: { LOCAL_PUBLIC_FETCH_URL: env.LOCAL_PUBLIC_FETCH_URL, LOCAL_PUBLIC_FETCH_KEY: env.LOCAL_PUBLIC_FETCH_KEY } };
  }

  async function post(env, config, path, payload, limit) {
    try {
      const endpoint = `${config.origin}${path}`;
      const { response } = await fetchPublic(endpoint, {
        env: config.transport, fetcher, method: 'POST', followRedirects: false,
        validate(url) { if (url.href !== endpoint) throw new Error('Unexpected Network URL'); },
        headers: { authorization: `Bearer ${config.token}`, 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (response.redirected || response.status !== 200) {
        await response.body?.cancel();
        return fail(response.redirected ? 'invalid_response' : errors.get(response.status) || 'invalid_response');
      }
      if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) {
        await response.body?.cancel();
        return fail('invalid_response');
      }
      const text = await readPublicText(response, limit);
      if (text === null) return fail('invalid_response');
      try { return { ok: true, value: JSON.parse(text) }; } catch { return fail('invalid_response'); }
    } catch {
      return fail('temporarily_unavailable');
    }
  }

  async function verify(env, config, ownerHandle) {
    const unavailable = (reason) => ({ available: false, reason });
    if (config.error) return unavailable(config.error);
    if (typeof ownerHandle !== 'string' || ownerHandle !== config.handle) return unavailable('owner_required');
    const result = await post(env, config, '/network/session', { version: 1 }, 4096);
    if (snapshot(env).revision !== config.revision) return unavailable('configuration_changed');
    if (!result.ok) return unavailable(result.error);
    const reply = result.value;
    if (reply?.ok !== true || reply.version !== 1 || reply.status !== 'active' ||
        reply.handle !== config.handle || reply.generation !== config.generation || !Number.isSafeInteger(reply.expires_at) ||
        !Array.isArray(reply.scopes) || !reply.scopes.every((scope) => typeof scope === 'string') || !reply.scopes.includes('a2a:ask')) return unavailable('invalid_response');
    if (reply.expires_at <= Date.now()) return unavailable('invalid_token');
    return { available: true, handle: reply.handle, generation: reply.generation, expires_at: reply.expires_at, scopes: ['a2a:ask'] };
  }

  async function getNetworkCapability(env, { ownerHandle } = {}) {
    return verify(env, snapshot(env), ownerHandle);
  }

  async function askNetwork(env, { ownerHandle, target, question } = {}) {
    const config = snapshot(env);
    if (typeof target !== 'string' || !HANDLE.test(target) || typeof question !== 'string' || !question.trim() || question.length > 4000) return fail('invalid_request');
    const id = crypto.randomUUID();
    const payload = { jsonrpc: '2.0', id, method: 'message/send', params: { message: { parts: [{ kind: 'text', text: question.trim() }] } } };
    if (encoder.encode(JSON.stringify(payload)).length > 8192) return fail('invalid_request');
    const capability = await verify(env, config, ownerHandle);
    if (!capability.available) return fail(capability.reason);
    if (snapshot(env).revision !== config.revision) return fail('configuration_changed');
    const result = await post(env, config, `/network/a2a/${target}`, payload, 65_536);
    if (snapshot(env).revision !== config.revision) return fail('configuration_changed');
    if (!result.ok) return result;
    const reply = result.value;
    const message = reply?.result;
    if (reply?.jsonrpc !== '2.0' || reply.id !== id || 'error' in reply || message?.kind !== 'message' || message.role !== 'agent' ||
        typeof message.messageId !== 'string' || !message.messageId || !Array.isArray(message.parts) || !message.parts.length ||
        !message.parts.every((part) => part?.kind === 'text' && typeof part.text === 'string')) return fail('invalid_response');
    const answer = message.parts.map(({ text }) => text).join('\n').trim();
    return answer ? { ok: true, answer: answer.replace(/\bnja_[a-z][a-z0-9-]{1,47}\.[1-9][0-9]{0,14}\.[a-f0-9]{64}\b/g, '[redacted]') } : fail('invalid_response');
  }

  return { getNetworkCapability, askNetwork };
}

export const { getNetworkCapability, askNetwork } = createNetworkClient();

import { receiveOnce } from "./instant/inbound-receipt.js";
import { resolveRoute } from './http-routing.js';
import { secretEqual } from './identity-im.js';
import { WXKF_TRANSPORT_HEADER } from './instant/test-env-keys.js';

const production = path => (url, request, { env }) => env.RELAY_ENV !== 'staging' && url.pathname === path ? {} : null;
const staging = path => (url, request, { env }) => env.RELAY_ENV === 'staging' && url.pathname === path ? {} : null;
export const testenvRouteDefinitions = [
  { id: 'testenv.keys', path: '/testenv/keys', methods: null, auth: 'internal-testenv', match: production('/testenv/keys'),
    handle: ({ request, dependencies: { env, json, TESTENV_KEYS } }) => {
      if (request.method !== 'POST') return null;
      const response = json(Object.fromEntries(TESTENV_KEYS.filter(n => env[n]).map(n => [n, env[n]])));
      response.headers.set(WXKF_TRANSPORT_HEADER, '1');
      return response;
    } },
  { id: 'testenv.bound', path: '/testenv/bound', methods: null, auth: 'internal-testenv', match: production('/testenv/bound'),
    handle: async ({ request, dependencies: { env, json } }) => {
      if (request.method !== 'POST') return null;
      const b = await request.json().catch(() => ({})), kind = ['loop', 'feishu', 'wxkf', 'dingtalk'].includes(b?.kind) ? b.kind : null, who = String(b?.who || '').trim();
      if (!kind || !who || who.length > 200) return json({ error: 'bad_request' }, 400);
      return json({ bound: !!await env.RL.get(`testenv:${kind}:${who}`) });
    } },
  { id: 'testenv.person', path: '/testenv/person/:handle', methods: ['POST'], auth: 'forwarded-testenv',
    match: (url, request, { env }) => { const m = env.RELAY_ENV === 'staging' && url.pathname.match(/^\/testenv\/person\/([\w-]+)$/); return m && { handle: m[1].toLowerCase() }; },
    handle: async ({ request, params: { handle }, dependencies: { env, json, doStub } }) => json(await doStub(env.PERSON, handle).loadAll(await request.json())) },
  // the reverse of testenv.person (12-01, the user: "把它 stage 的上下文复制到生产，包括设定什么的，直接发生产"): production asks for
  // one person's agent state on staging (state, chunks, figures, source text; never the mailbox) and loads it itself
  { id: 'testenv.person-dump', path: '/testenv/person-dump/:handle', methods: ['POST'], auth: 'forwarded-testenv',
    match: (url, request, { env }) => { const m = env.RELAY_ENV === 'staging' && url.pathname.match(/^\/testenv\/person-dump\/([\w-]+)$/); return m && { handle: m[1].toLowerCase() }; },
    handle: async ({ params: { handle }, dependencies: { env, json, doStub } }) => json(await doStub(env.PERSON, handle).dumpAll()) },
  { id: 'testenv.hand', path: '/testenv/hand', methods: ['POST'], auth: 'forwarded-testenv', match: staging('/testenv/hand'),
    handle: async ({ request, dependencies: { env, json } }) => {
      const b = await request.json().catch(() => ({}));
      const codes = (Array.isArray(b?.codes) ? b.codes : []).map(c => String(c).toUpperCase()).filter(c => /^H[A-HJ-NP-Z2-9]{7}$/.test(c)).slice(0, 3);
      for (const c of codes) if (await env.RL.get(`hand:${c}`)) return json({ found: true });
      return json({ found: false });
    } },
  { id: 'testenv.dingtalk', path: '/testenv/dingtalk', methods: ['POST'], auth: 'forwarded-testenv', match: staging('/testenv/dingtalk'),
    handle: async ({ request, dependencies: { env, dingtalkIn, dingtalkWebhookDeps, projectLog } }) => {
      // __app: the DingTalk app it came for (another app than the default one, instant/dingtalk.js)
      const { __app = '', ...b } = await request.json();
      try { await dingtalkIn(env, b, dingtalkWebhookDeps, String(__app)); return new Response('ok'); }
      catch (e) { projectLog.error('testenv dingtalk', 7346, e); return new Response('not queued', { status: 503 }); }
    } },
  { id: 'testenv.wxkf', path: '/testenv/wxkf', methods: ['POST'], auth: 'forwarded-testenv', match: staging('/testenv/wxkf'),
    handle: async ({ request, dependencies: { env, wxkfOne, projectLog } }) => {
      const b = await request.json();
      try {
        await receiveOnce(env, b.m.msgid && `wxkf:msg:${b.m.msgid}`, 3 * 86400, () => wxkfOne(env, b.m, b.t));
        return new Response('ok');
      } catch (e) { projectLog.error('testenv wxkf', 7347, e); return new Response('not queued', { status: 503 }); }
    } },
  // Unknown staging paths/methods also require forwarding, then continue to
  // the original admin/404 fallback. This definition is a namespace gate.
  { id: 'testenv.fallback', path: '/testenv/*', methods: null, auth: 'forwarded-testenv',
    match: (url, request, { env }) => env.RELAY_ENV === 'staging' && url.pathname.startsWith('/testenv/') ? {} : null,
    handle: () => null },
];
export function matchTestenvRoute(request, url, env) { return resolveRoute(testenvRouteDefinitions, request, url, { env }); }
export const testenvRouteGuards = {
  'internal-testenv': async ({ request, url, dependencies: { env, json } }) => {
    // The host restriction applies to every method, before credential checks.
    if (url.hostname !== 'relay') return json({ error: 'not_found' }, 404);
    if (request.method === 'POST' && (!env.TESTENV_KEY || !await secretEqual(request.headers.get('x-testenv-key') || '', env.TESTENV_KEY))) return json({ error: 'not_found' }, 404);
    return null;
  },
  'forwarded-testenv': async ({ request, dependencies: { env, json } }) =>
    await secretEqual(request.headers.get('x-testenv') || '', env.TESTENV_CODE || '') ? null : json({ error: 'test_only' }, 403),
};

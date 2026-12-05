import { resolveRoute } from '../http-routing.js';
import { feishuWebhook } from './feishu-webhook.js';
import { dingtalkWebhook } from './dingtalk-webhook.js';
import { dingtalkApp, dingtalkAppKeys } from './dingtalk.js';
import { wxkfWebhook } from './wxkf-webhook.js';

// null methods deliberately delegates method handling (including OPTIONS) to
// the existing web handler. Channel methods remain restricted at the router.
const endpoint = (definition) => ({
  ...definition, match: url => url.pathname === definition.path ? {} : null,
});
export const instantRouteDefinitions = [
  endpoint({ id: 'web.chat', path: '/chat', methods: null, auth: 'forwarded-web',
    handle: ({ request, dependencies: d }) => d.publicChat(request, d.env, d.ctx) }),
  endpoint({ id: 'web.handoff', path: '/handoff', methods: null, auth: 'forwarded-web',
    handle: ({ request, dependencies: d }) => d.publicHandoff(request, d.env) }),
  endpoint({ id: 'web.held', path: '/held', methods: null, auth: 'forwarded-web',
    handle: ({ request, dependencies: d }) => d.publicHeld(request, d.env) }),
  endpoint({ id: 'web.self', path: '/self', methods: null, auth: 'forwarded-web',
    handle: ({ request, dependencies: d }) => d.publicSelf(request, d.env, d.ctx) }),
  endpoint({ id: 'web.scene.pick', path: '/scene-pick', methods: null, auth: 'forwarded-web',
    handle: ({ request, dependencies: d }) => d.publicScenePick(request, d.env) }),
  endpoint({ id: 'web.scene.pick.use', path: '/scene-pick/use', methods: null, auth: 'forwarded-web',
    handle: ({ request, dependencies: d }) => d.publicScenePick(request, d.env, true) }),
  endpoint({ id: 'web.self.file', path: '/self/file', methods: null, auth: 'forwarded-web',
    handle: ({ request, dependencies: d }) => d.publicSelfFile(request, d.env) }),
  endpoint({ id: 'web.connect', path: '/connect', methods: null, auth: 'forwarded-web',
    handle: ({ request, dependencies: d }) => d.publicConnect(request, d.env) }),
  endpoint({ id: 'web.settings', path: '/settings', methods: null, auth: 'web-handler',
    handle: ({ request, dependencies: d }) => d.publicSettings(request, d.env) }),
  endpoint({ id: 'web.whoami', path: '/whoami', methods: null, auth: 'forwarded-web',
    handle: ({ request, dependencies: d }) => d.publicWhoami(request, d.env) }),
  endpoint({ id: 'web.shown', path: '/shown', methods: null, auth: 'web-handler',
    handle: ({ request, dependencies: d }) => d.publicShown(request, d.env) }),
  endpoint({ id: 'channel.loop', path: '/loop', methods: ['POST'], auth: 'forwarded-channel',
    handle: ({ request, dependencies: d }) => d.loopWebhook(request, d.env, d.ctx) }),
  endpoint({ id: 'channel.feishu', path: '/feishu', methods: ['POST'], auth: 'forwarded-channel',
    handle: ({ request, dependencies: d }) => feishuWebhook(request, d.env, d.ctx, d.feishuWebhookDeps) }),
  // another Feishu app's events: /feishu/<key>, its key listed in FEISHU_APPS (feishu.js)
  { id: 'channel.feishu.app', path: '/feishu/:app', methods: ['POST'], auth: 'forwarded-channel',
    match: (url) => { const m = url.pathname.match(/^\/feishu\/([a-z0-9_-]{1,32})$/); return m ? { app: m[1] } : null; },
    handle: ({ request, params, dependencies: d }) => feishuWebhook(request, d.env, d.ctx, d.feishuWebhookDeps, params.app) },
  endpoint({ id: 'channel.dingtalk', path: '/dingtalk', methods: ['GET', 'HEAD', 'POST'], auth: 'forwarded-channel',
    handle: ({ request, dependencies: d }) => dingtalkWebhook(request, d.env, d.ctx, d.dingtalkWebhookDeps) }),
  endpoint({ id: 'channel.wxkf', path: '/wxkf', methods: ['GET', 'POST'], auth: 'forwarded-channel',
    handle: ({ request, dependencies: d }) => wxkfWebhook(request, d.env, d.ctx) }),
  // another WeChat customer-service app's callbacks: /wxkf/<key>, its key in WXKF_APPS (wxkf.js)
  { id: 'channel.wxkf.app', path: '/wxkf/:app', methods: ['GET', 'POST'], auth: 'forwarded-channel',
    match: (url) => { const m = url.pathname.match(/^\/wxkf\/([a-z0-9_-]{1,32})$/); return m ? { app: m[1] } : null; },
    handle: ({ request, params, dependencies: d }) => wxkfWebhook(request, d.env, d.ctx, params.app) },
  // ?app=<key>: another DingTalk app's connection (instant/dingtalk.js DINGTALK_APPS)
  endpoint({ id: 'channel.dingtalk.status', path: '/dingtalk/status', methods: ['GET'], auth: 'status',
    handle: async ({ request, url, dependencies: d }) => {
      const key = url.searchParams.get('app') || '';
      if (key && !dingtalkAppKeys(d.env).includes(key)) return d.json({ error: 'not_found' }, 404);
      // The cron and the stream object own startup and reconnects.
      const state = await d.doStub(d.env.CONTACT, key ? `_dingtalk_link:${key}` : '_dingtalk_link')
        .dingtalkStatus().catch(() => ({ connected: false }));
      if (!d.isAdmin?.(request)) return d.json({ connected: state.connected });
      const robot = await d.env.RL?.get(key ? `dingtalk:robotid:${key}` : 'dingtalk:robotid').catch(() => null);
      return d.json(robot ? { ...state, robot_id: robot } : state);
    } }),
  endpoint({ id: 'channel.dingtalk.local-start', path: '/admin/dingtalk/start', methods: ['POST'], auth: 'local-operator',
    handle: async ({ dependencies: d }) => {
      const apps = ['', ...dingtalkAppKeys(d.env)].filter(key => {
        const app = dingtalkApp(d.env, key);
        return app?.id && app.secret;
      });
      const results = await Promise.allSettled(apps.map(key =>
        d.doStub(d.env.CONTACT, key ? `_dingtalk_link:${key}` : '_dingtalk_link').dingtalkStart(key)));
      const failed = results.filter(result => result.status === 'rejected').length;
      return d.json({ attempted: apps.length, failed }, failed ? 502 : 200);
    } }),
];

export function matchInstantRoute(request, url) {
  return resolveRoute(instantRouteDefinitions, request, url);
}

// These are the router's environment gates. Session authorization and provider
// signatures remain in the original handlers, before any business side effects.
export const instantRouteGuards = {
  'local-operator': ({ request, dependencies: d }) => (d.env.LOG_ENV !== 'local')
    ? d.json({ error: 'not_found' }, 404) : d.isAdmin?.(request) ? null : d.json({ error: 'unauthorized' }, 401),
  'forwarded-web': () => null,
  'forwarded-channel': () => null,
  'web-handler': () => null,
  status: () => null,
};

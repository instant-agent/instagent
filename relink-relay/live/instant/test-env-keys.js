export const TESTENV_KEYS = [
  'DINGTALK_APP_KEY', 'DINGTALK_APP_SECRET', 'FEISHU_APP_ID', 'FEISHU_APP_NAME', 'FEISHU_APP_SECRET',
  'FEISHU_ENCRYPT_KEY', 'FEISHU_VERIFY_TOKEN', 'LOOP_API_KEY', 'WEBHOOK_SECRET', 'WXKF_CORPID', 'WXKF_SECRET',
  'WXKF_AESKEY', 'WXKF_TOKEN', 'WXKF_API_BASE', 'WXKF_PROXY_KEY', 'OPENROUTER_API_KEY',
  // instagent's own Feishu app (11-30, feishu.js FEISHU_APPS)
  'FEISHU_APP_ID_INSTAGENT', 'FEISHU_APP_SECRET_INSTAGENT', 'FEISHU_VERIFY_TOKEN_INSTAGENT', 'FEISHU_ENCRYPT_KEY_INSTAGENT',
  // and its DingTalk robot (11-30, dingtalk.js DINGTALK_APPS)
  'DINGTALK_APP_KEY_INSTAGENT', 'DINGTALK_APP_SECRET_INSTAGENT',
  // and its WeChat customer-service app (12-01, wxkf.js WXKF_APPS)
  'WXKF_SECRET_ANETWORK', 'WXKF_TOKEN_ANETWORK', 'WXKF_AESKEY_ANETWORK',
];
export const WXKF_TRANSPORT_HEADER = 'x-testenv-wxkf-transport';
const canBorrow = env => env.RELAY_ENV === 'staging' && !!env.PROD && !!env.TESTENV_KEY;
const DEFAULT_WXKF_BASE = 'https://qyapi.weixin.qq.com';

// Staging asks production for these once every few minutes per isolate, not on every request (11-30: ~6,100 calls in
// 20 minutes, one a request): keys are kept KEYS_TTL (5 min; a minute while production has not said how WeChat is sent,
// so a staged-first rollout is picked up soon); a failed ask keeps the last keys and waits RETRY_TTL before asking again,
// and with no keys yet it answers null for that while instead of asking on every request.
export const KEYS_TTL = 300_000, KEYS_TTL_UNKNOWN = 60_000, RETRY_TTL = 30_000;
export function createTestEnvKeyLoader(now = Date.now) {
  // A Worker isolate serves one deployment. Cache resolved data, not an I/O promise owned by another request.
  let cached, failedUntil = 0;
  return async env => {
    if (!canBorrow(env)) return null;
    if (cached?.expires > now()) return cached;
    if (failedUntil > now()) return cached || null;
    const failed = () => { failedUntil = now() + RETRY_TTL; return cached || null; };
    try {
      const response = await env.PROD.fetch(new Request('https://relay/testenv/keys', {
        method: 'POST', headers: { 'x-testenv-key': env.TESTENV_KEY },
      }));
      if (!response.ok) return failed();
      const keys = await response.json();
      if (!keys || typeof keys !== 'object' || Array.isArray(keys)) return failed();
      // Old production may omit transport fields. A versioned response also explicitly supports a direct endpoint.
      const transportKnown = response.headers.get(WXKF_TRANSPORT_HEADER) === '1' || !!keys.WXKF_API_BASE;
      cached = { keys, transportKnown, expires: now() + (transportKnown ? KEYS_TTL : KEYS_TTL_UNKNOWN) };
      failedUntil = 0;
      return cached;
    } catch { return failed(); }
  };
}

const load = createTestEnvKeyLoader();
export async function testEnvKeys(env) {
  if (!canBorrow(env) || env.FEISHU_APP_ID) return;
  const bundle = await load(env);
  if (!bundle) return;
  for (const name of TESTENV_KEYS) {
    // Resolve transport at send time, even on a long-lived ContactThread or after other keys were borrowed.
    if (name !== 'WXKF_API_BASE' && name !== 'WXKF_PROXY_KEY' && bundle.keys[name] && !env[name]) env[name] = bundle.keys[name];
  }
}

export async function wxkfTransport(env, loadKeys = load) {
  if (env.WXKF_API_BASE || env.RELAY_ENV !== 'staging' || !env.PROD) {
    return { base: env.WXKF_API_BASE || DEFAULT_WXKF_BASE, proxyKey: env.WXKF_PROXY_KEY };
  }
  if (!env.TESTENV_KEY) throw new Error('staging WeChat transport unavailable');
  const bundle = await loadKeys(env);
  if (!bundle?.transportKnown || !bundle.keys.WXKF_API_BASE && bundle.keys.WXKF_PROXY_KEY) {
    throw new Error('staging WeChat transport unavailable');
  }
  return bundle.keys.WXKF_API_BASE
    ? { base: bundle.keys.WXKF_API_BASE, proxyKey: env.WXKF_PROXY_KEY || bundle.keys.WXKF_PROXY_KEY }
    : { base: DEFAULT_WXKF_BASE, proxyKey: undefined };
}

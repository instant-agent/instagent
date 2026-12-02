// The credentials borrowed on staging can reach real devices. Operator sends require a
// positive production answer; a recent forwarded message alone is not authorization.
export async function productionTestBound(env, kind, who) {
  if (!kind || !who || !env.PROD || !env.TESTENV_KEY) return null;
  try {
    const r = await env.PROD.fetch(new Request('https://relay/testenv/bound', {
      method: 'POST', headers: { 'x-testenv-key': env.TESTENV_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ kind, who }),
    }));
    const data = r.ok ? await r.json() : null;
    return typeof data?.bound === 'boolean' ? data.bound : null;
  } catch { return null; }
}

export async function operatorLoopAllowed(env, contact) {
  if (env.RELAY_ENV !== 'staging') return true;
  // Loop takes a phone number or Apple ID as a private recipient.
  const digits = typeof contact === 'string' && /^[+()\d .-]+$/.test(contact) ? contact.replace(/\D/g, '') : '';
  if (!/^\d{7,15}$/.test(digits) && !/^[^\s@|]+@[^\s@|]+\.[^\s@|]+$/.test(contact)) return false;
  return await productionTestBound(env, 'loop', contact) === true;
}

const isLoopChannel = ch => ch === 'imessage' || ch === 'whatsapp';
export const isLoopChat = me => !!me?.chat && isLoopChannel(me.ch);

export async function operatorWebNoticeAllowed(env, me, who, dingTarget) {
  if (isLoopChat(me)) return operatorLoopAllowed(env, me.chat);
  if (!me?.chat || who?.kind !== me.ch || !who?.id) return false;
  if (me.ch === 'feishu') return me.privateUser === who.id && await productionTestBound(env, 'feishu', who.id) === true;
  if (me.ch === 'dingtalk') return dingTarget?.p2p === true && dingTarget.staff === who.id
    && await productionTestBound(env, 'dingtalk', who.id) === true;
  if (me.ch !== 'wxkf') return false;
  const [account, recipient, extra] = String(me.chat).split('|');
  return !!account && !!recipient && extra === undefined && recipient === who.id
    && await productionTestBound(env, 'wxkf', recipient) === true;
}

// Regular queued pushes retain the fallback for a recent production-forwarded event.
export async function testBoundFor(env, storage, contact, me, recentDays, { strict = false, loopTarget, requireLoop = false } = {}) {
  if (loopTarget) return operatorLoopAllowed(env, loopTarget);
  if (requireLoop && !isLoopChat(me)) return false;
  const kind = ['feishu', 'wxkf', 'dingtalk'].includes(me?.ch) ? me.ch
    : isLoopChannel(me?.ch) || !contact.startsWith('web-') ? 'loop' : null;
  if (!kind) return false;
  const who = kind === 'loop' ? null : await storage.get('im:who');
  const id = kind === 'loop' ? me?.chat || (!contact.startsWith('web-') ? contact : null) : who?.kind === kind ? who.id : null;
  const bound = await productionTestBound(env, kind, id);
  return bound ?? (!strict && Date.now() - (await storage.get('tb:at') || 0) < recentDays * 864e5);
}

export const operatorNoticeSent = via => isLoopChannel(via) || ['wxkf', 'feishu', 'dingtalk'].includes(via);

export const NOT_IN_TEST = { error: "not in the test environment: on staging an operator's send goes only to a contact that came in through test:<code>" };

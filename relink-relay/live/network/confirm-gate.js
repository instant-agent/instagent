// Five turns before confirming (11-30, issue #442, the user: "如果用户没有 confirm 他的 agent 和域名，他应该只能在对话框里说五轮话
// （包括 IM 里面）。然后我要再给他推提醒：这个需要去 confirm，需要去 set in agent").
//
// Who: someone whose own agent was prepared for them and not yet confirmed (unlisted:<handle>, listOnClaim lists it when
// they confirm). Someone with no agent at all is not counted: setting one up happens in this same chat.
// What counts: one turn the network answers, per person (their handle), across the web page and every app they write from;
// codes, hand-overs and bindings are answered before this and never count.
// CONFIRM_GATE = the number of turns ("5"); unset or 0 is off. The turn that reaches the number gets its answer and then the
// reminder; every turn after it gets the reminder alone, until they confirm.
const TTL = 90 * 86400;

export function confirmGateTurns(env) {
  const n = Math.round(+env.CONFIRM_GATE || 0);
  return n > 0 ? n : 0;
}

// { answer: true } runs the turn as usual; { answer: true, remind: true } runs it and then reminds; { answer: false } only
// reminds. null when the gate does not apply to them.
export async function confirmGate(env, me) {
  const n = confirmGateTurns(env);
  if (!n || !me) return null;
  if (!await env.RL.get(`unlisted:${me}`).catch(() => null)) return null;
  const key = `gate:turns:${me}`, used = +(await env.RL.get(key).catch(() => null)) || 0;
  await env.RL.put(key, String(used + 1), { expirationTtl: TTL });
  return used + 1 < n ? { answer: true, used: used + 1, n } : used + 1 === n ? { answer: true, remind: true, used: used + 1, n } : { answer: false, used: used + 1, n };
}

// the reminder: the network's own line, with where they confirm (their page, by a link that signs them in when there is one)
export function confirmGateLine(zh, { me, host, link }) {
  const where = link || (host ? `https://${host}` : "");
  return zh
    ? `你的 agent @${me}${host ? ` 和地址 ${host}` : ""} 还没确认。确认之前，我们先聊到这里。去确认一下、把 agent 设好，就能接着聊${where ? `：${where}` : "。"}`
    : `Your agent @${me}${host ? ` and its address ${host}` : ""} ${host ? "aren't" : "isn't"} confirmed yet, so we'll pause here until ${host ? "they are" : "it is"}. Confirm and set up your agent to carry on${where ? `: ${where}` : "."}`;
}

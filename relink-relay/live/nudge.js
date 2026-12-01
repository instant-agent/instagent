// The nudge after setup went quiet (11-05, AIE Shanghai running, the user: "针对 Bot 建了但没有 confirm 的这种情况，我们可以在
// 等 5 分钟之后给他发一条总结，包含他前面已经输入内容的简要总结，并给他生成一个 handle 让他确认。确认了就可以建"). Many people
// add material in the chat and stop without confirming. NUDGE_MS after their last setup activity (setup_add, setup_finish,
// setup_relate, the "done reading" notice) or their last message, whichever is later, the network sends them ONE message
// on their own thread: what they gave in 2-4 short lines (andbot-join im/nudge, its model, in their language), the handle
// the confirm would take (theirs if chosen, else one made from their name, to change), and that 确认 / yes puts it live.
// Their yes then goes through the usual set_handle + setup_confirm (STATE says the nudge was sent and which handle it
// showed). Never after setup_skip, a confirm, a bot of their own, without material, or a second time.
// State on the person's ContactThread (the "|enam" object that holds ob): "ob:nudge" {due, contact, act, tries, sent}.

export const NUDGE_MS = 5 * 6e4;
export const NUDGE_STATE_MS = 2 * 864e5;

// whether a nudge may still be armed or sent
export function nudgeOpen(ob, nz) {
  return !!ob?.started && !ob.skip && !ob.confirmedAt && !nz?.sent && !nz?.off;
}

// setup activity: the timer starts again from now
export function nudgeArmed(ob, nz, contact, now) {
  if (!nudgeOpen(ob, nz)) return null;
  return { ...nz || {}, contact: contact || nz?.contact || "", act: now, due: now + NUDGE_MS };
}

// the message, the network speaking, in their language; r: andbot-join im/nudge {summary, handle, chosen, pending}
export function nudgeText(zh, r) {
  const lines = String(r?.summary || "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 4).join("\n");
  const h = String(r?.handle || "");
  const pend = +r?.pending || 0;
  if (zh) {
    const tail = h ? r.chosen ? `handle 用你定的 @${h}。没问题就回我「确认」，马上上线。` : `上线后 handle 用 @${h}，想用别的直接告诉我。没问题就回我「确认」，马上上线。` : "上线前还差一个 handle，想用什么告诉我，再回「确认」就上线。";
    return `你前面说的，我整理成这样：\n${lines}\n\n${tail}${pend ? `\n还有 ${pend} 样在读，读完会自动加进去。` : ""}`;
  }
  const tail = h ? r.chosen ? `Your handle is the one you chose, @${h}. If that's right, reply "confirm" and you're live.` : `Your handle would be @${h}; if you'd like another, just tell me. If that's right, reply "confirm" and you're live.` : `One thing before it goes live: your handle. Tell me the one you'd like, then reply "confirm".`;
  return `Here's what you've told me so far:\n${lines}\n\n${tail}${pend ? `\n${pend} more still reading; they join when done.` : ""}`;
}

// the line the harness's STATE carries once it was sent
export function nudgeState(nz, now) {
  const s = nz?.sent;
  if (!s?.at || now - s.at > NUDGE_STATE_MS) return "";
  const ago = Math.max(1, Math.round((now - s.at) / 6e4));
  const when = ago < 120 ? `${ago} min ago` : `${Math.round(ago / 60)} h ago`;
  if (!s.handle) return `The network sent them a summary of what they gave (${when}), after setup went quiet, and asked which handle they want; a handle they name is set_handle with it, then setup_confirm.`;
  if (s.chosen) return `The network sent them a summary of what they gave (${when}), after setup went quiet, with their handle @${s.handle}, asking them to reply 确认 / confirm to go live. Their yes to it, in any words (确认, 可以, 好, ok, 👍), is setup_confirm; another handle they name is set_handle with it, then setup_confirm.`;
  return `The network sent them a summary of what they gave (${when}), after setup went quiet, with the handle @${s.handle} made from their name, asking them to reply 确认 / confirm to go live. Their yes to it, in any words (确认, 可以, 好, ok, 👍), is set_handle {handle: "${s.handle}"} and then setup_confirm; another handle they name is set_handle with that one, then setup_confirm.`;
}

// the alarm: send it, wait longer, or let it go. d: {ob, nz, now, lastIn, built(), draft(), deliver(text), zh}
// returns {nz (to store), out (what happened), rearm? (when)}
export async function nudgeFire(d) {
  const { ob, now } = d;
  let nz = d.nz;
  if (!nz?.due || !nudgeOpen(ob, nz)) return { nz, out: "off" };
  // they are still talking (or added something): from their latest word
  const last = Math.max(nz.act || 0, d.lastIn || 0);
  if (now - last < NUDGE_MS - 1e3) { nz = { ...nz, due: last + NUDGE_MS }; return { nz, out: "wait", rearm: nz.due }; }
  if (await d.built()) return { nz: { ...nz, off: "confirmed" }, out: "confirmed" };
  const r = await d.draft().catch((e) => ({ error: String(e?.message || e) }));
  // nothing read or said yet: no nudge; their next material arms it again
  if (r?.error === "nothing_read" || r?.error === "no_draft" || r?.error === "not_found") return { nz: { ...nz, due: 0 }, out: "nothing" };
  if (r?.error === "confirmed") return { nz: { ...nz, off: "confirmed" }, out: "confirmed" };
  // the summary did not come: once more a while later, then let it go
  if (r?.error || !String(r?.summary || "").trim()) {
    if ((nz.tries || 0) >= 1) return { nz: { ...nz, off: "failed" }, out: "failed" };
    nz = { ...nz, tries: (nz.tries || 0) + 1, due: now + NUDGE_MS };
    return { nz, out: "retry", rearm: nz.due };
  }
  const text = nudgeText(d.zh, r);
  const via = await d.deliver(text);
  return { nz: { ...nz, sent: { at: now, handle: String(r.handle || ""), chosen: !!r.chosen, via: String(via || "") } }, out: "sent", text };
}

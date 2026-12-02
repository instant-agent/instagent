// What the operator sends to many members at once (11-03, the user: "先让我有这个能力……有一个接口能发就行。发给哪些人，
// 比如可以通过 handle 来确定，或者我通过一些特征找出这些相对的用户"). POST /admin/broadcast picks who from a node's member
// list (KV node:<id>:members: handle, role, status, since) and each one's chat contact (ownerc:<handle>), or from a list of
// handles; without send:true it only says who it would reach. A send is queued (KV bcast:<id>, bcast:queue) and the
// minute cron sends BCAST_BATCH a minute, each as its own message in their chat, in their language, under the sender's
// name. Preset people (speakers, organizers set up by the event) and members without a chat contact are left out.

export const BCAST_BATCH = 25;
export const BCAST_MAX = 2000;

const list = (v) => (Array.isArray(v) ? v : v == null || v === "" ? [] : [v]).map((x) => String(x).toLowerCase());
// who of these members the filter takes: role, status (any of each), joined after a time, handles to leave out. The
// channel each one is on is known only to their own thread, so it is reported after the send, not filtered on
export function pick(members, where = {}) {
  const roles = list(where.role), statuses = list(where.status), not = new Set(list(where.except));
  const after = where.since ? Date.parse(where.since) : NaN;
  return members.filter((m) => m && m.handle && !not.has(m.handle)
    && (!roles.length || roles.includes(String(m.role || "").toLowerCase()))
    && (!statuses.length || statuses.includes(String(m.status || "").toLowerCase()))
    && (Number.isNaN(after) || Date.parse(m.since || 0) >= after));
}

// the words in their language; one text for both when only one is given
export function textFor(text, zh) {
  if (typeof text === "string") return text.trim();
  const t = text || {};
  return String((zh ? t.zh || t.en : t.en || t.zh) || "").trim();
}
// the message as it reaches them: who it is from, then the words
export function lineFor(text, zh, from) {
  const who = typeof from === "string" ? from : textFor(from || { zh: "a network 运营", en: "a network team" }, zh);
  return `${zh ? `【${who}】` : `[${who}]`}\n${textFor(text, zh)}`.slice(0, 1600);
}

// a summary of who it reaches: how many by role, the handles (the first 300), and who was left out and why
export function preview(people, skipped) {
  const by = {};
  for (const p of people) by[p.role || "member"] = (by[p.role || "member"] || 0) + 1;
  return { count: people.length, by_role: by, handles: people.slice(0, 300).map((p) => p.handle), skipped };
}

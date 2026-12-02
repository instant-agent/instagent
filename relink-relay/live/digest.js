// How a person wants to hear (11-03): the review page's Notification setting, KV prefs:<handle> written by andbot-join
// ({notify: "now" | "digest", when: ["hour", "count", "breaks"]}). "now" (or no setting) sends at once, as before. A
// digest keeps the lines on the person's own thread (ContactThread storage "conn:digest") and sends them as one message
// when any chosen condition holds: 5 waiting, the oldest an hour old, or the start of the event's next break or lunch
// (KV talks:<node>, kind break / lunch). A day without a break left in the programme goes by 09:00, 12:00, 15:00,
// 18:00 and 21:00 in Shanghai instead. Nothing else sends it: what is waiting is a list they can ask the bot for at any
// time (11-03, the user: "只要是他问，你可以提供一个他所谓的 list……随时看都能看到"). Only someone wanting them, a line passed on and a
// contact sent are ever saved up; replies in a conversation they are in, setup and codes never are.

export const DIGEST_COUNT = 5;
export const DIGEST_HOUR = 36e5;
// requests to meet them go as one message (11-06, the user: "请求合并成一条"; each request was its own message and filled a
// WeChat 客服 window of 5 by itself): with nothing chosen on the review page, a request waits KNOCK_MERGE_MS for the
// others that come with it (when "merge"); one alone goes as it is
export const KNOCK_MERGE_MS = 2 * 6e4;
const SH = 8 * 36e5;
// "ask" (等我问, 11-29, the user): nothing goes on its own; what waits is the list they ask for (or see in Mutual). With other
// conditions beside it, those still send
const WHEN = ["hour", "count", "breaks", "ask"];

// what prefs:<handle> says, as the relay uses it: null for "tell me at once"
export function digestCadence(prefs) {
  if (!prefs || prefs.notify !== "digest") return null;
  const when = [...new Set((Array.isArray(prefs.when) ? prefs.when : []).filter((x) => WHEN.includes(x)))];
  return { when: when.length ? when : ["count", "breaks"] };
}

// the event's breaks and meals, [{s, e}] by start
export function digestBreaks(talks) {
  return (Array.isArray(talks) ? talks : []).filter((t) => (t?.kind === "break" || t?.kind === "lunch") && t.status !== "cancelled")
    .map((t) => ({ s: Date.parse(t.start), e: Date.parse(t.end || t.start) })).filter((b) => Number.isFinite(b.s)).sort((a, b) => a.s - b.s);
}

const shDay = (ms) => Math.floor((ms + SH) / 864e5);
// the next of 09:00 / 12:00 / 15:00 / 18:00 / 21:00 in Shanghai, at or after now
export function digestSlot(now) {
  const base = shDay(now) * 864e5 - SH;
  for (const h of [9, 12, 15, 18, 21]) if (base + h * 36e5 >= now) return base + h * 36e5;
  return base + 864e5 + 9 * 36e5;
}

// when "breaks" lets it go: now in a break, the start of the next one today, or the next 3-hour slot
export function digestBreakAt(now, breaks) {
  if (breaks.some((b) => b.s <= now && now < Math.max(b.e, b.s + 6e4))) return now;
  const next = breaks.find((b) => b.s > now && shDay(b.s) === shDay(now));
  return next ? next.s : digestSlot(now);
}

// when the saved lines go out (ms), or null when there are none
export function digestDue(items, when, now, breaks = []) {
  if (!items?.length) return null;
  const oldest = Math.min(...items.map((x) => x.at || now));
  const due = [];
  if (when.includes("count") && items.length >= DIGEST_COUNT) due.push(now);
  if (when.includes("hour")) due.push(oldest + DIGEST_HOUR);
  if (when.includes("merge")) due.push(oldest + KNOCK_MERGE_MS);
  if (when.includes("breaks")) due.push(digestBreakAt(now, breaks));
  return due.length ? Math.min(...due) : null;
}

// one line for a pushed text: the "reply 1 / reply: ..." part after the last blank line goes, the rest on one line
export function digestLine(text) {
  let t = String(text || "").trim();
  const cut = t.lastIndexOf("\n\n");
  if (cut > 0) t = t.slice(0, cut);
  return t.replace(/\s*\n\s*/g, " ").trim();
}

// how one request to meet opens (connCard); under a heading that says the same, a row does not repeat it
export const KNOCK_LEAD = { zh: "有人想认识你：", en: "Someone would like to meet you: " };
// the one message: each saved line, then how to answer. Only requests to meet: the heading says what they are, so each
// row is the person and their words (11-29, the user on a page that showed "3 people would like to meet you" and then
// "Someone would like to meet you:" three times)
export function digestText(items, zh) {
  const knock = items.some((x) => x.kind === "knock"), chat = items.some((x) => x.kind !== "knock" && x.pair);
  const asks = items.every((x) => x.kind === "knock");
  const bare = (t) => { for (const l of [KNOCK_LEAD.zh, KNOCK_LEAD.en]) if (t.startsWith(l)) return t.slice(l.length); return t; };
  const lines = items.map((x, i) => `${i + 1}. ${asks ? bare(x.line || digestLine(x.text)) : x.line || digestLine(x.text)}`);
  const head = asks ? (zh ? `有 ${items.length} 个人想认识你：` : `${items.length} people would like to meet you:`) : zh ? `这段时间攒下 ${items.length} 条，一起发你：` : `${items.length} saved up for you:`;
  const foot = [
    ...knock ? [asks ? (zh ? `回"都同意"全部接通，或者说名字一个个回。` : `Say "accept all" to connect with all of them, or name who you'd like.`) : zh ? `想认识你的人，回"有人找我吗"逐个回复。` : `For the people who'd like to meet you, say "anyone looking for me?" to answer each.`] : [],
    ...chat ? [zh ? `回"回：……"回复最后一位，回别人说"跟 @handle 说：……"。` : `"reply: …" answers the last one; "tell @handle: …" the others.`] : []
  ];
  return [head, lines.join("\n"), ...foot.length ? [foot.join("\n")] : []].join("\n\n");
}

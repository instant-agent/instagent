// The pace of suggestion cards (11-06, the user: "先推一组 8 个（或者少于 8 个）。如果对方后续有互动，你再接着推；要是没互动，
// 就别硬推了。对方互动之后，原则上隔 10 分钟，你可以先发一个文字版，问问还有哪些人。他要是感兴趣你再推，不要一下子噼里啪啦一堆图
// 砸过去。文字版里大概列一下是哪几个人、具体的文字信息，他想看再出图片"). Someone new got a pile of cards and a request at once
// while still setting up, and went offline ("你发这么多吓到我这个i人了").
// - The first batch: up to PACE.BATCH cards pushed within PACE.WINDOW of the first one (the job, the event room, yes cards).
//   Whoever had a card before this has had theirs.
// - After it nothing more is pushed; new cards wait (wait:<node>), as they did behind SHOW.
// - Their next message (or a tap on a card) after a list or a batch arms the list: PACE.LIST_MS later, if cards still wait,
//   one text message on their own thread names who is waiting (names, where they are from, a line each), and asks
//   which they want to see; their pick is show_more {ids}, which sends those cards (pictures) as 看更多 does.
// - After a quiet spell (11-09, the user, the night after the event: proposals for today's joiners reached nobody, "这种也不发？"):
//   when the last card pushed to them is PACE.QUIET old or more, one more goes now; the rest wait as before. Such a card
//   goes once until they write again (qn: when it went; their last message must be later), so silence is not pushed at.
// State: on the match state (S) pace:<h> {at, n, last, qn}; on their ContactThread pace:list {due, h, contact, node} and
// pace:listed {at, items: [{n, id, who}]}.

export const PACE = { BATCH: 8, WINDOW: 3 * 6e4, LIST_MS: 10 * 6e4, LIST_MAX: 8, LISTED_MS: 6 * 36e5, QUIET: 6 * 36e5 };

// how many cards may still be pushed to h now: the first batch's room; after it 0, or 1 after a quiet spell
// wrote: () => when h last wrote (ms), read only when a quiet card is in question
// a person in simulation mode (network/sim-clock.js, test environment) counts on their own clock: the matching job's
// state keeps their offset, simoff:<h>, 0 or absent for everyone else
const simOff = async (S, h) => +(await S.get(`simoff:${h}`)) || 0;
export async function paceRoom(S, h, now = Date.now(), wrote = null) {
  const off = await simOff(S, h);
  now += off;
  let p = await S.get(`pace:${h}`);
  if (!p) {
    // anyone who was shown a card before this: their first batch is behind them
    if (+(await S.get(`total:${h}`) || 0) > 0) { p = { at: 0, n: PACE.BATCH, old: true }; await S.put({ [`pace:${h}`]: p }); }
    else return PACE.BATCH;
  }
  if (inBatch(p, now)) return Math.max(0, PACE.BATCH - (p.n || 0));
  // a record from before "last": its batch start
  if (now - (p.last || p.at || 0) < PACE.QUIET) return 0;
  if (p.qn && !(+(await wrote?.() || 0) + off > p.qn)) return 0;
  return 1;
}
const inBatch = (p, now) => !!p?.at && now - p.at <= PACE.WINDOW;

// k cards pushed to h just now (the first one starts the batch; one after the batch is the quiet card)
export async function paceTake(S, h, k = 1, now = Date.now()) {
  now += await simOff(S, h);
  const p = await S.get(`pace:${h}`);
  await S.put({ [`pace:${h}`]: p?.at || p?.old ? { ...p, n: (p.n || 0) + k, last: now, ...inBatch(p, now) ? {} : { qn: now } } : { at: now, n: k, last: now } });
}

// one plan's answer for h: "send" (and counted), or "wait"
export async function paceGate(S, h, now = Date.now(), wrote = null) {
  if (await paceRoom(S, h, now, wrote) < 1) return "wait";
  await paceTake(S, h, 1, now);
  return "send";
}

// their message or tap: the list due LIST_MS from now, unless one is due already
export function paceArmed(cur, o, now = Date.now()) {
  if (cur?.due) return null;
  return { due: now + PACE.LIST_MS, h: o.h, contact: o.contact, node: o.node };
}

// a card waiting for h as the list names it: the people on it, where each is from, and the card's first line
export function paceItem(p, h) {
  const others = (p.members || []).filter((x) => x !== h);
  const who = others.map((o) => `${p.names?.[o] || o}${p.affs?.[o] ? `（${String(p.affs[o]).slice(0, 30)}）` : ""}`);
  const line = String(p.texts?.[h] || "").split("\n").map((x) => x.trim()).filter(Boolean)[0] || "";
  return { id: p.id, who, names: others.map((o) => p.names?.[o] || o), line: line.slice(0, 90) };
}

export function paceText(items, zh, more = 0) {
  const en = (s) => s.replace(/（/g, " (").replace(/）/g, ")");
  const rows = items.map((x, i) => `${i + 1}. ${zh ? x.who.join("、") : en(x.who.join(", "))}${x.line ? `\n   ${x.line}` : ""}`).join("\n");
  if (zh) return `还有几位可能聊得来：\n${rows}${more ? `\n还有 ${more} 位没列出来。` : ""}\n\n想看谁的卡片，回序号或名字就行；都想看就回「都看」。`;
  return `A few more people you might get on with:\n${rows}${more ? `\n${more} more not listed.` : ""}\n\nReply with a number or a name to see their card, or "all" for every one.`;
}

// the line the harness's STATE carries while the list is fresh
export function paceState(listed, now = Date.now()) {
  if (!listed?.at || now - listed.at > PACE.LISTED_MS || !listed.items?.length) return "";
  const ago = Math.max(1, Math.round((now - listed.at) / 6e4));
  return `The network listed, as text, suggestions waiting for them (${ago < 120 ? `${ago} min ago` : `${Math.round(ago / 60)} h ago`}): ${listed.items.map((x) => `${x.n}. ${x.who.join(", ")} [id ${x.id}]`).join("; ")}. Asking to see one or some of them, by number or name, in any words, is show_more {ids: [their ids]}; all of them is show_more {}; not now or no is nothing to call.`;
}

// Where two people already stand with each other, for search, activities and the network's own suggestions (11-30, the
// user's rule through testing: people already in someone's Mutual are "a hit in a new context is still a hit").
//   search and activities: always shown, with this state (the words on the card wait for the user's eval)
//   suggestions pushed by the network: never again for a pair that is connected, waiting on a request either way, or
//   has a no from either side; one the receiver opened and did nothing with is never pushed to them again as a pair
//   (a new table with other people may bring them back)
// Two sources, each read only where it may be:
//   cev|<handle>  their connection log, the pair's shared state (both people see it; a no shows on the side that said it)
//   self|<handle> their own person log, what they opened (person-log.js ownSignals): read only for their own list
import { ownSignals } from "../instant/person-log.js";

// connected · asked (the other asked them, no answer yet) · waiting (they asked the other) · declined (they said no) ·
// viewed (they opened the other and did nothing more; own log only)
export const RANK = { connected: 5, asked: 4, waiting: 3, declined: 2, viewed: 1 };
// a pair the network never suggests again
export const HARD = new Set(["connected", "asked", "waiting", "declined"]);
const low = (x) => String(x || "").trim().toLowerCase();
const put = (m, h, s) => { h = low(h); if (h && (!m.has(h) || RANK[s] > RANK[m.get(h)])) m.set(h, s); };

// items: cevRead().items (network/connection.js connectionView); sig: ownSignals; -> Map handle -> state
export function statesFrom(items, sig = null) {
  const m = new Map();
  for (const it of items || []) {
    if (!it || it.kind || it.gone || !it.handle) continue;
    const s = it.state === "open" ? "connected" : it.state === "declined" ? "declined" : it.state === "wait" || it.state === "later" ? (it.dir === "in" ? "asked" : "waiting") : null;
    if (s) put(m, it.handle, s);
  }
  for (const h of sig?.asked_to_meet || []) put(m, h, "waiting");
  for (const x of sig?.interested_in || []) put(m, x?.handle, "viewed");
  return m;
}

// one person's states. own: also their own person log (only when the list is for them). ms: at most this long (0: no cap);
// a slow or missing read is an empty map, never a slower search
export async function mutualOf(env, h, { own = false, ms = 0 } = {}) {
  h = low(h);
  if (!h || !env?.CONTACT) return new Map();
  const read = Promise.all([
    (async () => (await env.CONTACT.get(env.CONTACT.idFromName(`cev|${h}`)).cevRead())?.items || [])().catch(() => []),
    own ? ownSignals(env, h).catch(() => null) : null,
  ]).then(([items, sig]) => statesFrom(items, sig), () => new Map());
  return ms > 0 ? Promise.race([read, new Promise((r) => setTimeout(() => r(new Map()), ms))]) : read;
}

// the pair's shared state as either side sees it (cev only: never someone's own log for another person's list)
export function pairState(sa, sb, a, b) {
  const x = sa?.get(low(b)), y = sb?.get(low(a));
  const s = [x, y].filter((v) => v && v !== "viewed").sort((p, q) => RANK[q] - RANK[p])[0];
  return s || null;
}

// What visitors on a person's own page asked that their open material does not answer (prompting the owner to add
// context instead of guessing). The visit answer says in one sentence that the person has not shared
// it yet and that the question is passed to them (the model's judgement, marked [[GAP]], context/scene-page.js); the
// question is kept here for the owner only, as a prompt to add material: the question's text and nothing of who asked
// (no visitor, no address), contacts taken out, the same question once (counted), at most 50, for 30 days. Pure: the
// PersonAgent keeps the list in its own storage (visit:gaps) and shows it to its owner through /self.
import { noContacts } from "./share.js";

export const GAP_MAX = 50, GAP_DAYS = 30, GAP_CHARS = 300;
const norm = (q) => String(q || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const idOf = (k) => { let h = 2166136261; for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 16777619); } return "g" + (h >>> 0).toString(36); };

// the list as it stands now: nothing older than GAP_DAYS
export function gapsLive(list, now = Date.now()) {
  return (Array.isArray(list) ? list : []).filter((g) => g && g.id && now - Date.parse(g.last || 0) < GAP_DAYS * 864e5);
}
// one more question: counted on the one already there, else added; the oldest goes past GAP_MAX
export function gapKeep(list, q, now = Date.now()) {
  const text = noContacts(String(q || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim()).slice(0, GAP_CHARS);
  const k = norm(text);
  if (!k) return gapsLive(list, now);
  const at = new Date(now).toISOString(), id = idOf(k), live = gapsLive(list, now), had = live.find((g) => g.id === id);
  const next = had ? live.map((g) => (g.id === id ? { ...g, n: (g.n || 1) + 1, last: at } : g)) : [...live, { id, q: text, n: 1, first: at, last: at }];
  return next.sort((a, b) => Date.parse(b.last) - Date.parse(a.last)).slice(0, GAP_MAX);
}
export const gapDrop = (list, id) => gapsLive(list).filter((g) => g.id !== id);
// what the owner sees: the question, how many times, when last
export const gapsShown = (list) => gapsLive(list).map((g) => ({ id: g.id, q: g.q, n: g.n || 1, last: g.last }));

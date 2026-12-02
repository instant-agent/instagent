// How a page of a people search is laid out in a turn: whether the turn is on the web page, the numbered names before
// the cards, and the next page of a search ("more"). The search itself is network/discovery.js; the cards peopleCards.

// A turn on the web page, not one from a chat app. Someone bound on the web who talks from iMessage is a web- contact,
// and their chat turns are chat turns (11-30, B11: their iMessage search came without the numbered names, which the
// NeurIPS page leaves out because it draws the people as a grid).
export function pageTurn(contact, imKind) {
  return !imKind && String(contact || "").startsWith("web-");
}

// The numbered names before the cards. from: how many the search showed before this page, so a next page counts on
// (9., 10. …) and "the ninth" still means the same person.
export function rosterText(people, roles, label, { zh = false, from = 0, swipe = true } = {}) {
  const lines = people.map((m, i) => `${from + i + 1}. ${label(m)}${roles[i] ? (zh ? `（${roles[i]}）` : ` (${roles[i]})`) : ""}`);
  return lines.join("\n") + (swipe ? (zh ? "\n\n下面是他们各自的介绍（左右滑）" : "\n\nTheir own intros below (swipe)") : "");
}

// The people whose cards were really drawn, in the order drawn: what "the third one" counts on (11-24, the long run:
// the search reported six, four cards were drawn, and "the sixth" was someone never on the screen). pc: peopleCards'
// result; ms: the page's material.
export function drawnOf(pc, ms) {
  return Array.isArray(pc?.per) && pc.per.length ? pc.per.map((c) => c.h).filter(Boolean) : (ms || []).slice(0, pc?.cards || 8).map((m) => m.handle);
}

// Why each came up, as this search put it (the card's verdict, else find's why): Mutual's "viewed" says it for them
// later in place of a generic line (11-27, context's Mutual review: every row read "方向相近")
export function whyOf(drawn, pc, ms) {
  return Object.fromEntries(drawn.map((h) => [h, String((pc?.per || []).find((c) => c.h === h)?.v || (ms || []).find((m) => m.handle === h)?.why || "").slice(0, 140)]).filter(([, w]) => w));
}

// What a later page makes its cards from, kept small enough to ride in the thread's route (written every turn): two
// pages of people at most, the bot's answer not kept, the longer fields and the evidence cut. Someone past that goes
// as words on their page.
export function keepMaterial(ms, max = 16) {
  const cut = (s, n) => String(s || "").slice(0, n);
  return (Array.isArray(ms) ? ms : []).filter((m) => m?.handle).slice(0, max).map((m) => ({ ...m, pitch: "", why: cut(m.why, 400), blurb: cut(m.blurb, 600), focus: cut(m.focus, 300), seeks: cut(m.seeks, 300), evidence: (m.evidence || []).slice(0, 6).map((x) => cut(x, 300)) }));
}

// The next page of a search from what it held back. material is given only when every person on the page has it (a
// route saved before restMaterial existed has none: that page goes as words, as before).
export function nextPage(prev, cap) {
  const rest = prev?.rest || [], hs = prev?.restHandles || [], mats = prev?.restMaterial || [];
  const lines = rest.slice(0, cap), handles = hs.slice(0, cap);
  const byHandle = new Map(mats.map((m) => [m.handle, m]));
  const material = handles.map((h) => byHandle.get(h)).filter(Boolean);
  return {
    lines, handles,
    material: handles.length && material.length === handles.length ? material : [],
    rest: rest.slice(cap), restHandles: hs.slice(cap), restMaterial: mats.filter((m) => !handles.includes(m.handle)),
  };
}

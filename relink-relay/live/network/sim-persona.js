// How a prebuilt account behaves when a director moves it (11-27 design "Staging network simulator", §4). Nothing here
// is written by hand per account and no model is called: the parameters come from what the account already holds,
//   its attributes (KV attr:<handle>, discovery.js buildAttrs: stage, city, seeking, offering, each read from its own profile)
//   its directory entry (blurb with the "Life:" part, focus, affiliation)
// and from who it is facing (fit: how near the two profiles are, 0..1). The same account answers a near stranger and a
// close fit differently, and two accounts with the same stage still differ (a steady per-account lean from its handle).
// What an account SAYS is never made here: that is its own bot's voice over its own material, one model call, only
// when it speaks to a person in simulation mode (sim-director.js).

// a steady number in [0, 1) from a string (FNV-1a), so a run can be replayed and an account keeps its temper
export function seed01(s) {
  let h = 0x811c9dc5;
  for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193); }
  return ((h >>> 0) % 100000) / 100000;
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// by stage, as the attributes name it: how soon they answer (minutes of their own time, low..high), how readily they
// say yes to someone they don't know, and how readily they call people together
const STAGE = {
  student:  { reply: [10, 60],  open: 0.78, host: 0.30 },
  postdoc:  { reply: [15, 90],  open: 0.70, host: 0.25 },
  industry: { reply: [20, 120], open: 0.62, host: 0.20 },
  faculty:  { reply: [45, 180], open: 0.50, host: 0.15 },
  lead:     { reply: [30, 180], open: 0.55, host: 0.35 },
  "":       { reply: [20, 120], open: 0.62, host: 0.20 },
};

// e: the directory entry {handle, name, affiliation, city, focus, blurb}; attr: KV attr:<handle> or null
export function personaOf(e, attr = null) {
  const h = String(e?.handle || "").toLowerCase(), stage = Object.hasOwn(STAGE, attr?.stage || "") ? attr?.stage || "" : "", S = STAGE[stage];
  const blurb = String(e?.blurb || ""), life = blurb.split(/\s[—-]\s*Life:/i)[1] || "", lean = seed01(`lean:${h}`);
  const seeking = String(attr?.seeking || "").trim(), offering = String(attr?.offering || "").trim();
  // someone who says what they look for, or what they offer, came to meet people: more open, more likely to host
  const wants = (seeking ? 0.08 : 0) + (offering ? 0.06 : 0);
  return {
    handle: h, name: String(e?.name || h), stage, city: String(attr?.city || e?.city || ""),
    seeking, offering,
    reply: S.reply,
    open: clamp(S.open + wants + (lean - 0.5) * 0.2, 0.2, 0.95),
    host: clamp(S.host + (offering ? 0.15 : 0) + (life ? 0.08 : 0) + (lean - 0.5) * 0.15, 0.03, 0.8),
    // how much they write: from how much they wrote about themselves
    words: blurb.length > 700 ? "long" : blurb.length > 300 ? "medium" : "short",
    life: life.trim().slice(0, 300),
  };
}

// What they do with a request from `from`, and after how long of their own time.
// fit: 0..1 nearness of the two profiles; sameCity: both at the same venue; known: a person they are connected with
// asked for them or is in it too. A steady answer for the same pair, so a replay shows the same thing.
export function reactTo(p, from, { fit = 0.5, sameCity = false, known = false } = {}) {
  const roll = seed01(`react:${p.handle}:${String(from).toLowerCase()}`), speed = seed01(`speed:${p.handle}:${String(from).toLowerCase()}`);
  const yes = clamp(p.open + (fit - 0.5) * 0.6 + (sameCity ? 0.05 : 0) + (known ? 0.12 : 0), 0.05, 0.97);
  // of those who don't say yes, most never answer; few say no
  const act = roll < yes ? "accept" : roll < yes + (1 - yes) * 0.25 ? "decline" : "silent";
  // a close fit is answered sooner
  const [lo, hi] = p.reply, after = Math.round(lo + (hi - lo) * clamp(speed * (1.3 - fit * 0.6), 0, 1));
  return { act, afterMin: after, yes: Math.round(yes * 100) / 100 };
}

// Does this account, by itself, reach out to `to` (ask to meet them)? More likely the nearer they are and when the
// account looks for something. A steady answer for the same pair.
export function reachesOut(p, to, { fit = 0.5 } = {}) {
  return seed01(`out:${p.handle}:${String(to).toLowerCase()}`) < clamp(0.15 + (fit - 0.4) * 0.9 + (p.seeking ? 0.12 : 0), 0.02, 0.9);
}

// Would they call a few people together (dinner the evening before, a table tonight)?
export function hosts(p, about = "") {
  return seed01(`host:${p.handle}:${about}`) < p.host;
}

// The background: which accounts are astir among themselves at a moment of the story, about a fifth of them. No model,
// no words, only who: a steady share by handle and by the part of the day, so the crowd changes through the story.
export function astir(handle, part, share = 0.2) {
  return seed01(`astir:${part}:${String(handle).toLowerCase()}`) < share;
}

// cosine of two packed or plain vectors of the same length; 0 when either is missing
export function nearness(a, b) {
  if (!a?.length || a.length !== b?.length) return 0;
  let d = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; }
  return x && y ? d / Math.sqrt(x * y) : 0;
}
// a cosine among profiles as a 0..1 fit: profiles of one field sit around 0.3..0.8
export const fitOf = (cos) => clamp((cos - 0.3) / 0.5, 0, 1);

// The circle: the accounts nearest to one person, most like them first, up to n. A few from their own venue come first
// when the profiles are as near, since the story meets them there.
// me: {handle, vec, city}; pool: [{handle, vec, city}] of simulated members only (the caller filters by simActor)
export function circleOf(me, pool, n = 40) {
  const mine = String(me.city || "").toLowerCase();
  return pool.filter((e) => e.handle !== me.handle && e.vec?.length)
    .map((e) => { const cos = nearness(me.vec, e.vec), same = !!mine && String(e.city || "").toLowerCase().includes(mine); return { handle: e.handle, cos, fit: fitOf(cos), sameCity: same, score: cos + (same ? 0.03 : 0) }; })
    .sort((a, b) => b.score - a.score || (a.handle < b.handle ? -1 : 1)).slice(0, clamp(n, 1, 60));
}

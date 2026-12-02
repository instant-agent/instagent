// Open gatherings suggested to the people they fit (11-27, the user on Summon: "你就是会连接的人可以选邀请，然后别的就空着，
// 其他人就可以被推荐到"). Pulled by the person's own page (POST /gathers), never pushed: the agent never knocks and nobody
// is messaged. Read from gathers:<node> (gatherSync, context's), ranked by how the gathering's words meet the viewer's
// own work and life lines. Kind 2, behind GATHER_SUGGEST ("sims": test accounts only) until the user sees the preview.
// Never: the owner, members, those invited (they have it), those the owner said no to, a quiet person (reach "quiet"),
// before match_after (the owner's Mutuals have it first), or across the quiet line (a test account and a real person).
// A suggested person sees what and how many, never who.
import { isQuiet } from "../instant/flags.js";
import { cosine } from "../embedding.js";

export const GS = { SHOW: 3, MIN_FIT: 0.35, SEEN_TTL: 14 * 86400 };

// the stack's ranking of who fits each gathering (GATHER_STACK, kind 3; 11-27 eval: 71 -> 116 fitting people in the top
// 30 of 10 gatherings, wrong ones in the top 8 24 -> 7): "sims" test accounts only, on only after the user's 上
export function gatherStackOn(env, viewer) {
  const v = String(env?.GATHER_STACK || "").trim().toLowerCase();
  return v === "on" || (v === "sims" && isQuiet(env, viewer));
}
export function gatherSuggestOn(env, viewer) {
  const v = String(env?.GATHER_SUGGEST || "").trim().toLowerCase();
  return v === "on" || (v === "sims" && isQuiet(env, viewer));
}

// the text a gathering is matched on: its own line, where, and its owner's top aims at creation
export const gatherText = (g) => [g.title, g.where, ...(g.aims || [])].filter(Boolean).join(" · ").slice(0, 600);

// who may be shown a gathering at all (the same for both rankings)
// orgOk(owner, viewer): the two-way own-organisation setting (network/own-org.js orgPairGate)
export const mayShow = (env, g, h, now = Date.now(), orgOk = null) => g && g.owner !== h && !(g.members || []).includes(h) && !(g.invited || []).includes(h) && !(g.skipped || []).includes(h)
  && now >= (+g.match_after || 0) && isQuiet(env, g.owner) === isQuiet(env, h) && (g.open == null || g.open > 0) && (!orgOk || orgOk(g.owner, h));
// gs: the listed gatherings; me: {handle, vec, lvec}; vecOf(g): its vector; now: ms. -> [{g, fit}] best first, at most SHOW
export function rankGathers(env, gs, me, vecOf, now = Date.now(), orgOk = null) {
  const h = me.handle;
  return (gs || []).filter((g) => mayShow(env, g, h, now, orgOk))
    .map((g) => { const v = vecOf(g); const fit = v && me.vec?.length ? Math.max(cosine(v, me.vec), me.lvec?.length ? cosine(v, me.lvec) : -1) : -1; return { g, fit }; })
    .filter((x) => x.fit >= GS.MIN_FIT).sort((a, b) => b.fit - a.fit).slice(0, GS.SHOW);
}
// by the stack: candOf(g) is the gathering's ranked people (gcand); the viewer's place in it is the fit
export const STACK_N = 60;
export function rankGathersByStack(env, gs, h, candOf, now = Date.now(), orgOk = null) {
  return (gs || []).filter((g) => mayShow(env, g, h, now, orgOk)).map((g) => { const c = candOf(g) || [], i = c.indexOf(h); return { g, fit: i < 0 ? -1 : 1 - i / STACK_N }; })
    .filter((x) => x.fit > 0).sort((a, b) => b.fit - a.fit).slice(0, GS.SHOW);
}

// what the viewer is shown of one: what and how many, never who
export const gatherCard = ({ g, fit }) => ({ id: g.id, title: g.title, when: g.when || null, where: g.where || null, size: g.size ?? null, open: g.open ?? null, n: (g.members || []).length, fit: +fit.toFixed(3) });

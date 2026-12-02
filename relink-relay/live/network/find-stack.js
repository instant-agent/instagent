// One retrieval stack for people search (FIND_STACK, kind 3, 11-27; the user: "你向量搜索肯定要做一个 rewrite 的呀…整个这一
// 套检索东西不是 i.and.bot 就做得很充分了么？"). The way i.and.bot finds its own material, for everyone in the directory:
//   rewrite   the judge writes each find call's need as parts [{text, dims, keywords, must}] (ctx-judge, context's), the
//             facets of the same person: a topic AND a place AND a role. No parts: the call's need is one part.
//   recall    per part, three lists: the directory's work/life vectors on its text; the directory's own words on its
//             keywords (people_dir_fts, FTS5 over name, affiliation, role, blurb and focus, so a rare title such as "forward
//             deployed engineer" or a tool such as "JAX" is found where the vector misses it); and the people index
//             (per-dimension items + their words) for the people who have items
//   fuse      reciprocal rank fusion over every list of every part; a must part counts more
//   rerank    bge-reranker-base reads the parts against the top RERANK_N people's own line; that order leads
// "sims": test accounts only; on for everyone only after the user sees old vs new and says 上.
import { isQuiet } from "../instant/flags.js";
import { cosine, embedQueries } from "../embedding.js";
import { readDirectorySnapshot } from "../dir-store.js";
import { PVEC, pvecFailed, pvecPhrases } from "./find-pvec.js";

export const STACK = { K: 60, VEC_N: 200, KW_N: 300, MUST_W: 1.5, IDX_W: 1, RERANK_N: 60, RERANK_CHARS: 600, TIE_BAND: 0.8, COMMON_W: 0.3, TASTE_W: 0.7, KW_DF: 0.06, RERANK_MODEL: "@cf/baai/bge-reranker-base", RARE_N: 30, RARE_W: 3, UNFIT_ABS: 0.15, UNFIT_REL: 0.3, LIFT_W: 0.05, PARTS: 4, KEYWORDS: 8 };

export function stackOn(env, asker = null) {
  const v = String(env?.FIND_STACK || "").trim().toLowerCase();
  return v === "on" || (v === "sims" && isQuiet(env, asker));
}

// the parts as find reads them: at most PARTS, each with a text (or its keywords as the text), at most KEYWORDS words
export function partsOf(parts, need = "") {
  const out = (Array.isArray(parts) ? parts : []).map((p) => {
    const keywords = [...new Set((Array.isArray(p?.keywords) ? p.keywords : []).map((k) => String(k || "").trim()).filter((k) => k.length >= 2))].slice(0, STACK.KEYWORDS);
    const text = String(p?.text || "").trim().slice(0, 300) || keywords.join(", ");
    return text ? { text, dims: (Array.isArray(p?.dims) ? p.dims : []).map((d) => String(d || "").toLowerCase()).filter(Boolean), keywords, must: p?.must === true, ...p?.side === "work" || p?.side === "life" ? { side: p.side } : {} } : null;
  }).filter(Boolean).slice(0, STACK.PARTS);
  return out.length ? out : String(need || "").trim() ? [{ text: String(need).trim().slice(0, 300), dims: [], keywords: [], must: false }] : [];
}

// ---- the directory's own words, searchable (people_dir_fts in PEOPLE_DB) ----
// two columns (11-27, the user: a run or a dinner is matched on what people say about their life, never on their research):
// work = name, affiliation, role, focus and the blurb before its "Life:" line; life = that line
const DIR_FTS = "CREATE VIRTUAL TABLE IF NOT EXISTS people_dir_fts2 USING fts5(handle UNINDEXED, work, life, tokenize = 'unicode61 remove_diacritics 2')";
const lifeLine = (e) => { const m = /(?:^|\s)Life:\s*([\s\S]+)$/.exec(String(e?.blurb || "")); return m ? m[1].trim().slice(0, 600) : ""; };
const workBlurb = (e) => String(e?.blurb || "").replace(/(?:^|\s)Life:\s*[\s\S]*$/, "").trim();
export const workText = (e) => [e.name, e.affiliation, e.current_role, e.focus, workBlurb(e)].filter(Boolean).join(" · ").slice(0, 2000);
export const lifeText = (e) => [e.name, lifeLine(e)].filter(Boolean).join(" · ").slice(0, 800);
export const dirText = (e) => [e.name, e.affiliation, e.current_role, e.focus, e.blurb].filter(Boolean).join(" · ").slice(0, 2000);
// rebuilt whole from dir:full (5k rows: one delete and batches of 50 inserts); the cron calls it at most hourly
export async function dirFtsRebuild(env) {
  const db = env.PEOPLE_DB;
  if (!db) return { skipped: "people index not bound" };
  const directory = await readDirectorySnapshot(env);
  if (!directory) throw new Error("directory unavailable for FTS rebuild");
  const rows = directory.filter((e) => e?.handle);
  await db.prepare(DIR_FTS).run();
  const st = [db.prepare("DELETE FROM people_dir_fts2")];
  for (const e of rows) st.push(db.prepare("INSERT INTO people_dir_fts2 (handle, work, life) VALUES (?, ?, ?)").bind(e.handle, workText(e), lifeLine(e)));
  for (let i = 0; i < st.length; i += 50) await db.batch(st.slice(i, i + 50));
  await env.RL.put("dir:fts:at", String(Date.now())).catch(() => {});
  return { rows: rows.length, with_life: rows.filter((e) => lifeLine(e)).length };
}
const ftsQ = (kws) => kws.map((k) => String(k || "").replace(/["*^:()\-+{}]/g, " ").replace(/\s+/g, " ").trim()).filter((k) => k.length >= 2).slice(0, STACK.KEYWORDS).map((k) => `"${k}"`).join(" OR ");
// col: "work", "life" or "" (both); a word that matches more than KW_DF of the directory says nothing about this ask
// (11-27, live: "machine learning" beside "JAX" matched 64 of prod's 886 and swamped the rare word)
export async function dirKeywordHits(env, keywords, col = "") {
  const db = env.PEOPLE_DB, ks = (keywords || []).filter((k) => ftsQ([k]));
  if (!ks.length || !db) return [];
  const m = (q) => col ? `${col} : (${q})` : q;
  try {
    const counts = await db.batch([db.prepare("SELECT COUNT(*) AS n FROM people_dir_fts2"), ...ks.map((k) => db.prepare("SELECT COUNT(*) AS n FROM people_dir_fts2 WHERE people_dir_fts2 MATCH ?").bind(m(ftsQ([k]))))]);
    const all = +counts[0].results[0]?.n || 0, cap = Math.max(20, Math.ceil(all * STACK.KW_DF));
    const keep = ks.filter((k, i) => (+counts[i + 1].results[0]?.n || 0) <= cap);
    // common: most of the part's words match too many people to say anything (a stage such as "PhD student"), so the part
    // is a condition rather than something to find people by (stackRank weighs it less)
    const common = keep.length * 2 < ks.length;
    const q = ftsQ(keep);
    const out = q ? (await db.prepare("SELECT handle FROM people_dir_fts2 WHERE people_dir_fts2 MATCH ? ORDER BY bm25(people_dir_fts2) LIMIT ?").bind(m(q), STACK.KW_N).all()).results.map((x) => x.handle) : [];
    // rare: the words of this part that only a few people have at all (a tool, a library, a name: "JAX"), and who has
    // them (11-29, the user said 要 to the JAX case: the four people who wrote JAX fell out of the top 60 in the fusion)
    const rareKs = ks.filter((k, i) => { const n = +counts[i + 1].results[0]?.n || 0; return n > 0 && n <= STACK.RARE_N; }), rq = ftsQ(rareKs);
    const rare = rq ? (await db.prepare("SELECT handle FROM people_dir_fts2 WHERE people_dir_fts2 MATCH ? ORDER BY bm25(people_dir_fts2) LIMIT ?").bind(m(rq), STACK.RARE_N).all()).results.map((x) => x.handle) : [];
    Object.defineProperty(out, "common", { value: common, enumerable: false });
    Object.defineProperty(out, "rare", { value: rare, enumerable: false });
    Object.defineProperty(out, "rare_words", { value: rareKs, enumerable: false });
    return out;
  } catch { return []; }
}

// which side of a person a part is about (11-27, the user: "根据问题和哪个维度更接近，哪些个人信息更接近去碰撞"): the judge's
// side when it gives one; else from its dimensions; a part with neither reads both
export const LIFE_DIMS = ["taste", "affinity", "place", "language", "status"];
export function sideOf(p) {
  if (p?.side === "work" || p?.side === "life") return p.side;
  const d = p?.dims || [];
  if (!d.length) return "both";
  const life = d.filter((x) => LIFE_DIMS.includes(x)).length;
  return life === d.length ? "life" : life ? "both" : "work";
}

// people: the candidates after the caller's own checks (exclude, city, met); liftOf: the asker's own lift; idx: the
// people index's answer for the same parts (or null). -> {ranked: [{e, s, s0, lift}], trace}
// pvec (STACK_PVEC, find-pvec.js pvecSource): the vector lists from Vectorize instead of each person's vectors in memory
// (people then carry none); pvecFallback(people) gives the same people with their vectors, read only when a call to the
// index or the master fails; tieHandle: whose work vector orders a life ask's tie band, fetched with the band
export async function stackRank(env, people, parts0, { liftOf = () => 0, idx: idx0 = null, embedQ = (t) => embedQueries(env, t), kwHits = (k, col) => dirKeywordHits(env, k, col), bgv = null, clash = null, tieVec = null, meal = "", cuisine = "", recallAll = false, rerankWith = null, rareBoost = false, unfitCut = false, pvec = null, pvecFallback = null, tieHandle = null } = {}) {
  let unfitOut = [], unfitOnly = false;
  const t0 = Date.now();
  let byH = new Map(people.map((e) => [e.handle, e]));
  // An excluded gathering owner can still break a tie. Load that vector with the candidates
  // on fallback, but keep the original candidate list for every ranking and filter.
  const people0 = people;
  let fallback;
  function fallbackByHandle() {
    if (!fallback) {
      const needTie = tieHandle && !tieVec?.length && !byH.has(tieHandle);
      const requested = needTie ? [...people0, { handle: tieHandle }] : people0;
      const rows = pvecFallback ? pvecFallback(requested) : people0;
      fallback = Promise.resolve(rows).then(list => new Map(list.map(e => [e.handle, e])));
    }
    return fallback;
  }
  let idx = idx0;
  // the three recalls side by side: the parts' vectors, their words in the directory, the people index (idx may be a
  // promise started by the caller)
  // a dish is also taste: people who say they enjoy that cuisine come first among those who fit the rest (11-27, the user: a
  // dinner is decided by taste, "口味可能差别很大"). Only the cuisine or dish (the judge's cuisine field: "hot pot", "炸猪排"),
  // never a dietary need (halal, vegetarian, no pork, no alcohol, an allergy): with needs, everyone compatible is equal and
  // whoever clashes goes out below; a shared need never ranks anyone higher (context, 11-27). A soft life part of its own,
  // here only: never a condition, never shown to the picker
  const dishW = String(cuisine || "").split(/[\s,;，；、]+/).map((w) => w.trim()).filter((w) => w.length >= 2).slice(0, STACK.KEYWORDS);
  const parts = dishW.length && parts0.some((p) => sideOf(p) === "life") ? [...parts0, { text: `enjoys ${String(cuisine).trim().slice(0, 120)}`, side: "life", dims: ["taste"], keywords: dishW, must: false, taste: true }] : parts0;
  const sides = parts.map(sideOf);
  // recallAll (STACK_RECALL=all, 11-28, the user: "突然整片只要有的就应该去碰呀"): every part is recalled from the whole person,
  // both vectors and both word columns, whatever its side; the side still steers the ranking below (the rerank's text, the
  // tie band, the life-evidence order), so a dinner is still decided by taste
  const rside = (i) => recallAll ? "both" : sides[i];
  // STACK_PVEC: besides each part's own text (the judge's rewrite), its keyword phrases are recalled from the index too, at
  // most PVEC.EXTRA_Q a search, taken from the parts in turn, embedded in the same call as the parts
  const pvExtra = pvec ? pvecPhrases(parts) : [];
  const [qvAll, kws, idxR] = await Promise.all([embedQ([...parts.map((p) => p.text), ...pvExtra.map((x) => x.text)]), Promise.all(parts.map((p, i) => p.keywords.length ? kwHits(p.keywords, rside(i) === "both" ? "" : rside(i)) : [])), Promise.resolve(idx)]);
  idx = idxR;
  const qv = pvExtra.length ? qvAll.slice(0, parts.length) : qvAll, xv = pvExtra.length ? qvAll.slice(parts.length) : [];
  // STACK_PVEC: each part's closest people from the index on the namespaces of its side, scored as near() scores them
  // (the best of work and life for both, + 0.3 * the background's score for work and both), only the people listed here.
  // The background counts only for those in its own top 100. A failed call: everyone's vectors, as before, for this search
  // Whoever a part's words reach (its keyword list, and its rare list with rareBoost) but the index's top 100 did not gets
  // the exact score the in-memory path gave them, from their own vectors (11-30, networking's eval: "PyTorch Geometric",
  // the one person who fits was 2nd in memory and outside the 70 with the index, his words matched the same); at most
  // PVEC.KW_N such people a search, best keyword rank first (trace pvec_kw_fetched)
  // 11-30 (networking's re-check after #315): the PyTorch Geometric miss was by meaning alone ("geometric deep learning on
  // graphs", no keyword hit, about rank 100-200 on the part's vector): each part is now read from the top 100 of its own
  // vector and of each of its phrases' vectors (pvExtra), every query at once, merged per person by the best score;
  // the keyword fetch is only for those still missing, at most PVEC.KW_N (60) a search
  let pvL = null, pvUsed = false, pvKw = 0, pvQ = 0, pvR = 0;
  if (pvec) {
    try {
      const nsN = (side) => side === "life" || side === "work" ? 1 : 2;
      const useBg = bgv && parts.some((_, i) => rside(i) !== "life");
      const xs = pvExtra.map((x, k) => ({ ...x, v: xv[k] })).filter((x) => x.v?.length);
      pvQ = parts.reduce((n, _, i) => n + nsN(rside(i)), 0) + xs.reduce((n, x) => n + nsN(rside(x.part)), 0) + (useBg ? 1 : 0);
      const [pm, xm, bgm] = await Promise.all([Promise.all(parts.map((_, i) => pvec.near(qv[i], rside(i)))), Promise.all(xs.map((x) => pvec.near(x.v, rside(x.part)))), useBg ? pvec.near(bgv, "work") : Promise.resolve(null)]);
      const maps = pm.map((m) => new Map(m));
      xs.forEach((x, k) => { const m = maps[x.part]; for (const [h, s] of xm[k]) if (!m.has(h) || m.get(h) < s) m.set(h, s); });
      pvR = new Set(maps.flatMap((m) => [...m.keys()].filter((h) => byH.has(h)))).size;
      const kwOf = (i) => [...new Set([...kws[i] || [], ...rareBoost ? kws[i]?.rare || [] : []])].filter((h) => byH.has(h) && !maps[i].has(h));
      const rank = new Map();
      parts.forEach((_, i) => kwOf(i).forEach((h, r) => { if (!rank.has(h) || rank.get(h) > r) rank.set(h, r); }));
      const extra = [...rank.keys()].sort((a, b) => rank.get(a) - rank.get(b)).slice(0, PVEC.KW_N), take = new Set(extra);
      let wv = new Map(), lv = new Map();
      if (extra.length) {
        const needW = parts.some((_, i) => rside(i) !== "life"), needL = parts.some((_, i) => rside(i) !== "work");
        [wv, lv] = await Promise.all([needW ? pvec.vectors(extra, "work") : new Map(), needL ? pvec.vectors(extra, "life") : new Map()]);
      }
      pvKw = extra.length;
      // near() on the fetched vectors, the background exact on the work vector as in memory
      const exact = (i, h) => { const e = { vec: wv.get(h), lvec: lv.get(h) }; const side = rside(i); return side === "life" ? (e.lvec?.length ? cosine(qv[i], e.lvec) : -Infinity) : e.vec?.length ? (side === "work" ? cosine(qv[i], e.vec) : Math.max(cosine(qv[i], e.vec), e.lvec?.length ? cosine(qv[i], e.lvec) : -1)) + (bgv && side !== "life" ? 0.3 * cosine(bgv, e.vec) : 0) : -Infinity; };
      pvL = maps.map((m, i) => [...[...m].filter(([h]) => byH.has(h)).map(([h, s]) => [s + (bgm && rside(i) !== "life" ? 0.3 * (bgm.get(h) || 0) : 0), h]), ...kwOf(i).filter((h) => take.has(h)).map((h) => [exact(i, h), h]).filter(([v]) => v > -Infinity)].sort((a, b) => b[0] - a[0]).slice(0, STACK.VEC_N).map(([, h]) => h));
      pvUsed = true;
    } catch (e) {
      pvecFailed("recall", e);
      const rows = await fallbackByHandle();
      people = people0.map(e => rows.get(e.handle) ?? e);
      byH = new Map(people.map((e) => [e.handle, e]));
    }
  }
  const score = new Map(), add = (h, v) => score.set(h, (score.get(h) || 0) + v);
  // each part only on its own side: a life part on the life vector alone (someone with no life line is not lifted by
  // their work), a work part on the work vector alone; the asker's background widens work parts only
  const near = (q, e, side) => side === "life" ? (e.lvec?.length ? cosine(q, e.lvec) : -Infinity)
    : e.vec?.length ? (side === "work" ? cosine(q, e.vec) : Math.max(cosine(q, e.vec), e.lvec?.length ? cosine(q, e.lvec) : -1)) + (bgv && side !== "life" ? 0.3 * cosine(bgv, e.vec) : 0) : -Infinity;
  const tr = parts.map((p, i) => {
    // a part most of whose words fit a large share of everyone ("PhD student" beside "robot learning") finds people almost at
    // random among thousands of equals; it counts little in recall (11-27 eval: as a must it pushed generic PhD students over
    // robot-learning ones, 13 -> 6 fitting in the top 30) and still counts in the rerank, which reads every part
    const common = kws[i]?.common === true;
    const w = common ? STACK.COMMON_W : p.taste ? STACK.TASTE_W : p.must ? STACK.MUST_W : 1;
    const vecL = pvL ? pvL[i] : people.map((e) => [near(qv[i], e, rside(i)), e.handle]).filter(([v]) => v > -Infinity).sort((a, b) => b[0] - a[0]).slice(0, STACK.VEC_N).map(([, h]) => h);
    vecL.forEach((h, r) => add(h, w / (STACK.K + r + 1)));
    const kwL = kws[i].filter((h) => byH.has(h));
    kwL.forEach((h, r) => add(h, w / (STACK.K + r + 1)));
    // a word few people have, matched exactly: those people weigh RARE_W more, so the rerank reads them
    const rareL = rareBoost ? (kws[i]?.rare || []).filter((h) => byH.has(h)) : [];
    rareL.forEach((h, r) => add(h, STACK.RARE_W / (STACK.K + r + 1)));
    return { text: p.text, dims: p.dims, keywords: p.keywords, must: p.must, side: sides[i], ...recallAll ? { recall: "all" } : {}, kw_hits: kwL.length, kw_top: kwL.slice(0, 5), ...rareL.length ? { rare: rareL.length, rare_words: kws[i].rare_words } : {}, ...common ? { common: true } : {} };
  });
  const idxL = (idx?.people || []).map((p) => p.handle).filter((h) => byH.has(h));
  idxL.forEach((h, r) => add(h, STACK.IDX_W / (STACK.K + r + 1)));
  const fused = [...score.entries()].map(([h, s]) => { const e = byH.get(h), lift = liftOf(e); return { e, s0: s, lift, s: s + STACK.LIFT_W * lift }; }).sort((a, b) => b.s - a.s);
  // everyone the lists did not reach follows, in the directory's order (as they came), so nobody reachable is lost to a
  // later page; the same with STACK_PVEC, which has no vector to order them by
  const seen = new Set(fused.map((x) => x.e.handle));
  const rest = people.filter((e) => !seen.has(e.handle)).map((e) => ({ e, s0: 0, lift: liftOf(e), s: -1 }));
  let reranked = false, rrMs = null, rrScores = null;
  if (env.AI && fused.length > 1) {
    const top = fused.slice(0, STACK.RERANK_N), q = parts.map((p) => p.text).join("; ").slice(0, 1000);
    // their directory line, and the index items that matched this ask when they have some (the eval: reading one line
    // only, the rerank parted from the judge on 10 of 55 searches)
    // and what it reads of each person is the side the ask is about: their life line and life items for a life ask, their
    // work and work items for a work ask (a dinner is never decided by their research)
    const life = sides.every((x) => x === "life"), work = sides.every((x) => x === "work");
    const its = new Map((idx?.people || []).map((p) => [p.handle, (p.items || []).filter((r) => life ? LIFE_DIMS.includes(r.dim) : work ? !LIFE_DIMS.includes(r.dim) : true).slice(0, 3).map((r) => `${r.dim}: ${r.text}`).join("; ")]));
    const own = (e) => life ? lifeText(e) : work ? workText(e) : dirText(e);
    const texts = top.map((x) => `${its.get(x.e.handle) ? its.get(x.e.handle) + " · " : ""}${own(x.e)}`.slice(0, STACK.RERANK_CHARS)), tr0 = Date.now();
    // (rerankWith: another reranker on the same texts, for the comparison only: network/rerank-alt.js, 11-29)
    let sc = null;
    if (rerankWith) { const xs = await rerankWith(q, texts).catch(() => null); sc = Array.isArray(xs) ? new Map(xs.map((v, i) => [i, v])) : null; rrScores = Array.isArray(xs) ? xs.map((v) => +(+v).toFixed(3)) : null; }
    if (!sc && !rerankWith) { const r = await env.AI.run(STACK.RERANK_MODEL, { query: q, contexts: texts.map((text) => ({ text })) }).catch(() => null); sc = Array.isArray(r?.response) ? new Map(r.response.map((x) => [x.id, x.score])) : null; }
    rrMs = Date.now() - tr0;
    if (sc?.size) {
      top.forEach((x, i) => { x.rr = sc.get(i) ?? 0; }); top.sort((a, b) => (b.rr - a.rr) || (b.s - a.s));
      // a life ask: among those about as close on it as the closest (TIE_BAND of the best rerank score), research near or
      // complementary to the asker's (or the gathering owner's) goes first (11-27, the user: "口味已经都比较近了…我会把研究也
      // 很相近…的人往前排"); it never lifts anyone outside that band
      if (life && tieVec?.length && top[0]?.rr > 0 && !pvec) {
        const band = top.filter((x) => x.rr >= top[0].rr * STACK.TIE_BAND);
        band.sort((a, b) => (b.e.vec?.length ? cosine(tieVec, b.e.vec) : -1) - (a.e.vec?.length ? cosine(tieVec, a.e.vec) : -1));
        top.splice(0, band.length, ...band);
      } else if (life && pvec && (tieVec?.length || tieHandle) && top[0]?.rr > 0) {
        // STACK_PVEC: the work vectors of the band only (and the tie person's), from the index; from memory if it fails
        const band = top.filter((x) => x.rr >= top[0].rr * STACK.TIE_BAND), need = [...band.map((x) => x.e.handle), ...tieVec?.length ? [] : [tieHandle]];
        let vm = pvUsed ? await pvec.vectors(need, "work").catch((e) => (pvecFailed("tie band", e), null)) : null;
        if (!vm) {
          const rows = await fallbackByHandle();
          vm = new Map(need.map(h => [h, rows.get(h)?.vec]).filter(([, v]) => v?.length));
        }
        const tv = tieVec?.length ? tieVec : vm.get(tieHandle);
        if (tv?.length) {
          band.sort((a, b) => (vm.get(b.e.handle)?.length ? cosine(tv, vm.get(b.e.handle)) : -1) - (vm.get(a.e.handle)?.length ? cosine(tv, vm.get(a.e.handle)) : -1));
          top.splice(0, band.length, ...band);
        }
      }
      fused.splice(0, top.length, ...top); reranked = true;
      // a stated condition on the people (a language they speak: a must part on the language dimension, not an interest
      // or a taste), scored by a reranker that answers how likely each one fits (Jev): whoever it says does not fit
      // (under UNFIT_ABS, or under UNFIT_REL of the best) is not shown as one, so "From Guangzhou" is never offered for
      // "会说粤语的人" (11-29, the user's standing rule: never inferred from origin or a name). Interest asks stay ranked,
      // never dropped (the user: "这不就是一种兴趣吗？")
      const cond = parts.some((p) => p.must && (p.dims || []).includes("language") && !(p.dims || []).some((d) => d === "interest" || d === "taste"));
      if (unfitCut && cond && rerankWith?.prob && top[0]?.rr > 0) {
        const cut = Math.max(STACK.UNFIT_ABS, top[0].rr * STACK.UNFIT_REL), drop = new Set(top.filter((x) => x.rr < cut).map((x) => x.e.handle));
        for (let k = fused.length - 1; k >= 0; k--) if (drop.has(fused[k].e.handle)) fused.splice(k, 1);
        unfitOut = [...drop];
        // and nobody the reranker never read refills the list behind them (the 11-29 eval: with the cut alone, people past
        // the top 60, never scored, took places 6-8 of "会说粤语的人"): the condition's answer is who was read and kept
        if (unfitOut.length) { fused.splice(top.length - drop.size); unfitOnly = true; }
      }
    }
    // a life ask is decided by what people say about their life: whoever says nothing about it (no life line, no life item
    // beyond a place or a language) follows everyone who does, in the same order (11-27 eval: "周四早上悉尼海边跑步" led with
    // people who state nothing but being in Sydney, ahead of four marathon runners)
    if (life) {
      const ia = new Map((idx?.people || []).map((p) => [p.handle, p]));
      const said = (e) => !!lifeLine(e) || (ia.get(e.handle)?.items || []).some((r) => ["taste", "affinity"].includes(r.dim));
      const yes = fused.filter((x) => said(x.e)), no = fused.filter((x) => !said(x.e));
      fused.splice(0, fused.length, ...yes, ...no);
    }
  }
  // the food or drink the ask or gathering names (meal: the judge's field, in the user's words, the asker's own diet
  // included; 11-27, food is never a part on the people): someone whose own stated need conflicts with it goes out of
  // the list (clash: the caller's model check over what each person wrote themselves; never a guess from a name)
  let out = [...unfitOut];
  if (clash && String(meal || "").trim()) {
    const top = fused.slice(0, STACK.RERANK_N), ia = new Map((idx?.people || []).map((p) => [p.handle, p]));
    const bad = await clash(String(meal).trim(), top.map((x) => ({ handle: x.e.handle, own: [lifeLine(x.e), ...(ia.get(x.e.handle)?.items || []).filter((r) => r.dim === "taste").map((r) => r.text), ia.get(x.e.handle)?.avoid ? `does not want: ${ia.get(x.e.handle).avoid}` : ""].filter(Boolean).join(" | ").slice(0, 500) })).filter((x) => x.own)).catch(() => new Set());
    if (bad?.size) { out = [...unfitOut, ...fused.filter((x) => bad.has(x.e.handle)).map((x) => x.e.handle)]; for (let k = fused.length - 1; k >= 0; k--) if (bad.has(fused[k].e.handle)) fused.splice(k, 1); }
  }
  const ranked = [...fused, ...unfitOnly ? [] : rest.filter((x) => !out.includes(x.e.handle))].map((x, i) => ({ e: x.e, s: 1 - i / 1e5, s0: x.s0, lift: x.lift, ...x.rr !== undefined ? { rr: +x.rr.toFixed(3) } : {} }));
  return { ranked, trace: { ...recallAll ? { recall: "all" } : {}, ...pvec ? { pvec: pvUsed ? "index" : "fallback", pvec_kw_fetched: pvKw, pvec_queries: pvQ, pvec_recall: pvR } : {}, ...rerankWith ? { rerank: rerankWith.mode || "alt", rerank_scores: rrScores, rerank_calls: rerankWith.meta || null } : {}, rerank_ms: rrMs, parts: tr, idx: idxL.length, fused: fused.length, reranked, ...out.length - unfitOut.length ? { clash_out: out.length - unfitOut.length } : {}, ...unfitOut.length ? { unfit_out: unfitOut.length } : {}, ms: Date.now() - t0 } };
}

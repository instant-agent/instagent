// SHOW (11-05, the user: "可以8 啊 你反正有多少你就推多少，但一次展示 8 个。然后如果他点击'看更多'，就把剩余的也放出来"): every good
// suggestion is made (EXPOSE, open suggestions a person may be in, 30), and a person is shown SHOW cards at a time
// (shown:<h>, across the job and the event room); the rest wait (wait:<node>) until they ask for more (releaseMore).
// DAY_CAP stays only as a person's own limit or MATCH_DAY_CAP
export const MATCH = { SHOW: 8, DAY_CAP: 3, MAX_CHANGED: 24, MAX_CALLS: 72, PARALLEL: 6, EXPOSE: 30, FAIR: 0.02, REDISCOVER: 3, REDO_RUN: 12, WANTS: 3, BY_WANT: 3, BY_NEED: 3, BY_WORK: 2, BY_TWO: 2, TWO_MIN: 0.45, TWO_W: 0.25, CAP_TWO: 0.55, SELF_OFF: 0.17, CANDIDATES: 8, CIRCLES: 2, STAR: 4, FLOOR: 0.55, PAIR_MIN: 0.6, CIRCLE_MIN: 0.6, GROUP_MAX: 5, WRITE_CARDS: 8, OPEN_DAYS: 7, WAIT_TTL: 3 * 864e5, THIN_AIMS: 60, THIN_DIGEST: 200, ASK_MAX: 2, LATER_DAYS: 3, RECHECK: 40 };

const SIM_HANDLE = /^sim(?:[a-d]\d+|tess|linxia|marco|zhou|guan)$/;
// old simulation bots (sima01…, simtess, "林夏 (SIM)") and event archives are never suggested to anyone
export function isSim(h, name = "") {
  return SIM_HANDLE.test(String(h || "")) || /\(SIM\)\s*$/i.test(String(name || "")) || /^archive-/.test(String(h || ""));
}
// someone the event room knows by what they said about themselves in the chat, with no bot yet (11-05, event-room.js
// chat people): a key made from their setup draft's id, c_<hex>, never a valid handle and never their contact. Their
// contact is KV roomc:<key>; their connections go by that contact (c:<contact>, the relay's connWho)
export const CHAT_KEY = /^c_[0-9a-f]{8,32}$/;
export const isChatKey = (h) => CHAT_KEY.test(String(h || ""));
export function cosine(a, b) {
  if (!a || !b || !a.length || a.length !== b.length) return 0;
  let d = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; }
  return x && y ? d / Math.sqrt(x * y) : 0;
}
// a vector kept small: int8, base64 (cosine does not care about the scale)
export const q8 = (v) => { const m = Math.max(1e-9, ...v.map((x) => Math.abs(x))), b = new Int8Array(v.length); v.forEach((x, i) => { b[i] = Math.round(x / m * 127); }); let s = ""; for (const c of new Uint8Array(b.buffer)) s += String.fromCharCode(c); return btoa(s); };
export const u8 = (s) => { const bin = atob(s), a = new Int8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = (bin.charCodeAt(i) << 24) >> 24; return a; };
// FNV-1a: cheap and stable, only for noticing a change
export function fnv(s) {
  let h = 0x811c9dc5;
  for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
export function aimsOf(prefs) {
  return (Array.isArray(prefs?.aims) ? prefs.aims : []).filter((a) => a && String(a.t || "").trim());
}
// how much text weighs, a Chinese character as two (the setup chat's wlen)
const wl = (t) => String(t || "").length + (String(t || "").match(/[㐀-鿿]/g) || []).length;
// a thin profile (10.): no link or file in their material list, a few words of aims, a short digest; unknown without a list
export function thinOf(prefs, entry, C = MATCH) {
  if (!Array.isArray(prefs?.lanes) || prefs.lanes.some((l) => l && !["text", "contact"].includes(l.kind))) return false;
  const said = aimsOf(prefs).reduce((t, a) => t + wl(a.t) + (a.q && a.q !== a.t ? wl(a.q) : 0), 0);
  return said < C.THIN_AIMS && wl(entry?.blurb || entry?.focus || "") < C.THIN_DIGEST;
}
// what the job compares between runs: their aims, their digest (new material re-digests it) and how they want to be reached
export function fingerprint(prefs, entry) {
  return fnv(JSON.stringify([aimsOf(prefs).map((a) => [a.k, a.t, a.note || ""]), entry?.blurb || "", entry?.focus || "", entry?.affiliation || "", prefs?.reach || ""]));
}

const NUM = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const numOf = (s) => {
  if (/^\d+$/.test(s)) return +s;
  if (s === "十") return 10;
  return Math.max(0, ...[...s].map((c) => NUM[c] || 0)) || null;
};
// the limits a person stated in their own words ("每天引荐人数控制在两三个", "只见 3 个团队", "at most 2 a day")
export function limitsOf(prefs) {
  const text = [...aimsOf(prefs).map((a) => `${a.t} ${a.q || ""} ${a.note || ""}`), prefs?.limit || ""].join("。");
  const N = "([一二两三四五六七八九十]+|\\d+)";
  const day = text.match(new RegExp(`(?:每天|一天|每日|per day|a day|daily)[^。；;.!！]{0,12}?${N}\\s*(?:个|位|人|家|teams?|people|intros?)`, "i")) || text.match(new RegExp(`${N}\\s*(?:个|位|人|people|intros?|introductions?)?\\s*(?:/|每|a |per )\\s*(?:天|日|day)`, "i"));
  const total = text.match(new RegExp(`(?:只见|最多见|只想见|only (?:want to )?meet)[^。；;.!！]{0,6}?${N}\\s*(?:个|位|家|人|teams?|people)`, "i"));
  return { day: day ? numOf(day[1]) : null, total: total ? numOf(total[1]) : null };
}
// someone who wants a table, not a coffee: a dinner, a small group, "4 到 5 人"
const GROUP_RE = /(饭局|组局|聚餐|晚饭|午饭|小组|圆桌|一起吃|[3-6三四五六]\s*(?:到|至|-|~)?\s*[3-6三四五六]?\s*(?:个)?人|dinner|lunch|small group|roundtable|meetup)/i;
export function wantsGroup(prefs) {
  return aimsOf(prefs).some((a) => GROUP_RE.test(`${a.t} ${a.q || ""}`));
}
// how big a table they asked for ("4 到 5 人" -> 5), else the default
export function groupSize(prefs, dflt = MATCH.GROUP_MAX) {
  for (const a of aimsOf(prefs)) {
    const m = `${a.t} ${a.q || ""}`.match(/([3-6三四五六])\s*(?:到|至|-|~)?\s*([3-6三四五六])?\s*(?:个)?(?:人|people)/);
    if (m) return Math.min(6, numOf(m[2] || m[1]) || dflt);
  }
  return dflt;
}

// someone's open proposals (younger than OPEN_DAYS; a no takes one out), and how many people they share them with
export const openOf = (list, now, days = MATCH.OPEN_DAYS) => (Array.isArray(list) ? list : []).filter((x) => x && x.id && now - (x.at || 0) < days * 864e5);
export const partnersOf = (list) => new Set((list || []).flatMap((x) => x.w || [])).size;
// how the partners are spread over the members: how many have nobody, the most anyone has, the Gini (0 even, 1 one hub)
export function spread(counts) {
  const v = [...counts].sort((a, b) => a - b), n = v.length, sum = v.reduce((t, x) => t + x, 0);
  let g = 0;
  v.forEach((x, i) => { g += (2 * (i + 1) - n - 1) * x; });
  return { members: n, zero: v.filter((x) => !x).length, max: n ? v[n - 1] : 0, mean: n ? +(sum / n).toFixed(2) : 0, gini: n && sum ? +(g / (n * sum)).toFixed(2) : 0 };
}
// the work queue: people with nobody yet first, then whoever has waited longest, then fresh context (dirty, then a
// changed fingerprint), then someone who said an intent; o: {partners(h), since(h), dirty(h), fresh(h), intent(h)}
export const queueCmp = (o) => (a, b) => ((o.partners(a) > 0) - (o.partners(b) > 0)) || (o.since(a) - o.since(b)) || (o.dirty(b) - o.dirty(a)) || (o.fresh(b) - o.fresh(a)) || (o.intent(b) - o.intent(a)) || (a < b ? -1 : a > b ? 1 : 0);
// Rediscovery: a newcomer counts for each member already worked on who wants someone like them (fit: how close the
// newcomer is to what that member wants); a member whose count reaches `at` since their last turn looks again, the
// fullest first, at most `max` a run (the rest keep their count for the next run). Returns the members to look again.
export function rediscover(rd, newcomer, members, fit, floor, at = MATCH.REDISCOVER) {
  for (const c of members) {
    if (c === newcomer || fit(c, newcomer) < floor) continue;
    const l = rd[c] || [];
    if (!l.includes(newcomer)) rd[c] = [...l, newcomer].slice(-20);
  }
  return Object.keys(rd).filter((c) => rd[c].length >= at);
}

// Candidates for one member from rows {handle, want: they are what the member wants, need: the member is what they
// want, work: the same work, pen: FAIR for each partner they have}. Each direction alone is mostly the topic: the
// embedding cannot tell the team hiring for inference from everyone else on inference (11-02 staging: the job seeker
// p-1bf32b's wants scored ten inference people 0.6 to 0.67 and the hiring lead qijianguo 0.613, fifth, pushed out of
// the top three by its five partners; never judged, though the judge gave the pair 0.85). What marks a complementary
// pair is that both directions hold: the score is the stronger direction plus TWO_W of the weaker when that one is
// TWO_MIN or more, and BY_TWO places go to the best two-way fits before any fairness penalty (fair exposure is for hubs
// of resemblance, not for the one person who wants exactly this member).
export function rankCandidates(rows, C = MATCH, floor = C.FLOOR) {
  for (const r of rows) {
    const lo = Math.min(r.want, r.need);
    r.two = lo >= C.TWO_MIN ? C.TWO_W * lo : 0;
    r.score = Math.max(r.want, r.need, r.work) + r.two;
  }
  const top = (k, n, pen = true) => [...rows].filter((r) => k !== "two" || r.two).sort((a, b) => b[k] - (pen ? b.pen : 0) - (a[k] - (pen ? a.pen : 0))).slice(0, n);
  const pick = [...new Set([...top("two", C.BY_TWO, false), ...top("want", C.BY_WANT), ...top("need", C.BY_NEED), ...top("work", C.BY_WORK)])];
  const cands = pick.filter((r) => r.score >= floor).sort((a, b) => b.score - b.pen - (a.score - a.pen)).slice(0, C.CANDIDATES);
  return { pick, cands };
}

// The circles for one member: the best candidate, then whoever fits both best; only when those two also fit each other.
export function pickCircles(cands, simOf, n = MATCH.CIRCLES, floor = 0) {
  const left = [...cands], out = [];
  while (out.length < n && left.length >= 2) {
    const a = left.shift();
    let bi = -1, best = -Infinity;
    left.forEach((b, i) => { const ab = simOf(a.handle, b.handle); if (ab >= floor && b.score + ab > best) { best = b.score + ab; bi = i; } });
    if (bi < 0) continue;
    const [b] = left.splice(bi, 1);
    out.push([a.handle, b.handle]);
  }
  return out;
}

// circles and groups that share two people become one table, up to the size asked for
export function mergeTables(props, capOf) {
  const out = props.filter((p) => p.kind !== "pair").map((p) => ({ ...p, members: [...p.members], why: { ...p.why } }));
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < out.length && !changed; i++) for (let j = i + 1; j < out.length && !changed; j++) {
      const a = out[i], b = out[j], shared = a.members.filter((h) => b.members.includes(h));
      if (shared.length < 2) continue;
      const union = [...new Set([...a.members, ...b.members])];
      // a table that would outgrow what was asked keeps the people who appear most, the one who asked first
      const cap = Math.max(capOf(a), capOf(b));
      const host = a.host || b.host || null;
      const keep = union.length <= cap ? union : union.sort((x, y) => (y === host) - (x === host) || [a, b].filter((p) => p.members.includes(y)).length - [a, b].filter((p) => p.members.includes(x)).length).slice(0, cap);
      const why = {};
      for (const h of keep) why[h] = [...new Set([a.why[h], b.why[h]].filter(Boolean))].join(" ");
      out[i] = { ...a, kind: keep.length >= 4 ? "group" : a.kind === "group" || b.kind === "group" ? "group" : "circle", members: keep, why, host, topic: (a.kind === "group" ? a.topic : b.kind === "group" ? b.topic : a.topic) || b.topic, value: Math.max(a.value, b.value), merged: [...a.merged || [a.id], ...b.merged || [b.id]] };
      out.splice(j, 1);
      changed = true;
    }
  }
  const tables = out;
  const pairs = props.filter((p) => p.kind === "pair" && !tables.some((g) => p.members.every((h) => g.members.includes(h))));
  return [...tables, ...pairs];
}

// An open table from an earlier run that shares two people with a table found now takes its newcomers instead of a
// second table; a pair already at an open table is not proposed again. Takes those out of props and returns the
// extended tables, each once with all its newcomers: several tables found for one open table in the same run extend
// it once (11-02 sweep: two extensions of one table were each saved under its id, the second overwrote the first,
// and the lost newcomer was added again on the next run).
export function extendOpen(props, opens, capOf, groupMax = MATCH.GROUP_MAX) {
  const extended = [], extOf = new Map();
  for (const p of [...props]) {
    if (p.kind === "pair") { if (opens.some((g) => p.members.every((h) => g.members.includes(h)))) props.splice(props.indexOf(p), 1); continue; }
    const g0 = opens.find((x) => p.members.filter((h) => x.members.includes(h)).length >= 2);
    if (!g0) continue;
    props.splice(props.indexOf(p), 1);
    const g = extOf.get(g0.id) || g0;
    const fresh = p.members.filter((h) => !g.members.includes(h));
    const cap = Math.max(g.cap || groupMax, capOf({ ...g, members: [...g.members, ...fresh] }));
    const add = fresh.slice(0, Math.max(0, cap - g.members.length));
    if (!add.length) continue;
    const ng = { ...g, kind: "group", members: [...g.members, ...add], why: { ...g.why }, cap, added: [...g.added || [], ...add], status: { ...g.status } };
    for (const h of add) ng.why[h] = p.why[h] || "";
    for (const h of g.members) if (p.why[h]) ng.why[h] = [g.why[h], p.why[h]].filter(Boolean).join(" ");
    ng.newcomers = [...g.newcomers || [], ...add];
    if (extOf.has(g0.id)) extended.splice(extended.indexOf(g), 1, ng); else extended.push(ng);
    extOf.set(g0.id, ng);
  }
  return extended;
}

// A new table with people apart in it (11.): the member apart from the most others goes first (never the host; the
// last-ranked on a tie), until nobody in it is apart from anyone. Returns who is left and who went out.
export function apartOut(members, apart, host = null) {
  const ms = [...members], out = [];
  for (;;) {
    const links = new Map(ms.map((h) => [h, ms.filter((o) => o !== h && apart(h, o)).length]));
    const bad = ms.filter((h) => links.get(h) > 0 && h !== host);
    if (!bad.length) return { members: ms, out };
    const v = bad.sort((a, b) => links.get(b) - links.get(a) || ms.indexOf(b) - ms.indexOf(a))[0];
    ms.splice(ms.indexOf(v), 1);
    out.push(v);
  }
}
// someone's no (for good) or later (LATER_DAYS) to another, from off:<h>
export const offBy = (offs, now, C = MATCH) => (a, b) => { const x = offs.get(a)?.[b]; return !!x && (x.act === "no" || now - (x.at || 0) < C.LATER_DAYS * 864e5); };

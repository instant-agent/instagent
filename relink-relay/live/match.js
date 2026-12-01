import { orgPairGate, dirAff } from "./network/own-org.js";
import { createLogger, traceContext, logSpan } from "./observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/match.js");
// The matching job (11-02): the network meets people for them first and introduces them when it fits.
// The user's design: "设计增量的人，和不同人共同聚集的群体……三人做一个圈去不断碰撞，人有了新的 context……可能也会增加这种碰撞
// ……很多应该是用 job 去跑的……找到工程价值之后，再去做对应的生成".
//
// 1. Incremental. A run works only on members who are new or whose context changed since the last run (a fingerprint
//    of what they said they want this time, their digest and their reach), so each run is a few calls. A forced run
//    sweeps everyone, a batch at a time, without taking the same batch twice.
// 2. Who could meet whom, in both directions (the user's "识别共同意愿"): what each person wants is read once (a cheap
//    model writes the people they want to meet as those people would describe themselves) and embedded; a candidate is
//    someone who is what this person wants, or someone who wants what this person is, or someone on the same work.
//    Investor ↔ founder in their thesis, hiring ↔ seeking, needs X ↔ provides X, and the shared hard problem.
//    The same call writes each one's self line (who they are and what they are looking for now, from their own words);
//    someone is as close to a want as the nearer of their digest and their self line (a thin digest says nothing of
//    what they told the network). Each direction alone is mostly the topic, so a pair that holds both ways scores more
//    (rankCandidates: TWO_W of the weaker direction from TWO_MIN, BY_TWO places before the fairness penalty).
// 3. Circles of three that collide: the member and two candidates who also fit each other, a group for someone who asked
//    for a table, and the remaining candidates together in one call that judges only their pairs with the member. A floor
//    on those scores decides before any model is called; people with nothing in common are never judged.
//    The judge sees each person's aims, digest and their own passages closest to the others, and returns only value.
// 4. Circles and groups that share two people become one table (up to the size asked for), and a later run adds a
//    newly fitting person to an open table instead of starting another.
// 5. Only where value is found, one call writes a short suggestion per person (who, why it fits them, positive and
//    specific, in the language they chat in).
// 5b. Each card is written for one reader (11-02 staging: the PM's card made the Langfuse co-founder "the PM who owns AI
//    app SDKs", and the PhD student's card gave Chen Wang her KV cache paper and spoke to her as the hiring team; the
//    writer was shown everyone's what_they_get side by side, each describing the other person, and swapped them). The
//    brief is per card: the reader's handle and language, the judge's reasons for that reader, and each other person's
//    own entry (affiliation, self line or digest), never what the others get. A rule (mixedUp) then checks each card:
//    it must not name its reader, and a role or deed of the reader's own (PM, founder, investor, student, paper,
//    hiring, intern, job seeker) must not be said of someone else when neither their entry nor the reasons say it. A
//    card that fails is written again once with the problem named; still wrong, it is not sent.
//    Write calls take at most WRITE_CARDS cards (a call for 6 tables was cut off mid-JSON and lost every card), and
//    proposals that came back without text are asked once more. Two tables found for the same open table in one run
//    are one extension (11-02 sweep: both were saved under one id, the second overwrote the first).
// 6. Modes and limits: active people get suggestions, quiet people are never pushed and only suggested to others; a
//    daily cap (or the limit they stated); the same people never twice; a no is silent.
//    Nobody quiet meets anybody quiet: a quiet member's candidates are only those who could get the card (active, with a
//    contact), and a proposal nobody in it could read is not kept (11-02 sweep: 12 of 45 proposals had every member
//    quiet; they cost judge calls, were told to nobody, were not kept and so came back on the next sweep). A quiet
//    member still meets active ones both ways: as their candidate, and through their own candidates who are active.
//    When a quiet member turns active their fingerprint changes and they are worked on again.
//    Never oneself, never a simulation bot, never anyone outside the event's member list.
// 6b. Everyone takes part, on whatever channel they use (11-02, the user: "我们本来就是说所有的人都能参与"; the job was web
//    only until then, MATCH_CHANNELS=all lifting it). Where a card goes is their own contact's thread (deps.reach): a web
//    chat holds it for their next message (conn:inbox), as do email and agent connectors; an IM contact (Feishu,
//    DingTalk, WhatsApp, iMessage, WeChat 客服) gets it pushed on that channel through connDeliver, the path knocks use
//    (the channel's own limits still hold it: WhatsApp's 24 h window, WeChat's 48 h and five), and so do news on a card
//    and the question to a thin member (10.). The day cap holds for all. Answers by number or in words are the same
//    on every thread (a pushed card is what a bare number answers until another is shown).
//    The test environment borrows production's channel credentials, so a push from it reaches a real person's app:
//    there an IM contact gets a push only when production hands that contact to it (test:<code>), else the card is held
//    on their thread and its status says held_no_test (connDeliver keeps the same rule for every push from staging).
//    The report: channels (members and those worked on, by the kind of their contact) and delivery (how cards went, or
//    in a dry run would go: push:<channel>, held, held_no_test).
//    A dry run for a few members (for=) is a preview: it also shows and writes what was proposed or shown before
//    (marked again), so a card can be looked at again after a change to the write step.
// 7. Answers reuse the knock: by number for the newest card, or in words naming people on several cards at once.
//    What a thread shows and when (11-02, round 5) is matchInbox, once per message: new cards, a card someone on it said
//    yes to since they saw it (a "news" item matchAnswer holds for them), a table that grew, and every open card when
//    they ask (connTurn's inbox question); one line under them names the rest and the card a bare number answers. A
//    short yes ("好啊") answers the one card open; a card put off is not listed as waiting in the same reply; the
//    confirmations are in the language of their words, not of the names on the cards (zhSaid).
// 8. Fair exposure (11-02, 100-arrival run: 37 of 116 had nobody while five hubs sat in 8 proposals each, Gini 0.54): a
//    b-matching. Nobody is in more than EXPOSE open proposals (theirs and those they are suggested in; DAY_CAP still
//    holds for the cards they get). A hub at the cap is not a candidate and is not worked on; among candidates and among
//    the proposals kept, those with fewer partners so far go first. The queue: nobody-yet first, then the longest
//    waiting, then fresh context.
//    The one exception: someone at the cap who fits a member strongly both ways (each direction CAP_TWO or more) is
//    still that member's candidate, and a proposal of the two may take them once over the cap (EXPOSE + 1, never more):
//    the cap bounds hubs of resemblance and must not hide the one person who wants exactly this member (11-02 staging,
//    the hiring lead for the job seeker). The report's fair.over lists who was let through for whom.
// 9. Rediscovery: a member already worked on counts the newcomers whose own description is close to what they want
//    (the kept wants vectors, no model call); at REDISCOVER since their last turn they look again, at most REDO_RUN a
//    run. (A newcomer used to re-mark at most 3 fixed members, and the earlier members were rarely found again.)
// 10. Thin profiles (11-02, 100-arrival run: thickness decided who had nobody, rich 0/12, thin 13/29; "招人" or "找实习"
//    and no material score under the floor, and judging them again finds nothing). Thin, from what the job already
//    has (thinOf): their material list (prefs.lanes, from the review page) holds no link or file, only what they said
//    in the chat; their aims in their own words weigh under THIN_AIMS and their digest under THIN_DIGEST (a Chinese
//    character counts two, as in the setup chat). On round 4 that is 28 of the 29 personas made thin (the 29th sent a
//    link) and none of the 50 medium or rich; without a material list nobody is called thin. A thin member a run finds
//    nobody for is not worked on again while their fingerprint stays the same (still a candidate for everyone else,
//    and a newcomer's own run still judges them); instead one short question goes to their thread (as cards do: held
//    on a web chat, conn:inbox, shown with their next message; pushed on an IM), in the language they chat in, asking for the one concrete thing
//    that would let the network introduce them. One cheap fast-model call a run writes all of them from their own
//    words (it costs about as much as one want call, a judge call costs several times that, and an answer is what
//    makes later judging worth it); a rule writes it when the model fails. At most once per fingerprint and ASK_MAX in
//    all, only to active members with a contact, within the day cap (a question counts as one of the day's
//    messages). What they answer next goes through the setup chat's own reading (join im/say, with the question as
//    what was asked), which changes their aims and so their fingerprint, and the next run works on them again.
//    State: thin:<node> {h: {fp, at, ask, n, q, askedAt, askedFp}} · askans:<node>:<h> (written by their thread).
// 11. Apart (11-02 staging): two people are in front of each other in at most one open proposal, and never again once
//    one of them said no to the other (or "later", for LATER_DAYS). The staging sweep put Elena Voss at p-920073's
//    table while their pair card was open (p-920073 had put it off), and 白砚 at declan-shaw's table next to their open
//    pair: extendOpen only knew open tables, never open pairs. And it added 宁远 to daijingran's other table three hours
//    after daijingran answered 2 on the card with 宁远: a no was kept per card (a:<id>:<h>:<o>) and in seen:<h>, and
//    neither is read when a table grows. Now a no or a later is kept per person (off:<h> {o: {act, at, id}}, written
//    by matchAnswer; the first run builds it once from the a: answers, as x: was built from p:). Either way round counts,
//    since whoever is on a card sees everyone on it: someone said no to is no candidate (nor in a circle with someone
//    who said no to them), and on what is kept (where fair exposure is decided) a newcomer apart from anyone at the
//    table is not added, a new pair apart is not made, and a new table loses the member apart from the others (never
//    its host) while three remain, else it is not made. "In front of each other" is mates: their open proposals (x:)
//    and those kept earlier in this run, so two proposals of one run cannot overlap either. A card held back by the
//    day cap goes out later only if nobody on it was said no to since; and a yes to a table never knocks someone the
//    one saying it said no to on another card (a table that grew before this still has them). The report: apart.
//
// State lives in one Durable Object (deps.state: stGet / stPut), read back at once: KV caches reads for up to a minute,
// so a run right after another re-picked the same members (11-02). Keys: fp:<node>:<h> · w:<h> {fp, wants, v} ·
// dirty:<node> · sweep:<node> · open:<node> [ids] · wait:<node> · j:<kind:members> · pk:<members> · p:<id> ·
// a:<id>:<h>[:<o>] · seen:<h> · off:<h> · off:built · day:<h>:<date> · total:<h> · x:<node>:<h> [{id, at, w: the others}] (their open
// proposals) · x:<node> (built from the p: records once) · rd:<node> {h: [newcomers]} · redo:<node> · qat:<node> {h: at}.
// What the first version wrote in KV (match:<key>) is still read
// when the object has none. KV: match:webmap (the web-session contact of each handle that has not written yet),
// match:last:<node> (the last report).
// Thread storage: match:pending [{id, for, text, at, done}], match:circle {id, at}.

import { askJSON } from "./llm-json.js";
import { markShown } from "./instant/person-log.js";
import { mutualOf, pairState, HARD } from "./network/mutual-state.js";
import { isQuiet } from "./instant/flags.js";
import { simEnabled } from "./network/sim-clock.js";
import { dirFullRead } from "./dir-store.js";
import { PACE, paceGate, paceRoom, paceTake, paceItem } from "./pace.js";

import {
  MATCH, isSim, isChatKey, q8, u8, aimsOf, thinOf, fingerprint, limitsOf, wantsGroup,
  groupSize, openOf, partnersOf, spread, queueCmp, rediscover, rankCandidates, pickCircles,
  mergeTables, extendOpen, apartOut, offBy, cosine
} from "./network/ranking.js";
export {
  MATCH, isSim, CHAT_KEY, isChatKey, q8, u8, fnv, aimsOf, thinOf, fingerprint, limitsOf, wantsGroup,
  groupSize, openOf, partnersOf, spread, queueCmp, rediscover, rankCandidates, pickCircles,
  mergeTables, extendOpen, apartOut, offBy
} from "./network/ranking.js";
import {
  today, shownKey, aliveOf, reachNowOf, todayPool, hereOf, waitOrder, pool
} from "./network/presence.js";
export {
  today, shownKey, ALIVE_TTL, aliveOf, aliveToday, WAIT_REPLIES, waitingOf, reachNowOf, FRESH,
  todayPool, hereOf, RECENT_HALF, recentOf, freshOrder, waitOrder, pool, ALIVE_MS
} from "./network/presence.js";

const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, "0")).join("");
// is this person named in a card's text: by @handle, or a chat person by their name
const namedIn = (t, p, o) => String(t || "").includes(`@${o}`) || isChatKey(o) && !!p.names?.[o] && String(t || "").includes(p.names[o]);
const cjk = (t) => /[㐀-鿿]/.test(String(t || ""));
const aimsWords = (prefs) => aimsOf(prefs).map((x) => x.t).join("；");
const aimsLine = (prefs, intentFirst = true) => {
  const a = aimsOf(prefs);
  const ord = intentFirst ? [...a.filter((x) => x.k === "intent"), ...a.filter((x) => x.k !== "intent")] : a;
  return ord.map((x) => `${x.k || "aim"}: ${x.t}${x.note ? ` (${x.note})` : ""}`).join("; ");
};
// an answer to the one card meant: 1 想认识 · 2 不了 · 3 以后再说
export function matchAct(text, numbers = true) {
  const s = String(text || "").trim();
  if (numbers && /^[1-3]$/.test(s)) return { 1: "yes", 2: "no", 3: "later" }[s];
  if (/^(想认识|想认识他们|想认识TA|yes|i'?d like to meet (?:them|him|her))$/i.test(s)) return "yes";
  if (/^(不了|不用了|算了|no|no thanks)$/i.test(s)) return "no";
  if (/^(以后再说|稍后|later)$/i.test(s)) return "later";
  return null;
}

// a matching model's JSON answer (11-02 harness): read as before (the last whole object), checked, and asked again once
// with what was wrong (llm-json.js); still wrong, the last reply is handed back as it was, so the run's notes say so
async function askMatch(deps, call, messages, n, tag, check) {
  let raw = "";
  try {
    const v = await askJSON(async (m) => (raw = String(await call(m, n) ?? "")), messages, { tag: `match ${tag}`, parse: (t) => lastJSON(t, deps.parse), check });
    return { v, raw };
  } catch (e) {
    if (!raw) throw e;
    return { v: lastJSON(raw, deps.parse) || {}, raw };
  }
}

// the last whole JSON object in a reply (11-02 staging: a model wrote its JSON, then "Wait—" and a corrected one)
export function lastJSON(raw, loose = null) {
  const t = String(raw || ""), found = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== "{") continue;
    let depth = 0, str = false, end = -1;
    for (let j = i; j < t.length; j++) {
      const c = t[j];
      if (str) { if (c === "\\") j++; else if (c === '"') str = false; continue; }
      if (c === '"') str = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) { end = j; break; }
    }
    if (end < 0) break;
    const seg = t.slice(i, end + 1);
    let v = null;
    try { v = JSON.parse(seg); } catch { try { v = loose ? loose(seg) : null; } catch { v = null; } }
    if (v && typeof v === "object") { found.push(v); i = end; }
  }
  return found.length ? found[found.length - 1] : null;
}

// Chinese text with half-width punctuation next to Chinese characters gets the full-width marks (a rule, no model)
export function zhPunct(t) {
  return String(t || "")
    .replace(/([㐀-鿿）」》])\s*,\s*/g, "$1，").replace(/,\s*(?=[㐀-鿿（「《])/g, "，")
    .replace(/([㐀-鿿])\s*;\s*/g, "$1；").replace(/([㐀-鿿])\s*:\s*(?!\/\/)/g, "$1：")
    .replace(/([㐀-鿿])\?/g, "$1？").replace(/([㐀-鿿])!/g, "$1！")
    .replace(/\(([^()]*[㐀-鿿][^()]*)\)/g, "（$1）");
}
// text in the wrong language for its reader (names of the people on the card aside)
// "TA" (Chinese for he or she) in an English card (round 6, 11-03: "which aligns exactly with what TA focuses on")
export const taEn = (t, zh) => !zh && /\bTA\b/.test(String(t || ""));
export function wrongLang(t, zh, names = []) {
  let s = String(t || "");
  for (const n of names) if (n) s = s.split(n).join("");
  const k = (s.match(/[㐀-鿿]/g) || []).length;
  return zh ? k === 0 : k > 3;
}
// what a card may say someone is or did, in both languages (5b.)
const MARKS = [
  ["PM", /\bPMs?\b|product manager|产品经理/i],
  ["founder", /co-?founders?\b|\bfounders?\b|\bCEOs?\b|创始人|创办/i],
  ["investor", /\binvestors?\b|\bVCs?\b|venture capital|angel invest|投资人|天使投资|基金合伙人/i],
  ["student", /\bPhD\b|doctoral|\bstudents?\b|博士|研究生|学生|在读/i],
  ["paper", /\bpapers?\b|\bpublished\b|论文|发表/i],
  ["intern", /\bintern(?:s|ship|ships)?\b|实习/i],
  ["hiring", /\bhiring\b|\brecruit|招聘|招人|在招/i],
  ["job seeker", /looking for (?:a )?(?:job|role)|job seeker|求职|找工作/i],
];
// A card that mixes up who is who: it names its reader, or says of someone else a role or deed that is the reader's own
// (in the reader's aims, digest or self line) and in neither the others' entries nor the reasons for the reader.
// Clauses that speak to the reader (你, you) are about the reader and are not checked. reader: {name, own}; others:
// {own} (their entries, the reasons, the topic). Returns what is wrong, empty when nothing is.
export function mixedUp(text, reader, others) {
  const t = String(text || ""), out = [];
  if (reader?.name && reader.name.length >= 2 && t.includes(reader.name)) out.push(`names its reader ${reader.name}`);
  const about = t.split(/[，。；！？!?;\n]|[,.:](?=\s|$)|：/).filter((c) => c.trim() && !/你|您|\byou\b|\byour\b/i.test(c));
  const own = String(reader?.own || ""), theirs = String(others?.own || "");
  for (const [k, re] of MARKS) if (about.some((c) => re.test(c)) && re.test(own) && !re.test(theirs)) out.push(`${k} is the reader's own, not the others'`);
  return out;
}

// the job's state, in its Durable Object; keys of the first version are read from KV when the object has none
const LEGACY = /^(p|a|seen|pk|j|day|total|wait|dirty):/;
export function stateOf(env, deps) {
  const S = deps.state;
  const kvRead = async (k) => { const raw = await env.RL.get(`match:${k}`).catch(() => null); if (raw == null) return null; try { return JSON.parse(raw); } catch { return raw; } };
  return {
    async many(keys) {
      const out = new Map();
      for (let i = 0; i < keys.length; i += 128) for (const [k, v] of Object.entries(await S.stGet(keys.slice(i, i + 128)) || {})) if (v != null) out.set(k, v);
      return out;
    },
    async get(k) { const v = (await S.stGet([k]) || {})[k]; if (v != null) return v; return LEGACY.test(k) ? kvRead(k) : null; },
    put: (o) => S.stPut(o),
  };
}
const ansOf = async (S, id, from, to) => (await S.get(`a:${id}:${from}:${to}`)) || (await S.get(`a:${id}:${from}`));

// each member's open proposals; the first time, built from what earlier runs proposed (their p: records), so the hubs
// of before count from the start (written back only by a run over everyone that is not dry)
async function exposureOf(S, deps, node, hs, now, days, keep) {
  const got = await S.many([`x:${node}`, ...hs.map((h) => `x:${node}:${h}`)]);
  const ex = new Map(hs.map((h) => [h, openOf(got.get(`x:${node}:${h}`), now, days)]));
  if (got.has(`x:${node}`) || !deps.state.stList) return { ex, built: 0 };
  let built = 0;
  for (const p of Object.values(await deps.state.stList("p:") || {})) {
    if (p?.node !== node || !Array.isArray(p.members) || !p.id || now - (p.at || 0) >= days * 864e5) continue;
    built++;
    for (const h of p.members) if (ex.has(h) && !ex.get(h).some((x) => x.id === p.id)) ex.get(h).push({ id: p.id, at: p.at, w: p.members.filter((o) => o !== h) });
  }
  if (keep) await S.put({ [`x:${node}`]: { at: now, built }, ...Object.fromEntries([...ex].filter(([, l]) => l.length).map(([h, l]) => [`x:${node}:${h}`, l])) });
  return { ex, built };
}

// who said no (or later) to whom (11.); the first time, built from the answers earlier cards got (a:<id>:<h>:<o>: a no
// to someone on a card; a later was kept only on the thread), written back only by a run over everyone that is not dry
async function offsOf(S, deps, hs, keep) {
  const got = await S.many(["off:built", ...hs.map((h) => `off:${h}`)]);
  const offs = new Map(hs.map((h) => [h, { ...got.get(`off:${h}`) || {} }]));
  if (got.has("off:built") || !deps.state.stList) return { offs, built: 0 };
  const add = {};
  for (const [k, v] of Object.entries(await deps.state.stList("a:") || {})) {
    const [, id, h, o] = k.split(":");
    if (v !== "no" || !o || !offs.has(h) || offs.get(h)[o]) continue;
    offs.get(h)[o] = { act: "no", at: 0, id };
    add[`off:${h}`] = offs.get(h);
  }
  if (keep) await S.put({ "off:built": { at: Date.now(), n: Object.keys(add).length }, ...add });
  return { offs, built: Object.keys(add).length };
}

// a thin member answered the question held for them (10.): their thread says so, for the report (their changed aims
// are what brings them back)
export async function matchAsked(env, node, h, deps, info = {}) {
  await stateOf(env, deps).put({ [`askans:${node}:${h}`]: { at: Date.now(), ...info } });
}

// a member just added (a build): first in line on the next run
export async function matchDirty(env, node, h, deps) {
  const S = stateOf(env, deps), cur = await S.get(`dirty:${node}`) || [];
  if (!cur.includes(h)) await S.put({ [`dirty:${node}`]: [...cur, h].slice(-200) });
}

// where a member is, on any channel (6b.): the contact that last wrote as them, else the build's owner binding.
// The map from owner bindings is kept 10 minutes, or one minute when someone this run works on is not in it yet (a
// member just built has a binding but has not written since).
const KV_READ_PARALLEL = 16;
export async function contactsOf(env, handles, opts = {}) {
  const out = new Map(), missing = [];
  await pool(handles, KV_READ_PARALLEL, async (h) => {
    const c = await env.RL.get(isChatKey(h) ? `roomc:${h}` : `ownerc:${h}`);
    if (c) out.set(h, c);
    else missing.push(h);
  });
  for (const h of missing.filter(isChatKey)) out.set(h, null);
  missing.splice(0, missing.length, ...missing.filter((h) => !isChatKey(h)));
  if (!missing.length) return out;
  let wm = await env.RL.get("match:webmap", "json").catch(() => null);
  const stale = wm && missing.some((h) => !(h in wm.map)) && Date.now() - wm.at > (missing.some((h) => opts.urgent?.has(h) && !(h in wm.map)) ? 6e4 : 10 * 6e4);
  if (!wm || stale) {
    const map = {};
    let cursor;
    do {
      const l = await env.RL.list({ prefix: "owner:web-", cursor });
      const vals = await pool(l.keys, KV_READ_PARALLEL, (k) => env.RL.get(k.name));
      l.keys.forEach((k, i) => { if (vals[i] && !k.name.startsWith("owner:web-g")) map[vals[i]] = k.name.slice(6); });
      cursor = l.list_complete ? null : l.cursor;
    } while (cursor);
    wm = { at: Date.now(), map };
    await env.RL.put("match:webmap", JSON.stringify(wm));
  }
  for (const h of missing) out.set(h, wm.map[h] || null);
  return out;
}

// the kind of a contact, from its name alone (for the report; the thread decides where a card goes, deps.reach): an IM
// entry is web-<l|f|k|d|w> and 10 to 14 hex digits (Loop, Feishu, WeChat 客服, DingTalk, WeCom; identity-im.js) or a
// phone number or Apple ID (the Loop entries from before the registry); web-e is email, web-m and web-g agent tools;
// the other web- contacts are web chat sessions (web-s, and web-b from the old bridge)
export function contactKind(c) {
  c = String(c || "");
  if (!c) return "none";
  if (/^web-[lfkdw][0-9a-f]{10,14}$/.test(c) || !c.startsWith("web-")) return "im";
  if (/^web-e/.test(c)) return "email";
  if (/^web-[mg]/.test(c)) return "agent";
  return "web";
}
const tally = (xs) => xs.reduce((o, k) => ((o[k] = (o[k] || 0) + 1), o), {});

// bump when WANT_SYS changes: what was read with an older prompt is read again
const WANT_VER = 4;
const WANT_SYS = `People at a tech event said what they want from it. For each person, write "self": one line, in English, the way this person would describe themselves in an event directory right now: who they are and what they do (from the digest and their words), and what they are looking for at this event, said as their own state (looking for a job in what, hiring for what, raising for what, selling what, stuck on which problem), without describing the people or companies they want to meet. Then "want": describe the people they want to meet: one short line per kind of person, at most ${MATCH.WANTS}, in English, each written the way that other person would describe their own work in an event directory (their role, and what they build, research, run, invest in, sell or offer). Read the direction from their words: someone raising money wants investors in their area; an investor wants founders building in their thesis; someone hiring wants people with those skills, and someone looking for a job wants teams hiring for it; someone who needs a service, data, compute or customers wants those who provide or need it; someone with a hard problem wants others working on that problem. Their interests and who they are count as much as their stated intents: an investor's interest in a field means founders in that field, a researcher's topic means others on it. Leave out how or when they want to be contacted. Only someone whose aims and digest give no direction at all gets an empty list.
Output ONLY JSON: {"<handle>": {"self": "...", "want": ["...", "..."]}}`;

const JUDGE_SYS = `You judge whether people at the same event would each get something concrete from meeting. For each person you see what they said they want this time (their aims, in their own words), a digest of their work, and passages from their own material that are closest to the others. Value is concrete and two-sided, for example: the same hard problem both are working on right now; an investor and a founder of exactly what that investor backs; someone hiring and someone looking for that job; someone who needs data, compute or evaluation and someone who provides it; a maintainer and a heavy user of the same tool; a buyer and a vendor of the same thing. Sharing a broad field is not value. What someone said they want and do not want is binding (only teams with revenue, only three teams, no sales pitches, no recruiters): a pair that breaks it has no value for that person. Never invent facts that are not in what you are given.
Output ONLY JSON:
{"pairs":[{"a":"handle","b":"handle","value":0.0-1.0,"kind":"shared_problem|invest|hire|data|compute|customer|tool|collab|other","for_a":"what a gets from b: one concrete sentence in English","for_b":"what b gets from a"}],
 "circle":{"value":0.0-1.0,"topic":"what all of them would talk about together, one sentence"}__GROUP__}
- Every pair among the people appears once, unless you are told which pairs to judge.
- value 0.7 or more only when you can name what each side gets; 0.4 to 0.6 plausible but thin; under 0.4 nothing specific.
- for_a and for_b say only what that person gains, positively and specifically. Never a doubt, a caveat, or what the other person is not or lacks: if a pair only holds with a caveat, give it a lower value instead.
- circle.value is high only when all of them share one concrete thing to work through together, not just pairwise links.`;
// Cards written as a harness (11-03, the user: "卡片还会搞错信息来源，说明这个 schema 太不明确了。也用 harness 工具的方式
// 解决"): one call per card, for one reader, with the reader, each other person and the judge's reasons apart; the writer
// loads passages from one person's own material when it needs a fact (labelled with whose they are), and returns each
// sentence with whom it is about and whose material it comes from. The code checks the sources (a sentence about @x may
// use only @x's material, one about "you" only the reader's) and Jev checks each sentence about someone against that
// person's own entry; a card that fails is written once more with the problem named, then dropped. The aie-shanghai-2026-hx
// event first (the harness rerun), or MATCH_CARDS=v2.
const CARD_SYS = `You write one short suggestion card from a networking service at an event, for one reader. You get:
- reader: the person the card is for ("you"). Their facts are only for understanding them: never say them of anyone else.
- others: each other person on the card, with only their own entry, under their handle.
- why: the matching judge's reasons why meeting fits the reader. They may mention both sides: take each fact only for the person whose entry shows it.
When you need a specific fact about someone that their entry does not give, load passages from their own material first:
{"load":[{"handle":"@handle or you","about":"what you need"}]} (at most 3). You get them back, labelled with whose they are.
Then write the card:
{"sentences":[{"about":"@handle | you | together","text":"…","from":["@handle | you | why"]}]}
- about: whom the sentence describes ("together": what they would talk about together). from: whose material each fact in it comes from.
- A sentence about @x uses only facts from @x's entry or passages (why may say what fits); a sentence about you only the reader's own.
- One to three sentences: who the others are and why meeting them fits the reader. Plain words, no greeting, no sign-off, no exclamation marks, no praise or marketing words. Only what fits, positively and specifically; never what someone is not, lacks or might not be, and never a doubt.
- Speak to the reader as you (你), never by their own name; name the others by name. In Chinese do not use 他 or 她 for the others (the name or TA) and use Chinese punctuation; in English the name or they, never TA (TA is Chinese).
- Never say how or whether anyone wants to be contacted or introduced (email only, no pushes, will ask themselves): the network handles that, it is not for the card.
- Never say how many people are on the card or at the table: people join later.
- Write wholly in write_in; keep only technical terms in English (agent, ASR, KV cache, benchmark).
Output only JSON.`;
const GROUP_PART = `,
 "group":{"members":["the handles who belong at that table, 3 to __SIZE__, always including the one who wants it"],"value":0.0-1.0,"topic":"what the table is about","for":{"handle":"what this person gets from the table"}}`;

const GEN_SYS = `You write short suggestions from a networking service at an event. Each card has one reader (its "for" handle): tell that reader who the others on the card are and why meeting them fits the reader. Who the others are comes only from each one's own entry (others: affiliation, who); why it fits the reader comes from the reasons given for that reader (why_it_fits_the_reader), which describe the others from the reader's side. The reader's own role, company, work, papers, aims and wishes are the reader's alone: never say them of anyone else, and never speak to the reader as if they were one of the others (their team, their company, their hiring). Plain words: one or two sentences, no greeting, no sign-off, no exclamation marks, no praise or marketing words. Say only what fits, positively and specifically; never what someone is not, lacks or might not be, and never a doubt about the fit. You never speak as any of the people and never put words in anyone's mouth; you say what their work and their stated aims show. Each text speaks to its recipient as you (你), never by their own name, and names the others by name. In Chinese do not use 他 or 她 for the others (use the name or TA), and use Chinese punctuation (，。：；（）). In English use the name or they, never TA (TA is Chinese). Never say how or whether anyone wants to be contacted or introduced (email only, no pushes, will ask themselves): the network handles that, it is not for the card. Never say how many people are on the card or at the table: people join later. Write each text wholly in the language given as that recipient's write_in, which is binding even when the others in the proposal use another language; keep only technical terms in English (agent, ASR, KV cache, benchmark).
Output ONLY JSON: {"<proposal id>": {"<reader handle>": "text"}}`;

// the question to a thin member (10.): the network asking, one question, from their own words
const ASK_SYS = `A networking service at a tech event could not introduce some people to anyone yet: they said very little about what they want. For each person, write ONE short question from the service that asks for the one concrete thing that would let it introduce them: what they want to get out of this event and whom concretely (the role, the kind of work, the stage or the field of the people they want to meet). Build on their own words: someone who said they are hiring is asked for which role and what work; someone looking for an internship, for which direction and what kind of team; an investor, for the stage and the field; someone who named only a field, for what they want from the people in it. One sentence ending in a single question mark; no greeting, no thanks, no praise, no explanation of the service, no list of options. You speak as the service, never as a person; address them as 你 in Chinese (never 您), you in English. Write wholly in the person's write_in language; in Chinese at most 40 characters with Chinese punctuation, in English at most 25 words.
Output ONLY JSON: {"<handle>": "question"}`;
const askOk = (q, zh) => !!q && /[?？]$/.test(q) && (q.match(/[?？]/g) || []).length === 1 && (zh ? q.length <= 60 : q.split(/\s+/).length <= 35) && !wrongLang(q, zh) && !/您|\n/.test(q);
// when the model gives nothing usable: the same question by rule, from their first aim
export function askFallback(prefs, zh) {
  const a = aimsOf(prefs)[0]?.t;
  if (zh) return a ? `你说「${a}」：这次最想达成什么，具体想认识什么样的人？` : "这次来会上，你最想达成什么，具体想认识什么样的人？";
  return a ? `You said "${a}": what do you most want from this event, and whom exactly would you like to meet?` : "What do you most want from this event, and whom exactly would you like to meet?";
}

// One run over an event's members. opts: {dry, only:[handles], force, floor, now}. Returns what it judged and proposed.
export async function runMatch(env, node, deps, opts = {}) {
  const t0 = Date.now(), now = opts.now || Date.now(), C0 = { ...MATCH, ...deps.limits || {} }, batch = +(opts.batch || env.MATCH_BATCH || C0.MAX_CHANGED);
  const C = { ...C0, MAX_CHANGED: batch, MAX_CALLS: Math.max(C0.MAX_CALLS, batch * 3) }, par = +(env.MATCH_PARALLEL || C.PARALLEL), floor = +(opts.floor || env.MATCH_FLOOR || C.FLOOR);
  const timing = {}, lap = (k, t) => { timing[k] = (timing[k] || 0) + Date.now() - t; };
  const rep = { node, at: new Date(now).toISOString(), dry: !!opts.dry, floor, batch, timing, changed: [], rediscover: {}, wants: {}, deferred: [], candidates: {}, judged: [], proposals: [], waits: [], langs: {}, calls: { want: 0, embed: 0, judge: 0, write: 0, evidence: 0, gated: 0, ask: 0 }, notes: [] };
  const S = stateOf(env, deps);
  const only = opts.only?.length ? new Set(opts.only.map((x) => String(x).toLowerCase())) : null;
  // for: work on these members only, against everyone (a look at one member's candidates; only= narrows everyone)
  const focus = opts.for?.length ? new Set(opts.for.map((x) => String(x).toLowerCase())) : null;
  const roster = await deps.members(node);
  if (!roster) { rep.notes.push("no member list for this node"); return rep; }
  const full = await dirFullRead(env);
  // nobody by default (11-06, the user: yipeng and tester are real people, "这两个肯定都放，不用排除"); MATCH_EXCLUDE names any
  // and the quiet test personas (QUIET_SENDERS, test environment, 11-23): never on a real person's card, nor given one
  const exclude = new Set([...String(env.MATCH_EXCLUDE || "").split(","), ...String(env.QUIET_SENDERS || "").split(",")].map((x) => x.trim().toLowerCase()).filter(Boolean));
  // the old simulation bots are the crowd in the test environment (SIMS_VISIBLE=on, 11-03), never suggested in production
  const simOut = (e) => env.SIMS_VISIBLE === "on" ? /^archive-/.test(e.handle) : isSim(e.handle, e.name);
  // presets (a speaker's bot the organizers made, not taken up) are not suggested by the network on its own (11-06, the
  // user: "优先推荐…今天火的，真的有报的。那些预置的主要是响应用户的查询，以及可以把留言留着回头推过去"): found when asked, their
  // requests held until they take it up (connKnockSend)
  const presetOut = deps.presets ? await deps.presets().catch(() => ({})) || {} : {};
  // a simulation's run (sim-director.js): the prebuilt accounts around one person count as here, whenever they joined
  const simRun = opts.sim === true && simEnabled(env) && !!opts.for?.length;
  const here = !simRun && todayPool(env) && deps.lastSaid ? await hereOf(deps, [...roster.keys()], (h) => roster.get(h)?.since, now) : null;
  if (here) rep.notes.push(`today's pool: ${here.size} of ${roster.size} members here today`);
  const ent = new Map(full.filter((e) => roster.has(e.handle) && !simOut(e) && !exclude.has(e.handle) && !isQuiet(env, e.handle) && !presetOut[e.handle] && (!here || here.has(e.handle)) && (!only || only.has(e.handle))).map((e) => [e.handle, e]));
  const hs = [...ent.keys()];
  const prefs = new Map(await pool(hs, KV_READ_PARALLEL, async (h) => [h, await env.RL.get(`prefs:${h}`, "json") || {}]));
  const fp = new Map(hs.map((h) => [h, fingerprint(prefs.get(h), ent.get(h))]));
  const fpd = await S.many(hs.map((h) => `fp:${node}:${h}`)), fpLegacy = await env.RL.get(`match:fps:${node}`, "json").catch(() => null) || {};
  const oldFp = (h) => fpd.get(`fp:${node}:${h}`) ?? fpLegacy[h];
  const dirty = new Set(await S.get(`dirty:${node}`) || []);
  // members a newcomer may suit (marked by that newcomer's run): they look again with the newcomer among their candidates
  const redo = new Set(await S.get(`redo:${node}`) || []);
  const has = (h) => aimsOf(prefs.get(h)).length || ent.get(h).blurb;
  // a forced run sweeps everyone a batch at a time: those done in this sweep wait until all have had their turn
  let sweep = opts.force ? await S.get(`sweep:${node}`) || [] : [];
  const fresh = (h) => dirty.has(h) || oldFp(h) !== fp.get(h);
  // fair exposure: what each is in already; someone at the cap waits (not worked on, not a candidate) until a proposal
  // of theirs is declined or ages out
  const expose = +(env.MATCH_EXPOSE || C.EXPOSE), fair = +(env.MATCH_FAIR ?? C.FAIR);
  const { ex, built } = await exposureOf(S, deps, node, hs, now, C.OPEN_DAYS, !opts.dry && !only);
  if (built) rep.notes.push(`exposure built from ${built} earlier proposals`);
  // 11.: a no or a later keeps two people apart, either way round
  const { offs, built: offBuilt } = await offsOf(S, deps, hs, !opts.dry && !only), offOne = offBy(offs, now, C), orgOk = await orgPairGate(env, dirAff(full)), off = (a, b) => offOne(a, b) || offOne(b, a) || !orgOk(a, b);
  if (offBuilt) rep.notes.push(`declines built from earlier answers for ${offBuilt} members`);
  rep.apart = { cut: 0, newcomers: [], dropped: [], trimmed: [], waits: [] };
  { const base = hs.filter(has); rep.spreadBefore = { stats: { ...spread(base.map((h) => partnersOf(ex.get(h)))), maxProposals: Math.max(0, ...base.map((h) => ex.get(h)?.length || 0)) }, zeroes: base.filter((h) => !partnersOf(ex.get(h))) }; }
  const nOpen = (h) => ex.get(h)?.length || 0, nWith = (h) => partnersOf(ex.get(h));
  const atCap = (h) => nOpen(h) >= expose;
  const rd = await S.get(`rd:${node}`) || {}, qat = await S.get(`qat:${node}`) || {};
  // thin members found nobody at this very fingerprint wait for their answer (10.), unless rebuilt (dirty)
  const thinRec = await S.get(`thin:${node}`) || {};
  const held = (h) => !!thinRec[h] && thinRec[h].fp === fp.get(h) && !dirty.has(h);
  rep.thin = { skipped: [], nobody: {}, asked: [], reentered: [], answered: [], questions: {} };
  let changed = hs.filter((h) => has(h) && (focus ? focus.has(h) : opts.force ? !sweep.includes(h) : fresh(h) || redo.has(h)));
  if (opts.force && !focus && !changed.length) { sweep = []; changed = hs.filter(has); rep.notes.push("sweep started again"); }
  rep.thin.skipped = focus ? [] : changed.filter(held);
  if (!focus) changed = changed.filter((h) => !held(h));
  rep.capped = changed.filter(atCap);
  const waiting = changed;
  changed = changed.filter((h) => !atCap(h));
  changed.sort(queueCmp({ partners: nWith, since: (h) => qat[h] ?? now, dirty: (h) => dirty.has(h), fresh, intent: (h) => aimsOf(prefs.get(h)).some((x) => x.k === "intent") }));
  rep.deferred = changed.slice(C.MAX_CHANGED);
  changed = changed.slice(0, C.MAX_CHANGED);
  rep.changed = changed;
  // thin members whose context changed since they were found nobody (an answer to the question, most often)
  rep.thin.reentered = changed.filter((h) => thinRec[h] && thinRec[h].fp !== fp.get(h));
  if (rep.thin.reentered.length) { const aa = await S.many(rep.thin.reentered.map((h) => `askans:${node}:${h}`)); rep.thin.answered = rep.thin.reentered.filter((h) => aa.has(`askans:${node}:${h}`)); }
  lap("load", t0);
  const web = await contactsOf(env, hs, { urgent: new Set(changed) });
  rep.channels = { members: tally(hs.map((h) => contactKind(web.get(h)))), worked: tally(changed.map((h) => contactKind(web.get(h)))) };
  const reach = (h) => !!web.get(h);
  // who could be told of a proposal at all: active, with a contact (6., 6b.)
  const canGet = (h) => prefs.get(h)?.reach !== "quiet" && !!web.get(h);
  // a dry look at a few members (for=) shows what would be written for them even where it was proposed or shown before
  const preview = !!(opts.dry && focus);

  // what each wants, as the people they want would describe themselves (kept until their fingerprint changes)
  let t1 = Date.now();
  const wd = await S.many(hs.map((h) => `w:${h}`)), wants = new Map(), wantText = new Map(), selfV = new Map(), selfText = new Map(), needW = [];
  for (const h of hs) {
    const x = wd.get(`w:${h}`);
    // kept until their fingerprint changes; an entry the model's answer did not name (got), with neither wants nor a
    // self line, was not really read (11-02: one call of twelve came back with nothing for its ten)
    if (x?.fp === fp.get(h) && x.ver === WANT_VER && (x.got || x.self || x.wants?.length)) { wants.set(h, (x.v || []).map(u8)); wantText.set(h, x.wants || []); if (x.s) { selfV.set(h, u8(x.s)); selfText.set(h, x.self || ""); } }
    else if (aimsOf(prefs.get(h)).length) needW.push(h);
  }
  rep.wantsRead = needW.length;
  const parts = [];
  for (let i = 0; i < needW.length; i += 10) parts.push(needW.slice(i, i + 10));
  // a few at a time (a new prompt re-reads everyone at once: 17 calls for 167 members, 11-02)
  await pool(parts, par, async (part) => {
    try {
      const { v, raw } = await askMatch(deps, deps.fast, [{ role: "system", content: WANT_SYS }, { role: "user", content: part.map((h) => `@${h} | ${ent.get(h).name}\n  aims: ${aimsLine(prefs.get(h))}\n  digest: ${ent.get(h).blurb || ent.get(h).focus || ""}`).join("\n\n") }], 2400, "want", (v) => part.some((h) => v[h] || v[`@${h}`]) ? "" : `it names none of ${part.map((h) => "@" + h).join(", ")}; key each person by their handle`);
      rep.calls.want++;
      // {"self", "want"}; a bare list (the earlier prompt's answer) is the wants alone
      // an answer that names none of them (cut off, not JSON) is not kept: they are read again next run
      if (!part.some((h) => v[h] || v[`@${h}`])) { rep.notes.push(`wants: nothing for ${part.length} (${String(raw).slice(0, 120)})`); return; }
      const got = part.map((h) => { const x = v[h] || v[`@${h}`]; return Array.isArray(x) ? { want: x } : x && typeof x === "object" ? x : {}; });
      const lines = got.map((x) => (Array.isArray(x.want || x.wants) ? x.want || x.wants : []).map(String).filter(Boolean).slice(0, C.WANTS));
      const selves = got.map((x) => String(x.self || "").trim());
      const flat = [...lines.flat(), ...selves.filter(Boolean)], vs = flat.length ? await deps.embed(flat, "documents") : [];
      if (flat.length) rep.calls.embed++;
      let k = 0;
      const put = {};
      part.forEach((h, j) => {
        const vv = lines[j].map(() => vs[k++]).filter((x) => x?.length);
        wants.set(h, vv); wantText.set(h, lines[j]);
        put[`w:${h}`] = { fp: fp.get(h), ver: WANT_VER, wants: lines[j], v: vv.map((x) => q8(Array.from(x))), ...v[h] || v[`@${h}`] ? { got: 1 } : {} };
      });
      part.forEach((h, j) => {
        if (!selves[j]) return;
        const sv = vs[k++];
        if (!sv?.length) return;
        selfV.set(h, sv); selfText.set(h, selves[j]);
        Object.assign(put[`w:${h}`], { self: selves[j], s: q8(Array.from(sv)) });
      });
      await S.put(put);
    } catch (e) { rep.notes.push(`wants: ${String(e?.message || e).slice(0, 160)}`); }
  });
  lap("wants", t1);
  t1 = Date.now();
  const dv = (h) => ent.get(h)?.vec || null;
  // how close b is to what a wants: b's digest, or b's self line (what b said they are and are looking for now; a thin
  // digest says nothing of it: 11-02, the job seeker p-1bf32b's digest scored 0.464 against the hiring lead's wants,
  // the line "ML engineer looking for a job in LLM inference optimization … in Shanghai" 0.76)
  const fitD = (a, b) => { let m = 0; for (const w of wants.get(a) || []) m = Math.max(m, cosine(w, dv(b))); return m; };
  const fitS = (a, b) => { const s = selfV.get(b); let m = 0; if (s) for (const w of wants.get(a) || []) m = Math.max(m, cosine(w, s)); return m; };
  const fitTo = (a, b) => selfV.has(b) ? Math.max(fitD(a, b), fitS(a, b) - C.SELF_OFF) : fitD(a, b);
  const work = (a, b) => cosine(dv(a), dv(b));
  const memo = new Map();
  const pairScore = (a, b) => { const k = a < b ? `${a}|${b}` : `${b}|${a}`; if (!memo.has(k)) memo.set(k, Math.max(fitTo(a, b), fitTo(b, a), work(a, b))); return memo.get(k); };

  // candidates in both directions, then the jobs; nothing under the floor reaches a model
  const jobs = [], seenSets = new Set(), reserved = new Map();
  const addJob = async (j) => {
    const key = `${j.kind}:${[...j.members].sort().join("|")}`;
    if (seenSets.has(key)) return;
    seenSets.add(key);
    const sig = j.members.map((h) => fp.get(h)).join(",");
    if (!opts.force && !focus && await S.get(`j:${key}`) === sig) return;
    jobs.push({ ...j, key, sig });
    for (const h of j.members.slice(1)) reserved.set(h, (reserved.get(h) || 0) + 1);
  };
  // the members already worked on, for whom a newcomer may count (rediscovery)
  const settled = hs.filter((c) => !waiting.includes(c) && !redo.has(c) && has(c) && reach(c) && oldFp(c) && !held(c));
  rep.fair = { expose, skipped: 0, dropped: [], trimmed: [], over: [] };
  rep.quiet = { members: [], cut: 0, unread: [] };
  const pk2 = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`), overOk = new Set(), dist = { self: [], digest: [], one: [], newly: [], rawS: [], rawD: [] };
  for (const m of changed) {
    // someone new (or with new context) counts for each member already worked on who wants someone like them; those
    // looking again because of it count for nobody (no cascade)
    if (fresh(m) && !opts.force) rediscover(rd, m, settled.filter((c) => !web.get(m) || web.get(c) !== web.get(m)), fitTo, floor);
    if (!reach(m)) { rep.notes.push(`${m}: no contact, judged only as someone else's candidate`); continue; }
    // a hub at the cap is no candidate, nor one whose judgements this run already reach twice the cap; the others are
    // ranked a little lower for each partner they have (and each judgement they are already in this run)
    // a candidate needs no chat contact (11-03, the user: "没有 context 无所谓啊，他们本来就能通过这个网络直接沟通的"):
    // once both say yes the relay passes messages between them as written, and one without a contact gets them in
    // their inbox (connSend holds them); only the reader of a card needs a contact. One person's own contact is still
    // never their candidate
    const reachable = hs.filter((c) => c !== m && (!web.get(c) || web.get(c) !== web.get(m)) && has(c));
    // one at the cap who fits both ways strongly is still a candidate, once over the cap (EXPOSE + 1)
    const strong = (c) => nOpen(c) < expose + 1 && Math.min(fitTo(m, c), fitTo(c, m)) >= C.CAP_TWO;
    const open = reachable.filter((c) => (!atCap(c) || strong(c)) && nOpen(c) + (reserved.get(c) || 0) < 2 * expose);
    for (const c of open) if (atCap(c)) { overOk.add(pk2(m, c)); rep.fair.over.push({ member: m, at: c, two: +Math.min(fitTo(m, c), fitTo(c, m)).toFixed(3) }); }
    rep.fair.skipped += reachable.length - open.length;
    // a quiet member only meets those who could be told: two quiet people judged together are told to nobody
    const told0 = canGet(m) ? open : open.filter(canGet);
    if (told0.length < open.length) { rep.quiet.members.push(m); rep.quiet.cut += open.length - told0.length; }
    // nobody they said no to, or who said no to them (11.)
    const told = told0.filter((c) => !off(m, c));
    rep.apart.cut += told0.length - told.length;
    const rows = told.map((c) => ({ handle: c, want: fitTo(m, c), need: fitTo(c, m), work: work(m, c), pen: fair * (nWith(c) + (reserved.get(c) || 0)) }));
    // what the self lines change (a dry run): the pairs two-way only with them, and how the directions are spread
    if (opts.dry) for (const r of open) { const d = Math.min(fitD(m, r), fitD(r, m)), t = Math.min(fitTo(m, r), fitTo(r, m)); dist.self.push(t); dist.digest.push(d); dist.one.push(Math.max(fitTo(m, r), fitTo(r, m))); if (t >= C.TWO_MIN && d < C.TWO_MIN) dist.newly.push([m, r, +d.toFixed(3), +t.toFixed(3)]); for (const [a, b] of [[m, r], [r, m]]) if (selfV.has(b) && wants.get(a)?.length) { dist.rawS.push(fitS(a, b)); dist.rawD.push(fitD(a, b)); } }
    const { pick, cands } = rankCandidates(rows, C, floor);
    const row = (r) => ({ handle: r.handle, score: +r.score.toFixed(3), want: +r.want.toFixed(3), need: +r.need.toFixed(3), work: +r.work.toFixed(3), ...r.two ? { two: +r.two.toFixed(3) } : {}, ...nWith(r.handle) ? { partners: nWith(r.handle) } : {}, ...r.score < floor ? { below: true } : {} });
    rep.wants[m] = wantText.get(m) || [];
    rep.candidates[m] = pick.sort((a, b) => b.score - a.score).map(row);
    if (focus) { (rep.rows ||= {})[m] = [...new Set([...[...rows].sort((a, b) => b.score - a.score).slice(0, 20), ...[...rows].sort((a, b) => Math.min(b.want, b.need) - Math.min(a.want, a.need)).slice(0, 10)])].map((r) => ({ ...row(r), wantD: +fitD(m, r.handle).toFixed(3), needD: +fitD(r.handle, m).toFixed(3), pen: +r.pen.toFixed(2) })); (rep.selves ||= {})[m] = selfText.get(m) || ""; }
    if (!cands.length) { rep.calls.gated++; continue; }
    const used = new Set();
    if (wantsGroup(prefs.get(m)) && cands.length >= 2) {
      const size = groupSize(prefs.get(m), C.GROUP_MAX), gm = cands.slice(0, size - 1).map((c) => c.handle);
      gm.forEach((h) => used.add(h));
      await addJob({ kind: "group", members: [m, ...gm], host: m, size });
    }
    for (const [x, y] of pickCircles(cands.filter((c) => !used.has(c.handle)), (a, b) => off(a, b) ? -1 : pairScore(a, b), C.CIRCLES, floor)) { used.add(x); used.add(y); await addJob({ kind: "circle", members: [m, x, y] }); }
    const rest = cands.filter((c) => !used.has(c.handle)).slice(0, C.STAR).map((c) => c.handle);
    if (rest.length) await addJob({ kind: "star", members: [m, ...rest], host: m });
  }
  // members whose count of close newcomers reached the threshold look again, those with nobody yet first, then the
  // fullest, a bounded number a run; one at the cap keeps the count until there is room (11-02 staging: the first dry
  // run sent back qin-lang, kangle and bai-yan, already in 8 proposals each)
  if (!opts.force) {
    const back = Object.keys(rd).filter((c) => rd[c].length >= +(env.MATCH_REDISCOVER || C.REDISCOVER) && !redo.has(c) && !waiting.includes(c) && ent.has(c) && !atCap(c) && !held(c)).sort((a, b) => (nWith(a) > 0) - (nWith(b) > 0) || rd[b].length - rd[a].length).slice(0, +(env.MATCH_REDO_RUN || C.REDO_RUN));
    for (const c of back) { rep.rediscover[c] = rd[c]; redo.add(c); }
  }
  if (opts.dry && dist.self.length) {
    const q = (a) => { const v = [...a].sort((x, y) => x - y), at = (f) => +(v[Math.min(v.length - 1, Math.floor(f * v.length))] || 0).toFixed(3); return { n: v.length, p50: at(0.5), p90: at(0.9), p99: at(0.99), max: at(1), ge45: v.filter((x) => x >= 0.45).length, ge55: v.filter((x) => x >= 0.55).length, ge60: v.filter((x) => x >= 0.6).length }; };
    rep.dist = { twoWaySelf: q(dist.self), twoWayDigest: q(dist.digest), oneWay: q(dist.one), selfOnly: q(dist.rawS), digestOnly: q(dist.rawD), selfMinusDigest: q(dist.rawS.map((x, i) => x - dist.rawD[i] + 0.5)), newly: dist.newly.length, newlyTop: dist.newly.sort((a, b) => b[3] - a[3]).slice(0, 20) };
  }
  const judged = jobs.slice(0, C.MAX_CALLS);
  if (jobs.length > judged.length) rep.notes.push(`${jobs.length - judged.length} judgements left for the next run`);

  // each person as the judge sees them: aims, digest, and their own passages closest to what the others want and are
  const person = async (h, others) => {
    const e = ent.get(h), p = prefs.get(h);
    const q = others.flatMap((o) => [...(wants.get(o) || []), dv(o)]).filter((x) => x?.length).map((x) => Array.from(x));
    let ev = [];
    try { ev = q.length ? await deps.evidence(h, q, 3, others[0]) : []; rep.calls.evidence++; } catch { ev = []; }
    return `@${h} | ${e.name}${e.affiliation ? ` | ${e.affiliation}` : ""}\n  aims (their own words, this event): ${aimsLine(p, false) || "(none said)"}\n  digest: ${e.blurb || e.focus || "(none)"}\n  from their own material: ${ev.map((x) => `[${x.project || ""}] ${String(x.text || "").slice(0, 400)}`).join(" // ") || "(nothing close)"}`;
  };
  lap("candidates", t1);
  t1 = Date.now();
  const results = await pool(judged, par, async (j) => {
    const t = Date.now();
    try {
      const blocks = await Promise.all(j.members.map((h) => person(h, j.members.filter((x) => x !== h))));
      const sys = JUDGE_SYS.replace("__GROUP__", j.kind === "group" ? GROUP_PART.replace("__SIZE__", String(j.size || C.GROUP_MAX)) : "");
      const lead = j.kind === "group" ? `@${j.host} wants a small group (see their aims). Say who belongs at that table.\n\n` : j.kind === "star" ? `Judge only the pairs that include @${j.host}; leave "circle" out.\n\n` : "";
      const { v, raw } = await askMatch(deps, deps.llm, [{ role: "system", content: sys }, { role: "user", content: `${lead}People:\n${blocks.join("\n\n")}` }], 2500, "judge", (v) => Array.isArray(v.pairs) ? "" : "pairs is missing (a list, empty when none fit)");
      rep.calls.judge++;
      let pairs = (Array.isArray(v.pairs) ? v.pairs : []).map((p) => ({ a: String(p.a || "").replace(/^@/, "").toLowerCase(), b: String(p.b || "").replace(/^@/, "").toLowerCase(), value: +p.value || 0, kind: String(p.kind || "other"), for_a: String(p.for_a || ""), for_b: String(p.for_b || "") })).filter((p) => j.members.includes(p.a) && j.members.includes(p.b) && p.a !== p.b);
      if (j.kind === "star") pairs = pairs.filter((p) => p.a === j.host || p.b === j.host);
      return { ...j, ms: Date.now() - t, pairs, circle: j.kind === "star" ? null : v.circle || null, group: v.group || null };
    } catch (e) { return { ...j, ms: Date.now() - t, error: String(e?.message || e).slice(0, 200), pairs: [] }; }
  });
  lap("judge", t1);

  // value found: tables that hold together, else the pairs that do
  let props = [];
  // pw: what each one on it gets from each other one, the judge's own sentence per pair ("a>b"), for the person cards
  const addProp = (kind, members, why, topic, value, host = null, pw = null) => props.push({ id: hex(5), node, kind, members, why, topic: topic || "", value: +(+value).toFixed(2), at: now, ...host ? { host } : {}, ...pw ? { pw } : {} });
  for (const r of results) {
    rep.judged.push({ kind: r.kind, members: r.members, ms: r.ms, ...r.error ? { error: r.error } : {}, pairs: r.pairs.map((p) => ({ a: p.a, b: p.b, value: p.value, kind: p.kind })), ...r.circle ? { circle: { value: +r.circle.value || 0, topic: String(r.circle.topic || "") } } : {}, ...r.group ? { group: { members: r.group.members, value: +r.group.value || 0, topic: String(r.group.topic || "") } } : {} });
    if (r.error) continue;
    const pv = (a, b) => r.pairs.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));
    const forOf = (h, others) => others.map((o) => { const p = pv(h, o); return p ? (p.a === h ? p.for_a : p.for_b) : ""; }).filter(Boolean).join(" ");
    const pwOf = (ms) => Object.fromEntries(ms.flatMap((h) => ms.filter((o) => o !== h).map((o) => { const p = pv(h, o); return [`${h}>${o}`, p ? String((p.a === h ? p.for_a : p.for_b) || "") : ""]; })).filter(([, v]) => v));
    if (r.kind === "group" && r.group) {
      const gm = [...new Set((Array.isArray(r.group.members) ? r.group.members : []).map((x) => String(x).replace(/^@/, "").toLowerCase()))].filter((h) => r.members.includes(h));
      if (gm.length >= 3 && gm.includes(r.host) && +r.group.value >= C.CIRCLE_MIN) {
        const gf = r.group.for || {};
        addProp("group", gm, Object.fromEntries(gm.map((h) => [h, String(gf[h] || gf[`@${h}`] || forOf(h, gm.filter((x) => x !== h)))])), String(r.group.topic || ""), r.group.value, r.host, pwOf(gm));
        continue;
      }
    }
    if (r.kind === "circle" && r.circle && +r.circle.value >= C.CIRCLE_MIN) {
      const [a, b, c] = r.members;
      if ([[a, b], [a, c], [b, c]].every(([x, y]) => (pv(x, y)?.value || 0) >= 0.5)) {
        addProp("circle", r.members, Object.fromEntries(r.members.map((h) => [h, forOf(h, r.members.filter((x) => x !== h))])), String(r.circle.topic || ""), r.circle.value, null, pwOf(r.members));
        continue;
      }
    }
    for (const p of r.pairs) if (p.value >= C.PAIR_MIN) addProp("pair", [p.a, p.b], { [p.a]: p.for_a, [p.b]: p.for_b }, "", p.value, null, pwOf([p.a, p.b]));
  }
  // thin members this run found nobody for (10.): worked on (candidates looked at), judged without an error, no value
  const found = new Set(props.flatMap((p) => p.members)), failed = new Set(results.filter((r) => r.error).map((r) => r.members[0])), cut = new Set(jobs.slice(C.MAX_CALLS).map((j) => j.members[0]));
  const thinNobody = changed.filter((m) => rep.candidates[m] && !found.has(m) && !failed.has(m) && !cut.has(m) && thinOf(prefs.get(m), ent.get(m), C));
  // one pair once; tables that share two people become one, up to the size someone asked for
  const capOf = (p) => Math.max(3, ...p.members.filter((h) => wantsGroup(prefs.get(h))).map((h) => groupSize(prefs.get(h), C.GROUP_MAX)), p.kind === "group" ? C.GROUP_MAX : 3);
  props = props.filter((p, i) => props.findIndex((q) => [...q.members].sort().join("|") === [...p.members].sort().join("|")) === i);
  props = mergeTables(props, (p) => p.members.length > 3 || p.kind === "group" ? Math.max(capOf(p), C.GROUP_MAX) : Math.max(capOf(p), 4));
  // an open table from an earlier run that shares two people takes the newcomers instead of a second table
  const openIds = await S.get(`open:${node}`) || [], opens = [];
  for (const g of await Promise.all(openIds.map((id) => S.get(`p:${id}`)))) if (g && now - (g.at || 0) < C.OPEN_DAYS * 864e5) opens.push(g);
  // a table with a preset at it is not grown (11-06, as the room)
  const extended = extendOpen(props, opens.filter((g) => !g.members.some((h) => presetOut[h])), capOf, C.GROUP_MAX);
  // a pair now sitting at an extended table goes with it
  props = props.filter((p) => p.kind !== "pair" || !extended.some((g) => p.members.every((h) => g.members.includes(h))));
  // already proposed with exactly these people: not again
  const pkd = await S.many(props.map((p) => `pk:${[...p.members].sort().join("|")}`));
  const pkLegacy = await Promise.all(props.map((p) => pkd.has(`pk:${[...p.members].sort().join("|")}`) ? true : env.RL.get(`match:pk:${[...p.members].sort().join("|")}`).catch(() => null)));
  props = props.filter((p, i) => !pkLegacy[i] || (preview && (p.again = true)));
  // nobody in it could be told (all quiet, or no contact): not kept, not written (6.)
  for (const p of [...props]) if (!p.members.some(canGet)) { props.splice(props.indexOf(p), 1); rep.quiet.unread.push(p.members); }
  for (const g of [...extended]) if (!g.newcomers.some(canGet)) { extended.splice(extended.indexOf(g), 1); rep.quiet.unread.push(g.newcomers); }
  // where each pair already stands (network/mutual-state.js; the pair's shared connection log, never anyone's own log
  // here; 11-30, the user's rule through testing): a pair connected, waiting on a request either way, or with a no from
  // either side is never suggested again; a no keeps them off the same table too. The report: mutual
  const mutOf = deps.mutualOf || ((h, o) => mutualOf(env, h, o)), mut = new Map();
  const mutH = [...new Set([...props, ...extended].flatMap((p) => p.members))];
  for (let i = 0; i < mutH.length; i += 20) for (const [h, m] of await Promise.all(mutH.slice(i, i + 20).map(async (h) => [h, await mutOf(h).catch(() => new Map())]))) mut.set(h, m);
  const mutPair = (a, b) => pairState(mut.get(a), mut.get(b), a, b);
  rep.mutual = { dropped: [] };

  // who gets each one: active people with a contact, within their cap, who have not been shown these people before
  const day = today(now), counts = new Map(), seenOf = new Map();
  const dayCount = async (h) => { if (!counts.has(h)) { const [d, t, s] = (await Promise.all([S.get(`day:${h}:${day}`), S.get(`total:${h}`), S.get(shownKey(h, now))])).map((x) => +(x || 0)); counts.set(h, { d, t, s, d0: d, t0: t, s0: s }); } return counts.get(h); };
  const seen = async (h) => { if (!seenOf.has(h)) seenOf.set(h, [...await S.get(`seen:${h}`) || []]); return seenOf.get(h); };
  const capFor = (h) => { const l = limitsOf(prefs.get(h)); return { day: l.day || +(env.MATCH_DAY_CAP || 0), total: l.total, show: env.MATCH_SHOW ? +env.MATCH_SHOW : null }; };
  // held: a card kept while they had no chat goes out once they have one, the day's cap aside (it still counts)
  const plan = async (p, h, held = false) => {
    const others = p.members.filter((x) => x !== h);
    if (prefs.get(h)?.reach === "quiet") return "quiet";
    // no chat yet (11-05, the user, whose own bot had none: "对，得存着呀，得存着"): the card is written and held, and goes
    // out from the wait list once they have one (a bot bound later, a link code sent from a chat)
    if (!web.get(h)) return "hold";
    const sn = await seen(h);
    if (!preview && others.every((o) => sn.includes(o))) return "seen";
    const n = await dayCount(h), cap = capFor(h);
    if (cap.total && n.t >= cap.total) return "cap-total";
    if (cap.day && n.d >= cap.day && !held) return "wait";
    // no SHOW cap (11-06, the user: "我觉得没有什么当日上限…没有任何上限"; "你赶紧把这个取消掉，不设任何上限，全部打开 然后该补发的
    // 给他们补发，只是不要超过微信客服的那个上限"): every card goes now, to everyone; WeChat customer service batches them
    // within its quota (wx:batch, the rest behind 还要更多). MATCH_SHOW set brings a cap back
    if (cap.show != null && n.s >= cap.show) return "wait";
    // the pace (pace.js, 11-06): one first batch, then cards wait for the text list after their next message
    if (cap.show == null && !opts.dry && await paceGate(S, h, now, async () => (await aliveOf(deps, [h], now)).get(h) || 0) === "wait") return "wait";
    n.d++; n.t++; n.s++;
    sn.push(...others);
    return "send";
  };
  // fair exposure on what is kept: a table that would put someone past the cap keeps its others (if three remain, the
  // host among them), a pair or a circle is dropped; the slots of someone many want go first where the others have the
  // fewest partners (value less FAIR for each partner the members already have, on average)
  const load = new Map(hs.map((h) => [h, nOpen(h)])), mates = new Map(hs.map((h) => [h, new Set((ex.get(h) || []).flatMap((x) => x.w || []))]));
  const isFull = (h) => (load.get(h) || 0) >= expose;
  // in a proposal with someone they fit both ways strongly, one at the cap may go once over it
  const fullIn = (p) => (h) => isFull(h) && !((load.get(h) || 0) < expose + 1 && p.members.some((o) => o !== h && overOk.has(pk2(h, o))));
  const take = (ms, adds = ms) => { for (const h of adds) load.set(h, (load.get(h) || 0) + 1); for (const h of ms) for (const o of ms) if (o !== h) mates.get(h)?.add(o); };
  // 11.: in front of each other already (an open proposal, or one kept above in this run), or a no or a later between them
  const apart = (a, b) => off(a, b) || mutPair(a, b) === "declined" || !!(mates.get(a)?.has(b) || mates.get(b)?.has(a));
  for (const g of [...extended]) {
    // a newcomer apart from someone at the table, or from a newcomer before them, is not added
    const old = g.members.filter((h) => !g.newcomers.includes(h)), stay = [], cutN = [];
    for (const n of g.newcomers) (old.some((o) => apart(n, o)) || stay.some((o) => apart(n, o)) ? cutN : stay).push(n);
    if (cutN.length) {
      g.newcomers = stay;
      g.members = g.members.filter((h) => !cutN.includes(h));
      g.added = (g.added || []).filter((h) => !cutN.includes(h));
      for (const h of cutN) delete g.why[h];
      rep.apart.newcomers.push({ id: g.id, out: cutN, with: cutN.map((n) => old.filter((o) => apart(n, o))) });
      if (!stay.length) { extended.splice(extended.indexOf(g), 1); continue; }
    }
    const out = g.newcomers.filter(isFull);
    if (!out.length) { take(g.members, g.newcomers); continue; }
    g.newcomers = g.newcomers.filter((h) => !out.includes(h));
    g.members = g.members.filter((h) => !out.includes(h));
    g.added = (g.added || []).filter((h) => !out.includes(h));
    for (const h of out) delete g.why[h];
    if (!g.newcomers.length) { extended.splice(extended.indexOf(g), 1); rep.fair.dropped.push({ id: g.id, members: [...g.members, ...out], full: out }); continue; }
    rep.fair.trimmed.push({ id: g.id, out });
    take(g.members, g.newcomers);
  }
  const adj = (p) => p.value - fair * p.members.reduce((t, h) => t + (mates.get(h)?.size || 0), 0) / p.members.length;
  props.sort((a, b) => (a.kind === "pair") - (b.kind === "pair") || adj(b) - adj(a) || b.value - a.value);
  for (const p of [...props]) {
    // a pair apart is not made; a table loses whoever is apart from the others while three remain (a proposal shown
    // again in a preview is the open one itself: only a no or a later counts there)
    const ap = p.again ? (a, b) => off(a, b) || mutPair(a, b) === "declined" : apart;
    if (p.kind === "pair" && HARD.has(mutPair(p.members[0], p.members[1]))) { props.splice(props.indexOf(p), 1); rep.mutual.dropped.push({ members: p.members, state: mutPair(p.members[0], p.members[1]) }); continue; }
    if (p.kind === "pair" ? ap(p.members[0], p.members[1]) : false) { props.splice(props.indexOf(p), 1); rep.apart.dropped.push({ members: p.members, no: off(p.members[0], p.members[1]) }); continue; }
    if (p.kind !== "pair") {
      const a = apartOut(p.members, ap, p.host);
      if (a.out.length && a.members.length < 3) { props.splice(props.indexOf(p), 1); rep.apart.dropped.push({ members: p.members, out: a.out }); continue; }
      if (a.out.length) { p.members = a.members; for (const h of a.out) delete p.why[h]; rep.apart.trimmed.push({ id: p.id, out: a.out }); }
    }
    const out = p.members.filter(fullIn(p));
    if (out.length && p.kind !== "pair" && p.members.length - out.length >= 3 && !out.includes(p.host)) {
      p.members = p.members.filter((h) => !out.includes(h));
      for (const h of out) delete p.why[h];
      rep.fair.trimmed.push({ id: p.id, out });
    } else if (out.length) { props.splice(props.indexOf(p), 1); rep.fair.dropped.push({ members: p.members, full: out }); continue; }
    take(p.members);
  }
  for (const p of props) { p.status = {}; for (const h of p.members) p.status[h] = await plan(p, h); p.writeFor = p.members; }
  for (const g of extended) { for (const h of g.newcomers) g.status[h] = await plan(g, h); g.writeFor = g.newcomers; }
  const all = [...extended, ...props];

  // the language each one chats in (their thread), else their aims, else their name
  const langs = new Map();
  const langOf = async (h) => {
    if (langs.has(h)) return langs.get(h);
    const a = aimsWords(prefs.get(h)), c = web.get(h);
    let l = null, src = "";
    const chat = c && deps.chatZh ? await deps.chatZh(c).catch(() => null) : null;
    if (chat === true || chat === false) { l = chat ? "zh" : "en"; src = "chat"; }
    else if (a) { l = cjk(a) ? "zh" : "en"; src = "aims"; }
    else if (c && deps.zh) { l = await deps.zh(c).catch(() => true) ? "zh" : "en"; src = "thread"; }
    else { l = cjk(ent.get(h)?.name) ? "zh" : "en"; src = "name"; }
    langs.set(h, l);
    rep.langs[h] = `${l}(${src})`;
    return l;
  };
  // a wording only where someone will read it (a yes from one of them also needs the others' lines as knock notes)
  const live = all.filter((p) => p.writeFor.some((h) => ["send", "wait", "hold"].includes(p.status[h])));
  t1 = Date.now();
  const nameOf = (h) => ent.get(h)?.name || h;
  // who someone is, from their own entry: their self line (their own words), else their digest
  // what someone said of their own settings ("只用邮件", "别主动推人") is left out of everything a card is written from,
  // and out of the card (round 6, 11-03: "沈知秋只用邮件，后续请通过邮件联系" in a card to someone else); settings decide
  // how the network routes contact, never what a card says
  const clean = (t) => deps.clean ? deps.clean(String(t || "")) : String(t || "");
  const whoOf = (h) => clean(String(selfText.get(h) || ent.get(h)?.blurb || ent.get(h)?.focus || "").replace(/\s+/g, " ")).slice(0, 360);
  const ownOf = (h) => { const e = ent.get(h) || {}; return [aimsOf(prefs.get(h)).map((a) => `${a.t} ${a.q || ""} ${a.note || ""}`).join(" "), e.blurb, e.focus, e.affiliation, selfText.get(h)].filter(Boolean).join("\n"); };
  const checkCard = (p, h, t) => mixedUp(t, { name: nameOf(h), own: ownOf(h) }, { own: [p.topic, p.why[h], ...p.members.filter((o) => o !== h).flatMap((o) => [nameOf(o), ownOf(o)])].filter(Boolean).join("\n") });
  const writeIn = async (h) => await langOf(h) === "zh" ? "简体中文" : "English";
  // one card per reader: the judge's reasons for that reader and the others' own entries, never what the others get
  const cardOf = async (p, h) => ({ for: h, write_in: await writeIn(h), why_it_fits_the_reader: clean(p.why[h]), others: p.members.filter((o) => o !== h).map((o) => ({ name: nameOf(o), affiliation: ent.get(o)?.affiliation || "", who: whoOf(o) })) });
  const brief = async (p) => ({ id: p.id, kind: p.kind, ...p.topic ? { topic: p.topic } : {}, cards: await Promise.all(p.writeFor.map((h) => cardOf(p, h))) });
  const writeCall = async (part) => {
    try {
      const { v, raw } = await askMatch(deps, deps.llm, [{ role: "system", content: GEN_SYS }, { role: "user", content: `For every proposal, one text for each of its cards, to that card's reader: who the others are and why it fits the reader. ${part.some((p) => p.kind !== "pair") ? "For a circle or group, say who all the others are and what they would talk about together (topic). " : ""}\n\n${JSON.stringify(await Promise.all(part.map(brief)))}` }], 2500, "write", (v) => part.some((p, j) => v[p.id] || (Array.isArray(v.proposals) ? v.proposals[j] : v.proposals?.[p.id])) ? "" : `no text for any of ${part.map((p) => p.id).join(", ")}; key each proposal by its id`);
      rep.calls.write++;
      const byId = (p, j) => v[p.id] || v.proposals?.[p.id] || (Array.isArray(v.proposals) ? v.proposals[j] : null) || {};
      part.forEach((p, j) => { const o = byId(p, j); p.texts = { ...p.texts || {}, ...Object.fromEntries(p.writeFor.map((h) => [h, String(o[h] || o[`@${h}`] || o.texts?.[h] || "").trim()]).filter(([, t]) => t)) }; });
      if (part.some((p) => !p.writeFor.some((h) => p.texts[h]))) rep.notes.push(`write: no text for ${part.filter((p) => !p.writeFor.some((h) => p.texts[h])).map((p) => p.id).join(", ")}: ${String(raw).slice(0, 400)}`);
    } catch (e) { rep.notes.push(`write: ${String(e?.message || e).slice(0, 160)}`); }
  };
  // at most WRITE_CARDS cards and six proposals a call
  const wparts = [];
  { let cur = [], n = 0; for (const p of live) { const k = p.writeFor.length; if (cur.length && (cur.length >= 6 || n + k > C.WRITE_CARDS)) { wparts.push(cur); cur = []; n = 0; } cur.push(p); n += k; } if (cur.length) wparts.push(cur); }
  rep.write = { cards: live.reduce((t, p) => t + p.writeFor.length, 0), retried: 0, mixed: [], fixed: 0, dropped: [] };
  // texts written again once, the problem named in each item: what came back, by proposal id and reader
  const rewriteCall = async (items) => {
    try {
      const { v } = await askMatch(deps, deps.llm, [{ role: "system", content: GEN_SYS }, { role: "user", content: `These texts need writing again: some are in the wrong language, some mix up who is who (problem says which). Write each again for its reader (handle), from its card, wholly in its write_in language, saying what fits the reader.\n\n${JSON.stringify(items)}` }], 2000, "rewrite", (v) => Object.keys(v).length ? "" : "it is empty");
      rep.calls.write++;
      return v;
    } catch (e) { rep.notes.push(`rewrite: ${String(e?.message || e).slice(0, 160)}`); return {}; }
  };
  const mixedWhy = (mx) => `mixed up who is who: ${mx.join("; ")}; say of each other person only what their own entry or the reasons say, and keep the reader's own role and work as the reader's`;
  const v2 = !!deps.cardsV2?.(node);
  for (const part of v2 ? [] : wparts) {
    await writeCall(part);
    // a proposal that came back without any text is asked once more, on its own call (a reply cut off mid-JSON)
    const missing = part.filter((p) => !p.writeFor.some((h) => p.texts?.[h]));
    if (missing.length) { rep.write.retried += missing.length; await writeCall(missing); }
    // a text in the wrong language (11-02: English speakers got Chinese cards at Chinese tables), or one that mixes up who
    // is who (5b.), is written again once with the problem named
    const fix = [];
    for (const p of part) for (const h of p.writeFor) {
      const t = p.texts?.[h];
      if (!t) continue;
      const zh = await langOf(h) === "zh", why = [], mx = checkCard(p, h, t);
      if (wrongLang(t, zh, p.members.map(nameOf))) why.push(`wrong language: write it wholly in ${await writeIn(h)}`);
      if (taEn(t, zh)) why.push("it says TA, which is Chinese: in English use the name or they");
      if (mx.length) { why.push(mixedWhy(mx)); rep.write.mixed.push({ id: p.id, for: h, why: mx, text: t }); }
      if (why.length) fix.push({ p, h, mx: mx.length > 0, item: { id: p.id, handle: h, write_in: await writeIn(h), problem: why.join(" / "), text: clean(t), card: await cardOf(p, h) } });
    }
    if (fix.length) {
      const v = await rewriteCall(fix.map((f) => f.item));
      for (const f of fix) {
        const t = String(v[f.p.id]?.[f.h] || v[f.p.id]?.[`@${f.h}`] || "").trim(), zh = await langOf(f.h) === "zh";
        const ok = t && !wrongLang(t, zh, f.p.members.map(nameOf)) && !taEn(t, zh) && !checkCard(f.p, f.h, t).length;
        if (ok) { f.p.texts[f.h] = t; if (f.mx) rep.write.fixed++; }
        // still mixed up: better no card than one that tells the reader the wrong person
        else if (f.mx) { delete f.p.texts[f.h]; rep.write.dropped.push({ id: f.p.id, for: f.h, text: t || null }); rep.notes.push(`write: ${f.p.id} for ${f.h} not sent, still mixed up`); }
      }
    }
    for (const p of part) for (const h of p.writeFor) if (p.texts?.[h] && await langOf(h) === "zh") p.texts[h] = zhPunct(p.texts[h]);
    for (const p of part) for (const h of p.writeFor) if (p.texts?.[h]) p.texts[h] = clean(p.texts[h]);
  }

  if (v2) {
    const w2 = rep.write.v2 = { cards: 0, loads: 0, retried: 0, dropped: [], checks: [] };
    const entryOf = (o, as) => ({ handle: as || `@${o}`, name: nameOf(o), affiliation: ent.get(o)?.affiliation || "", who: whoOf(o), aims: clean(aimsLine(prefs.get(o), false) || "") });
    const writeOne = async (p, h) => {
      const others = p.members.filter((o) => o !== h), zh = await langOf(h) === "zh", byTag = new Map([["you", h], ...others.map((o) => [`@${o}`, o])]);
      const loaded = new Map(), names = p.members.map(nameOf);
      const msgs = [{ role: "system", content: CARD_SYS }, { role: "user", content: JSON.stringify({ write_in: await writeIn(h), kind: p.kind, ...p.topic ? { topic: p.topic } : {}, reader: entryOf(h, "you"), others: others.map((o) => entryOf(o)), why: clean(p.why[h]) }) }];
      const problems = async (ss) => {
        const out = [], text = ss.map((x) => x.text).join(zh ? "" : " ");
        if (!ss.length) return ["no sentences"];
        if (wrongLang(text, zh, names)) out.push(`wrong language: write it wholly in ${await writeIn(h)}`);
        if (taEn(text, zh)) out.push("it says TA, which is Chinese: in English use the name or they");
        if (nameOf(h).length >= 2 && text.includes(nameOf(h))) out.push("it names its reader; speak to them as you");
        for (const [i, x] of ss.entries()) {
          const ab = String(x.about || ""), from = (Array.isArray(x.from) ? x.from : []).map(String);
          if (ab !== "together" && !byTag.has(ab)) { out.push(`sentence ${i + 1}: about must be you, together or one of ${others.map((o) => `@${o}`).join(", ")}`); continue; }
          const ok = ab === "together" ? [...byTag.keys(), "why"] : [ab, "why"];
          const bad = from.filter((f) => !ok.includes(f));
          if (bad.length) out.push(`sentence ${i + 1} is about ${ab} but takes facts from ${bad.join(", ")}`);
          // Jev reads the sentence against the entry of the person it is about (and what was loaded from their material)
          if (deps.decide && ab !== "together") {
            const o = byTag.get(ab);
            const r = await deps.decide({ person: entryOf(o, ab === "you" ? "the reader" : ab), their_passages: loaded.get(o) || [], sentence: x.text }, { fits: { type: "noul", instructions: `Is every fact this sentence states about ${ab === "you" ? "the reader (you)" : nameOf(o)} found in that person's entry or passages above? What the sentence says would fit or be worth talking about is not a fact.`, criteria: { true: "Every stated fact is there.", false: "It states a role, employer, project, work or wish of theirs that is not there." } } }).catch(() => null);
            const pr = r?.answers?.fits?.noul;
            w2.checks.push({ id: p.id, for: h, about: ab, p: pr ?? null });
            if (typeof pr === "number" && pr < 0.3) out.push(`sentence ${i + 1} says something about ${ab === "you" ? "the reader" : nameOf(o)} that their own entry does not say; say of each person only what their entry shows`);
          }
        }
        return out;
      };
      let retried = false;
      for (let step = 0; step < 4; step++) {
        const raw = String(await deps.llm(msgs, 1200).catch(() => "") || "");
        const v = lastJSON(raw, deps.parse) || {};
        rep.calls.write++;
        if (Array.isArray(v.load) && v.load.length && step < 2) {
          const back = [];
          for (const l of v.load.slice(0, 3)) {
            const o = byTag.get(String(l.handle || "").trim()) || byTag.get(`@${String(l.handle || "").replace(/^@/, "")}`);
            if (!o || !String(l.about || "").trim()) continue;
            const [vec] = await deps.embed([String(l.about).slice(0, 300)], "queries").catch(() => []);
            const ev = vec ? await deps.evidence(o, [Array.from(vec)], 3, h).catch(() => []) : [];
            const ps = ev.map((x) => String(x.text || "").replace(/\s+/g, " ").slice(0, 600));
            loaded.set(o, [...loaded.get(o) || [], ...ps]);
            back.push({ handle: o === h ? "you" : `@${o}`, passages: ps });
            w2.loads++;
          }
          msgs.push({ role: "assistant", content: raw }, { role: "user", content: `PASSAGES (each from that person's own material only):\n${JSON.stringify(back)}\n\nNow write the card.` });
          continue;
        }
        const ss = (Array.isArray(v.sentences) ? v.sentences : []).filter((x) => x && String(x.text || "").trim());
        const pb = await problems(ss);
        if (!pb.length) { const t = ss.map((x) => String(x.text).trim()).join(zh ? "" : " "); p.texts = { ...p.texts || {}, [h]: clean(zh ? zhPunct(t) : t) }; w2.cards++; return; }
        if (retried) break;
        retried = true; w2.retried++;
        msgs.push({ role: "assistant", content: raw }, { role: "user", content: `Write it again. Problems: ${pb.join(" / ")}.` });
      }
      // still wrong: better no card than one that tells the reader the wrong person
      w2.dropped.push({ id: p.id, for: h });
      rep.notes.push(`write v2: ${p.id} for ${h} not sent`);
    };
    await pool(live.flatMap((p) => p.writeFor.map((h) => [p, h])), C.PARALLEL, ([p, h]) => writeOne(p, h).catch((e) => rep.notes.push(`write v2: ${String(e?.message || e).slice(0, 160)}`)));
  }

  // 5c. Cards written before each card had one reader (adf96b4, 11-02 evening) kept their text on the readers' threads:
  // p-920073's card still gave Chen Wang her own KV cache paper ("和你们在生产推理中…", spoken to her as the hiring team).
  // Once per node (recheck:<node>), or when a run is asked to (recheck), each open card its reader has not answered is
  // checked by the rule a new card meets (mixedUp; one written since passed it already and stays as it is); one that
  // fails is written again on the same path (one reader, their own brief, the problem named) and replaces the text of
  // the card on their thread (matchRetext); still wrong, the card is taken off their thread and its text off the
  // proposal (a yes from the others would quote it as a knock note). Every such card is checked (the rule costs nothing;
  // the first try stopped at 40 checks and missed p-920073's card); at most RECHECK that fail are written again in a run
  // (one write call per WRITE_CARDS), and while some are left the next run checks again. rep.recheck: how many were
  // checked, failed, rewritten, dropped and left.
  if (!opts.dry && !only && !focus && deps.state.stList && deps.retext && (opts.recheck || !await S.get(`recheck:${node}`))) {
    const rc = rep.recheck = { checked: 0, failed: 0, rewritten: [], dropped: [], left: 0 }, bad = [];
    for (const p of Object.values(await deps.state.stList("p:") || {})) {
      if (p?.node !== node || !p.texts || !Array.isArray(p.members) || now - (p.at || 0) >= C.OPEN_DAYS * 864e5) continue;
      for (const [h, t] of Object.entries(p.texts)) {
        // only a card that went to its reader, or waits to go (a quiet reader's was never shown)
        if (!t || !ent.has(h) || !web.get(h) || !p.members.includes(h) || ["quiet", "not-web", "no-contact", "hold", "seen", "cap-total", "no-text", "dropped", "self"].includes(p.status?.[h]) || await S.get(`a:${p.id}:${h}`)) continue;
        rc.checked++;
        const mx = checkCard(p, h, t);
        if (mx.length) rc.failed++;
        if (mx.length && bad.length < C.RECHECK) bad.push({ p, h, item: { id: p.id, handle: h, write_in: await writeIn(h), problem: mixedWhy(mx), text: t, card: await cardOf(p, h) } });
      }
    }
    for (let i = 0; i < bad.length; i += C.WRITE_CARDS) {
      const part = bad.slice(i, i + C.WRITE_CARDS), v = await rewriteCall(part.map((f) => f.item));
      for (const f of part) {
        const t = String(v[f.p.id]?.[f.h] || v[f.p.id]?.[`@${f.h}`] || "").trim(), zh = await langOf(f.h) === "zh";
        const text = t && !wrongLang(t, zh, f.p.members.map(nameOf)) && !checkCard(f.p, f.h, t).length ? (zh ? zhPunct(t) : t) : null;
        const on = await deps.retext(web.get(f.h), f.p.id, text).catch((e) => (rep.notes.push(`recheck: ${String(e?.message || e).slice(0, 120)}`), false));
        if (text) { f.p.texts[f.h] = text; rc.rewritten.push({ id: f.p.id, for: f.h, on, was: f.item.text, text }); }
        else { delete f.p.texts[f.h]; f.p.status = { ...f.p.status || {}, [f.h]: "dropped" }; rc.dropped.push({ id: f.p.id, for: f.h, on, was: f.item.text }); }
        await S.put({ [`p:${f.p.id}`]: f.p });
      }
    }
    rc.left = rc.failed - bad.length;
    if (!rc.left) await S.put({ [`recheck:${node}`]: { at: now, checked: rc.checked, failed: rc.failed, rewritten: rc.rewritten.length, dropped: rc.dropped.length } });
  }

  lap("write", t1);
  t1 = Date.now();
  const names = Object.fromEntries(hs.map((h) => [h, nameOf(h)]));
  const affs = Object.fromEntries(hs.map((h) => [h, String(ent.get(h)?.affiliation || "")]));
  const keep = (p) => { const { writeFor: _w, newcomers: _n, ...rest } = p; return { ...rest, names: { ...p.names || {}, ...Object.fromEntries(p.members.map((h) => [h, names[h] || p.names?.[h] || h])) }, affs: { ...p.affs || {}, ...Object.fromEntries(p.members.map((h) => [h, affs[h] ?? p.affs?.[h] ?? ""])) } }; };
  const wait = await S.get(`wait:${node}`) || [];
  const openNext = new Set(openIds), kept = [];
  for (const p of all) {
    const texts = p.texts || {};
    if (p.writeFor.some((h) => texts[h])) kept.push(p);
    const entry = { id: p.id, kind: p.kind, members: p.members, value: p.value, topic: p.topic, why: p.why, texts: Object.fromEntries(p.writeFor.map((h) => [h, texts[h]]).filter(([, t]) => t)), status: Object.fromEntries(p.writeFor.map((h) => [h, p.status[h]])), ...p.newcomers ? { extended: true, newcomers: p.newcomers } : {}, ...p.merged ? { merged: p.merged.length } : {}, ...p.again ? { again: true } : {} };
    rep.proposals.push(entry);
    if (opts.dry) {
      // how each card would go (6b.): pushed on their channel, held on their thread, or held because staging may not push
      for (const h of p.writeFor) if (p.status[h] === "send" && texts[h]) (entry.via ||= {})[h] = await routeOf(deps, web.get(h));
      continue;
    }
    // nobody to read it now (all quiet, say): not kept, so it can come back once one of them changes
    if (!p.writeFor.some((h) => texts[h])) continue;
    const rec = keep(p);
    await S.put({ [`p:${p.id}`]: rec, ...p.newcomers ? {} : { [`pk:${[...p.members].sort().join("|")}`]: p.id } });
    if (p.kind !== "pair") openNext.add(p.id);
    for (const h of p.writeFor) {
      if (p.status[h] === "wait" || p.status[h] === "hold") wait.push({ id: p.id, h, at: now });
      if (p.status[h] !== "send" || !texts[h]) continue;
      p.status[h] = await deliver(env, deps, S, rec, h, web.get(h), texts[h], await langOf(h) === "zh", prefs.get(h));
      entry.status[h] = p.status[h];
    }
    await S.put({ [`p:${p.id}`]: keep(p) });
  }

  // what each is in now, kept with the proposals (re-read first: a no answered meanwhile has taken one out)
  const touched = [...new Set(kept.flatMap((p) => p.members))];
  if (!opts.dry && touched.length) {
    const cur = await S.many(touched.map((h) => `x:${node}:${h}`)), put = {};
    for (const h of touched) {
      const l = openOf(cur.has(`x:${node}:${h}`) ? cur.get(`x:${node}:${h}`) : ex.get(h), now, C.OPEN_DAYS);
      for (const p of kept.filter((x) => x.members.includes(h))) { const i = l.findIndex((x) => x.id === p.id), e = { id: p.id, at: p.at || now, w: p.members.filter((o) => o !== h) }; if (i < 0) l.push(e); else l[i] = e; }
      put[`x:${node}:${h}`] = l;
      ex.set(h, l);
    }
    await S.put(put);
  } else for (const h of touched) { const l = [...ex.get(h) || []]; for (const p of kept.filter((x) => x.members.includes(h))) if (!l.some((x) => x.id === p.id)) l.push({ id: p.id, at: now, w: p.members.filter((o) => o !== h) }); ex.set(h, l); }
  // the spread before and after this run (a dry run: as if it were kept), over the members with something to go on
  {
    const base = hs.filter(has), after = new Map(base.map((h) => [h, nWith(h)]));
    const reached = rep.spreadBefore.zeroes.filter((h) => after.get(h) > 0);
    rep.spread = { before: rep.spreadBefore.stats, after: { ...spread([...after.values()]), maxProposals: Math.max(0, ...base.map(nOpen)) }, reached: reached.length, reachedWho: reached, hubs: base.filter((h) => after.get(h)).sort((a, b) => after.get(b) - after.get(a)).slice(0, 6).map((h) => [h, after.get(h), nOpen(h)]) };
    delete rep.spreadBefore;
  }

  // thin and found nobody (10.): one question held on their thread instead of judging them again
  t1 = Date.now();
  const askNext = {}, askList = [];
  for (const m of thinNobody) {
    const prev = thinRec[m] || {};
    const st = prefs.get(m)?.reach === "quiet" ? "quiet" : !web.get(m) ? "no-contact" : prev.askedFp === fp.get(m) ? "asked" : (prev.n || 0) >= C.ASK_MAX ? "ask-max" : "ask";
    askNext[m] = { ...prev, fp: fp.get(m), at: now, n: prev.n || 0, ask: st };
    if (st === "ask") askList.push(m);
  }
  // a question the day cap held back goes once there is room, while their context is unchanged
  for (const h of Object.keys(thinRec)) if (thinRec[h].ask === "wait" && held(h) && ent.has(h) && web.get(h) && !askNext[h]) { askNext[h] = { ...thinRec[h], ask: "ask" }; askList.push(h); }
  const toAsk = [];
  for (const h of askList) {
    const n = await dayCount(h), cap = capFor(h);
    if (cap.total && n.t >= cap.total) { askNext[h].ask = "cap-total"; continue; }
    if (n.d >= cap.day) { askNext[h].ask = "wait"; continue; }
    n.d++;
    toAsk.push(h);
  }
  if (toAsk.length) {
    let v = {};
    try {
      const who = await Promise.all(toAsk.map(async (h) => `@${h} | write_in: ${await langOf(h) === "zh" ? "简体中文" : "English"}\n  aims (their own words): ${aimsOf(prefs.get(h)).map((a) => a.q && a.q !== a.t ? `${a.t} (they said: ${a.q})` : a.t).join("; ") || "(none said)"}\n  digest: ${ent.get(h).blurb || ent.get(h).focus || "(none)"}`));
      ({ v } = await askMatch(deps, deps.fast, [{ role: "system", content: ASK_SYS }, { role: "user", content: who.join("\n\n") }], 900, "ask", (v) => toAsk.some((h) => v[h] || v[`@${h}`]) ? "" : `it names none of ${toAsk.map((h) => "@" + h).join(", ")}; key each question by the handle`));
      rep.calls.ask++;
    } catch (e) { rep.notes.push(`ask: ${String(e?.message || e).slice(0, 160)}`); }
    for (const h of toAsk) {
      const zh = await langOf(h) === "zh";
      let q = String(v[h] || v[`@${h}`] || "").trim();
      if (!askOk(q, zh)) { if (q) rep.notes.push(`ask: ${h} by rule (${q.slice(0, 80)})`); q = askFallback(prefs.get(h), zh); }
      if (zh) q = zhPunct(q);
      rep.thin.questions[h] = q;
      if (opts.dry) { askNext[h].ask = "would-ask"; continue; }
      const how = await reachOf(deps, web.get(h));
      const got = await deps.deliver(web.get(h), q, { kind: "ask", for: h, node, hold: !how?.push }).catch((e) => { rep.notes.push(`ask: ${h}: ${String(e?.message || e).slice(0, 120)}`); return null; });
      if (got) { askNext[h] = { ...askNext[h], ask: got === "held" || got === "held_no_test" ? "held" : "pushed", n: (askNext[h].n || 0) + 1, q, askedAt: now, askedFp: askNext[h].fp }; rep.thin.asked.push(h); }
      else askNext[h].ask = "failed";
    }
  }
  for (const m of thinNobody) rep.thin.nobody[m] = askNext[m].ask;
  rep.thin.counts = { thinNobody: thinNobody.length, asked: rep.thin.asked.length, wouldAsk: opts.dry ? Object.keys(rep.thin.questions).length : 0, skipped: rep.thin.skipped.length, reentered: rep.thin.reentered.length, answered: rep.thin.answered.length };
  lap("ask", t1);

  if (!opts.dry) {
    // cards that found their reader without a chat before holding existed ("no-contact", written but never kept): held
    // now, once per node, so a member who binds a chat later still gets them (11-05)
    // (holdfix2: and a held card "看更多" took off the wait list without sending it, before it read "hold")
    if (deps.state.stList && !await S.get(`holdfix2:${node}`)) {
      const onList = new Set(wait.map((w) => `${w.id}|${w.h}`));
      for (const p of Object.values(await deps.state.stList("p:") || {})) {
        if (p?.node !== node || !p.texts || !p.status || now - (p.at || 0) >= C.OPEN_DAYS * 864e5) continue;
        let ch = false;
        for (const h of Object.keys(p.status)) {
          if (!["no-contact", "hold"].includes(p.status[h]) || !p.texts[h] || onList.has(`${p.id}|${h}`) || await S.get(`a:${p.id}:${h}`)) continue;
          if (p.status[h] === "no-contact") { p.status[h] = "hold"; ch = true; }
          wait.push({ id: p.id, h, at: now }); onList.add(`${p.id}|${h}`);
        }
        if (ch) await S.put({ [`p:${p.id}`]: p });
      }
      await S.put({ [`holdfix2:${node}`]: now });
    }
    // a member this run left out (MATCH_EXCLUDE, only, not in the directory) still gets a card made for them elsewhere
    // (the event room): their settings and chat read here (11-05: @yipeng is excluded from suggestions by default, so his
    // 14 held cards from the room were never looked at)
    for (const h of new Set(wait.map((w) => w.h))) {
      if (prefs.has(h) || !roster.has(h) || (only && !only.has(h))) continue;
      prefs.set(h, await env.RL.get(`prefs:${h}`, "json").catch(() => null) || {});
      if (!web.has(h)) web.set(h, (await contactsOf(env, [h])).get(h) || null);
    }
    // suggestions held back (someone not here today, a cap, no chat yet) go out once they can: for each reader the ones
    // with people here today first (waitOrder)
    const keepW = [];
    const wps = await S.many([...new Set(wait.map((w) => `p:${w.id}`))]);
    const walive = await aliveOf(deps, [...new Set([...wait.map((w) => w.h), ...[...wps.values()].flatMap((p) => p?.members || [])])], now);
    const wyes = async (w, p) => !!p && (await Promise.all(p.members.filter((x) => x !== w.h).map((x) => S.get(`a:${p.id}:${x}`)))).some((a) => a === "yes");
    const wx = await Promise.all(wait.map(async (w, i) => { const p = wps.get(`p:${w.id}`); return { w, p, i, yes: await wyes(w, p), at: w.at }; }));
    const wrank = new Map();
    const wreach = await reachNowOf(deps, [...new Set([...wps.values()].flatMap((p) => p?.members || []))], now);
    for (const h of new Set(wait.map((w) => w.h))) waitOrder(wx.filter((x) => x.w.h === h), h, walive, now, wreach).forEach((x, k) => wrank.set(x.i, k));
    const worder = wx.slice().sort((a, b) => (wrank.get(a.i) ?? 0) - (wrank.get(b.i) ?? 0) || a.i - b.i).map((x) => x.w);
    for (const w of worder) {
      if (now - w.at > C.WAIT_TTL) continue;
      if (rep.proposals.some((p) => p.id === w.id) || (only && !only.has(w.h)) || !prefs.has(w.h)) { keepW.push(w); continue; }
      const p = await S.get(`p:${w.id}`);
      if (!p || !["wait", "hold"].includes(p.status?.[w.h]) || await S.get(`a:${p.id}:${w.h}`)) continue;
      // a no or a later between them since (11.): this card no longer goes
      if (p.members.some((o) => o !== w.h && off(w.h, o))) { rep.apart.waits.push({ id: p.id, h: w.h }); continue; }
      const st = await plan(p, w.h, p.status[w.h] === "hold");
      if (st === "wait" || st === "hold") { if (p.status[w.h] !== st) { p.status[w.h] = st; await S.put({ [`p:${p.id}`]: p }); } keepW.push(w); continue; }
      p.status[w.h] = st === "send" ? await deliver(env, deps, S, p, w.h, web.get(w.h), p.texts?.[w.h] || "", await langOf(w.h) === "zh", prefs.get(w.h)) : st;
      await S.put({ [`p:${p.id}`]: p });
      rep.waits.push({ id: p.id, h: w.h, status: p.status[w.h] });
    }
    // the event room (event-room.js) writes the same keys while a run is going: what it added since this run read them
    // (a table, a card held for a cap, a card counted) is kept, and this run's counts go on top of the counts there now
    const waitKey = (w) => `${w.id}|${w.h}`, waitRead = new Set(wait.map(waitKey)), openRead = new Set(openIds);
    const [waitNow, openNow] = [await S.get(`wait:${node}`) || [], await S.get(`open:${node}`) || []];
    const put = { [`wait:${node}`]: [...keepW, ...waitNow.filter((w) => !waitRead.has(waitKey(w)))], [`open:${node}`]: [...new Set([...openNext, ...openNow.filter((id) => !openRead.has(id))])].slice(-200) };
    const cnow = await S.many([...counts.keys()].flatMap((h) => [`day:${h}:${day}`, `total:${h}`, shownKey(h, now)]));
    for (const [h, n] of counts) { put[`day:${h}:${day}`] = +(cnow.get(`day:${h}:${day}`) || 0) + n.d - n.d0; put[`total:${h}`] = +(cnow.get(`total:${h}`) || 0) + n.t - n.t0; put[shownKey(h, now)] = +(cnow.get(shownKey(h, now)) || 0) + n.s - n.s0; }
    for (const r of results) if (!r.error) put[`j:${r.key}`] = r.sig;
    const done = changed.filter((m) => !results.some((r) => r.error && r.members[0] === m) && !jobs.slice(C.MAX_CALLS).some((j) => j.members[0] === m));
    for (const m of done) put[`fp:${node}:${m}`] = fp.get(m);
    // a thin member waiting for their answer counts as done in a sweep, and is not sent back by rediscovery
    if (opts.force) put[`sweep:${node}`] = [...new Set([...sweep, ...done, ...rep.thin.skipped])];
    put[`dirty:${node}`] = [...dirty].filter((h) => !done.includes(h));
    put[`redo:${node}`] = [...redo].filter((h) => !done.includes(h) && !held(h)).slice(-500);
    // thin records: kept for those found nobody (with what happened to their question), dropped for anyone worked on
    // who found someone or is no longer thin
    const thinPut = { ...thinRec, ...askNext };
    for (const m of done) if (!askNext[m]) delete thinPut[m];
    put[`thin:${node}`] = Object.fromEntries(Object.entries(thinPut).filter(([h]) => roster.has(h)));
    // a turn resets their count of close newcomers and their place in the queue; the rest keep waiting from when first seen
    for (const m of done) { delete rd[m]; delete qat[m]; }
    for (const h of Object.keys(rd)) if (held(h)) delete rd[h];
    if (!opts.force) for (const h of waiting) if (!done.includes(h) && !(h in qat)) qat[h] = now;
    put[`rd:${node}`] = Object.fromEntries(Object.entries(rd).filter(([h]) => roster.has(h)).slice(-1000));
    put[`qat:${node}`] = Object.fromEntries(Object.entries(qat).filter(([h]) => roster.has(h)));
    await S.put(put);
    // whoever has suggestions waiting past the SHOW now: told once how many, and that "more" sends them
    // (with the pace, pace.js, the text list after their next message says who waits instead)
    if (env.MATCH_SHOW) rep.moreHint = await moreHint(deps, S, node, put[`wait:${node}`].map((w) => w.h), async (h) => web.get(h), async (h) => await langOf(h) === "zh", +(env.MATCH_SHOW || C.SHOW)).catch((e) => { rep.notes.push(`more: ${String(e?.message || e).slice(0, 120)}`); return []; });
    rep.sweep = opts.force ? { done: put[`sweep:${node}`].length, of: hs.filter(has).length } : undefined;
  }
  // a card someone already said yes to, for someone here today who has not seen it: sent again now, once per card
  if (here && !opts.dry) rep.yesFirst = await yesFirst(env, deps, S, node, [...here], C).catch((e) => ({ error: String(e?.message || e).slice(0, 120) }));
  // cards waiting behind the pace for someone quiet a while: one of them now (pace.js, paceQuiet)
  if (!opts.dry) rep.quietCard = await paceQuiet(env, deps, S, node, C).catch((e) => ({ error: String(e?.message || e).slice(0, 120) }));
  lap("deliver", t1);
  rep.ms = Date.now() - t0;
  rep.perMember = changed.length ? Math.round(rep.ms / changed.length) : null;
  // how the cards went (a dry run: how they would go), 6b.
  rep.delivery = tally([...rep.proposals.flatMap((p) => Object.entries(opts.dry ? p.via || {} : p.status || {}).map(([, v]) => v)), ...rep.waits.map((w) => w.status)].filter((v) => opts.dry || !["send", "wait", "hold", "quiet", "seen", "cap-total", "no-text", "no-contact"].includes(v)).map((v) => /^(?:feishu|dingtalk|wxkf|imessage|whatsapp|sent)$/.test(v) ? `push:${v}` : v));
  rep.queue = { deferred: rep.deferred.length, redo: [...redo].filter((h) => !changed.includes(h)).length, capped: rep.capped.length, counting: Object.keys(rd).length, thinWaiting: Object.keys(thinRec).filter(held).length };
  if (!opts.dry) await env.RL.put(`match:last:${node}`, JSON.stringify(rep), { expirationTtl: 30 * 86400 }).catch(() => {});
  return rep;
}

// ---------- runs, queued in the job's own object and run in its alarm ----------
// (11-02, 116 members: a run inside the operator's request was canceled when the edge closed it at ~100 s)

export async function matchQueue(st, opts, now = Date.now()) {
  const id = `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, q = await st.get("mq") || [];
  // the cron does not pile up runs for a node that already has one waiting
  if (opts.cron && q.some((x) => x.node === opts.node)) return { run: null, queued: q.length, note: "a run for this node is already waiting" };
  const job = { id, node: opts.node, dry: !!opts.dry, force: !!opts.force, only: opts.only || [], ...opts.for?.length ? { for: opts.for } : {}, floor: opts.floor || null, batch: opts.batch || null, ...opts.recheck ? { recheck: true } : {}, ...opts.sim === true ? { sim: true } : {}, at: now };
  q.push(job);
  job.logContext = traceContext() || { trace_id: crypto.randomUUID(), span_id: crypto.randomUUID() };
  const runs = [...await st.get("mruns") || [], id];
  await st.put({ mq: q, mruns: runs.slice(-50), [`mrun:${id}`]: { id, state: "queued", opts: job, queuedAt: new Date(now).toISOString() } });
  if (runs.length > 50) await st.delete(runs.slice(0, -50).map((x) => `mrun:${x}`));
  return { run: id, queued: q.length };
}
// whether the cron starts a run now (11-06, the user: "如果整个网络里没有任何新东西，你去调就没有意义…密度该高的时候可以提高"): something
// happened since the last run started (ev: a message, a tap, an answer, a join, a bot built, a knock) and gap minutes
// have passed, so a busy hour runs every gap minutes; with nothing new, one run every beat minutes all the same (caps
// and waits that age out). 11-05 night: 170 runs in a row found nothing, each 80 s on the wait list
export function matchDue(now, ev, last, gapMin, beatMin) {
  if (!last) return true;
  return (ev > last && now - last >= gapMin * 6e4) || now - last >= beatMin * 6e4;
}
export async function matchRunGet(st, id, node) {
  const k = id || await st.get(`mlast:${node}`);
  return k ? await st.get(`mrun:${k}`) || null : null;
}
// one after another; a run cut off twice (the object restarted mid-run) is given up
export async function matchRunQueued(st, run) {
  let q = await st.get("mq") || [];
  while (q.length) {
    const j = q[0], k = `mrun:${j.id}`, rec = await st.get(k) || { id: j.id, opts: j };
    if (rec.state === "running" && (rec.tries || 0) >= 2) await st.put(k, { ...rec, state: "failed", error: "cut off twice" });
    else {
      const tries = (rec.tries || 0) + 1;
      await st.put(k, { ...rec, state: "running", tries, startedAt: new Date().toISOString() });
      try {
        const report = await logSpan("match.queue_process", { job_id: j.id, attempt: tries }, () => run(j), j.logContext);
        await st.put({ [k]: { ...rec, state: "done", tries, endedAt: new Date().toISOString(), report }, [`mlast:${j.node}`]: j.id });
      } catch (e) {
        projectLog.error("match run", 1177, String(e?.stack || e?.message || e).slice(0, 1500));
        await st.put(k, { ...rec, state: "failed", tries, error: String(e?.message || e).slice(0, 500), endedAt: new Date().toISOString() });
      }
    }
    q = (await st.get("mq") || []).filter((x) => x.id !== j.id);
    await st.put("mq", q);
  }
}

// the card itself: who (as the relay always shows people), the written reason, and how to answer
const descZh = (w) => isChatKey(w.handle) ? (w.aff ? `${w.name}（${w.aff}）` : w.name) : `${w.name}（@${w.handle}${w.aff ? " · " + w.aff : ""}）`;
const descEn = (w) => isChatKey(w.handle) ? (w.aff ? `${w.name} (${w.aff})` : w.name) : `${w.name} (@${w.handle}${w.aff ? " · " + w.aff : ""})`;
const whoOf = (p, o) => ({ name: p.names?.[o] || o, handle: o, aff: String(p.affs?.[o] || "").split(/\s*[(（]/)[0].slice(0, 80) });
// with pictures (11-03, the user: "很简短的一个文字，就是谁和谁…下面就是这些，就用这个人的这个生成的这个图片"): one line
// naming them, then each one's person card as a picture after it; someone with too little to make a card from
// (under PIC_MIN characters of profile) is a line of text here instead; then how to answer
export const PIC_MIN = 50;
// the channels a match card's people go to as person cards (pictures); others get the card as text
// WeChat customer service and DingTalk too (11-05, the user: every person card with its options, tapped, never typed)
export const PIC_CHANNELS = ["imessage", "whatsapp", "feishu", "wxkf", "dingtalk"];
export function matchCard(p, h, text, zh, pics = null, roles = {}) {
  const others = p.members.filter((x) => x !== h).map((o) => whoOf(p, o));
  if (pics) {
    // each one named with one line of who they are (their own first clause: role and place); no stock line on how to
    // answer (11-03, the user: "只有名字…没有最基本的一句话信息"，"用户要不要联系应该自己知道怎么回复…不要用这种固定话术")
    const nm = (w) => isChatKey(w.handle) ? w.name : zh ? `${w.name}（@${w.handle}）` : `${w.name} (@${w.handle})`;
    // the line people cards put under the name (their current role, else their affiliation shortened: deps.role)
    const one = (w) => String(roles[w.handle] || String(p.affs?.[w.handle] || "").split(/[;；。]|\s[(（]/)[0]).trim().slice(0, 60);
    const lines = others.map((w) => one(w) ? `${nm(w)}${zh ? "：" : ": "}${one(w)}` : nm(w));
    return `${zh ? "你可能会想认识" : "You might like to meet"}${zh ? "：" : ":"}\n${lines.join("\n")}`;
  }
  const many = p.kind !== "pair";
  // a pushed card names each one with their few words (roles) in place of the affiliation line
  if (roles) for (const w of others) if (roles[w.handle]) w.aff = String(roles[w.handle]).trim();
  // "你们三位" only while three are on it (round 6, 11-03: a table of five still said "你们三位可以一起聊")
  const three = p.kind !== "group" && p.members.length === 3;
  if (zh) return `${!many ? "可能值得认识" : !three ? "可以凑一桌聊" : "你们三位可以一起聊"}：${others.map(descZh).join("、")}\n${text}\n\n想认识${many ? "他们" : ""}的话跟我说一声；不感兴趣也行（对方不会知道），或者以后再说。`;
  return `${!many ? "Someone worth meeting" : !three ? "A small table to join" : "The three of you could talk"}: ${others.map(descEn).join(", ")}\n${text}\n\nTell me if you'd like to meet them; no is fine too (they won't be told), or later.`;
}
// what changed since the card was written: who on it already said yes to this person, who joined the table
async function cardNews(S, p, h, zh) {
  const yes = [];
  for (const o of p.members.filter((x) => x !== h)) if (await ansOf(S, p.id, o, h) === "yes") yes.push(whoOf(p, o).name);
  const lines = [];
  if (yes.length) lines.push(zh ? `${yes.join("、")} 已经说想认识你，你也想的话跟我说一声就接通。` : `${yes.join(", ")} already said yes to you: tell me if you'd like to as well and you're connected.`);
  return lines;
}
export async function decorate(S, p, h, text, zh, yes = null) {
  // a card kept from when three were on it, shown once more were: the frame as matchCard writes it now
  if (p.members.length !== 3) text = String(text).replace(/^你们三位可以一起聊：/, "可以凑一桌聊：").replace(/^The three of you could talk: /, "A small table to join: ");
  const news = [...yes || await cardNews(S, p, h, zh)];
  // someone they said no to is not announced as joining (11.: a table that grew before the no was kept per person)
  const offH = await S.get(`off:${h}`) || {};
  const joined = p.members.filter((o) => o !== h && !namedIn(text, p, o) && offH[o]?.act !== "no");
  if (joined.length) news.push(zh ? `又加入了：${joined.map((o) => descZh(whoOf(p, o))).join("、")}` : `Since joined: ${joined.map((o) => descEn(whoOf(p, o))).join(", ")}`);
  if (!news.length) return text;
  const i = String(text).indexOf("\n");
  return i < 0 ? `${text}\n${news.join("\n")}` : `${text.slice(0, i)}\n${news.join("\n")}${text.slice(i)}`;
}

export function deliver(env, deps, S, p, h, contact, text, zh, prefs, o = {}) {
  // one card at a time for each reader, so two cards side by side never both pass the final check
  const k = `${p.node || ""}:${h}`, prev = DLOCK.get(k) || Promise.resolve();
  const run = prev.then(() => deliverOne(env, deps, S, p, h, contact, text, zh, prefs, o), () => deliverOne(env, deps, S, p, h, contact, text, zh, prefs, o));
  const tail = run.catch(() => {});
  DLOCK.set(k, tail);
  tail.then(() => { if (DLOCK.get(k) === tail) DLOCK.delete(k); });
  return run;
}
const DLOCK = new Map();
// why each person on a card was suggested to the one receiving it, as the match wrote it (p.pw "<to>><other>"), for that
// receiver's own "viewed" (person-log.js; Mutual shows it in place of a generic line)
const whyFor = (p, to, others) => Object.fromEntries(others.map((o) => [o, String(p?.pw?.[`${to}>${o}`] || "").slice(0, 140)]).filter(([, w]) => w));
async function deliverOne(env, deps, S, p, h, contact, text, zh, prefs, o = {}) {
  if (!contact || !text) return "no-text";
  let others = p.members.filter((x) => x !== h);
  const sn = await S.get(`seen:${h}`) || [];
  // the final dedup (finalDedup): nobody shown to them before, in any card of any age, is suggested again; a table with
  // someone new goes about the new ones; Jev last, on what the card is about
  // never someone shown themselves (11-05: austin was sent a card with "Austin（聊天）", his own chat copy): a card whose
  // people are one person twice is not sent (selfIn)
  if (await selfIn(env, S, p, h, contact, deps)) return "self";
  // the last look at where they stand (network/mutual-state.js; 11-30, the user's rule through testing), for cards kept
  // from before too (held, waiting, rebundle): a pair connected, waiting either way or with a no is not sent; nor a pair
  // with someone the receiver opened and did nothing with (their own log, read only for their own card); a table with
  // someone either said no to is not sent to them. A table with others may bring back someone they opened
  {
    const mutOf = deps.mutualOf || ((x, o) => mutualOf(env, x, o));
    const [mine, ...theirs] = await Promise.all([mutOf(h, { own: true }).catch(() => new Map()), ...others.map((x) => mutOf(x).catch(() => new Map()))]);
    const st = others.map((x, i) => pairState(mine, theirs[i], h, x));
    if (p.kind === "pair" && (HARD.has(st[0]) || mine.get(String(others[0]).toLowerCase()) === "viewed")) return "mutual";
    if (p.kind !== "pair" && st.includes("declined")) return "mutual";
  }
  // o.again (rebundle): this very card, held or waiting, sent now; the people on it were recorded when it was held
  const how = await reachOf(deps, contact);
  const dd = o.again ? { drop: null, fresh: others, known: [], rec: await shownOf(S, p.node || "", h, p.id, true, !how?.push).catch(() => ({ hs: [], cards: [] })) } : await finalDedup(env, deps, S, p, h, zh, !how?.push);
  if (dd.drop) return "dup";
  const lead = dd.known.length ? (zh ? `新认识的是 ${dd.fresh.map((x) => p.names?.[x] || x).join("、")}（${dd.known.map((x) => p.names?.[x] || x).join("、")} 之前给你推荐过）：` : `New for you: ${dd.fresh.map((x) => p.names?.[x] || x).join(", ")} (you were already introduced to ${dd.known.map((x) => p.names?.[x] || x).join(", ")}):`) : "";
  const withLead = (c) => lead ? `${lead}\n${c}` : c;
  others = dd.fresh;
  // pushed on an IM, held on a web chat for their next message (6b.); the test environment pushes only to a contact
  // production hands it, and holds the others (held_no_test); how is read above
  // o.collect (releaseMore on WeChat customer service): the card as text, kept for one message with the others
  // (11-25, PR #76) nothing has been sent here yet: S is releaseMore's store that keeps these two writes aside, and they
  // reach the real one only once the one message went; the next card of the same message still sees them
  if (o.collect) {
    const roles = deps.role ? Object.fromEntries(await Promise.all(others.map(async (x) => [x, await deps.role(x, p.affs?.[x] || "", zh).catch(() => "")]))) : {};
    o.collect.push({ id: p.id, text: withLead(await decorate(S, p, h, matchCard(p, h, text, zh, null, roles), zh)), other: p.kind === "pair" ? others[0] : null, who: others.map((x) => p.names?.[x] || x) });
    await S.put({ [`seen:${h}`]: [...new Set([...sn, ...others])].slice(-300) });
    await shownAdd(S, p, h, dd.rec);
    return how?.ch || "held";
  }
  // pushed to iMessage, WhatsApp or Feishu (11-04, the user: person cards on Feishu too), the people come as their person
  // cards (pictures), those with enough to show
  // how much is theirs to make a card from: their own material (deps.ownChars), not the directory line a model wrote
  // from it (11-03 staging: one sentence of 13 characters had a 157-character line)
  const pics = how?.push && PIC_CHANNELS.includes(how.ch) ? (await Promise.all(others.map(async (o) => (deps.ownChars ? await deps.ownChars(o).catch(() => 0) : PIC_MIN) >= PIC_MIN ? o : null))).filter(Boolean) : null;
  // the few words on who each one is (deps.role), on every chat app the card is pushed to, pictures or not (11-04)
  const roles = how?.push && deps.role ? Object.fromEntries(await Promise.all(others.map(async (o) => [o, await deps.role(o, p.affs?.[o] || "", zh).catch(() => "")]))) : {};
  const card = withLead(await decorate(S, p, h, matchCard(p, h, text, zh, pics?.length ? pics : null, roles || {}), zh));
  // each card is made from what the two have to do with each other, never spelled out (11-03, the user: "隐含着这些东西
  // 就行了…让它包含在当中，让它的生成不一样"): what this reader gets from that person (the judge's sentence for the pair),
  // what the reader wants this time, and the passages of that person's own material closest to it (their grants apply)
  const wantsQ = aimsWords(prefs) || String(text || "").slice(0, 300);
  const [qv] = pics?.length && deps.embed ? await deps.embed([wantsQ.slice(0, 300)], "queries").catch(() => []) : [];
  const people = pics?.length ? await Promise.all(pics.map(async (o) => ({ handle: o, name: p.names?.[o] || o, affiliation: p.affs?.[o] || "", why: String(p.pw?.[`${h}>${o}`] || text || "").slice(0, 600), query: wantsQ,
    evidence: qv && deps.evidence ? (await deps.evidence(o, [Array.from(qv)], 3, h).catch(() => [])).map((x) => String(x.text || "").replace(/\s+/g, " ").slice(0, 500)).filter(Boolean) : [] }))) : null;
  // with pictures the text only names them; plain is the card as text, sent instead when no picture goes out
  const got = await deps.deliver(contact, card, { kind: "match", match: p.id, for: h, other: p.kind === "pair" ? others[0] : null, hold: !how?.push, ...people ? { people, plain: withLead(await decorate(S, p, h, matchCard(p, h, text, zh, null, roles), zh)) } : {} });
  // shown only when it reached them: pushed, or kept on a web chat (shown with their next message); a card an IM thread
  // kept (the WeChat quota, a closed window) leaves them free to be suggested these people again (11-06)
  if (!how?.push || (got && !["held", "failed"].includes(got))) {
    await S.put({ [`seen:${h}`]: [...new Set([...sn, ...others])].slice(-300) });
    await shownAdd(S, p, h, dd.rec);
  }
  // in their own "viewed" as shown (person log, 11-25): only a card pushed that reached them; one held on a web chat counts
  // when matchInbox puts it in front of them. Written into the receiver's own log, nothing about them anywhere else
  if (how?.push && got && !["held", "failed"].includes(got)) await markShown(env, h, others, { kind: "pick", card: p.id, why: whyFor(p, h, others) }).catch(() => 0);
  if (deps.note) await deps.note(h, { kind: "match", text: card }).catch(() => {});
  return how?.why === "no_test" ? "held_no_test" : got || "held";
}
// The final dedup (11-05, the user: "虽然重新跑，但是之前给人推过、人家没有反馈的人，不要重复推…之前没推过的、新发起的再推";
// "jev最终去重"): every card passes it just before it is delivered or held (deliver: the job, the event room and its owners
// pass, 看更多). shownp2:<node>:<viewer> keeps everyone ever shown to that viewer in a card (a pair or a table, pushed or
// kept on a web chat, answered or not, of any age; a card an IM thread only kept does not count, 11-06) and their last cards (people and topic). Built on first use from what is there: the
// x: entries of every age whose card went out (p: status), and seen:<viewer>. A card whose people were all shown before
// is not sent; a table with someone new goes about the new ones; then Jev: is it, for this reader, substantially a
// repeat of a card they had (p >= DUP_P drops it; no answer within DUP_MS, the hard rule stands)
export const DEDUP = { P: 0.7, MS: 5000, CARDS: 12, KEEP: 3000 };
// held (11-06, the user: "只有真推到对方手上的才算「推过」…之前只是被排队了，这个不太好"): a card kept on an IM thread (the
// WeChat quota, a closed window) never reached them; a web chat's held card did count when it was kept (shownAdd), and
// the cards before shownp2 are read again without it
const NOT_SHOWN = new Set(["send", "wait", "quiet", "no-contact", "cap-total", "no-text", "dry", "dup", "seen", "self", "dropped", "held", "hold", "held_no_test", "failed"]);
// One person twice in a card (11-05, the user: "赶紧修复"): whom each member is, as data: the key itself, the bot a chat
// copy was merged into (alias:<k>, event-room.js mergeChat) and the contact each is reached at (roomc:<c_key>, ownerc:<h>;
// the reader's own contact too). A chat copy is also the bot its contact is bound to (deps.owner: the identity store,
// whichever of their contacts it is) and the bot built from its draft (deps.built; 11-05: austin's copy and ownerc:austin
// were not the same contact string, so the contact alone missed him). Two members who share any of it are one person:
// [a, b], else null
export async function selfIn(env, S, p, h, contact, deps = null) {
  const ms = p?.members || [];
  if (ms.length < 2) return null;
  const keys = await Promise.all(ms.map(async (x) => {
    const a = await S.get(`alias:${x}`).catch(() => null), xs = [x, ...a ? [a] : []];
    const cs = env?.RL ? await Promise.all(xs.map((y) => env.RL.get(isChatKey(y) ? `roomc:${y}` : `ownerc:${y}`).catch(() => null))) : [];
    if (x === h && contact) cs.push(contact);
    if (isChatKey(x) && deps) {
      const got = await Promise.all([...new Set(cs.filter(Boolean))].map((c) => deps.owner ? deps.owner(c).catch(() => null) : null).concat(deps.built ? [deps.built(x).catch(() => null)] : []));
      for (const y of got) if (y) xs.push(String(y).toLowerCase());
    }
    return new Set([...xs, ...cs.filter(Boolean)]);
  }));
  for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) if ([...keys[i]].some((k) => keys[j].has(k))) return [ms[i], ms[j]];
  return null;
}
// the self-suggestions already written (GET/POST /admin/eroom/selfpairs): every proposal of the node with one person
// twice (selfIn); dry (the default) lists them, else each is withdrawn quietly: every member's status "dropped", off the
// wait list, the open tables and each one's x: list (so it counts for no cap), nobody told; pk: stays, so it is never
// proposed again
export async function selfPairs(env, deps, node, o = {}) {
  const S = stateOf(env, deps), dry = o.dry !== false;
  const ps = Object.values(await deps.state.stList("p:") || {}).filter((p) => p?.id && Array.isArray(p.members) && p.members.length > 1 && (!node || p.node === node) && !p.dropped);
  const found = [];
  for (const p of ps) { const same = await selfIn(env, S, p, null, null, deps); if (same) found.push({ p, same }); }
  const out = found.map(({ p, same }) => ({ id: p.id, node: p.node, at: p.at || null, by: p.by || null, members: p.members, names: p.names || {}, status: { ...p.status || {} }, same }));
  // o.only === "copy" (11-05, the user: "只去掉聊天那份就行"): only the duplicate (the chat copy, else the second of the
  // two) leaves the card; a pair left with one person is withdrawn whole, a table goes on with the others
  if (!dry && found.length && o.only === "copy") {
    const put = {}, xs = new Map();
    for (const { p, same } of found) {
      const copy = same.find((x) => isChatKey(x)) || same[1], rest = p.members.filter((x) => x !== copy);
      const whole = rest.length < 2, n = p.node || node;
      put[`p:${p.id}`] = whole ? { ...p, status: Object.fromEntries(p.members.map((h) => [h, "dropped"])), dropped: { at: Date.now(), why: "self" } }
        : { ...p, members: rest, status: { ...p.status || {}, [copy]: "dropped" }, trimmed: [...p.trimmed || [], { h: copy, at: Date.now(), why: "self" }] };
      for (const h of whole ? p.members : [copy]) { const k = `x:${n}:${h}`; xs.set(k, [...xs.get(k) || [], p.id]); }
      const w = put[`wait:${n}`] || await S.get(`wait:${n}`);
      if (Array.isArray(w)) put[`wait:${n}`] = w.filter((x) => !(x?.id === p.id && (whole || x.h === copy)));
      if (whole) { const op = put[`open:${n}`] || await S.get(`open:${n}`); if (Array.isArray(op)) put[`open:${n}`] = op.filter((id) => id !== p.id); }
    }
    const xv = await S.many([...xs.keys()]);
    for (const [k, gone] of xs) put[k] = (xv.get(k) || []).filter((x) => !gone.includes(x?.id));
    const es = Object.entries(put);
    for (let i = 0; i < es.length; i += 100) await S.put(Object.fromEntries(es.slice(i, i + 100)));
    return { dry, node, only: "copy", found: out };
  }
  if (!dry && found.length) {
    const ids = new Set(found.map((x) => x.p.id)), put = {}, nodes = uniqOf(found.map((x) => x.p.node || node));
    for (const { p } of found) put[`p:${p.id}`] = { ...p, status: Object.fromEntries(p.members.map((h) => [h, "dropped"])), dropped: { at: Date.now(), why: "self" } };
    const xk = uniqOf(found.flatMap(({ p }) => p.members.map((h) => `x:${p.node || node}:${h}`))), xs = await S.many(xk);
    for (const k of xk) put[k] = (xs.get(k) || []).filter((x) => !ids.has(x?.id));
    for (const n of nodes) {
      const w = await S.get(`wait:${n}`), op = await S.get(`open:${n}`);
      if (Array.isArray(w)) put[`wait:${n}`] = w.filter((x) => !ids.has(x?.id));
      if (Array.isArray(op)) put[`open:${n}`] = op.filter((id) => !ids.has(id));
    }
    const es = Object.entries(put);
    for (let i = 0; i < es.length; i += 100) await S.put(Object.fromEntries(es.slice(i, i + 100)));
  }
  return { dry, node, found: out };
}
const uniqOf = (xs) => [...new Set(xs)];
// one handle off every card it is on (POST /admin/eroom/drop, 11-16: a bot built by mistake on a cut contact, quanquan2,
// was put on two tables and a group before anyone saw them; the user: "不要影响真实用户"): a pair is withdrawn whole, a
// table or group goes on with the others; o.whole (true, or a list of ids): those cards are withdrawn whole too (a table
// whose cards were written with this person in them); off the wait, open and x: lists; nobody is told. dry (the default) only lists
export async function dropMember(env, deps, node, h, o = {}) {
  const S = stateOf(env, deps), dry = o.dry !== false;
  h = String(h || "").toLowerCase();
  const ps = Object.values(await deps.state.stList("p:") || {}).filter((p) => p?.id && Array.isArray(p.members) && p.members.includes(h) && (!node || p.node === node) && !p.dropped);
  const all = (p) => p.members.length - 1 < 2 || o.whole === true || Array.isArray(o.whole) && o.whole.includes(p.id);
  const out = ps.map((p) => ({ id: p.id, node: p.node, members: p.members, status: { ...p.status || {} }, whole: all(p) }));
  if (dry || !ps.length) return { dry, node, handle: h, found: out };
  const put = {}, xs = new Map();
  for (const p of ps) {
    const rest = p.members.filter((x) => x !== h), whole = all(p), n = p.node || node;
    put[`p:${p.id}`] = whole ? { ...p, status: Object.fromEntries(p.members.map((x) => [x, "dropped"])), dropped: { at: Date.now(), why: "removed" } }
      : { ...p, members: rest, status: { ...p.status || {}, [h]: "dropped" }, trimmed: [...p.trimmed || [], { h, at: Date.now(), why: "removed" }] };
    for (const x of whole ? p.members : [h]) { const k = `x:${n}:${x}`; xs.set(k, [...xs.get(k) || [], p.id]); }
    const w = put[`wait:${n}`] || await S.get(`wait:${n}`);
    if (Array.isArray(w)) put[`wait:${n}`] = w.filter((x) => !(x?.id === p.id && (whole || x.h === h)));
    if (whole) { const op = put[`open:${n}`] || await S.get(`open:${n}`); if (Array.isArray(op)) put[`open:${n}`] = op.filter((id) => id !== p.id); }
  }
  const xv = await S.many([...xs.keys()]);
  for (const [k, gone] of xs) put[k] = (xv.get(k) || []).filter((x) => !gone.includes(x?.id));
  const es = Object.entries(put);
  for (let i = 0; i < es.length; i += 100) await S.put(Object.fromEntries(es.slice(i, i + 100)));
  return { dry, node, handle: h, found: out };
}
// web: the reader is on a web chat, where a held card is shown with their next message (it counts); else it does not
export async function shownOf(S, node, h, exclude = null, save = true, web = false) {
  const k = `shownp2:${node}:${h}`, have = await S.get(k);
  if (have?.hs) return have;
  // only cards that reached them (shownp2, 11-06): seen:<h> also held what was only kept, so it is not read here
  const hs = new Set(), cards = [];
  const xs = (await S.get(`x:${node}:${h}`) || []).filter((x) => x && x.id && x.id !== exclude);
  const ps = await S.many(xs.map((x) => `p:${x.id}`));
  for (const x of xs) {
    const p = ps.get(`p:${x.id}`), st = p?.status?.[h];
    // a card written but never shown to them (waiting, quiet, the turn still sending) is not theirs yet
    if (p && (st == null || (NOT_SHOWN.has(st) && !(web && st === "held"))) && !await S.get(`a:${x.id}:${h}`)) continue;
    const w = p ? p.members.filter((o) => o !== h) : x.w || [];
    for (const o of w) hs.add(o);
    cards.push({ id: x.id, who: w.map((o) => p?.names?.[o] || o), topic: String(p?.topic || "").slice(0, 160), at: x.at || p?.at || 0 });
  }
  const rec = { hs: [...hs].slice(-DEDUP.KEEP), cards: cards.sort((a, b) => a.at - b.at).slice(-DEDUP.CARDS), at: Date.now(), backfill: true };
  if (save) await S.put({ [k]: rec });
  return rec;
}
async function shownAdd(S, p, h, rec) {
  const k = `shownp2:${p.node || ""}:${h}`, cur = await S.get(k) || rec || { hs: [], cards: [] }, w = p.members.filter((o) => o !== h);
  await S.put({ [k]: { ...cur, hs: [...new Set([...cur.hs || [], ...w])].slice(-DEDUP.KEEP), cards: [...(cur.cards || []).filter((c) => c.id !== p.id), { id: p.id, who: w.map((o) => p.names?.[o] || o), topic: String(p.topic || "").slice(0, 160), at: Date.now() }].slice(-DEDUP.CARDS), at: Date.now() } });
}
export async function finalDedup(env, deps, S, p, h, zh, web = false) {
  const rec = await shownOf(S, p.node || "", h, p.id, true, web), was = new Set(rec.hs || []);
  // one person under two keys (a bot and the chat copy merged into it, event-room.js mergeChat): shown as one
  const others = p.members.filter((o) => o !== h), al = new Map(await Promise.all(others.map(async (o) => [o, [await S.get(`alias:${o}`).catch(() => null), ...await S.get(`aliases:${o}`).catch(() => null) || []].filter(Boolean)])));
  const shownTo = (o) => was.has(o) || al.get(o).some((x) => was.has(x));
  const fresh = others.filter((o) => !shownTo(o)), known = others.filter(shownTo);
  const nm = (x) => p.names?.[x] || x, viewer = nm(h);
  const drop = async (why, prior) => { if (deps.pulse) await Promise.resolve(deps.pulse({ kind: "room", node: p.node, text: `去重：没发给 ${viewer}（之前推过 ${prior}）`, dedup: why, id: p.id })).catch(() => {}); return { drop: why, fresh, known, rec }; };
  if (!fresh.length) return drop("shown", known.map(nm).join("、"));
  // Jev last: the reader's earlier cards against this one
  if (deps.decide && (rec.cards || []).length) {
    const q = { repeat: { type: "noul", instructions: `Is this new suggestion card, for ${viewer}, substantially a repeat of a card they were already shown (the same people, or people of the same kind for the same reason and topic)?`, criteria: { true: "It brings them nothing new: the same people, or the same kind of person for the same reason as an earlier card.", false: "It brings someone or something they were not shown before." } } };
    const state = { reader: viewer, earlier_cards: rec.cards.map((c) => ({ people: c.who, topic: c.topic })), new_card: { people: fresh.map((o) => [nm(o), p.affs?.[o]].filter(Boolean).join(" · ")), already_known_on_it: known.map(nm), topic: String(p.topic || "").slice(0, 200), text: String(p.texts?.[h] || "").slice(0, 600) } };
    const r = await Promise.race([deps.decide(state, q).catch(() => null), new Promise((res) => setTimeout(() => res(null), +(env?.DEDUP_MS || DEDUP.MS)))]);
    const pr = r?.answers?.repeat?.noul;
    if (typeof pr === "number" && pr >= DEDUP.P) return drop("jev", rec.cards.slice(-3).map((c) => c.who.join("、")).join("；"));
  }
  return { drop: null, fresh, known, rec };
}
// "N more": the line under what was shown, when more wait (SHOW)
export const moreLine = (n, zh) => zh ? `还有 ${n} 条推荐，回「看更多」就发给你。` : `${n} more suggestion${n === 1 ? "" : "s"}: reply "more" to see them.`;
// whoever of hs has suggestions waiting and was not told since their last "more": one line each (morehint:<h>), with a
// "看更多" button where the channel has one (pend.kind "more")
// (only for whoever was held back by SHOW, never by a day limit of their own)
export async function moreHint(deps, S, node, hs, contactOf, zhOf, show = MATCH.SHOW) {
  const wait = await S.get(`wait:${node}`) || [], out = [];
  for (const h of [...new Set(hs)]) {
    const n = wait.filter((w) => w.h === h).length;
    const mh = +(await S.get(`morehint:${h}`) || 0);
    if (!n || (mh && today(mh) === today()) || +(await S.get(shownKey(h)) || 0) < show) continue;
    const c = await contactOf(h);
    if (!c) continue;
    const how = await reachOf(deps, c), zh = await zhOf(h);
    await deps.deliver(c, moreLine(n, zh), { kind: "more", for: h, n, zh, hold: !how?.push });
    await S.put({ [`morehint:${h}`]: Date.now() });
    out.push(h);
  }
  return out;
}
// "看更多" (the harness's show_more): the next SHOW suggestions waiting for h go out, oldest first; on WeChat customer
// service (a few messages per reply) as one message; still more waiting, the line saying how many ends it
// only: the ids they picked from the pace's text list (pace.js), just those
// o.n: at most this many; o.quiet: the pace's quiet card (paceQuiet), nothing said about the rest and no count touched
export async function releaseMore(env, deps, node, h, contact, zh, prefs = {}, only = null, o = {}) {
  const S = stateOf(env, deps), C = { ...MATCH, ...deps.limits || {} }, now = Date.now();
  const pick = Array.isArray(only) && only.length ? new Set(only.map(String)) : null, show = o.n || (pick ? Math.min(pick.size, PACE.LIST_MAX) : +(env.MATCH_SHOW || C.SHOW));
  const key = (w) => `${w.id}|${w.h}`;
  let mine = (await S.get(`wait:${node}`) || []).filter((w) => w.h === h && now - w.at <= C.WAIT_TTL && (!pick || pick.has(String(w.id))));
  // people who wrote today first, someone saying yes before them (waitOrder); was oldest first
  { const ps = await S.many([...new Set(mine.map((w) => `p:${w.id}`))]), alive = await aliveOf(deps, [...ps.values()].flatMap((p) => p?.members || []), now);
    const xs = await Promise.all(mine.map(async (w) => { const p = ps.get(`p:${w.id}`); return { w, p, at: w.at, yes: !!p && (await Promise.all(p.members.filter((x) => x !== h).map((x) => S.get(`a:${p.id}:${x}`)))).some((a) => a === "yes") }; }));
    mine = waitOrder(xs, h, alive, now, await reachNowOf(deps, [...ps.values()].flatMap((p) => p?.members || []), now)).map((x) => x.w); }
  const how = await reachOf(deps, contact), bundle = !!how?.push && how.ch === "wxkf", cards = [], done = new Set(), offH = await S.get(`off:${h}`) || {};
  // (11-25, PR #76) The cards of the one WeChat message were marked as seen and shown, given the channel as their
  // status and taken off the wait list while the message was still being put together, and what the send said was not
  // read: a message that never went left its cards counted as shown and waiting nowhere. Now what writing a card
  // records (seen:<h>, shownp2, deliverOne) is kept aside in `later` while the message is put together, so two cards of
  // it still never bring the same person, and is written only when the message reached them; a message their thread
  // kept ("held": the quota, a closed window) is theirs to see later but not shown, as a single card's is; one that
  // failed leaves every card of it waiting as it was.
  const later = new Map();
  const SL = !bundle ? S : {
    async many(keys) { const out = await S.many(keys.filter((k) => !later.has(k))); for (const k of keys) if (later.get(k) != null) out.set(k, later.get(k)); return out; },
    get: async (k) => later.has(k) ? later.get(k) : S.get(k),
    put: async (x) => { for (const [k, v] of Object.entries(x)) later.set(k, v); },
  };
  let sent = 0;
  for (const w of mine) {
    if (sent >= show) break;
    done.add(key(w));
    const p = await S.get(`p:${w.id}`);
    // a card held while they had no chat goes as one waiting for room does (11-05: "看更多" dropped @yipeng's 14 held cards)
    if (!p || !["wait", "hold"].includes(p.status?.[h]) || await S.get(`a:${p.id}:${h}`) || p.members.some((x) => x !== h && offH[x])) continue;
    const got = await deliver(env, deps, SL, p, h, contact, p.texts?.[h] || "", zh, prefs, bundle ? { collect: cards } : {});
    // written into the one message, not sent yet: its status is what the message's send says (below)
    if (bundle && cards.some((c) => c.id === p.id)) { sent++; continue; }
    p.status[h] = got;
    await S.put({ [`p:${p.id}`]: p });
    if (!["seen", "no-text", "dup", "self"].includes(p.status[h])) sent++;
  }
  const left = mine.filter((w) => !done.has(key(w))).length;
  const tell = o.quiet ? 0 : left;
  let back = 0, err = null;
  if (bundle && cards.length) {
    const last = cards[cards.length - 1];
    let got = null;
    try { got = await deps.deliver(contact, [...cards.map((c) => c.text), tell ? moreLine(tell, zh) : ""].filter(Boolean).join("\n\n"), { kind: "match", match: last.id, for: h, other: last.other, bundle: cards.map((c) => ({ match: c.id, text: c.text, who: c.who })), ...tell ? { more: tell, zh } : {} }); }
    catch (e) { err = e; }
    if (got && got !== "failed") {
      // it reached them: now they have seen these people; kept by their thread, only the status says so
      if (!NOT_SHOWN.has(got) && later.size) await S.put(Object.fromEntries(later));
      for (const c of cards) { const p = await S.get(`p:${c.id}`); if (p) await S.put({ [`p:${c.id}`]: { ...p, status: { ...p.status, [h]: got } } }); }
    } else {
      // it did not go: the cards stay on the wait list with the status they had, for the next 看更多
      for (const c of cards) done.delete(key({ id: c.id, h }));
      back = cards.length; sent -= back;
    }
  }
  const waitNow = await S.get(`wait:${node}`) || [];
  await S.put({ [`wait:${node}`]: waitNow.filter((w) => !done.has(key(w))), ...o.quiet ? {} : { [shownKey(h, now)]: sent, [`morehint:${h}`]: left + back ? now : 0 } });
  if (err) throw err;
  if (!(bundle && cards.length) && tell) await deps.deliver(contact, moreLine(left, zh), { kind: "more", for: h, n: left, zh, hold: !how?.push });
  return { sent, left: left + back };
}
// the pace's quiet card for cards already waiting (pace.js, 11-09, the user: proposals for the day's joiners reached
// nobody, "这种也不发？"): whoever has cards on the wait list, a chat that is pushed to, and room for a quiet card gets the
// first of them in releaseMore's order; the rest wait for their next message as before
export async function paceQuiet(env, deps, S, node, C = MATCH, now = Date.now()) {
  const hs = [...new Set((await S.get(`wait:${node}`) || []).filter((w) => now - w.at <= C.WAIT_TTL).map((w) => w.h))], out = {};
  if (!hs.length) return out;
  const cs = await contactsOf(env, hs).catch(() => new Map());
  for (const h of hs) {
    const c = cs.get(h);
    if (!c || !(await reachOf(deps, c))?.push) continue;
    const prefs = await env.RL.get(`prefs:${h}`, "json").catch(() => null) || {};
    if (prefs.reach === "quiet") continue;
    if (await paceRoom(S, h, now, async () => (await aliveOf(deps, [h], now)).get(h) || 0) < 1) continue;
    const zh = deps.zhOf ? await deps.zhOf(h).catch(() => true) : true;
    const r = await releaseMore(env, deps, node, h, c, zh, prefs, null, { n: 1, quiet: true }).catch((e) => ({ error: String(e?.message || e).slice(0, 120) }));
    if (r?.sent) await paceTake(S, h, r.sent, now);
    out[h] = r?.error || r?.sent || 0;
  }
  return out;
}
// the cards waiting for h as the pace's text list names them (pace.js): open, not answered, nobody on them they said no
// to, oldest first; {items (at most PACE.LIST_MAX), more}
export async function paceWaiting(env, deps, node, h) {
  const S = stateOf(env, deps), C = { ...MATCH, ...deps.limits || {} }, now = Date.now();
  const mine = (await S.get(`wait:${node}`) || []).filter((w) => w.h === h && now - w.at <= C.WAIT_TTL).sort((a, b) => a.at - b.at);
  const offH = await S.get(`off:${h}`) || {}, items = [], ids = new Set();
  for (const w of mine) {
    if (ids.has(w.id)) continue;
    const p = await S.get(`p:${w.id}`);
    if (!p || !["wait", "hold"].includes(p.status?.[h]) || await S.get(`a:${p.id}:${h}`) || p.members.some((x) => x !== h && offH[x])) continue;
    ids.add(w.id);
    items.push(paceItem(p, h));
  }
  return { items: items.slice(0, PACE.LIST_MAX), more: Math.max(0, items.length - PACE.LIST_MAX) };
}
// the yes cards of today's pool (11-06): for each one here today, the cards someone on them already said yes to that they
// have not seen (held, kept, waiting), no preset on them, sent through rebundle on any channel, at most 8 a person; each
// card tried once (yesp:<id>:<h>), so a card held again (a WeChat quota) is not sent every run
export async function yesFirst(env, deps, S, node, hs, C = MATCH) {
  const out = {}, cs = await contactsOf(env, hs).catch(() => new Map());
  for (const h of hs) {
    const c = cs.get(h); if (!c) continue;
    const xs = openOf(await S.get(`x:${node}:${h}`), Date.now(), C.OPEN_DAYS), fresh = [];
    for (const x of xs) if (!await S.get(`yesp:${x.id}:${h}`)) fresh.push(x.id);
    if (!fresh.length) continue;
    const zh = deps.zhOf ? await deps.zhOf(h).catch(() => true) : true, prefs = await env.RL.get(`prefs:${h}`, "json").catch(() => null) || {};
    // within the pace's first batch (pace.js): after it, these wait for the text list too
    const room = Math.min(8, await paceRoom(S, h, Date.now(), async () => (await aliveOf(deps, [h])).get(h) || 0));
    if (!room) continue;
    const r = await rebundle(env, deps, node, h, c, zh, prefs, room, true, { strong: true }).catch(() => null);
    if (r?.ids?.length) { out[h] = r.ids.length; await paceTake(S, h, r.ids.length); await S.put(Object.fromEntries(r.ids.map((id) => [`yesp:${id}:${h}`, Date.now()]))); }
  }
  return out;
}
// WeChat customer service backlog in the new rhythm (11-05, the user: "把后面的卡片按照这个拼接逻辑重新生成一遍，如果
// 用户打开，后面也按这个节奏收"): h's cards not answered and not shown on their chat (held while the window was closed,
// waiting behind SHOW, kept for no chat), someone on it saying yes first, then the ones meant to be pushed, then the
// newest; at most max sent again (deliver, o.again), which on WeChat puts them in the thread's batch (text + pictures)
// any: on any channel (11-05: a speaker's link, their cards brought to the app they moved to)
// o.strong (11-06 morning, the user: "只发这种真的能匹配到、且绝对对有意愿的，那些预置的人基本上就不要再推了"): only the
// cards someone on them already said yes to, none with someone preset on it; o.dry: only how many would go, nothing sent
export async function rebundle(env, deps, node, h, contact, zh, prefs = {}, max = 16, any = false, o = {}) {
  const S = stateOf(env, deps), C = { ...MATCH, ...deps.limits || {} }, now = Date.now();
  const how = await reachOf(deps, contact);
  if (!how?.push || (how.ch !== "wxkf" && !any)) return { sent: 0, left: 0, why: "not wechat" };
  const xs = openOf(await S.get(`x:${node}:${h}`), now, C.OPEN_DAYS), offH = await S.get(`off:${h}`) || {};
  const ps = await S.many([...new Set(xs.map((x) => x.id))].map((id) => `p:${id}`)), cand = [];
  for (const p of ps.values()) {
    const st = p?.status?.[h];
    if (!p || !["held", "hold", "wait"].includes(st) || await S.get(`a:${p.id}:${h}`) || p.members.some((x) => x !== h && offH[x])) continue;
    const yes = (await Promise.all(p.members.filter((x) => x !== h).map((x) => S.get(`a:${p.id}:${x}`)))).some((a) => a === "yes");
    if (o.strong && (!yes || deps.preset && (await Promise.all(p.members.filter((x) => x !== h).map((x) => deps.preset(x).catch(() => false)))).some(Boolean))) continue;
    cand.push({ p, rank: (yes ? 2 : 0) + (st === "held" ? 1 : 0), at: +p.at || 0 });
  }
  cand.sort((a, b) => b.rank - a.rank || b.at - a.at);
  if (o.dry) return { sent: 0, left: cand.length, would: Math.min(max, cand.length) };
  let sent = 0;
  const done = new Set();
  for (const { p } of cand.slice(0, max)) {
    p.status[h] = await deliver(env, deps, S, p, h, contact, p.texts?.[h] || "", zh, prefs, { again: true });
    await S.put({ [`p:${p.id}`]: p });
    done.add(`${p.id}|${h}`);
    if (!["seen", "no-text", "self"].includes(p.status[h])) sent++;
  }
  if (done.size) { const w = await S.get(`wait:${node}`) || []; await S.put({ [`wait:${node}`]: w.filter((x) => !done.has(`${x.id}|${x.h}`)) }); }
  return { sent, left: Math.max(0, cand.length - done.size), ids: [...done].map((k) => k.split("|")[0]) };
}
// where a card for this contact goes, as its thread says ({ch, push, why}); without deps.reach (tests), held
async function reachOf(deps, contact) {
  return contact && deps.reach ? await deps.reach(contact).catch(() => null) : null;
}
async function routeOf(deps, contact) {
  const how = await reachOf(deps, contact);
  return how?.push ? `push:${how.ch}` : how?.why === "no_test" ? "held_no_test" : "held";
}

// ---------- on the person's thread ----------

const live7 = (x) => Date.now() - x.at < 7 * 864e5;
// a suggestion held for them: kept so "有人找我吗" can show it again until it is answered
export async function matchHeld(st, pend, text) {
  const cur = (await st.get("match:pending") || []).filter((x) => x.id !== pend.match && live7(x));
  cur.push({ id: pend.match, for: pend.for, text, at: Date.now() });
  await st.put("match:pending", cur.slice(-10));
}
// names on a card, for answers in words
const cardPeople = (p, h) => p.members.filter((x) => x !== h).map((o) => ({ h: o, name: p.names?.[o] || o }));
const shortNames = (p, h, zh = true) => cardPeople(p, h).map((x) => x.name).join(zh ? "、" : ", ");
// with several cards out: how to answer them, and which one a bare number answers. shown: the ids this reply shows, in
// order: a bare number answers the last of them, and the open cards it does not show are named (round 5: "有 2 条推荐"
// under one card, the other a table shown once hours before, and "the last one" named the card shown first). A card
// put off ("later") is not counted unless this reply shows it.
export async function matchHint(env, deps, st, zh, shown = null, more = 0) {
  const cur = (await st.get("match:pending") || []).filter((x) => live7(x) && (!x.later || !!shown?.includes(x.id)));
  if (cur.length < 2) return null;
  const S = stateOf(env, deps), names = async (x) => { const p = await S.get(`p:${x.id}`); return p ? shortNames(p, x.for, zh) : ""; };
  const n = (shown?.length && cur.find((x) => x.id === shown[shown.length - 1])) || cur[cur.length - 1];
  const who = await names(n), rest = shown ? (await Promise.all(cur.filter((x) => !shown.includes(x.id)).map(names))).filter(Boolean) : [];
  const all = more > 0 ? zh ? `想全部看一遍，随时问我。` : ` Ask me any time to see them all.` : "";
  return zh ? `有 ${cur.length} 条推荐在等你回${rest.length ? `，上面没再列的：${rest.join("；")}` : ""}。可以一句话回几条，说清是哪位、想不想认识就行。${all}`
    : `${cur.length} suggestions are waiting${rest.length ? `; not shown again here: ${rest.join("; ")}` : ""}. Answer several at once by name with "meet", "no" or "later". A bare 1, 2 or 3 answers the last one${who ? ` (${who})` : ""}.${all}`;
}
// held cards as they go out now: with who already said yes, and who joined since
export async function matchDecorate(env, deps, items, zh) {
  const S = stateOf(env, deps), out = new Map();
  for (const x of items) {
    if (!x.match) continue;
    const p = await S.get(`p:${x.match}`);
    if (p) out.set(x.match, await decorate(S, p, x.for, x.text, zh));
  }
  return out;
}
// A card is kept in the language it was written in, and it may not be the one its reader chats in (staging 11-02: the
// job and the thread took the page's language setting for theirs). Shown, it is in theirs: the frame (who is on it, how
// to answer) by rule, with the people the card named; the text, when it is in the other language, by one fast-model
// call that keeps names as written (about 300 tokens in and out, once: the card is kept as shown). Lines of news baked
// in when it went out are left for decorate to say again. null: it is in their language already, or it could not be put.
const ZH_HEAD = /^(?:可能值得认识|可以凑一桌聊|你们三位可以一起聊|你可能会想认识)：/;
const NEWS_LINE = /已经说想认识你|already said yes to you|^又加入了：|^Since joined: /;
export async function cardIn(deps, p, x, zh) {
  const t = String(x.text || ""), i = t.indexOf("\n"), j = t.lastIndexOf("\n\n");
  if (ZH_HEAD.test(t) === !!zh || i < 0 || j <= i) return null;
  let body = t.slice(i + 1, j).split("\n").filter((l) => !NEWS_LINE.test(l)).join("\n").trim();
  const names = Object.values(p.names || {});
  if (!body) return null;
  if (wrongLang(body, zh, names)) {
    if (!deps.fast) return null;
    let tr = "";
    for (let k = 0; k < 2 && (!tr || taEn(tr, zh)); k++) {
      const raw = await deps.fast([{ role: "system", content: `Translate this short introduction into ${zh ? "简体中文" : "English"}. It speaks to its reader as ${zh ? "你" : "you"}. Keep every name and @handle exactly as written.${zh ? "" : " TA is Chinese for he or she: write the person's name or they, never TA."} Output only the translation.` }, { role: "user", content: body }], 700);
      tr = String(raw || "").trim();
    }
    if (!tr || wrongLang(tr, zh, names) || taEn(tr, zh)) return null;
    body = zh ? zhPunct(tr) : tr;
  }
  const on = p.members.filter((o) => o !== x.for && namedIn(t, p, o));
  return matchCard({ ...p, members: [x.for, ...on.length ? on : p.members.filter((o) => o !== x.for)] }, x.for, body, zh);
}
// A card on its reader's thread written again by the job (5c.): the text between its first line (who is on it) and its
// last paragraph (how to answer) replaced, or the card taken off (body null) with what would show it or answer it.
// false: it was not there any more (answered, aged out).
export async function matchRetext(st, id, body) {
  const list = await st.get("match:pending") || [], x = list.find((y) => y.id === id);
  if (!x) return false;
  if (body == null) {
    await st.put("match:pending", list.filter((y) => y.id !== id));
    const b = await st.get("conn:inbox") || [];
    if (b.some((y) => y.match === id)) await st.put("conn:inbox", b.filter((y) => y.match !== id));
    const l = await st.get("conn:last");
    if (l?.kind === "match" && l.match === id) await st.delete("conn:last");
    return true;
  }
  const t = String(x.text || ""), i = t.indexOf("\n"), j = t.lastIndexOf("\n\n");
  await st.put("match:pending", list.map((y) => y.id === id ? { ...y, text: i > 0 && j > i ? `${t.slice(0, i)}\n${body}${t.slice(j)}` : body } : y));
  return true;
}
// a table that grew since they saw it: someone on it now who was not on what they were shown (sm, kept when shown; a card
// shown before sm was kept names each person on it as @handle)
const grew = (p, x) => p.members.some((o) => o !== x.for && !(x.sm ? x.sm.includes(o) : namedIn(x.text, p, o)));
// The cards on someone's thread as connTurn shows them with their message, once per message (11-02, round 5): what was
// held for them (new cards, and news on one they saw: someone on it said yes, matchAnswer), every open card when they
// ask ("有人想认识我吗", "any intros for me"), and a table that grew since they saw it. Each goes out decorated (who said
// yes, who joined), in the order they came; then one line for them all (matchHint), and the last one shown is what a
// bare number answers. Round 5 had that line twice in one reply (the held cards' and "有人找我吗"'s), naming the card
// shown first as "the last", and tables counted but not shown. A card put off ("later") comes back when they ask or
// when someone on it said yes. held: the inbox items with a match; keepLast: a knock card is what a bare number answers;
// ownHint: the line is returned, not said (connTurn drops it when the same message answers cards: matchLeft's says it).
// first: the cards shown here for the first time, which this message cannot be answering; one shown again (it grew, news,
// asked) was seen before and may be (staging 11-02: "那桌我也去" came with the grown table shown again, and went to search).
// At most INBOX_CAP cards go out with one message (round 6, 11-03: "看看有啥新消息" got five cards, a knock, a bot's words and
// an IM nudge in one reply): those someone on them said yes to, then the newest; the hint under them names the rest and
// says how to see them all. Asked for them ("有人找我吗", all), every open card is shown as before.
export const INBOX_CAP = 3;
export async function matchInbox(env, deps, st, held, zh, say, { all = false, keepLast = false, ownHint = false } = {}) {
  const list = await st.get("match:pending") || [], cur = list.filter(live7), shown = [];
  if (!cur.length) return { shown: new Set(), first: new Set(), last: null };
  const S = stateOf(env, deps), fresh = new Set(held.filter((x) => x.match && !x.news).map((x) => x.match)), news = new Set(held.filter((x) => x.news).map((x) => x.match));
  const ps = await S.many(cur.map((x) => `p:${x.id}`)), upd = new Map(), go = [], cand = [];
  for (const x of cur) {
    const p = ps.get(`p:${x.id}`) || await S.get(`p:${x.id}`);
    if (!p || !(all || fresh.has(x.id) || news.has(x.id) || (!x.later && grew(p, x)))) continue;
    cand.push({ x, p, yes: await cardNews(S, p, x.for, zh) });
  }
  const pick = new Set([...cand].sort((a, b) => (b.yes.length > 0) - (a.yes.length > 0) || (b.x.at || 0) - (a.x.at || 0)).slice(0, all ? cand.length : INBOX_CAP).map((c) => c.x.id));
  const more = cand.length - pick.size;
  for (const { x, p, yes } of cand.filter((c) => pick.has(c.x.id))) {
    const re = await cardIn(deps, p, x, zh).catch((e) => (projectLog.error("card language", 1745, e), null));
    go.push({ x, p, text: await decorate(S, p, x.for, re || x.text, zh, yes), yes: yes.length > 0 });
    const { later: _l, ...y } = x;
    upd.set(x.id, { ...y, sm: p.members, ...re ? { text: re } : {} });
  }
  if (!go.length) return { shown: new Set(), first: new Set(), last: null };
  // a card someone on it already said yes to goes last: it says "回 1 就接通", and a bare number answers the last one
  // (staging, 11-02: Sebastian's yes on the table came second of four, and 1 would have answered Kenji)
  for (const g of [...go.filter((g) => !g.yes), ...go.filter((g) => g.yes)]) { say(g.text); shown.push(g.x.id); }
  // the held cards now in front of them: their own "viewed" as shown (person log), the cards' people but themselves, in one
  // write per receiver (it is on the reply's path)
  const shownTo = new Map();
  for (const g of go) { const was = shownTo.get(g.x.for), them = g.p.members.filter((m) => m !== g.x.for); shownTo.set(g.x.for, { who: [...new Set([...was?.who || [], ...them])], cards: [...was?.cards || [], g.x.id], why: { ...was?.why || {}, ...whyFor(g.p, g.x.for, them) } }); }
  await Promise.all([...shownTo].map(([to, v]) => markShown(env, to, v.who, { kind: "pick", cards: v.cards, why: v.why }).catch(() => 0)));
  await st.put("match:pending", list.map((x) => upd.get(x.id) || x));
  const hint = await matchHint(env, deps, st, zh, shown, more);
  if (hint && !ownHint) say(hint);
  const n = cur.find((x) => x.id === shown[shown.length - 1]), last = keepLast ? null : { kind: "match", match: n.id, for: n.for, at: Date.now() };
  if (last) await st.put("conn:last", last);
  return { shown: new Set(shown), first: new Set(shown.filter((id) => fresh.has(id))), last, hint };
}

// Answers in words on the cards waiting ("高屿那个先不了", "林舟想认识，季春也可以", "dana 想认识，阿柚以后再说"):
// rules for short plain answers that name people on the cards; anything else naming them goes to a model; a message
// that names nobody on a card is not an answer (null).
const ACTS = [["later", /以后再说|再说吧?|稍后|先放着|回头再|下次再|later|maybe later/i], ["no", /不了|不用|不要|不想|算了|跳过|pass\b|\bno\b|not now|skip/i], ["yes", /想认识|可以|也行|^行|行$|好的?|好啊|要|见见|认识一下|加入|参加|我去|算我一个|\byes\b|\bok\b|sure|meet|join|happy to|count me in|i'?m in|sounds good|love to|keen/i]];
const ALL = /都|全部|所有|两位|三位|both|all of them|everyone/i;
const QUESTION = /[?？]|吗|什么|怎么|为什么|哪|谁|多少|\bwhat\b|\bwho\b|\bhow\b|\bwhy\b/i;
// "the table" names everyone on the one table card waiting (round 5: "happy to join the table" answered nothing)
const TABLE = /那桌|这桌|一桌|饭局|圆桌|小组|the table|that table|the group|the circle|the dinner/i;
// a clause that only names people takes the act of the clause before it when that one said the act first ("meet A and B,
// skip C": round 5 recorded B as a no with C) or when it says so itself ("and Clemens too")
const ALSO = /\btoo\b|\balso\b|\bas well\b|也/i;
// "其他几位以后再说", "the rest later": everyone on the cards the message has not named (staging 11-02: "那桌我加入，其他几位
// 先以后再说" put the table off, the clause naming nobody taking the people of the one before it)
const REST = /其他|其余|别的|剩下|另外几|the rest|the others|other ones|everyone else/i;
export function parseAnswers(text, cards) {
  const s = String(text || "").trim(), low = s.toLowerCase();
  const people = [];
  for (const c of cards) for (const x of c.people) {
    const keys = [x.h, x.name, ...String(x.name).split(/\s+/).filter((w) => /^[a-z]{3,}$/i.test(w))].map((k) => String(k).toLowerCase()).filter((k) => k.length >= 2);
    people.push({ card: c.id, h: x.h, keys, group: !!c.group });
  }
  const tables = [...new Set(people.filter((x) => x.group).map((x) => x.card))];
  const onTable = (lc) => TABLE.test(lc) && tables.length === 1 ? people.filter((x) => x.card === tables[0]) : [];
  const named = people.filter((x) => x.keys.some((k) => low.includes(k)));
  const allWord = ALL.test(s), tableWord = TABLE.test(s);
  if (!named.length && !allWord && !tableWord) return null;
  if (QUESTION.test(s) || s.length > 80 || (tableWord && tables.length !== 1)) return { ambiguous: true };
  const where = (lc, x) => Math.min(Infinity, ...x.keys.map((k) => lc.indexOf(k)).filter((i) => i >= 0));
  const out = [];
  let carry = [], prev = null;
  for (const clause of s.split(/[，,。；;\n]|[.!！](?=\s|$)|\s+(?:and|but)\s+|但是?|不过/).map((x) => x.trim()).filter(Boolean)) {
    const lc = clause.toLowerCase(), tb = onTable(lc);
    const here = [...people.filter((x) => !tb.includes(x) && x.keys.some((k) => lc.includes(k))), ...tb];
    const hit = ACTS.map(([a, re]) => [a, clause.search(re)]).find(([, i]) => i >= 0), act = hit ? hit[0] : null;
    if (here.length && !act) {
      if (prev && !carry.length && (prev.first || ALSO.test(clause))) prev.who.push(...here);
      else carry.push(...here);
      continue;
    }
    if (!act) continue;
    let who = [...carry, ...here];
    if (!who.length && REST.test(clause)) who = people.filter((x) => !out.some((o) => o.who.includes(x)));
    if (!who.length && ALL.test(clause)) who = people;
    // an act naming nobody repeats the one before it ("林舟，想认识，也可以"); another act there is the model's to read
    if (!who.length && carry.length === 0 && out.length) { if (out[out.length - 1].act !== act) return { ambiguous: true }; who = [...out[out.length - 1].who]; }
    if (!who.length) continue;
    const at = here.length ? Math.min(...here.map((x) => tb.includes(x) ? lc.search(TABLE) : where(lc, x))) : -1;
    prev = { act, who, first: !carry.length && here.length > 0 && hit[1] < at };
    out.push(prev);
    carry = [];
  }
  if (carry.length || !out.length) return { ambiguous: true };
  const by = new Map();
  for (const { act, who } of out) for (const x of who) by.set(`${x.card}|${x.h}`, { card: x.card, h: x.h, act });
  return { answers: [...by.values()] };
}
// a short yes and nothing else ("好啊", "sure"), right after a card was shown (round 5: it went to people search and the
// card stayed open): a yes to it when it is the one card open; with several, which one is asked
export const LOOSE_YES = /^(?:好+[啊呀吧哒嘞的]?|可以+[啊呀吧的]?|行+[啊呀吧]?|没问题|当然|ok+(?:ay)?|sure|yes+|yep|yeah|yup|sounds good|great|let'?s do it|why not|go ahead|definitely|of course)[\s!！.。~～]*$/i;

// the cards open on a thread, each with the people still to answer on it (the harness's state and answer_cards, 11-03)
export async function openCards(env, deps, thread) {
  const st = thread.ctx.storage, S = stateOf(env, deps), cards = [];
  let dir = null;
  for (const x of (await st.get("match:pending") || []).filter(live7)) {
    const p = await S.get(`p:${x.id}`);
    if (!p) continue;
    if (!p.names) { dir = dir || new Map((await env.RL.get("dir", "json").catch(() => null) || []).map((e) => [e.handle, e.name])); p.names = Object.fromEntries(p.members.map((h) => [h, dir.get(h) || h])); }
    cards.push({ id: x.id, for: x.for, at: x.at, later: !!x.later, group: p.kind !== "pair", people: cardPeople(p, x.for).filter((y) => !(x.done || []).includes(y.h)) });
  }
  return cards;
}
// a message on a thread with cards waiting: is it an answer to them? Acts on every card it answers; false otherwise
export async function matchReply(env, deps, thread, me, s, last, justShown, zh, say) {
  const st = thread.ctx.storage, S = stateOf(env, deps);
  const pend = (await st.get("match:pending") || []).filter((x) => live7(x) && !justShown.has(x.id));
  if (!pend.length) return false;
  const cards = [];
  let dir = null;
  for (const x of pend) {
    const p = await S.get(`p:${x.id}`);
    if (!p) continue;
    // cards from the first version carry no names: the directory has them
    if (!p.names) { dir = dir || new Map((await env.RL.get("dir", "json").catch(() => null) || []).map((e) => [e.handle, e.name])); p.names = Object.fromEntries(p.members.map((h) => [h, dir.get(h) || h])); }
    cards.push({ id: x.id, for: x.for, p, group: p.kind !== "pair", people: cardPeople(p, x.for).filter((y) => !(x.done || []).includes(y.h)) });
  }
  if (!cards.length) return false;
  // a bare number or word: the card it was shown for (the newest one), only while that card is what was last shown
  let one = matchAct(s, true);
  if (!one && last?.kind === "match" && !last.stale && LOOSE_YES.test(s.trim())) {
    if (cards.length === 1) one = "yes";
    else {
      const c = cards.find((x) => x.id === last.match) || cards[cards.length - 1], who = c.people.map((x) => x.name).join(zh ? "、" : ", ");
      say(zh ? `你说的是哪一位？最后一条是 ${who}。` : `Which one do you mean? The last one is ${who}.`);
      return true;
    }
  }
  if (one) {
    if (/^[1-3]$/.test(s.trim()) && !(last?.kind === "match" && !last.stale)) return false;
    const c = cards.find((x) => x.id === last?.match) || cards[cards.length - 1];
    await matchAnswer(env, deps, thread, me, c.id, one, zh, say, null, c.for);
    return true;
  }
  let r = parseAnswers(s, cards);
  if (!r) return false;
  if (r.ambiguous && deps.fast) {
    try {
      const list = cards.map((c, i) => `card ${i + 1}${c.group ? " (a table: one answer for the table means everyone on it)" : ""}: ${c.people.map((x) => `${x.name} (@${x.h})`).join(", ")}`).join("\n");
      const { v, raw } = await askMatch(deps, deps.fast, [{ role: "system", content: `Someone has suggestion cards waiting, each naming people they could meet; they answer a card with yes (want to meet), no, or later. Read their message: does it answer any of the cards, and how, person by person? A question about someone, or anything that is not an answer, gives no answers. Output ONLY JSON {"answers":[{"card":1,"handle":"handle, or null for everyone on that card","act":"yes|no|later"}]}` }, { role: "user", content: `Cards:\n${list}\n\nTheir message: ${s}` }], 600, "answers", (v) => Array.isArray(v.answers) ? "" : "answers is missing (a list, empty when the message answers nothing)");
      const ans = [];
      for (const a of Array.isArray(v.answers) ? v.answers : []) {
        const c = cards[(+a.card || 0) - 1], act = ["yes", "no", "later"].includes(a.act) ? a.act : null;
        if (!c || !act) continue;
        const hs = a.handle ? c.people.filter((x) => x.h === String(a.handle).replace(/^@/, "").toLowerCase()) : c.people;
        for (const x of hs) ans.push({ card: c.id, h: x.h, act });
      }
      r = { answers: ans };
    } catch (e) { projectLog.error("match reply", 1884, e); return false; }
  }
  if (!r.answers?.length) return false;
  for (const c of cards) {
    const mine = r.answers.filter((a) => a.card === c.id);
    if (!mine.length) continue;
    for (const act of ["yes", "no", "later"]) {
      const hs = mine.filter((a) => a.act === act).map((a) => a.h);
      if (hs.length) await matchAnswer(env, deps, thread, me, c.id, act, zh, say, hs.length === c.people.length ? null : hs, c.for, true);
    }
  }
  await matchLeft(env, deps, st, zh, say);
  return true;
}
// after answers: what is still waiting, and what a bare number now answers; a card just put off is not listed as waiting
// in the same reply (round 5: "好，何俊杰先放着" and then "还有 1 条推荐在等你回：何俊杰")
export async function matchLeft(env, deps, st, zh, say) {
  const cur = (await st.get("match:pending") || []).filter((x) => live7(x) && !x.later);
  if (!cur.length) { await st.delete("conn:last"); return; }
  const S = stateOf(env, deps), n = cur[cur.length - 1], ps = [];
  for (const x of cur) { const p = await S.get(`p:${x.id}`); if (p) ps.push(shortNames(p, x.for, zh)); }
  await st.put("conn:last", { kind: "match", match: n.id, for: n.for, at: Date.now() });
  say(zh ? `还有 ${cur.length} 条推荐在等你回：${ps.join("；")}。说清是哪位就行。` : `${cur.length} still waiting: ${ps.join("; ")}. Just say which one you mean.`);
}
// the language of what they wrote, not of the names in it: "meet 龙一帆 and 钟立诚, skip 邱景行" is English (round 5:
// English speakers were answered in Chinese because the names on their cards are). Chinese when it has a Chinese word
// that names seldom have (的, 想, 可以, 不…), or Chinese and no English word at all.
const ZH_WORD = /[的了想吗吧呢是也就不要说跟们我你他她这那都还再么嗯啊呀请]|谢谢|可以|没有|一下|认识/;
const EN_WORD = /\b(?:meet|and|skip|the|to|too|maybe|later|with|please|yes|no|not|join|happy|i|me|my|is|are|can|tell|want|would|like|sure|ok|okay|thanks|pass|both|them|him|her|that|this|for|of|a|an|any|anyone|did|who|what|hi|hey)\b/i;
export function zhSaid(text) {
  const t = String(text || "");
  return /[㐀-鿿]/.test(t) && (ZH_WORD.test(t) || !EN_WORD.test(t));
}

// 1 想认识 · 2 不了 · 3 以后再说, on one card (or on some of the people on it: only). A yes knocks those people through the
// usual knock: someone who said yes already (or knocked already) is knocked the usual way, which opens it and tells both;
// someone with this card still waiting gets no second card, their own yes opens it; someone who never got it (quiet, or
// already shown these people) gets a normal knock card with the reason as its note. A no is silent, and quietly declines
// any knock that came from this suggestion.
export async function matchAnswer(env, deps, thread, me, id, act, zh, say, only = null, forH = null, quietLeft = false) {
  const L = (a, b) => zh ? a : b, st = thread.ctx.storage, S = stateOf(env, deps);
  const p = await S.get(`p:${id}`);
  const all = await st.get("match:pending") || [];
  const item = all.find((x) => x.id === id);
  // a chat person (no bot yet, CHAT_KEY): the card is theirs by its key (forH, the thread it went to); their
  // connections go by their contact (me.pk, c:<contact>), and so do another chat person's (deps.connKey)
  const self = p && forH && isChatKey(forH) && !p.members.includes(me.pk) && p.members.includes(forH) ? forH : me.pk || forH;
  const mePk = isChatKey(self) ? me.pk : self;
  const ck = async (k) => isChatKey(k) && deps.connKey ? await deps.connKey(k).catch(() => k) : k;
  if (!p || !p.members.includes(self)) { await st.put("match:pending", all.filter((x) => x.id !== id)); say(L("这条推荐已经过期了。", "That suggestion has expired.")); return; }
  const doneBefore = item?.done || [];
  const others = p.members.filter((x) => x !== self && !doneBefore.includes(x) && (!only || only.includes(x)));
  const names = (hs) => hs.map((o) => p.names?.[o] || `@${o}`).join(zh ? "、" : ", ");
  // a no (for good) or a later (LATER_DAYS) to these people, kept per person: the job keeps them off later tables (11.)
  const offMe = await S.get(`off:${self}`) || {};
  if (act === "no" || act === "later") {
    for (const o of others) if (!(act === "later" && offMe[o]?.act === "no")) offMe[o] = { act, at: Date.now(), id };
    await S.put({ [`off:${self}`]: offMe });
  }
  if (act === "later") {
    await st.put("match:pending", all.map((x) => x.id === id ? { ...x, later: Date.now() } : x));
    say(L(`好，${names(others)} 先放着。想看的时候问我"有人找我吗"。`, `OK, ${names(others)} will keep. Ask "anyone looking for me?" when you want it again.`));
    if (!quietLeft) { const n = all.filter(live7); if (n.length > 1) await matchLeft(env, deps, st, zh, say); else await st.put("conn:last", { kind: "match", match: id, for: self, at: Date.now(), stale: true }); }
    return;
  }
  const put = {};
  for (const o of others) put[`a:${id}:${self}:${o}`] = act;
  if (!only) put[`a:${id}:${self}`] = act;
  await S.put(put);
  // the card is done once every person on it is answered
  const doneNow = [...doneBefore, ...others];
  const left = all.filter((x) => x.id !== id || p.members.some((o) => o !== self && !doneNow.includes(o))).map((x) => x.id === id ? { ...x, done: doneNow } : x);
  await st.put("match:pending", left);
  if (act === "no") {
    // a declined card frees its slot under the exposure cap (for both, when it was a pair)
    if (p.node && (!only || p.kind === "pair")) {
      const drop = p.kind === "pair" ? p.members : [self], cur = await S.many(drop.map((h) => `x:${p.node}:${h}`)), put = {};
      for (const h of drop) { const l = cur.get(`x:${p.node}:${h}`); if (Array.isArray(l) && l.some((x) => x.id === id)) put[`x:${p.node}:${h}`] = l.filter((x) => x.id !== id); }
      if (Object.keys(put).length) await S.put(put);
    }
    for (const o of others) {
      const oc = await ck(o), pair = deps.pair(mePk, oc), c = await pair.connGet().catch(() => null);
      if (c?.state === "knock" && c.to === mePk && c.from === oc && c.match === id) await pair.connSet(mePk, "decline");
    }
    if (deps.onDecline && p.node) await deps.onDecline(p.node, self, others, id).catch(() => {});
    say(L(`好，不介绍 ${names(others)} 了，对方不会知道。`, `OK, no introduction to ${names(others)}; they won't be told.`));
  } else {
    // a chat person is shown to the others as the room knows them: their name and line, never their contact
    const chatMe = isChatKey(self), meName = chatMe ? p.names?.[self] || me.name : me.name;
    const meOwn = chatMe ? [p.names?.[self], p.affs?.[self]].filter(Boolean).join(" · ").slice(0, 80) : "";
    const who = { name: meName, handle: chatMe ? null : me.handle || self, aff: me.aff, contact: me.contact, ...meOwn ? { own: meOwn } : me.own ? { own: me.own } : {} };
    const quiet = [], got = [], sink = (r) => got.push(r);
    // someone they said no to on another card is not knocked by a yes to the whole card (11.: a table that grew before
    // the no was kept per person); naming them is a yes to them, and a yes ends a later
    const back = others.filter((o) => offMe[o]?.act === "later" || (only && offMe[o]));
    if (back.length) { for (const o of back) delete offMe[o]; await S.put({ [`off:${self}`]: offMe }); }
    for (const o of others) {
      if (!only && offMe[o]?.act === "no") continue;
      // someone preset (index.js presetsAll): the request is held for them with this card's words and reaches them when
      // they take up their bot (connKnockSend); the reply says so, with their talk (11-05, the user, on a yes to a card
      // with @ailingteng: "需要等他那边也接收到并同意，才能对话")
      const pre = deps.preset ? await deps.preset(o).catch(() => false) : false;
      const ans = await ansOf(S, id, o, self);
      // a no stays silent: the one who said yes reads the same as if it were still open
      if (ans === "no") { quiet.push(o); continue; }
      // the note is read by o: its prefix in o's language, which their own card text is written in (Chinese when a Chinese
      // character is left beside the names), else as their thread is (staging 11-02: "and.bot 推荐：" in the knocker's
      // language, then o's English text)
      const body = p.texts?.[o] || p.why?.[o] || p.topic || "";
      const oz = p.texts?.[o] ? !wrongLang(p.texts[o], true, Object.values(p.names || {})) : deps.zhOf ? await deps.zhOf(o).catch(() => zh) : zh;
      // no product name: the network is the event's own ("a network at …"), never and.bot (11-04)
      const note = `${oz ? "网络推荐：" : "Suggested by the network: "}${body}`.slice(0, 400);
      const oc = await ck(o), c = await deps.pair(mePk, oc).connGet().catch(() => null);
      const knockedMe = c?.state === "knock" && c.from === oc && c.to === mePk;
      // shown this suggestion (or about to be, after a cap): their own answer completes it, so no second card
      // a quiet one someone said yes to is wanted (11-06, the user: "他如果是 quiet，人家找了，也给他推"): their card goes to them
      // now, as a waiting one does, saying this one said yes
      const waiting = !["not-web", "no-contact", "hold", "seen", "cap-total", "no-text", undefined].includes(p.status?.[o]);
      if (pre || ans === "yes" || knockedMe || !waiting) { await thread.connKnockSend({ ...me, pk: mePk, handle: chatMe ? null : me.handle || self, name: meName, ...who.own ? { own: who.own } : {} }, oc, note, zh, say, false, { sink, match: id, ...p.names?.[o] ? { name: p.names[o] } : {} }); continue; }
      const r = await deps.pair(mePk, oc).connKnock(mePk, oc, note, who, id);
      if (r.already === "open") got.push({ kind: "open", to: o, name: p.names?.[o] || `@${o}` });
      else {
        quiet.push(o);
        // their card shows again with their next message, saying this one said yes (round 5: 鲁凯's yes reached 傅小满
        // only if she asked, in words the relay knew); a card still unshown just carries it (matchInbox, decorate)
        if (r.knocked && deps.deliver) {
          const c = (await contactsOf(env, [o]).catch(() => new Map())).get(o);
          // their card was still waiting behind the ones shown (SHOW) or for a chat: it goes now, saying this one said yes
          // (decorate), ahead of the rest (11-05, the user on one-sided yeses: "有人对你说了「同意」，这张卡要插队")
          if (c && ["wait", "quiet"].includes(p.status?.[o]) && !await S.get(`a:${p.id}:${o}`)) {
            const pf = await env.RL.get(`prefs:${o}`, "json").catch(() => null) || {};
            p.status[o] = await deliver(env, deps, S, p, o, c, p.texts?.[o] || "", oz, pf);
            const wl = await S.get(`wait:${p.node}`) || [];
            await S.put({ [`p:${p.id}`]: p, [`wait:${p.node}`]: wl.filter((w) => !(w.id === p.id && w.h === o)) });
            projectLog.log("match yes jumps", 2018, JSON.stringify({ id, for: o, status: p.status[o] }));
          }
          // pushed on an IM (the card shown again with it), held on a web chat (6b.)
          else if (c) await deps.deliver(c, `@${self}`, { kind: "news", match: id, for: o, hold: !(await reachOf(deps, c))?.push }).catch((e) => projectLog.error("match news", 2021, e));
        }
      }
    }
    if (got.length || quiet.length) say(matchAck(got, quiet.map((o) => p.names?.[o] || `@${o}`), p.kind, zh, p.kind === "pair" && !isChatKey(others[0]) ? others[0] : null));
    if (p.kind !== "pair") await st.put("match:circle", { id, at: Date.now(), ...isChatKey(self) ? { for: self } : {} });
  }
  if (!quietLeft) await matchLeft(env, deps, st, zh, say);
}

// One reply for one answer on a card (round 6, 11-03: a "1" on a table got "已送达…" for each speaker, "好，记下了…" and
// "接通之后……", and three of them twice): who it went to, who is connected now, who connects once they say yes too, and on
// a table how to write to all of them. got: what connKnockSend reported for each ({kind, name}); quiet: names whose own
// yes completes it; pairTo: the other's handle on a pair.
export function matchAck(got, quiet, kind, zh, pairTo = null) {
  const by = (ks) => [...new Set(got.filter((x) => ks.includes(x.kind)).map((x) => x.name))];
  const j = (a) => a.join(zh ? "、" : ", ");
  const con = by(["connected"]), open = by(["open"]), sent = by(["sent", "later", "knocked"]), lim = by(["limit"]), held = by(["held"]), q = [...new Set(quiet)];
  // held for someone preset (connKnockSend): a direct conversation once they receive and agree, and their talk to meet
  // them at meanwhile; neither "passed on" nor "not passed on" (11-05, the user)
  const talks = [...new Map(got.filter((x) => x.kind === "held" && x.talk?.length).map((x) => [x.name, x.talk])).entries()];
  const talkLines = talks.map(([n, t]) => zh ? `${n} 的分享：\n${t.join("\n")}\n也可以到时候当面聊。` : `${n}'s talk:\n${t.join("\n")}\nYou can also catch them there.`).join("\n\n");
  const parts = [];
  if (zh) {
    if (con.length) parts.push(`和 ${j(con)} 接通了`);
    if (open.length) parts.push(`和 ${j(open)} 之前就接通了`);
    if (sent.length) parts.push(`已发给 ${j(sent)}，对方接收后告诉你`);
    if (q.length) parts.push(`${j(q)} 也说想认识时就接通`);
    if (lim.length) parts.push(`今天发出的认识请求太多了，${j(lim)} 明天再跟我说`);
    // the form written out (11-05, the user: "只要说对方的名字或者 @ 他的 handle，说的话他就能收到。把这个形式直接写出来")
    const tail = kind !== "pair" ? (con.length || open.length ? `想跟谁说话，直接说「@handle ……」或叫 TA 的名字，你说的话 TA 本人就能收到；TA 回你的话会以 @handle 开头。想一次说给所有人，直接跟我说。` : "") : (con.length || open.length) && pairTo ? `想跟 TA 说话，直接说「@${pairTo} ……」，你说的话 TA 本人就能收到；TA 回你的话会以 @${pairTo} 开头。` : "";
    const heldLine = held.length ? `等 ${j(held)} 收到并同意后，你们就可以直接对话，TA 同意了我会告诉你。` : "";
    return [parts.length || !held.length ? `好，记下了${parts.length ? "：" + parts.join("；") : ""}。${tail}` : "", heldLine, talkLines].filter(Boolean).join("\n\n");
  }
  if (con.length) parts.push(`you're connected with ${j(con)}`);
  if (open.length) parts.push(`you and ${j(open)} were connected already`);
  if (sent.length) parts.push(`sent to ${j(sent)}; I'll tell you when they accept`);
  if (q.length) parts.push(`you're connected once ${j(q)} say${q.length > 1 ? "" : "s"} yes too`);
  if (lim.length) parts.push(`that's a lot of introductions for today: tell me again tomorrow for ${j(lim)}`);
  const tail = kind !== "pair" ? (con.length || open.length ? ` To talk to someone, just write "@handle …" or their name and your words reach them directly; their replies start with their @handle. Tell me something for all of them and it goes to everyone.` : "") : (con.length || open.length) && pairTo ? ` To talk to them, just write "@${pairTo} …" and your words reach them directly; their replies start with @${pairTo}.` : "";
  const heldLine = held.length ? `Once ${j(held)} ${held.length > 1 ? "receive it and agree" : "receives it and agrees"}, you can talk directly; I'll tell you when ${held.length > 1 ? "they do" : "they do"}.` : "";
  return [parts.length || !held.length ? `OK: ${parts.join("; ") || "noted"}.${tail}` : "", heldLine, talkLines].filter(Boolean).join("\n\n");
}
// "跟大家说：……": one message to everyone in their latest circle or group who is connected with them; each once, and one
// receipt naming them (round 6, 11-03: "已转达，@weizhou 下次来的时候会看到" twice, and the message reached him twice)
export async function matchTellAll(env, deps, thread, me, text, zh, say) {
  const L = (a, b) => zh ? a : b, mc = await thread.ctx.storage.get("match:circle"), S = stateOf(env, deps);
  const p = mc ? await S.get(`p:${mc.id}`) : null;
  // a chat person (no bot yet) is on the card by their key and connected by their contact, as in matchAnswer: by the
  // key alone they were never found open, and one writing was told there was no circle (11-18)
  const mine = p && (p.members.includes(me.pk) ? me.pk : mc.for && isChatKey(mc.for) && p.members.includes(mc.for) ? mc.for : null);
  if (!mine) { say(L("现在没有一起聊的圈子。先在推荐卡上说想认识。", "There's no circle to write to yet. Say yes on a suggestion first.")); return; }
  const ck = async (k) => isChatKey(k) && deps.connKey ? await deps.connKey(k).catch(() => k) : k;
  let n = 0;
  const got = [];
  for (const o of [...new Set(p.members)].filter((x) => x !== mine)) {
    const oc = await ck(o);
    const c = await deps.pair(me.pk, oc).connGet().catch(() => null);
    if (c?.state !== "open") continue;
    await thread.connTell(me, oc, text, zh, say, (r) => got.push(r));
    n++;
  }
  if (!n) { say(L("这个圈里还没有人和你接通。等对方也说想认识，就能一起说了。", "Nobody in that circle is connected with you yet. Once they say yes too, you can write to all of them.")); return; }
  if (got.length) say(tellReceipt(got, zh));
}
export function tellReceipt(got, zh) {
  const j = (a) => a.join(zh ? "、" : ", "), names = (k) => [...new Set(got.filter((x) => x.kind === k).map((x) => x.name))];
  const sent = names("sent"), held = names("held").filter((x) => !sent.includes(x));
  if (zh) return sent.length && held.length ? `已转给 ${j(sent)}；${j(held)} 下次来的时候会看到。` : sent.length ? `已转给 ${j(sent)}。` : `已转达，${j(held)} 下次来的时候会看到。`;
  return sent.length && held.length ? `Sent to ${j(sent)}; ${j(held)} will see it next time they're here.` : sent.length ? `Sent to ${j(sent)}.` : `Passed on; ${j(held)} will see it next time they're here.`;
}

import { traceContext } from "./observability.js";
import { readDirectorySnapshot } from "./dir-store.js";
// The event room (11-04, the user approved it after the shadow runs: "可以吧"; what it is for, from the arm 3 report: the
// room was as good as match.js and much faster to a first match): when someone joins the event with a bot built and
// listed, changes their aims or profile, or says no to a card, the room finds that person a first table or pair at
// once, instead of waiting for the next run of the job. The job (match.js, every MATCH_EVERY minutes) still does the
// full pass over everyone.
//
// One call, not a loop (11-04, the user on the first version's 6 to 8 steps a turn: too complicated; the context is not
// long, the model can read it all at once): the code builds one prompt with each person of the batch whole (aims,
// digest, their line, passages of their own material) and their best candidates, about 24 each, already without anyone
// the job's rules leave out (at their cap, quiet with quiet, a no or a later between them, already suggested to each
// other, exactly these people before); the open tables those candidates sit at come with them. The model answers with
// one JSON: every proposal, each with the card for each reader in that reader's language. The code then checks what the
// room's tools checked before (members, caps, quiet, dedupe, refusals, the reader's language, who is who); what fails
// goes back once, naming only the failing items, and what still fails is dropped. Then the proposals are written and
// the cards go out.
//
// Everything lands in the job's own state on "_match" (p:, pk:, x:, open:, wait:, seen:, day:, total:), in the job's
// own shape, and each card goes through the job's deliver, so the job sees what the room did and the room sees the job.
// Batches with nobody in common run side by side; what they write is checked again and written one at a time (commits
// are serial in the room's object), so two batches never put the same people together or a person past their cap. A
// batch whose turn did not finish (the object restarted, a deploy) goes back to the queue once.
import { paceGate } from "./pace.js";
import { withTimeout as deadline } from "./model-client.js";
import { DEDUP, selfIn, moreHint, shownOf, wrongLang, mixedUp, zhPunct, stateOf, deliver, contactsOf, lastJSON } from "./match.js";
import {
  shownKey, aliveOf, reachNowOf, waitingOf, WAIT_REPLIES, freshOrder, todayPool, hereOf, today, pool
} from "./network/presence.js";
import {
  MATCH, aimsOf, fingerprint, fnv, openOf, offBy, limitsOf, q8, u8, isChatKey, isSim
} from "./network/ranking.js";

export const EROOM = { BATCH: 5, WAIT_MS: 3000, CANDS: 24, MATERIAL: 8, GROUP_MAX: 4, PEOPLE_TTL: 5 * 6e4, LOG: 40, PARALLEL: 3, TRIES: 2, TABLES: 12, RETRY_MS: [6e4, 12e4, 24e4, 6e5], UPDATE_GAP: 3 * 6e4, ARRIVE_GAP: 10 * 6e4, ASK_TTL: 12 * 36e5, ASKS: 5, ASK_LEN: 300 };

// Full context (11-05, the user: "一个用户的 bot 创建后，你丢进去找的时候，拿的上下文全不全？…要拿它的全部上下文"; "全部改 full
// context…只要是他自己说的或放进来的"): everyone the room reads is read whole, everything they said themselves (their chat
// words, each message whole) and everything they put in (every source text their bot holds), up to PERSON_W each; only
// a speaker's bot the organizers prepared and nobody has taken up (a preset) stays as its digest and passages, as it is
// not their own words. One call holds CALL_W (EROOM_CTX_W): sized for a 128K-token window (DeepSeek V4.1 Flash, the
// room's model; a CJK character weighed as two, about one token each, so CALL_W 200,000 is at most ~100K tokens of
// prompt, with OUT for the answer); the candidates go in best first while they fit, and a pass over many people goes
// in as many calls as it takes (ownerPass)
// PARALLEL: owners run side by side in a pass (11-05, the user: "你这个接口可以并行开的呀…可以并行开多路"; 3 took ~1 min an owner)
// GROUPS (11-05, the user: "为啥三个三个地跑呀？不就是所有人一起建好协方差矩阵，然后把相关性高的分成几组分别跑吗？"): the pass builds
// one similarity matrix over everyone in it, clusters those who fit each other into groups that fit one call whole
// (GROUP_N people at most), and runs every group at once (GROUP_PAR calls in flight); REST_K: each owner's best
// non-owners taken into the second phase
export const FULL = { PERSON_W: 6e4, CALL_W: 2e5, OUT: 4000, REST_CALLS: 2, PARALLEL: 12, SLICE_MS: 15e4, TTL: 5 * 6e4, SAID_N: 400, GROUP_N: 10, GROUP_PAR: 16, PER: 2, REST_K: 8, TRIES: 2, ROUNDS: 3 };
// how much a text weighs against the window: a CJK character as two
export const wl = (t) => { t = String(t || ""); return t.length + (t.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length; };
const cutW = (t, w) => { t = String(t || ""); let n = 0, i = 0; for (; i < t.length && n < w; i++) n += /[\u3400-\u9fff\uf900-\ufaff]/.test(t[i]) ? 2 : 1; return t.slice(0, i); };
export const callW = (env) => Math.max(2e4, +(env?.EROOM_CTX_W || FULL.CALL_W));
// one person whole, as the room reads them: who they are, what they ask and seek now, their digest, their own chat words
// (each message whole, oldest first), then every source their bot holds; whole items in order, the one that crosses the
// cap cut with a mark
export function wholeText(p, sources = [], said = [], cap = FULL.PERSON_W) {
  const t = (x) => String(x || "").trim();
  const parts = [
    p.role ? `affiliation: ${t(p.role)}` : "", p.line ? `line: ${t(p.line)}` : "",
    p.ask ? `looking for now (said in the chat, their current intent): ${t(p.ask)}` : "", p.seeks ? `seeks: ${t(p.seeks)}` : "", p.offers ? `digest: ${t(p.offers)}` : "",
    (p.links || []).length ? `links they gave: ${p.links.map((l) => [l.label, l.url].filter(Boolean).join(" ")).join("; ")}` : "",
  ].filter(Boolean);
  const words = (said || []).map(t).filter(Boolean);
  if (words.length) parts.push(`their own words in the chat, whole, oldest first:\n${words.map((w) => `- ${w}`).join("\n")}`);
  for (const x of sources || []) if (t(x?.text)) parts.push(`[their source: ${t(x.label || x.url || "untitled").slice(0, 160)}${x.url && x.label ? ` · ${x.url}` : ""}]\n${t(x.text)}`);
  let out = "", used = 0;
  for (const x of parts) {
    const w = wl(x) + 1;
    if (used + w <= cap) { out += (out ? "\n" : "") + x; used += w; continue; }
    if (cap - used > 400) out += `\n${cutW(x, cap - used - 20)} … [cut]`;
    break;
  }
  return out;
}
// what the room holds of each person whole, in this object's memory (texts up to PERSON_W are too big for one storage
// value): kept for TTL and while their fingerprint is the same
const WHOLE = new Map();
async function wholeOf(deps, p, now = Date.now()) {
  if (p.preset) return null;
  if (!p.chat && !deps.whole) return null;
  const k = p.handle, c = WHOLE.get(k);
  if (c && c.fp === p.fp && now - c.at < FULL.TTL) return c.text;
  const [src, said] = p.chat ? [[], p.said || []] : await Promise.all([withTimeout(deps.whole(k).catch(() => []), 8e3, []), deps.said ? withTimeout(deps.said(k).catch(() => []), 6e3, []) : []]);
  const text = wholeText(p, Array.isArray(src) ? src : [], Array.isArray(said) ? said : []);
  WHOLE.set(k, { fp: p.fp, at: now, text });
  if (WHOLE.size > 2000) WHOLE.delete(WHOLE.keys().next().value);
  return text;
}
export const wholeForget = (h) => WHOLE.delete(h);
// someone who built their own bot (11-05, the owners pass): a member as built (their own setup, before they confirm) or
// claimed (confirmed, or a speaker who took up their bot), never a preset the organizers made, a simulation or a chat person
export const ownerOf = (h, m, presets = {}) => ["claimed", "built"].includes(m?.status) && !presets[h] && !isSim(h) && !isChatKey(h);
// the people the full passes are for (11-06, the user: "今天来的人，专门就和昨天的所有 bot 在一个池子里配就完了呀"; "来了的人就先配，
// 他那个 bot 有没有最终确认不重要，只要有上下文了你就去配。当然刚来啥都没有，你也没必要弄嘛"): every real person with something of
// them to read, a bot of their own (built or confirmed) or what they said of themselves in the chat (a chat copy is only
// in the room once they said something); never a preset, never one with nothing read yet
// nor someone quiet (11-06, the user: "quiet不是不推，是只推别人明确要找他的信息。不为他再去找新的人"): nobody is looked for on
// their behalf; they stay a candidate for others, and what someone wants of them reaches them
export const realOf = (p) => !!p && !p.preset && !p.thin && !p.waiting && p.mode !== "quiet" && !!(p.owner || p.chat);
export const ownersOf = (roster, presets = {}) => [...(roster || new Map())].filter(([h, m]) => ownerOf(h, m, presets)).map(([h]) => h);

// Chat people (11-05, the user: "现在 chat 里面描述自己的人越来越多了…尤其是有 chat 表达的用户，你再往房间里面专门跑一跑他们的所有
// 上下文"): someone who described themselves in the chat and has a setup draft, with no bot built yet, is in the room. What
// they said about themselves is their own material. Their key is c_<draft id> (match.js CHAT_KEY), never their contact;
// the room keeps their profile (erchat:<key>, listed under erchatix:<node>) and KV roomc:<key> says where they are
export const chatKeyOf = (draft) => /^[0-9a-f]{8,32}$/.test(String(draft || "")) ? `c_${draft}` : "";
// their profile from their draft (andbot-join im/roomview: name, line, aims, what they said in the chat as material,
// links) and their own messages on the thread (said, whole, newest kept within SAID_N); null without anything about them
export function chatProfileOf({ contact, node, view, said = [], name = "" }) {
  const v = view || {}, key = chatKeyOf(v.draft);
  if (!key || !contact || v.live) return null;
  const t = (x) => String(x || "").replace(/\s+$/g, "").trim();
  const own = (said || []).map(t).filter(Boolean).slice(-FULL.SAID_N);
  const ownSet = new Set(own.map((x) => x.replace(/\s+/g, " ")));
  const about = (v.said || []).map(t).filter((x) => x && !ownSet.has(x.replace(/\s+/g, " ")));
  const wants = (v.aims || []).map((a) => `${a.k || "aim"}: ${t(a.t)}${a.note ? ` (${t(a.note)})` : ""}`).filter((x) => !/: $/.test(x));
  const links = (v.links || []).filter((l) => l && l.url).slice(0, 8).map((l) => ({ url: String(l.url).slice(0, 300), label: String(l.label || "").slice(0, 120) }));
  if (!about.length && !wants.length && !links.length && !t(v.current_role)) return null;
  const all = [...own, ...about, ...wants].join(" ");
  return { key, contact, node: v.node || node || "", draft: v.draft, name: t(v.name || name).slice(0, 60), line: t(v.current_role).slice(0, 160), wants, about, links, said: own, lang: cjk(all) ? "zh" : "en", at: Date.now() };
}
export const chatFp = (pr, asks, now = Date.now()) => { const f = fnv(JSON.stringify([pr?.name, pr?.line, pr?.wants, pr?.about, pr?.links, pr?.said])), a = asksText(asks, now); return `chat:${f}${a ? `:${fnv(a)}` : ""}`; };

// One person, one place in the room (11-05, the user: "赶紧修复"; austin was suggested to "Austin（聊天）" and alexchang to
// "Alex Chang（聊天）", their own chat copies, kept in the room after their bot was built from that draft). Who is who is
// data: the chat copy c_<draft> whose contact is the bot's owner contact (ownerc:<h>) is that bot. mergeChat takes it into
// the bot: off the room's chat list (erchatix), its asks kept as the bot's (erask:<h>), ermerge:<k> = h (a later chat
// event of the copy goes to the bot), ermergeof:<h> its copies (their own words are facts of the bot until its material
// is read), and in the job's state alias:<k> = h, aliases:<h>, and what either was shown is shown to both (shownp2:, seen:),
// so the final dedup and deliver treat them as one
async function chatCopiesOf(st, node, contact) {
  let ks = await st.get(`erchatc:${contact}`);
  if (!ks && !await st.get(`erchatcx:${node}`)) {
    // the contact index, built once from the chat list kept before it existed
    const ix = await st.get(`erchatix:${node}`) || [], got = await manyOf(st, ix.map((k) => `erchat:${k}`)), by = {};
    for (const k of ix) { const c = got.get(`erchat:${k}`)?.contact; if (c) (by[c] ||= []).push(k); }
    const es = Object.entries(by);
    for (let i = 0; i < es.length; i += 100) await st.put(Object.fromEntries(es.slice(i, i + 100).map(([c, l]) => [`erchatc:${c}`, l])));
    await st.put(`erchatcx:${node}`, 1);
    ks = by[contact];
  }
  return ks || [];
}
// Not only by the raw contact string (11-05: austin and "Austin（聊天）" were not found by it in production; a person has
// several contacts, the web page, each IM, and ownerc:<h> is only the last one they wrote from): also the copy of the
// draft that built the bot (erdraft:<h>, from the build's arrival: c_<draft>), and copies the caller found bound to the
// bot (roomPeople: the identity store's owner of the copy's contact, or the draft's own built handle)
export async function mergeChat(env, st, S, node, h, contact = null, now = Date.now(), keys = []) {
  if (!h || isChatKey(h)) return [];
  contact ||= await env.RL.get(`ownerc:${h}`).catch(() => null);
  const draft = await st.get(`erdraft:${h}`), byDraft = draft && await st.get(`erchat:c_${draft}`) ? [`c_${draft}`] : [];
  const out = [];
  for (const k of uniq([...contact ? await chatCopiesOf(st, node, contact) : [], ...byDraft, ...keys]).filter((k) => isChatKey(k))) {
    if (await st.get(`ermerge:${k}`) === h) continue;
    const seen = new Set(), asks = [...liveAsks(await st.get(`erask:${k}`), now), ...liveAsks(await st.get(`erask:${h}`), now)].sort((a, b) => a.at - b.at).filter((a) => !seen.has(a.t) && seen.add(a.t)).slice(-EROOM.ASKS);
    const ix = await st.get(`erchatix:${node}`) || [];
    await st.put({ [`ermerge:${k}`]: h, [`erask:${h}`]: asks, [`erchatix:${node}`]: ix.filter((x) => x !== k), [`ermergeof:${h}`]: uniq([...await st.get(`ermergeof:${h}`) || [], k]) });
    if (S) {
      const [a, b] = await Promise.all([shownOf(S, node, k, null, false), shownOf(S, node, h, null, false)]);
      const sk = await S.get(`seen:${k}`) || [], sh = await S.get(`seen:${h}`) || [], al = await S.get(`aliases:${h}`) || [];
      await S.put({ [`alias:${k}`]: h, [`aliases:${h}`]: uniq([...al, k]), [`seen:${h}`]: uniq([...sh, ...sk]).filter((x) => x !== h && x !== k).slice(-300),
        [`shownp2:${node}:${h}`]: { ...b, hs: uniq([...b.hs || [], ...a.hs || []]).filter((x) => x !== h && x !== k).slice(-DEDUP.KEEP), cards: [...b.cards || [], ...a.cards || []].sort((x, y) => (x.at || 0) - (y.at || 0)).slice(-DEDUP.CARDS), at: now } });
    }
    out.push(k);
  }
  return out;
}

// whom or what someone wants to meet, said in the chat (11-05, the user: "很多用户都提到找 agent 或者相关的人。你看一下我们的
// room 有没有把这个 chat context 及时抽取，然后去给他们做相互的配对推荐"): the harness model's own reading of their message,
// as its tool call carries it (find_people's need, a knock's note and whom it is to, setup_add's goals); never a word list
export function askOf(tool, a = {}) {
  const t = (x) => String(x || "").replace(/\s+/g, " ").trim();
  if (tool === "find_people") return t(a.need).slice(0, EROOM.ASK_LEN);
  if (tool === "setup_add") return t(a.goals).slice(0, EROOM.ASK_LEN);
  if (tool === "knock") { const to = t(a.to).replace(/^@/, ""), note = t(a.note); return to ? (note ? `${note} (asked to meet @${to})` : `asked to meet @${to}`).slice(0, EROOM.ASK_LEN) : ""; }
  return "";
}
// what they asked lately, kept on the room's object (erask:<handle>): the same words once, the newest last, a few, for
// ASK_TTL; {list, added} says whether this one is new
export function keepAsk(list, text, now = Date.now()) {
  const t = String(text || "").replace(/\s+/g, " ").trim().slice(0, EROOM.ASK_LEN), key = (x) => x.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
  const live = liveAsks(list, now);
  if (!t) return { list: live, added: false };
  const had = live.some((x) => key(x.t) === key(t));
  return { list: had ? live : [...live, { t, at: now }].slice(-EROOM.ASKS), added: !had };
}
export const liveAsks = (list, now = Date.now()) => (Array.isArray(list) ? list : []).filter((x) => x && x.t && now - (x.at || 0) < EROOM.ASK_TTL);
// newest first: the latest is their intent now
export const asksText = (list, now = Date.now()) => liveAsks(list, now).reverse().map((x) => x.t).join(" · ");
// the room's fingerprint of a person: the job's (aims, digest, reach) and what they asked in the chat lately
export const roomFp = (prefs, entry, asks, now = Date.now()) => { const f = fingerprint(prefs, entry), t = asksText(asks, now); return t ? `${f}:${fnv(t)}` : f; };
// asks merged on one queued update: each once, newest last
export const mergeAsk = (a, b) => { const xs = [a, b].map((x) => String(x || "").trim()).filter(Boolean); return [...new Set(xs.flatMap((x) => x.split(" · ")))].join(" · ").slice(-2 * EROOM.ASK_LEN); };
// the event room's queue (on "_eroom"; the relay's eroomPush brings the round after it): an update or an arrival with
// the fingerprint the room last saw (erfp:<h>, written when a turn read them) is nothing new (11-05, the ops feed
// 10:58-11:01: the same people "到了 → 没有合适的组合 · 0 秒" every minute, an arrival pushed again with nothing changed
// ran again); an arrival with the same fingerprint as one queued in the last ARRIVE_GAP is not queued again either (the
// room's own once-more for one it could not read is not a push). ev.ask (the harness's roomAsk, 11-05): what they said in
// the chat they are looking for, kept under erask:<h> for every later turn (roomPeople reads it as their intent now) and
// carried on the event; an arrival carries what they asked before their bot was there. Updates for one person come at
// most one per UPDATE_GAP: one waiting (after) takes the ones in between, their asks merged
export async function eroomQueue(env, st, node, ev, now = Date.now()) {
  const h = String(ev?.h || "").toLowerCase();
  if (!h || !["arrive", "update", "decline"].includes(ev?.kind)) return { error: "bad event" };
  let asks = await st.get(`erask:${h}`) || [], said = "";
  if (String(ev.ask || "").trim()) { const k = keepAsk(asks, ev.ask, now); asks = k.list; if (k.added) said = asks[asks.length - 1].t; await st.put(`erask:${h}`, asks); }
  // a dedicated pass (chatpass, force): their asks go with it, so the turn looks for them again
  if (ev.force && !said && liveAsks(asks, now).length) said = asksText(asks, now);
  if (ev.kind !== "decline" && isChatKey(h)) {
    // a chat copy merged into the bot built from its draft (mergeChat, 11-05): it is that person; what they asked goes to the bot
    const into = await st.get(`ermerge:${h}`);
    if (into) return eroomQueue(env, st, node, { kind: "update", h: into, ...ev.ask ? { ask: ev.ask } : {}, ...ev.force ? { force: true } : {} }, now);
    // a chat person: the profile the thread sent (kept for every later turn), else the one kept before
    let pr = ev.chat && ev.chat.key === h ? ev.chat : await st.get(`erchat:${h}`);
    if (!pr) return { skipped: "no chat profile" };
    if (ev.chat) {
      await st.put(`erchat:${h}`, pr);
      if (pr.contact) { const l = await st.get(`erchatc:${pr.contact}`) || []; if (!l.includes(h)) await st.put(`erchatc:${pr.contact}`, [...l, h].slice(-5)); }
      const ix = await st.get(`erchatix:${node}`) || [];
      if (!ix.includes(h)) await st.put(`erchatix:${node}`, [...ix, h].slice(-2000));
      if (env.RL && pr.contact && await env.RL.get(`roomc:${h}`).catch(() => null) !== pr.contact) await env.RL.put(`roomc:${h}`, pr.contact, { expirationTtl: 30 * 86400 }).catch(() => {});
    }
    const fp = chatFp(pr, asks, now);
    if (!ev.force && await st.get(`erfp:${h}`) === fp) return { skipped: "nothing new" };
  } else if (ev.kind !== "decline") {
    const pf = await env.RL.get(`prefs:${h}`, "json").catch(() => null);
    const dir = await readDirectorySnapshot(env) || [];
    // a bot built but not confirmed yet is in the room from its unlisted:<h> record (as roomPeople reads it)
    const e = dir.find((x) => x.handle === h) || (await env.RL.get(`unlisted:${h}`, "json").catch(() => null))?.entry || null;
    if (ev.kind === "update" && !e) return { skipped: "not listed", ...said ? { kept: said } : {} };
    const fp = e ? roomFp(pf || {}, e, asks, now) : "";
    if (fp && !ev.force && await st.get(`erfp:${h}`) === fp) return { skipped: ev.kind === "arrive" ? "already in the room" : "nothing new" };
    if (ev.kind === "arrive") {
      const last = await st.get(`erarr:${h}`);
      if (last && last.fp === fp && now - (last.at || 0) < EROOM.ARRIVE_GAP) return { skipped: "arrived just now" };
      await st.put(`erarr:${h}`, { fp, at: now });
      if (!said && liveAsks(asks, now).length) said = asksText(asks, now);
    }
  }
  const q = await st.get("erq") || [];
  const i = q.findIndex((x) => x.node === node && x.kind === ev.kind && x.h === h && (x.id || "") === (ev.id || ""));
  // the same person arriving twice (11-05): one event, the facts the newer one carries
  // the draft that built the bot (the build's arrival, 11-05): its chat copy is c_<draft>, the same person
  const draft = ev.kind === "arrive" && /^[0-9a-f]{8,32}$/.test(String(ev.draft || "")) ? ev.draft : "";
  if (draft) await st.put(`erdraft:${h}`, draft);
  if (i >= 0) { if (said) q[i].ask = mergeAsk(q[i].ask, said); if (ev.entry) q[i].entry = ev.entry; if (draft) q[i].draft = draft; }
  else {
    let after = 0;
    if (ev.kind === "update") { const last = +(await st.get(`erup:${h}`) || 0); if (last + EROOM.UPDATE_GAP > now) after = last + EROOM.UPDATE_GAP; await st.put(`erup:${h}`, after || now); }
    q.push({ logContext: traceContext(), node, kind: ev.kind, h, ...ev.others ? { others: ev.others } : {}, ...ev.id ? { id: ev.id } : {}, ...ev.pairOther ? { pairOther: ev.pairOther } : {}, ...said ? { ask: said } : {}, ...ev.entry ? { entry: ev.entry } : {}, ...draft ? { draft } : {}, ...after ? { after } : {}, at: now });
  }
  await st.put("erq", q.slice(-500));
  return { queued: q.length, ...i >= 0 ? { merged: true } : {} };
}
// whom or what they want to meet, said in the chat (11-05; until now find_people, a knock and setup_add never reached the
// room). What it means is the harness model's call. Someone with a bot of their own (d.me, or a confirmed profile d.review
// gives, its bot built or being built): kept as an aim on their draft (d.say with existing: none is made for it; the model
// there reads it as any goal), and the room looks again at whom they fit, now, with their words (d.push: an update with
// ask; a bot not in the room yet keeps it for its arrival). Someone without one keeps the gate: nothing goes to the room;
// it is a goal of their setup (d.say once setup started, d.keep for its start before)
export async function roomAsk(tool, a, d) {
  const ask = askOf(tool, a);
  if (!ask) return null;
  let h = d.me || "", own = !!d.me;
  if (!own) { const rv = await d.review().catch(() => null); if (rv) { own = true; h = String(rv.handle || ""); } }
  if (own) {
    const said = await d.say(ask, true).catch(() => null);
    const room = h ? await d.push(h, ask) : null;
    return { own: true, h, ask, said: !!said && !said.error && !said.none, room };
  }
  // setup_add already gave their goals to their setup (the relay's hSetup)
  if (tool === "setup_add") return { own: false, ask };
  if (await d.started()) return { own: false, ask, said: await d.say(ask, false).catch(() => null) };
  await d.keep(ask);
  return { own: false, ask, kept: true };
}
// a DO storage read of many keys, 128 at a time (its limit)
async function manyOf(st, keys) {
  const out = new Map();
  for (let i = 0; i < keys.length; i += 128) { const got = await st.get(keys.slice(i, i + 128)); for (const [k, v] of got || []) out.set(k, v); }
  return out;
}

export const EROOM_SYS = `You are the matching room of one event: people arrive over the day, and you decide whom they should meet. You get the people of this event (just arrived with their agent built, changed their profile, said in the chat whom they are looking for, or lost a match because someone said no), each with their best candidates and the open tables those candidates sit at. Everyone listed may be suggested; whoever the event's rules leave out is not listed. "looking for now" is what a person asked for in the chat today, in their words: it is their current intent, and comes before their older aims.

For each person of the event: add them to an open table whose topic is theirs, or propose a pair or a table (2 to 4 people) of people who each gain something specific from the others, or nothing when no fit is real. Fit means what one seeks, the other offers or works on, or both work on the same concrete problem now; a shared field or buzzword is not fit. A candidate with no open suggestion yet who fits well comes first. Never two quiet people alone together (quiet people are never told).

Each card is what its reader sees: two or three sentences to that reader (你 / you), saying who the others are and what concretely the reader gets from meeting them (the project, the skill, the problem). Write it in that reader's language (lang zh: simplified Chinese with Chinese punctuation, technical terms may stay in English; en: English). Use only facts from what you are given about each person, each fact only for the person it belongs to; never invent a role, employer or wish; never say how anyone wants to be contacted, never how many are at the table, never a doubt.

Answer with ONLY JSON:
{"proposals":[{"members":["handle", …],"topic":"what they would talk about","cards":{"handle":"the card for this reader", …}}],
 "add":[{"table":"table id","handle":"who joins","card":"the card for them"}],
 "handled":{"handle":"what you did for them, in a few words"}}
Every proposal has a card for each of its members; "handled" names every person of the event.

What you are given of a person is everything they said and gave: it is for judging fit. A card says in your own words who the others are and what they work on or look for; never quote their documents or chat words, never a private detail, never how to reach them. Someone marked "no agent yet" is known only from what they said about themselves in the chat: name them as given (or describe them when no name is given), never by their @key.`;

const REPAIR_SYS = `You fix suggestions a networking service could not send as written. For each item you get what was proposed and the problem. A card problem: rewrite that card. A problem about the people (they said no to each other, exactly these people were suggested before, someone is at their cap or not in the event): put someone else from that person's candidates in place of the one the problem names, with new cards, or leave the item out. The rules for cards are the same: to the reader, in the reader's language, only facts about each person from what was given for that person.
Answer with ONLY JSON: {"proposals":[…],"add":[…]} in the same shape as before.`;

const cos = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / (Math.sqrt(x * y) || 1); };
// how well two people fit, both ways: what one seeks against what the other offers, the better direction counted twice
// (symmetric: pairScore(a, b) === pairScore(b, a))
export const pairScore = (m, p) => { if (!m?.sv || !p?.ov || !p?.sv || !m?.ov) return 0; const ab = cos(m.sv, p.ov), ba = cos(p.sv, m.ov); return (2 * Math.max(ab, ba) + Math.min(ab, ba)) / 3; };
// the similarity matrix over a list of people (symmetric, 0 on the diagonal)
export function simMatrix(ps, score = pairScore) {
  const n = ps.length, M = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) M[i][j] = M[j][i] = score(ps[i], ps[j]);
  return M;
}
// Groups from the matrix (ownerPass groups): average-linkage agglomeration, the best-linked two clusters merged first
// while their weights fit one call (cap) and they stay within max people; allow(i, j): which pairs count (the second
// phase counts only an owner with a non-owner). Then every must (an owner) left out joins the group that fits them best,
// or a pair with their best partner; and anyone whose other group fits them better than their own sits in it too (at most
// per groups each). Groups of one, or without the pair kinds allow asks for, are dropped. Returns [{m: [index], w, avg}]
export function clustersOf(M, w, o = {}) {
  const n = M.length, cap = o.cap ?? Infinity, max = o.max || FULL.GROUP_N, per = o.per || FULL.PER, allow = o.allow || (() => true), must = o.must || new Set();
  // cluster-level link sums and counts over allowed pairs
  let cl = Array.from({ length: n }, (_, i) => ({ m: [i], w: w[i] }));
  let S = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => i !== j && allow(i, j) ? M[i][j] : 0));
  let K = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => i !== j && allow(i, j) ? 1 : 0));
  for (;;) {
    let bi = -1, bj = -1, bl = -Infinity;
    for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length; j++) {
      if (!K[i][j] || cl[i].w + cl[j].w > cap || cl[i].m.length + cl[j].m.length > max) continue;
      const l = S[i][j] / K[i][j];
      if (l > bl) { bl = l; bi = i; bj = j; }
    }
    if (bi < 0) break;
    cl[bi] = { m: [...cl[bi].m, ...cl[bj].m], w: cl[bi].w + cl[bj].w };
    for (let k = 0; k < cl.length; k++) { S[bi][k] = S[k][bi] = S[bi][k] + S[bj][k]; K[bi][k] = K[k][bi] = K[bi][k] + K[bj][k]; }
    S[bi][bi] = 0; K[bi][bi] = 0;
    cl.splice(bj, 1); S.splice(bj, 1); K.splice(bj, 1); for (const r of S) r.splice(bj, 1); for (const r of K) r.splice(bj, 1);
  }
  const fit = (i, ms) => { let s = 0, k = 0; for (const j of ms) if (j !== i && allow(i, j)) { s += M[i][j]; k++; } return k ? s / k : -Infinity; };
  const ok = (g) => g.m.length >= 2 && g.m.some((i) => g.m.some((j) => i !== j && allow(i, j)));
  let gs = cl.filter(ok);
  const count = new Map(); for (const g of gs) for (const i of g.m) count.set(i, (count.get(i) || 0) + 1);
  // a must nobody took: the group that fits them best, else a pair with their best partner
  for (const i of [...must].filter((i) => !count.get(i))) {
    const g = gs.filter((g) => g.w + w[i] <= cap && g.m.length < max).map((g) => ({ g, f: fit(i, g.m) })).filter((x) => x.f > -Infinity).sort((a, b) => b.f - a.f)[0]?.g;
    if (g) { g.m.push(i); g.w += w[i]; count.set(i, 1); continue; }
    const j = [...Array(n).keys()].filter((j) => j !== i && allow(i, j) && w[i] + w[j] <= cap && (count.get(j) || 0) < per).sort((a, b) => M[i][b] - M[i][a])[0];
    if (j != null) { gs.push({ m: [i, j], w: w[i] + w[j] }); count.set(i, 1); count.set(j, (count.get(j) || 0) + 1); }
  }
  // a second group for whoever fits another better than their own, best gains first
  const moves = [];
  for (let i = 0; i < n; i++) {
    if ((count.get(i) || 0) !== 1) continue;
    const mine = gs.find((g) => g.m.includes(i)), f0 = fit(i, mine.m);
    for (const g of gs) if (g !== mine) { const f = fit(i, g.m); if (f > f0) moves.push({ i, g, gain: f - f0 }); }
  }
  for (const x of moves.sort((a, b) => b.gain - a.gain)) {
    if ((count.get(x.i) || 0) >= per || x.g.m.includes(x.i) || x.g.w + w[x.i] > cap || x.g.m.length >= max) continue;
    x.g.m.push(x.i); x.g.w += w[x.i]; count.set(x.i, (count.get(x.i) || 0) + 1);
  }
  return gs.map((g) => {
    let s = 0, k = 0;
    g.m.forEach((i, a) => g.m.slice(a + 1).forEach((j) => { if (allow(i, j)) { s += M[i][j]; k++; } }));
    return { m: g.m, w: g.w, avg: k ? s / k : 0 };
  });
}
const cjk = (t) => /[㐀-鿿]/.test(String(t || ""));
const uniq = (xs) => [...new Set(xs)];
const clip = (t, n) => String(t || "").replace(/\s+/g, " ").trim().slice(0, n);
const bare = (h) => String(h || "").replace(/^@/, "").trim().toLowerCase();
const withTimeout = (p, ms, dflt) => deadline(p, ms, "event room read").catch(() => dflt);

// everyone in the event as the room reads them: aims as what they seek, the digest and affiliation as what they offer,
// active or quiet, and two vectors (kept on "_eroom" per fingerprint, so only a change is embedded again)
// facts: {h: entry} the arrival carried (the build's own name, affiliation, line, digest), for someone the directory and
// member list do not show yet (KV read elsewhere lags a write by up to a minute). Someone named (fresh) with nothing to go
// on but who they are is in, thin (11-05, the user: "不要等全部资料读完…一点资料都没有也先按最简单的信息碰一次"). One
// person once (11-05): a chat copy whose contact is a bot's owner contact here is that bot (people.merges, merged by the
// turn), and of two bots with one owner contact the one confirmed (claimed) stays; p.who is whom each one is
export async function roomPeople(env, deps, st, node, fresh = [], facts = {}) {
  const roster = await deps.members(node) || new Map(), hs = uniq([...roster.keys(), ...Object.keys(facts || {}).filter((h) => !isChatKey(h) && fresh.includes(h))]);
  const cache = await st.get("erp") || { at: 0, map: {} };
  const dir = new Map((await readDirectorySnapshot(env) || []).map((e) => [e.handle, e]));
  // a bot built but not yet confirmed (11-05) is in the room from its unlisted:<h> record, not the directory
  const notYet = hs.filter((h) => !dir.has(h));
  (await Promise.all(notYet.map((h) => env.RL.get(`unlisted:${h}`, "json").catch(() => null)))).forEach((u, i) => { if (u?.entry) dir.set(notYet[i], { ...u.entry, handle: notYet[i] }); });
  for (const h of hs) if (!dir.has(h) && facts?.[h]) dir.set(h, { ...facts[h], handle: h });
  const stale = Date.now() - cache.at > EROOM.PEOPLE_TTL;
  const need = hs.filter((h) => stale || !cache.map[h] || fresh.includes(h));
  if (need.length) {
    const prefs = await Promise.all(need.map((h) => env.RL.get(`prefs:${h}`, "json").catch(() => null)));
    const ocs = await Promise.all(need.map((h) => isSim(h) ? null : env.RL.get(`ownerc:${h}`).catch(() => null)));
    need.forEach((h, i) => { cache.map[h] = { prefs: prefs[i] || {}, ...ocs[i] ? { oc: ocs[i] } : {} }; });
    for (const h of Object.keys(cache.map)) if (!roster.has(h) && !need.includes(h)) delete cache.map[h];
    if (stale) cache.at = Date.now();
    await st.put("erp", cache);
  }
  // the chat people of this event (11-05): those not built since (their contact owns a bot now: deps.owner, read again
  // with the people cache)
  const presets = deps.presets ? await deps.presets().catch(() => ({})) || {} : {};
  const chatKeys = (await st.get(`erchatix:${node}`) || []).filter((k) => !roster.has(k));
  const chatGot = await manyOf(st, [...chatKeys.map((k) => `erchat:${k}`), ...chatKeys.map((k) => `ermerge:${k}`)]);
  // whom each bot is (its owner contact); of two with one owner, the confirmed one, then the listed one
  const rank = (h) => (roster.get(h)?.status === "claimed" ? 4 : roster.get(h)?.status === "built" ? 2 : 0) + (dir.get(h)?.blurb ? 1 : 0);
  const byWho = new Map();
  for (const h of hs) { const c = cache.map[h]?.oc; if (!c) continue; const o = byWho.get(c); if (!o || rank(h) > rank(o)) byWho.set(c, h); }
  const dupOf = (h) => { const c = cache.map[h]?.oc, o = c && byWho.get(c); return o && o !== h ? o : null; };
  const merges = [], dups = [];
  if (deps.owner && chatKeys.length) {
    cache.chat ||= {};
    // whose the copy is: the bot its contact is bound to (the identity store, any of their contacts), else the bot built
    // from its draft (deps.built); looked at again for the copies not known as anyone's when a bot arrives (11-05: austin
    // was paired with his own copy, the copy read as nobody's for the five minutes of the cache)
    const botCame = fresh.some((h) => !isChatKey(h)), unknown = new Set(chatKeys.filter((k) => !cache.chat[k]).slice(-60));
    const look = chatKeys.filter((k) => chatGot.get(`erchat:${k}`)?.contact && (stale || !(k in cache.chat) || fresh.includes(k) || botCame && unknown.has(k)));
    const got = await Promise.all(look.map(async (k) => await deps.owner(chatGot.get(`erchat:${k}`).contact).catch(() => null) || (deps.built ? await deps.built(k).catch(() => null) : null)));
    look.forEach((k, i) => { cache.chat[k] = got[i] ? String(got[i]).toLowerCase() : 0; });
    if (look.length) await st.put("erp", cache);
  }
  // what each one asked for in the chat lately (erask:<h>, kept by the room's queue): their intent now
  const askGot = await manyOf(st, [...hs, ...chatKeys].map((h) => `erask:${h}`)), now = Date.now();
  const people = new Map();
  for (const h of hs) {
    const e = dir.get(h), pf = cache.map[h]?.prefs || {};
    if (!e) continue;
    if (dupOf(h)) { dups.push(h); continue; }
    const asks = liveAsks(askGot.get(`erask:${h}`), now), ask = asksText(asks, now);
    const aims = aimsOf(pf);
    let seeks = aims.map((a) => `${a.k || "aim"}: ${a.t}${a.note ? ` (${a.note})` : ""}`).join("; ");
    let offers = [e.blurb, e.focus].filter(Boolean).join(" · ");
    // nothing read of them yet: what their chat copy said about themselves, if they had one (mergeChat)
    if (!seeks && !offers && fresh.includes(h)) {
      const ks = await st.get(`ermergeof:${h}`) || [], prs = [...(await manyOf(st, ks.map((k) => `erchat:${k}`))).values()].filter(Boolean);
      seeks = prs.flatMap((pr) => pr.wants || []).join("; ");
      offers = clip(prs.flatMap((pr) => [pr.line, ...pr.about || [], ...pr.said || []]).filter(Boolean).join(" · "), 1500);
    }
    let thin = false;
    if (!seeks && !offers && !ask) { if (!fresh.includes(h) || !(e.name || e.affiliation || e.current_role)) continue; thin = true; }
    people.set(h, { handle: h, who: cache.map[h]?.oc || h, ...thin ? { thin: true } : {}, name: e.name || h, role: e.affiliation || "", line: e.current_role || "", seeks, offers, ask, mode: pf.reach === "quiet" ? "quiet" : "active", lang: cjk(aims.map((a) => a.t).join("") + ask) ? "zh" : aims.length || ask ? "en" : cjk(e.name) ? "zh" : "en", fp: roomFp(pf, e, asks, now), prefs: pf, entry: e,
      ...presets[h] ? { preset: true } : {}, ...ownerOf(h, roster.get(h), presets) ? { owner: true } : {}, ...roster.get(h)?.since ? { since: roster.get(h).since } : {} });
  }
  for (const k of chatKeys) {
    const pr = chatGot.get(`erchat:${k}`);
    if (!pr || chatGot.get(`ermerge:${k}`)) continue;
    // known as a bot's: that person (merged by the turn when the bot is here)
    if (cache.chat?.[k]) { if (typeof cache.chat[k] === "string" && hs.includes(cache.chat[k])) merges.push([k, cache.chat[k], pr.contact]); continue; }
    // their bot is in the room: the same person (merged by the turn)
    if (pr.contact && byWho.has(pr.contact)) { merges.push([k, byWho.get(pr.contact), pr.contact]); continue; }
    const asks = liveAsks(askGot.get(`erask:${k}`), now), ask = asksText(asks, now);
    // what they offer is who they say they are; what they seek, their aims and asks
    const offers = clip([pr.line, ...pr.about || [], ...pr.said || []].filter(Boolean).join(" · "), 1500);
    people.set(k, { handle: k, who: pr.contact || k, chat: true, contact: pr.contact, name: pr.name || "", role: "", line: pr.line || "", seeks: (pr.wants || []).join("; "), offers, ask, said: [...pr.about || [], ...pr.said || []], links: pr.links || [],
      mode: "active", lang: cjk(ask) ? "zh" : pr.lang || "en", fp: chatFp(pr, asks, now), prefs: {}, entry: { handle: k, name: pr.name || "" } });
  }
  const vk = [...people.keys()].map((h) => `erv:${h}`), have = await st.get(vk), todo = [];
  for (const p of people.values()) { const v = have.get(`erv:${p.handle}`); if (v && v.fp === p.fp) { p.sv = u8(v.s); p.ov = u8(v.o); } else todo.push(p); }
  for (let i = 0; i < todo.length; i += 40) {
    const part = todo.slice(i, i + 40);
    const vs = await deps.embed(part.flatMap((p) => [`Seeks: ${[p.ask, p.seeks].filter(Boolean).join("; ") || p.offers}`, `Offers: ${p.offers || ""} ${p.role || ""}`]), "documents");
    const put = {};
    part.forEach((p, k) => { const s = Array.from(vs[2 * k] || []), o = Array.from(vs[2 * k + 1] || []); p.sv = s; p.ov = o; put[`erv:${p.handle}`] = { fp: p.fp, s: q8(s), o: q8(o) }; });
    await st.put(put);
  }
  // waiting on many answers to their own requests (match.js waitingOf): in no new card until some come
  const waits = await waitingOf(deps, [...people.keys()], now), lim = +(env?.MATCH_WAIT_REPLIES || WAIT_REPLIES);
  for (const p of people.values()) if ((waits.get(p.handle) || 0) >= lim) p.waiting = waits.get(p.handle);
  people.merges = merges; people.dups = dups;
  return people;
}

// the batch's people: arrivals and updates themselves; for a no, the one who said it and, on a pair, the other one
export const namedOf = (events) => uniq(events.flatMap((e) => e.kind === "decline" ? [e.h, ...e.pairOther ? [e.pairOther] : []] : e.kind === "group" ? e.members || [e.h] : [e.h]));

// one turn over the events of a batch: [{kind: arrive|update|decline, h, others?, id?, pairOther?}]. opts.commit: a
// function the room's object passes so commits of batches running side by side happen one at a time
export async function eroomTurn(env, deps, st, node, events, opts = {}) {
  const t0 = Date.now(), now = Date.now(), S = stateOf(env, deps), C = { ...MATCH, ...deps.limits || {} };
  const expose = +(env.MATCH_EXPOSE || C.EXPOSE), serial = opts.serial || ((f) => f());
  const named = namedOf(events);
  // a bot that arrived or changed: its chat copy, if there is one, is merged into it first (mergeChat)
  for (const h of uniq(events.filter((e) => ["arrive", "update"].includes(e.kind) && !isChatKey(e.h)).map((e) => e.h))) await mergeChat(env, st, S, node, h, null, now).catch(() => []);
  const facts = Object.fromEntries(events.filter((e) => e.entry && e.kind === "arrive").map((e) => [e.h, e.entry]));
  const rec = { node, at: now, events: events.map(({ kind, h, others, id, ask, members, phase }) => ({ kind, h, ...others ? { others } : {}, ...id ? { id } : {}, ...ask ? { ask } : {}, ...members ? { members } : {}, ...phase ? { phase } : {} })), proposed: [], added: [], refused: [], repaired: 0, calls: 0, finished: false, err: null, timing: {} };
  const lap = (k, t) => { rec.timing[k] = Date.now() - t; };
  let t1 = Date.now();
  const people = await roomPeople(env, deps, st, node, named, facts);
  for (const [k, h, c] of people.merges || []) await mergeChat(env, st, S, node, h, c, now, [k]).catch(() => []);
  lap("people", t1);
  // whom each one is: never one person twice in a suggestion, nor shown themselves
  const idOf = (h) => people.get(h)?.who || h;
  const hs = [...people.keys()];
  t1 = Date.now();
  // the job's view of who is with whom: each one's open suggestions, the noes and laters, the tables open to newcomers
  const xs = await S.many(hs.map((h) => `x:${node}:${h}`));
  const ex = new Map(hs.map((h) => [h, openOf(xs.get(`x:${node}:${h}`), now, C.OPEN_DAYS)]));
  const offs = await S.many(hs.map((h) => `off:${h}`)), offOne = offBy(new Map(hs.map((h) => [h, offs.get(`off:${h}`) || {}])), now, C);
  const off = (a, b) => offOne(a, b) || offOne(b, a);
  const mates = (h) => new Set((ex.get(h) || []).flatMap((x) => x.w || []));
  const load = (h) => (ex.get(h) || []).length;
  lap("state", t1);

  const contacts = await contactsOf(env, named.filter((h) => !people.get(h)?.contact));
  for (const h of named) if (people.get(h)?.contact) contacts.set(h, people.get(h).contact);
  const contactOf = async (h) => { if (!contacts.has(h) && people.get(h)?.contact) contacts.set(h, people.get(h).contact); if (!contacts.has(h)) { const m = await contactsOf(env, [h]); contacts.set(h, m.get(h) || null); } return contacts.get(h); };
  // the language each one is written to: their chat, else their aims, else their name (as the job's langOf)
  const langs = new Map();
  const langOf = async (h) => {
    if (langs.has(h)) return langs.get(h);
    const c = await contactOf(h), chat = c && deps.chatZh ? await withTimeout(deps.chatZh(c).catch(() => null), 3e3, null) : null;
    const l = chat === true ? "zh" : chat === false ? "en" : people.get(h)?.lang || "en";
    langs.set(h, l);
    return l;
  };

  // each person's candidates, best first, without anyone the job's rules leave out
  t1 = Date.now();
  let me = named.filter((h) => people.has(h) && !people.get(h).waiting && !(people.get(h).mode === "quiet" && !opts.group && !opts.cands)).map((h) => people.get(h));
  // who of them the room could read (with something to go on); an arrival it could not is tried again a minute later
  rec.seen = me.map((p) => p.handle);
  const cands = new Map();
  // among each one's best 2 x CANDS by fit, those who wrote today first (match.js aliveOf, 11-06): a card with someone who
  // is not at the event today is a card nobody answers
  const alive = opts.group || opts.cands ? new Map() : await aliveOf(deps, [...people.keys()], now);
  // the combined score (match.js freshOrder): joined today weighs more than wrote today; a chat person is new by nature
  const joinedToday = (h) => { const p = people.get(h); return !!p && (p.chat || p.since === today(now)); };
  // and who can get a message now first (match.js reachNowOf, 11-06: "先推给现在收得到的人")
  const reach = opts.group || opts.cands ? new Map() : await reachNowOf(deps, [...people.keys()], now);
  const upFirst = (xs) => freshOrder(xs.map((x) => ({ ...x, h: x.p.handle })), EROOM.CANDS, joinedToday, alive, now, reach);
  for (const m of me) {
    const mm = mates(m.handle);
    // quiet or active is only how a card reaches them, never whether they are at a table (11-05, the user: "“主动”或“安静”
    // 都会被放进桌子里啊…安静模式和有没有组合根本没关系"); how many open suggestions someone is in is told to the model,
    // and the cap is checked on proposals for people a card can reach
    // everyone is in the pool; who is here today or wrote lately only ranks higher (upFirst: match.js freshOrder, recentOf)
    // (11-09, the ops feed "eloise 到了 → 没有合适的组合 · 13 秒": the pool was only those here today, and after the event
    // nobody was; the user: "这个pool其实你就是写个打分排序，只要相对近期活跃其实就在池子吧")
    const pool = [...people.values()].filter((p) => p.handle !== m.handle && idOf(p.handle) !== idOf(m.handle) && !off(m.handle, p.handle) && !mm.has(p.handle) && !p.waiting);
    // a group of the pass (ownerPass groups): the others of the group are the candidates, everyone read once
    if (opts.group) { cands.set(m.handle, me.filter((p) => p.handle !== m.handle && idOf(p.handle) !== idOf(m.handle)).map((p) => ({ p, s: pairScore(m, p) })).sort((x, y) => y.s - x.s)); continue; }
    // a pass (ownerPass) names the candidates, best first, and as many as fit go in
    const given = opts.cands?.get(m.handle);
    if (given) { const by = new Map(pool.map((p) => [p.handle, p])); cands.set(m.handle, given.filter((h) => by.has(h)).map((h) => ({ p: by.get(h), s: 0 }))); continue; }
    cands.set(m.handle, upFirst(pool.map((p) => ({ p, s: pairScore(m, p) })).sort((x, y) => y.s - x.s)).slice(0, EROOM.CANDS));
  }
  // a preset (a speaker's bot the organizers made, not taken up) only for someone with nobody who built a bot among their
  // candidates, unless they asked for whom they look for (11-05, the user: "如果一个人优先能匹配到有 bot 的人，就暂时不要把他
  // 匹配给那些预制的、不是真正的 bot，除非他自己搜索"); a group of the pass was chosen so already (ownerPassGroups)
  // since 11-06 not at all unless they asked (the user: "那些预置的主要是响应用户的查询，以及可以把留言留着回头推过去")
  if (!opts.group) for (const m of me) {
    const cs = cands.get(m.handle) || [], asked = events.some((e) => e.h === m.handle && e.kind === "update" && e.ask);
    if (!asked) cands.set(m.handle, cs.filter((c) => !c.p.preset));
  }
  // everyone of the turn whole (FULL): the event's people and their candidates, as far as each section's share of the
  // window holds them, best first
  t1 = Date.now();
  const wholes = new Map();
  const share = Math.floor((callW(env) - wl(EROOM_SYS) - 3000) / Math.max(1, me.length));
  // everyone whole in every turn (11-05, the user: "全部改 full context"); EROOM_FULL=off leaves it to the passes
  const fullAll = opts.full || env?.EROOM_FULL !== "off";
  if (me.length) {
    const want = uniq([...me.map((m) => m.handle), ...me.flatMap((m) => cands.get(m.handle).map((c) => c.p.handle))]);
    const got = await Promise.all(want.map((h) => fullAll || people.get(h)?.chat ? wholeOf(deps, people.get(h)).catch(() => null) : null));
    want.forEach((h, i) => { if (got[i]) wholes.set(h, got[i]); });
  }
  lap("whole", t1);
  // whose material the room could not read yet (11-05, the user: "不要等…有一点资料就先碰，之后每次更新再碰"): someone named it
  // does not find at all, or finds with nothing but who they are. They are tried once from what there is (thin), and
  // again later (the relay's eroomTick, RETRY_MS) and on their next update; a try again with still nothing calls no model
  const hasMat = (p) => !p.thin || /\[their source:|their own words in the chat/.test(wholes.get(p.handle) || "");
  // a chat copy merged into its bot, or a second bot of the same owner, is that person: nothing to try again
  const same = new Set([...people.dups || [], ...(people.merges || []).map(([k]) => k)]);
  for (const h of named.filter((x) => isChatKey(x) && !people.has(x))) if (await st.get(`ermerge:${h}`)) same.add(h);
  rec.unread = uniq([...events.filter((e) => ["arrive", "update"].includes(e.kind) && !people.has(e.h) && !same.has(e.h)).map((e) => e.h), ...me.filter((p) => !hasMat(p)).map((p) => p.handle)]);
  const lateSet = new Set(events.filter((e) => e.late).map((e) => e.h));
  me = me.filter((p) => hasMat(p) || !lateSet.has(p.handle));
  rec.seen = me.map((p) => p.handle);
  // their own material, for the needs in question: each person's passages on what their best candidates seek, and the
  // best candidates' passages on what the person seeks (as the person sees them, under the candidate's grants)
  const passages = new Map();
  if (deps.evidence && deps.embed && me.length && me.some((m) => !wholes.has(m.handle) || cands.get(m.handle).some((c) => !wholes.has(c.p.handle)))) {
    let jobs = [];
    // a group: each one not read whole (a preset), on what the others of the group seek
    if (opts.group) for (const m of me) jobs.push({ h: m.handle, q: me.filter((p) => p !== m).map((p) => p.ask || p.seeks).filter(Boolean).join("; ").slice(0, 300) || m.offers, viewer: null });
    else for (const m of me) {
      const top = cands.get(m.handle).slice(0, EROOM.MATERIAL);
      jobs.push({ h: m.handle, q: top.map((c) => c.p.ask || c.p.seeks).filter(Boolean).join("; ").slice(0, 300) || m.offers, viewer: top[0]?.p.handle || null });
      for (const c of top) jobs.push({ h: c.p.handle, q: m.ask || m.seeks || m.offers, viewer: m.handle });
    }
    jobs = jobs.filter((j) => !wholes.has(j.h));
    const qs = uniq(jobs.map((j) => j.q.slice(0, 300)));
    const vs = await withTimeout(deps.embed(qs, "queries").catch(() => []), 6e3, []);
    const qv = new Map(qs.map((q, i) => [q, vs[i]]));
    await Promise.all(jobs.map(async (j) => {
      const v = qv.get(j.q.slice(0, 300));
      if (!v?.length) return;
      const ps = await withTimeout(deps.evidence(j.h, [Array.from(v)], 2, j.viewer).catch(() => []), 5e3, []);
      const t = (ps || []).map((x) => clip(x.text, 300)).filter(Boolean);
      if (t.length) passages.set(`${j.h}|${j.viewer || ""}`, t);
    }));
  }
  lap("material", t1);

  // the open tables the candidates sit at (a newcomer may join one)
  const tableIds = uniq(me.flatMap((m) => cands.get(m.handle).flatMap((c) => (ex.get(c.p.handle) || []).map((x) => x.id))));
  const openIds = new Set(await S.get(`open:${node}`) || []);
  const tablesGot = tableIds.length ? await S.many(tableIds.filter((id) => openIds.has(id)).slice(0, 60).map((id) => `p:${id}`)) : new Map();
  // never a table with a preset at it (11-06: kay was added at 13:32 to two tables with organizer-made speaker bots on them,
  // after presets left the network's own suggestions): nobody there could answer
  const presetAt = (t) => t.members.some((x) => people.get(x)?.preset);
  const tables = [...tablesGot.values()].filter((p) => p && p.kind !== "pair" && now - (p.at || 0) < C.OPEN_DAYS * 864e5 && p.members.length < EROOM.GROUP_MAX && !presetAt(p));

  // the prompt: the event's people whole, then each one's candidates
  const langNow = await Promise.all(me.map((m) => langOf(m.handle)));
  const head = (p, l) => `@${p.handle} · ${p.name || "(no name given)"} · ${p.mode} · lang ${l}${load(p.handle) ? ` · in ${load(p.handle)} open suggestions` : ""}${p.owner ? " · built their own agent" : ""}${p.chat ? " · no agent yet: known from what they said about themselves in the chat" : ""}`;
  const block = (p, l, mat) => wholes.has(p.handle) ? `${head(p, l)}\n  everything they said and gave (to judge fit only; never quote it on a card):\n${wholes.get(p.handle).split("\n").map((x) => `    ${x}`).join("\n")}` : [head(p, l), p.role ? `  affiliation: ${clip(p.role, 120)}` : "", p.line ? `  line: ${clip(p.line, 160)}` : "", p.ask ? `  looking for now (said in the chat, their current intent): ${clip(p.ask, 400)}` : "", p.seeks ? `  seeks: ${clip(p.seeks, 500)}` : "", p.offers ? `  digest: ${clip(p.offers, 600)}` : "", ...(mat || []).map((t) => `  from their material: ${t}`)].filter(Boolean).join("\n");
  const evText = (h) => events.filter((e) => e.h === h || e.pairOther === h).map((e) => e.kind === "owners" ? `built their own agent: from everything below, find whom they should meet among these candidates (${e.phase === "rest" ? "the event's other members" : "others who built their own agent"}); propose one to three if any fit at all, so they have some to choose from` : e.kind === "arrive" ? "just arrived with their agent built" : e.kind === "update" ? (e.ask ? `said in the chat whom they are looking for: "${clip(e.ask, 300)}"; find them people for this now` : people.get(h)?.chat ? "described themselves in the chat (no agent yet); find them people now" : "changed their profile") : e.h === h ? `said no to ${(e.others || []).map((o) => `@${o}`).join(", ")} (they are never put together again)` : `lost a match: @${e.h} said no to them`).join("; ");
  rec.packed = {};
  const sections = opts.group ? [] : me.map((m, i) => {
    // as many candidates as this section's share holds, best first
    let used = wl(block(m, langNow[i], passages.get(`${m.handle}|${cands.get(m.handle)[0]?.p.handle || ""}`))) + 500;
    const cs = [];
    for (const c of cands.get(m.handle)) { const w = wl(block(c.p, c.p.lang, passages.get(`${c.p.handle}|${m.handle}`))) + 1; if (cs.length && used + w > share) break; used += w; cs.push(c); }
    cands.set(m.handle, cs);
    rec.packed[m.handle] = cs.map((c) => c.p.handle);
    const ts = tables.filter((t) => t.members.some((x) => cs.some((c) => c.p.handle === x)) && !t.members.some((x) => off(m.handle, x) || mates(m.handle).has(x))).slice(0, EROOM.TABLES);
    return [`== ${m.handle}: ${evText(m.handle)}`, block(m, langNow[i], passages.get(`${m.handle}|${cs[0]?.p.handle || ""}`)), "",
      `Candidates for @${m.handle}, best first:`, ...cs.map((c) => block(c.p, c.p.lang, passages.get(`${c.p.handle}|${m.handle}`))),
      ts.length ? `\nOpen tables @${m.handle} could join:\n${ts.map((t) => `- table ${t.id}: ${t.members.map((x) => `@${x}`).join(", ")}${t.topic ? ` · ${clip(t.topic, 160)}` : ""}`).join("\n")}` : ""].filter((x) => x !== null).join("\n");
  });
  // a no in this event: said once more at the end, since both may be among the event's people
  const never = events.filter((e) => e.kind === "decline").flatMap((e) => (e.others || []).map((o) => `@${e.h} and @${o}`));
  // a group (ownerPass groups): the task, then everyone of the group whole, once
  const groupBody = () => {
    const g = opts.group, nos = [], already = [];
    rec.packed = Object.fromEntries(me.map((m) => [m.handle, cands.get(m.handle).map((c) => c.p.handle)]));
    me.forEach((a, i) => me.slice(i + 1).forEach((b) => { if (off(a.handle, b.handle)) nos.push(`@${a.handle} and @${b.handle}`); else if (mates(a.handle).has(b.handle)) already.push(`@${a.handle} and @${b.handle}`); }));
    const ts = tables.filter((t) => me.some((m) => !t.members.includes(m.handle) && !t.members.some((x) => off(m.handle, x) || mates(m.handle).has(x)))).slice(0, EROOM.TABLES);
    const task = `== One group of this event's people (${g.phase === "rest" ? "people who built their own agent, with the event's other members" : "people who built their own agent"}): of everyone, they fit each other best by what each seeks and offers, and everyone is below whole. Among them, propose pairs or tables (2 to ${EROOM.GROUP_MAX}) of people who each gain something specific from the others; everyone marked "built their own agent" should get one to three if any fit at all, so they have some to choose from. A person may be in more than one proposal, never exactly the same people twice; only people of this group.${g.phase === "rest" ? ` Every proposal has someone marked "built their own agent" and someone who is not.` : ""}`;
    const strong = (g.pairs || []).map(([a, b]) => `@${a} and @${b}`);
    return [task, strong.length ? `Judged as real fits in an earlier read (propose among these: a pair, or a table where everyone has a fit here with someone at it): ${strong.join("; ")}.` : "", "", ...me.map((m, i) => block(m, langNow[i], passages.get(`${m.handle}|`))),
      ts.length ? `\nOpen tables someone of this group could join:\n${ts.map((t) => `- table ${t.id}: ${t.members.map((x) => `@${x}`).join(", ")}${t.topic ? ` · ${clip(t.topic, 160)}` : ""}`).join("\n")}` : "",
      `\nThe people of this event: ${me.map((m) => `@${m.handle}`).join(", ")}.`, nos.length ? `Never together (a no or a later): ${nos.join("; ")}.` : "", already.length ? `Already suggested to each other: ${already.join("; ")}.` : ""].filter(Boolean).join("\n");
  };
  const body = opts.group ? groupBody() : `${sections.join("\n\n")}\n\nThe people of this event: ${me.map((m) => `@${m.handle}`).join(", ")}.${never.length ? `\nNever together (a no): ${never.join("; ")}.` : ""}`;

  // what the room's tools checked, on one proposal (or one join); fresh reads of the job's state at commit time
  const own = (h) => { const p = people.get(h); return [p?.ask, p?.seeks, p?.offers, p?.role, p?.line, ...p?.said || []].filter(Boolean).join("\n"); };
  // how a person is named on a card: their name, or for a chat person who gave none, a plain word in their language
  const nameOf = (h) => people.get(h)?.name || (people.get(h)?.lang === "zh" ? "一位参会者" : "An attendee");
  const cardProblem = async (members, h, text) => {
    const t = String(text || "").trim(), zh = await langOf(h) === "zh";
    if (!t) return `no card for @${h}`;
    if (wrongLang(t, zh, members.map((x) => people.get(x)?.name || x))) return `@${h}'s card is not in their language: write it in ${zh ? "simplified Chinese" : "English"}`;
    const mix = mixedUp(t, { name: people.get(h)?.name, own: own(h) }, { own: members.filter((o) => o !== h).map(own).join("\n") });
    return mix.length ? `@${h}'s card mixes up who is who (${mix.join("; ")}): say only the others' own facts about them` : "";
  };
  // the cap on open suggestions is for people a card reaches; a prepared bot nobody has claimed yet (no contact) keeps
  // its tables until its owner comes and is told who is already there
  const atCap = async (ms) => { const out = []; for (const h of ms) if (load(h) >= expose && await contactOf(h)) out.push(h); return out; };
  const proposalProblems = async (pr) => {
    const ms = uniq((pr.members || []).map(bare)), out = [];
    if (ms.length < 2 || ms.length > EROOM.GROUP_MAX) return [`2 to ${EROOM.GROUP_MAX} members`];
    const miss = ms.filter((h) => !people.has(h)); if (miss.length) return [`not in the event: ${miss.join(", ")}`];
    // one person twice (a bot and its chat copy, two keys of one owner): never, and never someone shown themselves
    const twice = ms.filter((h, i) => ms.findIndex((o) => idOf(o) === idOf(h)) !== i);
    for (const h of ms) { const a = await S.get(`alias:${h}`); if (a && ms.includes(a)) twice.push(h); }
    if (!twice.length) { const same = await selfIn(env, S, { members: ms }, null, null, deps); if (same) twice.push(same[1]); }
    if (twice.length) return [`the same person twice: ${uniq(twice).join(", ")} is someone else of this suggestion; never suggest someone to themselves`];
    if (opts.group) {
      const out2 = ms.filter((h) => !opts.group.members.includes(h)); if (out2.length) return [`not in this group: ${out2.join(", ")}`];
      const own = new Set(opts.group.owners || []);
      if (opts.group.phase === "rest" && !(ms.some((h) => own.has(h)) && ms.some((h) => !own.has(h)))) return ["each suggestion here has someone who built their own agent and someone who did not"];
      if (opts.group.pairs) {
        if (!ms.some((h) => own.has(h))) return ["each suggestion here has someone who built their own agent"];
        const fit = new Set(opts.group.pairs.map(([a, b]) => pk2(a, b))), alone = ms.filter((h) => !ms.some((o) => o !== h && fit.has(pk2(h, o))));
        if (alone.length) return [`not judged a fit with anyone of this suggestion: ${alone.join(", ")}`];
      }
    }
    const full = await atCap(ms); if (full.length) out.push(`already in ${expose} open suggestions: ${full.join(", ")}`);
    const both = ms.flatMap((x, i) => ms.slice(i + 1).filter((y) => mates(x).has(y)).map((y) => `${x}/${y}`)); if (both.length) out.push(`already suggested to each other: ${both.join(", ")}`);
    const nos = ms.flatMap((x, i) => ms.slice(i + 1).filter((y) => off(x, y)).map((y) => `${x}/${y}`)); if (nos.length) out.push(`said no or later to each other: ${nos.join(", ")}`);
    if (await S.get(`pk:${[...ms].sort().join("|")}`) || opts.dryPk?.has([...ms].sort().join("|"))) out.push("exactly these people were suggested before");
    // the final dedup's record (match.js shownOf): nobody a card reaches would meet anyone new here
    const reach = []; for (const h of ms) if (await contactOf(h)) reach.push(h);
    if (reach.length) {
      // read, never saved here: the record is built by delivery, which knows whether the reader is on a web chat (11-06)
      const recs = await Promise.all(reach.map((h) => shownOf(S, node, h, null, false)));
      if (reach.every((h, i) => ms.every((o) => o === h || (recs[i].hs || []).includes(o)))) out.push("everyone here was already shown to each other in an earlier card: suggest people new to them");
    }
    const cards = Object.fromEntries(Object.entries(pr.cards || pr.why || {}).map(([k, v]) => [bare(k), String(v || "").trim()]));
    for (const h of ms) { const pb = await cardProblem(ms, h, cards[h]); if (pb) out.push(pb); }
    return out;
  };
  const addProblems = async (ad) => {
    const h = bare(ad.handle), p = await S.get(`p:${String(ad.table || ad.id || "")}`);
    if (!p || p.node !== node || p.kind === "pair" || now - (p.at || 0) >= C.OPEN_DAYS * 864e5) return [`no open table ${ad.table}`];
    if (!people.has(h)) return [`no @${h} in the event`];
    if (p.members.includes(h) || p.members.some((o) => idOf(o) === idOf(h))) return ["already at it"];
    if (p.members.length >= EROOM.GROUP_MAX) return [`the table has ${EROOM.GROUP_MAX}`];
    if ((await atCap([h])).length) return [`@${h} is already in ${expose} open suggestions`];
    const nos = p.members.filter((o) => off(h, o) || mates(h).has(o)); if (nos.length) return [`@${h} said no to, or was already suggested to, ${nos.join(", ")}`];
    const pb = await cardProblem([...p.members, h], h, ad.card || ad.why);
    return pb ? [pb] : [];
  };

  // what each reader gets: their card, through the job's deliver, within the job's caps (match.js plan)
  const day = today(now);
  const plan = async (p, h) => {
    const others = p.members.filter((x) => x !== h), pf = people.get(h)?.prefs || {};
    if (pf.reach === "quiet") return "quiet";
    // no chat yet: held on the job's wait list, sent once they have one (match.js plan, 11-05)
    if (!await contactOf(h)) return "hold";
    const sn = await S.get(`seen:${h}`) || [];
    if (others.every((o) => sn.includes(o))) return "seen";
    // SHOW at a time (match.js): the rest wait for "看更多"; a day cap only as the person's own limit or MATCH_DAY_CAP
    const l = limitsOf(pf), cap = { day: l.day || +(env.MATCH_DAY_CAP || 0), total: l.total, show: env.MATCH_SHOW ? +env.MATCH_SHOW : null };
    const g = await S.many([`day:${h}:${day}`, `total:${h}`, shownKey(h, now)]);
    if (cap.total && +(g.get(`total:${h}`) || 0) >= cap.total) return "cap-total";
    if (cap.day && +(g.get(`day:${h}:${day}`) || 0) >= cap.day) return "wait";
    // no SHOW cap (match.js plan, 11-06): every card goes now; MATCH_SHOW set brings one back
    if (cap.show != null && +(g.get(shownKey(h, now)) || 0) >= cap.show) return "wait";
    // the pace (pace.js, 11-06): one first batch, then cards wait for the text list after their next message
    if (cap.show == null && !opts.dry) return paceGate(S, h, now, async () => (await aliveOf(deps, [h], now)).get(h) || 0);
    return "send";
  };
  const bump = async (h) => {
    if (deps.state.stBump) return deps.state.stBump([`day:${h}:${day}`, `total:${h}`, shownKey(h, now)]);
    const g = await S.many([`day:${h}:${day}`, `total:${h}`, shownKey(h, now)]);
    await S.put({ [`day:${h}:${day}`]: +(g.get(`day:${h}:${day}`) || 0) + 1, [`total:${h}`]: +(g.get(`total:${h}`) || 0) + 1, [shownKey(h, now)]: +(g.get(shownKey(h, now)) || 0) + 1 });
  };
  // written one at a time across batches: checked again on the state as it is now, then p:, pk:, x:, open:, wait:
  const write = (p, writeFor, check) => serial(async () => {
    const xs2 = await S.many(p.members.map((h) => `x:${node}:${h}`));
    for (const h of p.members) ex.set(h, openOf(xs2.get(`x:${node}:${h}`), Date.now(), C.OPEN_DAYS));
    const late = await check();
    if (late.length) return { late };
    p.status = { ...p.status || {} };
    for (const h of writeFor) p.status[h] = await plan(p, h);
    const put = { [`p:${p.id}`]: p, [`pk:${[...p.members].sort().join("|")}`]: p.id };
    for (const h of p.members) {
      const l = ex.get(h) || [], e = { id: p.id, at: p.at, w: p.members.filter((o) => o !== h) }, i = l.findIndex((x) => x.id === p.id);
      if (i < 0) l.push(e); else l[i] = e;
      put[`x:${node}:${h}`] = l; ex.set(h, l);
    }
    if (p.kind !== "pair") { const o = await S.get(`open:${node}`) || []; if (!o.includes(p.id)) put[`open:${node}`] = [...o, p.id].slice(-200); }
    const waits = writeFor.filter((h) => p.status[h] === "wait" || p.status[h] === "hold");
    if (waits.length) put[`wait:${node}`] = [...await S.get(`wait:${node}`) || [], ...waits.map((h) => ({ id: p.id, h, at: now }))];
    // a card counted now, so a batch alongside sees the day cap as it is
    for (const h of writeFor) if (p.status[h] === "send") await bump(h);
    await S.put(put);
    return { ok: true };
  });
  const send = async (p, writeFor) => {
    await Promise.all(writeFor.map(async (h) => {
      if (p.status[h] !== "send") return;
      p.status[h] = await deliver(env, deps, S, p, h, await contactOf(h), p.texts[h], await langOf(h) === "zh", people.get(h)?.prefs || {});
    }));
    // only these members' status is this batch's to write, onto the card as it is stored now: a delivery takes
    // seconds, and another batch that added someone to this table meanwhile was written over with the copy held here
    // (they had the card and were not on it, so their answer met "已经过期了"; 11-18)
    await serial(async () => {
      const cur = await S.get(`p:${p.id}`) || p;
      cur.status = { ...cur.status, ...Object.fromEntries(writeFor.map((h) => [h, p.status[h]])) };
      await S.put({ [`p:${p.id}`]: cur });
    });
    return Object.fromEntries(writeFor.map((h) => [h, p.status[h]]));
  };
  const commitProposal = async (pr) => {
    const ms = uniq(pr.members.map(bare)), cards = Object.fromEntries(Object.entries(pr.cards || pr.why || {}).map(([k, v]) => [bare(k), String(v || "").trim()]));
    const texts = {};
    for (const h of ms) texts[h] = await langOf(h) === "zh" ? zhPunct(cards[h]) : cards[h];
    const p = { id: `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, node, kind: ms.length === 2 ? "pair" : "group", members: ms, host: ms[0], at: Date.now(), by: "eroom", topic: clip(pr.topic, 200), why: texts, texts,
      names: Object.fromEntries(ms.map((h) => [h, nameOf(h)])), affs: Object.fromEntries(ms.map((h) => [h, people.get(h).role || (people.get(h).chat ? clip(people.get(h).line, 60) : "")])) };
    // a dry run (ownerpass {dry}): checked as it would be written, then only reported
    if (opts.dry) {
      const late = await serial(async () => { const pb = await proposalProblems({ members: ms, cards }); if (!pb.length) opts.dryPk?.add([...ms].sort().join("|")); return pb; });
      if (late.length) { rec.refused.push(`${ms.join("+")}: ${late.join("; ")}`); return; }
      rec.proposed.push({ id: p.id, members: ms, topic: p.topic, cards: texts, status: Object.fromEntries(ms.map((h) => [h, "dry"])), at: Date.now(), dry: true });
      return;
    }
    const w = await write(p, ms, () => proposalProblems({ members: ms, cards }));
    if (w.late) { rec.refused.push(`${ms.join("+")}: ${w.late.join("; ")}`); return; }
    const status = await send(p, ms);
    rec.proposed.push({ id: p.id, members: ms, topic: p.topic, cards: texts, status, at: Date.now() });
  };
  const commitAdd = async (ad) => {
    const h = bare(ad.handle), id = String(ad.table || ad.id || "");
    let p = null;
    if (opts.dry) {
      const pb = await addProblems(ad);
      if (pb.length) { rec.refused.push(`${h} → ${id}: ${pb.join("; ")}`); return; }
      rec.added.push({ id, h, card: String(ad.card || ad.why || "").trim(), status: { [h]: "dry" }, at: Date.now(), dry: true });
      return;
    }
    const res = await serial(async () => {
      p = await S.get(`p:${id}`);
      const pb = await addProblems(ad);
      if (pb.length) return { late: pb };
      const text = await langOf(h) === "zh" ? zhPunct(String(ad.card || ad.why).trim()) : String(ad.card || ad.why).trim();
      p.members = [...p.members, h]; p.added = [...p.added || [], h];
      p.why = { ...p.why || {}, [h]: text }; p.texts = { ...p.texts || {}, [h]: text };
      p.names = { ...p.names || {}, [h]: nameOf(h) }; p.affs = { ...p.affs || {}, [h]: people.get(h).role || (people.get(h).chat ? clip(people.get(h).line, 60) : "") };
      p.status = { ...p.status || {}, [h]: await plan(p, h) };
      const xs2 = await S.many(p.members.map((x) => `x:${node}:${x}`)), put = { [`p:${p.id}`]: p };
      for (const x of p.members) {
        const l = openOf(xs2.get(`x:${node}:${x}`), Date.now(), C.OPEN_DAYS), e = { id: p.id, at: p.at, w: p.members.filter((o) => o !== x) }, i = l.findIndex((y) => y.id === p.id);
        if (i < 0) l.push(e); else l[i] = e;
        put[`x:${node}:${x}`] = l; ex.set(x, l);
      }
      if (p.status[h] === "wait" || p.status[h] === "hold") put[`wait:${node}`] = [...await S.get(`wait:${node}`) || [], { id: p.id, h, at: now }];
      if (p.status[h] === "send") await bump(h);
      await S.put(put);
      return { ok: true };
    });
    if (res.late) { rec.refused.push(`${h} → ${id}: ${res.late.join("; ")}`); return; }
    const status = await send(p, [h]);
    rec.added.push({ id: p.id, h, card: p.texts[h], status, at: Date.now() });
  };

  try {
    if (!me.length) { rec.finished = true; rec.note = rec.unread.length ? `material not readable yet: ${rec.unread.join(", ")}` : "nobody of this event is in the event's list with something to go on"; }
    else {
      t1 = Date.now();
      const ask = async (sys, user) => { rec.calls++; const raw = await (deps.room || deps.fast || deps.llm)([{ role: "system", content: sys }, { role: "user", content: user }], 4000); return (deps.parse ? deps.parse(raw) : null) || lastJSON(raw) || {}; };
      rec.w = wl(EROOM_SYS) + wl(body);
      const o = await ask(EROOM_SYS, body);
      lap("model", t1);
      rec.handled = Object.fromEntries(Object.entries(o.handled || {}).map(([k, v]) => [bare(k), String(v)]));
      let props = Array.isArray(o.proposals) ? o.proposals.filter((x) => x && Array.isArray(x.members)) : [], adds = Array.isArray(o.add) ? o.add.filter((x) => x && x.handle) : [];
      // the checks, then one repair call naming only the items that failed
      t1 = Date.now();
      const check = async () => {
        const bad = [], okP = [], okA = [];
        for (const pr of props) { const pb = await proposalProblems(pr); (pb.length ? bad : okP).push(pb.length ? { kind: "proposal", item: pr, problems: pb } : pr); }
        for (const ad of adds) { const pb = await addProblems(ad); (pb.length ? bad : okA).push(pb.length ? { kind: "add", item: ad, problems: pb } : ad); }
        return { bad, okP, okA };
      };
      let r = await check();
      // every failing item goes back once: a card is rewritten, a person the rules leave out is replaced or the item dropped
      const fixable = () => true;
      if (r.bad.some(fixable)) {
        const t2 = Date.now();
        const fix = await ask(REPAIR_SYS, `${body}\n\nThese could not be sent as written:\n${JSON.stringify(r.bad.filter(fixable).map((b) => ({ [b.kind]: b.item, problems: b.problems })))}`);
        rec.repaired = r.bad.filter(fixable).length;
        lap("repair", t2);
        props = [...r.okP, ...(Array.isArray(fix.proposals) ? fix.proposals.filter((x) => x && Array.isArray(x.members)) : [])];
        adds = [...r.okA, ...(Array.isArray(fix.add) ? fix.add.filter((x) => x && x.handle) : [])];
        const r2 = await check();
        rec.refused.push(...r.bad.filter((b) => !fixable(b)).map((b) => `${(b.item.members || [b.item.handle]).join("+")}: ${b.problems.join("; ")}`), ...r2.bad.map((b) => `${(b.item.members || [b.item.handle]).join("+")}: ${b.problems.join("; ")}`));
        r = r2;
      } else rec.refused.push(...r.bad.map((b) => `${(b.item.members || [b.item.handle]).join("+")}: ${b.problems.join("; ")}`));
      lap("check", t1);
      // write and send: proposals side by side (commits stay one at a time), the joins after them
      t1 = Date.now();
      await Promise.all(r.okP.map((pr) => commitProposal(pr).catch((e) => { rec.refused.push(`${pr.members.join("+")}: failed ${String(e?.message || e).slice(0, 120)}`); })));
      for (const ad of r.okA) await commitAdd(ad).catch((e) => { rec.refused.push(`${ad.handle}: failed ${String(e?.message || e).slice(0, 120)}`); });
      // whoever now has cards waiting past SHOW: told once how many, and that "看更多" sends them (match.js moreHint)
      const waited = [...rec.proposed.flatMap((x) => Object.entries(x.status || {}).filter(([, v]) => v === "wait").map(([h]) => h)), ...rec.added.filter((x) => x.status?.[x.h] === "wait").map((x) => x.h)];
      if (waited.length && !opts.dry && env.MATCH_SHOW) rec.moreHint = await serial(() => moreHint(deps, S, node, waited, contactOf, async (h) => await langOf(h) === "zh", +(env.MATCH_SHOW || C.SHOW))).catch(() => []);
      lap("send", t1);
      rec.finished = true;
    }
  } catch (e) { rec.err = String(e?.message || e).slice(0, 300); }
  // everyone handled keeps the fingerprint the room saw, so an update with nothing new is not a second turn
  // (a group: only its owners, the people the pass is for)
  if (rec.finished && !opts.dry) await st.put(Object.fromEntries(named.filter((h) => people.has(h) && !rec.unread.includes(h) && (!opts.group || (opts.group.owners || []).includes(h))).map((h) => [`erfp:${h}`, people.get(h).fp])));
  rec.ms = Date.now() - t0;
  // chat people by name in the feed, never their key
  const chatNames = Object.fromEntries([...new Set([...named, ...rec.proposed.flatMap((x) => x.members), ...rec.added.map((x) => x.h)])].filter((h) => people.get(h)?.chat).map((h) => [h, nameOf(h)]));
  if (Object.keys(chatNames).length) rec.names = chatNames;
  rec.firstCard = [...rec.proposed, ...rec.added].map((x) => x.at - t0).sort((a, b) => a - b)[0] ?? null;
  const log = await st.get("erlog") || [];
  await st.put("erlog", [...log, rec].slice(-EROOM.LOG));
  return rec;
}

// The owners pass (11-05, the user: "现在我们把真正自己建了 bot 的这些人放在一个桌，优先和这个桌去做全部上下文碰撞…你先碰出来，
// 至少有一些结果让他去选"; then "我们优先把自己已经创建了 bot、现在已经在对话的这些用户，一定要专门拿房间去碰撞"): everyone who
// built their own bot (ownerOf), those talking in the chat now first (their last message within ACTIVE_MS: deps.lastSaid),
// each in a turn of their own, read whole against the other owners whole (as many calls as the window takes), then
// against the event's other members best first (REST_CALLS calls). It runs whether or not anything changed. Each turn is
// the room's own (eroomTurn with full, its checks, writes and cards); dry: checked and reported, nothing written or sent.
// run: {id, node, dry, only?, order?, i, active?, got, proposals, refused, turns, w, state}; one slice (until deadline)
// at a time, the run kept between slices
export const ACTIVE_MS = 3 * 36e5;
// run.mode: "groups" (the matrix and its groups, all at once) unless a pass for one owner (a new owner's arrival, their
// message), which goes "each": that owner against everyone, best first, as before
export async function ownerPass(env, deps, st, run, opts = {}) {
  run.mode ||= run.only?.length === 1 ? "each" : "groups";
  return run.mode === "each" ? ownerPassEach(env, deps, st, run, opts) : ownerPassGroups(env, deps, st, run, opts);
}
// who the pass is for, those talking now first (run.order, run.active)
async function passOrder(deps, run, owners, now) {
  const ownSet = new Set(owners), members = (run.only?.length ? run.only : owners).filter((h) => ownSet.has(h));
  const last = await pool(members, 16, (h) => deps.lastSaid ? withTimeout(deps.lastSaid(h), 5e3, 0) : 0);
  const at = new Map(members.map((h, i) => [h, +last[i] || 0]));
  const active = members.filter((h) => now - at.get(h) < ACTIVE_MS).sort((a, b) => at.get(b) - at.get(a));
  const activeSet = new Set(active);
  run.active = active;
  run.order = [...active, ...members.filter((h) => !activeSet.has(h))];
}
// tasks at most n at a time, none started past the deadline
async function pooled(xs, n, f, deadline = Infinity) {
  let k = 0;
  const lane = async () => { while (k < xs.length && Date.now() < deadline) { const x = xs[k++]; await f(x); } };
  await Promise.all(Array.from({ length: Math.min(n, xs.length) }, lane));
}

// The groups pass (11-05, the user: "不就是所有人一起建好协方差矩阵，然后把相关性高的分成几组分别跑吗？"; then "做多组不同组合的 diff。
// 用不同的组合让它判断，等它判断出来，相当于把高的和低的踢出去再去做组合…所有的两两组合你都穷尽之后，再去细跑"): every pair with an
// owner in it scored at once (pairScore over the matrix: every owner, and each owner's REST_K best others); then rounds of
// judging: two different combinations of groups (clustersOf, the second never putting together two people the first did),
// every group a call at once (GROUP_PAR in flight), each reading its members whole and saying of each pair in it high, low
// or unsure. High is settled, low is out and never asked again, only the unsure are grouped anew, for at most ROUNDS rounds.
// Then the detailed round: the high pairs (and an owner with none, their best unsure ones) grouped and written up as
// suggestions with cards by the room's own turn (eroomTurn group, its checks, writes and cards), all at once.
// run.groups keeps each group (round, members, avg, w, state, verdicts, timing); a group cut off by a restart goes again,
// at most TRIES times. Groups are ROUND_GROUP people (4 to 8, "等人数多了之后，你就可以四个四个、八个八个地分"), within the
// call's weight: more people make more groups, never a bigger call, and no call ever holds everyone
// the pairs of the detailed round (keys a|b): a pair with a preset goes for someone who also has a pair with someone who
// built their own bot (11-05, the user: real bots first, presets only when there is none, or when they search themselves)
// since 11-06 no pair with a preset at all in the pass (the user: "优先推荐…真的有报的。那些预置的主要是响应用户的查询"); o.lastOnly
// keeps the earlier rule (a preset only for someone with no pair with a real bot)
export function presetsLast(fin, list, o = {}) {
  const by = new Map(list.map((p) => [p.handle, p])), ks = [...fin].map((k) => [k, k.split("|")]);
  const hasOwner = (h) => ks.some(([, ab]) => ab.includes(h) && by.get(ab[0] === h ? ab[1] : ab[0])?.owner);
  for (const [k, [a, b]] of ks) {
    const pa = by.get(a)?.preset, pb = by.get(b)?.preset;
    if (!o.lastOnly ? pa || pb : pa && pb || pa && hasOwner(b) || pb && hasOwner(a)) fin.delete(k);
  }
  return fin;
}
export const ROUND_GROUP = { MIN: 4, MAX: 8 };
export const JUDGE_SYS = `You judge, for a networking service at an event, which pairs of people should meet. You get a group of the event's people, each with everything they said and gave, and a list of pairs of them. For each pair say:
"high": each gains something specific from the other (what one seeks, the other offers or works on, or both work on the same concrete problem now);
"low": no real fit (a shared field or buzzword is not fit), or the two are one person (two entries of the same someone: the same name, work and story, e.g. a bot built twice);
"unsure": it may fit, but what you have does not tell.
Answer with ONLY JSON: {"pairs":[{"a":"handle","b":"handle","fit":"high|low|unsure"}]} with every pair listed, nothing else.`;
const pk2 = (a, b) => a < b ? `${a}|${b}` : `${b}|${a}`;
// one group judged: its people whole (as the room reads them), the pairs to judge; {pairs: {key: fit}, w, err}
export async function judgeGroup(env, deps, people, members, pairs) {
  const ps = members.map((h) => people.get(h)).filter(Boolean);
  const texts = await Promise.all(ps.map((p) => wholeOf(deps, p).catch(() => null)));
  const block = (p, t) => `@${p.handle} · ${p.name || "(no name given)"}${p.owner ? " · built their own agent" : ""}${p.chat ? " · no agent yet: known from what they said in the chat" : ""}\n` +
    (t || [p.role ? `affiliation: ${p.role}` : "", p.line ? `line: ${p.line}` : "", p.ask ? `looking for now: ${p.ask}` : "", p.seeks ? `seeks: ${p.seeks}` : "", p.offers ? `digest: ${p.offers}` : ""].filter(Boolean).join("\n")).split("\n").map((x) => `  ${x}`).join("\n");
  const body = `${ps.map((p, i) => block(p, texts[i])).join("\n\n")}\n\nPairs to judge:\n${pairs.map(([a, b]) => `- @${a} and @${b}`).join("\n")}`;
  const w = wl(JUDGE_SYS) + wl(body);
  const raw = await (deps.judge || deps.room || deps.fast || deps.llm)([{ role: "system", content: JUDGE_SYS }, { role: "user", content: body }], FULL.OUT);
  const o = (deps.parse ? deps.parse(raw) : null) || lastJSON(raw) || {}, want = new Set(pairs.map(([a, b]) => pk2(a, b))), out = {};
  for (const x of Array.isArray(o.pairs) ? o.pairs : []) { const k = pk2(bare(x?.a), bare(x?.b)), f = String(x?.fit || "").toLowerCase(); if (want.has(k) && ["high", "low", "unsure"].includes(f)) out[k] = f; }
  return { pairs: out, w };
}
async function ownerPassGroups(env, deps, st, run, opts = {}) {
  const node = run.node, deadline = opts.deadline || Date.now() + FULL.SLICE_MS, now = Date.now();
  const people = await roomPeople(env, deps, st, node, []);
  // today's pool: the pass is among those here today
  const here0 = todayPool(env) && deps.lastSaid ? await hereOf(deps, [...people.keys()], (h) => people.get(h)?.since, now) : null;
  const owners = [...people.values()].filter(realOf).filter((p) => !here0 || here0.has(p.handle)).map((p) => p.handle), ownSet = new Set(owners);
  if (!run.order) {
    await passOrder(deps, run, owners, now);
    Object.assign(run, { i: 0, got: {}, proposals: [], refused: [], turns: 0, w: 0, owners: owners.length, groups: [], rounds: [], verdicts: {}, stage: 1, planned: [], timing: {}, slices: {} });
    run.unread = (run.only || []).filter((h) => !people.has(h));
  }
  const dryPk = new Set(run.pks || []);
  let chain = Promise.resolve();
  const serial = opts.serial || ((f) => { const r = chain.then(f, f); chain = r.catch(() => {}); return r; });
  const cap = callW(env) - wl(EROOM_SYS) - 8000;
  const want = new Set(run.order), active = new Set(run.active || []);
  // everyone of the pass: the owners and each one's REST_K best others; the matrix and each one's weight
  let t1 = Date.now();
  const others = [...people.values()].filter((p) => !ownSet.has(p.handle) && !p.waiting), keep = new Set();
  for (const h of run.order) { const m = people.get(h); others.map((p) => ({ h: p.handle, s: pairScore(m, p) })).sort((a, b) => b.s - a.s).slice(0, FULL.REST_K).forEach((x) => keep.add(x.h)); }
  const list = [...owners.map((h) => people.get(h)), ...others.filter((p) => keep.has(p.handle))], idx = new Map(list.map((p, i) => [p.handle, i]));
  const M = simMatrix(list), isOwn = list.map((p) => ownSet.has(p.handle));
  const weightOf = async (p) => { const t = await wholeOf(deps, p).catch(() => null); return 400 + (t ? wl(t) : wl([p.role, p.line, p.ask, p.seeks, p.offers].join(" ")) + 1500); };
  const w = [];
  for (let i = 0; i < list.length; i += 16) w.push(...await Promise.all(list.slice(i, i + 16).map(weightOf)));
  run.timing.matrix = (run.timing.matrix || 0) + Date.now() - t1;
  run.n = list.length; run.pairs = list.reduce((n, _, i) => n + list.slice(i + 1).filter((__, k) => isOwn[i] || isOwn[i + 1 + k]).length, 0);
  const V = run.verdicts, key = (i, j) => pk2(list[i].handle, list[j].handle);
  // a pair the pass is about: someone in it built their own bot, and someone in it is whom the pass is for
  const base = (i, j) => (isOwn[i] || isOwn[j]) && (want.has(list[i].handle) || want.has(list[j].handle));
  // the group size: a few people make one group of them all (up to MAX), many make many groups of MIN to MAX
  const gmax = Math.max(2, Math.min(+(env?.EROOM_GROUP_MAX || ROUND_GROUP.MAX), Math.max(ROUND_GROUP.MIN, Math.ceil(list.length / Math.max(1, Math.round(list.length / ROUND_GROUP.MAX))))));
  const ownerMust = new Set(list.map((p, i) => want.has(p.handle) ? i : -1).filter((i) => i >= 0));
  const groupsOf = (allow, must) => {
    const a = clustersOf(M, w, { cap, must, allow, max: gmax }), together = new Set();
    for (const g of a) g.m.forEach((i) => g.m.forEach((j) => { if (i < j) together.add(`${i},${j}`); }));
    const b = clustersOf(M, w, { cap, must: new Set(), max: gmax, allow: (i, j) => allow(i, j) && !together.has(`${Math.min(i, j)},${Math.max(i, j)}`) });
    return [...a, ...b];
  };
  const toRun = (g, round, kind, allow) => ({ round, kind, members: g.m.map((i) => list[i].handle), avg: Math.round(g.avg * 1000) / 1000, w: g.w, state: "queued", tries: 0,
    ...kind === "judge" ? { judge: g.m.flatMap((i, a) => g.m.slice(a + 1).filter((j) => allow(i, j)).map((j) => [list[i].handle, list[j].handle])) } : { pairs: g.m.flatMap((i, a) => g.m.slice(a + 1).filter((j) => allow(i, j)).map((j) => [list[i].handle, list[j].handle])) } });
  const order = (gs) => gs.sort((a, b) => (+b.members.some((h) => active.has(h)) - +a.members.some((h) => active.has(h))) || b.avg - a.avg);
  const plan = async (stage) => {
    const t2 = Date.now();
    let gs = [];
    if (stage <= FULL.ROUNDS) {
      // round 1: every pair the pass is about; later: the unsure, and pairs no group has held yet (high and low are out)
      const allow = stage === 1 ? base : (i, j) => base(i, j) && (V[key(i, j)] === "unsure" || !V[key(i, j)]);
      gs = groupsOf(allow, stage === 1 ? ownerMust : new Set()).map((g) => toRun(g, stage, "judge", (i, j) => allow(i, j) && !(V[key(i, j)] === "high" || V[key(i, j)] === "low"))).filter((g) => g.judge.length);
      const n = new Set(gs.flatMap((g) => g.judge.map(([a, b]) => pk2(a, b)))).size;
      run.rounds.push({ round: stage, groups: gs.length, pairs: n, high: 0, low: 0, unsure: 0, ms: 0 });
      if (opts.onLine && gs.length) await opts.onLine(`全量碰撞第 ${stage} 轮：${gs.length} 组并行判断（${n} 对${stage === 1 ? `，${list.length} 人的矩阵` : "，拿不准的和还没碰过的"}）`);
    } else {
      // the detailed round: the high pairs, each gaining something specific from the other (11-06, the user: "还是要推双向意向的
      // 优先"); someone with none, their two best unsure ones; no cap on how many (the user: "不用加上限…关键是把真的活跃的推给他"):
      // the groups go those with someone talking now first (order)
      const fin = new Set(Object.entries(V).filter(([, f]) => f === "high").map(([k]) => k));
      for (const h of run.order) {
        const i = idx.get(h);
        if (i == null || [...fin].some((k) => k.split("|").includes(h))) continue;
        list.map((_, j) => j).filter((j) => j !== i && base(i, j) && V[key(i, j)] === "unsure").sort((a, b) => M[i][b] - M[i][a]).slice(0, 2).forEach((j) => fin.add(key(i, j)));
      }
      // a preset only for someone with no pair here with anyone who built a bot (presetsLast)
      presetsLast(fin, list);
      const allow = (i, j) => fin.has(key(i, j));
      const must = new Set([...ownerMust].filter((i) => list.some((_, j) => j !== i && allow(i, j))));
      // each fit pair its own card (11-06: 327 pairs judged fit came out as 16 suggestions from groups of up to 8, the writer
      // putting together people not judged a fit 22 times; the user: "两两全部做匹配…匹配完只要还行的就可以去推啊"); the
      // groups as before when EROOM_FINAL=groups
      gs = (env?.EROOM_FINAL === "groups" ? clustersOf(M, w, { cap, must, allow, max: gmax }) : [...fin].map((k) => k.split("|").map((h) => idx.get(h))).filter(([i, j]) => i != null && j != null).sort(([a, b], [c, d]) => M[c][d] - M[a][b]).map(([i, j]) => ({ m: [i, j], avg: M[i][j], w: w[i] + w[j] })))
        .map((g) => toRun(g, stage, "final", allow)).filter((g) => g.pairs.length);
      if (opts.onLine && gs.length) await opts.onLine(`全量碰撞细跑：${gs.length} 组并行写卡（${fin.size} 对高分）`);
    }
    run.groups.push(...order(gs));
    run.timing[`plan${stage}`] = Date.now() - t2;
  };
  const slice = (g) => { run.slices ||= {}; for (const h of g.members) if (want.has(h)) run.slices[h] = (run.slices[h] || 0) + 1; };
  const judgeOne = async (g) => {
    g.tries++; g.state = "running"; slice(g);
    const t2 = Date.now();
    try {
      const r = await judgeGroup(env, deps, people, g.members, g.judge);
      run.turns++; run.w = Math.max(run.w, r.w || 0);
      g.verdicts = r.pairs;
      Object.assign(g, { state: "done", ms: Date.now() - t2, w: r.w, ...Object.fromEntries(["high", "low", "unsure"].map((f) => [f, Object.values(r.pairs).filter((x) => x === f).length])) });
      if (opts.onTurn) await opts.onTurn({ judge: true, round: g.round, members: g.members, verdicts: r.pairs, ms: g.ms });
    } catch (e) { Object.assign(g, { state: "failed", err: String(e?.message || e).slice(0, 120), ms: Date.now() - t2 }); run.refused.push(`group ${g.members.join("+")}: failed ${g.err}`); }
  };
  const finalOne = async (g) => {
    g.tries++; g.state = "running"; slice(g);
    const t2 = Date.now();
    try {
      const rec = await eroomTurn(env, deps, st, node, [{ kind: "group", h: g.members[0], members: g.members, phase: "final" }], { full: true, group: { members: g.members, phase: "final", owners: g.members.filter((h) => ownSet.has(h)), pairs: g.pairs }, dry: run.dry, dryPk, serial });
      run.turns++; run.w = Math.max(run.w, rec.w || 0);
      for (const x of [...rec.proposed, ...rec.added]) { run.proposals.push({ group: run.groups.indexOf(g), ...x }); for (const y of x.members || [x.h]) run.got[y] = (run.got[y] || 0) + 1; }
      run.refused.push(...rec.refused);
      Object.assign(g, { state: rec.err ? "failed" : "done", proposals: rec.proposed.length + rec.added.length, refused: rec.refused.length, ms: Date.now() - t2, w: rec.w || g.w, ...rec.err ? { err: rec.err } : {} });
      if (!rec.err) { g.n = g.pairs.length; delete g.pairs; }
      if (opts.onTurn) await opts.onTurn(rec);
    } catch (e) { Object.assign(g, { state: "failed", err: String(e?.message || e).slice(0, 120), ms: Date.now() - t2 }); run.refused.push(`group ${g.members.join("+")}: failed ${g.err}`); }
  };
  const pending = (stage) => run.groups.filter((g) => g.round === stage && (g.state === "queued" || g.state === "running") && g.tries < FULL.TRIES);
  while (run.stage && Date.now() < deadline) {
    const stage = run.stage;
    if (!run.planned.includes(stage)) { await plan(stage); run.planned.push(stage); if (opts.save) await opts.save(run); }
    t1 = Date.now();
    await pooled(pending(stage), FULL.GROUP_PAR, stage <= FULL.ROUNDS ? judgeOne : finalOne, deadline);
    run.timing[`run${stage}`] = (run.timing[`run${stage}`] || 0) + Date.now() - t1;
    run.pks = [...dryPk];
    if (pending(stage).length) { if (opts.save) await opts.save(run); break; }
    for (const g of run.groups) if (g.round === stage && g.state === "running") g.state = "failed";
    if (stage <= FULL.ROUNDS) {
      // the verdicts of the round: high wins over unsure, unsure over low (one group's doubt is asked again)
      const got = {};
      for (const g of run.groups.filter((g) => g.round === stage)) for (const [k, f] of Object.entries(g.verdicts || {})) got[k] = got[k] === "high" || f === "high" ? "high" : got[k] === "unsure" || f === "unsure" ? "unsure" : "low";
      Object.assign(V, got);
      // the run stays small (one storage value): a group keeps its counts, the verdicts live in run.verdicts
      for (const g of run.groups) if (g.round === stage) { g.n = g.judge?.length || 0; delete g.judge; delete g.verdicts; }
      const r = run.rounds.find((x) => x.round === stage);
      if (r) { for (const f of ["high", "low", "unsure"]) r[f] = Object.values(got).filter((x) => x === f).length; r.ms = run.timing[`run${stage}`]; }
      let unsure = Object.values(V).some((f) => f === "unsure");
      for (let i = 0; !unsure && i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (base(i, j) && !V[key(i, j)]) { unsure = true; break; }
      run.stage = unsure && stage < FULL.ROUNDS ? stage + 1 : FULL.ROUNDS + 1;
    } else run.stage = 0;
    if (opts.save) await opts.save(run);
  }
  run.state = run.stage ? "running" : "done";
  if (run.state === "done") run.i = run.order.length;
  run.proposals = run.proposals.slice(-400); run.refused = run.refused.slice(-200);
  return run;
}

// one owner at a time against everyone (run.mode "each")
async function ownerPassEach(env, deps, st, run, opts = {}) {
  const node = run.node, deadline = opts.deadline || Date.now() + FULL.SLICE_MS, now = Date.now();
  const people = await roomPeople(env, deps, st, node, []);
  // today's pool: owners and the rest only among those here today
  const here0 = todayPool(env) && deps.lastSaid ? await hereOf(deps, [...people.keys()], (h) => people.get(h)?.since, now) : null;
  if (here0) for (const h of [...people.keys()]) if (!here0.has(h) && !(run.only || []).includes(h)) people.delete(h);
  const owners = [...people.values()].filter(realOf).map((p) => p.handle), ownSet = new Set(owners);
  if (!run.order) {
    await passOrder(deps, run, owners, now);
    Object.assign(run, { i: 0, got: {}, proposals: [], refused: [], turns: 0, w: 0, owners: owners.length, slices: {} });
  }
  const dryPk = new Set(run.pks || []);
  // commits one at a time across the owners run side by side (the room's object passes its own chain)
  let chain = Promise.resolve();
  const serial = opts.serial || ((f) => { const r = chain.then(f, f); chain = r.catch(() => {}); return r; });
  const score = (m, p) => { if (!m.sv || !p.ov) return 0; const ab = cos(m.sv, p.ov), ba = cos(p.sv, m.ov); return (2 * Math.max(ab, ba) + Math.min(ab, ba)) / 3; };
  const one = async (h) => {
    const m = people.get(h);
    if (!m) { run.unread = uniq([...run.unread || [], h]); return; }
    const alive = await aliveOf(deps, [...people.keys()], Date.now());
    // the combined score (match.js freshOrder): joined today, then wrote today, over the best by fit
    const nowT = Date.now(), joinedToday = (x) => { const p = people.get(x); return !!p && (p.chat || p.since === today(nowT)); };
    const reach = await reachNowOf(deps, [...people.keys()], nowT);
    const rank = (xs) => freshOrder(xs.map((p) => ({ h: p.handle, s: score(m, p) })).sort((a, b) => b.s - a.s), EROOM.CANDS, joinedToday, alive, nowT, reach).map((x) => x.h);
    const phases = [["owners", rank([...people.values()].filter((p) => p.handle !== h && ownSet.has(p.handle))), Infinity], ["rest", rank([...people.values()].filter((p) => p.handle !== h && !ownSet.has(p.handle) && !p.preset && !p.waiting)), FULL.REST_CALLS]];
    for (const [phase, list, calls] of phases) {
      let left = list;
      for (let c = 0; c < calls && left.length; c++) {
        const rec = await eroomTurn(env, deps, st, node, [{ kind: "owners", h, phase }], { full: true, cands: new Map([[h, left]]), dry: run.dry, dryPk, serial });
        run.turns++; run.w = Math.max(run.w, rec.w || 0); run.slices ||= {}; run.slices[h] = (run.slices[h] || 0) + 1;
        const took = rec.packed?.[h] || [];
        for (const x of [...rec.proposed, ...rec.added]) { run.proposals.push({ for: h, phase, ...x }); for (const y of x.members || [x.h]) run.got[y] = (run.got[y] || 0) + 1; }
        run.refused.push(...rec.refused.map((r) => `${h}: ${r}`));
        if (opts.onTurn) await opts.onTurn(rec);
        if (!took.length || rec.err) break;
        left = left.filter((x) => !took.includes(x));
      }
    }
  };
  while (run.i < run.order.length && Date.now() < deadline) {
    const batch = run.order.slice(run.i, run.i + FULL.PARALLEL);
    await Promise.all(batch.map((h) => one(h).catch((e) => { run.refused.push(`${h}: failed ${String(e?.message || e).slice(0, 120)}`); })));
    run.i += batch.length;
    run.pks = [...dryPk];
    if (opts.save) await opts.save(run);
  }
  run.state = run.i >= run.order.length ? "done" : "running";
  run.proposals = run.proposals.slice(-400); run.refused = run.refused.slice(-200);
  return run;
}

// the queue split into batches: at most BATCH people each, and no person in two batches (they run side by side)
// busy: people whose turn is running now (their events wait for it)
export function batchesOf(q, n = EROOM.PARALLEL, busy = new Set()) {
  const out = [], taken = new Set(busy), used = new Set();
  for (let i = 0; i < q.length && out.length < n; i++) {
    if (used.has(i)) continue;
    const node = q[i].node, b = [], hs = new Set();
    for (let j = i; j < q.length; j++) {
      const e = q[j];
      if (used.has(j) || e.node !== node) continue;
      const ps = namedOf([e]);
      if (ps.some((h) => taken.has(h))) continue;
      const add = ps.filter((h) => !hs.has(h));
      if (hs.size + add.length > EROOM.BATCH) continue;
      for (const h of add) hs.add(h);
      b.push(e); used.add(j);
    }
    for (const h of hs) taken.add(h);
    if (b.length) out.push(b);
  }
  return out;
}

// what one turn did, in a line for the live feed (pulse kind "room")
export function roomLine(rec) {
  const nm = (h) => rec.names?.[h] ? `${rec.names[h]}（聊天）` : h;
  const who = (xs) => xs.map(nm).join(", ");
  const ev = rec.events.map((e) => e.kind === "group" ? `全量碰撞一组（${e.phase === "rest" ? "自建 bot 的人和其他人" : "自建 bot 的人"}：${who(e.members || [e.h])}）` : e.kind === "owners" ? `${nm(e.h)} 全量碰撞（${e.phase === "rest" ? "其他人" : "自建 bot 的人"}）` : e.kind === "arrive" ? `${nm(e.h)} 到了${e.ask ? `（在找：${clip(e.ask, 40)}）` : ""}` : e.kind === "update" ? (e.ask ? `${nm(e.h)} 在找：${clip(e.ask, 40)}` : rec.names?.[e.h] ? `${nm(e.h)} 在聊天里说了自己` : `${e.h} 改了资料`) : `${nm(e.h)} 拒绝了 ${who(e.others || [])}`).join("；");
  // material not readable yet is said so, never "没有合适的组合" (11-05: heya, austin, alexchang "到了 → 没有合适的组合" the
  // second their bot was built, before anything of it could be read)
  const unread = rec.unread || [], later = unread.length ? `${who(unread)} 资料还没读到，稍后再碰${rec.retryIn ? `（${Math.max(1, Math.round(rec.retryIn / 6e4))} 分钟后）` : ""}` : "";
  const did = [...rec.proposed.map((p) => `提议 ${who(p.members)}${p.topic ? `（${p.topic}）` : ""}`), ...rec.added.map((x) => `${nm(x.h)} 加入 ${x.id}`)].join("；");
  return `${ev} → ${[did, later].filter(Boolean).join("；") || "没有合适的组合"}${rec.proposed.some((x) => x.dry) ? "（试跑，未发）" : ""} · ${Math.round(rec.ms / 1000)} 秒${rec.err ? ` · 出错：${rec.err}` : rec.finished ? "" : " · 没有走完"}`;
}

// the owners pass on the live feed (11-05, the ops board printed "全量碰撞 → 没有合适的组合" for each empty slice while other
// slices of the same person found matches): one line per person at the end of their pass; each slice stays in the run
// (GET /admin/eroom/ownerpass?id=)
export function passLines(run) {
  const un = new Set(run.unread || []);
  return (run.order || []).concat([...un].filter((h) => !(run.order || []).includes(h))).map((h) => un.has(h) ? `${h} 全量碰撞：资料还没读到，稍后再碰` : `${h} 全量碰撞${run.dry ? "（试跑，未发）" : ""}：${run.got?.[h] || 0} 条提议（${run.slices?.[h] || 0} 片）`);
}

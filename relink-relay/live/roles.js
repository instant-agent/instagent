import { resolveRoute, runRoute } from './http-routing.js';
import { createLogger } from "./observability.js";
import { profileOrNull, PROFILE_UNAVAILABLE } from "./context/profile-read.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/roles.js");
// Speakers and organizers come in through their own links (11-01): aie.and.bot/s/<code>, aie.and.bot/o/<code>. The
// code (KV code:<CODE> = {node, role, handle?}) is the person's own: a speaker's names the bot that was prepared for
// their talk. Guests keep the plain link and never pick a role; the role is a mark the organizers hand out.
//
// Speaker (11-02, the user): the hello shows the prepared name to confirm ("is this you?"), then lists what was prepared
// (talk, time, public accounts), says all of it can be cut, changed or added to on the review page, and asks, from the
// talk, which kinds of people they hope it draws; the guide follows their answers from there. Organizer: what they look
// after, then whether they take on particular requests (sponsors, media, ...), which can come straight to them; then
// context, goals and FAQ as anyone. An organizer's link may also name a bot already in the directory, confirmed the same way. For both, the guide then keeps
// asking what any guest is asked (what they want from the event, what they are into, their tastes), woven in.

import { PROGRAM } from "./program.js";

export const ROLES = ["speaker", "organizer"];

// Prepared context is not a bot (11-01): KV prep:<key> = {name, name_alt, affiliation, title, focus, when, links, about}
// is kept on standby for a person the organizers expect. Their link's code names it (prep), they are shown it and
// confirm, it seeds their draft, and their bot exists only once they save and confirm like anyone else. A code may
// instead name a bot that already exists (handle), which their review then builds onto.

// a yes or a no said any way ("yep, that's me!", "是的，是我", "不是，他让我先帮他看一下"); a question is neither
const YES = /^(是的?|是我|对的?|没错|确认|嗯+|好的?|yes|yep|yeah|yup|correct|right|sure|that'?s me|it'?s me|this is me)(?![a-z])/i;
// a no may come after a hedge ("好像不是我", "对不起，不是我", "sorry, not me"), and a no anywhere means it is not a yes
const NO = /^(?:(?:好像|应该|可能|其实|嗯+|呃+|额+|对不起|抱歉|sorry|um+|hmm+|actually)[\s，,.。…]*)?(不是|不对|错了|没有|no(?![a-z])|nope|not me|wrong|that'?s not|it'?s not)/i;
const NOT = /不是|不对|错了|not me|wrong|isn'?t me|not (?:him|her|them|it)/i;
const yes = (t) => YES.test(t) && !NOT.test(t) && !/[?？]/.test(t);
const no = (t) => NO.test(t);

// a code-only message ("STLVJ234") says nothing about their language: the hello follows the prepared name instead
const CJK = /[㐀-鿿]/;

// the event's own site is not one of their public accounts (11-01 sim: ai.engineer/shanghai/2026 listed first)
const EVENT_HOSTS = /(^|\.)(ai\.engineer|and\.bot)$/;
// (the same as andbot-join/sites.js liWho/liVerdict: the relay and the join are separate Workers)
// LinkedIn (11-04, the user): a profile (/in/) is read; a post or article only when the person wrote it; a company page
// never. liVerdict: "read" (theirs by its address: a post under their vanity or name, an article whose slug ends with
// it, as LinkedIn appends the author), "check" (a feed update, or a post under a vanity that matches nothing of theirs:
// read once, then kept only when the page's author is them), "company", "notTheirs"; null for a profile or a page not
// on LinkedIn
const liPlain = (s) => String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
const liParts = (s) => liPlain(s).split(/[^a-z]+/).filter(Boolean);
export function liWho(links = [], names = []) {
  const vanity = [];
  for (const u of links) {
    try { const x = new URL(String(u)), seg = x.pathname.split("/").filter(Boolean); if (/(^|\.)linkedin\.com$/i.test(x.hostname) && seg[0] === "in" && seg[1]) vanity.push(decodeURIComponent(seg[1]).toLowerCase()); } catch { /* not a link */ }
  }
  return { vanity, names: names.map(liParts).filter((p) => p.join("").length >= 4) };
}
export function liVerdict(raw, who = {}) {
  let x;
  try { x = new URL(/^https?:\/\//i.test(String(raw)) ? String(raw) : "https://" + raw); } catch { return null; }
  if (!/(^|\.)linkedin\.com$/i.test(x.hostname)) return null;
  const seg = x.pathname.split("/").filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  if (seg[0] === "in") return null;
  const vanity = who.vanity || [], names = who.names || [];
  if (seg[0] === "posts" && seg[1]) {
    const v = seg[1].split("_")[0].toLowerCase(), flat = v.replace(/[^a-z]/g, "");
    // a vanity that matches nothing they gave (a name only in Chinese, no /in/ link; a company's post) is read once and
    // kept only when the page's author is them (liByThem), as a feed update is
    return vanity.includes(v) || names.some((p) => flat.startsWith(p.join("")) || flat.startsWith([...p].reverse().join(""))) ? "read" : "check";
  }
  if (seg[0] === "pulse" && seg[1]) {
    const slug = seg[1].toLowerCase(), forms = [...vanity, ...names.flatMap((p) => [p.join("-"), [...p].reverse().join("-")])].map((f) => f.replace(/[^a-z0-9-]/g, "")).filter(Boolean);
    return forms.some((f) => slug === f || slug.endsWith("-" + f) || new RegExp(`-${f}-[a-z0-9]{1,12}$`).test(slug)) ? "read" : "notTheirs";
  }
  if (seg[0] === "feed" && seg[1] === "update" && /^urn:li:(activity|share|ugcPost):\d+$/.test(seg[2] || "")) return "check";
  return seg[0] === "company" || seg[0] === "showcase" || seg[0] === "school" ? "company" : "notTheirs";
}
const liOut = (u, who) => ["company", "notTheirs"].includes(liVerdict(u, who));
// one link per site: a blog's home and its /about, or a profile twice, are one account; a LinkedIn post or article they
// wrote is a page, not an account, and stands beside their profile; a company page or someone else's post is left out
function ownLinks(list, names = [], found = []) {
  const seen = new Set(), out = [], all = list.map(String).filter((x) => /^https?:\/\//.test(x)), who = liWho([...all, ...found], names);
  for (const u of all) {
    let h = "";
    try { h = new URL(u).hostname.replace(/^www\./, "").toLowerCase(); } catch { continue; }
    const li = liVerdict(u, who);
    if (li) { if (liOut(u, who) || seen.has(sameLink(u))) continue; seen.add(sameLink(u)); out.push(u); continue; }
    if (EVENT_HOSTS.test(h) || seen.has(h)) continue;
    seen.add(h); out.push(u);
  }
  return out.slice(0, 8);
}
// a talk as the layer keeps it may still carry the programme's id ("t51 机器人数据…")
const talkOf = (s) => String(s || "").replace(/^talk:\s*/, "").replace(/^t\d+\s+/, "");
// a bilingual title ("Kubernetes不等于Agent沙箱 / Kubernetes Is Not Your Sandbox"): the side in their language
const side = (s, zh) => { const p = String(s || "").split(" / "); return p.length === 2 && CJK.test(p[0]) && !CJK.test(p[1]) ? p[zh ? 0 : 1].trim() : String(s || ""); };

// a code with a role: kept in the person's thread, until they are through the role's first steps
export async function roleFromCode(st, code, tok) {
  if (!ROLES.includes(code?.role)) return null;
  const cur = await st.get("role");
  if (cur?.done) return cur;
  const r = { role: code.role, handle: code.handle || null, prep: code.prep || null, code: String(tok || "").toUpperCase(), at: Date.now(), ...code.shared ? { shared: true } : {} };
  await st.put("role", r);
  return r;
}

// the organisation they are listed with on the agenda (11-02, the user: the organisation after the name, never the
// job title); else the organisation part of their profile's line ("Developer Advocate, Elastic" -> Elastic)
// talks0: the agenda its caller has read already (roleFind asks for every prepared record and every speaker)
async function orgOf(env, node, handle, names, zh, fallback, talks0) {
  const talks = talks0 || await env.RL.get(`talks:${node}`, "json").catch(() => null) || [];
  const pick = (v) => !v ? "" : typeof v === "string" ? v : String((zh ? v.cn || v.en : v.en || v.cn) || "");
  for (const t of talks) for (const p of t.speakers || []) {
    if (handle && p.handle === handle || !handle && names.some((n) => n && [pick(p.name), p.name?.en, p.name?.cn].some((x) => x && sameOne(n, String(x))))) { const o = pick(p.company).trim(); if (o) return o; }
  }
  const f = String(fallback || "").split(/[(（]/)[0].trim();
  return /,\s*/.test(f) ? f.split(/,\s*/).pop().trim() : /\s(at|@)\s/i.test(f) ? f.split(/\s(?:at|@)\s/i).pop().trim() : f;
}

// what was prepared: the standby record, or else the existing bot's profile and its talk on the event's layer. A code
// naming a standby record that was never made falls back to a bot of that handle (11-01: the named organizers' codes
// said prep:<h>, their bots exist).
// what a draft composes itself and must not take in again from a prepared bot: their aims and their own introduction
const SYNTH = /^(这次想达成和兴趣|This time and interests|自我介绍（本人|Introduction \(written by them)/;
// one link however it is written: no scheme, no www., no trailing slash, case aside
const sameLink = (u) => String(u || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
// what was prepared, into their draft (11-04, the user: every prepared link on the review page, already read, each one
// theirs to take out or correct): every source the prepared bot holds comes with its text and is read at once, links on
// their site rows; the prepared links it holds no text for are read as before, all of them (not five); all of it marked
// as the organizers'. The bot is built again from the draft, so what they take out or correct there is what it keeps
async function bringPrepared(env, d, call, handle, s, seed, zh) {
  // a link whose text was only stitched from an older bot's chunks may miss a short tail: it is read again instead
  const bot = handle && d?.sources ? (await d.sources(env, handle).catch(() => [])).filter((x) => !SYNTH.test(x.label || "") && !(x.stitched && x.url)) : [];
  // a standby record (no bot) whose links were read ahead (prepRead): those texts, kept beside the record
  const who = liWho([...s.links || [], ...s.found || []], [s.name, s.alt]);
  const ahead = !handle && s.prep ? (await env.RL.get(`prepsrc:${s.prep}`, "json").catch(() => null) || []).filter((x) => x && x.text && !liOut(x.url, who)) : [];
  const whole = [...bot, ...ahead.map(({ label, url, text }) => ({ label, url, text, role: "self" }))];
  if (whole.length) await call("im/prepared", { items: whole.map(({ label, url, text, role }) => ({ label, url, text, role })), name: s.name });
  const held = new Set(whole.map((x) => sameLink(x.url)).filter(Boolean)), rest = (s.links || []).filter((u) => !held.has(sameLink(u)) && !liOut(u, who));
  if (seed || rest.length) await call("im/text", { links: rest, text: seed, label: zh ? "活动方准备的" : "Prepared by the organizers", by: "organizers", name: s.name });
}
async function prepared(env, d, role, node, zh, talks0) {
  const pr = role.prep ? await env.RL.get(`prep:${role.prep}`, "json").catch(() => null) : null;
  if (pr) return {
    name: String(pr.name || role.prep), alt: String(pr.name_alt || ""), affiliation: await orgOf(env, node, null, [pr.name, pr.name_alt], zh, pr.org || pr.title || pr.affiliation, talks0),
    talk: talkOf(!zh && pr.focus_en || pr.focus), when: String(!zh && pr.when_en || pr.when || ""), about: String(pr.about || pr.affiliation || "").slice(0, 1200),
    links: ownLinks(Object.values(pr.links || {}).flat(), [pr.name, pr.name_alt], pr.found_links || []), prep: role.prep, found: pr.found_links || []
  };
  const handle = role.handle || role.prep;
  if (!handle) return null;
  const p = await d.profile(env, handle).catch(() => null);
  if (!p) return null;
  const lay = (await env.RL.get(`node:${node}:layers`, "json").catch(() => null) || {})[handle] || {};
  return {
    handle, name: String(p.name || handle), affiliation: await orgOf(env, node, handle, [p.name], zh, p.affiliation, talks0),
    talk: side(talkOf(lay.focus || p.focus), zh), when: String(lay.presence || ""),
    links: ownLinks(Object.values(p.links || {}).flat(), [p.name]), sources: (p.sourceIndex || []).length
  };
}

// loose: the name they type against the prepared one, either script, any order, case and spacing aside
// a name with an alias in brackets ("杨滢（屠龙的胭脂井）", "丁皓（Xuanwo）") matches on either part, or the whole
function sameName(said, name) {
  // a shared talk ("David Li & Alex Triplett", "李正楠、Alex Triplett") matches either person
  const alts = [name, ...String(name || "").split(/[(（)）&、，,]|\s+and\s+/)].map((x) => x.trim()).filter(Boolean);
  return alts.some((x) => sameOne(said, x));
}
function sameOne(said, name) {
  const n = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z㐀-鿿]+/g, " ").trim();
  const a = n(said), b = n(name);
  if (!a || !b) return false;
  if (a.replace(/ /g, "") === b.replace(/ /g, "")) return true;
  const bw = b.split(" ").filter((w) => w.length > 1), aw = new Set(a.split(" "));
  if (bw.length > 0 && bw.every((w) => aw.has(w) || a.includes(w))) return true;
  // the first name or the surname alone ("Satvik" for Satvik Sinha): the card they are shown next is the check
  if (bw.some((w) => w.length >= 3 && /^[a-z]+$/.test(w) && aw.has(w))) return true;
  // a Chinese name inside what they said ("我是吕峻"), or a two-character given name ("飞虎")
  const bz = b.replace(/ /g, ""), az = a.replace(/ /g, "");
  return CJK.test(bz) && bz.length >= 2 && (az.includes(bz) || (az.length >= 2 && bz.endsWith(az)));
}

// "我是 X" / "I'm X": the name alone
const nameOf = (t) => String(t || "").replace(/^(我是|我叫|叫我|i'?m|i am|my name is|this is|it'?s)\s*/i, "").replace(/[\s。.!！~～]+$/, "").trim().slice(0, 80);

// how they want to hear from the audience, and which contacts they share (the speaker's answer to that question).
// Read by the model (11-02): the answer to "whom do you hope the talk draws" comes in this step too, and words like
// "之后" or "github" in it are not a setting; a contact held back ("微信先不给") is not shared. Without the model only a
// word about timing counts, and a contact followed by a no is left out.
const PREF = /汇总|定时|马上|立刻|实时|及时|茶歇|digest|summar|right away|immediately|real.?time|as it comes|in the breaks/i;
const SHARE = [["微信", "WeChat", /微信|wechat|weixin/i], ["邮箱", "Email", /邮箱|邮件|e-?mail/i], ["LinkedIn", "LinkedIn", /linkedin|领英/i], ["GitHub", "GitHub", /github/i], ["X", "X", /\bx\b|twitter|推特/i], ["电话", "Phone", /电话|手机|phone/i]];
const WHEN = ["breaks", "hour", "count"];
function prefsOf(t) {
  const digest = /汇总|定时|茶歇|休息|结束后|攒|digest|summar|breaks?\b/i.test(t), now = /马上|立刻|实时|及时|right away|immediately|real.?time|as it comes/i.test(t);
  const notify = digest ? "digest" : now ? "now" : null;
  const held = (x) => new RegExp(`(${x[2].source})[^，,。.；;]{0,4}(先)?(不|别|don'?t|not|no)`, "i").test(t);
  return { notify, when: notify === "digest" && /茶歇|休息|breaks?\b/i.test(t) ? ["breaks"] : [], share: SHARE.filter((x) => x[2].test(t) && !held(x)), noshare: SHARE.filter((x) => x[2].test(t) && held(x)), rest: "" };
}
async function prefsRead(o, t) {
  if (!o.ask) return PREF.test(t) ? prefsOf(t) : null;
  const sys = `A speaker at an event is setting up their profile in a chat. The network's last message to them was: "${String(o.asked || "").replace(/\s+/g, " ").slice(0, 500)}". Read their reply. Output only JSON: {"prefs":false,"notify":null,"when":[],"share":[],"noshare":[],"rest":""}.
- prefs: true only if the reply says how they want to get comments and requests from the audience (right away, or saved up and sent together) or which contacts they are happy to give out. Whom they hope the talk draws, wanting to work with people later, or their links and material are not preferences.
- notify: "now" (right away) or "digest" (saved up), or null if not said.
- when (for a digest): any of "breaks" (in the breaks), "hour" (every hour), "count" (once a few are waiting); [] if not said.
- share: contacts they are happy to give out, from WeChat, Email, LinkedIn, GitHub, X, Phone. noshare: those they hold back or refuse ("微信先不给" puts WeChat here, not in share).
- rest: the parts of the reply about anything else (whom they hope to meet, their talk, what they want, material), copied word for word; "" if none.`;
  const a = String(await o.ask([{ role: "system", content: sys }, { role: "user", content: t.slice(0, 1500) }], 600).catch(() => "") || "");
  const i = a.indexOf("{"), j = a.lastIndexOf("}");
  let d = null; try { d = i >= 0 && j > i ? JSON.parse(a.slice(i, j + 1)) : null; } catch (e) { d = null; }
  if (!d) return PREF.test(t) ? prefsOf(t) : null;
  if (!d.prefs) return null;
  const pick = (l) => SHARE.filter((x) => (Array.isArray(l) ? l : []).some((v) => String(v).toLowerCase() === x[1].toLowerCase()));
  const noshare = pick(d.noshare);
  return { notify: ["now", "digest"].includes(d.notify) ? d.notify : null, when: (Array.isArray(d.when) ? d.when : []).filter((x) => WHEN.includes(x)), share: pick(d.share).filter((x) => !noshare.includes(x)), noshare, rest: String(d.rest || "").trim() };
}

// the official programme's picture of a speaker's session (aie.and.bot/program/<lang>/<id>.jpg), by their name
function talkShot(s, zh) {
  const names = [s.name, s.alt].filter(Boolean);
  const hit = PROGRAM.sessions.find((x) => x.names.some((n) => names.some((m) => sameName(m, n) || sameName(n, m))));
  if (!hit) return null;
  const lang = zh ? "zh" : "en", link = `${PROGRAM.url}#session-${hit.id}`;
  return { id: hit.id, lang, img: `${PROGRAM.pics}/${lang}/${hit.id}.jpg`, cap: (zh ? "官方议程：" : "On the official programme: ") + link };
}

const T = {
  // the prepared name, to confirm before anything else
  helloSpeaker: (zh, net, s) => zh ? `你好，欢迎来 ${net} 分享。这里是 a network：每位来宾都带着自己的 context 来，你的已经按这次分享准备好了。\n\n先确认一下：你是 ${s.name}${s.affiliation ? `（${s.affiliation}）` : ""} 吗？` : `Hi, and welcome to ${net} as a speaker. This is a network: everyone here comes with their own context, and yours is already prepared from your talk.\n\nFirst, are you ${s.name}${s.affiliation ? ` (${s.affiliation})` : ""}?`,
  helloOrganizerNamed: (zh, net, s) => zh ? `辛苦啦，${net} 的组织者。这个网络会鼓励来宾带入更多自己的上下文，有相关的问题也可以转达给你们。你的资料我们已经准备好了。\n\n先确认一下：你是 ${s.name}${s.affiliation ? `（${s.affiliation}）` : ""} 吗？` : `Thank you for all the work, organizer of ${net}. This network encourages guests to bring more of their own context, and questions about the event can be passed on to you. Yours is already prepared.\n\nFirst, are you ${s.name}${s.affiliation ? ` (${s.affiliation})` : ""}?`,
  area: (zh) => zh ? "你在这次会议里主要负责哪一块？" : "Which part of the event do you look after?",
  helloOrganizer: (zh, net) => zh ? `辛苦啦，${net} 的组织者。这个网络会鼓励来宾带入更多自己的上下文，有相关的问题也可以转达给你们。我先确认下你的名字？` : `Thank you for all the work, organizer of ${net}. This network encourages guests to bring more of their own context, and questions about the event can be passed on to you. First, may I have your name?`,
  areaAsk: (zh, name) => zh ? `好的${name ? `，${name}` : ""}。你在这次会议里主要负责哪一块？` : `Thanks${name ? `, ${name}` : ""}. Which part of the event do you look after?`,
  // what was prepared, listed once they confirm; the review page is where any of it is cut or changed
  prepared: (zh, s) => {
    const c = zh ? "：" : ": ";
    return (zh ? "好，我们为你准备了这些，已经放进你的资料：" : "Great. Here is what we prepared, now in your profile:") + "\n" + [
      `• ${s.name}${s.affiliation ? ` · ${s.affiliation}` : ""}`,
      s.talk ? `• ${zh ? "分享" : "Talk"}${c}${s.talk}` : "",
      s.when ? `• ${zh ? "时间地点" : "When and where"}${c}${s.when}` : "",
      s.links.length ? `• ${zh ? "公开账号和主页" : "Public accounts and pages"}${c}${s.links.slice(0, 4).join("  ")}` : ""
    ].filter(Boolean).join("\n") + "\n\n" + (zh ? "最后在确认页上，这些都可以删减和调整；slides、论文、代码或别的内容，也随时可以发我加进来。" : "On the review page at the end, you can cut or change any of this; slides, papers, code or anything else can be sent here any time.");
  },
  confirmAgain: (zh, s) => zh ? `想先确认一下，你是 ${s.name} 本人吗？` : `Just to be sure: are you ${s.name}?`,
  notYou: (zh) => zh ? "好，那这条链接可能不是给你的。按普通参会者加入也可以：发我你的链接或者说说你在做什么。" : "OK, then this link may not be meant for you. You can still join as an attendee: send me your links or tell me what you work on.",
  // the shared link's check that it is them (11-05, the user: "问两个从他资料里来的问题，如果回答靠谱就是他；如果不靠谱，还可以继续问")
  check: (zh, s, q) => zh ? `好的。${s.name} 这边已经有现场为你准备好的 bot，还有参会者在给你留言。交给你之前，先确认一下是你本人，说几句关于你的话，你回「对」或「不对」就行：\n\n「${q}」` : `Great. There is a bot already prepared for ${s.name}, with people at the event leaving notes for you. Before it is yours, a few lines about you to be sure it is you; reply true or false:\n\n"${q}"`,
  checkNext: (zh, ok, q) => (zh ? (ok ? "好。下一句：" : "好像没对上，换一句：") : (ok ? "Good. Next: " : "That doesn't quite match; another one: ")) + "\n\n" + (zh ? `「${q}」` : `"${q}"`),
  checkFail: (zh) => zh ? "这几个没对上，先不把准备好的 bot 交给你，我们的同事会再确认一下。你现在可以照常建自己的：发我你的链接，或者说说你在做什么。" : "Those didn't match, so the prepared bot stays put for now; our team will check. You can still set up your own: send me your links or tell me what you work on.",
  used: (zh) => zh ? "这条嘉宾链接已经有人确认过了。如果那不是你，请联系组织者。现在你可以按普通参会者加入。" : "Someone has already confirmed this speaker link. If that was not you, please tell the organizers. You can still join as an attendee.",
  // the first question, when the model cannot write one from the talk
  attract: (zh, talk) => zh ? `${talk ? `你这次讲「${talk}」，` : ""}最希望吸引哪些人来找你聊？比如在做相关项目的人、想合作或招人的团队，说说看。` : `${talk ? `With your talk on "${talk}", w` : "W"}ho do you most hope it brings to you? People building something related, teams looking to work together or hire: tell me.`,
  prefsTaken: (zh, p, took) => {
    const at = p.when.includes("breaks") ? (zh ? "茶歇时" : " in the breaks") : p.when.includes("hour") ? (zh ? "每小时" : " every hour") : p.when.includes("count") ? (zh ? "攒够几条时" : " once a few are waiting") : "";
    const how = p.notify === "now" ? (zh ? "听众的评论和认识请求会马上转给你" : "comments and requests to meet you will reach you right away")
      : p.notify === "digest" ? (zh ? `听众的评论和认识请求会攒着，${at}汇总给你` : `comments and requests to meet you will be saved up and sent together${at}`) : "";
    const share = p.share.length ? (zh ? `愿意留给大家的联系方式：${p.share.map((x) => x[0]).join("、")}` : `contacts you share: ${p.share.map((x) => x[1]).join(", ")}`) : "";
    const held = p.noshare.length ? (zh ? `${p.noshare.map((x) => x[0]).join("、")}先不给` : `not giving out ${p.noshare.map((x) => x[1]).join(", ")}`) : "";
    const got = [how, share, held].filter(Boolean).join(zh ? "；" : "; ");
    return (zh ? `记下了：${got}。确认页上能改。` : `Noted: ${got}. You can change it on the review page.`) + (took ? (zh ? "链接也收到了，正在读。" : " Got the links too, reading them now.") : "")
      + "\n\n" + (zh ? "还有 slides、代码，或者你自己这次想认识什么人，都可以接着说。" : 'Slides, code, or whom you hope to meet yourself this time: keep going.');
  },
  needsAsk: (zh) => zh
    ? "收到。你负责的这块，有没有专门对接的需求？比如赞助、媒体、志愿者，或者某类参会者的问题。有的话，这类请求可以直接转给你（确认页能改）。"
    : "Got it. Do you take on particular requests in that? Sponsors, media, volunteers, or questions from a certain kind of attendee. If so, those can come straight to you (you can change that on the review page).",
  organizerNext: (zh, took) => (zh ? (took ? "记下了，这类请求会直接转给你。" : "好。") : (took ? "Noted: those requests will come straight to you. " : "OK. ")) + (zh
    ? "接下来和其他来宾一样：发我你的链接或资料，说说这次你自己想认识谁、最近在关注什么。FAQ 可以直接上传文档，也可以直接说。最后在确认页上都能删改。"
    : "From here it is as for any guest: send me your links or material, and tell me whom you hope to meet this time and what you are into lately. For FAQ, upload a doc or just say it here. You can cut or change everything on the review page at the end."),
  faqTaken: (zh) => zh
    ? "收到，这些会放进你的 context：参会者问到就照这个答，答不了的转给你。还有就接着发。"
    : 'Got it. This goes into your context: when attendees ask, they are answered from it, and what it does not cover comes to you. Send more any time.'
};

// for the setup guide's prompt: what this person is here as
export function roleGuide(role) {
  const also = " Like any guest, they also have their own reasons to be here: until they say they are done, weave in, one at a time and only where the conversation leads there, what they want from the event themselves (who they hope to meet, what they hope to find), what they are into lately, and their tastes outside work (hobbies, places, what they read or listen to). Ask from what they just said, never as a form, and skip what the recent turns or their material already show.";
  if (role?.role === "speaker") return `This person is a SPEAKER at the event${role.talk ? `, giving the talk "${role.talk}"` : ""}; their talk and public accounts are already in their profile, and they were just asked which kinds of people they hope the talk draws to them. Follow their answers one step at a time: who exactly those people are, what they would do together (work together, hire, get feedback, try what they built), then what they are after themselves. Suggest material around the talk (slides, papers, code, the one takeaway) where it fits. Later, once, ask how they want to get comments and requests from the audience (right away, a digest, only in breaks) and which contacts they are happy to share. How they want to hear from the audience is a setting, not something they want from the event: never put it among their goals.` + also;
  if (role?.role === "organizer") return `This person is an ORGANIZER of the event${role.area ? `, looking after: ${role.area}` : ""}. Requests about what they look after can come straight to them. They were already told they can upload a FAQ doc or just say it: never ask for FAQ or bring it up again. FAQ they send is material attendees are answered from, not a question to answer. Otherwise gather their context (links, docs) as for anyone.` + also;
  return "";
}

// the role's first steps, before the usual setup. Returns a reply, or null to go on with the usual setup.
// o: {env, st, t, zh, net, node, contact, ob, save, reply, call, d, done, links, ask (the model), asked (the network's
// last message, which this one answers), pic (a programme picture to send after the reply)}
export async function roleOnboard(o) {
  const { env, st, t, net, node, contact, ob, save, reply, call, d } = o;
  // through the name and the check, the hello's language holds unless they write Chinese ("Xuanwo" is a name, not English)
  const zh = ["name", "confirm"].includes(ob.rstep) && "rzh" in ob && !CJK.test(t) ? ob.rzh : o.zh;
  const role = await st.get("role");
  if (!role || ob.rstep === "off") return null;
  // after the first steps: the speaker's answer on how to hear from the audience, the organizer's FAQ
  if (ob.rstep === "prefs" || ob.rstep === "faq") return role.done ? afterSteps(o, role) : null;
  if (role.done) return null;
  const drop = async () => { await st.delete("role"); await save({ rstep: "off" }); };
  const plainOrg = async () => {
    if (!ob.rstep) { await save({ rstep: "oname", helloed: true }); return reply(T.helloOrganizer(zh, net), "role-hello"); }
    if (ob.rstep === "oname" && t) {
      const name = nameOf(t);
      if (name) { await st.put("im:name", name); await call("im/role", { role: "organizer", name }); }
      await save({ rstep: "area" });
      return reply(T.areaAsk(zh, name), "role-name");
    }
    if (ob.rstep === "area" && t) return organizerArea(o, role);
    if (ob.rstep === "needs" && t) return organizerNeeds(o, role);
    return null;
  };
  if (role.role === "organizer" && !role.handle && !role.prep) return plainOrg();
  // a speaker, or an organizer whose link names a bot already in the directory
  const s = await prepared(env, d, role, node, zh);
  const org = role.role === "organizer";
  // an organizer's link whose record and bot are both gone is still an organizer's link
  // nothing prepared and no bot (11-02: a speaker's code went to the usual setup without a word): said in the log
  if (!s) { projectLog.error("role: nothing prepared", 305, role.code, role.prep || role.handle || ""); if (org) { await st.put("role", { ...role, handle: null, prep: null }); return plainOrg(); } await drop(); return null; }
  if (org && ob.rstep === "area" && t) return organizerArea(o, role, s);
  if (org && ob.rstep === "needs" && t) return organizerNeeds(o, role);
  if (!ob.rstep) {
    // the hello in the language of the prepared name, not of the code they sent; the name is shown to confirm
    const hz = CJK.test(s.name + (s.alt || "")) || (!/[a-z]{2}/i.test(s.name) && zh);
    await save({ rstep: "confirm", helloed: true, rzh: !!hz });
    // the organisation and talk in the hello's language
    const sh = !!hz === !!zh ? s : await prepared(env, d, role, node, !!hz) || s;
    return reply(org ? T.helloOrganizerNamed(hz, net, sh) : T.helloSpeaker(hz, net, sh), "role-hello");
  }
  // a thread from before 11-02 stopped at the name: it is asked to confirm the shown name instead
  if (ob.rstep === "name") { await save({ rstep: "confirm" }); return reply(T.confirmAgain(zh, s), "role-shown"); }
  if (ob.rstep === "confirm") {
    // their own name typed back counts as a yes; another name is a no
    const named = !yes(t) && !no(t) && !/[?？]/.test(t) && t.length <= 40 && /^(我是|我叫|i'?m|i am|my name is|this is|it'?s)/i.test(t);
    const isThem = yes(t) || sameName(t, s.name) || (s.alt && sameName(t, s.alt));
    // ("我是本人" is a yes: with the model there, another name is left to it)
    if (no(t) || (named && !isThem && !o.ask)) { await drop(); return reply(T.notYou(zh), "role-off"); }
    // anything else ("嗯对，是我本人", "that's my talk, yes", "我是他的助理"): the model reads whether they said it is them
    const said = !isThem && !no(t) && t && o.ask ? await confirmOf(o, s, t) : null;
    if (said === "no") { await drop(); return reply(T.notYou(zh), "role-off"); }
    if (!isThem && said !== "yes") {
      const again = (ob.ragain || 0) + 1;
      if (again > 2) { await drop(); return reply(T.notYou(zh), "role-off"); }
      await save({ ragain: again });
      return reply(T.confirmAgain(zh, s), "role-shown");
    }
    // the link claims the prepared bot once: the first contact to confirm keeps it
    const k = `rolecode:${role.code}`, by = await env.RL.get(k);
    if (by && by !== contact) { await drop(); return reply(T.used(zh), "role-used"); }
    await env.RL.put(k, contact);
    const handle = role.handle || s.handle || null;
    await call("im/role", { role: role.role, ...handle ? { handle } : {}, name: s.name });
    const seed = [s.talk && (zh ? `这次在 ${net} 的分享：${s.talk}` : `Talk at ${net}: ${s.talk}`), s.when, s.about || s.affiliation].filter(Boolean).join("\n");
    await bringPrepared(env, d, call, handle, s, seed, zh);
    // their session as the official programme shows it, after the list (11-02)
    const shot = !org && o.pic ? talkShot(s, zh) : null;
    if (shot) o.pic(shot);
    if (org) { await st.put("role", { ...role, handle }); await save({ rstep: "area" }); return reply(T.prepared(zh, s) + "\n\n" + T.area(zh), "role-shown-ok"); }
    await st.put("role", { ...role, handle, talk: s.talk || "", done: Date.now() });
    await save({ rstep: "prefs", started: Date.now(), asked: true, mat: (ob.mat || 0) + 1 });
    return reply(T.prepared(zh, s) + "\n\n" + await attractAsk(o, zh, s), "role-speaker");
  }
  return null;
}

// what an organizer looks after: their mark on the review page, and their first words
async function organizerArea(o, role, s = null) {
  const { st, t, zh, ob, save, reply, call } = o;
  const handle = role.handle || s?.handle || null;
  await call("im/role", { role: "organizer", ...handle ? { handle } : {}, area: t.slice(0, 300) });
  await call("im/say", { text: t, asked: o.asked || T.area(zh) });
  await st.put("role", { ...role, handle, area: t.slice(0, 300) });
  await save({ rstep: "needs", started: Date.now(), asked: true, mat: (ob.mat || 0) + 1 });
  return reply(T.needsAsk(zh), "role-area");
}

// the requests an organizer takes on (sponsors, media, ...): added to what they look after, so those come to them;
// "no" goes on to the usual setup
async function organizerNeeds(o, role) {
  const { st, t, zh, save, reply, call } = o;
  const none = no(t) || /^(没有|暂时没有|无|不用|nothing|none|not really)/i.test(t.trim());
  const area = none ? role.area || "" : [role.area, (zh ? "对接：" : "takes requests on: ") + t].filter(Boolean).join(zh ? "；" : "; ").slice(0, 300);
  if (!none) { await call("im/role", { role: "organizer", ...role.handle ? { handle: role.handle } : {}, area }); await call("im/say", { text: t, asked: o.asked || T.needsAsk(zh) }); }
  await st.put("role", { ...role, area, done: Date.now() });
  await save({ rstep: "faq" });
  return reply(T.organizerNext(zh, !none), "role-organizer");
}

// whether what they said confirms they are the prepared person: yes, no, or unclear (a question, something else)
async function confirmOf(o, s, t) {
  const sys = `Someone opened a personal link and was asked whether they are ${s.name}${s.affiliation ? ` (${s.affiliation})` : ""}. Read their reply. Output only one word: yes (they say they are that person), no (they say they are not, e.g. someone else, an assistant, a colleague), or unclear (a question, or anything else).`;
  const a = String(await o.ask([{ role: "system", content: sys }, { role: "user", content: t.slice(0, 300) }], 10).catch(() => "") || "").toLowerCase();
  return /\byes\b/.test(a) ? "yes" : /\bno\b/.test(a) ? "no" : null;
}

// the speaker's first question, from their talk: which kinds of people they hope it draws, with two or three kinds that
// fit this talk as examples; the plain line when the model is not there or says nothing usable
async function attractAsk(o, zh, s) {
  if (!o.ask || !s.talk) return T.attract(zh, s.talk);
  const sys = `You write one question to a speaker at ${o.net}, right after they confirmed the profile prepared for them. From their talk, ask which kinds of people they most hope the talk brings to them, and name two or three concrete kinds that fit this talk as examples (people building a particular thing, teams facing a particular problem, those who could use or fund what they made). One or two short lines in ${zh ? "Chinese (Simplified), using 你, no ～, no customer-service tone" : "English"}, plain text, no preamble, no quotes around it. Output only the question.`;
  const q = String(await o.ask([{ role: "system", content: sys }, { role: "user", content: `Talk: ${s.talk}${s.about ? `\nAbout the speaker and the talk: ${s.about.slice(0, 800)}` : ""}${s.affiliation ? `\nAffiliation: ${s.affiliation}` : ""}` }], 400).catch(() => "") || "").trim().replace(/^["“「]|["”」]$/g, "");
  return q && q.length < 500 && /[?？]/.test(q) ? q : T.attract(zh, s.talk);
}

// after the first steps (11-01 sim): a speaker's word on how to hear from the audience is a setting, not a goal for
// the event, so it goes to their preferences and never into their goals or introduction; an organizer's FAQ is
// material for their own agent, not a question for the network to answer. "That's all", files, a question and
// anything else go on as usual.
async function afterSteps(o, role) {
  const { t, zh, ob, save, reply, call, done, links = [] } = o;
  if (!t || done) { if (done) await save({ rstep: "done" }); return null; }
  const wl = t.length + (t.match(/[㐀-鿿]/g) || []).length;
  if (ob.rstep === "prefs") {
    const p = await prefsRead(o, t);
    if (!p) return null;
    await call("im/role", { role: "speaker", ...role.handle ? { handle: role.handle } : {}, prefs: { ...p.notify ? { notify: p.notify } : {}, ...p.when.length ? { when: p.when } : {} }, share: p.share.map((x) => x[1]), noshare: p.noshare.map((x) => x[1]) });
    if (links.length) await call("im/text", { links: links.slice(0, 5) });
    // the rest of the message (whom they hope to meet, a point of the talk) is kept as anything they say
    const rest = p.rest && p.rest !== t ? p.rest : "";
    if (rest.length > 6) await call("im/say", { text: rest, ...o.asked ? { asked: o.asked } : {} });
    await save({ rstep: "done" });
    return reply(T.prefsTaken(zh, p, links.length > 0), "role-prefs");
  }
  // the organizer's FAQ (11-02): only what reads as one (named so, or questions with their answers); anything else is
  // their context and goals, as anyone's
  const qa = t.split(/\n+/).filter((l) => /[?？]/.test(l)).length >= 2 && wl >= 40;
  if (!/FAQ|常见问题|常被问|经常问|Q\s*[:：]|问\s*[:：]/i.test(t) && !qa) return null;
  await call("im/text", { text: t, label: zh ? "组织者给的 FAQ" : "FAQ from the organizer", ...links.length ? { links: links.slice(0, 5) } : {} });
  await save({ mat: (ob.mat || 0) + 1 });
  return reply(T.faqTaken(zh), "role-faq");
}

// ---------- the role links in the harness (11-04, the user: "把给speaker 和 organizer的专门进入链接链路做好") ----------
// Since every chat goes through the harness, the steps above no longer run. The harness model is told what the link
// says (roleState) and does the same steps as tools: who they are among the prepared speakers (roleFind), that it is
// them (roleConfirm: the prepared talk, links and words go into their draft, their session's picture is shown), what
// an organizer looks after (roleArea), or that the link is not theirs (roleDrop). A poster's link is shared by every
// speaker or organizer (code {role, shared: true}); a personal link names the person (prep or handle). Whether they
// said yes, who they are, and what they look after is the model's reading, never a pattern.

// all the speakers prepared for the event (KV prep:*), as the model is shown them
async function preps(env) {
  const out = [];
  let cursor;
  do {
    const pg = await env.RL.list({ prefix: "prep:", cursor });
    for (const k of pg.keys) out.push(k.name.slice(5));
    cursor = pg.list_complete ? null : pg.cursor;
  } while (cursor);
  return out;
}
// every speaker and host on the official programme (11-04, the user: "这不是 50 多个人吗？为什么变 30 多个？"): only 32
// have a prepared record (prep:*), so the others are made from the programme itself: their session's title, day, time
// and room, and their organisation from the event's talks; a programme name that matches a prepared record is that record
function progPeople(zh) {
  const out = [];
  for (const x of PROGRAM.sessions) (x.names || []).forEach((name, i) => {
    const l = (zh ? x.zh : x.en) || x.en || {};
    out.push({ key: `prog-${x.id}-${i}`, name, talk: String(l.title || ""), when: [l.day, x.start && x.end ? `${x.start}–${x.end}` : "", l.room].filter(Boolean).join(" · ") });
  });
  return out;
}
async function fromProgram(env, node, key, zh) {
  const p = progPeople(zh).find((x) => x.key === key);
  if (!p) return null;
  return { name: p.name, alt: "", affiliation: await orgOf(env, node, null, [p.name], zh, ""), talk: p.talk, when: p.when, about: "", links: [] };
}
const brief = (s, key) => ({ key, name: s.name, ...s.alt ? { also: s.alt } : {}, ...s.affiliation ? { affiliation: s.affiliation } : {}, ...s.talk ? { talk: s.talk } : {}, ...s.when ? { when: s.when } : {} });

// what STATE says about the link they came through
export async function roleState(env, d, role, node, zh) {
  if (!ROLES.includes(role?.role)) return [];
  const org = role.role === "organizer", what = org ? "ORGANIZER" : "SPEAKER";
  if (role.check) return [`They came in through the event's SPEAKER link and said they are ${role.check.name}, for whom a bot is prepared. To be sure it is them, they were shown this line about them and asked whether it is true: ${JSON.stringify(role.check.qs[role.check.i].q)}. Their reply to it, in any words (also "I don't know"), is role_check {answer}; never say whether it is true or hint at it. Anything else they ask is answered as usual, and the question is put again after.`];
  if (role.done || role.confirmed) {
    const who = role.name ? ` as ${role.name}` : "";
    return [`They came in through the event's ${what} link and are confirmed${who}${role.talk ? `, giving the talk "${role.talk}"` : ""}${role.area ? `, looking after: ${role.area}` : ""}; what was prepared is in their profile. ${roleGuide(role)}`];
  }
  const s = role.prep || role.handle ? await prepared(env, d, role, node, zh).catch(() => null) : null;
  if (s) return [`They came in through a personal ${what} link prepared for ${JSON.stringify(brief(s, role.prep || role.handle))}. Not confirmed yet: before anything else, ask whether they are this person, showing the name${s.affiliation ? " and organisation" : ""}; their yes in any words is role_confirm {}, a no (someone else, an assistant) is role_drop {}.`];
  if (org) return [`They came in through the event's ORGANIZER link (shared by all organizers). Thank them for the work, ask their name and which part of the event they look after; role_area {name, area, requests?} keeps it (requests: what kind of attendee requests can come straight to them). Then setup goes on as for anyone.`];
  return [`They came in through the event's SPEAKER link (shared by all speakers). Before anything else, welcome them as a speaker and ask who they are; with their name, role_find {name} lists the speakers and hosts on the event's programme who may be them. Show the one that fits (name, organisation, talk) and ask whether that is them; their yes is role_confirm {key}. If none fits, or they say they are not a speaker, role_drop {} and go on as for any guest.`];
}

// the prepared speakers whose name fits what they said; with no close one, all of them, for the model to judge
export async function roleFind(env, d, node, name, zh) {
  const said = String(name || "").trim().slice(0, 80);
  if (!said) return { info: "role_find needs the name they gave" };
  const all = [], talks = await env.RL.get(`talks:${node}`, "json").catch(() => null) || [];
  for (const key of await preps(env)) {
    const s = await prepared(env, d, { prep: key }, node, zh, talks).catch(() => null);
    if (s) all.push({ s, key });
  }
  // the rest of the programme's speakers, those without a prepared record
  for (const p of progPeople(zh)) {
    if (all.some(({ s }) => sameName(p.name, s.name) || (s.alt && sameName(p.name, s.alt)) || sameName(s.name, p.name))) continue;
    all.push({ key: p.key, s: { name: p.name, alt: "", affiliation: await orgOf(env, node, null, [p.name], zh, "", talks), talk: p.talk, when: p.when, links: [] } });
  }
  const close = all.filter(({ s }) => sameName(said, s.name) || (s.alt && sameName(said, s.alt)) || sameName(s.name, said));
  const list = (close.length ? close : all).slice(0, close.length ? 5 : 80).map(({ s, key }) => brief(s, key));
  return { info: `${close.length ? "Speakers on the programme whose name fits" : "No speaker on the programme fits the name closely; all of them, for you to judge"}: ${JSON.stringify(list)}. Show the one that is them and ask; role_confirm {key} on their yes.` };
}

// the bot prepared for this person with their own link (KV wanted:<CODE>, code:<CODE> {role, handle}), for the shared
// link: by the prepared record it names, or the name (11-05, the user: the shared speaker code and the personal link
// should be one path; on the shared one it is asked first whether it is them, from what was prepared)
async function wantedFor(env, role, r, s) {
  let cursor;
  do {
    const pg = await env.RL.list({ prefix: "wanted:", cursor });
    for (const k of pg.keys) {
      if (!/^wanted:[A-Z0-9]+$/.test(k.name)) continue;
      const code = k.name.slice(7), c = await env.RL.get(`code:${code}`, "json").catch(() => null);
      if (!c?.handle || c.role !== role) continue;
      const w = await env.RL.get(k.name, "json").catch(() => null);
      if (!w || w.merged) continue;
      const nm = String(w.name || "");
      if ((r.prep && (c.prep === r.prep || c.handle === r.prep)) || (nm && (sameName(s.name, nm) || sameName(nm, s.name) || (s.alt && sameName(s.alt, nm))))) return { code, handle: c.handle, name: nm || s.name };
    }
    cursor = pg.list_complete ? null : pg.cursor;
  } while (cursor);
  return null;
}
// questions only they would answer at once, from what was prepared about them (their bot's sources, the record); each
// with what a right answer holds, kept on their thread and never shown
// short statements about them, true or false, that they would judge at once from their own life and work, from what was
// prepared about them (their bot's sources, the record); whether each is true is kept on their thread, never shown
// (11-05, the user: "最好比较简短，都不用选择题，就给一个描述，让它去验证 True or False 就好了")
async function checkQs(o, w, s) {
  const { env, zh, d } = o;
  if (!d.json) return [];
  const src = (await d.sources(env, w.handle).catch(() => [])).map((x) => `[${x.label || ""}]\n${String(x.text || "").slice(0, 3000)}`).join("\n\n").slice(0, 12e3);
  const about = [s.talk && `Talk: ${s.talk}`, s.affiliation && `Organisation: ${s.affiliation}`, s.about].filter(Boolean).join("\n");
  if (!src && !about) return [];
  const r = await d.json(env, [{ role: "system", content: `Someone says they are ${s.name}, a speaker, and should get the bot prepared for them. Write 5 short statements about ${s.name} (one line each, addressed to them as "you", in ${zh ? "Chinese" : "English"}) that they would know at once to be true or false from their own life and work, and that a stranger who only read the event programme would not: past roles or companies, projects or products they built, papers or repos, where they studied, what they wrote about. Some true, some false: a false one changes one fact of a true one into something plausible (another company, year, project). Never about the talk, its time or room, or anything on the programme. Only from the material; true says whether it holds.` }, { role: "user", content: `${about}\n\n${src}` }], { schema: { type: "object", additionalProperties: false, required: ["statements"], properties: { statements: { type: "array", items: { type: "object", additionalProperties: false, required: ["s", "true"], properties: { s: { type: "string" }, true: { type: "boolean" } } } } } }, check: (v) => v.statements.length >= 2 ? "" : "at least 2 statements", tag: "role_check_qs", max: 700 }).catch(() => null);
  return (r?.statements || []).filter((x) => x.s && typeof x.true === "boolean").slice(0, 5).map((x) => ({ q: String(x.s).slice(0, 200), t: x.true }));
}
// their reply: do they say it is true, false, or neither (don't know, a question)
async function checkJudge(o, q, said) {
  if (!o.d.json) return "unsure";
  const r = await o.d.json(o.env, [{ role: "system", content: "A person was shown a statement about themselves and asked whether it is true. Read their reply: true (they say it holds, in any words: 对, 是的, yes), false (they say it does not, or correct it), unsure (they don't know, decline, or ask back)." }, { role: "user", content: `Statement: ${q.q}\nTheir reply: ${String(said || "").slice(0, 500)}` }], { schema: { type: "object", additionalProperties: false, required: ["said"], properties: { said: { type: "string", enum: ["true", "false", "unsure"] } } }, tag: "role_check", max: 40 }).catch(() => null);
  const v = r?.said;
  return v === "true" || v === "false" ? (String(q.t) === v ? "right" : "wrong") : "unsure";
}
// passed: the prepared bot is theirs as from their own link (the people waiting, its material, matching), then their cards
async function checkTake(o, role, c) {
  const { st } = o;
  await o.env.RL.put(`rolepre:${c.key}`, o.contact);
  await st.put("role", { ...role, check: null, handle: c.handle, name: c.name, confirmed: Date.now(), done: Date.now(), wanted: c.code, checked: "passed" });
  await st.put("im:name", c.name);
  const wcl = o.claim ? await o.claim(c.code).catch(() => null) : null;
  return { show: wcl?.line || (o.zh ? `确认了，${c.name}。准备好的 bot 交给你了。` : `Confirmed, ${c.name}: the prepared bot is yours now.`), info: wcl?.conflict ? "confirmed it is them; they already have a bot of their own, and were asked whether to bring the people waiting and the prepared material over to it (their yes is read from their next message)" : "confirmed it is them: the bot prepared for them is theirs now, with its material and the people who want to meet them (their cards follow). Setup is done; go on from their cards and questions" };
}
// their answer to the check question
export async function roleCheck(o, answer) {
  const { st, zh } = o;
  const role = await st.get("role"), c = role?.check;
  if (!c) return { info: "no check is open" };
  const q = c.qs[c.i];
  const v = await checkJudge(o, q, answer);
  const next = { ...c, i: c.i + 1, ok: c.ok + (v === "right" ? 1 : 0), seen: [...c.seen || [], { v, said: String(answer || "").slice(0, 200) }] };
  if (next.ok >= 2) return checkTake(o, role, next);
  if (next.i >= next.qs.length || next.i - next.ok > 3) {
    await st.put("role", { ...role, check: null, checked: "failed" });
    if (o.flag) await o.flag(`speaker check failed: said ${c.name} (@${c.handle}): ${next.seen.map((x) => `${x.v}: ${x.said}`).join(" | ")}`.slice(0, 600));
    return { show: T.checkFail(zh), info: "not confirmed: the prepared bot stays as it is and the team was told. They go on as a speaker setting up their own (setup as for anyone); never say they failed a test" };
  }
  await st.put("role", { ...role, check: next });
  return { show: T.checkNext(zh, v === "right", next.qs[next.i].q), info: "the next line is shown; their reply is role_check {answer}" };
}

// their yes: the link (a personal one), or the prepared speaker (a shared one), is claimed by this contact, once
export async function roleConfirm(o, key) {
  const { env, st, zh, net, node, contact, call, d } = o;
  const role = await st.get("role");
  if (!ROLES.includes(role?.role)) return { info: "they did not come in through a speaker or organizer link" };
  if (role.done || role.confirmed) return { info: "already confirmed" };
  if (role.check) return { info: "a question to be sure it is them is open (STATE): their reply is role_check {answer}" };
  const k0 = String(key || "").toLowerCase().replace(/^prep:/, "");
  // on a shared link only a prepared record can be claimed, never a bot by its name (11-04, intercontext-43's review:
  // a key with no prep:<key> fell back to the bot of that handle, so a guest could have named anyone's bot)
  const known = !(role.prep || role.handle) && /^[a-z0-9_-]{2,40}$/.test(k0) && await env.RL.get(`prep:${k0}`);
  // a programme speaker without a prepared record (prog-<session>-<n>, from role_find)
  const prog = !(role.prep || role.handle) && !known && /^prog-[a-z0-9-]{2,90}-\d+$/.test(k0) ? await fromProgram(env, node, k0, zh) : null;
  const r = role.prep || role.handle ? role : { ...role, prep: known ? k0 : null, handle: null, ...prog ? { prog: k0 } : {} };
  const s = prog || (r.prep || r.handle ? await prepared(env, d, r, node, zh).catch(() => null) : null);
  const org = role.role === "organizer";
  if (!s) return { info: org ? "nothing is prepared for this organizer: role_area keeps their name and what they look after" : "no speaker on the programme by that key: role_find with their name first" };
  // one person per prepared record, and a personal link once (the first contact to confirm keeps it)
  const claim = role.shared ? `rolepre:${r.prep || r.prog || r.handle}` : `rolecode:${role.code}`, by = await env.RL.get(claim);
  if (by && by !== contact) return { show: T.used(zh), info: "someone else already confirmed as this person; they go on as a guest (role_drop)" };
  // a shared link and a bot prepared for them with their own link: asked from that material first, then it is theirs as
  // from their link (checkTake); with no questions to ask (nothing prepared to ask from), as from their link at once
  if (role.shared && !org && role.checked !== "failed") {
    const w = await wantedFor(env, role.role, r, s).catch(() => null);
    const owner = w ? await env.RL.get(`ownerc:${w.handle}`).catch(() => null) : null;
    if (w && owner && owner !== contact) return { show: T.used(zh), info: "someone else already has the bot prepared for this person; they go on as a guest (role_drop)" };
    if (w) {
      const c = { key: r.prep || r.prog || k0, code: w.code, handle: w.handle, name: s.name, i: 0, ok: 0, at: Date.now() };
      const qs = await checkQs(o, w, s);
      if (qs.length < 2) return checkTake(o, role, c);
      await st.put("role", { ...role, check: { ...c, qs } });
      return { show: T.check(zh, s, qs[0].q), info: "before the prepared bot is theirs, they are shown lines about them from what was prepared, to say true or false (shown); their reply in any words is role_check {answer}. Never say whether a line is true or hint at it" };
    }
  }
  await env.RL.put(claim, contact);
  // a bot is built onto only from a personal link that names it; from a shared link the draft is their own
  const handle = role.shared ? null : r.handle || s.handle || null;
  await call("im/role", { role: role.role, ...handle ? { handle } : {}, name: s.name });
  const seed = [s.talk && (zh ? `这次在 ${net} 的分享：${s.talk}` : `Talk at ${net}: ${s.talk}`), s.when, s.about || s.affiliation].filter(Boolean).join("\n");
  await bringPrepared(env, d, call, handle, s, seed, zh);
  await st.put("im:name", s.name);
  await st.put("role", { ...r, handle, name: s.name, talk: s.talk || "", confirmed: Date.now(), ...org ? {} : { done: Date.now() } });
  const shot = org ? null : talkShot(s, zh);
  return { show: T.prepared(zh, s), ...shot ? { pic: `[[img:/program/${shot.lang}/${shot.id}.jpg]] ${shot.cap}` } : {},
    info: org ? "confirmed; now ask which part of the event they look after (role_area)" : "confirmed and their draft has the prepared talk and links; next ask, from the talk, which kinds of people they most hope it brings to them, then setup goes on as for anyone" };
}

// what an organizer looks after, and the requests that can come straight to them
export async function roleArea(o, a) {
  const { st, call } = o;
  const role = await st.get("role");
  if (role?.role !== "organizer") return { info: "only for someone who came in through the organizer link" };
  const name = String(a?.name || "").trim().slice(0, 80), area = [String(a?.area || "").trim(), a?.requests ? `${o.zh ? "对接：" : "takes requests on: "}${String(a.requests).trim()}` : ""].filter(Boolean).join(o.zh ? "；" : "; ").slice(0, 300);
  if (!area && !name) return { info: "role_area needs what they look after (area) or their name" };
  if (name) await st.put("im:name", name);
  await call("im/role", { role: "organizer", ...role.handle ? { handle: role.handle } : {}, ...name ? { name } : {}, ...area ? { area } : {} });
  await st.put("role", { ...role, ...name ? { name } : {}, ...area ? { area } : {}, confirmed: role.confirmed || Date.now(), ...area ? { done: Date.now() } : {} });
  return { info: area ? "kept: requests about that can come to them; setup goes on as for anyone (their links, material, FAQ)" : "name kept; ask which part of the event they look after" };
}

// not theirs: they go on as any guest
export async function roleDrop(o) {
  await o.st.delete("role");
  return { info: "the link is set aside; they go on as any guest" };
}

// a standby record's links read ahead (11-04, the user: the prepared-only speakers see everything read when they
// confirm): read by the join's own reader (a draft of its own per record, the reader a confirm uses), then kept beside
// the record as KV prepsrc:<key> [{url, label, text}] for bringPrepared; collect says what is still being read or missed
async function prepRead(env, d, key, collect) {
  const pr = await env.RL.get(`prep:${key}`, "json").catch(() => null);
  if (!pr) return { key, error: "not_found" };
  if (!collect) return { key, ...await d.join("prep/read", { key, name: String(pr.name || key), ...pr.name_alt ? { alt: String(pr.name_alt) } : {}, ...pr.found_links?.length ? { found: pr.found_links } : {}, links: ownLinks(Object.values(pr.links || {}).flat(), [pr.name, pr.name_alt], pr.found_links || []), node: pr.node || "aie-shanghai-2026", lang: "zh" }) };
  const r = await d.join("prep/texts", { key });
  if (r.error) return { key, ...r };
  const done = (r.items || []).filter((x) => x.status === "done" && x.text);
  await env.RL.put(`prepsrc:${key}`, JSON.stringify(done.map(({ url, label, text }) => ({ url, label, text }))));
  // a LinkedIn profile found from a post confirmed theirs (the record had none): kept as found, beside what was given
  const found = (r.found || []).filter((u) => /^https:\/\/www\.linkedin\.com\/in\/[^/]+\/$/.test(u) && !(pr.found_links || []).includes(u));
  if (found.length) await env.RL.put(`prep:${key}`, JSON.stringify({ ...pr, found_links: [...pr.found_links || [], ...found] }));
  return { key, kept: done.length, reading: r.pending || 0, missed: (r.items || []).filter((x) => x.status === "missed").map((x) => ({ url: x.url, why: x.note || "" })) };
}

// the operator's standby records: PUT/GET/DELETE /admin/prep/<key>; POST /admin/prep/<key>/from-bot copies what an
// existing bot has (name, affiliation, links, talk) so the bot itself can be removed; POST /admin/prep/<key>/read and
// /collect read its links ahead (prepRead); POST /admin/prep-read {collect?, keys?} does that for every standby record
const prepJson = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
export const prepRouteDefinitions = [
  { id: 'prep.read-all', path: '/admin/prep-read', methods: ['POST'], auth: 'admin',
    match: url => url.pathname === '/admin/prep-read' ? {} : null,
    handle: async ({ request: req, dependencies: { env, d } }) => {
      const json = prepJson;
      const b = await req.json().catch(() => ({})), keys = [];
      if (Array.isArray(b.keys) && b.keys.length) keys.push(...b.keys.map(String).filter((x) => /^[a-z0-9_-]{2,40}$/.test(x)));
      else { let cursor; do { const l = await env.RL.list({ prefix: "prep:", cursor }); keys.push(...l.keys.map((x) => x.name.slice(5))); cursor = l.list_complete ? null : l.cursor; } while (cursor); }
      const out = [];
      for (const k of keys) out.push(await prepRead(env, d, k, !!b.collect).catch((e) => ({ key: k, error: String(e?.message || e).slice(0, 200) })));
      return json({ count: keys.length, results: out });
    } },
  ...['', '/from-bot', '/read', '/collect'].map(suffix => ({
    id: 'prep.' + (suffix.slice(1) || 'record'), path: '/admin/prep/:key' + suffix, methods: null, auth: 'admin',
    match: url => { const m = url.pathname.match(/^\/admin\/prep\/([a-z0-9_-]{2,40})(\/from-bot|\/read|\/collect)?$/); return m && (m[2] || '') === suffix ? { m } : null; },
    handle: ({ request, url, params: { m }, dependencies: { env, d } }) => handlePrepRecord(request, env, url, d, m),
  })),
];
export function matchPrepRoute(request, url) { return resolveRoute(prepRouteDefinitions, request, url); }
export async function prepRoutes(req, env, url, d) {
  const match = matchPrepRoute(req, url);
  return match ? runRoute(match, req, url, { env, d }, {
    admin: () => d.authed(req) ? null : prepJson({ error: 'unauthorized' }, 401),
  }) : null;
}
async function handlePrepRecord(req, env, url, d, m) {
  const json = prepJson;
  if ((m[2] === "/read" || m[2] === "/collect") && req.method === "POST") return json(await prepRead(env, d, m[1], m[2] === "/collect"));
  // /read, /collect and /from-bot are POST only: a PUT or DELETE on one wrote over or deleted the record itself
  if (m[2] && (req.method === "PUT" || req.method === "DELETE")) return json({ error: "method_not_allowed" }, 405);
  const k = `prep:${m[1]}`;
  if (m[2] && req.method === "POST") {
    const node = url.searchParams.get("node") || "aie-shanghai-2026";
    const p = await profileOrNull(() => d.profile(env, m[1])).catch(() => undefined);
    if (p === undefined) return json({ error: PROFILE_UNAVAILABLE }, 503);
    if (!p) return json({ error: "no_bot" }, 404);
    const lay = (await env.RL.get(`node:${node}:layers`, "json").catch(() => null) || {})[m[1]] || {};
    if (m[2] !== "/from-bot") return json({ error: "not_found" }, 404);
    const rec = { name: p.name || m[1], affiliation: p.affiliation || "", focus: talkOf(lay.focus || p.focus), when: lay.presence || "", links: p.links || {}, about: [p.affiliation, p.focus].filter(Boolean).join("\n"), sources: (p.sourceIndex || []).map((x) => ({ label: x.label, url: x.url })).filter((x) => x.url).slice(0, 40), from_bot: true, at: Date.now() };
    await env.RL.put(k, JSON.stringify(rec));
    return json({ ok: true, key: m[1], prep: rec });
  }
  if (req.method === "PUT") { const b = await req.json().catch(() => null); if (!b?.name) return json({ error: "bad_body" }, 400); await env.RL.put(k, JSON.stringify({ ...b, at: Date.now() })); return json({ ok: true, key: m[1] }); }
  if (req.method === "DELETE") { await env.RL.delete(k); return json({ ok: true, key: m[1], deleted: true }); }
  return json(await env.RL.get(k, "json") || { error: "not_found" }, 200);
}

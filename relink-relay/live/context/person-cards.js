// A person's own cards (11-29, moved from index.js): the character file, the personal line, the generic points card, their
// accent colour and figure, the base card, their organisation and role as cards say them, and their links. Kept with the
// person (Context Container); what a chat shows of one answer is instant/answer-cards.js.
import { b64, doStub } from "../worker-runtime.js";
import { llm, personModel, textModel, withTimeout } from "../model-client.js";
import { shape } from "../llm-json.js";
import { picked } from "../ctx-judge.js";
import { NODE_DEFAULT, nodeState } from "../network/scope.js";
import { aimsOf } from "../match.js";
import { paragraphs } from "./answer.js";
import { createLogger } from "../observability.js";
import { fetchPublic, publicHttpUrl, readPublicText } from "../public-fetch.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/context/person-cards.js");

// Introducing one person: a few angles, in the same warm profile-post voice as the people cards.
export var INTRO_CARDS = `SUBJECT: write every point without a subject: no \u6211, no TA, no \u4ED6 or \u5979, no name, no "they" or "I". State the thing itself (\u4E3B\u7EBF\uFF1A\u2026 / Skill-Inject\uFF1A202 \u4E2A\u573A\u666F\u91CC\u2026 / \u5E73\u65F6\uFF1A\u4E00\u5468\u8BFB\u4E00\u672C\u4E66). The card is read as coming from this person's own bot.
INTRODUCTION: the asker wants to know this person. Make 2 or 3 cards, each a different angle, in the voice of a warm, thoughtful profile post (like a good Xiaohongshu post introducing someone), never a business card or a CV: 1) who they are and the through-line of their work; 2) one representative work, explained so a smart outsider gets it (place the paper figure if one is attached); 3) what they are looking for or care about now, where to find them, interests outside work, only if the material says. The first card already shows their photo, name and affiliation at the top: do not repeat the name there. No bullet lists of titles, no marketing words; quote their own words only verbatim.
FORMAT: 3 or 4 short points, each its own <div> with about 10px between them, each one line to one and a half lines on a phone (about 16 to 28 Chinese characters, or 10 to 16 English words). One idea per point, a complete sentence, not a keyword; a number keeps its condition (\u5728 SWE-bench \u4E0A +15%\uFF0C\u5BF9\u6BD4\u672A\u9A8C\u8BC1\u7684 workflow). No paragraph longer than that. A small soft dot or a thin accent bar may mark each point; no bullets of titles.`;

// A person's character file, made ahead (KV pchar:<h>): text the card writer reads, never shown as is.
export var CHAR_SYS = `Write a character file about one person, for a writer who will later make short cards about them for different questions. Plain text, about 250 words, in English, facts only from the material (never invent):
WORK: the through-line of their research in one or two sentences; their 2-4 most telling works with what each does and one result with its conditions.
BEYOND RESEARCH: what their own posts and replies show about them outside work: hobbies, tastes, places, habits, what they care about or joke about, how they talk to people. Quote 1-3 short lines of their own words verbatim. If the material shows nothing, write "nothing shown".
AT THEIR EVENT: where they present, what they say they are looking for, if stated.
VOICE: two or three words on how they sound (from the voice notes if given).
PERSONAL_ZH: one short line in \u7B80\u4F53\u4E2D\u6587 (16 to 28 characters), no subject, about them as a person and NOT their work: a hobby, a taste, a place they love, a habit, or a personal preference or way of seeing things (\u7231\u7528\u7C7B\u6BD4\u8BB2\u95EE\u9898 / \u53D1\u5E16\u603B\u4F1A\u611F\u8C22\u5408\u4F5C\u8005). If the material shows nothing personal at all, how they come across in their own words. Never papers, methods, models, benchmarks, affiliations, titles or career steps.
PERSONAL_EN: the same line in English, 8 to 16 words, no subject.
What their own material states about themselves (where they grew up or come from, years in a country, a visa, their faith) may be said as they state it; origin, nationality, ethnicity, religion and body are never inferred or guessed from a name, an affiliation or looks, and never used to judge, praise or criticise anyone; a search may ask for them like any interest or place (people from Korea, who grew up in Sichuan) and is answered from what people state (the user, 11-28).`;

// The one personal line on every card: a hobby, taste, place, habit or personal preference, written on its own
// from their non-work material, checked against work words, with the evidence kept for review (pchar.personal).
export var WORKY = /\u7814\u7A76|\u8BBA\u6587|\u5B9E\u9A8C\u5BA4|\u535A\u58EB|\u6559\u6388|\u7814\u7A76\u9662|benchmark|NeurIPS|\bpaper|\bresearch|career/i;
  // only plainly work; AI, data or tools can be part of a hobby
// a pronoun in the line: 他, 她, or TA as a word of its own (11-28: "DOTA" held "TA", so every line about his games was refused and nanjiang got none)
export var SUBJECT_WORD = /\u4ED6|\u5979|(?<![A-Za-z])TA(?![A-Za-z])/;

export var PERSONAL_SYS = `From one person's own words and self-description below, pick the single most specific, vivid detail about them as a PERSON, outside their work: a hobby, a sport, a game, music, a book, food, a pet, a place they love or live in, a habit, a running joke, a personal taste or preference. Not their research, papers, models, tools, collaborations, lab, institution, title or career. Background such as where they grew up or live counts. What their own material states about themselves (where they grew up or come from, years in a country, a visa, their faith) may be said as they state it; origin, nationality, ethnicity, religion and body are never inferred or guessed from a name, an affiliation or looks, and never used to judge, praise or criticise anyone; a search may ask for them like any interest or place (people from Korea, who grew up in Sichuan) and is answered from what people state (the user, 11-28).
Prefer something concrete over generic ("\u4E00\u5468\u8BFB\u4E00\u672C\u4E66\uFF0C\u6700\u8FD1\u5FAA\u73AF AFI \u7684\u65B0\u4E13\u8F91" beats "\u559C\u6B22\u97F3\u4E50"). Only what the material actually says.
If there is truly no hobby, taste or preference, use how they talk or post, as shown in their own words (\u53D1\u5E16\u7231\u7528\u5192\u53F7\u5410\u69FD / \u8BF4\u8BDD\u4E00\u53E5\u8BDD\u8BB2\u5B8C), still nothing about the work itself. If there is not even that, output {"zh":"","en":"","evidence":""}.
Output ONLY JSON {"zh":"16-28 \u4E2A\u5B57\uFF0C\u65E0\u4E3B\u8BED\uFF0C\u7B80\u4F53\u4E2D\u6587","en":"8-16 words, no subject","evidence":"the exact words from the material it rests on"}`;

// The words on a person's card, written per request from what was recalled for it (their own closest material),
// their character file and the matcher's reason. Only words: the layout is the page's template.
// the shape of a card's words (POINTS_SYS), sent with the call (llm-json.js)
// a character file shorter than this is cut off (a title line only), not one to write a card from
export var PCHAR_MIN = 200;

export var POINTS_SHAPE = shape({ why: "string", points: ["string"], person: "string", written: "boolean" });

export var hasPoints = (v) => v.written === false || Array.isArray(v.points) && v.points.length ? "" : "points is missing or empty";

export var POINTS_SYS = (zh) => `You write the words on one person's card in a people search, for the person who asked. The card already shows their photo, name and affiliation, and is read as coming from this person's own bot.
Output ONLY JSON {"why":"...","points":["...","...","..."],"person":"...","written":true}.
- written: false only when the material does not let you write this card; then leave the other fields empty. Never write about the task, the request or yourself in any field (11-23: a headline read "I can't fulfill this request fully…").
- why: the card's headline: the one angle that makes this person fit this request, written the way The Economist or The Information write headlines: concrete, no filler, no full stop. It must fit in two lines on the card: at most about 20 Chinese characters or 9 English words (technical names are long, so keep only the one that matters). It names the angle; the points carry the details, so it never repeats a point.
- points: exactly 3 short points, each one line to one and a half lines on a phone (about 16 to 28 Chinese characters, or 10 to 16 English words), one idea each, a complete sentence, not a keyword. Lead with what is most relevant to the request, from the recalled material; a number keeps its condition. - person (REQUIRED, never empty): one point about who they are as a person, whatever was asked, because the asker wants to know the person too: from the character file's BEYOND RESEARCH (a hobby, a taste, a habit, what they care about or joke about) or, if it shows nothing, from VOICE and their own words (how they come across, e.g. \u8BF4\u8BDD\u76F4\u63A5\uFF0C\u7231\u7528\u51B7\u7B11\u8BDD). Same length as a point. Never invented.
- No subject anywhere: the strings must not contain \u6211, TA, \u4ED6, \u5979, the person's name, I, he, she or they. State the things themselves (\u4E3B\u7EBF\uFF1A\u2026 / MemSkill\uFF1A\u2026 / \u5E73\u65F6\u2026).
- Warm and plain, like a good profile post, never a CV or a pitch; no marketing words, no emoji.
- Never mention anyone's gender or looks, or how they were picked.
- Say what they are and do, never what they are not: no "\u975E\u2026", "\u4E0D\u662F\u2026", "not a \u2026" or "non-\u2026" framing, in the headline least of all (11-03: "\u975E\u5F00\u6E90\u521B\u4E1A\u8005").
- Only facts from the material; never invent. ${zh ? zh === "hant" ? "Write in \u7E41\u9AD4\u4E2D\u6587 (Traditional Chinese), technical terms in English." : "Write in \u7B80\u4F53\u4E2D\u6587, technical terms in English." : "Write in English."}`;

// drop a subject the model slipped in (\u4ED6\u7684\u4E3B\u7EBF -> \u4E3B\u7EBF, \uFF0C\u4ED6\u662F -> \uFF0C\u662F)
export function noSubject(t) {
  return String(t || "").replace(/(\u4ED6|\u5979|(?<![A-Za-z])TA|\u6211)\s?\u7684/g, "").replace(/(^|[\uFF0C\u3002\uFF1B\uFF1A\u3001,;:\s])(\u4ED6|\u5979|TA|\u6211)\s?(?=[\u662F\u5728\u4E5F\u66FE\u73B0\u6B63\u8FD8\u505A\u628A\u4ECE\u5BF9\u4EE5\u5DF2\u60F3\u8BA4\u559C\u5E38\u4F1A\u628A\u7528\u6700])/g, "$1").trim();
}

// The line above the points is a headline (10-15, the user: like The Economist or The Information, two lines at
// most, a little larger than the points and smaller than the name). A sentence that would not fit in two lines is
// really a point, so it goes first among the points instead.
export function headlineFits(t) {
  let w = 0;
  for (const c of String(t || "")) w += /[\u3000-\u9fff\uff00-\uffef]/.test(c) ? 16 : /[A-Z]/.test(c) ? 10.5 : c === " " ? 4.2 : /[a-z0-9]/.test(c) ? 8.4 : 6;
  return w <= 620;
}

// with a figure, two points instead of three: the card is one phone screen (11-03: a third point ran off the bottom)
export function pointsCard(why, points, accent, person, fig = "") {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const dot = /^#[0-9a-f]{6}$/i.test(accent || "") && !/^#0a84ff$/i.test(accent) ? accent : "#8f969b";
  const row = (t, open) => `<div style="display: flex; gap: 10px; align-items: flex-start; font-size: 14px; line-height: 21px"><span style="flex: none; width: 6px; height: 6px; margin-top: 8px; border-radius: 50%; box-sizing: border-box; ${open ? `border: 1.5px solid ${dot}` : `background: ${dot}`}"></span><span>${esc(noSubject(t))}</span></div>`;
  return `<div style="width: 400px; box-sizing: border-box; padding: 18px 24px 24px; display: flex; flex-direction: column; gap: 14px; color: #1d2124; font-family: 'Geist','PuHuiTi','PingFang SC',sans-serif">${why && headlineFits(noSubject(why)) ? `<div style="font-size: 16px; line-height: 23px; font-weight: 700">${esc(noSubject(why))}</div>` : ""}${fig ? `<div>[[FIG:${fig}]]</div>` : ""}<div style="display: flex; flex-direction: column; gap: 11px">${[...why && !headlineFits(noSubject(why)) ? [why] : [], ...(points || []).slice(0, fig ? 2 : 3)].map((t) => row(t, false)).join("")}${person ? row(person, true) : ""}</div></div>`;
}

// the event a member's focus line belongs to, by its name (11-03: AIE members' people cards said "NeurIPS 2026：…"):
// the first node they are a member of other than the default one, else the default event when it holds them
export async function focusNode(env, h) {
  const ns = await nodeState(env).catch(() => null);
  if (!ns) return { ns: null, id: "" };
  return { ns, id: ns.ids.find((x) => x !== NODE_DEFAULT && ns.members[x]?.has(h)) || (!ns.members[NODE_DEFAULT] || ns.members[NODE_DEFAULT].has(h) ? NODE_DEFAULT : "") };
}

// The line under a person's name on their card (11-03, the user: "title 和简介只能写他现在所在的机构，以及官方列出来的
// title，不能那么长"): their current role, which they give on the review page or which a speaker's official listing
// gives (profile current_role, as the review page keeps it, 24f6070; PATCH /admin/profile writes it); else the first clause of their affiliation, about 40 characters
// at most; else nothing. What they did before is for their context, not this line.
export function shortRole(aff) {
  let t = String(aff || "").replace(/\s+/g, " ").trim();
  const lim = /[\u4E00-\u9FFF]/.test(t) ? 24 : 48;
  if (t.length <= lim) return t;
  t = t.split(/(?<=[a-z0-9)\]])\.\s|\u3002|\s[(\uFF08]|[(\uFF08;\uFF1B]/i)[0].trim();
  if (t.length <= lim) return t;
  const cut = Math.max(t.lastIndexOf(",", lim - 8), t.lastIndexOf("\uFF0C", lim - 8));
  return cut > 8 ? t.slice(0, cut).trim() : "";
}

// The line under a name on every card (11-04, the user: "所有卡片咱们都不写 title，只写他现在所在的机构，写一个或两个都行。
// 写 title 给人感觉太生硬了……这介绍都是文字可以有，但卡片上就不要用了"): the organisations they are at now, one or two,
// without any title. The model reads it out of their affiliation once (KV orgline:<handle>, with the text it came from);
// until then, the part after the title in "Title, Org" or "Title at Org", else nothing. Text lists keep the role.
export function orgRule(aff) {
  const t = String(aff || "").replace(/\s+/g, " ").trim().split(/(?<=[a-z0-9)\]])\.\s|\u3002|\s[(\uFF08]|[(\uFF08;\uFF1B]/i)[0].trim();
  // a Chinese line puts the organisation first and runs on after a comma: the model's part
  if (/[\u3400-\u9fff]/.test(t)) return "";
  const m = t.match(/\s(?:at|@)\s(.+)$/i) || t.match(/^[^,]{2,60},\s*(.+)$/);
  const o = (m ? m[1] : "").trim();
  return o && o.length <= 48 ? o : "";
}

export async function headRole(env, h, affiliation, zh) {
  const r = (await doStub(env.PERSON, h).profile().catch(() => null))?.current_role;
  // the official English title first, as the official site lists it and the name above it reads (the user's examples)
  const own = typeof r === "string" ? r : r && (r.en || r.zh);
  return String(own || "").trim().slice(0, 80) || shortRole(affiliation);
}

// a person's own colour for their cards (accent:<h>; 11-03: AIE people had none, so every card was the same beige):
// given, else their own site's theme colour, else picked by the vision model from their photo and their figures
// (a product's or a brand's colour when one shows). Greys, near-white and near-black are refused. POST /admin/accent/<h>.
export function accentOk(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || "");
  if (!m || /^#0a84ff$/i.test(hex)) return false;
  const n = parseInt(m[1], 16), c = [n >> 16 & 255, n >> 8 & 255, n & 255], mx = Math.max(...c), mn = Math.min(...c);
  return mx - mn >= 60 && mx >= 70 && mn <= 200;
}

// the figure judge's question for a people-search card. Asked as it stands, the judge reads a profile as an answer
// that needs no picture and picks none (11-03, harrisonzhao's "ChatBI to DataAgent" timeline beside the blog post his
// profile names). No "picture of", "talk" or "event" in it: pickFigures would then take banners and photos too.
export var PERSON_FIG_ASK = (query) => `${String(query || "").slice(0, 400)}\n\n(This is a people search, not a question to them: the answer below is what is known of one person who came up for it, and their card can carry one figure from their work. Pick the one figure of theirs that shows exactly a work named in a sentence below, the one closest to the request; none when no figure shows such a sentence exactly.)`;

// A person's base card, made ahead of time (KV pcard:<h>): everything but the request. At search time the matcher's
// "why" sentence fills the [[WHY]] slot, so a people search needs no extra model call per person.
export var PERSON_BASE = (photo, pronouns, ev = "") => `BASE PROFILE CARD: make EXACTLY ONE card introducing this person, not tied to any request. Its FIRST element must be exactly <div>[[WHY]]</div> (the page puts a request-specific sentence there; do not style it). The page already shows ${photo ? "their photo, " : ""}their name and affiliation: do not repeat them.
TONE: a warm, thoughtful profile post, like a good Xiaohongshu post introducing someone, or a calm Instagram post. Human and curious, never a business card, a CV or a sales pitch: no bullet lists of titles, no marketing words. Short paragraphs, written in \u7B80\u4F53\u4E2D\u6587 with English technical terms.
CONTENT: who this person is, not only their research: the through-line of their work; one or two works that show it (what it does, a result with its conditions); and, whenever their own posts or the material show it, at least one point about them beyond research (a hobby, a taste, a place, a habit, what they care about or joke about), which matters as much as the papers. Add what they say they are looking for${ev ? ` at ${ev}` : ""} or where they present if the material says. Only facts from the material, never invented.
SUBJECT: write every point without a subject: no \u6211, no TA, no \u4ED6 or \u5979, no name, no "they" or "I". State the thing itself (\u4E3B\u7EBF\uFF1A\u2026 / Skill-Inject\uFF1A202 \u4E2A\u573A\u666F\u91CC\u2026 / \u5E73\u65F6\uFF1A\u4E00\u5468\u8BFB\u4E00\u672C\u4E66). The card is read as coming from this person's own bot.
FORMAT: 3 or 4 short points, each its own <div> with about 10px between them, each one line to one and a half lines on a phone (about 16 to 28 Chinese characters, or 10 to 16 English words). One idea per point, a complete sentence, not a keyword; a number keeps its condition (\u5728 SWE-bench \u4E0A +15%\uFF0C\u5BF9\u6BD4\u672A\u9A8C\u8BC1\u7684 workflow). No paragraph longer than that. A small soft dot or a thin accent bar may mark each point; no bullets of titles.
LENGTH: at most about ${photo ? 110 : 150} Chinese characters after the [[WHY]] slot${photo ? " (the photo takes the top third)" : ""}.
No subject anywhere (see SUBJECT), whatever their pronouns.
LOOK: no boxes around paragraphs; at most one soft tinted block for a quote or a key result.`;

// One card per person found: why they fit this request, with the evidence and its conditions. The page puts the
// number, name and affiliation on top and their avatar + "@handle" at the bottom (the handle only, no address).
export var PERSON_CARD = (n, query, photo, pronouns, ev = "") => `PEOPLE SEARCH: make EXACTLY ONE card, about one person found for this request: "${String(query).slice(0, 300)}". The page already shows ${photo ? "their photo (it takes the top third of the card), " : ""}their name and affiliation: do not repeat the name or affiliation.
LENGTH: at most about ${photo ? 130 : 180} Chinese characters (or ${photo ? 80 : 110} English words) in all${photo ? ", because the photo takes the top third" : ""}.
Say what they are and do, never what they are not: no "\u975E\u2026", "\u4E0D\u662F\u2026", "not a \u2026" or "non-\u2026" framing.
No subject anywhere (see SUBJECT), whatever their pronouns.
TONE: a warm, thoughtful profile post, like a good Xiaohongshu post introducing someone, or a calm Instagram post. Human and curious, never a business card, a CV or a sales pitch: no bullet lists of titles, no "core strengths", no marketing words.
SUBJECT: write every point without a subject: no \u6211, no TA, no \u4ED6 or \u5979, no name, no "they" or "I". State the thing itself (\u4E3B\u7EBF\uFF1A\u2026 / Skill-Inject\uFF1A202 \u4E2A\u573A\u666F\u91CC\u2026 / \u5E73\u65F6\uFF1A\u4E00\u5468\u8BFB\u4E00\u672C\u4E66). The card is read as coming from this person's own bot.
CONTENT: open with why they fit this request, in one natural sentence specific to them (the key sentence). Include a point about them beyond research when their own posts show one. Then what they actually did (what it does, a result with its conditions); a line of their own words in quotation marks if their posts have one that fits (only if really theirs); what they say they are looking for${ev ? ` at ${ev}` : ""}, where they present, or interests outside work only when the material says so. Keep diagrams out unless one truly helps. Only facts from the material; if the fit is adjacent, say where it touches.
FORMAT: 3 or 4 short points, each its own <div> with about 10px between them, each one line to one and a half lines on a phone (about 16 to 28 Chinese characters, or 10 to 16 English words). One idea per point, a complete sentence, not a keyword; a number keeps its condition (\u5728 SWE-bench \u4E0A +15%\uFF0C\u5BF9\u6BD4\u672A\u9A8C\u8BC1\u7684 workflow). No paragraph longer than that. A small soft dot or a thin accent bar may mark each point; no bullets of titles.
LOOK: no boxes around paragraphs; at most one soft tinted block for a quote or a key result.
When the material does not let you write this card, return {"cards": []}; never write about the task, the request or yourself on a card.`;

// Their own pages for the web deck (the pictures carry none): sources the card's points come from, links in the
// answer, the paper, then the homepage and a blog. Feeds, replies, LinkedIn activity, CVs and our notes stay out.
export var LINK_SKIP = /^(x replies|x posts|X bio|LinkedIn|Bluesky|CV|Resume|Profile \(compiled|What (he|she|they) (is|are) looking for|MuleRun)/i;

export function linkLabel(s, zh) {
  // the host as the browser reads it, anchored (11-23, audit 3.8: fakelinkedin.com and evil.com#linkedin.com were "LinkedIn")
  let host = "";
  try { const u = new URL(String(s.url || "")); if (/^https?:$/.test(u.protocol)) host = u.hostname.replace(/^www\./, ""); } catch {}
  const l = String(s.label || "");
  if (/(^|\.)linkedin\.com$/.test(host)) return "LinkedIn";
  if (/^(x|twitter)\.com$/.test(host)) return "X";
  if (/^Personal homepage/i.test(l)) return zh ? "\u4E3B\u9875" : "Homepage";
  if (/^NeurIPS 2026 paper/i.test(l)) return zh ? "NeurIPS 2026 \u8BBA\u6587" : "NeurIPS 2026 paper";
  if (/^GitHub profile/i.test(l)) return "GitHub";
  if (/^Substack posts/i.test(l)) return "Substack";
  if (/^Blog posts/i.test(l)) return zh ? "\u535A\u5BA2" : "Blog";
  const m = l.match(/^[^:]+:\s*(.+)$/) || l.match(/\(([^)]+)\)\s*$/);
  const t = (m ? m[1] : l).replace(/\s*\((own|PDF)\)$/i, "").trim();
  return t.length > 28 ? t.slice(0, 27) + "\u2026" : t;
}

export async function personLinks(env, h, { evidence = [], answer = "", aid = "" } = {}, zh = true) {
  const all = (await doStub(env.PERSON, h).sourceList({ others: true }).catch(() => null))?.sources || [];
  const src = all.filter((s) => /^https:\/\//.test(s.url || "") && !LINK_SKIP.test(s.label || "") && !/onepager\.and\.bot/.test(s.url));
  const out = [], seen = new Set(), key = (u) => String(u).replace(/\/feed\.xml$/, "").replace(/\/$/, "");
  const add = (label, url) => { if (!url || out.length >= 3 || seen.has(key(url))) return; seen.add(key(url)); out.push({ label, url: String(url).replace(/\/feed\.xml$/, "/") }); };
  for (const u of [...String(answer).matchAll(/https:\/\/[^\s)\uFF09\u300D>\]]+/g)].map((x) => x[0].replace(/[.,;:\uFF0C\u3002]+$/, ""))) {
    if (out.length >= 2) break;
    const s = all.find((x) => key(x.url || "") === key(u));
    let host = "";
    try { host = new URL(u).hostname.replace(/^www\./, ""); } catch { continue; }
    add(s ? linkLabel(s, zh) : host, u);
  }
  for (const c of evidence.map((t) => (String(t).match(/^\[([^\]]+)\]/) || [])[1]).filter(Boolean)) {
    if (out.length >= 2) break;
    const s = src.find((x) => x.label === c && !/^(GitHub profile|Personal homepage)/i.test(x.label));
    if (s) add(linkLabel(s, zh), s.url);
  }
  if (aid && !out.some((x) => /arxiv\.org/.test(x.url))) add(zh ? "\u8BBA\u6587" : "Paper", `https://arxiv.org/abs/${aid}`);
  const home = src.find((s) => /^Personal homepage/i.test(s.label)) || src.find((s) => /^GitHub profile/i.test(s.label));
  if (home) add(linkLabel(home, zh), home.url);
  const blog = src.find((s) => /^(Substack|Blog|Medium)/i.test(s.label));
  if (blog) add(linkLabel(blog, zh), blog.url);
  return out;
}

// LoopMessage / iMessage reuse an attachment they have seen by its file name: c0.jpg of a new deck came out as the
// first c0.jpg ever sent. Each picture goes out as /d/<id>/<id>-c<n>.jpg (the route accepts both names).
export function uniqueName(url, id) {
  return String(url).replace(/\/(c\d)\.jpg$/, `/${id}-$1.jpg`);
}

// what needs the Worker's own model calls and names is made with them (llmJSON, bioJSON, netName, pickFigures, makeCards), given by the entry
export function createPersonCards({ llmJSON, bioJSON, netName, pickFigures, makeCards }) {

  async function makeCharacter(env, h) {
    const stub = doStub(env.PERSON, h);
    const [prof, cm, extra] = await Promise.all([stub.profile(), stub.cardMaterial().catch(() => null), env.RL.get("dir:extra", "json")]);
    const ce = await cardEvent(env, h, prof, extra), ev = ce.ev;
    const material = [ce.head, cm?.summary || "", ce.looking, cm?.about ? `Their own homepage / profile self-description:\n${cm.about}` : "", cm?.own?.length ? `Their own recent posts and replies (their words, newest first):\n${cm.own.join("\n")}` : "", cm?.voice ? `Voice notes:\n${cm.voice}` : ""].filter(Boolean).join("\n\n");
    const t = await llm(env, [{ role: "system", content: CHAR_SYS }, { role: "user", content: material.slice(0, 11e3) }], 900);
    // a file cut off at its title (nine made 10-11 13:01–13:06 held only their first line) is not kept: the old one stays
    if (String(t || "").trim().length < PCHAR_MIN) throw new Error(`character cut off (${String(t || "").trim().length} chars)`);
    await env.RL.put(`pchar:${h}`, JSON.stringify({ text: String(t).trim(), at: (/* @__PURE__ */ new Date()).toISOString() }));
    return { handle: h, chars: String(t).length };
  }

  async function makePersonal(env, h) {
    const stub = doStub(env.PERSON, h);
    const [cm, ch] = await Promise.all([stub.cardMaterial().catch(() => null), env.RL.get(`pchar:${h}`, "json")]);
    const beyond = (String(ch?.text || "").match(/BEYOND RESEARCH:?([\s\S]*?)(\n[A-Z ]{4,}:|$)/) || [])[1] || "";
    const material = [beyond && `Notes on them beyond research:\n${beyond.trim()}`, cm?.about && `Their own self-description:\n${cm.about}`, cm?.own?.length && `Their own posts and replies:\n${cm.own.join("\n")}`, cm?.voice && `How they sound:\n${cm.voice}`].filter(Boolean).join("\n\n").slice(0, 9e3);
    let out = null;
    const rejected = [];
    for (let t = 0; t < 3 && !out; t++) {
      let j = null;
      try { j = await llmJSON(env, [{ role: "system", content: PERSONAL_SYS }, { role: "user", content: (t ? "Your last line was about their work or used \u4ED6/\u5979/TA. Pick something outside work, with no pronoun at all.\n\n" : "") + material }], { tag: "personal", max: 300, schema: shape({ zh: "string", en: "string", evidence: "string" }) }); } catch (e) { rejected.push(String(e.message).slice(0, 120)); }
      if (j?.zh && !WORKY.test(j.zh) && !SUBJECT_WORD.test(j.zh)) out = j;
      else if (j) rejected.push(j.zh || "(empty)");
    }
    // nothing new that passes: keep the line we had rather than overwrite it with nothing
    if (!out) out = ch?.personal?.zh ? ch.personal : { zh: "", en: "", evidence: "" };
    await env.RL.put(`pchar:${h}`, JSON.stringify({ ...ch || {}, personal: out, personal_at: (/* @__PURE__ */ new Date()).toISOString() }));
    return { handle: h, ...out, rejected };
  }

  // request-independent points, ready ahead: the card a person gets when the per-request words are not back in time
  async function makeGeneric(env, h) {
    const ch = await env.RL.get(`pchar:${h}`, "json");
    if (!ch?.text) throw new Error("no character file");
    // the shape goes with the call; a reply with no points, two objects or none is asked again once with what was wrong
    // (staging 11-02: two objects in one reply failed 9 of 91 builds, then one cut off before its first object closed)
    const j = await bioJSON(env, { model: textModel(env), max_tokens: 1000, messages: [{ role: "system", content: POINTS_SYS(true) }, { role: "user", content: `Request: \u8BA4\u8BC6\u4E00\u4E0B\u8FD9\u4E2A\u4EBA\uFF08\u4E0D\u9488\u5BF9\u5177\u4F53\u9700\u6C42\uFF09\n\nCharacter file:\n${ch.text}` }] }, { tag: "generic", schema: POINTS_SHAPE, check: hasPoints, ms: 9e4 })
      .catch((e) => { throw new Error(`no points (${e.message})`); });
    await env.RL.put(`pchar:${h}`, JSON.stringify({ ...ch, generic_zh: j.points.slice(0, 3) }));
    return { handle: h, points: j.points.slice(0, 3) };
  }

  async function focusLabel(env, h) {
    const { ns, id } = await focusNode(env, h);
    return id ? ns.desc[id]?.name && ns.desc[id].name !== id ? ns.desc[id].name : netName(id) : "";
  }

  // what a person card is made from about their event (11-04, isolation: an AIE person's base card said "Says they are
  // looking for at NeurIPS"): their own event's name; what they look for there (NeurIPS's onboarding answers, dir:extra,
  // only for someone whose event is NeurIPS; anyone else, the aims they gave, prefs); the city they present in only at
  // NeurIPS (its venues)
  async function cardEvent(env, h, prof, extra) {
    const { id } = await focusNode(env, h), ev = await focusLabel(env, h), neur = id === NODE_DEFAULT, x = (extra || {})[h];
    const seeks = neur ? x ? (x.seeks || []).map((k) => `${k.aspect || k.purpose || ""}: ${k.topic}${k.detail ? ` (${String(k.detail).slice(0, 160)})` : ""}`).join("; ") : ""
      : aimsOf(await env.RL.get(`prefs:${h}`, "json").catch(() => null) || {}).map((a) => `${a.k || "aim"}: ${a.t}${a.note ? ` (${String(a.note).slice(0, 160)})` : ""}`).join("; ");
    return { ev, seeks, head: `${prof.name} | ${prof.affiliation || ""}${neur && prof.city ? ` | presents in ${prof.city}` : ""}`, looking: seeks ? `Says they are looking for${ev ? ` at ${ev}` : ""}: ${seeks}` : "" };
  }

  async function orgOf(env, h, affiliation) {
    const aff = String(affiliation || "").trim();
    if (!aff) return "";
    const k = `orgline:${String(h || "").toLowerCase()}`, got = h ? await env.RL.get(k, "json").catch(() => null) : null;
    if (got && got.src === aff) return got.org || "";
    try {
      const j = await withTimeout(llmJSON(env, [
        { role: "system", content: "From a person's role or affiliation line, give only the organisations they are at now: a company, lab, university or project, one or at most two, as the line names them, joined with \" · \". No title, no role, no team description, no history. Empty when the line names none." },
        { role: "user", content: aff.slice(0, 600) }
      ], { tag: "orgline", max: 120, schema: shape({ org: "string" }) }), 6e3, "orgline");
      const org = String(j?.org || "").trim().slice(0, 60);
      if (h) await env.RL.put(k, JSON.stringify({ src: aff, org }), { expirationTtl: 90 * 86400 }).catch(() => {});
      return org;
    } catch (e) {
      projectLog.error("orgline", 1127, e);
      return orgRule(aff);
    }
  }

  // a few words on who someone is, after their handle in a pushed suggestion (11-04, the user: "handle 后面要带一个很简短的
  // 介绍…简短的一句话、可能就几个词，说明这是个什么人就好了"): what they do and, if it fits, where, in the reader's language,
  // from their own role and affiliation lines; the person card under it keeps only where they are (f089ee5). Cached per
  // line and language; the organisation line when the model gives nothing
  async function whoFew(env, h, affiliation, zh) {
    const r = (await doStub(env.PERSON, h).profile().catch(() => null))?.current_role;
    const role = String((typeof r === "string" ? r : r && (zh ? r.zh || r.en : r.en || r.zh)) || "").trim(), aff = String(affiliation || "").trim();
    const src = [role, aff].filter(Boolean).join(" | ").slice(0, 600);
    if (!src) return "";
    const k = `wholine:${String(h || "").toLowerCase()}:${zh ? "zh" : "en"}`, got = h ? await env.RL.get(k, "json").catch(() => null) : null;
    if (got && got.src === src) return got.who || "";
    try {
      const j = await withTimeout(llmJSON(env, [
        { role: "system", content: `From a person's role and affiliation lines, say in a few words what kind of person they are: what they do and, if it fits, where. ${zh ? "In Chinese, 4 to 14 characters, e.g. 月之暗面推理工程师, 开源向量数据库作者, Agent 基础设施创业者." : "In English, 2 to 7 words, e.g. LLM inference engineer at Moonshot, author of an open-source vector database, founder building agent infrastructure."} No name, no praise, nothing the lines do not say. Output JSON {"who": "..."}.` },
        { role: "user", content: src }
      ], { tag: "wholine", max: 80, schema: shape({ who: "string" }) }), 6e3, "wholine");
      const who = String(j?.who || "").trim().replace(/[。.]$/, "").slice(0, zh ? 24 : 60);
      if (h) await env.RL.put(k, JSON.stringify({ src, who }), { expirationTtl: 90 * 86400 }).catch(() => {});
      return who || await orgOf(env, h, aff);
    } catch (e) {
      projectLog.error("wholine", 1152, e);
      return orgOf(env, h, aff);
    }
  }

  async function makeAccent(env, h, given = "") {
    if (accentOk(given)) { await env.RL.put(`accent:${h}`, given.toLowerCase()); return { handle: h, accent: given.toLowerCase(), from: "given" }; }
    const prof = await doStub(env.PERSON, h).profile().catch(() => ({}));
    const sites = (prof.sourceIndex || []).map((x) => String(x.url || "")).filter((u) => /^https:\/\//.test(u) && !/ai\.engineer|linkedin|x\.com|twitter|github\.com|theorg|youtube|bilibili|weixin|zhihu|36kr|medium\.com|substack/.test(u)).slice(0, 3);
    for (const u of sites) {
      const html = await fetchPublic(u, {
        env, headers: { "user-agent": "Mozilla/5.0 and.bot" }, signal: AbortSignal.timeout(8e3),
        validate: url => publicHttpUrl(url, { httpsOnly: true }),
      }).then(({ response }) => response.ok ? readPublicText(response, 1024 * 1024) : "").catch(() => "");
      if (!html) continue;
      const c = (html.match(/<meta[^>]+name=["']theme-color["'][^>]+content=["'](#[0-9a-f]{6})/i) || html.match(/--(?:accent|primary|brand|theme)(?:-color)?\s*:\s*(#[0-9a-f]{6})\b/i) || [])[1] || "";
      if (accentOk(c)) { await env.RL.put(`accent:${h}`, c.toLowerCase()); return { handle: h, accent: c.toLowerCase(), from: u }; }
    }
    const imgs = [];
    const photo = await env.RL.get(`photo:${h}`, "arrayBuffer") || await env.RL.get(`avatar:${h}`, "arrayBuffer");
    if (photo) imgs.push(photo);
    for (const x of (await doStub(env.PERSON, h).figList().catch(() => [])).filter((y) => y.type === "work").slice(0, 2)) { const b = await env.RL.get(`figimg:${h}:${x.id}`, "arrayBuffer"); if (b) imgs.push(b); }
    if (!imgs.length) return { handle: h, accent: null, from: "nothing to read" };
    const j = await bioJSON(env, { model: textModel(env), max_tokens: 200, messages: [
      { role: "system", content: 'Pick one accent colour for a person\'s profile cards: the brand or product colour that shows in their own figures when there is one, else a colour that suits their photo. It is used for small dots and a faint tint of the card, so a clear, mid-saturated colour: never white, near-white, black, near-black or grey. Output ONLY JSON {"accent": "#rrggbb"}' },
      { role: "user", content: [...imgs.map((b) => ({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${b64(b)}` } })), { type: "text", text: `${prof.name || h}${prof.affiliation ? `, ${String(prof.affiliation).slice(0, 120)}` : ""}. Reply with the JSON only.` }] }
    ] }, { tag: "accent", ms: 3e4, schema: shape({ accent: "string" }) }).catch(() => ({}));
    const c = String(j.accent || "").toLowerCase();
    if (!accentOk(c)) return { handle: h, accent: null, from: "model", got: c };
    await env.RL.put(`accent:${h}`, c);
    return { handle: h, accent: c, from: "model" };
  }

  // their base figure, picked ahead of time like their base card (KV pfig:<h>): the figure of theirs that best shows their
  // main work, from their character file; a people search uses it when the request-specific pick is not back in time
  // (beside eight cards at once on 11-03 the judge took over 12 s). POST /admin/pfig/<h>.
  async function makePersonFig(env, h) {
    const ch = await env.RL.get(`pchar:${h}`, "json");
    if (!ch?.text) { await env.RL.delete(`pfig:${h}`); return { handle: h, skipped: "no character file" }; }
    const lib = await doStub(env.PERSON, h).figList().catch(() => []);
    if (!lib.length) { await env.RL.delete(`pfig:${h}`); return { handle: h, skipped: "no figures" }; }
    const fp = await pickFigures(env, h, PERSON_FIG_ASK("Who is this person, and what is their main work?"), String(ch.text), { card: true });
    const pick = fp.picks?.[0], x = pick && lib.find((y) => `L${y.id}` === pick.id);
    if (!x) { await env.RL.delete(`pfig:${h}`); return { handle: h, pick: null, cands: fp.cands?.length || 0 }; }
    await env.RL.put(`pfig:${h}`, JSON.stringify({ id: x.id, supports: pick.supports, at: (/* @__PURE__ */ new Date()).toISOString() }));
    return { handle: h, pick: x.id, title: x.title || "", supports: pick.supports };
  }

  async function makeBaseCard(env, h) {
    const stub = doStub(env.PERSON, h);
    const [prof, dg, who, ph, extra] = await Promise.all([stub.profile(), stub.digest(), stub.persona().catch(() => ({})), env.RL.get(`photo:meta:${h}`), env.RL.get("dir:extra", "json")]);
    const ce = await cardEvent(env, h, prof, extra), ev = ce.ev;
    const cm = await stub.cardMaterial().catch(() => null);
    const material = [ce.head, cm?.summary || dg?.summary || dg?.blurb || "", ce.looking, cm?.own?.length ? `Their own recent posts and replies (their words, newest first):\n${cm.own.join("\n")}` : "", cm?.voice ? `How they sound:\n${cm.voice}` : ""].filter(Boolean).join("\n\n");
    const accent = await env.RL.get(`accent:${h}`) || "#0a84ff";
    const r = await makeCards(env, { handle: h, question: `Introduce this person to someone at ${ev || "the event"}.`, answer: material, accent, model: personModel(env), extra: PERSON_BASE(!!ph, who?.pronouns || "", ev), maxCards: 1 });
    const c = r.cards?.[0];
    if (!c) throw new Error("no base card");
    const html = /\[\[WHY\]\]/.test(c.html) ? c.html : c.html.replace(/^(<div[^>]*>)/, "$1<div>[[WHY]]</div>");
    await env.RL.put(`pcard:${h}`, JSON.stringify({ html, photo: !!ph, at: (/* @__PURE__ */ new Date()).toISOString() }));
    return { handle: h, chars: html.replace(/<[^>]+>/g, "").length };
  }
  return { makeCharacter, makePersonal, makeGeneric, focusLabel, cardEvent, orgOf, whoFew, makeAccent, makePersonFig, makeBaseCard };
}

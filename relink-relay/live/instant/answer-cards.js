// One answer as 1 to 3 phone cards (11-29, moved from index.js): which of a person's figures or their paper's would make
// the answer clearer, how the picture looks, and the cards themselves. What is shown in a chat, not what a person is.
import { shape } from "../llm-json.js";
import { llm, personModel, textModel, visionModel } from "../model-client.js";
import { readDirectorySnapshot } from "../dir-store.js";
import { embedQueries } from "../embedding.js";
import { b64, doStub } from "../worker-runtime.js";
import { paragraphs } from "../context/answer.js";
import { createLogger } from "../observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/instant/answer-cards.js");

// What goes into someone's figure library (11-03, the user: "为什么图库里人像的照片要删呀？…合影、团队这种你就放在它里面，
// 如果 cue 到了相关的东西再用呗；如果没 cue 到，也有 schema 呀，关键是把 schema 确定好就行了"): everything on their pages is
// kept and sorted by what it is, who is in it and when it would be the right picture. Only other people's posts or
// content and broken images are dropped. A people card or an answer uses "work" unless the request cues another kind.
export var FIG_TYPES = ["work", "own_portrait", "people", "group", "venue", "cover", "promo", "logo", "decor"];

export var FIG_SYS = `This image was captured from a page linked to one person (their site, blog, paper, repository, company or product page). It goes into the library of pictures their bot can show. Sort it by what it is; keep a clear record so it is used only when it fits.
type:
- "work": a diagram, a method, system or architecture overview, a chart, a table, benchmark or paper results, a screenshot or demo of a product, tool or project they built or lead, a slide of their own talk, or a post written by this person
- "own_portrait": a photo or drawing of this person alone
- "people": a photo or portrait of one or more other people (teammates, advisors, guests)
- "group": a team or group photo, or a photo with this person among others
- "venue": a booth, venue, office, meetup or conference photo
- "cover": a podcast, episode, video or event cover, a speaker card, a talk or event poster or announcement
- "promo": a banner, ad, launch or funding announcement graphic, course or product promo art
- "logo": a logo or brand mark
- "decor": a decorative header image, stock illustration or artwork made to decorate a page
- "others_post": a post, tweet, quote or piece of content by someone else (dropped)
- "junk": icons, badges, buttons, popups, subscribe boxes, memes, empty or broken images, or a picture too small or blurry to read (dropped)
Also (English, only what the image, caption or page says; never guess):
- title: a short name for this figure, at most 10 words
- project: the paper, system or project it belongs to, or ""
- shows: one sentence on what it depicts
- claim: for "work", one sentence on the point or result it shows, with numbers and their conditions when visible, else ""
- terms: up to 10 names that appear in it or its caption: methods, systems, datasets, benchmarks, metrics, models
- who: the names of the people shown, when the image or caption names them, else []
- is_self: true when this person is shown in it
- cue: a short line saying when it would be the right picture, e.g. "when asked how their sandbox benchmark compares", "when asked about their team", "when asked about the podcast they were on"
Output ONLY JSON {"type": "...", "title": "...", "project": "...", "shows": "...", "claim": "...", "terms": ["..."], "who": ["..."], "is_self": false, "cue": "..."}`;

// who a library belongs to, for the check: name, current role or affiliation, what they are known for
export async function figWho(env, h) {
  const e = (await readDirectorySnapshot(env).catch(() => null) || []).find((x) => x.handle === h) || (await env.RL.get(`unlisted:${h}`, "json").catch(() => null))?.entry || {};
  return [e.name || h, e.current_role || e.affiliation, e.blurb].filter(Boolean).map((x) => String(x).slice(0, 200)).join(" | ");
}

// what a figure is searched by: its name, its project, what it shows and claims, the names in it, its caption
export function figText(x) {
  return [x.title, x.project, x.shows || x.what, x.claim, x.cue && `Use: ${x.cue}`, (x.who || []).length ? `Shows: ${x.who.join(", ")}` : "", (x.terms || []).length ? `Terms: ${x.terms.join(", ")}` : "", x.caption && `Caption: ${String(x.caption).slice(0, 300)}`, x.label && `From: ${x.label}`].filter(Boolean).join(". ");
}

// Figures for one answer. Recall: their library, scored against the answer (most) and the question by meaning
// (Qwen embedding) and by the names both share (a figure's terms that the answer uses, weighted by rarity), fused
// by reciprocal rank, plus a nudge for a figure whose page the answer links. Then a judge keeps a figure only when
// it shows what one sentence of the answer says, quoting that sentence; a quote not in the answer drops the pick.
export var FIG_SHAPE = shape({ type: "work|own_portrait|people|group|venue|cover|promo|logo|decor|others_post|junk", title: "string", project: "string", shows: "string", claim: "string", terms: ["string"], who: ["string"], is_self: "boolean", cue: "string" });

export var FIG_JUDGE = `You decide whether an answer a researcher's bot gave would be clearer for a person on a phone with 1 to 3 picture cards, and which of the candidate figures (their own, or from their paper) belong in them.
- visual=true when the answer explains their research work, a method or system, results, a comparison or a flow. false for short facts, logistics, plans, chit-chat, hobbies, personal topics, yes/no answers.
- Pick a figure only when it shows exactly what a specific sentence of the answer says: the same project and the same mechanism, structure or result. Same field or a loosely related topic is not enough; a figure from another project of theirs is not enough; decorative pictures never. When no candidate fits that well, pick none: cards without a figure are fine.
- A figure that is not [work] (a portrait, team or group photo, venue, cover, promo) fits only when the question itself asks about that: their team, how they look, an event, talk or podcast they were in; its "use" line says when.
- At most 2, and two picks must show different things (not two versions of the same overview or the same chart).
- For each pick, "supports" is the exact words (copied, 8 to 60 characters) of the answer sentence it illustrates.
Output ONLY JSON {"visual": true|false, "figs": [{"id": "...", "supports": "..."}]}`;

export var LOOK_SYS = `This is the profile photo a researcher put on their own homepage or GitHub. It is read for one purpose only: when someone in a networking directory explicitly asks to meet women or men, people are chosen by how their own photo presents. The answer is never shown or said to anyone.
real_person: true only for a real photograph of one person (face or upper body); false for a logo, drawing, cartoon, generated or default avatar, landscape, object, or a group where it is unclear who they are.
presents: "woman" or "man" when that is clear from the photo, otherwise "unclear".
Output ONLY JSON {"real_person": true|false, "presents": "woman|man|unclear"}`;

// Answer cards for people (never agent-to-agent): one answer -> 1-3 phone cards that explain it visually.
// Experimental, admin-only for now: POST /admin/cards {handle, question, answer, accent, model}.
export var CARD_SYS = (accent, foot) => `You turn one answer from a person's bot into 1 to 3 phone cards that explain it visually, for the person who asked.
COUNT: one card per distinct point the answer needs (a flow, a comparison, a set of results, a concept relation). One card is fine. Never pad, never a cover card, at most 3. A card holds at most about 240 Chinese characters (or 140 English words) of text in all, diagram labels included, and must fit one phone screen (at most 780px tall at 400px wide, figure included): more than that goes to the next card, split at a natural seam.
KEEP WHAT MAKES A CLAIM TRUE: understandable beats short. With every result or claim keep its conditions: compared with what, on which data, task or setting, what the metric means (and which direction is better), sample sizes, and any assumption or limitation the answer states. Never drop a qualifier that changes the meaning (that is how a model that treats joint events as independent ones misleads quietly); one more line is better than a shortcut.
CANVAS: the cards are shown on a phone web page (swipe from card to card) and the same cards are captured as images. Each card is ONE root <div> exactly 400px wide, its height set by its content (never a fixed height on the root), box-sizing border-box, NO background (the page lays a paper tone under it), padding 24px, display flex, flex-direction column, color #1d2124, font-family 'Geist','PuHuiTi','PingFang SC',sans-serif. Lay out with flex and grid. Place parts absolutely only inside a diagram box that has position: relative and an explicit px height, with every part inside it.
TYPE: one family, hierarchy by weight only: 700 for the card's one key sentence (19px, line-height 28px, at most two lines, about 24 Chinese characters), 500 for box titles, 400 for body (13 to 15px), 300 for small labels (12px, color #5f666b). Nothing under 12px except the footer.
STRUCTURE: start with the key sentence of that point. Never restate the asker's question. The rest of the card is a diagram or chart drawn with HTML and CSS: boxes (div, background or 1px border, radius 8px), connectors (thin divs, or a small inline <svg> line or arrow), bars (divs whose widths are proportional to the numbers, with the value and unit next to each), grids for comparisons (two columns, aligned rows). Draw a magnitude (bar length, size, position on a scale) ONLY for a number the answer gives; without a number, compare in words, never with shapes that imply a value. Size each box for its text (Chinese about one font-size per character, Latin about 0.55em per character, line-height 1.45) so nothing overflows or overlaps.
COLOR: one accent ${accent} for lines, bars and light tinted fills; when text is in the accent hue use a darker shade with at least 4.5:1 contrast on white. Neutrals sit on a tinted paper: rgba(29,33,36,0.05) fills, rgba(29,33,36,0.12) rules, #8f969b neutral arrows; white (#ffffff) only for a box that should stand out. No gradients, no shadows, no emoji.
NO FOOTER and no header: the page adds its own footer. No avatar, no name banner, no source line.
FIGURES (only when some are attached below): you may place one of the paper's own figures by writing the token [[FIG:<figure id>]] alone as the text of an empty <div>; the page renders it full width in a light frame. Use a figure when it explains the point better than anything you could draw. A figure card has: the key sentence; the figure; one line "Figure N · <short paper title>" in 12px weight 300 #5f666b; then 2 to 4 short numbered points that explain what is visible in it (which panel, axis, color or arrow shows what), only what you can actually see in the image or read in its caption.
SOURCES: only when a paper or system name is central, write its full name in the body where it matters.
PRONOUNS: never guess gender from a name or a photo. In Chinese use the person's name or TA, or drop the subject; \u4ED6/\u5979 (he/she) only when their stated pronouns are given below. In English use the name or they.
CONTENT: use ONLY facts in the answer; keep every number exactly as given; technical terms in English; write in the answer's language. No LaTeX: write a formula in plain text with Unicode symbols if it is needed at all.
MARKUP: inline style attributes only; no <script>, <style>, class, id, images, links or external URLs. Close every tag, quote every attribute, never write two braces in a row.
Output ONLY JSON: {"cards":[{"point":"the key sentence","html":"<div style=...>...</div>"}]}`;

// Cards under an answer the asker has just read: they add to it, never repeat it (the user: either deeper information
// the text does not have, or another thing altogether). With the material, the specifics beneath a point; without
// it (a connected bot's answer, whose content stays its own), the same point in another form only.
export var UNDER_ANSWER = (withMaterial) => `THESE CARDS GO UNDER THE ANSWER, which the asker has just read. They add to it and never repeat it: no sentence, list, number or claim from the answer restated or summarised; a card that would mostly say again what the text says is left out. ${withMaterial ? "Each card adds what the answer leaves out, from THEIR MATERIAL: the specifics beneath one of its points (the actual inputs and outputs, the setup, the data, the numbers, the steps, a comparison the text only names), or the same point in a form text cannot give (how the parts connect, a timeline). Facts only from the answer and THEIR MATERIAL; this overrides CONTENT above." : "Each card shows one point of the answer in a form text cannot give (how the parts connect, a flow, a comparison laid out), adding structure, not words; facts only from the answer."} Zero cards is right when there is nothing worth adding: then output {"cards":[]}.`;

// A picture under an answer (the user: "现在太像是一个文摘的东西……如果他真的是说我要做张图让你更理解的话……质量还太低"):
// it shows what text cannot, a relationship drawn, never text moved into boxes. Briefings and person cards keep
// their text; this is for cards that are meant to make something clearer by drawing it.
export var VISUAL_UNDER = `THESE CARDS GO UNDER THE ANSWER, which the asker has just read; they never repeat it. A card exists only to show what text cannot: how things connect, flow, loop, compare or scale. This overrides STRUCTURE and CONTENT above.
THEIR OWN FIGURES COME FIRST. When a figure attached below shows a point of the answer (its caption says which), that card IS their figure: the key sentence, the figure ([[FIG:<id>]]), its "Figure N" line, then 2 to 4 short numbered points that make its highlight clear: what to look at (which panel, curve, arrow, color or comparison) and the one finding it shows that matters for the question, in plain words. Their figure says what the work means to say; never redraw what it already shows, and never leave out an attached figure that fits. The label-only limit in 3 below is for drawn cards, not for these points.
For each point no attached figure shows, draw your own card:
1. Pick ONE relationship from the answer or THEIR MATERIAL that is hard to picture from the text: a pipeline and what passes between its stages, a feedback loop, which parts talk to which, two designs side by side on the same axes, numbers at their true proportions, events in time.
2. Draw it in the form that fits: stages left to right or top to bottom with arrows labelled by what moves along them; a cycle of arrows; components placed and wired by their real connections; aligned columns or a two-axis layout; bars at true length; marks along a time line. Draw with an inline <svg> (width="352", viewBox matching, any height: rect with rx, line, path, polyline, circle, text; arrowheads as small polygons, never markers or ids) or with HTML boxes and connectors, whichever draws it best.
3. Words are labels only: a few words each (at most about 8 Chinese characters or 4 English words), on nodes and arrows. Besides the key sentence, at most about 50 Chinese characters (30 English words) of text on the whole card. No paragraphs, no bullet lists, no sentences in boxes. If the point needs sentences to make sense, it is not a picture: leave it out.
4. Position, size and colour carry meaning: what is bigger, what is apart, what is the same. One accent, neutrals for the rest. The key sentence names what the picture shows.
Facts only from the answer and THEIR MATERIAL; keep every number exact. One clear picture beats three. Zero cards is right when nothing is worth picturing: then output {"cards":[]}.`;

// what needs the Worker's own model calls and names is made with them (bioJSON), given by the entry
export function createAnswerCards({ bioJSON }) {

  async function figCheck(env, jpgB64, meta) {
    // the shape goes with the call; three tries as before, each told what was wrong with the one before
    const j = await bioJSON(env, { model: visionModel(env), max_tokens: 500, messages: [
        { role: "system", content: FIG_SYS },
        { role: "user", content: [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${jpgB64}` } }, { type: "text", text: `${meta.who ? `Whose library: ${String(meta.who).slice(0, 300)}\n` : ""}Found on: ${String(meta.label || "").slice(0, 120)} (${String(meta.src || "").slice(0, 200)})${meta.page ? `\nPage title: ${String(meta.page).slice(0, 200)}` : ""}${meta.heading ? `\nSection: ${String(meta.heading).slice(0, 200)}` : ""}\nCaption or nearby text: ${String(meta.caption || "").slice(0, 500)}\nReply with the JSON object only.` }] }
      ] }, { tag: "figcheck", ms: 4e4, tries: 3, schema: FIG_SHAPE, check: (v) => v.type ? "" : "type is missing" })
      .catch((e) => { throw new Error(`figcheck failed: ${e.message}`); });
    return { ...j, terms: (Array.isArray(j.terms) ? j.terms : []).map(String).slice(0, 10), what: j.shows || j.what || "", who: (Array.isArray(j.who) ? j.who : []).map(String).slice(0, 8), is_self: !!j.is_self, cue: String(j.cue || "").slice(0, 160), keep: FIG_TYPES.includes(j.type) };
  }

  async function pickFigures(env, handle, question, answer, { aid = "", paperFigs = [], title = "", card = false } = {}) {
    // only their work, unless the request cues another kind: their team, events or talks, how they look, a podcast, a
    // booth (11-03); their own portrait never on a people card, which already shows their photo
    const wantAll = !card && /talk|event|poster|award|photo|picture of|illustration|team|teammate|colleague|look like|what (?:does|do) .{0,20} look|podcast|episode|booth|office|meetup|conference|\u6D77\u62A5|\u6F14\u8BB2|\u62A5\u544A|\u6D3B\u52A8|\u7167\u7247|\u63D2\u56FE|\u83B7\u5956|\u56E2\u961F|\u540C\u4E8B|\u5408\u5F71|\u957F\u4EC0\u4E48\u6837|\u957F\u5565\u6837|\u64AD\u5BA2|\u5C55\u53F0|\u529E\u516C\u5BA4|\u805A\u4F1A|\u5C0F\u5B87\u5B99/i.test(question);
    let cands = [];
    try {
      const [qq, qa] = await embedQueries(env, [question.slice(0, 600), answer.slice(0, 1800)]);
      const urls = [...String(answer).matchAll(/https?:\/\/[^\s)\uFF09\u300D>\]]+/g)].map((m) => m[0]);
      cands = await doStub(env.PERSON, handle).figSearch({ qq, qa, text: `${question}\n${answer}`, urls, aid, types: wantAll ? null : ["work"], k: 6 });
    } catch (e) { projectLog.error("figSearch", 841, handle, e); }
    const list = [
      ...cands.map((x) => `L${x.id}: [${x.type || "work"}] ${x.title || ""}${x.project ? ` (project: ${x.project})` : ""} | shows: ${x.shows || x.what || ""}${x.cue ? ` | use: ${x.cue}` : ""}${x.claim ? ` | claim: ${x.claim}` : ""}${x.caption ? ` | caption: ${String(x.caption).slice(0, 200)}` : ""}`),
      ...paperFigs.slice(0, 12).map((f) => `${f.id}: (figure of ${title || aid}) ${f.caption}`)
    ];
    let j = {};
    try { j = await bioJSON(env, { model: textModel(env), max_tokens: 500, messages: [
      { role: "system", content: FIG_JUDGE },
      { role: "user", content: `Question: ${question.slice(0, 500)}\n\nAnswer:\n${answer.slice(0, 3000)}${list.length ? `\n\nCandidate figures:\n${list.join("\n")}` : "\n\n(No candidate figures.)"}` }
    ] }, { tag: "fig judge", ms: 3e4, schema: shape({ visual: "boolean", figs: [{ id: "string", supports: "string" }] }) }); } catch {}
    const flat = (t) => String(t || "").replace(/[\s\p{P}]/gu, "").toLowerCase();
    const A = flat(answer), ok = new Set([...cands.map((x) => `L${x.id}`), ...paperFigs.map((f) => String(f.id))]);
    const picks = (Array.isArray(j.figs) ? j.figs : []).map((f) => typeof f === "string" ? { id: f, supports: "" } : f)
      .filter((f) => f && ok.has(String(f.id)) && flat(f.supports).length >= 6 && A.includes(flat(f.supports))).slice(0, 2).map((f) => ({ id: String(f.id), supports: String(f.supports) }));
    return { visual: !!j.visual, picks, cands: cands.map((x) => ({ id: `L${x.id}`, title: x.title, dense: x.dense, kw: x.kw, link: x.link, score: x.score })), rejected: (Array.isArray(j.figs) ? j.figs : []).length - picks.length };
  }

  // KV look:<h> from their own photo (else their avatar); /admin/looks compiles dir:look for the matcher
  async function makeLook(env, h) {
    let buf = await env.RL.get(`photo:${h}`, "arrayBuffer"), src = "photo";
    if (!buf) { buf = await env.RL.get(`avatar:${h}`, "arrayBuffer"); src = "avatar"; }
    if (!buf) { await env.RL.delete(`look:${h}`); return { handle: h, src: "none" }; }
    const j = await bioJSON(env, { model: visionModel(env), max_tokens: 300, messages: [
        { role: "system", content: LOOK_SYS },
        { role: "user", content: [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${b64(buf)}` } }, { type: "text", text: 'Reply with the JSON object only, no description: {"real_person": ..., "presents": ...}' }] }
      ] }, { tag: "look", ms: 3e4, tries: 3, schema: shape({ real_person: "boolean", presents: "woman|man|unclear" }), check: (v) => "real_person" in v ? "" : "real_person is missing" })
      .catch((e) => { throw new Error(`look llm: ${e.message}`); });
    const presents = j.real_person === true && /^(woman|man)$/.test(j.presents) ? j.presents : "unclear";
    await env.RL.put(`look:${h}`, JSON.stringify({ presents, real: j.real_person === true, src, at: (/* @__PURE__ */ new Date()).toISOString() }));
    return { handle: h, src, done: true };
  }

  async function makeCards(env, b) {
    const accent = /^#[0-9a-f]{6}$/i.test(b.accent || "") ? b.accent : "#0a84ff";
    const foot = b.handle ? `@${b.handle}` : "";
    const model = b.model || personModel(env);
    // a model that cannot see (DeepSeek, while Anthropic answers 403: 11-03) gets each figure's id and caption only
    const sees = /^(anthropic\/|openai\/|google\/)|-vl/.test(model);
    const t0 = Date.now();
    // the paper's own figures, as images the model can see (id + caption + PNG)
    let figs = Array.isArray(b.figures) ? b.figures.slice(0, 12).filter((f) => f.id && (f.data || f.caption)) : [];
    // pick by caption first (text only, cheap): only the 1-2 figures that explain this answer are looked at, or shot
    if (figs.length > 2 || figs.some((f) => !f.data)) {
      try {
        const pk = await bioJSON(env, { model, max_tokens: 200, messages: [
          { role: "system", content: 'From the figure captions of a paper, pick the figures (0 to 2) that would best help explain the answer below to the person who asked: an overview or framework figure for "how does it work", a results plot or table figure for "how well does it do". Output ONLY JSON {"ids":["..."]}; {"ids":[]} if none helps.' },
          { role: "user", content: `Question: ${String(b.question || "").slice(0, 600)}\n\nAnswer:\n${String(b.answer || "").slice(0, 3000)}\n\nFigures:\n${figs.map((f) => `${f.id}: ${String(f.caption || "").slice(0, 300)}`).join("\n")}` }
        ] }, { tag: "pick", ms: 6e4, schema: shape({ ids: ["string"] }) });
        const ids = (pk.ids || []).map(String).slice(0, 2);
        figs = figs.filter((f) => ids.includes(String(f.id)));
      } catch (e) {
        figs = figs.slice(0, 1);
      }
    }
    figs = figs.filter((f) => f.data);
    const figText = sees ? [] : figs.map((f) => ({ type: "text", text: `Figure id ${f.id}: ${String(f.caption || "").slice(0, 500)}` }));
    const userText = `Question: ${String(b.question || "").slice(0, 600)}\n\nAnswer${b.under ? " (the asker has just read it, right above the cards)" : ""}:\n${String(b.answer || "").slice(0, 8000)}${b.material ? `\n\nTHEIR MATERIAL (what the answer was written from; the cards draw on it for what the answer leaves out):\n${String(b.material).slice(0, 2e4)}` : ""}${figs.length ? `\n\nFigures from ${b.paper || "the paper"}. To place one, write exactly this line in the card, as its own element: ${figs.map((f) => `<div>[[FIG:${f.id}]]</div>`).join(" or ")}` : ""}`;
    const userContent = !sees && figs.length ? [{ type: "text", text: userText }, ...figText] : figs.length ? [{ type: "text", text: userText }, ...figs.flatMap((f) => [{ type: "text", text: `Figure id ${f.id}: ${String(f.caption || "").slice(0, 500)}` }, { type: "image_url", image_url: { url: `data:${f.mime || "image/png"};base64,${f.data}` } }])] : userText;
    // a reply without cards (or not JSON) is asked again once with what was wrong (llm-json.js); the html is free text
    const j = await bioJSON(env, { model, max_tokens: 9000, messages: [
      { role: "system", content: CARD_SYS(accent, foot) + (b.under ? `\n${b.visual ? VISUAL_UNDER : UNDER_ANSWER(!!b.material)}` : "") + (b.wants?.length ? `\nTHE BOT ASKED FOR THESE PICTURES, one card each, in this order (its own figure for one when an attached figure shows it): ${b.wants.map((w, i) => `${i + 1}. ${w}`).join(" ")}` : "") + (b.extra ? `\n${b.extra}` : "") },
      { role: "user", content: userContent },
      // a repair round: the cards as rendered at 400x640, and what went wrong
      ...b.previous && b.issues ? [
        { role: "assistant", content: JSON.stringify({ cards: b.previous }) },
        { role: "user", content: `Rendered at 400px wide, these problems showed up:\n${String(b.issues).slice(0, 2e3)}\nFix them: move content that does not fit to another card (at most 3 in all) or say it more tightly. Keep every fact. Return the whole set as JSON again.` }
      ] : []
    ] }, { tag: "cards", ms: 18e4, schema: shape({ cards: [{ point: "string", html: "string" }] }), check: (v) => v.cards.length ? "" : "cards is empty" })
      .catch((e) => { throw new Error(`cards llm: ${e.message}`); });
    // the figure token, made robust: no id, inside an attribute, or a "Figure N" caption with no figure placed
    const fixFig = (h) => {
      let x = String(h || "");
      if (!figs.length) return x;
      const one = figs.length === 1 ? figs[0].id : "";
      x = x.replace(/<div[^>]*\[\[FIG(?::\s*([^\]\s]*))?\s*\]\][^>]*>\s*<\/div>/g, (_, id) => `<div>[[FIG:${id || one}]]</div>`);
      x = x.replace(/\[\[FIG\]\]|\[\[FIG:\s*\]\]/g, one ? `[[FIG:${one}]]` : "");
      if (!/\[\[FIG:[^\]]+\]\]/.test(x)) {
        const f = figs.find((f) => { const n = (String(f.caption).match(/^Figure\s*(\d+)/) || [])[1]; return n && new RegExp(`Figure\\s*${n}\\b`).test(x); });
        if (f) x = x.replace(new RegExp(`(<div[^>]*>\\s*Figure\\s*${(String(f.caption).match(/^Figure\s*(\d+)/) || [])[1]}\\b)`), `<div>[[FIG:${f.id}]]</div>$1`);
      }
      return x;
    };
    return { model_requested: model, ms: Date.now() - t0, figures_used: figs.map((f) => f.id), cards: (j.cards || []).slice(0, b.maxCards || 3).map((c) => ({ point: String(c.point || ""), html: fixFig(c.html) })) };
  }
  return { figCheck, pickFigures, makeLook, makeCards };
}

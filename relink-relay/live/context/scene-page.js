// A person's own page (11-30, the user: "owner决定，默认公开，但也可以不启用"): <handle>.neu.rip shows a visitor the person's
// scene, name and role, and at the bottom a dialog that asks about this one person only. This module holds the relay's
// side of it, behind SCENE_PAGES ("on" in staging, off in production):
//   - the scene spec ("look") kept on the person's profile, written by ops (PUT /a/:handle/look), checked against the
//     scene manifest (relink-onepager/neurips-site/site/scenes/manifest.json: template and prop ids); someone without one
//     gets a default drawn from their handle alone (no words);
//   - the owner's switch (profile.scene_page, default on; /self {scene_page}), off = visitors get the door as before;
//   - POST /a/:handle/visit: a visitor's question to that person's own agent (PersonAgent.ask, scene "visit").
// Isolation (11-30, the user: "千万不要出现上下文没有隔离好导致问题"): the visit asks the PersonAgent of this handle and
// nothing else: no ContactThread, no router, no people search, no other person's material or name (PersonAgent.askLogged
// gates scene "visit": no others, no look-ups of members, no contacts, no files, no event layers); the grant is what the
// person opens to anyone (grantFor with no events, no follows, no self), else their public summary; the visitor's words
// are kept nowhere on the relay (the page holds its own short history and sends it back), and the answer goes out with
// every contact taken out. The test environment answers only with its code (x-testenv), which only neu.rip adds.
import { createLogger, traceContext } from "../observability.js";
import { secretEqual } from "../identity-im.js";
import { presetOf } from "./presets.js";
import { presetAgentFor } from "../preset-agents.js";
import { noContacts } from "./share.js";
import { VISIT_ASKER } from "./visit-downloads.js";
import { TEMPLATES as MANIFEST_TEMPLATES } from "./scene-manifest.js";
import { fileUrl } from "./file-share.js";
import { isProfileMissing, namedProfile, PROFILE_UNAVAILABLE, requireProfile } from "./profile-read.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/context/scene-page.js");

// the scene manifest's ids (v4); tests/deployment/scene-page.test.mjs keeps these equal to the manifest the site serves
export const SCENE_TEMPLATES = ["orbit", "bloom", "line", "script", "stars", "form", "thread", "tide", "planet", "spiro", "print", "mobile", "ripple", "dots", "bands", "poster", "boil", "horizon", "radar", "branch", "metro", "fiesta", "press",
  // life templates (12-01, approved by the user): scenes of one kind of life drawn from a member's own words
  "roots", "flight", "campus", "rail", "skyline", "postcard", "photo", "canvas", "running", "summit", "water", "racket", "teamball", "gym", "ride", "dance", "stage", "studio", "reading", "screen", "puzzle", "arcade", "code", "maker", "writing", "lingo", "food", "pets", "people", "sky", "summitflat", "petsflat", "stageflat"];
export const SCENE_PROPS = ["neuron", "brain", "eye", "bubble", "signal", "helix", "molecule", "protein", "graph", "contour", "bell", "spiral", "cube", "atom", "knot", "globe", "leaf", "heart", "arm", "car", "chart", "circuit", "braces", "cursor", "octo", "lens", "key", "scales", "compass", "film", "clef", "guitar", "mountain", "shoe", "racket", "ball", "bike", "cup", "bowl", "book", "pen", "camera", "surf", "sail", "plane", "gamepad", "knight", "cat", "figure", "dog", "sheets", "moon", "sun", "wave", "banner", "torii", "agave", "dripper", "qwenocto"];
const DIMS = ["intent", "interest", "taste", "skills", "tools"];
const KINDS = ["connection", "event", "item"];

export const sceneOn = (env) => env.SCENE_PAGES === "on";
// a message is at most 500 characters (as the web chat's visitors); a few turns back are enough for a follow-up
export const VISIT_MAX = 500, VISIT_HISTORY = 6, VISIT_BODY = 8192;
// per address an hour, and per person an hour (the page is public: one person's page cannot be made to spend without end)
export const VISIT_IP_HOUR = 30, VISIT_HANDLE_HOUR = 600;
export const VISITOR_ROLE = "a visitor on your personal page, not signed in; you know nothing else about them";

// the engine's own hash (engine.js hash: FNV-1a, 32 bits), so a default scene is the same wherever it is drawn
export function hashOf(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const str = (x, n) => typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "";
const url = (x) => typeof x === "string" && /^https:\/\/[^\s"<>]{4,300}$/.test(x) ? x : "";
const list = (x) => Array.isArray(x) ? x : [];

// A spec as the model writes it (manifest v4 shape), kept only in the shape the page draws: unknown fields dropped, ids
// checked, every word backed by the sentence it was taken from. The name is never the spec's: it is the profile's.
// Returns { look } or { error, field }.
// a scene's text in other languages (11-30, the user: "默认产品是英文的，但如果检测到用户系统是其他语言，可以生成但只是改变文字"):
// { zh: "…", ja: "…" }, at most 8 languages by their primary subtag; the scene shows English unless the viewer's own language
// is here. f cleans each value (a string, or {label, q} for a question, {institution, role} for the affiliation)
export const SCENE_LANG = /^[a-z]{2,3}$/;
function tMap(o, f) {
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const out = {};
  for (const [k, v] of Object.entries(o).slice(0, 8)) { if (!SCENE_LANG.test(k) || k === "en") continue; const x = f(v); if (x) out[k] = x; }
  return Object.keys(out).length ? out : null;
}
// how many props a look may carry: the manifest's max where it is above the old 6 (fiesta and press 7); never below 6, so a look
// stored before (up to 6 on any template) is still accepted; the engine draws what the template uses
const LIFE = new Set(MANIFEST_TEMPLATES.filter((t) => t.life).map((t) => t.id));
export function propsMax(template) { const t = MANIFEST_TEMPLATES.find((x) => x.id === template); return Math.max(6, Number.isInteger(t?.props?.max) ? t.props.max : 0); }
export function cleanLook(spec, handle) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) return { error: "bad_value", field: "look" };
  if (JSON.stringify(spec).length > 24e3) return { error: "too_large", field: "look" };
  if (spec.handle != null && String(spec.handle).toLowerCase() !== handle) return { error: "bad_value", field: "handle" };
  if (!SCENE_TEMPLATES.includes(spec.template)) return { error: "unknown_template", field: "template" };
  const palette = list(spec.palette);
  // fiesta reads a 4th colour (the sun) and a 5th (the paper), and so may the life templates (12-01); every other template three
  if (!palette.length || palette.length > (spec.template === "fiesta" || LIFE.has(spec.template) ? 5 : 3) || !palette.every((c) => HEX.test(String(c)))) return { error: "bad_value", field: "palette" };
  const props = list(spec.props);
  if (props.length > propsMax(spec.template) || !props.every((p) => SCENE_PROPS.includes(p))) return { error: "unknown_prop", field: "props" };
  const words = [];
  for (const w of list(spec.words).slice(0, 6)) {
    const text = str(typeof w === "string" ? w : w?.text, 60), quote = str(w?.quote, 500), t = tMap(w?.t, (v) => str(v, 60));
    // words[].text must be taken from the person's own quote; never invented (manifest rules). In English by default: when
    // their material is in another language the phrase taken word for word is t[<lang>] and text is its faithful English
    const inQ = (x) => !!x && quote.toLowerCase().includes(String(x).toLowerCase());
    if (!text || !quote || !(inQ(text) || Object.values(t || {}).some(inQ))) return { error: "unquoted_word", field: "words" };
    words.push({ text, quote, url: url(w?.url), ...t ? { t } : {} });
  }
  const tags = [];
  for (const t of list(spec.tags).slice(0, 6)) {
    const text = str(t?.text, 40), quote = str(t?.quote, 500);
    if (!text || !quote || !DIMS.includes(t?.dim)) return { error: "bad_value", field: "tags" };
    const tt = tMap(t?.t, (v) => str(v, 40));
    tags.push({ dim: t.dim, text, quote, url: url(t?.url), ...tt ? { t: tt } : {} });
  }
  // questions a visitor can tap, as i.and.bot's prompt capsules (11-30, the user: "根据它上下文里内容质量高密集的部分给3个prompt
  // button…不然用户也不知道为啥", then pointing at i.and.bot): a pool of up to 12, each a short label on the capsule and the full
  // question it sends, resting on a sentence of the person's own open material; the page shows a few and can shuffle
  const asks = [];
  for (const a of list(spec.asks).slice(0, 12)) {
    const label = str(a?.label ?? a?.text, 40), q = str(a?.q ?? a?.text, 200), quote = str(a?.quote, 500);
    if (!label || !q || !quote) return { error: "bad_value", field: "asks" };
    const at = tMap(a?.t, (v) => { const l = str(v?.label, 40), qq = str(v?.q, 200); return l && qq ? { label: l, q: qq } : null; });
    asks.push({ label, q, quote, url: url(a?.url), ...at ? { t: at } : {} });
  }
  const look = { handle, template: spec.template, palette: palette.map((c) => String(c).toLowerCase()), seed: Number.isSafeInteger(spec.seed) ? spec.seed : hashOf(handle), words, props };
  if (spec.bg != null) { if (!HEX.test(String(spec.bg))) return { error: "bad_value", field: "bg" }; look.bg = String(spec.bg).toLowerCase(); }
  // the name their page shows, for that page only (11-30, the user: "统一 yusen"); cards, Mutual and @lines keep the profile's
  if (typeof spec.name === "string" && spec.name.trim()) look.name = spec.name.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 80);
  // what they build, in the print (fiesta: a stream, the point on the route; its mascot one of the props)
  if (spec.brand != null) {
    const b = spec.brand;
    if (!b || typeof b !== "object" || !HEX.test(String(b.colour)) || (b.mascot != null && !SCENE_PROPS.includes(b.mascot))) return { error: "bad_value", field: "brand" };
    look.brand = { colour: String(b.colour).toLowerCase(), ...b.mascot ? { mascot: b.mascot } : {} };
  }
  if (spec.bg2 != null) { if (!HEX.test(String(spec.bg2))) return { error: "bad_value", field: "bg2" }; look.bg2 = String(spec.bg2).toLowerCase(); }
  if (spec.tone != null) { if (!["disc", "wave"].includes(spec.tone)) return { error: "bad_value", field: "tone" }; look.tone = spec.tone; }
  const af = spec.affiliation;
  if (af && typeof af === "object") {
    const a = { institution: str(af.institution, 80), role: str(af.role, 80), quote: str(af.quote, 500), url: url(af.url) };
    const at = tMap(af.t, (v) => { const i = str(v?.institution, 80), r = str(v?.role, 80); return i || r ? { institution: i, role: r } : null; });
    if (at) a.t = at;
    if (a.institution || a.role) look.affiliation = a;
  }
  const line = str(spec.line, 70);
  if (line) look.line = line;
  const lineT = line ? tMap(spec.line_t, (v) => str(v, 70)) : null, nameT = tMap(spec.name_t, (v) => str(v, 80));
  if (lineT) look.line_t = lineT;
  // their name in another script only as their own material writes it (the writer is told; never translated on demand)
  if (nameT) look.name_t = nameT;
  if (tags.length) look.tags = tags;
  if (asks.length) look.asks = asks;
  if (spec.daily && typeof spec.daily === "object") {
    const els = list(spec.daily.elements).slice(0, 2).map((e) => ({ prop: SCENE_PROPS.includes(e?.prop) ? e.prop : "", word: str(e?.word, 18), kind: KINDS.includes(e?.kind) ? e.kind : "item" })).filter((e) => e.prop || e.word);
    if (els.length && /^\d{4}-\d{2}-\d{2}$/.test(String(spec.daily.date || ""))) look.daily = { date: spec.daily.date, elements: els };
  }
  const av = url(spec.avatar);
  if (av) look.avatar = av;
  const dom = str(spec.domain, 80).toLowerCase();
  if (/^[a-z0-9-]{2,40}\.(?:neu\.rip|insta\.gent|instagt\.me|neurips\.bio)$/.test(dom)) look.domain = dom;
  if (spec.colour_source) look.colour_source = str(spec.colour_source, 120);
  return { look };
}

// Someone with no spec yet: a scene from their handle alone, the same every time (template, ground and colours by its
// hash), with no words and no props: nothing about them is said that they did not write
// templates that read as a whole picture with no words and no props of theirs (11-30, the user on a bare default: "为什么peng的会
// 那么拉"): a rosette, a tide, a landscape; never the sparse dots or an empty constellation
const DEFAULT_TEMPLATES = ["spiro", "tide", "horizon"];
const DEFAULT_GROUNDS = [
  { palette: ["#7cc6fe", "#f4a259", "#e5e5e5"] },
  { palette: ["#ffd23f", "#3bceac", "#ee4266"] },
  { palette: ["#e5342a", "#1d3557", "#f1c453"], bg: "#f4efe6" },
  { palette: ["#9b5de5", "#00bbf9", "#fee440"], bg: "#14122b" },
  { palette: ["#2a9d8f", "#e76f51", "#264653"], bg: "#f7f3ea" },
  { palette: ["#ff6b6b", "#ffd166", "#06d6a0"], bg: "#10241f" },
];
export function defaultLook(handle) {
  const h = hashOf(String(handle || "x"));
  const g = DEFAULT_GROUNDS[(h >>> 8) % DEFAULT_GROUNDS.length];
  return { handle, template: DEFAULT_TEMPLATES[h % DEFAULT_TEMPLATES.length], ...g, palette: [...g.palette], seed: h, words: [], props: [], default: true };
}

// the people the network shows (people_status active: they confirmed joining), as personPublic reads it. Before that
// nothing of a prebuilt person is shown to anyone (the invitee rule, 11-30 review: not even that the address has a
// person): no scene fields, no page, no visit; neu.rip keeps the door it shows today
export async function activeOf(env, h) {
  if (env.INTERCONTEXT_NETWORK === "off") return env.PERSON.get(env.PERSON.idFromName(h)).personalPageActive();
  const db = env.PEOPLE_DB;
  if (!db) return false;
  return Boolean((await db.prepare("SELECT active FROM people_status WHERE handle = ?").bind(h).first())?.active);
}
const ownOnly = async (env, h, prof) => prof?.kind !== "archive" && !presetAgentFor(h) && !await presetOf(env, h).catch(() => null);

// what GET /a/:handle/profile adds while SCENE_PAGES is on, for someone who confirmed joining: the owner's switch, and
// with it on the scene and whether the dialog answers. Nothing at all while the flag is off or before they confirmed, so
// neu.rip keeps the door it shows today
export async function sceneFields(env, h, prof) {
  if (!sceneOn(env) || !prof?.name || !await activeOf(env, h).catch(() => false)) return {};
  if (prof.scene_page === false) return { scene_page: false };
  const kept = prof.look ? cleanLook(prof.look, h).look : null;
  return { scene_page: true, look: kept || defaultLook(h), ask: await ownOnly(env, h, prof) };
}

// the page's own few turns, as it sends them back: roles user / assistant, each at most VISIT_MAX characters
export function cleanHistory(h) {
  return list(h).filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-VISIT_HISTORY).map((m) => ({ role: m.role, content: m.content.slice(0, VISIT_MAX) }));
}
// what the person opens to anyone: their rules for everyone ("*") with no event, follow or self; else their public summary
export function visitorGrant(ns, h, grantFor, grantWire) {
  const g = grantFor(ns, h, { self: null, events: [], follows: [] });
  const w = g && g.level !== "none" ? grantWire(g) : { level: "summary", kinds: [], items: [] };
  return { level: w.level, kinds: w.kinds || [], items: w.items || [] };
}
// the options a visit asks with: nobody else, no reach into the network, the hosted agent (never their own service, which
// keeps its own memory), no markup
export const visitOpts = (grant) => ({ scene: "visit", grant, reach: {}, others: [], thread: [], turns: [], earlier: [], markup: false, hostedOnly: true });
// an answer as it leaves: citation tags, the gap marker and every contact taken out
const GAP_MARK = /\[\[GAP\]\]/g;
const outText = (t) => noContacts(String(t || "").replace(GAP_MARK, "").replace(/\s*[[【]S\d+(?:[,\s，]*S?\d+)*[\]】]/g, "")).trim();
// the model's own signal that their open material did not answer (person-prompts.js, scene "visit"); never read off the question
const gapIn = (t) => /\[\[GAP\]\]/.test(String(t || ""));

// before anything is read: the switch, the test environment's code, then the person
export async function sceneVisitGuard({ request, params, dependencies: d }) {
  const { env, json } = d;
  if (!sceneOn(env)) return json({ error: "not_found" }, 404);
  if (env.RELAY_ENV === "staging" && !await secretEqual(request.headers.get("x-testenv") || "", env.TESTENV_CODE || "")) return json({ error: "test_only" }, 403);
  const prof = await namedProfile(d.doStub(env.PERSON, params.handle), json);
  if (prof instanceof Response) return prof;
  // before they confirmed joining, as if there were nobody (the invitee rule)
  const active = await activeOf(env, params.handle).catch(() => null);
  if (active === null) return json({ error: PROFILE_UNAVAILABLE }, 503);
  if (!active) return json({ error: "not_found" }, 404);
  if (prof.scene_page === false) return json({ error: "off" }, 403);
  return prof;
}

// POST /a/:handle/visit {q, history}: one question to this person's own agent. Streams {"type":"part","text"} lines and a
// last {"type":"done"} when asked for ndjson; else one {reply}
export async function sceneVisit({ request, params: { handle: h }, dependencies: d, authorization: prof }) {
  const { env, json } = d;
  const raw = await request.text().catch(() => "");
  if (raw.length > VISIT_BODY) return json({ error: "too_large" }, 413);
  let b = {};
  try { b = JSON.parse(raw || "{}"); } catch { return json({ error: "bad_json" }, 400); }
  const q = typeof b?.q === "string" ? b.q.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim() : "";
  if (!q) return json({ error: "question_required" }, 400);
  if (q.length > VISIT_MAX) return json({ error: "too_long", max: VISIT_MAX }, 413);
  if (!await ownOnly(env, h, prof)) return json({ error: "not_open" }, 403);
  const ip = request.headers.get("cf-connecting-ip") || "?";
  if (!await d.hourly(env, `visit:ip:${ip}`, VISIT_IP_HOUR) || !await d.hourly(env, `visit:h:${h}`, VISIT_HANDLE_HOUR)) return json({ error: "rate_limited" }, 429);
  const ns = await d.nodeState(env).catch(() => null);
  if (!ns) return json({ error: "unavailable" }, 503);
  const grant = visitorGrant(ns, h, d.grantFor, d.grantWire), history = cleanHistory(b.history);
  // their own connected bot answers when they have one (11-30, the user: "接入 i.and.bot"), as it does on every channel: the
  // network's askPerson, the same visitor scope (nobody else, no thread, the page's few turns), the hosted agent if it fails
  const own = d.endpointOf ? await d.endpointOf(env, h).catch(() => null) : null;
  const ask = (onPara) => own && d.askPerson
    ? d.askPerson(env, h, q, history, VISITOR_ROLE, onPara, { ...visitOpts(grant), hostedOnly: false }, { via: "visit" })
    : d.doStub(env.PERSON, h).ask(q, history, VISITOR_ROLE, onPara, { ...visitOpts(grant), logContext: traceContext() });
  const t0 = Date.now();
  let gap = false;
  // a question their material did not answer goes to them (their PersonAgent, visit:gaps): its text only, nothing of who asked
  const keepGap = () => gap ? d.doStub(env.PERSON, h).visitGap(q).catch((e) => projectLog.error("visit gap", 149, e)) : null;
  const done = (r, parts) => { if (gapIn(r?.answer)) gap = true; projectLog.log("visit", 150, h, grant.level, parts, gap ? "gap" : "", Date.now() - t0, String(r?.answer || "").length); return keepGap(); };
  if (!/application\/x-ndjson/.test(request.headers.get("accept") || "") && b.stream !== true) {
    try { const r = await ask(null); await done(r, 0); return json({ reply: outText(r?.answer), ...gap ? { gap: true } : {} }); }
    catch (e) { projectLog.error("visit", 154, e); return json({ error: "no_answer" }, 502); }
  }
  const { readable, writable } = new TransformStream(), w = writable.getWriter(), enc = new TextEncoder();
  const send = (o) => w.write(enc.encode(JSON.stringify(o) + "\n")).catch(() => {});
  let parts = 0;
  const run = (async () => {
    try {
      const r = await ask(async (t) => { if (gapIn(t)) gap = true; const x = outText(t); if (x) { parts++; await send({ type: "part", text: x }); } });
      if (!parts && r?.answer) await send({ type: "part", text: outText(r.answer) });
      await done(r, parts);
      await send({ type: "done", ...gap ? { gap: true } : {} });
    } catch (e) { projectLog.error("visit", 166, e); await send({ type: "error" }); }
    finally { await w.close().catch(() => {}); }
  })();
  if (d.ctx?.waitUntil) d.ctx.waitUntil(run);
  return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store, no-transform" } });
}

// GET /a/:handle/downloads: what a visitor can take away whole (context/visit-downloads.js), behind the same guard as a visit:
// [{kind: "file"|"paper", name, url}], a file as a private link sealed for a visitor, a paper as its public PDF. Nothing
// when their agent does not answer visitors, or their rule for everyone opens no material
export async function sceneDownloads({ request, params: { handle: h }, dependencies: d, authorization: prof }) {
  const { env, json } = d;
  if (!await ownOnly(env, h, prof)) return json({ items: [] });
  const ip = request.headers.get("cf-connecting-ip") || "?";
  if (!await d.hourly(env, `visit:dl:${ip}`, VISIT_IP_HOUR * 2)) return json({ error: "rate_limited" }, 429);
  const ns = await d.nodeState(env).catch(() => null);
  if (!ns) return json({ error: "unavailable" }, 503);
  const grant = visitorGrant(ns, h, d.grantFor, d.grantWire);
  let list;
  try {
    list = await d.doStub(env.PERSON, h).visitDownloads(grant);
  } catch (error) {
    if (isProfileMissing(error)) return json({ error: "not_found" }, 404);
    return json({ error: PROFILE_UNAVAILABLE }, 503);
  }
  const items = await Promise.all(list.map(async (x) => x.kind === "file"
    ? { kind: "file", name: x.name, url: await fileUrl(env, { handle: h, source_key: x.ref, asker: VISIT_ASKER }) }
    : { kind: "paper", name: x.name, url: x.url }));
  return json({ items: items.filter((x) => x.url) });
}

// POST /a/:handle/scene-lang {lang}: the scene's text in a viewer's own language, made once and kept (PersonAgent.sceneLang),
// behind the visit guard; { look } (English when it could not be made)
export async function sceneLangRoute({ request, params: { handle: h }, dependencies: d }) {
  const { env, json } = d;
  const b = await request.json().catch(() => null), lang = String(b?.lang || "").toLowerCase();
  if (!SCENE_LANG.test(lang) || lang === "en") return json({ error: "bad_value", field: "lang" }, 400);
  const ip = request.headers.get("cf-connecting-ip") || "?";
  if (!await d.hourly(env, `visit:lang:${ip}`, VISIT_IP_HOUR)) return json({ error: "rate_limited" }, 429);
  let look;
  try {
    look = await d.doStub(env.PERSON, h).sceneLang(lang);
  } catch (error) {
    if (isProfileMissing(error)) return json({ error: "not_found" }, 404);
    return json({ error: PROFILE_UNAVAILABLE }, 503);
  }
  return look ? json({ look: cleanLook(look, h).look || null }) : json({ error: "not_found" }, 404);
}

// PUT /a/:handle/look {look} (ops key): the person's scene, checked; {look: null} takes it away. Only onto a profile that
// exists, never making one
export async function sceneLookPut({ request, params: { handle: h }, dependencies: d }) {
  const { env, json } = d;
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object" || !("look" in b)) return json({ error: "look_required" }, 400);
  const st = d.doStub(env.PERSON, h);
  const unavailable = await requireProfile(st, json);
  if (unavailable) return unavailable;
  if (b.look === null) { await st.patchProfile({ look: null }); return json({ ok: true, look: null }); }
  const c = cleanLook(b.look, h);
  if (c.error) return json(c, 400);
  await st.patchProfile({ look: c.look });
  return json({ ok: true, look: c.look });
}

// the owner's switch on /self: {scene_page: true | false}; checked before anything is written
export const sceneSelfAsked = (b) => !!b && "scene_page" in b;
export function sceneSelfBad(b) { return sceneSelfAsked(b) && typeof b.scene_page !== "boolean" ? { error: "bad_value", field: "scene_page" } : null; }
// the owner's own gap list on /self ({gap_drop: id} takes one away), while the flag is on; theirs only (/self is the
// signed-in owner's), never on the profile or the visit route
export function sceneGapBad(b) { return b && "gap_drop" in b && !(typeof b.gap_drop === "string" && /^g[0-9a-z]{1,10}$/.test(b.gap_drop)) ? { error: "bad_value", field: "gap_drop" } : null; }
export async function sceneGapsShown(env, stub, b) {
  if (!sceneOn(env)) return {};
  try { return { visit_gaps: b && typeof b.gap_drop === "string" ? await stub.visitGapDrop(b.gap_drop) : await stub.visitGaps() }; } catch { return {}; }
}
// what /self answers with while SCENE_PAGES is on (default on: only an explicit false turns it off)
export const sceneSelfShown = (env, prof) => sceneOn(env) ? { scene_page: prof?.scene_page !== false } : {};

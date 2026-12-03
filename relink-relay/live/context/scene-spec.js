// A person's scene, written by the model from their own public material (11-30; the pipeline the user approved: "Sonnet writes
// each person's spec; daily runs only for people with new network activity"). The same rules the first 500 were written by:
// the template chosen by what their work is about, 2-4 of their own phrases taken word for word from their material, props by
// subject, the palette from their own colour when there is one, the affiliation in their own words, and a pool of up to 12
// questions a visitor might ask, each resting on a sentence of theirs. What comes back is checked before anything is kept:
// every quote must be found in this person's material, starting and ending on a word boundary (a quote that lost its first
// letter does not pass), the template's limits held, then cleanLook. One person's material only ever goes into their own call.
import { TEMPLATES, PROPS, SHAPE } from "./scene-manifest.js";
import { cleanLook } from "./scene-page.js";

export const SPEC_MATERIAL_MAX = 24e3, SPEC_SOURCE_MAX = 6e3;
const norm = (s) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();

// what the writer may read: the pages they gave that anyone can open (http(s) sources), never an upload, a note from whoever
// invited them, a contact, or an item they keep for their own yes. rows: chunks {source_id, url, idx, text}; index: sourceIndex;
// held: ids kept for their yes. -> { text, corpus } (text with [S<id>] <url> heads for the prompt; corpus to check quotes against)
export function specMaterial(rows, index, held = new Set()) {
  const ok = new Map();
  for (const s of index || []) if (/^https?:\/\//i.test(String(s?.url || "")) && !held.has(String(s.id))) ok.set(String(s.id), s);
  const by = new Map();
  for (const r of rows || []) {
    const id = String(r.source_id); if (!ok.has(id)) continue;
    const t = String(r.text || "").trim(); if (!t) continue;
    const cur = by.get(id) || ""; if (cur.length >= SPEC_SOURCE_MAX) continue;
    by.set(id, (cur ? cur + "\n" : "") + t.slice(0, SPEC_SOURCE_MAX - cur.length));
  }
  let text = "";
  for (const [id, body] of by) {
    const part = `[S${id}] ${ok.get(id).url}\n${body}\n\n`;
    if (text.length + part.length > SPEC_MATERIAL_MAX) break;
    text += part;
  }
  return { text: text.trim(), corpus: norm(text) };
}

const tmplLine = (t) => `- ${t.id}: ${t.suits} (words ${t.words?.min ?? 0}-${t.words?.max ?? 0}${t.words?.maxChars ? `, each <= ${t.words.maxChars} chars` : ""}${t.words?.totalChars ? `, together <= ${t.words.totalChars}` : ""}; props ${t.props?.min ?? 0}-${t.props?.max ?? 0})`;
export function specMessages({ name, handle, affiliation, colour }, material) {
  const sys = `You design one person's personal scene for their page on a research network (NeurIPS 2026). You write a JSON spec; a renderer draws it. Everything you say about them must come from MATERIAL, their own public pages; never invent, never generalise beyond it.

TEMPLATES (choose the one whose use fits what their work is about; orbit when unsure):
${TEMPLATES.filter((t) => !t.life).map(tmplLine).join("\n")}

PROPS (line drawings; choose by the subjects their work is really about, within the template's limits):
${PROPS.map((p) => `${p.id} (${(p.subjects || []).slice(0, 6).join(", ")})`).join("; ")}

RULES (the first 500 were written by these)
- Never invent. Everything comes from MATERIAL, which is this one person's own public pages and nothing else. If something is not stated, leave it out; sparse is fine.
- template: by what their work is about. words: 2-4 SHORT phrases of a few words each (never a whole paper title; keep within the template's character limits) (within the template's limits), each "text" a substring of "quote", "quote" copied word for word from MATERIAL, starting and ending on whole words, never page menus, never JSON fragments; "url" = the [S..] source's address. With too little material: template + palette + props by subject, no words.
- props: only the ids above, chosen by the subjects their own material names; the first is the main drawing, and word i goes with prop i where the template says so.
- affiliation {institution, role, quote, url}: only as their own words state them; quote = the shortest sentence of theirs naming the institution or role. Never a phrase the scene already shows. Leave it out when not stated.
- COLOUR: ${colour ? `their own colour is ${colour}; build palette[0] on it (and bg on their page background when given). ` : ""}Ground families are equals: black (omit bg), tinted dark, light paper, white, bright field, two-tone (bg2 + tone). Black is a first choice when it suits the person or the template (line drawings in neon, night, space, code); otherwise choose the family from their subjects. palette: three clearly different #hex colours that contrast with the ground; palette[0] is their main colour.
- tags: up to 6 {dim: intent|interest|taste|skills|tools, text: 2-4 words, quote, url}, each backed by their sentence.
- asks: a pool of up to 12 questions a visitor could ask their agent, from the densest, highest-quality parts of MATERIAL, mixing kinds when the material allows: works/projects with the hook that makes them interesting (a result, a first, a number, a surprising pairing), personal/life (only if their own material states it), path/identity (a move between fields, a role change). label: the short hooky capsule, 2-4 words and at most 24 characters (it is what the input box shows); q <= 200 chars, the full question; quote = the sentence it rests on; url. Never contacts, money, private matters, or other people as the subject.
- LANGUAGE: every scene is in English by default; one language per rendering. word "text", tag "text", ask label/q, affiliation institution/role and line are English with no Chinese characters. Where MATERIAL is English, a word's text is copied verbatim. Where the phrase in MATERIAL is in another language, "text" is its faithful English translation and "t": {"<lang>": "<the original phrase, copied verbatim from the quote>"} (lang = zh, ja, ko, …); do the same for tags ("t"), asks ("t": {"<lang>": {"label", "q"}}), the affiliation ("t": {"<lang>": {"institution", "role"}}) and line ("line_t"). Add "name_t": {"<lang>": "…"} only when MATERIAL itself writes their name in that script. A technical term inside a phrase is fine (e.g. "企业级Agent").
- No "daily", no "domain", no "rec". name and handle are as given.
Shape: ${JSON.stringify(SHAPE)}
Answer with the JSON object only.`;
  const user = `Person: ${name} (handle ${handle})${affiliation ? `; listed as ${affiliation}` : ""}\n\nMATERIAL\n${material}`;
  return [{ role: "system", content: sys }, { role: "user", content: user }];
}

// whether a scene has a language's text throughout (else it is shown in English: one language per rendering)
export function lookHasLang(look, lang) {
  if (!look || !lang || lang === "en") return true;
  const t = (o) => !!o && typeof o === "object" && !!o[lang];
  return (look.words || []).every((w) => t(w.t)) && (look.tags || []).every((x) => t(x.t)) && (look.asks || []).every((a) => t(a.t))
    && (!look.affiliation || t(look.affiliation.t)) && (!look.line || t(look.line_t));
}
// a scene's English strings for a translation, and the translation put back (only what is missing: a phrase taken from
// their own material in that language stays theirs)
export function langSource(look) {
  return { words: (look.words || []).map((w) => w.text), tags: (look.tags || []).map((x) => x.text), asks: (look.asks || []).map((a) => ({ label: a.label, q: a.q })),
    affiliation: look.affiliation ? { institution: look.affiliation.institution || "", role: look.affiliation.role || "" } : null, line: look.line || "" };
}
export function langMerge(look, lang, tr) {
  const s = (x, n) => typeof x === "string" && x.trim() ? x.trim().slice(0, n) : "";
  const put = (o, v) => (o && o[lang]) || !v ? o : { ...o || {}, [lang]: v };
  if (!tr || typeof tr !== "object") return null;
  const W = Array.isArray(tr.words) ? tr.words : [], G = Array.isArray(tr.tags) ? tr.tags : [], A = Array.isArray(tr.asks) ? tr.asks : [];
  const out = { ...look,
    words: (look.words || []).map((w, i) => ({ ...w, t: put(w.t, s(W[i], 60)) })),
    ...look.tags ? { tags: look.tags.map((x, i) => ({ ...x, t: put(x.t, s(G[i], 40)) })) } : {},
    ...look.asks ? { asks: look.asks.map((a, i) => { const l = s(A[i]?.label, 40), q = s(A[i]?.q, 200); return { ...a, t: put(a.t, l && q ? { label: l, q } : null) }; }) } : {} };
  if (look.affiliation) { const i = s(tr.affiliation?.institution, 80), r = s(tr.affiliation?.role, 80); out.affiliation = { ...look.affiliation, t: put(look.affiliation.t, i || r ? { institution: i, role: r } : null) }; }
  if (look.line) out.line_t = put(look.line_t, s(tr.line, 70));
  return out;
}
export const LANG_NAMES = { zh: "Simplified Chinese", ja: "Japanese", ko: "Korean", es: "Spanish", fr: "French", de: "German", pt: "Portuguese", it: "Italian", ru: "Russian", ar: "Arabic", hi: "Hindi", vi: "Vietnamese", th: "Thai", id: "Indonesian", tr: "Turkish", nl: "Dutch", pl: "Polish", he: "Hebrew", fa: "Persian", uk: "Ukrainian" };

// a quote found in the corpus with whole words at both ends
export function quoteOk(quote, corpus) {
  const q = norm(quote), c = String(corpus || "");
  if (!q) return false;
  const w = (ch) => !!ch && /[\p{L}\p{N}_]/u.test(ch), headW = w(q[0]), tailW = w(q[q.length - 1]);
  for (let k = c.indexOf(q); k >= 0; k = c.indexOf(q, k + 1)) {
    if ((!headW || !w(c[k - 1])) && (!tailW || !w(c[k + q.length]))) return true;
  }
  return false;
}

// the model's spec, checked against this person's own material and the manifest: { look } or { errs }
export function specCheck(raw, handle, corpus) {
  const errs = [], sp = raw && typeof raw === "object" ? raw : {};
  const t = TEMPLATES.find((x) => x.id === sp.template);
  if (!t) errs.push(`template ${sp.template}`);
  const pal = Array.isArray(sp.palette) ? sp.palette : [];
  if (pal.length !== 3 || new Set(pal.map((c) => String(c).toLowerCase())).size !== 3) errs.push("palette");
  let words = Array.isArray(sp.words) ? sp.words : [];
  const props = Array.isArray(sp.props) ? sp.props : [];
  if (t) {
    const wl = t.words || {}, pl = t.props || {};
    // a phrase longer than the template takes is left out when enough short ones remain; else the writer is told which and why
    if (wl.maxChars) {
      const long = words.filter((w) => String(w?.text || "").length > wl.maxChars), short = words.filter((w) => !long.includes(w));
      // (not where word i goes with prop i: leaving one out would pair the rest with the wrong drawings)
      if (long.length && short.length >= (wl.min ?? 0) && short.length && !/prop i|station i/.test(wl.note || "")) { words = short; sp.words = short; }
      else long.forEach((w) => errs.push(`word "${String(w?.text).slice(0, 80)}" is ${String(w?.text).length} chars; ${t.id} takes at most ${wl.maxChars}: choose a shorter phrase (a few words) inside the same quote`));
    }
    if (words.length && (words.length < (wl.min ?? 0) || words.length > (wl.max ?? 9))) errs.push(`${words.length} words; ${t.id} takes ${wl.min ?? 0}-${wl.max ?? 9}`);
    if (wl.totalChars && words.reduce((n, w) => n + String(w?.text || "").length, 0) > wl.totalChars) errs.push(`the words together are over ${wl.totalChars} chars for ${t.id}: shorter phrases`);
    if (props.length < (pl.min ?? 0) || props.length > (pl.max ?? 9)) errs.push(`${props.length} props for ${t.id}`);
  }
  const quoted = [...words, ...(Array.isArray(sp.tags) ? sp.tags : []), ...(Array.isArray(sp.asks) ? sp.asks : [])];
  if (sp.affiliation && typeof sp.affiliation === "object") quoted.push(sp.affiliation);
  for (const w of quoted) {
    if (!w?.quote) { errs.push(`no quote for ${JSON.stringify(w?.text ?? w?.label ?? "").slice(0, 40)}`); continue; }
    if (!quoteOk(w.quote, corpus)) errs.push(`quote not theirs or cut mid-word: ${String(w.quote).slice(0, 60)}`);
  }
  // an affiliation part their own words do not state is left out (the role before the institution); none left, no affiliation
  if (sp.affiliation && typeof sp.affiliation === "object") {
    const said = (k) => { const v = norm(sp.affiliation[k]); return !v || norm(sp.affiliation.quote).includes(v) || corpus.includes(v); };
    if (!said("role")) sp.affiliation = { ...sp.affiliation, role: "" };
    if (!said("institution")) sp.affiliation = { ...sp.affiliation, institution: "" };
    if (!sp.affiliation.institution && !sp.affiliation.role) delete sp.affiliation;
  }
  // a word must be inside its own quote (cleanLook's rule, said plainly so a retry can fix it)
  for (const w of words) {
    if (!w?.text || !w?.quote) continue;
    const orig = Object.values(w.t && typeof w.t === "object" ? w.t : {});
    if (!norm(w.quote).includes(norm(w.text)) && !orig.some((o) => norm(w.quote).includes(norm(o)))) errs.push(`word "${String(w.text).slice(0, 60)}": neither it nor its t original is inside its quote; copy the original from the quote exactly`);
  }
  // an affiliation quote that is page furniture (menus, sign-in, JSON) is not theirs to show (first500/fix_quotes.py)
  if (sp.affiliation?.quote && (/search this site|embedded files|skip to (main )?content|sign in|navigation|menu/i.test(sp.affiliation.quote) || /^[\s{["]/.test(sp.affiliation.quote) || /":/.test(sp.affiliation.quote) || String(sp.affiliation.quote).length > 220)) errs.push("affiliation quote is not a sentence of theirs");
  // one language per scene (11-30, the user: "为什么动画里会又有中文又有英文啊？不太对啊"): what shows on the page, all with Chinese
  // in it or none; a Latin technical term inside a Chinese phrase is fine
  // (then, 11-30: "默认产品是英文的，但如果检测到用户系统是其他语言…只是改变文字"): the scene's own strings are English, with no
  // Chinese characters; another language's text lives in t / line_t / name_t and is shown instead, whole, to a viewer in it
  const asksL = Array.isArray(sp.asks) ? sp.asks : [];
  const en = [...words.map((w) => w?.text), ...(Array.isArray(sp.tags) ? sp.tags.map((x) => x?.text) : []), ...asksL.flatMap((a) => [a?.label, a?.q]), sp.line, sp.affiliation?.institution, sp.affiliation?.role].map((x) => String(x || "").trim()).filter(Boolean);
  const zhInEn = en.filter((x) => /\p{Script=Han}/u.test(x));
  if (zhInEn.length) errs.push(`English strings carry Chinese (${zhInEn.slice(0, 3).join(" / ")}): give the English as text and the original under t.zh`);
  // a question's capsule is what the box shows: a few words (11-30, the user: "这些推荐 prompt 还是太长呀")
  for (const a of Array.isArray(sp.asks) ? sp.asks : []) if (String(a?.label || "").length > 24) errs.push(`ask label "${String(a.label).slice(0, 50)}" is ${String(a.label).length} chars: at most 24, 2-4 words`);
  if (sp.daily) errs.push("daily must be absent");
  if (errs.length) return { errs };
  // the same spacing in a word and its quote (the check above reads both with runs of space collapsed; so does what is kept)
  const sq = (x) => typeof x === "string" ? x.replace(/\s+/g, " ").trim() : x;
  const c = cleanLook({ ...sp, handle, words: words.map((w) => w && typeof w === "object" ? { ...w, text: sq(w.text), quote: sq(w.quote) } : w) }, handle);
  return c.error ? { errs: [`${c.error} ${c.field}`] } : { look: c.look };
}

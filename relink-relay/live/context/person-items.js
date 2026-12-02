// A person's material → one item per (dimension, fact), each with a verbatim quote and its source, for the people index
// (11-26, the user: "你每个人的每一类维度，都要能indexing到"; networking indexes these with writePerson). Rules (memory: distilled
// profiles = true state): only what their own material states, quote checked against the source text or the item is
// dropped; empty dimensions stay empty; never race, origin or body; never e-mail, phone, grades, salary or visa; a CV is
// for ranking only (visibility search_only), job seeking from a recruiting-portal CV is never an item.

// (11-26, the user: "包括用户表达的参会计划和近期行动，包括社媒上发的，所以可以不叫在场，叫 个人状态": presence → status)
// One extraction for both the people index and the person's LoRA card on neu.rip (11-26, the user: "这个和lora的提取应该是一个
// 并集? lora里的维度应该明确在里面吧"): the card's six (intent, interest, taste, skills, tools, repos, as cv_drafts.py and
// person_draft) by their own names, then what the index needs besides.
export const LORA_DIMS = ["intent", "interest", "taste", "skills", "tools", "repos"];
// kept and searchable, but never a reason to suggest someone: proactive matching and card points leave these out, and a
// search uses them only when the query itself asks for one (11-26, the user: 成绩之类是 certificate，不作为匹配的主要项目，但可以响应 query)
export const QUERY_ONLY_DIMS = ["credential"];
// never shown and never a reason to suggest someone: used only to step back from a suggestion or a search hit that runs
// into what the person said they do not accept. Kept quiet on purpose, since no one reaches them without their
// permission anyway (11-26, the user: red flag 是不太接受的东西，但我又不想那么强调)
export const QUIET_DIMS = ["avoid"];
export const DIMS = {
  intent: "what they say they want right now: collaborators, students, interns, a job, hires, funding, users, advice",
  interest: "what they work on and care about: research topics and problems (one topic per item)",
  taste: "what they personally like outside or around work: sports, hobbies, arts, music, food, games, pets, volunteering (never where they grew up, schools or degrees)",
  skills: "what they are good at (a capability, not a tool)",
  tools: "a named tool, framework, library, model or platform they use or build (never an organisation)",
  repos: "one of their own public code repositories (github.com/<owner>/<repo>)",
  project: "a named project, system, dataset or benchmark of theirs that is not a repository",
  paper: "a paper, talk, poster or workshop of theirs (title as written)",
  role: "their current role and organisation (student, researcher, engineer, founder, investor, recruiter, …)",
  experience: "a past role, internship or job, with the organisation and dates; also a degree or school they studied at (PhD, KAIST, 2020-2025)",
  stage: "career stage: PhD year, graduating year, postdoc, faculty, years in industry",
  offers: "what they say they can give: mentoring, hiring, compute, datasets, intros, reviews",
  status: "their current state as they say it: conference plans (venue, city, days, poster slot, events they attend or host) and recent actions or news they posted (a move, a launch, a new job, a trip), each with its date when the source gives one",
  language: "languages they speak or write in (the language alone; a score for it is a credential item)",
  avoid: "what they say they do not want or will not accept, in their own words (no recruiters, not taking interns, no sales pitches, not reviewing this year)",
  award: "an award, prize, fellowship, scholarship, grant or competition result they state (NSF GRFP, Best Paper at ICML 2025, 1st place in a hackathon), with its year",
  credential: "only a test score, grade, GPA, class rank or certificate/licence they state (TOEFL 112, GPA 3.9, rank 8/110, AWS Certified ML), with the score as written; never a degree (experience) or an award (award)",
  affinity: "an identity or affinity community they say they belong to (only when they say it themselves, e.g. WiML, Queer in AI); never a project, open-source community, lab, company, committee or award",
};

export const EXTRACT_SYS = `You index one person's own material for a people search. Return ONLY JSON: {"items":[{"dim","text","q","src","date"}]}.
- dim: one of ${Object.keys(DIMS).join(", ")}.
${Object.entries(DIMS).map(([k, v]) => `  ${k}: ${v}`).join("\n")}
- text: the fact in plain English, ≤ 25 words, standing alone (name the thing, not "this").
- q: a VERBATIM quote (≤ 200 characters) copied exactly from the source that states it. src: that source's [S#] number.
- NO INFERENCE. An item is only what the quote itself says about this person, in the same meaning. Never derive one fact from
  another: no language from a name, a city or a country; no hobby from a repository, a job or a lab; no career stage from dates
  they did not describe; no group from an employer, a lab, an award or a committee; no "wants" from a research goal; no
  "offers" from what they once did. If the quote does not say it outright, leave it out.
- Write the text without he, she, his or her (their gender is not known): start with the fact ("Does kendo.", "PhD student at MIT since 2025.").
- date: when the fact happened or will happen, as YYYY, YYYY-MM or YYYY-MM-DD, only when the source states it (a news line, a post date, "Sep 2026"); else null. Always look for it on status items.
- Cover ALL sources, the [CV] one too: its topics, skills, tools, past roles and dates are items like any other (the CV is
  used for search only, which is why it must not be skipped).
- The quote and the text carry the same one fact: never add a detail from another sentence. A sentence with two facts gives two items, each quoting its own part (e.g. "fluent in English" is language, "TOEFL 112" is credential).
- One fact per item: never join two facts in one text ("started a PhD in 2025" and "finished a master's in 2025" are two items).
- One fact per item; split lists. As many items as the material really states, none it does not: a thin person gets few items.
- About this person only: skip co-authors' work, lab news about others, and pages about someone else.
- Never: e-mail, phone, address, salary, visa, health, race, ethnicity, nationality, where they were born or grew up, appearance.
- avoid only from their own explicit "no" (never from a missing "yes", a job or a busy schedule).
- intent from a [CV] source is never an item (a recruiting-portal CV is not them saying it in public).
- repos: text is "<owner>/<repo>: what it is"; only repositories that are theirs.`;

const norm = (t) => String(t || "").replace(/[*_`“”‘’"']/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

// what kind of page a source is, and who may see an item from it
export function srcKind(s) {
  const u = String(s?.url || "").toLowerCase(), l = String(s?.label || "").toLowerCase();
  if (!u && /\bcv\b|resume|résumé|简历/.test(l)) return "cv";
  if (/github\.com/.test(u)) return "github";
  if (/scholar\.google/.test(u)) return "scholar";
  if (/(^|\/\/|\.)(x|twitter)\.com/.test(u)) return "x";
  if (/linkedin\.com/.test(u)) return "linkedin";
  if (/xiaohongshu\.com|rednote\.com|xhslink/.test(u)) return "xhs";
  if (/bilibili\.com|b23\.tv/.test(u)) return "bilibili";
  if (/youtube\.com|youtu\.be/.test(u)) return "youtube";
  if (/openreview\.net|arxiv\.org|neurips\.cc|aclanthology|proceedings/.test(u)) return "paper";
  if (/\bcv\b|resume/.test(l) && /\.pdf/.test(u)) return "cv_public";
  if (!u) return "file";
  return "homepage";
}
export const visibilityOf = (kind, s) => kind === "cv" ? "search_only" : kind === "file" ? `layer:${String(s?.layer || "default")}` : "public";

async function hash12(t) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(t || "")));
  return [...new Uint8Array(d)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// the sources in the order they are trusted, cut to a budget: their own words and pages first, the CV after
const RANK = { file: 0, homepage: 1, cv_public: 2, github: 3, scholar: 4, x: 5, xhs: 5, bilibili: 5, youtube: 5, linkedin: 6, paper: 7, cv: 8 };
export function materialBlock(sources, budget = 12000, per = 4000) {
  const list = sources.map((s) => ({ ...s, kind: srcKind(s) })).filter((s) => String(s.text || "").trim()).sort((a, b) => (RANK[a.kind] ?? 9) - (RANK[b.kind] ?? 9));
  const used = [];
  let left = budget, out = "";
  for (const s of list) {
    if (left < 400) break;
    const body = String(s.text).replace(EMAIL, " ").slice(0, Math.min(per, left));
    used.push(s);
    const tag = s.kind === "cv" ? " [CV]" : "";
    out += `[S${used.length}]${tag} ${String(s.label || s.kind).slice(0, 60)} — ${s.url || "their own file"}\n${body}\n\n`;
    left -= body.length;
  }
  return { text: out, used };
}

// one person → items; ask(messages) is the fast model's JSON call
export async function extractItems(person, sources, ask) {
  const { text, used } = materialBlock(sources);
  if (!used.length) return { items: [], dropped: 0, used: 0 };
  const o = await ask([{ role: "system", content: EXTRACT_SYS }, { role: "user", content: `Person: ${person.name || person.handle}${person.affiliation ? `, ${person.affiliation}` : ""}\n\n${text}` }]);
  if (o?.error || !Array.isArray(o?.items)) throw new Error("extraction failed to return a valid items array");
  const items = [], seen = new Set();
  let dropped = 0, unverified = 0;
  for (const it of o.items) {
    const s = used[parseInt(String(it?.src ?? "").replace(/\D/g, ""), 10) - 1], dim = String(it?.dim || "");
    const q = typeof it?.q === "string" ? it.q.trim() : "", t = typeof it?.text === "string" ? it.text.trim() : "";
    const quote = q.slice(0, 240), evidence = norm(quote);
    if (!s || !Object.hasOwn(DIMS, dim) || !t || !evidence || !norm(s.text).includes(evidence)) {
      unverified++;
      continue;
    }
    if (q.search(EMAIL) >= 0 || t.search(EMAIL) >= 0 || (dim === "intent" && s.kind === "cv")) { dropped++; continue; }
    const key = dim + "|" + norm(t);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ dim, text: t.slice(0, 220), quote, url: s.url || "", src_kind: s.kind, visibility: visibilityOf(s.kind, s), date: /^\d{4}(-\d{2}){0,2}$/.test(String(it?.date || "")) ? String(it.date) : s.date || null, src_hash: await hash12(s.text) });
  }
  if (!items.length && unverified) throw new Error("no extracted items could be verified against their sources");
  return { items, dropped: dropped + unverified, used: used.length };
}

import { withTimeout } from "../model-client.js";
import { doStub } from "../worker-runtime.js";
import { fetchPublic } from "../public-fetch.js";

// Which items of the people's catalogues a question needs (Jev, one yes/no per item), before the bot answers: the
// asked person's and the other people's it is about. Returns each item's probability, highest first.
export async function jevPick(env, question, asked, others = [], convo = [], split = true, given = {}) {
  const pool = await env.RL.get("dir", "json") || [], name = (h) => pool.find((a) => a.handle === h)?.name || h;
  const people = [asked, ...others.filter((h) => h !== asked)].slice(0, 5);
  const cats = await Promise.all(people.map((h) => given[h] || doStub(env.PERSON, h).catalog().catch(() => null)));
  const ask = (h, x) => ({ type: "noul", instructions: `To answer the question as ${name(asked)}, is this item of ${h === asked ? "your own" : `${name(h)}'s`} public material needed: "${x.title}" (${x.kind}${x.keywords?.length ? `; ${x.keywords.join(", ")}` : ""}): ${x.takeaway}`, criteria: { true: "The answer needs what this item says: the question names it, or asks about its subject in specifics this item holds.", false: "The answer does not need this item." } });
  const state = { question, you_are: `${name(asked)} (@${asked}), the person asked`, also_asked_or_mentioned: people.slice(1).map((h) => `${name(h)} (@${h})`), conversation: convo.slice(-6) };
  // one call per person's catalogue, all at once: simpler questions than one call over everyone's items; the asked
  // person's call also says whether the answer needs the others' work at all (comparing, relating) or only one's own
  const groups = split ? people.map((h, i) => [[h, cats[i]]]) : [people.map((h, i) => [h, cats[i]])];
  const t0 = Date.now();
  const res = await Promise.all(groups.map(async (g) => {
    const questions = {}, items = {};
    for (const [h, cat] of g) for (const x of cat?.items || []) { const k = `${h}__${x.id}`; items[k] = { handle: h, ...x }; questions[k] = ask(h, x); }
    if (g.some(([h]) => h === asked) && people.length > 1) questions.needs_others = { type: "noul", instructions: `Does answering need what the other people (${people.slice(1).map(name).join(", ")}) work on?`, criteria: { true: "The question compares with them, relates to them, or asks about them.", false: "Each answers only for themself; the others' work is not needed." } };
    if (!Object.keys(questions).length) return { picks: [] };
    const r = await withTimeout(env.BIO_LLM.decide({ model: "typesafe/jev-1.13", state, questions }), 6e3, "jev pick");
    if (!r?.ok) throw new Error(`jev ${r?.status} ${r?.error || ""}`);
    return { r, picks: Object.entries(r.answers || {}).filter(([k]) => items[k]).map(([k, a]) => ({ handle: items[k].handle, id: items[k].id, title: items[k].title, p: +(a?.noul ?? 0).toFixed(2) })), needs_others: r.answers?.needs_others?.noul };
  }));
  const needs = res.map((x) => x.needs_others).find((x) => typeof x === "number");
  return { ms: Date.now() - t0, split, calls: res.length, cost: res.reduce((t, x) => t + (x.r?.usage?.cost || 0), 0), input_tokens: res.reduce((t, x) => t + (x.r?.usage?.input_tokens || 0), 0), needs_others: needs ?? null, picks: res.flatMap((x) => x.picks).sort((a, b) => b.p - a.p) };
}

// the network's members named in a message: @handle, handle, full name, a first name unique in the pool, or a Chinese
// name in their entry. Recognising names only; who answers is still the router's call.
export function namedIn(text, pool) {
  const t = String(text || "").toLowerCase(), hits = new Set();
  const first = new Map();
  for (const a of pool) { const f = String(a.name || "").split(/\s+/)[0].toLowerCase(); if (f) first.set(f, first.has(f) ? null : a.handle); }
  const word = (w) => w.length >= 3 && new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(t);
  for (const a of pool) {
    const nm = String(a.name || "").toLowerCase(), zh = (nm.match(/[\u4e00-\u9fff]{2,4}/) || [])[0];
    const f = nm.split(/\s+/)[0];
    if (word(a.handle) || nm.length >= 5 && t.includes(nm.replace(/\s*\(.*\)$/, "")) || zh && t.includes(zh) || f && first.get(f) === a.handle && word(f)) hits.add(a.handle);
  }
  return [...hits];
}
// The pronoun others may use for a person: from their own writing (dir:identity) or confirmed by the network's
// operator (KV pronoun:<h> = {zh, en, basis}). A photo look never sets it.
export async function pronounOf(env, h, idn) {
  const op = await env.RL.get(`pronoun:${h}`, "json").catch(() => null);
  if (op?.zh) return { zh: op.zh, en: op.en || "", basis: op.basis || "confirmed by the network operator" };
  const x = (idn || await env.RL.get("dir:identity", "json").catch(() => ({})) || {})[h];
  if (x?.gender === "female") return { zh: "\u5979", en: "she", basis: `their own writing: ${x.gender_basis || ""}`.slice(0, 120) };
  if (x?.gender === "male") return { zh: "\u4ED6", en: "he", basis: `their own writing: ${x.gender_basis || ""}`.slice(0, 120) };
  return null;
}

export async function memberPassages(env, h, query, k = 8, grant = null) {
  if (!grant?.self && grant?.level !== "all" && grant?.level !== "some") return [];
  const st = doStub(env.PERSON, h);
  const prof = await st.profile().catch(() => null);
  if (!prof) return [];
  const { hits } = await st.retrieve(String(query).slice(0, 600), prof.name, k, "", grant).catch(() => ({ hits: [] }));
  return hits.slice(0, k).map((x) => `[${x.project}]${x.url ? ` (${x.url})` : ""} ${String(x.text || "").replace(/\s+/g, " ").slice(0, 700)}`);
}

// A look-up during an answer: one of their own pages, or one of their own GitHub repos (README + folder listing).
export async function pageText(url, env) {
  const r = await fetchPublic(url, { env, headers: { "user-agent": "Mozilla/5.0 (compatible; relay-lookup)" }, signal: AbortSignal.timeout(15e3) })
    .then(({ response }) => response, () => null);
  if (!r?.ok || !/text\/(html|plain|markdown)|json/i.test(r.headers.get("content-type") || "")) return "";
  const t = await r.text();
  return t.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|li|tr|h[1-6])>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}
export async function githubRepoText(o, r, env) {
  const ua = { "user-agent": "Mozilla/5.0 (compatible; relay-lookup)" };
  const read = (url, headers = ua) => fetchPublic(url, { env, headers, signal: AbortSignal.timeout(1e4) })
    .then(({ response }) => response, () => null);
  const names = async (path) => {
    const a = await read(`https://api.github.com/repos/${o}/${r}/contents/${path}`, { ...ua, accept: "application/vnd.github+json" });
    if (a?.ok) { const j = await a.json().catch(() => []); if (Array.isArray(j)) return j.map((x) => x.type === "dir" ? `${x.name}/` : x.name); }
    const h = await read(`https://github.com/${o}/${r}/tree/HEAD/${path}`);
    const html = h?.ok ? await h.text() : "";
    const esc = path.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
    return [...new Set([...html.matchAll(new RegExp(`"name":"([^"]+)","path":"${path ? esc + "\\/" : ""}[^"/]+","contentType":"(directory|file)"`, "g"))].map((m) => m[2] === "directory" ? `${m[1]}/` : m[1]))];
  };
  let readme = "";
  for (const f of ["README.md", "readme.md", "README.rst", "README"]) {
    const x = await read(`https://raw.githubusercontent.com/${o}/${r}/HEAD/${f}`);
    if (x?.ok) { readme = await x.text(); break; }
  }
  const top = await names("");
  // one level deeper for folders that usually hold the collection (artifacts/, papers/, examples/...)
  const deeper = [];
  for (const d of top.filter((n) => /\/$/.test(n) && /artifact|paper|bench|example|task|dataset|project|model|data/i.test(n)).slice(0, 2)) deeper.push(`${d} ${(await names(d.slice(0, -1))).join(", ")}`);
  if (!readme && !top.length) return "";
  return `GitHub repo ${o}/${r}\nTop level: ${top.join(", ")}${deeper.length ? `\n${deeper.join("\n")}` : ""}\n\nREADME:\n${readme.slice(0, 14e3)}`;
}

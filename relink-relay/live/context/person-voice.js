// How a person is presented to everyone else (11-29, split from person-agent.js): the public summary and blurb (digest),
// the voice card (style), who they are (persona), their roles (identity) and the material their cards are drawn from.
// Each reads only what everyone may read (agent.pubRows: sources held for their yes and contacts held from everyone left
// out). PersonAgent keeps the same RPC methods and storage keys and calls these with itself.
import { createLogger } from "../observability.js";
import { shape } from "../llm-json.js";
import { llm } from "../model-client.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/context/person-voice.js");

// the profile the directory and every summary are written from: their own material only, nothing inferred
export const DIGEST_SYS = `You write a matchmaking profile of one person from their public material, for a people-search index. Output ONLY JSON:
{"oneliner": "\u226420 words: who they are and their through-line", "life": "\u226430 words: what their own material shows about them outside work: hobbies, sports, music, games, pets, food, travel, where they grew up or live, languages they speak. What their own material states about themselves (where they grew up or come from, years in a country, a visa, their faith) may be said as they state it; origin, nationality, ethnicity, religion and body are never inferred or guessed from a name, an affiliation or looks, and never used to judge, praise or criticise anyone; a search may ask for them like any interest or place (people from Korea, who grew up in Sichuan) and is answered from what people state (the user, 11-28). Only what is actually there; '' if nothing. Never write what is missing or not mentioned (no 'no hobbies…', 'nothing else is known'): an empty field says it. Never guess from a name, an origin or an affiliation (no 'Chinese name suggests Mandarin')", "themes": ["5-8 specific research themes, concrete terms"], "projects": ["3-6 named projects/papers/repos, each with 3-8 words on what it does; mark '(co-author)' when the chunk tag says co-authored"], "views": ["2-4 opinions they have publicly expressed, if any"], "looking_for": "who/what they seem to want to meet or collaborate on, if inferable, else ''"}
English. Specific nouns over adjectives. Do not invent. Chunk tags say whose words they are: build the oneliner, themes and views mainly from "own words" and "first-author / own work"; co-authored work is a team's, not theirs alone.`;

export async function digestOf(agent, deps, force = false) {
  const hc = await agent.contactHeld(null).catch(() => new Set());
  const cached = await agent.ctx.storage.get("digest:v2");
  const p = await agent.profile();
  // their event, from the nodes they are in (11-04, the user: "neurips的数据不能混淆进来"): every AIE Shanghai bot was built
  // with no event, so its summary said "NeurIPS 2026: …" and its own prompt read it; one kept that way says their own
  const evOf = async () => p.event || await deps.focusLabel(agent.env, p.handle || "").catch(() => "");
  if (cached && !force) {
    const m = String(cached.summary || "").match(/\nNeurIPS 2026: ([^\n]*)$/);
    if (!m) return cached;
    const ev = await evOf();
    return ev !== "NeurIPS 2026" ? { ...cached, summary: cached.summary.slice(0, m.index) + (ev && m[1].trim() ? `\n${ev}: ${m[1]}` : "") } : cached;
  }
  const ev = await evOf();
  const rows = agent.pubRows(hc,
    "SELECT project, text FROM (SELECT * FROM chunks WHERE source_id NOT IN (SELECT source_id FROM held_src)) WHERE idx <= 1 ORDER BY CASE role WHEN 'self' THEN 0 WHEN 'lead' THEN 1 ELSE 2 END, source_id, idx"
  );
  let sample = "";
  for (const r of rows) {
    if (sample.length > 24e3) break;
    sample += `
### ${r.project}
${r.text.slice(0, 1400)}`;
  }
  // Their life shows up deeper in their own posts and homepage than the first two chunks.
  let life = "";
  for (const r of agent.pubRows(hc,
    "SELECT project, text FROM (SELECT * FROM chunks WHERE source_id NOT IN (SELECT source_id FROM held_src)) WHERE idx > 1 AND (project LIKE '%posts%' OR project LIKE '%replies%' OR project LIKE '%homepage%' OR project LIKE '%Homepage%' OR project LIKE 'Blog%' OR project LIKE 'Substack%' OR project LIKE '%Resume%') ORDER BY idx LIMIT 40"
  )) {
    if (life.length > 12e3) break;
    life += `
### ${r.project} (more)
${r.text.slice(0, 900)}`;
  }
  const raw = await llm(agent.env, [
    { role: "system", content: DIGEST_SYS },
    { role: "user", content: `${p.name} \u2014 ${p.affiliation || ""}
${ev ? `${ev}:` : "Their work:"} ${p.focus || ""}
${sample}${life}` }
  ], 1000);
  // read like every other JSON answer (two objects, a bare quote: llm-json.js); none readable, the focus stands in
  let j = {};
  try { j = deps.looseJSON(raw); } catch {}
  if (!j?.oneliner) j = { ...j, oneliner: p.focus || "" };
  const list = (x) => Array.isArray(x) ? x.map(String) : [];
  const blurb = [j.oneliner, list(j.themes).slice(0, 6).join(", "), j.life ? `Life: ${j.life}` : ""].filter(Boolean).join(" \u2014 ");
  const summary = [
    `${p.name} (${p.affiliation || ""})`,
    j.oneliner,
    "Themes: " + list(j.themes).join("; "),
    "Projects: " + list(j.projects).join("; "),
    "Views: " + list(j.views).join("; "),
    j.looking_for ? "Looking for: " + j.looking_for : "",
    j.life ? "Life: " + j.life : "",
    ev && p.focus ? `${ev}: ${p.focus}` : ""
  ].filter(Boolean).join("\n");
  const out = { blurb, summary };
  await agent.ctx.storage.put("digest:v2", out);
  return out;
}

export async function personaOf(agent, force = false) {
  const hc = await agent.contactHeld(null).catch(() => new Set());
  const cached = await agent.ctx.storage.get("persona:v2");
  if (cached && !force) return cached;
  const p = await agent.profile();
  // their own self-descriptions only (homepage, bios, LinkedIn About, profile README): never third-party write-ups
  const mine = agent.pubRows(hc,
    "SELECT text FROM (SELECT * FROM chunks WHERE source_id NOT IN (SELECT source_id FROM held_src)) WHERE project LIKE '%homepage%' OR project LIKE 'Homepage: about%' OR project LIKE 'Homepage: bio%' OR project LIKE '%X bio%' OR project LIKE 'LinkedIn profile (own)%' OR project LIKE 'GitHub profile README%' OR project LIKE 'Bluesky%(own)%' ORDER BY idx LIMIT 40"
  ).map((r) => r.text).join("\n");
  // a stated role, first from the affiliation line, then from a first-person sentence ("I am a 3rd-year PhD student")
  const fn = (p.name || "").split(/[\s(]/)[0];
  const selfRe = new RegExp(`\\b(?:I am|I'm|I’m|${fn.replace(/[^\w-]/g, "") || "_"} is)\\s+(?:currently\\s+)?(?:a|an)\\s+[^.\\n]{0,90}|我(?:目前|现在)?是[^。\\n]{0,40}`, "g");
  const firstPerson = (mine.match(selfRe) || []).join(" | ");
  // the title line at the top of their homepage ("PhD Candidate · UMass Amherst"), minus advisor mentions
  const head = mine.slice(0, 400).replace(/\b(advis\w*|supervis\w*|with|under|mentor\w*)\b[^·|\n]{0,80}/gi, " ");
  const stages = [
    [/\b(CEO|CTO|COO|Chief \w+ Officer|Vice President|VP)\b/, "senior industry executive"],
    [/\b(co-?founder|founder)\b/i, "founder"],
    [/\b(Full Professor|Associate Professor|Assistant Professor|Professor|Lecturer|Faculty)\b/, "faculty"],
    [/\b(postdoc|post-doc|postdoctoral)\b/i, "postdoc"],
    [/\b(first|second|third|fourth|fifth|sixth|1st|2nd|3rd|4th|5th|6th)[- ]year (?:[\w.&]+ ){0,3}?(?:Ph\.?\s?D|doctoral|DPhil)/i, null],
    [/\b(Ph\.?\s?D\.?|doctoral|DPhil)\s*(student|candidate|researcher)\b|博士生/i, "PhD student"],
    [/\b(master'?s|MSc|M\.S\.|MS)\s+student\b|硕士生/i, "master's student"],
    [/\bundergrad(uate)?\b|本科生/i, "undergraduate"],
    [/\b(Research Scientist|Research Engineer|Applied Scientist|Member of Technical Staff|Staff|Principal|Engineer|Data Scientist|Researcher)\b/, "industry researcher / engineer"],
    [/\b(intern)\b/i, "intern"]
  ];
  const pick = (text) => {
    for (const [re, label] of stages) {
      const m = text.match(re);
      if (m) return label || `${m[1].toLowerCase()}-year PhD student`;
    }
    return "";
  };
  // other people's titles ("advised by Prof. X") are not theirs
  const notOthers = (t) => t.replace(/\b(advis\w*|supervis\w*|mentor\w*|working with|work with|under)\b[^.·|\n]{0,80}/gi, " ").replace(/\b(Prof\.?|Professor|Dr\.)\s+[A-Z][\w'-]+/g, " ");
  const found = [pick(notOthers(p.affiliation || "")), pick(notOthers(head)), pick(notOthers(firstPerson))].filter(Boolean);
  // several roles at once is normal (PhD student and founder): keep them all
  const ruled = [...new Set(found)].join("; ");
  // what they say they are now, read by the model from their own bio lines (timelines, "prof @X", "SR @GDM. PhD @Y")
  const first = (like) => (agent.pubRows(hc, `SELECT text FROM (SELECT * FROM chunks WHERE source_id NOT IN (SELECT source_id FROM held_src)) WHERE project LIKE '${like}' ORDER BY idx LIMIT 1`)[0]?.text || "").slice(0, 600);
  const basis = [`Affiliation on file: ${p.affiliation || "-"}`, first("%X bio%"), first("LinkedIn profile (own)%"), first("Bluesky%(own)%").slice(0, 300), first("Personal homepage%"), first("Resume%").slice(0, 400), first("CV%").slice(0, 400), firstPerson ? `Self-statements: ${firstPerson.slice(0, 400)}` : ""].filter(Boolean).join("\n---\n");
  let stage = ruled, llmSaid = "";
  try {
    const t = (await llm(agent.env, [
      { role: "system", content: "List agent person's CURRENT roles, at most 14 words, from what they say about themselves below. People often hold several at once (PhD student and startup co-founder; professor and company researcher; PhD student and industry intern): give them all, separated by '; ', most central first, e.g. second-year PhD student; co-founder of a startup. If a timeline is given, use the latest step. Titles of other people (advisors, collaborators) are not theirs. Add nothing they do not state (no seniority, no 'post-PhD'); keep an abbreviation as written when unsure what it stands for (SR, MTS). If nothing is stated, output unknown. Output only the phrase, in English." },
      { role: "user", content: `${p.name}\n${basis.slice(0, 2600)}` }
    ], 30, true)).trim().replace(/^["'\s]+|["'.\s]+$/g, "");
    llmSaid = t;
    if (t && !/\n/.test(t)) {
      // whole roles only; the cap only guards against a run-on answer
      const keep = [];
      for (const r of t.split(/;\s*/).filter(Boolean)) { if ([...keep, r].join("; ").length > 400) break; keep.push(r); }
      stage = /^unknown$/i.test(t) ? "" : keep.join("; ");
    }
  } catch (e) { llmSaid = `error: ${String(e?.message || e).slice(0, 120)}`; }
  const around = (re, t) => { const m = t.match(re); return m ? t.slice(Math.max(0, m.index - 60), m.index + 60).replace(/\s+/g, " ") : ""; };
  // pronouns only when they wrote them ("she/her", "Pronouns: he/him"); never from a name or a photo
  const pron = (mine.match(/\b(she\/her|he\/him|they\/them|she\/they|he\/they)\b/i) || [])[1] || "";
  // a birth year only when written in their material or the public reports compiled for them
  const all = agent.pubRows(hc, "SELECT text FROM (SELECT * FROM chunks WHERE source_id NOT IN (SELECT source_id FROM held_src)) WHERE role = 'self' ORDER BY idx LIMIT 80").map((r) => r.text).join("\n");
  const born = (all.match(/\b[Bb]orn (?:in )?((?:19|20)\d\d)\b/) || all.match(/((?:19|20)\d\d)\s*年(?:出生|生)/) || [])[1] || "";
  const out = { stage, pronouns: pron.toLowerCase(), born, evidence: { stage: [p.affiliation || "", firstPerson.slice(0, 200), head.slice(0, 200)], ruled, llm: llmSaid.slice(0, 300), pronouns: pron ? around(/\b(she\/her|he\/him|they\/them|she\/they|he\/they)\b/i, mine) : "", born: born ? around(new RegExp(born), all) : "" } };
  await agent.ctx.storage.put("persona:v2", out);
  return out;
}

export async function styleOf(agent, name, force = false) {
  const hc = await agent.contactHeld(null).catch(() => new Set());
  const cached = await agent.ctx.storage.get("style:v5");
  if (cached !== void 0 && cached !== null && !force) return cached;
  // Only words that are certainly theirs: their replies (the part after "replied:"), their own posts, their own
  // long-form writing. Reply context, reposts, quotes and link-only posts are someone else's voice and stay out
  // (they still count as interests through the normal material).
  const rows = agent.pubRows(hc,
    `SELECT project, text FROM (SELECT * FROM chunks WHERE source_id NOT IN (SELECT source_id FROM held_src)) WHERE project LIKE '%posts (own)%' OR project LIKE '%replies%' OR project LIKE 'Substack%' OR project LIKE '%Blog%' OR project LIKE '%blog%' OR project LIKE 'Medium%' OR project LIKE '%essay%' OR project LIKE '%Essay%'`
  );
  const clean = (t) => t.replace(/\s+\(engagement \d+\)$/, "").trim();
  const notMine = (t) => /^(RT @|Reposted|reposted|Retweeted|Quote\b|QT\b)/.test(t) || /^["“「].{20,}["”」]$/.test(t) || /^(https?:\/\/\S+\s*)+$/.test(t);
  const replies = [], posts = [], longform = [];
  for (const r of rows) {
    const isLong = /Substack|Blog|blog|Medium/.test(r.project);
    for (const line of r.text.split("\n")) {
      const l = line.trim();
      if (!l || /↳ context/.test(l)) continue;
      const rep = (l.match(/replied: (.+)/) || [])[1];
      const post = (l.match(/^\[\d{4}-\d\d-\d\d\] (.+)/) || [])[1];
      const t = clean(rep || post || (isLong ? l : ""));
      if (t.length < 25 || t.length > 600 || notMine(t)) continue;
      if (rep) replies.push(t); else if (post) posts.push(t); else if (isLong && t.length > 80) longform.push(t);
    }
  }
  // Self-written introductions: an informal, first-person line ("I'm a sucker for good coffee :)") is their voice and
  // joins the samples; a formal bio ("X is a PhD student at...") is information only and never sets the voice.
  const introRows = agent.pubRows(hc,
    "SELECT text FROM (SELECT * FROM chunks WHERE source_id NOT IN (SELECT source_id FROM held_src)) WHERE project LIKE '%homepage%' OR project LIKE 'Homepage: about%' OR project LIKE 'Homepage: bio%' OR project LIKE '%X bio%' OR project LIKE 'LinkedIn profile (own)%' OR project LIKE 'GitHub profile README%'"
  );
  const firstP = /(^|[\s(])(I|I'm|I’m|I've|I’d|I'd|my|me)\b|我/;
  const casual = /\p{Extended_Pictographic}|[!！~～]|:\)|:D|\b(lol|haha|love|fun|coffee|feel free|ping me|hit me up|say hi|nerd|geek|obsessed|fan of|in my free time|outside of work|when I'm not|hobby|hobbies)\b|\b(I'm|I’m|I've|don't|can't|it's|that's|won't)\b|哈哈|呀|啦|吧|嘛|～/iu;
  const selfx = [];
  for (const r of introRows) for (const line of r.text.split(/\n|(?<=[.!?。！？])\s+/)) {
    const t = line.trim();
    if (t.length < 25 || t.length > 400 || notMine(t)) continue;
    if (firstP.test(t) && casual.test(t) && !/^(Publications?|Selected|Education|Experience|News)\b/.test(t)) selfx.push(t);
  }
  const own = [...new Set([...replies, ...posts, ...longform, ...selfx])];
  const ownChars = own.reduce((a, x) => a + x.length, 0);
  const written = replies.length + posts.length + longform.length;
  // a self-introduction alone never earns a card: it can only top up real writing
  const reliable = own.length >= 8 && ownChars >= 600 && (replies.length >= 3 || posts.length >= 12 || longform.length >= 6 || (selfx.length >= 4 && written >= 6));
  const stats0 = { replies: replies.length, posts: posts.length, longform: longform.length, self_intro_informal: selfx.length, own_chars: ownChars, reliable };
  if (!reliable) {
    // not enough of their own conversational writing: no card, the bot just chats naturally
    await agent.ctx.storage.put("style:v5", "");
    await agent.ctx.storage.put("style:v5:stats", stats0);
    return "";
  }
  const body = own.join("\n");
  const intro = agent.pubRows(hc, "SELECT text FROM (SELECT * FROM chunks WHERE source_id NOT IN (SELECT source_id FROM held_src)) WHERE role = 'self' AND (project LIKE '%homepage%' OR project LIKE '%Homepage%' OR project LIKE '%X bio%' OR project LIKE '%About%') ORDER BY idx LIMIT 2").map((r) => r.text).join("\n");
  const chars = body.replace(/\s/g, "").length || 1;
  const sent = body.split(/[.!?。！？\n]+/).map((x) => x.trim()).filter((x) => x.length > 3);
  const stats = {
    ...stats0,
    cjk_share: +((body.match(/[一-鿿]/g) || []).length / chars).toFixed(2),
    avg_sentence_chars: sent.length ? Math.round(sent.reduce((a, x) => a + x.length, 0) / sent.length) : null,
    emoji_per_1k_chars: +(((body.match(/\p{Extended_Pictographic}/gu) || []).length) * 1e3 / chars).toFixed(1),
    exclaim_per_100_sentences: sent.length ? Math.round((body.match(/[!！]/g) || []).length * 100 / sent.length) : 0,
    questions_per_100_sentences: sent.length ? Math.round((body.match(/[?？]/g) || []).length * 100 / sent.length) : 0
  };
  let card = "";
  try {
    card = await llm(agent.env, [
      { role: "system", content: `You describe how one specific person sounds, so a bot speaking for them gets the feel right without imitating them mechanically. Every line below was written by agent person themself (replies, posts, long-form, and informal lines from their own self-introduction). Output exactly these four lines, each one or two short sentences, in English:
Sounds like: … (register and rhythm: casual or precise, short or long sentences, prose or lists)
Tone: … (warmth, humor, confidence, how much they hedge)
In conversation: … (how they open, agree, push back, whether they ask back)
Languages: … (which languages, code-switching habits)
Then, only if clear, one more line:
Words they sometimes use: … (2-4 words or short phrases, to be used occasionally, not in every reply)
Say what is distinctive about agent person compared with a typical ML researcher; no generic words like professional, friendly, passionate. Use the numbers given. If the lines are mostly announcements, say so and keep it modest.` },
      { role: "user", content: `Person: ${name}
Measured from their own writing: ${JSON.stringify(stats)}

Their own lines (replies first):
${body.slice(0, 9e3)}${intro ? `

Their self-introduction (background only; never decide their voice from agent alone):
${intro.slice(0, 1500)}` : ""}` }
    ], 380);
  } catch (e) {
    projectLog.error("style", 828, e);
  }
  const picks = [...new Set([...replies, ...posts])].sort((a, b) => a.length - b.length).filter((_, k, a) => k % Math.max(1, Math.floor(a.length / 3)) === 0).slice(0, 3);
  const out = card.trim() ? card.trim() + (picks.length ? `

A few of their own lines, for the feel only (never quote or paste them):
${picks.map((l) => `> ${l}`).join("\n")}` : "") : "";
  await agent.ctx.storage.put("style:v5", out);
  await agent.ctx.storage.put("style:v5:stats", stats);
  return out;
}

export async function identityOf(agent, deps, ) {
  const hc = await agent.contactHeld(null).catch(() => new Set());
  const p = await agent.profile();
  const who = await agent.persona().catch(() => ({}));
  const mine = agent.pubRows(hc,
    "SELECT text FROM (SELECT * FROM chunks WHERE source_id NOT IN (SELECT source_id FROM held_src)) WHERE project LIKE '%homepage%' OR project LIKE 'Homepage: about%' OR project LIKE 'Homepage: bio%' OR project LIKE '%X bio%' OR project LIKE 'LinkedIn profile (own)%' OR project LIKE 'GitHub profile README%' OR project LIKE 'Bluesky%(own)%' OR project LIKE 'CV%' ORDER BY idx LIMIT 40"
  ).map((r) => r.text).join("\n").replace(/\s+/g, " ").slice(0, 8e3);
  let j = {};
  try {
    j = await deps.llmJSON(agent.env, [
      { role: "system", content: `From one person's own self-description below, read one thing, with an exact quote from the text.
1. gender: "female" or "male" only when the text itself refers to THIS person that way (a third-person bio about them like "${p.name.split(" ")[0]} is ... Her research", a pronoun field, Ms./Mr., \u5979/\u4ED6 about them). Pronouns about other people (advisors, coauthors) do not count. Never decide from the name or a photo; otherwise "unknown".
Output ONLY JSON {"gender":"female|male|unknown","gender_quote":"exact words from the text"}` },
      { role: "user", content: `Person: ${p.name}\n\n${mine}` }
    ], { tag: "self", max: 300, schema: shape({ gender: "female|male|unknown", gender_quote: "string" }) });
  } catch {}
  const inText = (q) => !!q && mine.toLowerCase().includes(String(q).toLowerCase().replace(/\s+/g, " ").trim().slice(0, 60));
  // the quote must carry a gendered word about them, and not be our own scaffolding text ("Linked from his homepage")
  const gendered = (q) => /\b(she|her|hers|herself|he|him|his|himself|ms|mrs|mr|mother|father|mom|mum|dad|wife|husband|daughter|son|woman|man|girl|boy)\b|\u5979|\u4ED6|\u5973\u58EB|\u5148\u751F|\u5988\u5988|\u7238\u7238/i.test(String(q || "")) && !/Linked from|from the (pool|network)|CV page of/i.test(String(q || ""));
  let gender = /^(fe)?male$/.test(j.gender) && inText(j.gender_quote) && gendered(j.gender_quote) ? j.gender : "";
  let gbasis = gender ? String(j.gender_quote) : "";
  if (/^she/i.test(who?.pronouns || "")) { gender = "female"; gbasis = `pronouns ${who.pronouns}`; }
  if (/^he/i.test(who?.pronouns || "")) { gender = "male"; gbasis = `pronouns ${who.pronouns}`; }
  return { gender, gender_basis: gbasis.slice(0, 160) };
}

export async function cardMaterialOf(agent, ) {
  const hc = await agent.contactHeld(null).catch(() => new Set());
  const p = await agent.profile();
  const [dg, voice] = await Promise.all([agent.digest(), agent.style(p.name).catch(() => "")]);
  const rows = agent.pubRows(hc,
    `SELECT project, text FROM (SELECT * FROM chunks WHERE source_id NOT IN (SELECT source_id FROM held_src)) WHERE project LIKE '%posts (own)%' OR project LIKE '%replies%' OR project LIKE 'Substack%' OR project LIKE '%blog%' OR project LIKE 'Medium%'`
  );
  const notMine = (t) => /^(RT @|Reposted|reposted|Retweeted|Quote\b|QT\b)/.test(t) || /^(https?:\/\/\S+\s*)+$/.test(t);
  const own = [];
  for (const r of rows) {
    let date = "";
    for (const line of r.text.split("\n")) {
      const l = line.trim();
      const dm = l.match(/^\[(\d{4}-\d\d-\d\d)\]/);
      if (dm) date = dm[1];
      if (!l || /\u21B3 context/.test(l)) continue;
      const rep2 = (l.match(/replied: (.+)/) || [])[1];
      const post = (l.match(/^\[\d{4}-\d\d-\d\d\] (.+)/) || [])[1];
      const t = String(rep2 || post || "").replace(/\s+\(engagement \d+\)$/, "").trim();
      if (t.length < 15 || t.length > 400 || notMine(t)) continue;
      own.push({ date, t });
    }
  }
  const seen = new Set();
  const lines = own.sort((a, b) => (b.date || "").localeCompare(a.date || "")).filter((x) => !seen.has(x.t) && seen.add(x.t)).slice(0, 30).map((x) => `${x.date ? `[${x.date}] ` : ""}${x.t.slice(0, 260)}`);
  const about = agent.pubRows(hc,
    "SELECT text FROM (SELECT * FROM chunks WHERE source_id NOT IN (SELECT source_id FROM held_src)) WHERE project LIKE '%homepage%' OR project LIKE 'Homepage: about%' OR project LIKE 'Homepage: bio%' OR project LIKE '%X bio%' OR project LIKE 'LinkedIn profile (own)%' OR project LIKE 'GitHub profile README%' ORDER BY idx LIMIT 6"
  ).map((r) => r.text).join("\n").replace(/\s+/g, " ").slice(0, 2500);
  return { name: p.name, affiliation: p.affiliation || "", city: p.city || "", focus: p.focus || "", summary: dg?.summary || dg?.blurb || "", voice: String(voice || "").split("A few of their own lines")[0].trim(), own: lines, about };
}

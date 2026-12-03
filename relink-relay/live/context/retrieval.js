// Material visible to a single caller: resolve the owner's grant before fetching or ranking any passages.
import { cosine, embedQueries } from "../embedding.js";
import { logSpan } from "../observability.js";
import { shareKeyOf, withheldContacts } from "./share.js";

const REWRITE_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";
const RERANK_MODEL = "@cf/baai/bge-reranker-base";
async function rewriteQuery(env, query, who, context = "") {
  try {
    const r = await env.AI.run(REWRITE_MODEL, {
      messages: [
        { role: "system", content: `You optimize search queries over the public work of ${who}. Output JSON {"english_query": "...", "keywords": ["..."]}: an English semantic-search query, and specific keywords (original terms incl. Chinese, expanded acronyms, method/model/dataset names). No generic words. If the newest question leans on earlier turns (a follow-up, "that", "yes, that one"), resolve it with the conversation given. Fix obvious typos by context (casual AI -> causal AI). Output ONLY JSON.` },
        { role: "user", content: [...(context ? `Conversation so far:\n${context}\n\nNewest question: ${query}` : query)].slice(0, 3e3).join("") }
      ],
      max_tokens: 200
    });
    let p = r?.response;
    if (typeof p === "string") p = JSON.parse(p.replace(/^```(?:json)?|```$/gm, "").trim());
    return { englishQuery: String(p?.english_query || query), keywords: Array.isArray(p?.keywords) ? p.keywords.map(String) : [] };
  } catch {
    return { englishQuery: query, keywords: [] };
  }
}
async function rerank(env, query, texts) {
  try {
    const r = await env.AI.run(RERANK_MODEL, { query: query.slice(0, 2e3), contexts: texts.map((text) => ({ text })) });
    const scores = r?.response ?? [];
    if (!scores.length) return null;
    const out = new Array(texts.length).fill(0);
    scores.forEach((s, i) => {
      out[s.id ?? i] = s.score ?? 0;
    });
    return out;
  } catch {
    return null;
  }
}

function keywordScore(text, keywords) {
  const t = text.toLowerCase();
  return keywords.reduce((n, k) => k && k.length > 1 && t.includes(k.toLowerCase()) ? n + 1 : n, 0);
}

// Setup conversations may contain a person's contact and introduction preferences.
// Preferences govern delivery. Remove those clauses from passages returned to search and answer generation.
const SETTING_RE = new RegExp([
  "(?:别|不要|不用|勿|无需|不必|不需要|请勿)(?:再|太)?(?:主动|随便|直接)?(?:给我|帮我|向我|跟我|替我|把我)?(?:推人|推我|推给我|推荐我|推荐人|推荐给|介绍人|引荐|打扰|联系我|加我|找我)",
  "(?:别|不要|不用|勿|无需|不必|不需要|请勿)[^，。,.；;]{0,4}主动(?!学习)[^，。,.；;]{0,6}(?:推|介绍|引荐|联系|打扰|找)",
  "我(?:会)?自己(?:会)?(?:主动)?(?:来|去)?(?:问|联系|找你们|开口)(?=[，。,.！!；;？?\\s]|$)",
  "(?:不想|不要|别|不希望|不愿意?)被(?:推荐|推|打扰|主动联系|联系)",
  "自己(?:主动)?来问",
  "只(?:接受|用|通过|走|发)?(?:邮件|邮箱|e-?mail)",
  "(?:联系|找)我?(?:请|只|只能)(?:发|用|走|通过)?(?:邮件|邮箱|e-?mail)",
  "(?:微信|电话|手机号?)(?:先)?不(?:给|留|公开|加)",
  "免打扰|勿扰|安静模式|静默模式",
  "\\b(?:please\\s+)?(?:don'?t|do not|no need to|never)\\s+(?:proactively\\s+|actively\\s+)?(?:recommend|introduce|push|suggest|pitch|refer|forward|contact|reach out to|ping|message|dm)\\s+me\\b",
  "\\bno\\s+(?:proactive|unsolicited|cold|pushed)\\s+(?:intros?|introductions?|pushes|recommendations?|outreach|pings?|messages?)\\b",
  "\\bwants?\\s+no\\s+proactive\\b",
  "\\breach out (?:myself|on my own)\\b",
  "\\b(?:contact|reach|email) me only\\b|\\bonly (?:by|via|through) e-?mail\\b|\\be-?mail only\\b",
  "\\bquiet mode\\b|\\bdo not disturb\\b|\\bdon'?t disturb me\\b",
  "\\b(?:not|never) (?:to )?be (?:recommended|introduced|pushed)\\b|\\bdon'?t want to be (?:recommended|introduced|pushed|contacted)\\b"
].join("|"), "i");
export function settingsOut(t) {
  const s = String(t || "");
  if (!SETTING_RE.test(s)) return s;
  // clauses and what ends each: a clause that states a setting goes with its mark
  const parts = s.split(/([，,；;。！？!?\n]+|\.\s+)/), out = [];
  for (let i = 0; i < parts.length; i += 2) if (!SETTING_RE.test(parts[i])) out.push(parts[i], parts[i + 1] || "");
  return out.join("").replace(/^[，,；;\s]+/, "").replace(/[，,；;]\s*$/, "").trim();
}

// held: source ids set to "ask" by their owner and not yet said yes to for this asker (share.js); they stay out for
// everyone but the owner, with or without a grant
export async function materialGrantKeys(storage, grant, held = null) {
  if (grant?.self) return null;
  if (grant?.level !== "all" && grant?.level !== "some") return new Set();
  return grantKeysOf(storage, grant, held);
}
async function grantKeysOf(storage, grant, held) {
  const [profile, cat] = await Promise.all([storage.get("profile"), storage.get("catalog:v2")]);
  const catalog = Array.isArray(cat?.items) ? cat.items : [];
  // A current source index covers sources added before the catalogue is rebuilt. Older dumps may only have a catalogue.
  // Treat confirmation or removal in either record as restrictive and never infer access to unlisted chunks.
  const index = Array.isArray(profile?.sourceIndex) ? profile.sourceIndex : null;
  const indexedIds = new Set((index || []).map(source => String(source.id)));
  // A rebuilt source index is authoritative over an older catalogue's pending flag.
  const excluded = new Set([...catalog.filter((item) => item.check && (!cat?.stale || !indexedIds.has(String(item.source_id)))).map((item) => String(item.source_id)), ...(held || [])]);
  const sources = index ? index.filter((source) => !source.removed && !source.check && !excluded.has(String(source.id))) : [];
  const sourceKeys = new Set(sources.map((source) => materialKey({ source_id: source.id, url: source.url })));
  const items = catalog.filter((item) => !excluded.has(String(item.source_id)) && (!index || sourceKeys.has(materialKey(item))));
  if (grant.level === "all") return index ? sourceKeys : new Set(items.map(materialKey));
  const kinds = new Set(grant.kinds || []);
  const selected = new Set((grant.items || []).map((id) => String(id).toLowerCase()));
  const keys = new Set();
  // Direct grants also cover newly uploaded sources while the derived catalogue is being rebuilt.
  if (grant.asker && grant.directSources?.length) {
    const requested = new Set(grant.directSources);
    const approved = new Set(storage.sql.exec("SELECT key FROM share_ok WHERE asker = ?", grant.asker).toArray().map((row) => row.key));
    for (const source of sources) {
      if (requested.has(source.id) && approved.has(shareKeyOf(source))) keys.add(materialKey({ source_id: source.id, url: source.url }));
    }
  }
  for (const item of items) {
    if (kinds.has(item.kind) || selected.has(String(item.id).toLowerCase())
      || (item.url && selected.has(String(item.url).toLowerCase()))
      || selected.has(String(item.source_id).toLowerCase())) {
      keys.add(materialKey(item));
    }
  }
  return keys;
}

function materialKey(row) {
  return `${row.source_id}|${row.url || ""}`;
}

export async function materialEvidence(storage, qvec, k, grant, held = null, heldC = null) {
  const allow = await materialGrantKeys(storage, grant, held);
  if (allow && !allow.size) return [];
  const rows = storage.sql.exec("SELECT source_id, url, project, text, vec FROM chunks").toArray().filter((r) => !allow || allow.has(materialKey(r)));
  const vs = Array.isArray(qvec?.[0]) ? qvec : [qvec];
  const top = rows.map((r) => { const v = JSON.parse(r.vec), sc = vs.map((q) => cosine(q, v)); return { project: r.project, text: r.text, score: Math.max(...sc), raw: sc[0] }; })
    .sort((a, b) => b.score - a.score).slice(0, k);
  // what they said of their own settings never reaches a model writing for someone else (settingsOut)
  return top.map((t) => ({ project: t.project, text: (grant?.self ? settingsOut(t.text) : withheldContacts(settingsOut(t.text), heldC)).replace(/\s+/g, " ").slice(0, 400), score: +t.score.toFixed(3), raw: +t.raw.toFixed(3) })).filter((t) => t.text);
}

export async function retrieveMaterial(env, storage, question, name, k, context, grant, held = null, heldC = null) {
  return logSpan("context.retrieve", {}, () => retrieveMaterialLogged(env, storage, question, name, k, context, grant, held, heldC));
}
async function retrieveMaterialLogged(env, storage, question, name, k, context, grant, held, heldC) {
  const allow = await materialGrantKeys(storage, grant, held);
  if (allow && !allow.size) return { hits: [], debug: { grant: grant?.level || "none" } };
  // Read the authorized rows before awaiting the models so an older grant decision cannot admit a newly written chunk.
  const rows = storage.sql.exec(
    "SELECT id, source_id, project, url, role, text, vec FROM chunks"
  ).toArray().filter((r) => !allow || allow.has(materialKey(r)));
  const { englishQuery, keywords } = await rewriteQuery(env, question, name, context);
  const qvecs = await embedQueries(env, [...new Set([question, englishQuery])]);
  const scored = rows.map((r) => {
    const v = JSON.parse(r.vec);
    return { ...r, vec: "", score: Math.max(...qvecs.map((q) => cosine(q, v))), kw: keywordScore(r.text, keywords) };
  });
  const cands = scored.sort((a, b) => b.score - a.score).slice(0, 30);
  const rr = await rerank(env, englishQuery, cands.map((c) => c.text));
  if (rr) cands.forEach((c, i) => c.score = rr[i]);
  cands.forEach((c) => {
    if (c.role === "contrib") c.score *= 0.8;
  });
  const vecTop = cands.sort((a, b) => b.score - a.score).slice(0, k);
  const kwTop = scored.filter((r) => r.kw > 0).sort((a, b) => b.kw - a.kw).slice(0, 2);
  const seen2 = new Set();
  const hits = [...kwTop, ...vecTop].filter((h) => !seen2.has(h.id) && seen2.add(h.id)).map((h) => ({ ...h, text: grant?.self ? settingsOut(h.text) : withheldContacts(settingsOut(h.text), heldC) })).filter((h) => h.text);
  return { hits, debug: { englishQuery, keywords, reranked: !!rr } };
}

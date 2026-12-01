import { createLogger } from "../../../relink-relay/live/observability.js";
const projectLog = createLogger("bio-proxy", "bio/worker/src/retrieval.ts");
import { fileTexts } from "./file-texts";
import { fallbackKB } from "./fallback-kb";
import { asciiSafe, asciiDecode } from "./text-encoding";

// =============================================
// RAG: embed query → search Vectorize → return top chunks
// =============================================
// Links are now auto-extracted from MD sources at ingest time and stored in chunk metadata.
// No manual SOURCE_LINKS mapping needed — links travel with their chunks.

// Must match the model ingest.mjs used to fill the Vectorize index (1024-dim).
export const EMBED_MODEL = "@cf/qwen/qwen3-embedding-0.6b";

interface RagResult {
  texts: string[];
  sources: string[];
  links: string[];
  debug?: { englishQuery?: string; keywords?: string[]; kwFiles?: string[]; rerankCount?: number; fallback?: boolean; topScore?: number; error?: string };
}

// =============================================
// Query Rewriting: Chinese → English + keywords
// =============================================
async function rewriteQuery(
  ai: Ai,
  query: string
): Promise<{ englishQuery: string; keywords: string[] }> {
  try {
    const result: any = await ai.run(
      "@cf/meta/llama-4-scout-17b-16e-instruct" as any,
      {
        messages: [
          {
            role: "system",
            content: `You optimize search queries for a knowledge base about Yi Peng (衣鹏), an AI product manager.
Given a user question (possibly in Chinese), output JSON with:
1. "english_query": an English search query for semantic search
2. "keywords": array of key entities/terms for keyword matching — include:
   - Original terms (even Chinese)
   - English names and expanded forms of any acronyms (e.g. TPA → "The Podcast Academy")
   - Related proper nouns (person names, org names, product names)
Keep keywords specific. Omit generic words like "what" "how" "the".
Output ONLY valid JSON, no markdown.`,
          },
          // Raw text, not asciiSafe(): the model misreads \uXXXX escapes
          // (e.g. "为什么做浏览器" came back as "why did he leave").
          { role: "user", content: [...query].slice(0, 2000).join("") },
        ],
        max_tokens: 200,
      }
    );
    // Workers AI hands back an already-parsed object when the model's output
    // is bare JSON, and a string (often ```-fenced) otherwise.
    let parsed: any = result?.response;
    if (typeof parsed === "string") {
      const jsonMatch = parsed.match(/\{[\s\S]*\}/);
      parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
    }
    if (parsed && typeof parsed === "object") {
      return {
        englishQuery: typeof parsed.english_query === "string" && parsed.english_query
          ? parsed.english_query
          : query,
        keywords: Array.isArray(parsed.keywords)
          ? parsed.keywords.filter((k: unknown): k is string => typeof k === "string")
          : [query],
      };
    }
  } catch (e) {
    projectLog.error("Query rewrite error:", 72, asciiSafe(String(e)));
  }
  // Fallback: use original query as-is
  return { englishQuery: query, keywords: [query] };
}

// =============================================
// Keyword Search: scan full file texts
// =============================================

// High-frequency words that appear in >60% of files — filtering these
// prevents nearly every file from matching on generic queries.
const STOPWORDS = new Set([
  "peng", "yi peng", "衣鹏", "yipeng", "一鹏",
]);

function keywordSearch(
  keywords: string[]
): { file: string; text: string; hits: number }[] {
  // Filter out stopwords before matching
  const filtered = keywords.filter(
    (kw) => kw && kw.length >= 2 && !STOPWORDS.has(kw.toLowerCase())
  );
  if (filtered.length === 0) return [];

  const results: { file: string; text: string; hits: number }[] = [];

  for (const [file, text] of Object.entries(fileTexts)) {
    let hits = 0;
    let uniqueKwHit = 0;
    const lowerText = text.toLowerCase();
    for (const kw of filtered) {
      const lowerKw = kw.toLowerCase();
      let kwCount = 0;
      let idx = 0;
      while ((idx = lowerText.indexOf(lowerKw, idx)) !== -1) {
        kwCount++;
        idx += lowerKw.length;
      }
      if (kwCount > 0) uniqueKwHit++;
      hits += kwCount;
    }
    // Include file if: multiple unique keywords match, OR total hits > 2
    if (uniqueKwHit >= 2 || hits > 2) {
      results.push({ file, text, hits });
    }
  }

  return results.sort((a, b) => b.hits - a.hits);
}

// =============================================
// RAG: rewrite → vector (50→rerank→40) + keyword (top 2 MD) → merge
// =============================================
export async function ragRetrieve(
  ai: Ai,
  vectorize: VectorizeIndex,
  query: string,
): Promise<RagResult> {
  // Step 1: Rewrite query (Chinese → English + keywords)
  const { englishQuery, keywords } = await rewriteQuery(ai, query);

  // Step 2: Vector search — embed the original question AND the English
  // rewrite, query both, keep each chunk's best score. Qwen is multilingual, so
  // the original wording usually wins, but proper nouns that only exist in
  // English sources (云珏 → Yunjue) need the rewrite.
  const embedQueries = [...new Set([query, englishQuery].map((q) => [...q].slice(0, 2000).join("")))];
  const embResult: any = await ai.run(EMBED_MODEL as any, { queries: embedQueries });
  const queryVecs: number[][] = (embResult?.data ?? []).filter(Array.isArray);
  if (queryVecs.length === 0) {
    projectLog.error("Embedding returned no vector:", 142, asciiSafe(JSON.stringify(embResult ?? "null"), 300));
    return { texts: [], sources: [], links: [], debug: { englishQuery, keywords, error: "embedding_failed" } };
  }
  const perQuery = await Promise.all(
    // top 50 = Vectorize max with returnMetadata=all
    queryVecs.map((v) => vectorize.query(v, { topK: 50, returnMetadata: "all" }))
  );
  const bestById = new Map<string, any>();
  for (const res of perQuery) {
    for (const m of res.matches) {
      const prev = bestById.get(m.id);
      if (!prev || (m.score ?? 0) > (prev.score ?? 0)) bestById.set(m.id, m);
    }
  }
  const matches = {
    matches: [...bestById.values()].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 50),
  };

  // Step 3: Rerank with bge-reranker-base → top 40
  // Keep rawText (ASCII-encoded) for ai.run() calls to avoid workerd Rust panic.
  // Only decode to real Unicode when building the final RAG context for the LLM.
  const candidates = matches.matches
    .map((m: any) => ({
      rawText: (m.metadata?.text as string) || "",          // ASCII-safe for ai.run()
      text: asciiDecode((m.metadata?.text as string) || ""), // Unicode for final context
      file: (m.metadata?.file as string) || "",
      links: (m.metadata?.links as string) || "",
      vecScore: m.score ?? 0,
    }))
    .filter((c) => c.text);

  let reranked = candidates.slice(0, 40); // fallback if reranker fails
  let rerankCount = reranked.length;
  let topScore: number | undefined = candidates[0]?.vecScore;
  try {
    if (candidates.length > 0) {
      const rerankResult: any = await ai.run(
        "@cf/baai/bge-reranker-base" as any,
        {
          query: asciiSafe(englishQuery, 2000),
          contexts: candidates.map((c) => ({ text: c.rawText })),
        }
      );
      const scores: any[] = rerankResult?.response ?? [];
      if (Array.isArray(scores) && scores.length > 0) {
        // BGE reranker returns [{ score }] — array index = input document index.
        // Attach the original index before sorting so we can map back to candidates.
        const scored = scores.map((s, idx) => ({ score: s.score ?? 0, idx }));
        scored.sort((a, b) => b.score - a.score);
        topScore = scored[0]?.score ?? topScore;
        reranked = scored
          .slice(0, 40)
          .map((item) => candidates[item.idx])
          .filter((c): c is NonNullable<typeof c> => c != null);
        rerankCount = reranked.length;
      }
    }
  } catch (e) {
    projectLog.error("Rerank error:", 200, asciiSafe(String(e)));
  }

  // Step 4: Keyword search — top 2 files by hit count (name filtered via STOPWORDS)
  const kwResults = keywordSearch(keywords).slice(0, 2);
  const kwFileSet = new Set(kwResults.map((r) => r.file));

  // Step 5: Merge — keyword files first, then reranked vector chunks
  const texts: string[] = [];
  const sources = new Set<string>();
  const linkSet = new Set<string>();

  for (const r of kwResults) {
    texts.push(r.text);
    sources.add(r.file);
  }

  for (const c of reranked) {
    if (c.file) sources.add(c.file);
    // Collect links from matched vector chunks
    if (c.links) {
      for (const link of c.links.split(" || ")) {
        if (link.trim()) linkSet.add(link.trim());
      }
    }
    if (kwFileSet.has(c.file)) continue;
    texts.push(c.text);
  }

  // Also collect links from keyword-matched files via their chunks in the vector results
  // (keyword files are full MDs without metadata.links, so scan all candidates for those files)
  for (const cand of candidates) {
    if (kwFileSet.has(cand.file) && cand.links) {
      for (const link of cand.links.split(" || ")) {
        if (link.trim()) linkSet.add(link.trim());
      }
    }
  }

  // Step 6: Fallback — inject KB when vector thin AND keyword empty
  const usedFallback = rerankCount < 5 && kwResults.length === 0;
  if (usedFallback) {
    texts.push(fallbackKB);
    sources.add("_fallback_knowledge_base");
  }

  return {
    texts,
    sources: [...sources],
    links: [...linkSet],
    debug: { englishQuery, keywords, kwFiles: [...kwFileSet], fallback: usedFallback, rerankCount, topScore },
  };
}

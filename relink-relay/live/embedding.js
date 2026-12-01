// Embeddings and their similarity, shared by a person's own material (context/) and the people search across the network
// (network/): one model, one way of cleaning the text it is given, one cosine. Neither side owns it.
export const EMBED_MODEL = "@cf/qwen/qwen3-embedding-0.6b";
async function embedAs(env, kind, texts) {
  // (half of a character pair, a lone surrogate, is taken out too: 11-25, 19 bots on staging could never be indexed
  // whole. A piece cut through an emoji or a maths letter carried one, it is not valid text, and the model's call
  // failed for that piece every time; in u mode the second pattern matches only the lone halves left by the first)
  const clean = (t) => [...t].slice(0, 6e3).join("").replace(/[\u{10000}-\u{10FFFF}]/gu, "").replace(/[\uD800-\uDFFF]/gu, "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ");
  async function run(batch) {
    try {
      const r = await env.AI.run(EMBED_MODEL, { [kind]: batch });
      const d = r?.data ?? [];
      if (d.length === batch.length) return d;
      throw new Error("short");
    } catch {
      if (batch.length === 1) return [[]];
      const mid = batch.length >> 1;
      return [...await run(batch.slice(0, mid)), ...await run(batch.slice(mid))];
    }
  }
  const out = [];
  for (let i = 0; i < texts.length; i += 32) out.push(...await run(texts.slice(i, i + 32).map(clean)));
  return out;
}
export const embedDocs = (env, t) => embedAs(env, "documents", t);
export const embedQueries = (env, t) => embedAs(env, "queries", t);

export function cosine(a, b) {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    d += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return d / (Math.sqrt(na * nb) || 1);
}

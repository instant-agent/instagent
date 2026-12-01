// Embeddings and their similarity, shared by a person's own material (context/) and the people search across the network
// (network/): one model, one way of cleaning the text it is given, one cosine. Neither side owns it.
import { logEvent } from "./observability.js";
export const EMBED_MODEL = "@cf/qwen/qwen3-embedding-0.6b";
async function embedAs(env, kind, texts) {
  // (half of a character pair, a lone surrogate, is taken out too: 11-25, 19 bots on staging could never be indexed
  // whole. A piece cut through an emoji or a maths letter carried one, it is not valid text, and the model's call
  // failed for that piece every time; in u mode the second pattern matches only the lone halves left by the first)
  const clean = (t) => [...t].slice(0, 6e3).join("").replace(/[\u{10000}-\u{10FFFF}]/gu, "").replace(/[\uD800-\uDFFF]/gu, "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ");
  async function run(batch) {
    try {
      let r;
      if (env.INTERCONTEXT_NETWORK === "off" && env.LOCAL_EMBEDDINGS_URL) {
        const url = new URL(env.LOCAL_EMBEDDINGS_URL);
        if (url.protocol !== "http:" || url.hostname !== "127.0.0.1") throw new Error("Local embeddings require loopback");
        const response = await fetch(url, {
          method: "POST", redirect: "manual", signal: AbortSignal.timeout(60000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ input: batch, model: "Qwen3-Embedding-0.6B", encoding_format: "float" })
        });
        if (!response.ok) throw new Error(`Local embeddings returned ${response.status}`);
        const result = await response.json();
        r = { data: result.data.map(row => row.embedding) };
      } else {
        r = await env.AI.run(EMBED_MODEL, { [kind]: batch });
      }
      const d = r?.data ?? [];
      if (d.length === batch.length) return d;
      throw new Error("short");
    } catch (err) {
      if (env.LOCAL_EMBEDDINGS_URL && batch.length === 1) {
        logEvent("embedding.failed", { provider: "local", reason: err instanceof TypeError ? "transport" : "response" }, "warn");
      }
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

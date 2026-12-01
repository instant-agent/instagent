// POST {texts: [...]} -> {vectors: [[...1024]...]} with Workers AI bge-m3 (local dev only; see wrangler.toml)
export default {
  async fetch(req, env) {
    if (req.method !== "POST") return new Response("POST {texts}", { status: 405 });
    const { texts } = await req.json();
    const r = await env.AI.run("@cf/baai/bge-m3", { text: texts.slice(0, 100) });
    return Response.json({ vectors: r.data, shape: r.shape });
  },
};

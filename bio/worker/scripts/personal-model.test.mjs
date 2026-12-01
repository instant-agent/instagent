import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { Miniflare } from "miniflare";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/model-gateway.ts", import.meta.url))],
  bundle: true, write: false, format: "esm", external: ["cloudflare:*", "node:async_hooks"],
});
const fixtures = [
  ["original", {}, "https://openrouter.ai", "anthropic/claude-sonnet-4.6", "openrouter"],
  ["personal", { MODEL_PROVIDER: "deepseek", DEEPSEEK_API_KEY: "fictional" }, "https://api.deepseek.com", "deepseek-flash", "deepseek"],
  ["image", { MODEL_PROVIDER: "deepseek", DEEPSEEK_API_KEY: "fictional", OPENROUTER_VISION_MODEL: "fixture/vision" }, "https://openrouter.ai", "fixture/vision", "openrouter"],
];
for (const [name, bindings, origin, model, via] of fixtures) {
  test(`Bio RPC records the provider and usage source for ${name} material`, async t => {
    const content = name === "image" ? [{ type: "image_url", image_url: { url: "data:image/png;base64,AA==" } }] : "Fictional text";
    let called = false;
    const runtime = new Miniflare({ workers: [
      { name: "caller", modules: true, compatibilityDate: "2026-06-18",
        serviceBindings: { MODEL: { name: "bio", entrypoint: "LLM" } },
        script: `export default { async fetch(r,e) { return Response.json(await e.MODEL.chat(await r.json())); } }` },
      { name: "bio", modules: true, compatibilityDate: "2026-06-18", compatibilityFlags: ["nodejs_compat"],
        script: bundle.outputFiles[0].text, d1Databases: ["DB"], bindings: { OPENROUTER_API_KEY: "fixture", ...bindings },
        outboundService: async request => {
          assert.equal(new URL(request.url).origin, origin);
          assert.equal((await request.json()).model, model);
          called = true;
          return Response.json({ model, choices: [{ message: { content: "fixture answer" } }], usage: { prompt_tokens: 7, completion_tokens: 3 } });
        } },
    ] });
    t.after(() => runtime.dispose());
    const r = await runtime.dispatchFetch("http://caller/", { method: "POST", body: JSON.stringify({
      use: "paper-write", model: "anthropic/claude-sonnet-4.6", messages: [{ role: "user", content }],
    }) });
    assert.equal((await r.json()).text, "fixture answer");
    assert.equal(called, true);
    const db = await runtime.getD1Database("DB", "bio");
    let row;
    for (let i = 0; i < 25 && !row; i++) {
      row = await db.prepare("SELECT via, model, src, tin, tout FROM usage_log").first().catch(() => null);
      if (!row) await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.deepEqual(row, { via, model, src: "paper-write", tin: 7, tout: 3 });
  });
}

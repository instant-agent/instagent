import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { Miniflare } from "miniflare";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/model-gateway.ts", import.meta.url))],
  bundle: true, write: false, format: "esm", external: ["cloudflare:*", "node:async_hooks"],
});
const compatible = {
  MODEL_PROVIDER: "openai-compatible", MODEL_API_KEY: "fixture-custom", MODEL_NAME: "example-chat",
  MODEL_BASE_URL: "https://models.example.org/compatible/v1/",
};

test("compatible endpoint handles tools, streaming and rejected keys without switching providers", async t => {
  const paths = [];
  const runtime = new Miniflare({ workers: [
    { name: "caller", modules: true, compatibilityDate: "2026-06-18",
      serviceBindings: { MODEL: { name: "bio", entrypoint: "LLM" } },
      script: `export default { async fetch(r,e) {
        const req = await r.json();
        if (req.stream) return new Response(await e.MODEL.chatStream(req));
        return Response.json(await e.MODEL.chatTools(req));
      } }` },
    { name: "bio", modules: true, compatibilityDate: "2026-06-18", compatibilityFlags: ["nodejs_compat"],
      script: bundle.outputFiles[0].text, bindings: { ...compatible, PROXY_SECRET: "fixture-proxy" }, d1Databases: ["DB"],
      outboundService: async request => {
        paths.push(request.url);
        const body = await request.json();
        if (body.messages[0].content === "reject") return new Response("denied", { status: 403 });
        if (body.stream) {
          assert.equal(body.stream_options.include_usage, true);
          return new Response('data: {"choices":[{"delta":{"content":"hello"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
        }
        assert.equal(body.tools[0].function.name, "lookup");
        return Response.json({ choices: [{ message: { tool_calls: [{ id: "fixture-call" }] } }] });
      } },
  ] });
  t.after(() => runtime.dispose());
  const call = (content, opts = {}) => runtime.dispatchFetch("http://caller/", {
    method: "POST", body: JSON.stringify({ messages: [{ role: "user", content }], ...opts }),
  });
  const tools = [{ type: "function", function: { name: "lookup", parameters: { type: "object" } } }];
  assert.equal((await (await call("use tool", { tools })).json()).message.tool_calls[0].id, "fixture-call");
  assert.equal(await (await call("stream", { stream: true })).text(), "hello");
  assert.equal((await (await call("reject")).json()).status, 403);
  assert.deepEqual(paths, Array(3).fill(compatible.MODEL_BASE_URL + "chat/completions"));
});
const fixtures = [
  ["compatible", compatible, "https://models.example.org", "example-chat", "openai-compatible"],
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
          const body = await request.json();
          assert.equal(body.model, model);
          if (name === "compatible") {
            assert.equal(new URL(request.url).pathname, "/compatible/v1/chat/completions");
            assert.equal(request.headers.get("Authorization"), "Bearer fixture-custom");
            assert.equal(body.reasoning, undefined);
            assert.equal(body.thinking, undefined);
          }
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

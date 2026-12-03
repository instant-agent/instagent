import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { startPublicFetch } from "../../../scripts/standalone/public-fetch.mjs";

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

test("Bio forwards provider credentials only to an explicitly configured model proxy", async t => {
  for (const [name, origin, useProxy] of [
    ["absent", undefined, false],
    ["insecure", "http://configured.example", false],
    ["approved", "https://configured.example", true],
    ["redirect", "https://configured.example", true],
  ]) await t.test(name, async tt => {
    const contacts = [];
    const runtime = new Miniflare({ workers: [
      { name: "caller", modules: true, compatibilityDate: "2026-06-18",
        serviceBindings: { MODEL: { name: "bio", entrypoint: "LLM" } },
        script: 'export default { async fetch(r,e) { return Response.json(await e.MODEL.chatAs(await r.json())); } }' },
      { name: "bio", modules: true, compatibilityDate: "2026-06-18", compatibilityFlags: ["nodejs_compat"],
        script: bundle.outputFiles[0].text,
        bindings: { OPENROUTER_API_KEY: "fixture-provider", PROXY_SECRET: "fixture-proxy", ...origin ? { MODEL_PROXY_ORIGIN: origin } : {} },
        outboundService: async request => {
          const target = new URL(request.url).origin;
          contacts.push(target);
          if (target === "https://openrouter.ai") {
            assert.equal(request.headers.get("authorization"), "Bearer fixture-provider");
            assert.equal(request.headers.has("x-or-key"), false);
            return new Response("provider refused", { status: 403 });
          }
          assert.equal(target, "https://configured.example");
          assert.equal(request.headers.get("authorization"), "Bearer fixture-proxy");
          assert.equal(request.headers.get("x-or-key"), "fixture-provider");
          if (name === "redirect") return Response.redirect("https://elsewhere.example");
          return Response.json({ choices: [{ message: { content: "fixture answer" } }] });
        } },
    ] });
    tt.after(() => runtime.dispose());
    const response = await runtime.dispatchFetch("http://caller/", { method: "POST", body: JSON.stringify({
      messages: [{ role: "user", content: "Fictional text" }],
    }) });
    const raw = await response.text();
    assert.match(response.headers.get("content-type") || "", /json/, raw.slice(0, 400));
    const result = JSON.parse(raw);
    assert.equal(result.status, name === "redirect" ? 302 : useProxy ? 200 : 403);
    assert.deepEqual(contacts, useProxy ? ["https://openrouter.ai", origin] : ["https://openrouter.ai"]);
  });
});

test("the real Worker calls the authenticated local DNS boundary", async t => {
  const observed = [];
  const key = "fictional-loopback-egress-test-key";
  const service = await startPublicFetch(key, {
    resolve: async hostname => {
      observed.push(hostname);
      return [{ address: "192.168.1.4", family: 4 }];
    },
  });
  t.after(service.close);
  const script = await build({
    stdin: {
      contents: `import { fetchPublic } from "./relink-relay/live/public-fetch.js";
        export default { async fetch(_request, env) { return (await fetchPublic("https://fixture.example/", { env })).response; } };`,
      resolveDir: fileURLToPath(new URL("../../../", import.meta.url)),
    },
    bundle: true, write: false, format: "esm",
  });
  const runtime = new Miniflare({
    modules: true, compatibilityDate: "2026-06-18", script: script.outputFiles[0].text,
    bindings: { LOCAL_PUBLIC_FETCH_URL: service.origin, LOCAL_PUBLIC_FETCH_KEY: key },
  });
  t.after(() => runtime.dispose());
  assert.equal((await runtime.dispatchFetch("http://fixture/")).status, 502);
  assert.deepEqual(observed, ["fixture.example"]);
});

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { link } from "../composio.js";

const requireWorker = createRequire(new URL("../../model-gateway/worker/package.json", import.meta.url));
const { Miniflare } = requireWorker("miniflare");
const instant = ms => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

test("standalone OAuth requires this installation's provider configuration", async () => {
  const env = { INTERCONTEXT_NETWORK: "off", COMPOSIO_API_KEY: "fixture" };
  const callback = "http://connect.localhost/oauth/composio/callback";
  await assert.rejects(link(env, "fixture", "google", callback, () => assert.fail("unexpected request")), /COMPOSIO_GOOGLE_AUTH_CONFIG/);
  let calls = 0;
  const fetcher = async (url, options) => {
    calls++;
    if (url.endsWith("/link")) return Response.json({ redirect_url: "https://example.invalid/signin", connected_account_id: "fixture" });
    assert.deepEqual(JSON.parse(options.body).auth_configs, { googlecalendar: "ac_fixture" });
    return Response.json({ session_id: "test" });
  };
  const result = await link({ ...env, COMPOSIO_GOOGLE_AUTH_CONFIG: "ac_fixture" }, "fixture", "google", callback, fetcher);
  assert.equal(result.account, "fixture");
  assert.equal(calls, 2);
});

test("personal calendar imports a local ICS file, preserves manual settings and revokes a busy-only feed", async t => {
  const start = Date.now() + 86400000;
  const sample = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Fixture//EN", "BEGIN:VEVENT",
    "UID:fixture-cloud-observation", "DTSTART:" + instant(start), "DTEND:" + instant(start + 3600000),
    "SUMMARY:Fictional cloud observation", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
  const server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/calendar" });
    res.end(sample);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const ics = `http://127.0.0.1:${server.address().port}/field.ics`;
  const devKey = randomBytes(20).toString("hex");
  const runtime = new Miniflare({
    name: "connect-local-acceptance", modules: true, compatibilityDate: "2026-06-11",
    compatibilityFlags: ["nodejs_als"], modulesRoot: fileURLToPath(new URL("../../", import.meta.url)),
    scriptPath: fileURLToPath(new URL("../worker.js", import.meta.url)),
    modulesRules: [{ type: "ESModule", include: ["**/*.js"] }],
    durableObjects: { VAULT: { className: "Vault", useSQLite: true } },
    bindings: { DEV_KEY: devKey, VAULT_KEY: randomBytes(32).toString("base64"), INTERCONTEXT_NETWORK: "off",
      ORIGIN: "http://connect.localhost", PUBLIC_ORIGIN: "http://localhost:8884" },
  });
  t.after(() => runtime.dispose());
  // Same RPC entrypoint as Relay. The existing dev-only adapter belongs solely to this isolated runtime.
  const call = async (method, ...args) => {
    const response = await runtime.dispatchFetch("http://connect.localhost/dev/rpc", { method: "POST",
      headers: { "content-type": "application/json", "x-dev-key": devKey },
      body: JSON.stringify({ method, args: ["fixture-owner", ...args] }) });
    assert.equal(response.status, 200, method);
    return response.json();
  };
  const { url } = await call("link", "ics", "en");
  const back = "http://localhost:8884/context";
  const page = new URL(url);
  page.searchParams.set("back", back);
  assert.equal((await runtime.dispatchFetch(page)).status, 200);
  const saved = await runtime.dispatchFetch(page, { method: "POST", body: new URLSearchParams({ k: "ics", url: ics }) });
  const html = await saved.text();
  assert.equal(saved.status, 200);
  assert.match(html, /Found 1 events/);
  assert.ok(html.includes(back));
  const day = new Date(start).toISOString().slice(0, 10);
  assert.equal((await call("place", { from: day, to: day, city: "Paris", venue: "Fictional laboratory" })).places, 1);
  await call("settings", { tz: "Europe/Paris" });
  await call("refresh");
  const agenda = await call("agenda");
  assert.ok(agenda.connected.includes("ics"));
  assert.match(JSON.stringify(agenda), /Fictional cloud observation/);
  const self = await call("feed", "self");
  const busy = await call("feed", "fictional-colleague");
  assert.equal(self.level, "full");
  assert.equal(busy.level, "busy");
  const ownEvents = await (await runtime.dispatchFetch(self.url)).text();
  assert.match(ownEvents, /Fictional cloud observation/);
  const shared = await (await runtime.dispatchFetch(busy.url)).text();
  assert.match(shared, /SUMMARY:Busy/);
  assert.doesNotMatch(shared, /Fictional cloud observation/);
  await call("unshare", "fictional-colleague");
  assert.equal((await runtime.dispatchFetch(busy.url)).status, 410);
  assert.equal((await runtime.dispatchFetch(self.url)).status, 200);
  assert.equal((await call("disconnect", "ics")).ok, true);
  assert.ok(!(await call("agenda")).connected.includes("ics"));
});

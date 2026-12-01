import test from "node:test";
import assert from "node:assert/strict";
import aie from "../../relink-onepager/aie-site/worker.js";

// aie.and.bot/d/<deck>/<deck>-c<n>.jpg is the address Loop fetches an iMessage card picture from. Production answers
// first; a deck made by the test environment is a 404 there and is asked again from staging (11-30, B11: every staging
// card picture failed "ReadableStream is disturbed" on that second try, so iMessage got the words without the people).
const DECK = "e16c0000fa17ce";
const PATH = `/d/${DECK}/${DECK}-c0.jpg`;
const env = (seen) => ({
  RELAY: { fetch: async (r) => { seen.push(["prod", r]); return new Response("not found", { status: 404 }); } },
  STAGING: { fetch: async (r) => { seen.push(["staging", r]); return new Response("jpeg", { headers: { "content-type": "image/jpeg" } }); } },
  ASSETS: { fetch: async () => new Response("asset") },
});

test("a staging card picture is served through aie.and.bot after production's 404", async () => {
  const seen = [];
  const r = await aie.fetch(new Request(`https://aie.and.bot${PATH}`), env(seen));
  assert.equal(r.status, 200);
  assert.equal(await r.text(), "jpeg");
  assert.deepEqual(seen.map(([w, q]) => [w, new URL(q.url).pathname, q.method]), [["prod", PATH, "GET"], ["staging", PATH, "GET"]]);
  assert.equal(new URL(seen[1][1].url).hostname, "relink-relay-staging.luckily-app.workers.dev");
});

test("a GET that arrives with a body stream (as from the edge) still reaches staging, without the body", async () => {
  const seen = [];
  // what the runtime hands the worker for a proxied GET: a request whose body is a stream that can be read only once
  const body = new ReadableStream({ start(c) { c.enqueue(new Uint8Array([1])); c.close(); } });
  const req = { url: `https://aie.and.bot${PATH}`, method: "GET", headers: new Headers({ accept: "image/*" }), body, bodyUsed: false, redirect: "manual", signal: null, cf: undefined };
  const r = await aie.fetch(req, env(seen));
  assert.equal(r.status, 200);
  assert.equal(seen.length, 2);
  for (const [, q] of seen) { assert.equal(q.method, "GET"); assert.equal(q.body, null); assert.equal(q.headers.get("accept"), "image/*"); }
});

test("the card page's answer (POST) is still read once and sent to both", async () => {
  const seen = [];
  const r = await aie.fetch(new Request(`https://aie.and.bot/d/${DECK}/answer`, { method: "POST", body: "{\"a\":1}" }), env(seen));
  assert.equal(r.status, 200);
  assert.deepEqual(await Promise.all(seen.map(([, q]) => q.text())), ["{\"a\":1}", "{\"a\":1}"]);
});

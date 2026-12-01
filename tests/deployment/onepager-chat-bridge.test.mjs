import test from "node:test";
import assert from "node:assert/strict";
import worker from "../../relink-onepager/worker.js";

const env = (seen) => ({ BRIDGE_KEY: "k1", RELAY: { fetch: async (r) => { seen.push(r); return new Response("ok"); } }, ASSETS: { fetch: async () => new Response("asset") } });

test("onepager /api/chat reaches the relay's demo chat as a bridge", async () => {
  const seen = [];
  await worker.fetch(new Request("https://onepager.and.bot/api/chat", { method: "POST", body: "{}", headers: { "x-bridge-key": "spoof" } }), env(seen));
  assert.equal(new URL(seen[0].url).pathname, "/demo/chat");
  assert.equal(seen[0].headers.get("x-bridge-key"), "k1");
});

test("other /api paths never carry the bridge key", async () => {
  const seen = [];
  await worker.fetch(new Request("https://onepager.and.bot/api/optin?channel=imessage", { headers: { "x-bridge-key": "spoof" } }), env(seen));
  assert.equal(seen[0].headers.get("x-bridge-key"), null);
});

import { readFileSync } from "node:fs";
const relay = readFileSync(new URL("../../relink-relay/live/index.js", import.meta.url), "utf8");

test("relay /demo/chat is bridge-only, has its own contacts and a per-address limit", () => {
  // The demo argument is checked by dispatch behavior in relay-instant-routing.test.mjs.
  assert.match(relay, /if \(demo && !bridge\) return out\(\{ error: "forbidden" \}, 403\)/);
  assert.match(relay, /demo \? "web-x" : "web-b"/);
  assert.match(relay, /chatrl:demo:\$\{ip\}/);
});

test("a demo thread sees archives, speakers, organisers and bots open to anyone, never members-only bots", () => {
  const i = relay.indexOf('this.ctx.storage.get("demo") === true');
  assert.ok(i > 0);
  const block = relay.slice(i, i + 1400);
  assert.match(block, /x\.kind === "archive"/);
  assert.match(block, /shared\?\.includes\(NODE_DEFAULT\)/);
  assert.match(block, /"speaker"/);
  assert.match(block, /"organizer"/);
  assert.match(block, /grantFor\(ns2, x\.handle, anyone\)\.level !== "none"/);
  assert.match(block, /events: \[\]/);
  assert.doesNotMatch(block.slice(0, block.indexOf("return this.reach")), /findReach =/);
});

test("demo contacts use a letter no IM channel uses", () => {
  const match = readFileSync(new URL("../../relink-relay/live/match.js", import.meta.url), "utf8");
  const im = match.match(/web-\[([a-z]+)\]\[0-9a-f\]\{10,14\}/)[1];
  assert.ok(!im.includes("x"));
  assert.ok(!/web-x/.test(readFileSync(new URL("../../relink-relay/live/pulse.js", import.meta.url), "utf8")));
});

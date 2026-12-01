// Run against the local Workers started by start.mjs with an operator key from that same local state.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const state = new URL("../../.artifacts/standalone/", import.meta.url);
const base = new URL(`http://localhost:${Number(process.env.PORT || 8884)}`);
const headers = { "x-relay-key": (await readFile(new URL("ops", state), "utf8")).trim(), "content-type": "application/json" };
async function admin(path, init = {}) {
  const response = await fetch(new URL("/api/admin/" + path, base), { ...init, headers, redirect: "error" });
  assert.equal(response.status, 200, path);
  return response;
}
const created = await admin("deck", { method: "POST", body: JSON.stringify({
  question: "How does the fictional cloud garden work?",
  cards: [{ point: "Cloud garden", html: "<h2>Fictional cloud garden</h2><p>Cool air lets water droplets form.</p>" }],
}) });
const { id, url } = await created.json();
assert.match(id, /^[a-f0-9]{12}$/);
assert.equal(url, new URL("/d/" + id, base).href);
const deck = await fetch(url + "?render=1&card=0");
assert.equal(deck.status, 200);
assert.match(await deck.text(), /Fictional cloud garden/);
const render = await admin("render/" + id, { method: "POST" });
// Some local service-binding/proxy versions end the heartbeat stream before returning its result.
// The stored receipt and actual JPEG remain the independent completion checks.
await render.text();
const deadline = Date.now() + 120000;
let receipt;
do {
  receipt = await (await admin("render/" + id)).json();
  if (!receipt.pending) break;
  await delay(1000);
} while (Date.now() < deadline);
assert.equal(receipt.ok, true, receipt.error || "render receipt unavailable; check the local browser download");
const image = await fetch(url + "/c0.jpg");
assert.equal(image.status, 200);
assert.match(image.headers.get("content-type"), /image\/jpeg/);
const bytes = Buffer.from(await image.arrayBuffer());
assert.ok(bytes.length > 1000);
assert.equal(bytes.readUInt16BE(0), 0xffd8);
assert.equal(bytes.readUInt16BE(bytes.length - 2), 0xffd9);
await writeFile(new URL("card-acceptance.jpg", state), bytes);
console.log(`Rendered ${url}/c0.jpg (${bytes.length} bytes).`);

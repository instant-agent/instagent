import test from "node:test";
import assert from "node:assert/strict";
import { IdentityStore } from "../../relink-relay/live/identity-store.mjs";

// A name a live bot goes by after a rename (relink-relay handles.js, 11-05): held for that bot, the way a retired handle
// is kept, so no claim, import or new bot takes it. The bot's principal and every bound account stay on its id.
class MemoryStorage {
  constructor() { this.data = new Map(); this.queue = Promise.resolve(); }
  async get(key) { return structuredClone(this.data.get(key)); }
  async put(key, value) { if (typeof key === "object") for (const [k, v] of Object.entries(key)) this.data.set(k, structuredClone(v)); else this.data.set(key, structuredClone(value)); }
  async delete(key) { if (Array.isArray(key)) return key.reduce((n, k) => n + Number(this.data.delete(k)), 0); return this.data.delete(key); }
  async list({ prefix = "", limit = Infinity } = {}) { return new Map([...this.data].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).slice(0, limit).map(([k, v]) => [k, structuredClone(v)])); }
  transaction(run) { const op = this.queue.then(async () => { const prev = structuredClone(this.data); try { return await run(this); } catch (e) { this.data = prev; throw e; } }); this.queue = op.catch(() => {}); return op; }
}
const im = (name, provider = "feishu") => ({ id: `${provider}:app:${name}`, provider, contact: `web-f${name}`, label: `${provider} ${name}` });

test("holdHandle keeps the new name for the bot; its owner stays bound to the id; nobody else takes the name", async () => {
  const store = new IdentityStore(new MemoryStorage(), { now: () => Date.UTC(2026, 10, 5) });
  await store.call("importOwner", { identity: im("a"), handle: "tester" });
  await store.call("importOwner", { identity: im("c"), handle: "example-person" });
  assert.deepEqual(await store.call("holdHandle", { handle: "mingke", for: "tester" }), { ok: true, handle: "mingke", heldFor: "tester" });
  // nothing moved: the owner is still the bot's id
  assert.equal((await store.call("ownerByContact", { contact: "web-fa" })).handle, "tester");
  assert.deepEqual(await store.call("handleStatus", { handle: "mingke" }), { ok: true, retired: true, heldFor: "tester" });
  // a bot never renamed reads as before (no heldFor field)
  assert.deepEqual(await store.call("handleStatus", { handle: "tester" }), { ok: true, retired: false });
  assert.equal((await store.call("importOwner", { identity: im("d"), handle: "mingke" })).error, "bot_retired");
  // again: a no-op; for another bot, or a handle someone holds: refused
  assert.equal((await store.call("holdHandle", { handle: "mingke", for: "tester" })).already, true);
  assert.equal((await store.call("holdHandle", { handle: "mingke", for: "example-person" })).error, "handle_taken");
  assert.equal((await store.call("holdHandle", { handle: "example-person", for: "tester" })).error, "handle_taken");
  assert.equal((await store.call("holdHandle", { handle: "tester", for: "tester" })).error, "invalid_handle");
  assert.equal((await store.call("holdHandle", { handle: "Bad Name", for: "tester" })).error, "invalid_handle");
});

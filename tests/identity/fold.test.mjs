import test from "node:test";
import assert from "node:assert/strict";
import { IdentityStore } from "../../relink-relay/live/identity-store.mjs";

// An operator folding one bot into another (relink-relay network/fold.js, 11-30): the contact's identity moves from the
// prepared bot to the bot they built, in one transaction; the records as they were come back for keeping. Made-up
// handles and contacts.
class MemoryStorage {
  constructor() { this.data = new Map(); this.queue = Promise.resolve(); }
  async get(key) { return structuredClone(this.data.get(key)); }
  async put(key, value) { if (typeof key === "object") for (const [k, v] of Object.entries(key)) this.data.set(k, structuredClone(v)); else this.data.set(key, structuredClone(value)); }
  async delete(key) { if (Array.isArray(key)) return key.reduce((n, k) => n + Number(this.data.delete(k)), 0); return this.data.delete(key); }
  async list({ prefix = "", limit = Infinity } = {}) { return new Map([...this.data].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).slice(0, limit).map(([k, v]) => [k, structuredClone(v)])); }
  transaction(run) { const op = this.queue.then(async () => { const prev = structuredClone(this.data); try { return await run(this); } catch (e) { this.data = prev; throw e; } }); this.queue = op.catch(() => {}); return op; }
}
const im = (name, provider = "imessage") => ({ id: `${provider}:loop:${name}`, provider, contact: `web-f${name}`, label: `${provider} ${name}` });

test("foldContact moves one contact from the prepared bot to theirs; dry changes nothing; from stays unretired", async () => {
  const storage = new MemoryStorage(), store = new IdentityStore(storage, { now: () => Date.UTC(2026, 10, 30) });
  await store.call("importOwner", { identity: im("a"), handle: "presetbot" });
  await store.call("importOwner", { identity: im("b"), handle: "presetbot" });
  await store.call("importOwner", { identity: im("c"), handle: "ownbot" });
  const snapshot = structuredClone([...storage.data]);
  const dry = await store.call("foldContact", { contact: "web-fa", from: "presetbot", to: "ownbot" });
  assert.equal(dry.ok, true); assert.equal(dry.dry, true); assert.deepEqual(dry.after, { handle: "ownbot" });
  assert.equal(dry.before.identity.handle, "presetbot"); assert.equal(dry.before.from.bindings.length, 2); assert.equal(dry.before.to.handle, "ownbot");
  assert.deepEqual([...storage.data], snapshot, "dry writes nothing");

  const r = await store.call("foldContact", { contact: "WEB-FA", from: "presetbot", to: "ownbot", dry: false });
  assert.equal(r.ok, true); assert.equal(r.after.handle, "ownbot"); assert.deepEqual(r.before, dry.before);
  assert.equal((await store.call("ownerByContact", { contact: "web-fa" })).handle, "ownbot");
  assert.deepEqual((await store.call("bindingsOf", { handle: "ownbot" })).bindings.map((x) => x.contact).sort(), ["web-fa", "web-fc"]);
  // the other account on the prepared bot stays; the prepared handle is not retired
  assert.deepEqual((await store.call("bindingsOf", { handle: "presetbot" })).bindings.map((x) => x.contact), ["web-fb"]);
  assert.deepEqual(await store.call("handleStatus", { handle: "presetbot" }), { ok: true, retired: false });
  assert.equal([...storage.data.values()].filter((v) => v?.action === "fold").length, 1, "audited once");
  // again: already there
  assert.equal((await store.call("foldContact", { contact: "web-fa", from: "presetbot", to: "ownbot", dry: false })).already, true);
});

test("foldContact refuses a contact of another bot, a retired target and bad input; an unknown contact is only reported", async () => {
  const store = new IdentityStore(new MemoryStorage(), { now: () => Date.UTC(2026, 10, 30) });
  await store.call("importOwner", { identity: im("a"), handle: "thirdbot" });
  await store.call("retireHandle", { handle: "gonebot" });
  const other = await store.call("foldContact", { contact: "web-fa", from: "presetbot", to: "ownbot", dry: false });
  assert.equal(other.error, "binding_conflict"); assert.equal(other.before.identity.handle, "thirdbot");
  assert.equal((await store.call("ownerByContact", { contact: "web-fa" })).handle, "thirdbot");
  assert.equal((await store.call("foldContact", { contact: "web-fa", from: "thirdbot", to: "gonebot", dry: false })).error, "bot_retired");
  const unknown = await store.call("foldContact", { contact: "web-fnobody", from: "presetbot", to: "ownbot", dry: false });
  assert.equal(unknown.ok, true); assert.equal(unknown.known, false); assert.equal(unknown.before.identity, null);
  for (const bad of [{ contact: "web-fa", from: "ownbot", to: "ownbot" }, { contact: "web-fa", from: "Bad Name", to: "ownbot" }, { contact: "", from: "a-bot", to: "ownbot" }]) {
    assert.equal((await store.call("foldContact", bad)).ok, false);
  }
});

test("holdHandle with fold holds a bot's own handle for the bot it folded into, keeping its bindings; without fold: refused as before", async () => {
  const store = new IdentityStore(new MemoryStorage(), { now: () => Date.UTC(2026, 10, 30) });
  await store.call("importOwner", { identity: im("a"), handle: "presetbot" });
  await store.call("importOwner", { identity: im("c"), handle: "ownbot" });
  assert.equal((await store.call("holdHandle", { handle: "presetbot", for: "ownbot" })).error, "handle_taken");
  const r = await store.call("holdHandle", { handle: "presetbot", for: "ownbot", fold: true });
  assert.equal(r.ok, true); assert.equal(r.before.handle, "presetbot"); assert.equal(r.before.retired, undefined);
  assert.deepEqual(await store.call("handleStatus", { handle: "presetbot" }), { ok: true, retired: true, heldFor: "ownbot" });
  // nothing revoked: the account still bound keeps its identity; nobody new can claim or import the name
  assert.deepEqual((await store.call("bindingsOf", { handle: "presetbot" })).bindings.map((b) => b.contact), ["web-fa"]);
  assert.equal((await store.call("importOwner", { identity: im("n"), handle: "presetbot" })).error, "bot_retired");
  assert.equal((await store.call("holdHandle", { handle: "presetbot", for: "ownbot", fold: true })).already, true);
  // held for one bot: not for another, and a deleted handle is not taken over by a fold
  assert.equal((await store.call("holdHandle", { handle: "presetbot", for: "thirdbot", fold: true })).error, "handle_taken");
  await store.call("retireHandle", { handle: "gonebot" });
  assert.equal((await store.call("holdHandle", { handle: "gonebot", for: "ownbot", fold: true })).error, "handle_taken");
});

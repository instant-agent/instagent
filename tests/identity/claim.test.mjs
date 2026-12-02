import test from "node:test";
import assert from "node:assert/strict";
import { IdentityStore } from "../../relink-relay/live/identity-store.mjs";

// Claim from a new entry, code delivered to the bot's existing entries, typed back on the new entry (11-01).
class MemoryStorage {
  constructor() { this.data = new Map(); this.queue = Promise.resolve(); }
  async get(key) { return structuredClone(this.data.get(key)); }
  async put(key, value) {
    if (typeof key === "object") for (const [k, v] of Object.entries(key)) this.data.set(k, structuredClone(v));
    else this.data.set(key, structuredClone(value));
  }
  async delete(key) { if (Array.isArray(key)) return key.reduce((n, k) => n + Number(this.data.delete(k)), 0); return this.data.delete(key); }
  async list({ prefix = "", limit = Infinity } = {}) {
    return new Map([...this.data].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).slice(0, limit).map(([k, v]) => [k, structuredClone(v)]));
  }
  transaction(run) {
    const op = this.queue.then(async () => { const prev = structuredClone(this.data); try { return await run(this); } catch (e) { this.data = prev; throw e; } });
    this.queue = op.catch(() => {});
    return op;
  }
}
const im = (name, provider = "feishu") => ({ id: `${provider}:app:${name}`, provider, contact: `web-f${name}`, label: `${provider} ${name}` });
function fixture() {
  let at = Date.UTC(2026, 10, 1);
  return { store: new IdentityStore(new MemoryStorage(), { now: () => at }), tick: (d) => { at += d; } };
}
async function setup() {
  const f = fixture();
  const old = im("old", "imessage");
  assert.equal((await f.store.call("importOwner", { identity: old, handle: "example-person" })).ok, true);
  const fresh = im("new");
  assert.equal((await f.store.call("resolve", { identity: fresh })).ok, true);
  return { ...f, old, fresh };
}

test("claim returns a six-digit code and the bot's existing entries", async () => {
  const { store, fresh } = await setup();
  const r = await store.call("claim", { identity: fresh, handle: "example-person" });
  assert.equal(r.ok, true);
  assert.match(r.code, /^\d{6}$/);
  assert.deepEqual(r.targets.map((t) => t.contact), ["web-fold"]);
});

test("the right code binds the new entry to the bot; it works once", async () => {
  const { store, fresh } = await setup();
  const { code } = await store.call("claim", { identity: fresh, handle: "example-person" });
  const r = await store.call("redeem", { identity: fresh, code: code.slice(0, 3) + " " + code.slice(3) });
  assert.equal(r.ok, true);
  assert.equal(r.handle, "example-person");
  assert.equal((await store.call("ownerByContact", { contact: fresh.contact })).handle, "example-person");
  assert.equal((await store.call("redeem", { identity: fresh, code })).error, "already_bound");
});

test("wrong codes count down and the claim is gone after five", async () => {
  const { store, fresh } = await setup();
  const { code } = await store.call("claim", { identity: fresh, handle: "example-person" });
  const wrong = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) assert.equal((await store.call("redeem", { identity: fresh, code: wrong })).error, "code_invalid");
  assert.equal((await store.call("redeem", { identity: fresh, code })).error, "rate_limited");
  assert.equal((await store.call("redeem", { identity: fresh, code })).error, "code_invalid");
});

test("a code expires after ten minutes", async () => {
  const { store, fresh, tick } = await setup();
  const { code } = await store.call("claim", { identity: fresh, handle: "example-person" });
  tick(10 * 60_000 + 1);
  assert.equal((await store.call("redeem", { identity: fresh, code })).error, "code_expired");
});

test("a code is tied to the entry that claimed", async () => {
  const { store, fresh } = await setup();
  const other = im("other");
  await store.call("resolve", { identity: other });
  const { code } = await store.call("claim", { identity: fresh, handle: "example-person" });
  assert.equal((await store.call("redeem", { identity: other, code })).error, "code_invalid");
});

test("an entry already bound cannot claim; retired bots cannot be claimed", async () => {
  const { store, old, fresh } = await setup();
  assert.equal((await store.call("claim", { identity: old, handle: "someone" })).error, "already_bound");
  await store.call("retireHandle", { handle: "gone" });
  assert.equal((await store.call("claim", { identity: fresh, handle: "gone" })).error, "bot_retired");
});

test("a new claim replaces the old code", async () => {
  const { store, fresh } = await setup();
  const a = await store.call("claim", { identity: fresh, handle: "example-person" });
  const b = await store.call("claim", { identity: fresh, handle: "example-person" });
  if (a.code !== b.code) assert.equal((await store.call("redeem", { identity: fresh, code: a.code })).error, "code_invalid");
  assert.equal((await store.call("redeem", { identity: fresh, code: b.code })).ok, true);
});

test("claims per bot are limited", async () => {
  const { store } = await setup();
  let last;
  for (let i = 0; i < 11; i++) { const e = im("n" + i); await store.call("resolve", { identity: e }); last = await store.call("claim", { identity: e, handle: "example-person" }); }
  assert.equal(last.error, "rate_limited");
});

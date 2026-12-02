import test from "node:test";
import assert from "node:assert/strict";
import { IdentityStore } from "../../relink-relay/live/identity-store.mjs";

// From the web to an IM (11-02): a web chat shows a code (offer, asked by the relay inside the bot's own web thread),
// the IM entry that sends it is bound to the same bot (accept).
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
async function setup() {
  let at = Date.UTC(2026, 10, 2);
  const store = new IdentityStore(new MemoryStorage(), { now: () => at });
  const entry = im("aaaa");
  assert.equal((await store.call("resolve", { identity: entry })).ok, true);
  return { store, entry, tick: (d) => { at += d; } };
}

test("an offer is an L-code; sent from an IM entry it binds that entry to the bot, once", async () => {
  const { store, entry } = await setup();
  const o = await store.call("offer", { handle: "fangzhiyuan" });
  assert.equal(o.ok, true);
  assert.match(o.code, /^L[A-HJ-NP-Z2-9]{7}$/);
  const r = await store.call("accept", { identity: entry, code: o.code.toLowerCase() });
  assert.equal(r.ok, true);
  assert.equal(r.handle, "fangzhiyuan");
  assert.equal((await store.call("ownerByContact", { contact: entry.contact })).handle, "fangzhiyuan");
  assert.deepEqual((await store.call("handleProviders", { handle: "fangzhiyuan" })).providers, ["feishu"]);
  // the same entry again: already this bot; another entry: the code is spent
  assert.equal((await store.call("accept", { identity: entry, code: o.code })).error, "code_invalid");
  const other = im("bbbb", "wxkf");
  await store.call("resolve", { identity: other });
  assert.equal((await store.call("accept", { identity: other, code: o.code })).error, "code_invalid");
});

test("a new offer voids the last; an offer lasts three days", async () => {
  const { store, entry, tick } = await setup();
  const a = await store.call("offer", { handle: "fangzhiyuan" });
  const b = await store.call("offer", { handle: "fangzhiyuan" });
  assert.equal((await store.call("accept", { identity: entry, code: a.code })).error, "code_invalid");
  tick(3 * 864e5 + 1);
  assert.equal((await store.call("accept", { identity: entry, code: b.code })).error, "code_expired");
});

test("an entry of another bot cannot take the code; browsers and retired bots cannot use it", async () => {
  const { store, entry } = await setup();
  await store.call("importOwner", { identity: entry, handle: "example-person" });
  const o = await store.call("offer", { handle: "fangzhiyuan" });
  const r = await store.call("accept", { identity: entry, code: o.code });
  assert.equal(r.error, "already_bound");
  assert.equal(r.handle, "example-person");
  const s = await store.call("createSession", { rateKey: "ip" });
  assert.equal((await store.call("accept", { identity: s.principal, code: o.code })).error, "invalid_identity");
  await store.call("retireHandle", { handle: "gone-bot" });
  assert.equal((await store.call("offer", { handle: "gone-bot" })).error, "bot_retired");
});

test("an IM entry has ten tries an hour", async () => {
  const { store, entry } = await setup();
  for (let i = 0; i < 10; i++) assert.equal((await store.call("accept", { identity: entry, code: "LAAAAAAA" })).error, "code_invalid");
  assert.equal((await store.call("accept", { identity: entry, code: "LAAAAAAA" })).error, "rate_limited");
});

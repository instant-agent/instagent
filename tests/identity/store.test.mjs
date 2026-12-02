import test from "node:test";
import assert from "node:assert/strict";
import { IdentityStore } from "../../relink-relay/live/identity-store.mjs";

// Models storage transactions, including isolated object values, rollback, and
// serialization. Real workerd/SQLite integration is tested separately.
class MemoryStorage {
  constructor() { this.data = new Map(); this.queue = Promise.resolve(); }
  async get(key) { return structuredClone(this.data.get(key)); }
  async put(key, value) {
    if (typeof key === "object") for (const [k, v] of Object.entries(key)) this.data.set(k, structuredClone(v));
    else this.data.set(key, structuredClone(value));
  }
  async delete(key) { if (Array.isArray(key)) return key.reduce((count, k) => count + Number(this.data.delete(k)), 0); return this.data.delete(key); }
  async list({ prefix = "", limit = Infinity } = {}) {
    return new Map([...this.data].filter(([key]) => key.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).slice(0, limit).map(([k, v]) => [k, structuredClone(v)]));
  }
  transaction(run) {
    const operation = this.queue.then(async () => {
      const previous = structuredClone(this.data);
      try { return await run(this); } catch (error) { this.data = previous; throw error; }
    });
    this.queue = operation.catch(() => {});
    return operation;
  }
}

const im = (name, provider = "feishu") => ({ id: `${provider}:app:${name}`, provider, contact: `web-f${name}`, label: `${provider} ${name}` });
function fixture() {
  const storage = new MemoryStorage();
  let at = Date.UTC(2026, 9, 31);
  return { storage, store: new IdentityStore(storage, { now: () => at }), now: () => at, tick: (duration) => { at += duration; } };
}
async function owner(store, name, handle = `person-${name}`) {
  const identity = im(name);
  const result = await store.call("importOwner", { identity, handle });
  assert.equal(result.ok, true);
  return result.principal;
}
async function web(store, key = crypto.randomUUID()) {
  const session = await store.call("createSession", { rateKey: key });
  assert.equal(session.ok, true);
  return session;
}

test('a committed personal build binds a live browser once, and a revoked browser cannot attach another build', async () => {
  const { store, storage } = fixture();
  const a = await web(store), b = await web(store);
  const target = { draftId: 'aaaaaaaaaaaaaaaa', handle: 'fixture' };
  const bind = (s, t = target) => store.call('attachPersonalBuild', { contact: s.principal.contact, ...t });
  const results = await Promise.all([bind(a), bind(b)]);
  assert.equal(results.filter(r => r.ok).length, 1);
  const winner = results[0].ok ? a : b, other = winner === a ? b : a;
  assert.equal((await bind(winner)).ok, true);
  assert.equal((await bind(other, { ...target, draftId: 'bbbbbbbbbbbbbbbb' })).ok, false);
  assert.equal((await store.call('attachWebOwner', { token: other.token, handle: target.handle, proofId: target.draftId })).ok, false);
  const row = await storage.get('identity:' + other.principal.id);
  await storage.put('identity:' + row.id, { ...row, revoked: true });
  assert.equal((await bind(other, { draftId: 'cccccccccccccccc', handle: 'new-fixture' })).error, 'revoked');
  assert.equal(await storage.get('handle:new-fixture'), undefined);
});

test('bound browsers resolve the original onboarding receipt, including legacy index migration', async () => {
  const f = fixture(), original = await web(f.store), newcomer = await web(f.store);
  const draftId = '1234567890abcdef';
  const attached = await f.store.call('attachWebOwner', { token: original.token, handle: 'alice', proofId: draftId });
  assert.equal(attached.ok, true);
  const challenge = await f.store.call('begin', { identity: newcomer.principal });
  await f.store.call('preview', { identity: attached.principal, code: challenge.code });
  await f.store.call('confirm', { identity: attached.principal, code: challenge.code });
  const identity = (await f.store.call('session', { token: newcomer.token })).principal;
  assert.deepEqual(await f.store.call('onboardingDraft', { identity }), { ok: true, draftId });
  await f.storage.delete('onboarding:alice');
  assert.deepEqual(await f.store.call('onboardingDraft', { identity }), { ok: true, draftId });
  await f.store.call('unlink', { identity: attached.principal, id: identity.id });
  assert.equal((await f.store.call('onboardingDraft', { identity })).error, 'owner_required');
});

test('unrelated owner and forged principal cannot resolve another user’s onboarding receipt', async () => {
  const f = fixture(), a = await web(f.store), b = await owner(f.store, 'bob', 'bob');
  const attached = await f.store.call('attachWebOwner', { token: a.token, handle: 'alice', proofId: '1234567890abcdef' });
  assert.deepEqual(await f.store.call('onboardingDraft', { identity: b }), { ok: true, draftId: null });
  assert.equal((await f.store.call('onboardingDraft', { identity: { ...attached.principal, id: 'web:forged' } })).error, 'owner_required');
});

test('Web Chat enrollment is tied to the original session and cannot add a binding to an already owned bot', async () => {
  const { store, storage } = fixture();
  const original = await web(store), wrong = await web(store);
  const proof = { handle: 'alice', proofId: '1234567890abcdef', enrollmentContact: original.principal.contact };
  assert.equal((await store.call('attachWebOwner', { token: wrong.token, ...proof })).error, 'invalid_proof');
  assert.equal(await storage.get(`proof:${proof.proofId}`), undefined);
  await owner(store, 'alice', 'alice');
  assert.equal((await store.call('attachWebOwner', { token: original.token, ...proof })).error, 'binding_conflict');
  assert.equal(await storage.get(`proof:${proof.proofId}`), undefined);
  assert.equal((await store.call('session', { token: original.token })).principal.handle, null);
  assert.equal((await store.call('session', { token: wrong.token })).principal.handle, null);
});

test("sessions use opaque secrets, persist only hashes, expire and rotate atomically", async () => {
  const f = fixture();
  const session = await web(f.store);
  assert.match(session.token, /^[a-f0-9]{64}$/);
  assert.match(session.principal.contact, /^web-s[a-f0-9]{12}$/);
  assert.doesNotMatch(JSON.stringify([...f.storage.data]), new RegExp(session.token));
  assert.deepEqual(await f.store.call("session", { token: session.token }), { ok: true, principal: session.principal });
  const rotated = await f.store.call("rotateSession", { token: session.token });
  assert.equal(rotated.ok, true);
  assert.equal(rotated.principal.id, session.principal.id);
  assert.equal(rotated.principal.contact, session.principal.contact);
  assert.notEqual(rotated.token, session.token);
  assert.equal((await f.store.call("session", { token: session.token })).error, "session_required");
  assert.equal((await f.store.call("session", { token: rotated.token })).ok, true);
  f.tick(30 * 86_400_000);
  assert.equal((await f.store.call("session", { token: rotated.token })).error, "session_required");
});

test("binding requires a registered owner, a preview, and explicit confirmation", async () => {
  const { store } = fixture();
  const a = await owner(store, "alice");
  const b = await web(store);
  const challenge = await store.call("begin", { identity: b.principal });
  assert.match(challenge.code, /^B[A-HJ-NP-Z2-9]{10}$/);
  assert.equal((await store.call("confirm", { identity: a, code: challenge.code })).error, "preview_required");
  assert.equal((await store.call("status", { identity: b.principal })).principal.handle, null);
  const preview = await store.call("preview", { identity: a, code: challenge.code.toLowerCase() });
  assert.equal(preview.ok, true);
  assert.equal(preview.handle, a.handle);
  assert.deepEqual(preview.target, { provider: "web", label: "Web 浏览器" });
  const bound = await store.call("confirm", { identity: a, code: challenge.code });
  assert.deepEqual(bound, { ok: true, handle: a.handle, userId: a.userId, status: "bound" });
  const status = await store.call("status", { identity: b.principal });
  assert.equal(status.principal.handle, a.handle);
  assert.equal(status.principal.userId, a.userId);
  assert.equal(status.pending.state, "bound");
  assert.equal(JSON.stringify(status).includes(challenge.code), false);
  assert.equal((await store.call("begin", { identity: b.principal })).error, "already_bound");
});

test("unregistered and unbound actors cannot authorize; client handles are ignored", async () => {
  const { store } = fixture();
  const b = await web(store);
  const c = await store.call("begin", { identity: b.principal });
  assert.equal((await store.call("preview", { identity: { ...im("forged"), handle: "victim" }, code: c.code })).error, "invalid_identity");
  await store.call("resolve", { identity: im("visitor") });
  assert.equal((await store.call("preview", { identity: { ...im("visitor"), handle: "victim" }, code: c.code })).error, "owner_required");
  assert.equal((await store.call("resolve", { identity: { ...im("fake"), provider: "email" } })).error, "invalid_identity");
  assert.equal((await store.call("resolve", { identity: { ...im("fake"), provider: "web" } })).error, "session_required");
});

test("two owners racing to preview one code cannot replace the authorizer", async () => {
  const { store } = fixture();
  const a = await owner(store, "alice"), c = await owner(store, "carol");
  const b = await web(store);
  const challenge = await store.call("begin", { identity: b.principal });
  const results = await Promise.all([a, c].map((identity) => store.call("preview", { identity, code: challenge.code })));
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(results.find((r) => !r.ok).error, "approved_by_other");
  const winner = results[0].ok ? a : c, loser = winner === a ? c : a;
  assert.equal((await store.call("confirm", { identity: loser, code: challenge.code })).error, "approved_by_other");
  const commits = await Promise.all(Array.from({ length: 8 }, () => store.call("confirm", { identity: winner, code: challenge.code })));
  assert.ok(commits.every((r) => r.ok && r.userId === winner.userId));
  const status = await store.call("status", { identity: b.principal });
  assert.equal(status.principal.handle, winner.handle);
  const audit = await store.storage.list({ prefix: "audit:" });
  assert.equal([...audit.values()].filter((r) => r.action === "bind").length, 1);
});

test("a concurrently imported target cannot be overwritten by confirmation", async () => {
  const { store } = fixture();
  const a = await owner(store, "alice");
  const b = (await store.call("resolve", { identity: im("bob") })).principal;
  const c = await store.call("begin", { identity: b });
  await store.call("preview", { identity: a, code: c.code });
  await store.call("importOwner", { identity: b, handle: "person-other" });
  assert.equal((await store.call("confirm", { identity: a, code: c.code })).error, "binding_conflict");
  assert.equal((await store.call("status", { identity: b })).principal.handle, "person-other");
});

test("resending invalidates earlier codes and codes expire before confirmation", async () => {
  const f = fixture();
  const a = await owner(f.store, "alice"), b = await web(f.store);
  const first = await f.store.call("begin", { identity: b.principal });
  await f.store.call("preview", { identity: a, code: first.code });
  const second = await f.store.call("begin", { identity: b.principal });
  assert.equal((await f.store.call("confirm", { identity: a, code: first.code })).error, "code_invalid");
  await f.store.call("preview", { identity: a, code: second.code });
  f.tick(5 * 60_000);
  assert.equal((await f.store.call("confirm", { identity: a, code: second.code })).error, "code_expired");
  assert.equal((await f.store.call("status", { identity: b.principal })).pending.state, "expired");
  assert.equal((await f.store.call("status", { identity: b.principal })).principal.handle, null);
});

test("wrong-code attempts and challenge/session creation are bounded", async () => {
  const f = fixture();
  const a = await owner(f.store, "alice"), b = await web(f.store);
  for (let attempt = 0; attempt < 5; attempt += 1) assert.equal((await f.store.call("preview", { identity: a, code: "invalid" })).error, "code_invalid");
  assert.equal((await f.store.call("preview", { identity: a, code: "invalid" })).error, "rate_limited");
  f.tick(5 * 60_000);
  assert.equal((await f.store.call("preview", { identity: a, code: "invalid" })).error, "code_invalid");
  for (let attempt = 0; attempt < 6; attempt += 1) assert.equal((await f.store.call("begin", { identity: b.principal })).ok, true);
  assert.equal((await f.store.call("begin", { identity: b.principal })).error, "rate_limited");
  // one address for a whole venue (11-02): 1000 new sessions an hour
  for (let attempt = 0; attempt < 1000; attempt += 1) assert.equal((await f.store.call("createSession", { rateKey: "one-ip" })).ok, true);
  assert.equal((await f.store.call("createSession", { rateKey: "one-ip" })).error, "rate_limited");
  for (let attempt = 0; attempt < 10; attempt += 1) assert.equal((await f.store.call("rate", { rateKey: "restore-ip", action: "restore" })).ok, true);
  assert.equal((await f.store.call("rate", { rateKey: "restore-ip", action: "restore" })).error, "rate_limited");
});

test("contact collisions and identity mutation cannot steal an existing identity", async () => {
  const { store } = fixture();
  const a = await owner(store, "alice");
  assert.equal((await store.call("resolve", { identity: { ...a, id: "feishu:other-app:alice" } })).error, "identity_conflict");
  assert.equal((await store.call("resolve", { identity: { ...a, contact: "web-different" } })).error, "identity_conflict");
  assert.equal((await store.call("resolve", { identity: { ...a, provider: "wecom" } })).error, "identity_conflict");
  assert.equal((await store.call("importOwner", { identity: a, handle: "someone-else" })).error, "binding_conflict");
  assert.deepEqual(await store.call("ownerByContact", { contact: a.contact }), { ok: true, known: true, valid: true, handle: a.handle });
});

test("trusted identity-id lookup preserves original contact and cannot mutate an identity", async () => {
  const f = fixture();
  const a = await owner(f.store, "alice");
  assert.deepEqual(await f.store.call("identityById", { id: a.id }), { ok: true, principal: a });
  assert.deepEqual(await f.store.call("identityById", { id: a.id, provider: "wecom", contact: "web-overwrite", handle: "attacker" }), { ok: true, principal: a });
  assert.equal((await f.store.call("resolve", { identity: { ...a, contact: "web-new-contact" } })).error, "identity_conflict");
  assert.equal((await f.store.call("resolve", { identity: { ...a, provider: "wecom" } })).error, "identity_conflict");
  assert.deepEqual(await f.store.call("identityById", { id: a.id }), { ok: true, principal: a });
  assert.deepEqual(await f.store.call("identityById", { id: "feishu:app:missing" }), { ok: true, principal: null });
  assert.equal((await f.store.call("identityById", { id: "x".repeat(257) })).error, "invalid_identity");
  assert.equal((await f.store.call("identityById", { id: "bad\u0000id" })).error, "invalid_identity");
  const b = await web(f.store);
  await f.store.call("attachWebOwner", { token: b.token, handle: a.handle, proofId: "lookup-proof" });
  await f.store.call("unlink", { identity: b.principal, id: a.id });
  const revoked = await f.store.call("identityById", { id: a.id });
  assert.equal(revoked.principal.id, a.id);
  assert.equal(revoked.principal.provider, a.provider);
  assert.equal(revoked.principal.contact, a.contact);
  assert.equal(revoked.principal.handle, null);
  assert.equal(revoked.principal.userId, null);
  f.tick(30 * 86_400_000);
  assert.deepEqual(await f.store.call("identityById", { id: b.principal.id }), { ok: true, principal: null });
});

test("unlink is scoped, preserves the last usable entry and tombstones old KV ownership", async () => {
  const { store } = fixture();
  const a = await owner(store, "alice"), outsider = await owner(store, "outsider");
  assert.equal((await store.call("unlink", { identity: a, id: a.id })).error, "last_binding");
  const b = await web(store);
  const c = await store.call("begin", { identity: b.principal });
  await store.call("preview", { identity: a, code: c.code });
  await store.call("confirm", { identity: a, code: c.code });
  assert.equal((await store.call("unlink", { identity: outsider, id: a.id })).error, "binding_not_found");
  assert.equal((await store.call("unlink", { identity: b.principal, id: a.id })).ok, true);
  assert.deepEqual(await store.call("ownerByContact", { contact: a.contact }), { ok: true, known: true, valid: false, handle: null });
  assert.equal((await store.call("importOwner", { identity: a, handle: a.handle })).error, "revoked");
  assert.equal((await store.call("preview", { identity: a, code: c.code })).error, "owner_required");
  const next = await store.call("begin", { identity: a });
  assert.equal(next.ok, true);
  await store.call("preview", { identity: b.principal, code: next.code });
  assert.equal((await store.call("confirm", { identity: b.principal, code: next.code })).ok, true);
  assert.equal((await store.call("list", { identity: b.principal })).bindings.length, 2);
});

test("expired Web sessions do not count as a usable recovery entry", async () => {
  const f = fixture();
  const a = await owner(f.store, "alice"), b = await web(f.store);
  const c = await f.store.call("begin", { identity: b.principal });
  await f.store.call("preview", { identity: a, code: c.code });
  await f.store.call("confirm", { identity: a, code: c.code });
  f.tick(30 * 86_400_000);
  assert.equal((await f.store.call("unlink", { identity: a, id: a.id })).error, "last_binding");
  assert.equal((await f.store.call("list", { identity: a })).bindings.length, 1);
  assert.deepEqual(await f.store.call("ownerByContact", { contact: b.principal.contact }), { ok: true, known: true, valid: false, handle: null });
});

test("verified draft restoration shares a user but cannot overwrite a binding or revoked entry", async () => {
  const { store } = fixture();
  const a = await owner(store, "alice"), b = await web(store);
  const restored = await store.call("attachWebOwner", { token: b.token, handle: a.handle, proofId: "verified-draft" });
  assert.equal(restored.principal.userId, a.userId);
  assert.deepEqual(await store.call("attachWebOwner", { token: b.token, handle: a.handle, proofId: "verified-draft" }), restored);
  assert.equal([...store.storage.data.values()].filter((record) => record?.action === "restore").length, 1);
  assert.equal((await store.call("attachWebOwner", { token: b.token, handle: "another-person", proofId: "verified-draft" })).error, "binding_conflict");
  assert.equal((await store.call("attachWebOwner", { token: b.token, handle: a.handle })).error, "invalid_proof");
  await store.call("unlink", { identity: a, id: b.principal.id });
  assert.equal((await store.call("attachWebOwner", { token: b.token, handle: a.handle, proofId: "verified-draft" })).error, "revoked");
});

test("legacy draft proofs cannot be replayed from another session, including after unlink", async () => {
  const f = fixture();
  const a = await owner(f.store, "alice"), first = await web(f.store), second = await web(f.store);
  const input = { handle: a.handle, proofId: "one-use-proof" };
  assert.equal((await f.store.call("attachWebOwner", { ...input, token: first.token })).ok, true);
  assert.equal((await f.store.call("attachWebOwner", { ...input, token: second.token })).error, "proof_used");
  await f.store.call("unlink", { identity: a, id: first.principal.id });
  assert.equal((await f.store.call("attachWebOwner", { ...input, token: second.token })).error, "proof_used");
  assert.equal((await f.store.call("session", { token: second.token })).principal.handle, null);
  const receipt = { handle: a.handle, identityId: first.principal.id };
  assert.deepEqual(await f.storage.get("proof:one-use-proof"), receipt);
  f.tick(31 * 86_400_000);
  await f.store.call("cleanup");
  assert.deepEqual(await f.storage.get("proof:one-use-proof"), receipt);
  const rebuilt = new IdentityStore(f.storage, { now: f.now }), later = await web(rebuilt);
  assert.equal((await rebuilt.call("attachWebOwner", { ...input, token: later.token })).error, "proof_used");
});

test("two sessions racing to exchange the same legacy proof have exactly one winner", async () => {
  const { store } = fixture();
  const a = await owner(store, "alice"), first = await web(store), second = await web(store);
  const sessions = [first, second];
  const results = await Promise.all(sessions.map((session) => store.call("attachWebOwner", {
    token: session.token, handle: a.handle, proofId: "concurrent-proof",
  })));
  assert.equal(results.filter((result) => result.ok).length, 1);
  assert.equal(results.find((result) => !result.ok).error, "proof_used");
  const winner = sessions[results[0].ok ? 0 : 1];
  assert.deepEqual(await store.storage.get("proof:concurrent-proof"), { handle: a.handle, identityId: winner.principal.id });
  assert.equal((await store.call("list", { identity: a })).bindings.length, 2);
});

test("retiring a bot atomically revokes every entry and permanently blocks ownership recovery", async () => {
  const f = fixture();
  const a = await owner(f.store, "alice"), b = await web(f.store), fresh = await web(f.store);
  assert.deepEqual(await f.store.call("handleStatus", { handle: a.handle }), { ok: true, retired: false });
  await f.store.call("attachWebOwner", { token: b.token, handle: a.handle, proofId: "retired-proof" });
  const challenge = await f.store.call("begin", { identity: fresh.principal });
  await f.store.call("preview", { identity: a, code: challenge.code });
  assert.deepEqual(await f.store.call("retireHandle", { handle: a.handle }), {
    ok: true, handle: a.handle, retired: true, revoked: 2,
  });
  for (const identity of [a, b.principal]) {
    const stored = await f.store.call("identityById", { id: identity.id });
    assert.equal(stored.principal.handle, null);
    assert.equal(stored.principal.userId, null);
    assert.deepEqual(await f.store.call("ownerByContact", { contact: identity.contact }), { ok: true, known: true, valid: false, handle: null });
  }
  assert.equal((await f.store.call("importOwner", { identity: a, handle: a.handle })).error, "bot_retired");
  assert.equal((await f.store.call("importOwner", { identity: im("new-owner"), handle: a.handle })).error, "bot_retired");
  assert.equal((await f.store.call("attachWebOwner", { token: b.token, handle: a.handle, proofId: "retired-proof" })).error, "bot_retired");
  assert.equal((await f.store.call("attachWebOwner", { token: fresh.token, handle: a.handle, proofId: "fresh-proof" })).error, "bot_retired");
  assert.equal((await f.store.call("confirm", { identity: a, code: challenge.code })).error, "owner_required");
  const next = await f.store.call("begin", { identity: a });
  assert.equal(next.ok, true);
  assert.equal((await f.store.call("preview", { identity: b.principal, code: next.code })).error, "owner_required");
  assert.equal((await f.store.call("status", { identity: fresh.principal })).principal.handle, null);
  assert.deepEqual(await f.store.call("retireHandle", { handle: a.handle }), {
    ok: true, handle: a.handle, retired: true, revoked: 0,
  });
  f.tick(31 * 86_400_000);
  await f.store.call("cleanup");
  const rebuilt = new IdentityStore(f.storage, { now: f.now });
  assert.deepEqual(await rebuilt.call("handleStatus", { handle: a.handle }), { ok: true, retired: true });
  assert.equal((await rebuilt.call("importOwner", { identity: im("later-owner"), handle: a.handle })).error, "bot_retired");
});

test("retirement protects a previously unregistered handle without affecting other bots", async () => {
  const { store } = fixture();
  const alice = await owner(store, "alice");
  const unregistered = "never-registered";
  assert.deepEqual(await store.call("retireHandle", { handle: unregistered }), {
    ok: true, handle: unregistered, retired: true, revoked: 0,
  });
  assert.deepEqual(await store.call("handleStatus", { handle: unregistered }), { ok: true, retired: true });
  assert.equal((await store.call("importOwner", { identity: im("legacy-owner"), handle: unregistered })).error, "bot_retired");
  const session = await web(store);
  assert.equal((await store.call("attachWebOwner", { token: session.token, handle: unregistered, proofId: "legacy-proof" })).error, "bot_retired");
  assert.equal((await store.call("importOwner", { identity: alice, handle: alice.handle })).ok, true);
  assert.equal((await store.call("status", { identity: alice })).principal.handle, alice.handle);
  assert.equal((await store.call("retireHandle", { handle: "invalid handle" })).error, "invalid_handle");
  assert.equal((await store.call("handleStatus", { handle: "invalid handle" })).error, "invalid_handle");
});

test("a reconstructed store retains HMAC codes, sessions, decisions and tombstones", async () => {
  const f = fixture();
  const a = await owner(f.store, "alice"), b = await web(f.store);
  const c = await f.store.call("begin", { identity: b.principal });
  await f.store.call("preview", { identity: a, code: c.code });
  const rebuilt = new IdentityStore(f.storage, { now: f.now });
  assert.equal((await rebuilt.call("confirm", { identity: a, code: c.code })).ok, true);
  assert.equal((await rebuilt.call("session", { token: b.token })).principal.handle, a.handle);
  await rebuilt.call("unlink", { identity: b.principal, id: a.id });
  const again = new IdentityStore(f.storage, { now: f.now });
  assert.equal((await again.call("importOwner", { identity: a, handle: a.handle })).error, "revoked");
  assert.equal(JSON.stringify([...f.storage.data]).includes(c.code), false);
});

test("cleanup removes expired transient records without removing revocation tombstones", async () => {
  const f = fixture();
  const a = await owner(f.store, "alice"), b = await web(f.store), unbound = await web(f.store);
  const c = await f.store.call("begin", { identity: b.principal });
  await f.store.call("preview", { identity: a, code: c.code });
  await f.store.call("confirm", { identity: a, code: c.code });
  await f.store.call("unlink", { identity: a, id: b.principal.id });
  f.tick(31 * 86_400_000);
  const clean = await f.store.call("cleanup");
  assert.equal(clean.ok, true);
  assert.ok(clean.removed > 0);
  assert.equal((await f.store.call("session", { token: unbound.token })).error, "session_required");
  assert.equal(await f.storage.get(`identity:${unbound.principal.id}`), undefined);
  assert.ok(await f.storage.get(`identity:${b.principal.id}`));
  assert.deepEqual(await f.store.call("ownerByContact", { contact: b.principal.contact }), { ok: true, known: true, valid: false, handle: null });
  assert.equal((await f.storage.list({ prefix: "challenge:" })).size, 0);
  assert.equal((await f.storage.list({ prefix: "rate:" })).size, 0);
});

test("a live web session with no handle yet is known and valid, so the bot built from its chat can still own it", async () => {
  const f = fixture();
  const b = await web(f.store);
  assert.deepEqual(await f.store.call("ownerByContact", { contact: b.principal.contact }), { ok: true, known: true, valid: true, handle: null });
});

test("forgetContact makes a contact someone new: no bot, a fresh identity on the next message", async () => {
  const { store } = fixture();
  await owner(store, "tester", "tester-bot");
  assert.equal((await store.call("ownerByContact", { contact: "web-ftester" })).handle, "tester-bot");
  const r = await store.call("forgetContact", { contact: "web-ftester" });
  assert.deepEqual(r, { ok: true, known: true, handle: "tester-bot" });
  assert.equal((await store.call("ownerByContact", { contact: "web-ftester" })).known, false);
  const again = await store.call("resolve", { identity: im("tester") });
  assert.equal(again.ok, true);
  assert.equal(again.principal.handle ?? null, null);
  assert.deepEqual(await store.call("forgetContact", { contact: "web-fnobody" }), { ok: true, known: false });
});

test("bindingsOf lists the chat accounts bound to a handle, and forgetting one drops it from the list", async () => {
  const { store } = fixture();
  await owner(store, "tester", "tester-bot");
  const r = await store.call("bindingsOf", { handle: "tester-bot" });
  assert.equal(r.ok, true);
  assert.deepEqual(r.bindings, [{ provider: "feishu", contact: "web-ftester" }]);
  await store.call("forgetContact", { contact: "web-ftester" });
  assert.deepEqual((await store.call("bindingsOf", { handle: "tester-bot" })).bindings, []);
  assert.deepEqual(await store.call("bindingsOf", { handle: "Bad Handle" }), { ok: false, error: "invalid_handle" });
});

// 11-23 (testing, for the user: tom's test bot cleared so he sets it up and claims it again): keep drops the bindings
// but leaves the handle free for its owner, not retired
test("a reset keeps the handle: bindings revoked, not retired, the owner can take it again", async () => {
  const { store } = fixture();
  const alice = await owner(store, "alice");
  assert.deepEqual(await store.call("retireHandle", { handle: alice.handle, keep: true }), { ok: true, handle: alice.handle, retired: false, revoked: 1 });
  assert.notEqual((await store.call("handleStatus", { handle: alice.handle })).retired, true);
  assert.equal((await store.call("ownerByContact", { contact: alice.contact })).handle, null);
  assert.equal((await store.call("importOwner", { identity: im("alice-again"), handle: alice.handle })).ok, true);
});

// 11-30: a one-time owner link from the person's own chat
test('an owner link binds a fresh browser to an existing owner once and leaves the onboarding draft alone', async () => {
  const f = fixture(), first = await owner(f.store, 'peng', 'peng'), browser = await web(f.store), other = await web(f.store);
  const id = 'd'.repeat(24);
  const r = await f.store.call('attachOwnerLink', { token: browser.token, handle: 'peng', linkId: id });
  assert.equal(r.ok, true);
  assert.equal(r.principal.handle, 'peng');
  assert.equal(r.principal.userId, first.userId);
  assert.equal(await f.storage.get('onboarding:peng'), undefined);
  assert.equal((await f.store.call('attachOwnerLink', { token: other.token, handle: 'peng', linkId: id })).error, 'proof_used');
  assert.equal((await f.store.call('attachOwnerLink', { token: other.token, handle: 'peng', linkId: 'x' })).error, 'invalid_proof');
});

// Only authorization metadata lives here. Bot material and conversations stay in
// their existing per-person/per-contact objects. All binding decisions use this
// object's transactions, never the eventually-consistent owner: KV index.
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const SESSION_TTL = 30 * DAY;
const CODE_TTL = 5 * MINUTE;
const CLAIM_TTL = 10 * MINUTE;
// a link code shown on a web chat, sent from an IM (offer / accept): it stays good as long as the web nudge waits before
// it is shown again with a new one
const LINK_TTL = 3 * DAY;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PROVIDERS = new Set(["web", "feishu", "wecom", "wxkf", "dingtalk", "imessage", "whatsapp"]);
const HANDLE = /^[a-z][a-z0-9-]{2,29}$/;
export const MAX_IDENTITY_CONTACT_LENGTH = 80;
const OPS = new Set(["attachPersonalBuild", "attachOwnerLink", "bindingsOf", "createSession", "session", "rotateSession", "resolve", "importOwner", "ownerByContact", "identityById", "handleStatus", "retireHandle", "begin", "preview", "confirm", "status", "list", "unlink", "attachWebOwner", "webEnrollmentEligibility", "onboardingDraft", "rate", "cleanup", "claim", "redeem", "offer", "accept", "handleProviders", "forgetContact", "holdHandle", "foldContact"]);
const fail = (error, extra = {}) => ({ ok: false, error, ...extra });
const randomHex = (bytes) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (x) => x.toString(16).padStart(2, "0")).join("");
const hex = (buffer) => Array.from(new Uint8Array(buffer), (x) => x.toString(16).padStart(2, "0")).join("");
const digest = async (value) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
const cleanLabel = (value) => String(value || "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 80);
const publicIdentity = (identity) => ({
  id: identity.id, provider: identity.provider, contact: identity.contact,
  label: identity.label, handle: identity.handle || null, userId: identity.userId || null,
  ...(identity.expiresAt ? { expiresAt: identity.expiresAt } : {}),
});

export class IdentityStore {
  constructor(storage, { now = () => Date.now() } = {}) {
    this.storage = storage;
    this.now = now;
  }

  async call(op, input = {}) {
    if (!OPS.has(op) || !input || typeof input !== "object" || Array.isArray(input)) return fail("invalid_operation");
    return this[op](input);
  }

  async codeDigest(code) {
    const value = String(code || "").trim().toUpperCase();
    if (!/^B[A-HJ-NP-Z2-9]{10}$/.test(value)) return null;
    const freshSecret = randomHex(32);
    const secret = await this.storage.transaction(async (tx) => {
      const existing = await tx.get("code-secret");
      if (existing) return existing;
      await tx.put("code-secret", freshSecret);
      return freshSecret;
    });
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
  }

  validIdentity(identity) {
    return identity && typeof identity.id === "string" && identity.id.length >= 3 && identity.id.length <= 256
      && PROVIDERS.has(identity.provider) && typeof identity.contact === "string"
      && /^[\w@.+-]{3,80}$/.test(identity.contact)
      && !/[\u0000-\u001f\u007f]/.test(identity.id);
  }

  async actor(tx, identity) {
    if (!this.validIdentity(identity)) return null;
    const current = await tx.get(`identity:${identity.id}`);
    if (!current || current.provider !== identity.provider || current.contact !== identity.contact.toLowerCase()) return null;
    if (current.expiresAt && current.expiresAt <= this.now()) return null;
    return current;
  }

  async register(tx, identity) {
    if (!this.validIdentity(identity)) return fail("invalid_identity");
    const old = await tx.get(`identity:${identity.id}`);
    const contact = identity.contact.toLowerCase();
    if (old) {
      if (old.provider !== identity.provider || old.contact !== contact) return fail("identity_conflict");
      if (old.expiresAt && old.expiresAt <= this.now()) return fail("session_required");
      return { ok: true, identity: old };
    }
    // Web identities are minted together with a secret session token, never from
    // a browser-provided contact or a generic identity registration operation.
    if (identity.provider === "web") return fail("session_required");
    const indexed = await tx.get(`contact:${contact}`);
    if (indexed && indexed !== identity.id) return fail("identity_conflict");
    const current = {
      id: identity.id, provider: identity.provider, contact,
      label: cleanLabel(identity.label) || identity.provider,
      handle: null, userId: null, revoked: false, createdAt: this.now(),
    };
    await tx.put({ [`identity:${current.id}`]: current, [`contact:${contact}`]: current.id });
    return { ok: true, identity: current };
  }

  async resolve({ identity }) {
    return this.storage.transaction(async (tx) => {
      const result = await this.register(tx, identity);
      return result.ok ? { ok: true, principal: publicIdentity(result.identity) } : result;
    });
  }

  async indexExpiry(tx, kind, key, expiresAt) {
    await tx.put(`expires:${String(expiresAt).padStart(16, "0")}:${kind}:${key}`, { kind, key, expiresAt });
  }

  async limit(tx, key, cap, window = 60 * MINUTE) {
    const at = this.now();
    const storageKey = `rate:${key}`;
    let rate = await tx.get(storageKey);
    if (!rate || rate.expiresAt <= at) {
      rate = { count: 0, expiresAt: at + window };
      await this.indexExpiry(tx, "rate", key, rate.expiresAt);
    }
    if (rate.count >= cap) return false;
    rate.count += 1;
    await tx.put(storageKey, rate);
    return true;
  }

  async rate({ rateKey, action = "request" }) {
    if (typeof rateKey !== "string" || !rateKey || rateKey.length > 256 || !/^[a-z_]{1,30}$/.test(action)) return fail("invalid_rate_key");
    const key = await digest(`${action}|${rateKey}`);
    return this.storage.transaction(async (tx) => await this.limit(tx, `external:${key}`, action === "restore" ? 10 : 600) ? { ok: true } : fail("rate_limited"));
  }

  async createSession({ rateKey }) {
    if (typeof rateKey !== "string" || !rateKey || rateKey.length > 256) return fail("invalid_rate_key");
    const token = randomHex(32), tokenHash = await digest(token), rateHash = await digest(rateKey);
    const contact = `web-s${randomHex(6)}`, at = this.now();
    const identity = {
      id: `web:${tokenHash}`, provider: "web", contact, label: "Web 浏览器",
      handle: null, userId: null, revoked: false, createdAt: at,
      expiresAt: at + SESSION_TTL, sessionHash: tokenHash,
    };
    return this.storage.transaction(async (tx) => {
      // a wide limit while we test (11-02, the user: limits are set after testing)
      if (!await this.limit(tx, `session:${rateHash}`, 1000)) return fail("rate_limited");
      if (await tx.get(`contact:${contact}`) || await tx.get(`session:${tokenHash}`)) return fail("identity_conflict");
      await tx.put({
        [`identity:${identity.id}`]: identity,
        [`contact:${contact}`]: identity.id,
        [`session:${tokenHash}`]: { identityId: identity.id, expiresAt: identity.expiresAt },
      });
      await this.indexExpiry(tx, "session", tokenHash, identity.expiresAt);
      return { ok: true, token, principal: publicIdentity(identity) };
    });
  }

  async sessionActor(tx, tokenHash) {
    const session = await tx.get(`session:${tokenHash}`);
    if (!session || session.expiresAt <= this.now()) return null;
    const identity = await tx.get(`identity:${session.identityId}`);
    if (!identity || identity.sessionHash !== tokenHash || identity.expiresAt <= this.now()) return null;
    return identity;
  }

  async session({ token }) {
    if (!/^[a-f0-9]{64}$/.test(String(token || ""))) return fail("session_required");
    const tokenHash = await digest(token);
    return this.storage.transaction(async (tx) => {
      const identity = await this.sessionActor(tx, tokenHash);
      return identity ? { ok: true, principal: publicIdentity(identity) } : fail("session_required");
    });
  }

  async rotateSession({ token }) {
    if (!/^[a-f0-9]{64}$/.test(String(token || ""))) return fail("session_required");
    const oldHash = await digest(token), nextToken = randomHex(32), nextHash = await digest(nextToken);
    return this.storage.transaction(async (tx) => {
      const identity = await this.sessionActor(tx, oldHash);
      if (!identity) return fail("session_required");
      identity.sessionHash = nextHash;
      identity.expiresAt = this.now() + SESSION_TTL;
      await tx.delete(`session:${oldHash}`);
      await tx.put({
        [`identity:${identity.id}`]: identity,
        [`session:${nextHash}`]: { identityId: identity.id, expiresAt: identity.expiresAt },
      });
      await this.indexExpiry(tx, "session", nextHash, identity.expiresAt);
      return { ok: true, token: nextToken, principal: publicIdentity(identity) };
    });
  }

  async bind(tx, identity, handle) {
    if (!HANDLE.test(String(handle || ""))) return fail("invalid_handle");
    let user = await tx.get(`handle:${handle}`);
    if (user?.retired) return fail("bot_retired");
    if (identity.handle && identity.handle !== handle) return fail("binding_conflict");
    if (!user) user = { userId: `u_${randomHex(16)}`, handle, bindings: [] };
    if (identity.userId && identity.userId !== user.userId) return fail("binding_conflict");
    identity.handle = handle;
    identity.userId = user.userId;
    identity.revoked = false;
    identity.verifiedAt = this.now();
    if (!user.bindings.includes(identity.id)) user.bindings.push(identity.id);
    await tx.put({ [`identity:${identity.id}`]: identity, [`handle:${handle}`]: user });
    return { ok: true, principal: publicIdentity(identity) };
  }

  async importOwner({ identity, handle }) {
    return this.storage.transaction(async (tx) => {
      if (HANDLE.test(String(handle || "")) && (await tx.get(`handle:${handle}`))?.retired) return fail("bot_retired");
      const result = await this.register(tx, identity);
      if (!result.ok) return result;
      if (result.identity.revoked) return fail("revoked");
      return this.bind(tx, result.identity, handle);
    });
  }

  async attachWebOwner({ token, handle, proofId, enrollmentContact }) {
    if (!/^[a-f0-9]{64}$/.test(String(token || ""))) return fail("session_required");
    if (typeof proofId !== "string" || !proofId || proofId.length > 128) return fail("invalid_proof");
    const tokenHash = await digest(token);
    return this.storage.transaction(async (tx) => {
      if (HANDLE.test(String(handle || "")) && (await tx.get(`handle:${handle}`))?.retired) return fail("bot_retired");
      const identity = await this.sessionActor(tx, tokenHash);
      if (!identity) return fail("session_required");
      return this.attachDraft(tx, identity, handle, proofId, enrollmentContact);
    });
  }

  async attachPersonalBuild({ contact, handle, draftId }) {
    if (!HANDLE.test(handle || "") || !/^web-s[0-9a-f]{12}$/.test(contact || "") || !/^[a-f0-9]{16}$/.test(draftId || "")) return fail("invalid_proof");
    return this.storage.transaction(async (tx) => {
      const id = await tx.get(`contact:${contact}`);
      const identity = id && await tx.get(`identity:${id}`);
      if (!identity || identity.provider !== "web" || identity.contact !== contact || identity.expiresAt <= this.now()) return fail("session_required");
      const existing = await tx.get(`handle:${handle}`);
      if (existing?.retired) return fail("bot_retired");
      if (existing?.userId && existing.userId !== identity.userId) return fail("binding_conflict");
      return this.attachDraft(tx, identity, handle, draftId);
    });
  }

  async attachDraft(tx, identity, handle, proofId, enrollmentContact) {
    if (identity.revoked) return fail("revoked");
    if (enrollmentContact !== undefined && (identity.provider !== "web" ||
        !/^web-s[a-f0-9]{12}$/.test(enrollmentContact) || identity.contact !== enrollmentContact)) return fail("invalid_proof");
    // A legacy draft token is a one-time bootstrap credential, not a permanent
    // recovery mechanism. Keep this receipt without an expiry so a new browser
    // cannot replay an old draft after its original binding was revoked.
    const proof = await tx.get(`proof:${proofId}`);
    if (proof) {
      if (proof.identityId !== identity.id) return fail("proof_used");
      if (proof.handle !== handle || identity.handle !== handle) return fail("binding_conflict");
      return { ok: true, principal: publicIdentity(identity) };
    }
    if (enrollmentContact !== undefined && (identity.handle || await tx.get(`handle:${handle}`))) return fail("binding_conflict");
    const result = await this.bind(tx, identity, handle);
    if (result.ok) {
      await tx.put(`proof:${proofId}`, { handle, identityId: identity.id });
      await tx.put(`onboarding:${handle}`, { draftId: proofId, userId: result.principal.userId });
      await this.audit(tx, enrollmentContact === undefined ? "restore" : "web_enrollment", identity.id, identity.id, handle);
    }
    return result;
  }

  async webEnrollmentEligibility({ token, handle, contact }) {
    if (!/^[a-f0-9]{64}$/.test(String(token || "")) || !HANDLE.test(String(handle || ""))) return fail("invalid_proof");
    const tokenHash = await digest(token);
    return this.storage.transaction(async (tx) => {
      const identity = await this.sessionActor(tx, tokenHash);
      const eligible = identity?.provider === "web" && identity.contact === contact && !identity.revoked && !identity.handle && !await tx.get(`handle:${handle}`);
      return { ok: true, eligible };
    });
  }

  // a one-time owner link from the person's own chat (11-30, the user: "想设置下我" got a bare <h>.neu.rip/context that
  // opened as a visitor): the relay checked and spent the link (KV ownlink:<id>); this binds the browser's session to the
  // handle, as a restore does, without touching the onboarding draft
  async attachOwnerLink({ token, handle, linkId }) {
    if (!/^[a-f0-9]{64}$/.test(String(token || ""))) return fail("session_required");
    if (!/^[a-f0-9]{24}$/.test(String(linkId || ""))) return fail("invalid_proof");
    const tokenHash = await digest(token);
    return this.storage.transaction(async (tx) => {
      if (HANDLE.test(String(handle || "")) && (await tx.get(`handle:${handle}`))?.retired) return fail("bot_retired");
      const identity = await this.sessionActor(tx, tokenHash);
      if (!identity) return fail("session_required");
      if (identity.revoked) return fail("revoked");
      if (await tx.get(`ownlink:${linkId}`)) return fail("proof_used");
      const result = await this.bind(tx, identity, handle);
      if (result.ok) {
        await tx.put(`ownlink:${linkId}`, { handle, identityId: identity.id, at: this.now() });
        await this.audit(tx, "ownlink", identity.id, identity.id, handle);
      }
      return result;
    });
  }

  async onboardingDraft({ identity }) {
    return this.storage.transaction(async (tx) => {
      const actor = await this.actor(tx, identity);
      if (!actor || actor.revoked || !actor.handle) return fail("owner_required");
      const user = await tx.get(`handle:${actor.handle}`);
      if (!user || user.retired || user.userId !== actor.userId || !user.bindings.includes(actor.id)) return fail("owner_required");
      const cached = await tx.get(`onboarding:${actor.handle}`);
      if (cached?.userId === actor.userId && /^[a-f0-9]{16}$/.test(cached.draftId || "")) return { ok: true, draftId: cached.draftId };
      // One-time migration of receipts created before the handle index existed.
      // These are internal authorization records, never a browser-supplied ID.
      const receipts = await tx.list({ prefix: "proof:" });
      for (const [key, receipt] of receipts) {
        if (receipt.handle !== actor.handle || !/^proof:[a-f0-9]{16}$/.test(key)) continue;
        const source = await tx.get(`identity:${receipt.identityId}`);
        if (source?.userId !== actor.userId) continue;
        const draftId = key.slice(6);
        await tx.put(`onboarding:${actor.handle}`, { draftId, userId: actor.userId });
        return { ok: true, draftId };
      }
      return { ok: true, draftId: null };
    });
  }

  async ownerByContact({ contact }) {
    if (typeof contact !== "string" || contact.length > MAX_IDENTITY_CONTACT_LENGTH) return fail("invalid_identity");
    return this.storage.transaction(async (tx) => {
      const id = await tx.get(`contact:${contact.toLowerCase()}`);
      if (!id) return { ok: true, known: false, handle: null };
      const identity = await tx.get(`identity:${id}`);
      const valid = identity && !identity.revoked && (!identity.expiresAt || identity.expiresAt > this.now());
      return { ok: true, known: true, valid: !!valid, handle: valid ? identity.handle || null : null };
    });
  }

  // Trusted adapters use the platform-scoped immutable id to recover the
  // original contact when their eventually-consistent KV index is behind.
  // This lookup is read-only and must not be exposed as a public HTTP route.
  async identityById({ id }) {
    if (typeof id !== "string" || id.length < 3 || id.length > 256 || /[\u0000-\u001f\u007f]/.test(id)) return fail("invalid_identity");
    return this.storage.transaction(async (tx) => {
      const identity = await tx.get(`identity:${id}`);
      if (!identity || identity.expiresAt && identity.expiresAt <= this.now()) return { ok: true, principal: null };
      return { ok: true, principal: publicIdentity(identity) };
    });
  }

  async handleStatus({ handle }) {
    if (!HANDLE.test(String(handle || ""))) return fail("invalid_handle");
    return this.storage.transaction(async (tx) => { const u = await tx.get(`handle:${handle}`); return { ok: true, retired: !!u?.retired, ...u?.heldFor ? { heldFor: u.heldFor } : {} }; });
  }

  // a name a live bot goes by after a rename (relink-relay handles.js, 11-05): held for that bot the way a retired
  // handle is kept, so no claim, import or new bot can take it. The bot's own principal stays on the handle it was built
  // with (its id); nothing moves. The same call again is a no-op; a handle anyone has held before is refused.
  // fold (11-30, relink-relay network/fold.js): a bot's own handle, folded into another, is held the same way although it
  // has a record: kept as it is (its bindings and userId stay, nothing is revoked or deleted), marked held for <for>, so
  // no claim, import or new bot takes it. Its record as it was comes back (before)
  async holdHandle({ handle, for: id, fold = false }) {
    if (!HANDLE.test(String(handle || "")) || !HANDLE.test(String(id || "")) || handle === id) return fail("invalid_handle");
    return this.storage.transaction(async (tx) => {
      const user = await tx.get(`handle:${handle}`);
      if (user?.heldFor === id) return { ok: true, handle, heldFor: id, already: true, ...fold ? { before: user } : {} };
      if (user && fold && !user.retired) {
        await tx.put(`handle:${handle}`, { ...user, retired: true, retiredAt: this.now(), heldFor: id, foldedAt: this.now() });
        await this.audit(tx, "fold-hold", null, null, handle);
        return { ok: true, handle, heldFor: id, before: user };
      }
      if (user) return fail("handle_taken");
      await tx.put(`handle:${handle}`, { handle, bindings: [], retired: true, retiredAt: this.now(), heldFor: id });
      return { ok: true, handle, heldFor: id };
    });
  }

  // one bot folded into another by the operator (relink-relay fold.js, 11-30: someone owned the prepared @shaoxuan and then
  // built @qsx; the user: fold @shaoxuan into @qsx, keep @shaoxuan as another name): this contact's identity moves from
  // `from` to `to` in one transaction. Only the relay's admin route calls it. The records as they were come back (before)
  // for the operator to keep; dry changes nothing. `from` is never retired, and its other bindings stay where they are.
  async foldContact({ contact, from, to, dry = true }) {
    if (typeof contact !== "string" || !contact || contact.length > 80) return fail("invalid_identity");
    if (!HANDLE.test(String(from || "")) || !HANDLE.test(String(to || "")) || from === to) return fail("invalid_handle");
    return this.storage.transaction(async (tx) => {
      const c = contact.toLowerCase(), id = await tx.get(`contact:${c}`) || null;
      const identity = id ? await tx.get(`identity:${id}`) || null : null;
      const fromUser = await tx.get(`handle:${from}`) || null, toUser = await tx.get(`handle:${to}`) || null;
      const before = { contact: c, id, identity, from: fromUser, to: toUser };
      if (!identity) return { ok: true, known: false, before };
      if (identity.revoked || (identity.expiresAt && identity.expiresAt <= this.now())) return fail("revoked", { before });
      if (identity.handle && identity.handle !== from && identity.handle !== to) return fail("binding_conflict", { before });
      if (toUser?.retired) return fail("bot_retired", { before });
      if (identity.handle === to) return { ok: true, already: true, before };
      if (dry) return { ok: true, dry: true, before, after: { handle: to } };
      // copies: `before` goes back as it was read
      const user = toUser ? { ...toUser, bindings: [...(toUser.bindings || [])] } : { userId: `u_${randomHex(16)}`, handle: to, bindings: [] };
      const next = { ...identity, handle: to, userId: user.userId, revoked: false, verifiedAt: this.now() };
      if (!user.bindings.includes(identity.id)) user.bindings.push(identity.id);
      const puts = { [`identity:${identity.id}`]: next, [`handle:${to}`]: user };
      if (fromUser) puts[`handle:${from}`] = { ...fromUser, bindings: (fromUser.bindings || []).filter((b) => b !== identity.id) };
      await tx.put(puts);
      await this.audit(tx, "fold", identity.id, identity.id, to);
      return { ok: true, before, after: { handle: to, principal: publicIdentity(next) } };
    });
  }

  // Handles are not incarnation identifiers. Preserve their retirement forever
  // so old owner: indexes and draft credentials cannot claim a future bot that
  // happens to reuse a deleted handle.
  // the test environment only (the relay gates it): this contact becomes someone new. Its identity and the contact
  // index go, and the bot it owned loses this binding, so the next message registers a fresh identity with no bot.
  // every chat account bound to a handle (11-04, for a tester starting over as one person): contacts only, read only
  async bindingsOf({ handle }) {
    if (!HANDLE.test(String(handle || ""))) return fail("invalid_handle");
    const user = await this.storage.get(`handle:${handle}`);
    const out = [];
    for (const id of user?.bindings || []) {
      const identity = await this.storage.get(`identity:${id}`);
      if (identity && identity.handle === handle && !identity.revoked) out.push({ provider: identity.provider, contact: identity.contact });
    }
    return { ok: true, handle, bindings: out };
  }

  async forgetContact({ contact }) {
    if (typeof contact !== "string" || !contact || contact.length > 80) return fail("invalid_identity");
    return this.storage.transaction(async (tx) => {
      const c = contact.toLowerCase(), id = await tx.get(`contact:${c}`);
      if (!id) return { ok: true, known: false };
      const identity = await tx.get(`identity:${id}`);
      if (identity?.handle) {
        const user = await tx.get(`handle:${identity.handle}`);
        if (user?.bindings) { user.bindings = user.bindings.filter((b) => b !== id); await tx.put(`handle:${identity.handle}`, user); }
      }
      await tx.delete([`contact:${c}`, `identity:${id}`]);
      return { ok: true, known: true, handle: identity?.handle || null };
    });
  }

  // keep: the bindings go but the handle stays free for its owner to take again (a reset, 11-23), not retired
  async retireHandle({ handle, keep = false }) {
    if (!HANDLE.test(String(handle || ""))) return fail("invalid_handle");
    return this.storage.transaction(async (tx) => {
      const user = await tx.get(`handle:${handle}`) || { handle, bindings: [] };
      let revoked = 0;
      for (const id of user.bindings) {
        const identity = await tx.get(`identity:${id}`);
        if (!identity || identity.handle !== handle) continue;
        identity.handle = null;
        identity.userId = null;
        identity.revoked = true;
        identity.revokedAt = this.now();
        if (identity.pending) {
          const challenge = await tx.get(`challenge:${identity.pending}`);
          if (challenge && challenge.state !== "bound") {
            challenge.state = "cancelled";
            await tx.put(`challenge:${identity.pending}`, challenge);
          }
        }
        await tx.put(`identity:${id}`, identity);
        revoked += 1;
      }
      user.bindings = [];
      if (!keep) { user.retired = true; user.retiredAt = user.retiredAt || this.now(); }
      await tx.put(`handle:${handle}`, user);
      return { ok: true, handle, retired: !keep, revoked };
    });
  }

  async begin({ identity, rateKey }) {
    const bytes = crypto.getRandomValues(new Uint8Array(10));
    // The alphabet has exactly 32 characters, so byte modulo introduces no bias.
    const code = "B" + Array.from(bytes, (x) => CODE_CHARS[x % CODE_CHARS.length]).join("");
    const codeHash = await this.codeDigest(code);
    const rateHash = await digest(String(rateKey || identity?.id || ""));
    return this.storage.transaction(async (tx) => {
      const target = await this.actor(tx, identity);
      if (!target) return fail("invalid_identity");
      if (target.handle) return fail("already_bound", { handle: target.handle });
      if (!await this.limit(tx, `begin:${target.id}`, 6) || !await this.limit(tx, `begin-ip:${rateHash}`, 20)) return fail("rate_limited");
      if (target.pending) {
        const old = await tx.get(`challenge:${target.pending}`);
        if (old && old.state !== "bound") {
          old.state = "cancelled";
          await tx.put(`challenge:${target.pending}`, old);
        }
      }
      if (await tx.get(`challenge:${codeHash}`)) return fail("code_collision");
      const at = this.now(), expiresAt = at + CODE_TTL;
      const challenge = { targetId: target.id, state: "pending", createdAt: at, expiresAt, purgeAt: expiresAt + DAY, attempts: 0 };
      target.pending = codeHash;
      await tx.put({ [`identity:${target.id}`]: target, [`challenge:${codeHash}`]: challenge });
      await this.indexExpiry(tx, "challenge", codeHash, challenge.purgeAt);
      return { ok: true, code, expiresAt, status: "pending" };
    });
  }

  // The other direction (11-01): a new entry says whose bot it is; a six-digit code goes to that person's existing
  // entries (sent by the relay), and typing it here binds this entry. Holding the code proves control of an entry
  // that already belongs to the bot, the same proof as confirming a B-code there.
  async claimDigest(id, code) {
    const secret = await this.storage.transaction(async (tx) => {
      const existing = await tx.get("code-secret");
      if (existing) return existing;
      const fresh = randomHex(32);
      await tx.put("code-secret", fresh);
      return fresh;
    });
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`claim|${id}|${code}`)));
  }

  async claim({ identity, handle, rateKey }) {
    if (!HANDLE.test(String(handle || ""))) return fail("invalid_handle");
    let n;
    // uniform over 000000-999999: draws past the last whole million are thrown away
    do n = crypto.getRandomValues(new Uint32Array(1))[0]; while (n >= 4_294_000_000);
    const code = String(n % 1_000_000).padStart(6, "0");
    const rateHash = await digest(String(rateKey || identity?.id || ""));
    const target = await this.storage.transaction(async (tx) => this.actor(tx, identity));
    if (!target) return fail("invalid_identity");
    const codeHash = await this.claimDigest(target.id, code);
    return this.storage.transaction(async (tx) => {
      const actor = await this.actor(tx, identity);
      if (!actor) return fail("invalid_identity");
      if (actor.handle) return fail("already_bound", { handle: actor.handle });
      const user = await tx.get(`handle:${handle}`);
      if (user?.retired) return fail("bot_retired");
      // a person's entries are not to be flooded with codes: per new entry, per bot, per caller
      if (!await this.limit(tx, `claim:${actor.id}`, 5) || !await this.limit(tx, `claim-h:${handle}`, 10) || !await this.limit(tx, `claim-ip:${rateHash}`, 20)) return fail("rate_limited");
      const at = this.now();
      await tx.put(`claim:${actor.id}`, { handle, codeHash, createdAt: at, expiresAt: at + CLAIM_TTL, attempts: 0 });
      await this.indexExpiry(tx, "claim", actor.id, at + CLAIM_TTL + DAY);
      const targets = [];
      for (const id of user?.bindings || []) {
        const item = await tx.get(`identity:${id}`);
        if (!item || item.revoked || item.userId !== user.userId || item.expiresAt && item.expiresAt <= at) continue;
        targets.push({ provider: item.provider, contact: item.contact, label: item.label });
      }
      await this.audit(tx, "claim", actor.id, null, handle);
      return { ok: true, code, handle, expiresAt: at + CLAIM_TTL, targets };
    });
  }

  async redeem({ identity, code }) {
    const value = String(code || "").replace(/\s+/g, "");
    if (!/^\d{6}$/.test(value)) return fail("code_invalid");
    const target = await this.storage.transaction(async (tx) => this.actor(tx, identity));
    if (!target) return fail("invalid_identity");
    const codeHash = await this.claimDigest(target.id, value);
    return this.storage.transaction(async (tx) => {
      const actor = await this.actor(tx, identity);
      if (!actor) return fail("invalid_identity");
      if (actor.handle) return fail("already_bound", { handle: actor.handle });
      const c = await tx.get(`claim:${actor.id}`);
      if (!c) return fail("code_invalid");
      if (c.expiresAt <= this.now()) { await tx.delete(`claim:${actor.id}`); return fail("code_expired"); }
      if (c.attempts >= 5) { await tx.delete(`claim:${actor.id}`); return fail("rate_limited"); }
      if (c.codeHash !== codeHash) {
        c.attempts += 1;
        await tx.put(`claim:${actor.id}`, c);
        return fail("code_invalid", { left: 5 - c.attempts });
      }
      const result = await this.bind(tx, actor, c.handle);
      if (!result.ok) return result;
      await tx.delete(`claim:${actor.id}`);
      await this.audit(tx, "redeem", actor.id, actor.id, c.handle);
      return { ok: true, handle: c.handle, principal: result.principal };
    });
  }

  // From the web to an IM (11-02, the user: "网页版上还是建议他加入一个 IM 吧"): a bot that lives on a web chat only gets
  // a code there, and the IM entry that sends it is bound to that bot. Only the relay asks for one, from inside the web
  // thread that already belongs to the bot (its owner binding), so holding the code proves control of an entry of the
  // bot, the same proof as a claim code typed back or a B-code confirmed. One live code per bot (a new one voids the
  // last), LINK_TTL; an IM entry has 10 tries an hour; a code works once.
  async linkDigest(code) {
    const secret = await this.storage.transaction(async (tx) => {
      const existing = await tx.get("code-secret");
      if (existing) return existing;
      const fresh = randomHex(32);
      await tx.put("code-secret", fresh);
      return fresh;
    });
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`link|${code}`)));
  }

  async offer({ handle }) {
    if (!HANDLE.test(String(handle || ""))) return fail("invalid_handle");
    // L and seven of the 32 unambiguous characters: never a B-code or a six-digit claim code
    const code = "L" + Array.from(crypto.getRandomValues(new Uint8Array(7)), (x) => CODE_CHARS[x % CODE_CHARS.length]).join("");
    const codeHash = await this.linkDigest(code);
    return this.storage.transaction(async (tx) => {
      if ((await tx.get(`handle:${handle}`))?.retired) return fail("bot_retired");
      if (!await this.limit(tx, `offer:${handle}`, 6)) return fail("rate_limited");
      const old = await tx.get(`offer-h:${handle}`);
      if (old) await tx.delete(`offer:${old}`);
      if (await tx.get(`offer:${codeHash}`)) return fail("code_collision");
      const at = this.now(), expiresAt = at + LINK_TTL;
      await tx.put({ [`offer:${codeHash}`]: { handle, createdAt: at, expiresAt }, [`offer-h:${handle}`]: codeHash });
      await this.indexExpiry(tx, "offer", codeHash, expiresAt);
      await this.audit(tx, "offer", null, null, handle);
      return { ok: true, code, expiresAt };
    });
  }

  async accept({ identity, code }) {
    const value = String(code || "").trim().toUpperCase();
    if (!/^L[A-HJ-NP-Z2-9]{7}$/.test(value)) return fail("code_invalid");
    const codeHash = await this.linkDigest(value);
    return this.storage.transaction(async (tx) => {
      const actor = await this.actor(tx, identity);
      // an IM entry only: a browser binds through its own session
      if (!actor || actor.provider === "web") return fail("invalid_identity");
      if (!await this.limit(tx, `accept:${actor.id}`, 10)) return fail("rate_limited");
      const o = await tx.get(`offer:${codeHash}`);
      if (!o) return fail("code_invalid");
      if (o.expiresAt <= this.now()) { await tx.delete(`offer:${codeHash}`); return fail("code_expired"); }
      if (actor.handle) return actor.handle === o.handle ? { ok: true, already: true, handle: o.handle, principal: publicIdentity(actor) } : fail("already_bound", { handle: actor.handle });
      if (actor.revoked) return fail("revoked");
      const result = await this.bind(tx, actor, o.handle);
      if (!result.ok) return result;
      await tx.delete(`offer:${codeHash}`);
      if (await tx.get(`offer-h:${o.handle}`) === codeHash) await tx.delete(`offer-h:${o.handle}`);
      await this.audit(tx, "accept", actor.id, actor.id, o.handle);
      return { ok: true, handle: o.handle, principal: result.principal };
    });
  }

  // the providers a bot is reachable on (the web nudge asks whether it has an IM already)
  async handleProviders({ handle }) {
    if (!HANDLE.test(String(handle || ""))) return fail("invalid_handle");
    return this.storage.transaction(async (tx) => {
      const user = await tx.get(`handle:${handle}`), providers = [];
      for (const id of user?.bindings || []) {
        const item = await tx.get(`identity:${id}`);
        if (!item || item.revoked || item.userId !== user.userId || item.expiresAt && item.expiresAt <= this.now()) continue;
        providers.push(item.provider);
      }
      return { ok: true, providers };
    });
  }

  async pendingClaim(tx, id) {
    const c = await tx.get(`claim:${id}`);
    return c && c.expiresAt > this.now() ? { handle: c.handle, expiresAt: c.expiresAt } : null;
  }

  async checkChallenge(tx, identity, codeHash, { confirm = false } = {}) {
    const actor = await this.actor(tx, identity);
    if (!actor) return { error: fail("invalid_identity") };
    if (!actor.handle || actor.revoked) return { error: fail("owner_required") };
    const failures = await tx.get(`rate:verify:${actor.id}`);
    if (failures && failures.expiresAt > this.now() && failures.count >= 5) return { error: fail("rate_limited") };
    const challenge = codeHash ? await tx.get(`challenge:${codeHash}`) : null;
    if (!challenge || challenge.state === "cancelled") {
      await this.limit(tx, `verify:${actor.id}`, 5, CODE_TTL);
      return { error: fail("code_invalid") };
    }
    if (challenge.authorizedBy && challenge.authorizedBy !== actor.id) {
      challenge.attempts += 1;
      await tx.put(`challenge:${codeHash}`, challenge);
      await this.limit(tx, `verify:${actor.id}`, 5, CODE_TTL);
      return { error: fail("approved_by_other") };
    }
    if (challenge.state === "bound") {
      return { error: confirm && challenge.authorizedBy === actor.id && challenge.handle === actor.handle
        ? { ok: true, handle: challenge.handle, userId: challenge.userId, status: "bound" }
        : fail("code_used") };
    }
    if (challenge.expiresAt <= this.now()) return { error: fail("code_expired") };
    if (confirm && (!challenge.authorizedBy || challenge.state !== "awaiting_confirmation")) return { error: fail("preview_required") };
    if (challenge.handle && challenge.handle !== actor.handle) return { error: fail("binding_conflict") };
    const target = await tx.get(`identity:${challenge.targetId}`);
    if (!target || target.pending !== codeHash || target.expiresAt && target.expiresAt <= this.now()) return { error: fail("code_invalid") };
    if (target.handle && target.handle !== actor.handle) return { error: fail("binding_conflict") };
    return { actor, target, challenge };
  }

  async preview({ identity, code }) {
    const codeHash = await this.codeDigest(code);
    return this.storage.transaction(async (tx) => {
      const checked = await this.checkChallenge(tx, identity, codeHash);
      if (checked.error) return checked.error;
      const { actor, target, challenge } = checked;
      challenge.state = "awaiting_confirmation";
      challenge.authorizedBy = actor.id;
      challenge.handle = actor.handle;
      await tx.put(`challenge:${codeHash}`, challenge);
      return { ok: true, code: String(code).trim().toUpperCase(), handle: actor.handle,
        target: { provider: target.provider, label: target.label }, expiresAt: challenge.expiresAt };
    });
  }

  async confirm({ identity, code }) {
    const codeHash = await this.codeDigest(code);
    return this.storage.transaction(async (tx) => {
      const checked = await this.checkChallenge(tx, identity, codeHash, { confirm: true });
      if (checked.error) return checked.error;
      const { actor, target, challenge } = checked;
      const result = await this.bind(tx, target, actor.handle);
      if (!result.ok) return result;
      challenge.state = "bound";
      challenge.boundAt = this.now();
      challenge.userId = actor.userId;
      await tx.put(`challenge:${codeHash}`, challenge);
      await this.audit(tx, "bind", actor.id, target.id, actor.handle);
      return { ok: true, handle: actor.handle, userId: actor.userId, status: "bound" };
    });
  }

  async status({ identity }) {
    return this.storage.transaction(async (tx) => {
      const actor = await this.actor(tx, identity);
      if (!actor) return fail("invalid_identity");
      const challenge = actor.pending ? await tx.get(`challenge:${actor.pending}`) : null;
      const pending = challenge ? {
        state: challenge.state === "bound" ? "bound" : challenge.expiresAt <= this.now() ? "expired" : challenge.state,
        expiresAt: challenge.expiresAt, ...(challenge.state === "bound" ? { handle: challenge.handle } : {}),
      } : null;
      return { ok: true, principal: publicIdentity(actor), pending, claim: await this.pendingClaim(tx, actor.id) };
    });
  }

  async list({ identity }) {
    return this.storage.transaction(async (tx) => {
      const actor = await this.actor(tx, identity);
      if (!actor) return fail("invalid_identity");
      if (!actor.handle || actor.revoked) return fail("owner_required");
      const user = await tx.get(`handle:${actor.handle}`);
      const bindings = [];
      for (const id of user?.bindings || []) {
        const item = await tx.get(`identity:${id}`);
        if (!item || item.revoked || item.userId !== actor.userId || item.expiresAt && item.expiresAt <= this.now()) continue;
        bindings.push({ id: item.id, provider: item.provider, label: item.label, current: item.id === actor.id });
      }
      return { ok: true, bindings };
    });
  }

  async unlink({ identity, id }) {
    return this.storage.transaction(async (tx) => {
      const actor = await this.actor(tx, identity);
      if (!actor) return fail("invalid_identity");
      if (!actor.handle || actor.revoked) return fail("owner_required");
      const target = typeof id === "string" ? await tx.get(`identity:${id}`) : null;
      if (!target || target.revoked || target.userId !== actor.userId) return fail("binding_not_found");
      const user = await tx.get(`handle:${actor.handle}`);
      let active = 0;
      for (const binding of user.bindings) {
        const item = await tx.get(`identity:${binding}`);
        if (item && !item.revoked && item.userId === actor.userId && (!item.expiresAt || item.expiresAt > this.now())) active += 1;
      }
      if (active <= 1) return fail("last_binding");
      target.handle = null;
      target.userId = null;
      target.revoked = true;
      target.revokedAt = this.now();
      if (target.pending) {
        const challenge = await tx.get(`challenge:${target.pending}`);
        if (challenge && challenge.state !== "bound") { challenge.state = "cancelled"; await tx.put(`challenge:${target.pending}`, challenge); }
      }
      user.bindings = user.bindings.filter((binding) => binding !== id);
      await tx.put({ [`identity:${id}`]: target, [`handle:${actor.handle}`]: user });
      await this.audit(tx, "unlink", actor.id, target.id, actor.handle);
      return { ok: true, id };
    });
  }

  async audit(tx, action, actorId, targetId, handle) {
    const id = `${String(this.now()).padStart(16, "0")}:${randomHex(6)}`;
    const record = { action, actorId, targetId, handle, at: this.now(), expiresAt: this.now() + 30 * DAY };
    await tx.put(`audit:${id}`, record);
    await this.indexExpiry(tx, "audit", id, record.expiresAt);
  }

  async cleanup() {
    return this.storage.transaction(async (tx) => {
      const entries = await tx.list({ prefix: "expires:", limit: 256 });
      let removed = 0;
      for (const [index, entry] of entries) {
        if (entry.expiresAt > this.now()) break;
        const key = `${entry.kind}:${entry.key}`;
        const record = await tx.get(key);
        if (record && (record.purgeAt || record.expiresAt) <= this.now()) {
          await tx.delete(key);
          removed += 1;
          if (entry.kind === "session") {
            const identity = await tx.get(`identity:${record.identityId}`);
            // Unbound expired browsers have no legacy owner record to preserve.
            // Keep bound/revoked identity records as tombstones for authorization.
            if (identity && identity.expiresAt <= this.now() && !identity.handle && !identity.revoked) {
              await tx.delete([`identity:${identity.id}`, `contact:${identity.contact}`]);
            }
          }
        }
        await tx.delete(index);
      }
      const remaining = await tx.list({ prefix: "expires:", limit: 1 });
      const next = remaining.values().next().value;
      return { ok: true, removed, nextAlarm: next ? Math.max(this.now() + MINUTE, next.expiresAt) : null };
    });
  }
}

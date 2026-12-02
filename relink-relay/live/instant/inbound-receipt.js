// A receiver acknowledges the provider's original id only after the work or the
// downstream acknowledgement has completed. No message body is kept here.
const localPending = new WeakMap();
const LEASE_MS = 10 * 60_000;
export async function receiveOnce(env, key, ttl, work) {
  if (!key) return checked(await work());
  const kv = env.RL;
  if (await kv.get(key) === "1") return;
  // Production and staging have RATE. Its SQLite shard serializes claims for
  // the same event across Workers. Local harnesses without RATE share one isolate.
  let store, pending;
  const token = crypto.randomUUID();
  if (env.RATE) {
    let hash = 0;
    for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    store = env.RATE.get(env.RATE.idFromName(`im-receipt-${hash % 64}`), { locationHint: "enam" });
    const state = await store.claimInbound(key, token, LEASE_MS);
    if (state === "done") return;
    if (state === "busy") throw Error("inbound event in progress");
  } else {
    pending = localPending.get(kv);
    if (!pending) localPending.set(kv, pending = new Set());
    if (pending.has(key)) throw Error("inbound event in progress");
    pending.add(key);
  }
  try {
    let result;
    try {
      result = checked(await work());
    } catch (error) {
      if (store) await store.finishInbound(key, token, 0);
      throw error;
    }
    if (store) {
      // An RPC response can be lost after SQLite commits. Retry the same token.
      // If neither response arrives, leave the lease in place instead of clearing it.
      try { await store.finishInbound(key, token, ttl * 1000); }
      catch { await store.finishInbound(key, token, ttl * 1000); }
      await kv.put(key, "1", { expirationTtl: ttl }).catch(() => {});
    } else {
      await kv.put(key, "1", { expirationTtl: ttl });
    }
    return result;
  } finally {
    pending?.delete(key);
  }
}
function checked(result) {
  if (result instanceof Response && !result.ok) throw Error(`forward rejected (${result.status})`);
  return result;
}

// Both statements of a claim execute synchronously on the same Durable Object.
export function initInbound(sql) {
  sql.exec("CREATE TABLE IF NOT EXISTS im_receipts (id TEXT PRIMARY KEY, token TEXT, expires INTEGER NOT NULL)");
  sql.exec("CREATE INDEX IF NOT EXISTS im_receipts_expiry ON im_receipts(expires)");
}
export function claimInbound(sql, key, token, leaseMs, now = Date.now()) {
  sql.exec("DELETE FROM im_receipts WHERE id IN (SELECT id FROM im_receipts WHERE expires <= ? LIMIT 32)", now);
  const prior = sql.exec("SELECT token, expires FROM im_receipts WHERE id = ?", key).toArray()[0];
  if (prior && prior.expires > now) return prior.token ? "busy" : "done";
  sql.exec("INSERT OR REPLACE INTO im_receipts VALUES (?, ?, ?)", key, token, now + leaseMs);
  return "claimed";
}
export function finishInbound(sql, key, token, ttlMs, now = Date.now()) {
  if (!ttlMs) { sql.exec("DELETE FROM im_receipts WHERE id = ? AND token = ?", key, token); return; }
  const updated = sql.exec("UPDATE im_receipts SET token = NULL, expires = ? WHERE id = ? AND token = ? RETURNING id", now + ttlMs, key, token).toArray();
  if (updated.length) return;
  const prior = sql.exec("SELECT token FROM im_receipts WHERE id = ?", key).toArray()[0];
  if (prior?.token !== null) throw Error("inbound receipt superseded");
}

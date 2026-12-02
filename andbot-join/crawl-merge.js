import { FIT, fits } from "./pics.js";
import { bindInviteeHandle } from "../relink-onepager/neurips-contacts/invitee-handle.js";

export const crawlPersonId = (id) => typeof id === "string" && /^(?:p\d{1,24}|a[a-f\d]{1,24}|h[a-z0-9][a-z0-9-]{1,29})$/.test(id);
export const crawlMergeConfigured = (env) => !!(env.PRIV && env.CRAWL && env.RELAY && env.OPS_KEY);

// The run each platform is taken from: its latest run with an ok status at the cutoff, else its latest run. Platforms
// are read in separate runs (11-29 homepage, GitHub, Bluesky, HF on staging; 11-30 X on production), so one run per
// person would drop the others (11-30: for the 31 people read on X, 294 of 494 texts).
const latestRuns = `SELECT platform, run_id, state FROM (
  SELECT platform, run_id, state, ROW_NUMBER() OVER (PARTITION BY platform ORDER BY state = 'ok' DESC, at DESC, run_id DESC) AS rn
  FROM person_social_status WHERE person_id = ?1 AND (?2 IS NULL OR at <= ?2)) WHERE rn = 1`;
const AVATAR_ORDER = ["homepage", "linkedin", "github", "x", "bluesky", "huggingface"];

async function manifest(db, personId, cutoff) {
  const [text, images, status] = await db.batch([
    db.prepare(`SELECT t.source_id, t.text_ref, t.sha256, t.url, t.platform, t.kind FROM person_social_text t
      JOIN (${latestRuns}) r ON r.platform = t.platform AND r.run_id = t.run_id
      WHERE t.person_id = ?1 AND (?2 IS NULL OR t.fetched_at <= ?2)
      ORDER BY t.source_id`).bind(personId, cutoff),
    db.prepare(`SELECT i.sha256, i.r2_key, i.mime, i.url, i.platform, i.w, i.h, i.is_primary FROM person_social_image i
      JOIN (${latestRuns}) r ON r.platform = i.platform AND r.run_id = i.run_id
      WHERE i.person_id = ?1 AND (?2 IS NULL OR i.fetched_at <= ?2)
      ORDER BY i.is_primary DESC, i.sha256`).bind(personId, cutoff),
    db.prepare(`SELECT run_id FROM (${latestRuns}) WHERE state = 'ok' ORDER BY run_id LIMIT 1`).bind(personId, cutoff),
  ]);
  if (!text.results.length && !images.results.length && !status.results.length) return null;
  // each run marks its own preferred avatar: keep one, by the platform order the crawl uses
  const rank = (row) => { const i = AVATAR_ORDER.indexOf(row.platform); return i < 0 ? AVATAR_ORDER.length : i; };
  const primary = images.results.filter((row) => row.is_primary).sort((a, b) => rank(a) - rank(b) || String(a.sha256).localeCompare(String(b.sha256)))[0];
  for (const row of images.results) row.is_primary = row === primary ? 1 : 0;
  images.results.sort((a, b) => b.is_primary - a.is_primary || String(a.sha256).localeCompare(String(b.sha256)));
  return { personId, text: text.results, images: images.results, ...(status.results[0] ? { runId: status.results[0].run_id } : {}) };
}

const hexHash = async (bytes) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
const fromBytes = (bytes) => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

const permanentErrors = new Set(["missing_object", "object_changed", "invalid_text"]);

async function checkedBytes(bucket, key, hash) {
  const object = key && await bucket.get(key);
  if (!object) throw new Error("missing_object");
  const bytes = new Uint8Array(await object.arrayBuffer());
  if (await hexHash(bytes) !== hash) throw new Error("object_changed");
  return bytes;
}

async function relay(env, path, body, type = "application/json", headers = {}) {
  const response = await env.RELAY.fetch(new Request(`https://relay${path}`, {
    method: "POST", headers: { "x-relay-key": env.OPS_KEY, "content-type": type, ...headers },
    body: type === "application/json" ? JSON.stringify(body) : body,
  }));
  if (!response.ok) throw new Error("relay_write_failed");
  const result = await response.json();
  if (!result || result.error) throw new Error("relay_write_failed");
  return result;
}

async function deliverImage(env, handle, row, shrinkPics, pending, done) {
  const bytes = await checkedBytes(env.CRAWL, row.r2_key, row.sha256);
  const resize = pending.filter((kind) => !fits(bytes, kind) || !(row.w > 0 && row.h > 0) || Math.max(row.w, row.h) > FIT[kind].side);
  const jpg = resize.length ? fromBytes(bytes) : "";
  const made = resize.length ? await shrinkPics(env, resize.map((kind) => ({ b64: jpg, mime: row.mime, side: FIT[kind].side, bytes: FIT[kind].bytes, explainFailure: true }))) : [];
  for (const kind of pending) {
    const i = resize.indexOf(kind), image = i < 0 ? { w: row.w, h: row.h } : made[i];
    if (!image) continue; // Browser failures are retryable.
    let output;
    try { output = i < 0 ? bytes : image.jpg && Uint8Array.from(atob(image.jpg), (c) => c.charCodeAt(0)); }
    catch { /* Invalid output from a completed conversion. */ }
    if (!fits(output, kind) || !(image.w > 0 && image.h > 0) || Math.max(image.w, image.h) > FIT[kind].side) {
      await done(kind, "failed");
      continue;
    }
    if (kind === "fig") {
      const result = await relay(env, `/admin/figlib/${handle}`, {
        jpg: fromBytes(output), src: row.url || "", label: row.platform, kind: row.platform,
        w: image.w, h: image.h, crawl_sha256: row.sha256,
      });
      await done(kind, result.dup ? "skipped" : result.rejected ? "rejected" : "added");
    } else {
      const result = await relay(env, `/admin/${kind}/${handle}`, output, "image/jpeg", { "x-if-absent": "1", "x-crawl-sha256": row.sha256 });
      await done(kind, result.skipped ? "skipped" : "added");
    }
  }
}

async function deliverText(env, handle, row, confirmed = false) {
  const bytes = await checkedBytes(env.CRAWL, row.text_ref, row.sha256);
  let text;
  try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { throw new Error("invalid_text"); }
  let tail = "";
  if (row.url) {
    try {
      const url = new URL(row.url);
      tail = url.pathname.split("/").filter(Boolean).at(-1) || url.hostname;
    } catch { /* No usable URL. */ }
  }
  const source = {
    id: row.source_id, sha256: row.sha256, origin: "prebuilt", url: row.url || "", text,
    label: `${row.platform} ${row.kind}${tail ? ` · ${tail.slice(0, 100)}` : ""}`,
  };
  return relay(env, `/admin/sources/${handle}`, { sources: [source], prebuilt: true, ...(confirmed ? { confirmed: true } : {}) });
}

const candidatePrefix = "crawlCandidate:";
const candidateKey = (row) => row.source_id ? `text:${row.source_id}` : `image:${row.sha256}`;
const versionKey = (row) => row.source_id ? `${candidateKey(row)}:${row.sha256}` : candidateKey(row);

export async function crawlCandidates(env, storage) {
  const accepted = await storage.get("crawlAccepted");
  if (!accepted || !crawlMergeConfigured(env)) return [];
  const [snapshot, saved, [text, images]] = await Promise.all([
    storage.get("crawlMergeManifest"),
    storage.list({ prefix: candidatePrefix }),
    env.PRIV.batch([
      env.PRIV.prepare(`SELECT source_id, text_ref, sha256, url, platform, kind, substr(text, 1, 280) AS preview, fetched_at
        FROM person_social_text WHERE person_id = ? AND fetched_at > ? ORDER BY fetched_at DESC, run_id DESC`).bind(accepted.personId, accepted.cutoff),
      env.PRIV.prepare(`SELECT sha256, r2_key, mime, url, platform, kind, w, h, is_primary, fetched_at
        FROM person_social_image WHERE person_id = ? AND fetched_at > ? ORDER BY fetched_at DESC, run_id DESC`).bind(accepted.personId, accepted.cutoff),
    ]),
  ]);
  const known = new Set([...(snapshot?.text || []), ...(snapshot?.images || [])].map(versionKey));
  const rejected = new Set(), versions = new Map();
  for (const row of saved.values()) {
    versions.set(versionKey(row), row);
    if (row.decision === "rejected") rejected.add(candidateKey(row));
  }
  const latest = new Map();
  for (const row of [...text.results, ...images.results, ...saved.values()]) {
    const id = candidateKey(row);
    if (!latest.has(id) || latest.get(id).fetched_at < row.fetched_at) latest.set(id, row);
  }
  const pending = [];
  for (const [id, row] of latest) {
    const version = versionKey(row), previous = versions.get(version);
    if (rejected.has(id) || known.has(version) || previous?.decision === "added") continue;
    const key = candidatePrefix + version;
    if (!saved.has(key) || previous.fetched_at !== row.fetched_at) {
      await storage.put(key, { ...row, discovered_at: previous?.discovered_at || row.fetched_at });
    }
    pending.push({ id, sha256: row.sha256, platform: row.platform, kind: row.kind, url: row.url,
      preview: row.preview || "", discoveredAt: previous?.discovered_at || row.fetched_at });
  }
  return pending.sort((a, b) => b.discoveredAt.localeCompare(a.discoveredAt)).map(({ discoveredAt, ...row }) => row);
}

export async function decideCrawlCandidate(env, storage, handle, { id, sha256, decision }, shrinkPics) {
  if (!/^(?:text:[a-f0-9]{16}|image:[a-f0-9]{64})$/.test(id) || !/^[a-f0-9]{64}$/.test(sha256) || !["add", "reject"].includes(decision)) return { error: "invalid_request" };
  const baseKey = candidatePrefix + id;
  const key = id.startsWith("text:") ? `${baseKey}:${sha256}` : baseKey;
  const target = decision === "add" ? "added" : "rejected";
  const row = await storage.get(key) || (key !== baseKey ? await storage.get(baseKey) : null);
  if (row?.sha256 === sha256 && row.decision === target) return { ok: true };
  const pending = await crawlCandidates(env, storage);
  if (!pending.some((entry) => entry.id === id && entry.sha256 === sha256)) return { error: "candidate_conflict" };
  const current = await storage.get(key);
  if (decision === "add") {
    try {
      if (current.source_id) await deliverText(env, handle, current, true);
      else {
        const kinds = current.is_primary ? ["fig", "avatar", "photo"] : ["fig"];
        const delivered = new Set();
        await deliverImage(env, handle, current, shrinkPics, kinds, (kind, result) => {
          if (result === "failed" || (result === "rejected" && kind === "fig")) throw new Error("figure_rejected");
          delivered.add(kind);
        });
        if (delivered.size !== kinds.length) return { error: "candidate_unavailable" };
      }
    } catch { return { error: "candidate_unavailable" }; }
  }
  await storage.put(key, { ...current, decision: target });
  return { ok: true };
}

// Automatic delivery and operator retries share the same Draft and immutable acceptance cutoff.
export async function mergeCrawl(env, storage, { handle, personId, manual, force, resetProgress }, shrinkPics) {
  if (!crawlMergeConfigured(env)) return { skipped: "unavailable" };
  let snapshot = await storage.get("crawlMergeManifest");
  const linked = await storage.get("crawlAccepted");
  if ((snapshot && snapshot.personId !== personId) || (linked && linked.personId !== personId)) return { error: "person_conflict" };
  const invitee = await env.PRIV.prepare("SELECT accepted_at FROM invitee WHERE invitee_id = ?").bind(personId).first();
  if (!invitee?.accepted_at && force !== true) return { skipped: "not_accepted" };
  if (!await bindInviteeHandle(env.PRIV, personId, handle)) return { error: "person_conflict" };
  if (resetProgress) await storage.delete("crawlMergeProgress");
  if (!manual && !linked && invitee.accepted_at) await storage.put("crawlAccepted", { personId, cutoff: invitee.accepted_at });
  if (!snapshot || (!snapshot.runId && !snapshot.text.length && !snapshot.images.length)) {
    // Empty manifests from older code also need rechecking before they can be treated as complete.
    const current = await manifest(env.PRIV, personId, invitee.accepted_at || null);
    if (!current) return { skipped: "no_material", pending: 1 };
    snapshot = current;
    await storage.put("crawlMergeManifest", snapshot);
  }
  if (!snapshot.text.length && !snapshot.images.length) return { skipped: "no_material" };

  const progress = (await storage.get("crawlMergeProgress")) || {};
  const unfinished = snapshot.text.some((row) => !progress[`text:${row.source_id}`]) || snapshot.images.some((row) =>
    !progress[`fig:${row.sha256}`] || (row.is_primary && (!progress[`avatar:${row.sha256}`] || !progress[`photo:${row.sha256}`])));
  if (unfinished) {
    const ready = await env.RELAY.fetch(new Request(`https://relay/admin/sources/${handle}?crawl_merge=1`, { headers: { "x-relay-key": env.OPS_KEY } }));
    if (!ready.ok || (await ready.json()).crawl_merge !== 1) return { error: "relay_unavailable" };
  }
  const save = async (key, value) => {
    progress[key] = value;
    await storage.put("crawlMergeProgress", progress);
  };
  let pending = 0;
  for (const row of snapshot.text) {
    const key = `text:${row.source_id}`;
    if (progress[key]) continue;
    try {
      const result = await deliverText(env, handle, row);
      await save(key, result.added ? "added" : "skipped");
    } catch (error) {
      if (permanentErrors.has(error.message)) await save(key, "failed");
      else pending++;
    }
  }
  for (const row of snapshot.images) {
    const kinds = row.is_primary ? ["avatar", "photo", "fig"] : ["fig"];
    const key = (kind) => `${kind}:${row.sha256}`;
    const remaining = kinds.filter((kind) => !progress[key(kind)]);
    if (!remaining.length) continue;
    try {
      await deliverImage(env, handle, row, shrinkPics, remaining, (kind, value) => save(key(kind), value));
    } catch (error) {
      if (permanentErrors.has(error.message)) {
        for (const kind of remaining) if (!progress[key(kind)]) await save(key(kind), "failed");
      }
    }
    pending += remaining.filter((kind) => !progress[key(kind)]).length;
  }
  const counts = {};
  for (const [key, value] of Object.entries(progress)) {
    const kind = key.split(":", 1)[0];
    const count = counts[kind] ||= { added: 0, skipped: 0, rejected: 0 };
    count[value] = (count[value] || 0) + 1;
  }
  return { ok: pending === 0, pending, ...counts };
}

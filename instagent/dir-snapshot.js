import { logEvent } from "./observability.js";

const MANIFEST = "dir:full:manifest";
const STATE = "dir-snapshot-state";
const RETIRED = "dir-snapshot-retired:";
const TARGET_BYTES = 2 * 1024 * 1024;
const KV_MAX_BYTES = 25 * 1024 * 1024;
const GRACE_MS = 24 * 60 * 60 * 1000;
const encoder = new TextEncoder();
const chunkName = /^dir:full:chunk:[a-f0-9-]{36}:[0-9]+$/;

function chunkKey(generation, index) {
  return `dir:full:chunk:${generation.id}:${index}`;
}

// Version 1 assigned every key to the generation. Version 2 can point at an
// unchanged immutable chunk from the previous snapshot (and its ancestors).
function chunkKeys(generation) {
  if (!generation) return [];
  if (generation.chunks) return generation.chunks.map(c => c.key);
  return Array.from({ length: generation.parts }, (_, i) => chunkKey(generation, i));
}

function validGeneration(g) {
  if (!g || !/^[a-f0-9-]{36}$/.test(g.id) || !Number.isSafeInteger(g.parts) || !Number.isSafeInteger(g.rows)
    || g.parts < 0 || g.rows < g.parts || (!g.parts && g.rows)) return false;
  if (g.chunks === undefined) return true;
  if (!Array.isArray(g.chunks) || g.chunks.length !== g.parts) return false;
  const keys = new Set();
  let rows = 0;
  for (const c of g.chunks) {
    if (!c || !chunkName.test(c.key) || keys.has(c.key) || !/^[a-f0-9]{64}$/.test(c.hash)
      || !Number.isSafeInteger(c.rows) || c.rows < 1 || typeof c.first !== "string" || typeof c.last !== "string") return false;
    keys.add(c.key);
    rows += c.rows;
  }
  return rows === g.rows;
}

async function readManifest(kv) {
  const m = await kv.get(MANIFEST, "json");
  if (m == null) return null;
  if (![1, 2].includes(m.version) || !validGeneration(m.current)
    || (m.version === 2) !== Array.isArray(m.current.chunks) || (m.previous !== null && !validGeneration(m.previous))) {
    throw new Error("invalid directory snapshot manifest");
  }
  return m;
}

async function readGeneration(kv, generation) {
  const rows = [];
  for (let i = 0; i < generation.parts; i++) {
    const descriptor = generation.chunks?.[i];
    const part = await kv.get(descriptor?.key ?? chunkKey(generation, i), "json");
    if (!Array.isArray(part) || !part.length || rows.length + part.length > generation.rows
      || (descriptor && part.length !== descriptor.rows)) {
      throw new Error("directory snapshot chunk unavailable");
    }
    for (const row of part) rows.push(row);
  }
  if (rows.length !== generation.rows) throw new Error("incomplete directory snapshot");
  return rows;
}

async function readLegacy(kv) {
  const rows = await kv.get("dir:full", "json");
  if (rows != null && !Array.isArray(rows)) throw new Error("invalid legacy directory");
  return rows ?? null;
}

export async function readDirectorySnapshot(env) {
  const kv = env.RL;
  const m = await readManifest(kv);
  if (!m) return readLegacy(kv);
  try {
    return await readGeneration(kv, m.current);
  } catch {
    // KV can expose the new manifest before all its chunks reach this location.
    logEvent("directory.snapshot.fallback", { reason: "current_unavailable", variant: m.previous ? "previous" : "legacy" }, "warn");
    if (m.previous) return readGeneration(kv, m.previous);
    const legacy = await readLegacy(kv);
    if (legacy === null) throw new Error("directory snapshot fallback unavailable");
    return legacy;
  }
}

// A read-only caller may serve the previous complete snapshot. Using it to seed
// the registry would let the next write permanently replace newer rows.
export async function readDirectorySeed(st, env) {
  const local = await st.get(STATE);
  return readCurrentDirectorySnapshot(env.RL, local?.pending || local?.head);
}

// Writers (registry seeding and offline index backfills) need the complete current generation.
export async function readCurrentDirectorySnapshot(kv, knownManifest) {
  const m = knownManifest ?? await readManifest(kv);
  return m ? readGeneration(kv, m.current) : readLegacy(kv);
}

// Keep the old boundaries anchored to the directory's display order. Upserting
// a handle moves it to the end; both neighbours identify an old boundary, so
// that moving either one leaves all later boundaries in place.
function previousBoundaries(rows, previousChunks) {
  const boundaries = new Set();
  if (!previousChunks?.length) return boundaries;
  const positions = new Map(rows.map((row, i) => [row.handle, i]));
  for (let i = 1; i < previousChunks.length; i++) {
    const left = positions.get(previousChunks[i - 1].last);
    const right = positions.get(previousChunks[i].first);
    const boundary = Math.min(left === undefined ? Infinity : left + 1, right ?? Infinity);
    if (boundary > 0 && boundary < rows.length) boundaries.add(boundary);
  }
  return boundaries;
}

// Only split within each surviving group. UTF-8 bytes include commas and
// brackets; a large individual row can still occupy one KV value on its own.
function chunkEnds(rows, previousChunks) {
  const boundaries = previousBoundaries(rows, previousChunks);
  const ends = [];
  let bytes = 2, start = 0;
  for (let i = 0; i < rows.length; i++) {
    const size = encoder.encode(JSON.stringify(rows[i])).byteLength;
    if (size + 2 > KV_MAX_BYTES) throw new Error("directory row exceeds KV value limit");
    if (i > start && (boundaries.has(i) || bytes + 1 + size > TARGET_BYTES)) {
      ends.push(i);
      start = i;
      bytes = 2;
    }
    bytes += size + (i > start ? 1 : 0);
  }
  if (start < rows.length) ends.push(rows.length);
  return ends;
}

async function hashChunk(rows, start, end) {
  const bytes = encoder.encode(JSON.stringify(rows.slice(start, end)));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
}

async function planPublication(rows, previous, version) {
  const oldChunks = version === 2 ? previous?.chunks : undefined;
  const ends = chunkEnds(rows, oldChunks);
  const current = { id: crypto.randomUUID(), parts: ends.length, rows: rows.length };
  const uploads = [];
  if (version === 2) current.chunks = [];
  // Reuse only keys that are still reachable from the directly preceding
  // snapshot. A retired key can never be reintroduced under another manifest.
  const byHash = new Map(oldChunks?.map(c => [c.hash, c]));
  let start = 0;
  for (const end of ends) {
    const hash = version === 2 ? await hashChunk(rows, start, end) : null;
    let descriptor = byHash.get(hash);
    if (!descriptor) {
      const key = chunkKey(current, uploads.length);
      uploads.push({ key, start, end });
      descriptor = { key, hash, rows: end - start, first: rows[start].handle, last: rows[end - 1].handle };
    }
    if (version === 2) current.chunks.push(descriptor);
    start = end;
  }
  return { current, uploads };
}

function publishListing(kv, rows) {
  const light = rows.map(({ vec, v8, vs, l8, ls, lk, ...rest }) => rest);
  return kv.put("dir", JSON.stringify(light));
}

// Only the serialized registry writer owns these records. It retires an old
// chunk in the same storage operation that drops its last reference.
async function saveState(st, state, retired) {
  const records = { [STATE]: state };
  if (retired) {
    const at = Date.now();
    records[`${RETIRED}${at}:${crypto.randomUUID()}`] = { at, ...retired, next: 0 };
  }
  await st.put(records);
  return state;
}

function confirmPending(st, state) {
  const head = state.pending;
  const previous = state.head?.previous;
  // During the readers-first rollout a v1 writer must still understand the
  // cleanup journal if it resumes ownership before v2 is enabled.
  if (head.version === 1) return saveState(st, { head }, previous && { generation: previous });
  const live = new Set([...chunkKeys(head.current), ...chunkKeys(head.previous)]);
  const keys = chunkKeys(previous).filter(key => !live.has(key));
  return saveState(st, { head }, keys.length ? { keys } : null);
}

async function collectRetired(st, kv) {
  const items = await st.list({ prefix: RETIRED, limit: 2 });
  let budget = 40;
  for (const [key, item] of items) {
    if (Date.now() - item.at < GRACE_MS) break;
    const keys = item.keys ?? chunkKeys(item.generation); // Old generation-wide cleanup records.
    let i = item.next;
    while (i < keys.length && budget > 0) {
      await kv.delete(keys[i++]);
      budget--;
    }
    if (i === keys.length) await st.delete(key);
    else await st.put(key, { ...item, next: i });
    if (!budget) break;
  }
}

export async function publishDirectorySnapshot(st, env, rows) {
  const kv = env.RL;
  let state = await st.get(STATE);
  const enabled = Boolean(state) || env.DIR_CHUNK_PUBLISH === "on";
  // Existing v1 writers can stay in v1 with the flag off until all readers
  // understand v2. Once a v2 manifest is committed or pending, stick to v2.
  const version = env.DIR_CHUNK_PUBLISH === "on" ? 2
    : state?.pending?.version ?? state?.head?.version ?? state?.writing?.version ?? 1;
  logEvent("feature.evaluated", {
    flag: "DIR_CHUNK_PUBLISH", enabled, variant: enabled ? `chunks_v${version}` : "legacy",
    provider: state && env.DIR_CHUNK_PUBLISH !== "on" ? "registry" : "environment",
  });
  if (!state && await readManifest(kv)) throw new Error("directory snapshot registry state missing");
  if (!enabled) {
    await kv.put("dir:full", JSON.stringify(rows));
    await publishListing(kv, rows);
    return;
  }
  if (state?.pending) {
    // The write may have succeeded before its acknowledgement was lost. If
    // this location still sees the old manifest, replay the exact same value.
    const visible = await readManifest(kv);
    if (visible?.current.id !== state.pending.current.id) {
      await kv.put(MANIFEST, JSON.stringify(state.pending));
      // KV allows one write per key per second. This invocation will also
      // publish the new edit, which can be ready almost immediately.
      await new Promise(resolve => setTimeout(resolve, 1050));
    }
    state = await confirmPending(st, state);
  }
  if (state?.writing) state = await saveState(st, { head: state.head }, { generation: state.writing });
  const head = state?.head ?? null;
  const { current, uploads } = await planPublication(rows, head?.current, version);
  if (!validGeneration(current)) throw new Error("directory rows produced an invalid snapshot");
  const same = head?.version === 2 && !uploads.length && current.parts === head.current.parts
    && current.chunks.every((chunk, i) => chunk.key === head.current.chunks[i].key);
  // Only newly allocated keys belong to an interrupted upload. Old snapshots
  // continue to reference the chunks we reused, including on failed attempts.
  if (!same) {
    await saveState(st, { head, writing: { id: current.id, parts: uploads.length, version } });
    for (const { key, start, end } of uploads) {
      await kv.put(key, JSON.stringify(rows.slice(start, end)));
    }
  }
  await publishListing(kv, rows);
  // Advancing an identical snapshot would evict the last distinct fallback.
  if (!same) {
    state = await saveState(st, { head, pending: { version, current, previous: head?.current ?? null } });
    await kv.put(MANIFEST, JSON.stringify(state.pending));
    await confirmPending(st, state);
  }
  try {
    await collectRetired(st, kv);
  } catch {
    // The publication is already committed. Cleanup retries on a later edit.
    logEvent("directory.snapshot.cleanup_failed", { reason: "storage_unavailable" }, "warn");
  }
}

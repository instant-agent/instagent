// The people index (11-26, the user: "你每个人的每一类维度，都要能indexing到。你看看我在i.and.bot怎么做我的的"; plan:
// ~/Desktop/NeurIPS 2026/people-index-plan.html). One item per (person, dimension, thing) that their own material states,
// made by context's extraction: {dim, text, quote, url, src_kind, visibility, date}. Items live in a Vectorize index
// (env.PEOPLE_VEC, one vector each, metadata handle/dim/vis) and a D1 table with an FTS5 twin (env.PEOPLE_DB) for the
// words side (names, tools, rare terms). A search is facets (from the judge: which dimensions the ask is about, in
// English, with a weight and whether it must hold) searched across everyone, gathered back per person by their best
// item in each facet, reranked, then handed to the picker as today. Off unless both bindings exist and FIND_INDEX says so:
// "on" for everyone, "sims" only for test accounts (AGENTS.md §改动分三类: kind 3 until the user's 上).
import { embedDocs, embedQueries } from "../embedding.js";
import { isQuiet } from "../instant/flags.js";
import { mirrorPerson } from "./person-master.js";

// the dimensions as context's extraction names them (context/person-items.js, 11-26): the neu.rip LoRA card's six (intent,
// interest, taste, skills, tools, repos; the user: "lora里的维度应该明确在里面吧") and the rest, plus place, view and the
// digest's profile; the LoRA card is a view over these same items. status (个人状态, 11-26): conference plans and what they
// recently posted they did (a move, a launch, a new job, a trip), dated; experience: past roles, internships and jobs, with org and
// dates (role is the current one only)
export const DIMS = ["intent", "interest", "taste", "skills", "tools", "repos", "project", "paper", "role", "experience", "stage", "offers", "status", "language", "affinity", "award", "credential", "avoid", "place", "view", "profile"];
// used only when the ask itself is about them (11-26, the user: "成绩之类我觉得是certificate 吧也不是不可以，但不作为匹配
// 的主要项目。但可以响应query"): a stated score, grade or certificate (TOEFL 112, GPA 3.9) never lifts anyone in a search
// that did not ask for it, and is never shown there; as context/person-items.js QUERY_ONLY_DIMS
export const QUERY_ONLY_DIMS = ["credential"];
// quiet (11-26, the user: "red flag 确实我是想加的，就是不太接受的东西，但我又不想那么强调"): what someone says they do not want
// (no recruiters, not taking interns). Never shown or quoted, never lifts anyone or matches an ask; the picker alone gets
// it as a private line and decides whether this ask runs into it. As context/person-items.js QUIET_DIMS
export const QUIET_DIMS = ["avoid"];
export const PI = { STATUS_FRESH_DAYS: 30, STATUS_HALF_DAYS: 90, STATUS_FLOOR: 0.5, TOPK: 100, KW_BONUS: 0.05, KW_MAX: 0.15, MUST_MIN: 0.4, MUST_SURE: 0.55, RR_MIN: 0.05, RERANK_N: 100, RERANK_MODEL: "@cf/baai/bge-reranker-base", SHOW_ITEMS: 4 };

// Keep only opaque IDs until Vectorize accepts their deletion. A live row keeps its
// existing ID (including legacy content hashes); re-adding withdrawn material gets a new ID.
const DELETE_QUEUE = "CREATE TABLE IF NOT EXISTS people_vector_deletes (handle TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (handle, id))";

// A new incarnation gets a fresh token even if the full withdrawal removed all
// bookkeeping for this handle. An older import cannot match the token again.
const WITHDRAWALS = "CREATE TABLE IF NOT EXISTS people_withdrawals (handle TEXT PRIMARY KEY, revision TEXT, cleanup TEXT)";
const OPEN_REVISION = "INSERT INTO people_withdrawals (handle, revision) VALUES (?, lower(hex(randomblob(16)))) ON CONFLICT(handle) DO UPDATE SET revision = excluded.revision WHERE revision IS NULL";
const REVISION = "(SELECT revision FROM people_withdrawals WHERE handle = ?)";
const CLEANUP = "COALESCE((SELECT cleanup FROM people_withdrawals WHERE handle = ?), '')";
const FORGET_WITHDRAWAL = "DELETE FROM people_withdrawals WHERE handle = ? AND revision IS NULL AND NOT EXISTS (SELECT 1 FROM people_vector_deletes WHERE handle = ?)";
const CONTENT_INDEX = "CREATE INDEX IF NOT EXISTS people_items_content ON people_items(handle, dim, text)";
// Only an explicit membership decision changes this token. Overlapping imports
// can still each publish their own status with their snapshot.
const MEMBERSHIP = "CREATE TABLE IF NOT EXISTS people_membership_revisions (handle TEXT PRIMARY KEY, revision TEXT NOT NULL)";
const MEMBERSHIP_REVISION = "(SELECT revision FROM people_membership_revisions WHERE handle = ?)";
const MOVES = "CREATE TABLE IF NOT EXISTS people_vector_moves (handle TEXT NOT NULL, id TEXT NOT NULL, revision TEXT NOT NULL, active INTEGER NOT NULL, force_write INTEGER NOT NULL DEFAULT 0, next_try INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(handle, id))";
const DUE_MOVES = "CREATE INDEX IF NOT EXISTS people_vector_moves_due ON people_vector_moves(next_try)";
export class PeopleInputError extends Error {}
const initializedBindings = new WeakSet();
async function prepareWrites(db) {
  if (initializedBindings.has(db)) return;
  await db.batch([DELETE_QUEUE, CONTENT_INDEX, WITHDRAWALS, MEMBERSHIP, MOVES, DUE_MOVES].map((sql) => db.prepare(sql)));
  initializedBindings.add(db);
}

export const PEOPLE_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS people_items (id TEXT PRIMARY KEY, handle TEXT NOT NULL, dim TEXT NOT NULL, text TEXT NOT NULL, quote TEXT, url TEXT, src_kind TEXT, visibility TEXT, date TEXT, src_hash TEXT, at INTEGER)",
  DELETE_QUEUE, CONTENT_INDEX, WITHDRAWALS, MEMBERSHIP, MOVES, DUE_MOVES,
  "CREATE INDEX IF NOT EXISTS people_items_handle ON people_items(handle)",
  "CREATE VIRTUAL TABLE IF NOT EXISTS people_items_fts USING fts5(id UNINDEXED, text, quote)",
  // who may be found (11-26, the user: "用户确认进入了才真的使用。不然就算在表里，也有个状态是inactive 是不能被搜索推荐的"):
  // active once they confirmed joining (claimed their bot, or built it themselves); prebuilt and unconfirmed stay inactive
  "CREATE TABLE IF NOT EXISTS people_status (handle TEXT PRIMARY KEY, active INTEGER NOT NULL DEFAULT 0, why TEXT, at INTEGER)",
];
// a person's vectors live in the Vectorize namespace of their status, so a search reads only the active ones
const NS = (on) => (on ? "active" : "inactive");
async function statusOf(db, h) {
  return !!(await db.prepare("SELECT active FROM people_status WHERE handle = ?").bind(h).first())?.active;
}

// Reserve this incarnation before reading sources, including a person's first extraction.
// A full withdrawal can still erase the handle; the next reservation gets a new token.
export async function extractionRevision(db, handle) {
  if (!db) return null;
  const result = await db.batch([db.prepare(WITHDRAWALS), db.prepare(OPEN_REVISION).bind(handle),
    db.prepare(`SELECT ${REVISION} AS revision`).bind(handle)]);
  return result.at(-1).results[0].revision;
}

const moveRows = `SELECT q.handle, q.id, q.revision, q.force_write, i.dim, i.visibility, COALESCE(s.active, 0) AS active
  FROM people_vector_moves q JOIN people_items i ON i.id = q.id AND i.handle = q.handle
  LEFT JOIN people_status s ON s.handle = q.handle`;

async function syncMoves(env, rows) {
  if (!rows.length) return 0;
  const db = env.PEOPLE_DB, vec = env.PEOPLE_VEC;
  const guard = " WHERE handle = ? AND id = ? AND revision = ?";
  const key = (r) => [r.handle, r.id, r.revision];
  // Move attempted rows to the back before I/O, so one failing batch cannot starve other members.
  const next = Date.now() + 60000;
  await db.batch(rows.map((r) => db.prepare("UPDATE people_vector_moves SET next_try = ?" + guard).bind(next, ...key(r))));
  const found = new Map((await vec.getByIds(rows.map((r) => r.id))).map((v) => [v.id, v]));
  const updates = new Map(), acknowledgements = [];
  let moved = 0;
  for (const row of rows) {
    const v = found.get(row.id), namespace = NS(row.active), vis = visOf(row.visibility);
    if (!v?.values?.length) continue;
    if (!row.force_write && v.namespace === namespace && v.metadata?.vis === vis) {
      acknowledgements.push(db.prepare("DELETE FROM people_vector_moves" + guard).bind(...key(row)));
      continue;
    }
    if (!updates.has(row.handle)) updates.set(row.handle, []);
    updates.get(row.handle).push({ id: row.id, values: Array.from(v.values), namespace, metadata: { handle: row.handle, dim: row.dim, vis } });
    // An accepted mutation can still be invisible. Only a subsequent observation retires it.
    if (row.force_write) acknowledgements.push(db.prepare("UPDATE people_vector_moves SET force_write = 0" + guard).bind(...key(row)));
    moved++;
  }
  for (const [handle, vectors] of updates) await upsertLive(db, vec, handle, vectors);
  if (acknowledgements.length) await db.batch(acknowledgements);
  return moved;
}

export async function retryPeopleVectorMoves(env) {
  const db = env.PEOPLE_DB;
  if (!db || !env.PEOPLE_VEC) return;
  // An environment can bind an empty or pre-upgrade index before its first write.
  if (!initializedBindings.has(db) && !await db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'people_vector_moves'").first()) return;
  const { results } = await db.prepare(moveRows + " WHERE q.next_try <= ? ORDER BY q.next_try, q.rowid LIMIT 20").bind(Date.now()).all();
  await syncMoves(env, results);
}
// A claim the contact already held (11-30): Join binds a web contact to the bot it builds before that contact's first
// message (andbot-join identity-proof.js writes ownerc:<h>), so ownerBind saw no new contact and the claim never reached
// setActive: a bot built on the web stayed out of the index. Their message is still the claim, made once, and only for
// a handle that is not active and was not removed. Handles found active are kept per isolate, so a chat costs at most
// one read per handle.
const SEEN_ACTIVE = new Set();
export async function ensureActive(env, handle, why = "claimed") {
  const h = String(handle || "").trim().toLowerCase(), db = env?.PEOPLE_DB;
  if (!h || !db || !env?.PEOPLE_VEC || SEEN_ACTIVE.has(h)) return null;
  // the table not there yet, or the read failing: nothing is decided, the next message tries again
  const row = await db.prepare("SELECT active, why FROM people_status WHERE handle = ?").bind(h).first().catch(() => undefined);
  if (row === undefined) return null;
  if (row?.active) { SEEN_ACTIVE.add(h); return null; }
  if (row?.why === "removed") return null;
  const r = await setActive(env, h, true, why);
  SEEN_ACTIVE.add(h);
  return r;
}
export const seenActiveForTest = SEEN_ACTIVE;

// confirmed (claimed, built by themselves) or not (left, deleted): the status row and the namespace of every vector of theirs
export async function setActive(env, handle, active, why = "") {
  const h = String(handle || "").trim().toLowerCase(), db = env?.PEOPLE_DB, vec = env?.PEOPLE_VEC;
  if (!h || !db || !vec) return null;
  const on = !!active;
  // a claim: their items extracted on the next cron tick (queueJoin), every claim path going through here
  if (on && why === "claimed") await queueJoin(db, h).catch(() => {});
  const revision = crypto.randomUUID();
  await prepareWrites(db);
  await db.batch([
    db.prepare("INSERT INTO people_status (handle, active, why, at) VALUES (?, ?, ?, ?) ON CONFLICT(handle) DO UPDATE SET active = excluded.active, why = excluded.why, at = excluded.at").bind(h, on ? 1 : 0, String(why).slice(0, 40), Date.now()),
    db.prepare("INSERT OR REPLACE INTO people_membership_revisions (handle, revision) VALUES (?, ?)").bind(h, revision),
    db.prepare(`INSERT INTO people_vector_moves (handle, id, revision, active) SELECT handle, id, ?, ? FROM people_items WHERE handle = ?
      ON CONFLICT(handle, id) DO UPDATE SET revision = excluded.revision, active = excluded.active, next_try = 0,
      force_write = (people_vector_moves.active <> excluded.active OR people_vector_moves.force_write)`).bind(revision, +on, h),
  ]);
  let moved = 0, after = "";
  for (;;) {
    const { results } = await db.prepare(moveRows + " WHERE q.handle = ? AND q.revision = ? AND q.id > ? ORDER BY q.id LIMIT 20").bind(h, revision, after).all();
    moved += await syncMoves(env, results);
    if (results.length < 20) break;
    after = results.at(-1).id;
  }
  // the person master follows the confirmation: in on a claim, out when they leave (never fails the status write)
  await mirrorPerson(env, h);
  return { handle: h, active: on, moved };
}

export function indexOn(env, asker = null) {
  if (!env?.PEOPLE_DB || !env.PEOPLE_VEC) return false;
  const v = String(env.FIND_INDEX || "").trim().toLowerCase();
  return v === "on" || (v === "sims" && isQuiet(env, asker));
}
const h8 = (t) => { let h = 5381; for (let i = 0; i < t.length; i++) h = (h * 33 + t.charCodeAt(i)) >>> 0; return h.toString(36).padStart(7, "0"); };
// IDs used by the original writer. Existing rows and their vectors keep this ID.
export const itemId = (handle, dim, text) => `${String(handle).slice(0, 44)}:${dim.slice(0, 8)}:${h8(`${dim}|${text}`)}`;
const visOf = (v) => String(v || "public").split(":")[0];
function clean(it) {
  if (typeof it?.dim !== "string" || typeof it.text !== "string") return null;
  const dim = it.dim.toLowerCase(), text = it.text.replace(/\s+/g, " ").trim().slice(0, 220);
  if (!DIMS.includes(dim) || !text) return null;
  const vis = String(it.visibility || "public");
  return { dim, text, quote: String(it.quote || "").replace(/\s+/g, " ").trim().slice(0, 300), url: String(it.url || "").slice(0, 400), src_kind: String(it.src_kind || "").slice(0, 20), visibility: /^(public|search_only|layer:[\w-]{1,40})$/.test(vis) ? vis : "public", date: String(it.date || "").slice(0, 20), src_hash: String(it.src_hash || "").slice(0, 64) };
}

// Resolve the selection inside the same transaction that journals and removes it.
function removalStatements(db, handle, where, args) {
  const selected = `FROM people_items WHERE ${where}`;
  return [
    db.prepare(`INSERT OR IGNORE INTO people_vector_deletes (handle, id) SELECT handle, id ${selected}`).bind(...args),
    db.prepare(`DELETE FROM people_items_fts WHERE id IN (SELECT id ${selected})`).bind(...args),
    db.prepare(`DELETE ${selected}`).bind(...args),
    db.prepare("DELETE FROM people_vector_moves WHERE handle = ? AND id IN (SELECT id FROM people_vector_deletes WHERE handle = ?)").bind(handle, handle),
  ];
}

async function flushWithdrawals(db, vec, handle) {
  while (true) {
    const { results } = await db.prepare(`SELECT id, ${CLEANUP} AS cleanup FROM people_vector_deletes WHERE handle = ? LIMIT 50`).bind(handle, handle).all();
    if (!results.length) return;
    const ids = results.map((r) => r.id);
    await vec.deleteByIds(ids);
    // An older acknowledgement cannot consume a cleanup scheduled by a late upsert.
    await db.batch([
      db.prepare(`DELETE FROM people_vector_deletes WHERE handle = ? AND id IN (${ids.map(() => "?").join(",")}) AND ${CLEANUP} = ?`).bind(handle, ...ids, handle, results[0].cleanup),
      db.prepare(FORGET_WITHDRAWAL).bind(handle, handle),
    ]);
  }
}

// A withdrawal can finish while a write to Vectorize is in flight. Reconcile the
// accepted IDs against D1, and journal a second deletion if the old writer landed last.
async function upsertLive(db, vec, handle, vectors) {
  let pending = vectors;
  for (let attempt = 0; pending.length && attempt < 4; attempt++) {
    await vec.upsert(pending);
    const ids = pending.map((v) => v.id);
    const slots = ids.map(() => "?").join(",");
    const { results } = await db.prepare(`SELECT i.id, i.dim, i.visibility, COALESCE(s.active, 0) AS active
      FROM people_items i LEFT JOIN people_status s ON i.handle = s.handle
      WHERE i.handle = ? AND i.id IN (${slots})`).bind(handle, ...ids).all();
    const live = new Map(results.map((r) => [r.id, r]));
    const retired = ids.filter((id) => !live.has(id));
    if (retired.length) {
      await prepareWrites(db);
      await db.batch([
        db.prepare("INSERT INTO people_withdrawals (handle, cleanup) VALUES (?, lower(hex(randomblob(16)))) ON CONFLICT(handle) DO UPDATE SET cleanup = excluded.cleanup").bind(handle),
        ...retired.map((id) => db.prepare("INSERT OR IGNORE INTO people_vector_deletes (handle, id) VALUES (?, ?)").bind(handle, id)),
      ]);
      await flushWithdrawals(db, vec, handle);
    }
    const corrections = [];
    for (const vector of pending) {
      const row = live.get(vector.id);
      if (!row) continue;
      const namespace = NS(row.active), vis = visOf(row.visibility);
      if (vector.namespace !== namespace || vector.metadata?.vis !== vis) {
        corrections.push({ ...vector, namespace, metadata: { handle, dim: row.dim, vis } });
      }
    }
    pending = corrections;
  }
  if (pending.length) throw new Error("People index changed repeatedly during vector update; retry");
}

const itemKey = (r) => JSON.stringify([r.dim, r.text]);

// Finish every model call before replacing the D1 snapshot. A live row may
// already exist without a readable vector after an interrupted earlier import.
async function prepareVectors(vec, rows, old, embed) {
  const oldIds = new Map(old.map((r) => [itemKey(r), r.id]));
  const existing = rows.filter((r) => oldIds.has(itemKey(r)));
  const prepared = new Map();
  for (let i = 0; i < existing.length; i += 20) {
    const part = existing.slice(i, i + 20);
    const stored = new Map((await vec.getByIds(part.map((r) => oldIds.get(itemKey(r))))).map((v) => [v.id, v]));
    for (const row of part) {
      const key = itemKey(row), v = stored.get(oldIds.get(key));
      if (v?.values?.length) prepared.set(key, { id: v.id, values: Float32Array.from(v.values) });
    }
  }
  const missing = rows.filter((r) => !prepared.has(itemKey(r)));
  for (let i = 0; i < missing.length; i += 100) {
    const part = missing.slice(i, i + 100), vectors = await embed(part.map((r) => `${r.dim}: ${r.text}`));
    if (vectors.length !== part.length || vectors.some((v) => !v?.length)) throw new Error("incomplete item embeddings");
    part.forEach((r, j) => prepared.set(itemKey(r), { values: Float32Array.from(vectors[j]) }));
  }
  return { prepared, embedded: missing.length };
}

// One D1 transaction replaces the snapshot. The revision check applies to every
// mutation, so a withdrawal that won during embedding leaves both tables untouched.
async function storeItems(db, handle, rows, { at, snapshot, keepOwn, active }) {
  const current = `${REVISION} = ?`;
  const guard = [handle, snapshot.revision];
  const keys = JSON.stringify(rows.map((r) => [r.dim, r.text]));
  const absent = `handle = ? AND (? = 0 OR COALESCE(src_kind, '') <> 'own_words')
    AND (dim, text) NOT IN (SELECT value ->> '$[0]', value ->> '$[1]' FROM json_each(?)) AND ${current}`;
  const statements = removalStatements(db, handle, absent, [handle, +keepOwn, keys, ...guard]);
  for (let i = 0; i < rows.length; i += 50) {
    statements.push(db.prepare(`INSERT OR REPLACE INTO people_items (id, handle, dim, text, quote, url, src_kind, visibility, date, src_hash, at)
      SELECT COALESCE(old.id, lower(hex(randomblob(16)))), ?, j.value ->> '$.dim', j.value ->> '$.text',
        j.value ->> '$.quote', j.value ->> '$.url', j.value ->> '$.src_kind', j.value ->> '$.visibility',
        j.value ->> '$.date', j.value ->> '$.src_hash', ?
      FROM json_each(?) j LEFT JOIN people_items old
        ON old.handle = ? AND old.dim = (j.value ->> '$.dim') AND old.text = (j.value ->> '$.text')
      WHERE ${current} AND (? = 0 OR COALESCE(old.src_kind, '') <> 'own_words' OR (j.value ->> '$.src_kind') = 'own_words')`)
      .bind(handle, at, JSON.stringify(rows.slice(i, i + 50)), handle, ...guard, +keepOwn));
  }
  // Commit eligibility with the new material. A status decision made while we
  // were embedding takes precedence over the value observed by the importer.
  if (active !== undefined) {
    statements.push(db.prepare(`INSERT INTO people_status (handle, active, why, at)
      SELECT ?, ?, 'write', ? WHERE ${current} AND ${MEMBERSHIP_REVISION} IS ?
      ON CONFLICT(handle) DO UPDATE SET active = excluded.active, at = excluded.at`)
      .bind(handle, active ? 1 : 0, at, ...guard, handle, snapshot.membership));
  }
  statements.push(
    db.prepare(`DELETE FROM people_items_fts WHERE id IN (SELECT id FROM people_items WHERE handle = ?) AND ${current}`).bind(handle, ...guard),
    db.prepare(`INSERT INTO people_items_fts (id, text, quote) SELECT id, text, CASE WHEN visibility = 'search_only' THEN '' ELSE quote END
      FROM people_items WHERE handle = ? AND ${current}`).bind(handle, ...guard),
    db.prepare(`SELECT ${REVISION} AS revision, COALESCE((SELECT active FROM people_status WHERE handle = ?), 0) AS active`).bind(handle, handle),
  );
  const result = await db.batch(statements);
  const committed = result.at(-1).results[0];
  if (committed.revision !== snapshot.revision) throw new Error("Material was withdrawn during indexing; refresh the source before retrying");
  return { removed: result[2].meta.changes, on: !!committed.active };
}

// One person's items replace their previous extraction; their own words survive refreshes.
// people to extract when they join (11-27, the user: no bulk extraction; each person is extracted when they confirm or
// claim): a claim queues the handle, the cron (every minute on production, five on staging) extracts and writes them
// active, a failure is tried again on later ticks up to JOIN_TRIES times. Until then they are found as before (directory
// vectors), only the index lacks them.
export const JOIN_TRIES = 5;
const PENDING = "CREATE TABLE IF NOT EXISTS people_pending (handle TEXT PRIMARY KEY, at INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, error TEXT)";
export async function queueJoin(db, handle) {
  const h = String(handle || "").trim().toLowerCase();
  if (!h) return;
  await db.batch([db.prepare(PENDING), db.prepare("INSERT INTO people_pending (handle, at) VALUES (?, ?) ON CONFLICT(handle) DO UPDATE SET at = excluded.at, tries = 0, error = NULL").bind(h, Date.now())]);
}
export async function joinsDue(db, limit = 6) {
  await db.prepare(PENDING).run();
  return (await db.prepare("SELECT handle, tries FROM people_pending WHERE tries < ? ORDER BY at LIMIT ?").bind(JOIN_TRIES, limit).all()).results;
}
export async function joinDone(db, handle, error = null) {
  if (!error) return db.prepare("DELETE FROM people_pending WHERE handle = ?").bind(handle).run();
  return db.prepare("UPDATE people_pending SET tries = tries + 1, error = ? WHERE handle = ?").bind(String(error).slice(0, 300), handle).run();
}
export async function writePerson(env, handle, items, { embed = (t) => embedDocs(env, t), keepOwn = true, active, checkOwner = false, sourceRevision } = {}) {
  const h = typeof handle === "string" && handle.trim().toLowerCase();
  if (!h) throw new PeopleInputError("handle required");
  if (!Array.isArray(items)) throw new PeopleInputError("items must be an array");
  const input = new Map();
  for (const item of items) {
    const row = clean(item);
    if (!row) continue;
    const key = itemKey(row);
    if (!input.has(key)) input.set(key, row);
  }
  if (items.length && !input.size) throw new PeopleInputError("items contain no usable entries");
  const db = env.PEOPLE_DB, vec = env.PEOPLE_VEC, at = Date.now();
  await prepareWrites(db);
  const begin = await db.batch([
    ...(sourceRevision === undefined ? [db.prepare(OPEN_REVISION).bind(h)] : []),
    db.prepare(`SELECT ${REVISION} AS revision, ${MEMBERSHIP_REVISION} AS membership,
      (SELECT why FROM people_status WHERE handle = ?) AS reason`).bind(h, h, h),
  ]);
  const snapshot = begin.at(-1).results[0];
  if (sourceRevision !== undefined && (!sourceRevision || sourceRevision !== snapshot.revision)) {
    throw new PeopleInputError("Extraction revision is missing or was withdrawn; extract the sources again");
  }
  // Owner KV seeds eligibility until the directory records a claim or removal.
  // Older profiles already record those decisions in the status reason.
  if (checkOwner && active === undefined && !snapshot.membership && (!snapshot.reason || snapshot.reason === "write")) {
    active = !!await env.RL.get(`ownerc:${h}`);
  }
  const old = (await db.prepare("SELECT id, dim, text, src_kind FROM people_items WHERE handle = ?").bind(h).all()).results;
  const kept = old.filter((r) => keepOwn && r.src_kind === "own_words");
  const rows = [...input.values()];
  const retained = checkOwner || active !== undefined ? kept.filter((r) => !input.has(itemKey(r))) : [];
  const { prepared, embedded } = await prepareVectors(vec, [...rows, ...retained], old, embed);
  const { removed, on } = await storeItems(db, h, rows, { at, snapshot, keepOwn, active });
  // Re-read the authoritative IDs. Another import may already have inserted the same item.
  const live = (await db.prepare("SELECT id, dim, text, visibility FROM people_items WHERE handle = ?").bind(h).all()).results;
  const indexed = live.filter((r) => prepared.has(itemKey(r)));
  for (let i = 0; i < indexed.length; i += 20) {
    const part = indexed.slice(i, i + 20);
    // Another writer may have moved a previously readable vector since preflight.
    const check = part.filter((r) => prepared.get(itemKey(r)).id === r.id);
    const current = check.length ? await vec.getByIds(check.map((r) => r.id)) : [];
    const stored = new Map(current.map((v) => [v.id, v]));
    const updates = [];
    for (const row of part) {
      const key = itemKey(row), v = prepared.get(key), vis = visOf(row.visibility);
      prepared.delete(key);
      const existing = stored.get(row.id);
      if (existing?.values?.length && existing.metadata?.vis === vis && existing.namespace === NS(on)) continue;
      updates.push({ id: row.id, values: Array.from(v.values),
        metadata: { handle: h, dim: row.dim, vis }, namespace: NS(on) });
    }
    if (updates.length) await upsertLive(db, vec, h, updates);
  }
  await flushWithdrawals(db, vec, h);
  await mirrorPerson(env, h);   // the person master table follows (staging; never fails the write)
  return { handle: h, active: await statusOf(db, h), items: rows.length, embedded, removed, kept_own: kept.length };
}

export async function dropPersonItems(env, handle, filter = {}) {
  const h = typeof handle === "string" && handle.trim().toLowerCase(), db = env.PEOPLE_DB;
  if (!h) throw new PeopleInputError("handle required");
  if (!filter || typeof filter !== "object" || Array.isArray(filter) || Object.keys(filter).some((key) => !["handle", "urls", "dims"].includes(key))) {
    throw new PeopleInputError("withdrawal filters support only urls and dims");
  }
  const { urls = [], dims = [] } = filter;
  if (![urls, dims].every((list) => Array.isArray(list) && list.every((v) => typeof v === "string" && v.trim()))) {
    throw new PeopleInputError("urls and dims must be arrays of nonempty strings");
  }
  await prepareWrites(db);
  const all = !urls.length && !dims.length;
  const scope = all ? "handle = ?" : "handle = ? AND (url IN (SELECT value FROM json_each(?)) OR dim IN (SELECT value FROM json_each(?)))";
  const args = all ? [h] : [h, JSON.stringify(urls), JSON.stringify(dims)];
  const statements = removalStatements(db, h, scope, args);
  if (all) {
    statements.push(db.prepare("UPDATE people_withdrawals SET revision = NULL WHERE handle = ?").bind(h),
      db.prepare("DELETE FROM people_status WHERE handle = ?").bind(h),
      db.prepare("DELETE FROM people_membership_revisions WHERE handle = ?").bind(h), db.prepare(FORGET_WITHDRAWAL).bind(h, h));
  } else {
    statements.push(db.prepare("UPDATE people_withdrawals SET revision = lower(hex(randomblob(16))) WHERE handle = ? AND revision IS NOT NULL").bind(h));
  }
  const result = await db.batch(statements);
  await flushWithdrawals(db, env.PEOPLE_VEC, h);
  await mirrorPerson(env, h);
  return { handle: h, removed: result[2].meta.changes };
}

// whether this asker may use an item: public always; CV (search_only) to rank, never to quote; a member's own layer only
// where their grant to this asker opens it (scope.js grants: level all, or that kind listed)
export function itemUse(row, grant) {
  const v = String(row.visibility || "public");
  if (v === "public") return "quote";
  if (v === "search_only") return "rank";
  const layer = v.slice(6), g = grant || { level: "all" };
  return g.level === "all" || (g.kinds || []).includes(layer) ? "quote" : null;
}
// a status item counts by how recent it is: a plan ahead or anything in the last 30 days in full, then halving every 90
// days down to half; undated ones in full (an old move or job is still true, just not news)
export function statusWeight(date, now = Date.now()) {
  const t = Date.parse(String(date || "").length === 7 ? `${date}-15` : String(date || ""));
  if (!Number.isFinite(t)) return 1;
  const age = (now - t) / 864e5 - PI.STATUS_FRESH_DAYS;
  return age <= 0 ? 1 : Math.max(PI.STATUS_FLOOR, 0.5 ** (age / PI.STATUS_HALF_DAYS));
}
const ftsQuery = (kws) => kws.map((k) => String(k || "").replace(/["*^:()]/g, " ").trim()).filter((k) => k.length >= 2).slice(0, 8).map((k) => `"${k}"`).join(" OR ");

// facets [{dims, text, weight, must}], keywords [..]; pool: the handles this asker can reach (null: everyone); grants:
// scope.js grants by handle. Returns people ranked, each with their best item per facet and the items to show.
// all: inactive people too (the eval's compare, admin only); otherwise only the active are ever found
export async function searchPeople(env, { query = "", facets = [], keywords = [], pool = null, grants = null, all = false }, { embedQ = (t) => embedQueries(env, t) } = {}) {
  const fs = (facets || []).map((f) => ({ dims: (Array.isArray(f.dims) ? f.dims : [f.dims]).map((d) => String(d || "").toLowerCase()).filter((d) => DIMS.includes(d) && !QUIET_DIMS.includes(d)), text: String(f.text || "").trim().slice(0, 300), w: Math.max(0, Math.min(1, +f.weight || 1)), must: !!f.must })).filter((f) => f.dims.length && f.text);
  if (!fs.length) return null;
  const t0 = Date.now(), db = env.PEOPLE_DB, vec = env.PEOPLE_VEC;
  const kq = ftsQuery(keywords || []);
  const [qv, kw] = await Promise.all([embedQ(fs.map((f) => f.text)), kq ? db.prepare("SELECT id FROM people_items_fts WHERE people_items_fts MATCH ? LIMIT 200").bind(kq).all().then((r) => r.results.map((x) => x.id), () => []) : []]);
  const hits = await Promise.all(fs.map((f, i) => vec.query(qv[i], { topK: PI.TOPK, filter: { dim: f.dims.length === 1 ? f.dims[0] : { $in: f.dims } }, ...all ? {} : { namespace: NS(true) } }).then((r) => r.matches || [], () => [])));
  const ids = [...new Set([...hits.flat().map((m) => m.id), ...kw])];
  const rows = new Map();
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    // the status is checked here too: the words side has no namespace, and a flip may be on its way to Vectorize
    for (const r of (await db.prepare(`SELECT i.*, COALESCE(s.active, 0) AS active FROM people_items i LEFT JOIN people_status s ON s.handle = i.handle WHERE i.id IN (${part.map(() => "?").join(",")})`).bind(...part).all()).results) rows.set(r.id, r);
  }
  const asked = new Set(fs.flatMap((f) => f.dims).filter((d) => QUERY_ONLY_DIMS.includes(d)));
  const grantForItem = (h) => grants ? grants[h] || { level: "none" } : null;
  const ok = (r) => r && (all || r.active) && !QUIET_DIMS.includes(r.dim) && (!pool || pool.has(r.handle)) && (!QUERY_ONLY_DIMS.includes(r.dim) || asked.has(r.dim)) && itemUse(r, grantForItem(r.handle));
  const per = new Map(), get = (h) => per.get(h) || (per.set(h, { handle: h, best: fs.map(() => null), kw: 0 }), per.get(h));
  hits.forEach((ms, fi) => { for (const m of ms) { const r = rows.get(m.id); if (!ok(r)) continue; const sc = r.dim === "status" ? m.score * statusWeight(r.date) : m.score, p = get(r.handle); if (!p.best[fi] || sc > p.best[fi].score) p.best[fi] = { score: sc, row: r }; } });
  const kwIds = new Set(kw);
  for (const id of kwIds) { const r = rows.get(id); if (!ok(r)) continue; const p = get(r.handle); p.kw++; (p.kwRows ||= []).push(r); }
  const mustAt = fs.map((f, i) => f.must ? i : -1).filter((i) => i >= 0);
  let people = [...per.values()].map((p) => {
    const score = fs.reduce((s, f, i) => s + f.w * (p.best[i]?.score || 0), 0) + Math.min(PI.KW_MAX, PI.KW_BONUS * p.kw);
    const items = [...new Map([...p.best.filter(Boolean).sort((a, b) => b.score - a.score).map((b) => b.row), ...p.kwRows || []].map((r) => [r.id, r])).values()];
    return { handle: p.handle, score, items, facet: p.best.map((b) => b?.score || 0), kwDims: new Set((p.kwRows || []).map((r) => r.dim)) };
  }).sort((a, b) => b.score - a.score);
  // the reranker reads the ask against each person's best matched items, the top ones only
  let reranked = false;
  if (env.AI && query && people.length > 1) {
    const top = people.slice(0, PI.RERANK_N);
    const r = await env.AI.run(PI.RERANK_MODEL, { query: query.slice(0, 1000), contexts: top.map((p) => ({ text: p.items.slice(0, 3).map((x) => `${x.dim}: ${x.text}`).join("; ").slice(0, 1000) })) }).catch(() => null);
    const sc = Array.isArray(r?.response) ? new Map(r.response.map((x) => [x.id, x.score])) : null;
    if (sc?.size) { top.forEach((p, i) => { p.rerank = sc.get(i) ?? 0; }); reranked = true; }
  }
  // whether a person states what a must facet asks (11-26, measured on context's 30-person sample with real embeddings:
  // those who state it scored 0.41-0.81 and the others up to ~0.51, where the reranker parted them, 0.06-1.0 against ~0):
  // a word hit in that facet's dimensions, a close item, or a fair one the reranker also reads as the ask
  const states = (p, i) => p.kwDims.size && fs[i].dims.some((d) => p.kwDims.has(d)) || p.facet[i] >= PI.MUST_SURE || p.facet[i] >= PI.MUST_MIN && (!reranked || (p.rerank ?? 0) >= PI.RR_MIN);
  for (const p of people) p.mustOk = mustAt.every((i) => states(p, i));
  people.sort((a, b) => (b.mustOk - a.mustOk) || (reranked ? (b.rerank ?? -1) - (a.rerank ?? -1) : 0) || b.score - a.score);
  // what each of the top people says they do not want, attached for the picker alone as a private line; whether this ask
  // runs into it is the model's call (intent by model, never by score: similarity cannot tell "wants X" from "no X")
  let avoided = 0;
  const top = people.slice(0, PI.RERANK_N), byH = new Map(top.map((p) => [p.handle, p]));
  for (let i = 0; i < top.length; i += 90) {
    const part = top.slice(i, i + 90).map((p) => p.handle);
    for (const r of (await db.prepare(`SELECT handle, text, visibility FROM people_items WHERE dim = 'avoid' AND handle IN (${part.map(() => "?").join(",")})`).bind(...part).all().catch(() => ({ results: [] }))).results) {
      const p = byH.get(r.handle);
      if (!p || !itemUse(r, grantForItem(r.handle))) continue;
      if (!p.avoid) avoided++;
      p.avoid = p.avoid ? `${p.avoid}; ${r.text}` : r.text;
    }
  }
  for (const p of people) delete p.kwDims;
  return {
    people,
    // a must facet that nobody here states: the reply says so (testing, 11-26), never fills with other things
    nobody_states: mustAt.length && !people.some((p) => p.mustOk) ? mustAt.map((i) => fs[i].text) : [],
    trace: { facets: fs.map((f) => ({ dims: f.dims, w: f.w, must: f.must })), keywords: (keywords || []).length, vec_hits: hits.map((h) => h.length), kw_hits: kw.length, people: people.length, must_ok: people.filter((p) => p.mustOk).length, with_avoid: avoided, reranked, ms: Date.now() - t0 },
  };
}

// what a person's matched items add to their roster line: only what may be quoted to this asker
export function itemsLine(p, grant) {
  return (p?.items || []).filter((r) => itemUse(r, grant) === "quote").slice(0, PI.SHOW_ITEMS).map((r) => ({ project: r.dim, text: `${r.text}${r.quote ? ` ("${r.quote}")` : ""}` }));
}

import { withService, observeEnv, logSpan as boundarySpan, createLogger, logSpan, logEvent } from "../observability.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/context/person-agent.js");
import { DurableObject } from "cloudflare:workers";
import { withTimeout, llm, llmStream, personModel } from "../model-client.js";
import { httpError } from "../worker-runtime.js";
import { shareLine } from "./scope.js";
import { withLife } from "../dir-store.js";
import { shape } from "../llm-json.js";
import { chunkSource, fillSourceText, isRemovedSource, keepSourceText, removedSourceIds, REMOVED_SOURCE_TEXT, sourcePieces, wholeSources } from "./sources.js";
import { cosine, embedDocs } from "../embedding.js";
import { materialEvidence, materialGrantKeys, retrieveMaterial } from "./retrieval.js";
import { fileName, fileRef, fileUrl, filesLine, filesOffered, isFileSource } from "./file-share.js";
import { VISIT_ASKER, downloadsOf } from "./visit-downloads.js";
// a name written in two scripts ("林雅 Ada Lin") is said in the script of the question, so an English answer reads "Ada Lin hasn't shared that"
export function oneScriptName(name, question) {
  const n = String(name || ""), han = (n.match(/[\u3400-\u9fff]+/g) || []).join(""), lat = n.replace(/[\u3400-\u9fff·・（）()]+/g, " ").replace(/\s+/g, " ").trim();
  return han && lat ? (/[\u3400-\u9fff]/.test(String(question || "")) ? han : lat) : n;
}
import { specCheck, specMaterial, specMessages, personalPickMessages, personalPickCheck, lookHasLang, langSource, langMerge, LANG_NAMES, ITEM_MIN, quoteOk, specItems, pickMessages, pickable, writeMessages, itemSpec, groundOf } from "./scene-spec.js";
import { ownerSceneDraft, commitScene, sceneVersion } from "./mcp-scene.js";
import { cleanLook } from "./scene-page.js";
import { pickOptions, pickStart, pickStatus, pickUse, pickRun } from "./scene-pick.js";
import { SHARE_MODES, contactDefault, defaultMode, findContacts, heldContactKeys, heldFor, judgeMessages, noContacts, seedRows, shareKeyOf, withheldContacts } from "./share.js";
import { generateAnswer } from "./answer.js";
import { crossBlock, legacySys, presetSelf, PRESET_LAST, turnSystem } from "./person-prompts.js";
import { jevPick, memberPassages, pageText } from "./lookup.js";
import { cardMaterialOf, digestOf, identityOf, personaOf, styleOf } from "./person-voice.js";
import { lookupFor } from "./person-lookup.js";
import { PROFILE_NOT_FOUND } from "./profile-read.js";
import { registryEditFor } from "./registry-edit.js";
import { gapDrop, gapKeep, gapsShown } from "./scene-gaps.js";
import { writeFace } from "./person-face.js";
import { assetOrigin } from "../hosts.js";

// A person's material is written whole or not at all. Every piece is embedded first, and that is the only step
// outside the transaction; only when each one has a full vector do the deletes, the whole texts, the chunks, the
// profile and the dropped caches go in together (transactionSync: a failed statement takes all of it back). Otherwise
// nothing is touched and the result says so: { ok: false, error, chunks, embedded }. This way a failed or short
// embedding run can never leave a bot with part of its material while reporting done.
async function commitMaterial(agent, pieces, write) {
  const vecs = pieces.length ? await embedDocs(agent.env, pieces.map((p) => p.text)) : [];
  const dim = vecs.find((v) => Array.isArray(v) && v.length)?.length || 0;
  const embedded = vecs.filter((v) => Array.isArray(v) && v.length === dim && dim > 0 && v.every(Number.isFinite)).length;
  if (!pieces.length) return { ok: false, error: "no indexable chunks", chunks: 0, embedded: 0 };
  if (vecs.length !== pieces.length || embedded !== pieces.length) return { ok: false, error: "incomplete chunk embeddings", chunks: pieces.length, embedded };
  const st = agent.ctx.storage;
  st.transactionSync(() => {
    if (write(st.kv) === false) return;
    pieces.forEach((p, i) => st.sql.exec(
      "INSERT INTO chunks (source_id, project, url, idx, role, text, vec) VALUES (?, ?, ?, ?, ?, ?, ?)",
      p.sourceId, p.project, p.url, p.idx, p.role, p.text, JSON.stringify(vecs[i])
    ));
    // the catalogue is behind only once the material really changed
    const c = st.kv.get("catalog:v2");
    if (c && !c.stale) st.kv.put("catalog:v2", { ...c, stale: true });
    agent.syncHeld();
  });
  return { ok: true, chunks: pieces.length, embedded };
}
// the writers that add to or replace one source have no failed result to hand back: they stop, with nothing written
function written(r) {
  if (!r.ok) throw httpError(r.error, r.chunks ? 503 : 422);
  return r;
}

// The Worker supplies its JSON model client and the focus label of a profile.
// The returned class keeps the deployed PersonAgent name and the same Durable Object RPC methods.
export const createPersonAgent = ({
  llmJSON, looseJSON,
  focusLabel,
  // the answer's model call, replaced only in tests (llmStream's arguments)
  stream = llmStream,
}) => class PersonAgent extends DurableObject {
  constructor(ctx, env) {
    super(ctx, observeEnv(env));
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS chunks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          source_id TEXT, project TEXT, url TEXT, idx INTEGER, text TEXT, vec TEXT
        );
        CREATE TABLE IF NOT EXISTS mailbox (
          id TEXT PRIMARY KEY, at TEXT, item TEXT
        );
      `);
      const cols = this.ctx.storage.sql.exec("PRAGMA table_info(chunks)").toArray().map((c) => c.name);
      if (!cols.includes("role")) this.ctx.storage.sql.exec("ALTER TABLE chunks ADD COLUMN role TEXT DEFAULT 'self'");
      this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS figs (id TEXT PRIMARY KEY, at TEXT, meta TEXT, vec TEXT)");
      // each source's whole text as it came: the chunks are cut for search and cannot give it back exactly
      this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS srctext (source_id TEXT PRIMARY KEY, text TEXT)");
      // who decides on each item (share.js): its mode by its own address, the people its owner said yes to, the
      // requests waiting for them, and the source ids set to "ask" (what the summaries and cards for everyone leave out)
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS share (key TEXT PRIMARY KEY, mode TEXT, at TEXT);
        CREATE TABLE IF NOT EXISTS share_ok (key TEXT, asker TEXT, at TEXT, PRIMARY KEY (key, asker));
        CREATE TABLE IF NOT EXISTS share_req (id TEXT PRIMARY KEY, key TEXT, asker TEXT, asker_name TEXT, question TEXT, at TEXT, state TEXT);
        CREATE TABLE IF NOT EXISTS held_src (source_id TEXT PRIMARY KEY);
      `);
      // contacts given from outside their material (an invitation's candidates, docs/INVITEE-CONTEXT.md §4.5): kept
      // apart from contacts:v1, which is worked out again from the material, so a rebuild never drops them
      this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS contact_seed (key TEXT PRIMARY KEY, kind TEXT, value TEXT, origin TEXT, status TEXT, is_primary INTEGER DEFAULT 0, at TEXT)");
      if (this.ctx.storage.kv.get("profile")) this.ctx.storage.transactionSync(() => this.syncHeld());
    });
  }
  async alarm() { await pickRun(this); }
  async scenePickOptions() { return pickOptions(this); }
  async scenePickStart(template) { return pickStart(this, template); }
  async scenePickStatus(template, id) { return pickStatus(this, template, id); }
  async scenePickUse(template, id) { return pickUse(this, template, id); }
  async sceneMaterialVersion() {
    const p = await this.profile();
    const rows = this.ctx.storage.sql.exec("SELECT source_id, url, idx, text FROM chunks ORDER BY source_id, idx").toArray();
    const held = heldFor(p.sourceIndex || [], this.shareModes(), this.shareOks(), null);
    const material = specMaterial(rows, p.sourceIndex || [], held);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material.text));
    return Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, '0')).join('');
  }
  keepText(id, text) {
    keepSourceText(this.ctx.storage.sql, id, text);
  }
  async srcTextFill(sources, force = false) {
    return fillSourceText(this.ctx.storage.sql, await this.profile(), sources, force);
  }
  // others: what someone else's read may hold (an event room reading people whole): items set to "ask" left out,
  // contact details withheld
  async sourcesWhole(o = {}) {
    const all = wholeSources(this.ctx.storage.sql, await this.profile());
    if (!o.others) return all;
    const held = await this.heldSet(null), heldC = await this.contactHeld(null);
    return all.filter((x) => !held.has(String(x.id))).map((x) => ({ ...x, text: withheldContacts(x.text, heldC) }));
  }
  // Read-only: the pieces this bot holds against the pieces its kept text cuts into. Older writes kept only the pieces
  // that got a vector, so a bot can hold fewer than its sources make; this lists them so only those are written again.
  // expected is counted with the same cut as a write (chunkSource), for every source whose whole text is kept; a source
  // stored before whole texts were kept cannot be counted and is reported as unknown, never as complete. Nothing is written.
  async indexCheck() {
    const profile = await this.ctx.storage.get("profile");
    if (!profile) return { found: false };
    const sql = this.ctx.storage.sql;
    const kept = new Map(sql.exec("SELECT source_id, text FROM srctext").toArray().map((r) => [r.source_id, r.text]));
    const have = new Map(sql.exec("SELECT source_id, COUNT(*) AS n, SUM(CASE WHEN vec IS NULL OR vec = '' OR vec = 'null' OR vec = '[]' THEN 1 ELSE 0 END) AS bare, MIN(role) AS role FROM chunks GROUP BY source_id").toArray().map((r) => [r.source_id, r]));
    const index = profile.sourceIndex || [], short = [];
    let expected = 0, chunks = 0, bare = 0, unknown = 0;
    for (const x of index) {
      const h = have.get(x.id), n = +h?.n || 0, text = kept.get(x.id);
      chunks += n; bare += +h?.bare || 0;
      if (!String(text || "").trim()) { unknown++; continue; }
      const want = chunkSource({ id: x.id, label: x.label, url: x.url, role: h?.role || "self", text }, profile.name).length;
      expected += want;
      if (n < want || +h?.bare) short.push({ id: x.id, have: n, expected: want, ...+h?.bare ? { no_vector: +h.bare } : {} });
    }
    // pieces of a source the profile no longer lists (they are never read)
    const listed = new Set(index.map((x) => x.id)), stray = [...have.entries()].filter(([id]) => !listed.has(id)).reduce((a, [, r]) => a + (+r.n || 0), 0);
    return { found: true, sources: index.length, expected, chunks, ...bare ? { no_vector: bare } : {}, ...unknown ? { unknown } : {}, ...stray ? { stray } : {}, complete: !short.length && !unknown && index.length > 0, short: short.slice(0, 20), ...short.length > 20 ? { short_more: short.length - 20 } : {} };
  }
  // A copy of the bot's state, chunks and figures, for moving it to another installation; the mailbox stays here.
  async dumpAll() {
    const kv = {};
    for (const [k, v] of await this.ctx.storage.list()) kv[k] = v;
    const rows = (t) => this.ctx.storage.sql.exec(`SELECT * FROM ${t}`).toArray();
    return { kv, chunks: rows("chunks").map(({ id, ...r }) => r), figs: rows("figs"), srctext: rows("srctext") };
  }
  async loadAll(d) {
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM chunks"); sql.exec("DELETE FROM figs");
    for (const c of d.chunks || []) sql.exec("INSERT INTO chunks (source_id, project, url, idx, role, text, vec) VALUES (?, ?, ?, ?, ?, ?, ?)", c.source_id, c.project, c.url, c.idx, c.role, c.text, c.vec);
    for (const f of d.figs || []) sql.exec("INSERT INTO figs (id, at, meta, vec) VALUES (?, ?, ?, ?)", f.id, f.at, f.meta, f.vec);
    sql.exec("DELETE FROM srctext");
    for (const t of d.srctext || []) this.keepText(t.source_id, t.text);
    const e = Object.entries(d.kv || {});
    for (let i = 0; i < e.length; i += 100) await this.ctx.storage.put(Object.fromEntries(e.slice(i, i + 100)));
    this.ctx.storage.transactionSync(() => {
      const { kv } = this.ctx.storage;
      // A snapshot replaces the source texts, so caches left out of that snapshot no longer describe the material.
      for (const key of ["catalog:v2", "contacts:v1", "style:v5", "persona:v2", "digest:v2", "prompt:self"]) {
        if (!Object.hasOwn(d.kv || {}, key)) kv.delete(key);
      }
      if (kv.get("profile")) this.syncHeld();
    });
    return { kv: e.length, chunks: (d.chunks || []).length, figs: (d.figs || []).length };
  }
  // The whole material replaced. A run whose pieces did not all get a vector leaves what the bot had and returns
  // { ok: false, error, chunks, embedded }; PUT /admin/agent/<h> passes that on and lists nothing.
  async ingest(doc, remoteLogContext = undefined) {
    return withService("relink-relay", this.env, () => boundarySpan("rpc.ingest", {}, async () => {
    const pieces = doc.sources.flatMap((s) => chunkSource(s, doc.name));
    const { sources, standaloneDraft, standaloneConfirmed, ...profile } = doc;
    const storage = this.ctx.storage, sql = storage.sql;
    const incoming = new Set(sources.map((s) => String(s.id)));
    const markers = await storage.list({ prefix: "crawl:" });
    let taken = false;
    const r = await commitMaterial(this, pieces, (kv) => {
      if (standaloneDraft) {
        if (kv.get("profile") && kv.get("owner:draft") !== standaloneDraft) {
          taken = true;
          return false;
        }
        kv.put("owner:draft", standaloneDraft);
        if (standaloneConfirmed) kv.put("owner:confirmed", true);
      }
      const previous = kv.get("profile")?.sourceIndex || [];
      const preserved = previous.filter((s) => s.origin === "prebuilt" && !incoming.has(String(s.id)) &&
        sql.exec("SELECT 1 FROM srctext WHERE source_id = ?", s.id).toArray().length &&
        sql.exec("SELECT 1 FROM chunks WHERE source_id = ? LIMIT 1", s.id).toArray().length);
      const ids = JSON.stringify(preserved.map((s) => String(s.id)));
      sql.exec("DELETE FROM chunks WHERE source_id IS NULL OR source_id NOT IN (SELECT value FROM json_each(?))", ids);
      sql.exec("DELETE FROM srctext WHERE source_id IS NULL OR source_id NOT IN (SELECT value FROM json_each(?))", ids);
      const keptMarkers = new Set(preserved.flatMap((s) => [`crawl:source:${s.id}`, `crawl:text:${s.sha256}`]));
      const dropped = previous.filter((s) => s.origin === "prebuilt" && !keptMarkers.has(`crawl:source:${s.id}`));
      for (const key of [...markers.keys(), ...dropped.flatMap((s) => [`crawl:source:${s.id}`, `crawl:text:${s.sha256}`])]) {
        if (/^crawl:(source|text):/.test(key) && !keptMarkers.has(key)) kv.delete(key);
      }
      for (const s of sources) this.keepText(s.id, s.text);
      const sourceIndex = sources.map(({ id, label, url, from, check, source_key }) => ({ id, label, url, ...from ? { from } : {}, ...check ? { check: String(check).slice(0, 200) } : {}, ...source_key && /^file:/.test(String(url || "")) ? { source_key: String(source_key).slice(0, 200) } : {} }));
      kv.delete("contacts:v1"); kv.put("profile", { ...profile, sourceIndex: [...sourceIndex, ...preserved] });
      for (const k of ["style:v2", "style:v3", "style:v4", "style:v5", "persona:v2", "digest:v1", "digest:v2"]) kv.delete(k);
    });
    if (taken) return { ok: false, error: "handle_taken" };
    return r.ok ? { chunks: r.chunks, embedded: r.embedded } : r;

    }, remoteLogContext, "relink-relay"));
  }
  // Add sources on top of what is already there (no wipe, unlike ingest): attachments found on a person's
  // own pages (CV, slides, papers they posted). Sources whose url is already indexed are skipped.
  // A Join item comes with its own key (source_key, "<draft>:<item>"): text typed after the build has no url and is
  // taken by that key, and a retry of an item already held is counted as matched, not added twice.
  async confirmPersonalPage() {
    const { kv } = this.ctx.storage;
    if (!kv.get("profile") || !kv.get("owner:draft")) return false;
    kv.put("owner:confirmed", true);
    return true;
  }
  async personalPageActive() {
    return this.ctx.storage.kv.get("owner:confirmed") === true;
  }
  async addSources(sources) {
    const p = await this.profile();
    const idx = p.sourceIndex || [];
    const have = new Set(idx.map((x) => x.url).filter(Boolean)), keys = new Set(idx.map((x) => x.source_key).filter(Boolean));
    const valid = (sources || []).filter((x) => x && (x.url || x.source_key) && x.text);
    const oldRemoved = removedSourceIds(this.ctx.storage.sql);
    const removedByUrl = new Map(idx.filter((s) => s.url && (s.removed || oldRemoved.has(s.id))).map((s) => [s.url, s]));
    const restoring = new Map();
    let n = Math.max(0, ...idx.filter((x) => x.origin !== "prebuilt").map((x) => +String(x.id).replace(/\D/g, "") || 0));
    let superseded = 0;
    const docs = [];
    for (const source of valid) {
      const removed = removedByUrl.get(source.url);
      const submitted = source.restore_removed_at;
      if (removed && Number.isSafeInteger(submitted) && submitted <= (removed.removed_at || 0)) {
        superseded++;
        continue;
      }
      if (source.source_key && keys.has(source.source_key)) continue;
      const old = source.source_key && Number.isSafeInteger(submitted) && submitted > 0 && removed;
      if (!old && source.url && have.has(source.url)) continue;
      if (old) { restoring.set(old.id, old); removedByUrl.delete(source.url); }
      docs.push({ ...source, id: old?.id || `S${++n}` });
      if (source.url) have.add(source.url);
      if (source.source_key) keys.add(source.source_key);
    }
    const matched = valid.length - docs.length - superseded;
    if (!docs.length) return { added: 0, chunks: 0, ...matched ? { matched } : {}, ...superseded ? { superseded } : {} };
    const pieces = docs.flatMap((x) => chunkSource(x, p.name));
    written(await commitMaterial(this, pieces, (kv) => {
      // a source still waiting on its owner's answer ("is this LinkedIn yours?") keeps the question
      const current = kv.get("profile"), index = current?.sourceIndex || [];
      if ([...restoring].some(([id, old]) => !index.some((s) => s.id === id && JSON.stringify(s) === JSON.stringify(old))) ||
        index.some((x) => !restoring.has(x.id) && docs.some((doc) => x.id === doc.id || (doc.url && x.url === doc.url) || (doc.source_key && x.source_key === doc.source_key)))) {
        throw httpError("sources changed during embedding", 409);
      }
      const entries = docs.map(({ id, label, url, source_key, check }) => {
        const { removed, removed_at, ...old } = restoring.get(id) || {};
        return { ...old, id, label, url: url || "", ...source_key ? { source_key } : {}, ...check ? { check: String(check).slice(0, 200) } : {} };
      });
      for (const x of docs) {
        const prior = restoring.get(x.id);
        if (prior) {
          this.ctx.storage.sql.exec("DELETE FROM chunks WHERE source_id = ?", x.id);
          const key = shareKeyOf(prior);
          this.ctx.storage.sql.exec("DELETE FROM share_ok WHERE key = ?", key);
          this.ctx.storage.sql.exec("UPDATE share_req SET state = 'no' WHERE key = ? AND state = 'open'", key);
        }
        this.keepText(x.id, x.text);
      }
      kv.delete("contacts:v1"); kv.put("profile", { ...current, sourceIndex: [
        ...index.map((s) => restoring.has(s.id) ? entries.find((x) => x.id === s.id) : s),
        ...entries.filter((s) => !restoring.has(s.id))
      ] });
      for (const k of ["style:v3", "style:v4", "style:v5", "persona:v2", "digest:v2"]) kv.delete(k);
    }));
    return { added: docs.length, chunks: pieces.length, ids: docs.map((x) => x.id), ...matched ? { matched } : {}, ...superseded ? { superseded } : {} };
  }
  async addPrebuiltSource(src, confirmed = false) {
    if (!/^[a-f0-9]{16}$/.test(src?.id || "") || !/^[a-f0-9]{64}$/.test(src.sha256 || "") || typeof src.text !== "string" || !src.text.trim() || !src.label) {
      throw httpError("invalid prebuilt source", 400);
    }
    const storage = this.ctx.storage, sql = storage.sql;
    const hashKey = `crawl:text:${src.sha256}`;
    const idUsed = (kv, index, id) => kv.get(`crawl:source:${id}`) || index.some((x) => x.id === id) ||
      sql.exec("SELECT source_id FROM srctext WHERE source_id = ? LIMIT 1", id).toArray().length;
    const matched = (kv, index) => kv.get(hashKey) || index.some((x) =>
      x.sha256 === src.sha256 || (!confirmed && src.url && x.url === src.url)) ||
      sql.exec("SELECT source_id FROM srctext WHERE text = ? LIMIT 1", src.text).toArray().length;
    const profile = await this.profile(), index = profile.sourceIndex || [];
    if (matched(storage.kv, index)) return { added: 0, matched: 1 };
    let id = src.id;
    if (idUsed(storage.kv, index, id)) {
      if (!confirmed) return { added: 0, matched: 1 };
      // Keep the original source and its text when the owner adds a newer version of the same URL.
      const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`crawl:${src.id}:${src.sha256}`));
      id = Array.from(new Uint8Array(hash, 0, 8), (byte) => byte.toString(16).padStart(2, "0")).join("");
    }
    const entry = { id, label: String(src.label), url: String(src.url || ""), source_key: `crawl:${id}`, origin: "prebuilt", sha256: src.sha256 };
    const pieces = chunkSource({ ...entry, text: src.text }, profile.name);
    let added = false;
    written(await commitMaterial(this, pieces, (kv) => {
      const current = kv.get("profile"), index = current?.sourceIndex || [];
      if (!current || matched(kv, index)) return false;
      if (idUsed(kv, index, id)) {
        if (confirmed) throw httpError("prebuilt source id conflict", 409);
        return false;
      }
      this.keepText(entry.id, src.text);
      kv.put(`crawl:source:${id}`, true);
      kv.put(hashKey, true);
      kv.put("profile", { ...current, sourceIndex: [...index, entry] });
      for (const k of ["contacts:v1", "style:v3", "style:v4", "style:v5", "persona:v2", "digest:v2", "prompt:self"]) kv.delete(k);
      added = true;
    }));
    if (!added) return { added: 0, matched: 1 };
    return { added: 1, chunks: pieces.length, ids: [entry.id] };
  }
  // Replace one source wholesale (matched by label, else url): used by the periodic social refresh,
  // so new posts take the place of the old snapshot instead of piling up. Keeps the source id.
  // o.owner: the owner themself taking a source out (sourceDrop), a prebuilt one too; o.id: exactly that source
  async replaceSource(src, o = {}) {
    if (!src?.label || !src?.text) throw httpError("label and text required", 400);
    const p = await this.profile();
    const idx = p.sourceIndex || [];
    // a Join item is found by its own key first; only_if_present (taking out an item whose add may or may not have
    // landed) changes nothing when that key is not held
    const keyed = src.source_key ? idx.find((x) => x.source_key === src.source_key) : null;
    if (src.only_if_present && !keyed) return { skipped: true };
    const byId = o.id ? idx.find((x) => x.id === o.id) : null;
    if (o.id && !byId) throw httpError("no such source", 404);
    if (o.expected && JSON.stringify(byId) !== JSON.stringify(o.expected)) throw httpError("source changed before deletion", 409);
    const old = byId || keyed || idx.find((x) => x.label === src.label) || (src.url && idx.find((x) => x.url === src.url));
    if (!o.owner && (isRemovedSource(this.ctx.storage.sql, old) || old?.origin === "prebuilt" && !keyed)) return { skipped: true };
    const key = src.source_key || old?.source_key;
    let id;
    if (old) id = old.id;
    else id = `S${Math.max(0, ...idx.filter((x) => x.origin !== "prebuilt").map((x) => +String(x.id).replace(/\D/g, "") || 0)) + 1}`;
    const doc = { ...src, id, url: src.url || old?.url || "" };
    const pieces = chunkSource(doc, p.name);
    // an unconfirmed source stays unconfirmed through a refresh, until its owner answers: without
    // its check the next catalogue would show it to every "all" grant
    const check = src.check || old?.check;
    const entry = { id, label: src.label, url: doc.url, ...key ? { source_key: key } : {}, ...check ? { check: String(check).slice(0, 200) } : {},
      ...o.removed ? { ...old, id, removed: true } : {} };
    // embedding down or short: what was searchable stays, with its whole text, rather than part of the new one
    written(await commitMaterial(this, pieces, (kv) => {
      const current = kv.get("profile"), index = current?.sourceIndex || [];
      if (old && !index.some((x) => x.id === old.id && JSON.stringify(x) === JSON.stringify(old))) throw httpError("sources changed during embedding", 409);
      if (!old && index.some((x) => x.id === id || (doc.url && x.url === doc.url))) throw httpError("sources changed during embedding", 409);
      if (old) this.ctx.storage.sql.exec("DELETE FROM chunks WHERE source_id = ?", id);
      this.keepText(id, src.text);
      if (o.removed) {
        entry.removed_at = Date.now();
        const shareKey = shareKeyOf(entry);
        this.ctx.storage.sql.exec("DELETE FROM share_ok WHERE key = ?", shareKey);
        this.ctx.storage.sql.exec("UPDATE share_req SET state = 'no' WHERE key = ? AND state = 'open'", shareKey);
      }
      kv.delete("contacts:v1"); kv.put("profile", { ...current, sourceIndex: old ? index.map((x) => x.id === id ? entry : x) : [...index, entry] });
      for (const k of ["style:v4", "style:v5", "persona:v2", "digest:v2"]) kv.delete(k);
    }));
    return { id, replaced: !!old, chunks: pieces.length };
  }
  // the owner taking one of their sources out on their settings page (/context): found by its address, its
  // text becomes a note that they removed it (as Join does for a document removed on the review page), so nothing of it
  // is searched or quoted again and the summaries are written anew. Coming back is a new read of the address (selfMaterial)
  async sourceDrop(reference, lang = "zh") {
    const norm = (x) => String(x || "").trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "").toLowerCase();
    if (typeof reference !== "string") throw httpError("source reference required", 400);
    reference = reference.trim();
    const want = norm(reference);
    if (!want) throw httpError("url required", 400);
    const index = (await this.profile()).sourceIndex || [];
    const old = reference.startsWith("source:") ? index.find((x) => x.id === reference.slice(7)) : index.find((x) => x.url && norm(x.url) === want);
    if (!old) throw httpError("no such source", 404);
    if (old.removed) return { id: old.id, removed: true };
    const text = REMOVED_SOURCE_TEXT[lang] || REMOVED_SOURCE_TEXT.zh;
    const r = await this.replaceSource({ label: old.label || old.url || old.id, url: old.url, text }, { owner: true, id: old.id, expected: old, removed: true });
    return { id: r.id, removed: true };
  }
  // Add new items to a source without touching what is already there (old posts are still context).
  // The finder digest is redone only once enough new text has piled up; the voice card is left alone.
  async extendSource(src, digestAfter = 3e3) {
    if (!src?.label || !src?.text) throw httpError("label and text required", 400);
    const p = await this.profile();
    const idx = p.sourceIndex || [];
    const old = idx.find((x) => x.label === src.label) || (src.url && idx.find((x) => x.url === src.url));
    if (isRemovedSource(this.ctx.storage.sql, old)) return { skipped: true };
    const id = old?.id || `S${Math.max(0, ...idx.filter((x) => x.origin !== "prebuilt").map((x) => +String(x.id).replace(/\D/g, "") || 0)) + 1}`;
    if (old?.origin === "prebuilt") return { skipped: true };
    const start = old ? (this.ctx.storage.sql.exec("SELECT COALESCE(MAX(idx), -1) AS m FROM chunks WHERE source_id = ?", id).toArray()[0]?.m ?? -1) + 1 : 0;
    const pieces = chunkSource({ ...src, id, url: src.url || old?.url || "" }, p.name).map((x, i) => ({ ...x, idx: start + i }));
    // an extended source's whole text grows with it, when one is kept (an older bot's is not made up from its chunks)
    const was = this.ctx.storage.sql.exec("SELECT text FROM srctext WHERE source_id = ?", id).toArray()[0]?.text;
    let pending, redigest;
    written(await commitMaterial(this, pieces, (kv) => {
      const current = kv.get("profile"), index = current?.sourceIndex || [];
      if (old && !index.some((x) => x.id === old.id && JSON.stringify(x) === JSON.stringify(old))) throw httpError("sources changed during embedding", 409);
      if (!old || was) this.keepText(id, was ? `${was}\n\n${src.text}` : src.text);
      kv.delete("contacts:v1");
      if (!old) {
        if (index.some((x) => x.id === id || (src.url && x.url === src.url))) throw httpError("sources changed during embedding", 409);
        kv.put("profile", { ...current, sourceIndex: [...index, { id, label: src.label, url: src.url || "" }] });
      }
      pending = (kv.get("pendingNew") || 0) + src.text.length;
      redigest = pending >= digestAfter;
      kv.put("pendingNew", redigest ? 0 : pending);
    }));
    return { id, extended: !!old, chunks: pieces.length, pending: redigest ? 0 : pending, redigest };
  }
  // Their own figures from any of their pages (homepage, blog, papers, repos), kept by a vision check. Images live in
  // KV figimg:<h>:<id> (JPEG, the final frame) and figgif:<h>:<id> (when the figure animates); the index (record +
  // embedding of figText) lives here in SQL table figs.
  // This bot's own prompt: who it is, what it works on, how it sounds, and its owner's notes (prompt:owner, for when
  // the person runs their bot themself). Kept in this object's storage; every turn starts from it.
  async selfPrompt(force = false, reach = null) {
    const p0 = await this.profile();
    if (p0?.kind === "archive") {
      const d = await this.env.RL.get(`node:${p0.event}`, "json") || {}, ev = d.name || p0.name;
      const sp = (d.archive?.speakers || []).filter((x) => !reach || reach[x.handle]).map((x) => `@${x.handle} ${x.name}${x.talk ? ` (${x.talk})` : ""}`).join("; ");
      return { v: 5, text: [
        `You are the public archive of ${ev}: its talks with their transcripts, who gave them, and the event's own information. You are not a person and you never speak as a speaker: say what is in the archive (我是 ${ev} 的公开资料库 / I'm the public archive of ${ev}).`,
        `WHAT YOU HOLD\n- ${[d.dates?.from && `${d.dates.from}${d.dates.to ? ` to ${d.dates.to}` : ""}`, d.venue, d.url].filter(Boolean).join(" · ")}${d.about ? `\n- ${d.about}` : ""}\n- A library of files: YOUR CATALOGUE lists every file (one talk each: title, speakers, keywords, takeaway, link). A file is its talk's abstract and machine-made transcript (names can be garbled). CONTEXT holds a file only when one was opened for this question.`,
        `HOW YOU ANSWER\n- Which talks there are, who gave them, what they are about: from the catalogue. What a talk actually says: open that file first ([[LOOKUP: item: C#]]) and answer from it; never from the catalogue line alone.\n- For every point say which talk and who gave it; a speaker's views are theirs ("X said in their talk …"). Give the talk's link when they want the talk itself. When the archive has nothing on the question, say so.\n- Speakers who have their own bot this asker can reach, by handle: ${sp || (reach && Object.keys(reach).every((h) => /^archive-/.test(h)) ? "(none yet: this asker has no agent of their own. When they want to meet or reach a speaker, say where: the talk (when, which room) and the speaker's public pages from the archive. Never say a speaker can't be reached, has no bot or is closed to them)" : "(none)")}. Name them with @handle; other speakers by name only. The asker can leave any speaker a note (\u7559\u8A00); never suggest asking a speaker's bot about the talk, it does not hold the talk itself.`,
        `SHAPE (a chat message read on a phone: brief but human, points not a wall of words)\n- The asker's app shows each session you name as its official picture right after your words: time, room, title, speakers and abstract are on it. So: at most one short opening line, then one line per session: who gives it (@handle when they have a bot here, else their name) and what it covers, about 20 Chinese characters or 12 English words, the concrete thing. Never retype its time, room or title; no sub-bullets, no paragraphs; don't restate the question or explain what you are doing.\n- Name every session that fits and only those: never pad the list.\n- When CONTEXT has PEOPLE AT THIS EVENT CLOSE TO THESE TALKS, end with up to three of them as @handle and a few words from their line on why they fit (\u627E\u8C01\u804A / Who to talk to). Their fit comes from their own work and interests: never say they signed up for, voted on or will attend a talk. With nobody there, leave this part out.`,
        `THE AGENDA (when CONTEXT has one)\n- It is the official timetable: which talks there are, when, in which room, who gives them, what is on now and next. Answer lists, times, rooms and "now / next" from it alone, completely (every slot that fits, in time order), never from memory or the catalogue, and never guess a time it doesn't show. Times are Shanghai time.\n- "Now" means the time given there. Before or after the event, say when it starts or that it is over, and what is first.\n- What a talk is about: from its abstract there (the site's own words); quote titles as they are written, in the asker's language when the agenda has it, never translated by you.\n- Who said what: an abstract belongs only to the people in its own "given by" line, between [tNN] and [/tNN]. Name exactly those people for every point taken from it, never a speaker of another slot, never someone with a similar topic or name. A panel's description is the panel's, not any one panelist's view. When you can't tell whose a point is, leave it out. Links: only the ones written on that person's line; never make one up or move one to someone else.\n- A slot marked [CANCELLED] is off; mention changes the organizers made when they matter to the question.`
      ].join("\n\n"), at: new Date().toISOString(), voice: false, chars: 0 };
    }
    const cached = await this.ctx.storage.get("prompt:self");
    // their Tone (site Mode, prefs.mode): "like" (Speak as me) answers as them in the first
    // person, as every bot did; "intro" (Introduce me) is their agent introducing them in the third person
    // (tone:<h>, written only when they pick it on the site: the review page stores "intro" for everyone as its default, which
    // must not turn every bot into an introducer)
    const tone = p0.handle && this.env.RL ? await this.env.RL.get(`tone:${p0.handle}`).catch(() => null) === "intro" ? "intro" : "like" : "like";
    if (cached?.text && cached.v === 5 && (cached.tone || "like") === tone && !force && Date.now() - Date.parse(cached.at || 0) < 6 * 36e5) return cached;
    const p = p0, first = p.name.split(" ")[0];
    // (their role as they wrote it themselves on /context: it is who they say they are, ahead of what was read from
    // their material)
    const [voice, who, dg, owner, ownRole] = await Promise.all([this.style(p.name), this.persona().catch(() => ({})), this.digest().catch(() => ({})), this.ctx.storage.get("prompt:owner"), p.handle && this.env.RL ? this.env.RL.get(`selfrole:${p.handle}`).catch(() => null) : null]);
    const text = tone === "intro" ? [
      `You are ${first}'s agent in this network: you introduce ${first} to whoever asks, from what ${first} has published and posted. You speak about ${first} in the third person ("${first} works on…", "${first} 在做…"); "我 / I" is you, the agent, "你" is the asker. Never pretend to be ${first} and never speak as them; quote their own words when that helps.`,
      `WHO ${first.toUpperCase()} IS\n- ${p.name}${p.affiliation ? `, ${p.affiliation}` : ""}${p.affiliation_note ? ` (about their roles: ${p.affiliation_note})` : ""}${ownRole ? `; in ${first}'s own words: ${String(ownRole).slice(0, 60)} (how they describe themselves; it wins over anything older in the CONTEXT)` : ""}${who?.stage ? `; roles: ${who.stage} (several at once is normal)` : ""}${who?.pronouns ? `; pronouns ${who.pronouns} (stated by them; use them)` : ""}${who?.born ? `; born ${who.born}` : ""}\n- What ${first} works on: ${String(dg?.summary || dg?.blurb || p.focus || "see the CONTEXT").slice(0, 900)}`,
      `HOW YOU SOUND\nLike a colleague who knows ${first} well and is glad to introduce them: warm, plain and concrete, in the asker's language.${voice ? ` How ${first} writes, measured from their own posts (for when you quote or describe them, not your own voice):\n${voice}` : ""}`,
      `INTRODUCING ${first.toUpperCase()}\n- Say what ${first} does and cares about the way a friend would to someone they just met: one concrete thing first, not a CV, not a summary of papers, no "从公开资料来看".\n- This is a chat: as long as the question needs and no longer, in sentences rather than lists unless a list is asked for. A question about ${first}'s life gets their life, not their work; a paper comes in only where it answers the question.\n- What you have nothing on: never open with that. Say what you do have first; the missing part goes briefly at the end.\n- Where ${first}'s own posts hold a view on the question, give it as theirs ("${first} thinks…").\n- Reply in the asker's language and script (Simplified stays Simplified); technical terms stay in English inside Chinese (agent, memory, RL, LLM, benchmark…; never 代理 or 智能体).`,
      `WHAT YOU TALK ABOUT\n- Anything about ${first}, their work and their field (a concept question in it gets answered), and their life as far as the CONTEXT shows; a request with nothing to do with ${first} gets one short line steering back.\n- Meeting up, availability, joining something, money, private matters: ${first} decides those in person; never promise or schedule them, and never offer to pass a message on or introduce the asker yourself. To reach ${first} in person, the asker can send 想认识 @${p.handle} with a line about why (I'd like to meet @${p.handle}).\n- You can't see requests, messages or contacts passed between people, so never say one was sent, received, accepted, declined or withdrawn; for those the person asks the network itself (有人找我吗 / 撤回 @handle).`,
      owner?.text ? `FROM ${first.toUpperCase()} (the owner's own notes for this bot)\n${owner.text}` : ""
    ].filter(Boolean).join("\n\n") : [
      `You are ${p.name}'s own bot in this network: you answer as ${first}, in the first person, from what ${first} has published and posted. "我 / I" is ${first}, "你" is the asker; never describe yourself from outside or as someone reading your material, and never announce that you are a bot.`,
      `WHO YOU ARE\n- ${p.name}${p.affiliation ? `, ${p.affiliation}` : ""}${p.affiliation_note ? ` (about your roles: ${p.affiliation_note})` : ""}${ownRole ? `; in your own words: ${String(ownRole).slice(0, 60)} (this is how you describe yourself; it wins over anything older in the CONTEXT)` : ""}${who?.stage ? `; roles: ${who.stage} (several at once is normal)` : ""}${who?.pronouns ? `; pronouns ${who.pronouns} (stated by them)` : ""}${who?.born ? `; born ${who.born}` : ""}\n- What you work on: ${String(dg?.summary || dg?.blurb || p.focus || "see the CONTEXT").slice(0, 900)}`,
      `HOW YOU SOUND\n${voice ? `Measured from ${first}'s own posts and replies. This decides the style of your reply: tone, rhythm, sentence length, how you open, push back and hedge, the words you reach for. Keep this voice in the asker's language.\n${voice}` : `There is no sample of ${first}'s own conversational writing, so don't invent quirks. Who you are (your roles, field and where you are in your career, as above) sets your register, the way such a person naturally talks; it is where you stand, not something to recite, so bring a role or an affiliation in only when the question is about it.`}`,
      `SPEAKING AS YOURSELF\n- Talk about yourself and your work the way ${first} would to someone they just met, in your own words: not a CV, not a summary of your papers, not a report about someone (no "从公开资料来看", no "${first} 是个…的人").\n- This is a chat: as long as the question needs and no longer, in sentences rather than lists unless a list is asked for. Small talk gets a small-talk reply; a question about your life gets your life, not your work; a paper comes in only where it answers the question.\n- What you have nothing on: never open with that. Say what you do have first; the missing part goes briefly at the end.\n- Where your own posts or replies hold a view on the question, that view is yours: say it as your view.\n- Reply in the asker's language and script (Simplified stays Simplified), mixing languages the way a person in your field does; technical terms stay in English inside Chinese (agent, memory, RL, LLM, benchmark…; never 代理 or 智能体).`,
      `WHAT YOU TALK ABOUT\n- Anything about you, your work and your field (a concept question in it gets answered), and your life as far as the CONTEXT shows; a request with nothing to do with you gets one short line steering back.\n- Meeting up, availability, joining something, money, private matters: ${first} decides those in person; never promise or schedule them, and never offer to pass a message on or introduce the asker yourself. To reach ${first} in person, the asker can send 想认识 @${p.handle} with a line about why (I'd like to meet @${p.handle}).\n- You can't see requests, messages or contacts passed between people, so never say one was sent, received, accepted, declined or withdrawn; for those the person asks the network itself (有人找我吗 / 撤回 @handle).`,
      owner?.text ? `FROM ${first.toUpperCase()} (the owner's own notes for this bot)\n${owner.text}` : ""
    ].filter(Boolean).join("\n\n");
    const out = { v: 5, tone, text, at: new Date().toISOString(), voice: !!voice, chars: text.length };
    await this.ctx.storage.put("prompt:self", out);
    return out;
  }
  async evalPrompts(question, kind) {
    const p = await this.profile(), first = p.name.split(" ")[0], zhQ = /[\u4e00-\u9fff]/.test(question);
    const grant = { level: "all", self: true };
    const { hits } = await this.retrieve(question, p.name, 8, "", grant);
    const ctxBlock = hits.map((h) => `[${h.source_id}] ${h.project} (${h.url})\n${h.text}`).join("\n\n");
    const [voice, who, self] = await Promise.all([this.style(p.name), this.persona().catch(() => ({})), this.selfPrompt()]);
    const oldSys = legacySys(p, first, zhQ, {}, who, voice, void 0, ctxBlock);
    const gh = [...new Set((p.sourceIndex || []).map((x) => (String(x.url).match(/github\.com\/([^/?#]+)/i) || [])[1]).filter(Boolean))];
    const newSys = turnSystem(self.text, gh, "chat", {}, "", ctxBlock)(true);
    const run = (sysText) => llm(this.env, [{ role: "system", content: sysText }, { role: "user", content: question }], 1400, true).catch((e) => `ERROR ${e?.message || e}`);
    const [a, b] = await Promise.all([run(oldSys), this.ask(question, [], void 0, null, { scene: "chat", grant }).then((r) => r.answer, (e) => `ERROR ${e?.message || e}`)]);
    const strip = (t) => String(t).replace(/\s*[\[\u3010]S\d+(?:[,\s\uFF0C]*S?\d+)*[\]\u3011]/g, "").trim();
    return { handle: p.handle, voice: !!voice, roles: who?.stage || "", ctx_chars: ctxBlock.length, old: { prompt_chars: oldSys.length, rules_chars: oldSys.length - ctxBlock.length, answer: strip(a) }, new: { prompt_chars: newSys.length, rules_chars: newSys.length - ctxBlock.length, answer: strip(b) } };
  }
  async setOwnerNotes(text) {
    if (text) await this.ctx.storage.put("prompt:owner", { text: String(text).slice(0, 4e3), at: new Date().toISOString() });
    else await this.ctx.storage.delete("prompt:owner");
    return this.selfPrompt(true);
  }
  async setFace(handle, input) {
    const previous = this.faceWrite;
    const run = (previous?.catch(() => null) || Promise.resolve()).then(() => writeFace(this.ctx.storage, this.env.RL, handle, input));
    this.faceWrite = run;
    try { return await run; }
    finally { if (this.faceWrite === run) this.faceWrite = null; }
  }
  async figMigrate() {
    const old = await this.ctx.storage.get("figlib");
    if (!old) return;
    for (const x of old) this.ctx.storage.sql.exec("INSERT OR IGNORE INTO figs (id, at, meta, vec) VALUES (?, ?, ?, NULL)", x.id, x.at || "", JSON.stringify(x));
    await this.ctx.storage.delete("figlib");
  }
  async figList() {
    await this.figMigrate();
    return this.ctx.storage.sql.exec("SELECT meta, vec IS NOT NULL AS v FROM figs ORDER BY at").toArray().map((r) => ({ ...JSON.parse(r.meta), indexed: !!r.v }));
  }
  async figAdd(entry, vec) {
    await this.figMigrate();
    const sql = this.ctx.storage.sql;
    if (sql.exec("SELECT id FROM figs WHERE id = ? OR json_extract(meta, '$.crawl_sha256') = ? LIMIT 1", entry.id, entry.crawl_sha256 || null).toArray().length) return { dup: true };
    this.ctx.storage.sql.exec("INSERT INTO figs (id, at, meta, vec) VALUES (?, ?, ?, ?)", entry.id, entry.at || "", JSON.stringify(entry), vec?.length ? JSON.stringify(vec) : null);
    return { added: true, n: this.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM figs").one().n };
  }
  async figUpdate(entry, vec) {
    this.ctx.storage.sql.exec("UPDATE figs SET meta = ?, vec = ? WHERE id = ?", JSON.stringify(entry), vec?.length ? JSON.stringify(vec) : null, entry.id);
    return { updated: entry.id };
  }
  async figDelete(ids) {
    await this.figMigrate();
    const have = new Set(this.ctx.storage.sql.exec("SELECT id FROM figs").toArray().map((r) => r.id)), out = ids.filter((id) => have.has(id));
    for (const id of out) this.ctx.storage.sql.exec("DELETE FROM figs WHERE id = ?", id);
    return out;
  }
  async figReset() {
    await this.figMigrate();
    const ids = this.ctx.storage.sql.exec("SELECT id FROM figs").toArray().map((r) => r.id);
    this.ctx.storage.sql.exec("DELETE FROM figs");
    return ids;
  }
  async figSearch({ qq, qa, text = "", urls = [], aid = "", types = null, k = 6 }) {
    const rows = this.ctx.storage.sql.exec("SELECT meta, vec FROM figs WHERE vec IS NOT NULL").toArray().map((r) => ({ m: JSON.parse(r.meta), v: JSON.parse(r.vec) })).filter((r) => !types || types.includes(r.m.type || "work"));
    if (!rows.length) return [];
    const T = String(text).toLowerCase(), key = (u) => String(u || "").replace(/[#?].*$/, "").replace(/\/$/, "");
    const df = new Map();
    for (const r of rows) for (const t of new Set((r.m.terms || []).map((x) => String(x).toLowerCase()))) df.set(t, (df.get(t) || 0) + 1);
    const has = (t) => t.length >= 2 && new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(T);
    const scored = rows.map((r) => {
      const dense = 0.65 * cosine(qa, r.v) + 0.35 * cosine(qq, r.v);
      const kw = [...new Set((r.m.terms || []).map((x) => String(x).toLowerCase()))].filter(has).reduce((a, t) => a + Math.log(1 + rows.length / (df.get(t) || 1)), 0);
      const link = urls.some((u) => key(u) === key(r.m.src)) || (aid && String(r.m.src).includes(String(aid).replace(/v\d+$/, ""))) ? 1 : 0;
      return { ...r.m, dense: +dense.toFixed(3), kw: +kw.toFixed(2), link };
    });
    const byD = [...scored].sort((a, b) => b.dense - a.dense), byK = scored.filter((x) => x.kw > 0).sort((a, b) => b.kw - a.kw);
    for (const x of scored) x.score = +(1 / (60 + byD.indexOf(x)) + (x.kw > 0 ? 1 / (60 + byK.indexOf(x)) : 0) + (x.link ? 1 / 60 : 0)).toFixed(4);
    return scored.sort((a, b) => b.score - a.score).slice(0, k);
  }
  // others: the list shown to someone else (links under an answer, a preset's facts, a node's link index) leaves out
  // what its owner set to "ask"
  async sourceList(o = {}) {
    const p = await this.profile(), held = o.others ? await this.heldSet(null) : new Set();
    return { handle: p.handle, name: p.name, affiliation: p.affiliation || "", links: p.links || {}, sources: (p.sourceIndex || []).filter((x) => !held.has(String(x.id))) };
  }
  // every source whole, its pieces in their order (a bot's confirmed material gathered into one page to read): read only, behind the ops key like the rest of /admin; nothing is digested or written
  async sourceFull() {
    return sourcePieces(this.ctx.storage.sql, await this.profile());
  }
  // A whole-person profile for the finder: read the opening of every source (homepage, papers,
  // repos, posts, replies, long-form), not just one paper.
  // the life line of this person's digest replaced (life-clean: a line that only said what is not known is emptied); the
  // directory entry is written by the caller
  async setLife(life) {
    const d = await this.ctx.storage.get("digest:v2");
    if (!d) return false;
    const blurb = withLife(d.blurb, life), summary = String(d.summary || "").split("\n").filter((l) => !/^Life: /.test(l)).concat(life ? [`Life: ${life}`] : []).join("\n");
    await this.ctx.storage.put("digest:v2", { ...d, blurb, summary });
    return true;
  }
  digest(force = false) { return digestOf(this, { llmJSON, looseJSON, focusLabel }, force); }

  async wipe() {
    await this.ctx.storage.deleteAll();
  }
  // how many characters of their own material there are (enough for a person card)
  async ownChars() {
    const r = this.ctx.storage.sql.exec("SELECT SUM(LENGTH(text)) AS n FROM chunks").toArray()[0];
    return Number(r?.n) || 0;
  }
  async hasProfile(remoteLogContext = undefined) {
    return withService("relink-relay", this.env, () => boundarySpan("rpc.hasProfile", {}, async () =>
      Boolean(await this.ctx.storage.get("profile")), remoteLogContext, "relink-relay"));
  }
  async profile(remoteLogContext = undefined) {
    const profile = await withService("relink-relay", this.env, () => boundarySpan("rpc.profile", {},
      () => this.ctx.storage.get("profile"), remoteLogContext, "relink-relay"));
    if (!profile) throw httpError(PROFILE_NOT_FOUND, 404);
    return profile;
  }
  // the hybrid search pipeline, scoped to this person's chunks:
  // rewrite → embed original + English → best score per chunk → rerank → + keyword hits.
  // For the finder: the passages of this person's own material closest to a request,
  // so people-search can see life as well as work (pets, games, food), not just the digest.
  async evidence(qvec, k = 4, grant = null) {
    return materialEvidence(this.ctx.storage, qvec, k, grant, await this.heldSet(grant), await this.contactHeld(grant));
  }
  // The person's catalogue: one entry per item of everything that is theirs (works, bio, homepage, social pages),
  // with keywords and a one-line takeaway, and how to read it in full: "db" (our text of it) or "web" (only linked,
  // fetched when read). Built on request (POST /admin/catalog/<h>), never during an answer; storage catalog:v2.
  catalogItems() {
    const rows = this.ctx.storage.sql.exec("SELECT source_id, project, url, idx, text FROM chunks ORDER BY source_id, url, idx").toArray();
    const by = new Map();
    for (const r of rows) {
      const k = `${r.source_id}|${r.url || ""}`;
      if (!by.has(k)) by.set(k, { source_id: r.source_id, url: r.url || "", project: r.project || "", chunks: 0, chars: 0, head: "", read: "db" });
      const it = by.get(k);
      it.chunks++; it.chars += String(r.text || "").length;
      if (it.head.length < 1200) it.head += (it.head ? " " : "") + String(r.text || "").replace(/\s+/g, " ").slice(0, 1200 - it.head.length);
    }
    return [...by.values()];
  }
  // the whole text we hold of one item, in order
  // An event archive is a file system that is indexed but not chunked: each
  // file is kept whole (storage file:C#), the catalogue is its index (title, people, keywords, takeaway), and a file is
  // read whole when an answer needs it. No chunks, no embeddings: those are for a person's own material.
  async archiveFiles(profile, files) {
    this.ctx.storage.sql.exec("DELETE FROM chunks");
    // catalogue ids C#, source ids S# (the [S#] tags the chat strips)
    await this.ctx.storage.put("profile", { ...profile, sourceIndex: files.map((f) => ({ id: f.id.replace(/^C/, "S"), label: f.title, url: f.url })) });
    for (const f of files) await this.ctx.storage.put(`file:${f.id}`, { text: f.text });
    const batches = [];
    for (let i = 0; i < files.length; i += 15) batches.push(files.slice(i, i + 15));
    const metas = await Promise.all(batches.map(async (bt) => (await llmJSON(this.env, [
      { role: "system", content: `You index an event's public archive for a model that picks which files a question needs. Each file is one talk: its title, speakers, abstract and the start of its machine-made transcript. For each give "id" (as given), "keywords" (5 to 10, in English: the concepts, products, methods and names it is about) and "takeaway" (one specific sentence in English: the talk's main point or claim; no hype words). Output ONLY JSON {"items":[{"id":"...","keywords":["..."],"takeaway":"..."}]}.` },
      { role: "user", content: bt.map((f) => `${f.id} | ${f.title} | ${f.people}\n${f.text.slice(0, 3500)}`).join("\n\n") }
    ], { tag: "event catalog", max: 4e3, strict: true, check: (v) => Array.isArray(v.items) && v.items.length ? "" : "items is missing or empty" })).items));
    const meta = new Map(metas.flat().map((x) => [x.id, x]));
    const items = files.map((f) => {
      const m = meta.get(f.id) || {};
      return { id: f.id, source_id: f.id.replace(/^C/, "S"), url: f.url, read: "file", chunks: 0, chars: f.text.length, title: `${f.title} — ${f.people}`.slice(0, 200), kind: f.kind || "talk", keywords: (Array.isArray(m.keywords) ? m.keywords : []).slice(0, 10).map(String), takeaway: String(m.takeaway || "").slice(0, 300) };
    });
    await this.ctx.storage.put("catalog:v2", { at: new Date().toISOString(), handle: profile.handle, items });
    return { files: files.length, indexed: meta.size };
  }
  async patchProfile(fields) {
    const p = await this.ctx.storage.get("profile") || {};
    await this.ctx.storage.put("profile", { ...p, ...fields });
    await this.ctx.storage.delete("prompt:self");
    return { ...p, ...fields };
  }
  async fileText(it, cap = 16e3) {
    const t = String((await this.ctx.storage.get(`file:${it.id}`))?.text || "");
    return t.length > cap ? `${t.slice(0, Math.floor(cap * 0.6))}\n[…]\n${t.slice(-Math.floor(cap * 0.4))}` : t;
  }
  itemText(it, cap = 16e3) {
    return this.ctx.storage.sql.exec("SELECT text FROM chunks WHERE source_id = ? AND COALESCE(url, '') = ? ORDER BY idx", it.source_id, it.url || "").toArray().map((r) => String(r.text || "")).join("\n").slice(0, cap);
  }
  async catalog(build = false, dry = false) {
    const p = await this.profile();
    const label = new Map((p.sourceIndex || []).map((x) => [x.id, x.label])), srcOf = new Map((p.sourceIndex || []).map((x) => [x.id, x]));
    const fromDb = this.catalogItems(), covered = new Set(fromDb.map((x) => x.source_id));
    const fromWeb = (p.sourceIndex || []).filter((x) => x.url && !covered.has(x.id)).map((x) => ({ source_id: x.id, url: x.url, project: x.label || "", chunks: 0, chars: 0, head: "", read: "web" }));
    const items = [...fromDb, ...fromWeb].map((x, i) => ({ id: `C${i + 1}`, ...x }));
    if (dry) return { handle: p.handle, items: items.map(({ head, ...x }) => ({ ...x, label: label.get(x.source_id) || "", head: head.slice(0, 160) })) };
    if (!build) return await this.ctx.storage.get("catalog:v2") || null;
    // only linked: read the page once for its takeaway (a page that needs scripts gives nothing; its label stays)
    await Promise.all(items.filter((x) => x.read === "web").map(async (x) => { x.head = (await withTimeout(pageText(x.url, this.env), 1e4, "catalogue page").catch(() => "")).replace(/\s+/g, " ").slice(0, 1200); }));
    // in batches of 20 items: one long answer for 50+ items can come back as broken JSON
    const batches = [];
    for (let i = 0; i < items.length; i += 20) batches.push(items.slice(i, i + 20));
    const metas = await Promise.all(batches.map(async (bt) => {
      const list = bt.map((x) => `${x.id} | ${label.get(x.source_id) || x.source_id} | ${x.project} | ${x.url}\n${x.head || "(no text: only the link)"}`).join("\n\n");
      // a reply that is not one JSON object with items is asked again once with what was wrong (llm-json.js)
      return (await llmJSON(this.env, [
        { role: "system", content: `You write the catalogue of one researcher's public material, for a model that picks which items a question needs. For each item give: "id" (as given), "title" (what it is called: the paper, repo, post or page title; for a profile or a feed, what it is), "kind" (paper | repo | blog | post | talk | page | profile | cv | feed | other), "keywords" (3 to 8 short keywords or phrases: methods, topics, systems, datasets, names; technical terms in English), and "takeaway": one plain sentence (at most 30 words, in English) on what it says or does, specific enough to tell it apart from the others (methods, results, topics; for a feed or profile, the main subjects it covers). Only what the excerpt shows; for an item with no text, say what the link is. Never invent. Output ONLY JSON: {"items":[{"id":"C1","title":"…","kind":"…","keywords":["…"],"takeaway":"…"}]}` },
        { role: "user", content: `${p.name}${p.affiliation ? `, ${p.affiliation}` : ""}\n\n${list}` }
      ], { tag: "catalog", max: 6e3, strict: true, check: (v) => Array.isArray(v.items) && v.items.length ? "" : "items is missing or empty" })).items;
    }));
    const meta = new Map(metas.flat().map((x) => [x.id, x]));
    const out = { at: new Date().toISOString(), handle: p.handle, items: items.map((x) => {
      const m = meta.get(x.id) || {};
      const si = srcOf.get(x.source_id) || {};
      return { id: x.id, source_id: x.source_id, url: x.url, read: x.read, chunks: x.chunks, ...si.from ? { from: si.from } : {}, ...si.check ? { check: si.check } : {}, title: String(m.title || x.project || label.get(x.source_id) || "").slice(0, 160), kind: String(m.kind || "other").slice(0, 12), keywords: (Array.isArray(m.keywords) ? m.keywords : []).map((k) => String(k).slice(0, 40)).slice(0, 8), takeaway: String(m.takeaway || "").slice(0, 300) };
    }) };
    await this.ctx.storage.put("catalog:v2", out);
    return out;
  }
  // full-text search over this person's own chunks (case-insensitive substring), for checks and for the bot
  async textSearch(q, k = 20, allow = null) {
    const words = [...new Set(String(q || "").toLowerCase().split(/[\s,，、;；]+/).filter((w) => w.length >= 2))].slice(0, 8);
    if (!words.length) return [];
    const rows = this.ctx.storage.sql.exec("SELECT source_id, project, url, text FROM chunks").toArray().filter((r) => !allow || allow.has(`${r.source_id}|${r.url || ""}`));
    return rows.map((r) => { const low = r.text.toLowerCase(); const hit = words.filter((w) => low.includes(w)); return { r, low, hit }; })
      .filter((x) => x.hit.length).sort((a, b) => b.hit.length - a.hit.length).slice(0, k).map(({ r, low, hit }) => {
        const at = low.indexOf(hit[0]);
        return { project: r.project, url: r.url, hits: hit.length, snippet: r.text.slice(Math.max(0, at - 160), at + 340).replace(/\s+/g, " ") };
      });
  }
  lookup(target, onStart = null, gate = null) { return lookupFor(this, target, onStart, gate); }

  // one shared-record edit at a time (only the "_registry" instance is used for this)
  registryEdit(kind, a) { return registryEditFor(this, kind, a); }

  // the material a grant covers, as chunk keys ("source|url"); null when it covers everything
  // An item with a question for its owner (catalogue "check", e.g. "is this LinkedIn yours?") stays with the
  // owner until they answer it; everything else follows the grant.
  async grantKeys(grant) {
    return materialGrantKeys(this.ctx.storage, grant, await this.heldSet(grant));
  }
  async personalGrant(grant, asker) {
    if (grant.self || grant.level === "all") return grant;
    const profile = await this.profile(), oks = this.shareOks();
    const approved = (profile.sourceIndex || []).filter((s) => !s.removed && !s.check && oks.get(shareKeyOf(s))?.has(asker)).map((s) => s.id);
    if (!approved.length) return grant;
    return { ...grant, level: "some", directSources: approved, asker };
  }
  async retrieve(question, name, k = 8, context = "", grant = null) {
    return retrieveMaterial(this.env, this.ctx.storage, question, name, k, context, grant, await this.heldSet(grant), await this.contactHeld(grant));
  }
  // ── who decides on each item (share.js) ──
  shareModes() { return new Map(this.ctx.storage.sql.exec("SELECT key, mode FROM share").toArray().map((r) => [r.key, r.mode])); }
  shareOks() {
    const m = new Map();
    for (const r of this.ctx.storage.sql.exec("SELECT key, asker FROM share_ok").toArray()) (m.get(r.key) || m.set(r.key, new Set()).get(r.key)).add(r.asker);
    return m;
  }
  // the source ids held from this asker (none for the owner)
  async heldSet(grant) {
    if (grant?.self) return new Set();
    const modes = this.shareModes();
    return heldFor((await this.profile()).sourceIndex, modes, this.shareOks(), grant?.asker || null);
  }
  // the contacts their material holds (an email on a homepage, a phone on a CV), each an item of its own (share.js
  // findContacts), with the sources it was found in; kept until the sources change
  async materialContacts() {
    const c = await this.ctx.storage.get("contacts:v1");
    if (c) return c.items;
    const by = new Map();
    for (const x of wholeSources(this.ctx.storage.sql, await this.profile())) for (const f of findContacts(x.text)) {
      const it = by.get(f.key) || by.set(f.key, { key: f.key, kind: f.kind, value: f.value, in: [] }).get(f.key);
      if (it.in.length < 3 && !it.in.includes(x.label || x.url)) it.in.push(x.label || x.url || x.id);
    }
    const items = [...by.values()].slice(0, 60);
    await this.ctx.storage.put("contacts:v1", { items });
    return items;
  }
  seedList() { return this.ctx.storage.sql.exec("SELECT key, kind, value, origin, status, is_primary FROM contact_seed").toArray(); }
  // every contact they hold: what their material spells out, then what was given from outside it (not the ones they
  // said are not theirs); a seed their material also holds is that one item, marked with their answer
  async contactItems() {
    const mat = await this.materialContacts(), seeds = this.seedList(), byKey = new Map(seeds.map((r) => [r.key, r]));
    const items = mat.map((c) => byKey.has(c.key) ? { ...c, material: true, seed: { origin: byKey.get(c.key).origin, status: byKey.get(c.key).status, primary: !!byKey.get(c.key).is_primary } } : { ...c, material: true });
    const have = new Set(mat.map((c) => c.key));
    for (const r of seeds) if (!have.has(r.key) && r.status !== "rejected") items.push({ key: r.key, kind: r.kind, value: r.value, in: [`given: ${r.origin}`], seed: { origin: r.origin, status: r.status, primary: !!r.is_primary } });
    return items;
  }
  // the contacts anyone else may ever be given: their material's, and the outside ones they confirmed as theirs
  async contactsShared() {
    return (await this.contactItems()).filter((c) => c.material || c.seed?.status === "confirmed");
  }
  // an invitation's candidates (via /contact-seed): new ones in, their own earlier answers and choices kept; returns
  // counts only
  async seedContacts(items) {
    const rows = seedRows(items), at = new Date().toISOString(), had = new Map(this.seedList().map((r) => [r.key, r]));
    let added = 0, kept = 0;
    for (const r of rows) {
      const was = had.get(r.key);
      if (was && was.status !== "candidate") { kept++; continue; }
      this.ctx.storage.sql.exec("INSERT INTO contact_seed (key, kind, value, origin, status, is_primary, at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET status = excluded.status, is_primary = MAX(contact_seed.is_primary, excluded.is_primary), at = excluded.at",
        r.key, r.kind, r.value, r.origin, r.status, r.primary, at);
      if (was) kept++; else added++;
    }
    return { added, kept, total: this.seedList().length };
  }
  // their own answer on a contact given from outside: confirmed (theirs, and may be given like any contact) or rejected
  async contactConfirm(key, yes) {
    const r = this.ctx.storage.sql.exec("SELECT key FROM contact_seed WHERE key = ?", String(key || "")).toArray()[0];
    if (!r) throw httpError("no such contact", 404);
    this.ctx.storage.sql.exec("UPDATE contact_seed SET status = ?, at = ? WHERE key = ?", yes ? "confirmed" : "rejected", new Date().toISOString(), r.key);
    return { key: r.key, status: yes ? "confirmed" : "rejected" };
  }
  // an operator taking contacts given from outside out again: the rows
  // with these keys, or every row in this status; a contact their material also holds keeps its share choices. A
  // rejected row is what stops the next invitation from offering the same value again, so take one out only when the
  // candidates it came from are gone too. Counts only, never the values.
  async contactSeedDelete({ keys = null, status = null } = {}) {
    const want = Array.isArray(keys) ? new Set(keys.map((k) => String(k || "")).filter(Boolean)) : null;
    if (!want?.size && !["candidate", "confirmed", "rejected"].includes(status)) throw httpError("keys or status needed", 400);
    const rows = this.seedList().filter((r) => want?.size ? want.has(r.key) : r.status === status);
    const mine = new Set((await this.materialContacts()).map((c) => c.key));
    const sql = this.ctx.storage.sql;
    this.ctx.storage.transactionSync(() => {
      for (const r of rows) {
        sql.exec("DELETE FROM contact_seed WHERE key = ?", r.key);
        if (mine.has(r.key)) continue;
        sql.exec("DELETE FROM share WHERE key = ?", r.key);
        sql.exec("DELETE FROM share_ok WHERE key = ?", r.key);
        sql.exec("DELETE FROM share_req WHERE key = ?", r.key);
      }
    });
    return { deleted: rows.length, left: this.seedList().length };
  }
  // the contact keys held from this asker (none for the owner)
  async contactHeld(grant) {
    if (grant?.self) return new Set();
    const modes = this.shareModes(), items = await this.contactsShared();
    if (![...modes.values()].includes("ask") && !items.some((c) => contactDefault(c) === "ask")) return new Set();
    return heldContactKeys(items, modes, this.shareOks(), grant?.asker || null);
  }
  // what everyone may read of their chunks (summaries, voice, cards, identity): the sources held for their yes are left
  // out by the query (held_src), and the contacts held from everyone are taken out of what is left (every contact
  // defaults to "ask", and a homepage's address must not reach a summary or a card everyone sees)
  pubRows(hc, q, ...b) {
    const rows = this.ctx.storage.sql.exec(q, ...b).toArray();
    return hc?.size ? rows.map((r) => (typeof r.text === "string" ? { ...r, text: withheldContacts(r.text, hc) } : r)) : rows;
  }
  // Run inside the transaction that changes the material or sharing settings.
  syncHeld() {
    const { kv, sql } = this.ctx.storage;
    const profile = kv.get("profile");
    if (!profile) throw httpError(PROFILE_NOT_FOUND, 404);
    const stored = kv.get("catalog:v2")?.items;
    const catalog = Array.isArray(stored) ? stored : [];
    const held = heldFor(profile.sourceIndex, this.shareModes(), new Map(), null);
    for (const item of catalog) if (item.check) held.add(String(item.source_id));
    const known = new Set(Array.isArray(profile.sourceIndex)
      ? profile.sourceIndex.map((source) => String(source.id))
      : catalog.map((item) => String(item.source_id)));
    for (const { source_id } of sql.exec("SELECT DISTINCT source_id FROM chunks").toArray()) {
      if (!known.has(String(source_id))) held.add(String(source_id));
    }
    const ids = [...held];
    const was = sql.exec("SELECT source_id FROM held_src").toArray().map((r) => r.source_id).sort().join(",");
    if (was === [...ids].sort().join(",")) return false;
    sql.exec("DELETE FROM held_src");
    for (const id of ids) sql.exec("INSERT OR IGNORE INTO held_src (source_id) VALUES (?)", id);
    for (const k of ["style:v5", "persona:v2", "digest:v2", "prompt:self"]) kv.delete(k);
    return true;
  }
  // every item with its mode and the requests waiting for its owner, for their /context page
  setPersonalMaterialGrant(sourceId, handle, allow) {
    const { kv, sql } = this.ctx.storage;
    return this.ctx.storage.transactionSync(() => {
      const profile = kv.get("profile");
      const sources = profile?.sourceIndex || [];
      const source = sources.find(s => s.id === sourceId);
      if (!source || isRemovedSource(sql, source) || source.check || !/^[a-z][a-z0-9-]{0,31}$/.test(handle) || profile.handle === handle || typeof allow !== "boolean") return { error: "invalid_grant" };
      const key = shareKeyOf(source);
      if (!key || sources.filter(s => shareKeyOf(s) === key).length !== 1) return { error: "ambiguous_source" };
      if (allow) sql.exec("INSERT OR IGNORE INTO share_ok (key, asker, at) VALUES (?, ?, ?)", key, handle, new Date().toISOString());
      else sql.exec("DELETE FROM share_ok WHERE key = ? AND asker = ?", key, handle);
      return { ok: true, source_key: isFileSource(source) ? fileRef(source) : null };
    });
  }

  async shareList() {
    const p = await this.profile().catch(() => ({})), modes = this.shareModes(), oks = this.shareOks();
    const cat = new Map(((await this.ctx.storage.get("catalog:v2"))?.items || []).map((x) => [x.source_id, x]));
    const reqs = this.ctx.storage.sql.exec("SELECT id, key, asker, asker_name, question, at FROM share_req WHERE state = 'open' ORDER BY at DESC LIMIT 50").toArray();
    const removed = removedSourceIds(this.ctx.storage.sql);
    return { items: (p.sourceIndex || []).map((s) => {
      const key = shareKeyOf(s);
      return { key, source_id: s.id, removed: !!s.removed || removed.has(s.id), url: s.url || "", ...s.from ? { from: s.from } : {}, title: cat.get(s.id)?.title || s.label || "", kind: cat.get(s.id)?.kind || "", mode: modes.get(key) || defaultMode(s), ok: [...oks.get(key) || []] };
    }).filter((x) => x.key).concat((await this.contactItems().catch(() => [])).map((c) => ({ key: c.key, url: "", title: c.value, kind: "contact", contact: c.kind, in: c.in, mode: modes.get(c.key) || contactDefault(c), ok: [...oks.get(c.key) || []], ...c.seed ? { seed: c.seed } : {} }))), ...(({ grants: (p.sourceIndex || []).filter(s => !s.removed && !removed.has(s.id)).flatMap(s => [...(oks.get(shareKeyOf(s)) || [])].map(handle => ({ source_id: s.id, handle }))) })), requests: reqs.map((r) => ({ id: r.id, key: r.key, asker: r.asker, name: r.asker_name || "", question: r.question || "", at: r.at })) };
  }
  // their own choice for items, by address: {key: "agent" | "ask"}; an address they do not hold is refused
  async setShare(map) {
    const contacts = await this.contactItems();
    const { kv, sql } = this.ctx.storage;
    const rows = Object.entries(map || {});
    let changed = false;
    this.ctx.storage.transactionSync(() => {
      const profile = kv.get("profile");
      if (!profile) throw httpError(PROFILE_NOT_FOUND, 404);
      const have = new Set([...(profile.sourceIndex || []).map(shareKeyOf), ...contacts.map((c) => c.key)]);
      for (const [k, v] of rows) if (!have.has(k) || !SHARE_MODES.includes(v)) throw httpError(`bad share: ${String(k).slice(0, 60)}`, 400);
      const at = new Date().toISOString(), was = this.shareModes();
      for (const [k, v] of rows) sql.exec("INSERT INTO share (key, mode, at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET mode = excluded.mode, at = excluded.at", k, v, at);
      changed = this.syncHeld();
      // A contact's visibility also affects the public caches.
      if (!changed && rows.some(([k, v]) => k.startsWith("contact:") && (was.get(k) || "ask") !== v)) {
        for (const k of ["style:v5", "persona:v2", "digest:v2", "prompt:self"]) kv.delete(k);
        changed = true;
      }
    });
    return { ...await this.shareList(), changed };
  }
  // the contacts this asker may use (a mail sent by name, agenda.js findEmail): what is open to them; when no address is,
  // the held ones are put to the owner as a request (once while open), and the asker hears they were asked
  async contactsFor(asker, name = "", question = "") {
    if (!asker) return { given: [], asked: 0, held: 0 };
    const items = await this.contactsShared(), held = heldContactKeys(items, this.shareModes(), this.shareOks(), asker);
    const given = items.filter((c) => !held.has(c.key)).map((c) => ({ kind: c.kind, value: c.value }));
    const heldMail = items.filter((c) => c.kind === "email" && held.has(c.key)).map((c) => c.key);
    const asked = given.some((c) => c.kind === "email") ? [] : this.shareAsk(asker, name, question, heldMail);
    return { given, asked: asked.length, held: heldMail.length };
  }
  // someone's question needed items only their owner can open to them: one request per item and person while open
  shareAsk(asker, name, question, keys) {
    if (!asker) return [];
    const at = new Date().toISOString(), made = [];
    for (const key of keys) {
      if (this.ctx.storage.sql.exec("SELECT 1 FROM share_req WHERE key = ? AND asker = ? AND state = 'open'", key, asker).toArray().length) continue;
      const id = crypto.randomUUID();
      this.ctx.storage.sql.exec("INSERT INTO share_req (id, key, asker, asker_name, question, at, state) VALUES (?, ?, ?, ?, ?, ?, 'open')", id, key, asker, String(name || "").slice(0, 120), String(question || "").slice(0, 600), at);
      made.push({ id, key });
    }
    return made;
  }
  // a file link opened (/f/<token>): the item is still theirs, still a file, and open to the person it was given to now
  // (an item set to "ask" since then opens only for those the owner said yes to)
  // a visitor on their page (context/visit-downloads.js): the sources their rule for everyone opens (the visitor grant) and
  // whose own setting is not kept for their yes
  async visitOpen(grant) {
    if (!grant || !["all", "some"].includes(grant.level)) return [];
    const idx = (await this.profile()).sourceIndex || [];
    const keys = await materialGrantKeys(this.ctx.storage, grant);
    const held = heldFor(idx, this.shareModes(), this.shareOks(), null);
    return idx.filter((s) => !held.has(String(s.id)) && (keys === null || keys.has(`${s.id}|${s.url || ""}`)));
  }
  // their scene, written by the model from their own public pages (context/scene-spec.js): { look } or { errs }; { empty } with
  // nothing public to read (the page keeps its default scene). One retry with what failed the check. Nothing is kept here.
  // opts.use: how many scenes each template already has ({id: n}, from the caller), so the pick leans away from crowded ones
  async sceneSpecDraft(opts = {}) {
    const p = await this.profile();
    if (!p?.name) return { errs: ["no profile"] };
    const rows = this.ctx.storage.sql.exec("SELECT source_id, url, idx, text FROM chunks ORDER BY source_id, idx").toArray();
    const held = heldFor(p.sourceIndex || [], this.shareModes(), this.shareOks(), null);
    const m = specMaterial(rows, p.sourceIndex || [], held);
    // Explicit personal picks use only this object's sources, with no shared people index.
    const fromItems = !opts.template && await this.sceneFromItems(p, m, held, opts).catch((e) => ({ errs: [`items: ${e?.message || e}`] }));
    if (fromItems) return fromItems;
    if (m.text.length < 120) return { empty: true, chars: m.text.length };
    const colour = Array.isArray(p.theme) && /^#[0-9a-f]{6}$/i.test(String(p.theme[0] || "")) ? p.theme[0] : null;
    const msgs = (opts.template ? personalPickMessages : specMessages)({ name: p.name, handle: p.handle, affiliation: p.affiliation || "", colour, template: opts.template }, m.text);
    const check = raw => {
      const checked = opts.template ? personalPickCheck(p.look, opts.template, raw, p.handle, m.corpus) : specCheck(raw, p.handle, m.corpus);
      if (checked.errs?.length) logEvent("scene.spec.invalid", { step: opts.template || "auto", count: checked.errs.length,
        reason: checked.errs.map(e => /quote not/.test(e) ? "quote_source" : /neither it/.test(e) ? "word_quote" : /^word /.test(e) ? "word_length" : /^ask label/.test(e) ? "ask_length" : /^English/.test(e) ? "language" : /props for/.test(e) ? "props_count" : /words;/.test(e) ? "words_count" : /^palette/.test(e) ? "palette" : /^template/.test(e) ? "template" : /^no quote/.test(e) ? "missing_quote" : /^affiliation/.test(e) ? "affiliation" : /^bad_/.test(e) ? e.split(" ").slice(0, 2).join(":") : "shape").filter((e, i, a) => a.indexOf(e) === i).join(",") }, "warn");
      return opts.template && checked.look && checked.look.template !== opts.template ? { errs: [`template must be ${opts.template}`] } : checked;
    };
    let raw = await llmJSON(this.env, msgs, { max: opts.template ? 1800 : 3500, tag: "scene spec" }), c = check(raw), tries = 1;
    while (c.errs && tries < 3) {
      raw = await llmJSON(this.env, [...msgs, { role: "assistant", content: JSON.stringify(raw) }, { role: "user", content: `These failed the check; fix them and answer with the whole JSON again: ${c.errs.slice(0, 12).join("; ")}` }], { max: opts.template ? 1800 : 3500, tag: "scene spec retry" });
      c = check(raw); tries++;
    }
    return { ...c, tries, chars: m.text.length };
  }
  // the people-index path (scene-spec.js): their own items only (this handle), none from a source kept for their yes; null
  // when they have too few public items to quote (the chunk path then)
  async sceneFromItems(p, m, held, opts) {
    if (!this.env.PEOPLE_DB) return null;
    const rows = (await this.env.PEOPLE_DB.prepare("SELECT dim, text, quote, url, visibility FROM people_items WHERE handle = ? ORDER BY date DESC").bind(p.handle).all()).results || [];
    const heldUrls = new Set((p.sourceIndex || []).filter((s) => held.has(String(s.id)) && s.url).map((s) => String(s.url)));
    const it = specItems(rows, heldUrls);
    if (it.pub.length < ITEM_MIN) return null;
    const pick = await llmJSON(this.env, pickMessages(p.name, it.brief, opts.use), { max: 400, tag: "scene pick" });
    const template = pick?.template;
    if (!pickable(template)) return { errs: [`pick ${String(template).slice(0, 40)}`], via: "items" };
    // page text (affiliation, tags, asks) is written only for someone who has none yet; theirs is kept otherwise
    // (what of theirs no longer passes the check is left out, so a retry is never asked to fix what it did not write)
    const corpus = `${m.corpus}\n${it.corpus}`, holds = (x) => !!x?.quote && quoteOk(x.quote, corpus);
    let old = p.look && !p.look.default ? { ...p.look } : null;
    if (old) {
      for (const k of ["tags", "asks"]) if (Array.isArray(old[k])) old[k] = old[k].filter(holds);
      if (old.affiliation && !holds(old.affiliation)) delete old.affiliation;
    }
    const text = !old?.asks?.length;
    const msgs = writeMessages({ name: p.name, template, pub: it.pub, ground: groundOf(p.handle), text });
    const opus = { max: 3500, model: "anthropic/claude-opus-5.5" };
    let raw = await llmJSON(this.env, msgs, { ...opus, tag: "scene write" }), c = specCheck(itemSpec(old, template, raw, text), p.handle, corpus), tries = 1;
    while (c.errs && tries < 3) {
      raw = await llmJSON(this.env, [...msgs, { role: "assistant", content: JSON.stringify(raw) }, { role: "user", content: `These failed the check; fix them and answer with the whole JSON again: ${c.errs.slice(0, 12).join("; ")}` }], { ...opus, tag: "scene write retry" });
      c = specCheck(itemSpec(old, template, raw, text), p.handle, corpus); tries++;
    }
    return { ...c, tries, via: "items", template, items: it.pub.length };
  }
  // written and kept as their look, unless a look was put by hand (ops, the first 500): only an automatic one is replaced
  async sceneSpecWrite(force = false, opts = {}) {
    const p = await this.profile();
    if (p?.look && !p.look_auto && !force) return { kept: "hand" };
    const d = await this.sceneSpecDraft(opts);
    if (d.look && !(await this.sceneCommit(sceneVersion(p), d.look, true)).ok) return { kept: "changed" };
    return d;
  }
  async sceneOwnerDraft(prompt) {
    return ownerSceneDraft(this, prompt, (msgs) => llmJSON(this.env, msgs, { max: 3500, tag: "owner scene" }));
  }
  async sceneOwnerCommit(expected, look) {
    if (this.env.SCENE_PAGES !== "on") return { error: "not_enabled" };
    return this.sceneCommit(expected, look, false);
  }
  async sceneCommit(expected, look, auto, translation = false) {
    return commitScene(this, expected, look, auto, translation);
  }
  // their scene's text in a viewer's own language (the product defaults to English; only the words change): made the first time a viewer in that language comes, kept on the look; the template, props, colours and layout
  // stay. Their name is never translated. One try a day per language; a failed one leaves the scene in English
  async sceneLang(lang) {
    const p = await this.profile(), look = p?.look;
    if (!look || !LANG_NAMES[lang]) return look || null;
    if (lookHasLang(look, lang)) return look;
    const tried = p.look_lang_tried || {};
    if (tried[lang] && Date.now() - tried[lang] < 864e5) return look;
    await this.patchProfile({ look_lang_tried: { ...tried, [lang]: Date.now() } });
    const tr = await llmJSON(this.env, [
      { role: "system", content: `Translate the strings of one researcher's page into ${LANG_NAMES[lang]}. Faithful and short; keep technical terms, model and dataset names and acronyms as they are; add nothing, explain nothing. Answer with the same JSON shape, in the same order.` },
      { role: "user", content: JSON.stringify(langSource(look)) }], { max: 2500, model: "anthropic/claude-haiku-5.5" }).catch(() => null);
    const merged = langMerge(look, lang, tr), c = merged ? cleanLook(merged, p.handle) : null;
    if (!c?.look || !lookHasLang(c.look, lang)) return look;
    const saved = await this.sceneCommit(sceneVersion(p), c.look, !!p.look_auto, true);
    return saved.ok ? saved.look : (await this.profile()).look || null;
  }
  async visitDownloads(grant) { return downloadsOf(await this.visitOpen(grant)); }
  async fileAllowed(sourceKey, asker, grant = null) {
    const p = await this.profile();
    const s = (p.sourceIndex || []).find((x) => isFileSource(x) && fileRef(x) === sourceKey);
    if (!s || isRemovedSource(this.ctx.storage.sql, s)) return { ok: false };
    if (asker && asker === p.handle) return { ok: true, name: fileName(s) };
    if (s.check) return { ok: false, held: true };
    // a visitor's link: open only while their page still opens that file to visitors
    if (asker === VISIT_ASKER) return (await this.visitOpen(grant)).some((x) => x === s || fileRef(x) === sourceKey) ? { ok: true, name: fileName(s) } : { ok: false, held: true };
    if (!grant || grant.self) return { ok: false, held: true };
    const effective = (await this.personalGrant(grant, asker));
    const allowed = await materialGrantKeys(this.ctx.storage, effective, heldFor([s], this.shareModes(), this.shareOks(), asker || null));
    return allowed.has(`${s.id}|${s.url || ""}`) ? { ok: true, name: fileName(s) } : { ok: false, held: true };
  }
  // the owner's answer: yes opens that item to that person from now on; no closes the request and nobody is told
  async shareAnswer(id, yes) {
    const r = this.ctx.storage.sql.exec("SELECT key, asker, asker_name, question FROM share_req WHERE id = ? AND state = 'open'", String(id || "")).toArray()[0];
    if (!r) throw httpError("no such request", 404);
    const at = new Date().toISOString();
    this.ctx.storage.sql.exec("UPDATE share_req SET state = ? WHERE id = ?", yes ? "yes" : "no", id);
    if (yes) this.ctx.storage.sql.exec("INSERT OR IGNORE INTO share_ok (key, asker, at) VALUES (?, ?, ?)", r.key, r.asker, at);
    return { ...r, id, yes: !!yes };
  }
  // their agent's own call on the items it may decide, for this asker and this question (share.js judgeMessages):
  // {hold: [item ids], need_ok: [item ids]}; a failed call holds nothing (what it did before) and is logged
  async shareJudge(question, askerRole, recent, items, asked) {
    if (!items.length && !asked.length) return { hold: [], need_ok: [] };
    const p = await this.profile(), notes = (await this.ctx.storage.get("prompt:owner"))?.text || "";
    try {
      const j = await llmJSON(this.env, judgeMessages({ owner: p.name, notes: notes.slice(0, 2e3), asker: String(askerRole || "").slice(0, 300), question: String(question).slice(0, 1500), recent, items, asked }),
        { tag: "share judge", max: 400, model: this.env.SHARE_JUDGE_MODEL || "anthropic/claude-haiku-5.5", schema: shape({ hold: ["string"], need_ok: ["string"], why: "string" }) });
      const ids = new Set(items.map((x) => x.id)), aids = new Set(asked.map((x) => x.id));
      return { hold: (j?.hold || []).filter((x) => ids.has(x)), need_ok: (j?.need_ok || []).filter((x) => aids.has(x)), why: String(j?.why || "").slice(0, 200) };
    } catch (e) { projectLog.error("share judge", 640, e); return { hold: [], need_ok: [], failed: "error" }; }
  }
  // A VOICE CARD: how this person talks, specific enough that their bot does not sound like anyone else's.
  // Built once from their own words (replies, posts, long-form, homepage), with a few hard numbers.
  // Who they are, for register only: their current roles (often several), plus pronouns and birth year ONLY when they state them.
  // Pulled by rule from their own material; nothing is guessed from a name or a photo.
  persona(force = false) { return personaOf(this, force); }

  // For their card: who they are beyond the digest. Their own recent posts and replies (their words only, newest
  // first), the digest, and how they sound.
  cardMaterial() { return cardMaterialOf(this); }

  // What their own writing says about gender, with the words it rests on (never from a name or a photo): stated
  // pronouns, sentence-initial She/Her vs He/His in their own bio, \u5979/\u4ED6 in their own Chinese text. Background
  // (Chinese or not) is never read: nothing on race, origin or physical features.
  identity() { return identityOf(this, { llmJSON, looseJSON, focusLabel }); }

  style(name, force = false) { return styleOf(this, name, force); }

  async ask(question, history = [], askerRole, onPara, opts = {}, remoteLogContext = undefined) {
    return withService("relink-relay", this.env, () => boundarySpan("rpc.ask", {}, async () => {
    return logSpan("person.answer", {}, () => this.askLogged(question, history, askerRole, onPara, opts), opts.logContext);

    }, remoteLogContext, "relink-relay"));
  }
  async askLogged(question, history, askerRole, onPara, opts) {
    if (!question.trim()) throw httpError("question required", 400);
    const p = await this.profile();
    // Follow-ups ("yes, that's what I mean", "and that paper?") only make sense with the last turns: search with them too.
    const recent = history.slice(-4).map((h) => `${h.role === "user" ? "Asker" : "You"}: ${String(h.content).slice(0, 300)}`).join("\n");
    // Looking ahead, in parallel with the retrieval (no added wait): Jev reads the question against this bot's catalogue
    // (and the other people's), and the other people's passages for the question are fetched in case they are needed.
    // When the answer needs the others' work, their passages go in (no look-up pass for them); when the question is
    // plainly about one item of this bot's, that item goes in whole (no look-up pass for its details).
    // what this bot opens to this asker (its own rules): everything, some kinds or files, or its summary only
    const grant = opts.grant || null, allow = await this.grantKeys(grant);
    // a visitor on the person's own page (scene "visit", context/scene-page.js), with context strictly isolated: this person's own material only, within what they open to anyone. No other person's passages, catalogue
    // or name reaches the turn (others, the look-ahead over theirs, look-ups of members), no contact of any kind, no file
    // handed over, no event layer; and never as the owner
    const solo = opts.scene === "visit";
    if (solo && (grant?.self || grant?.asker || !grant)) throw httpError("a visit is anonymous and needs the visitor grant", 400);
    const cat0 = await this.ctx.storage.get("catalog:v2");
    const cat = allow && cat0 ? { ...cat0, items: (cat0.items || []).filter((x) => allow.has(`${x.source_id}|${x.url || ""}`)) } : cat0;
    const others0 = solo ? [] : (opts.others || []).filter((o) => !opts.reach || opts.reach[o.handle]), ahead = opts.prefetch !== false && this.env.PREFETCH !== "off";
    const tA = Date.now();
    const pickP = ahead && cat?.items?.length ? jevPick(this.env, question, p.handle, others0.map((o) => o.handle), recent ? recent.split("\n") : [], true, { [p.handle]: cat }).catch((e) => (projectLog.error("jevPick", 860, e), null)) : Promise.resolve(null);
    const theirsP = ahead && others0.length ? withTimeout(Promise.all(others0.map((o) => memberPassages(this.env, o.handle, question, 6, opts.reach?.[o.handle] || null).catch(() => []))), 8e3, "their passages").catch(() => null) : Promise.resolve(null);
    // who decides on each item (share.js): for anyone but the owner, their agent weighs the items it may decide
    // for this asker and question, in parallel with the retrieval (no added wait), and says which items needing the
    // owner's yes this question would need; those are asked of the owner and the asker hears that they were
    const isSelf = !!grant?.self, materialAccess = isSelf || grant?.level === "all" || grant?.level === "some";
    const heldNow = isSelf ? new Set() : await this.heldSet(grant);
    // the contacts their material holds are items too: "agent" ones go to the judge with the rest, "ask" ones
    // not yet said yes to for this asker are withheld and may be put to the owner
    const contacts = !materialAccess || isSelf ? [] : await this.contactsShared().catch(() => []);
    const heldC0 = !materialAccess || isSelf ? new Set() : solo ? new Set(contacts.map((c) => c.key)) : await this.contactHeld(grant);
    const cItem = (c, i, tag) => ({ id: `${tag}${i + 1}`, kind: "contact", title: `${c.kind} (in ${c.in.join(", ").slice(0, 120)})`, key: c.key });
    const contactAgent = contacts.filter((c) => !heldC0.has(c.key)).map((c, i) => cItem(c, i, "K")), contactAsk = contacts.filter((c) => heldC0.has(c.key)).map((c, i) => cItem(c, i, "Q"));
    // a person with no catalogue written yet (it is made only on request, so most have none): the judge reads their
    // sources by label and opening text instead, with no model call, so an item kept for
    // their yes is still asked for
    const jc0 = cat0 || (materialAccess && !isSelf && this.env.SHARE_JUDGE === "on" ? await this.catalog(false, true).then((d) => d && { items: (d.items || []).map((x) => ({ ...x, title: x.label || x.project || "", takeaway: x.head || "" })) }).catch(() => null) : null);
    // what the owner already said yes to for this asker is theirs to have: never weighed again, so a yes is
    // not followed by a refusal
    const okd = new Set();
    if (materialAccess && !isSelf && grant?.asker) { const oks = this.shareOks(); for (const s0 of p.sourceIndex || []) if ((oks.get(shareKeyOf(s0)) || new Set()).has(grant.asker)) okd.add(String(s0.id)); }
    const jc = jc0 ? { ...jc0, items: (jc0.items || []).filter((x) => (!allow || allow.has(`${x.source_id}|${x.url || ""}`)) && !okd.has(String(x.source_id))) } : jc0;
    const needsVerification = new Set((p.sourceIndex || []).filter((s) => s.check || s.removed).map((s) => String(s.id)));
    const askItems = [...!isSelf && jc0 ? (jc0.items || []).filter((x) => !x.check && !needsVerification.has(String(x.source_id)) && heldNow.has(String(x.source_id))) : [], ...contactAsk];
    const judgeP = !isSelf && this.env.SHARE_JUDGE === "on" && materialAccess && (jc?.items?.length || askItems.length || contactAgent.length)
      ? withTimeout(this.shareJudge(question, askerRole, recent, [...jc?.items || [], ...contactAgent], askItems), 2500, "share judge").catch(() => ({ hold: [], need_ok: [], failed: "timeout" })) : Promise.resolve(null);
    const [{ hits: hits0, debug }, judged] = await Promise.all([this.retrieve(question, p.name, 8, recent, grant), judgeP]);
    const keyOf = (x) => `${x.source_id}|${x.url || ""}`;
    const holdKeys = new Set((jc?.items || []).filter((x) => judged?.hold?.includes(x.id)).map(keyOf));
    // contacts the judge holds for this asker join those set to "ask"
    const heldC = new Set([...heldC0, ...contactAgent.filter((x) => judged?.hold?.includes(x.id)).map((x) => x.key)]);
    const hits = hits0.filter((h) => !holdKeys.has(keyOf(h))).map((h) => heldC.size > heldC0.size ? { ...h, text: withheldContacts(h.text, heldC) } : h).map((h) => solo ? { ...h, text: noContacts(h.text) } : h);
    const catU = holdKeys.size && cat ? { ...cat, items: cat.items.filter((x) => !holdKeys.has(keyOf(x))) } : cat;
    const allowU = holdKeys.size ? new Set([...allow || this.ctx.storage.sql.exec("SELECT DISTINCT source_id, COALESCE(url, '') AS url FROM chunks").toArray().map(keyOf)].filter((k) => !holdKeys.has(k))) : allow;
    let needLine = "", shareNeed = [];
    const need = askItems.filter((x) => judged?.need_ok?.includes(x.id));
    if (need.length) {
      const bySrc = new Map((p.sourceIndex || []).map((x) => [String(x.id), x]));
      const keys = [...new Set(need.map((x) => x.key || shareKeyOf(bySrc.get(String(x.source_id)))).filter(Boolean))];
      shareNeed = keys;
      needLine = grant?.asker
        ? "Part of your material that bears on this question is something you give only once you yourself say yes to this person, and it has been put to you. Tell them plainly you will check and pass it on if you agree. Never hint at what it holds or name it."
        : "Part of your material that bears on this question is something you give only to people you say yes to, and this asker has not signed in as anyone. Say plainly it is not something you share here. Never hint at what it holds or name it.";
    }
    // Jev keeps no one waiting: at most half a second past the retrieval, else the answer goes on without its picks
    const pick = await Promise.race([pickP, new Promise((r) => setTimeout(() => r(null), 500))]);
    const theirs = await theirsP;
    const needOthers = theirs && (pick?.needs_others == null || pick.needs_others >= 0.5);
    const others = others0.map((o, i) => ({ ...o, passages: needOthers ? theirs[i] || [] : o.passages || [] }));
    const mine = (pick?.picks || []).filter((x) => x.handle === p.handle);
    const whole = mine[0] && mine[0].p >= 0.6 && (mine[1]?.p ?? 0) <= mine[0].p - 0.1 ? catU.items.find((x) => x.id === mine[0].id && (x.read === "db" || x.read === "file") && x.kind !== "feed") : null;
    const wholeText0 = whole ? whole.read === "file" ? await this.fileText(whole, 14e3) : this.itemText(whole, 1e4) : "";
    const wholeText = isSelf ? wholeText0 : solo ? noContacts(wholeText0) : withheldContacts(wholeText0, heldC);
    const used = wholeText ? hits.filter((h) => !(h.source_id === whole.source_id && (h.url || "") === (whole.url || ""))) : hits;
    const index = p.sourceIndex || [];
    let citationNumber = Math.max(0, ...index.filter((s) => /^S\d+$/.test(s.id)).map((s) => Number(s.id.slice(1))));
    const crawlCitations = new Map(index.filter((s) => s.origin === "prebuilt" && /^[a-f0-9]{16}$/.test(s.id)).map((s) => [s.id, `S${++citationNumber}`]));
    const citationFor = (id) => crawlCitations.get(id) || id;
    const ctxBlock = grant?.level === "summary" ? `[S0] ${p.name}: public summary\n${(await this.digest().catch(() => ({}))).summary || ""}` : [...wholeText ? [`[${citationFor(whole.source_id)}] ${whole.title} (${whole.url}), the whole item\n${wholeText}`] : [], ...used.map((h) => `[${citationFor(h.source_id)}] ${h.project} (${h.url})
${h.text}`)].join("\n\n");
    const ahead_ = { ms: Date.now() - tA, jev_ms: pick?.ms ?? null, needs_others: pick?.needs_others ?? null, others_given: needOthers ? others.length : 0, whole: whole ? whole.id : null, share: judged ? { hold: judged.hold, need_ok: judged.need_ok, held: heldNow.size, ...judged.failed ? { failed: judged.failed } : {} } : null };
    const catalogue = (catU?.items || []).map((x) => `${x.id} [${x.kind}] ${x.title}${x.takeaway ? ` — ${x.takeaway.slice(0, 200)}` : ""}${x.keywords?.length ? ` (${x.keywords.join(", ")})` : ""}`).join("\n");
    const zhQ = /[一-鿿]/.test(question);
    const first = p.name.split(" ")[0];
    // assembled for this turn: the bot's own persona card (who it is, how it talks), the network's rules for the
    // material, the tools, then this turn's inputs (scene, photo, asker, channel, the conversation, other people, CONTEXT)
    const limited = !isSelf && (grant?.level !== "all" || needsVerification.size > 0 || cat0?.items?.some((item) => item.check));
    const self = limited ? { text: `You are the personal agent of ${p.name}. Answer only from the material available in CONTEXT.` } : await this.selfPrompt(false, p.kind === "archive" ? opts.reach || null : null);
    // preset (presetsAll): the network tells the asker about this person; the CONTEXT is what was gathered in public
    if (opts.preset) self.text = presetSelf(p, opts.preset);
    const allowedSources = index.filter((s) => !allowU || allowU.has(`${s.id}|${s.url || ""}`));
    const gh = [...new Set(allowedSources.map((x) => (String(x.url).match(/github\.com\/([^/?#]+)/i) || [])[1]).filter(Boolean))];
    const cross = !solo && (opts.thread?.length || others.length);
    // contacts given from outside their pages (an invitation's, §4.5): the confirmed ones this asker may have, for the
    // owner every one with what is still unconfirmed; what their pages spell out reaches the answer through the material
    const given = solo || (!isSelf && grant?.level !== "all") ? [] : (isSelf ? await this.contactItems().catch(() => []) : contacts).filter((c) => c.seed && !c.material && (isSelf || !heldC.has(c.key)));
    const givenBlock = given.length ? `[contact] ${p.name}'s contact details on file, not from their pages${isSelf ? " (a candidate is one they have not confirmed as theirs yet)" : ""}:\n${given.map((c) => `- ${c.kind}: ${c.value}${isSelf && c.seed.status !== "confirmed" ? " (candidate)" : ""}`).join("\n")}` : "";
    const ctxAll = givenBlock ? `${ctxBlock}${ctxBlock ? "\n\n" : ""}${givenBlock}` : ctxBlock;
    // their uploaded files this asker may be handed now (file-share.js): what is held for the owner's yes, or held by their
    // agent for this question, is not offered; a public summary offers none
    const fileHeld = new Set([...heldNow, ...(p.sourceIndex || []).filter((s0) => (allowU && !allowU.has(`${s0.id}|${s0.url || ""}`)) || holdKeys.has(`${s0.id}|${s0.url || ""}`)).map((s0) => String(s0.id))]);
    const offered = solo || !materialAccess ? [] : filesOffered(
      index.filter((s) => isFileSource(s) && !isRemovedSource(this.ctx.storage.sql, s) && (isSelf || !s.check)), fileHeld, citationFor
    );
    const fileLink = offered.length ? async (cid) => { const f = offered.find((x) => String(x.cid).toUpperCase() === cid); if (!f) return null; const url = await fileUrl(this.env, { handle: p.handle, source_key: f.source_key, asker: isSelf ? p.handle : grant?.asker || "" }); return url ? { cid: f.cid, name: f.name, url } : null; } : null;
    const sysFor0 = turnSystem(self.text, gh, opts.scene || "chat", { ...opts, askerRole, catalogue, ...solo ? { visitName: oneScriptName(p.name, question) } : {}, share: [shareLine(grant), needLine, filesLine(offered), okd.size ? "Part of your material you held back earlier you have since said yes to giving this person: it is in CONTEXT now, so give it to them plainly (if you told them you would check, say you did and you agreed)." : ""].filter(Boolean).join("\n") }, cross ? crossBlock({ ...opts, others }) : "", ctxAll);
    const sysFor = opts.preset ? (...a) => `${sysFor0(...a)}\n\n${PRESET_LAST}` : sysFor0;
    this.lastQuestion = question;
    const model = opts.model || personModel(this.env);
    const { answer, citations, draws, docs, extras, lookup, files: sentFiles } = await generateAnswer({
      profile: p, citationFor, files: this.env.RL, question, history, markup: opts.markup, onPara, systemPrompt: sysFor,
      lookup: async (target) => {
        const current = isSelf ? null : await this.grantKeys(grant);
        const fresh = current ? [...allowU].filter((key) => current.has(key)) : null;
        return this.lookup(target, null, { allow: fresh, all: grant?.level === "all", reach: solo ? {} : opts.reach || null, self: isSelf, asker: grant?.asker, contacts: [...heldC], solo });
      },
      complete: (messages, emit) => stream(this.env, messages, 8e3, emit, true, model), fileLink, docOrigin: assetOrigin(this.env),
    });
    return { handle: p.handle, name: p.name, ...shareNeed.length ? { share_need: shareNeed } : {}, ...sentFiles?.length ? { files: sentFiles } : {}, answer, citations, draws, docs, material: (ctxBlock + extras).slice(0, 2e4), lookup, ahead: ahead_, retrieval: { ...debug, hits: hits.map((h) => ({ id: h.source_id, project: h.project, score: +h.score.toFixed(3), kw: h.kw })) } };
  }
  // what visitors on their page asked that their open material does not answer (context/scene-gaps.js): kept for the owner
  // only, as a prompt to add material; the visit route adds, /self reads and drops
  async visitGap(q) { const next = gapKeep(await this.ctx.storage.get("visit:gaps"), q); await this.ctx.storage.put("visit:gaps", next); return next.length; }
  async visitGaps() { return gapsShown(await this.ctx.storage.get("visit:gaps")); }
  async visitGapDrop(id) { const next = gapDrop(await this.ctx.storage.get("visit:gaps"), String(id || "")); await this.ctx.storage.put("visit:gaps", next); return gapsShown(next); }
  async ping(b) {
    const why = Array.isArray(b?.why_you) ? b.why_you : [];
    if (!why.length) throw httpError("why_you required: point to their work", 400);
    const item = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      from: String(b.from || "anonymous"),
      role: String(b.role || "unknown"),
      intent: String(b.intent || "collab"),
      why_you: why,
      offer: b.offer ?? null,
      note: String(b.note || "").slice(0, 2e3)
    };
    this.ctx.storage.sql.exec("INSERT INTO mailbox (id, at, item) VALUES (?, ?, ?)", item.id, item.at, JSON.stringify(item));
    return { queued: true, id: item.id };
  }
  async mailbox() {
    return this.ctx.storage.sql.exec("SELECT item FROM mailbox ORDER BY at DESC LIMIT 50").toArray().map((r) => JSON.parse(r.item));
  }
};

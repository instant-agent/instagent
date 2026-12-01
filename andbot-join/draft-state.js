import { withService, logSpan, createLogger, traceContext } from "../relink-relay/live/observability.js";
const projectLog = createLogger("andbot-join", "andbot-join/draft-state.js");
import { DurableObject } from "cloudflare:workers";
import { keepPics } from "./pics.js";
import { READER_LEASE_MS } from "./reader-queue.js";
import { errorOf, putNote } from "./note-lang.js";
import { buildOwnerCheck, draftOfBot } from "./contact-owner.js";
// the upload failure this file names itself, in English too (note-lang.js); any other reason is kept as it came
const SIZE_MISMATCH = "上传大小不匹配，请重试", SIZE_MISMATCH_EN = "The upload's size did not match; please try again";

const KEEP_MS = 7 * 86400e3;
export const LOOP_MAX = 60, LOOP_HOLD = 30 * 60e3;
export const loopBackoff = (trips) => Math.min(600e3, 5e3 * 2 ** Math.max(0, trips - 1));
// bots one agent on one device may build (11-03: 3, for someone who also sets up a colleague's on their computer)
export const DEVICE_BOTS = 3;
const MAX_FILE = 25 * 1024 * 1024, MAX_BYTES = 300 * 1024 * 1024, MAX_FILES = 300;
const ACTIVE = new Set(["queued", "uploading", "reading", "waiting"]);
const uuid = () => crypto.randomUUID();
const gcKey = key => "gc:" + key;
const failure = (error, message = error) => ({ error, message });
const publicItem = ({ text, sourceKey, key, textKey, uploadKey, ...item }) => item;
const digest = async (value) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), x => x.toString(16).padStart(2, "0")).join("");

// aims: how many goals and interests they said in the chat; with those, a person who sent nothing to read can still
// confirm (30-user test, 11-02: "投资" + "早期" or "找工作" + "算法" was told "还没收到你的资料" and never got a link)
export function draftState(meta, items = [], { aims = 0 } = {}) {
  if (!meta) return failure("not_found");
  const visible = items.filter(x => !x.removed);
  const activity = { queued: 0, uploading: 0, reading: 0, waiting: 0, done: 0, failed: 0, total: visible.length };
  for (const item of visible) {
    if (item.status === "uploading" && item.uploadState !== "transferring") activity.queued++;
    else if (Object.hasOwn(activity, item.status)) activity[item.status]++;
    else if (item.status === "error" || item.status === "upload_error") activity.failed++;
  }
  const busy = items.some(x => ACTIVE.has(x.status));
  const build = meta.build;
  const confirmationActive = !!meta.confirm && Date.parse(meta.confirm.until) > Date.now();
  const confirmed = confirmationActive && meta.confirm.ready !== false;
  const pendingPublication = confirmationActive && meta.confirm.ready === false;
  let phase = meta.deleted ? "deleted" : build?.state === "running" ? "building"
    : build?.state === "done" ? "completed" : build?.state === "warnings" ? "completed_with_warnings"
      : build?.state === "failed" ? "failed" : confirmed ? "confirming" : busy ? "processing"
        : activity.done ? "ready" : "collecting";
  const frozen = !!build || confirmationActive || !!meta.deleted;
  return {
    meta, items: visible.map(publicItem), revision: meta.revision || 0, stateSeq: meta.stateSeq || 0, phase,
    activity, capabilities: { uploadConcurrency: 3, readConcurrency: 1, buildConcurrency: 1 },
    allowedActions: {
      submit: !frozen && !busy, edit: !frozen && !busy,
      // a link that could not be read is left out, not a reason to stop (11-02: one unreadable docs page gave
      // 409 materials_failed and the page had no way forward); what was left out is listed on the page
      confirm: (!frozen || pendingPublication) && !build && !busy && (activity.done > 0 || aims > 0),
      clear: !build && !meta.deleted, cancelConfirmation: confirmationActive && !build,
      retryBuild: build?.state === "failed" || build?.state === "warnings",
      replace: !frozen, retry: !frozen, cancel: !frozen,
    },
    sum: { items: visible.length, done: activity.done, chars: visible.reduce((n, x) => n + (x.chars || 0), 0) },
  };
}

// All short state transitions use one storage transaction. R2 and service I/O stay outside it.
export class ReliableDraft extends DurableObject {
  async init(meta, tokenHash, remoteLogContext = undefined) {
    return withService("andbot-join", this.env, () => logSpan("draft.init", {}, async () => {
    return this.ctx.storage.transaction(async storage => {
      if (await storage.get("meta")) return { ok: true, existing: true };
      const { inviteeId, ...input } = meta;
      await storage.put({ meta: { ...input, nameSource: input.name ? "manual" : undefined, created: Date.now(), status: "ready", revision: 0 }, tok: tokenHash, items: [], n: 0, bytes: 0,
        ...(inviteeId ? { draftCredentialOwner: { inviteeId } } : {}) });
      await storage.setAlarm(Date.now() + KEEP_MS);
      return { ok: true };
    });

    }, remoteLogContext, "andbot-join"));
  }
  async creation(operationId, fingerprint, op = false) {
    const id = /^[\w-]{8,100}$/.test(operationId || "") ? operationId : uuid();
    return this.ctx.storage.transaction(async storage => {
      const key = "create:" + id, old = await storage.get(key);
      if (old) return old.fingerprint === fingerprint ? old.result : failure("operation_conflict");
      const now = Date.now(), recent = ((await storage.get("w")) || []).filter(t => now - t < 3600e3);
      if (!op && recent.length >= 12) return failure("too_many");
      const bytes = crypto.getRandomValues(new Uint8Array(24));
      const result = { id: Array.from(bytes.slice(0, 8), x => x.toString(16).padStart(2, "0")).join(""), token: Array.from(bytes.slice(8), x => x.toString(16).padStart(2, "0")).join("") };
      recent.push(now);
      await storage.put({ [key]: { fingerprint, result, at: now }, w: recent });
      return result;
    });
  }
  // a limiter object (named _dev:<device bucket>, 11-03): how many drafts this device and agent made in the window
  // (the same request again within ten minutes, an agent retrying a dropped connection, is not counted twice)
  async uses(limit, windowMs, same = "") {
    return this.ctx.storage.transaction(async storage => {
      const now = Date.now(), recent = ((await storage.get("u")) || []).filter(x => now - (x.t ?? x) < windowMs);
      if (same && recent.some(x => x.s === same && now - x.t < 600e3)) return { ok: true, again: true };
      if (recent.length >= limit) return failure("too_many");
      recent.push({ t: now, s: same }); await storage.put("u", recent);
      return { ok: true };
    });
  }
  // a limiter object (_dev:<bucket>, _c:<contact>): the bots built under it, [{draft, handle, node}]
  async bots() { return (await this.ctx.storage.get("bots")) || []; }
  // Called after a draft has committed its build, before ingest or ownership writes.
  // Competing builds for one web session converge on this contact's durable object.
  async reservePersonalBuild(draft, handle) {
    const key = "personalBuild";
    const prior = await this.ctx.storage.get(key);
    if (prior?.draft === draft && prior.handle === handle) return { ok: true };
    if (prior && await this.env.DRAFT.get(this.env.DRAFT.idFromName(prior.draft)).builtHandle()) return { error: "contact_has_bot" };
    return this.ctx.storage.transaction(async storage => {
      const current = await storage.get(key);
      if (current?.draft === draft && current.handle === handle) return { ok: true };
      if (current?.draft !== prior?.draft || current?.handle !== prior?.handle) return { error: "contact_has_bot" };
      await storage.put(key, { draft, handle });
      return { ok: true };
    });
  }
  async botAdd(entry) {
    return this.ctx.storage.transaction(async storage => {
      const list = ((await storage.get("bots")) || []).filter(x => x.draft !== entry.draft);
      list.push({ ...entry, at: Date.now() }); await storage.put("bots", list);
      return { ok: true };
    });
  }
  // a draft whose bot was built and not deleted since
  async builtHandle() { const meta = await this.ctx.storage.get("meta"); return meta?.build && !meta.deleted ? meta.build.handle || "" : ""; }
  // this draft built the bot, or builds onto it (contact-owner.js draftOfBot): where that bot's owner's words belong
  async ofBot(handle) { return draftOfBot(await this.ctx.storage.get("meta"), handle); }
  // BYO agents (11-03, the user: "要限制一台可识别设备和软件的构建接入数量，不然可能创建很多假人"): one bot per chat account in
  // an event, and at most DEVICE_BOTS bots from one agent on one device. The chat account is the hard limit (a number or
  // an account is not free to make); the device bucket only makes faking slower, as an agent can always make a new id.
  async botLimits(meta, options) {
    if (options.by === "operator") return null;
    const node = options.node || meta.node || "", contact = String(options.contact || meta.contact || "").toLowerCase();
    const others = async (name, sameNode) => {
      const out = [];
      for (const x of await this.env.DRAFT.get(this.env.DRAFT.idFromName(name)).bots()) {
        if (x.draft === meta.id || (sameNode && (x.node || "") !== node)) continue;
        const h = await this.env.DRAFT.get(this.env.DRAFT.idFromName(x.draft)).builtHandle();
        if (h) out.push(h);
      }
      return out;
    };
    if (contact) { const mine = await others("_c:" + contact, this.env.INTERCONTEXT_NETWORK !== "off"); if (mine.length) return { ...failure("contact_has_bot", `This chat account already has a bot here: @${mine[0]}.`), handle: mine[0] }; }
    if (meta.device && (await others("_dev:" + meta.device, false)).length >= DEVICE_BOTS) return failure("device_full", `One agent on one device builds at most ${DEVICE_BOTS} bots.`);
    return null;
  }
  async _change(kind, payload, options, change) {
    const opts = options || {}, id = opts.operationId;
    if (id && !/^[\w-]{8,100}$/.test(id)) return failure("bad_operation");
    const fingerprint = id ? await digest(kind + JSON.stringify(payload)) : "";
    const result = await this.ctx.storage.transaction(async storage => {
      const opKey = id && "op:" + id, previous = opKey && await storage.get(opKey);
      if (previous) {
        if (previous.fingerprint !== fingerprint) return failure("operation_conflict");
        if (previous.status === "done") return previous.result;
        if (opts.resume && previous.result) return previous.result;
      }
      const meta = await storage.get("meta"), items = (await storage.get("items")) || [];
      if (!meta) return failure("not_found");
      if (meta.deleted && kind !== "wipe") return failure("draft_deleted");
      if (!previous && opts.revision !== undefined && Number(opts.revision) !== (meta.revision || 0)) return failure("revision_conflict");
      const oldItems = new Map(items.map(item => [item.iid, structuredClone(item)])), oldConfirm = structuredClone(meta.confirm);
      const data = { meta, items, settledAttempts: [], n: (await storage.get("n")) || 0, bytes: (await storage.get("bytes")) || 0, aims: ((await storage.get("aims")) || []).length };
      const before = opts.idleNoWrite ? JSON.stringify([meta, items, data.n, data.bytes]) : "";
      const value = change(data);
      if (value?.error) return value;
      // an alarm that found nothing to do writes nothing: every write is a billed row, and claim-read runs on every alarm
      // (11-15: 385M rows written in a month, ~4 per alarm, while ~13 drafts looped)
      if (opts.idleNoWrite && value?.idle && !data.settledAttempts.length && JSON.stringify([data.meta, data.items, data.n, data.bytes]) === before) return { ...value, unchanged: true };
      data.meta.stateSeq = (data.meta.stateSeq || 0) + 1;
      await storage.put({ meta: data.meta, items: data.items, n: data.n, bytes: data.bytes });
      const updateOperation = async (operationId, status, result, error) => {
        if (!operationId) return;
        const recordKey = "op:" + operationId, old = (await storage.get(recordKey)) || {};
        await storage.put(recordKey, { ...old, status, result, error, at: Date.now() });
      };
      // Cleanup intent and operation receipts commit atomically with their state transitions.
      for (const item of data.items) {
        const old = oldItems.get(item.iid) || {};
        if (kind === "read-result" && old.textKey && item.textKey !== old.textKey) {
          await storage.put(gcKey(old.textKey), { key: old.textKey, at: Date.now() });
        }
        if (item.uploadKey && item.uploadKey !== old.uploadKey) {
          await storage.put("attempt:" + item.attemptId, { uploadId: item.uploadId, attemptId: item.attemptId, version: item.attemptVersion, key: item.uploadKey, producerSettled: false, disposition: "active" });
          await storage.put(gcKey(item.uploadKey), { key: item.uploadKey, attemptId: item.attemptId, at: item.uploadLeaseUntil + 1000 });
        }
        if (item.uploadState === "transferring" && item.attemptId !== old.attemptId) await updateOperation(item.uploadId, "pending");
        if (item.uploadState === "committed" && old.uploadState !== "committed") {
          await updateOperation(item.uploadId, "done", publicItem(item));
          const attempt = await storage.get("attempt:" + item.attemptId);
          if (attempt) await storage.put("attempt:" + item.attemptId, { ...attempt, producerSettled: true, disposition: "committed" });
        }
        if (item.status === "upload_error" && old.status !== "upload_error") {
          await updateOperation(item.uploadId, "failed", undefined, "upload_interrupted");
          const attempt = item.attemptId && await storage.get("attempt:" + item.attemptId);
          if (attempt) {
            await storage.put("attempt:" + item.attemptId, { ...attempt, disposition: "discarded" });
            await storage.put(gcKey(attempt.key), { key: attempt.key, attemptId: item.attemptId, at: Date.now() });
          }
        }
        if (item.kind === "text" && item.status === "error" && old.status === "uploading") await updateOperation(item.batchId, "failed", undefined, "text_save_failed");
        if (item.kind === "text" && item.sourceKey && item.status === "queued" && old.status === "uploading") await updateOperation(item.batchId, "done", publicItem(item));
        const cancelled = (item.removed || item.status === "cancelled" || item.status === "ignored") && (item.removed !== old.removed || item.status !== old.status || item.version !== old.version);
        if (cancelled) {
          for (const key of [item.key, item.textKey, item.sourceKey, item.uploadKey, old.uploadKey].filter(Boolean)) {
            const attemptId = key === item.uploadKey || key === old.uploadKey || key === item.key ? item.attemptId : undefined;
            const recordKey = gcKey(key), previous = (await storage.get(recordKey)) || {};
            await storage.put(recordKey, { ...previous, key, ...(attemptId ? { attemptId } : {}), at: Date.now() });
          }
          const attempt = item.attemptId && await storage.get("attempt:" + item.attemptId);
          if (attempt) await storage.put("attempt:" + item.attemptId, { ...attempt, disposition: "discarded" });
          if (item.uploadId) await updateOperation(item.uploadId, "failed", undefined, "cancelled");
          if (item.kind === "text" && item.batchId) await updateOperation(item.batchId, "failed", undefined, "cancelled");
        }
      }
      for (const settled of data.settledAttempts) {
        const recordKey = "attempt:" + settled.attemptId, attempt = await storage.get(recordKey);
        if (!attempt || attempt.key !== settled.key || attempt.uploadId !== settled.uploadId) continue;
        const item = data.items.find(item => item.uploadId === settled.uploadId);
        const committed = item && item.attemptId === settled.attemptId && item.key === settled.key && item.uploadState === "committed" && !item.removed && !["cancelled", "ignored"].includes(item.status);
        await storage.put(recordKey, { ...attempt, producerSettled: true, disposition: committed ? "committed" : "discarded" });
        if (!committed) await storage.put(gcKey(settled.key), { key: settled.key, attemptId: settled.attemptId, at: Date.now() });
      }
      if (oldConfirm?.operationId && !data.meta.confirm && oldConfirm.ready === false) await updateOperation(oldConfirm.operationId, "failed", undefined, "cancelled");
      if (data.meta.confirm?.operationId && data.meta.confirm.ready && !oldConfirm?.ready) {
        const receipt = await storage.get("op:" + data.meta.confirm.operationId);
        if (receipt) await updateOperation(data.meta.confirm.operationId, "done", receipt.result);
      }
      if (opKey) await storage.put(opKey, { kind, fingerprint, status: opts.pending ? "pending" : "done", result: value, at: Date.now() });
      return value;
    });
    if (!result?.error && !result?.unchanged) await this.schedule();
    return result;
  }
  // one place every alarm is set: never sooner than the loop breaker allows, and no write when the time is the same
  async armAt(t) {
    const at = Math.max(t, this.loopFloor || 0), cur = await this.ctx.storage.getAlarm();
    if (cur !== at) await this.ctx.storage.setAlarm(at);
  }
  // loop breaker (11-15): more than LOOP_MAX alarms in a minute is never real work (a read or a build step takes seconds).
  // Each trip spaces the next alarms 5 s apart, doubling per trip up to 10 minutes, for 30 minutes; said once per trip
  loopCheck(now = Date.now()) {
    const w = this.loopWin && now - this.loopWin.at < 60e3 ? this.loopWin : (this.loopWin = { at: now, n: 0 });
    if (++w.n > LOOP_MAX && !w.tripped) {
      w.tripped = true; this.loopTrips = (this.loopTrips || 0) + 1; this.loopAt = now;
      projectLog.error("draft alarm loop", 220, JSON.stringify({ n: w.n, trips: this.loopTrips, backoffMs: loopBackoff(this.loopTrips) }));
    }
    this.loopFloor = this.loopTrips && now - this.loopAt < LOOP_HOLD ? now + loopBackoff(this.loopTrips) : 0;
  }
  async operation(id) {
    const result = await this.ctx.storage.get("op:" + id);
    return result ? { status: result.status, result: result.result, error: result.error } : failure("not_found");
  }
  async state() {
    return draftState(await this.ctx.storage.get("meta"), (await this.ctx.storage.get("items")) || [], { aims: ((await this.ctx.storage.get("aims")) || []).length });
  }
  _guard(data, { busy = true, confirmation = false } = {}) {
    if (data.meta.deleted) return failure("draft_deleted");
    if (data.meta.build) return failure("draft_frozen", "Bot construction has started; material is frozen.");
    if (!confirmation && data.meta.confirm && Date.parse(data.meta.confirm.until) > Date.now()) return failure("confirmation_pending");
    if (busy && data.items.some(x => ACTIVE.has(x.status))) return failure("draft_busy", "Materials are still being processed.");
    return null;
  }
  _append(data, item) {
    const entry = { iid: (++data.n).toString(36), role: "self", status: "queued", version: 1, added: Date.now(), ...item };
    data.items.push(entry); data.meta.status = "reading";
    return publicItem(entry);
  }
  async patch(body, options) {
    return this._change("patch", body, options, data => {
      const blocked = this._guard(data); if (blocked) return blocked;
      if (typeof body.name === "string") {
        data.meta.name = body.name.trim().slice(0, 80);
        data.meta.nameSource = data.meta.name ? "manual" : undefined;
      }
      data.meta.revision = (data.meta.revision || 0) + 1;
      return { meta: data.meta };
    });
  }
  async _add(item) {
    return this._change("internal-add", {}, {}, data => {
      const blocked = this._guard(data, { busy: false }); if (blocked) return blocked;
      return this._append(data, item);
    });
  }
  async addText(text, label = "", options) {
    const input = String(text).trim();
    if (!input) return failure("empty");
    if (input.length > 200000) return failure("too_long");
    const opts = { ...(options || {}), operationId: options?.operationId || uuid(), pending: true, resume: true };
    const reserved = await this._change("text", { text: input, label }, opts, data => {
      // a chat sends whenever it likes (10-31): its text joins a batch still being read
      const blocked = this._guard(data, { busy: !opts.whileBusy }); if (blocked) return blocked;
      data.meta.revision = (data.meta.revision || 0) + 1;
      const item = this._append(data, { kind: "text", status: "uploading", reservedAt: Date.now(), sourcePendingUntil: Date.now() + 120000, batchId: opts.operationId, label: label || input.split("\n")[0].slice(0, 40) });
      const current = data.items.find(x => x.iid === item.iid);
      current.sourceKey = `drafts/${data.meta.id}/source/${item.iid}-v1.txt`;
      return item;
    });
    if (reserved.error) return reserved;
    const current = ((await this.ctx.storage.get("items")) || []).find(x => x.iid === reserved.iid);
    if (!current || current.removed || current.status === "cancelled") { await this._finishOperation(opts.operationId, null, "cancelled"); return failure("cancelled"); }
    if (current.status !== "uploading" && current.sourceKey && (await this.operation(opts.operationId)).status === "done") return reserved;
    try {
      await this.env.FILES.put(current.sourceKey, input, { httpMetadata: { contentType: "text/plain; charset=utf-8" } });
      const result = await this._change("commit-text", {}, {}, data => {
        const item = data.items.find(x => x.iid === current.iid);
        if (!item || item.removed || item.status === "cancelled" || data.meta.build) return { cancelled: true };
        if (item.status === "uploading" || item.status === "error") item.status = "queued";
        item.sourcePendingUntil = 0;
        return publicItem(item);
      });
      if (result.cancelled || result.error) { await this.queueCleanup(current.sourceKey); return failure("cancelled"); }
      await this._finishOperation(opts.operationId, result);
      return result;
    } catch {
      await this._change("text-failed", {}, {}, data => {
        const item = data.items.find(x => x.iid === current.iid);
        if (item && item.status === "uploading") { item.status = "error"; putNote(item, "文字保存失败，请重试提交", "Could not save the text; please submit it again"); }
        return { ok: true };
      });
      await this._finishOperation(opts.operationId, reserved, "text_save_failed");
      return failure("text_save_failed");
    }
  }
  async addLinks(links, options) {
    const input = [...new Set(links.map(x => String(x).trim()).filter(Boolean))];
    if (!input.length) return failure("empty");
    if (input.some(x => { try { const u = new URL(/^https?:\/\//i.test(x) ? x : "https://" + x); return !/^https?:$/.test(u.protocol); } catch { return true; } })) return failure("bad_link");
    return this._change("links", input, options, data => {
      const blocked = this._guard(data, { busy: !options?.whileBusy }); if (blocked) return blocked;
      const have = new Set(data.items.filter(x => x.kind === "link" && !x.removed).map(x => x.url));
      const fresh = input.filter(x => !have.has(x));
      if (have.size + fresh.length > 40) return failure("too_many_links");
      const batchId = options?.operationId || uuid();
      // (a link the organizers prepared keeps that mark, 11-02)
      const added = fresh.map(url => this._append(data, { kind: "link", batchId, url, label: url.replace(/^https?:\/\//, "").slice(0, 80), ...options?.by ? { by: options.by } : {} }));
      if (added.length) data.meta.revision = (data.meta.revision || 0) + 1;
      return { added, batchId };
    });
  }
  async reserveBatch(files, options) {
    if (!Array.isArray(files) || !files.length) return failure("empty");
    if (files.some(f => !f || !Number.isSafeInteger(f.size) || f.size <= 0 || f.size > MAX_FILE || !String(f.path || "").trim() || String(f.path).length > 400)) return failure("file_too_large");
    if (new Set(files.map(f => f.clientId)).size !== files.length || files.some(f => !/^[\w-]{1,100}$/.test(f.clientId || ""))) return failure("bad_file");
    return this._change("batch", files, options, data => {
      const blocked = this._guard(data); if (blocked) return blocked;
      if (data.items.filter(x => x.kind === "file" && !x.removed).length + files.length > MAX_FILES) return failure("too_many_files");
      const bytes = files.reduce((n, f) => n + f.size, 0);
      if (data.bytes + bytes > MAX_BYTES) return failure("draft_full");
      const batchId = uuid(), result = [];
      for (const file of files) {
        const uploadId = uuid();
        const item = { kind: "file", batchId, uploadId, clientId: file.clientId, path: file.path, label: file.path, size: file.size, type: String(file.type || "application/octet-stream").slice(0, 100), shot: !!file.shot, status: "uploading", uploadState: "reserved", reservedAt: Date.now(), quotaReleased: false };
        this._append(data, item);
        result.push({ clientId: file.clientId, uploadId, path: file.path });
      }
      data.bytes += bytes; data.meta.revision = (data.meta.revision || 0) + 1;
      return { batchId, files: result };
    });
  }
  async beginUpload(uploadId, batchId) {
    const result = await this._change("begin-upload", {}, {}, data => {
      const item = data.items.find(x => x.uploadId === uploadId && x.batchId === batchId);
      if (!item) return failure("not_found");
      const blocked = this._guard(data, { busy: false }); if (blocked) return blocked;
      if (["cancelled", "ignored"].includes(item.status) || item.removed) return failure("cancelled");
      if (item.key && item.uploadState === "committed") return { done: true, result: publicItem(item) };
      if (item.uploadLeaseUntil > Date.now()) return failure("operation_pending");
      const attemptId = uuid();
      item.uploadState = "transferring"; item.status = "uploading"; item.uploadLeaseUntil = Date.now() + 120000;
      item.attemptId = attemptId; item.attemptVersion = item.version || 1; item.uploadKey = `drafts/${data.meta.id}/files/${uploadId}/${attemptId}`;
      return { uploadId, attemptId, key: item.uploadKey, size: item.size, type: item.type };
    });
    return result;
  }
  async finishUpload(uploadId, attemptId, key, actualSize) {
    let cleanup = false;
    const result = await this._change("finish-upload", {}, {}, data => {
      data.settledAttempts.push({ uploadId, attemptId, key });
      const item = data.items.find(x => x.uploadId === uploadId);
      if (!item || item.removed || ["cancelled", "ignored", "upload_error"].includes(item.status) || item.attemptId !== attemptId || (item.attemptVersion || 1) !== (item.version || 1) || data.meta.deleted) { cleanup = true; return { cancelled: true, staleAttempt: !!item && item.attemptId !== attemptId }; }
      if (item.key === key && item.uploadState === "committed") return publicItem(item);
      if (actualSize !== item.size) { cleanup = true; item.status = "upload_error"; putNote(item, "上传大小不匹配，请重新上传", "The upload's size did not match; please upload it again"); item.uploadLeaseUntil = 0; return failure("size_mismatch"); }
      item.key = key; item.uploadKey = undefined; item.uploadLeaseUntil = 0; item.uploadState = "committed";
      item.status = "queued"; delete item.note;
      return publicItem(item);
    });
    if (result?.error === "size_mismatch") await this.failUpload(uploadId, attemptId, key, SIZE_MISMATCH);
    if (cleanup || result?.error === "draft_deleted") {
      if (result?.error === "draft_deleted") await this.settleDiscardedUpload(uploadId, attemptId, key);
      await this.queueCleanup(key); if (!result.staleAttempt) await this._finishOperation(uploadId, null, "cancelled"); return failure(result?.error || "cancelled");
    }
    return result;
  }
  async failUpload(uploadId, attemptId, key, reason, reasonEn) {
    const result = await this._change("fail-upload", {}, {}, data => {
      data.settledAttempts.push({ uploadId, attemptId, key });
      const item = data.items.find(x => x.uploadId === uploadId);
      // Failure to deliver the commit receipt is not a failed upload. A committed
      // immutable object may already be read (or under construction) by this point.
      if (item && item.attemptId === attemptId && item.key === key && item.uploadState === "committed" && !item.removed && !["cancelled", "ignored"].includes(item.status)) {
        return { ok: true, committed: true, result: publicItem(item) };
      }
      if (item && item.attemptId === attemptId && (item.attemptVersion || 1) === (item.version || 1) && !item.removed && !["cancelled", "ignored"].includes(item.status)) {
        item.status = "upload_error"; item.uploadState = "failed"; item.uploadLeaseUntil = 0; putNote(item, reason || "上传失败，请重试", reasonEn || (reason === SIZE_MISMATCH ? SIZE_MISMATCH_EN : reason ? "" : "Upload failed; please try again"));
      }
      return { ok: true };
    });
    if (result.committed) return result;
    if (result?.error === "draft_deleted") await this.settleDiscardedUpload(uploadId, attemptId, key);
    await this.queueCleanup(key);
    return result;
  }
  async settleDiscardedUpload(uploadId, attemptId, key) {
    await this.ctx.storage.transaction(async storage => {
      const attempt = await storage.get("attempt:" + attemptId);
      if (!attempt || attempt.uploadId !== uploadId || attempt.key !== key) return;
      await storage.put("attempt:" + attemptId, { ...attempt, producerSettled: true, disposition: "discarded" });
      await storage.put(gcKey(key), { key, attemptId, at: Date.now() });
    });
  }
  async patchItem(iid, body, options) {
    return this._change("patch-item", { iid, body }, options, data => {
      const blocked = this._guard(data); if (blocked) return blocked;
      const item = data.items.find(x => x.iid === iid && !x.removed); if (!item) return failure("not_found");
      if (body.role === "self" || body.role === "about") item.role = body.role;
      data.meta.revision = (data.meta.revision || 0) + 1;
      return publicItem(item);
    });
  }
  async itemAction(iid, action, body = {}, options) {
    let keys = [], cancelledOperations = [], replacementKey;
    if (action === "replace") {
      if (!String(body.text || "").trim() || String(body.text).length > 200000) return failure("bad_text");
      const meta = await this.ctx.storage.get("meta"); if (!meta || meta.deleted || meta.build) return failure("draft_frozen");
      replacementKey = `drafts/${meta.id}/source/${uuid()}.txt`;
      // A delayed GC record recovers a crash between the R2 write and the local commit.
      await this.queueCleanup(replacementKey, 10 * 60000);
      await this.env.FILES.put(replacementKey, String(body.text).trim(), { httpMetadata: { contentType: "text/plain; charset=utf-8" } });
    }
    const result = await this._change("item-" + action, { iid, body }, options, data => {
      const blocked = this._guard(data, { busy: false }); if (blocked) return blocked;
      const item = data.items.find(x => x.iid === iid && !x.removed); if (!item) return failure("not_found");
      if (action === "retry") {
        if (item.status !== "error" && item.status !== "failed" && item.status !== "upload_error") return failure("not_retryable");
        item.version = (item.version || 1) + 1;
        item.status = item.uploadState === "failed" ? "uploading" : "queued"; delete item.note;
        if (item.kind === "text" && !item.text && !item.sourceKey) return failure("source_missing");
      } else {
        if (action === "replace" && (!String(body.text || "").trim() || String(body.text).length > 200000)) return failure("bad_text");
        item.version = (item.version || 1) + 1; item.status = action === "ignore" ? "ignored" : "cancelled";
        item.waiting = false; item.ignored = action === "ignore"; if (action === "ignore") putNote(item, "已忽略", "Ignored"); else putNote(item, "已取消", "Cancelled");
        item.removed = action === "remove" || action === "replace";
        keys = [item.key, item.textKey, item.sourceKey, item.uploadKey].filter(Boolean);
        if (item.uploadId) cancelledOperations.push(item.uploadId);
        if (item.kind === "text" && item.batchId) cancelledOperations.push(item.batchId);
        for (const child of data.items.filter(x => x.parentIid === iid && !x.removed)) {
          child.version = (child.version || 1) + 1; child.status = "cancelled"; child.removed = true;
          keys.push(child.key, child.textKey, child.sourceKey, child.uploadKey);
        }
        if (!item.quotaReleased) { data.bytes = Math.max(0, data.bytes - (item.size || 0)); item.quotaReleased = true; }
        if (action === "replace") this._append(data, { kind: "text", batchId: item.batchId, replacementOf: iid, label: "替代材料", sourceKey: replacementKey });
      }
      data.meta.revision = (data.meta.revision || 0) + 1;
      return { ok: true, item: publicItem(item) };
    });
    for (const key of keys.filter(Boolean)) await this.queueCleanup(key);
    for (const id of cancelledOperations) await this._finishOperation(id, null, "cancelled");
    if (replacementKey) {
      const adopted = ((await this.ctx.storage.get("items")) || []).some(x => x.sourceKey === replacementKey && !x.removed);
      if (!adopted) await this.queueCleanup(replacementKey);
    }
    return result;
  }
  async removeItem(iid, options) { return this.itemAction(iid, "remove", {}, options); }
  async queueCleanup(key, delay = 0) {
    if (!key) return;
    const recordKey = gcKey(key), old = await this.ctx.storage.get(recordKey);
    await this.ctx.storage.put(recordKey, { ...old, key, at: Math.min(old?.at ?? Infinity, Date.now() + delay) });
    await this.schedule();
  }
  async wipe(options) {
    let keys = [], cancelledOperations = [];
    const result = await this._change("wipe", {}, options, data => {
      if (data.meta.build) return failure("draft_frozen");
      data.meta.deleted = Date.now(); data.meta.name = ""; data.meta.confirm = null; data.meta.revision = (data.meta.revision || 0) + 1;
      for (const item of data.items) {
        item.version = (item.version || 1) + 1; item.status = "cancelled"; item.removed = true;
        keys.push(item.key, item.textKey, item.sourceKey, item.uploadKey); delete item.text;
        if (item.uploadId) cancelledOperations.push(item.uploadId);
        if (item.kind === "text" && item.batchId) cancelledOperations.push(item.batchId);
      }
      data.bytes = 0;
      return { ok: true };
    });
    for (const key of keys.filter(Boolean)) await this.queueCleanup(key);
    for (const id of cancelledOperations) await this._finishOperation(id, null, "cancelled");
    return result;
  }
  async start() { await this.schedule(); return { ok: true }; }
  async _finishOperation(id, result, error) {
    if (!id) return;
    const key = "op:" + id, previous = await this.ctx.storage.get(key);
    if (previous?.error === "cancelled" && !error) return;
    if (previous) await this.ctx.storage.put(key, { ...previous, status: error ? "failed" : "done", result, error });
  }
  async confirm(handle, options = {}, remoteLogContext = undefined) {
    return withService("andbot-join", this.env, () => logSpan("draft.confirm", {}, async () => {
    if (!/^[a-z][a-z0-9-]{2,23}$/.test(handle)) return failure("bad_handle");
    if (!(await this.isHandleFree(handle))) return failure("handle_taken");
    const named = await this.chooseName(handle);
    if (named?.error) return named;
    const result = await this._change("confirm", { handle }, { ...options, pending: true }, data => {
      const blocked = this._guard(data, { confirmation: true }); if (blocked) return blocked;
      if (!data.meta.name) return failure("need_name");
      // what could not be read is left out (11-02); with nothing read at all, what they said they want is enough
      if (!data.items.some(x => x.status === "done" && !x.removed) && !data.aims) return failure("nothing_read");
      const existing = data.meta.confirm;
      if (existing && Date.parse(existing.until) > Date.now()) {
        if (data.meta.handle !== handle) return failure("confirmation_pending");
      } else {
        const code = "J" + crypto.getRandomValues(new Uint8Array(6)).reduce((s, n) => s + "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[n % 29], "");
        data.meta.handle = handle;
        data.meta.confirm = { code, until: new Date(Date.now() + 48 * 3600e3).toISOString(), live: this.env.CONFIRM_LIVE === "1", ready: false, operationId: options.operationId, revision: data.meta.revision || 0 };
      }
      if (this.env.INTERCONTEXT_NETWORK === "off" && data.meta.confirm.live) data.meta.confirm.web = true;
      return { live: data.meta.confirm.live, code: data.meta.confirm.code, until: data.meta.confirm.until, handle, node: data.meta.node || "" };
    });
    if (result.error) return result;
    try {
      const meta = await this.ctx.storage.get("meta");
      if (!meta || meta.confirm?.code !== result.code) return failure("confirmation_cancelled");
      if (result.live) await this.env.RL.put("code:" + result.code, JSON.stringify({ join: meta.id, node: result.node, role: "attendee", until: result.until }), { expirationTtl: 48 * 3600 });
      await this._change("confirm-ready", {}, {}, data => {
        if (data.meta.confirm?.code === result.code) data.meta.confirm.ready = true;
        return { ok: true };
      });
      await this._finishOperation(options.operationId, result);
      return result;
    } catch {
      await this._finishOperation(options.operationId, null, "confirmation_unavailable");
      return failure("confirmation_unavailable");
    }

    }, remoteLogContext, "andbot-join"));
  }
  async chooseName(handle) {
    const meta = await this.ctx.storage.get("meta"), items = (await this.ctx.storage.get("items")) || [];
    if (!meta) return failure("not_found");
    if (meta.name) return { ok: true };
    const blocked = this._guard({ meta, items }, { confirmation: true }); if (blocked) return blocked;
    if (!items.some(item => item.status === "done" && !item.removed) && !((await this.ctx.storage.get("aims")) || []).length) return failure("nothing_read");
    if (this._nameTask) return this._nameTask;
    const task = (async () => {
      let timeout;
      let suggested = "";
      try {
        suggested = await Promise.race([
          this.inferName(meta, items),
          new Promise(resolve => { timeout = setTimeout(() => resolve(""), 12000); }),
        ]);
      } catch { /* A chosen handle is a safe display name when no evidence-backed name is available. */ }
      finally { clearTimeout(timeout); }
      return this._change("choose-name", {}, {}, data => {
        const blocked = this._guard(data, { confirmation: true }); if (blocked) return blocked;
        if (data.meta.name) return { ok: true }; // A name typed while the model ran always wins.
        if ((data.meta.revision || 0) !== (meta.revision || 0)) return failure("revision_conflict");
        data.meta.name = suggested || handle;
        data.meta.nameSource = suggested ? "suggested" : "handle";
        return { ok: true };
      });
    })();
    this._nameTask = task;
    try { return await task; }
    finally { if (this._nameTask === task) this._nameTask = null; }
  }
  async cancelConfirmation(options) {
    let code;
    const result = await this._change("cancel-confirmation", {}, options, data => {
      if (data.meta.build) return failure("draft_frozen");
      code = data.meta.confirm?.code; data.meta.confirm = null;
      data.meta.revision = (data.meta.revision || 0) + 1;
      return { ok: true };
    });
    if (code) await this.env.RL.delete("code:" + code);
    return result;
  }
  async claim(code, contact, channel) {
    const meta = await this.ctx.storage.get("meta");
    if (!meta || !meta.confirm || meta.confirm.code !== code || Date.parse(meta.confirm.until) <= Date.now()) return failure("no_such_code");
    if (channel === "web" && this.env.INTERCONTEXT_NETWORK === "off" &&
        (!meta.confirm.ready || !meta.confirm.web || (meta.contact && meta.contact !== contact))) return failure("forbidden");
    if (meta.build) return meta.build.contact === contact ? { ok: true, already: true, handle: meta.build.handle } : failure("code_used");
    return this.startBuild({ handle: meta.handle, contact, channel, by: "code", confirmationCode: code });
  }
  async startBuild(options) {
    const before = await this.ctx.storage.get("meta");
    if (!before) return failure("not_found");
    if (before.build) return options.by !== "operator" && before.build.contact !== options.contact ? failure("forbidden") : { ok: true, already: true, handle: before.build.handle, build: before.build };
    const handle = options.handle || before.handle;
    // a speaker's draft builds onto the bot prepared for their talk (worker.js setRole): that handle is theirs
    const claimed = !!before.role?.handle && before.role.handle === handle;
    if (!claimed && !(await this.isHandleFree(handle))) return failure("handle_taken");
    if (!this.env.OPS_KEY) return failure("not_configured");
    // one bot per person (11-30, B1): a contact the registry says owns a bot already never gets a second one from an old
    // draft, by the review page, the chat or the operator (the contact the build binds as owner); nothing is built while
    // that cannot be checked
    const owned = await buildOwnerCheck(this.env, options.contact, handle);
    if (owned) return owned;
    const limited = await this.botLimits(before, options);
    if (limited) return limited;
    const started = await this._change("start-build", options, {}, data => {
      if (data.meta.build) return options.by !== "operator" && data.meta.build.contact !== options.contact ? failure("forbidden") : { ok: true, already: true, handle: data.meta.build.handle };
      if (options.by === "im") {
        if (data.meta.contact && data.meta.contact !== options.contact) return failure("forbidden");
        // late: confirmed while reading, built past the wait; pages still on the logged-in reader come in later
        const blocked = this._guard(data, options.late ? { busy: false } : undefined); if (blocked) return blocked;
      }
      if (data.items.some(x => ACTIVE.has(x.status) && !(options.late && x.status === "waiting"))) return failure("draft_busy");
      // a link that could not be read is left out of the bot; goals said in the chat are enough material (11-02)
      if (!data.items.some(x => x.status === "done" && !x.removed) && !data.aims) return failure("nothing_read");
      if (options.confirmationCode && (data.meta.confirm?.code !== options.confirmationCode || Date.parse(data.meta.confirm.until) <= Date.now())) return failure("no_such_code");
      if (options.by === "code" && options.channel === "web" && this.env.INTERCONTEXT_NETWORK === "off" && data.meta.contact && data.meta.contact !== options.contact) return failure("forbidden");
      // "figs" (11-05, the user: "好多人的介绍画面其实都没有头像"): the pictures read from their pages into the bot, the profile
      // photo as its avatar; worker.js STEPS has had it since 11-03, but it was never put here, so no build ever ran it
      const steps = Object.fromEntries(["ingest", "member", "catalog", "style", "figs", "cards", "avatar", "owner", "endpoint", "domain"].map(step => [step, "pending"]));
      data.meta.handle = handle; data.meta.status = "building";
      data.meta.build = { id: uuid(), logContext: traceContext(), handle, node: options.node || data.meta.node || "", contact: options.contact || "", channel: options.channel || "", by: options.by, state: "running", started: Date.now(), sourceRevision: data.meta.revision || 0, sourceItems: data.items.filter(x => x.status === "done" && !x.removed).map(x => ({ iid: x.iid, version: x.version || 1 })), steps, notes: {} };
      return { ok: true, handle };
    });
    if (started.ok && !started.already) {
      const entry = { draft: before.id, handle: started.handle, node: options.node || before.node || "" }, contact = String(options.contact || before.contact || "").toLowerCase();
      if (contact && options.by !== "operator") await this.env.DRAFT.get(this.env.DRAFT.idFromName("_c:" + contact)).botAdd(entry);
      if (before.device) await this.env.DRAFT.get(this.env.DRAFT.idFromName("_dev:" + before.device)).botAdd(entry);
    }
    return started;
  }
  async retryBuild(options = {}, remoteLogContext = undefined) {
    return withService("andbot-join", this.env, () => logSpan("draft.retryBuild", {}, async () => {
    const meta = await this.ctx.storage.get("meta");
    if (!meta?.build || !["failed", "warnings"].includes(meta.build.state)) return failure("not_retryable");
    let verifyIngest = meta.build.uncertain === "ingest";
    if (verifyIngest && this.env.INTERCONTEXT_NETWORK === "off") {
      // No profile after the failed import: retry the same operation from the frozen draft.
      // Relay enforces the draft identity again when it commits the profile.
      try { verifyIngest = !await this.isHandleFree(meta.build.handle); }
      catch { return failure("build_result_unknown"); }
    }
    if (verifyIngest) {
      try {
        const response = await this.env.RELAY.fetch(new Request(`https://relay/a/${meta.build.handle}/card`, { headers: { "x-relay-key": this.env.OPS_KEY || "" } }));
        if (!response.ok) return failure("build_result_unknown");
        const card = await response.json();
        if (card["x-andbot"]?.verification?.operationId !== meta.build.id) return failure("build_result_unknown", "Cannot safely determine whether the previous import completed.");
        const redigest = await this.env.RELAY.fetch(new Request(`https://relay/admin/redigest/${meta.build.handle}`, { method: "POST", headers: { "x-relay-key": this.env.OPS_KEY || "" } }));
        if (!redigest.ok) return failure("build_result_unknown");
      } catch { return failure("build_result_unknown"); }
    }
    return this._change("retry-build", {}, options, data => {
      const build = data.meta.build;
      if (!build || !["failed", "warnings"].includes(build.state)) return failure("not_retryable");
      if (build.id !== meta.build.id) return failure("not_retryable");
      if (verifyIngest) build.steps.ingest = "done";
      for (const step of Object.keys(build.steps)) if (build.steps[step] === "error" || build.steps[step] === "running") build.steps[step] = "pending";
      delete build.uncertain; build.state = "running"; data.meta.status = "building";
      return { ok: true, handle: build.handle };
    });

    }, remoteLogContext, "andbot-join"));
  }
  async schedule() {
    const meta = await this.ctx.storage.get("meta"); if (!meta) return;
    const items = (await this.ctx.storage.get("items")) || [], now = Date.now(), due = [];
    if (meta.build?.state === "running") due.push(now + 50);
    else if (!meta.deleted && !meta.build) {
      const reading = items.find(x => x.status === "reading");
      if (reading) due.push((reading.readStarted || now) + (reading.readLeaseMs || 120000));
      else if (items.some(x => x.status === "queued")) due.push(now + 50);
    }
    for (const item of items) {
      if (item.status === "uploading") due.push(item.uploadLeaseUntil || item.reservedAt + 10 * 60000);
    }
    const cleanup = await this.ctx.storage.list({ prefix: "gc:", limit: 1000 });
    for (const record of cleanup.values()) due.push(Math.max(now + 250, record.at || now));
    if (!meta.build && !meta.deleted) due.push(meta.created + KEEP_MS);
    if (meta.deleted) {
      const lease = Math.max(0, ...items.map(x => Math.max(x.uploadLeaseUntil || 0, x.sourcePendingUntil || 0)));
      if (lease > now) due.push(lease + 1000);
    }
    if (due.length) await this.armAt(Math.max(now + 25, Math.min(...due)));
    else if (await this.ctx.storage.getAlarm() !== null) await this.ctx.storage.deleteAlarm();
  }
  async cleanup() {
    const garbage = await this.ctx.storage.list({ prefix: "gc:", limit: 1000 });
    const items = (await this.ctx.storage.get("items")) || [], now = Date.now();
    for (const [recordKey, record] of garbage) {
      if (record.at > now) continue;
      const attempt = record.attemptId && await this.ctx.storage.get("attempt:" + record.attemptId);
      const adopted = items.some(item => !item.removed && !["cancelled", "ignored"].includes(item.status) && [item.key, item.textKey, item.sourceKey].includes(record.key));
      if (adopted) {
        if (attempt && !attempt.producerSettled) { await this.ctx.storage.put(recordKey, { ...record, at: now + 30000 }); continue; }
        await this.ctx.storage.delete(recordKey);
        if (attempt) await this.ctx.storage.delete("attempt:" + record.attemptId);
        continue;
      }
      if (attempt?.disposition === "active") { await this.ctx.storage.put(recordKey, { ...record, at: now + 1000 }); continue; }
      const active = items.find(item => (item.uploadKey === record.key && item.uploadLeaseUntil > now) || (item.sourceKey === record.key && item.sourcePendingUntil > now));
      const activeUntil = active && Math.max(active.uploadLeaseUntil || 0, active.sourcePendingUntil || 0);
      if (active && !active.removed && active.status === "uploading") {
        await this.ctx.storage.put(recordKey, { ...record, at: activeUntil + 1000 }); continue;
      }
      try {
        await this.env.FILES.delete(record.key);
        if (attempt && !attempt.producerSettled) {
          const checks = (record.checks || 0) + 1;
          await this.ctx.storage.put(recordKey, { ...record, checks, at: now + Math.min(3600000, 1000 * 2 ** Math.min(checks, 12)) });
        } else if (active) await this.ctx.storage.put(recordKey, { ...record, at: activeUntil + 1000 });
        else { await this.ctx.storage.delete(recordKey); if (attempt) await this.ctx.storage.delete("attempt:" + record.attemptId); }
      } catch (error) {
        const attempts = (record.attempts || 0) + 1;
        await this.ctx.storage.put(recordKey, { ...record, attempts, at: now + Math.min(60000, 1000 * 2 ** Math.min(attempts, 6)), error: String(error?.message || error).slice(0, 160) });
      }
    }
  }
  async alarm() {
    this.loopCheck();
    try {
    await this.cleanup();
    const meta = await this.ctx.storage.get("meta"); if (!meta) return;
    if (!meta.build && !meta.deleted && Date.now() - meta.created >= KEEP_MS) { await this.wipe(); await this.schedule(); return; }
    const claimed = await this._change("claim-read", {}, { idleNoWrite: true }, data => {
      const now = Date.now();
      const expiredUploads = [];
      for (const item of data.items) {
        if (item.status === "uploading" && (item.uploadLeaseUntil || item.reservedAt + 10 * 60000) <= now) { item.status = item.kind === "file" ? "upload_error" : "error"; item.version = (item.version || 1) + 1; putNote(item, "上传已中断，请重新选择文件重试", "The upload was interrupted; choose the file again and retry"); item.uploadLeaseUntil = 0; expiredUploads.push(item.uploadId || item.batchId); }
        if (item.status === "reading" && (item.readStarted || 0) + (item.readLeaseMs || 120000) <= now) {
          if (item.waiting && item.readLeaseMs === READER_LEASE_MS) {
            item.status = "waiting"; putNote(item, "浏览器暂时不可用，等待重试", "The browser is unavailable for now; waiting to retry");
          } else {
            item.status = "error"; putNote(item, "读取超时，请重试", "Reading timed out; please try again"); item.version = (item.version || 1) + 1;
          }
        }
      }
      if (data.meta.deleted || data.meta.build) return { idle: true, expiredUploads };
      if (data.items.some(x => x.status === "reading")) return { idle: true, expiredUploads };
      const item = data.items.find(x => x.status === "queued"); if (!item) return { idle: true, expiredUploads };
      item.status = "reading"; item.readStarted = now; item.readLeaseMs = 120000;
      return { item: structuredClone(item), expiredUploads };
    });
    if (meta.build?.state === "running") { await this.buildStep(meta); await this.schedule(); return; }
    if (claimed.item) {
      const item = claimed.item;
      let result;
      try { result = await this.read(item); } catch (error) { result = errorOf(error); }
      await this.applyReadResult(item.iid, item.version || 1, result);
    }
    } finally { await this.finalizeDeletion(); await this.schedule(); }
  }
  async finalizeDeletion() {
    await this.ctx.storage.transaction(async storage => {
      const meta = await storage.get("meta"); if (!meta?.deleted || meta.finalized) return;
      const items = (await storage.get("items")) || [];
      const operations = await storage.list({ prefix: "op:" });
      const pending = items.some(item => Math.max(item.uploadLeaseUntil || 0, item.sourcePendingUntil || 0) > Date.now()) || (await storage.list({ prefix: "gc:", limit: 1 })).size > 0;
      for (const [key, record] of operations) {
        if (record.kind === "wipe") continue;
        if (pending) await storage.put(key, { kind: record.kind, fingerprint: record.fingerprint, status: "failed", error: "draft_deleted", at: record.at });
        else await storage.delete(key);
      }
      const minimal = pending ? items.map(item => ({ iid: item.iid, removed: true, status: "cancelled", version: item.version, uploadId: item.uploadId, attemptId: item.attemptId, attemptVersion: item.attemptVersion, uploadKey: item.uploadKey, uploadLeaseUntil: item.uploadLeaseUntil, sourceKey: item.sourceKey, sourcePendingUntil: item.sourcePendingUntil, key: item.key, textKey: item.textKey, quotaReleased: true })) : [];
      await storage.put({ meta: { id: meta.id, created: meta.created, deleted: meta.deleted, scrubbed: true, finalized: !pending, revision: meta.revision, stateSeq: (meta.stateSeq || 0) + 1 }, items: minimal, bytes: 0 });
    });
  }
  async applyReadResult(iid, version, result) {
    const meta = await this.ctx.storage.get("meta"), items = (await this.ctx.storage.get("items")) || [];
    const item = items.find(x => x.iid === iid);
    const parentValid = (entries, current) => !current.parentIid || entries.some(parent => parent.iid === current.parentIid && !parent.removed && !["cancelled", "ignored"].includes(parent.status) && (parent.version || 1) === current.parentVersion);
    if (!meta || meta.deleted || meta.build || !item || item.removed || (item.version || 1) !== version || !ACTIVE.has(item.status) || !parentValid(items, item)) return { stale: true };
    let textKey;
    const text = String(result.text || "").trim();
    if (text) {
      // Preserve the previously committed public text if a browser write is interrupted or replayed.
      const attempt = item.waiting ? "-" + uuid() : "";
      textKey = `drafts/${meta.id}/text/${iid}-v${version}${attempt}.md`;
      await this.queueCleanup(textKey, 15 * 60000);
      await this.env.FILES.put(textKey, text, { httpMetadata: { contentType: "text/markdown; charset=utf-8" } });
    }
    // the pictures the read brought (a page's own, its profile photo marked): kept in R2 beside the text, listed on the
    // item, given to the bot's figure library and avatar at its build (11-03, the user)
    const picKeys = text && Array.isArray(result.pics) ? await keepPics(this.env.FILES, `drafts/${meta.id}/pics/${iid}-v${version}`, result.pics) : [];
    const saved = await this._change("read-result", {}, {}, data => {
      const current = data.items.find(x => x.iid === iid);
      if (data.meta.build || !current || current.removed || (current.version || 1) !== version || !ACTIVE.has(current.status) || !parentValid(data.items, current)) return { stale: true };
      if (textKey) { current.textKey = textKey; current.chars = text.length; current.preview = text.replace(/\s+/g, " ").slice(0, 160); }
      // each note in both languages (note-lang.js): the reader's own, or the words for its status here
      if (result.wait || result.deferred) { current.status = "waiting"; current.waiting = true; current.site = result.wait?.site || current.site; if (result.note) putNote(current, result.note, result.note_en, Infinity); else if (result.wait?.site === "feishu") putNote(current, "等待云端浏览器读取公开文档", "Waiting for the cloud browser to read the public doc"); else putNote(current, "等待浏览器补读，可取消或替换材料", "Waiting for a browser to read it; you can cancel or replace it"); }
      else if (result.skip || result.dup) { current.status = "skipped"; if (result.skip) putNote(current, result.skip, result.skip_en, Infinity); else putNote(current, "这篇已经读过", "Already read"); }
      else if (result.error || result.challenge || !text) { current.status = "error"; if (result.error) putNote(current, result.error, result.error_en); else if (result.challenge) putNote(current, "网站需要人工验证，可以换用文字或截图", "The site asks for human verification; send the text or a screenshot instead"); else putNote(current, "没有读到文字", "No text came through"); }
      else { current.status = "done"; putNote(current, result.note || "", result.note_en, Infinity); if (picKeys.length) current.pics = picKeys; }
      if (result.title) current.title = String(result.title).slice(0, 120);
      if (current.status !== "waiting") delete current.waiting;
      // Keep pasted source for a controlled retry; source is never included in public state.
      data.meta.status = data.items.some(x => ACTIVE.has(x.status)) ? "reading" : "ready";
      return { ok: true, status: current.status };
    });
    if (saved.stale || saved.error) { if (textKey) await this.queueCleanup(textKey); for (const k of picKeys) await this.queueCleanup(k.key); }
    // the misses log (11-02, the user: what is not read now is said to be handled later, logged, and done by hand
    // if need be): every page or file that ended without text, and the skips worth a look (worker.js skipCode)
    else if (saved.ok && typeof this.noteMiss === "function") {
      const note = String(result.skip || result.error || "").slice(0, 200) || (result.challenge ? "网站需要人工验证" : "没有读到文字");
      const code = saved.status === "error" ? (result.giveUp ? `reader_${result.giveUp}` : result.challenge ? "verify" : "error") : saved.status === "skipped" && !result.dup ? this.missCodeOf?.(note) : null;
      if (code) await this.noteMiss({ ...item, note }, code, note);
    }
    return saved;
  }
  async startReader(iid, version = 1) {
    return this._change("start-reader", {}, {}, data => {
      if (data.meta.deleted) return { stale: true };
      const item = data.items.find(x => x.iid === iid && !x.removed);
      // built while this page waited on the logged-in reader (buildWhenRead, 11-05): it is still read, and what it brings,
      // its pictures too, goes to the live bot (worker.js readerResult). It stays "waiting" for that; until 11-05 the
      // queue dropped every such page unread
      if (data.meta.build) {
        if (!item || (item.version || 1) !== version || item.status !== "waiting") return { stale: true };
        if (data.meta.build.state === "running") return { busy: true };
        item.readStarted = Date.now();
        return { ok: true, late: true };
      }
      if (!item || (item.version || 1) !== version || ["done", "error", "failed", "cancelled", "ignored", "skipped"].includes(item.status)) return { stale: true };
      if (item.status !== "waiting") return { busy: true };
      if (data.items.some(x => x.status === "reading")) return { busy: true };
      item.status = "reading"; item.waiting = true; item.readStarted = Date.now(); item.readLeaseMs = READER_LEASE_MS;
      putNote(item, "浏览器正在读取", "A browser is reading it");
      return { ok: true };
    });
  }
  async releaseReader(iid, version = 1) {
    return this._change("release-reader", {}, {}, data => {
      const item = data.items.find(x => x.iid === iid && !x.removed);
      if (item && (item.version || 1) === version && item.status === "reading" && item.waiting) {
        item.status = "waiting"; putNote(item, "浏览器暂时不可用，等待重试", "The browser is unavailable for now; waiting to try again");
      }
      return { ok: true };
    });
  }
}

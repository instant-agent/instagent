// The logged-in browser's queue (the "_reader" Draft object's storage): which job to read next, and which come back unread.
import { READ_TRIES, paceOf, liVerdict, liSkip } from "./sites.js";

export const READER_LEASE_MS = 15 * 60000;
export const readerLeaseActive = (job, now) => !!job.lease && now - job.lease < READER_LEASE_MS;
export const hourOf = (t = Date.now()) => new Date(t).toISOString().slice(0, 13);
// a site's pace is kept per line (11-04, reader-lines.js): each line is its own reader account, so line b has its own
// "last:", hourly, daily and pause keys; line a keeps the keys it always had
export const paceKey = (line, site) => (!line || line === "a" ? site : `${line}:${site}`);

async function cloudPace(storage, env, site, line, now) {
  const k = paceKey(line, site), hour = hourOf(now), day = hour.slice(0, 10);
  const keys = [`pause:${k}`, `last:${k}`, `hr:${k}:${hour}`, `cnt:${k}:${day}`];
  const [pause, last, hourly, daily] = await Promise.all(keys.map(async (key) => (await storage.get(key)) || 0));
  const pace = paceOf(env, site);
  const open = pause < now && hourly < pace.hourly && (!pace.daily || daily < pace.daily);
  return { open, ready: open && now - last >= pace.gap, pace, keys, hourly, daily };
}

async function crawlBudget(storage, env, site, line, now, roundStart) {
  const shared = await cloudPace(storage, env, site, line, now);
  if (!shared.ready) return null;
  const [queued, lastJoin] = await Promise.all([storage.get("q"), storage.get(`join:last:${site}`)]);
  if (lastJoin != null && lastJoin >= roundStart) return null;
  const jobs = queued || [];
  if (jobs.some((job) => job.site === site && !job.local && (readerLeaseActive(job, now) || !readerExpired(job, now)))) return null;

  const day = hourOf(now).slice(0, 10);
  const lineKey = `crawl:cnt:${paceKey(line, site)}:${day}`;
  const siteKey = `crawl:total:${site}:${day}`;
  const [lineCount, siteCount] = await Promise.all([storage.get(lineKey), storage.get(siteKey)]);
  const { pace } = shared;
  // Sites without an explicit daily cap (X) are bounded by 24 hourly budgets.
  const daily = pace.daily || 24 * pace.hourly;
  const cap = Number.isSafeInteger(pace.crawlDaily) && pace.crawlDaily >= 0 ? pace.crawlDaily : Math.floor(daily / 2);
  let override;
  try { override = JSON.parse(env.CRAWL_DAILY_OVERRIDE || "{}")[site]; } catch { /* use the normal limit */ }
  if ((lineCount || 0) >= cap || (Number.isSafeInteger(override) && override >= 0 && (siteCount || 0) >= override)) return null;
  return { ...shared, lineKey, siteKey, lineCount: lineCount || 0, siteCount: siteCount || 0 };
}

export async function cloudReadReady(storage, env, site, line, now = Date.now(), roundStart = now) {
  return !!await crawlBudget(storage, env, site, line, now, roundStart);
}

// Join leases and crawl navigations consume the same account budget.
async function reserveRead(storage, env, site, line, now, roundStart) {
  const crawl = roundStart != null;
  return storage.transaction(async (tx) => {
    const budget = await (crawl ? crawlBudget : cloudPace)(tx, env, site, line, now, roundStart);
    if (!budget?.ready) return { ok: false };
    const { pace, keys, hourly, daily, lineKey, siteKey, lineCount, siteCount } = budget;
    const next = now + pace.gap + Math.round(Math.random() * pace.jitter);
    await tx.put(keys[1], next - pace.gap);
    await tx.put(keys[2], hourly + 1);
    await tx.put(keys[3], daily + 1);
    if (crawl) {
      await tx.put(lineKey, lineCount + 1);
      await tx.put(siteKey, siteCount + 1);
    } else if (site === "linkedin" || site === "x") {
      await tx.put(`join:last:${site}`, now);
    }
    return { ok: true, next };
  });
}

export function reserveCloudRead(storage, env, site, line, now = Date.now(), roundStart = now) {
  return reserveRead(storage, env, site, line, now, roundStart);
}

const same = (j) => (x) => x.draft === j.draft && x.iid === j.iid && (x.version || 1) === (j.version || 1);
// Older jobs already mark organizer and discovered pages with depth.
const bulk = (j) => !!(j.bulk || j.depth);
const personFirst = (a, b) => Number(bulk(a)) - Number(bulk(b));
export const QUEUE_MAX = 3000;
const PERSON_RESERVE = 40; // room for one draft's maximum link submission

export async function enqueueJob(storage, job) {
  job = { ...job, logContext: job.logContext || traceContext(), job_id: job.job_id || crypto.randomUUID() };
  const q = (await storage.get("q")) || [];
  const i = q.findIndex((x) => x.draft === job.draft && x.iid === job.iid);
  if (i >= 0) {
    const version = q[i].version || 1;
    if ((job.version || 1) < version) return { ok: false, error: "stale_version" };
    if ((job.version || 1) === version) return { ok: true };
    q[i] = { ...job, at: Date.now() };
  } else {
    if (q.length >= QUEUE_MAX - (bulk(job) ? PERSON_RESERVE : 0)) return { ok: false, error: "queue_full", retryable: true };
    q.push({ ...job, at: Date.now() });
  }
  await storage.put("q", q);
  logEvent("reader.enqueued", { job_id: job.job_id, count: q.length });
  return { ok: true };
}

// A read leaves the queue only after the draft has taken it (ok), or no longer wants it (stale, deleted): the result
// is written first and the job finished after, so a failed draft write keeps the job queued instead of losing the read.
// The write is tried SAVE_TRIES times; still not saved, the job stays (its lease runs out and it is read again).
export const SAVE_TRIES = 3;
const GONE = new Set(["draft_deleted", "not_found"]);
const draftAcknowledged = saved => saved?.ok || saved?.stale || GONE.has(saved?.error);
export async function completeReaderJob(env, queue, job, result, o = {}) {
  return logSpan("reader.complete", { job_id: job.job_id, attempt: job.tries || 1 }, () => completeReaderJobLogged(env, queue, job, result, o), job.logContext, "andbot-join");
}
async function completeReaderJobLogged(env, queue, job, result, o) {
  const version = job.version || 1, tries = o.tries ?? SAVE_TRIES, waitMs = o.waitMs ?? 500;
  const draftId = env.DRAFT.idFromName(job.draft), payload = { ...result, version };
  let saved = null, failure = null;
  for (let attempt = 1; attempt <= tries; attempt++) {
    logEvent("reader.save_attempt", { job_id: job.job_id, attempt });
    try { saved = await env.DRAFT.get(draftId).readerResult(job.iid, payload); failure = null; }
    catch (e) { saved = null; failure = e; }
    if (draftAcknowledged(saved)) { await queue.finish(job.draft, job.iid, version); return saved; }
    if (attempt < tries && waitMs) await new Promise((r) => setTimeout(r, waitMs * attempt));
  }
  return { error: String(saved?.error || failure?.message || failure || "reader_result_unavailable").slice(0, 160), notSaved: true };
}

export async function leaseJob(storage, env, o = {}, finish) {
  let q = (await storage.get("q")) || [];
  const now = Date.now();
  // a LinkedIn page that is not a profile, waiting or being read, queued before its draft said whose it is (11-04): its
  // draft says; a company page, or a post or article by someone else, is taken out unopened and the draft told why
  const needsVerdict = (x) => x.site === "linkedin" && !x.li && liVerdict(x.url) !== null;
  const handlesLinkedIn = o.sites?.includes("linkedin") || (o.local ? !o.sites : o.backup?.linkedin?.length);
  const ask = q.filter(j => (j.local ? o.local : handlesLinkedIn) && needsVerdict(j));
  if (ask.length) {
    const verdicts = new Map(), retry = new Set();
    const key = (j) => JSON.stringify([j.draft, j.iid, j.version || 1]);
    for (const j of ask.slice(0, 12)) {
      const draft = env.DRAFT.get(env.DRAFT.idFromName(j.draft));
      const v = await draft.liVerdict(j.url).catch(() => null);
      let acknowledged = v === "read" || v === "check";
      const skip = liSkip(v);
      if (skip) {
        const saved = await draft.readerResult(j.iid, { skip, version: j.version || 1 }).catch(() => null);
        acknowledged = draftAcknowledged(saved);
      }
      if (acknowledged) verdicts.set(key(j), v);
      else if (ask.length > 12) retry.add(key(j));
    }
    // A draft RPC can interleave with a newer enqueue. Only apply the verdict to its original version.
    q = (await storage.get("q")) || [];
    if (verdicts.size || retry.size) {
      const later = [];
      q = q.filter(j => {
        if (j.li) return true;
        const id = key(j);
        if (retry.has(id)) { later.push(j); return false; }
        const v = verdicts.get(id);
        if (v === "read" || v === "check") j.li = v;
        return !liSkip(v);
      }).concat(later);
      await storage.put("q", q);
    }
  }
  q = q.filter(x => !needsVerdict(x));
  const free = (job, at = Date.now()) => !readerLeaseActive(job, at) && !readerExpired(job, at);
  let cands, soon = 0;
  // the local reader (11-06): what the cloud handed it (local), then the pages of its own sites (o.sites: LinkedIn);
  // without sites, as before, anything
  if (o.local) cands = o.sites ? q.filter((x) => free(x) && (x.local || o.sites.includes(x.site))).sort((a, b) => (b.prio || 0) - (a.prio || 0) || (a.at || 0) - (b.at || 0))
    : [...q.filter((x) => free(x) && x.local), ...q.filter((x) => free(x) && !x.local)];
  else {
    // how often (11-01): one site is opened at most once every 20 seconds (LinkedIn about once a minute), and (11-02) at most its hourly number of
    // pages; a site that asked for verification rests (pause); no daily cap
    const ok = [], open = [], sites = [...o.sites || []];
    // (11-04) a visitor site line a gave to another line comes back to it while every line logged in there rests on it
    for (const [site, lines] of Object.entries(o.backup || {})) {
      if (sites.includes(site)) continue;
      let resting = true;
      for (const l of lines) if (((await storage.get("pause:" + paceKey(l, site))) || 0) < now) { resting = false; break; }
      if (resting) sites.push(site);
    }
    for (const site of sites) {
      const pace = await cloudPace(storage, env, site, o.line, now);
      if (pace.open) open.push(site);
      if (pace.ready) ok.push(site);
    }
    // in what order (11-02): speakers and organizers first, then whoever has had the fewest pages read, then the oldest
    const rd = (await storage.get("rd")) || {};
    cands = q.filter((x) => free(x) && !x.local && ok.includes(x.site))
      .sort((a, b) => (b.prio || 0) - (a.prio || 0) || (rd[a.draft] || 0) - (rd[b.draft] || 0) || (a.at || 0) - (b.at || 0));
    // jobs a reader can still get this run once a site's 20 seconds are over (none: the run can end)
    soon = q.filter((x) => free(x) && !x.local && open.includes(x.site)).length;
  }
  // a draft already being read is skipped, not waited on: the next job is tried (one stuck draft held the whole
  // queue, 11-01); a site's count goes up only for a job actually started
  cands.sort(personFirst); // stable: preserve lane, role and fairness ordering within each group
  for (const c of cands.slice(0, 12)) {
    const cur = (await storage.get("q")) || [], job = cur.find(same(c));
    if (!job || !free(job)) continue;
    job.job_id ||= crypto.randomUUID();
    job.logContext ||= { trace_id: crypto.randomUUID(), span_id: crypto.randomUUID() };
    const reservedAt = Date.now();
    job.lease = reservedAt;
    await storage.put("q", cur);
    const started = await env.DRAFT.get(env.DRAFT.idFromName(job.draft)).startReader(job.iid, job.version || 1);
    if (started.ok) {
      if (!o.local && !((await storage.get("q")) || []).some((current) => same(job)(current) && current.lease === reservedAt)) continue;
      const budget = o.local ? { ok: true } : await reserveRead(storage, env, job.site, o.line, Date.now());
      const latest = (await storage.get("q")) || [], current = latest.find(same(job));
      if (current?.lease !== reservedAt) continue;
      if (!budget.ok) {
        delete current.lease;
        await storage.put("q", latest);
        await env.DRAFT.get(env.DRAFT.idFromName(job.draft)).releaseReader(job.iid, job.version || 1);
        continue;
      }
      job.lease = current.lease = Date.now();
      job.tries = current.tries = (current.tries || 0) + 1;
      await storage.put("q", latest);
      await logSpan("reader.leased", { job_id: job.job_id, attempt: job.tries }, async () => {}, job.logContext, "andbot-join");
      if (!o.local) {
        const rd = (await storage.get("rd")) || {}, live = new Set(latest.map((x) => x.draft));
        rd[job.draft] = (rd[job.draft] || 0) + 1;
        await storage.put("rd", Object.fromEntries(Object.entries(rd).filter(([d]) => live.has(d))));
      }
      return { job, left: latest.length - 1, soon: Math.max(0, soon - 1) };
    }
    if (started.stale || started.error === "draft_deleted") { await finish(job.draft, job.iid, job.version || 1); continue; }
    // Another reader owns this draft. A reservation alone did not consume a try.
    const latest = (await storage.get("q")) || [], current = latest.find(same(job));
    if (current?.lease === reservedAt) { delete current.lease; await storage.put("q", latest); }
  }
  return { job: null, left: q.length, soon };
}

// what will not be read comes back now, with why, instead of waiting (11-01): a resting site's jobs, jobs tried
// READ_TRIES times, and jobs handed to the local reader that it has not read in LOCAL_WAIT (11-06: the Mac reads every
// minute while it is on; a job it could not read comes back from it, /reader/done giveUp)
export const LOCAL_WAIT = 6 * 3600e3;
function readerExpired(job, now) {
  return job.local ? now - (job.deferredAt || job.at || now) > LOCAL_WAIT : (job.tries || 0) >= READ_TRIES;
}
// the jobs given up stay in the queue, leased, until their result is saved (completeReaderJob finishes them); a save
// that fails leaves them to come back here when the lease runs out
export async function giveUpJobs(storage, sites) {
  const q = (await storage.get("q")) || [], now = Date.now(), out = [];
  for (const x of q) {
    if (out.length === 32) break;
    // a resting site's pages stay in the queue and are read when it is back (11-02 load test: one check on a site gave
    // up every page queued for it, for everyone); a day in the queue still goes into the misses log (worker.js stale)
    if (!readerLeaseActive(x, now) && readerExpired(x, now)) { x.lease = now; out.push({ ...x, why: "tried" }); }
  }
  if (out.length) await storage.put("q", q);
  return out;
}
import { traceContext, logEvent, logSpan } from "../relink-relay/live/observability.js";

import { readSite } from "./material-reader.js";
import { scrubContacts } from "./contact-scrub.js";
import { avatarHow, qrPicture } from "./social-pictures.js";
import { downloadPicture, publicUrl } from "./social-http.js";
import { readAPISource } from "./sources-api.js";
import { paceOf, profileOf } from "./sites.js";
import { QUEUE_MAX } from "./reader-queue.js";
import { crawlReader } from "./reader-cf.js";
import { stopsSocialRead } from "./social-reader.js";
import { logXApiFallback, pollXApi, readXApiSource, xApiOn } from "./x-api.js";
import { apifyResult, apifyRunItems, itemUrl, linkedinApifyOn, linkedinApifyRun, linkedinOnlyRun, linkedinPostsOn, linkedinPostsRun, linkedinUrl, postOwnerUrl, postsResult, startApifyRun } from "./linkedin-apify.js";
import { logEvent } from "../relink-relay/live/observability.js";

const CLOUD_PLATFORMS = ["linkedin", "x"];
const PLATFORMS = ["homepage", "github", "bluesky", "huggingface", ...CLOUD_PLATFORMS];
const AVATAR_ORDER = ["homepage", "linkedin", "github", "x", "bluesky", "huggingface"];
const PERSON = /^(?:p\d{1,24}|a[a-f\d]{1,24})$/;
const RUN = /^[a-z\d][a-z\d_-]{0,63}$/i;
const REASONS = new Set(["no_source", "account_missing", "private", "rate_limited", "empty", "login_required", "dead_link", "not_personal", "not_html", "default_avatar", "unrecognized", "other"]);
const reasonOf = (e) => REASONS.has(e?.reason) ? e.reason : "other";
const JOB_PREFIX = "crawl-job:";
const PAUSE_MS = 12 * 3600e3;
const BATCH_SIZE = 20;
// browser pages a round opens through the logged-in lines (X, LinkedIn without Apify)
const ROUND_SIZE = 4;
const MAX_ROUND_MS = 3 * 60e3;
const APIFY_COLLECT_MS = 60e3;
// direct reads (homepage, GitHub, Bluesky, Hugging Face, X through the API) a round starts, several at a time
// (12-01, Qi: "改成并行读取", then the public sources as fast as they go): each read takes about 15 s, so one at a time
// stays near 240 an hour; CRAWL_PARALLEL (1-16, default 4) sets how many run together. A site's pace is still reserved one job
// at a time before its read starts, so two reads never share a site's slot.
const READ_ROUND = 60, ROUND_PROCESSED = 400;
const readParallel = (env) => Math.min(16, Math.max(1, Number.parseInt(env.CRAWL_PARALLEL, 10) || 4));
// GitHub (12-01, Qi: "github 按照顶格 5,000 来做"): the crawl reads up to GitHub's own hourly limit for the token, and
// stops with CRAWL_GITHUB_RESERVE calls left (default 300) for Join's GitHub reads, until the window resets
const githubReserve = (env) => { const n = Number.parseInt(env.CRAWL_GITHUB_RESERVE, 10); return Number.isFinite(n) && n >= 0 ? n : 300; };
const enc = new TextEncoder();
const at = (ms) => new Date(ms).toISOString();
const validRun = (id) => typeof id === "string" && RUN.test(id);
// run_id: an enqueue's run (LINKEDIN_SOURCE may name the runs that take LinkedIn); without it, what a round processes
const enabledPlatforms = (env, run_id) => {
  if (run_id !== undefined && linkedinPostsRun(env, run_id)) return ["linkedin_posts"];
  if (run_id !== undefined && linkedinOnlyRun(env, run_id)) return ["linkedin"];
  const selected = new Set(String(env.CRAWL_PLATFORMS || "").split(",").map((name) => name.trim()));
  // LinkedIn through Apify is switched on by LINKEDIN_SOURCE alone (linkedin-apify.js), with no deploy
  if (run_id === undefined ? linkedinApifyOn(env) : linkedinApifyRun(env, run_id)) selected.add("linkedin");
  return PLATFORMS.filter((platform) => selected.has(platform));
};
const configured = (env) => !!(env.CRAWL && env.PRIV);
const jobKey = (job) => `${JOB_PREFIX}${job.run_id}:${job.person_id}:${job.platform}`;
const chunk = (rows, size) => Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));

async function hash(algorithm, bytes) {
  const digest = await crypto.subtle.digest(algorithm, bytes);
  return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, "0")).join("");
}

export function verifiedLink(value) {
  const match = /^\s*(https?:\/\/\S+)\s+\[(verified:[^\]\s]+)\]\s*$/i.exec(value || "");
  if (!match) return null;
  try { return { url: publicUrl(match[1], true).href, verified: match[2] }; } catch { return null; }
}

// the author_contact column a platform's link is in (the LinkedIn posts read the LinkedIn profile's address)
const columnOf = (platform) => platform === "linkedin_posts" ? "linkedin" : platform;

async function lookupJobs(db, run_id, personIds, platforms) {
  if (!platforms.length) return [];
  const portal = personIds.filter((id) => id.startsWith("a"));
  const portalAuthors = new Map();
  if (portal.length) {
    const { results } = await db.prepare(`SELECT invitee_id, author_ids FROM invitee WHERE invitee_id IN (${portal.map(() => "?").join(",")})`).bind(...portal).all();
    for (const row of results) {
      // author_ids is a JSON array written by invitee_build.mjs.
      const ids = JSON.parse(row.author_ids || "[]").map(String).filter((id) => /^\d{1,24}$/.test(id));
      portalAuthors.set(row.invitee_id, ids);
    }
  }
  const idsByPerson = personIds.map((id) => id.startsWith("p") ? [id.slice(1)] : portalAuthors.get(id) || []);
  const authorIds = [...new Set(idsByPerson.flat())];
  const byId = new Map();
  for (const ids of chunk(authorIds, BATCH_SIZE)) {
    const columns = [...new Set(platforms.map(columnOf))];
    const { results } = await db.prepare(`SELECT author_id, name, ${columns.join(", ")} FROM author_contact WHERE author_id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all();
    for (const row of results) byId.set(String(row.author_id), row);
  }
  return personIds.flatMap((person_id, i) => {
    const rows = idsByPerson[i].map((id) => byId.get(id)).filter(Boolean);
    return platforms.map((platform) => {
      const row = rows.find((r) => verifiedLink(r[columnOf(platform)]));
      return { run_id, person_id, platform, ...(row ? { ...verifiedLink(row[columnOf(platform)]), name: row.name } : {}) };
    });
  });
}

function upsert(db, table, row, keys, where = "") {
  const columns = Object.keys(row), update = columns.filter((col) => !keys.includes(col));
  const command = `INSERT INTO ${table} (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})\nON CONFLICT (${keys.join(",")}) DO UPDATE SET ${update.map((col) => `${col}=excluded.${col}`).join(",")} ${where}`;
  return db.prepare(command).bind(...Object.values(row));
}

const avatarRank = (row) => `CASE WHEN ${row}.kind != 'avatar' THEN ${AVATAR_ORDER.length} ${AVATAR_ORDER.map((platform, i) => `WHEN ${row}.platform='${platform}' THEN ${i}`).join(" ")} ELSE ${AVATAR_ORDER.length} END`;
const IMAGE_RANK = avatarRank("person_social_image");

// the text rows of one read (a crawl result or a daily poll): full text to R2, a preview row to D1
async function textWrites(env, job, records, fetched_at) {
  const { person_id, platform, run_id, verified = null, url = null } = job;
  const writes = [], sources = new Set();
  let chars = 0, latest_at = null;
  for (const entry of records || []) {
    const text = scrubContacts(entry.text);
    if (!text.trim()) continue;
    const quoteId = platform === "x" && /^\d{1,24}$/.test(entry.quoted_status_id_str || "") ? entry.quoted_status_id_str : null;
    const prefix = quoteId ? `quoted_status_id_str: ${quoteId}\n\n` : "";
    const source_id = (await hash("SHA-1", enc.encode([person_id, platform, entry.kind, entry.url || url].join("|")))).slice(0, 16);
    if (sources.has(source_id)) continue;
    sources.add(source_id);
    const bytes = enc.encode(text), sha256 = await hash("SHA-256", bytes);
    const text_ref = `text/${run_id}/${person_id}/${source_id}.txt`;
    const points = Array.from(text), posted_at = entry.posted_at || null;
    await env.CRAWL.put(text_ref, bytes, { httpMetadata: { contentType: "text/plain; charset=utf-8" } });
    writes.push(upsert(env.PRIV, "person_social_text", { source_id, person_id, platform, kind: entry.kind, url: entry.url || url, text: prefix + points.slice(0, 2000 - prefix.length).join(""), text_ref, sha256, chars: points.length, posted_at, fetched_at, verified, origin: "prebuilt", run_id }, ["source_id", "run_id"]));
    chars += points.length;
    if (posted_at && (!latest_at || Date.parse(posted_at) > Date.parse(latest_at))) latest_at = posted_at;
  }
  return { writes, chars, latest_at };
}

export async function saveCrawlResult(env, job, result, now = Date.now()) {
  const { person_id, platform, run_id, verified = null, url = null } = job;
  const fetched_at = at(now);
  const db = env.PRIV;
  const { writes, chars, latest_at } = await textWrites(env, job, result.records, fetched_at);
  let reason = result.reason || null, totalImages = 0;
  for (const im of result.images || []) {
    if (qrPicture(im.src, im.alt)) continue;
    const sha256 = await hash("SHA-256", im.bytes), r2_key = `img/${person_id}/${sha256}.${im.ext}`;
    if (!await env.CRAWL.head(r2_key)) await env.CRAWL.put(r2_key, im.bytes, { httpMetadata: { contentType: im.mime } });
    const row = { person_id, sha256, platform, kind: im.avatar && avatarHow(im.how) ? "avatar" : "photo", url: im.src || url, r2_key, mime: im.mime, w: im.w, h: im.h, bytes: im.bytes.length, how: im.how, fetched_at, verified, run_id };
    writes.push(upsert(db, "person_social_image", row, ["person_id", "sha256", "run_id"], `WHERE ${avatarRank("excluded")} <= ${IMAGE_RANK}`));
    totalImages++;
  }
  reason = !url ? "no_source" : reason || result.avatarReason || (!chars && !totalImages ? "empty" : null);
  // a read that found nothing to keep and says so (no LinkedIn posts in 30 days) is done, not failed
  if (url && result.okEmpty && !chars && !totalImages) reason = result.reason || "empty";
  const state = !url ? "skipped" : chars || totalImages || result.okEmpty ? "ok" : "failed";
  for (const statements of chunk(writes, 50)) await db.batch(statements);
  const status = { person_id, platform, url, state, reason, chars, latest_at, run_id, at: fetched_at };
  const final = [upsert(db, "person_social_status", status, ["person_id", "platform", "run_id"])];
  if (totalImages) final.unshift(db.prepare(`UPDATE person_social_image SET is_primary=CASE WHEN sha256=(
    SELECT sha256 FROM person_social_image WHERE person_id=? AND run_id=? AND kind='avatar' ORDER BY ${IMAGE_RANK},
    CASE how WHEN 'name' THEN 0 WHEN 'keyword' THEN 1 WHEN 'top_square' THEN 2 WHEN 'og_image' THEN 4 ELSE 3 END, sha256 LIMIT 1
  ) THEN 1 ELSE 0 END WHERE person_id=? AND run_id=?`).bind(person_id, run_id, person_id, run_id));
  await db.batch(final);
  return status;
}

// the avatar an API answer pointed at, downloaded now (LinkedIn's and X's picture links expire)
async function withAvatar(result, platform, fetcher) {
  if (!result.avatar) return result;
  try {
    const image = await downloadPicture(result.avatar.src, platform, fetcher);
    if (image?.default) return { ...result, avatarReason: "default_avatar" };
    if (image) return { ...result, images: [{ ...result.avatar, ...image }] };
    return { ...result, avatarReason: "empty" };
  } catch (e) { return { ...result, avatarReason: reasonOf(e) }; }
}

async function collect(env, job) {
  if (!job.url) return { reason: "no_source" };
  if (!PLATFORMS.includes(job.platform)) return { reason: "unrecognized" };
  try {
    if (job.platform === "homepage") return await readSite(env, new URL(job.url), { crawl: true, name: job.name });
    const result = job.platform === "x" ? await readXApiSource(env, job.url)
      : await readAPISource(env, job.platform, job.url, job.platform === "github" ? { reserve: githubReserve(env) } : undefined);
    return await withAvatar(result, job.platform);
  } catch (e) { return { reason: reasonOf(e), ...(e?.fallback ? { fallback: e.code || "other" } : {}), ...(e?.retryAt ? { retryAt: e.retryAt } : {}) }; }
}

function paceKey(job) {
  if (!job.url) return null;
  return job.platform === "homepage" ? `homepage:${new URL(job.url).hostname.replace(/^www\./, "")}` : job.platform;
}

async function rounds(env, storage, reader, clock = Date.now) {
  const start = clock(), stopped = new Set(), platforms = new Set(enabledPlatforms(env));
  let apiDown = false;
  const result = { processed: 0, failed: 0, pending: 0 };
  const viaApify = linkedinApifyOn(env);
  const apifyDeadline = start + APIFY_COLLECT_MS;
  if (viaApify) await apifyBatches(env, storage, clock, result, PROFILES, apifyDeadline);
  if (linkedinPostsOn(env)) await apifyBatches(env, storage, clock, result, POSTS, apifyDeadline);
  const jobs = await storage.list({ prefix: JOB_PREFIX, limit: QUEUE_MAX });
  result.pending = jobs.size;
  let opened = 0, reads = 0, loopProcessed = 0;
  const parallel = readParallel(env), inflight = new Set();
  const settle = async (key, job, found, viaApi) => {
    const saved = await saveCrawlResult(env, job, found, clock());
    if (viaApi && found.xUser && !found.xUser.protected && saved.state === "ok" && pollDays(env)) {
      const t = clock();
      await storage.put(pollKey(job.person_id), { person_id: job.person_id, platform: "x", run_id: job.run_id, url: job.url, verified: job.verified || null,
        userId: found.xUser.id, username: found.xUser.username, sinceId: found.newest || null, sinceAt: t, until: t + pollDays(env) * DAY_MS, next: nextPoll(t), polls: 0 });
    }
    await storage.delete(key);
    loopProcessed++;
    result.pending--;
    if (saved.state === "failed") result.failed++;
  };
  for (const [key, job] of jobs) {
    if (loopProcessed + inflight.size >= ROUND_PROCESSED || clock() - start >= MAX_ROUND_MS) break;
    if (!platforms.has(job.platform)) continue;
    // LinkedIn through Apify goes in batches (apifyBatches), never through the browser lines
    if (viaApify && job.platform === "linkedin" && job.url) continue;
    // X through the official API (x-api.js) has its own pace and leaves the browser lines alone
    const viaApi = !!job.url && job.platform === "x" && xApiOn(env) && !apiDown;
    const cloud = job.url && CLOUD_PLATFORMS.includes(job.platform) && !viaApi;
    const direct = !cloud && !viaApi;
    // a full round passes over what it cannot start before asking D1 about it
    if (cloud && opened >= ROUND_SIZE) continue;
    if (direct && job.url && reads >= READ_ROUND) continue;
    const existing = await env.PRIV.prepare("SELECT state, reason FROM person_social_status WHERE person_id=? AND platform=? AND run_id=?").bind(job.person_id, job.platform, job.run_id).first();
    if (existing) { await storage.delete(key); result.pending--; continue; }
    if (stopped.has(job.platform) && job.url) continue;
    const site = cloud ? null : viaApi ? "x-api" : paceKey(job), pace = paceOf(env, viaApi ? "x-api" : job.platform);
    const now = clock(), hour = at(now).slice(0, 13), day = hour.slice(0, 10);
    const paceRecord = `crawl-pace:${site}`;
    const last = site ? await storage.get(paceRecord) || {} : {};
    const hourly = last.hour === hour ? last.hourly : 0;
    const daily = last.day === day ? last.daily : 0;
    if (site && (now < (last.next || 0) || hourly >= pace.hourly || (pace.daily && daily >= pace.daily))) continue;
    if (site) {
      last.next = now + pace.gap + Math.random() * pace.jitter;
      await storage.put(paceRecord, { ...last, hour, day, hourly: hourly + 1, daily: daily + 1 });
    }
    if (direct) {
      if (job.url) reads++;
      const task = (async () => {
        const found = await collect(env, job);
        // an API that says when it opens again (GitHub's hourly window): wait for that and keep the job queued
        if (site && found.reason === "rate_limited" && found.retryAt) { await storage.put(paceRecord, { ...last, next: found.retryAt, hour, day, hourly: hourly + 1, daily: daily + 1 }); return; }
        if (site && (found.reason === "rate_limited" || found.avatarReason === "rate_limited")) await storage.put(paceRecord, { ...last, next: clock() + PAUSE_MS, hour, day, hourly: hourly + 1, daily: daily + 1 });
        await settle(key, job, found, false);
      })().catch((e) => logEvent("crawl.read_failed", { provider: job.platform, code: String(e?.name || "error") }, "warn"));
      inflight.add(task);
      task.finally(() => inflight.delete(task));
      while (inflight.size >= parallel) await Promise.race(inflight);
      continue;
    }
    let found;
    if (viaApi) {
      found = await collect(env, job);
      // the API itself cannot be used now (token, credits, cap): this round goes on through the browser lines
      if (found.fallback) { logXApiFallback({ code: found.fallback }); apiDown = true; found = null; }
      // the API's own rate window: the job stays queued until it opens again
      else if (found.reason === "rate_limited") { await storage.put(paceRecord, { ...last, next: found.retryAt || clock() + 15 * 60e3, hour, day, hourly: hourly + 1, daily: daily + 1 }); continue; }
    }
    if (cloud || (viaApi && !found)) {
      const profile = profileOf(job.url);
      found = profile?.site === job.platform ? await reader.read(job.platform, profile.url, start + MAX_ROUND_MS) : { reason: "unrecognized" };
      if (!found) continue;
      opened++;
      if (stopsSocialRead(found.reason)) stopped.add(job.platform);
    }
    await settle(key, job, found, viaApi);
  }
  await Promise.all(inflight);
  result.processed += loopProcessed;
  await dailyPolls(env, storage, clock, start, result);
  return result;
}

// LinkedIn through Apify in batches (11-30): each cron round first collects the runs that have finished, saving each
// person's result, then starts one run of up to APIFY_BATCH waiting profiles. A run that fails or is not done in
// APIFY_WAIT_MS puts its people back once, then marks them failed. A token, plan or balance problem pauses starts for
// an hour; the number of people started a UTC day is bounded by the "linkedin-apify" pace (READER_PACE-adjustable).
const APIFY_BATCH = 100, APIFY_WAIT_MS = 45 * 60e3, APIFY_STARTS = 5;
// the two Apify reads: LinkedIn profiles (platform linkedin) and LinkedIn posts (platform linkedin_posts, 12-01)
const PROFILES = { platform: "linkedin", runPrefix: "crawl-apify-run:", pause: "crawl-pace:linkedin-apify", pace: "linkedin-apify", posts: false,
  result: async (items, job, fetcher) => withAvatar(apifyResult(items.find((item) => itemUrl(item) === linkedinUrl(job.url)), job.url), "linkedin", fetcher), owner: itemUrl };
const POSTS = { platform: "linkedin_posts", runPrefix: "crawl-apify-posts:", pause: "crawl-pace:linkedin-posts-apify", pace: "linkedin-apify", posts: true,
  result: async (items, job) => postsResult(items.filter((item) => postOwnerUrl(item) === linkedinUrl(job.url)), job.url), owner: postOwnerUrl };

async function finishApifyJob(env, storage, key, job, found, clock, result) {
  const saved = await saveCrawlResult(env, job, found, clock());
  await storage.delete(key);
  result.processed++;
  if (saved.state === "failed") result.failed++;
}

// each round first collects the kind's finished Apify runs, saving each person's result, then starts up to
// APIFY_STARTS runs of up to APIFY_BATCH waiting people (12-01: one start a round left LinkedIn waiting behind the
// public sources' long rounds). A run that fails or is not done in APIFY_WAIT_MS puts its people back once, then marks
// them failed. A token, plan or balance problem pauses starts for an hour; the people started a UTC day are bounded by
// the "linkedin-apify" pace or LINKEDIN_APIFY_DAILY.
async function apifyBatches(env, storage, clock, result, kind, deadline) {
  const fetcher = (url, options) => {
    const remaining = deadline - clock();
    if (remaining <= 0) throw new DOMException("Apify collection deadline exceeded", "TimeoutError");
    return fetch(url, { ...options, signal: AbortSignal.any([options.signal, AbortSignal.timeout(remaining)]) });
  };
  collection: for (const [runKey, run] of await storage.list({ prefix: kind.runPrefix, limit: 1000 })) {
    if (clock() >= deadline) break;
    let got;
    try { got = await apifyRunItems(env, run.id, { fetcher }); } catch (e) {
      if (clock() >= deadline && !e?.account) break;
      logEvent("linkedin_apify.check_failed", { provider: kind.platform, code: e?.code || e?.reason || "other" }, "warn");
      if (e?.account) return;
      continue;
    }
    if (got.status === "running" && clock() - run.at < APIFY_WAIT_MS) continue;
    for (const key of run.keys) {
      const job = await storage.get(key);
      // Keep the run when collection stops. Jobs already finished or reassigned are skipped on resume.
      if (clock() >= deadline) break collection;
      if (!job || job.apifyRun !== run.id) continue;
      if (got.status !== "done") {
        const tries = (job.apifyTries || 0) + 1;
        if (tries < 2) await storage.put(key, { ...job, apifyRun: null, apifyTries: tries });
        else await finishApifyJob(env, storage, key, job, { reason: "other" }, clock, result);
        continue;
      }
      const found = await kind.result(got.items || [], job, fetcher);
      if (clock() >= deadline) break collection;
      await finishApifyJob(env, storage, key, job, found, clock, result);
    }
    if (got.status !== "done") logEvent("linkedin_apify.run_failed", { provider: kind.platform, code: got.code || "timeout", count: run.keys.length }, "warn");
    await storage.delete(runKey);
  }
  let pause = (await storage.get(kind.pause)) || {};
  if (clock() < (pause.next || 0)) return;
  const pace = paceOf(env, kind.pace), day = at(clock()).slice(0, 10);
  let daily = pause.day === day ? pause.daily || 0 : 0;
  // LINKEDIN_APIFY_DAILY (12-01, Qi: "放开，今天跑完"): the day's cap as a secret, since staging keeps an old
  // READER_PACE var (keep_vars) that a secret of that name cannot replace
  const cap = Number.parseInt(env.LINKEDIN_APIFY_DAILY, 10) > 0 ? Number.parseInt(env.LINKEDIN_APIFY_DAILY, 10) : pace.daily;
  const queue = [...await storage.list({ prefix: JOB_PREFIX, limit: QUEUE_MAX })];
  let started = 0, cursor = 0;
  while (started < APIFY_STARTS) {
    const room = Math.min(APIFY_BATCH, cap ? cap - daily : APIFY_BATCH);
    if (room <= 0) break;
    const picked = [];
    for (; cursor < queue.length && picked.length < room; cursor++) {
      const [key, job] = queue[cursor];
      if (job.platform !== kind.platform || !job.url || job.apifyRun) continue;
      if (await env.PRIV.prepare("SELECT 1 FROM person_social_status WHERE person_id=? AND platform=? AND run_id=?").bind(job.person_id, job.platform, job.run_id).first()) { await storage.delete(key); continue; }
      // a company page or a post is not a person's profile
      if (!linkedinUrl(job.url)) { await finishApifyJob(env, storage, key, job, { reason: "unrecognized" }, clock, result); continue; }
      picked.push([key, job]);
    }
    if (!picked.length) break;
    let id;
    try { id = await startApifyRun(env, [...new Set(picked.map(([, job]) => linkedinUrl(job.url)))], { posts: kind.posts }); } catch (e) {
      logEvent("linkedin_apify.start_failed", { provider: kind.platform, code: e?.code || e?.reason || "other" }, "warn");
      pause = { ...pause, day, daily, next: clock() + (e?.account ? 3600e3 : 15 * 60e3) };
      await storage.put(kind.pause, pause);
      return;
    }
    for (const [key, job] of picked) await storage.put(key, { ...job, apifyRun: id });
    await storage.put(`${kind.runPrefix}${id}`, { id, at: clock(), keys: picked.map(([key]) => key) });
    daily += picked.length;
    started++;
  }
  if (started) await storage.put(kind.pause, { day, daily, next: clock() + pace.gap });
}

// X's daily poll (11-30, the user: "每天一次轮询，持续七天"): each person read through the API is polled once a UTC day
// (X bills a post once per UTC day) for X_POLL_DAYS days after the first read; new posts go into the same run. The
// status row keeps its time, so a merge cut at someone's acceptance still finds this run; what comes after goes to
// the new-material candidates (crawl-merge.js).
const POLL_PREFIX = "x-poll:", POLL_ROUND = 200, DAY_MS = 86400e3;
const pollKey = (person_id) => `${POLL_PREFIX}${person_id}`;
export const pollDays = (env) => Math.min(30, Math.max(0, Number.parseInt(env.X_POLL_DAYS, 10) || 0));
// half an hour into the next UTC day, spread over the following hour
const nextPoll = (now) => (Math.floor(now / DAY_MS) + 1) * DAY_MS + 30 * 60e3 + Math.floor(Math.random() * 3600e3);

async function savePolledPosts(env, poll, records, now) {
  const { writes, chars, latest_at } = await textWrites(env, poll, records, at(now));
  if (!writes.length) return 0;
  writes.push(env.PRIV.prepare(`UPDATE person_social_status SET chars = COALESCE(chars, 0) + ?,
    latest_at = CASE WHEN latest_at IS NULL OR latest_at < ? THEN ? ELSE latest_at END
    WHERE person_id = ? AND platform = 'x' AND run_id = ?`).bind(chars, latest_at, latest_at, poll.person_id, poll.run_id));
  for (const statements of chunk(writes, 50)) await env.PRIV.batch(statements);
  return writes.length - 1;
}

async function dailyPolls(env, storage, clock, start, result) {
  if (!xApiOn(env) || !pollDays(env)) return;
  const pace = (await storage.get("crawl-pace:x-api-poll")) || {};
  if (clock() < (pace.next || 0)) return;
  const due = [...await storage.list({ prefix: POLL_PREFIX, limit: 10000 })].filter(([, p]) => p.next <= clock());
  for (const [key, poll] of due.slice(0, POLL_ROUND)) {
    if (clock() - start >= MAX_ROUND_MS) break;
    let got = null;
    try { got = await pollXApi(env, poll); } catch (e) {
      if (e?.retryAt) { await storage.put("crawl-pace:x-api-poll", { next: e.retryAt }); break; }
      if (e?.fallback) { logXApiFallback(e); break; }
      // an account gone or locked since: no more polls for it; anything else tries again the next day
      if (e?.reason === "account_missing" || e?.reason === "private") { await storage.delete(key); continue; }
    }
    if (got) {
      const added = await savePolledPosts(env, poll, got.records, clock());
      poll.sinceId = got.newest || poll.sinceId;
      result.polledPosts = (result.polledPosts || 0) + added;
    }
    poll.sinceAt = clock();
    poll.polls = (poll.polls || 0) + 1;
    poll.next = nextPoll(clock());
    if (poll.next > poll.until) await storage.delete(key); else await storage.put(key, poll);
    result.polled = (result.polled || 0) + 1;
  }
}

// One Durable Object per environment owns capture progress. A failed write leaves the job queued and can be retried.
export const withCrawl = (Base, createReader = crawlReader) => class extends Base {
  #round;

  async crawlEnqueue(run_id, personIds) {
    const jobs = await lookupJobs(this.env.PRIV, run_id, personIds, enabledPlatforms(this.env, run_id));
    return this.ctx.storage.transaction(async (tx) => {
      const queue = await tx.list({ prefix: JOB_PREFIX, limit: QUEUE_MAX });
      const fresh = jobs.filter((job) => !queue.has(jobKey(job)));
      if (queue.size + fresh.length > QUEUE_MAX) return { error: "queue_full" };
      for (const batch of chunk(fresh, 100)) await tx.put(Object.fromEntries(batch.map((job) => [jobKey(job), job])));
      return { queued: fresh.length, pending: queue.size + fresh.length };
    });
  }

  async crawlStatus(run_id) {
    const queue = await this.ctx.storage.list({ prefix: `${JOB_PREFIX}${run_id}:`, limit: QUEUE_MAX });
    const polling = [...(await this.ctx.storage.list({ prefix: POLL_PREFIX, limit: 10000 })).values()].filter((p) => p.run_id === run_id).length;
    const { results } = await this.env.PRIV.prepare(`SELECT platform, state, reason, COUNT(*) AS count, SUM(chars) AS chars
      FROM person_social_status WHERE run_id=? GROUP BY platform,state,reason ORDER BY platform,state,reason`).bind(run_id).all();
    return { run_id, pending: queue.size, polling, results };
  }

  async crawlRun() {
    if (this.#round) return { busy: true };
    const reader = createReader(this.env);
    this.#round = rounds(this.env, this.ctx.storage, reader);
    try { return await this.#round; } finally {
      await reader.close();
      this.#round = null;
    }
  }
};

const crawlQueue = (env) => env.DRAFT.get(env.DRAFT.idFromName("_social_crawl"));
export async function crawlCron(env) {
  if (configured(env) && env.READER_PAUSE !== "1") return crawlQueue(env).crawlRun();
}

export async function crawlRoute(req, env, path, json) {
  if (!env.READER_KEY || req.headers.get("x-reader-key") !== env.READER_KEY) return json({ error: "forbidden" }, 403);
  if (!configured(env)) return json({ error: "crawl_unavailable" }, 404);
  if (path === "/join/api/crawl/status" && req.method === "GET") {
    const run_id = new URL(req.url).searchParams.get("run_id");
    if (!validRun(run_id)) return json({ error: "invalid_run_id" }, 400);
    return json(await crawlQueue(env).crawlStatus(run_id));
  }
  if (path === "/join/api/crawl/run" && req.method === "POST") {
    if (env.READER_PAUSE === "1") return json({ ran: false, paused: true });
    return json(await crawlQueue(env).crawlRun());
  }
  if (path === "/join/api/crawl/enqueue" && req.method === "POST") {
    const body = await req.json().catch(() => null), ids = body?.person_ids;
    if (!validRun(body?.run_id) || !Array.isArray(ids) || ids.length < 1 || ids.length > BATCH_SIZE || ids.some((id) => typeof id !== "string" || !PERSON.test(id))) return json({ error: "invalid_batch", max_people: BATCH_SIZE }, 400);
    const result = await crawlQueue(env).crawlEnqueue(body.run_id, [...new Set(ids)]);
    return json(result, result.error ? 409 : 200);
  }
  return json({ error: "not_found" }, 404);
}

// LinkedIn through Apify (11-30, Qi: "都用 Apify", "开始写 Apify 接入代码，接在 staging"): HarvestAPI's LinkedIn
// Profile Scraper (no cookies) reads a person's own /in/ profile: headline, about, location, experience with
// descriptions, education, publications and honors, and the photo. It was chosen over Bright Data on the first 500's
// 144 LinkedIn profiles (137 read, experience for 96%, full about), see docs/NEURIPS-SOCIAL-CRAWL.md.
// The returned e-mail fields, sign-up date, premium and open-to-work flags are never kept.
//
// Switches (both off unless set, as secrets so no deploy is needed):
// - LINKEDIN_SOURCE = "apify": the crawl reads LinkedIn through Apify, in batches (crawl.js), and "linkedin" joins
//   CRAWL_PLATFORMS for new enqueues; "apify:<run>,<run>" makes those runs LinkedIn-only runs: their enqueues take
//   LinkedIn alone, other runs none (12-01: the invitees' LinkedIn crawl beside the public-source feed, without reading
//   everyone's homepage twice)
// - LINKEDIN_JOIN = "on": a person's own LinkedIn link on the Join page is read through Apify at once; any other value
//   is a comma list of the draft contacts it is on for (test accounts)
// - LINKEDIN_POSTS_RUNS = "<run>,<run>" (12-01, Qi: "需要抓这些 linkedin 中最近 30 天的帖子", "全量抓"): those runs crawl
//   platform "linkedin_posts" alone, the person's own posts of the last 30 days through HarvestAPI's LinkedIn Profile
//   Posts actor (no reposts; a quote keeps the person's words), kept apart from the "linkedin" profile run so a merge
//   takes both
// All need APIFY_TOKEN.
import { logEvent } from "../relink-relay/live/observability.js";
import { SocialError, boundedBytes } from "./social-http.js";
import { profileOf } from "./sites.js";

const API = "https://api.apify.com/v2";
export const APIFY_ACTOR = "harvestapi~linkedin-profile-scraper";
export const APIFY_POSTS_ACTOR = "harvestapi~linkedin-profile-posts";
const POSTS_WINDOW_MS = 31 * 86400e3, POSTS_MAX = 20;
const MODE = "Profile details no email ($4 per 1k)";
const token = (env) => String(env?.APIFY_TOKEN || "").trim();

const source = (env) => String(env?.LINKEDIN_SOURCE || "").trim();
export const linkedinApifyOn = (env) => /^apify(?::|$)/.test(source(env)) && !!token(env);
const listedRuns = (env) => source(env).slice("apify".length).replace(/^:/, "").split(",").map((r) => r.trim()).filter(Boolean);
// whether an enqueue of this run takes LinkedIn: every run for "apify", the listed ones for "apify:<run>,<run>"
export function linkedinApifyRun(env, runId) {
  if (!linkedinApifyOn(env)) return false;
  const runs = listedRuns(env);
  return !runs.length || runs.includes(String(runId || ""));
}
// a run named in LINKEDIN_POSTS_RUNS crawls the LinkedIn posts alone
export const linkedinPostsOn = (env) => !!token(env) && String(env?.LINKEDIN_POSTS_RUNS || "").trim() !== "";
export const linkedinPostsRun = (env, runId) => linkedinPostsOn(env) && String(env.LINKEDIN_POSTS_RUNS).split(",").map((r) => r.trim()).includes(String(runId || ""));
// a run named in "apify:<run>,<run>" crawls LinkedIn alone
export const linkedinOnlyRun = (env, runId) => linkedinApifyOn(env) && listedRuns(env).includes(String(runId || ""));
export function linkedinJoinOn(env, contact) {
  const v = String(env?.LINKEDIN_JOIN || "").trim();
  if (!v || !token(env)) return false;
  if (v === "on") return true;
  const who = String(contact || "").trim().toLowerCase();
  return !!who && v.split(",").map((s) => s.trim().toLowerCase()).includes(who);
}

// the profile address in one form, also the key results are matched by
export function linkedinUrl(raw) {
  const p = profileOf(String(raw || ""));
  if (p?.site !== "linkedin" || p.page) return "";
  try {
    const seg = new URL(p.url).pathname.split("/").filter(Boolean);
    return seg[0] === "in" && seg[1] ? `https://www.linkedin.com/in/${decodeURIComponent(seg[1]).toLowerCase()}/` : "";
  } catch { return ""; }
}

function apiError(reason, extra = {}) { return Object.assign(new SocialError(reason), extra); }

async function call(env, path, init = {}, fetcher = fetch) {
  let res;
  try {
    res = await fetcher(API + path, { ...init, headers: { authorization: `Bearer ${token(env)}`, "content-type": "application/json", ...init.headers }, signal: init.signal || AbortSignal.timeout(30000) });
  } catch { throw apiError("other", { code: "network" }); }
  const bytes = await boundedBytes(res, 16 * 1024 * 1024).catch(() => null);
  let body = null;
  try { body = bytes ? JSON.parse(new TextDecoder().decode(bytes)) : null; } catch { body = null; }
  if (res.ok) return body;
  // a token, plan or balance problem stops the reads until someone fixes the account; a rate limit waits
  const code = res.status === 401 ? "unauthorized" : res.status === 402 ? "payment" : res.status === 403 ? "forbidden" : res.status === 429 ? "rate_limited" : res.status >= 500 ? "server" : `http_${res.status}`;
  throw apiError(res.status === 429 ? "rate_limited" : "other", { code, account: [401, 402, 403].includes(res.status) });
}

const lines = (...parts) => parts.filter((x) => typeof x === "string" && x.trim()).join("\n\n");
const str = (v) => typeof v === "string" ? v.trim() : "";
const list = (v) => Array.isArray(v) ? v.filter(Boolean) : [];
const when = (d) => str(d?.text) || [d?.month, d?.year].filter(Boolean).join(" ");

// the address an item answers for: the one it was asked with (a renamed profile comes back under its new address)
export function itemUrl(item) {
  const asked = item?.originalQuery?.url || item?.originalQuery?.query || item?.originalQuery || item?.query?.url || item?.query;
  return linkedinUrl(typeof asked === "string" ? asked : "") || linkedinUrl(item?.linkedinUrl || item?.url || "");
}

// one Apify item → the crawl's records: the profile, then experience, education and accomplishments as their own pages
export function apifyResult(item, url) {
  if (!item) return { reason: "other" };
  if (item.error || (item.status && Number(item.status) !== 200 && !item.firstName)) return { reason: Number(item.status) === 404 ? "account_missing" : "other" };
  const name = [item.firstName, item.lastName].filter(Boolean).join(" ").trim();
  const place = str(item.location?.linkedinText || item.location?.parsed?.text);
  const records = [{ kind: "profile", url, text: lines(name, str(item.headline), place ? `Location: ${place}` : "", str(item.about)) }];
  const jobs = list(item.experience).map((e) => lines([str(e.position), str(e.companyName), [when(e.startDate), when(e.endDate) || (e.startDate ? "Present" : "")].filter(Boolean).join(" – ")].filter(Boolean).join(" · "), str(e.description)));
  if (jobs.some((j) => j.trim())) records.push({ kind: "page", url: `${url}#experience`, text: `Experience\n\n${jobs.filter((j) => j.trim()).join("\n\n")}` });
  const schools = list(item.education).map((e) => [str(e.schoolName), [str(e.degree), str(e.fieldOfStudy)].filter(Boolean).join(", "), str(e.period) || [when(e.startDate), when(e.endDate)].filter(Boolean).join(" – ")].filter(Boolean).join(" · "));
  if (schools.some(Boolean)) records.push({ kind: "page", url: `${url}#education`, text: `Education\n\n${schools.filter(Boolean).join("\n")}` });
  const done = [...list(item.publications).map((p) => lines(str(p.title), str(p.publishedAt || p.date?.text), str(p.description))), ...list(item.honorsAndAwards).map((h) => lines(str(h.title), str(h.issuedBy), str(h.issuedAt || h.date?.text)))].filter((x) => x.trim());
  if (done.length) records.push({ kind: "page", url: `${url}#accomplishments`, text: `Publications and honors\n\n${done.join("\n\n")}` });
  const photo = str(typeof item.photo === "string" ? item.photo : item.photo?.url || item.profilePicture?.url);
  return { title: `LinkedIn · ${name || url}`, records: records.filter((r) => r.text.trim()), ...(photo ? { avatar: { src: photo, how: "api", avatar: true } } : {}) };
}

// a batch for the crawl: started now, its items collected by a later round
export async function startApifyRun(env, urls, { fetcher = fetch, posts = false } = {}) {
  const [actor, input] = posts
    ? [APIFY_POSTS_ACTOR, { targetUrls: urls, postedLimit: "month", maxPosts: POSTS_MAX, includeReposts: false, includeQuotePosts: true, scrapeReactions: false, scrapeComments: false }]
    : [APIFY_ACTOR, { profileScraperMode: MODE, queries: urls }];
  const r = await call(env, `/acts/${actor}/runs`, { method: "POST", body: JSON.stringify(input) }, fetcher);
  if (!r?.data?.id) throw apiError("other", { code: "no_run" });
  logEvent("linkedin_apify.started", { provider: posts ? "linkedin_posts" : "linkedin", count: urls.length });
  return r.data.id;
}

// the profile a post item belongs to: its author's /in/ address (or the address it was asked for, when given)
export function postOwnerUrl(item) {
  const asked = item?.query?.url || item?.query || item?.originalQuery?.query || item?.originalQuery;
  const fromAsked = typeof asked === "string" ? linkedinUrl(asked) : "";
  if (fromAsked) return fromAsked;
  const author = item?.author || {};
  if (author.publicIdentifier) return `https://www.linkedin.com/in/${String(author.publicIdentifier).toLowerCase()}/`;
  return linkedinUrl(author.linkedinUrl || "");
}

// one person's post items → the crawl's records: own posts of the last 30 days, newest first; none is a result too
export function postsResult(items, url, now = Date.now()) {
  const vanity = (linkedinUrl(url).split("/")[4] || "").toLowerCase();
  const records = [];
  for (const item of items || []) {
    if (item?.type && item.type !== "post") continue;
    const author = String(item?.author?.publicIdentifier || "").toLowerCase();
    if (author && vanity && author !== vanity) continue;
    const posted = Date.parse(item?.postedAt?.date || (item?.postedAt?.timestamp ? new Date(item.postedAt.timestamp).toISOString() : ""));
    const text = str(item?.content);
    if (!text || !Number.isFinite(posted) || posted < now - POSTS_WINDOW_MS || posted > now + 86400e3) continue;
    records.push({ kind: "post", url: str(item.linkedinUrl) || url, text, posted_at: new Date(posted).toISOString() });
  }
  records.sort((a, b) => b.posted_at.localeCompare(a.posted_at));
  return records.length ? { title: `LinkedIn posts · ${url}`, records: records.slice(0, POSTS_MAX) } : { records: [], okEmpty: true, reason: "no_recent_posts" };
}

// {status: "running"} | {status: "done", items} | {status: "failed"}
export async function apifyRunItems(env, runId, { fetcher = fetch } = {}) {
  const run = (await call(env, `/actor-runs/${encodeURIComponent(runId)}`, {}, fetcher))?.data;
  if (!run) return { status: "failed" };
  if (["READY", "RUNNING", "TIMING-OUT", "ABORTING"].includes(run.status)) return { status: "running" };
  if (run.status !== "SUCCEEDED") return { status: "failed", code: String(run.status || "").toLowerCase() };
  const items = await call(env, `/datasets/${encodeURIComponent(run.defaultDatasetId)}/items?clean=true&format=json`, {}, fetcher);
  return { status: "done", items: Array.isArray(items) ? items : [] };
}

// one person at once, for the Join page (a run of one profile takes about half a minute)
export async function readLinkedInApify(env, raw, { fetcher = fetch } = {}) {
  const url = linkedinUrl(raw);
  if (!url) throw new SocialError("unrecognized");
  const items = await call(env, `/acts/${APIFY_ACTOR}/run-sync-get-dataset-items?timeout=120&clean=true&format=json`,
    { method: "POST", body: JSON.stringify({ profileScraperMode: MODE, queries: [url] }), signal: AbortSignal.timeout(150000) }, fetcher);
  const item = (Array.isArray(items) ? items : []).find((x) => itemUrl(x) === url) || (Array.isArray(items) ? items[0] : null);
  const result = apifyResult(item, url);
  logEvent("linkedin_apify.read", { provider: "linkedin", count: (result.records || []).length, code: result.reason || "ok" });
  if (result.reason) throw new SocialError(result.reason);
  return result;
}

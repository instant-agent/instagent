import { base64, defaultAvatar, largerPicture, qrPicture } from "./social-pictures.js";
import { boundedBytes, challengePage, downloadPicture, responseReason, SocialError, socialFetch } from "./social-http.js";

export const RECENT_MS = 90 * 86400e3;
const GH = "https://api.github.com";
const SKY = "https://public.api.bsky.app/xrpc";
const HF = "https://huggingface.co";
const enc = encodeURIComponent;
const lines = (...parts) => parts.filter((x) => typeof x === "string" && x.trim()).join("\n\n");
const field = (name, value) => typeof value === "string" && value.trim() ? `${name}: ${value}` : "";
const recent = (date, now) => Date.parse(date) >= now - RECENT_MS && Date.parse(date) <= now;
const record = (kind, url, text, posted_at = null) => ({ kind, url, text, posted_at });
const read = (result) => ({ ...result, records: result.records.filter((x) => x.text.trim()) });

export function sourceAccount(platform, raw) {
  let u;
  try { u = new URL(raw); } catch { return ""; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return "";
  const host = u.hostname.replace(/^www\./, "");
  const [first, second, ...rest] = u.pathname.split("/").filter(Boolean);
  if (platform === "github" && host === "github.com" && !second && /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(first || "")) return first;
  if (platform === "bluesky" && host === "bsky.app" && first === "profile" && !rest.length && /^(?:[a-z\d.-]+|did:[a-z\d]+:[a-z\d.:%-]+)$/i.test(second || "")) return second;
  if (platform === "huggingface" && host === "huggingface.co" && !second && /^[\w-]+$/.test(first || "")) return first;
  return "";
}

// when a rate-limited API says it opens again: GitHub's x-ratelimit-reset (epoch seconds), else Retry-After (seconds)
function retryAtOf(response, now = Date.now()) {
  const reset = Number(response.headers.get("x-ratelimit-reset"));
  if (Number.isFinite(reset) && reset * 1000 > now) return reset * 1000;
  const after = Number(response.headers.get("retry-after"));
  return Number.isFinite(after) && after > 0 ? now + after * 1000 : undefined;
}

async function api(url, options, { missing = "account_missing", optional = false, text = false, reserve = 0 } = {}) {
  const { response } = await socialFetch(url, { ...options, httpsOnly: true });
  // a caller that leaves the rest of the hour's requests to others (12-01, the crawl leaves Join some GitHub calls):
  // stop once fewer than `reserve` remain, until the window resets
  const remaining = Number(response.headers.get("x-ratelimit-remaining"));
  if (reserve && response.ok && Number.isFinite(remaining) && remaining < reserve) {
    await response.body?.cancel();
    throw Object.assign(new SocialError("rate_limited"), { retryAt: retryAtOf(response) || Date.now() + 15 * 60e3 });
  }
  let reason = responseReason(response, missing);
  if ((reason === "private" || response.status === 400) && response.headers.get("content-type")?.includes("json")) {
    const bytes = await boundedBytes(response, 16384).catch(() => null);
    const message = bytes ? new TextDecoder().decode(bytes) : "";
    if (/rate limit|abuse|secondary limit|verification/i.test(message)) reason = "rate_limited";
    else if (response.status === 400 && /profile not found|account not found|could not resolve/i.test(message)) reason = "account_missing";
  }
  if (reason === "private" && response.headers.get("content-type")?.includes("html")) {
    const body = await boundedBytes(response, 2 * 1024 * 1024).catch(() => null);
    if (body && challengePage(new TextDecoder().decode(body))) reason = "rate_limited";
  }
  if (reason) {
    if (!response.bodyUsed) await response.body?.cancel();
    if (optional && reason === missing && (response.status === 404 || response.status === 410)) return null;
    const retryAt = reason === "rate_limited" ? retryAtOf(response) : undefined;
    throw Object.assign(new SocialError(reason), retryAt ? { retryAt } : {});
  }
  const body = new TextDecoder().decode(await boundedBytes(response, 8 * 1024 * 1024));
  if (response.headers.get("content-type")?.includes("html") && challengePage(body.slice(0, 32000))) throw new SocialError("rate_limited");
  if (text) return body;
  try { return JSON.parse(body); } catch {
    throw new SocialError(/just a moment|verify (?:that )?you are human|security check|captcha/i.test(body.slice(0, 5000)) ? "rate_limited" : "other");
  }
}

function avatar(platform, src, base) {
  if (defaultAvatar(platform, src)) return { avatarReason: "default_avatar" };
  if (!src) return {};
  try {
    const url = largerPicture(platform, new URL(src, base).href);
    return qrPicture(url) ? {} : { avatar: { src: url, how: "api", avatar: true } };
  } catch { return {}; }
}

function githubEvent(e, login) {
  const repo = e?.repo?.name;
  if (!repo || !e.id || e.actor?.login && e.actor.login.toLowerCase() !== login.toLowerCase()) return null;
  let url = `https://github.com/${repo}`, text;
  switch (e.type) {
    case "PushEvent": text = `Push · ${repo}`; break;
    case "IssuesEvent":
      if (e.payload?.action !== "opened") return null;
      text = lines(`Issue · ${repo}`, e.payload?.issue?.title);
      url = e.payload?.issue?.html_url || url;
      break;
    case "PullRequestEvent":
      if (e.payload?.action !== "opened") return null;
      text = lines(`Pull request · ${repo}`, e.payload?.pull_request?.title);
      url = e.payload?.pull_request?.html_url || url;
      break;
    case "CreateEvent":
      if (e.payload?.ref_type !== "repository") return null;
      text = `Create · ${repo}`;
      break;
    case "ReleaseEvent": text = lines(`Release · ${repo}`, e.payload?.release?.name); url = e.payload?.release?.html_url || url; break;
    default: return null;
  }
  return record("activity", `${url.split("#")[0]}#event-${enc(e.id)}`, text, e.created_at);
}

export function githubActivity(events, login, now = Date.now()) {
  return events.filter((e) => recent(e?.created_at, now)).map((e) => githubEvent(e, login)).filter(Boolean);
}

export function joinGitHubActivity(user, events) {
  const records = githubActivity(events, user.login).slice(0, 30);
  return joinSource({ records, ...avatar("github", user.avatar_url, "https://github.com/") }, "github");
}

// reserve: stop when fewer GitHub calls than this remain in the hour (the crawl leaves the rest to Join)
export async function readGitHubSource(env, login, { now = Date.now(), fetcher = fetch, user: knownUser, reserve = 0 } = {}) {
  const options = { fetcher, headers: { accept: "application/vnd.github+json", ...(env.GITHUB_TOKEN ? { authorization: `Bearer ${env.GITHUB_TOKEN.trim()}` } : {}) } };
  const gh = (path, opts) => api(GH + path, options, { reserve, ...opts });
  const rawReadme = (full) => api(`${GH}/repos/${full.split("/").map(enc).join("/")}/readme`, { ...options, headers: { ...options.headers, accept: "application/vnd.github.raw+json" } }, { optional: true, text: true, reserve });
  const user = knownUser || await gh(`/users/${enc(login)}`);
  if (!user?.login) throw new SocialError("account_missing");
  login = user.login;
  const url = `https://github.com/${enc(login)}`;
  // The token can see private repos. Fetch the profile README only after checking visibility.
  const profileRepo = await gh(`/repos/${enc(login)}/${enc(login)}`, { optional: true });
  const profileReadme = profileRepo?.private === false ? await rawReadme(`${login}/${login}`) : null;
  const records = [record("profile", url, lines(user.name || login, user.bio, field("Company", user.company), field("Location", user.location), profileReadme))];
  const repos = await gh(`/users/${enc(login)}/repos?type=owner&sort=updated&direction=desc&per_page=10`);
  for (const repo of repos.filter((repo) => !repo.private).slice(0, 10)) {
    const full = repo.full_name || `${login}/${repo.name}`;
    const raw = await rawReadme(full);
    records.push(record("repo", repo.html_url || `https://github.com/${full}`, lines(repo.name, repo.description, field("Topics", repo.topics?.join(", ")), raw && Array.from(raw).slice(0, 1500).join(""))));
  }
  // The public events endpoint exposes at most 300 entries.
  for (let page = 1; page <= 3; page++) {
    const tail = page === 1 ? "" : `&page=${page}`;
    const events = await gh(`/users/${enc(login)}/events/public?per_page=100${tail}`);
    records.push(...githubActivity(events, login, now));
    if (events.length < 100 || Date.parse(events.at(-1)?.created_at) < now - RECENT_MS) break;
  }
  return read({ title: `GitHub · ${login}`, records, ...avatar("github", user.avatar_url, url) });
}

export async function readBlueskySource(actor, { now = Date.now(), fetcher = fetch } = {}) {
  const get = (method, params) => api(`${SKY}/app.bsky.feed.${method}?${new URLSearchParams(params)}`, { fetcher });
  const profile = await api(`${SKY}/app.bsky.actor.getProfile?actor=${enc(actor)}`, { fetcher });
  if (!profile?.did) throw new SocialError("account_missing");
  const url = `https://bsky.app/profile/${profile.did}`;
  const records = [record("profile", url, lines(profile.displayName || profile.handle, profile.description))];
  const seen = new Set(), cursors = new Set();
  let cursor;
  for (;;) {
    const data = await get("getAuthorFeed", { actor: profile.did, filter: "posts_no_replies", limit: 100, ...(cursor ? { cursor } : {}) });
    const feed = data.feed || [];
    for (const { post, reason, reply } of feed) {
      const p = post?.record;
      if (reason || reply || p?.reply || post?.author?.did !== profile.did || !recent(p?.createdAt, now) || typeof p.text !== "string" || !p.text.trim() || !post.uri || seen.has(post.uri)) continue;
      seen.add(post.uri);
      records.push(record("post", `${url}/post/${post.uri.split("/").at(-1)}`, p.text, p.createdAt));
    }
    cursor = data.cursor;
    if (!cursor || cursors.has(cursor) || !feed.length || feed.every((x) => Date.parse(x.post?.indexedAt || x.post?.record?.createdAt) < now - RECENT_MS)) break;
    cursors.add(cursor);
  }
  return read({ title: `Bluesky · ${profile.handle || actor}`, records, ...avatar("bluesky", profile.avatar, url) });
}

export async function readHuggingFaceSource(login, { fetcher = fetch } = {}) {
  const get = (path, options) => api(`${HF}/api/${path}`, { fetcher }, options);
  const overview = await get(`users/${enc(login)}/overview`);
  const user = overview?.user || overview;
  if (!user || !Object.keys(user).length) throw new SocialError("account_missing");
  const url = `${HF}/${enc(login)}`;
  const records = [record("profile", url, lines(user.fullname || user.fullName || user.name || login, user.bio || user.description, field("Location", user.location)))];
  for (const [kind, path] of [["models", ""], ["datasets", "datasets/"], ["spaces", "spaces/"]]) {
    const projects = await get(`${kind}?author=${enc(login)}&sort=lastModified&direction=-1&limit=5&full=true&cardData=true`);
    for (const project of projects.slice(0, 5)) {
      if (project.private) continue;
      const id = project.id || project.modelId;
      if (!id) continue;
      const slug = id.split("/").map(enc).join("/");
      const summary = (item) => item?.description || item?.summary || item?.cardData?.description || item?.cardData?.short_description || item?.cardData?.summary;
      const description = summary(project) || summary(await get(`${kind}/${slug}`, { optional: true }));
      records.push(record("repo", `${HF}/${path}${slug}`, lines(id, description)));
    }
  }
  return read({ title: `Hugging Face · ${login}`, records, ...avatar("huggingface", user.avatarUrl || user.avatar_url || user.avatar, url) });
}

export async function readAPISource(env, platform, raw, options) {
  const account = sourceAccount(platform, raw);
  if (!account) throw new SocialError("unrecognized");
  if (platform === "github") return readGitHubSource(env, account, options);
  if (platform === "bluesky") return readBlueskySource(account, options);
  return readHuggingFaceSource(account, options);
}

export async function joinSource(result, platform) {
  const pics = [];
  if (result.avatar) {
    const image = await downloadPicture(result.avatar.src, platform).catch(() => null);
    if (image && !image.default && /image\/(jpeg|png)/.test(image.mime)) {
      pics.push({ ...result.avatar, data: base64(image.bytes), mime: image.mime, w: image.w, h: image.h });
    }
  }
  return { title: result.title, text: result.records.map(({ text, kind, url, posted_at }) => lines(`## ${kind}${posted_at ? ` · ${posted_at}` : ""} · ${url}`, text)).join("\n\n"), ...(pics.length ? { pics } : {}) };
}

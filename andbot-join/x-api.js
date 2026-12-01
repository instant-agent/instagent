// X through the official API (11-30, the user: "X 用官方账号", pay-per-use with the app's bearer token), in place of
// the logged-in browser lines. On when X_SOURCE = "api" and X_BEARER_TOKEN is set. The same records as the browser read
// (social-reader.js): the profile, then up to 20 of the person's own posts from the last 90 days (self-thread replies
// and the person's words on a quote kept, reposts and replies to others left out). When the API itself cannot be used
// (token, credits, usage cap, server error) the error carries `fallback` and the caller goes back to the browser read.
import { logEvent } from "../relink-relay/live/observability.js";
import { defaultAvatar, largerPicture } from "./social-pictures.js";
import { boundedBytes, SocialError } from "./social-http.js";
import { profileOf } from "./sites.js";

const API = "https://api.x.com/2";
const WINDOW_MS = 90 * 86400e3;
const LIMIT = 20;
// one page: the posts it returns are billed one by one, so this bounds a person's cost (one user read + at most 40 posts)
const PAGE = 40;
const RETRY_MS = 15 * 60e3;
const USER_FIELDS = "name,description,location,profile_image_url,protected";
const TWEET_FIELDS = "created_at,referenced_tweets,in_reply_to_user_id,note_tweet,entities";

export const xApiOn = (env) => env?.X_SOURCE === "api" && !!String(env?.X_BEARER_TOKEN || "").trim();

export function xHandle(raw) {
  const profile = profileOf(String(raw || ""));
  return profile?.site === "x" ? new URL(profile.url).pathname.slice(1) : "";
}

function apiError(reason, extra = {}) {
  return Object.assign(new SocialError(reason), extra);
}

async function call(env, path, fetcher) {
  let response;
  try {
    response = await fetcher(API + path, { headers: { authorization: `Bearer ${String(env.X_BEARER_TOKEN).trim()}`, accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(20000) });
  } catch {
    throw apiError("other", { fallback: true, code: "network" });
  }
  const bytes = await boundedBytes(response, 4 * 1024 * 1024).catch(() => null);
  let body = null;
  try { body = bytes ? JSON.parse(new TextDecoder().decode(bytes)) : null; } catch { body = null; }
  if (response.ok && body) return body;
  if (response.status === 404) throw new SocialError("account_missing");
  const type = String(body?.type || body?.errors?.[0]?.type || "");
  if (response.status === 429 && !/usage-capped/.test(type)) {
    const reset = Number(response.headers.get("x-rate-limit-reset")) * 1000;
    throw apiError("rate_limited", { retryAt: Number.isFinite(reset) && reset > Date.now() ? reset : Date.now() + RETRY_MS });
  }
  // token, credits (402 CreditsDepleted), the monthly usage cap, the app not enrolled, or X down: not this person's fault
  const code = response.status === 402 ? "credits" : /usage-capped/.test(type) ? "usage_capped" : response.status === 401 ? "unauthorized"
    : response.status === 403 ? "forbidden" : response.status >= 500 ? "server" : `http_${response.status}`;
  throw apiError("other", { fallback: true, code });
}

const notFound = (errors) => (errors || []).some((e) => /not.?found|resource-not-found/i.test(`${e.title} ${e.type}`));
const suspended = (errors) => (errors || []).some((e) => /suspended/i.test(`${e.detail} ${e.title}`));
const lines = (...parts) => parts.filter((x) => typeof x === "string" && x.trim()).join("\n\n");

// the person's words on a quote: the link to the quoted post that X appends is taken off
function ownText(tweet, quoteId) {
  let text = String(tweet.note_tweet?.text || tweet.text || "").trim();
  if (!quoteId) return text;
  for (const link of tweet.entities?.urls || []) {
    if (link.url && new RegExp(`/status/${quoteId}(?:[/?#]|$)`).test(String(link.expanded_url || ""))) text = text.split(link.url).join("").trim();
  }
  return text;
}

export function xApiPosts(tweets, user, now = Date.now()) {
  const posts = [];
  for (const tweet of tweets || []) {
    const refs = tweet.referenced_tweets || [];
    if (!/^\d{1,24}$/.test(tweet.id || "") || refs.some((r) => r.type === "retweeted")) continue;
    // a reply is kept only when it continues the person's own thread
    if ((tweet.in_reply_to_user_id && tweet.in_reply_to_user_id !== user.id) || (refs.some((r) => r.type === "replied_to") && tweet.in_reply_to_user_id !== user.id)) continue;
    const time = Date.parse(tweet.created_at);
    if (!Number.isFinite(time) || time < now - WINDOW_MS || time > now) continue;
    const quoteId = refs.find((r) => r.type === "quoted" && /^\d{1,24}$/.test(r.id || ""))?.id;
    const text = ownText(tweet, quoteId);
    if (!text || /^RT\s+@/i.test(text)) continue;
    posts.push({ kind: "post", url: `https://x.com/${user.username}/status/${tweet.id}`, text, posted_at: new Date(time).toISOString(), ...(quoteId ? { quoted_status_id_str: quoteId } : {}) });
  }
  return posts.sort((a, b) => b.posted_at.localeCompare(a.posted_at)).slice(0, LIMIT);
}

export async function readXApiSource(env, raw, { now = Date.now(), fetcher = fetch } = {}) {
  const handle = xHandle(raw);
  if (!handle) throw new SocialError("unrecognized");
  const found = await call(env, `/users/by/username/${encodeURIComponent(handle)}?user.fields=${USER_FIELDS}`, fetcher);
  const user = found.data;
  if (!user?.id) throw new SocialError(suspended(found.errors) || notFound(found.errors) ? "account_missing" : "other");
  const url = `https://x.com/${user.username}`;
  const records = [{ kind: "profile", url, text: lines(user.name, user.description, user.location ? `Location: ${user.location}` : "") }];
  const picture = user.profile_image_url;
  const face = !picture ? {} : defaultAvatar("x", picture) ? { avatarReason: "default_avatar" } : { avatar: { src: largerPicture("x", picture), how: "api", avatar: true } };
  let reason, newest = null;
  if (user.protected) reason = "private";
  else {
    const start = new Date(now - WINDOW_MS).toISOString().replace(/\.\d{3}Z$/, "Z");
    const timeline = await call(env, `/users/${user.id}/tweets?max_results=${PAGE}&exclude=retweets&start_time=${start}&tweet.fields=${TWEET_FIELDS}`, fetcher);
    records.push(...xApiPosts(timeline.data, user, now));
    newest = newestId(timeline);
  }
  logEvent("x_api.read", { provider: "x", count: records.length - 1, code: reason || "ok" });
  return { title: `X · @${user.username}`, records: records.filter((r) => r.text.trim()), ...face, ...(reason && records.length === 1 && !records[0].text ? { reason } : {}),
    xUser: { id: user.id, username: user.username, protected: !!user.protected }, newest };
}

// the newest post the timeline answered with, kept or not: the next poll starts after it, so nothing is billed twice
function newestId(timeline) {
  const ids = [timeline?.meta?.newest_id, ...(timeline?.data || []).map((t) => t.id)].filter((id) => /^\d{1,24}$/.test(id || ""));
  return ids.reduce((a, b) => (!a || BigInt(b) > BigInt(a) ? b : a), null);
}

// the daily poll (11-30, the user: "每天一次轮询，持续七天"): only posts newer than the last one seen, no user lookup,
// so a day with nothing new reads nothing; the same keep rules as the first read
export async function pollXApi(env, { userId, username, sinceId, sinceAt }, { now = Date.now(), fetcher = fetch } = {}) {
  const after = sinceId ? `since_id=${sinceId}` : `start_time=${new Date(Math.max(sinceAt || 0, now - WINDOW_MS)).toISOString().replace(/\.\d{3}Z$/, "Z")}`;
  const timeline = await call(env, `/users/${userId}/tweets?max_results=100&exclude=retweets&${after}&tweet.fields=${TWEET_FIELDS}`, fetcher);
  const posts = xApiPosts(timeline.data, { id: userId, username }, now);
  logEvent("x_api.poll", { provider: "x", count: posts.length });
  return { records: posts, newest: newestId(timeline) || sinceId || null };
}

// What the cloud reader is told when the API cannot be used, once per kind of failure in the logs
export function logXApiFallback(error) {
  logEvent("x_api.fallback", { provider: "x", code: error?.code || error?.reason || "other" }, "warn");
}

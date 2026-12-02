import { logEvent } from "../relink-relay/live/observability.js";
import { pagePictures, walled } from "./read-page.js";
import { profileOf, wallByUrl } from "./sites.js";
import { browserResponseReason, challengePage } from "./social-http.js";

const DAY_MS = 86400e3;
const X_WINDOW = 90 * DAY_MS;
const X_LIMIT = 20;
export const stopsSocialRead = (reason) => reason === "rate_limited" || reason === "login_required";

function iso(raw) {
  // Date.parse accepts values like "2" and "May 1" with an implicit year.
  if (!/\b\d{4}\b/.test(raw || "")) return undefined;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
}

// These functions run in the browser. Keep captured text scoped to the relevant card.
function linkedInProfile() {
  const main = document.querySelector("main");
  if (!main) return "";
  const text = (el) => (el?.innerText || "").trim();
  const section = (id) => main.querySelector(`#${id}`)?.closest("section");
  const top = main.querySelector("section");
  const about = section("about");
  const description = about?.querySelector('.inline-show-more-text, [class*="show-more-less-text"], [data-testid="about-text"]');
  const experience = section("experience");
  const current = [...(experience?.querySelectorAll('li, [data-testid="experience-item"]') || [])].flatMap((row) => {
    const dates = [...row.querySelectorAll('time, .pvs-entity__caption-wrapper, [data-testid="experience-dates"]')];
    // Nested lists represent multiple positions at the same company.
    if (!dates.some((el) => el.closest('li, [data-testid="experience-item"]') === row && /\b(present|current|heute|aujourd’hui|actualidad)\b|至今|现在|現在/i.test(text(el)))) return [];
    return [text(row.querySelector('.t-bold [aria-hidden="true"], [data-testid="experience-title"], h3'))];
  });
  const roles = current.filter(Boolean);
  if (!roles.length) {
    const position = text(top?.querySelector('[data-testid="current-position"]'));
    if (position) roles.push(position);
  }
  const headline = text(top?.querySelector('.text-body-medium, .top-card-layout__headline, [data-testid="headline"]'));
  const summary = text(description?.querySelector('[aria-hidden="true"]') || description);
  return [headline, summary, ...new Set(roles)].filter(Boolean).join("\n\n");
}

function linkedInPosts({ vanity }) {
  const cards = document.querySelectorAll('main [data-urn*="urn:li:activity:"], main [data-testid="feed-update"]');
  return [...cards].flatMap((card) => {
    if (!card.getClientRects().length) return [];
    const header = card.querySelector('.update-components-header, .feed-shared-header, [data-testid="reposted-header"]');
    if (header?.getAttribute('data-testid') === 'reposted-header' || /\breposted\b|转发|轉發/i.test(header?.innerText || "")) return [];
    const actor = card.querySelector('.update-components-actor, .feed-shared-actor, [data-testid="post-actor"]');
    const author = actor?.querySelector('a[href*="/in/"]');
    try {
      const profile = new URL(author?.href, 'https://www.linkedin.com');
      const match = /^\/in\/([^/]+)\/?$/i.exec(profile.pathname);
      if (!match || !['linkedin.com', 'www.linkedin.com'].includes(profile.hostname) || decodeURIComponent(match[1]).toLowerCase() !== vanity) return [];
    } catch { return []; }
    const audience = card.querySelector('[data-visibility], .update-components-actor__sub-description');
    const publicIcon = audience?.querySelector('[data-test-icon*="globe"], use[href*="globe"]');
    const visibility = audience?.getAttribute("data-visibility") || audience?.innerText;
    // A signed-in account can also see restricted posts. Require an explicit public audience.
    if (!publicIcon && !/\bvisible to anyone on or off linkedin\b|^(public|anyone)$/i.test(visibility?.trim() || "")) return [];
    const body = card.querySelector('.update-components-text, .feed-shared-update-v2__description, [data-testid="post-text"]');
    if (!body?.getClientRects().length) return [];
    const id = card.getAttribute("data-urn")?.match(/^urn:li:activity:(\d+)$/)?.[1];
    const link = card.querySelector('a[href*="/feed/update/urn:li:activity:"], a[href*="/posts/"]');
    const date = card.querySelector("time");
    return [{ id, href: link?.href, text: body.innerText.trim(), date: date?.dateTime || date?.title || date?.innerText }];
  });
}

function linkedInRecords(cards) {
  const posts = new Map();
  for (const card of cards) {
    let path;
    if (card.id) path = `/feed/update/urn:li:activity:${card.id}/`;
    else {
      try {
        const link = new URL(card.href);
        if (link.hostname === "www.linkedin.com" && /^\/(feed\/update\/urn:li:activity:\d+|posts\/[^/]+)\/?$/.test(link.pathname)) path = link.pathname;
      } catch { /* no stable permalink */ }
    }
    if (!path || !card.text) continue;
    const url = `https://www.linkedin.com${path}`;
    posts.set(url, { kind: "post", url, text: card.text, posted_at: iso(card.date) });
  }
  return [...posts.values()];
}

function xTimelineInstructions(payload) {
  const user = payload?.data?.user?.result;
  const instructions = user?.timeline?.timeline?.instructions ?? user?.timeline_v2?.timeline?.instructions;
  return Array.isArray(instructions) ? instructions : undefined;
}

function xPost(handle, id, text, date, now) {
  const posted_at = iso(date), time = Date.parse(posted_at);
  if (!/^\d+$/.test(id || "") || !text || /^RT\s+@/i.test(text) || !posted_at || time < now - X_WINDOW || time > now) return;
  return { kind: "post", url: `https://x.com/${handle}/status/${id}`, text, posted_at };
}

function newestXPosts(posts) {
  return [...posts.values()].sort((a, b) => b.posted_at.localeCompare(a.posted_at)).slice(0, X_LIMIT);
}

// Extract only top-level tweet items from the profile timeline response the page requested.
// Reply and repost metadata also covers cards with no visible marker.
export function xTimelinePosts(payloads, handle, now = Date.now()) {
  const posts = new Map();
  const owner = handle.toLowerCase();
  const add = (item, repost = false) => {
    if (repost || item?.socialContext && !/pin/i.test(item.socialContext.contextType || "")) return;
    const result = item?.tweet_results?.result;
    const tweet = result?.tweet || result, legacy = tweet?.legacy;
    const author = tweet?.core?.user_results?.result;
    const screenName = author?.core?.screen_name || author?.legacy?.screen_name;
    const id = tweet?.rest_id || legacy?.id_str;
    if (screenName?.toLowerCase() !== owner || !legacy ||
        legacy.retweeted_status_result || tweet.retweeted_status_result || legacy.retweeted_status_id_str) return;
    const replyId = legacy.in_reply_to_user_id_str, replyName = legacy.in_reply_to_screen_name;
    if (legacy.in_reply_to_status_id_str || replyId || replyName) {
      const authorId = author?.rest_id || legacy.user_id_str;
      const self = replyId && authorId ? replyId === authorId : replyName?.toLowerCase() === owner;
      if (!self) return;
    }
    const quote = tweet.quoted_status_result?.result;
    const quoteId = legacy.quoted_status_id_str || (quote?.tweet || quote)?.rest_id;
    const quoted_status_id_str = /^\d+$/.test(quoteId || "") ? quoteId : undefined;
    let text = (tweet.note_tweet?.note_tweet_results?.result?.text || legacy.full_text || "").trim();
    if (quoted_status_id_str) {
      const link = /(?:^|\s)(https:\/\/t\.co\/[a-z\d]+)$/i.exec(text);
      const permalink = legacy.quoted_status_permalink?.url;
      if (link && (!permalink || link[1] === permalink)) text = text.slice(0, link.index).trimEnd();
    }
    const post = xPost(handle, id, text, legacy.created_at, now);
    if (post) posts.set(post.url, { ...post, ...(quoted_status_id_str && { quoted_status_id_str }) });
  };
  for (const payload of payloads) {
    for (const instruction of xTimelineInstructions(payload) || []) {
      for (const entry of instruction.entries || [instruction.entry]) {
        add(entry?.content?.itemContent, /re(tweet|post)/i.test(entry?.entryId || ""));
        for (const item of entry?.content?.items || []) add(item.item?.itemContent, /re(tweet|post)/i.test(item.entryId || ""));
      }
      for (const item of instruction.moduleItems || []) add(item.item?.itemContent, /re(tweet|post)/i.test(item.entryId || ""));
    }
  }
  return newestXPosts(posts);
}

// X nests quote cards in div[role="link"]. Only inspect the outer article's own fields.
function xDomCards({ owner }) {
  const nested = 'div[role="link"], [data-testid="tweetText"]';
  const linkPath = (link) => {
    try {
      const url = new URL(link?.getAttribute("href"), "https://x.com");
      if (["x.com", "twitter.com", "www.twitter.com"].includes(url.hostname)) return url.pathname.toLowerCase();
    } catch { /* invalid link */ }
    return "";
  };
  return [...document.querySelectorAll('article[data-testid="tweet"]')].flatMap((card) => {
    if (!card.getClientRects().length) return [];
    const author = card.querySelector('[data-testid="User-Name"]');
    const time = author?.querySelector('time[datetime]');
    const status = /^\/([\w]+)\/status\/(\d+)\/?$/.exec(linkPath(time?.closest('a[href]')));
    if (status?.[1] !== owner || ![...author.querySelectorAll('a[href]')].some((link) => linkPath(link) === `/${owner}`)) return [];
    const context = card.querySelector('[data-testid="socialContext"]');
    if (context && !/^(?:pinned\b|置[顶頂]|固定)/i.test(context.innerText.trim())) return [];
    const reply = [...card.querySelectorAll('div, span')].find((node) => !node.closest(nested) &&
      (node.getAttribute('data-testid') === 'replyingTo' || [...node.childNodes].some((child) => child.nodeType === 3 &&
        /^(?:Replying to\b|回复\s*@?|回覆\s*@?|返信先[:：])/i.test(child.textContent.trim()))));
    if (reply) {
      const links = [...(reply.closest('div')?.querySelectorAll('a[href]') || [])];
      if (!links.length || links.some((link) => linkPath(link) !== `/${owner}`)) return [];
    }
    const text = [...card.querySelectorAll('[data-testid="tweetText"]')].find((node) => !node.closest('div[role="link"]'));
    return [{ id: status[2], date: time.dateTime, text: text?.innerText.trim() }];
  });
}

function urlWallReason(page, site) {
  let href, path;
  try { href = page.url(); path = new URL(href).pathname; } catch { return; }
  if (/^\/(checkpoint|challenge|account\/access|i\/flow\/(challenge|verify|account_access))(?:\/|$)/i.test(path)) return "rate_limited";
  if (wallByUrl(site, href) || /^\/i\/flow\/signup(?:\/|$)/.test(path)) return "login_required";
}

async function wallReason(page, site) {
  const urlWall = urlWallReason(page, site);
  if (urlWall) return urlWall;
  // Detect an in-page check before considering login forms.
  const challenge = await page.evaluate(() => ({
    title: document.title,
    text: (document.querySelector('[role="alert"], [role="alertdialog"]') ||
      (!document.querySelector('main h1, main [data-testid="UserName"], main [data-testid="tweet"], main [data-urn]') && document.body))?.innerText?.slice(0, 3000),
    captcha: !!document.querySelector('iframe[src*="captcha"], form[action*="checkpoint"], #captcha-internal'),
  }));
  if (challenge.captcha || challengePage(`<title>${challenge.title}</title>${challenge.text || ""}`)) return "rate_limited";
  if (await walled(page, site)) return "login_required";
}

function samePage(actual, expected) {
  try {
    const a = new URL(actual), b = new URL(expected);
    return a.hostname.replace(/^www\./, "") === b.hostname.replace(/^www\./, "") &&
      a.pathname.replace(/\/$/, "").toLowerCase() === b.pathname.replace(/\/$/, "").toLowerCase();
  } catch { return false; }
}

// reserveActivity shares the account's reader queue budget, including the LinkedIn gap.
export async function readSocialPage(page, site, url, { reserveActivity, now = Date.now() } = {}) {
  const result = { records: [] };
  const address = site === "x" ? profileOf(url)?.url : url;
  if (!address) return { ...result, reason: "unrecognized" };
  const pending = [], payloads = [];
  let timelineWall, timelineIssue;
  const onResponse = (response) => {
    const u = new URL(response.url());
    if (u.hostname !== "x.com") return;
    const operation = /^\/i\/api\/graphql\/[^/]+\/(UserOriginalsTimeline|UserTweets|UserByScreenName)$/.exec(u.pathname)?.[1];
    if (!operation) return;
    const timeline = operation !== "UserByScreenName";
    const reason = browserResponseReason(response, site);
    if (stopsSocialRead(reason)) timelineWall ||= reason;
    if (reason) {
      if (timeline) timelineIssue = response.status() === 304 ? "not_modified" : "timeline_http_error";
      return;
    }
    pending.push(Promise.resolve().then(() => response.json()).then((payload) => {
      const codes = (payload?.errors || []).map((error) => error.code);
      if (codes.some((code) => [88, 239, 326, 353].includes(code))) timelineWall ||= "rate_limited";
      else if (codes.includes(32)) timelineWall ||= "login_required";
      if (timeline && xTimelineInstructions(payload)) payloads.push(payload);
      else if (timeline) timelineIssue = "timeline_missing";
    }).catch(() => {
      if (timeline) timelineIssue = "body_unavailable";
    }));
  };
  const check = async () => timelineWall || await wallReason(page, site);
  const navigate = async (address) => {
    let response;
    try { response = await page.goto(address, { waitUntil: "networkidle2", timeout: 45000 }); }
    catch (error) {
      const isTimeout = error?.name === "TimeoutError";
      logEvent("crawl.navigation_failed", { provider: site, code: isTimeout ? "timeout" : "navigation_error" }, "warn");
      await Promise.all(pending.splice(0));
      const wall = urlWallReason(page, site) || await check().catch(() => urlWallReason(page, site));
      if (wall || !isTimeout || !samePage(page.url(), address)) return wall || "other";
      return null;
    }
    const http = browserResponseReason(response, site);
    if (stopsSocialRead(http)) return http;
    await Promise.all(pending.splice(0));
    return (await check()) || http || (samePage(page.url(), address) ? null : "unrecognized");
  };
  const finish = (reason) => ({ ...result, ...(reason ? { reason } : {}) });
  if (site === "x") page.on("response", onResponse);
  try {
    const reason = await navigate(address);
    if (reason) return finish(reason);
    if (site === "linkedin") {
      const text = await page.evaluate(linkedInProfile);
      if (text) result.records.push({ kind: "profile", url, text });
    } else {
      const bio = await page.evaluate(() => document.querySelector('main [data-testid="UserDescription"]')?.innerText.trim());
      if (bio) result.records.push({ kind: "profile", url, text: bio });
    }
    try {
      result.images = await pagePictures(page, site, 1, { original: true, avatarOnly: true, onDefault: () => { result.avatarReason = "default_avatar"; } });
    } catch (e) {
      if (stopsSocialRead(e.reason)) return finish(e.reason);
    }
    const afterAvatar = await check();
    if (afterAvatar) return finish(afterAvatar);
    if (site === "linkedin" && await reserveActivity?.()) {
      const activity = new URL("recent-activity/shares/", url).href;
      const activityReason = await navigate(activity);
      if (stopsSocialRead(activityReason)) return finish(activityReason);
      if (!activityReason) {
        const vanity = decodeURIComponent(new URL(url).pathname.split("/")[2]).toLowerCase();
        result.records.push(...linkedInRecords(await page.evaluate(linkedInPosts, { vanity })));
      }
    }
    if (site === "x") {
      const handle = new URL(address).pathname.slice(1), owner = handle.toLowerCase();
      const domPosts = new Map();
      for (let i = 0; i < 8; i++) {
        await Promise.all(pending.splice(0));
        const reason = await check();
        if (reason) return finish(reason);
        if (!payloads.length) {
          // Collect before each scroll because X can remove offscreen cards from the DOM.
          for (const card of await page.evaluate(xDomCards, { owner })) {
            const post = xPost(handle, card.id, card.text, card.date, now);
            if (post) domPosts.set(post.url, post);
          }
          await Promise.all(pending.splice(0));
          if (timelineWall) return finish(timelineWall);
        }
        const posts = payloads.length ? xTimelinePosts(payloads, handle, now) : newestXPosts(domPosts);
        if (posts.length === X_LIMIT || i === 7) {
          if (!payloads.length) logEvent("crawl.x_timeline_fallback", { provider: site, code: timelineIssue || "timeline_unseen", count: posts.length });
          result.records.push(...posts);
          break;
        }
        await page.evaluate(async () => {
          window.scrollBy(0, 1500);
          await new Promise((resolve) => setTimeout(resolve, 900));
        });
      }
    }
    return result;
  } catch (error) {
    logEvent("crawl.page_failed", { provider: site, code: error?.name === "TimeoutError" ? "timeout" : "page_error" }, "warn");
    return finish(timelineWall || urlWallReason(page, site) || "other");
  } finally {
    if (site === "x") page.off("response", onResponse);
  }
}

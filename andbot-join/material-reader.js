// Read public source material for a draft. Draft owns scheduling, storage and the decision to build.
import { TEXT } from "./aims.js";
import { serviceFetch } from "../relink-relay/live/observability.js";
import { fetchPublic } from "../relink-relay/live/public-fetch.js";
import { readPublicPage } from "./public-page.js";
import { readSource } from "./sources.js";
import { joinGitHubActivity, joinSource, readAPISource, sourceAccount } from "./sources-api.js";
import { pagePictures } from "./read-page.js";
import { avatarHow, base64, htmlPictureCandidates, pickPictures, portraitKeyword, qrPicture } from "./social-pictures.js";
import { boundedBytes, challengePage, downloadPicture, responseReason, SocialError, socialFetch, UA } from "./social-http.js";
import { SITES, SHORT, siteOfHost, siteNameEn } from "./sites.js";
import { describeAll, fetchImage, htmlImages, PER_DOC, picNote, picNoteEn, picSection } from "./vision.js";
import { both, failure, joinEn, joinZh } from "./note-lang.js";
import { checkReading, FULL_MS, hasMark, jsonLd, LIST_PATH, mainHtml, pathYear, recentWorks, sameAsLinks, scrubContacts, staleNote, weight, workDate, WORKS_MS } from "./quality.js";

export { UA };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const XHS_HINT = "可以在小红书 App 里打开自己的主页，点右上角分享、复制链接发过来；或者传一张主页截图，或把简介和几篇笔记的标题粘贴到上面的文字框。";
const LOGIN_WALL = "要登录才看得到。三种办法：在电脑上打开主页全选复制，粘贴到上面的文字框；用“选择文件”传一张主页截图；或者在它的设置里导出资料，把导出的压缩包拖进来（只读你的资料和帖子，私信和联系人不读）。";
// the same in English (note-lang.js: a note keeps both, the page or the chat picks)
const XHS_HINT_EN = "In the Xiaohongshu app, open your own profile, tap Share at the top right and send the copied link here; or send a screenshot of your profile, or paste your bio and a few post titles into the text box above.";
const LOGIN_WALL_EN = "needs a login to see. Three ways: open your profile on a computer, select all, copy it and paste it into the text box above; send a screenshot of your profile with \"Choose file\"; or export your data in its settings and drop the export archive here (only your profile and posts are read, never messages or contacts).";
// a link that gave fewer characters than this is logged as thin
export const THIN = 200;

const GITHUB_LOGIN = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i;
export function githubProfile(raw) {
  try { const u = new URL(raw), parts = u.pathname.split("/").filter(Boolean); return u.protocol === "https:" && !u.username && !u.password && !u.port && /^(www\.)?github\.com$/i.test(u.hostname) && parts.length === 1 && GITHUB_LOGIN.test(parts[0]) ? parts[0].toLowerCase() : ""; } catch { return ""; }
}
export function githubPage(raw, login) {
  try { const u = new URL(raw); return !!login && GITHUB_LOGIN.test(login) && u.protocol === "https:" && !u.username && !u.password && !u.port && u.hostname === `${login.toLowerCase()}.github.io` && u.pathname === "/"; } catch { return false; }
}

async function cloudflareMarkdown(env, name, blob) {
  if (!/^[a-f0-9]{32}$/i.test(env.DOCUMENT_ACCOUNT_ID || "") || !env.DOCUMENT_API_TOKEN) {
    throw new Error("Configure DOCUMENT_ACCOUNT_ID and DOCUMENT_API_TOKEN for document conversion");
  }
  const files = new FormData();
  files.append("files", blob, name);
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.DOCUMENT_ACCOUNT_ID}/ai/tomarkdown`, {
    method: "POST", body: files, redirect: "manual", signal: AbortSignal.timeout(90000),
    headers: { authorization: "Bearer " + env.DOCUMENT_API_TOKEN },
  });
  if (!response.ok) throw new Error(`Document conversion provider returned ${response.status}`);
  const answer = await response.json();
  if (!answer.success || !answer.result?.length) throw new Error("Document conversion returned no result");
  return answer.result;
}

export async function convert(env, name, blob) {
  const useCloud = env.INTERCONTEXT_NETWORK === "off" && env.DOCUMENT_PROVIDER === "cloudflare";
  if (!useCloud && env.INTERCONTEXT_NETWORK === "off" && env.LOCAL_DOCUMENTS_URL && env.LOCAL_DOCUMENTS_KEY && /\.(pdf|docx|pptx|xlsx)$/i.test(name)) {
    const type = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
    const url = new URL("/" + type, env.LOCAL_DOCUMENTS_URL);
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1") throw new Error("Document converter must be local");
    const response = await fetch(url, { method: "POST", redirect: "manual", headers: { "x-document-key": env.LOCAL_DOCUMENTS_KEY }, body: blob });
    if (response.status === 413) throw new Error("Document exceeds extraction limits (25 MiB or 200,000 characters). Split the document and retry.");
    if (response.status === 422) throw new Error("No extractable document text (scanned, encrypted or unreadable). Upload page images or a text copy.");
    if (!response.ok) throw new Error("Local document converter unavailable");
    return (await response.text()).trim();
  }
  if (!useCloud && !env.AI?.toMarkdown) throw new Error("This file needs a document conversion provider. Configure DOCUMENT_PROVIDER or upload extracted text.");
  const r = useCloud ? await cloudflareMarkdown(env, name, blob) : await env.AI.toMarkdown({ name, blob });
  const one = Array.isArray(r) ? r[0] : r;
  if (!one || one.format === "error") throw new Error(one && one.error || "conversion failed");
  // PDFs come back as "# name / ## Metadata (producer, dates…) / ## Contents"; keep only the contents
  let t = String(one.data || "");
  const c = t.indexOf("\n## Contents\n");
  if (/^# [^\n]*\n## Metadata\n/.test(t) && c > 0) t = t.slice(c + "\n## Contents\n".length);
  return t.trim();
}
function stripHtml(h) {
  return String(h).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]{1,6});/gi, (m, h) => { const n = parseInt(h, 16); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }).replace(/&#(\d{1,7});/g, (m, d) => { const n = Number(d); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; })
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*/g, "\n\n").trim();
}
async function fetchMaterial(env, url, accept, extra) {
  const result = await fetchPublic(url, { env, headers: { "user-agent": UA, accept: accept || "*/*", ...(extra || {}) }, cf: { cacheTtl: 0 } });
  const { response } = result;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (Number(response.headers.get("content-length")) > 8 * 1024 * 1024) {
    const error = new Error("page too large");
    error.pdf = /pdf/i.test(response.headers.get("content-type") || "") || /\.pdf$/i.test(new URL(result.url).pathname);
    error.url = result.url;
    await response.body?.cancel();
    throw error;
  }
  return result;
}
const get = async (env, url, accept, extra) => (await fetchMaterial(env, url, accept, extra)).response;
// a PDF over the 8 MB a Worker reads (11-02, the user: a paper with many figures): the cloud desktop (class Desk)
// downloads it itself and turns it into text with pdftotext, figures left out
async function pdfOnDesk(env, url) {
  if (!env.DESK) throw new Error("page too large");
  const desk = env.DESK.getByName("reader");
  await desk.wake();
  const res = await serviceFetch(desk, "http://desk/pdf", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }) });
  const j = await res.json().catch(() => null);
  if (!j || j.error || !String(j.text || "").trim()) { const why = (j && j.error) || "desk " + res.status; throw failure(`大 PDF 没转出文字（${why}）`, `The large PDF gave no text (${why})`); }
  return j;
}
// the text of an HTML page: with main, only the post body when the page marks one (no menus, sidebars, comments or
// table layout); JSON-LD is read for who the page is about, its email and phone numbers never go into the text
const CONTACT_META = /^(contact|email|e-mail|reply-to|telephone|phone|mobile)$/i;
async function htmlText(env, name, html, { main = false, title = "" } = {}) {
  const ld = jsonLd(html), secrets = [...ld.secrets];
  let src = String(html).replace(/<script[^>]+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, " ").replace(/<meta\b[^>]*>/gi, (tag) => {
    // quoted or not (11-23, audit 3.10: <meta name=email content=a@b.c> was kept in the text)
    const n = (tag.match(/\b(?:name|property|itemprop)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'>]+))/i) || []).slice(1).find(Boolean) || "";
    if (!CONTACT_META.test(n)) return tag;
    const c = (tag.match(/\bcontent\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'>]+))/i) || []).slice(1).find(Boolean); if (c) secrets.push(c);
    return " ";
  });
  let found = false;
  if (main) { const m = mainHtml(src); if (m.found) { found = true; src = `<html><head><title>${title}</title></head><body>${m.html}</body></html>`; } }
  let text = "";
  try { text = await convert(env, name, new Blob([src], { type: "text/html" })); } catch (e) { text = stripHtml(src); }
  text = scrubContacts(text, secrets);
  // a page drawn by scripts (11-01 sim: satviksinha.dev) says who it is about only in its JSON-LD
  if (ld.lines.length && weight(text) < 600) text = scrubContacts([ld.lines.join("\n"), text].filter((x) => x.trim()).join("\n\n"), secrets);
  return { text, ld, found };
}
async function readPage(env, url) {
  let r, landed;
  try { ({ response: r, url: landed } = await fetchMaterial(env, url, "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.5")); }
  catch (e) {
    if (!e.pdf) throw e;
    const d = await pdfOnDesk(env, e.url), mb = Math.round(d.bytes / 1048576);
    return { text: d.text, ...both("note", `PDF 有 ${mb} MB，读了文字（${d.pages} 页${d.cut ? "，太长只留了前面" : ""}），图没读`, `The PDF is ${mb} MB: read its text (${d.pages} pages${d.cut ? ", only the beginning: it was too long" : ""}), not its figures`) };
  }
  const ct = (r.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("pdf")) return { text: await convert(env, "page.pdf", new Blob([await r.arrayBuffer()], { type: "application/pdf" })) };
  const body = await r.text();
  if (!ct.includes("html")) return { text: body };
  // a page that answers 200 but only says it can't be shown (11-01 sim: a made-up 公众号 link counted as read)
  const shown = (body.match(/class="weui-msg__title[^"]*"[^>]*>([^<]{1,40})</) || [])[1];
  if (shown && /参数错误|已被(发布者)?删除|违规|无法查看|环境异常|不存在/.test(shown)) throw failure(`打不开（页面上写着：${shown.trim()}）`, `Could not open it (the page says: ${shown.trim()})`);
  const title = (body.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  const h = await htmlText(env, "page.html", body, { main: true, title: title || "" });
  return { text: h.text, title: title ? stripHtml(title) : "", imgs: htmlImages(body, landed), pictureCandidates: htmlPictureCandidates(body), ld: h.ld };
}
// the repos pinned on a GitHub profile page (the API shows them only with a token)
export function pinnedRepos(html) {
  const out = [];
  for (const part of String(html || "").split(/pinned-item-list-item js-pinned-item-list-item/).slice(1)) {
    const full = (part.match(/href="\/([\w.-]+\/[\w.-]+)"/) || [])[1];
    if (!full || out.some((x) => x.full_name === full)) continue;
    const desc = stripHtml((part.match(/<p class="pinned-item-desc[^"]*"[^>]*>([\s\S]*?)<\/p>/) || [])[1] || "");
    const lang = ((part.match(/itemprop="programmingLanguage">([^<]+)</) || [])[1] || "").trim();
    const stars = ((part.match(/\/stargazers"[^>]*>(?:\s*<svg[\s\S]*?<\/svg>)?\s*([\d.,]+k?)\s*</) || [])[1] || "").trim();
    out.push({ full_name: full, description: desc, language: lang, stars });
    if (out.length >= 6) break;
  }
  return out;
}
// own repos: recent work first, stars after; an old popular repo does not outrank what they do now
export function rankRepos(repos, now = Date.now()) {
  const score = (x) => { const age = now - Date.parse(x.pushed_at || x.updated_at || 0); const fresh = !Number.isFinite(age) ? 0.15 : age < 365 * 86400e3 ? 1 : age < 3 * 365 * 86400e3 ? 0.4 : 0.15; return fresh * (1 + Math.log10((x.stargazers_count || 0) + 1)); };
  return repos.slice().sort((a, b) => score(b) - score(a));
}
export async function readGitHub(env, seg, ctx = {}) {
  const auth = env && env.GITHUB_TOKEN ? { authorization: `Bearer ${String(env.GITHUB_TOKEN).trim()}` } : {};
  const gh = (path) => get(env, "https://api.github.com" + path, "application/vnd.github+json", auth).then((r) => r.json());
  const zh = ctx.lang !== "en";
  const readme = async (full) => { try { return (await (await get(env, `https://raw.githubusercontent.com/${full}/HEAD/README.md`)).text()).slice(0, 12000); } catch (e) { return ""; } };
  if (seg.length === 1) {
    const user = await gh(`/users/${seg[0]}`);
    const own = rankRepos((await gh(`/users/${seg[0]}/repos?per_page=100&sort=pushed`)).filter((x) => !x.fork)).slice(0, 8);
    // what they worked on lately, in their own repos or an org's (11-01 sim: OpenDAL and lance live under orgs)
    let events = [];
    try { const e = await gh(`/users/${user.login}/events/public?per_page=100`); if (Array.isArray(e)) events = e; } catch (e) { /* none */ }
    const social = await joinGitHubActivity(user, events).catch(() => null);
    let pinned = [];
    try { pinned = pinnedRepos(await (await get(env, `https://github.com/${user.login}`, "text/html")).text()); } catch (e) { /* the page did not open */ }
    const counts = new Map();
    for (const e of events) { const n = e && e.repo && e.repo.name; if (n && /^(Push|PullRequest|PullRequestReview|PullRequestReviewComment|Issues|IssueComment|Create|Release)Event$/.test(e.type || "")) counts.set(n, (counts.get(n) || 0) + 1); }
    const lower = (x) => String(x).toLowerCase(), seen = new Set(pinned.map((x) => lower(x.full_name)));
    let active = [...counts].filter(([n]) => !seen.has(lower(n)) && !lower(n).startsWith(lower(user.login) + "/")).sort((a, b) => b[1] - a[1]);
    // a one-off event on someone's fork is noise when there is steadier work
    if (active.filter(([, k]) => k >= 2).length >= 2) active = active.filter(([, k]) => k >= 2);
    active = active.slice(0, 5);
    const info = new Map();
    for (const [n] of active.slice(0, 3)) { try { info.set(n, await gh(`/repos/${n}`)); } catch (e) { /* name only */ } }
    active = active.filter(([n]) => !(info.get(n) && info.get(n).fork));
    const line = (full, x, extra) => `- ${full}: ${(x && x.description) || ""} (${[(x && (x.language || "")) || "", x && x.stargazers_count != null ? `${x.stargazers_count} stars` : x && x.stars ? `${x.stars} stars` : "", extra].filter(Boolean).join(", ")})`;
    const lines = [`GitHub: ${user.login}${user.name ? ` (${user.name})` : ""}`, user.bio || "", user.company ? `Company: ${user.company}` : "", user.blog ? `Site: ${user.blog}` : "",
      user.location ? `Location: ${user.location}` : "", `Public repos: ${user.public_repos} · Followers: ${user.followers}`];
    if (pinned.length) lines.push("", "Pinned on the profile:", ...pinned.map((x) => line(x.full_name, x)));
    if (active.length) lines.push("", `Recently active in (public activity since ${String(events[events.length - 1].created_at || "").slice(0, 10)}):`, ...active.map(([n, k]) => line(n, info.get(n), `${k} recent events`)));
    const ownLeft = own.filter((x) => !seen.has(lower(x.full_name || `${user.login}/${x.name}`)));
    if (ownLeft.length) lines.push("", "Own repositories (recent work first, then stars):", ...ownLeft.map((x) => `- ${x.name}: ${x.description || ""} (${x.language || "?"}, ${x.stargazers_count} stars, updated ${String(x.pushed_at || "").slice(0, 10)})`));
    const profile = `${user.login}/${user.login}`;
    const candidates = [...pinned.map((x) => x.full_name), ...active.map(([n]) => n), ...own.map((x) => x.full_name || `${user.login}/${x.name}`)];
    const readmes = [profile, ...candidates].filter((full, i, all) => all.findIndex((x) => lower(x) === lower(full)) === i).slice(0, 5);
    for (const full of readmes) { const rd = await readme(full); if (rd) lines.push("", `README of ${full}:`, rd); }
    // their recent works with dates and links: releases, new repos, own repos pushed to (quality.js: 6 months, 60 days)
    const works = [];
    for (const e of events) {
      const n = e && e.repo && e.repo.name;
      if (!n) continue;
      const rel = e.payload && e.payload.release;
      if (e.type === "ReleaseEvent" && rel) works.push({ date: rel.published_at || e.created_at, title: `${n} ${rel.name || rel.tag_name || ""} 发布`.replace(/\s+/g, " "), url: rel.html_url || `https://github.com/${n}/releases`, text: String(rel.body || "").replace(/<img\b[^>]*?\balt="([^"]*)"[^>]*>/gi, "（图：$1）").replace(/<img\b[^>]*>/gi, "") });
      if (e.type === "CreateEvent" && e.payload && e.payload.ref_type === "repository") works.push({ date: e.created_at, title: `新建 ${n}${e.payload.description ? `: ${e.payload.description}` : ""}`, url: `https://github.com/${n}` });
    }
    for (const x of own) works.push({ date: x.pushed_at, title: `${x.full_name || `${user.login}/${x.name}`}${x.description ? `: ${x.description}` : ""}（更新）`, url: x.html_url || `https://github.com/${x.full_name || `${user.login}/${x.name}`}` });
    const recent = recentWorks(works);
    if (recent.text) lines.push("", recent.text);
    // years-old material says so (11-01 sim: a 2022 GitHub read as a current identity)
    const note = staleNote([...own.map((x) => x.pushed_at), ...events.map((e) => e.created_at), ...[...info.values()].map((x) => x && x.pushed_at)], { zh });
    return { text: [note, ...lines, social?.text].filter((l) => l != null).join("\n").replace(/^\n+/, ""), ...(social?.pics ? { pics: social.pics } : {}), title: `GitHub · ${user.login}`, githubPages: user.type === "User" && GITHUB_LOGIN.test(user.login) ? user.login.toLowerCase() : null };
  }
  const [owner, repo] = seg;
  const info = await gh(`/repos/${owner}/${repo}`);
  const rd = await readme(`${owner}/${repo}`);
  const note = staleNote([info.pushed_at], { zh });
  return { text: [note, `GitHub repository ${info.full_name}: ${info.description || ""}`, `${info.language || ""} · ${info.stargazers_count} stars · updated ${String(info.pushed_at || "").slice(0, 10)}`, "", rd].filter((x, i) => i || x).join("\n"), title: `GitHub · ${info.full_name}` };
}
// the person's own posts from FxTwitter's public profile timeline (up to 3 pages or about 6 months); reposts left out
export function xStatuses(results, user) {
  return (results || []).filter((p) => p && p.type === "status" && p.url).map((p) => ({ url: p.url, date: p.created_timestamp || p.created_at, text: p.text || "",
    repost: !!p.reposted_by || String(p.author && p.author.screen_name || "").toLowerCase() !== String(user).toLowerCase() }));
}
async function readX(env, user) {
  const j = await (await get(env, `https://api.fxtwitter.com/${user}`, "application/json")).json();
  const x = j.user || {};
  if (!x.screen_name) throw new Error("profile not found");
  const works = [];
  let cursor = "";
  for (let page = 0; page < 3; page++) {
    try {
      await sleep(300);
      const t = await (await get(env, `https://api.fxtwitter.com/2/profile/${x.screen_name}/statuses${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, "application/json")).json();
      const got = xStatuses(t && t.results, x.screen_name);
      works.push(...got);
      cursor = (t && t.cursor && t.cursor.bottom) || "";
      const last = got.filter((p) => !p.repost).pop();
      if (!got.length || !cursor || (last && Date.now() - workDate(last.date) > WORKS_MS)) break;
    } catch (e) { break; }
  }
  const recent = recentWorks(works);
  return { text: [`X: @${x.screen_name}${x.name ? ` (${x.name})` : ""}`, x.description || "", x.location ? `Location: ${x.location}` : "",
    x.website && x.website.url ? `Site: ${x.website.url}` : "", `Followers: ${x.followers}`, recent.text && "\n" + recent.text].filter(Boolean).join("\n"), title: `X · @${x.screen_name}`,
    ...recent.listed ? both("note", `简介和最近 ${recent.listed} 条帖子`, `Bio and the latest ${recent.listed} posts`) : both("note", "先读到了简介", "Read the bio for now") };
}
/* ---------- a personal site (its own domain, or a github.io / substack / notion page): home, the pages that
   describe the person, and the latest posts from its feed. One page after another, a short pause between. ---------- */
export const PLATFORMS = /(^|\.)(github\.com|x\.com|twitter\.com|linkedin\.com|instagram\.com|youtube\.com|youtu\.be|arxiv\.org|scholar\.google\.[a-z.]+|openreview\.net|bsky\.app|huggingface\.co|facebook\.com|tiktok\.com|douyin\.com|bilibili\.com|weibo\.com|zhihu\.com|xiaohongshu\.com|rednote\.com|douban\.com|mp\.weixin\.qq\.com|medium\.com|google\.com|wikipedia\.org|spotify\.com|xiaoyuzhoufm\.com|okjike\.com|bonjour\.bio)$/i;
const ABOUT = /^\/(about|about-me|me|cv|resume|bio|publications?|papers?|research|projects?|talks?|speaking|now|work|portfolio)(\/|\.html?)?$/i;
export function personalSite(u) {
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  if (PLATFORMS.test(host)) return false;
  const seg = u.pathname.split("/").filter(Boolean);
  return seg.length === 0 || (seg.length === 1 && ABOUT.test(u.pathname));
}
const unent = (t) => String(t || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
function feedEntries(xml) {
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/(item|entry)>/gi) || [];
  return blocks.map((b) => {
    const tag = (n) => { const m = b.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)<\\/${n}>`, "i")); return m ? unent(m[1]).trim() : ""; };
    const href = (b.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || tag("link");
    const body = tag("content:encoded") || tag("content") || tag("description") || tag("summary");
    const by = stripHtml(tag("dc:creator") || tag("name") || tag("author")).replace(/^\S+@\S+\s*\((.*)\)$/, "$1").replace(/\s+/g, " ").trim().slice(0, 120);
    return { title: stripHtml(tag("title")), link: unent(href).trim(), date: (tag("pubDate") || tag("published") || tag("updated")).slice(0, 40), body: stripHtml(body), author: by };
  }).filter((e) => e.title || e.body);
}
// a Substack archive page (/api/v1/archive) as feed entries: the subtitle stands in for the body (the post is read
// when it is recent), bylines as the author; paid posts too (their "hidden" is the body, the title and subtitle are public)
export function substackArchive(list) {
  return (Array.isArray(list) ? list : []).filter((x) => x && x.canonical_url && x.post_date).map((x) => ({
    title: String(x.title || "").trim(), link: String(x.canonical_url), date: String(x.post_date),
    body: String(x.subtitle || x.description || x.truncated_body_text || "").trim(), author: (x.publishedBylines || []).map((b) => b && b.name).filter(Boolean).join(", ") }));
}
// the author a page names in its own head (<meta name="author">, article:author), not a link
export function metaAuthor(html) {
  const m = String(html || "").match(/<meta[^>]+(?:name|property)=["'](?:author|article:author)["'][^>]*content=["']([^"']{2,120})["']/i) || String(html || "").match(/<meta[^>]+content=["']([^"']{2,120})["'][^>]*(?:name|property)=["'](?:author|article:author)["']/i);
  const a = m ? unent(m[1]).replace(/&#x27;|&#39;/g, "'").trim() : "";
  return /^https?:|^www\.|^(admin|administrator|webmaster|root|editor)$/i.test(a) ? "" : a;
}
const SKIP_PATH = /\/(login|log-in|signin|sign-in|signup|sign-up|register|account|cart|checkout|privacy|terms|cookies?|legal|disclaimer|wp-admin|wp-login|feed|rss|atom|search)(\/|\.|$)|\/page\/\d+|\.(jpe?g|png|gif|svg|webp|zip|mp4|mp3|css|js|xml|ico)$/i;
const CV = /cv|resume|vita|curriculum|\u7B80\u5386/i;
const PDF = /\.pdf$/i;
function filename(url) {
  const raw = url.pathname.split("/").at(-1);
  try { return decodeURIComponent(raw); } catch { return raw; }
}

function inCrawlScope(url, verified) {
  if (url.hostname !== verified.hostname || /%(?:2f|5c|25)/i.test(url.pathname)) return false;
  const path = verified.pathname.replace(/\/$/, "");
  return url.pathname === path || url.pathname.startsWith(path + "/");
}

// Prefer about-type pages and newer body links. Skip listing pages and posts already in the feed.
export function siteLinks(html, home, pasted, o = {}) {
  const navRanges = [...html.matchAll(/<(nav|header)[\s>][\s\S]*?<\/\1>/gi)].map((m) => [m.index, m.index + m[0].length]);
  const out = [], seen = new Set([home.pathname]), feed = o.feed || new Set(), minYear = o.minYear || 0, nowYear = new Date().getUTCFullYear();
  const anchor = o.crawl ? /<a\b[^>]*?\shref\s*=\s*(?:"([^"#][^"]*)"|'([^'#][^']*)'|([^\s"'#<>][^\s"'<>]*))[^>]*>([\s\S]*?)<\/a\s*>/gi
    : /<a\b[^>]+href\s*=\s*(?:"([^"#]+)"|'([^'#]+)')/gi;
  const all = [...html.matchAll(anchor)].map((m) => {
    try {
      const u = new URL(unent(m[1] || m[2] || m[3]), home);
      if (o.crawl) u.hash = "";
      return { u, nav: navRanges.some(([a, b]) => m.index >= a && m.index < b), cv: o.crawl && (CV.test(filename(u)) || CV.test(stripHtml(m[4] || ""))) };
    } catch { return null; }
  }).filter((x) => x && x.u.hostname === home.hostname && /^https?:$/.test(x.u.protocol) && !SKIP_PATH.test(x.u.pathname) && !LIST_PATH.test(x.u.pathname) &&
    (!o.crawl || (x.u.origin === home.origin && inCrawlScope(x.u, o.scope || home) && (!PDF.test(filename(x.u)) || x.cv))));
  const rank = (x) => {
    const path = o.crawl ? x.u.pathname.replace(/^.*\/(?=[^/]+\/?$)/, "/") : x.u.pathname;
    if (o.crawl && x.cv) return -1;
    if (ABOUT.test(path) || o.crawl && /^\/(?:news|blog)\/?$/i.test(path)) return 0;
    return x.nav && !pathYear(x.u.pathname) ? 1 : 2;
  };
  const year = (x) => pathYear(x.u.pathname) || nowYear - 1;
  let body = 0;
  for (const x of [...(pasted && !o.crawl ? [{ u: pasted, nav: true, pasted: true }] : []), ...all.sort((a, b) => rank(a) - rank(b) || year(b) - year(a))]) {
    const key = x.u.pathname.replace(/\/$/, "") || "/";
    if (seen.has(key) || seen.has(key + "/")) continue;
    seen.add(key);
    if (!x.pasted && (feed.has(key) || feed.has(key + "/"))) continue;
    if (!x.pasted && rank(x) === 2) { if (minYear && pathYear(x.u.pathname) && pathYear(x.u.pathname) < minYear) continue; if (++body > 4) continue; }
    if (x.cv) o.cvLinks?.add(x.u.href);
    out.push(x.u);
    if (out.length >= (o.limit ?? 10)) break;
  }
  return out;
}
// read the pages, then say from their own context who this is, what each page is to them and their role in it;
// a page whose relation to the person cannot be told from the page is not used
export async function understand(env, ctx, site, pages, posts, o = {}) {
  const zh = ctx.lang !== "en", marks = ctx.marks || [];
  const named = marks.length ? pages.some((p) => hasMark(p.text, marks)) : null;
  const list = pages.map((p, i) => `### 页面 ${i + 1}：${p.path}\n${p.text.slice(0, 5000)}`).join("\n\n");
  const postList = posts.map((p) => `- ${p.title}${p.date || p.author ? `（${[p.date && p.date.slice(0, 16), p.author && `作者：${p.author}`].filter(Boolean).join("，")}）` : ""}`).join("\n");
  const prompt = `${ctx.name ? `这是“${ctx.name}”（这个名字是聊天软件里的昵称，不一定是真名）` : "这是一个人"}自己提交的个人网站 ${site}，用来建 TA 在这个网络里的 bot。${marks.length ? `TA 用过的名字和账号：${marks.join("、")}。` : ""}下面是从这个网站读到的页面${posts.length ? "，以及网站订阅里最近文章的标题" : ""}。

逐页判断，结合页面上的上下文说清楚：
- what：这一页是什么，对这个人来说是 TA 的什么（例如：做过的项目、服务过的客户、做过的演讲、写的文章、参与的论文、公司的产品或团队、简历；或者只是站点信息、别人的内容）。
- role：页面原文写明的这个人的角色（作者、创始人、维护者、顾问、讲者、合作者、被提到……）。只有 evidence 那句原话里写着这个角色，或写着 TA 的名字或账号时才写；产品官网、公司介绍里没有写到这个人的，不要推断成“创始人”“负责人”，写“看不出”。
- relation：self（这个人自己做的事或写的）、about（别人写 TA、介绍 TA）、repost（TA 转发、转载、分享或只是引用别人的内容：不是 TA 做的或说的，也不是在写 TA）、unrelated（和 TA 无关：导航、版权、隐私、别人的内容）、unclear（看不出 TA 和这一页的关系）。${!ctx.githubAccount && !ctx.said ? "页面上没有出现 TA 的名字或账号时，不能断定这是 TA 的，写 unclear。" : "根据下方的账号关联或本人说明判断归属。"}TA 转发或引用的那部分不算 self，只有 TA 自己加的话才算。
- evidence：正文里支撑判断的一小句原话（不要用导航、页眉、页脚、版权或站点标题），原文照抄，不超过 80 个字符，里面的双引号换成单引号；正文里没有就写空字符串。

只根据这些页面判断，不用常识补充；看不出来就写 unclear，不要猜。
称呼这个人时用名字或 TA，不要用“他”“她”，除非页面里本人写了自己用的代词。${ctx.said ? `\nTA 自己说了这个链接和 TA 的关系：「${String(ctx.said).slice(0, 400)}」。按 TA 说的判断 relation（页面上没有 TA 的名字也可以是 self 或 about），role 写 TA 说的角色，前面加“据 TA 说：”；TA 说的和页面明显对不上时才写 unclear。` : ""}
${ctx.githubAccount ? `这是 TA 提交的 GitHub 个人账号 ${ctx.githubAccount} 的同名 GitHub Pages 主页，账号归属已关联。即使页面署名是中文而账号是英文，也按关联的个人主页判断 self 或 about；不要仅因文字没有账号就写 unclear。具体工作、经历和角色仍只能根据页面原文判断，不要猜。` : ""}
再写 who：三到五句，说清这是谁、在做什么；每一句都要能在页面里找到依据。${!ctx.githubAccount && !ctx.said ? "页面上没有出现 TA 的名字或账号时，who 只说这个页面或网站是什么，不要写“某某是……”。" : ""}${named === false && !ctx.githubAccount && !ctx.said ? "\n注意：这些页面上都没有出现上面这些名字和账号。" : ""}
${posts.length ? "posts：判断最近这些文章是不是这个人写的（relation 同上），TA 是什么角色。\n" : ""}只输出一个 JSON 对象，不要代码块，不要别的文字：{"who":"…","pages":[{"n":1,"what":"…","role":"…","relation":"self","evidence":"…"}]${posts.length ? ',"posts":{"relation":"self","role":"…"}' : ""}}
${zh ? "who、what、role 用中文写。" : "Write who, what and role in English."}

${list}
${posts.length ? `\n### 最近的文章（网站订阅）\n${postList}` : ""}`;
  let r;
  try { r = await env.BIO_LLM.chat({ model: TEXT, max_tokens: 8000, messages: [{ role: "user", content: prompt }] }); }
  catch (e) { return { failed: "模型没接通", failed_en: "could not reach the model" }; }
  if (!r || !r.ok) return { failed: `模型没回（${r && r.status || "?"}）`, failed_en: `no answer from the model (${r && r.status || "?"})` };
  let t = String(r.text || "").replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b < a) return { failed: "没拿到解读结果", failed_en: "no reading came back" };
  let parsed;
  try { parsed = JSON.parse(t.slice(a, b + 1)); } catch (e) { return { failed: "解读结果格式不对", failed_en: "the reading came back malformed" }; }
  // the page's own words, not the model's guess: a quote not on the page, a role it does not name, a page that never
  // names them (11-01 sims: "Yi Peng 是 YouMind 的创始人" from a WeChat nickname and product copy)
  return checkReading(parsed, pages, { marks, name: ctx.name || "", zh, site: !!o.site, postsBy: posts.some((p) => p.author && hasMark(p.author, marks)), stated: !!ctx.said, linked: !!ctx.githubAccount });
}
// arXiv (11-02): the paper's own record first (title, authors, date, abstract: the export API, a few KB), then the full
// text, from arXiv's HTML version when it has one, else the PDF. A PDF over the size limit used to fail the whole link
// ("page too large", 10-28: 2308.04079); now the abstract stays. A paper none of whose authors is the person is asked
// about, not taken (11-01 sim: someone else's paper sent as "my paper"), unless they said how it is theirs.
const xmlText = (x) => String(x || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
async function readArxiv(env, aid, ctx = {}) {
  const feed = await (await get(env, `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(aid)}`, "application/atom+xml")).text();
  const e = (feed.match(/<entry>([\s\S]*?)<\/entry>/) || [])[1] || "";
  const tag = (t) => xmlText((e.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)<\\/${t}>`)) || [])[1]);
  const title = tag("title"), authors = [...e.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g)].map((m) => xmlText(m[1])).filter(Boolean);
  if (!title) throw failure(`arXiv 上没找到 ${aid}`, `${aid} was not found on arXiv`);
  const marks = ctx.marks || [];
  if (marks.length && !ctx.said && !ctx.vouched && authors.length && !hasMark(authors.join(", "), marks)) {
    return both("skip", `这篇论文（${title}）的作者里没看到你的名字（作者：${authors.slice(0, 5).join("、")}${authors.length > 5 ? " 等" : ""}）。我还没理解它和你的关系。${RELATE_ASK}`,
      `I didn't see your name among the authors of this paper (${title}; authors: ${authors.slice(0, 5).join(", ")}${authors.length > 5 ? " et al." : ""}), so I don't yet see how it relates to you. ${RELATE_ASK_EN}`);
  }
  const head = [`arXiv:${aid} · ${title}`, authors.length && `作者：${authors.join(", ")}`, tag("published").slice(0, 10) && `发表：${tag("published").slice(0, 10)}`, "", `摘要：${tag("summary")}`].filter((x) => x !== false && x !== undefined).join("\n");
  let full = "", note = null;
  try {
    const { response: h } = await fetchPublic(`https://arxiv.org/html/${aid}`, { env, headers: { "user-agent": UA, accept: "text/html" } });
    if (h.ok && /html/i.test(h.headers.get("content-type") || "") && Number(h.headers.get("content-length") || 0) <= 8 * 1024 * 1024) full = (await htmlText(env, `${aid}.html`, await h.text(), { main: true, title })).text;
  } catch (err) { /* no HTML version */ }
  if (!full.trim()) {
    try { const r = await get(env, `https://arxiv.org/pdf/${aid}`, "application/pdf"); full = await convert(env, `${aid}.pdf`, new Blob([await r.arrayBuffer()], { type: "application/pdf" })); }
    catch (err) {
      // too large for a Worker: the cloud desktop reads it; if that fails too, the abstract stays
      if (/too large/.test(String(err && err.message))) { try { const d = await pdfOnDesk(env, `https://arxiv.org/pdf/${aid}`), mb = Math.round(d.bytes / 1048576); full = d.text; note = both("note", `论文 PDF 有 ${mb} MB，读了文字（${d.pages} 页），图没读`, `The paper's PDF is ${mb} MB: read its text (${d.pages} pages), not its figures`); } catch (e2) { note = both("note", "论文 PDF 太大，先读了标题、作者和摘要", "The paper's PDF is too large; read its title, authors and abstract for now"); } }
      else { const why = String(err && err.message || err).slice(0, 60); note = both("note", `全文没读到（${why}），先读了标题、作者和摘要`, `Could not read the full text (${why}); read the title, authors and abstract for now`); }
    }
  }
  return { text: full.trim() ? `${head}\n\n## 全文\n\n${full}` : head, title: `arXiv · ${title}`.slice(0, 120), ...note || {} };
}
// the line a page that could not be tied to the person gets: not a verdict but a question, so they say how it relates
// (11-02, the user: "这个我还没理解和你的关系，你可以给我讲一讲关联性是什么"); what they say is read with it again
const RELATE_ASK = "你可以讲讲它和你有什么关联吗？比如是你做的、你参与的，还是写你的，说完我按你说的再读一遍";
const RELATE_ASK_EN = "Could you tell me how it relates to you? For example, did you make it, take part in it, or is it about you? Once you say, I'll read it again with that in mind.";
// what: "page" (this page) or "outlink" (a page reached through one of their links); {skip, skip_en}
const WHAT = { page: ["这一页", "this page"], outlink: ["这篇外链", "this linked page"] };
export const notTheirs = (l, kind = "page") => {
  const [zh, en] = WHAT[kind] || WHAT.page, it = (l && l.what) || "?";
  if (l && l.relation === "repost") return both("skip", `${zh}是转发或转载别人的内容（${it}），我先没算进你自己的材料。如果里面有你自己写的部分，或者你也参与了，讲讲是哪部分`,
    `${en[0].toUpperCase() + en.slice(1)} reposts or quotes someone else's content (${it}), so I haven't counted it as your own material yet. If part of it is yours, or you took part in it, tell me which part.`);
  return both("skip", `${zh}${l && l.unverified ? "上没看到你的名字或账号，" : ""}我还没理解它和你的关系（它是：${it}）。${RELATE_ASK}`,
    `${l && l.unverified ? `I didn't see your name or account on ${en}, and I` : "I"} don't yet see how ${l && l.unverified ? "it" : en} relates to you (it is: ${it}). ${RELATE_ASK_EN}`);
};
// a link the organizers prepared for someone is theirs to have, whatever the page says of them (11-04, the user: a
// company's or product's own site is that person's product background, kept and called their project; nothing a person
// or the organizers give is "unrelated"): the relation gate never holds it back, it is labelled instead; a repost of
// someone else's words is still not theirs
const vouchedKeeps = (ctx, l) => !!ctx.vouched && !(l && l.relation === "repost");
const vouchedHead = (l, en) => en ? `(This page: ${(l && l.what) || "?"}; prepared by the organizers as their project, not a page about them)` : `（这一页是：${(l && l.what) || "?"}；活动方准备的，是 TA 的项目，不是写 TA 本人的）`;
const titlesOnly = (text) => text.split("\n").filter((l) => /^#{1,4} |^- \S/.test(l)).slice(0, 300).join("\n");
const DIRECTORY_PATH = /\/(?:people|faculty|members|staff|team|directory)(?:\/(?:index\.html?)?)?$/i;
const DIRECTORY_TITLE = /(?:^|[>\s|\u2014\u2013:-])(?:our team|our people|people directory|faculty directory|faculty and staff|lab members)(?:[<\s|\u2014\u2013:-]|$)/i;

function homepageReason(url, html = "") {
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "";
  const visible = stripHtml(html.slice(0, 16000)).slice(0, 4000);
  if (challengePage(html.slice(0, 32000)) || challengePage(visible)) return "rate_limited";
  if (/\/(?:login|sign[-_]?in)(?:\/|$)/i.test(new URL(url).pathname)) return "login_required";
  if (DIRECTORY_PATH.test(new URL(url).pathname) || DIRECTORY_TITLE.test(title) ||
      [...html.matchAll(/\b(?:class|id)\s*=\s*["'][^"']*\b(?:person-card|member-card|faculty-card|people-card)\b/gi)].length > 1) return "not_personal";
  return null;
}

function verifyHomepage(url, html) {
  const reason = homepageReason(url, html);
  if (reason) throw new SocialError(reason);
}

async function homepageDocument(env, raw, ctx, renderPage, scope, linkedCV = false) {
  const validate = (url) => {
    if (scope && !inCrawlScope(url, scope)) throw new SocialError("not_personal");
    const file = filename(url);
    if (PDF.test(file) && !linkedCV && !CV.test(file)) throw new SocialError("not_html");
  };
  const verify = (url, html) => { validate(new URL(url)); verifyHomepage(url, html); };
  const initialReason = homepageReason(raw);
  if (initialReason) throw new SocialError(initialReason);
  const inspect = (page, html) => {
    verify(page.url(), html);
    return pagePictures(page, "homepage", 4, { name: ctx.name, original: true });
  };
  const parse = ({ html, url, pictures }) => {
    verify(url, html);
    const cleaned = mainHtml(html).html.replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi, " ");
    const text = stripHtml(cleaned);
    return { url, html, text, pictures };
  };
  let direct, final = raw, reason = "other";
  try {
    const { response, url } = await socialFetch(raw, { env, fetcher: ctx.fetcher, validate, headers: { accept: "text/html,application/xhtml+xml,application/pdf" } });
    final = url;
    reason = responseReason(response);
    if (reason) {
      if (reason === "private") {
        const body = await boundedBytes(response, 2 * 1024 * 1024).catch(() => null);
        if (body && homepageReason(url, new TextDecoder().decode(body)) === "rate_limited") reason = "rate_limited";
      } else await response.body?.cancel();
      throw new SocialError(reason);
    }
    const type = response.headers.get("content-type") || "", file = filename(new URL(url));
    if (/application\/pdf/i.test(type) || (PDF.test(file) && /octet-stream/i.test(type))) {
      if (!linkedCV && !CV.test(file)) { await response.body?.cancel(); throw new SocialError("not_html"); }
      const bytes = await boundedBytes(response, 8 * 1024 * 1024);
      return { url, text: await convert(env, "resume.pdf", new Blob([bytes], { type: "application/pdf" })) };
    }
    if (type && !/html/i.test(type)) { await response.body?.cancel(); throw new SocialError("not_html"); }
    const html = new TextDecoder().decode(await boundedBytes(response, 2 * 1024 * 1024));
    direct = parse({ html, url });
    if (direct.text && (weight(direct.text) >= THIN || !/<script\b[^>]*(?:src\s*=|type\s*=\s*["']module)/i.test(html))) return direct;
    reason = "empty";
  } catch (e) {
    reason = e.reason || "other";
    if (reason !== "other" && reason !== "dead_link" && reason !== "empty") throw e;
  }
  if (!env.BROWSER && renderPage === readPublicPage) {
    if (direct?.text) return direct;
    throw new SocialError(reason);
  }
  try { return parse(await renderPage(env, final, { inspect, verify, validate })); }
  catch (e) {
    if (e.reason) throw e;
    if (/public_page_http_(403|429|503)/.test(e.message)) throw new SocialError("rate_limited");
    if (/public_page_http_401/.test(e.message)) throw new SocialError("login_required");
    if (direct?.text) return direct;
    throw new SocialError(reason);
  }
}

async function readSiteForCrawl(env, url, ctx, renderPage) {
  const verifiedPath = url.pathname === "/" ? null : url;
  const first = await homepageDocument(env, url.href, ctx, renderPage, verifiedPath);
  const scope = verifiedPath || new URL("/", first.url);
  const cvLinks = new Set();
  const pages = [first], links = first.html ? siteLinks(first.html, new URL(first.url), null, { crawl: true, limit: 4, scope, cvLinks }) : [];
  let reason, avatarReason;
  for (const link of links) {
    try {
      pages.push(await homepageDocument(env, link.href, ctx, renderPage, scope, cvLinks.has(link.href)));
    } catch (e) {
      if (e.reason === "rate_limited" || e.reason === "login_required") { reason = e.reason; break; }
    }
  }
  const records = pages.filter((p) => p.text).map((p) => ({ kind: "page", url: p.url, text: p.text }));
  const rank = (im) => ({ name: 0, keyword: 1, top_square: 3, og_image: 4 }[im.how] ?? 2);
  const images = [], seen = new Set();
  const keep = (picture) => {
    if (qrPicture(picture.src, picture.alt)) return;
    images.push({ ...picture, avatar: false });
    images.sort((a, b) => rank(a) - rank(b));
    if (images.length > 4) images.pop();
  };
  for (const pg of reason ? [] : pages) {
    if (!pg.html) continue;
    const { pictures } = pickPictures(htmlPictureCandidates(pg.html), { site: "homepage", base: pg.url, name: ctx.name });
    let fallback = !pictures.length;
    let pageImages = 0;
    for (const picture of pg.pictures || pictures) {
      try {
        if (pageImages >= 4) break;
        if (seen.has(picture.src)) continue;
        seen.add(picture.src);
        const image = picture.bytes ? picture : await downloadPicture(picture.src, "homepage", ctx.fetcher, undefined, env);
        if (image?.w && image.w >= 60 && Math.abs(image.w - image.h) / image.w < 0.12) {
          keep({ ...image, src: picture.src, how: picture.how, alt: picture.alt });
          pageImages++;
        }
        else {
          if (avatarHow(picture.how)) avatarReason ||= "empty";
          fallback ||= !image;
        }
      } catch (e) {
        if (e.reason === "rate_limited") { reason = e.reason; break; }
        if (avatarHow(picture.how)) avatarReason ||= e.reason || "other";
        if (e.reason !== "private" && e.reason !== "login_required") fallback = true;
      }
    }
    if (reason) break;
    if (fallback && !pg.pictures && pageImages < 4 && (env.BROWSER || renderPage !== readPublicPage)) {
      try {
        const validate = (target) => { if (!inCrawlScope(target, scope)) throw new SocialError("not_personal"); };
        const rendered = await renderPage(env, pg.url, { validate, verify: verifyHomepage, inspect: (page, html) => {
          validate(new URL(page.url()));
          verifyHomepage(page.url(), html);
          return pagePictures(page, "homepage", 4 - pageImages, { name: ctx.name, original: true });
        } });
        for (const pic of rendered.pictures || []) if (!images.some((x) => x.src === pic.src)) keep(pic);
      } catch (e) { if (e.reason === "rate_limited" || /public_page_http_(403|429|503)/.test(e.message)) { reason = "rate_limited"; break; } }
    }
  }
  const usable = images.some((p) => p.how !== "og_image") ? images.filter((p) => p.how !== "og_image") : images;
  const avatar = usable.find((p) => avatarHow(p.how));
  if (avatar) avatar.avatar = true;
  return { records, images: usable, reason, ...(avatarReason && !avatar ? { avatarReason } : {}) };
}

export async function readSite(env, url, ctx = {}, renderPage = readPublicPage) {
  if (ctx.crawl) return readSiteForCrawl(env, url, ctx, renderPage);
  const home = new URL(url.origin + "/");
  const { response: r, url: landed } = await fetchMaterial(env, home.href, "text/html,application/xhtml+xml");
  let html = await r.text();
  let rendered = false;
  const body = (html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i) || [])[1] || "";
  if (weight(stripHtml(body)) < THIN && /<script\b[^>]*(?:src\s*=|type\s*=\s*["']module)/i.test(html)) {
    let page;
    try { page = await renderPage(env, home.href); }
    catch { throw failure("网页正文需要运行 JavaScript，浏览器未能完成读取；请稍后重试或提供导出文件", "The page needs JavaScript to show its text and the browser could not finish reading it; try again later or send an export"); }
    html = page.html; rendered = true;
  }
  // An account's default Pages host does not establish ownership of a different redirect target.
  if (ctx.githubAccount && (!githubPage(home.href, ctx.githubAccount) || !githubPage(landed, ctx.githubAccount))) ctx = { ...ctx, githubAccount: undefined };
  const h = await htmlText(env, "home.html", html);
  const author = metaAuthor(html);
  // a page drawn by scripts (11-01: lennysnewsletter.com, Substack) names its author only in its head
  const homeText = author && !h.text.includes(author) ? `Author: ${author}\n\n${h.text}` : h.text;
  const title = stripHtml((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || home.hostname);
  const pages = [{ path: "/", url: home.href, text: homeText, imgs: joinHomepageImages(html, home, ctx.name) }];
  // the latest posts, from the site's feed, newest first
  const feedHref = (html.match(/<link[^>]+type="application\/(?:rss|atom)\+xml"[^>]*href="([^"]+)"/i) || html.match(/<link[^>]+href="([^"]+)"[^>]*type="application\/(?:rss|atom)\+xml"/i) || [])[1];
  const feeds = feedHref ? [new URL(unent(feedHref), home).href] : ["feed", "rss.xml", "atom.xml", "index.xml", "feed.xml"].map((f) => home.href + f);
  let posts = [];
  for (const f of feeds) {
    try {
      await sleep(300);
      const { response: fr } = await fetchPublic(f, { env, headers: { "user-agent": UA, accept: "application/rss+xml,application/atom+xml,application/xml,text/xml" } });
      if (!fr.ok) continue;
      posts = feedEntries(await fr.text());
      if (posts.length) break;
    } catch (e) { /* the next feed address */ }
  }
  const when = (e) => Date.parse(e.date) || 0;
  // a Substack feed holds only its 20 latest posts (11-01: about a month of lennysnewsletter.com); its public archive
  // gives the rest of the 6 months
  if (/substackcdn\.com|substack\.com\/api/.test(html) && !(posts.length && posts.some((e) => when(e) && Date.now() - when(e) > WORKS_MS))) {
    const have = new Set(posts.map((e) => e.link.replace(/[?#].*$/, "")));
    for (let off = 0; off < 100; off += 25) {
      let got = [];
      try { await sleep(300); got = substackArchive(await (await get(env, `${home.origin}/api/v1/archive?sort=new&offset=${off}&limit=25`, "application/json")).json()); } catch (e) { break; }
      for (const e of got) if (!have.has(e.link.replace(/[?#].*$/, ""))) { have.add(e.link); posts.push(e); }
      if (got.length < 25 || got.some((e) => Date.now() - when(e) > WORKS_MS)) break;
    }
  }
  // up to 40 of the newest (the works section keeps about 6 months of them; quality.js recentWorks)
  posts = posts.map((e, i) => ({ ...e, i })).sort((a, b) => when(b) - when(a) || a.i - b.i);
  const marks = ctx.marks || [];
  if (marks.length && posts.some((e) => e.author && hasMark(e.author, marks))) posts = posts.filter((e) => !e.author || hasMark(e.author, marks));
  posts = posts.slice(0, 40);
  const feedPaths = new Set(posts.map((e) => { try { const p = new URL(e.link, home); return p.hostname === home.hostname ? p.pathname.replace(/\/$/, "") || "/" : ""; } catch (x) { return ""; } }).filter(Boolean));
  const newestYear = posts.length && when(posts[0]) ? new Date(when(posts[0])).getUTCFullYear() : 0;
  for (const l of siteLinks(html, home, url.pathname !== "/" ? url : null, { feed: feedPaths, minYear: newestYear ? newestYear - 1 : 0 })) {
    try { await sleep(300); const pg = await readPage(env, l.href); if (pg.text && pg.text.trim().length > 80) pages.push({ path: l.pathname, url: l.href, text: pg.text.trim(), imgs: mergeHomepageImages(pg.pictureCandidates || [], pg.imgs || [], l.href, ctx.name) }); } catch (e) { /* skip that page */ }
  }
  const u = await understand(env, ctx, home.href, pages, posts.slice(0, 12), { site: true });
  const parts = [];
  // years-old writing says so, so the bot does not present it as current
  const stale = staleNote(posts.map((e) => e.date), { zh: ctx.lang !== "en" });
  if (stale) parts.push(stale);
  let used = pages, dropped = 0;
  if (u && !u.failed && Array.isArray(u.pages)) {
    const label = new Map(u.pages.map((x) => [Number(x.n), x]));
    used = pages.filter((p, i) => { const l = label.get(i + 1); return l && (l.relation === "self" || l.relation === "about") || vouchedKeeps(ctx, l); });
    dropped = pages.length - used.length;
    parts.push(`## 解读\n\n${u.who || ""}\n\n` + pages.map((p, i) => { const l = label.get(i + 1) || {}; return `- ${p.path}：${l.what || "?"}（${l.relation === "self" || l.relation === "about" ? `角色：${l.role || "看不出"}` : l.relation === "unrelated" ? "无关，没用" : l.relation === "repost" ? "转发或转载别人的，没用" : l.unverified ? "页面上没有出现这个人的名字或账号，没用" : "看不出关系，没用"}）`; }).join("\n"));
    for (const p of used) {
      const l = label.get(pages.indexOf(p) + 1);
      const body = p.text.length > 40000 ? titlesOnly(p.text) + "\n（这一页很长，只留了标题）" : p.text;
      const theirs = l && (l.relation === "self" || l.relation === "about");
      parts.push(`## ${p.path} ${p.url}\n${theirs ? `（这一页是：${l.what}；角色：${l.role || "看不出"}${l.evidence ? `；依据：“${String(l.evidence).slice(0, 200)}”` : ""}）` : vouchedHead(l, ctx.lang === "en")}\n\n${body}`);
    }
  } else for (const p of pages) parts.push(`## ${p.path} ${p.url}\n\n${p.text.length > 40000 ? titlesOnly(p.text) : p.text}`);
  const postsOk = posts.length && (!u || u.failed || !u.posts || u.posts.relation === "self" || u.posts.relation === "about" || vouchedKeeps(ctx, u.posts));
  if (postsOk) {
    let n = 0;
    const works = [];
    for (const e of posts) {
      let body = e.body;
      // the full text of the last 60 days (a feed often carries only a summary: 11-01 sim, "Hello LanceDB" was one line)
      const t = workDate(e.date);
      if (t && Date.now() - t <= FULL_MS && body.length < 2000 && e.link && n < 8) { try { await sleep(300); const pg = await readPage(env, e.link); if (pg.text && pg.text.length > body.length) body = pg.text; n++; } catch (x) { /* keep the summary */ } }
      works.push({ date: e.date, title: e.title, url: e.link, text: body });
    }
    const sec = recentWorks(works);
    if (sec.text) parts.push((u && u.posts && u.posts.role ? `（这些文章里 TA 的角色：${u.posts.role}）\n\n` : "") + sec.text);
  }
  // the pictures on the pages that are theirs (only when that could be told), looked at by Haiku
  let seenNote = "", seenNoteEn = "", kept = [];
  if (u && !u.failed && used.length && ctx.pics) {
    const p = await sitePics(env, ctx, used, renderPage);
    if (p.section) { parts.push(p.section); seenNote = p.note; seenNoteEn = p.note_en; }
    kept = p.keep || [];
  }
  // the profiles the site's JSON-LD lists as the same person (GitHub, LinkedIn, X): read one level, kept when theirs
  const outer = sameAsLinks(h.ld.sameAs);
  const note = u && !u.failed ? `读了 ${pages.length} 页，用了 ${used.length} 页${dropped ? `（${dropped} 页无关或看不出关系）` : ""}${postsOk ? `，${posts.length} 篇文章` : ""}${seenNote}${outer.length ? `；另外看 ${outer.length} 个它列出的主页` : ""}` : `读了 ${pages.length} 页${posts.length ? `、${posts.length} 篇文章` : ""}，解读没成功（${u && u.failed || "?"}），先原样保存`;
  const noteEn = u && !u.failed ? `Read ${pages.length} pages, used ${used.length}${dropped ? ` (${dropped} unrelated or unclear)` : ""}${postsOk ? `, ${posts.length} posts` : ""}${seenNoteEn}${outer.length ? `; also looking at ${outer.length} profiles it lists` : ""}` : `Read ${pages.length} pages${posts.length ? ` and ${posts.length} posts` : ""}; could not make sense of them (${u && (u.failed_en || u.failed) || "?"}), kept as they are`;
  if (u && !u.failed && !used.length && !postsOk) {
    const l = (u.pages || []).find((x) => x.unverified), it = u.who ? String(u.who).slice(0, 60) : "";
    return both("skip", `这个网站${l ? "上没看到你的名字或账号，" : ""}我还没理解它和你的关系${it ? `（它是：${it}）` : ""}。${RELATE_ASK}`,
      `${l ? "I didn't see your name or account on this site, and I don't yet see how it relates" : "I don't yet see how this site relates"} to you${it ? ` (it is: ${it})` : ""}. ${RELATE_ASK_EN}`);
  }
  return { text: parts.join("\n\n"), title: `个人网站 · ${title.slice(0, 60)}`, ...both("note", `${note}${rendered ? "；已执行 JavaScript 读取正文" : ""}`, `${noteEn}${rendered ? "; ran JavaScript to read the text" : ""}`), ...outer.length ? { outer } : {}, ...kept.length ? { pics: kept } : {} };
}

// the content pictures of a site's pages, at most PER_DOC and within the person's allowance; tiny files are icons
function mergeHomepageImages(candidates, legacy, base, name) {
  const { pictures } = pickPictures(candidates, { site: "homepage", base, name });
  const seen = new Set(pictures.map((p) => p.src));
  return [...pictures, ...legacy.filter((p) => !seen.has(p.src) && !qrPicture(p.src, p.alt))];
}

function joinHomepageImages(html, base, name) {
  return mergeHomepageImages(htmlPictureCandidates(html), htmlImages(html, base), base, name);
}

async function sitePics(env, ctx, used, renderPage) {
  // the slots are taken first, atomically, and what is not used goes back: two sites read at once cannot pass the allowance
  const left = await ctx.pics.take(PER_DOC);
  if (left <= 0) return {};
  const cand = [], have = new Set();
  for (const p of used) for (const im of p.imgs || []) if (!have.has(im.src)) { have.add(im.src); cand.push({ ...im, page: p }); }
  const pics = [], failed = new Set(), blocked = new Set();
  try {
    for (const c of cand.slice(0, left * 2)) {
      if (pics.length >= left) break;
      if (blocked.has(c.page)) continue;
      let f;
      if (c.how) {
        try {
          const image = await downloadPicture(c.src, "homepage", undefined, undefined, env);
          if (image?.w && Math.abs(image.w - image.h) / image.w < 0.12 && image.bytes.length >= 2000 && image.bytes.length <= 4e6) {
            f = { data: base64(image.bytes), mime: image.mime, w: image.w, h: image.h };
          }
          if (!image || (image.bytes && image.bytes.length < 2000)) failed.add(c.page);
        } catch (e) {
          if (e.reason === "rate_limited" || e.reason === "private" || e.reason === "login_required") blocked.add(c.page);
          else failed.add(c.page);
        }
      } else {
        f = await fetchImage(c.src, UA, env);
        if (!f) failed.add(c.page);
      }
      if (f) pics.push({ ...f, src: c.src, how: c.how || (portraitKeyword(`${c.alt || ""} ${c.src}`) ? "keyword" : "top_square"), ctx: { doc: `${c.page.path} ${c.page.url}`, alt: c.alt } });
    }
    const page = !pics.length && env.BROWSER &&
      [...failed, ...used.filter((p) => !p.imgs?.length)].find((p) => !blocked.has(p));
    if (page) {
      const rendered = await renderPage(env, page.url, { verify: verifyHomepage, inspect: (tab, html) => {
        verifyHomepage(tab.url(), html);
        return pagePictures(tab, "homepage", left - pics.length, { name: ctx.name });
      } }).catch(() => null);
      for (const pic of rendered?.pictures || []) {
        if (pics.length >= left || qrPicture(pic.src, pic.alt) || (pic.src && pics.some((p) => p.src === pic.src))) continue;
        pics.push({ ...pic, data: pic.data || pic.jpg, mime: pic.mime || "image/jpeg", ctx: { doc: `${page.path} ${page.url}`, alt: pic.alt } });
      }
    }
  } finally { if (pics.length < left) await ctx.pics.back(left - pics.length); }
  if (!pics.length) return {};
  // kept as the person's pictures too (11-03, the user: their own homepage's pictures count); not only the JPEGs
  // (11-05: most sites' pictures are PNG or WebP, and every one was left out), each made a JPEG when given (givePics)
  const keep = pics.map((p) => ({ ...p.mime === "image/jpeg" ? { jpg: p.data } : { data: p.data, mime: p.mime }, alt: String(p.ctx.alt || "").slice(0, 200), avatar: avatarHow(p.how) && portraitKeyword(`${p.ctx.alt || ""} ${p.src || ""}`), how: p.how, w: p.w, h: p.h, src: p.src }));
  const seen = await describeAll(env, pics).catch(() => []);
  return { section: picSection(pics, seen), note: picNote(seen), note_en: picNoteEn(seen), keep };
}
export const pageHead = (l) => `（这一页是：${l.what}；角色：${l.role || "看不出"}${l.evidence ? `；依据：“${String(l.evidence).slice(0, 200)}”` : ""}）`;
// a page reached through a link on the person's own page: kept only when it is theirs or about them
async function keepIfTheirs(env, ctx, url, r) {
  const u = await understand(env, ctx, url.href, [{ path: url.pathname, url: url.href, text: r.text }], []);
  const l = u && !u.failed && Array.isArray(u.pages) ? u.pages.find((x) => Number(x.n) === 1) : null;
  if (!l) return { ...r, ...both("note", `${r.note || ""}；没能解读（${u && u.failed || "?"}），先原样保存`, joinEn(r.note_en || r.note, `could not make sense of it (${u && (u.failed_en || u.failed) || "?"}), kept as it is`)) };
  if (l.relation !== "self" && l.relation !== "about") return vouchedKeeps(ctx, l) ? { ...r, text: `${vouchedHead(l, ctx.lang === "en")}\n\n${r.text}` } : notTheirs(l);
  return { ...r, text: `${pageHead(l)}\n\n${r.text}` };
}
// why a Bluesky / Hugging Face profile was not read, as {skip, skip_en} (note-lang.js)
function apiReadHint(platform, reason) {
  const name = platform === "bluesky" ? "Bluesky" : "Hugging Face";
  const hints = {
    account_missing: ["找不到这个账号，请检查主页链接。", "Account not found. Check the profile link."],
    private: ["这个主页的资料未公开。", "This profile is private."],
    login_required: ["这个主页需要登录才能读取。", "This profile requires signing in."],
    rate_limited: ["暂时限制读取，请稍后重试。", "Reading is rate-limited. Try again later."],
  };
  const message = hints[reason] || ["暂时无法读取，请稍后重试。", "Could not read this profile. Try again later."];
  return both("skip", `${name} · ${message[0]}`, `${name} · ${message[1]}`);
}

export async function readLink(env, raw, ctx = {}, renderPage = readPublicPage) {
  let url;
  try { url = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw); } catch (e) { return both("skip", "这不像一个链接", "This doesn't look like a link"); }
  const host = url.hostname.replace(/^www\./, "").toLowerCase(), seg = url.pathname.split("/").filter(Boolean);
  if (host === "linkedin.com" || host.endsWith(".linkedin.com")) return both("skip", "LinkedIn " + LOGIN_WALL, "LinkedIn " + LOGIN_WALL_EN);
  if (host === "instagram.com" || host.endsWith(".instagram.com")) return both("skip", "Instagram " + LOGIN_WALL, "Instagram " + LOGIN_WALL_EN);
  // Xiaohongshu shows nothing without a login: only the person's own profile is read, by the logged-in reader
  if (host === "xhslink.com" || host.endsWith(".xhslink.com")) return both("skip", "这个小红书短链接没能打开。" + XHS_HINT, "This Xiaohongshu short link didn't open. " + XHS_HINT_EN);
  if (SHORT.test(url.hostname)) return both("skip", "这个短链接没能打开。可以在 App 里打开自己的主页，复制主页链接发过来；或者传一张主页截图", "This short link didn't open. Open your own profile in the app and send its link, or send a screenshot of your profile");
  if (/(^|\.)(xiaohongshu|rednote)\.com$/.test(host)) return seg[0] === "user" ? both("skip", "小红书要登录才看得到。" + XHS_HINT, "Xiaohongshu needs a login to see. " + XHS_HINT_EN)
    : both("skip", "小红书只读你自己的主页，单篇笔记先不读。" + XHS_HINT, "On Xiaohongshu only your own profile is read, not single posts for now. " + XHS_HINT_EN);
  // (a profile address on these sites is queued for the logged-in reader before it gets here; see Draft.read)
  if (host === "github.com" && seg.length) return readGitHub(env, seg.slice(0, 2), ctx);
  const platform = host === "bsky.app" ? "bluesky" : host === "huggingface.co" ? "huggingface" : null;
  if (platform && sourceAccount(platform, url.href)) {
    const source = await readAPISource(env, platform, url.href).catch((error) => ({ error }));
    if (source.error) return apiReadHint(platform, source.error.reason);
    const result = await joinSource(source, platform);
    return ctx.depth && result.text ? keepIfTheirs(env, ctx, url, result) : result;
  }
  if ((host === "x.com" || host === "twitter.com") && seg.length) return readX(env, seg[0]);
  // YouTube, Spotify, 小宇宙, 即刻, Bonjour (sources.js): their public data first; a page that gives nothing that way
  // goes on to the usual path below. Reached through someone's link (depth), it is kept only when it is theirs.
  let src = null;
  try { src = await readSource(url, { env, convert: (n, b) => convert(env, n, b) }); } catch (e) { src = null; }
  if (src) return ctx.depth && src.text ? keepIfTheirs(env, ctx, url, src) : src;
  if (host === "youtube.com" || host === "youtu.be" || host === "m.youtube.com") {
    const j = await (await get(env, `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url.href)}`, "application/json")).json();
    return { text: `YouTube: ${j.title} — ${j.author_name}`, title: `YouTube · ${j.title}`, ...both("note", "暂时只读了标题，字幕之后再读", "Only the title for now; captions later") };
  }
  if (host === "arxiv.org" || host === "www.arxiv.org") {
    const aid = (url.pathname.match(/(?:abs|pdf|html)\/([\w.\/-]+?)(?:v\d+)?(?:\.pdf)?\/?$/) || [])[1];
    if (aid) return readArxiv(env, aid, ctx);
  }
  if (personalSite(url)) return readSite(env, url, ctx, renderPage);
  // any other page: say what it is to this person and their role; a page whose relation cannot be told is not used
  let pg;
  // a site that refuses to be read by a program (403, 429, 503) is respected, not worked around
  try { pg = await readPage(env, url.href); }
  catch (e) {
    if (/HTTP (403|429|503)/.test(String(e.message))) {
      const site = siteOfHost(url.hostname);
      return site ? both("skip", `${SITES[site].name}这一页不让程序读取。发你在${SITES[site].name}的个人主页链接，会用登录过的浏览器读；或者粘贴内容、传截图`, `${siteNameEn(site)} doesn't let programs read this page. Send the link to your own ${siteNameEn(site)} profile and a signed-in browser will read it; or paste the content, or send a screenshot`)
        : both("skip", "这个网站不让程序读取。可以把页面内容复制粘贴到上面的文字框，或者传一张页面截图", "This site doesn't let programs read it. Copy the page's content into the text box above, or send a screenshot of the page");
    }
    throw e;
  }
  if (!pg.text || !pg.text.trim()) return pg;
  const u = await understand(env, ctx, url.href, [{ path: url.pathname, url: url.href, text: pg.text }], []);
  const l = u && !u.failed && Array.isArray(u.pages) ? u.pages.find((x) => Number(x.n) === 1) : null;
  if (!l) return { ...pg, ...both("note", `没能解读（${u && u.failed || "?"}），先原样保存`, `Could not make sense of it (${u && (u.failed_en || u.failed) || "?"}); kept as it is`) };
  if (l.relation !== "self" && l.relation !== "about") return vouchedKeeps(ctx, l) ? { text: `${vouchedHead(l, ctx.lang === "en")}\n\n${pg.text}`, title: pg.title, ...both("note", joinZh(l.what, "TA 的项目（活动方准备）"), joinEn(l.what, "their project (prepared by the organizers)")) } : notTheirs(l);
  return { text: `${pageHead(l)}\n\n${pg.text}`, title: pg.title, ...both("note", `${l.what}；角色：${l.role || "看不出"}`, `${l.what}; role: ${l.role || "unclear"}`) };
}

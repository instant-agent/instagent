// More places a person keeps what they made: YouTube, Spotify, Xiaoyuzhou, Jike, Bonjour. Each is read as a visitor
// sees it, from public endpoints and the data the page itself carries (oEmbed, RSS, JSON-LD, __NEXT_DATA__), with a
// plain fetch: no keys, no browser, no login. A page that does not give its data this way returns null, and the
// caller falls back to its usual path (the plain page reader).

import { recentWorks, workDate, FULL_MS, OLDER_HEAD } from "./quality.js";
import { skipped, both } from "./note-lang.js";
import { fetchPublic, readPublicText } from "../relink-relay/live/public-fetch.js";

const UA = "Mozilla/5.0 (compatible; Intercontext-Standalone/1.0)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getText(env, url, accept) {
  const { response: r } = await fetchPublic(url, { env, headers: { "user-agent": UA, accept: accept || "text/html,application/xhtml+xml", "accept-language": "zh-CN,zh;q=0.9,en;q=0.8" }, cf: { cacheTtl: 0 } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const text = await readPublicText(r, 8 * 1024 * 1024);
  if (text === null) throw new Error("page too large");
  return text;
}
const unent = (t) => String(t || "").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&ldquo;|&rdquo;/g, '"').replace(/&lsquo;|&rsquo;/g, "'").replace(/&hellip;/g, "…").replace(/&mdash;/g, "—").replace(/&middot;/g, "·").replace(/&amp;/g, "&");
const plain = (h) => unent(String(h || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, "")).replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*/g, "\n\n").trim();
const cut = (s, n) => { s = String(s || "").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
const metaOf = (html, name) => { const m = html.match(new RegExp(`<meta[^>]+(?:property|name)="${name}"[^>]+content="([^"]*)"`, "i")) || html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="${name}"`, "i")); return m ? unent(m[1]).trim() : ""; };
const nextData = (html) => { const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/); if (!m) return null; try { return JSON.parse(m[1]); } catch (e) { return null; } };
const ldJson = (html) => [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => { try { return JSON.parse(m[1]); } catch (e) { return null; } }).filter(Boolean);
const day = (s) => String(s || "").slice(0, 10);

/* ---------- YouTube: a channel (description + the 15 latest videos from its RSS feed), or one video ---------- */
// a JSON string field near `from` in the page's own data
function field(html, key, from = 0, span = 60000) {
  const part = html.slice(from, from + span), m = part.match(new RegExp(`"${key}":("(?:[^"\\\\]|\\\\.)*")`));
  if (!m) return ""; try { return JSON.parse(m[1]); } catch (e) { return ""; }
}
function youtubeKind(u) {
  const host = u.hostname.replace(/^(www|m|music)\./, ""), seg = u.pathname.split("/").filter(Boolean);
  if (host === "youtu.be" && seg[0]) return { video: seg[0] };
  if (host !== "youtube.com") return null;
  if (seg[0] === "watch" && u.searchParams.get("v")) return { video: u.searchParams.get("v") };
  if ((seg[0] === "shorts" || seg[0] === "live" || seg[0] === "embed") && seg[1]) return { video: seg[1] };
  if (/^@[\w.-]{2,100}$/.test(seg[0] || "")) return { channel: `/${seg[0]}` };
  if ((seg[0] === "channel" || seg[0] === "c" || seg[0] === "user") && seg[1]) return { channel: `/${seg[0]}/${seg[1]}` };
  return null;
}
// a channel's RSS feed as works: {date, title, url, text}
export function youtubeFeed(xml) {
  return (String(xml || "").match(/<entry>[\s\S]*?<\/entry>/g) || []).map((e) => {
    const t = (x) => { const m = e.match(new RegExp(`<${x}[^>]*>([\\s\\S]*?)</${x}>`)); return m ? unent(m[1]).trim() : ""; };
    const id = t("yt:videoId"), href = (e.match(/<link[^>]+rel="alternate"[^>]+href="([^"]+)"/) || e.match(/<link[^>]+href="([^"]+)"/) || [])[1];
    return { date: t("published"), title: t("media:title") || t("title"), url: href ? unent(href) : id ? `https://www.youtube.com/watch?v=${id}` : "", text: t("media:description") };
  });
}
async function readYouTube(u, env) {
  const k = youtubeKind(u);
  if (!k) return null;
  if (k.video) {
    if (!/^[\w-]{6,20}$/.test(k.video)) return skipped("unreachable", "这个 YouTube 链接找不到视频", "Could not find a video at this YouTube link");
    const html = await getText(env, `https://www.youtube.com/watch?v=${k.video}`);
    const at = html.indexOf('"videoDetails":');
    if (at < 0) return null;
    const title = field(html, "title", at), author = field(html, "author", at), desc = field(html, "shortDescription", at), date = field(html, "publishDate", Math.max(0, html.indexOf('"microformat"')));
    if (!title) return skipped("unreachable", "这个 YouTube 视频找不到，或者不公开", "This YouTube video could not be found, or it is not public");
    return { text: [`YouTube 视频：${title}`, author && `频道：${author}`, date && `发布：${day(date)}`, "", desc].filter((x) => x !== false && x !== "").join("\n"),
      title: `YouTube · ${cut(title, 80)}`, ...both("note", "读了标题和简介（字幕没有公开的读法，先不读）", "Read the title and description (captions have no public way in, so not yet)") };
  }
  const html = await getText(env, `https://www.youtube.com${k.channel}`);
  const cid = (html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/) || html.match(/"externalId":"(UC[\w-]{22})"/) || [])[1];
  const mdAt = html.indexOf('"channelMetadataRenderer":');
  const name = (mdAt >= 0 && field(html, "title", mdAt, 20000)) || metaOf(html, "og:title");
  const about = String((mdAt >= 0 && field(html, "description", mdAt, 20000)) || "").trim() || metaOf(html, "og:description");
  if (!cid && !name) return null;
  const lines = [`YouTube 频道：${name}`, about && `简介：${about}`];
  let n = 0;
  if (cid) {
    try {
      await sleep(300);
      // the feed's 15 latest videos with links and dates; the description is the full text (quality.js: 6 months, 60 days)
      const sec = recentWorks(youtubeFeed(await getText(env, `https://www.youtube.com/feeds/videos.xml?channel_id=${cid}`, "application/atom+xml,application/xml")));
      if (sec.text) { lines.push("\n" + sec.text); n = sec.listed; }
    } catch (e) { /* the channel description alone */ }
  }
  return { text: lines.filter((x) => x !== false && x !== "").join("\n"), title: `YouTube · ${cut(name, 80)}`, ...both("note", `频道简介${n ? `和最近 ${n} 个视频` : ""}`, `Channel description${n ? ` and the latest ${n} videos` : ""}`) };
}

/* ---------- Spotify: a show (JSON-LD + the latest episode from its embed), an episode, an artist ---------- */
const spotifyLd = (html, type) => ldJson(html).find((x) => x && x["@type"] === type) || null;
const noListen = (s) => String(s || "").replace(/^Listen to (this episode from )?.*? on Spotify\.\s*/i, "").trim();
async function readSpotify(u, env) {
  if (!/(^|\.)spotify\.com$/.test(u.hostname)) return null;
  const seg = u.pathname.split("/").filter(Boolean).filter((s) => !/^intl-[a-z]{2}/i.test(s));
  const [kind, id] = seg;
  if (!/^[A-Za-z0-9]{22}$/.test(id || "")) return null;
  const page = `https://open.spotify.com/${kind}/${id}`;
  if (kind === "show") {
    const html = await getText(env, page), s = spotifyLd(html, "PodcastSeries");
    const name = (s && s.name) || metaOf(html, "og:title");
    if (!name) return null;
    const lines = [`Spotify 播客：${name}`, s && s.publisher && `出品：${s.publisher}`, `简介：${noListen((s && s.description) || metaOf(html, "og:description"))}`];
    let latest = "";
    try {
      await sleep(300);
      const nd = nextData(await getText(env, `https://open.spotify.com/embed/show/${id}`));
      const e = nd && nd.props && nd.props.pageProps && nd.props.pageProps.state && nd.props.pageProps.state.data && nd.props.pageProps.state.data.entity;
      const eid = e && String(e.uri || "").match(/^spotify:episode:([A-Za-z0-9]{22})$/);
      if (eid) {
        await sleep(300);
        const ep = spotifyLd(await getText(env, `https://open.spotify.com/episode/${eid[1]}`), "PodcastEpisode");
        latest = ep ? `\n## 最新一集：${ep.name}（${day(ep.datePublished)}）\n${noListen(ep.description)}` : `\n## 最新一集：${e.title}（${day(e.releaseDate && e.releaseDate.isoString)}）`;
      }
    } catch (e) { /* the show alone */ }
    return { text: lines.filter(Boolean).join("\n") + latest, title: `Spotify · ${cut(name, 80)}`, ...both("note", "节目简介和最新一集（Spotify 的公开页面只给到最新一集）", "Show description and the latest episode (Spotify's public page gives only the latest)") };
  }
  if (kind === "episode") {
    const html = await getText(env, page), ep = spotifyLd(html, "PodcastEpisode");
    if (!ep) return null;
    const show = ep.partOfSeries && ep.partOfSeries.name;
    return { text: [`Spotify 单集：${ep.name}`, show && `节目：${show}`, ep.datePublished && `发布：${day(ep.datePublished)}`, "", noListen(ep.description)].filter((x) => x !== false && x !== undefined && x !== "").join("\n"),
      title: `Spotify · ${cut(ep.name, 80)}`, ...both("note", "单集标题和简介", "Episode title and description") };
  }
  if (kind === "artist" || kind === "album" || kind === "track" || kind === "playlist") {
    const html = await getText(env, page), name = metaOf(html, "og:title");
    if (!name) return null;
    const ld = ldJson(html)[0] || {};
    return { text: [`Spotify ${{ artist: "艺人", album: "专辑", track: "歌曲", playlist: "歌单" }[kind]}：${name}`, metaOf(html, "og:description") || metaOf(html, "description"), ld.description && noListen(ld.description)].filter(Boolean).join("\n"),
      title: `Spotify · ${cut(name, 80)}`, ...kind === "artist" ? both("note", "艺人名和公开简介（Spotify 不公开完整的艺人介绍）", "Artist name and public bio (Spotify does not make the full bio public)") : both("note", "标题和简介", "Title and description") };
  }
  return null;
}

/* ---------- Xiaoyuzhou: a podcast (hosts, description, 15 latest episodes with shownotes), an episode, a user ---------- */
async function readXiaoyuzhou(u, env) {
  if (!/(^|\.)xiaoyuzhoufm\.com$/.test(u.hostname)) return null;
  const [kind, id] = u.pathname.split("/").filter(Boolean);
  if (!/^(podcast|episode|user)$/.test(kind || "") || !/^[a-f0-9]{24}$/.test(id || "")) return null;
  return parseXiaoyuzhou(u, await getText(env, `https://www.xiaoyuzhoufm.com/${kind}/${id}`));
}
// the page's own server data; also used on HTML a browser rendered (Xiaoyuzhou may refuse a plain fetch from Cloudflare)
export function parseXiaoyuzhou(u, html) {
  const [kind] = u.pathname.split("/").filter(Boolean);
  const nd = nextData(html), pp = nd && nd.props && nd.props.pageProps;
  if (!pp) return null;
  if (kind === "podcast" && pp.podcast) {
    const p = pp.podcast, hosts = (p.podcasters || []).map((x) => x.nickname + (x.bio ? `（${cut(x.bio, 80)}）` : "")).filter(Boolean);
    const lines = [`小宇宙播客：${p.title}`, p.author && `作者：${p.author}`, hosts.length && `主播：${hosts.join("、")}`, p.episodeCount && `共 ${p.episodeCount} 期`, "", plain(p.description || p.brief)];
    const eps = (p.episodes || []).slice(0, 15);
    if (eps.length) lines.push("", "## 最近的节目");
    for (const e of eps) lines.push(`### ${e.title}（${day(e.pubDate)}）`, cut(plain(e.shownotes || e.description), 1500), "");
    return { text: lines.filter((x) => x !== false && x !== undefined && x !== 0).join("\n").trim(), title: `小宇宙 · ${cut(p.title, 80)}`, ...both("note", `播客简介和最近 ${eps.length} 期的节目介绍`, `Podcast description and the notes of the latest ${eps.length} episodes`) };
  }
  if (kind === "episode" && pp.episode) {
    const e = pp.episode;
    return { text: [`小宇宙单集：${e.title}`, e.podcast && `节目：${e.podcast.title}`, `发布：${day(e.pubDate)}`, "", plain(e.shownotes || e.description)].filter(Boolean).join("\n"),
      title: `小宇宙 · ${cut(e.title, 80)}`, ...both("note", "单集标题和节目介绍", "Episode title and show notes") };
  }
  if (kind === "user" && pp.user) {
    const x = pp.user;
    return { text: [`小宇宙用户：${x.nickname}`, x.bio && `简介：${x.bio}`].filter(Boolean).join("\n"), title: `小宇宙 · ${cut(x.nickname, 80)}`, ...both("note", "用户名和简介", "Username and bio") };
  }
  return null;
}

/* ---------- Jike: the public share page m.okjike.com/users/<id> carries the profile and the latest posts ---------- */
export function jikeId(u) {
  if (!/(^|\.)okjike\.com$/.test(u.hostname)) return "";
  const seg = u.pathname.split("/").filter(Boolean);
  return (seg[0] === "u" || seg[0] === "users") && /^[\w-]{4,60}$/.test(seg[1] || "") ? seg[1] : "";
}
// the posts of a share page as works: their own posts with links and dates; reposts left out, and so is a post that
// only shares a link (a podcast, someone's article) without a word of theirs; one with their words says what it shares
export function jikePosts(posts) {
  const shared = (p) => { const l = p.linkInfo || {}; return String(l.title || (l.audio && l.audio.title) || "").trim(); };
  return (posts || []).filter((p) => p && p.id && (p.content || (p.pictures || []).length || shared(p))).map((p) => ({
    date: p.createdAt || p.actionTime || "", url: p.type === "ORIGINAL_POST" ? `https://m.okjike.com/originalPosts/${p.id}` : "",
    text: p.content ? String(p.content).trim() + (shared(p) ? ` （分享：${shared(p)}）` : "") : (p.pictures || []).length ? "（只有图片）" : `（分享：${shared(p)}）`,
    repost: p.type !== "ORIGINAL_POST" || (!p.content && !(p.pictures || []).length) }));
}
export async function readJike(u, env) {
  const id = jikeId(u);
  if (!id) return null;
  const nd = nextData(await getText(env, `https://m.okjike.com/users/${id}`)), pp = nd && nd.props && nd.props.pageProps, x = pp && pp.user;
  if (!x || !x.screenName) return null;
  const sec = recentWorks(jikePosts(pp.posts), { tz: 480 });
  const lines = [`即刻：${x.screenName}`, x.verifyMessage && `认证：${x.verifyMessage}`, x.briefIntro && `简介：${x.briefIntro}`, x.bio && x.bio !== x.briefIntro && x.bio, sec.text && "\n" + sec.text];
  return { text: lines.filter(Boolean).join("\n"), title: `即刻 · ${cut(x.screenName, 80)}`, ...both("note", `即刻主页${sec.listed ? `和最近 ${sec.listed} 条动态` : ""}（公开分享页）`, `Jike profile${sec.listed ? ` and the latest ${sec.listed} posts` : ""} (public share page)`) };
}

/* ---------- Bonjour: the person's card (name, bio, links); their own links are followed one level by the caller ---------- */
const BONJOUR_RESERVED = /^(agreement|jobs-mapping|news|notifications|open|privacy|settings|public|static|og|cloudstorage|cname|api|login|signup|search|explore|about|help|_next)$/i;
const NOT_THEIRS = /(^|\.)(bonjour\.bio|apple\.com|google\.com|googleapis\.com|gstatic\.com|beian\.miit\.gov\.cn|beian\.mps\.gov\.cn|beian\.gov\.cn|w3\.org|schema\.org|cloudflare\.com|vercel\.app|vercel\.com|sentry\.io|cdn\.[\w.]+|qpic\.cn|alicdn\.com|aliyuncs\.com)$/i;
async function readBonjour(u, convert, env) {
  if (!/(^|\.)bonjour\.bio$/.test(u.hostname)) return null;
  const seg = u.pathname.split("/").filter(Boolean);
  if (seg.length !== 1 || BONJOUR_RESERVED.test(seg[0])) return skipped("not_yours", "这不是 Bonjour 的个人主页，发你自己的 bonjour.bio/<名字> 链接", "This is not a Bonjour profile; send your own bonjour.bio/<name> link");
  const html = await getText(env, `https://bonjour.bio/${seg[0]}`);
  const name = metaOf(html, "og:title").replace(/\s*[|-]\s*Bonjour.*$/i, ""), bio = metaOf(html, "og:description") || metaOf(html, "description");
  let body = "";
  try { body = await convert("bonjour.html", new Blob([html], { type: "text/html" })); } catch (e) { body = plain(html.replace(/<script[\s\S]*?<\/script>/gi, "")); }
  // links on the card, in the markup and in the page's own data; only pages, not images or the site itself
  const raw = [...html.matchAll(/href="(https?:\/\/[^"]+)"/gi), ...html.replace(/\\"/g, '"').replace(/\\u002F/gi, "/").matchAll(/"(?:url|link|href)":"(https?:\/\/[^"]+)"/gi)].map((m) => unent(m[1]));
  const outer = [], seen = new Set();
  for (const h of raw) {
    let x; try { x = new URL(h); } catch (e) { continue; }
    if (NOT_THEIRS.test(x.hostname) || /\.(png|jpe?g|gif|webp|svg|ico|css|js|woff2?|mp4|mp3)(\?|$)/i.test(x.pathname)) continue;
    const key = x.hostname + x.pathname.replace(/\/$/, "");
    if (seen.has(key)) continue;
    seen.add(key); outer.push(x.href);
    if (outer.length >= 24) break;
  }
  const text = [`Bonjour：${name || seg[0]}`, bio && `简介：${bio}`, outer.length && `链接：\n${outer.map((x) => "- " + x).join("\n")}`, "", body].filter((x) => x !== false && x !== "").join("\n");
  return { text, title: `Bonjour · ${cut(name || seg[0], 80)}`, ...both("note", `Bonjour 主页${outer.length ? `，上面的 ${outer.length} 个链接接着读${outer.length > 8 ? "（每次 8 个）" : ""}，只留你自己的` : ""}`, `Bonjour profile${outer.length ? `; reading the ${outer.length} links on it next${outer.length > 8 ? " (8 at a time)" : ""}, keeping only yours` : ""}`), outer };
}

// one of these sources, or null when the address is not one of them (or its page gave nothing this way)
/* ---------- WeChat Official Account by name: Sogou's WeChat article search, the account's own articles only, up to three read
   in full. Sogou's account search lists only verified accounts now, so the name is searched as articles and each
   result's source account is compared with it. A verification page from Sogou is a miss, never worked around. ---------- */
const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
export function parseSogou(html) {
  return [...String(html).matchAll(/<div class="txt-box">([\s\S]*?)<\/li>/g)].map((m) => {
    const b = m[1], a = b.match(/<h3>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!a) return null;
    const ts = (b.match(/timeConvert\('(\d+)'\)/) || [])[1];
    return { link: unent(a[1]), title: plain(a[2]), summary: plain((b.match(/<p class="txt-info"[^>]*>([\s\S]*?)<\/p>/) || [])[1] || ""),
      source: plain((b.match(/<span class="all-time-y2">([\s\S]*?)<\/span>/) || [])[1] || ""), at: ts ? new Date(Number(ts) * 1000).toISOString().slice(0, 10) : "" };
  }).filter(Boolean);
}
// Sogou's /link page builds the article address in pieces: url += '...';
export const sogouTarget = (html) => { const u = [...String(html).matchAll(/url \+= '([^']*)'/g)].map((m) => m[1]).join(""); return /^https:\/\/mp\.weixin\.qq\.com\//.test(u) ? u.replace(/@/g, "") : ""; };
// the account's own articles as works: the resolved mp.weixin address when there is one (Sogou's links expire, so
// none is kept otherwise), the full text of those read, the summary for the rest
export const weixinWorks = (own) => own.map((x) => ({ date: x.at, title: x.body || !x.summary ? x.title : `${x.title}——${x.summary}`, url: x.url || "", text: x.body || "" }));
export const WEIXIN_OLDER = "## 搜到的这个公众号的文章（都在 6 个月以前。搜狗按相关度排，不按时间，看不出近期有没有更新）";
export function weixinSection(own, o = {}) {
  const sec = recentWorks(weixinWorks(own), { tz: 480, ...o });
  return sec.older ? { ...sec, text: sec.text.replace(OLDER_HEAD, WEIXIN_OLDER) } : sec;
}
async function readWeixinName(u, env) {
  const name = String(u.searchParams.get("query") || "").trim();
  if (!name || name.length > 40) return null;
  const search = `https://weixin.sogou.com/weixin?type=2&query=${encodeURIComponent(name)}`;
  const { response: r, url: landed } = await fetchPublic(search, { env, headers: { "user-agent": BROWSER_UA, "accept-language": "zh-CN,zh;q=0.9" } });
  const html = await r.text();
  if (!r.ok || /antispider/.test(landed) || !/txt-box|noresult/.test(html) && /antispider|验证码/.test(html)) return skipped("unreachable", `搜狗微信搜索没给结果（${r.ok ? "要求人工验证" : "HTTP " + r.status}），可以直接发几篇公众号文章的链接`, `Sogou's WeChat search gave no results (${r.ok ? "it asked for human verification" : "HTTP " + r.status}); send links to a few of the account's articles instead`);
  const cookie = (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get("set-cookie") || ""]).map((c) => c.split(";")[0]).filter(Boolean).join("; ");
  const norm = (x) => String(x || "").replace(/\s+/g, "").toLowerCase();
  // only the account's own articles: what others wrote about it is not theirs, so it is never kept
  const all = parseSogou(html), own = all.filter((x) => norm(x.source) === norm(name));
  if (!own.length) return skipped("unreadable", `搜狗微信搜索里没找到「${name}」这个公众号自己发的文章，可以直接发几篇公众号文章的链接`, `Sogou's WeChat search found no articles posted by the account "${name}"; send links to a few of its articles instead`);
  // their own articles of the last 60 days are read in full at the mp.weixin address (Sogou's own links expire)
  const fresh = (x) => { const t = workDate(x.at); return t && Date.now() - t <= FULL_MS; };
  for (const x of own.filter(fresh).slice(0, 3)) {
    try {
      const link = new URL(x.link, search);
      if (link.origin !== new URL(search).origin) continue;
      const { response: l } = await fetchPublic(link, { env, headers: { "user-agent": BROWSER_UA, referer: search, ...cookie ? { cookie } : {} } });
      const target = sogouTarget(await l.text());
      if (!target) continue;
      const { response } = await fetchPublic(target, { env, headers: { "user-agent": BROWSER_UA } });
      const a = await response.text();
      const body = plain((a.match(/<div[^>]+id="js_content"[^>]*>([\s\S]*?)<\/div>\s*<script/) || [])[1] || "");
      x.url = target;
      if (body.length > 200) x.body = body;
    } catch (e) { /* the title and summary stay */ }
    await sleep(800);
  }
  const line = (x) => `- ${x.title}${x.at ? `（${x.at}）` : ""}${x.source ? ` · ${x.source}` : ""}${x.summary ? `\n  ${cut(x.summary, 160)}` : ""}`;
  const text = [
    `公众号「${name}」，搜狗微信搜索的结果。`,
    `\n${weixinSection(own).text || `## 这个公众号自己的文章\n${own.map(line).join("\n")}`}`
  ].join("\n");
  return { text, title: `公众号 · ${name}` };
}

export async function readSource(u, helpers) {
  const host = u.hostname.toLowerCase();
  const { env } = helpers;
  if (/(^|\.)youtube\.com$|^youtu\.be$/.test(host)) return readYouTube(u, env);
  if (/(^|\.)spotify\.com$/.test(host)) return readSpotify(u, env);
  if (/(^|\.)xiaoyuzhoufm\.com$/.test(host)) return readXiaoyuzhou(u, env);
  if (/(^|\.)okjike\.com$/.test(host)) return readJike(u, env);
  if (/(^|\.)bonjour\.bio$/.test(host)) return readBonjour(u, helpers.convert, env);
  if (host === "weixin.sogou.com" && u.pathname === "/weixin") return readWeixinName(u, env).catch((e) => { const why = String(e && e.message || e).slice(0, 80); return skipped("unreadable", `搜狗微信搜索没读成（${why}），可以直接发几篇公众号文章的链接`, `Sogou's WeChat search did not work (${why}); send links to a few of the account's articles instead`); });
  return null;
}

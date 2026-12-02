// The sites the logged-in reader handles (10-28): which address is a person's own profile, the cookie domain, how a
// login wall or verification looks, and what is read on the page. Shared by worker.js (queueing), reader-cf.js
// (the Cloudflare browser) and reader-local/reader.mjs (Tabbit). Only a person's own profile address is queued, never
// "any page that refused a plain fetch"; a verification page is never worked around.
//
// LinkedIn, Instagram, X and Xiaohongshu keep their own readers in reader-cf.js; the Chinese sites below use one
// generic reader with a few selectors per site, falling back to the page title, meta description and main text.

const num = (s, min = 3, max = 20) => new RegExp(`^\\d{${min},${max}}$`).test(s || "");
const word = (s, max = 40) => new RegExp(`^[\\w.-]{2,${max}}$`).test(s || "");

// how often the logged-in browser opens pages (11-01): one site at most once every 20 seconds; one page twice at most,
// then it comes back as not read, with why
export const SITE_GAP_MS = 20000, READ_TRIES = 2;
// how many pages a site's logged-in account opens in one hour and in one day (11-02, for the event's first hour: 500
// people in about an hour). LinkedIn about one every 20 seconds (the user, after the load test: at one a minute the
// first hour's LinkedIn pages took 2-3 hours after it, at 20 seconds about one), with a random 0-10 seconds more so
// the pace is not a clock, at most 180 an hour and 1000 a day. What automation vendors publish is far lower (30 to
// about 100 profile views a day for one account), so it is read with a reader account, never someone's own, and the
// first check pauses it (PAUSE_MS); past these numbers a LinkedIn page waits (and one not read goes into the misses
// log). The others are bounded by the 20 seconds.
// LinkedIn (11-04, the user, after line b's account was paused after 5 reads): one page every 75-90 seconds, 30 an hour,
// 150 a day, per line (each line is its own account)
// "x-api" (11-30): X through the official API (x-api.js) is billed per read, not tied to an account's browser: one
// person a second, 600 an hour and 2,000 a day by default, each READER_PACE-adjustable like the sites
// "linkedin-apify" (11-30): LinkedIn through Apify (linkedin-apify.js), a batch started at most every minute and 3,000
// people a UTC day (about $12 at the Starter price), READER_PACE-adjustable
// github, bluesky, huggingface (12-01, Qi: "github 按照顶格 5,000 来做"): public APIs read by the crawl, bounded by
// the APIs' own limits (GitHub's 5,000 calls an hour for the token, about 15 a person) rather than 20 s a person
export const SITE_GAP = { linkedin: 75000, "x-api": 1000, "linkedin-apify": 60000, github: 1000, bluesky: 2000, huggingface: 2000 }, SITE_JITTER = { linkedin: 15000 };
export const SITE_HOURLY = { linkedin: 30, "x-api": 600, github: 2000, bluesky: 1000, huggingface: 1000 }, HOURLY_DEFAULT = 120;
export const SITE_DAILY = { linkedin: 150, "x-api": 2000, "linkedin-apify": 3000 };
// LinkedIn (11-04, the user): a profile (/in/) is read; a post or article only when the person wrote it; a company page
// never. liVerdict: "read" (theirs by its address: a post under their vanity or name, an article whose slug ends with
// it, as LinkedIn appends the author), "check" (a feed update, or a post under a vanity that matches nothing of theirs:
// read once, then kept only when the page's author is them), "company", "notTheirs"; null for a profile or a page not
// on LinkedIn
const liPlain = (s) => String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
const liParts = (s) => liPlain(s).split(/[^a-z]+/).filter(Boolean);
export function liWho(links = [], names = []) {
  const vanity = [];
  for (const u of links) {
    try { const x = new URL(String(u)), seg = x.pathname.split("/").filter(Boolean); if (/(^|\.)linkedin\.com$/i.test(x.hostname) && seg[0] === "in" && seg[1]) vanity.push(decodeURIComponent(seg[1]).toLowerCase()); } catch { /* not a link */ }
  }
  return { vanity, names: names.map(liParts).filter((p) => p.join("").length >= 4) };
}
export function liVerdict(raw, who = {}) {
  let x;
  try { x = new URL(/^https?:\/\//i.test(String(raw)) ? String(raw) : "https://" + raw); } catch { return null; }
  if (!/(^|\.)linkedin\.com$/i.test(x.hostname)) return null;
  const seg = x.pathname.split("/").filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  if (seg[0] === "in") return null;
  const vanity = who.vanity || [], names = who.names || [];
  if (seg[0] === "posts" && seg[1]) {
    const v = seg[1].split("_")[0].toLowerCase(), flat = v.replace(/[^a-z]/g, "");
    // a vanity that matches nothing they gave (a name only in Chinese, no /in/ link; a company's post) is read once and
    // kept only when the page's author is them (liByThem), as a feed update is
    return vanity.includes(v) || names.some((p) => flat.startsWith(p.join("")) || flat.startsWith([...p].reverse().join(""))) ? "read" : "check";
  }
  if (seg[0] === "pulse" && seg[1]) {
    const slug = seg[1].toLowerCase(), forms = [...vanity, ...names.flatMap((p) => [p.join("-"), [...p].reverse().join("-")])].map((f) => f.replace(/[^a-z0-9-]/g, "")).filter(Boolean);
    return forms.some((f) => slug === f || slug.endsWith("-" + f) || new RegExp(`-${f}-[a-z0-9]{1,12}$`).test(slug)) ? "read" : "notTheirs";
  }
  if (seg[0] === "feed" && seg[1] === "update" && /^urn:li:(activity|share|ugcPost):\d+$/.test(seg[2] || "")) return "check";
  return seg[0] === "company" || seg[0] === "showcase" || seg[0] === "school" ? "company" : "notTheirs";
}
export const LI_NOT_READ = "公司页不读 / company pages are not read", LI_NOT_THEIRS = "不是本人写的 / not written by them";
export const liSkip = (v) => v === "company" ? LI_NOT_READ : v === "notTheirs" ? LI_NOT_THEIRS : "";
// a post's author as LinkedIn's page title (and og:title) gives it, as they wrote their name: "<name> on LinkedIn: …",
// "<name>的动态 | 领英", "<name> 在领英上发布…"; "" when the title is not of that form
export function liAuthor(title) {
  const t = String(title || "").trim();
  const m = t.match(/^(.{1,80}?)\s+on LinkedIn\s*[:：]/i) || t.match(/^(.{1,80}?)\s*(?:的动态|在领英|在 LinkedIn)/);
  return m ? m[1].trim() : "";
}
// a post or feed update read in the browser is theirs when its author (the title, else the page's first line) is one of
// their names: a Chinese name as it is written, a Latin one by all its words
export function liByThem(title, text, names = []) {
  const author = liAuthor(title) || liAuthor(String(text || "").split("\n").find((l) => l.trim()) || "");
  if (!author) return false;
  const flat = author.replace(/\s+/g, ""), words = new Set(liParts(author));
  return names.map((n) => String(n || "").trim()).filter(Boolean).some((n) => /[㐀-鿿]/.test(n) ? flat.includes(n.replace(/\s+/g, "")) : liParts(n).length > 0 && liParts(n).every((t) => words.has(t)));
}
// the author's own profile, from a post's address: the part before "_" is always their public /in/ identifier
export function liPostVanity(raw) {
  try { const seg = new URL(String(raw)).pathname.split("/").filter(Boolean); return seg[0] === "posts" && seg[1] ? decodeURIComponent(seg[1]).split("_")[0].toLowerCase() : ""; } catch { return ""; }
}
export const gapOf = (site) => SITE_GAP[site] ?? SITE_GAP_MS;
// one deployment's own pace (11-02, the load test tries LinkedIn every 20 seconds in the test environment):
// READER_PACE = '{"linkedin":{"gap":20000,"jitter":10000,"hourly":180,"daily":1000}}', any part left out keeps the above
export function paceOf(env, site) {
  let o = {}; try { o = (JSON.parse((env && env.READER_PACE) || "{}") || {})[site] || {}; } catch (e) { o = {}; }
  return { gap: o.gap ?? gapOf(site), jitter: o.jitter ?? (SITE_JITTER[site] || 0), hourly: o.hourly ?? (SITE_HOURLY[site] ?? HOURLY_DEFAULT), daily: o.daily ?? SITE_DAILY[site], crawlDaily: o.crawlDaily };
}

export const SITES = {
  linkedin: { name: "LinkedIn", hosts: ["linkedin.com"], domain: ".linkedin.com", wall: /^\/(authwall|checkpoint|login|uas\/login|signup)/,
    profile: (u, seg) => (seg[0] === "in" && seg[1] ? `https://www.linkedin.com/in/${seg[1]}/` : null) },
  instagram: { name: "Instagram", hosts: ["instagram.com"], domain: ".instagram.com", wall: /^\/(accounts\/login|challenge)/,
    profile: (u, seg) => (seg.length === 1 && /^[\w.]{1,30}$/.test(seg[0]) ? `https://www.instagram.com/${seg[0]}/` : null) },
  x: { name: "X", hosts: ["x.com", "twitter.com"], domain: ".x.com", wall: /^\/(i\/flow\/login|login|account\/access)/,
    profile: (u, seg) => (seg.length === 1 && /^\w{1,30}$/.test(seg[0]) ? `https://x.com/${seg[0]}` : null) },
  xiaohongshu: { name: "小红书", hosts: ["xiaohongshu.com", "rednote.com"], domain: ".xiaohongshu.com", wall: /^\/(login|website-login|web-login)/,
    profile: (u, seg) => {
      if (!(seg[0] === "user" && seg[1] === "profile" && /^\w{8,40}$/.test(seg[2] || ""))) return null;
      // a shared profile link carries a token the site may ask for when the page is opened: keep only that
      const t = u.searchParams.get("xsec_token");
      return `https://www.xiaohongshu.com/user/profile/${seg[2]}` + (t && /^[\w=+/-]{8,200}$/.test(t) ? `?xsec_token=${encodeURIComponent(t)}&xsec_source=${encodeURIComponent(u.searchParams.get("xsec_source") || "pc_share")}` : "");
    } },

  // a public Feishu / Lark doc (10-28): read by the cloud browser with no login, from what a visitor sees on the page;
  // the docs in the same wiki space (its sidebar tree) are read too. A doc that is not public is a miss, never a pause.
  // 小宇宙 (10-28): public pages, but a plain fetch from Cloudflare is refused; the cloud browser opens them as a visitor
  xiaoyuzhou: { name: "小宇宙", hosts: ["xiaoyuzhoufm.com"], domain: ".xiaoyuzhoufm.com", nologin: true, multi: true, wall: /^\/login/,
    profile: (u, seg) => (/^(podcast|episode|user)$/.test(seg[0] || "") && /^[a-f0-9]{24}$/.test(seg[1] || "") ? `https://www.xiaoyuzhoufm.com/${seg[0]}/${seg[1]}` : null) },
  feishu: { name: "飞书文档", hosts: ["feishu.cn", "larksuite.com", "feishu.net"], domain: "", nologin: true, multi: true,
    wall: /^\/(accounts|login|suite\/passport)/, wallHosts: /^(accounts|passport|login)\./,
    profile: (u, seg) => (["wiki", "docx", "docs"].includes(seg[0]) && /^[A-Za-z0-9]{10,40}$/.test(seg[1] || "") ? `https://${u.hostname.toLowerCase()}/${seg[0]}/${seg[1]}` : null) },

  // Chinese sites, read by the generic reader; login is optional (READER_COOKIES.<site> when the operator fills it)
  weibo: { name: "微博", hosts: ["weibo.com", "weibo.cn", "m.weibo.cn"], domain: ".weibo.com", generic: true,
    wall: /^\/(login|signup|sso|visitor)/, wallHosts: /(^|\.)passport\.weibo\.(com|cn)$|^visitor\./, wallText: "请登录|登录微博|安全验证|验证码",
    pick: { name: '[class*="ProfileHeader_name"], .username', bio: '[class*="ProfileHeader_desc"], .pf_intro', posts: '[class*="detail_wbtext"], .WB_text' },
    profile: (u, seg) => {
      if ((seg[0] === "u" || seg[0] === "profile") && num(seg[1], 5, 12)) return `https://weibo.com/u/${seg[1]}`;
      if (seg.length === 1 && num(seg[0], 5, 12)) return `https://weibo.com/u/${seg[0]}`;
      if (seg.length === 1 && word(seg[0], 30) && !/^(login|signup|hot|p|ajax|n|search|home|set|message|newlogin)$/i.test(seg[0])) return `https://weibo.com/${seg[0]}`;
      return null;
    } },
  zhihu: { name: "知乎", hosts: ["zhihu.com"], domain: ".zhihu.com", generic: true,
    wall: /^\/(signin|signup|account\/unhuman)/, wallText: "安全验证|网络环境存在异常|登录后查看",
    pick: { name: ".ProfileHeader-name", bio: ".ProfileHeader-headline, .ProfileHeader-detail", posts: ".ContentItem-title, .ContentItem h2" },
    profile: (u, seg) => (seg[0] === "people" && word(seg[1]) ? `https://www.zhihu.com/people/${seg[1]}` : null) },
  douban: { name: "豆瓣", hosts: ["douban.com"], domain: ".douban.com", generic: true,
    wall: /^\/(login|passport|misc\/sorry)/, wallHosts: /^(sec|accounts)\.douban\.com$/, wallText: "登录跳转|异常请求|验证码",
    pick: { name: "#db-usr-profile h1, .user-info .pl", bio: "#intro_display, .user-intro", posts: ".status-item .text, .note-container h3, .item .title" },
    profile: (u, seg) => (seg[0] === "people" && word(seg[1]) ? `https://www.douban.com/people/${seg[1]}/` : null) },
  bilibili: { name: "B站", hosts: ["space.bilibili.com"], domain: ".bilibili.com", generic: true,
    wall: /^\/(login)/, wallHosts: /^passport\.bilibili\.com$/, wallText: "请先登录|验证码|风控校验",
    pick: { name: ".nickname, #h-name, .upinfo-detail .name", bio: ".pure-text, #h-sign, .upinfo-detail .sign", posts: ".bili-video-card__title, .small-item .title, .video-card .title" },
    profile: (u, seg) => (num(seg[0], 1, 16) ? `https://space.bilibili.com/${seg[0]}` : null) },
  douyin: { name: "抖音", hosts: ["douyin.com"], domain: ".douyin.com", generic: true,
    wall: /^\/(login|passport)/, wallText: "请完成下列验证|验证码|安全验证|登录后", wallSel: "#captcha_container, .captcha_verify_container, .captcha-verify-container",
    pick: { name: "h1", bio: '[data-e2e="user-info-desc"], [data-e2e="user-info"] p', posts: '[data-e2e="user-post-list"] li p, [data-e2e="user-post-list"] li img[alt]' },
    profile: (u, seg) => (seg[0] === "user" && /^[\w-]{6,90}$/.test(seg[1] || "") ? `https://www.douyin.com/user/${seg[1]}` : null) },
  tiktok: { name: "TikTok", hosts: ["tiktok.com"], domain: ".tiktok.com", generic: true,
    wall: /^\/(login|signup)/, wallText: "Verify to continue|Drag the slider|Log in to TikTok|验证", wallSel: "#captcha-verify-container, .captcha_verify_container, [class*='captcha-verify']",
    pick: { name: '[data-e2e="user-subtitle"], [data-e2e="user-title"], h1', bio: '[data-e2e="user-bio"]', posts: '[data-e2e="user-post-item-desc"], [data-e2e="user-post-item"] img[alt]' },
    profile: (u, seg) => (/^@[\w.]{2,30}$/.test(seg[0] || "") ? `https://www.tiktok.com/${seg[0]}` : null) },
  jike: { name: "即刻", hosts: ["okjike.com", "web.okjike.com", "m.okjike.com"], domain: ".okjike.com", generic: true,
    wall: /^\/(login)/, wallText: "扫码登录|登录即刻",
    pick: { name: "[class*='Username'], [class*='screenName'], h1", bio: "[class*='Bio'], [class*='brief']", posts: "[class*='PostContent'], [class*='content'] p" },
    profile: (u, seg) => ((seg[0] === "u" || seg[0] === "users") && /^[\w-]{4,60}$/.test(seg[1] || "") ? `https://web.okjike.com/u/${seg[1]}` : null) },
  juejin: { name: "掘金", hosts: ["juejin.cn"], domain: ".juejin.cn", generic: true,
    wall: /^\/(login)/, wallText: "安全验证|验证码",
    pick: { name: ".user-name, h1.username", bio: ".user-info-block .position, .user-info-block .intro, .intro", posts: ".entry .title, .entry-list a.title" },
    profile: (u, seg) => (seg[0] === "user" && num(seg[1], 3, 20) ? `https://juejin.cn/user/${seg[1]}` : null) },
  sspai: { name: "少数派", hosts: ["sspai.com"], domain: ".sspai.com", generic: true,
    wall: /^\/(login)/, wallText: "安全验证|验证码",
    pick: { name: ".user-name, .nickname, .user__name", bio: ".user-bio, .user__bio, .bio", posts: ".article-card .title, .articleCard .title, a.title" },
    profile: (u, seg) => (seg[0] === "u" && word(seg[1]) ? `https://sspai.com/u/${seg[1]}/updates` : null) },
  // Google Scholar (11-01): a plain fetch is refused; the browser reads the profile (name, affiliation, interests, papers)
  scholar: { name: "Google Scholar", hosts: ["scholar.google.com", "scholar.google.com.hk", "scholar.google.cn", "scholar.google.co.uk", "scholar.google.de", "scholar.google.co.jp"], domain: ".google.com", generic: true,
    wall: /^\/(sorry|accounts)/, wallHosts: /^(accounts|ipv4|ipv6)\.google\./, wallText: "unusual traffic|automated queries|We're sorry|异常流量|不是自动程序|not a robot", wallSel: "#gs_captcha_f, #captcha-form, form[action*='sorry']",
    pick: { name: "#gsc_prf_in", bio: "#gsc_prf_i .gsc_prf_il, #gsc_prf_int", posts: ".gsc_a_tr .gsc_a_at" },
    profile: (u, seg) => (seg[0] === "citations" && /^[\w-]{12}$/.test(u.searchParams.get("user") || "") ? `https://scholar.google.com/citations?user=${u.searchParams.get("user")}&hl=en&pagesize=100` : null) },
  xueqiu: { name: "雪球", hosts: ["xueqiu.com"], domain: ".xueqiu.com", generic: true,
    wall: /^\/(login|account)/, wallText: "请登录|验证码|安全验证",
    pick: { name: ".profiles__hd__name, .user-name", bio: ".profiles__bd__description, .profiles__bd", posts: ".timeline__item__content, .timeline__item__bd" },
    profile: (u, seg) => (seg[0] === "u" && num(seg[1], 3, 20) ? `https://xueqiu.com/u/${seg[1]}` : null) }
};

// a profile address on a listed site -> {site, url} (the canonical address that is opened), else null
export function profileOf(raw) {
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw), host = u.hostname.replace(/^(www|m|mobile)\./, "").toLowerCase();
    const seg = u.pathname.split("/").filter(Boolean);
    for (const [site, s] of Object.entries(SITES)) {
      if (!s.hosts.some((h) => host === h || host.endsWith("." + h) || u.hostname.toLowerCase() === h)) continue;
      const url = s.profile(u, seg);
      return url ? { site, url } : null;
    }
  } catch (e) { /* not a link */ }
  return null;
}
// pages that are no one's profile but that the logged-in reader opens when the organizers prepared them (11-04, the
// user: a speaker's company page on LinkedIn, an article on Zhihu, never opened before): a LinkedIn company page, post
// or article, a Zhihu column article or answer; read as a plain page by the same account, at the same pace, stopping at
// a login wall or a verification page as for any other
export function preparedPage(raw, who = {}) {
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw), host = u.hostname.replace(/^(www|m)\./, "").toLowerCase(), seg = u.pathname.split("/").filter(Boolean);
    const part = (x) => /^[\w%.~-]{1,200}$/.test(x || "");
    if (host === "linkedin.com") {
      const v = liVerdict(u.href, who);
      if (v !== "read" && v !== "check") return null;
      return { site: "linkedin", url: `https://www.linkedin.com/${seg.slice(0, seg[0] === "feed" ? 3 : 2).join("/")}/`, page: true, li: v };
    }
    if (host === "zhuanlan.zhihu.com" && seg[0] === "p" && /^\d{3,20}$/.test(seg[1] || "")) return { site: "zhihu", url: `https://zhuanlan.zhihu.com/p/${seg[1]}`, page: true };
    if (host === "zhihu.com" && seg[0] === "question" && /^\d{3,20}$/.test(seg[1] || "") && seg[2] === "answer" && /^\d{3,20}$/.test(seg[3] || "")) return { site: "zhihu", url: `https://www.zhihu.com/question/${seg[1]}/answer/${seg[3]}`, page: true };
  } catch (e) { /* not a link */ }
  return null;
}
// which listed site a host belongs to (for the "not your profile" hints)
export function siteOfHost(host) {
  host = String(host || "").replace(/^(www|m|mobile)\./, "").toLowerCase();
  return Object.keys(SITES).find((k) => SITES[k].hosts.some((h) => host === h || host.endsWith("." + h))) || null;
}
// short links that are followed with a plain fetch to see where they land
// the token of a Feishu doc address (wiki node or docx)
export const feishuToken = (href) => (String(href || "").match(/\/(?:wiki|docx|docs)\/([A-Za-z0-9]{10,40})/) || [])[1] || "";
export const FEISHU_HINT = "这篇飞书文档不是公开的，没读到。可以在文档右上角「分享」里设成「互联网上获得链接的人可阅读」再发一次，或者导出成 PDF 发过来。";
export const FEISHU_HINT_EN = "This Feishu doc is not public, so it was not read. Under Share at the top right of the doc, let anyone on the internet with the link read it and send it again, or export it as a PDF and send that.";
// a site's name in an English note (note-lang.js); the sites named in English already keep their name
const SITE_EN = { xiaohongshu: "Xiaohongshu", xiaoyuzhou: "Xiaoyuzhou", feishu: "Feishu Docs", weibo: "Weibo", zhihu: "Zhihu", douban: "Douban", bilibili: "Bilibili", douyin: "Douyin", jike: "Jike", juejin: "Juejin", sspai: "SSPAI", xueqiu: "Xueqiu" };
export const siteNameEn = (site) => SITE_EN[site] || (SITES[site] && SITES[site].name) || site || "";

// a Feishu doc page, inside the page: scroll the virtualised body to the end, keeping each leaf block's text the first
// time it appears (by data-block-id), and the links of the sidebar tree (same wiki space) and of the body
export const FEISHU_READ = async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const box = document.querySelector(".bear-web-x-container") || document.scrollingElement || document.body;
  const seen = new Map(), order = [], body = new Map(), tree = new Map();
  const real = (h) => { try { const u = new URL(h, location.href); const t = u.searchParams.get("target"); return /\/link\/safety/.test(u.pathname) && t ? decodeURIComponent(t) : u.href; } catch (e) { return ""; } };
  const grab = () => {
    document.querySelectorAll("[data-block-id]").forEach((el) => {
      // a block's own text, without the blocks nested in it (they are read on their own)
      let t;
      if (el.querySelector("[data-block-id]")) { const c = el.cloneNode(true); c.querySelectorAll("[data-block-id]").forEach((x) => x.remove()); t = (c.textContent || "").trim(); }
      else t = (el.innerText || "").trim();
      const id = el.getAttribute("data-block-id");
      if (!seen.has(id)) { seen.set(id, t); order.push(id); } else if (t.length > seen.get(id).length) seen.set(id, t);
    });
    document.querySelectorAll("a[href]").forEach((a) => {
      const h = real(a.getAttribute("href")); if (!/^https?:/.test(h)) return;
      const text = (a.innerText || a.getAttribute("title") || "").trim().slice(0, 120);
      if (box !== document.body && box.contains(a)) { if (!body.has(h)) body.set(h, text); }
      else if (/\/wiki\/[A-Za-z0-9]{10,40}/.test(h) && new URL(h).hostname === location.hostname) { if (!tree.has(h) || (!tree.get(h) && text)) tree.set(h, text); }
    });
    // the wiki sidebar: nodes are not links but carry wikiToken in data-node-uid
    document.querySelectorAll("[data-node-uid*='wikiToken=']").forEach((n) => {
      const m = (n.getAttribute("data-node-uid") || "").match(/wikiToken=([A-Za-z0-9]{10,40})/); if (!m) return;
      const h = location.origin + "/wiki/" + m[1], c = n.querySelector(".workspace-tree-view-node-content");
      const text = ((c && c.textContent) || "").trim().slice(0, 120);
      if (!tree.has(h) || (!tree.get(h) && text)) tree.set(h, text);
    });
  };
  let last = -1, still = 0;
  for (let i = 0; i < 250; i++) {
    grab();
    box.scrollTop = box.scrollTop + Math.max(500, Math.floor(box.clientHeight * 0.8));
    await wait(350);
    if (box.scrollTop === last) { if (++still >= 3) break; } else { still = 0; last = box.scrollTop; }
  }
  grab();
  const lines = []; for (const id of order) { const t = seen.get(id); if (t && t !== lines[lines.length - 1]) lines.push(t); }
  return { text: lines.join("\n"), title: document.title.replace(/\s*-\s*(飞书云文档|Feishu Docs|Lark Docs)\s*$/i, ""), blocks: order.length,
    tree: [...tree].map(([url, text]) => ({ url, text })), links: [...body].map(([url, text]) => ({ url, text })) };
};
// a doc that is not public: a login or "no permission" page, with no doc blocks on it
export const FEISHU_DENIED = () => !document.querySelector("[data-block-id]") &&
  /没有(访问)?权限|无权(限)?访问|申请(访问)?权限|暂无权限|文档不存在|已被删除|登录后(查看|访问)|请先登录|No access|Request access|You don't have permission/i.test((document.body && document.body.innerText || "").slice(0, 3000));

export const SHORT = /(^|\.)(xhslink\.com|v\.douyin\.com|vm\.tiktok\.com|vt\.tiktok\.com|t\.cn|b23\.tv|xyzfm\.link|spoti\.fi|spotify\.link)$/i;

// the generic reader, run inside the page (Cloudflare: page.evaluate(GENERIC, cfg); Tabbit: `(${GENERIC})(cfg)`)
export const GENERIC = async (cfg) => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(1500);
  for (let i = 0; i < 3; i++) { window.scrollBy(0, 1200); await wait(900); }
  const one = (sel) => { if (!sel) return ""; const e = document.querySelector(sel); return e ? e.innerText.trim() : ""; };
  const many = (sel) => { const out = []; if (!sel) return out; document.querySelectorAll(sel).forEach((e) => { const t = (e.innerText || e.getAttribute("alt") || "").trim().replace(/\s+/g, " "); if (t && t.length > 3 && !out.includes(t)) out.push(t.slice(0, 200)); }); return out; };
  const meta = (n) => { const e = document.querySelector(`meta[name="${n}"], meta[property="${n}"]`); return e ? (e.getAttribute("content") || "").trim() : ""; };
  const name = one(cfg.name), bio = one(cfg.bio), posts = many(cfg.posts).slice(0, 40);
  const head = [name && "名字：" + name, bio && "简介：" + bio, !bio && meta("description") && "简介：" + meta("description")].filter(Boolean);
  let text = [...head, "", posts.length ? "## 最近的内容（标题或开头）" : "", ...posts.map((t) => "- " + t)].join("\n").trim();
  // nothing the selectors know: the visible main text, trimmed
  if (text.length < 120) {
    const main = document.querySelector("main, [role=main], #app, body");
    text = [document.title, meta("description"), (main && main.innerText || "").replace(/\n{3,}/g, "\n\n").slice(0, 8000)].filter(Boolean).join("\n\n");
  }
  return { text, title: document.title };
};
// is this page a login wall or a verification page? (run inside the page, cfg = {sel, text})
export const WALLED = (cfg) => {
  if (cfg.sel && document.querySelector(cfg.sel)) return true;
  if (document.querySelector('input[type="password"]') && (document.body.innerText || "").length < 3000) return true;
  return cfg.text ? new RegExp(cfg.text).test((document.body && document.body.innerText || "").slice(0, 3000)) : false;
};
export const wallCfg = (site) => ({ sel: SITES[site].wallSel || "", text: SITES[site].wallText || "" });
export const pickCfg = (site) => SITES[site].pick || {};
// a wall by address alone: the login path, or a host the site sends visitors to for login / checks
export function wallByUrl(site, href) {
  try { const u = new URL(href), s = SITES[site]; return s.wall.test(u.pathname) || (!!s.wallHosts && s.wallHosts.test(u.hostname)); } catch (e) { return true; }
}

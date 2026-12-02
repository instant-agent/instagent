// One page read the way the logged-in reader reads it (11-01): go to the address, look for a verification wall, run the
// site's extractor (extract.js) and add the works list the page itself asked for. Shared by the headless reader on
// Cloudflare (reader-cf.js, Browser Rendering) and the cloud desktop (desk/server.mjs, a headed Chromium in a Container),
// so both read a page with the same code. Only puppeteer's Page API is used, so either puppeteer works.
import { avatarHow, base64, imageInfo, pickPictures, qrPicture } from "./social-pictures.js";
import { browserResponseReason, downloadPicture } from "./social-http.js";
import { parseXiaoyuzhou } from "./sources.js";
import { SITES, GENERIC, WALLED, wallCfg, pickCfg, wallByUrl } from "./sites.js";
import { EXTRACT, WORKS } from "./extract.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Xiaohongshu puts its login and slider checks in an overlay on the same address, so the page itself is looked at too
const XHS_WALL = () => !!document.querySelector('.login-container, .login-modal, #red-captcha, .red-captcha-container, [class*="captcha"]') || /请完成(安全)?验证|滑动.{0,6}验证|扫码登录|安全限制|访问频繁/.test((document.body && document.body.innerText || "").slice(0, 4000));

export async function walled(page, site) {
  if (wallByUrl(site, page.url())) return true;
  if (site === "xiaohongshu") return page.evaluate(XHS_WALL).catch(() => false);
  if (SITES[site].generic) return page.evaluate(WALLED, wallCfg(site)).catch(() => false);
  return page.evaluate(() => !!document.querySelector('input[name="session_key"], [data-testid="loginButton"], form[action*="/login"], input[name="username"][aria-label]')).catch(() => false);
}

// the works lists the page itself asks for (11-01): the 抖音 and TikTok grids often fail to draw ("服务异常") or never
// render in this browser, but their own JSON answers carry each work's id, caption and post time
export const WORK_FEEDS = {
  douyin: [/\/aweme\/v1\/web\/aweme\/post\//, (j) => (j.aweme_list || []).map((a) => ({ url: `https://www.douyin.com/${a.aweme_type === 68 ? "note" : "video"}/${a.aweme_id}`, date: a.create_time || "", text: a.desc || "", pinned: !!a.is_top, author: a.author && a.author.sec_uid }))],
  tiktok: [/\/api\/post\/item_list\//, (j) => (j.itemList || []).map((a) => ({ url: `https://www.tiktok.com/@${a.author && a.author.uniqueId}/video/${a.id}`, date: a.createTime || "", text: a.desc || "", pinned: !!a.isPinnedItem, author: a.author && a.author.secUid }))],
};
export function catchWorks(page, site) {
  const feed = WORK_FEEDS[site], got = [];
  if (feed) page.on("response", async (res) => { if (!feed[0].test(res.url())) return; try { got.push(...feed[1](await res.json())); } catch (e) { /* not JSON */ } });
  return got;
}
// the feed's works first (real dates), the page's own after them; only this person's (the address names them)
export function mergeWorks(site, url, fromFeed, fromPage) {
  let me = "";
  try { const p = new URL(url).pathname.split("/").filter(Boolean); me = site === "douyin" ? decodeURIComponent(p[1] || "") : ""; } catch (e) { me = ""; }
  const out = [], seen = new Set(), id = (u) => (String(u).match(/(\d{8,25})(?:\D*$)/) || [])[1] || u;
  for (const w of [...(fromFeed || []).filter((w) => !me || !w.author || w.author === me), ...(fromPage || [])]) {
    const k = id(w.url); if (seen.has(k)) continue; seen.add(k);
    const { author, ...rest } = w; out.push(rest);
  }
  return out;
}

// The pictures on the page (11-03, the user: "只要它上面是图片的就都可以，包括它个人的主页"; "至少放个头像。否则你叫人的
// 时候，这些人连个图都没有"): every picture big enough to be one, as an element screenshot (a signed CDN address expires,
// a screenshot does not), with its alt text, and the profile photo marked. What each one is and whether it is theirs is
// the figure library's to sort (the relay's FIG_SYS keeps their own, drops other people's posts).
export const PIC_MAX = 8;
const AVATAR_SEL = {
  // 11-03 LinkedIn's classes are hashed now; the top card's photo is the first figure of the first section
  linkedin: "main section:first-of-type figure img, img.pv-top-card-profile-picture__image--show, img.pv-top-card-profile-picture__image, .pv-top-card__photo img, img.profile-photo-edit__preview",
  x: 'a[href$="/photo"] img', instagram: "header img", xiaohongshu: ".user-info .avatar img, .avatar-wrapper img, img.user-image",
  weibo: '[class*="ProfileHeader_avatar"] img, .pf_photo img', zhihu: ".ProfileHeader-avatar, img.Avatar", douban: "#db-usr-profile img, .basic-info img",
  bilibili: ".h-avatar img, .avatar img, .bili-avatar img", douyin: '[data-e2e="user-avatar"] img, [data-e2e="live-avatar"] img', tiktok: '[data-e2e="user-avatar"] img',
  jike: "[class*='Avatar'] img, img[class*='avatar']", juejin: ".avatar img, img.avatar", sspai: ".avatar img, img.avatar", xueqiu: ".profiles__hd__avatar img, img.avatar",
  scholar: "#gsc_prf_pup-img",
};
// a picture made to fit, in a page (11-05, the user: "好多人的介绍画面其实都没有头像"): drawn on a canvas no longer than
// `side` and saved as a JPEG of at most `bytes`, a little smaller each try; null when the page will not draw it (a
// site's rules can refuse a data: picture; the build then makes it fit, reader-cf.js shrinkPics). Shared with shrinkPics.
export const FIT_JPEG = async ({ b64, mime, side, bytes, explainFailure }) => {
  const img = new Image();
  const loaded = await new Promise((ok) => { img.onload = () => ok(true); img.onerror = () => ok(false); img.src = `data:${mime || "image/jpeg"};base64,${b64}`; });
  const w = img.naturalWidth, h = img.naturalHeight;
  if (!loaded || !w || !h) return explainFailure ? { error: "invalid_image" } : null;
  let s = Math.min(1, side / Math.max(w, h));
  for (const q of [0.86, 0.8, 0.72, 0.64, 0.56, 0.5, 0.45]) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    const x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const d = c.toDataURL("image/jpeg", q).split(",")[1] || "";
    if (d.length * 0.75 <= bytes) return { jpg: d, w: c.width, h: c.height };
    s *= 0.85;
  }
  return explainFailure ? { error: "image_does_not_fit" } : null;
};
// the profile photo at most 400 px and 190 KB, so the relay takes it as the avatar as it is; any other picture under
// about 1.8 MB (pics.js FIT)
const SHOT_FIT = { avatar: { side: 400, bytes: 1.9e5 }, other: { side: 2000, bytes: 1.8e6 } };
export async function pagePictures(page, site, max = PIC_MAX, options = {}) {
  if (page.setViewport) await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 2 }).catch(() => null);
  if (!options.avatarOnly) await page.evaluate(async () => { for (let i = 1; i <= 3; i++) { scrollTo(0, innerHeight * i); await new Promise((r) => setTimeout(r, 400)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 400)); }).catch(() => null);
  const candidates = await page.evaluate((selector) => {
    const picked = selector && document.querySelector(selector);
    document.querySelectorAll("[data-andbot-pic]").forEach((el) => el.removeAttribute("data-andbot-pic"));
    const out = [];
    const add = (el, data) => {
      const i = out.length, rect = el.getBoundingClientRect();
      if (!el.hasAttribute("data-andbot-pic")) el.setAttribute("data-andbot-pic", String(i));
      out.push({ i: Number(el.getAttribute("data-andbot-pic")), rw: rect.width, rh: rect.height, top: rect.top + scrollY, ...data });
    };
    for (const img of document.images) {
      const sources = Array.from(img.closest("picture")?.querySelectorAll("source") || []);
      add(img, { currentSrc: img.currentSrc, src: img.src, lazy: img.dataset.src, srcsets: [...sources.map((s) => s.srcset || s.dataset.srcset), img.srcset, img.dataset.srcset].filter(Boolean), selected: img === picked,
        alt: img.alt, label: img.className + " " + img.id, w: img.naturalWidth || Number(img.getAttribute("width")), h: img.naturalHeight || Number(img.getAttribute("height")) });
    }
    for (const el of document.querySelectorAll("body *")) {
      const bg = getComputedStyle(el).backgroundImage;
      if (!bg || bg === "none") continue;
      for (const m of bg.matchAll(/url\(["']?([^"')]+)["']?\)/g)) add(el, { src: m[1], selected: el === picked, alt: el.getAttribute("aria-label"), label: el.className + " " + el.id });
    }
    for (const meta of document.querySelectorAll('meta[property="og:image"],meta[name="og:image"]')) out.push({ src: meta.content, og: true });
    return out;
  }, AVATAR_SEL[site] || "").catch(() => []);
  // A screenshot can also be supplied by adapters that already select and mark their own elements.
  const eligible = options.avatarOnly ? (candidates || []).filter((candidate) => candidate.selected) : (candidates || []);
  const picked = pickPictures(eligible, { site, name: options.name, base: page.url?.(), max });
  if (picked.hasDefault) options.onDefault?.();
  const found = eligible.length && !eligible[0].src && "avatar" in eligible[0] ? eligible : picked.pictures;
  const pics = [], pageDeadline = AbortSignal.timeout(25000);
  for (const f of found) {
    if (f.og && pics.length) continue;
    const { alt, src, how = f.avatar ? "site_selector" : "top_square" } = f;
    if (qrPicture(src, alt)) continue;
    const avatar = !!f.avatar && avatarHow(how);
    let original;
    if (src && !pageDeadline.aborted) {
      const signal = AbortSignal.any([pageDeadline, AbortSignal.timeout(6000)]);
      try { original = await downloadPicture(src, site, undefined, signal); } catch (e) {
        if (options.original && (e.reason === "rate_limited" || (options.avatarOnly && e.reason === "login_required"))) throw e;
        if (e.reason === "rate_limited") break;
      }
      if (original?.default) { options.onDefault?.(); continue; }
      if (original) {
        if (site === "homepage" && Math.abs(original.w - original.h) / original.w >= 0.12) continue;
        if (options.original) { pics.push({ ...original, src, how, avatar, alt }); continue; }
        const data = base64(original.bytes), fit = SHOT_FIT[avatar ? "avatar" : "other"];
        if (/^image\/(png|jpeg)$/.test(original.mime) && original.bytes.length >= 2000 && original.bytes.length <= fit.bytes && Math.max(original.w, original.h) <= fit.side) {
          pics.push({ data, mime: original.mime, src, avatar, alt, how, w: original.w, h: original.h });
          continue;
        }
        const fitted = await page.evaluate(FIT_JPEG, { b64: data, mime: original.mime, ...fit }).catch(() => null);
        if (fitted?.jpg && fitted.jpg.length > 2700) { pics.push({ ...fitted, avatar, alt, src, how }); continue; }
      }
    }
    const el = f.i == null ? null : await page.$(`[data-andbot-pic="${f.i}"]`).catch(() => null);
    let jpg = el ? await el.screenshot({ type: "jpeg", quality: 80, encoding: "base64" }).catch(() => null) : null;
    if (options.original && jpg) {
      const bytes = Uint8Array.from(atob(jpg), (c) => c.charCodeAt(0)), info = imageInfo(bytes);
      if (info && (site !== "homepage" || Math.abs(info.w - info.h) / info.w < 0.12)) pics.push({ bytes, ...info, src, avatar, alt, how });
      continue;
    }
    const fit = SHOT_FIT[avatar ? "avatar" : "other"];
    if (jpg && jpg.length * 0.75 > fit.bytes) {
      const small = await page.evaluate(FIT_JPEG, { b64: jpg, mime: "image/jpeg", ...fit }).catch(() => null);
      if (small?.jpg) jpg = small.jpg;
    }
    if (jpg && jpg.length > 2700 && jpg.length < 5.2e6) pics.push({ jpg, avatar, alt, src, w: f.w, h: f.h, how });
  }
  return pics;
}

// a line's localStorage (11-04, 即刻 keeps its login there: READER_STORAGE_B): put in for its own origin only, before the
// page's scripts run, and only where the page has nothing under that key yet (a token the site renews during the read
// is not put back). Every read starts from a fresh profile, so nothing stays after it.
export async function primeStorage(page, list) {
  const entries = (Array.isArray(list) ? list : []).filter((e) => e && e.origin && e.items && Object.keys(e.items).length);
  if (!entries.length || !page.evaluateOnNewDocument) return 0;
  await page.evaluateOnNewDocument((all) => {
    for (const e of all) {
      if (e.origin !== location.origin) continue;
      for (const [k, v] of Object.entries(e.items)) { try { if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch (x) { /* storage refused */ } }
    }
  }, entries);
  return entries.length;
}

// {challenge: true} on a verification wall; for 小宇宙 the parsed episode list; otherwise what the extractor returned
// ({text, title, works}), with the works the page asked for merged in. The works are not yet folded into the text
// (quality.js withWorks does that, in reader-cf.js).
export async function readPage(page, job) {
  const fed = catchWorks(page, job.site);
  const response = await page.goto(job.url, { waitUntil: "networkidle2", timeout: 45000 }).catch(() => null);
  if (response && (job.site === "linkedin" || job.site === "x")) {
    const reason = browserResponseReason(response, job.site);
    if (reason === "rate_limited" || reason === "login_required") return { challenge: true };
  }
  await sleep(2500);
  if (await walled(page, job.site)) return { challenge: true };
  if (job.site === "xiaoyuzhou") return parseXiaoyuzhou(new URL(job.url), await page.content()) || { text: "" };
  // a page that is no one's profile (sites.js preparedPage): its title and main text, not the site's profile reader
  let first = job.page ? await page.evaluate(GENERIC, {}) : EXTRACT[job.site] ? await page.evaluate(EXTRACT[job.site]) : await page.evaluate(GENERIC, pickCfg(job.site));
  if (job.page) { const pics = await pagePictures(page, job.site).catch(() => []); return pics.length ? { ...first, pics } : first; }
  if (WORK_FEEDS[job.site] && fed.length) first = { ...first, works: mergeWorks(job.site, job.url, fed, first.works) };
  // the works of a site the generic reader handles (B站): links with dates; the generic title list then goes
  if (WORKS[job.site]) {
    const works = await page.evaluate(WORKS[job.site]).catch(() => []);
    if (works && works.length) first = { ...first, works, text: String(first.text || "").replace(/\n*## 最近的内容（标题或开头）[\s\S]*$/, "") };
  }
  // the page's pictures, its profile photo first (pagePictures); a read never fails for them
  const pics = await pagePictures(page, job.site).catch(() => []);
  return pics.length ? { ...first, pics } : first;
}

// Pictures on a page the owner submitted, and pictures made to fit what the relay accepts. Only puppeteer's Page API is
// used, so it runs on Cloudflare Browser Rendering and on a local Chromium alike.
import puppeteer from "@cloudflare/puppeteer";
import { createLogger } from "../relink-relay/live/observability.js";
import { avatarHow, base64, imageInfo, pickPictures, qrPicture } from "./social-pictures.js";
import { downloadPicture } from "./social-http.js";
import { within } from "./reader-timeout.js";

const projectLog = createLogger("andbot-join", "andbot-join/page-pictures.js");

// The pictures on the page, the profile photo at least: every picture big enough to be one, as an element screenshot
// (a signed CDN address expires, a screenshot does not), with its alt text, and the profile photo marked. What each
// one is and whether it is theirs is the figure library's to sort (the relay's FIG_SYS keeps their own, drops other
// people's posts).
export const PIC_MAX = 8;
const AVATAR_SEL = {
  // LinkedIn's classes are hashed; the top card's photo is the first figure of the first section
  linkedin: "main section:first-of-type figure img, img.pv-top-card-profile-picture__image--show, img.pv-top-card-profile-picture__image, .pv-top-card__photo img, img.profile-photo-edit__preview",
  x: 'a[href$="/photo"] img', instagram: "header img", xiaohongshu: ".user-info .avatar img, .avatar-wrapper img, img.user-image",
  weibo: '[class*="ProfileHeader_avatar"] img, .pf_photo img', zhihu: ".ProfileHeader-avatar, img.Avatar", douban: "#db-usr-profile img, .basic-info img",
  bilibili: ".h-avatar img, .avatar img, .bili-avatar img", douyin: '[data-e2e="user-avatar"] img, [data-e2e="live-avatar"] img', tiktok: '[data-e2e="user-avatar"] img',
  jike: "[class*='Avatar'] img, img[class*='avatar']", juejin: ".avatar img, img.avatar", sspai: ".avatar img, img.avatar", xueqiu: ".profiles__hd__avatar img, img.avatar",
  scholar: "#gsc_prf_pup-img",
};
// a picture made to fit, in a page: drawn on a canvas no longer than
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

const close = async (resource) => { try { await resource?.close(); } catch {} };
const launchBrowser = (env, protocolTimeout) => within(45000, puppeteer.launch(env.BROWSER, { protocolTimeout }), "launch", close);

// Pictures made to fit what the relay accepts, all in one browser, each drawn on a blank page's canvas (FIT_JPEG).
// jobs: [{b64, mime, side, bytes}] -> [{jpg, w, h} | null] in the same order; all null when there is no browser or it
// does not start, and the caller logs why.
export async function shrinkPics(env, jobs) {
  const out = (jobs || []).map(() => null);
  if (!jobs || !jobs.length || !env.BROWSER) return out;
  let b;
  try {
    b = await launchBrowser(env, 60000);
    const page = await b.newPage();
    await page.setContent("<!doctype html><html><body></body></html>").catch(() => null);
    for (const [i, j] of jobs.entries()) out[i] = await within(30000, page.evaluate(FIT_JPEG, j), "shrink").catch((e) => { projectLog.error("shrinkPics", 1, e); return null; });
  } catch (e) { projectLog.error("shrinkPics", 2, e); }
  finally { if (b) await b.close().catch(() => null); }
  return out;
}

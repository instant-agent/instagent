const PHOTO_WORD = /avatar|profile|headshot|portrait|头像/i;
const GRAPHIC = /logo|icon|banner|favicon|\.svg(?:$|[?#])/i;
const folded = (s) => String(s || "").normalize("NFKD").toLowerCase().replace(/\p{M}|[^\p{L}\p{N}]/gu, "");

export const avatarHow = (how) => ["name", "keyword", "site_selector", "api"].includes(how);
export const portraitKeyword = (value) => PHOTO_WORD.test(value);

export function qrPicture(src, alt) {
  let filename = "";
  try { filename = safeDecode(new URL(src).pathname.split("/").at(-1)); } catch { /* no URL filename */ }
  return /qr|wechat|\u4E8C\u7EF4\u7801/i.test(filename) || /qr|wechat|\u4E8C\u7EF4\u7801/i.test(alt || "");
}

export function defaultAvatar(site, src) {
  if (site === "bluesky" && !src) return true;
  try {
    const u = new URL(src);
    return (site === "x" && /\/default_profile_images\//i.test(u.pathname)) ||
      (site === "linkedin" && u.hostname === "static.licdn.com") ||
      (site === "github" && /\/identicons?\//i.test(u.pathname));
  } catch { return false; }
}

export function largerPicture(site, src) {
  const u = new URL(src);
  if (site === "x" && u.hostname === "pbs.twimg.com" && u.pathname.startsWith("/profile_images/")) {
    u.pathname = u.pathname.replace(/_(?:normal|bigger|mini|\d+x\d+)(?=\.|$)/, "_400x400");
  }
  if (site === "github" && /(^|\.)githubusercontent\.com$/.test(u.hostname)) u.searchParams.set("s", "460");
  if (site === "scholar" && /(^|\.)scholar\.google\./.test(u.hostname)) {
    if (u.searchParams.has("view_op") || u.pathname === "/citations") {
      u.searchParams.delete("sz");
      u.searchParams.set("view_op", "view_photo");
      u.searchParams.set("size", "400");
    }
  }
  if (site === "scholar" && /(^|\.)googleusercontent\.com$/.test(u.hostname)) u.pathname = u.pathname.replace(/=(?:s\d+|w\d+-h\d+)(?:-[a-z-]+)?$/i, "=s400");
  return u.href;
}

function pictureUrl(candidate, site, base) {
  const srcset = (candidate.srcsets || []).flatMap((set) => String(set).split(/\s*,\s*/)).map((entry) => {
    const [src, size = "1x"] = entry.trim().split(/\s+/);
    return { src, weight: (parseFloat(size) || 1) * (size.endsWith("x") ? candidate.w || 100 : 1) };
  }).sort((a, b) => b.weight - a.weight);
  for (const src of [...srcset.map((x) => x.src), candidate.currentSrc && candidate.currentSrc !== candidate.src ? candidate.currentSrc : null, candidate.lazy, candidate.currentSrc, candidate.src]) {
    if (!src) continue;
    try {
      const u = new URL(src, base);
      if (u.protocol !== "https:" && u.protocol !== "http:") continue;
      return largerPicture(site, u.href);
    } catch { /* try the next source */ }
  }
  return "";
}

export function pickPictures(candidates, { site, name, base, max = 8 } = {}) {
  const homepage = site === "homepage", person = folded(name);
  const seen = new Set();
  let hasDefault = false;
  const ranked = [];
  for (const candidate of candidates) {
    const src = pictureUrl(candidate, site, base);
    if (src && defaultAvatar(site, src)) { hasDefault = true; continue; }
    const local = candidate.currentSrc || candidate.src || "";
    if (qrPicture(src, candidate.alt)) continue;
    const screenshotOnly = candidate.i != null && /^(?:blob:|data:image\/(?!svg))/i.test(local);
    if (!src && !screenshotOnly) continue;
    const pathname = src ? safeDecode(new URL(src).pathname) : "";
    const { w, h, alt, label, selected, top = 0, rw = w } = candidate;
    const square = w && h && Math.abs(w - h) / w < 0.12;
    if (homepage && (GRAPHIC.test(pathname) || GRAPHIC.test(String(label || "")) || (w && h && !square))) continue;
    const named = homepage && person.length >= 2 && (folded(alt).includes(person) || folded(pathname).includes(person));
    const keyword = PHOTO_WORD.test(`${alt || ""} ${label || ""} ${homepage ? pathname : ""}`);
    const topSquare = square && w >= 120 && top < 900 && (homepage || (rw >= 64 && rw <= 480));
    const generic = homepage ? square : w >= 200 && rw >= 120 && (candidate.rh ?? h) >= 90;
    const rank = candidate.og ? 5 : selected ? 0 : named ? 1 : keyword ? 2 : topSquare ? 3 : 4;
    if (homepage ? !(named || keyword || square || candidate.og || !w || !h) : !(selected || keyword || topSquare || generic || candidate.og)) continue;
    if (!homepage && !candidate.og && w < 60) continue;
    const how = ["site_selector", "name", "keyword", "top_square", "top_square", "og_image"][rank];
    ranked.push({ ...candidate, src, how, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank || (a.rank === 2 ? (b.w || 0) - (a.w || 0) : 0));
  const pictures = [];
  for (const candidate of ranked) {
    if (pictures.length >= max) break;
    const key = candidate.src || candidate.i;
    if (seen.has(key)) continue;
    seen.add(key);
    const { rank, ...picture } = candidate;
    pictures.push({ ...picture, avatar: pictures.length === 0 && avatarHow(picture.how) });
  }
  return { pictures, hasDefault };
}

function safeDecode(s) { try { return decodeURIComponent(s); } catch { return s; } }

export function backgroundUrls(value) {
  return [...String(value || "").matchAll(/url\(\s*(?:"([^"]+)"|'([^']+)'|([^)'"\s]+))\s*\)/gi)].map((m) => m[1] || m[2] || m[3]);
}

function attrs(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)].map((m) => [m[1].toLowerCase(), (m[2] ?? m[3] ?? m[4]).replace(/&amp;/g, "&")]));
}

export function htmlPictureCandidates(html) {
  const results = [];
  let sources = [];
  for (const [tag] of String(html).matchAll(/<\/?(?:picture|img|source|meta)\b[^>]*>|<[^>]+\sstyle\s*=[^>]+>/gi)) {
    const a = attrs(tag);
    if (/^<\/?picture\b/i.test(tag)) { sources = []; continue; }
    if (/^<source\b/i.test(tag)) { sources.push(a.srcset || a["data-srcset"]); continue; }
    if (/^<img\b/i.test(tag)) results.push({ src: a.src, lazy: a["data-src"], srcsets: [...sources, a.srcset, a["data-srcset"]].filter(Boolean), alt: a.alt, label: `${a.class || ""} ${a.id || ""}`, w: Number(a.width) || 0, h: Number(a.height) || 0 });
    if (/^<meta\b/i.test(tag) && (a.property || a.name)?.toLowerCase() === "og:image") results.push({ src: a.content, og: true });
    const bg = a.style?.match(/(?:^|;)\s*background(?:-image)?\s*:([^;]+)/i);
    if (bg) for (const src of backgroundUrls(bg[1])) results.push({ src, alt: a["aria-label"], label: `${a.class || ""} ${a.id || ""}` });
  }
  return results;
}

export function imageInfo(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const s = (at, len) => String.fromCharCode(...bytes.subarray(at, at + len));
  if (bytes.length >= 33 && v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a) return { mime: "image/png", ext: "png", w: v.getUint32(16), h: v.getUint32(20) };
  if (bytes.length >= 13 && /^GIF8[79]a$/.test(s(0, 6))) return { mime: "image/gif", ext: "gif", w: v.getUint16(6, true), h: v.getUint16(8, true) };
  if (bytes.length >= 30 && s(0, 4) === "RIFF" && s(8, 4) === "WEBP") {
    const type = s(12, 4), u24 = (i) => bytes[i] + bytes[i + 1] * 256 + bytes[i + 2] * 65536;
    if (type === "VP8X") return { mime: "image/webp", ext: "webp", w: 1 + u24(24), h: 1 + u24(27) };
    if (type === "VP8L" && bytes[20] === 0x2f) { const bits = v.getUint32(21, true); return { mime: "image/webp", ext: "webp", w: 1 + (bits & 0x3fff), h: 1 + ((bits >>> 14) & 0x3fff) }; }
    if (type === "VP8 " && u24(23) === 0x2a019d) return { mime: "image/webp", ext: "webp", w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff };
  }
  if (bytes[0] === 255 && bytes[1] === 216) {
    for (let i = 2; i + 9 < bytes.length && bytes[i] === 255;) {
      const marker = bytes[i + 1], len = v.getUint16(i + 2);
      if (marker === 255) { i++; continue; }
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker)) return { mime: "image/jpeg", ext: "jpg", w: v.getUint16(i + 7), h: v.getUint16(i + 5) };
      if (len < 2 || marker === 218) break;
      i += len + 2;
    }
  }
  return null;
}

// GitHub's generated avatar is a centered, horizontally symmetric two-color PNG grid.
export async function githubIdenticon(bytes, info = imageInfo(bytes)) {
  if (info?.mime !== "image/png" || info.w !== info.h || info.w < 5 || info.w > 1024 || bytes[28]) return false;
  const size = info.w, depth = bytes[24], type = bytes[25];
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!channels || (type === 3 ? ![1, 2, 4, 8].includes(depth) : depth !== 8)) return false;
  const stride = Math.ceil(size * channels * depth / 8), step = Math.ceil(channels * depth / 8);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const compressed = new Uint8Array(bytes.length);
  let used = 0, palette;
  for (let i = 8; i + 12 <= bytes.length;) {
    const len = v.getUint32(i), tag = v.getUint32(i + 4), end = i + 8 + len;
    if (end + 4 > bytes.length) return false;
    if (tag === 0x49444154) { compressed.set(bytes.subarray(i + 8, end), used); used += len; }
    if (tag === 0x504c5445) palette = bytes.subarray(i + 8, end);
    i = end + 4;
  }
  if (!used || (type === 3 && !palette)) return false;
  const pixels = new Uint8Array(size * (stride + 1));
  const reader = new Blob([compressed.subarray(0, used)]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > pixels.length) { await reader.cancel(); return false; }
      pixels.set(value, offset);
      offset += value.length;
    }
  } catch { return false; }
  if (offset !== pixels.length) return false;
  const row = stride + 1;
  for (let i = 0; i < pixels.length; i += row) {
    const filter = pixels[i];
    if (filter > 4) return false;
    for (let j = 1; j <= stride; j++) {
      const at = i + j, a = j > step ? pixels[at - step] : 0, b = i ? pixels[at - row] : 0, c = i && j > step ? pixels[at - row - step] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      pixels[at] += [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
    }
  }
  const color = (x, y) => {
    const start = y * row + 1;
    if (type !== 3) return pixels.subarray(start + x * channels, start + (x + 1) * channels).join(",");
    const index = (pixels[start + ((x * depth) >> 3)] >> (8 - depth - (x * depth) % 8)) & ((1 << depth) - 1);
    return palette.subarray(index * 3, index * 3 + 3).join(",");
  };
  const colors = new Set();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    colors.add(color(x, y));
    if (colors.size > 2) return false;
  }
  if (colors.size !== 2) return false;
  return [0, 0.04, 0.1, 0.125, 1 / 7, 0.15].some((padding) => {
    const at = (v) => Math.min(size - 1, Math.floor(size * (padding + (1 - 2 * padding) * v / 5)));
    const cells = Array.from({ length: 5 }, (_, y) => Array.from({ length: 5 }, (_, x) => color(at(x + 0.5), at(y + 0.5))));
    return new Set(cells.flat()).size === 2 && cells.every((line, y) => line.every((c, x) => c === line[4 - x] && [0.24, 0.75].every((d) => color(at(x + d), at(y + d)) === c)));
  });
}

export function base64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

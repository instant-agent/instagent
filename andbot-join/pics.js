// a read's pictures into R2 ({jpg: base64 JPEG, avatar, alt, w, h} -> {key, avatar, alt, w, h, bytes}), 8 at most
// (11-03, the user: "至少放个头像。否则你叫人的时候，这些人连个图都没有")
// 11-05 (the user: "好多人的介绍画面其实都没有头像…我们拿到的东西是不是非常稳，就是真的拿到这些要件了吧？"): a homepage's
// PNG, WebP or GIF ({data, mime}) is kept too, under its own type, and turned into a JPEG when it is given to the bot
export const PICS_MAX = 8;
const SNIFF = { "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8, "image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/gif": (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46, "image/webp": (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 };
const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp" };
export async function keepPics(files, prefix, pics) {
  const out = [];
  for (const [n, p] of (pics || []).slice(0, PICS_MAX).entries()) {
    const mime = p.jpg ? "image/jpeg" : String(p.mime || "").toLowerCase();
    if (!SNIFF[mime]) continue;
    let bytes;
    try { bytes = Uint8Array.from(atob(String(p.jpg || p.data || "")), (c) => c.charCodeAt(0)); } catch { continue; }
    if (bytes.length < 2e3 || bytes.length > 4e6 || !SNIFF[mime](bytes)) continue;
    const key = `${prefix}-${n}.${EXT[mime]}`;
    await files.put(key, bytes, { httpMetadata: { contentType: mime } });
    out.push({ key, avatar: !!p.avatar, alt: String(p.alt || "").slice(0, 200), w: Number(p.w) || 0, h: Number(p.h) || 0, bytes: bytes.length, ...(p.how ? { how: p.how } : {}), ...mime !== "image/jpeg" ? { mime } : {}, ...p.src ? { src: String(p.src).slice(0, 400) } : {} });
  }
  return out;
}

// what the relay takes (index.js /admin/avatar, /admin/photo, /admin/figlib): a JPEG of 500 B to 200 KB as the avatar,
// 2 KB to 1 MB as the photo, 2 KB to 4 MB into the figure library. What is bigger, or not a JPEG, is made to fit
// (shrinkPics in reader-cf.js) instead of being left out; a library picture is kept under 2 MB so the vision check
// (Bedrock takes about 3.75 MB) can look at it
export const FIT = { avatar: { min: 500, max: 2e5, side: 400, bytes: 1.9e5 }, photo: { min: 2e3, max: 1e6, side: 1200, bytes: 9e5 }, fig: { min: 2e3, max: 2e6, side: 2000, bytes: 1.8e6 } };
export const isJpeg = (u8) => !!u8 && u8.length > 3 && u8[0] === 0xff && u8[1] === 0xd8;
export const fits = (u8, kind) => isJpeg(u8) && u8.length >= FIT[kind].min && u8.length <= FIT[kind].max;

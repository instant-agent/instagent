// A picture or PDF someone sent, turned into what the vision model reads (readImages in index.js).
// 11-30, iMessage on the Loop line: a screenshot full of text (PNG, no caption) came back "I couldn't make out that
// picture" with no model call at all: the attachment was dropped before the model, and nothing said why. The type is
// now read from the file's own first bytes (a download link's content-type can be generic or missing), a picture the
// model cannot take (HEIC from an iPhone, TIFF, AVIF) or one too large for it is turned into JPEG with Images, and
// each one left out is logged with the reason.
import { createLogger } from "../observability.js";
import { fetchPublic } from "../public-fetch.js";
import { b64 } from "../worker-runtime.js";
const projectLog = createLogger("relink-relay", "relink-relay/live/instant/image-input.js");

// what the vision model takes as it is (Claude: JPEG, PNG, GIF, WebP)
const MODEL_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
// Bedrock takes up to 3.75 MB a picture: past this one goes through Images first
export const MODEL_MAX_BYTES = 3.5e6;
const FETCH_MAX_BYTES = 15e6;
const HEIF_BRANDS = /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/;

// the type a file's first bytes show, or "" when they show none of these
export function sniffType(buf) {
  const b = new Uint8Array(buf instanceof ArrayBuffer ? buf.slice(0, 16) : buf.buffer.slice(buf.byteOffset, buf.byteOffset + 16));
  const at = (i, ...xs) => xs.every((x, k) => b[i + k] === x);
  const ascii = (i, n) => String.fromCharCode(...b.slice(i, i + n));
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (ascii(0, 4) === "GIF8") return "image/gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "image/webp";
  if (ascii(0, 4) === "%PDF") return "application/pdf";
  if (ascii(4, 4) === "ftyp") {
    const brand = ascii(8, 4);
    if (HEIF_BRANDS.test(brand)) return "image/heic";
    if (/^avi[fs]$/.test(brand)) return "image/avif";
  }
  if (at(0, 0x49, 0x49, 0x2a, 0x00) || at(0, 0x4d, 0x4d, 0x00, 0x2a)) return "image/tiff";
  return "";
}

// the bytes decide; the header or the link's name only when the bytes show nothing known
export function attachmentType(header, url, buf) {
  const sniffed = sniffType(buf);
  if (sniffed) return sniffed;
  const h = String(header || "").split(";")[0].trim().toLowerCase();
  if (h === "application/pdf" || /\.pdf(\?|$)/i.test(String(url || ""))) return "application/pdf";
  return h;
}

// JPEG through the Images binding, scaled down when large; null when there is no binding or it cannot read the file
async function toJpeg(env, buf) {
  if (!env?.IMAGES) return null;
  const out = await env.IMAGES.input(new Response(buf).body).transform({ width: 2000, height: 2000, fit: "scale-down" }).output({ format: "image/jpeg", quality: 85 });
  const jpg = await out.response().arrayBuffer();
  return jpg.byteLength ? jpg : null;
}

function unread(reason, n, status = 0, bytes = 0) {
  // the reason is in the event name: string values are not kept in the log's metadata (observability.js)
  projectLog.warn(`attachment unread: ${reason}`, 1, n, status, bytes);
  return null;
}

// up to two attachments as model input parts: { type: "image_url" } or { type: "file" } (PDF); the rest are left out
export async function attachmentParts(urls, env, { fetchImpl = fetch } = {}) {
  const got = await Promise.all((urls || []).slice(0, 2).map(async (url, n) => {
    let buf, header = "", status = 0;
    try {
      // "kv:<key>": bytes a channel downloaded itself (WeChat media needs its token), kept briefly with their type
      if (url.startsWith("kv:")) {
        const v = await env.RL.getWithMetadata(url.slice(3), "arrayBuffer");
        if (!v?.value) return unread("expired", n);
        header = v.metadata?.type || "";
        buf = v.value;
      } else {
        const { response: r } = await fetchPublic(url, { env, fetcher: fetchImpl });
        status = r.status;
        if (!r.ok) return unread("download failed", n, status);
        header = r.headers.get("content-type") || "";
        buf = await r.arrayBuffer();
      }
    } catch (e) {
      projectLog.error("attachment unread: download failed", 2, e);
      return null;
    }
    if (!buf?.byteLength) return unread("empty", n, status);
    if (buf.byteLength > FETCH_MAX_BYTES) return unread("too large", n, status, buf.byteLength);
    const type = attachmentType(header, url, buf);
    if (type === "application/pdf") return { type: "file", file: { filename: "attachment.pdf", file_data: `data:application/pdf;base64,${b64(buf)}` } };
    if (!type.startsWith("image/")) return unread(`not a picture (${type.replace(/[^\w.+/-]/g, "").slice(0, 60) || "no type"})`, n, status, buf.byteLength);
    if (MODEL_TYPES.has(type) && buf.byteLength <= MODEL_MAX_BYTES) return { type: "image_url", image_url: { url: `data:${type};base64,${b64(buf)}` } };
    const jpg = await toJpeg(env, buf).catch((e) => (projectLog.error("attachment unread: conversion failed", 3, e), null));
    if (!jpg) return unread(`cannot convert (${type.slice(6, 30)})`, n, status, buf.byteLength);
    return { type: "image_url", image_url: { url: `data:image/jpeg;base64,${b64(jpg)}` } };
  }));
  return got.filter(Boolean);
}

// what is said when nothing could be read from a picture with no words: in the conversation's language, and asking
// what they want rather than assuming a people search (11-30: a screenshot of neu.rip's paper list got "Tell me in
// words who you're looking for?", in English, in a Chinese conversation)
export function imageUnreadLine(zh) {
  return zh ? "这张图我没读出来。可以用文字说一下你想问什么吗？" : "I couldn't read that picture. Could you tell me in words what you'd like to ask?";
}

// What a visitor on someone's own page can take away whole (11-30, the user: "我觉得有完整简历、完整论文这类明确字段的东西，可以点击
// 那个章鱼，然后出那个标准弹框来下载"): only what exists as a file they uploaded (a CV, a paper's PDF; Join's "file:" sources) or
// as a paper's own public address (arXiv, OpenReview), and only what they open to visitors: their rule for everyone (the
// visitor grant: all, or some kinds or items of it) and each item's own setting (an item kept for their yes never shows).
// Nothing generated, no summaries. A file goes as a private link sealed for a visitor ("@visit", file-share.js) that checks
// all of this again when it is opened; a paper goes as its public address.
import { fileName, fileRef, isFileSource } from "./file-share.js";

export const VISIT_ASKER = "@visit";
export const DOWNLOADS_MAX = 24;

// a paper's own PDF at its public home, or null: arXiv abs/pdf, OpenReview forum/pdf
export function paperPdf(url) {
  const u = String(url || "");
  const ax = u.match(/^https?:\/\/(?:www\.|export\.)?arxiv\.org\/(?:abs|pdf)\/((?:\d{4}\.\d{4,5})|(?:[a-z.-]+\/\d{7}))(v\d+)?(?:\.pdf)?\/?(?:[?#].*)?$/i);
  if (ax) return `https://arxiv.org/pdf/${ax[1]}${ax[2] || ""}`;
  const orv = u.match(/^https?:\/\/(?:www\.)?openreview\.net\/(?:forum|pdf)\?(?:[^#]*&)?id=([\w-]{4,40})(?:[&#].*)?$/i);
  if (orv) return `https://openreview.net/pdf?id=${orv[1]}`;
  return null;
}
const title = (s, url) => String(s?.label || s?.title || "").replace(/\s+/g, " ").trim().slice(0, 200) || url.replace(/^https:\/\//, "");

// from the sources a visitor may have: [{kind: "file", name, ref} | {kind: "paper", name, url}], each once
export function downloadsOf(open) {
  const out = [], seen = new Set();
  for (const s of open || []) {
    if (isFileSource(s)) {
      const ref = fileRef(s);
      if (seen.has(ref)) continue; seen.add(ref);
      out.push({ kind: "file", name: fileName(s), ref });
    } else {
      const url = paperPdf(s?.url);
      if (!url || seen.has(url)) continue; seen.add(url);
      out.push({ kind: "paper", name: title(s, url), url });
    }
    if (out.length >= DOWNLOADS_MAX) break;
  }
  return out;
}

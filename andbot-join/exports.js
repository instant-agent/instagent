// Exports people download from their own accounts: LinkedIn ("Get a copy of your data"), X ("Download an archive"),
// Instagram ("Download your information"), or any zip of documents. Only what describes the person is read:
// their profile, work history and their own posts. Messages, contact and follower lists are never read.
import { unzipSync, strFromU8 } from "fflate";
import { skipped } from "./note-lang.js";

// LinkedIn CSVs that describe the person (file name, lower case -> heading)
const LI_KEEP = {
  "profile.csv": "资料 Profile", "positions.csv": "经历 Positions", "education.csv": "教育 Education", "skills.csv": "技能 Skills",
  "languages.csv": "语言 Languages", "certifications.csv": "证书 Certifications", "projects.csv": "项目 Projects", "publications.csv": "发表 Publications",
  "honors.csv": "荣誉 Honors", "courses.csv": "课程 Courses", "volunteering.csv": "志愿 Volunteering", "patents.csv": "专利 Patents",
  "organizations.csv": "组织 Organizations", "test scores.csv": "考试 Test scores", "causes you care about.csv": "关心的事 Causes", "shares.csv": "发过的帖子 Posts"
};
// files that are about other people or private: never read, even when someone drops them in on their own
const NEVER = /(^|\/)(connections|messages|message_\d+|invitations|email addresses|phonenumbers|phone numbers|imported contacts|contacts|ad_targeting|inferences_about_you|logins|registration|recommendations_given|endorsement_given_info|member_follows|company follows|searchqueries|security challenges|receipts|guide_messages)\.(csv|json|js)$|(^|\/)(inbox|messages|direct-messages?|direct-message-group|followers?|following|followers_and_following|blocks?|mutes?|contacts)(\/|[-_.])/i;
const X_KEEP = /(^|\/)(tweets?(-part\d+)?|profile|account)\.js$/i;
const IG_POSTS = /(^|\/)(posts|reels|stories)_\d+\.json$/i, IG_PROFILE = /(^|\/)personal_information\.json$/i;
const DOC = /\.(pdf|docx|doc|xlsx|xls|odt|ods|html?|md|markdown|txt|csv|tex|rtf)$/i;

const lower = (p) => String(p).toLowerCase();
const base = (p) => lower(p).split("/").pop();
// Instagram writes UTF-8 bytes as \u00XX escapes; put them back together
const igText = (s) => { try { return decodeURIComponent(escape(String(s || ""))); } catch (e) { return String(s || ""); } };

function csvRows(text) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
    if (c === '"') q = true; else if (c === ",") { row.push(f); f = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; } else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
function linkedinFile(name, text) {
  let rows = csvRows(text.replace(/^﻿/, ""));
  while (rows.length && rows[0].length < 2) rows.shift();  // some exports start with a "Notes:" line
  if (rows.length < 2) return "";
  const head = rows[0].map((h) => h.trim());
  const lines = rows.slice(1).map((r) => head.map((h, i) => (r[i] || "").trim() ? `${h}: ${r[i].trim()}` : "").filter(Boolean).join(" · ")).filter(Boolean);
  return lines.length ? `## ${LI_KEEP[name]}\n\n${lines.map((l) => "- " + l).join("\n")}` : "";
}
function ytd(text) { const i = text.indexOf("["); return i >= 0 ? JSON.parse(text.slice(i)) : []; }
function xArchive(files) {
  const out = [];
  for (const [p, b] of Object.entries(files)) if (/(^|\/)account\.js$/i.test(p)) { const a = (ytd(strFromU8(b))[0] || {}).account || {}; if (a.username) out.push(`X: @${a.username}${a.accountDisplayName ? ` (${a.accountDisplayName})` : ""}`); }
  for (const [p, b] of Object.entries(files)) if (/(^|\/)profile\.js$/i.test(p)) { const d = ((ytd(strFromU8(b))[0] || {}).profile || {}).description || {}; if (d.bio) out.push(d.bio); if (d.location) out.push(`Location: ${d.location}`); if (d.website) out.push(`Site: ${d.website}`); }
  const tweets = [];
  for (const [p, b] of Object.entries(files)) if (/(^|\/)tweets?(-part\d+)?\.js$/i.test(p)) for (const x of ytd(strFromU8(b))) {
    const t = x.tweet || x; const s = String(t.full_text || t.text || "");
    if (!s || /^RT @/.test(s)) continue;
    tweets.push({ d: new Date(t.created_at || 0), s });
  }
  tweets.sort((a, b) => b.d - a.d);
  if (tweets.length) out.push("", `## 帖子 Posts (${tweets.length})`, "", ...tweets.slice(0, 5000).map((t) => `- ${isNaN(t.d) ? "" : t.d.toISOString().slice(0, 10) + " "}${t.s.replace(/\s+/g, " ")}`));
  return { text: out.join("\n"), title: `X 存档 · ${tweets.length} 条帖子` };
}
function igExport(files) {
  const out = []; let n = 0;
  for (const [p, b] of Object.entries(files)) if (IG_PROFILE.test(p)) {
    try { const j = JSON.parse(strFromU8(b)); const m = ((j.profile_user || [])[0] || {}).string_map_data || {};
      for (const k of ["Name", "Username", "Bio", "Website"]) if (m[k] && m[k].value) out.push(`${k}: ${igText(m[k].value)}`); } catch (e) { /* skip */ }
  }
  const posts = [];
  for (const [p, b] of Object.entries(files)) if (IG_POSTS.test(p)) {
    try { let j = JSON.parse(strFromU8(b)); if (!Array.isArray(j)) j = j.ig_reels_media || j.ig_stories || Object.values(j)[0] || [];
      for (const x of j) { const media = x.media || [x]; const cap = igText(x.title || (media[0] && media[0].title) || ""); const ts = x.creation_timestamp || (media[0] && media[0].creation_timestamp) || 0; if (cap) posts.push({ d: new Date(ts * 1000), s: cap }); } } catch (e) { /* skip */ }
  }
  posts.sort((a, b) => b.d - a.d); n = posts.length;
  if (n) out.push("", `## 帖子 Posts (${n})`, "", ...posts.slice(0, 3000).map((t) => `- ${t.d.toISOString().slice(0, 10)} ${t.s.replace(/\s+/g, " ")}`));
  return { text: out.join("\n"), title: `Instagram 导出 · ${n} 条帖子` };
}
function linkedinExport(files) {
  const parts = [];
  for (const name of Object.keys(LI_KEEP)) for (const [p, b] of Object.entries(files)) if (base(p) === name) { const t = linkedinFile(name, strFromU8(b)); if (t) parts.push(t); }
  for (const [p, b] of Object.entries(files)) if (/(^|\/)articles\/.*\.html?$/i.test(p)) parts.push(`## 文章 Article: ${p.split("/").pop()}\n\n${strFromU8(b).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}`);
  return { text: parts.join("\n\n"), title: "LinkedIn 导出的资料" };
}

// name: the dropped file's path; bytes: its content. Returns {text, title} for a known export,
// {docs: [{name, bytes}]} for a plain zip of documents, {skip} for private files, or null when it is not an export.
export function readExport(name, bytes) {
  const p = lower(name), b = base(name);
  if (NEVER.test(p)) return skipped("unreadable", "这是私信、联系人或关注列表，不读", "These are messages, contacts or a follow list, which are never read");
  if (p.endsWith(".zip")) {
    const files = unzipSync(bytes, { filter: (f) => f.originalSize < 40 * 1024 * 1024 && !NEVER.test(lower(f.name)) &&
      (LI_KEEP[base(f.name)] || /(^|\/)articles\/.*\.html?$/i.test(f.name) || X_KEEP.test(f.name) || IG_POSTS.test(f.name) || IG_PROFILE.test(f.name) || DOC.test(f.name)) && !/(^|\/)(__macosx|\.)/i.test(f.name) });
    const names = Object.keys(files);
    if (names.some((n) => LI_KEEP[base(n)])) return linkedinExport(files);
    if (names.some((n) => /(^|\/)tweets?(-part\d+)?\.js$/i.test(n))) return xArchive(files);
    if (names.some((n) => IG_POSTS.test(n) || IG_PROFILE.test(n))) return igExport(files);
    const docs = names.filter((n) => DOC.test(n)).slice(0, 40).map((n) => ({ name: n, bytes: files[n] }));
    return docs.length ? { docs } : skipped("unreadable", "压缩包里没有能读的文件", "Nothing readable in the archive");
  }
  if (LI_KEEP[b]) { const t = linkedinFile(b, strFromU8(bytes)); return t ? { text: t, title: `LinkedIn · ${LI_KEEP[b]}` } : skipped("unreadable", "这个表格是空的", "This table is empty"); }
  if (X_KEEP.test(p)) return xArchive({ [name]: bytes });
  if (IG_POSTS.test(p) || IG_PROFILE.test(p)) return igExport({ [name]: bytes });
  return null;
}

// A file someone uploaded (a PDF paper, slides, a document), handed whole to a person their agent gives it to (11-30, the
// user: "如果用户上传了pdf paper啥的，agent要能知道把文件发送给想看的人"; who gets it: "取决于owner本身的设置啊。哪些上下文是直接给的，
// 哪些要问他本人"). The file follows its item's own setting (share.js): an item their agent may decide on can be sent when
// it gives it; an item kept for the owner's yes reaches only those they said yes to. Every chat app carries a link, so
// the file goes as one: www.neu.rip/f/<token>, sealed (AES-GCM) for the one person it was given to, for 14 days. Opening it checks
// the setting again, so an item the owner closes stops opening. The bytes stay with Join (/join/api/im/file).

export const FILE_LINK_TTL = 14 * 864e5;
// served from www.neu.rip (its worker passes /f/ to production and /fs/ to the test environment, whose tokens only it opens)
export const fileBase = (env) => env?.INTERCONTEXT_NETWORK === "off" ? new URL("/f/", env.SELF_ORIGIN).href : env?.RELAY_ENV === "staging" ? "https://www.neu.rip/fs/" : "https://www.neu.rip/f/";
const b64u = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (t) => Uint8Array.from(atob(String(t).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

// an uploaded file the relay holds the text of: Join gives it a pseudo-address "file:<path>" and, since 11-30 at the build
// too, its own key "<draft>:<item>" (andbot-join sourceOf); nothing else is a file that can be sent
const SKEY = /^[a-f0-9]{16}:[a-z0-9]{1,12}$/;
export function isFileSource(s) {
  return !!s && /^file:./.test(String(s.url || ""));
}
// how Join finds the file again: its key, else (a bot built before the key was sent) "path:<path>" in the owner's draft
export function fileRef(s) {
  return SKEY.test(String(s?.source_key || "")) ? String(s.source_key) : `path:${String(s?.url || "").slice(5, 405)}`;
}
export const joinFileBody = (handle, ref) => SKEY.test(ref) ? { handle, source_key: ref } : { handle, path: String(ref).replace(/^path:/, "") };
export function fileName(s) {
  return String(s?.url || "").replace(/^file:/, "").split("/").pop().slice(0, 160) || String(s?.label || "file").slice(0, 160);
}

async function fileKey(env) {
  const secret = env.OPS_KEY || env.WEBHOOK_SECRET;
  if (!secret) return null;
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`filelink|${secret}`));
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
// { handle, source_key, asker } -> the link's token (null without a key: no link is made)
export async function fileSeal(env, o, now = Date.now()) {
  const k = await fileKey(env);
  if (!k || !o?.handle || !o.source_key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new TextEncoder().encode(JSON.stringify([o.handle, o.source_key, o.asker || "", Math.floor((now + FILE_LINK_TTL) / 1e3)]));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, body));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return b64u(out);
}
// the token back before it expires; anything forged, edited or old is null
export async function fileOpen(env, tok, now = Date.now()) {
  try {
    const k = await fileKey(env), t = String(tok || "");
    if (!k || t.length < 40 || t.length > 1200 || !/^[\w-]+$/.test(t)) return null;
    const u = unb64u(t);
    const body = await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, k, u.slice(12));
    const [handle, source_key, asker, exp] = JSON.parse(new TextDecoder().decode(body));
    if (!(exp * 1e3 > now) || !handle || !source_key) return null;
    return { handle, source_key, asker: asker || null };
  } catch { return null; }
}
export async function fileUrl(env, o) {
  const t = await fileSeal(env, o);
  return t ? fileBase(env) + t : null;
}

// the files this asker may be handed now, for the answer's system prompt: [{cid, name, source_key}]; held ids (kept for the
// owner's yes, or held by their agent for this question) are left out
export function filesOffered(index, heldIds, citationFor = (id) => id) {
  return (index || []).filter((s) => isFileSource(s) && !heldIds.has(String(s.id))).slice(0, 20).map((s) => ({ cid: citationFor(s.id), name: fileName(s), source_key: fileRef(s) }));
}
export function filesLine(list) {
  if (!list.length) return "";
  return `Files of yours you can hand over whole: ${list.map((f) => `[${f.cid}] ${f.name}`).join("; ")}. When the person asks for one, or wants to read or see the work itself (the paper, the slides), write [[FILE: ${list[0].cid}]] with that file's id on its own line, and the network sends them a private link to it. Only these files, only when it serves them, never a link you write yourself.`;
}

// [[FILE: S3]] markers in an answer, each replaced by "📄 name" and its link (or dropped when the id is not offered)
const FILE_RE = /\[\[FILE:\s*\[?([A-Za-z0-9_-]{1,40})\]?\s*\]\]/gi;
export async function fileLinks(text, linkFor, out = []) {
  let t = String(text || "");
  for (const m of [...t.matchAll(FILE_RE)]) {
    const got = await linkFor(m[1]).catch(() => null);
    if (got && !out.some((x) => x.cid === got.cid)) out.push(got);
    t = t.replace(m[0], got ? `\n\u{1F4CE} ${got.name}\n${got.url}\n` : "");
  }
  return t.replace(/\n{3,}/g, "\n\n");
}
